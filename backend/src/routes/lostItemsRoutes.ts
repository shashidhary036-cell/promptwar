import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { reportSubmissionLimiter } from '../middleware/rateLimits.js';
import { recordAuditAction } from '../services/auditService.js';
import { decryptSecret, encryptSecret } from '../services/cryptoVault.js';
import { retireMatchesForLostItem, runMatchingForLostItem } from '../services/matchingEngine.js';
import { detectAiManipulation } from '../services/verificationEngine.js';
import { workflowController } from '../workflow/workflowController.js';

export const lostItemsRouter = Router();

const createLostSchema = z.object({
  idempotencyKey: z.string().trim().max(80).optional(),
  category: z.string().trim().min(2).max(50),
  itemName: z.string().trim().min(3, 'Item name must be at least 3 characters').max(180),
  description: z.string().trim().min(8, 'Please provide a brief description').max(2000),
  colour: z.string().trim().min(2).max(80),
  colorFamilies: z.array(z.string().trim().max(40)).max(4).optional(),
  brand: z.string().trim().max(100).optional().default('Unspecified'),
  material: z.string().trim().max(60).optional().default('Unspecified'),
  lostDateTime: z.string().datetime().optional(),
  lostDateWindow: z.string().trim().min(2).max(140).default('Earlier today'),
  location: z.string().trim().min(2).max(180),
  zones: z.array(z.string().trim().max(120)).max(10).optional(),
  locationUnknown: z.boolean().optional().default(false),
  distinctivePrivateFeatures: z.string().trim().min(6, 'Provide at least one private proof clue').max(1500),
  contactPreference: z
    .enum(['CAMPUS_EMAIL', 'CAMPUS_EMAIL_AND_ALT', 'SECURITY_DESK_ONLY'])
    .optional()
    .default('CAMPUS_EMAIL_AND_ALT'),
  altContact: z.string().trim().max(140).optional(),
  containedItems: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().trim().min(1).max(120),
        category: z.string().trim().max(50),
        status: z.enum(['MISSING', 'RECOVERED']).default('MISSING'),
      })
    )
    .max(15)
    .optional()
    .default([]),
  originalLanguage: z.enum(['en', 'te']).optional().default('en'),
  originalTranscript: z.string().trim().max(2000).optional(),
  urgency: z.enum(['NORMAL', 'HIGH', 'P0_URGENT']).optional(),
});

const updateLostSchema = z.object({
  itemName: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().min(8).max(2000).optional(),
  colour: z.string().trim().min(2).max(80).optional(),
  brand: z.string().trim().max(100).optional(),
  material: z.string().trim().max(60).optional(),
  location: z.string().trim().min(2).max(180).optional(),
  zones: z.array(z.string().trim().max(120)).max(10).optional(),
  locationUnknown: z.boolean().optional(),
  lostDateWindow: z.string().trim().min(2).max(140).optional(),
  distinctivePrivateFeatures: z.string().trim().min(6).max(1500).optional(),
  status: z.enum(['ACTIVE', 'MATCH_FOUND', 'PARTIALLY_RECOVERED', 'RECOVERED', 'CLOSED']).optional(),
});

function formatPublicLost(row: Record<string, unknown>) {
  // ZERO private ownership clues, ZERO alt_contact, ZERO owner email leaked publicly!
  return {
    id: row.id,
    trackingCode: row.tracking_code,
    title: row.item_name,
    category: row.category,
    colour: row.colour,
    colorFamilies: Array.isArray(row.color_families_json) ? row.color_families_json : [row.colour],
    brand: row.brand,
    zones: Array.isArray(row.zones_json) && row.zones_json.length > 0 ? row.zones_json : [row.location],
    location: row.location,
    locationUnknown: Boolean(row.location_unknown),
    lostDateWindow: row.lost_date_window,
    description: row.description,
    originalLanguage: row.original_language,
    urgency: row.urgency,
    status: row.status,
    createdAt: row.created_at,
  };
}

function formatPrivateLost(row: Record<string, unknown>) {
  return {
    ...formatPublicLost(row),
    ownerId: row.user_id,
    ownerName: row.owner_name ?? 'Campus Member',
    sealedProofHints: decryptSecret(String(row.distinctive_private_features ?? '')),
    contactPreference: row.contact_preference,
    altContact: row.alt_contact,
    altContactProvided: Boolean(row.alt_contact),
    containedItems: Array.isArray(row.contained_items_json) ? row.contained_items_json : [],
    originalTranscript: row.original_transcript ?? undefined,
    snapshotLocked: Boolean(row.snapshot_locked),
    hasReferencePhoto: Number(row.image_count ?? 0) > 0,
  };
}

// GET /api/lost-items/public — Redacted Campus Missing Alerts (Paginated)
lostItemsRouter.get('/public', async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const offset = (page - 1) * limit;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions: string[] = [`status NOT IN ('CLOSED', 'RECOVERED')`];
    const params: unknown[] = [];

    if (category && category !== 'ALL') {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(item_name ILIKE $${params.length} OR description ILIKE $${params.length} OR location ILIKE $${params.length})`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM lost_items ${where}`, params);
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const rowsRes = await db.query(
      `SELECT * FROM lost_items ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      items: rowsRes.rows.map(formatPublicLost),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/lost-items — Authenticated (Students see ONLY their own; Admin/Staff see all)
lostItemsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const offset = (page - 1) * limit;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    // Strict ownership isolation: students cannot list other users' private lost reports
    if (req.user!.role === 'student') {
      params.push(req.user!.sub);
      conditions.push(`l.user_id = $${params.length}`);
    }

    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`l.status = $${params.length}`);
    }
    if (category && category !== 'ALL') {
      params.push(category);
      conditions.push(`l.category = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(l.item_name ILIKE $${params.length} OR l.tracking_code ILIKE $${params.length} OR l.description ILIKE $${params.length} OR u.name ILIKE $${params.length})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM lost_items l JOIN users u ON u.id = l.user_id ${where}`,
      params
    );
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const rowsRes = await db.query(
      `SELECT l.*, u.name AS owner_name,
              (SELECT COUNT(*) FROM item_images ii WHERE ii.lost_item_id = l.id) AS image_count
       FROM lost_items l
       JOIN users u ON u.id = l.user_id
       ${where}
       ORDER BY l.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      items: rowsRes.rows.map(formatPrivateLost),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/lost-items/:id — Strict Ownership Enforcement
lostItemsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const resRow = await db.query(
      `SELECT l.*, u.name AS owner_name,
              (SELECT COUNT(*) FROM item_images ii WHERE ii.lost_item_id = l.id) AS image_count
       FROM lost_items l
       JOIN users u ON u.id = l.user_id
       WHERE l.id = $1`,
      [req.params.id]
    );
    const item = resRow.rows[0];
    if (!item) {
      res.status(404).json({ error: 'Lost report not found.' });
      return;
    }
    if (item.user_id !== req.user!.sub && req.user!.role === 'student') {
      res.status(403).json({ error: 'Forbidden: you cannot access another user’s private lost report.' });
      return;
    }
    res.json({ item: formatPrivateLost(item) });
  } catch (err) {
    next(err);
  }
});

// POST /api/lost-items — Server-Validated Creation + Duplicate Prevention + Auto Match Sweep
lostItemsRouter.post('/', requireAuth, reportSubmissionLimiter, async (req, res, next) => {
  try {
    const data = createLostSchema.parse(req.body);
    const db = getDb();

    // Duplicate prevention #1: Idempotency key check
    if (data.idempotencyKey) {
      const idem = await db.query(
        'SELECT l.*, u.name AS owner_name FROM lost_items l JOIN users u ON u.id = l.user_id WHERE l.user_id = $1 AND l.idempotency_key = $2',
        [req.user!.sub, data.idempotencyKey]
      );
      if (idem.rows[0]) {
        res.status(200).json({ item: formatPrivateLost(idem.rows[0]), deduplicated: true });
        return;
      }
    }

    // Per-user spam velocity guard (TC-22): students may submit at most 5 lost reports per 10 minutes
    if (req.user!.role === 'student') {
      const burstRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM lost_items WHERE user_id = $1 AND created_at > NOW() - INTERVAL '10 minutes'`,
        [req.user!.sub]
      );
      if (Number(burstRes.rows[0]?.cnt ?? 0) >= 5) {
        await recordAuditAction({
          actorUserId: req.user!.sub,
          actorName: req.user!.name,
          actorRole: 'STUDENT',
          actionType: 'SPAM_VELOCITY_THROTTLED',
          targetType: 'LOST_ITEM',
          targetId: req.user!.rollNo,
        });
        res.status(429).json({
          error: 'Too many lost reports submitted in a short period (max 5 per 10 minutes). Please wait before submitting again.',
        });
        return;
      }
    }

    // Duplicate prevention #2: Same user + category + identical item name within last 10 minutes
    const recentDup = await db.query(
      `SELECT id, tracking_code FROM lost_items
       WHERE user_id = $1 AND category = $2 AND LOWER(item_name) = LOWER($3)
         AND created_at > NOW() - INTERVAL '10 minutes'`,
      [req.user!.sub, data.category, data.itemName]
    );
    if (recentDup.rows[0]) {
      res.status(409).json({
        error: `Duplicate report detected: you already submitted "${data.itemName}" (${recentDup.rows[0].tracking_code}) minutes ago.`,
      });
      return;
    }

    // Anti-AI-Score-Manipulation check (prompt injection & keyword stuffing defense)
    const manip = detectAiManipulation(
      `${data.itemName} ${data.description} ${data.distinctivePrivateFeatures} ${data.brand}`
    );
    if (manip.detected) {
      const caseCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;
      await db.query(
        `INSERT INTO reports_and_abuse
          (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
         VALUES ($1,$2,$3,$4,$5,'LOST_SUBMISSION','AI_MANIPULATION',$6,$7,$8,'VELOCITY_RULE','OPEN')`,
        [
          crypto.randomUUID(),
          caseCode,
          req.user!.sub,
          req.user!.name,
          req.user!.rollNo,
          manip.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
          `Blocked attempted AI match-score manipulation during lost report submission: ${manip.reasons.join('; ')}`,
          data.description.slice(0, 240),
        ]
      );
      await db.query(
        `UPDATE users SET fraud_strikes = fraud_strikes + 1, trust_score = GREATEST(10, trust_score - 15), updated_at = NOW() WHERE id = $1`,
        [req.user!.sub]
      );
      await recordAuditAction({
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: req.user!.role.toUpperCase(),
        actionType: 'BLOCK_AI_MANIPULATION',
        targetType: 'LOST_ITEM',
        targetId: caseCode,
        details: { reasons: manip.reasons },
      });
      res.status(400).json({
        error: 'Submission blocked: detected suspicious AI score manipulation or keyword stuffing. Incident escalated for review.',
        reasons: manip.reasons,
      });
      return;
    }

    // Server determines urgency floor for critical items
    const computedUrgency =
      ['Mobile Phone', 'Wallet', 'Documents'].includes(data.category)
        ? 'P0_URGENT'
        : data.urgency ?? 'NORMAL';

    const id = crypto.randomUUID();
    const trackingCode = `LR-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    const colorFamilies = data.colorFamilies && data.colorFamilies.length > 0 ? data.colorFamilies : [data.colour];
    const zones = data.zones && data.zones.length > 0 ? data.zones : [data.location];
    const encryptedPrivateFeatures = encryptSecret(data.distinctivePrivateFeatures);

    const insertRes = await db.query(
      `INSERT INTO lost_items
        (id, tracking_code, user_id, idempotency_key, category, item_name, description, colour, color_families_json, brand, material, lost_date_time, lost_date_window, location, zones_json, location_unknown, distinctive_private_features, contact_preference, alt_contact, contained_items_json, original_language, original_transcript, urgency, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20::jsonb,$21,$22,$23,'ACTIVE')
       RETURNING *`,
      [
        id,
        trackingCode,
        req.user!.sub,
        data.idempotencyKey ?? null,
        data.category,
        data.itemName,
        data.description,
        data.colour,
        JSON.stringify(colorFamilies),
        data.brand,
        data.material,
        data.lostDateTime ?? null,
        data.lostDateWindow,
        data.locationUnknown ? 'Campus-Wide' : data.location,
        JSON.stringify(data.locationUnknown ? ['Campus-Wide'] : zones),
        data.locationUnknown,
        encryptedPrivateFeatures,
        data.contactPreference,
        data.altContact ?? null,
        JSON.stringify(data.containedItems),
        data.originalLanguage,
        data.originalTranscript ?? null,
        computedUrgency,
      ]
    );

    const created: Record<string, unknown> = { ...insertRes.rows[0], owner_name: req.user!.name };

    // Coordinate Analysis Agent -> Matching Agent -> Workflow Case lifecycle
    const wfResult = await workflowController.onLostReportSubmitted({
      lostItemId: id,
      ownerUserId: req.user!.sub,
      analysisInput: {
        reportedCategory: data.category,
        title: data.itemName,
        description: data.description,
        colour: data.colour,
        brand: data.brand,
        material: data.material,
        originalTranscript: data.originalTranscript,
      },
      actor: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role.toUpperCase() },
    });
    if (wfResult.matching.highOrPossibleCount > 0) {
      created.status = 'MATCH_FOUND';
    }

    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'CREATE_LOST_REPORT',
      targetType: 'LOST_ITEM',
      targetId: trackingCode,
      details: { category: data.category, autoMatches: wfResult.matching.created, workflowCaseId: wfResult.workflowCaseId },
    });

    res.status(201).json({
      item: formatPrivateLost(created),
      matchesTriggered: wfResult.matching.created,
      workflowCaseId: wfResult.workflowCaseId,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/lost-items/:id — Edit Report (Owner or Admin only; respects snapshot_locked!)
lostItemsRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const patch = updateLostSchema.parse(req.body);
    const db = getDb();

    const existingRes = await db.query('SELECT * FROM lost_items WHERE id = $1', [req.params.id]);
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Lost report not found.' });
      return;
    }

    const isOwner = existing.user_id === req.user!.sub;
    const isAdmin = req.user!.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'Forbidden: you can only edit your own lost reports.' });
      return;
    }

    // Anti-retroactive fraud lock: once verification begins (snapshot_locked = TRUE),
    // non-admin users CANNOT edit ANY report details (only closing the report is permitted).
    const triesToEditContent =
      patch.itemName !== undefined ||
      patch.description !== undefined ||
      patch.colour !== undefined ||
      patch.brand !== undefined ||
      patch.material !== undefined ||
      patch.location !== undefined ||
      patch.zones !== undefined ||
      patch.locationUnknown !== undefined ||
      patch.lostDateWindow !== undefined ||
      patch.distinctivePrivateFeatures !== undefined;

    if (!isAdmin && existing.snapshot_locked && triesToEditContent) {
      await db.query(
        `INSERT INTO verification_audit_history (id, actor_user_id, actor_name, actor_role, event_type, outcome, details_json)
         VALUES ($1,$2,$3,$4,'BLOCKED_POST_VERIFICATION_EDIT','BLOCKED',$5::jsonb)`,
        [
          crypto.randomUUID(),
          req.user!.sub,
          req.user!.name,
          req.user!.role.toUpperCase(),
          JSON.stringify({ lostItemId: req.params.id, attemptedFields: Object.keys(patch) }),
        ]
      );
      res.status(409).json({
        error: 'Report is locked because ownership verification has already begun. Editing report details after verification starts is prohibited.',
      });
      return;
    }

    // Check updated fields for AI manipulation
    if (triesToEditContent) {
      const manip = detectAiManipulation(
        `${patch.itemName ?? ''} ${patch.description ?? ''} ${patch.distinctivePrivateFeatures ?? ''}`
      );
      if (manip.detected) {
        res.status(400).json({
          error: 'Edit blocked: suspicious AI manipulation or keyword stuffing detected.',
          reasons: manip.reasons,
        });
        return;
      }
    }

    // Students may only close their own report; only admins can mark RECOVERED directly
    if (!isAdmin && patch.status && !['ACTIVE', 'CLOSED'].includes(patch.status)) {
      res.status(403).json({ error: 'Only administrators can set recovery status directly.' });
      return;
    }

    const encryptedPatchFeatures =
      patch.distinctivePrivateFeatures !== undefined ? encryptSecret(patch.distinctivePrivateFeatures) : null;

    const updatedRes = await db.query(
      `UPDATE lost_items
       SET item_name = COALESCE($1, item_name),
           description = COALESCE($2, description),
           colour = COALESCE($3, colour),
           brand = COALESCE($4, brand),
           material = COALESCE($5, material),
           location = COALESCE($6, location),
           zones_json = COALESCE($7::jsonb, zones_json),
           location_unknown = COALESCE($8, location_unknown),
           lost_date_window = COALESCE($9, lost_date_window),
           distinctive_private_features = COALESCE($10, distinctive_private_features),
           status = COALESCE($11, status),
           version = version + 1,
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        patch.itemName ?? null,
        patch.description ?? null,
        patch.colour ?? null,
        patch.brand ?? null,
        patch.material ?? null,
        patch.location ?? null,
        patch.zones ? JSON.stringify(patch.zones) : null,
        patch.locationUnknown ?? null,
        patch.lostDateWindow ?? null,
        encryptedPatchFeatures,
        patch.status ?? null,
        req.params.id,
      ]
    );

    // Trigger re-matching on relevant updates, or retire matches if marked CLOSED/RECOVERED
    const nextStatus = String(updatedRes.rows[0].status);
    let matchRefresh = { created: 0, updated: 0, highOrPossible: 0 };
    if (nextStatus === 'CLOSED' || nextStatus === 'RECOVERED') {
      await retireMatchesForLostItem(String(req.params.id));
    } else if (
      patch.itemName !== undefined ||
      patch.description !== undefined ||
      patch.colour !== undefined ||
      patch.brand !== undefined ||
      patch.material !== undefined ||
      patch.location !== undefined ||
      patch.zones !== undefined ||
      patch.locationUnknown !== undefined ||
      patch.distinctivePrivateFeatures !== undefined
    ) {
      matchRefresh = await runMatchingForLostItem(String(req.params.id));
    }

    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'UPDATE_LOST_REPORT',
      targetType: 'LOST_ITEM',
      targetId: String(existing.tracking_code),
      details: { updatedFields: Object.keys(patch), matchRefresh },
    });

    res.json({ item: formatPrivateLost({ ...updatedRes.rows[0], owner_name: req.user!.name }), matchRefresh });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/lost-items/:id — Delete Report (Owner or Admin; blocked if active recovery handover exists)
lostItemsRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const existingRes = await db.query('SELECT * FROM lost_items WHERE id = $1', [req.params.id]);
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Lost report not found.' });
      return;
    }
    if (existing.user_id !== req.user!.sub && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: you do not have permission to delete this report.' });
      return;
    }

    const activeClaim = await db.query(
      `SELECT id FROM recovery_requests WHERE lost_item_id = $1 AND status IN ('APPROVED_FOR_PICKUP','EXTENDED_HOLD','COMPLETED')`,
      [req.params.id]
    );
    if (activeClaim.rows.length > 0) {
      res.status(409).json({
        error: 'Cannot delete a report tied to an approved or completed physical handover.',
      });
      return;
    }

    await db.query('DELETE FROM lost_items WHERE id = $1', [req.params.id]);
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'DELETE_LOST_REPORT',
      targetType: 'LOST_ITEM',
      targetId: String(existing.tracking_code),
    });

    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});
