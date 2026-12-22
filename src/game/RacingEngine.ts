import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  generateTrackProps,
  getTrackCenterX,
  getTrackElevation,
  getTrackSlopeX,
  RacerState,
  RoomSnapshot,
  TrackId,
  TRACKS,
  VehicleConfig,
} from '../../shared/types';
import { buildVehicle, BuiltVehicle } from './carBuilder';
import {
  createBoostPadTexture,
  createFinishBannerTexture,
  createHazardTexture,
  createRoadTexture,
  createShowroomFloorTexture,
} from './materials';

export type EngineMode = 'showroom' | 'race';

export interface ProjectedLabel {
  id: string;
  name: string;
  placement: number;
  isAi: boolean;
  isMe: boolean;
  x: number;
  y: number;
  visible: boolean;
  distanceM: number;
  boosting: boolean;
}

export interface HudFrameData {
  labels: ProjectedLabel[];
  speedKmh: number;
  cameraFov: number;
}

const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _camPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RacingEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private mode: EngineMode = 'showroom';
  private trackId: TrackId = 'coastal_sunset';
  private showroomGroup = new THREE.Group();
  private raceGroup = new THREE.Group();
  private turntable = new THREE.Group();
  private showroomCar: BuiltVehicle | null = null;
  private showroomCarKey = '';
  private showroomAngle = 0.55;
  private isDraggingOrbit = false;
  private lastPointerX = 0;

  // Lighting
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  // Race entities
  private trackKey = '';
  private racerCars = new Map<string, { built: BuiltVehicle; key: string; smoothX: number; smoothZ: number; smoothVx: number; wheelRot: number }>();
  private latestSnapshot: RoomSnapshot | null = null;
  private myPlayerId: string | null = null;
  private onHudFrame?: (data: HudFrameData) => void;

  // Particles for nitro / sparks
  private speedLines: THREE.LineSegments | null = null;

  // Loop
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;
  private hudThrottle = 0;
  private shakeAmp = 0;
  private currentFov = 62;

  constructor(container: HTMLElement, onHudFrame?: (data: HudFrameData) => void) {
    this.container = container;
    this.onHudFrame = onHudFrame;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = container.getBoundingClientRect();
    this.renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height));
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b0f17');
    this.scene.fog = new THREE.FogExp2('#0b0f17', 0.015);

    // Procedural RoomEnvironment for crisp automotive clearcoat reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, rect.width) / Math.max(1, rect.height),
      0.2,
      520
    );
    this.camera.position.set(0, 2.35, 6.2);

    // Three-point warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x202736, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdfba, 2.1);
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 110;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    this.rimLight.position.set(-16, 12, -24);
    this.scene.add(this.rimLight);

    this.buildShowroom();
    this.scene.add(this.showroomGroup);
    this.scene.add(this.raceGroup);
    this.raceGroup.visible = false;

    this.buildSpeedLines();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.startLoop();
  }

  private buildShowroom() {
    const floorTex = createShowroomFloorTexture();
    const floorGeo = new THREE.CircleGeometry(14, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.34,
      metalness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.showroomGroup.add(floor);

    // Subtle elevated turntable ring
    const ringGeo = new THREE.CylinderGeometry(3.25, 3.45, 0.14, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x161d2b,
      roughness: 0.28,
      metalness: 0.65,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = -0.07;
    ring.receiveShadow = true;
    this.turntable.add(ring);

    // Amber rim strip
    const accentRingGeo = new THREE.TorusGeometry(3.26, 0.035, 8, 64);
    const accentRingMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const accentRing = new THREE.Mesh(accentRingGeo, accentRingMat);
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.y = 0.01;
    this.turntable.add(accentRing);

    this.showroomGroup.add(this.turntable);

    // Overhead light arch bars for automotive studio silhouette
    const barMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    [-3.2, 0, 3.2].forEach((z) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.24), barMat);
      bar.position.set(0, 4.9, z);
      this.showroomGroup.add(bar);
    });
  }

  private buildSpeedLines() {
    const count = 64;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 5 + Math.random() * 14;
      const x = Math.cos(angle) * radius;
      const y = 1 + Math.abs(Math.sin(angle)) * 8;
      const z = Math.random() * 60 - 10;
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y;
      positions[i * 6 + 5] = z + 5.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
    });
    const lines = new THREE.LineSegments(geo, mat);
    this.raceGroup.add(lines);
    this.speedLines = lines;
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.InstancedMesh).isInstancedMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  private buildTrackScene(trackId: TrackId, seed: number) {
    const key = `${trackId}_${seed}`;
    if (this.trackKey === key) return;
    this.trackKey = key;

    // Remove previous track geometry (keep racer cars & speedlines)
    const toRemove = this.raceGroup.children.filter((c) => c.userData.isTrackProp);
    toRemove.forEach((c) => {
      this.raceGroup.remove(c);
      c.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
    });

    const track = TRACKS[trackId];
    this.scene.background = new THREE.Color(track.skyHorizon);
    this.scene.fog = new THREE.FogExp2(track.fogColor, track.fogDensity);
    this.hemiLight.color.set(track.ambientHex);
    this.hemiLight.groundColor.set(track.groundColor);
    this.sunLight.color.set(track.sunHex);
    this.sunLight.intensity = trackId === 'metro_night' ? 1.1 : 2.2;

    const length = track.lengthMeters + 160;
    const startZ = -40;
    const segStep = 6;
    const segCount = Math.ceil((length - startZ) / segStep);
    const halfW = track.roadHalfWidth;

    // Build curving road ribbon BufferGeometry
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segCount; i++) {
      const z = startZ + i * segStep;
      const cx = getTrackCenterX(trackId, z);
      const cy = getTrackElevation(trackId, z);
      positions.push(cx - halfW, cy, z);
      positions.push(cx + halfW, cy, z);
      const v = i * (segStep / 18);
      uvs.push(0, v);
      uvs.push(1, v);
      if (i < segCount) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1);
        indices.push(b + 1, b + 2, b + 3);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadTex = createRoadTexture(track, this.maxAnisotropy);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: trackId === 'metro_night' ? 0.34 : 0.78,
      metalness: trackId === 'metro_night' ? 0.25 : 0.04,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.userData.isTrackProp = true;
    this.raceGroup.add(roadMesh);

    // Wide surrounding terrain shoulder ribbon so there is never an empty void
    const gPositions: number[] = [];
    const gIndices: number[] = [];
    const groundHalfW = 190;
    for (let i = 0; i <= segCount; i += 2) {
      const z = startZ + i * segStep;
      const cx = getTrackCenterX(trackId, z);
      const cy = getTrackElevation(trackId, z) - 0.18;
      gPositions.push(cx - groundHalfW, cy, z);
      gPositions.push(cx + groundHalfW, cy, z);
      const idx = (i / 2);
      if (i + 2 <= segCount) {
        const b = idx * 2;
        gIndices.push(b, b + 2, b + 1);
        gIndices.push(b + 1, b + 2, b + 3);
      }
    }
    const groundGeo = new THREE.BufferGeometry();
    groundGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPositions, 3));
    groundGeo.setIndex(gIndices);
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      color: track.groundColor,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = true;
    groundMesh.userData.isTrackProp = true;
    this.raceGroup.add(groundMesh);

    // Instanced roadside guardrail posts + trees/streetlamps
    const postCount = Math.floor(segCount / 2) * 2;
    const postGeo = new THREE.BoxGeometry(0.28, 0.95, 0.28);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.65 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const dummy = new THREE.Object3D();
    let pi = 0;
    for (let i = 0; i < segCount; i += 2) {
      const z = startZ + i * segStep;
      const cx = getTrackCenterX(trackId, z);
      const cy = getTrackElevation(trackId, z);
      [-halfW - 0.55, halfW + 0.55].forEach((off) => {
        if (pi >= postCount) return;
        dummy.position.set(cx + off, cy + 0.48, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(pi++, dummy.matrix);
      });
    }
    postInst.computeBoundingSphere();
    postInst.userData.isTrackProp = true;
    this.raceGroup.add(postInst);

    // Roadside scenery (Instanced pine/cypress trees or metro lampposts)
    const propSpacing = 32;
    const sideCount = Math.floor((track.lengthMeters + 80) / propSpacing) * 2;
    if (trackId === 'metro_night') {
      const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 8.2, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
      const bulbGeo = new THREE.BoxGeometry(1.4, 0.22, 0.5);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

      const poles = new THREE.InstancedMesh(poleGeo, poleMat, sideCount);
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, sideCount);
      let idx = 0;
      for (let z = 0; z < track.lengthMeters + 60 && idx < sideCount; z += propSpacing) {
        const cx = getTrackCenterX(trackId, z);
        const cy = getTrackElevation(trackId, z);
        [-1, 1].forEach((dir) => {
          if (idx >= sideCount) return;
          dummy.position.set(cx + dir * (halfW + 1.8), cy + 4.1, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poles.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(cx + dir * (halfW + 0.9), cy + 8.1, z);
          dummy.updateMatrix();
          bulbs.setMatrixAt(idx, dummy.matrix);
          idx++;
        });
      }
      poles.computeBoundingSphere();
      bulbs.computeBoundingSphere();
      poles.userData.isTrackProp = true;
      bulbs.userData.isTrackProp = true;
      this.raceGroup.add(poles, bulbs);
    } else {
      const treeGeo = new THREE.ConeGeometry(2.6, 8.5, 7);
      const treeMat = new THREE.MeshStandardMaterial({
        color: trackId === 'alpine_dawn' ? 0x2f5349 : 0x324d34,
        roughness: 0.92,
      });
      const trunkGeo = new THREE.CylinderGeometry(0.35, 0.48, 2.2, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.95 });
      const trees = new THREE.InstancedMesh(treeGeo, treeMat, sideCount);
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, sideCount);
      const tint = new THREE.Color();
      let idx = 0;
      for (let z = 0; z < track.lengthMeters + 80 && idx < sideCount; z += propSpacing) {
        const cx = getTrackCenterX(trackId, z);
        const cy = getTrackElevation(trackId, z);
        [-1, 1].forEach((dir) => {
          if (idx >= sideCount) return;
          const dist = halfW + 7 + ((idx * 17) % 14);
          const s = 0.8 + ((idx * 13) % 45) / 100;
          dummy.position.set(cx + dir * dist, cy + 5.2 * s, z);
          dummy.scale.set(s, s, s);
          dummy.rotation.set(0, idx * 0.7, 0);
          dummy.updateMatrix();
          trees.setMatrixAt(idx, dummy.matrix);
          tint.setHSL(0.34 + ((idx % 5) - 2) * 0.015, 0.3, 0.25 + (idx % 4) * 0.04);
          trees.setColorAt(idx, tint);

          dummy.position.set(cx + dir * dist, cy + 1.1 * s, z);
          dummy.updateMatrix();
          trunks.setMatrixAt(idx, dummy.matrix);
          idx++;
        });
      }
      trees.computeBoundingSphere();
      trunks.computeBoundingSphere();
      if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
      trees.userData.isTrackProp = true;
      trunks.userData.isTrackProp = true;
      this.raceGroup.add(trees, trunks);
    }

    // Start, Lap Checkpoint, & Finish Gantry Arches
    const finishTex = createFinishBannerTexture(this.maxAnisotropy);
    const lapLen = track.lengthMeters / track.lapCount;
    const arches: Array<{ z: number; label: 'start' | 'lap' | 'finish' }> = [{ z: 6, label: 'start' }];
    for (let l = 1; l < track.lapCount; l++) {
      arches.push({ z: lapLen * l, label: 'lap' });
    }
    arches.push({ z: track.lengthMeters, label: 'finish' });

    arches.forEach(({ z, label }) => {
      const cx = getTrackCenterX(trackId, z);
      const cy = getTrackElevation(trackId, z);
      const gantry = new THREE.Group();
      gantry.position.set(cx, cy, z);
      gantry.rotation.y = Math.atan(getTrackSlopeX(trackId, z));

      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 });
      [-halfW - 0.8, halfW + 0.8].forEach((px) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.2, 0.9), pillarMat);
        pillar.position.set(px, 4.1, 0);
        gantry.add(pillar);
      });

      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(halfW * 2 + 2.4, label === 'lap' ? 1.2 : 1.9, 0.5),
        label === 'finish'
          ? new THREE.MeshBasicMaterial({ map: finishTex })
          : new THREE.MeshStandardMaterial({
              color: label === 'lap' ? 0x10b981 : track.accentHex,
              roughness: 0.35,
              metalness: 0.5,
            })
      );
      beam.position.set(0, 7.6, 0);
      gantry.add(beam);
      gantry.userData.isTrackProp = true;
      this.raceGroup.add(gantry);
    });

    // Synced Boost Pads & Hazard Barriers
    const props = generateTrackProps(trackId, seed);
    const boostTex = createBoostPadTexture(this.maxAnisotropy);
    const boostGeo = new THREE.PlaneGeometry(3.2, 8.2);
    const boostMat = new THREE.MeshBasicMaterial({
      map: boostTex,
      transparent: true,
      opacity: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const hazardTex = createHazardTexture(this.maxAnisotropy);
    const hazardGeo = new THREE.BoxGeometry(2.5, 1.15, 0.95);
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.55,
      metalness: 0.15,
    });

    props.forEach((p) => {
      const cx = getTrackCenterX(trackId, p.z);
      const cy = getTrackElevation(trackId, p.z);
      const yaw = Math.atan(getTrackSlopeX(trackId, p.z));
      if (p.kind === 'boost') {
        const pad = new THREE.Mesh(boostGeo.clone(), boostMat.clone());
        pad.rotation.x = -Math.PI / 2;
        pad.rotation.z = -yaw;
        pad.position.set(cx + p.laneX, cy + 0.05, p.z);
        pad.userData.isTrackProp = true;
        this.raceGroup.add(pad);
      } else {
        const block = new THREE.Mesh(hazardGeo.clone(), hazardMat.clone());
        block.position.set(cx + p.laneX, cy + 0.58, p.z);
        block.rotation.y = yaw;
        block.castShadow = true;
        block.userData.isTrackProp = true;
        this.raceGroup.add(block);
      }
    });

    boostGeo.dispose();
    boostMat.dispose();
    hazardGeo.dispose();
    hazardMat.dispose();
  }

  public setMode(mode: EngineMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'showroom') {
      this.showroomGroup.visible = true;
      this.raceGroup.visible = false;
      this.scene.background = new THREE.Color('#0b0f17');
      this.scene.fog = new THREE.FogExp2('#0b0f17', 0.035);
      this.hemiLight.color.set(0x9cbfe8);
      this.hemiLight.groundColor.set(0x161b26);
      this.sunLight.color.set(0xffe1bd);
      this.sunLight.intensity = 2.0;
      this.sunLight.position.set(8, 12, 10);
      this.sunLight.target.position.set(0, 0.6, 0);
      this.currentFov = 45;
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    } else {
      this.showroomGroup.visible = false;
      this.raceGroup.visible = true;
      this.currentFov = 64;
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    }
  }

  public setShowroomVehicle(config: VehicleConfig) {
    const key = JSON.stringify(config);
    if (key === this.showroomCarKey && this.showroomCar) return;
    this.showroomCarKey = key;

    if (this.showroomCar) {
      this.turntable.remove(this.showroomCar.group);
      this.showroomCar.dispose();
    }
    this.showroomCar = buildVehicle(config);
    this.turntable.add(this.showroomCar.group);
  }

  public setTrackPreview(trackId: TrackId) {
    this.trackId = trackId;
  }

  public updateRaceSnapshot(snapshot: RoomSnapshot | null, myPlayerId: string | null) {
    this.latestSnapshot = snapshot;
    this.myPlayerId = myPlayerId;
    if (!snapshot) return;

    this.trackId = snapshot.trackId;
    this.buildTrackScene(snapshot.trackId, snapshot.seed);

    const activeIds = new Set<string>();
    for (const r of snapshot.racers) {
      activeIds.add(r.id);
      const vKey = JSON.stringify(r.vehicle);
      let entry = this.racerCars.get(r.id);
      if (!entry || entry.key !== vKey) {
        if (entry) {
          this.raceGroup.remove(entry.built.group);
          entry.built.dispose();
        }
        const built = buildVehicle(r.vehicle);
        this.raceGroup.add(built.group);
        entry = {
          built,
          key: vKey,
          smoothX: r.x,
          smoothZ: r.z,
          smoothVx: r.vx,
          wheelRot: 0,
        };
        this.racerCars.set(r.id, entry);
      }
      // If hit flash just started on player, bump camera shake
      if (r.id === myPlayerId && r.hitFlash > 0.5) {
        this.shakeAmp = Math.max(this.shakeAmp, 0.36);
      }
    }

    // Remove cars that left room
    for (const [id, entry] of this.racerCars.entries()) {
      if (!activeIds.has(id)) {
        this.raceGroup.remove(entry.built.group);
        entry.built.dispose();
        this.racerCars.delete(id);
      }
    }
  }

  private handleResize = () => {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.mode !== 'showroom') return;
    this.isDraggingOrbit = true;
    this.lastPointerX = e.clientX;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingOrbit || this.mode !== 'showroom') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.showroomAngle += dx * 0.009;
  };

  private handlePointerUp = () => {
    this.isDraggingOrbit = false;
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    this.startLoop();
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    this.lastTime = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      this.update(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  private update(dt: number) {
    if (this.mode === 'showroom') {
      if (!this.isDraggingOrbit) {
        this.showroomAngle += dt * 0.32;
      }
      this.turntable.rotation.y = this.showroomAngle;
      this.camera.position.lerp(_camPos.set(0.55, 2.25, 6.45), Math.min(1, dt * 4));
      this.camera.lookAt(0, 0.72, 0);
      return;
    }

    const snap = this.latestSnapshot;
    if (!snap) return;

    const trackId = snap.trackId;
    let me: RacerState | undefined;
    for (const r of snap.racers) {
      if (r.id === this.myPlayerId) me = r;
      const entry = this.racerCars.get(r.id);
      if (!entry) continue;

      // Exponential smoothing for silky 60fps multiplayer motion
      entry.smoothX = THREE.MathUtils.damp(entry.smoothX, r.x, 12, dt);
      entry.smoothZ = THREE.MathUtils.damp(entry.smoothZ, r.z, 12, dt);
      entry.smoothVx = THREE.MathUtils.damp(entry.smoothVx, r.vx, 10, dt);

      const cx = getTrackCenterX(trackId, entry.smoothZ);
      const cy = getTrackElevation(trackId, entry.smoothZ);
      const slope = getTrackSlopeX(trackId, entry.smoothZ);
      const roadYaw = Math.atan(slope);

      entry.built.group.position.set(cx + entry.smoothX, cy, entry.smoothZ);
      entry.built.group.rotation.y = roadYaw - entry.smoothVx * 0.012;
      entry.built.group.rotation.z = THREE.MathUtils.clamp(-entry.smoothVx * 0.008, -0.14, 0.14);

      // Spin wheels & steer front hubs
      entry.wheelRot += (r.speed / 0.38) * dt;
      entry.built.wheels.forEach((w) => {
        w.rotation.x = entry.wheelRot;
      });
      entry.built.frontPivots.forEach((p) => {
        p.rotation.y = -r.steerAngle * 0.32;
      });

      // Nitro exhaust flames
      entry.built.flameMeshes.forEach((f) => {
        f.visible = r.boosting;
        if (r.boosting) {
          const pulse = 0.8 + Math.random() * 0.55;
          f.scale.set(1, pulse, 1);
        }
      });
    }

    const focus = me || snap.racers[0];
    if (focus) {
      const entry = this.racerCars.get(focus.id);
      const fz = entry ? entry.smoothZ : focus.z;
      const fx = entry ? entry.smoothX : focus.x;
      const cx = getTrackCenterX(trackId, fz);
      const cy = getTrackElevation(trackId, fz);
      const slope = getTrackSlopeX(trackId, fz);
      const yaw = Math.atan(slope);

      const speedKmh = focus.speed * 3.6;
      const targetFov = 62 + Math.min(20, (speedKmh / 360) * 16) + (focus.boosting ? 7 : 0);
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 5, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      if (this.shakeAmp > 0) this.shakeAmp = Math.max(0, this.shakeAmp - dt * 1.4);
      const boostShake = focus.boosting ? 0.05 : 0;
      const shakeX = (Math.random() - 0.5) * (this.shakeAmp + boostShake);
      const shakeY = (Math.random() - 0.5) * (this.shakeAmp + boostShake);

      const backDist = 8.4 + (focus.boosting ? 0.8 : 0);
      const behindZ = fz - Math.cos(yaw) * backDist;
      const behindX = cx + fx - Math.sin(yaw) * backDist;
      _camPos.set(behindX + shakeX, cy + 3.45 + shakeY, behindZ);
      this.camera.position.lerp(_camPos, Math.min(1, dt * 10));

      const aheadZ = fz + 22;
      _targetPos.set(getTrackCenterX(trackId, aheadZ) + fx * 0.45, getTrackElevation(trackId, aheadZ) + 1.15, aheadZ);
      this.camera.lookAt(_targetPos);

      // Move directional sun light along with racer for sharp shadows
      this.sunLight.position.set(cx + 18, cy + 32, fz + 18);
      this.sunLight.target.position.set(cx + fx, cy, fz + 6);

      // Update speed lines around camera
      if (this.speedLines) {
        const mat = this.speedLines.material as THREE.LineBasicMaterial;
        const opacity = focus.boosting
          ? 0.48
          : speedKmh > 250
            ? ((speedKmh - 250) / 140) * 0.25
            : 0;
        mat.opacity = opacity;
        this.speedLines.visible = opacity > 0.01;
        this.speedLines.position.set(cx + fx, cy, fz + (performance.now() % 180) * -0.2);
      }

      // Project floating DOM labels for opponents (throttled slightly for zero overhead)
      this.hudThrottle += dt;
      if (this.onHudFrame && this.hudThrottle >= 0.032) {
        this.hudThrottle = 0;
        const rect = this.container.getBoundingClientRect();
        const labels: ProjectedLabel[] = [];
        for (const r of snap.racers) {
          if (r.id === this.myPlayerId) continue;
          const e = this.racerCars.get(r.id);
          if (!e) continue;
          const dist = r.z - focus.z;
          if (dist < -4 || dist > 120) continue;
          _vec3.copy(e.built.group.position);
          _vec3.y += 2.3;
          _vec3.project(this.camera);
          if (_vec3.z > 1) continue;
          const sx = (_vec3.x * 0.5 + 0.5) * rect.width;
          const sy = (-_vec3.y * 0.5 + 0.5) * rect.height;
          labels.push({
            id: r.id,
            name: r.name,
            placement: r.placement,
            isAi: r.isAi,
            isMe: false,
            x: sx,
            y: sy,
            visible: sx > 20 && sx < rect.width - 20 && sy > 20 && sy < rect.height - 20,
            distanceM: Math.round(dist),
            boosting: r.boosting,
          });
        }
        this.onHudFrame({
          labels,
          speedKmh: Math.round(speedKmh),
          cameraFov: this.currentFov,
        });
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.showroomCar?.dispose();
    for (const entry of this.racerCars.values()) entry.built.dispose();
    this.racerCars.clear();
    this.clearGroup(this.showroomGroup);
    this.clearGroup(this.raceGroup);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
