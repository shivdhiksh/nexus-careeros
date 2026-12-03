import type { NextFunction, Request, Response } from 'express';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { AppEnv } from '../config/env.js';
import { AppHttpError } from './errorHandler.js';

export interface AuthenticatedUser {
  uid: string;
  isAnonymous: boolean;
}

export type VerifyIdTokenFn = (token: string) => Promise<AuthenticatedUser>;

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthenticatedUser;
  }
}

let cachedAdminApp: App | null = null;

export function isFirebaseAdminConfigured(env: AppEnv): boolean {
  return Boolean(
    env.FIREBASE_PROJECT_ID ||
      env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      env.FIREBASE_AUTH_EMULATOR_HOST ||
      env.GOOGLE_APPLICATION_CREDENTIALS,
  );
}

function getFirebaseAdminApp(env: AppEnv): App {
  if (cachedAdminApp) return cachedAdminApp;
  const existing = getApps()[0];
  if (existing) {
    cachedAdminApp = existing;
    return existing;
  }

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as Record<string, string>;
    cachedAdminApp = initializeApp({
      credential: cert(parsed),
      ...(env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : {}),
    });
    return cachedAdminApp;
  }

  cachedAdminApp = initializeApp(
    env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : undefined,
  );
  return cachedAdminApp;
}

export function createFirebaseTokenVerifier(env: AppEnv): VerifyIdTokenFn | null {
  if (!isFirebaseAdminConfigured(env)) {
    return null;
  }
  const adminApp = getFirebaseAdminApp(env);
  const auth = getAuth(adminApp);
  const checkRevoked = Boolean(
    env.FIREBASE_SERVICE_ACCOUNT_JSON || env.GOOGLE_APPLICATION_CREDENTIALS,
  );

  return async (token: string): Promise<AuthenticatedUser> => {
    const decoded = await auth.verifyIdToken(token, checkRevoked);
    const signInProvider = decoded.firebase.sign_in_provider;
    return {
      uid: decoded.uid,
      isAnonymous: signInProvider === 'anonymous',
    };
  };
}

export function getAuthenticatedUid(req: Request): string {
  const uid = req.authUser?.uid;
  if (!uid) {
    throw new AppHttpError(401, 'UNAUTHORIZED', 'Authenticated user identity is required.');
  }
  return uid;
}

export function createAuthMiddleware(verifyToken: VerifyIdTokenFn | null) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!verifyToken) {
      res.status(503).json({
        error: 'FIREBASE_AUTH_UNCONFIGURED',
        message:
          'Firebase Admin authentication is not configured on the server. Set FIREBASE_PROJECT_ID or FIREBASE_AUTH_EMULATOR_HOST.',
      });
      return;
    }

    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Missing Bearer authentication token.',
      });
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token || token.length > 4096) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Invalid authentication token format.',
      });
      return;
    }

    try {
      req.authUser = await verifyToken(token);
      next();
    } catch {
      res.status(401).json({
        error: 'INVALID_TOKEN',
        message: 'Authentication token could not be verified or has expired.',
      });
    }
  };
}
