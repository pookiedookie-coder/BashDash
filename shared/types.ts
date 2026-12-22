export type ChassisId = 'interceptor' | 'apex_f1' | 'torque_muscle' | 'rally_spec';
export type PaintFinish = 'metallic' | 'matte' | 'gloss';
export type LiveryId = 'clean' | 'stripes' | 'flash' | 'apex';
export type SpoilerId = 'none' | 'lip' | 'gt_wing' | 'twin';
export type RimId = 'alloy' | 'deep_dish' | 'carbon' | 'gold_rally';
export type GlowId = 'off' | 'amber' | 'cyan' | 'crimson' | 'emerald';
export type TrackId = 'coastal_sunset' | 'alpine_dawn' | 'metro_night';
export type RoomPhase = 'waiting' | 'countdown' | 'racing' | 'finished';

export interface VehicleConfig {
  vehicleName: string;
  chassis: ChassisId;
  paintColor: string;
  accentColor: string;
  finish: PaintFinish;
  livery: LiveryId;
  spoiler: SpoilerId;
  rims: RimId;
  glowColor: GlowId;
}

export interface VehicleStats {
  topSpeedKmh: number;
  acceleration: number; // 1..100 rating
  handling: number; // 1..100 rating
  nitroPower: number; // 1..100 rating
}

export interface ChassisMeta {
  id: ChassisId;
  name: string;
  role: string;
  baseStats: VehicleStats;
}

export interface TrackMeta {
  id: TrackId;
  name: string;
  lengthMeters: number;
  lapCount: number;
  roadHalfWidth: number;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  groundColor: string;
  asphaltColor: string;
  curbA: string;
  curbB: string;
  ambientHex: string;
  sunHex: string;
  accentHex: string;
  timeLabel: string;
  difficulty: 'Fast' | 'Technical' | 'Pro';
}

export interface TrackPropItem {
  id: string;
  z: number;
  laneX: number; // offset from center in meters
  width: number;
  kind: 'boost' | 'hazard';
}

export interface RacerState {
  id: string;
  name: string;
  isAi: boolean;
  isHost: boolean;
  ready: boolean;
  vehicle: VehicleConfig;
  x: number; // lateral meters from track center
  z: number; // forward distance meters (0..trackLength)
  vx: number;
  speed: number; // m/s
  steerAngle: number;
  nitro: number; // 0..100
  boosting: boolean;
  slipstream: boolean;
  hitFlash: number; // seconds remaining
  topSpeedKmh: number;
  score: number;
  placement: number;
  currentLap: number;
  lapTimesMs: number[];
  bestLapMs: number | null;
  lastLapStartMs: number;
  finishTimeMs: number | null;
  connected: boolean;
}

export interface CrossingEvent {
  id: string;
  racerId: string;
  driverName: string;
  paintColor: string;
  kind: 'lap' | 'finish';
  lapNumber: number;
  lapTimeMs: number;
  totalTimeMs: number;
  placement: number;
  isBestLap: boolean;
  isAi: boolean;
  timestampMs: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  trackId: TrackId;
  phase: RoomPhase;
  playerCount: number;
  maxPlayers: number;
  humanCount: number;
  withAi: boolean;
}

export interface RoomSnapshot {
  id: string;
  name: string;
  trackId: TrackId;
  phase: RoomPhase;
  countdownRemaining: number; // seconds
  elapsedMs: number;
  withAi: boolean;
  racers: RacerState[];
  trackLength: number;
  totalLaps: number;
  maxPlayers: number;
  seed: number;
  recentEvents: CrossingEvent[];
}

export interface LeaderboardRecord {
  id: string;
  ownerId?: string;
  driverName: string;
  trackId: TrackId;
  chassis: ChassisId;
  paintColor: string;
  finishTimeMs: number;
  bestLapMs?: number | null;
  lapTimesMs?: number[];
  topSpeedKmh: number;
  score: number;
  placement: number;
  roomId: string;
  createdAtMs: number;
  source: 'cloud' | 'session';
}

export interface PlayerInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  nitro: boolean;
}

export type ClientToServerMessage =
  | {
      type: 'room:join';
      roomId?: string;
      roomName?: string;
      trackId: TrackId;
      withAi: boolean;
      playerName: string;
      vehicle: VehicleConfig;
      clientId?: string;
    }
  | { type: 'room:leave' }
  | { type: 'room:start' }
  | { type: 'room:rematch'; trackId?: TrackId; withAi?: boolean }
  | { type: 'room:config'; trackId?: TrackId; withAi?: boolean }
  | { type: 'player:ready'; ready: boolean }
  | { type: 'player:vehicle'; vehicle: VehicleConfig; playerName: string }
  | { type: 'player:input'; input: PlayerInput }
  | { type: 'rooms:list' };

export type ServerToClientMessage =
  | { type: 'welcome'; playerId: string; rooms: RoomSummary[]; sessionLeaderboard: LeaderboardRecord[] }
  | { type: 'rooms:update'; rooms: RoomSummary[] }
  | { type: 'room:snapshot'; snapshot: RoomSnapshot }
  | { type: 'room:crossing'; event: CrossingEvent }
  | { type: 'room:left' }
  | { type: 'leaderboard:update'; entries: LeaderboardRecord[] }
  | { type: 'error'; message: string };

export const VALIDATION = {
  driverNameMin: 2,
  driverNameMax: 24,
  driverNameRegex: /^[a-zA-Z0-9 _\-]+$/,
  vehicleNameMin: 2,
  vehicleNameMax: 28,
  hexColorRegex: /^#[0-9a-fA-F]{6}$/,
  roomIdRegex: /^[a-zA-Z0-9_\-]+$/,
  finishTimeMinMs: 15000,
  finishTimeMaxMs: 600000,
  topSpeedMinKmh: 50,
  topSpeedMaxKmh: 520,
  scoreMin: 1,
  scoreMax: 50000,
} as const;

export const PAINT_SWATCHES = [
  { name: 'Signal Amber', hex: '#f59e0b' },
  { name: 'Apex Crimson', hex: '#dc2626' },
  { name: 'Glacier White', hex: '#e2e8f0' },
  { name: 'Midnight Slate', hex: '#1e293b' },
  { name: 'Cobalt RS', hex: '#2563eb' },
  { name: 'British Green', hex: '#047857' },
  { name: 'Titanium Silver', hex: '#94a3b8' },
  { name: 'Solar Copper', hex: '#c2410c' },
] as const;

export const ACCENT_SWATCHES = [
  { name: 'Arctic White', hex: '#f8fafc' },
  { name: 'Obsidian', hex: '#0f172a' },
  { name: 'Hazard Gold', hex: '#fbbf24' },
  { name: 'Track Red', hex: '#ef4444' },
  { name: 'Electric Cyan', hex: '#06b6d4' },
  { name: 'Acid Lime', hex: '#84cc16' },
] as const;

export const GLOW_HEX: Record<GlowId, string | null> = {
  off: null,
  amber: '#f59e0b',
  cyan: '#06b6d4',
  crimson: '#ef4444',
  emerald: '#10b981',
};

export const CHASSIS_CATALOG: Record<ChassisId, ChassisMeta> = {
  interceptor: {
    id: 'interceptor',
    name: 'Interceptor GT',
    role: 'Balanced Aero Coupe',
    baseStats: { topSpeedKmh: 332, acceleration: 80, handling: 82, nitroPower: 80 },
  },
  apex_f1: {
    id: 'apex_f1',
    name: 'Apex Formula',
    role: 'Open-Wheel Sprinter',
    baseStats: { topSpeedKmh: 356, acceleration: 88, handling: 90, nitroPower: 72 },
  },
  torque_muscle: {
    id: 'torque_muscle',
    name: 'Torque Charger',
    role: 'Heavy Nitro Bruiser',
    baseStats: { topSpeedKmh: 344, acceleration: 86, handling: 68, nitroPower: 96 },
  },
  rally_spec: {
    id: 'rally_spec',
    name: 'Strata Rally',
    role: 'High-Grip Corner Spec',
    baseStats: { topSpeedKmh: 318, acceleration: 92, handling: 94, nitroPower: 84 },
  },
};

export const TRACKS: Record<TrackId, TrackMeta> = {
  coastal_sunset: {
    id: 'coastal_sunset',
    name: 'Coastal Sunset',
    lengthMeters: 2700,
    lapCount: 3,
    roadHalfWidth: 10.5,
    skyTop: '#1d3252',
    skyHorizon: '#e08950',
    fogColor: '#c97b52',
    fogDensity: 0.0042,
    groundColor: '#2d3b2e',
    asphaltColor: '#1f242c',
    curbA: '#dc2626',
    curbB: '#f1f5f9',
    ambientHex: '#7da0c4',
    sunHex: '#ffcf96',
    accentHex: '#f59e0b',
    timeLabel: 'Golden Hour',
    difficulty: 'Fast',
  },
  alpine_dawn: {
    id: 'alpine_dawn',
    name: 'Alpine Dawn',
    lengthMeters: 3000,
    lapCount: 3,
    roadHalfWidth: 9.8,
    skyTop: '#243c5a',
    skyHorizon: '#bcc9d6',
    fogColor: '#a6b6c7',
    fogDensity: 0.0045,
    groundColor: '#3a4a4e',
    asphaltColor: '#242a33',
    curbA: '#0284c7',
    curbB: '#e2e8f0',
    ambientHex: '#b4cce6',
    sunHex: '#ffe8d1',
    accentHex: '#38bdf8',
    timeLabel: 'Clear Dawn',
    difficulty: 'Technical',
  },
  metro_night: {
    id: 'metro_night',
    name: 'Metro Expressway',
    lengthMeters: 3300,
    lapCount: 3,
    roadHalfWidth: 10.2,
    skyTop: '#070b14',
    skyHorizon: '#1e293b',
    fogColor: '#111827',
    fogDensity: 0.0054,
    groundColor: '#11151d',
    asphaltColor: '#161b24',
    curbA: '#f59e0b',
    curbB: '#334155',
    ambientHex: '#4f6d9a',
    sunHex: '#93c5fd',
    accentHex: '#ef4444',
    timeLabel: 'Midnight Run',
    difficulty: 'Pro',
  },
};

export const DEFAULT_VEHICLE: VehicleConfig = {
  vehicleName: 'Amber GT-01',
  chassis: 'interceptor',
  paintColor: '#f59e0b',
  accentColor: '#0f172a',
  finish: 'metallic',
  livery: 'stripes',
  spoiler: 'gt_wing',
  rims: 'alloy',
  glowColor: 'amber',
};

export function computeVehicleStats(v: VehicleConfig): VehicleStats {
  const base = CHASSIS_CATALOG[v.chassis].baseStats;
  const spoilerBonus =
    v.spoiler === 'gt_wing'
      ? { top: -2, handling: 5, accel: 0, nitro: 0 }
      : v.spoiler === 'twin'
        ? { top: -4, handling: 7, accel: 1, nitro: 0 }
        : v.spoiler === 'lip'
          ? { top: 2, handling: 2, accel: 0, nitro: 0 }
          : { top: 5, handling: -3, accel: 1, nitro: 0 };
  const rimBonus =
    v.rims === 'carbon'
      ? { top: 3, accel: 3, handling: 2 }
      : v.rims === 'gold_rally'
        ? { top: -2, accel: 2, handling: 4 }
        : v.rims === 'deep_dish'
          ? { top: 4, accel: -1, handling: 0 }
          : { top: 1, accel: 1, handling: 1 };
  const nitroBonus = v.glowColor === 'off' ? 0 : 2;
  return {
    topSpeedKmh: Math.min(370, base.topSpeedKmh + spoilerBonus.top + rimBonus.top),
    acceleration: Math.min(100, Math.max(55, base.acceleration + spoilerBonus.accel + rimBonus.accel)),
    handling: Math.min(100, Math.max(55, base.handling + spoilerBonus.handling + rimBonus.handling)),
    nitroPower: Math.min(100, Math.max(55, base.nitroPower + spoilerBonus.nitro + nitroBonus)),
  };
}

/** Smooth deterministic road curve X offset at distance z (meters). */
export function getTrackCenterX(trackId: TrackId, z: number): number {
  if (trackId === 'coastal_sunset') {
    return Math.sin(z * 0.0042) * 28 + Math.sin(z * 0.0017) * 18;
  }
  if (trackId === 'alpine_dawn') {
    return Math.sin(z * 0.0056) * 34 + Math.cos(z * 0.0028) * 16 - 16;
  }
  return Math.sin(z * 0.0048) * 24 + Math.sin(z * 0.0095) * 9;
}

/** Smooth deterministic road elevation Y at distance z (meters). */
export function getTrackElevation(trackId: TrackId, z: number): number {
  if (trackId === 'coastal_sunset') {
    return Math.sin(z * 0.0038) * 3.5;
  }
  if (trackId === 'alpine_dawn') {
    return Math.sin(z * 0.0048) * 7.5 + Math.cos(z * 0.0021) * 3;
  }
  return Math.sin(z * 0.0032) * 2.2;
}

/** Track tangent angle (yaw in XZ plane) for orienting cars and camera. */
export function getTrackSlopeX(trackId: TrackId, z: number): number {
  const dz = 1.5;
  return (getTrackCenterX(trackId, z + dz) - getTrackCenterX(trackId, z - dz)) / (2 * dz);
}

/** Deterministic PRNG for synced track boost pads and hazard blocks. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateTrackProps(trackId: TrackId, seed: number): TrackPropItem[] {
  const meta = TRACKS[trackId];
  const rand = mulberry32(seed);
  const items: TrackPropItem[] = [];
  const laneOffsets = [-6.2, -2.1, 2.1, 6.2];

  // Place boost pads and hazard cones every ~85-115m after start line
  let z = 110;
  let idx = 0;
  while (z < meta.lengthMeters - 120) {
    const laneIdx = Math.floor(rand() * laneOffsets.length);
    const boostX = laneOffsets[laneIdx];
    items.push({
      id: `boost_${idx}`,
      z,
      laneX: boostX,
      width: 3.1,
      kind: 'boost',
    });

    // Add 1 or 2 hazard barriers on different lanes slightly further down
    const hz = z + 42 + Math.floor(rand() * 18);
    if (hz < meta.lengthMeters - 110) {
      const hCount = rand() > 0.55 ? 2 : 1;
      const used = new Set<number>();
      for (let h = 0; h < hCount; h++) {
        let hLane = Math.floor(rand() * laneOffsets.length);
        if (used.has(hLane)) hLane = (hLane + 1) % laneOffsets.length;
        used.add(hLane);
        items.push({
          id: `hazard_${idx}_${h}`,
          z: hz,
          laneX: laneOffsets[hLane],
          width: 2.3,
          kind: 'hazard',
        });
      }
    }

    z += 95 + Math.floor(rand() * 35);
    idx++;
  }
  return items;
}

export function sanitizeDriverName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 _\-]/g, '').trim().slice(0, VALIDATION.driverNameMax);
  return cleaned.length >= VALIDATION.driverNameMin ? cleaned : 'Racer';
}

export function sanitizeVehicleConfig(raw: Partial<VehicleConfig> | undefined): VehicleConfig {
  const fallback = DEFAULT_VEHICLE;
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const chassis: ChassisId =
    raw.chassis && raw.chassis in CHASSIS_CATALOG ? raw.chassis : fallback.chassis;
  const finish: PaintFinish =
    raw.finish === 'metallic' || raw.finish === 'matte' || raw.finish === 'gloss'
      ? raw.finish
      : fallback.finish;
  const livery: LiveryId =
    raw.livery === 'clean' || raw.livery === 'stripes' || raw.livery === 'flash' || raw.livery === 'apex'
      ? raw.livery
      : fallback.livery;
  const spoiler: SpoilerId =
    raw.spoiler === 'none' || raw.spoiler === 'lip' || raw.spoiler === 'gt_wing' || raw.spoiler === 'twin'
      ? raw.spoiler
      : fallback.spoiler;
  const rims: RimId =
    raw.rims === 'alloy' || raw.rims === 'deep_dish' || raw.rims === 'carbon' || raw.rims === 'gold_rally'
      ? raw.rims
      : fallback.rims;
  const glowColor: GlowId =
    raw.glowColor === 'off' ||
    raw.glowColor === 'amber' ||
    raw.glowColor === 'cyan' ||
    raw.glowColor === 'crimson' ||
    raw.glowColor === 'emerald'
      ? raw.glowColor
      : fallback.glowColor;
  const paintColor =
    typeof raw.paintColor === 'string' && VALIDATION.hexColorRegex.test(raw.paintColor)
      ? raw.paintColor
      : fallback.paintColor;
  const accentColor =
    typeof raw.accentColor === 'string' && VALIDATION.hexColorRegex.test(raw.accentColor)
      ? raw.accentColor
      : fallback.accentColor;
  const vehicleNameRaw = typeof raw.vehicleName === 'string' ? raw.vehicleName.trim().slice(0, VALIDATION.vehicleNameMax) : '';
  const vehicleName = vehicleNameRaw.length >= VALIDATION.vehicleNameMin ? vehicleNameRaw : fallback.vehicleName;

  return {
    vehicleName,
    chassis,
    paintColor,
    accentColor,
    finish,
    livery,
    spoiler,
    rims,
    glowColor,
  };
}

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function ordinalRank(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}
