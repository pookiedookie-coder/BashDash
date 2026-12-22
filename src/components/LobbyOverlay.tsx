import { useState } from 'react';
import { Play, Plus, Users, ArrowRight, Volume2, VolumeX, LogOut } from 'lucide-react';
import {
  CHASSIS_CATALOG,
  RoomSnapshot,
  RoomSummary,
  TrackId,
  TRACKS,
  VehicleConfig,
} from '../../shared/types';

interface LobbyOverlayProps {
  connected: boolean;
  driverName: string;
  onDriverNameChange: (name: string) => void;
  selectedTrack: TrackId;
  onSelectTrack: (t: TrackId) => void;
  withAi: boolean;
  onToggleAi: (v: boolean) => void;
  vehicle: VehicleConfig;
  rooms: RoomSummary[];
  currentRoom: RoomSnapshot | null;
  myPlayerId: string | null;
  errorMessage: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onQuickPlay: () => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
  onStartRace: () => void;
  onOpenGarage: () => void;
  onUpdateRoomConfig: (trackId: TrackId, withAi: boolean) => void;
}

export function LobbyOverlay({
  connected,
  driverName,
  onDriverNameChange,
  selectedTrack,
  onSelectTrack,
  withAi,
  onToggleAi,
  vehicle,
  rooms,
  currentRoom,
  myPlayerId,
  errorMessage,
  muted,
  onToggleMute,
  onQuickPlay,
  onJoinRoom,
  onLeaveRoom,
  onStartRace,
  onOpenGarage,
  onUpdateRoomConfig,
}: LobbyOverlayProps) {
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const meInRoom = currentRoom?.racers.find((r) => r.id === myPlayerId);
  const isHost = Boolean(meInRoom?.isHost);
  const tracks = Object.values(TRACKS);

  const handleJoinCode = () => {
    const code = roomCodeInput.trim().toUpperCase();
    if (code.length >= 2) {
      onJoinRoom(code);
      setRoomCodeInput('');
    }
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-16 z-10 flex flex-col justify-between p-5 md:p-8">
      {/* Main left panel leaving center-right completely open for the 3D car turntable */}
      <div className="flex flex-1 items-center">
        <aside className="pointer-events-auto custom-scroll flex max-h-[calc(100vh-120px)] w-full max-w-[392px] flex-col gap-5 overflow-y-auto rounded-xl border border-white/10 bg-[#0B0F17]/90 p-6">
          {!currentRoom ? (
            <>
              <div>
                <h1 className="font-display text-balance text-3xl font-bold tracking-tight text-white">
                  Head-to-head highway dash
                </h1>
                <p className="mt-1.5 text-sm text-slate-400">
                  Customize your machine, race live lobbies, and climb the global timing board.
                </p>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                <label className="block text-xs font-semibold text-slate-300" htmlFor="driver-name">
                  Driver Callsign
                </label>
                <input
                  id="driver-name"
                  type="text"
                  maxLength={24}
                  value={driverName}
                  onChange={(e) => onDriverNameChange(e.target.value)}
                  placeholder="Your callsign"
                  className="w-full rounded-lg border border-white/15 bg-[#121826] px-3.5 py-2.5 text-sm font-medium text-white placeholder-slate-500 transition-colors focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Circuit</span>
                  <span className="text-slate-400 font-mono-tabular">
                    {TRACKS[selectedTrack].lengthMeters}m · {TRACKS[selectedTrack].difficulty}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {tracks.map((t) => {
                    const active = selectedTrack === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTrack(t.id)}
                        className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-amber-500 bg-amber-500/12 text-white'
                            : 'border-white/10 bg-[#121826]/70 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{t.name}</div>
                          <div className="text-xs text-slate-400">
                            {t.timeLabel} · {t.difficulty}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs text-slate-400">
                          {(t.lengthMeters / 1000).toFixed(1)} km
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between border-t border-white/10 pt-3.5 text-sm text-slate-300">
                <span>Fill open slots with AI rivals</span>
                <input
                  type="checkbox"
                  checked={withAi}
                  onChange={(e) => onToggleAi(e.target.checked)}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              {errorMessage && (
                <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {errorMessage}
                </p>
              )}

              <button
                type="button"
                disabled={!connected}
                onClick={onQuickPlay}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                {connected ? 'Play Now' : 'Connecting...'}
              </button>

              {/* Join specific room by code */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <div className="text-xs font-semibold text-slate-300">Join Room Code</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === 'Enter' && handleJoinCode()}
                    placeholder="GP-ABCD"
                    maxLength={12}
                    className="font-mono-tabular flex-1 rounded-lg border border-white/15 bg-[#121826] px-3 py-2 text-xs text-white uppercase placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!connected || roomCodeInput.trim().length < 2}
                    onClick={handleJoinCode}
                    className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-40"
                  >
                    Join <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Active live rooms */}
              {rooms.length > 0 && (
                <div className="space-y-2 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold text-slate-300">Live Rooms</span>
                    <span className="font-mono-tabular">{rooms.length} active</span>
                  </div>
                  <div className="space-y-1.5">
                    {rooms.slice(0, 4).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onJoinRoom(r.id)}
                        className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#121826]/80 px-3 py-2 text-left transition-colors hover:border-amber-500/50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {TRACKS[r.trackId].name} · {r.id}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {r.phase === 'waiting' ? 'Open lobby' : r.phase === 'racing' ? 'In race' : 'Finishing'}
                          </div>
                        </div>
                        <span className="font-mono-tabular flex shrink-0 items-center gap-1 text-xs text-amber-400">
                          <Users className="h-3.5 w-3.5" />
                          {r.playerCount}/{r.maxPlayers}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Waiting Room Lobby */
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-tabular text-xs font-semibold text-amber-400">
                    Room {currentRoom.id}
                  </div>
                  <h2 className="font-display mt-0.5 text-2xl font-bold text-white">
                    {TRACKS[currentRoom.trackId].name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Share code <span className="font-mono-tabular text-slate-200">{currentRoom.id}</span> for friends to join live
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  title="Leave room"
                  className="rounded-md border border-white/10 p-2 text-slate-400 transition-colors hover:border-white/25 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>

              {isHost && (
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {tracks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onUpdateRoomConfig(t.id, currentRoom.withAi)}
                        className={`truncate rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                          currentRoom.trackId === t.id
                            ? 'border-amber-500 bg-amber-500/15 text-white'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {t.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                    <span>AI rivals enabled</span>
                    <input
                      type="checkbox"
                      checked={currentRoom.withAi}
                      onChange={(e) => onUpdateRoomConfig(currentRoom.trackId, e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>
              )}

              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Starting Grid</span>
                  <span className="font-mono-tabular text-slate-400">
                    {currentRoom.racers.length}/{currentRoom.maxPlayers}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {currentRoom.racers.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-[#121826]/90 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border border-white/20"
                          style={{ backgroundColor: r.vehicle.paintColor }}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {r.name}
                            {r.id === myPlayerId ? ' (You)' : ''}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {CHASSIS_CATALOG[r.vehicle.chassis].name}
                            {r.isAi ? ' · AI' : r.isHost ? ' · Host' : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-400">Ready</span>
                    </div>
                  ))}
                </div>
              </div>

              {isHost ? (
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Race
                </button>
              ) : (
                <div className="rounded-lg border border-white/10 bg-[#121826] px-4 py-3 text-center text-xs text-slate-300">
                  Waiting for host to start the race
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {/* Bottom right subtle vehicle summary + audio control */}
      <div className="pointer-events-auto flex items-end justify-end gap-3">
        <div className="hidden items-center gap-3 rounded-lg border border-white/10 bg-[#0B0F17]/88 px-4 py-2.5 sm:flex">
          <span
            className="h-3.5 w-3.5 rounded-sm border border-white/20"
            style={{ backgroundColor: vehicle.paintColor }}
          />
          <div className="text-xs">
            <span className="font-semibold text-white">{vehicle.vehicleName}</span>
            <span className="mx-2 text-slate-600">·</span>
            <span className="text-slate-400">{CHASSIS_CATALOG[vehicle.chassis].name}</span>
          </div>
          <button
            type="button"
            onClick={onOpenGarage}
            className="ml-2 flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-amber-400 transition-colors hover:text-amber-300"
          >
            <Plus className="h-3.5 w-3.5" /> Customize
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0B0F17]/88 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
