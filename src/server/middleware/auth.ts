import type { NextFunction, Request, Response } from 'express';
import { getAdminAuth, isFirebaseAdminConfigured } from '../lib/firebaseAdmin.ts';

export interface AuthContext {
  uid: string;
  email: string;
  name: string;
}

export interface AuthedRequest extends Request {
  authCtx?: AuthContext;
}

export async function verifyFirebaseToken(idToken: string): Promise<AuthContext> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    throw new Error('Firebase key not set (FIREBASE_PROJECT_ID)');
  }
  const decoded = await adminAuth.verifyIdToken(idToken);
  const email = decoded.email || `${decoded.uid}@voicemunim.local`;
  const name =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0] || 'Shop Owner';

  return {
    uid: decoded.uid,
    email,
    name,
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!isFirebaseAdminConfigured()) {
    return res.status(503).json({
      ok: false,
      error: {
        code: 'KEY_NOT_SET',
        message: 'Firebase key not set (FIREBASE_PROJECT_ID)',
      },
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      ok: false,
      error: { message: 'Unauthorized: Missing Firebase ID token' },
    });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    req.authCtx = await verifyFirebaseToken(token);
    next();
  } catch (err) {
    console.error('Firebase token verification failed:', err);
    return res.status(401).json({
      ok: false,
      error: { message: 'Unauthorized: Invalid or expired session token' },
    });
  }
}
