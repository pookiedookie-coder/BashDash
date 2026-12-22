import * as THREE from 'three';
import { LiveryId, PaintFinish, TrackMeta } from '../../shared/types';

/** Generates crisp procedural asphalt + dashed lane markings + rumble curbs. */
export function createRoadTexture(track: TrackMeta, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base asphalt
  ctx.fillStyle = track.asphaltColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 20 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${v + 40}, ${v + 44}, ${v + 52}, 0.14)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear strips along 4 lanes
  const lanes = [88, 198, 314, 424];
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  lanes.forEach((lx) => {
    ctx.fillRect(lx - 26, 0, 14, 512);
    ctx.fillRect(lx + 12, 0, 14, 512);
  });

  // Left & Right rumble curbs
  const curbW = 24;
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? track.curbA : track.curbB;
    ctx.fillRect(0, y, curbW, 64);
    ctx.fillRect(512 - curbW, y, curbW, 64);
  }

  // Crisp outer edge lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.fillRect(curbW + 4, 0, 6, 512);
  ctx.fillRect(512 - curbW - 10, 0, 6, 512);

  // Center double line
  ctx.fillStyle = track.id === 'metro_night' ? '#f59e0b' : 'rgba(248, 200, 90, 0.88)';
  ctx.fillRect(250, 0, 4, 512);
  ctx.fillRect(258, 0, 4, 512);

  // Lane divider dashes
  ctx.fillStyle = 'rgba(226, 232, 240, 0.68)';
  const dashPositions = [142, 370];
  for (const dx of dashPositions) {
    ctx.fillRect(dx - 3, 24, 6, 150);
    ctx.fillRect(dx - 3, 280, 6, 150);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Generates glowing chevron boost pad texture. */
export function createBoostPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, 0, 256, 512);

  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let y = 70; y < 500; y += 110) {
    ctx.beginPath();
    ctx.moveTo(32, y + 65);
    ctx.lineTo(128, y - 10);
    ctx.lineTo(224, y + 65);
    ctx.stroke();
  }

  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 8;
  for (let y = 70; y < 500; y += 110) {
    ctx.beginPath();
    ctx.moveTo(52, y + 65);
    ctx.lineTo(128, y + 2);
    ctx.lineTo(204, y + 65);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Generates diagonal hazard warning stripe texture. */
export function createHazardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#f59e0b';
  for (let i = -128; i < 384; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 24, 128);
    ctx.lineTo(i + 68, 0);
    ctx.lineTo(i + 44, 0);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Generates checkered start/finish gantry banner texture. */
export function createFinishBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 512; x += size) {
      const dark = (x / size + y / size) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x, y, size, size);
    }
  }

  ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
  ctx.fillRect(0, 44, 512, 40);
  ctx.fillStyle = '#0b0f17';
  ctx.font = 'bold 28px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH LINE', 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Soft radial contact shadow decal beneath grounded vehicles. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 76);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.scale(1, 1.5);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generates car body livery albedo texture mapped onto main hull. */
export function createLiveryTexture(
  paintHex: string,
  accentHex: string,
  livery: LiveryId
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = paintHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = accentHex;
  if (livery === 'stripes') {
    ctx.fillRect(102, 0, 20, 256);
    ctx.fillRect(134, 0, 20, 256);
  } else if (livery === 'flash') {
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(128, 140);
    ctx.lineTo(256, 40);
    ctx.lineTo(256, 95);
    ctx.lineTo(128, 195);
    ctx.lineTo(0, 95);
    ctx.closePath();
    ctx.fill();
  } else if (livery === 'apex') {
    ctx.beginPath();
    ctx.moveTo(128, 10);
    ctx.lineTo(220, 240);
    ctx.lineTo(175, 240);
    ctx.lineTo(128, 110);
    ctx.lineTo(81, 240);
    ctx.lineTo(36, 240);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCarPaintMaterial(
  paintHex: string,
  accentHex: string,
  finish: PaintFinish,
  livery: LiveryId
): THREE.MeshPhysicalMaterial {
  const map = createLiveryTexture(paintHex, accentHex, livery);
  if (finish === 'matte') {
    return new THREE.MeshPhysicalMaterial({
      map,
      roughness: 0.72,
      metalness: 0.12,
      clearcoat: 0.08,
      clearcoatRoughness: 0.65,
    });
  }
  if (finish === 'metallic') {
    return new THREE.MeshPhysicalMaterial({
      map,
      roughness: 0.24,
      metalness: 0.78,
      clearcoat: 0.92,
      clearcoatRoughness: 0.09,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
}

/** Showroom floor concentric turntable texture. */
export function createShowroomFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, 512, 512);

  // Brushed radial gradient
  const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  grad.addColorStop(0, '#1f2738');
  grad.addColorStop(0.65, '#131926');
  grad.addColorStop(1, '#0b0f17');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural grid rings
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 2;
  [120, 175, 224].forEach((r) => {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Amber accent notch marks
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 168, 256 + Math.sin(a) * 168);
    ctx.lineTo(256 + Math.cos(a) * 182, 256 + Math.sin(a) * 182);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
