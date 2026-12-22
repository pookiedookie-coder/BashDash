import { RotateCcw, Wrench, Trophy, CheckCircle2 } from 'lucide-react';
import {
  CHASSIS_CATALOG,
  formatTimeMs,
  ordinalRank,
  RoomSnapshot,
  TRACKS,
} from '../../shared/types';

interface FinishOverlayProps {
  snapshot: RoomSnapshot;
  myPlayerId: string | null;
  cloudSaved: boolean;
  signedIn: boolean;
  onRematch: () => void;
  onOpenGarage: () => void;
  onOpenLeaderboards: () => void;
  onLeaveRoom: () => void;
}

export function FinishOverlay({
  snapshot,
  myPlayerId,
  cloudSaved,
  signedIn,
  onRematch,
  onOpenGarage,
  onOpenLeaderboards,
  onLeaveRoom,
}: FinishOverlayProps) {
  const sorted = [...snapshot.racers].sort((a, b) => a.placement - b.placement);
  const me = sorted.find((r) => r.id === myPlayerId);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#0B0F17]/75 p-5">
      <div className="w-full max-w-3xl rounded-xl border border-white/15 bg-[#0B0F17]/96 p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="font-mono-tabular text-xs font-semibold text-amber-400">
              {TRACKS[snapshot.trackId].name} · {snapshot.totalLaps} Laps Complete
            </div>
            <h2 className="font-display mt-1 text-3xl font-bold text-white">
              {me ? `${ordinalRank(me.placement)} Place` : 'Race Complete'}
            </h2>
            {me && (
              <p className="font-mono-tabular mt-1 text-xs text-slate-400">
                Finish {formatTimeMs(me.finishTimeMs ?? snapshot.elapsedMs)} · Best Lap{' '}
                {me.bestLapMs ? formatTimeMs(me.bestLapMs) : '—'} · Score {Math.round(me.score).toLocaleString()}
              </p>
            )}
          </div>

          {cloudSaved ? (
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Saved to Global Board
            </div>
          ) : !signedIn ? (
            <div className="text-xs text-slate-400">Live on session leaderboard</div>
          ) : null}
        </div>

        {/* Personal Lap Splits */}
        {me && me.lapTimesMs.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2.5 border-b border-white/10 pb-4">
            {me.lapTimesMs.map((lapMs, i) => {
              const isBest = me.bestLapMs !== null && lapMs <= me.bestLapMs;
              return (
                <div
                  key={i}
                  className={`rounded-lg border px-3 py-2 ${
                    isBest
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-white/10 bg-[#121826]/70'
                  }`}
                >
                  <div className="text-[11px] font-medium text-slate-400">
                    Lap {i + 1}
                    {isBest ? ' · Best' : ''}
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-sm font-bold text-white">
                    {formatTimeMs(lapMs)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-medium text-slate-400">
                <th className="py-2 pr-3">Pos</th>
                <th className="py-2 pr-3">Driver</th>
                <th className="hidden py-2 pr-3 sm:table-cell">Vehicle</th>
                <th className="py-2 pr-3 text-right">Best Lap</th>
                <th className="hidden py-2 pr-3 text-right md:table-cell">Top Speed</th>
                <th className="py-2 pr-3 text-right">Score</th>
                <th className="py-2 text-right">Finish</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr
                  key={r.id}
                  className={`border-b border-white/5 ${
                    r.id === myPlayerId ? 'bg-amber-500/10 text-white' : 'text-slate-300'
                  }`}
                >
                  <td className="font-mono-tabular py-2.5 pr-3 font-bold text-amber-400">
                    {ordinalRank(r.placement)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: r.vehicle.paintColor }}
                      />
                      <span className="font-semibold">
                        {r.name}
                        {r.id === myPlayerId ? ' (You)' : ''}
                      </span>
                    </div>
                  </td>
                  <td className="hidden py-2.5 pr-3 text-xs text-slate-400 sm:table-cell">
                    {CHASSIS_CATALOG[r.vehicle.chassis].name}
                  </td>
                  <td className="font-mono-tabular py-2.5 pr-3 text-right text-xs text-emerald-400">
                    {r.bestLapMs ? formatTimeMs(r.bestLapMs) : '—'}
                  </td>
                  <td className="font-mono-tabular hidden py-2.5 pr-3 text-right text-xs md:table-cell">
                    {Math.round(r.topSpeedKmh)} km/h
                  </td>
                  <td className="font-mono-tabular py-2.5 pr-3 text-right text-xs">
                    {Math.round(r.score).toLocaleString()}
                  </td>
                  <td className="font-mono-tabular py-2.5 text-right font-semibold text-white">
                    {r.finishTimeMs !== null ? formatTimeMs(r.finishTimeMs) : 'Racing...'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="text-xs font-semibold text-slate-400 hover:text-white"
          >
            Exit to Lobby
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenLeaderboards}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5"
            >
              <Trophy className="h-3.5 w-3.5" /> Leaderboards
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5"
            >
              <Wrench className="h-3.5 w-3.5" /> Garage
            </button>
            <button
              type="button"
              onClick={onRematch}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Race Again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
