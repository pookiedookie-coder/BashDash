import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  addDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_VEHICLE,
  LeaderboardRecord,
  sanitizeDriverName,
  sanitizeVehicleConfig,
  TrackId,
  VALIDATION,
  VehicleConfig,
} from '../../shared/types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = sanitizeDriverName(user.displayName || user.email?.split('@')[0] || 'Driver');
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        ...(user.email ? { email: user.email.slice(0, 160) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudGarage(uid: string): Promise<VehicleConfig | null> {
  const path = `garages/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'garages', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<VehicleConfig>;
    return sanitizeVehicleConfig(data);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudGarage(uid: string, vehicle: VehicleConfig): Promise<void> {
  const path = `garages/${uid}`;
  const clean = sanitizeVehicleConfig(vehicle);
  try {
    const ref = doc(db, 'garages', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          ownerId: uid,
          ...clean,
          createdAt: snap.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitCloudLeaderboardEntry(params: {
  driverName: string;
  trackId: TrackId;
  vehicle: VehicleConfig;
  finishTimeMs: number;
  bestLapMs?: number | null;
  topSpeedKmh: number;
  score: number;
  placement: number;
  roomId: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

  const finishTimeMs = Math.min(
    VALIDATION.finishTimeMaxMs,
    Math.max(VALIDATION.finishTimeMinMs, Math.round(params.finishTimeMs))
  );
  const topSpeedKmh = Math.min(
    VALIDATION.topSpeedMaxKmh,
    Math.max(VALIDATION.topSpeedMinKmh, Math.round(params.topSpeedKmh))
  );
  const score = Math.min(VALIDATION.scoreMax, Math.max(VALIDATION.scoreMin, Math.round(params.score)));
  const placement = Math.min(8, Math.max(1, Math.round(params.placement)));
  const roomId = params.roomId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 32) || 'GP-MAIN';
  const cleanVehicle = sanitizeVehicleConfig(params.vehicle);
  const validBestLap =
    typeof params.bestLapMs === 'number' && params.bestLapMs >= 4000 && params.bestLapMs <= 300000
      ? Math.round(params.bestLapMs)
      : undefined;

  const path = 'leaderboard';
  try {
    const docRef = await addDoc(collection(db, path), {
      ownerId: user.uid,
      driverName: sanitizeDriverName(params.driverName),
      trackId: params.trackId,
      chassis: cleanVehicle.chassis,
      paintColor: cleanVehicle.paintColor,
      finishTimeMs,
      ...(validBestLap !== undefined ? { bestLapMs: validBestLap } : {}),
      topSpeedKmh,
      score,
      placement,
      roomId,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeGlobalLeaderboard(
  trackFilter: TrackId | 'all',
  onUpdate: (entries: LeaderboardRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'leaderboard';
  const col = collection(db, path);
  const q = query(col, where('score', '>=', 1), orderBy('score', 'desc'), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: LeaderboardRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: data.ownerId,
            driverName: String(data.driverName || 'Driver'),
            trackId: data.trackId as TrackId,
            chassis: data.chassis || DEFAULT_VEHICLE.chassis,
            paintColor: String(data.paintColor || '#f59e0b'),
            finishTimeMs: Number(data.finishTimeMs || 0),
            bestLapMs: typeof data.bestLapMs === 'number' ? data.bestLapMs : null,
            topSpeedKmh: Number(data.topSpeedKmh || 0),
            score: Number(data.score || 0),
            placement: Number(data.placement || 1),
            roomId: String(data.roomId || 'GP-01'),
            createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now(),
            source: 'cloud' as const,
          };
        })
        .filter((entry) => trackFilter === 'all' || entry.trackId === trackFilter);

      items.sort((a, b) => a.finishTimeMs - b.finishTimeMs);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}
