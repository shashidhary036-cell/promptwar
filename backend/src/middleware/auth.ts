import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/database.js';

export type AppRole = 'student' | 'staff' | 'admin';

export interface AuthPayload {
  sub: string;
  email: string;
  role: AppRole;
  name: string;
  rollNo: string;
  jti: string;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET must be configured (>= 32 characters) in production.');
  }
  return configured || 'reclaimai_dev_jwt_secret_change_in_production_64_chars_minimum_key';
}

export function signAuthToken(user: {
  id: string;
  campus_email: string;
  role: AppRole;
  name: string;
  roll_no: string;
}): { token: string; jti: string } {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: user.id,
      email: user.campus_email,
      role: user.role,
      name: user.name,
      rollNo: user.roll_no,
      jti,
    },
    getJwtSecret(),
    { expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'] }
  );
  return { token, jti };
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.reclaimai_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;
    const db = getDb();

    // Check server-side logout revocation list
    const revoked = await db.query<{ jti: string }>('SELECT jti FROM revoked_tokens WHERE jti = $1', [decoded.jti]);
    if (revoked.rows.length > 0) {
      res.status(401).json({ error: 'Session has been logged out. Please sign in again.' });
      return;
    }

    // Verify user still exists and is not suspended
    const userRes = await db.query<{ id: string; role: AppRole; status: string; name: string; roll_no: string; campus_email: string }>(
      'SELECT id, role, status, name, roll_no, campus_email FROM users WHERE id = $1',
      [decoded.sub]
    );
    const dbUser = userRes.rows[0];
    if (!dbUser) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }
    if (dbUser.status === 'SUSPENDED') {
      res.status(403).json({ error: 'Account is suspended. Contact Campus Student Affairs.' });
      return;
    }

    // Always trust DB role over JWT claim in case role changed
    req.user = {
      sub: dbUser.id,
      email: dbUser.campus_email,
      role: dbUser.role,
      name: dbUser.name,
      rollNo: dbUser.roll_no,
      jti: decoded.jti,
      exp: decoded.exp,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      next();
      return;
    }
    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;
    const db = getDb();
    const revoked = await db.query<{ jti: string }>('SELECT jti FROM revoked_tokens WHERE jti = $1', [decoded.jti]);
    if (revoked.rows.length === 0) {
      const userRes = await db.query<{ id: string; role: AppRole; name: string; roll_no: string; campus_email: string }>(
        'SELECT id, role, name, roll_no, campus_email FROM users WHERE id = $1 AND status <> $2',
        [decoded.sub, 'SUSPENDED']
      );
      if (userRes.rows[0]) {
        const u = userRes.rows[0];
        req.user = { sub: u.id, email: u.campus_email, role: u.role, name: u.name, rollNo: u.roll_no, jti: decoded.jti, exp: decoded.exp };
      }
    }
  } catch {
    // Ignore invalid optional token cleanly
  }
  next();
}

export function requireRole(...allowed: AppRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({ error: `Forbidden: requires role ${allowed.join(' or ')}.` });
      return;
    }
    next();
  };
}
