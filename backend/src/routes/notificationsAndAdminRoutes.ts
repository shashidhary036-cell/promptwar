import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { getMatchingConfig, updateMatchingConfig } from '../config/matchingConfig.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { recordAuditAction } from '../services/auditService.js';
import { recomputeAllActiveMatches } from '../services/matchingEngine.js';

export const notificationsAndAdminRouter = Router();

const userStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'TRUST_RESTRICTED', 'ALUMNI_GRACE', 'DELETION_HOLD']),
});

const fraudCreateSchema = z.object({
  reportedRollNo: z.string().trim().min(2).max(40).default('UNKNOWN'),
  reportedUserLabel: z.string().trim().min(2).max(140),
  relatedItemCode: z.string().trim().min(2).max(40),
  abuseType: z.enum([
    'EXTORTION_UPI',
    'FISHING_RING',
    'SLA_REFUSAL',
    'FAKE_CLAIM_ATTEMPT',
    'NSFW_SPAM',
    'MISTAKEN_HANDOVER',
  ]),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM']).optional().default('HIGH'),
  summary: z.string().trim().min(10).max(1500),
  evidenceSnippet: z.string().trim().max(1500).optional().default(''),
});

const fraudStatusSchema = z.object({
  status: z.enum(['OPEN', 'ESCALATED_CSO', 'RESOLVED']),
});

/* ---------------- NOTIFICATIONS (Strictly Scoped to Own User) ---------------- */
notificationsAndAdminRouter.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const rowsRes = await db.query(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.user!.sub]
    );
    res.json({
      items: rowsRes.rows.map((n) => ({
        id: n.id,
        priority: n.priority,
        category: n.category,
        title: n.title,
        message: n.message,
        channelsSent: Array.isArray(n.channels_sent_json) ? n.channels_sent_json : ['IN_APP'],
        timestamp: n.created_at,
        read: Boolean(n.is_read),
        actionUrl: n.action_url ?? undefined,
        actionLabel: n.action_label ?? undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.patch('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const updated = await db.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.user!.sub]
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ read: true });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.post('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user!.sub]);
    res.json({ allRead: true });
  } catch (err) {
    next(err);
  }
});

/* ---------------- ABUSE / EXTORTION SUBMISSION (Any Authenticated User) ---------------- */
notificationsAndAdminRouter.post('/reports-abuse', requireAuth, async (req, res, next) => {
  try {
    const data = fraudCreateSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const caseCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;

    await db.query(
      `INSERT INTO reports_and_abuse
        (id, case_code, reporter_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'USER_REPORT','OPEN')`,
      [
        id,
        caseCode,
        req.user!.sub,
        data.reportedUserLabel,
        data.reportedRollNo.toUpperCase(),
        data.relatedItemCode,
        data.abuseType,
        data.abuseType === 'EXTORTION_UPI' ? 'CRITICAL' : data.severity,
        data.summary,
        data.evidenceSnippet,
      ]
    );

    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'FILE_ABUSE_DISPUTE',
      targetType: 'ABUSE_REPORT',
      targetId: caseCode,
    });

    res.status(201).json({ id, caseCode, status: 'OPEN' });
  } catch (err) {
    next(err);
  }
});

/* ---------------- ADMIN & STAFF OPERATIONS ---------------- */
notificationsAndAdminRouter.get('/admin/users', requireAuth, requireRole('admin', 'staff'), async (req, res, next) => {
  try {
    const db = getDb();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const params: unknown[] = [];
    const where = q
      ? (params.push(`%${q}%`), 'WHERE name ILIKE $1 OR roll_no ILIKE $1 OR department ILIKE $1 OR campus_email ILIKE $1')
      : '';

    const rowsRes = await db.query(
      `SELECT id, roll_no, name, department, role, status, campus_email, alt_recovery_email, alt_phone, preferred_lang, trust_score, fraud_strikes, karma_points, created_at
       FROM users ${where} ORDER BY created_at DESC LIMIT 100`,
      params
    );

    res.json({
      items: rowsRes.rows.map((u) => ({
        id: u.id,
        rollNo: u.roll_no,
        name: u.name,
        department: u.department,
        role: u.role,
        status: u.status,
        campusEmail: u.campus_email,
        altRecoveryEmail: u.alt_recovery_email ?? '',
        altPhone: u.alt_phone ?? '',
        preferredLang: u.preferred_lang,
        trustScore: Number(u.trust_score),
        fraudStrikes: Number(u.fraud_strikes),
        karmaPoints: Number(u.karma_points),
        joinedAt: u.created_at,
        activeRecoveries: 0,
        registeredBelongings: [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.patch('/admin/users/:id/status', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { status } = userStatusSchema.parse(req.body);
    const db = getDb();
    if (req.params.id === req.user!.sub && status === 'SUSPENDED') {
      res.status(400).json({ error: 'Administrators cannot suspend their own active account.' });
      return;
    }
    const updated = await db.query<{ roll_no: string; status: string }>(
      'UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING roll_no, status',
      [status, req.params.id]
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: 'ADMIN',
      actionType: 'UPDATE_USER_STATUS',
      targetType: 'USER',
      targetId: `${updated.rows[0].roll_no} -> ${status}`,
    });
    res.json({ id: req.params.id, status });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.get('/admin/fraud', requireAuth, requireRole('admin', 'staff'), async (_req, res, next) => {
  try {
    const db = getDb();
    const rowsRes = await db.query('SELECT * FROM reports_and_abuse ORDER BY created_at DESC LIMIT 100');
    res.json({
      items: rowsRes.rows.map((f) => ({
        id: f.id,
        caseCode: f.case_code,
        type: f.abuse_type,
        severity: f.severity,
        reportedUser: f.reported_user_label,
        reportedRollNo: f.reported_roll_no,
        relatedItemCode: f.related_item_code,
        summary: f.summary,
        evidenceSnippet: f.evidence_snippet,
        detectedBy: f.detected_by,
        status: f.status,
        createdAt: f.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.patch('/admin/fraud/:id', requireAuth, requireRole('admin', 'staff'), async (req, res, next) => {
  try {
    const { status } = fraudStatusSchema.parse(req.body);
    const db = getDb();
    const updated = await db.query<{ case_code: string }>(
      'UPDATE reports_and_abuse SET status = $1, resolved_by = $2, updated_at = NOW() WHERE id = $3 RETURNING case_code',
      [status, req.user!.sub, req.params.id]
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Fraud report not found.' });
      return;
    }
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'UPDATE_FRAUD_CASE',
      targetType: 'ABUSE_REPORT',
      targetId: `${updated.rows[0].case_code} -> ${status}`,
    });
    res.json({ id: req.params.id, status });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.get('/admin/audit-logs', requireAuth, requireRole('admin', 'staff'), async (_req, res, next) => {
  try {
    const db = getDb();
    const rowsRes = await db.query('SELECT * FROM admin_actions ORDER BY seq_id DESC LIMIT 50');
    res.json({
      items: rowsRes.rows.map((a) => ({
        id: a.id,
        timestamp: a.created_at,
        actor: a.actor_name,
        role: a.actor_role,
        action: a.action_type,
        target: a.target_id,
        hashSnippet: `sha256:${String(a.row_hash).slice(0, 6)}...${String(a.row_hash).slice(-4)}`,
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsAndAdminRouter.get('/admin/analytics', requireAuth, requireRole('admin', 'staff'), async (_req, res, next) => {
  try {
    const db = getDb();
    const [lostCnt, foundCnt, recoveredCnt, fraudOpen, claimsPending] = await Promise.all([
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM lost_items'),
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM found_items'),
      db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM found_items WHERE custody_status = 'RELEASED'`),
      db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM reports_and_abuse WHERE status <> 'RESOLVED'`),
      db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM recovery_requests WHERE status IN ('UNDER_REVIEW','CONTESTED','AWAITING_2ND_APPROVAL')`
      ),
    ]);

    res.json({
      totals: {
        lostItems: Number(lostCnt.rows[0]?.cnt ?? 0),
        foundItems: Number(foundCnt.rows[0]?.cnt ?? 0),
        releasedItems: Number(recoveredCnt.rows[0]?.cnt ?? 0),
        openFraudCases: Number(fraudOpen.rows[0]?.cnt ?? 0),
        pendingClaims: Number(claimsPending.rows[0]?.cnt ?? 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------------- CONFIGURABLE MATCHING WEIGHTS & THRESHOLDS ---------------- */
const matchingConfigPatchSchema = z.object({
  weights: z
    .object({
      image: z.number().min(0).max(1).optional(),
      description: z.number().min(0).max(1).optional(),
      categoryAttributes: z.number().min(0).max(1).optional(),
      location: z.number().min(0).max(1).optional(),
      time: z.number().min(0).max(1).optional(),
    })
    .optional(),
  thresholds: z
    .object({
      highPriorityMin: z.number().int().min(65).max(95).optional(),
      possibleMatchMin: z.number().int().min(45).max(85).optional(),
      minimumRecordScore: z.number().int().min(20).max(60).optional(),
    })
    .optional(),
});

notificationsAndAdminRouter.get(
  '/admin/matching-config',
  requireAuth,
  requireRole('admin', 'staff'),
  (_req, res) => {
    res.json({ config: getMatchingConfig() });
  }
);

notificationsAndAdminRouter.patch(
  '/admin/matching-config',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const patch = matchingConfigPatchSchema.parse(req.body);
      const updated = updateMatchingConfig(patch);
      await recordAuditAction({
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: 'ADMIN',
        actionType: 'UPDATE_MATCHING_CONFIG',
        targetType: 'MATCHING_ENGINE',
        targetId: `High>=${updated.thresholds.highPriorityMin} Possible>=${updated.thresholds.possibleMatchMin}`,
        details: updated as unknown as Record<string, unknown>,
      });
      res.json({ config: updated });
    } catch (err) {
      next(err);
    }
  }
);

notificationsAndAdminRouter.post(
  '/admin/matches/recompute',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const summary = await recomputeAllActiveMatches();
      await recordAuditAction({
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: 'ADMIN',
        actionType: 'RECOMPUTE_ACTIVE_MATCHES',
        targetType: 'MATCHING_ENGINE',
        targetId: `${summary.lostProcessed} open lost reports re-ranked`,
        details: summary,
      });
      res.json({ recomputed: true, summary });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/admin/demo-reset — Repeatable Hackathon Demo Reset (strictly limited to 3 demo personas; disabled in prod unless ALLOW_DEMO_RESET=true)
const DEMO_PERSONA_EMAILS = [
  'rahul.verma@campus.edu.in',
  'kiran.kumar@campus.edu.in',
  'vikram.impostor@campus.edu.in',
];

notificationsAndAdminRouter.post(
  '/admin/demo-reset',
  requireAuth,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_RESET !== 'true') {
        res.status(403).json({ error: 'Demo reset is disabled in production.' });
        return;
      }
      const db = getDb();
      const usersRes = await db.query<{ id: string }>(
        `SELECT id FROM users WHERE campus_email = ANY($1::text[])`,
        [DEMO_PERSONA_EMAILS]
      );
      const userIds = usersRes.rows.map((u) => u.id);

      if (userIds.length > 0) {
        await db.transaction(async (tx) => {
          await tx.query(`DELETE FROM workflow_status_history WHERE workflow_case_id IN (SELECT id FROM workflow_cases WHERE owner_user_id = ANY($1::uuid[]) OR finder_user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM workflow_cases WHERE owner_user_id = ANY($1::uuid[]) OR finder_user_id = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM item_handover WHERE recovery_request_id IN (SELECT id FROM recovery_requests WHERE claimant_user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM verification_answers WHERE claimant_user_id = ANY($1::uuid[]) OR recovery_request_id IN (SELECT id FROM recovery_requests WHERE claimant_user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM verification_questions WHERE found_item_id IN (SELECT id FROM found_items WHERE finder_user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM recovery_requests WHERE claimant_user_id = ANY($1::uuid[]) OR found_item_id IN (SELECT id FROM found_items WHERE finder_user_id = ANY($1::uuid[])) OR lost_item_id IN (SELECT id FROM lost_items WHERE user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM matches WHERE lost_item_id IN (SELECT id FROM lost_items WHERE user_id = ANY($1::uuid[])) OR found_item_id IN (SELECT id FROM found_items WHERE finder_user_id = ANY($1::uuid[]))`, [userIds]);
          await tx.query(`DELETE FROM item_images WHERE uploaded_by = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM reports_and_abuse WHERE reporter_user_id = ANY($1::uuid[]) OR reported_user_id = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM lost_items WHERE user_id = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM found_items WHERE finder_user_id = ANY($1::uuid[])`, [userIds]);
          await tx.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [userIds]);
        });
      }

      res.json({ reset: true, clearedUsers: userIds.length, demoEmails: DEMO_PERSONA_EMAILS });
    } catch (err) {
      next(err);
    }
  }
);
