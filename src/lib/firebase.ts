import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseRuntimeConfigPayload {
  configured: boolean;
  missingKeys: string[];
  invalidReasons: string[];
  config: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    messagingSenderId: string;
    appId: string;
    firestoreDatabaseId?: string;
  } | null;
}

function sanitizeValue(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^["']|["'],?;?$/g, '').trim();
}

function isPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    !value ||
    lower.includes('your_') ||
    lower.includes('my_') ||
    lower.includes('placeholder') ||
    lower.includes('example') ||
    lower === 'undefined' ||
    lower === 'null'
  );
}

function readBuildTimeEnvFallback(): FirebaseRuntimeConfigPayload {
  const apiKey = sanitizeValue(import.meta.env.VITE_FIREBASE_API_KEY);
  const authDomain = sanitizeValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId = sanitizeValue(import.meta.env.VITE_FIREBASE_PROJECT_ID);
  const storageBucket = sanitizeValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId = sanitizeValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const appId = sanitizeValue(import.meta.env.VITE_FIREBASE_APP_ID);
  const firestoreDatabaseId = sanitizeValue(import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID);

  const missingKeys: string[] = [];
  const invalidReasons: string[] = [];

  if (isPlaceholder(apiKey)) {
    missingKeys.push('VITE_FIREBASE_API_KEY');
  } else if (!/^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey)) {
    invalidReasons.push(
      'Format VITE_FIREBASE_API_KEY tidak valid (API Key Web Firebase harus diawali "AIza" tanpa tanda kutip, spasi, atau koma).',
    );
  }

  if (isPlaceholder(authDomain)) {
    missingKeys.push('VITE_FIREBASE_AUTH_DOMAIN');
  } else if (!authDomain.includes('.')) {
    invalidReasons.push('Format VITE_FIREBASE_AUTH_DOMAIN tidak valid (contoh: mnsyr-boot.firebaseapp.com).');
  }

  if (isPlaceholder(projectId)) {
    missingKeys.push('VITE_FIREBASE_PROJECT_ID');
  } else if (!/^[a-z0-9-]+$/.test(projectId)) {
    invalidReasons.push(
      'Format VITE_FIREBASE_PROJECT_ID tidak valid (harus huruf kecil/angka/tanda hubung, contoh: mnsyr-boot).',
    );
  }

  if (isPlaceholder(appId)) {
    missingKeys.push('VITE_FIREBASE_APP_ID');
  } else if (!appId.includes(':web:')) {
    invalidReasons.push('Format VITE_FIREBASE_APP_ID tidak valid (contoh: 1:1234567890:web:abcdef).');
  }

  const configured = missingKeys.length === 0 && invalidReasons.length === 0;

  return {
    configured,
    missingKeys,
    invalidReasons,
    config: configured
      ? {
          apiKey,
          authDomain,
          projectId,
          storageBucket,
          messagingSenderId,
          appId,
          firestoreDatabaseId,
        }
      : null,
  };
}

export let missingFirebaseConfigKeys: string[] = [];
export let invalidFirebaseConfigReasons: string[] = [];
export let isFirebaseConfigured = false;
export let activeFirebaseProjectId: string | null = null;

export let db: Firestore | null = null;
export let auth: Auth | null = null;
export const googleAuthProvider = new GoogleAuthProvider();

let appInstance: FirebaseApp | null = null;
let initPromise: Promise<FirebaseRuntimeConfigPayload> | null = null;

async function testConnection(targetDb: Firestore) {
  try {
    await getDocFromServer(doc(targetDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi ke Firestore gagal (client offline). Periksa konfigurasi Firebase.');
    }
  }
}

export async function initFirebaseClient(): Promise<FirebaseRuntimeConfigPayload> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let payload: FirebaseRuntimeConfigPayload | null = null;

    try {
      const res = await fetch('/api/firebase-config', { cache: 'no-store' });
      if (res.ok) {
        payload = (await res.json()) as FirebaseRuntimeConfigPayload;
      }
    } catch {
      // Fallback ke build-time env jika server route belum dapat diakses
    }

    if (!payload) {
      payload = readBuildTimeEnvFallback();
    } else if (!payload.configured) {
      // Jika server belum memiliki env var, cek juga build-time import.meta.env
      const buildFallback = readBuildTimeEnvFallback();
      if (buildFallback.configured) {
        payload = buildFallback;
      }
    }

    missingFirebaseConfigKeys = payload.missingKeys;
    invalidFirebaseConfigReasons = payload.invalidReasons;
    isFirebaseConfigured = payload.configured && Boolean(payload.config);
    activeFirebaseProjectId = payload.config?.projectId || null;

    if (isFirebaseConfigured && payload.config) {
      const { firestoreDatabaseId, ...webConfig } = payload.config;
      appInstance = getApps().length ? getApp() : initializeApp(webConfig);
      auth = getAuth(appInstance);
      db =
        firestoreDatabaseId && firestoreDatabaseId !== '(default)'
          ? getFirestore(appInstance, firestoreDatabaseId)
          : getFirestore(appInstance);
      void testConnection(db);
    }

    return payload;
  })();

  return initPromise;
}

function assertFirebaseAuthReady(): Auth {
  if (!auth) {
    const details = [...invalidFirebaseConfigReasons];
    if (missingFirebaseConfigKeys.length > 0) {
      details.push(`Variabel yang belum diisi: ${missingFirebaseConfigKeys.join(', ')}.`);
    }
    throw new Error(details.join(' ') || 'Konfigurasi Firebase belum lengkap atau tidak valid.');
  }
  return auth;
}

export const signInWithGoogle = () => {
  const readyAuth = assertFirebaseAuthReady();
  return signInWithPopup(readyAuth, googleAuthProvider);
};

export const signInWithEmail = (email: string, password: string) => {
  const readyAuth = assertFirebaseAuthReady();
  return signInWithEmailAndPassword(readyAuth, email, password);
};

export const registerWithEmail = async (email: string, password: string, displayName?: string) => {
  const readyAuth = assertFirebaseAuthReady();
  const credential = await createUserWithEmailAndPassword(readyAuth, email, password);
  if (displayName && displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  return credential;
};

export const updateAdminPassword = (newPassword: string) => {
  const readyAuth = assertFirebaseAuthReady();
  if (!readyAuth.currentUser) {
    throw new Error('Tidak ada sesi admin yang aktif.');
  }
  return updatePassword(readyAuth.currentUser, newPassword);
};

export const logOut = () => {
  const readyAuth = assertFirebaseAuthReady();
  return signOut(readyAuth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const readyAuth = assertFirebaseAuthReady();
  await readyAuth.authStateReady();
  const user = readyAuth.currentUser;
  if (!user) {
    throw new Error('Admin harus login terlebih dahulu.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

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
  path: string | null,
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
