import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ClientToServerMessage,
  CrossingEvent,
  DEFAULT_VEHICLE,
  LeaderboardRecord,
  PlayerInput,
  RoomSnapshot,
  RoomSummary,
  sanitizeDriverName,
  sanitizeVehicleConfig,
  ServerToClientMessage,
  TrackId,
  VehicleConfig,
} from '../shared/types';
import { RacingEngine, type ProjectedLabel } from './game/RacingEngine';
import { RacingAudio } from './lib/audio';
import {
  loadCloudGarage,
  saveCloudGarage,
  signInWithGoogle,
  signOutUser,
  submitCloudLeaderboardEntry,
  subscribeAuth,
  subscribeGlobalLeaderboard,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppTab, TopBar } from './components/TopBar';
import { LobbyOverlay } from './components/LobbyOverlay';
import { GaragePanel } from './components/GaragePanel';
import { BoardSource, LeaderboardView } from './components/LeaderboardView';
import { RaceHud } from './components/RaceHud';
import { FinishOverlay } from './components/FinishOverlay';

const LOCAL_VEHICLE_KEY = 'apex_dash_vehicle_v1';
const LOCAL_NAME_KEY = 'apex_dash_driver_name_v1';

function loadInitialVehicle(): VehicleConfig {
  try {
    const raw = localStorage.getItem(LOCAL_VEHICLE_KEY);
    if (raw) return sanitizeVehicleConfig(JSON.parse(raw));
  } catch {
    // ignore
  }
  return { ...DEFAULT_VEHICLE };
}

function loadInitialName(): string {
  try {
    const raw = localStorage.getItem(LOCAL_NAME_KEY);
    if (raw) return sanitizeDriverName(raw);
  } catch {
    // ignore
  }
  return `Driver ${Math.floor(100 + Math.random() * 899)}`;
}

function ApexDashApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const audioRef = useRef<RacingAudio | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const inputRef = useRef<PlayerInput>({
    throttle: false,
    brake: false,
    left: false,
    right: false,
    nitro: false,
  });
  const lastCountdownSecRef = useRef<number>(4);
  const lastHitFlashRef = useRef<number>(0);
  const lastScoreRef = useRef<number>(0);
  const submittedRunKeyRef = useRef<string | null>(null);

  const [tab, setTab] = useState<AppTab>('race');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [driverName, setDriverName] = useState<string>(loadInitialName);
  const [vehicle, setVehicle] = useState<VehicleConfig>(loadInitialVehicle);
  const [selectedTrack, setSelectedTrack] = useState<TrackId>('coastal_sunset');
  const [withAi, setWithAi] = useState(true);

  const [connected, setConnected] = useState(false);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomSnapshot, setRoomSnapshot] = useState<RoomSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [muted, setMuted] = useState(false);

  const [boardSource, setBoardSource] = useState<BoardSource>('cloud');
  const [trackFilter, setTrackFilter] = useState<TrackId | 'all'>('all');
  const [cloudEntries, setCloudEntries] = useState<LeaderboardRecord[]>([]);
  const [sessionEntries, setSessionEntries] = useState<LeaderboardRecord[]>([]);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSavedForRun, setCloudSavedForRun] = useState(false);

  const [savingGarage, setSavingGarage] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [activeBanner, setActiveBanner] = useState<CrossingEvent | null>(null);
  const bannerTimerRef = useRef<number>(0);

  const sendWs = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  // Initialize Three.js engine & Web Audio once
  useEffect(() => {
    if (!mountRef.current) return;
    const audio = new RacingAudio();
    audioRef.current = audio;

    const engine = new RacingEngine(mountRef.current, (hud) => {
      setLabels(hud.labels);
      setSpeedKmh(hud.speedKmh);
    });
    engineRef.current = engine;
    engine.setShowroomVehicle(vehicle);

    return () => {
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync showroom vehicle and engine mode
  useEffect(() => {
    engineRef.current?.setShowroomVehicle(vehicle);
    try {
      localStorage.setItem(LOCAL_VEHICLE_KEY, JSON.stringify(vehicle));
    } catch {
      // ignore
    }
    if (roomSnapshot && roomSnapshot.phase === 'waiting') {
      sendWs({ type: 'player:vehicle', vehicle, playerName: driverName });
    }
  }, [vehicle]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_NAME_KEY, driverName);
    } catch {
      // ignore
    }
  }, [driverName]);

  const inActiveRace =
    roomSnapshot && (roomSnapshot.phase === 'countdown' || roomSnapshot.phase === 'racing');

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (inActiveRace || roomSnapshot?.phase === 'finished') {
      engine.setMode('race');
    } else {
      engine.setMode('showroom');
    }
  }, [inActiveRace, roomSnapshot?.phase]);

  // Firebase Auth subscription
  useEffect(() => {
    const unsub = subscribeAuth(async (u) => {
      setUser(u);
      setAuthLoading(false);
      if (u) {
        if (u.displayName) {
          setDriverName(sanitizeDriverName(u.displayName.split(' ')[0] + (u.displayName.split(' ')[1] ? ` ${u.displayName.split(' ')[1].slice(0, 1)}` : '')));
        }
        try {
          const cloudCar = await loadCloudGarage(u.uid);
          if (cloudCar) {
            setVehicle(cloudCar);
          }
        } catch {
          // Non-fatal fallback to local config
        }
      }
    });
    return unsub;
  }, []);

  // Firestore real-time leaderboard listener
  useEffect(() => {
    const unsub = subscribeGlobalLeaderboard(
      trackFilter,
      (entries) => {
        setCloudEntries(entries);
        setCloudError(null);
      },
      (err) => {
        setCloudError(err.message.includes('index') ? 'Leaderboard index initializing...' : 'Could not load cloud leaderboard.');
      }
    );
    return unsub;
  }, [trackFilter]);

  // WebSocket multiplayer connection with auto-reconnect
  useEffect(() => {
    let closedByEffect = false;
    let reconnectTimer = 0;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setErrorMessage(null);
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          setMyPlayerId(msg.playerId);
          setRooms(msg.rooms);
          setSessionEntries(msg.sessionLeaderboard);
        } else if (msg.type === 'rooms:update') {
          setRooms(msg.rooms);
        } else if (msg.type === 'room:snapshot') {
          setRoomSnapshot(msg.snapshot);
          setErrorMessage(null);
        } else if (msg.type === 'room:crossing') {
          setActiveBanner(msg.event);
          window.clearTimeout(bannerTimerRef.current);
          bannerTimerRef.current = window.setTimeout(() => {
            setActiveBanner(null);
          }, 3200);
          if (msg.event.kind === 'lap') {
            audioRef.current?.playTone(msg.event.isBestLap ? 784 : 587, 0.16, 'triangle', 0.2);
          }
        } else if (msg.type === 'room:left') {
          setRoomSnapshot(null);
          setActiveBanner(null);
        } else if (msg.type === 'leaderboard:update') {
          setSessionEntries(msg.entries);
        } else if (msg.type === 'error') {
          setErrorMessage(msg.message);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Push snapshots to Three.js engine + drive Web Audio SFX + submit finished cloud run
  useEffect(() => {
    engineRef.current?.updateRaceSnapshot(roomSnapshot, myPlayerId);
    if (!roomSnapshot) {
      audioRef.current?.updateEngine(false, 0, false);
      return;
    }

    const me = roomSnapshot.racers.find((r) => r.id === myPlayerId);
    if (roomSnapshot.phase === 'countdown') {
      const sec = Math.ceil(roomSnapshot.countdownRemaining);
      if (sec !== lastCountdownSecRef.current && sec >= 0 && sec <= 3) {
        lastCountdownSecRef.current = sec;
        audioRef.current?.playCountdown(sec === 0);
      }
      audioRef.current?.updateEngine(true, 40, false);
    } else if (roomSnapshot.phase === 'racing' && me) {
      lastCountdownSecRef.current = 4;
      audioRef.current?.updateEngine(true, me.speed * 3.6, me.boosting);
      if (me.hitFlash > 0.5 && lastHitFlashRef.current <= 0.1) {
        audioRef.current?.playCrash();
      }
      lastHitFlashRef.current = me.hitFlash;
      if (me.score - lastScoreRef.current > 120) {
        audioRef.current?.playBoostPad();
      }
      lastScoreRef.current = me.score;

      // Immediately push to Global Firestore leaderboard the instant THIS player crosses the finish line
      if (me.finishTimeMs !== null) {
        const runKey = `${roomSnapshot.id}_${roomSnapshot.seed}`;
        if (submittedRunKeyRef.current !== runKey) {
          submittedRunKeyRef.current = runKey;
          audioRef.current?.playFinish();
          setCloudSavedForRun(false);
          if (user && user.emailVerified) {
            void submitCloudLeaderboardEntry({
              driverName: me.name,
              trackId: roomSnapshot.trackId,
              vehicle: me.vehicle,
              finishTimeMs: me.finishTimeMs,
              bestLapMs: me.bestLapMs,
              topSpeedKmh: me.topSpeedKmh,
              score: me.score,
              placement: me.placement,
              roomId: roomSnapshot.id,
            })
              .then((id) => {
                if (id) setCloudSavedForRun(true);
              })
              .catch(() => {
                // Non-fatal
              });
          }
        }
      }
    } else if (roomSnapshot.phase === 'finished') {
      audioRef.current?.updateEngine(false, 0, false);
      const runKey = `${roomSnapshot.id}_${roomSnapshot.seed}`;
      if (submittedRunKeyRef.current !== runKey) {
        submittedRunKeyRef.current = runKey;
        audioRef.current?.playFinish();
        setCloudSavedForRun(false);
        if (me && me.finishTimeMs && user && user.emailVerified) {
          void submitCloudLeaderboardEntry({
            driverName: me.name,
            trackId: roomSnapshot.trackId,
            vehicle: me.vehicle,
            finishTimeMs: me.finishTimeMs,
            bestLapMs: me.bestLapMs,
            topSpeedKmh: me.topSpeedKmh,
            score: me.score,
            placement: me.placement,
            roomId: roomSnapshot.id,
          })
            .then((id) => {
              if (id) setCloudSavedForRun(true);
            })
            .catch(() => {
              // Non-fatal
            });
        }
      }
    } else {
      audioRef.current?.updateEngine(false, 0, false);
      setCloudSavedForRun(false);
    }
  }, [roomSnapshot, myPlayerId, user]);

  // Keyboard racing controls
  useEffect(() => {
    const syncInput = () => {
      sendWs({ type: 'player:input', input: inputRef.current });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!roomSnapshot || roomSnapshot.phase !== 'racing') return;
      const code = e.code;
      let changed = false;
      if (code === 'ArrowUp' || code === 'KeyW') {
        if (!inputRef.current.throttle) changed = true;
        inputRef.current.throttle = true;
      } else if (code === 'ArrowDown' || code === 'KeyS') {
        if (!inputRef.current.brake) changed = true;
        inputRef.current.brake = true;
      } else if (code === 'ArrowLeft' || code === 'KeyA') {
        if (!inputRef.current.left) changed = true;
        inputRef.current.left = true;
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        if (!inputRef.current.right) changed = true;
        inputRef.current.right = true;
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        if (!inputRef.current.nitro) changed = true;
        inputRef.current.nitro = true;
      }
      if (changed) syncInput();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      let changed = false;
      if (code === 'ArrowUp' || code === 'KeyW') {
        inputRef.current.throttle = false;
        changed = true;
      } else if (code === 'ArrowDown' || code === 'KeyS') {
        inputRef.current.brake = false;
        changed = true;
      } else if (code === 'ArrowLeft' || code === 'KeyA') {
        inputRef.current.left = false;
        changed = true;
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        inputRef.current.right = false;
        changed = true;
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        inputRef.current.nitro = false;
        changed = true;
      }
      if (changed && roomSnapshot?.phase === 'racing') syncInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const keepAlive = window.setInterval(() => {
      if (roomSnapshot?.phase === 'racing') syncInput();
    }, 100);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.clearInterval(keepAlive);
    };
  }, [roomSnapshot?.phase, sendWs]);

  const handleTouchInput = useCallback(
    (patch: Partial<PlayerInput>) => {
      audioRef.current?.unlock();
      inputRef.current = { ...inputRef.current, ...patch };
      sendWs({ type: 'player:input', input: inputRef.current });
    },
    [sendWs]
  );

  const handleToggleMute = () => {
    audioRef.current?.unlock();
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const handleQuickPlay = () => {
    audioRef.current?.unlock();
    setErrorMessage(null);
    sendWs({
      type: 'room:join',
      trackId: selectedTrack,
      withAi,
      playerName: sanitizeDriverName(driverName),
      vehicle,
    });
  };

  const handleJoinRoom = (roomId: string) => {
    audioRef.current?.unlock();
    setErrorMessage(null);
    sendWs({
      type: 'room:join',
      roomId,
      trackId: selectedTrack,
      withAi,
      playerName: sanitizeDriverName(driverName),
      vehicle,
    });
  };

  const handleStartRace = () => {
    audioRef.current?.unlock();
    inputRef.current = { throttle: false, brake: false, left: false, right: false, nitro: false };
    lastCountdownSecRef.current = 4;
    submittedRunKeyRef.current = null;
    sendWs({ type: 'room:start' });
  };

  const handleLeaveRoom = () => {
    sendWs({ type: 'room:leave' });
    setRoomSnapshot(null);
    setTab('race');
  };

  const handleRematch = () => {
    submittedRunKeyRef.current = null;
    setCloudSavedForRun(false);
    sendWs({ type: 'room:rematch' });
  };

  const handleUpdateRoomConfig = (trackId: TrackId, ai: boolean) => {
    setSelectedTrack(trackId);
    setWithAi(ai);
    sendWs({ type: 'room:config', trackId, withAi: ai });
  };

  const handleSaveGarage = async () => {
    setSavingGarage(true);
    setSavedLabel(null);
    try {
      localStorage.setItem(LOCAL_VEHICLE_KEY, JSON.stringify(vehicle));
      if (user) {
        await saveCloudGarage(user.uid, vehicle);
        setSavedLabel('Saved to Cloud');
      } else {
        setSavedLabel('Saved Locally');
      }
      window.setTimeout(() => setSavedLabel(null), 2600);
    } catch {
      setSavedLabel('Save failed');
    } finally {
      setSavingGarage(false);
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (e) {
      console.error('Sign in failed:', e);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const showTopBar = !inActiveRace && roomSnapshot?.phase !== 'finished';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0F17]">
      {/* Dedicated WebGL canvas container (isolated from React UI re-renders) */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {showTopBar && (
        <TopBar
          activeTab={tab}
          onSelectTab={(next) => {
            audioRef.current?.unlock();
            setTab(next);
          }}
          user={user}
          authLoading={authLoading}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      )}

      {showTopBar && tab === 'race' && (
        <LobbyOverlay
          connected={connected}
          driverName={driverName}
          onDriverNameChange={setDriverName}
          selectedTrack={selectedTrack}
          onSelectTrack={setSelectedTrack}
          withAi={withAi}
          onToggleAi={setWithAi}
          vehicle={vehicle}
          rooms={rooms}
          currentRoom={roomSnapshot}
          myPlayerId={myPlayerId}
          errorMessage={errorMessage}
          muted={muted}
          onToggleMute={handleToggleMute}
          onQuickPlay={handleQuickPlay}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onStartRace={handleStartRace}
          onOpenGarage={() => setTab('garage')}
          onUpdateRoomConfig={handleUpdateRoomConfig}
        />
      )}

      {showTopBar && tab === 'garage' && (
        <GaragePanel
          vehicle={vehicle}
          onChange={setVehicle}
          onSave={handleSaveGarage}
          saving={savingGarage}
          savedLabel={savedLabel}
          signedIn={Boolean(user)}
        />
      )}

      {showTopBar && tab === 'leaderboards' && (
        <LeaderboardView
          source={boardSource}
          onSourceChange={setBoardSource}
          trackFilter={trackFilter}
          onTrackFilterChange={setTrackFilter}
          cloudEntries={cloudEntries}
          sessionEntries={sessionEntries}
          cloudError={cloudError}
          signedIn={Boolean(user)}
          onSignIn={handleSignIn}
        />
      )}

      {inActiveRace && roomSnapshot && (
        <RaceHud
          snapshot={roomSnapshot}
          myPlayerId={myPlayerId}
          labels={labels}
          speedKmh={speedKmh}
          activeBanner={activeBanner}
          muted={muted}
          onToggleMute={handleToggleMute}
          onLeaveRace={handleLeaveRoom}
          onTouchInput={handleTouchInput}
        />
      )}

      {roomSnapshot?.phase === 'finished' && (
        <FinishOverlay
          snapshot={roomSnapshot}
          myPlayerId={myPlayerId}
          cloudSaved={cloudSavedForRun}
          signedIn={Boolean(user)}
          onRematch={handleRematch}
          onOpenGarage={() => {
            handleLeaveRoom();
            setTab('garage');
          }}
          onOpenLeaderboards={() => {
            handleLeaveRoom();
            setTab('leaderboards');
          }}
          onLeaveRoom={handleLeaveRoom}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ApexDashApp />
    </ErrorBoundary>
  );
}
