import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AppRole, requireAuth, signAuthToken } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimits.js';
import { recordAuditAction } from '../services/auditService.js';

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  rollNo: z.string().trim().min(3, 'Roll number or Staff ID is required').max(40),
  department: z.string().trim().min(2).max(140).default('General Campus'),
  campusEmail: z.string().trim().email('Valid email address required').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['student', 'staff']).optional().default('student'),
  altRecoveryEmail: z.string().trim().email('Valid alternate recovery email required').max(180),
  altPhone: z.string().trim().min(8, 'Alternate recovery phone required').max(60),
  preferredLang: z.enum(['en', 'te']).optional().default('en'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const forgotSchema = z.object({
  email: z.string().trim().email(),
});

const resetSchema = z.object({
  email: z.string().trim().email(),
  token: z.string().trim().min(16),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  altRecoveryEmail: z.string().trim().email().max(180).optional(),
  altPhone: z.string().trim().min(8).max(60).optional(),
  preferredLang: z.enum(['en', 'te']).optional(),
  registeredBelongings: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().trim().min(2).max(100),
        category: z.string().trim().min(2).max(50),
        qrTagCode: z.string().trim().min(3).max(40),
        serialHint: z.string().trim().max(100),
        color: z.string().trim().max(40),
      })
    )
    .max(25)
    .optional(),
});

function formatUser(row: Record<string, unknown>) {
  return {
    id: row.id,
    rollNo: row.roll_no,
    name: row.name,
    department: row.department,
    role: row.role,
    status: row.status,
    campusEmail: row.campus_email,
    altRecoveryEmail: row.alt_recovery_email ?? '',
    altPhone: row.alt_phone ?? '',
    preferredLang: row.preferred_lang,
    trustScore: Number(row.trust_score ?? 90),
    fraudStrikes: Number(row.fraud_strikes ?? 0),
    karmaPoints: Number(row.karma_points ?? 0),
    registeredBelongings: Array.isArray(row.registered_belongings_json)
      ? row.registered_belongings_json
      : [],
    createdAt: row.created_at,
  };
}

function setAuthCookie(res: import('express').Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('reclaimai_token', token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

// POST /api/auth/register
authRouter.post('/register', authRateLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const db = getDb();
    const emailLower = data.campusEmail.toLowerCase();
    const rollUpper = data.rollNo.toUpperCase();

    const existing = await db.query(
      'SELECT id FROM users WHERE LOWER(campus_email) = $1 OR UPPER(roll_no) = $2',
      [emailLower, rollUpper]
    );
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'An account with this email or Roll/Staff ID already exists.' });
      return;
    }

    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(data.password, 10);
    // Server strictly restricts self-registration to 'student' or 'staff' (never 'admin')
    const assignedRole: AppRole = data.role === 'staff' ? 'staff' : 'student';

    const insertRes = await db.query(
      `INSERT INTO users
        (id, roll_no, name, department, role, status, campus_email, password_hash, alt_recovery_email, alt_phone, preferred_lang, trust_score, karma_points)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$8,$9,$10,90,10)
       RETURNING *`,
      [
        id,
        rollUpper,
        data.name,
        data.department,
        assignedRole,
        emailLower,
        passwordHash,
        data.altRecoveryEmail.toLowerCase(),
        data.altPhone,
        data.preferredLang,
      ]
    );

    const created = insertRes.rows[0];
    const { token } = signAuthToken({
      id: String(created.id),
      campus_email: String(created.campus_email),
      role: created.role as AppRole,
      name: String(created.name),
      roll_no: String(created.roll_no),
    });

    setAuthCookie(res, token);
    await recordAuditAction({
      actorUserId: id,
      actorName: data.name,
      actorRole: assignedRole.toUpperCase(),
      actionType: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: rollUpper,
    });

    res.status(201).json({ token, user: formatUser(created) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
authRouter.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const db = getDb();
    const userRes = await db.query('SELECT * FROM users WHERE LOWER(campus_email) = $1', [
      data.email.toLowerCase(),
    ]);
    const user = userRes.rows[0];
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status === 'SUSPENDED') {
      res.status(403).json({ error: 'Account suspended. Contact Campus Student Affairs.' });
      return;
    }

    const ok = await bcrypt.compare(data.password, String(user.password_hash));
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const { token } = signAuthToken({
      id: String(user.id),
      campus_email: String(user.campus_email),
      role: user.role as AppRole,
      name: String(user.name),
      roll_no: String(user.roll_no),
    });

    setAuthCookie(res, token);
    res.json({ token, user: formatUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const expDate = req.user?.exp
      ? new Date(req.user.exp * 1000).toISOString()
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await db.query(
      `INSERT INTO revoked_tokens (jti, user_id, expires_at)
       VALUES ($1, $2, $3) ON CONFLICT (jti) DO NOTHING`,
      [req.user!.jti, req.user!.sub, expDate]
    );
    res.clearCookie('reclaimai_token');
    res.json({ message: 'Signed out cleanly. Token invalidated.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const userRes = await db.query('SELECT * FROM users WHERE id = $1', [req.user!.sub]);
    if (!userRes.rows[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: formatUser(userRes.rows[0]) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/auth/profile
authRouter.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const patch = profileUpdateSchema.parse(req.body);
    const db = getDb();

    const updated = await db.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           alt_recovery_email = COALESCE($2, alt_recovery_email),
           alt_phone = COALESCE($3, alt_phone),
           preferred_lang = COALESCE($4, preferred_lang),
           registered_belongings_json = COALESCE($5::jsonb, registered_belongings_json),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        patch.name ?? null,
        patch.altRecoveryEmail?.toLowerCase() ?? null,
        patch.altPhone ?? null,
        patch.preferredLang ?? null,
        patch.registeredBelongings ? JSON.stringify(patch.registeredBelongings) : null,
        req.user!.sub,
      ]
    );

    res.json({ user: formatUser(updated.rows[0]) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password
authRouter.post('/forgot-password', authRateLimiter, async (req, res, next) => {
  try {
    const { email } = forgotSchema.parse(req.body);
    const db = getDb();
    const emailLower = email.toLowerCase();

    const userRes = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(campus_email) = $1 OR LOWER(alt_recovery_email) = $1',
      [emailLower]
    );

    let devResetToken: string | undefined;
    if (userRes.rows[0]) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await db.query(
        'UPDATE users SET reset_token_hash = $1, reset_token_expires_at = $2, updated_at = NOW() WHERE id = $3',
        [tokenHash, expiresAt, userRes.rows[0].id]
      );
      if (process.env.NODE_ENV !== 'production') {
        devResetToken = rawToken;
      }
    }

    res.json({
      message: 'If an account matches that email, a 15-minute password reset link has been dispatched.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password
authRouter.post('/reset-password', authRateLimiter, async (req, res, next) => {
  try {
    const { email, token, newPassword } = resetSchema.parse(req.body);
    const db = getDb();
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const userRes = await db.query<{ id: string; reset_token_expires_at: string }>(
      `SELECT id, reset_token_expires_at FROM users
       WHERE (LOWER(campus_email) = $1 OR LOWER(alt_recovery_email) = $1)
         AND reset_token_hash = $2`,
      [email.toLowerCase(), tokenHash]
    );

    const row = userRes.rows[0];
    if (!row || new Date(row.reset_token_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Reset token is invalid or has expired.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.query(
      `UPDATE users
       SET password_hash = $1, reset_token_hash = NULL, reset_token_expires_at = NULL, updated_at = NOW()
       WHERE id = $2`,
      [newHash, row.id]
    );

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    next(err);
  }
});
