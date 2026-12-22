import { useState } from 'react';
import { Trophy } from 'lucide-react';
import {
  CHASSIS_CATALOG,
  formatTimeMs,
  LeaderboardRecord,
  TrackId,
  TRACKS,
} from '../../shared/types';

export type BoardSource = 'cloud' | 'session';
type SortMetric = 'finish' | 'best_lap' | 'score';

interface LeaderboardViewProps {
  source: BoardSource;
  onSourceChange: (s: BoardSource) => void;
  trackFilter: TrackId | 'all';
  onTrackFilterChange: (t: TrackId | 'all') => void;
  cloudEntries: LeaderboardRecord[];
  sessionEntries: LeaderboardRecord[];
  cloudError: string | null;
  signedIn: boolean;
  onSignIn: () => void;
}

export function LeaderboardView({
  source,
  onSourceChange,
  trackFilter,
  onTrackFilterChange,
  cloudEntries,
  sessionEntries,
  cloudError,
  signedIn,
  onSignIn,
}: LeaderboardViewProps) {
  const [sortBy, setSortBy] = useState<SortMetric>('finish');

  const rawEntries = source === 'cloud' ? cloudEntries : sessionEntries;
  const entries =
    trackFilter === 'all'
      ? rawEntries
      : rawEntries.filter((e) => e.trackId === trackFilter);

  const sorted = [...entries].sort((a, b) => {
    if (sortBy === 'score') return b.score - a.score;
    if (sortBy === 'best_lap') {
      const la = a.bestLapMs ?? Number.MAX_SAFE_INTEGER;
      const lb = b.bestLapMs ?? Number.MAX_SAFE_INTEGER;
      if (la !== lb) return la - lb;
    }
    return a.finishTimeMs - b.finishTimeMs;
  });

  const isRecent = (createdAtMs: number) => Date.now() - createdAtMs < 30000;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-16 z-10 flex items-center justify-center p-5 md:p-8">
      <div className="pointer-events-auto flex max-h-[calc(100vh-110px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0F17]/95">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-5">
          <div>
            <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-white">
              <Trophy className="h-5 w-5 text-amber-500" />
              Real-Time Leaderboards
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              {source === 'cloud'
                ? 'Live global standings synced via Cloud Firestore as players cross the finish line'
                : 'Live WebSocket standings updating instantly as drivers finish'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-lg bg-[#121826] p-1">
              <button
                type="button"
                onClick={() => onSourceChange('cloud')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  source === 'cloud'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Global Cloud
              </button>
              <button
                type="button"
                onClick={() => onSourceChange('session')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  source === 'session'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Live Session
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0F1623]/70 px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Tracks' },
                { id: 'coastal_sunset', label: TRACKS.coastal_sunset.name },
                { id: 'alpine_dawn', label: TRACKS.alpine_dawn.name },
                { id: 'metro_night', label: TRACKS.metro_night.name },
              ] as Array<{ id: TrackId | 'all'; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onTrackFilterChange(f.id)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  trackFilter === f.id
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-md bg-[#121826] p-0.5 text-[11px]">
              {(
                [
                  { id: 'finish', label: 'Finish Time' },
                  { id: 'best_lap', label: 'Best Lap' },
                  { id: 'score', label: 'Score' },
                ] as Array<{ id: SortMetric; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`whitespace-nowrap rounded px-2 py-1 font-medium transition-colors ${
                    sortBy === s.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {!signedIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="whitespace-nowrap text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                Sign in to save global times
              </button>
            )}
          </div>
        </div>

        <div className="custom-scroll flex-1 overflow-y-auto px-6 py-2">
          {source === 'cloud' && cloudError ? (
            <div className="py-12 text-center text-sm text-red-300">{cloudError}</div>
          ) : sorted.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-slate-300">No race records yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Complete a 3-lap race to populate lap splits, placements, and finish times here.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs font-medium text-slate-400">
                  <th className="py-3 pr-3">Rank</th>
                  <th className="py-3 pr-3">Driver</th>
                  <th className="hidden py-3 pr-3 sm:table-cell">Track</th>
                  <th className="hidden py-3 pr-3 lg:table-cell">Vehicle</th>
                  <th className="py-3 pr-3 text-right">Pos</th>
                  <th className="py-3 pr-3 text-right">Best Lap</th>
                  <th className="hidden py-3 pr-3 text-right md:table-cell">Top Speed</th>
                  <th className="py-3 pr-3 text-right">Score</th>
                  <th className="py-3 text-right">Finish</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((entry, idx) => {
                  const fresh = isRecent(entry.createdAtMs);
                  return (
                    <tr
                      key={entry.id}
                      className={`border-b border-white/5 transition-colors hover:bg-white/[0.03] ${
                        fresh ? 'bg-amber-500/[0.08] text-white' : 'text-slate-200'
                      }`}
                    >
                      <td className="font-mono-tabular py-3 pr-3 font-bold text-slate-300">
                        {idx === 0 ? (
                          <span className="text-amber-400">#1</span>
                        ) : (
                          `#${idx + 1}`
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-3 w-3 shrink-0 rounded-sm border border-white/20"
                            style={{ backgroundColor: entry.paintColor }}
                          />
                          <span className="font-semibold text-white">{entry.driverName}</span>
                          {fresh && (
                            <span className="text-[10px] font-semibold text-amber-400">New</span>
                          )}
                        </div>
                      </td>
                      <td className="hidden py-3 pr-3 text-xs text-slate-400 sm:table-cell">
                        {TRACKS[entry.trackId]?.name ?? entry.trackId}
                      </td>
                      <td className="hidden py-3 pr-3 text-xs text-slate-400 lg:table-cell">
                        {CHASSIS_CATALOG[entry.chassis]?.name ?? entry.chassis}
                      </td>
                      <td className="font-mono-tabular py-3 pr-3 text-right text-xs text-slate-300">
                        P{entry.placement}
                      </td>
                      <td className="font-mono-tabular py-3 pr-3 text-right text-xs text-emerald-400">
                        {entry.bestLapMs ? formatTimeMs(entry.bestLapMs) : '—'}
                      </td>
                      <td className="font-mono-tabular hidden py-3 pr-3 text-right text-xs text-slate-300 md:table-cell">
                        {entry.topSpeedKmh} km/h
                      </td>
                      <td className="font-mono-tabular py-3 pr-3 text-right text-xs text-amber-400">
                        {entry.score.toLocaleString()}
                      </td>
                      <td className="font-mono-tabular py-3 text-right font-semibold text-white">
                        {formatTimeMs(entry.finishTimeMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
