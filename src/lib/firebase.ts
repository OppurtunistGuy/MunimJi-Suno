import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import rawFirebaseConfig from '../../firebase-applet-config.json';
import { pickConfiguredValue } from '../shared/envConfig';

const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});

const resolvedFirebaseConfig = {
  apiKey: pickConfiguredValue(env.VITE_FIREBASE_API_KEY, rawFirebaseConfig.apiKey),
  authDomain: pickConfiguredValue(env.VITE_FIREBASE_AUTH_DOMAIN, rawFirebaseConfig.authDomain),
  projectId: pickConfiguredValue(env.VITE_FIREBASE_PROJECT_ID, rawFirebaseConfig.projectId),
  storageBucket: pickConfiguredValue(env.VITE_FIREBASE_STORAGE_BUCKET, rawFirebaseConfig.storageBucket),
  messagingSenderId: pickConfiguredValue(
    env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    rawFirebaseConfig.messagingSenderId
  ),
  appId: pickConfiguredValue(env.VITE_FIREBASE_APP_ID, rawFirebaseConfig.appId),
  firestoreDatabaseId: pickConfiguredValue(
    env.VITE_FIREBASE_DATABASE_ID,
    rawFirebaseConfig.firestoreDatabaseId
  ),
  oAuthClientId: pickConfiguredValue(
    env.VITE_FIREBASE_OAUTH_CLIENT_ID,
    rawFirebaseConfig.oAuthClientId
  ),
  recaptchaSiteKey: pickConfiguredValue(
    env.VITE_FIREBASE_RECAPTCHA_SITE_KEY,
    rawFirebaseConfig.recaptchaSiteKey
  ),
};

export const isFirebaseConfigured = Boolean(
  resolvedFirebaseConfig.apiKey &&
    resolvedFirebaseConfig.projectId &&
    resolvedFirebaseConfig.appId
);

let app: FirebaseApp | null = null;
let appCheckInstance: AppCheck | null = null;
let authInstance: Auth | null = null;
let firestoreInstance: Firestore | null = null;
let loginGoogleProvider: GoogleAuthProvider | null = null;
let driveGoogleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp({
      apiKey: resolvedFirebaseConfig.apiKey,
      authDomain:
        resolvedFirebaseConfig.authDomain || `${resolvedFirebaseConfig.projectId}.firebaseapp.com`,
      projectId: resolvedFirebaseConfig.projectId,
      storageBucket: resolvedFirebaseConfig.storageBucket || undefined,
      messagingSenderId: resolvedFirebaseConfig.messagingSenderId || undefined,
      appId: resolvedFirebaseConfig.appId,
    });
    if (typeof window !== 'undefined' && resolvedFirebaseConfig.recaptchaSiteKey) {
      try {
        appCheckInstance = initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(resolvedFirebaseConfig.recaptchaSiteKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch (appCheckErr) {
        console.warn('Firebase App Check skipped:', appCheckErr);
      }
    }
    authInstance = getAuth(app);
    firestoreInstance = resolvedFirebaseConfig.firestoreDatabaseId
      ? getFirestore(app, resolvedFirebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
    loginGoogleProvider = new GoogleAuthProvider();
    loginGoogleProvider.setCustomParameters({ prompt: 'select_account' });
    driveGoogleProvider = new GoogleAuthProvider();
    driveGoogleProvider.addScope('https://www.googleapis.com/auth/drive.file');
  } catch (err) {
    console.warn('Firebase initialization skipped due to invalid config:', err);
    app = null;
    appCheckInstance = null;
    authInstance = null;
    firestoreInstance = null;
    loginGoogleProvider = null;
    driveGoogleProvider = null;
  }
}

export const isAppCheckEnabled = Boolean(appCheckInstance);
export const auth = authInstance;
export const firestore = firestoreInstance as Firestore;

let cachedGoogleAccessToken: string | null = null;

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;
export type OperationType = (typeof OperationType)[keyof typeof OperationType];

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
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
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
      userId: authInstance?.currentUser?.uid,
      email: authInstance?.currentUser?.email,
      emailVerified: authInstance?.currentUser?.emailVerified,
      isAnonymous: authInstance?.currentUser?.isAnonymous,
      tenantId: authInstance?.currentUser?.tenantId,
      providerInfo:
        authInstance?.currentUser?.providerData?.map((provider) => ({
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

let lastTestedUid: string | null = null;

async function testConnection(uid: string) {
  if (!firestoreInstance || lastTestedUid === uid) return;
  lastTestedUid = uid;
  try {
    await getDocFromServer(doc(firestoreInstance, 'shops', uid));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export async function signInWithGoogle(): Promise<{ user: User; googleAccessToken: string | null }> {
  if (!authInstance || !loginGoogleProvider) {
    throw new Error('Firebase key not set (VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID)');
  }
  const result = await signInWithPopup(authInstance, loginGoogleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedGoogleAccessToken = credential?.accessToken ?? null;
  return { user: result.user, googleAccessToken: cachedGoogleAccessToken };
}

export async function refreshGoogleDrivePermission(): Promise<string | null> {
  if (!authInstance || !driveGoogleProvider) {
    throw new Error('Firebase key not set (VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID)');
  }
  const result = await signInWithPopup(authInstance, driveGoogleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedGoogleAccessToken = credential?.accessToken ?? null;
  return cachedGoogleAccessToken;
}

export async function signOutUser(): Promise<void> {
  cachedGoogleAccessToken = null;
  lastTestedUid = null;
  if (!authInstance) return;
  await signOut(authInstance);
}

export function subscribeAuthState(callback: (user: User | null) => void) {
  if (!authInstance) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, (user) => {
    if (!user) {
      cachedGoogleAccessToken = null;
      lastTestedUid = null;
    } else {
      void testConnection(user.uid);
    }
    callback(user);
  });
}
