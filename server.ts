import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ClientToServerMessage,
  computeVehicleStats,
  CrossingEvent,
  DEFAULT_VEHICLE,
  generateTrackProps,
  LeaderboardRecord,
  PlayerInput,
  RacerState,
  RoomSnapshot,
  RoomSummary,
  sanitizeDriverName,
  sanitizeVehicleConfig,
  ServerToClientMessage,
  TrackId,
  TrackPropItem,
  TRACKS,
  VehicleConfig,
} from './shared/types';

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 8;
const TICK_RATE_HZ = 20;
const TICK_DT = 1 / TICK_RATE_HZ;

const AI_ROSTER: Array<{ name: string; vehicle: VehicleConfig; skill: number }> = [
  {
    name: 'AI Kestrel',
    skill: 0.91,
    vehicle: {
      vehicleName: 'Kestrel R9',
      chassis: 'apex_f1',
      paintColor: '#dc2626',
      accentColor: '#f8fafc',
      finish: 'gloss',
      livery: 'flash',
      spoiler: 'gt_wing',
      rims: 'carbon',
      glowColor: 'crimson',
    },
  },
  {
    name: 'AI Cobalt',
    skill: 0.87,
    vehicle: {
      vehicleName: 'Cobalt RS',
      chassis: 'interceptor',
      paintColor: '#2563eb',
      accentColor: '#f8fafc',
      finish: 'metallic',
      livery: 'stripes',
      spoiler: 'lip',
      rims: 'alloy',
      glowColor: 'cyan',
    },
  },
  {
    name: 'AI Torque',
    skill: 0.83,
    vehicle: {
      vehicleName: 'Torque V8',
      chassis: 'torque_muscle',
      paintColor: '#1e293b',
      accentColor: '#fbbf24',
      finish: 'matte',
      livery: 'apex',
      spoiler: 'twin',
      rims: 'deep_dish',
      glowColor: 'amber',
    },
  },
  {
    name: 'AI Ridge',
    skill: 0.79,
    vehicle: {
      vehicleName: 'Strata Spec',
      chassis: 'rally_spec',
      paintColor: '#047857',
      accentColor: '#fbbf24',
      finish: 'gloss',
      livery: 'stripes',
      spoiler: 'gt_wing',
      rims: 'gold_rally',
      glowColor: 'emerald',
    },
  },
];

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomId: string | null;
  lastInput: PlayerInput;
  lastInputTime: number;
}

interface InternalRoom {
  id: string;
  name: string;
  trackId: TrackId;
  phase: 'waiting' | 'countdown' | 'racing' | 'finished';
  withAi: boolean;
  seed: number;
  props: TrackPropItem[];
  countdownRemaining: number;
  elapsedMs: number;
  racers: Map<string, RacerState>;
  hitCooldowns: Map<string, Set<string>>; // racerId -> propIds triggered
  aiSkills: Map<string, number>;
  recentEvents: CrossingEvent[];
  createdAt: number;
  finishedAt: number | null;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, InternalRoom>();
const sessionLeaderboard: LeaderboardRecord[] = [];
const LEADERBOARD_FILE = path.resolve(process.cwd(), '.apex-session-board.json');

// Load previous local session records if present so restarts preserve live history
try {
  if (fs.existsSync(LEADERBOARD_FILE)) {
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      sessionLeaderboard.push(...parsed.slice(0, 100));
    }
  }
} catch {
  // Ignore corrupted cache file
}

function saveSessionLeaderboard() {
  try {
    fs.writeFile(LEADERBOARD_FILE, JSON.stringify(sessionLeaderboard.slice(0, 100)), () => {});
  } catch {
    // Non-fatal
  }
}

function send(ws: WebSocket, msg: ServerToClientMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'GP-';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function isValidTrackId(t: unknown): t is TrackId {
  return t === 'coastal_sunset' || t === 'alpine_dawn' || t === 'metro_night';
}

function getRoomSummaries(): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const r of rooms.values()) {
    let humans = 0;
    for (const rc of r.racers.values()) {
      if (!rc.isAi && rc.connected) humans++;
    }
    if (humans === 0) continue;
    list.push({
      id: r.id,
      name: r.name,
      trackId: r.trackId,
      phase: r.phase,
      playerCount: r.racers.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      humanCount: humans,
      withAi: r.withAi,
    });
  }
  return list.sort((a, b) => b.humanCount - a.humanCount).slice(0, 12);
}

function broadcastRoomsList() {
  const summary = getRoomSummaries();
  const payload: ServerToClientMessage = { type: 'rooms:update', rooms: summary };
  for (const c of clients.values()) {
    send(c.ws, payload);
  }
}

function broadcastLeaderboard() {
  const payload: ServerToClientMessage = {
    type: 'leaderboard:update',
    entries: sessionLeaderboard.slice(0, 50),
  };
  for (const c of clients.values()) {
    send(c.ws, payload);
  }
}

function serializeRoom(room: InternalRoom): RoomSnapshot {
  const racers = Array.from(room.racers.values()).sort((a, b) => a.placement - b.placement);
  const track = TRACKS[room.trackId];
  return {
    id: room.id,
    name: room.name,
    trackId: room.trackId,
    phase: room.phase,
    countdownRemaining: Math.max(0, Number(room.countdownRemaining.toFixed(2))),
    elapsedMs: Math.round(room.elapsedMs),
    withAi: room.withAi,
    racers,
    trackLength: track.lengthMeters,
    totalLaps: track.lapCount,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    seed: room.seed,
    recentEvents: room.recentEvents.slice(-8),
  };
}

function broadcastCrossingEvent(room: InternalRoom, event: CrossingEvent) {
  room.recentEvents.push(event);
  if (room.recentEvents.length > 16) room.recentEvents.shift();
  const payload: ServerToClientMessage = { type: 'room:crossing', event };
  for (const c of clients.values()) {
    if (c.roomId === room.id) send(c.ws, payload);
  }
}

function broadcastRoomSnapshot(room: InternalRoom) {
  const snapshot = serializeRoom(room);
  const payload: ServerToClientMessage = { type: 'room:snapshot', snapshot };
  for (const c of clients.values()) {
    if (c.roomId === room.id) send(c.ws, payload);
  }
}

function gridPosition(index: number): { x: number; z: number } {
  const laneX = [-5.1, -1.7, 1.7, 5.1];
  const col = index % 4;
  const row = Math.floor(index / 4);
  return {
    x: laneX[col] + (row % 2 === 1 ? 0.5 : 0),
    z: Math.max(0, 4 - row * 6.5),
  };
}

function syncAiRacers(room: InternalRoom) {
  // Remove existing AI if disabled
  if (!room.withAi) {
    for (const [id, r] of room.racers.entries()) {
      if (r.isAi) {
        room.racers.delete(id);
        room.aiSkills.delete(id);
        room.hitCooldowns.delete(id);
      }
    }
    return;
  }

  // Keep total grid up to 4 racers when withAi is enabled
  const desiredTotal = 4;
  const existingAiIds = Array.from(room.racers.values())
    .filter((r) => r.isAi)
    .map((r) => r.id);

  const humanCount = Array.from(room.racers.values()).filter((r) => !r.isAi).length;
  const desiredAiCount = Math.max(0, Math.min(AI_ROSTER.length, desiredTotal - humanCount));

  while (existingAiIds.length > desiredAiCount) {
    const id = existingAiIds.pop()!;
    room.racers.delete(id);
    room.aiSkills.delete(id);
    room.hitCooldowns.delete(id);
  }

  let rosterIdx = existingAiIds.length;
  while (existingAiIds.length < desiredAiCount && rosterIdx < AI_ROSTER.length) {
    const bot = AI_ROSTER[rosterIdx];
    const id = `ai_${rosterIdx}_${room.id}`;
    const gp = gridPosition(room.racers.size);
    const botRacer: RacerState = {
      id,
      name: bot.name,
      isAi: true,
      isHost: false,
      ready: true,
      vehicle: { ...bot.vehicle },
      x: gp.x,
      z: gp.z,
      vx: 0,
      speed: 0,
      steerAngle: 0,
      nitro: 65,
      boosting: false,
      slipstream: false,
      hitFlash: 0,
      topSpeedKmh: 0,
      score: 0,
      placement: room.racers.size + 1,
      currentLap: 1,
      lapTimesMs: [],
      bestLapMs: null,
      lastLapStartMs: 0,
      finishTimeMs: null,
      connected: true,
    };
    room.racers.set(id, botRacer);
    room.aiSkills.set(id, bot.skill);
    room.hitCooldowns.set(id, new Set());
    existingAiIds.push(id);
    rosterIdx++;
  }
}

function resetRacersToGrid(room: InternalRoom) {
  room.seed = Math.floor(Math.random() * 999999) + 1;
  room.props = generateTrackProps(room.trackId, room.seed);
  room.hitCooldowns.clear();
  room.recentEvents = [];
  let idx = 0;
  for (const racer of room.racers.values()) {
    const gp = gridPosition(idx++);
    racer.x = gp.x;
    racer.z = gp.z;
    racer.vx = 0;
    racer.speed = 0;
    racer.steerAngle = 0;
    racer.nitro = 60;
    racer.boosting = false;
    racer.slipstream = false;
    racer.hitFlash = 0;
    racer.topSpeedKmh = 0;
    racer.score = 0;
    racer.placement = idx;
    racer.currentLap = 1;
    racer.lapTimesMs = [];
    racer.bestLapMs = null;
    racer.lastLapStartMs = 0;
    racer.finishTimeMs = null;
    room.hitCooldowns.set(racer.id, new Set());
  }
}

function reassignHost(room: InternalRoom) {
  let hasHost = false;
  for (const r of room.racers.values()) {
    if (!r.isAi && r.connected && r.isHost) {
      hasHost = true;
      break;
    }
  }
  if (!hasHost) {
    for (const r of room.racers.values()) {
      if (!r.isAi && r.connected) {
        r.isHost = true;
        break;
      }
    }
  }
}

function leaveCurrentRoom(client: ConnectedClient) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;

  room.racers.delete(client.id);
  room.hitCooldowns.delete(client.id);

  let humans = 0;
  for (const r of room.racers.values()) {
    if (!r.isAi && r.connected) humans++;
  }

  if (humans === 0) {
    rooms.delete(room.id);
  } else {
    reassignHost(room);
    if (room.phase === 'waiting') syncAiRacers(room);
    broadcastRoomSnapshot(room);
  }
  broadcastRoomsList();
}

function computeAiInput(room: InternalRoom, racer: RacerState, dt: number): PlayerInput {
  const skill = room.aiSkills.get(racer.id) ?? 0.85;
  const track = TRACKS[room.trackId];
  let targetX = Math.sin(room.elapsedMs * 0.0005 + (racer.id.charCodeAt(3) || 1)) * (track.roadHalfWidth * 0.45);

  // Look ahead for hazards to dodge and boost pads to hit
  let nearestHazard: TrackPropItem | null = null;
  let nearestBoost: TrackPropItem | null = null;

  for (const p of room.props) {
    const dz = p.z - racer.z;
    if (dz < 4 || dz > 58) continue;
    if (p.kind === 'hazard' && Math.abs(p.laneX - racer.x) < p.width + 1.1) {
      if (!nearestHazard || dz < nearestHazard.z - racer.z) nearestHazard = p;
    } else if (p.kind === 'boost' && dz < 42) {
      if (!nearestBoost || dz < nearestBoost.z - racer.z) nearestBoost = p;
    }
  }

  if (nearestHazard) {
    const escapeRight = nearestHazard.laneX < 0 ? 1 : -1;
    targetX = Math.max(-track.roadHalfWidth + 2, Math.min(track.roadHalfWidth - 2, nearestHazard.laneX + escapeRight * 4.4));
  } else if (nearestBoost) {
    targetX = nearestBoost.laneX;
  }

  const diff = targetX - racer.x;
  const nitroReady = racer.nitro > 45 && !nearestHazard && skill > 0.8 && Math.random() < dt * 2.5;
  return {
    throttle: true,
    brake: false,
    left: diff < -0.5,
    right: diff > 0.5,
    nitro: nitroReady || (racer.boosting && racer.nitro > 12),
  };
}

function recordSessionEntry(room: InternalRoom, racer: RacerState) {
  if (racer.isAi || racer.finishTimeMs === null) return;
  const entry: LeaderboardRecord = {
    id: generateId('lb'),
    driverName: racer.name,
    trackId: room.trackId,
    chassis: racer.vehicle.chassis,
    paintColor: racer.vehicle.paintColor,
    finishTimeMs: Math.round(racer.finishTimeMs),
    bestLapMs: racer.bestLapMs ? Math.round(racer.bestLapMs) : null,
    lapTimesMs: racer.lapTimesMs.map((t) => Math.round(t)),
    topSpeedKmh: Math.round(Math.max(50, racer.topSpeedKmh)),
    score: Math.round(Math.max(1, racer.score)),
    placement: racer.placement,
    roomId: room.id,
    createdAtMs: Date.now(),
    source: 'session',
  };
  sessionLeaderboard.push(entry);
  sessionLeaderboard.sort((a, b) => a.finishTimeMs - b.finishTimeMs);
  if (sessionLeaderboard.length > 100) sessionLeaderboard.length = 100;
  saveSessionLeaderboard();
  broadcastLeaderboard();
}

function stepRoom(room: InternalRoom, dt: number) {
  if (room.phase === 'countdown') {
    room.countdownRemaining -= dt;
    if (room.countdownRemaining <= 0) {
      room.countdownRemaining = 0;
      room.phase = 'racing';
      room.elapsedMs = 0;
      broadcastRoomsList();
    }
    broadcastRoomSnapshot(room);
    return;
  }

  if (room.phase !== 'racing') return;

  const track = TRACKS[room.trackId];
  room.elapsedMs += dt * 1000;

  const racerList = Array.from(room.racers.values());
  let allHumansFinished = true;
  let allRacersFinished = true;

  for (const r of racerList) {
    if (r.finishTimeMs !== null) {
      // Gentle coast after finish line
      r.speed = Math.max(0, r.speed - 24 * dt);
      r.z += r.speed * dt;
      r.boosting = false;
      continue;
    }

    if (!r.isAi && r.connected) allHumansFinished = false;
    allRacersFinished = false;

    const stats = computeVehicleStats(r.vehicle);
    const aiSkill = r.isAi ? room.aiSkills.get(r.id) ?? 0.85 : 1.0;

    let input: PlayerInput;
    if (r.isAi) {
      input = computeAiInput(room, r, dt);
    } else {
      const client = clients.get(r.id);
      if (client && Date.now() - client.lastInputTime < 1500) {
        input = client.lastInput;
      } else {
        input = { throttle: false, brake: false, left: false, right: false, nitro: false };
      }
    }

    // Slipstream check behind any car ahead within 24m and 2.1m laterally
    let drafting = false;
    for (const other of racerList) {
      if (other.id === r.id) continue;
      const dz = other.z - r.z;
      if (dz > 5 && dz < 26 && Math.abs(other.x - r.x) < 2.2) {
        drafting = true;
        break;
      }
    }
    r.slipstream = drafting;

    const maxSpeedMs = ((stats.topSpeedKmh / 3.6) * (r.isAi ? 0.84 + (aiSkill - 0.78) * 0.65 : 1.0));
    const accelMs2 = 24 + (stats.acceleration / 100) * 18;
    const handlingFactor = 0.78 + (stats.handling / 100) * 0.48;
    const nitroBoostMs = 20 + (stats.nitroPower / 100) * 12;

    if (input.nitro && r.nitro > 4 && (input.throttle || r.speed > 15)) {
      r.boosting = true;
      r.nitro = Math.max(0, r.nitro - 28 * dt);
    } else {
      r.boosting = false;
      r.nitro = Math.min(100, r.nitro + (drafting ? 11 : 4.5) * dt);
    }

    const effectiveMax = maxSpeedMs + (r.boosting ? nitroBoostMs : 0) + (drafting ? 7.5 : 0);

    if (input.throttle) {
      const boostMul = r.boosting ? 1.6 : 1.0;
      r.speed += accelMs2 * boostMul * dt;
    } else if (input.brake) {
      r.speed -= 42 * dt;
    } else {
      r.speed -= 12 * dt;
    }

    // Speed clamp & off-road gravel drag
    const offRoad = Math.abs(r.x) > track.roadHalfWidth - 0.5;
    if (offRoad) {
      r.speed *= 1 - 0.55 * dt;
      if (r.speed > maxSpeedMs * 0.68) r.speed = Math.max(maxSpeedMs * 0.68, r.speed - 28 * dt);
    }

    if (r.speed > effectiveMax) r.speed -= (r.speed - effectiveMax) * 3.5 * dt;
    if (r.speed < 0) r.speed = 0;

    // Lateral steering physics
    const steerDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    r.steerAngle = r.steerAngle + (steerDir - r.steerAngle) * Math.min(1, 10 * dt);
    const speedRatio = Math.min(1, r.speed / 28);
    const targetVx = r.steerAngle * (16.5 * handlingFactor) * (0.28 + 0.72 * speedRatio);
    r.vx += (targetVx - r.vx) * Math.min(1, 9.5 * dt);
    r.x += r.vx * dt;

    // Soft guardrail boundary bounce
    const maxLat = track.roadHalfWidth + 0.8;
    if (r.x > maxLat) {
      r.x = maxLat;
      r.vx = -Math.abs(r.vx) * 0.4;
      r.speed *= 0.9;
    } else if (r.x < -maxLat) {
      r.x = -maxLat;
      r.vx = Math.abs(r.vx) * 0.4;
      r.speed *= 0.9;
    }

    r.z += r.speed * dt;
    if (r.hitFlash > 0) r.hitFlash = Math.max(0, r.hitFlash - dt);

    // Track prop collisions (boost pads & hazards)
    let triggered = room.hitCooldowns.get(r.id);
    if (!triggered) {
      triggered = new Set();
      room.hitCooldowns.set(r.id, triggered);
    }
    for (const p of room.props) {
      if (triggered.has(p.id)) continue;
      if (Math.abs(r.z - p.z) < 3.6 && Math.abs(r.x - p.laneX) < p.width * 0.5 + 1.1) {
        triggered.add(p.id);
        if (p.kind === 'boost') {
          r.speed = Math.min(maxSpeedMs + nitroBoostMs + 8, r.speed + 22);
          r.nitro = Math.min(100, r.nitro + 30);
          r.score += 180;
        } else if (p.kind === 'hazard') {
          r.speed = Math.max(14, r.speed * 0.54);
          r.hitFlash = 0.65;
          r.score = Math.max(0, r.score - 60);
        }
      }
    }

    const kmh = r.speed * 3.6;
    if (kmh > r.topSpeedKmh) r.topSpeedKmh = kmh;
    r.score += (r.speed * 0.14 + (r.boosting ? 4 : 0) + (drafting ? 2.5 : 0)) * dt * 10;

    // Detect lap sector crossings in real time
    const lapLength = track.lengthMeters / track.lapCount;
    const completedLapsNow = Math.min(track.lapCount, Math.floor(r.z / lapLength));
    while (r.lapTimesMs.length < completedLapsNow) {
      const lapNum = r.lapTimesMs.length + 1;
      const lapMs = Math.max(1000, Math.round(room.elapsedMs - r.lastLapStartMs));
      r.lastLapStartMs = room.elapsedMs;
      r.lapTimesMs.push(lapMs);
      const isBest = r.bestLapMs === null || lapMs < r.bestLapMs;
      if (isBest) r.bestLapMs = lapMs;
      r.score += isBest ? 240 : 120;

      const isFinalLap = lapNum >= track.lapCount;
      if (!isFinalLap) {
        r.currentLap = lapNum + 1;
        broadcastCrossingEvent(room, {
          id: generateId('ev'),
          racerId: r.id,
          driverName: r.name,
          paintColor: r.vehicle.paintColor,
          kind: 'lap',
          lapNumber: lapNum,
          lapTimeMs: lapMs,
          totalTimeMs: Math.round(room.elapsedMs),
          placement: r.placement,
          isBestLap: isBest,
          isAi: r.isAi,
          timestampMs: Date.now(),
        });
      }
    }

    if (r.z >= track.lengthMeters) {
      r.z = track.lengthMeters;
      r.finishTimeMs = room.elapsedMs;
      r.currentLap = track.lapCount;
    }
  }

  // Soft car-to-car bump avoidance
  for (let i = 0; i < racerList.length; i++) {
    for (let j = i + 1; j < racerList.length; j++) {
      const a = racerList[i];
      const b = racerList[j];
      if (a.finishTimeMs !== null || b.finishTimeMs !== null) continue;
      const dz = Math.abs(a.z - b.z);
      const dx = b.x - a.x;
      if (dz < 4.2 && Math.abs(dx) < 2.2) {
        const push = (2.2 - Math.abs(dx)) * 0.5;
        const dir = dx >= 0 ? 1 : -1;
        a.x -= dir * push;
        b.x += dir * push;
        a.vx -= dir * 2.5;
        b.vx += dir * 2.5;
      }
    }
  }

  // Rank racers: finished by time asc, racing by distance desc
  const ranked = [...racerList].sort((a, b) => {
    if (a.finishTimeMs !== null && b.finishTimeMs !== null) return a.finishTimeMs - b.finishTimeMs;
    if (a.finishTimeMs !== null) return -1;
    if (b.finishTimeMs !== null) return 1;
    return b.z - a.z;
  });

  ranked.forEach((r, idx) => {
    r.placement = idx + 1;
  });

  // Finalize bonus score, emit finish crossing event & persist session leaderboard immediately
  for (const r of ranked) {
    if (r.finishTimeMs !== null && !room.hitCooldowns.get(r.id)?.has('__recorded')) {
      room.hitCooldowns.get(r.id)?.add('__recorded');
      const podiumBonus = Math.max(0, (9 - r.placement) * 280);
      r.score = Math.min(50000, Math.round(r.score + podiumBonus));
      const lastLap = r.lapTimesMs[r.lapTimesMs.length - 1] ?? Math.round(r.finishTimeMs);
      broadcastCrossingEvent(room, {
        id: generateId('ev'),
        racerId: r.id,
        driverName: r.name,
        paintColor: r.vehicle.paintColor,
        kind: 'finish',
        lapNumber: track.lapCount,
        lapTimeMs: lastLap,
        totalTimeMs: Math.round(r.finishTimeMs),
        placement: r.placement,
        isBestLap: r.bestLapMs !== null && lastLap <= r.bestLapMs,
        isAi: r.isAi,
        timestampMs: Date.now(),
      });
      recordSessionEntry(room, r);
    }
  }

  if (allRacersFinished || (allHumansFinished && room.elapsedMs > 5000)) {
    // Assign estimated finish times for remaining AI still on track
    for (const r of ranked) {
      if (r.isAi && r.finishTimeMs === null) {
        const remaining = Math.max(0, track.lengthMeters - r.z);
        r.finishTimeMs = room.elapsedMs + (remaining / Math.max(40, r.speed)) * 1000;
      }
    }
    room.phase = 'finished';
    room.finishedAt = Date.now();
    broadcastRoomsList();
  }

  broadcastRoomSnapshot(room);
}

// Authoritative game loop
setInterval(() => {
  for (const room of rooms.values()) {
    stepRoom(room, TICK_DT);
  }
}, 1000 / TICK_RATE_HZ);

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, players: clients.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getRoomSummaries() });
  });

  app.get('/api/leaderboard', (req, res) => {
    const trackId = req.query.trackId;
    const filtered =
      typeof trackId === 'string' && isValidTrackId(trackId)
        ? sessionLeaderboard.filter((e) => e.trackId === trackId)
        : sessionLeaderboard;
    res.json({ entries: filtered.slice(0, 50) });
  });

  // Mount Vite middleware in dev, static build in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = generateId('drv');
    const client: ConnectedClient = {
      id: playerId,
      ws,
      roomId: null,
      lastInput: { throttle: false, brake: false, left: false, right: false, nitro: false },
      lastInputTime: Date.now(),
    };
    clients.set(playerId, client);

    send(ws, {
      type: 'welcome',
      playerId,
      rooms: getRoomSummaries(),
      sessionLeaderboard: sessionLeaderboard.slice(0, 50),
    });

    ws.on('message', (data) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === 'rooms:list') {
        send(ws, { type: 'rooms:update', rooms: getRoomSummaries() });
        return;
      }

      if (msg.type === 'room:join') {
        leaveCurrentRoom(client);

        const requestedTrack: TrackId = isValidTrackId(msg.trackId) ? msg.trackId : 'coastal_sunset';
        let roomId = typeof msg.roomId === 'string' && /^[a-zA-Z0-9_\-]{2,24}$/.test(msg.roomId.trim())
          ? msg.roomId.trim().toUpperCase()
          : '';

        let room: InternalRoom | undefined;
        if (roomId) {
          room = rooms.get(roomId);
        } else {
          // Find open waiting room on same track, otherwise create new
          for (const existing of rooms.values()) {
            if (existing.phase === 'waiting' && existing.trackId === requestedTrack && existing.racers.size < MAX_PLAYERS_PER_ROOM) {
              room = existing;
              roomId = existing.id;
              break;
            }
          }
          if (!room) roomId = generateRoomCode();
        }

        if (!room) {
          const seed = Math.floor(Math.random() * 999999) + 1;
          room = {
            id: roomId,
            name: (msg.roomName || `${TRACKS[requestedTrack].name} Lobby`).slice(0, 32),
            trackId: requestedTrack,
            phase: 'waiting',
            withAi: Boolean(msg.withAi),
            seed,
            props: generateTrackProps(requestedTrack, seed),
            countdownRemaining: 3,
            elapsedMs: 0,
            racers: new Map(),
            hitCooldowns: new Map(),
            aiSkills: new Map(),
            recentEvents: [],
            createdAt: Date.now(),
            finishedAt: null,
          };
          rooms.set(roomId, room);
        }

        if (room.racers.size >= MAX_PLAYERS_PER_ROOM) {
          send(ws, { type: 'error', message: 'This race room is full.' });
          return;
        }

        if (room.phase === 'racing') {
          send(ws, { type: 'error', message: 'Race is already underway. Wait for finish or create a new room.' });
          return;
        }

        const safeName = sanitizeDriverName(msg.playerName);
        const safeVehicle = sanitizeVehicleConfig(msg.vehicle ?? DEFAULT_VEHICLE);
        const isFirstHuman = Array.from(room.racers.values()).filter((r) => !r.isAi).length === 0;
        const gp = gridPosition(room.racers.size);

        const racer: RacerState = {
          id: playerId,
          name: safeName,
          isAi: false,
          isHost: isFirstHuman,
          ready: true,
          vehicle: safeVehicle,
          x: gp.x,
          z: gp.z,
          vx: 0,
          speed: 0,
          steerAngle: 0,
          nitro: 60,
          boosting: false,
          slipstream: false,
          hitFlash: 0,
          topSpeedKmh: 0,
          score: 0,
          placement: room.racers.size + 1,
          currentLap: 1,
          lapTimesMs: [],
          bestLapMs: null,
          lastLapStartMs: 0,
          finishTimeMs: null,
          connected: true,
        };

        room.racers.set(playerId, racer);
        room.hitCooldowns.set(playerId, new Set());
        client.roomId = room.id;

        if (room.phase === 'waiting') {
          syncAiRacers(room);
        }

        broadcastRoomSnapshot(room);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom(client);
        send(ws, { type: 'room:left' });
        return;
      }

      const room = client.roomId ? rooms.get(client.roomId) : undefined;
      if (!room) return;
      const racer = room.racers.get(client.id);
      if (!racer) return;

      if (msg.type === 'player:vehicle') {
        racer.vehicle = sanitizeVehicleConfig(msg.vehicle);
        racer.name = sanitizeDriverName(msg.playerName);
        broadcastRoomSnapshot(room);
        return;
      }

      if (msg.type === 'player:ready') {
        racer.ready = Boolean(msg.ready);
        broadcastRoomSnapshot(room);
        return;
      }

      if (msg.type === 'room:config' && racer.isHost && room.phase === 'waiting') {
        if (isValidTrackId(msg.trackId)) {
          room.trackId = msg.trackId;
          room.seed = Math.floor(Math.random() * 999999) + 1;
          room.props = generateTrackProps(room.trackId, room.seed);
        }
        if (typeof msg.withAi === 'boolean') {
          room.withAi = msg.withAi;
          syncAiRacers(room);
        }
        broadcastRoomSnapshot(room);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'room:start' && racer.isHost && room.phase === 'waiting') {
        syncAiRacers(room);
        resetRacersToGrid(room);
        room.phase = 'countdown';
        room.countdownRemaining = 3.0;
        room.elapsedMs = 0;
        broadcastRoomSnapshot(room);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'room:rematch' && room.phase === 'finished') {
        if (isValidTrackId(msg.trackId)) room.trackId = msg.trackId;
        if (typeof msg.withAi === 'boolean') room.withAi = msg.withAi;
        syncAiRacers(room);
        resetRacersToGrid(room);
        room.phase = 'waiting';
        room.countdownRemaining = 3.0;
        room.elapsedMs = 0;
        room.finishedAt = null;
        broadcastRoomSnapshot(room);
        broadcastRoomsList();
        return;
      }

      if (msg.type === 'player:input') {
        client.lastInput = {
          throttle: Boolean(msg.input?.throttle),
          brake: Boolean(msg.input?.brake),
          left: Boolean(msg.input?.left),
          right: Boolean(msg.input?.right),
          nitro: Boolean(msg.input?.nitro),
        };
        client.lastInputTime = Date.now();
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client);
      clients.delete(playerId);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Dash server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Apex Dash server:', err);
  process.exit(1);
});
