import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import firebaseConfig from '../../../firebase-applet-config.json' with { type: 'json' };
import { pickConfiguredValue } from '../../shared/envConfig.ts';

const resolvedProjectId = pickConfiguredValue(
  process.env.FIREBASE_PROJECT_ID,
  process.env.VITE_FIREBASE_PROJECT_ID,
  firebaseConfig.projectId
);

let _adminAuth: Auth | null = null;

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(resolvedProjectId);
}

export function getAdminAuth(): Auth | null {
  if (!resolvedProjectId) {
    return null;
  }
  if (!getApps().length) {
    initializeApp({
      projectId: resolvedProjectId,
    });
  }
  if (!_adminAuth) {
    _adminAuth = getAuth();
  }
  return _adminAuth;
}
