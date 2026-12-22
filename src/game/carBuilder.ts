import * as THREE from 'three';
import { GLOW_HEX, RimId, SpoilerId, VehicleConfig } from '../../shared/types';
import { createCarPaintMaterial, createContactShadowTexture } from './materials';

export interface BuiltVehicle {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  frontPivots: THREE.Group[];
  flameMeshes: THREE.Mesh[];
  underglowMesh: THREE.Mesh | null;
  dispose: () => void;
}

const sharedContactShadow = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (!tex) tex = createContactShadowTexture();
    return tex;
  };
})();

function getRimStyle(rims: RimId): { color: number; metalness: number; roughness: number } {
  switch (rims) {
    case 'carbon':
      return { color: 0x1e242c, metalness: 0.45, roughness: 0.35 };
    case 'gold_rally':
      return { color: 0xd4a017, metalness: 0.88, roughness: 0.25 };
    case 'deep_dish':
      return { color: 0xe2e8f0, metalness: 0.95, roughness: 0.14 };
    default:
      return { color: 0xbac4d4, metalness: 0.82, roughness: 0.22 };
  }
}

function addSpoiler(
  parent: THREE.Group,
  spoiler: SpoilerId,
  accentMat: THREE.MeshStandardMaterial,
  darkTrimMat: THREE.MeshStandardMaterial,
  yBase: number,
  zPos: number,
  width: number
) {
  if (spoiler === 'none') return;

  if (spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, 0.08, 0.24), accentMat);
    lip.position.set(0, yBase + 0.05, zPos + 0.04);
    lip.rotation.x = -0.25;
    parent.add(lip);
    return;
  }

  const wingHeight = spoiler === 'twin' ? 0.56 : 0.38;
  const wingWidth = spoiler === 'twin' ? width * 1.12 : width * 1.02;

  // Struts
  [-0.52, 0.52].forEach((sx) => {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, wingHeight, 0.28), darkTrimMat);
    strut.position.set(sx, yBase + wingHeight * 0.5, zPos);
    strut.rotation.x = -0.18;
    strut.castShadow = true;
    parent.add(strut);
  });

  // Main airfoil blade
  const blade = new THREE.Mesh(new THREE.BoxGeometry(wingWidth, 0.07, 0.36), accentMat);
  blade.position.set(0, yBase + wingHeight, zPos - 0.06);
  blade.rotation.x = 0.12;
  blade.castShadow = true;
  parent.add(blade);

  // Side endplates
  [-wingWidth / 2, wingWidth / 2].forEach((ex) => {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.44), darkTrimMat);
    plate.position.set(ex, yBase + wingHeight - 0.03, zPos - 0.05);
    parent.add(plate);
  });

  if (spoiler === 'twin') {
    const lowerBlade = new THREE.Mesh(new THREE.BoxGeometry(wingWidth * 0.92, 0.06, 0.24), darkTrimMat);
    lowerBlade.position.set(0, yBase + wingHeight * 0.58, zPos - 0.02);
    parent.add(lowerBlade);
  }
}

/**
 * Builds a composite multi-part procedural 3D racing vehicle oriented facing +Z
 * (forward along track). Ground contact at y = 0.
 */
export function buildVehicle(config: VehicleConfig): BuiltVehicle {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const frontPivots: THREE.Group[] = [];
  const flameMeshes: THREE.Mesh[] = [];

  const bodyMat = createCarPaintMaterial(
    config.paintColor,
    config.accentColor,
    config.finish,
    config.livery
  );
  const accentMat = new THREE.MeshStandardMaterial({
    color: config.accentColor,
    roughness: 0.35,
    metalness: 0.45,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x11161f,
    roughness: 0.72,
    metalness: 0.18,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfff2c2,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xef4444,
    emissiveIntensity: 2.5,
    roughness: 0.15,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimStyle = getRimStyle(config.rims);
  const rimMat = new THREE.MeshStandardMaterial(rimStyle);
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.28,
    metalness: 0.9,
  });

  // Soft grounded contact shadow
  const shadowGeo = new THREE.PlaneGeometry(2.8, 5.4);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: sharedContactShadow(),
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  group.add(shadowPlane);

  // Chassis geometry specs per class
  let bodyWidth = 1.98;
  let wheelRadius = 0.36;
  let wheelWidth = 0.28;
  let frontZ = 1.38;
  let rearZ = -1.36;
  let trackX = 0.95;
  let spoilerY = 0.9;
  let spoilerZ = -2.02;

  if (config.chassis === 'apex_f1') {
    bodyWidth = 1.65;
    wheelRadius = 0.38;
    wheelWidth = 0.34;
    frontZ = 1.65;
    rearZ = -1.45;
    trackX = 1.06;
    spoilerY = 0.72;
    spoilerZ = -2.18;

    // Narrow nose & monocoque tub
    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 3.3), bodyMat);
    tub.position.set(0, 0.42, -0.1);
    tub.castShadow = true;
    group.add(tub);

    // Tapered front nosecone
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 1.35), bodyMat);
    nose.position.set(0, 0.32, 1.82);
    nose.rotation.x = 0.14;
    nose.castShadow = true;
    group.add(nose);

    // Wide front wing
    const fWing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.07, 0.48), accentMat);
    fWing.position.set(0, 0.18, 2.26);
    fWing.castShadow = true;
    group.add(fWing);

    // Sidepods
    [-0.68, 0.68].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 1.85), bodyMat);
      pod.position.set(sx, 0.38, -0.2);
      pod.castShadow = true;
      group.add(pod);
    });

    // Airbox & roll hoop
    const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.9), accentMat);
    airbox.position.set(0, 0.82, -0.42);
    airbox.castShadow = true;
    group.add(airbox);

    // Driver helmet + visor
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), headlightMat);
    helmet.position.set(0, 0.78, 0.2);
    group.add(helmet);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.62), darkTrimMat);
    halo.position.set(0, 0.84, 0.35);
    group.add(halo);
  } else if (config.chassis === 'torque_muscle') {
    bodyWidth = 2.08;
    wheelRadius = 0.39;
    wheelWidth = 0.32;
    frontZ = 1.48;
    rearZ = -1.35;
    trackX = 0.99;
    spoilerY = 0.98;
    spoilerZ = -2.1;

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.56, 4.55), bodyMat);
    lower.position.set(0, 0.55, 0);
    lower.castShadow = true;
    group.add(lower);

    // Muscular hood bulge + blower scoop
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.95), accentMat);
    scoop.position.set(0, 0.89, 1.0);
    scoop.castShadow = true;
    group.add(scoop);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.1), darkTrimMat);
    intake.position.set(0, 0.91, 1.46);
    group.add(intake);

    // Boxy fastback cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 1.95), bodyMat);
    cabin.position.set(0, 1.05, -0.35);
    cabin.castShadow = true;
    group.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.42, 0.08), glassMat);
    windshield.position.set(0, 1.06, 0.64);
    windshield.rotation.x = -0.32;
    group.add(windshield);

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 0.08), glassMat);
    rearGlass.position.set(0, 1.05, -1.34);
    rearGlass.rotation.x = 0.36;
    group.add(rearGlass);
  } else if (config.chassis === 'rally_spec') {
    bodyWidth = 1.96;
    wheelRadius = 0.41;
    wheelWidth = 0.3;
    frontZ = 1.32;
    rearZ = -1.28;
    trackX = 0.96;
    spoilerY = 1.24;
    spoilerZ = -1.96;

    // Lifted hatchback body
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.58, 4.18), bodyMat);
    lower.position.set(0, 0.62, 0);
    lower.castShadow = true;
    group.add(lower);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.6, 2.2), bodyMat);
    cabin.position.set(0, 1.18, -0.35);
    cabin.castShadow = true;
    group.add(cabin);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.42, 1.96), glassMat);
    glassBand.position.set(0, 1.18, -0.32);
    group.add(glassBand);

    // Roof rally light pod
    const podBar = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.14, 0.24), darkTrimMat);
    podBar.position.set(0, 1.54, 0.5);
    group.add(podBar);
    [-0.42, -0.14, 0.14, 0.42].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 10), headlightMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 1.54, 0.62);
      group.add(lamp);
    });

    // Rear mudflaps
    [-0.84, 0.84].forEach((mx) => {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.06), accentMat);
      flap.position.set(mx, 0.28, rearZ - 0.38);
      group.add(flap);
    });
  } else {
    // Interceptor GT (default balanced supercar coupe)
    bodyWidth = 2.02;
    wheelRadius = 0.36;
    wheelWidth = 0.3;
    frontZ = 1.4;
    rearZ = -1.38;
    trackX = 0.96;
    spoilerY = 0.88;
    spoilerZ = -2.04;

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.48, 4.38), bodyMat);
    lower.position.set(0, 0.48, 0);
    lower.castShadow = true;
    group.add(lower);

    // Front splitter
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 0.55), darkTrimMat);
    splitter.position.set(0, 0.22, 2.06);
    group.add(splitter);

    // Sleek sculpted canopy
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.46, 1.98), glassMat);
    cabin.position.set(0, 0.92, -0.22);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 1.24), bodyMat);
    roof.position.set(0, 1.14, -0.28);
    group.add(roof);

    // Rear diffuser fins
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.34), darkTrimMat);
    diffuser.position.set(0, 0.28, -2.08);
    group.add(diffuser);
  }

  // Headlights & Taillights
  const lightZ = config.chassis === 'apex_f1' ? 1.52 : config.chassis === 'rally_spec' ? 2.1 : 2.18;
  const tailZ = config.chassis === 'apex_f1' ? -1.78 : config.chassis === 'rally_spec' ? -2.1 : -2.2;
  const lightSpread = config.chassis === 'apex_f1' ? 0.42 : 0.68;

  [-lightSpread, lightSpread].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.08), headlightMat);
    hl.position.set(lx, 0.56, lightZ);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.08), taillightMat);
    tl.position.set(lx, 0.6, tailZ);
    group.add(tl);
  });

  // Spoiler
  addSpoiler(group, config.spoiler, accentMat, darkTrimMat, spoilerY, spoilerZ, bodyWidth);

  // Twin Exhaust Pipes + Nitro Flames
  [-0.4, 0.4].forEach((ex) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.28, 12), exhaustMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.3, tailZ - 0.04);
    group.add(pipe);

    const glowHex = GLOW_HEX[config.glowColor] ?? '#f59e0b';
    const flameMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.9,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.85, 8), flameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(ex, 0.3, tailZ - 0.56);
    flame.visible = false;
    group.add(flame);
    flameMeshes.push(flame);
  });

  // Underglow strip (when enabled)
  let underglowMesh: THREE.Mesh | null = null;
  const glowHex = GLOW_HEX[config.glowColor];
  if (glowHex) {
    const glowMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    underglowMesh = new THREE.Mesh(new THREE.PlaneGeometry(bodyWidth * 1.15, 4.1), glowMat);
    underglowMesh.rotation.x = -Math.PI / 2;
    underglowMesh.position.y = 0.045;
    group.add(underglowMesh);
  }

  // Wheels (front pair inside steering pivots)
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, wheelWidth + 0.03, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.24, wheelRadius * 0.24, wheelWidth + 0.06, 8);
  hubGeo.rotateZ(Math.PI / 2);

  const wheelCoords = [
    { x: -trackX, z: frontZ, isFront: true },
    { x: trackX, z: frontZ, isFront: true },
    { x: -trackX, z: rearZ, isFront: false },
    { x: trackX, z: rearZ, isFront: false },
  ];

  wheelCoords.forEach((wc) => {
    const wheelMesh = new THREE.Mesh(tireGeo, tireMat);
    wheelMesh.castShadow = true;

    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    const hubMesh = new THREE.Mesh(hubGeo, accentMat);
    wheelMesh.add(rimMesh);
    wheelMesh.add(hubMesh);

    if (wc.isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wheelRadius, wc.z);
      pivot.add(wheelMesh);
      group.add(pivot);
      frontPivots.push(pivot);
    } else {
      wheelMesh.position.set(wc.x, wheelRadius, wc.z);
      group.add(wheelMesh);
    }
    wheels.push(wheelMesh);
  });

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          if ('map' in mat && mat.map && mat.map !== sharedContactShadow()) {
            (mat.map as THREE.Texture).dispose();
          }
          mat.dispose();
        }
      }
    });
  };

  return { group, wheels, frontPivots, flameMeshes, underglowMesh, dispose };
}
