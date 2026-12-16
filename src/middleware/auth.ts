import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  SESSION_COOKIE_NAME,
  parseCookieHeader,
  verifySessionToken,
} from '../lib/session.ts';
import { getUserById, upsertFirebaseUser } from '../db/users.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  hasPassword: boolean;
}

export interface AuthRequest extends Request {
  dbUser?: AuthenticatedUser;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        res.status(401).json({ error: 'Unauthorized: Empty token' });
        return;
      }

      // First try verifying as a signed local session token (cheap HMAC check)
      const sessionPayload = verifySessionToken(token);
      if (sessionPayload) {
        const user = await getUserById(sessionPayload.userId);
        if (!user) {
          res.status(401).json({ error: 'Unauthorized: Account not found' });
          return;
        }
        req.dbUser = {
          id: user.id,
          uid: user.uid,
          email: user.email,
          name: user.name,
          avatarUrl: user.avatarUrl,
          hasPassword: Boolean(user.passwordHash),
        };
        next();
        return;
      }

      // Otherwise verify cryptographically as a Firebase ID token
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const dbUser = await upsertFirebaseUser(
          decoded.uid,
          decoded.email ?? `${decoded.uid}@firebase.local`,
          decoded.name ?? null,
          decoded.picture ?? null,
        );
        req.dbUser = {
          id: dbUser.id,
          uid: dbUser.uid,
          email: dbUser.email,
          name: dbUser.name,
          avatarUrl: dbUser.avatarUrl,
          hasPassword: Boolean(dbUser.passwordHash),
        };
        next();
        return;
      } catch (err) {
        console.error('Error verifying Firebase ID token:', err);
        res.status(401).json({ error: 'Unauthorized: Invalid token' });
        return;
      }
    }

    // Fallback to HttpOnly session cookie (for email/password auth persistence)
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken) {
      // CSRF protection on cookie-authenticated state-changing routes
      if (MUTATING_METHODS.has(req.method.toUpperCase())) {
        const requestedWith = req.headers['x-requested-with'];
        const origin = req.headers.origin;
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        const originMatchesHost =
          typeof origin === 'string' &&
          typeof host === 'string' &&
          (() => {
            try {
              return new URL(origin).host === host;
            } catch {
              return false;
            }
          })();

        if (requestedWith !== 'TaskFlow' && !originMatchesHost) {
          res.status(403).json({ error: 'Forbidden: Missing CSRF verification header' });
          return;
        }
      }

      const payload = verifySessionToken(cookieToken);
      if (payload) {
        const user = await getUserById(payload.userId);
        if (user) {
          req.dbUser = {
            id: user.id,
            uid: user.uid,
            email: user.email,
            name: user.name,
            avatarUrl: user.avatarUrl,
            hasPassword: Boolean(user.passwordHash),
          };
          next();
          return;
        }
      }
    }

    res.status(401).json({ error: 'Unauthorized: Please sign in to continue' });
  } catch (error) {
    console.error('Authentication middleware error:', error);
    res.status(500).json({ error: 'Authentication verification failed' });
  }
};
