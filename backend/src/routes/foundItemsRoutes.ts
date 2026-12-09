import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { reportSubmissionLimiter } from '../middleware/rateLimits.js';
import { recordAuditAction } from '../services/auditService.js';
import { decryptJsonSecret, encryptJsonSecret, encryptSecret } from '../services/cryptoVault.js';
import { retireMatchesForFoundItem, runMatchingForFoundItem } from '../services/matchingEngine.js';
import { detectAiManipulation, generateZeroLeakQuestions } from '../services/verificationEngine.js';
import { workflowController } from '../workflow/workflowController.js';

export const foundItemsRouter = Router();

const createFoundSchema = z.object({
  idempotencyKey: z.string().trim().max(80).optional(),
  category: z.string().trim().min(2).max(50),
  description: z.string().trim().min(6, 'Please add a short description of the item').max(2000),
  colour: z.string().trim().min(2).max(80),
  brand: z.string().trim().max(100).optional().default('Unspecified'),
  material: z.string().trim().max(60).optional().default('Unspecified'),
  foundDateTime: z.string().datetime().optional(),
  foundLocation: z.string().trim().min(2).max(180),
  keepingOrDeposited: z.enum(['KEPT_BY_FINDER', 'DEPOSITED_SECURITY', 'DROP_BOX']),
  currentCustodyLocation: z.string().trim().min(2).max(180),
  custodyDeskId: z.string().trim().max(40).optional().default('desk-main'),
  shelfBinCode: z.string().trim().max(40).optional(),
  conditionPill: z.string().trim().max(40).optional().default('Intact'),
  sealedDistinguishingMarks: z.string().trim().min(4, 'Provide at least one private verification clue').max(1500),
  sealedInnerContents: z.string().trim().max(1500).optional().default('Recorded at intake'),
  sensitivityFlags: z.array(z.enum(['PII_REDACTED', 'MEDICAL_P0', 'HAZMAT', 'CONTRABAND', 'PERISHABLE'])).optional().default([]),
  originalLanguage: z.enum(['en', 'te']).optional().default('en'),
  originalTranscript: z.string().trim().max(2000).optional(),
});

const custodyUpdateSchema = z.object({
  custodyDeskId: z.string().trim().min(2).max(40),
  currentCustodyLocation: z.string().trim().min(2).max(180),
  shelfBinCode: z.string().trim().min(2).max(40),
  custodyStatus: z
    .enum([
      'UNCONFIRMED_DROP',
      'WITH_FINDER',
      'IN_SECURITY_CUSTODY',
      'IN_TRANSIT_INTER_DESK',
      'RESTRICTED_VAULT',
      'DISPOSED_ARCHIVED',
    ])
    .optional(),
});

function inferValueTierServerSide(category: string): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  if (['Mobile Phone', 'Laptop', 'Wallet', 'Jewellery', 'Documents'].includes(category)) return 'CRITICAL';
  if (['Earbuds', 'Watch', 'Bag', 'Keys', 'College ID Card'].includes(category)) return 'HIGH';
  if (['Charger', 'Sports Equipment'].includes(category)) return 'MEDIUM';
  return 'LOW';
}

function formatPublicFound(row: Record<string, unknown>) {
  // ZERO-LEAK GUARANTEE: Never includes sealed_attributes_json, brand, exact color marks, or photos!
  return {
    id: row.id,
    assetTagCode: row.asset_tag_code,
    category: row.category,
    foundZone: row.found_location,
    custodyDeskName: row.current_custody_location,
    custodyStatus: row.custody_status,
    publicCoarseSummary: row.public_coarse_summary,
    publicBrowsable: Boolean(row.public_browsable),
    foundAt: row.found_date_time,
    valueTier: row.value_tier,
  };
}

function formatInternalFound(row: Record<string, unknown>, includeSealed: boolean) {
  return {
    id: row.id,
    assetTagCode: row.asset_tag_code,
    finderId: row.finder_user_id,
    finderLabel: row.finder_label,
    finderTrustTier: row.finder_trust_tier,
    category: row.category,
    colorFamily: row.colour,
    brand: row.brand,
    valueTier: row.value_tier,
    custodyStatus: row.custody_status,
    custodyDeskId: row.custody_desk_id,
    custodyDeskName: row.current_custody_location,
    keepingOrDeposited: row.keeping_or_deposited,
    shelfBinCode: row.shelf_bin_code,
    foundZone: row.found_location,
    foundAt: row.found_date_time,
    conditionPill: row.condition_pill,
    sensitivityFlags: Array.isArray(row.sensitivity_flags_json) ? row.sensitivity_flags_json : [],
    publicCoarseSummary: row.public_coarse_summary,
    publicBrowsable: Boolean(row.public_browsable),
    canonicalEnglishSummary: row.description,
    originalLanguage: row.original_language,
    originalTranscript: row.original_transcript ?? undefined,
    imageQualityScore: Number(row.image_quality_score ?? 0),
    exifStripped: Boolean(row.exif_stripped),
    piiRedacted: Boolean(row.pii_redacted),
    depositSlaDueAt: row.deposit_sla_due_at ?? undefined,
    retentionExpiresAt: row.retention_expires_at,
    aiStatus: row.ai_status,
    ...(includeSealed ? { sealedAttributes: decryptJsonSecret(row.sealed_attributes_json) } : {}),
  };
}

// GET /api/found-items/public — Zero-Leak Low-Value Redacted Commodity Board (Paginated)
foundItemsRouter.get('/public', async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const offset = (page - 1) * limit;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const zone = typeof req.query.zone === 'string' ? req.query.zone.trim() : '';

    const conditions = [`public_browsable = TRUE`, `custody_status = 'IN_SECURITY_CUSTODY'`];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(category ILIKE $${params.length} OR public_coarse_summary ILIKE $${params.length} OR found_location ILIKE $${params.length})`);
    }
    if (zone && zone !== 'ALL') {
      params.push(zone);
      conditions.push(`found_location = $${params.length}`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM found_items ${where}`, params);
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const hiddenRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM found_items WHERE public_browsable = FALSE AND custody_status NOT IN ('RELEASED','DISPOSED_ARCHIVED')`
    );

    const rowsRes = await db.query(
      `SELECT * FROM found_items ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      items: rowsRes.rows.map(formatPublicFound),
      hiddenValuablesCount: Number(hiddenRes.rows[0]?.cnt ?? 0),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/found-items — Students see ONLY their own submitted found items; Staff/Admin see full inventory
foundItemsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const offset = (page - 1) * limit;
    const deskId = typeof req.query.deskId === 'string' ? req.query.deskId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!isPrivileged) {
      params.push(req.user!.sub);
      conditions.push(`finder_user_id = $${params.length}`);
    }
    if (deskId && deskId !== 'ALL') {
      params.push(deskId);
      conditions.push(`custody_desk_id = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(asset_tag_code ILIKE $${params.length} OR description ILIKE $${params.length} OR category ILIKE $${params.length} OR shelf_bin_code ILIKE $${params.length})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM found_items ${where}`, params);
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const rowsRes = await db.query(
      `SELECT * FROM found_items ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      items: rowsRes.rows.map((r) => formatInternalFound(r, isPrivileged)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/found-items — Photographs NOT compulsory; supports authenticated & guest drop
foundItemsRouter.post('/', optionalAuth, reportSubmissionLimiter, async (req, res, next) => {
  try {
    const data = createFoundSchema.parse(req.body);
    const db = getDb();

    if (data.idempotencyKey && req.user) {
      const idem = await db.query(
        'SELECT * FROM found_items WHERE finder_user_id = $1 AND idempotency_key = $2',
        [req.user.sub, data.idempotencyKey]
      );
      if (idem.rows[0]) {
        res.status(200).json({ item: formatInternalFound(idem.rows[0], false), deduplicated: true });
        return;
      }
    }

    // Cross-finder duplicate detection (TC-16): detect if another user reported an identical item at the same zone within 2 hours
    let possibleDuplicateOf: string | null = null;
    const crossDupRes = await db.query<{ id: string; asset_tag_code: string }>(
      `SELECT id, asset_tag_code FROM found_items
       WHERE category = $1 AND LOWER(found_location) = LOWER($2) AND LOWER(colour) = LOWER($3)
         AND custody_status NOT IN ('RELEASED', 'DISPOSED_ARCHIVED')
         AND created_at > NOW() - INTERVAL '2 hours'
         AND (finder_user_id IS NULL OR finder_user_id <> COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000'::uuid))
       ORDER BY created_at DESC LIMIT 1`,
      [data.category, data.foundLocation, data.colour, req.user?.sub ?? null]
    );
    if (crossDupRes.rows[0]) {
      possibleDuplicateOf = crossDupRes.rows[0].asset_tag_code;
    }

    // Server-side determination of value tier & public browsability (never trust frontend!)
    const valueTier = inferValueTierServerSide(data.category);
    const hasSensitiveFlag = data.sensitivityFlags.length > 0;
    const publicBrowsable = valueTier === 'LOW' && !hasSensitiveFlag;
    const isHighValue = valueTier === 'HIGH' || valueTier === 'CRITICAL';

    const custodyStatus =
      data.sensitivityFlags.includes('CONTRABAND')
        ? 'RESTRICTED_VAULT'
        : data.keepingOrDeposited === 'DEPOSITED_SECURITY'
        ? 'IN_SECURITY_CUSTODY'
        : data.keepingOrDeposited === 'DROP_BOX'
        ? 'UNCONFIRMED_DROP'
        : 'WITH_FINDER';

    const id = crypto.randomUUID();
    const assetTagCode = `REC-2026-${Math.floor(10000 + Math.random() * 89999)}`;
    const finderTrustTier = !req.user
      ? 'ANONYMOUS_GUEST'
      : req.user.role === 'staff' || req.user.role === 'admin'
      ? 'SECURITY_DESK'
      : 'VERIFIED_STUDENT';

    // Detect AI manipulation / spam stuffing on found submissions
    const manip = detectAiManipulation(`${data.description} ${data.sealedDistinguishingMarks}`);
    if (manip.detected) {
      res.status(400).json({
        error: 'Submission blocked: detected prompt injection or keyword stuffing.',
        reasons: manip.reasons,
      });
      return;
    }

    const generatedQs = generateZeroLeakQuestions({
      category: data.category,
      sealedMarks: data.sealedDistinguishingMarks,
      sealedInnerContents: data.sealedInnerContents,
    });
    const verificationPrompts = generatedQs.map((q) => q.questionText);

    const sealedAttributes = {
      exactDistinguishingMarks: data.sealedDistinguishingMarks,
      innerContentsOrLockScreen: data.sealedInnerContents,
      verificationPrompts,
    };
    const encryptedSealedWrapper = { __enc: encryptJsonSecret(sealedAttributes) };

    const publicCoarseSummary = publicBrowsable
      ? `${data.category} — Found near ${data.foundLocation} (Coarse listing — no photo shown)`
      : `Hidden — ${valueTier} value item (Zero-Leak Blind Match Only)`;

    const shelfBin =
      data.shelfBinCode ||
      (custodyStatus === 'IN_SECURITY_CUSTODY' ? (isHighValue ? 'SAFE-A2' : 'SHELF-C1') : 'PENDING_SWEEP');

    const insertRes = await db.query(
      `INSERT INTO found_items
        (id, asset_tag_code, finder_user_id, idempotency_key, finder_label, finder_trust_tier, category, description, colour, brand, material, found_date_time, found_location, keeping_or_deposited, current_custody_location, custody_desk_id, shelf_bin_code, value_tier, custody_status, condition_pill, sensitivity_flags_json, public_coarse_summary, public_browsable, sealed_attributes_json, original_language, original_transcript, deposit_sla_due_at, retention_expires_at, ai_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24::jsonb,$25,$26,$27,$28,$29)
       RETURNING *`,
      [
        id,
        assetTagCode,
        req.user?.sub ?? null,
        data.idempotencyKey ?? null,
        req.user ? `${req.user.name} (${req.user.role.toUpperCase()})` : 'Anonymous Guest Drop',
        finderTrustTier,
        data.category,
        data.description,
        data.colour,
        data.brand,
        data.material,
        data.foundDateTime ?? new Date().toISOString(),
        data.foundLocation,
        data.keepingOrDeposited,
        data.currentCustodyLocation,
        data.custodyDeskId,
        shelfBin,
        valueTier,
        custodyStatus,
        data.conditionPill,
        JSON.stringify(data.sensitivityFlags),
        publicCoarseSummary,
        publicBrowsable,
        JSON.stringify(encryptedSealedWrapper),
        data.originalLanguage,
        data.originalTranscript ?? null,
        custodyStatus === 'WITH_FINDER' ? (isHighValue ? 'Due within 12 hours' : 'Due within 48 hours') : null,
        isHighValue ? '90 days (Campus Vault Policy)' : '30 days (Campus Shelf Policy)',
        process.env.GEMINI_API_KEY ? 'ENRICHED' : 'SQL_FALLBACK',
      ]
    );

    // Store normalized zero-leak verification questions with encrypted expected hints
    for (let i = 0; i < generatedQs.length; i++) {
      await db.query(
        `INSERT INTO verification_questions (id, found_item_id, question_text, expected_hint_private, display_order)
         VALUES ($1,$2,$3,$4,$5)`,
        [
          crypto.randomUUID(),
          id,
          generatedQs[i].questionText,
          encryptSecret(generatedQs[i].expectedHintPrivate),
          i + 1,
        ]
      );
    }

    // Coordinate Analysis Agent -> Matching Agent -> Potential Match -> Owner Notification
    const wfResult = await workflowController.onFoundReportSubmitted({
      foundItemId: id,
      finderUserId: req.user?.sub ?? null,
      analysisInput: {
        reportedCategory: data.category,
        description: data.description,
        colour: data.colour,
        brand: data.brand,
        material: data.material,
        originalTranscript: data.originalTranscript,
      },
      actor: {
        userId: req.user?.sub ?? null,
        name: req.user?.name ?? 'Anonymous Guest',
        role: req.user?.role.toUpperCase() ?? 'GUEST',
      },
    });

    await recordAuditAction({
      actorUserId: req.user?.sub ?? null,
      actorName: req.user?.name ?? 'Anonymous Guest',
      actorRole: req.user?.role.toUpperCase() ?? 'GUEST',
      actionType: 'INTAKE_FOUND_ITEM',
      targetType: 'FOUND_ITEM',
      targetId: `${assetTagCode} (${custodyStatus})`,
      details: { category: data.category, valueTier, desk: data.custodyDeskId, autoMatches: wfResult.matching.created },
    });

    res.status(201).json({
      item: formatInternalFound(insertRes.rows[0], req.user?.role === 'admin' || req.user?.role === 'staff'),
      matchesTriggered: wfResult.matching.created,
      workflowCaseIds: wfResult.workflowCaseIds,
      ...(possibleDuplicateOf ? { possibleDuplicateOf } : {}),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/found-items/:id/custody — Inter-Desk Transfer / Custody Update (Staff & Admin only)
foundItemsRouter.patch('/:id/custody', requireAuth, requireRole('staff', 'admin'), async (req, res, next) => {
  try {
    const patch = custodyUpdateSchema.parse(req.body);
    const db = getDb();

    const updated = await db.query(
      `UPDATE found_items
       SET custody_desk_id = $1,
           current_custody_location = $2,
           shelf_bin_code = $3,
           custody_status = COALESCE($4, 'IN_SECURITY_CUSTODY'),
           version = version + 1,
           updated_at = NOW()
       WHERE id = $5 AND custody_status <> 'RELEASED'
       RETURNING *`,
      [patch.custodyDeskId, patch.currentCustodyLocation, patch.shelfBinCode, patch.custodyStatus ?? null, req.params.id]
    );

    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Found item not found or already released.' });
      return;
    }

    // Re-match if confirmed into custody, or retire if archived/restricted
    const nextCustody = String(updated.rows[0].custody_status);
    if (nextCustody === 'DISPOSED_ARCHIVED' || nextCustody === 'RESTRICTED_VAULT') {
      await retireMatchesForFoundItem(String(req.params.id));
    } else if (nextCustody === 'IN_SECURITY_CUSTODY') {
      await runMatchingForFoundItem(String(req.params.id));
    }

    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'INTER_DESK_CUSTODY_TRANSFER',
      targetType: 'FOUND_ITEM',
      targetId: `${updated.rows[0].asset_tag_code} -> ${patch.currentCustodyLocation} (${patch.shelfBinCode})`,
    });

    res.json({ item: formatInternalFound(updated.rows[0], true) });
  } catch (err) {
    next(err);
  }
});

// POST /api/found-items/:id/report-refusal — Escalate Finder Refusing Handover or Demanding Fee
const refusalSchema = z.object({
  reason: z.string().trim().min(8, 'Describe the handover refusal or payment demand').max(1500),
  demandedPayment: z.boolean().optional().default(false),
});

foundItemsRouter.post('/:id/report-refusal', requireAuth, async (req, res, next) => {
  try {
    const data = refusalSchema.parse(req.body);
    const db = getDb();
    const foundRes = await db.query<{
      id: string;
      asset_tag_code: string;
      finder_user_id: string | null;
      custody_status: string;
      category: string;
    }>('SELECT id, asset_tag_code, finder_user_id, custody_status, category FROM found_items WHERE id = $1', [
      req.params.id,
    ]);
    const fi = foundRes.rows[0];
    if (!fi) {
      res.status(404).json({ error: 'Found item not found.' });
      return;
    }

    // Verify caller is admin/staff OR has an active match/recovery request linked to this found item
    if (req.user!.role === 'student') {
      const linked = await db.query(
        `SELECT 1 FROM matches m JOIN lost_items l ON l.id = m.lost_item_id
         WHERE m.found_item_id = $1 AND l.user_id = $2
         UNION
         SELECT 1 FROM recovery_requests WHERE found_item_id = $1 AND claimant_user_id = $2`,
        [fi.id, req.user!.sub]
      );
      if (linked.rows.length === 0) {
        res.status(403).json({ error: 'Forbidden: you can only report refusal on an item linked to your active match or claim.' });
        return;
      }
    }

    let finderRoll = 'UNKNOWN';
    let finderName = 'Anonymous / Unverified Finder';
    if (fi.finder_user_id) {
      const uRes = await db.query<{ name: string; roll_no: string }>('SELECT name, roll_no FROM users WHERE id = $1', [
        fi.finder_user_id,
      ]);
      if (uRes.rows[0]) {
        finderName = uRes.rows[0].name;
        finderRoll = uRes.rows[0].roll_no;
      }
      // Restrict finder account privileges & add fraud strike immediately
      await db.query(
        `UPDATE users SET status = 'TRUST_RESTRICTED', fraud_strikes = fraud_strikes + 1, trust_score = GREATEST(10, trust_score - 30), updated_at = NOW() WHERE id = $1`,
        [fi.finder_user_id]
      );
    }

    const caseCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;
    const abuseType = data.demandedPayment ? 'EXTORTION_UPI' : 'SLA_REFUSAL';

    await db.query(
      `INSERT INTO reports_and_abuse
        (id, case_code, reporter_user_id, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'CRITICAL',$9,$10,'USER_REPORT','ESCALATED_CSO')`,
      [
        crypto.randomUUID(),
        caseCode,
        req.user!.sub,
        fi.finder_user_id,
        finderName,
        finderRoll,
        fi.asset_tag_code,
        abuseType,
        `Finder handover refusal escalated for ${fi.category} (${fi.asset_tag_code}). ${data.demandedPayment ? 'PAYMENT/EXTORTION DEMAND REPORTED.' : 'Finder refused Security Desk deposit/handover.'}`,
        data.reason,
      ]
    );

    await db.query(
      `INSERT INTO verification_audit_history (id, found_item_id, actor_user_id, actor_name, actor_role, event_type, outcome, risk_score, details_json)
       VALUES ($1,$2,$3,$4,$5,'FINDER_REFUSAL_ESCALATED','ESCALATED_CSO',95,$6::jsonb)`,
      [
        crypto.randomUUID(),
        fi.id,
        req.user!.sub,
        req.user!.name,
        req.user!.role.toUpperCase(),
        JSON.stringify({ caseCode, demandedPayment: data.demandedPayment }),
      ]
    );

    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'ESCALATE_FINDER_REFUSAL',
      targetType: 'FOUND_ITEM',
      targetId: `${fi.asset_tag_code} -> ${caseCode}`,
      details: { demandedPayment: data.demandedPayment, finderRoll },
    });

    // Safe response: NEVER expose finder's personal phone or dorm to the owner!
    res.status(201).json({
      escalated: true,
      caseCode,
      status: 'ESCALATED_CSO',
      safetyGuidance:
        'Escalated directly to Campus Security Chief & Student Affairs. Do NOT pay any reward or confront the finder privately — Security will retrieve the item officially.',
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/found-items/:id — Admin only
foundItemsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const existing = await db.query<{ asset_tag_code: string; custody_status: string }>(
      'SELECT asset_tag_code, custody_status FROM found_items WHERE id = $1',
      [req.params.id]
    );
    if (!existing.rows[0]) {
      res.status(404).json({ error: 'Found item not found.' });
      return;
    }
    if (existing.rows[0].custody_status === 'RELEASED') {
      res.status(409).json({ error: 'Released custody items cannot be deleted for audit compliance.' });
      return;
    }
    await db.query('DELETE FROM found_items WHERE id = $1', [req.params.id]);
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: 'ADMIN',
      actionType: 'DELETE_FOUND_ITEM',
      targetType: 'FOUND_ITEM',
      targetId: existing.rows[0].asset_tag_code,
    });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});
