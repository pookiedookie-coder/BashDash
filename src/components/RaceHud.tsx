import { Volume2, VolumeX, LogOut, Zap } from 'lucide-react';
import {
  CrossingEvent,
  formatTimeMs,
  ordinalRank,
  PlayerInput,
  RoomSnapshot,
  TRACKS,
} from '../../shared/types';
import type { ProjectedLabel } from '../game/RacingEngine';

interface RaceHudProps {
  snapshot: RoomSnapshot;
  myPlayerId: string | null;
  labels: ProjectedLabel[];
  speedKmh: number;
  activeBanner: CrossingEvent | null;
  muted: boolean;
  onToggleMute: () => void;
  onLeaveRace: () => void;
  onTouchInput: (patch: Partial<PlayerInput>) => void;
}

export function RaceHud({
  snapshot,
  myPlayerId,
  labels,
  speedKmh,
  activeBanner,
  muted,
  onToggleMute,
  onLeaveRace,
  onTouchInput,
}: RaceHudProps) {
  const me = snapshot.racers.find((r) => r.id === myPlayerId);
  const track = TRACKS[snapshot.trackId];
  const progressPct = me ? Math.min(100, Math.max(0, (me.z / snapshot.trackLength) * 100)) : 0;
  const gear = Math.min(6, Math.max(1, Math.floor((speedKmh / 350) * 5.8) + 1));
  const currentLapTimeMs = me ? Math.max(0, snapshot.elapsedMs - me.lastLapStartMs) : 0;
  const liveStandings = [...snapshot.racers].sort((a, b) => a.placement - b.placement);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none">
      {/* Projected floating opponent nameplates */}
      {labels.map((lbl) =>
        lbl.visible ? (
          <div
            key={lbl.id}
            style={{
              transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
            }}
            className="absolute left-0 top-0 rounded border border-white/15 bg-[#0B0F17]/84 px-2 py-0.5 text-[11px] font-semibold text-white"
          >
            <span className="font-mono-tabular mr-1.5 text-amber-400">{ordinalRank(lbl.placement)}</span>
            <span>{lbl.name}</span>
          </div>
        ) : null
      )}

      {/* Top HUD bar */}
      <div className="flex items-start justify-between gap-4 p-4 md:p-6">
        {/* Left: Position, Lap, Current & Best Lap Time */}
        <div className="flex items-baseline gap-4 rounded-xl border border-white/10 bg-[#0B0F17]/84 px-4 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-400">Position</div>
            <div className="font-display text-2xl font-bold leading-none text-amber-400">
              {me ? ordinalRank(me.placement) : '—'}
              <span className="ml-1 text-sm font-semibold text-slate-400">
                /{snapshot.racers.length}
              </span>
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-[11px] font-medium text-slate-400">Lap</div>
            <div className="font-mono-tabular text-lg font-bold leading-none text-white">
              {me ? `${Math.min(snapshot.totalLaps, me.currentLap)}/${snapshot.totalLaps}` : `1/${snapshot.totalLaps}`}
            </div>
          </div>
          <div className="hidden h-8 w-px bg-white/10 sm:block" />
          <div className="hidden sm:block">
            <div className="text-[11px] font-medium text-slate-400">Lap Time</div>
            <div className="font-mono-tabular text-base font-bold leading-none text-white">
              {formatTimeMs(currentLapTimeMs)}
            </div>
          </div>
          <div className="hidden h-8 w-px bg-white/10 md:block" />
          <div className="hidden md:block">
            <div className="text-[11px] font-medium text-slate-400">Best Lap</div>
            <div className="font-mono-tabular text-base font-bold leading-none text-emerald-400">
              {me?.bestLapMs ? formatTimeMs(me.bestLapMs) : '—'}
            </div>
          </div>
        </div>

        {/* Right: Live Standings Rail + Audio / Leave */}
        <div className="flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0B0F17]/84 text-slate-200 hover:bg-[#161e2e]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onLeaveRace}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17]/84 px-3 text-xs font-semibold text-slate-200 hover:bg-[#161e2e]"
            >
              <LogOut className="h-3.5 w-3.5" /> Leave
            </button>
          </div>

          {/* Compact Real-Time Race Standings */}
          <div className="hidden w-56 rounded-xl border border-white/10 bg-[#0B0F17]/84 p-3 lg:block">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-300">Live Standings</span>
              <span className="font-mono-tabular text-slate-400">{Math.round(progressPct)}%</span>
            </div>
            <div className="space-y-1">
              {liveStandings.slice(0, 6).map((r) => {
                const isMe = r.id === myPlayerId;
                const finished = r.finishTimeMs !== null;
                return (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between rounded px-1.5 py-0.5 text-[11px] ${
                      isMe ? 'bg-amber-500/15 font-bold text-white' : 'text-slate-300'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono-tabular w-4 text-amber-400">
                        {r.placement}.
                      </span>
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: r.vehicle.paintColor }}
                      />
                      <span className="truncate">{r.name}</span>
                    </div>
                    <span className={`font-mono-tabular ml-2 shrink-0 ${finished ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {finished ? formatTimeMs(r.finishTimeMs!) : `L${r.currentLap}`}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 h-1.5 w-full rounded bg-white/10 relative">
              {snapshot.racers.map((r) => {
                const pct = Math.min(100, Math.max(0, (r.z / snapshot.trackLength) * 100));
                const isMe = r.id === myPlayerId;
                return (
                  <div
                    key={r.id}
                    style={{
                      left: `${pct}%`,
                      backgroundColor: isMe ? '#f59e0b' : r.vehicle.paintColor,
                    }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm ${
                      isMe ? 'h-2.5 w-2 z-10 border border-white' : 'h-2 w-1.5 opacity-80'
                    }`}
                  />
                );
              })}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>{track.name}</span>
              <span className="font-mono-tabular">{formatTimeMs(snapshot.elapsedMs)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Lap / Finish Crossing Banner */}
      {activeBanner && snapshot.phase === 'racing' && (
        <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-lg border border-amber-500/40 bg-[#0B0F17]/92 px-4 py-2 text-center">
          <div className="font-display text-sm font-bold text-white">
            {activeBanner.kind === 'finish'
              ? `${activeBanner.driverName} finished ${ordinalRank(activeBanner.placement)}`
              : `${activeBanner.driverName} completed Lap ${activeBanner.lapNumber}`}
          </div>
          <div className="font-mono-tabular mt-0.5 text-xs text-emerald-400">
            {activeBanner.kind === 'finish'
              ? `Finish ${formatTimeMs(activeBanner.totalTimeMs)} · Updated Leaderboard`
              : `Lap ${formatTimeMs(activeBanner.lapTimeMs)}${activeBanner.isBestLap ? ' · Personal Best' : ''}`}
          </div>
        </div>
      )}

      {/* Countdown center display */}
      {snapshot.phase === 'countdown' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="font-display text-8xl font-bold text-amber-400">
              {Math.ceil(snapshot.countdownRemaining) > 0
                ? Math.ceil(snapshot.countdownRemaining)
                : 'GO'}
            </div>
            <div className="mt-2 text-sm font-semibold text-white">
              W/Up Accelerate · A/D Steer · Space Nitro
            </div>
          </div>
        </div>
      )}

      {/* Drafting / Slipstream indicator */}
      {me?.slipstream && !activeBanner && snapshot.phase === 'racing' && (
        <div className="absolute left-1/2 top-24 -translate-x-1/2 rounded-md border border-emerald-400/40 bg-[#0B0F17]/85 px-3 py-1 text-xs font-bold text-emerald-300">
          Slipstream Draft +Speed
        </div>
      )}

      {/* Bottom cluster: Nitro left, Speedometer right */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4 md:p-6">
        <div className="flex flex-col gap-3">
          <div className="w-48 rounded-xl border border-white/10 bg-[#0B0F17]/84 px-4 py-3 md:w-56">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-semibold text-slate-300">
                <Zap className={`h-3.5 w-3.5 ${me?.boosting ? 'text-amber-400' : 'text-slate-400'}`} />
                Nitro
              </span>
              <span className="font-mono-tabular font-bold text-white">
                {Math.round(me?.nitro ?? 0)}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded bg-white/10">
              <div
                className={`h-full transition-all duration-75 ${
                  me?.boosting ? 'bg-red-500' : 'bg-amber-500'
                }`}
                style={{ width: `${Math.round(me?.nitro ?? 0)}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-slate-400">Hold Space or Shift</div>
          </div>

          <div className="pointer-events-auto flex gap-2 md:hidden">
            <button
              type="button"
              onPointerDown={() => onTouchInput({ left: true, throttle: true })}
              onPointerUp={() => onTouchInput({ left: false })}
              onPointerCancel={() => onTouchInput({ left: false })}
              className="flex h-12 w-16 items-center justify-center rounded-lg border border-white/20 bg-[#0B0F17]/85 text-sm font-bold text-white active:bg-amber-500 active:text-slate-950"
            >
              Left
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput({ right: true, throttle: true })}
              onPointerUp={() => onTouchInput({ right: false })}
              onPointerCancel={() => onTouchInput({ right: false })}
              className="flex h-12 w-16 items-center justify-center rounded-lg border border-white/20 bg-[#0B0F17]/85 text-sm font-bold text-white active:bg-amber-500 active:text-slate-950"
            >
              Right
            </button>
          </div>
        </div>

        <div className="flex flex-col items-end gap-3">
          <div className="flex items-end gap-3 rounded-xl border border-white/10 bg-[#0B0F17]/84 px-5 py-3">
            <div className="pb-1 text-right">
              <div className="text-[11px] font-semibold text-slate-400">Gear</div>
              <div className="font-mono-tabular text-xl font-bold text-amber-400">G{gear}</div>
            </div>
            <div className="h-10 w-px bg-white/10" />
            <div className="text-right">
              <div className="font-display text-4xl font-bold leading-none text-white tabular-nums">
                {speedKmh}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-slate-400">KM/H</div>
            </div>
          </div>

          <div className="pointer-events-auto flex gap-2 md:hidden">
            <button
              type="button"
              onPointerDown={() => onTouchInput({ throttle: true, nitro: true })}
              onPointerUp={() => onTouchInput({ nitro: false })}
              onPointerCancel={() => onTouchInput({ nitro: false })}
              className="flex h-12 w-24 items-center justify-center rounded-lg bg-amber-500 text-xs font-bold text-slate-950 active:bg-amber-400"
            >
              Nitro
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
