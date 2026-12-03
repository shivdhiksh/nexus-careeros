import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID }
    : {}),
};

const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

export const isFirebaseClientConfigured = Boolean(
  (firebaseConfig.apiKey && firebaseConfig.projectId) || useEmulator,
);

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let emulatorsConnected = false;

async function initializeFirebaseInstances(): Promise<{
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}> {
  const [
    { initializeApp, getApps },
    { connectAuthEmulator, getAuth },
    { connectFirestoreEmulator, getFirestore },
  ] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore/lite'),
  ]);

  const activeConfig =
    useEmulator && !firebaseConfig.apiKey
      ? {
          apiKey: 'demo-emulator-key',
          authDomain: 'demo-nexus.firebaseapp.com',
          projectId: firebaseConfig.projectId || 'demo-nexus',
        }
      : firebaseConfig;

  const app = getApps()[0] ?? initializeApp(activeConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (useEmulator && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8081);
    emulatorsConnected = true;
  }
  return { app, auth, db };
}

/** Lazily initializes and caches the browser Firebase App, Auth, and Firestore Lite clients. */
export async function getFirebaseClients(): Promise<{
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} | null> {
  if (!isFirebaseClientConfigured) return null;
  if (!cachedApp) {
    const initialized = await initializeFirebaseInstances();
    cachedApp = initialized.app;
    cachedAuth = initialized.auth;
    cachedDb = initialized.db;
  }
  if (!cachedAuth || !cachedDb) return null;
  return { app: cachedApp, auth: cachedAuth, db: cachedDb };
}

export interface SessionIdentity {
  uid: string;
  isAnonymous: boolean;
  mode: 'firebase' | 'local-session';
  getIdToken: () => Promise<string | null>;
}

const LOCAL_UID_KEY = 'nexus_local_session_uid';

function getOrCreateLocalSessionUid(): string {
  const existing = window.sessionStorage.getItem(LOCAL_UID_KEY);
  if (existing) return existing;
  const created = `local-${crypto.randomUUID()}`;
  window.sessionStorage.setItem(LOCAL_UID_KEY, created);
  return created;
}

export async function initializeAnonymousSession(): Promise<SessionIdentity> {
  const clients = await getFirebaseClients();
  if (!clients) {
    const uid = getOrCreateLocalSessionUid();
    return {
      uid,
      isAnonymous: true,
      mode: 'local-session',
      getIdToken: () => Promise.resolve(null),
    };
  }

  const { auth } = clients;
  const { onAuthStateChanged, signInAnonymously } = await import('firebase/auth');

  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }

  const user =
    auth.currentUser ??
    (await new Promise<User>((resolve, reject) => {
      const unsub = onAuthStateChanged(
        auth,
        (currentUser) => {
          if (currentUser) {
            unsub();
            resolve(currentUser);
          }
        },
        (err) => {
          unsub();
          reject(err);
        },
      );

      signInAnonymously(auth).catch((err: unknown) => {
        unsub();
        reject(err instanceof Error ? err : new Error('Anonymous sign-in failed'));
      });
    }));

  return {
    uid: user.uid,
    isAnonymous: user.isAnonymous,
    mode: 'firebase',
    getIdToken: async () => user.getIdToken(),
  };
}
