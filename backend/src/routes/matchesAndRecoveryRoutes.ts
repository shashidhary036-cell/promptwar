import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ADVISORY_DISCLAIMER, classifyMatchScore } from '../config/matchingConfig.js';
import { recordAuditAction } from '../services/auditService.js';
import { decryptJsonSecret, decryptSecret, encryptSecret } from '../services/cryptoVault.js';
import { retireMatchesForFoundItem, retireMatchesForLostItem } from '../services/matchingEngine.js';
import {
  detectAiManipulation,
  evaluateVerificationAnswers,
  generateZeroLeakQuestions,
} from '../services/verificationEngine.js';
import { workflowController } from '../workflow/workflowController.js';

export const matchesAndRecoveryRouter = Router();

const submitRecoverySchema = z.object({
  matchId: z.string().uuid('Valid matchId required'),
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid().optional(),
        question: z.string().trim().min(3).max(500),
        answer: z.string().trim().min(5, 'Each answer must be at least 5 characters').max(1500),
      })
    )
    .min(1, 'At least one verification answer is required')
    .max(5),
});

const proxySchema = z.object({
  proxyName: z.string().trim().min(2).max(120),
  proxyRollNo: z.string().trim().min(3).max(40),
});

const holdSchema = z.object({
  days: z.number().int().min(1).max(14),
});

const approveSchema = z.object({
  note: z.string().trim().max(500).optional().default('Verified against sealed custody attributes'),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(3).max(500).default('Proof did not match sealed records'),
  addFraudStrike: z.boolean().optional().default(false),
});

const handoverSchema = z.object({
  collectorIdVerified: z.string().trim().min(3, 'Physical College/Govt ID is required').max(80),
  collectorType: z.enum(['OWNER', 'PROXY']).optional().default('OWNER'),
  physicalChecksPassed: z.array(z.string().trim().min(2)).min(1, 'Complete physical verification checks'),
  handoverNotes: z.string().trim().max(500).optional(),
});

function formatMatch(row: Record<string, unknown>, rank?: number) {
  const score = Number(row.composite_score);
  const priorityTier = (row.priority_tier as string | undefined) || classifyMatchScore(score);
  const isFallback = Boolean(row.is_fallback) || row.match_engine === 'SQL_FALLBACK';
  // ZERO sealed attributes returned!
  return {
    id: row.id,
    rank: rank ?? 1,
    lostReportId: row.lost_item_id,
    foundItemId: row.found_item_id,
    lostTitle: row.lost_title,
    foundCoarseLabel: `${row.found_category} in custody (${row.found_custody_location})`,
    category: row.found_category,
    matchEngine: row.match_engine,
    compositeScore: score,
    priorityTier,
    isFallback,
    fallbackNotice:
      row.fallback_notice ??
      (isFallback
        ? 'Computed using controlled rule-based fallback logic because Gemini AI API is unavailable.'
        : undefined),
    advisoryDisclaimer: row.advisory_disclaimer || ADVISORY_DISCLAIMER,
    canClaimDirectly: priorityTier !== 'LOW_PRIORITY',
    scoreBreakdown: row.score_breakdown_json ?? {},
    ambiguityWarning: Boolean(row.ambiguity_warning),
    ambiguityNote: row.ambiguity_note ?? undefined,
    crossLingualMatched: Boolean(row.cross_lingual_matched),
    status: row.status,
    interestConfirmed: Boolean(row.interest_confirmed_at) || row.status === 'VERIFICATION_STARTED' || row.status === 'CONVERTED_TO_CLAIM',
    createdAt: row.created_at,
    safeMatchReasons: Array.isArray(row.safe_match_reasons_json) ? row.safe_match_reasons_json : [],
    custodyDeskName: row.found_custody_location,
    valueTier: row.found_value_tier,
  };
}

// GET /api/matches — Ranked matches excluding returned/closed items
matchesAndRecoveryRouter.get('/matches', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    const conditions = [
      `m.status <> 'RETIRED_ITEM_CLOSED'`,
      `l.status NOT IN ('RECOVERED', 'CLOSED')`,
      `f.custody_status NOT IN ('RELEASED', 'DISPOSED_ARCHIVED', 'RESTRICTED_VAULT')`,
    ];
    const params: unknown[] = [];
    if (!isPrivileged) {
      params.push(req.user!.sub);
      conditions.push(`l.user_id = $${params.length}`);
    }

    const rowsRes = await db.query(
      `SELECT m.*, l.item_name AS lost_title, l.user_id AS owner_id,
              f.category AS found_category, f.current_custody_location AS found_custody_location, f.value_tier AS found_value_tier
       FROM matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY m.composite_score DESC, m.updated_at DESC LIMIT 100`,
      params
    );

    res.json({ items: rowsRes.rows.map((r, i) => formatMatch(r, i + 1)) });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id — Ownership protected + returns ONLY neutral verification questions (never expected_hint_private!)
matchesAndRecoveryRouter.get('/matches/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const resRow = await db.query(
      `SELECT m.*, l.item_name AS lost_title, l.user_id AS owner_id,
              f.category AS found_category, f.current_custody_location AS found_custody_location, f.value_tier AS found_value_tier
       FROM matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = $1`,
      [req.params.id]
    );
    const row = resRow.rows[0];
    if (!row) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    if (row.owner_id !== req.user!.sub && req.user!.role === 'student') {
      res.status(403).json({ error: 'Forbidden: you cannot access another user’s match.' });
      return;
    }

    const qRes = await db.query<{ id: string; question_text: string }>(
      'SELECT id, question_text FROM verification_questions WHERE found_item_id = $1 ORDER BY display_order ASC',
      [row.found_item_id]
    );

    res.json({
      match: formatMatch(row),
      verificationQuestions: qRes.rows.map((q) => ({ id: q.id, questionText: q.question_text })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/confirm-interest — Step 2 of Verification: Owner Confirms Interest -> Locks Report & Generates Zero-Leak Questions
matchesAndRecoveryRouter.post('/matches/:id/confirm-interest', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const resRow = await db.query(
      `SELECT m.*, l.user_id AS owner_id, l.tracking_code,
              f.category AS found_category, f.sealed_attributes_json, f.asset_tag_code
       FROM matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = $1`,
      [req.params.id]
    );
    const m = resRow.rows[0];
    if (!m) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    if (m.owner_id !== req.user!.sub && req.user!.role === 'student') {
      res.status(403).json({ error: 'Forbidden: you cannot confirm interest on another user’s match.' });
      return;
    }
    const tier = (m.priority_tier as string | undefined) || classifyMatchScore(Number(m.composite_score));
    if (tier === 'LOW_PRIORITY' && req.user!.role === 'student') {
      res.status(400).json({
        error: `Low-confidence candidate (${m.composite_score}% < 60%) cannot start blind verification. Refine your report with more specific details.`,
      });
      return;
    }

    // Immediately lock the lost report so user cannot edit it after verification begins!
    await db.query(
      `UPDATE lost_items SET snapshot_locked = TRUE, updated_at = NOW() WHERE id = $1`,
      [m.lost_item_id]
    );
    await db.query(
      `UPDATE matches SET status = 'VERIFICATION_STARTED', interest_confirmed_at = COALESCE(interest_confirmed_at, NOW()), updated_at = NOW() WHERE id = $1`,
      [m.id]
    );

    // Fetch or dynamically generate zero-leak questions from decrypted sealed attributes
    let qRes = await db.query<{ id: string; question_text: string }>(
      'SELECT id, question_text FROM verification_questions WHERE found_item_id = $1 ORDER BY display_order ASC',
      [m.found_item_id]
    );

    if (qRes.rows.length === 0) {
      const sealed = decryptJsonSecret<{ exactDistinguishingMarks?: string; innerContentsOrLockScreen?: string; serialOrIdHint?: string }>(
        m.sealed_attributes_json
      );
      const generated = generateZeroLeakQuestions({
        category: String(m.found_category),
        sealedMarks: sealed.exactDistinguishingMarks ?? '',
        sealedInnerContents: sealed.innerContentsOrLockScreen ?? '',
        serialOrIdHint: sealed.serialOrIdHint,
      });
      for (let i = 0; i < generated.length; i++) {
        await db.query(
          `INSERT INTO verification_questions (id, found_item_id, question_text, expected_hint_private, display_order)
           VALUES ($1,$2,$3,$4,$5)`,
          [crypto.randomUUID(), m.found_item_id, generated[i].questionText, encryptSecret(generated[i].expectedHintPrivate), i + 1]
        );
      }
      qRes = await db.query<{ id: string; question_text: string }>(
        'SELECT id, question_text FROM verification_questions WHERE found_item_id = $1 ORDER BY display_order ASC',
        [m.found_item_id]
      );
    }

    await db.query(
      `INSERT INTO verification_audit_history (id, match_id, found_item_id, actor_user_id, actor_name, actor_role, event_type, outcome, details_json)
       VALUES ($1,$2,$3,$4,$5,$6,'INTEREST_CONFIRMED_AND_REPORT_LOCKED','VERIFICATION_STARTED',$7::jsonb)`,
      [
        crypto.randomUUID(),
        m.id,
        m.found_item_id,
        req.user!.sub,
        req.user!.name,
        req.user!.role.toUpperCase(),
        JSON.stringify({ lostTrackingCode: m.tracking_code, questionsServed: qRes.rows.length }),
      ]
    );

    // Synchronize central 4-agent workflow -> VERIFICATION_PENDING
    const wfConfirm = await workflowController.onOwnerConfirmsInterest({
      matchId: String(m.id),
      lostItemId: String(m.lost_item_id),
      foundItemId: String(m.found_item_id),
      ownerUserId: String(m.owner_id),
      actor: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role.toUpperCase() },
    });

    // STRICT ZERO-LEAK RESPONSE: Return ONLY questionText (never expected_hint_private!)
    res.json({
      interestConfirmed: true,
      reportSnapshotLocked: true,
      workflowCaseId: wfConfirm.id,
      verificationQuestions: qRes.rows.map((q) => ({ id: q.id, questionText: q.question_text })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/dismiss
matchesAndRecoveryRouter.post('/matches/:id/dismiss', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const check = await db.query<{ owner_id: string }>(
      'SELECT l.user_id AS owner_id FROM matches m JOIN lost_items l ON l.id = m.lost_item_id WHERE m.id = $1',
      [req.params.id]
    );
    if (!check.rows[0]) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    if (check.rows[0].owner_id !== req.user!.sub && req.user!.role === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    await db.query(`UPDATE matches SET status = 'DISMISSED', updated_at = NOW() WHERE id = $1`, [req.params.id]);
    res.json({ dismissed: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/recovery-requests — Students see ONLY their own claims; Staff/Admin see all
matchesAndRecoveryRouter.get('/recovery-requests', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    const params: unknown[] = [];
    const where = isPrivileged ? '' : (params.push(req.user!.sub), 'WHERE r.claimant_user_id = $1');

    const rowsRes = await db.query(
      `SELECT r.*, l.item_name AS item_label, f.asset_tag_code, f.category, f.value_tier,
              f.current_custody_location AS desk_name, f.shelf_bin_code,
              u.name AS claimant_name, u.roll_no AS claimant_roll_no
       FROM recovery_requests r
       JOIN lost_items l ON l.id = r.lost_item_id
       JOIN found_items f ON f.id = r.found_item_id
       JOIN users u ON u.id = r.claimant_user_id
       ${where}
       ORDER BY r.created_at DESC LIMIT 100`,
      params
    );

    const claims = [];
    for (const row of rowsRes.rows) {
      const ansRes = await db.query<{ question_text: string; answer_text: string }>(
        'SELECT question_text, answer_text FROM verification_answers WHERE recovery_request_id = $1 ORDER BY created_at ASC',
        [row.id]
      );
      claims.push({
        id: row.id,
        claimCode: row.claim_code,
        matchId: row.match_id,
        lostReportId: row.lost_item_id,
        foundItemId: row.found_item_id,
        assetTagCode: row.asset_tag_code,
        itemLabel: row.item_label,
        category: row.category,
        valueTier: row.value_tier,
        claimantId: row.claimant_user_id,
        claimantName: row.claimant_name,
        claimantRollNo: row.claimant_roll_no,
        status: row.status,
        verificationResult: row.verification_result ?? 'PENDING',
        cooldownUntil: row.cooldown_until ?? undefined,
        attemptCount: Number(row.attempt_count),
        maxAttempts: Number(row.max_attempts),
        fraudRiskScore: Number(row.fraud_risk_score),
        blindAnswers: ansRes.rows.map((a) => ({ question: a.question_text, answer: a.answer_text })),
        aiEvidenceSummary: row.ai_evidence_summary,
        aiContradictions: Array.isArray(row.ai_contradictions_json) ? row.ai_contradictions_json : [],
        requiresFourEyes: Boolean(row.requires_four_eyes),
        stage1ApprovedBy: row.stage1_approver_label ?? undefined,
        stage2ApprovedBy: row.stage2_approver_label ?? undefined,
        deskName: row.desk_name,
        deskLocation: 'Campus Custody Desk (See Campus Map)',
        shelfBinCode: row.shelf_bin_code,
        requiredPhysicalChecks: Array.isArray(row.required_physical_checks_json) ? row.required_physical_checks_json : [],
        authorizedProxy: row.authorized_proxy_json ?? undefined,
        extendedHoldUntil: row.extended_hold_until ?? undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        timeline: Array.isArray(row.timeline_json) ? row.timeline_json : [],
      });
    }

    res.json({ items: claims });
  } catch (err) {
    next(err);
  }
});

// GET /api/recovery-requests/:id/answers — Strictly Private Answer Access (Claimant or Admin/Staff ONLY!)
matchesAndRecoveryRouter.get('/recovery-requests/:id/answers', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const rRes = await db.query<{ claimant_user_id: string; claim_code: string }>(
      'SELECT claimant_user_id, claim_code FROM recovery_requests WHERE id = $1',
      [req.params.id]
    );
    const reqRow = rRes.rows[0];
    if (!reqRow) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    if (!isPrivileged && reqRow.claimant_user_id !== req.user!.sub) {
      res.status(403).json({
        error: 'Forbidden: you are not permitted to access another user’s private verification answers.',
      });
      return;
    }

    // NEVER select or return expected_hint_private here!
    const ansRes = await db.query<{ id: string; question_text: string; answer_text: string; attempt_number: number; created_at: string }>(
      'SELECT id, question_text, answer_text, attempt_number, created_at FROM verification_answers WHERE recovery_request_id = $1 ORDER BY created_at ASC',
      [req.params.id]
    );

    res.json({
      claimCode: reqRow.claim_code,
      answers: ansRes.rows.map((a) => ({
        id: a.id,
        question: a.question_text,
        answer: a.answer_text,
        attemptNumber: a.attempt_number,
        createdAt: a.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/recovery-requests/:id/audit-history — Verification Audit Trail (Admin/Staff only)
matchesAndRecoveryRouter.get(
  '/recovery-requests/:id/audit-history',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const rows = await db.query(
        `SELECT * FROM verification_audit_history
         WHERE recovery_request_id = $1
            OR found_item_id = (SELECT found_item_id FROM recovery_requests WHERE id = $1)
         ORDER BY created_at DESC LIMIT 50`,
        [req.params.id]
      );
      res.json({
        items: rows.rows.map((h) => ({
          id: h.id,
          actorName: h.actor_name,
          actorRole: h.actor_role,
          eventType: h.event_type,
          outcome: h.outcome,
          riskScore: h.risk_score,
          details: h.details_json,
          createdAt: h.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/recovery-requests — Secure Backend Verification Evaluation + Attempt Limits + Cooldowns + Anti-Fraud Escalation
matchesAndRecoveryRouter.post('/recovery-requests', requireAuth, async (req, res, next) => {
  try {
    const data = submitRecoverySchema.parse(req.body);
    const db = getDb();

    // 1. Detect prompt injection / manipulation in submitted answers
    const answerManip = detectAiManipulation(data.answers.map((a) => a.answer).join(' '));
    if (answerManip.detected) {
      const caseCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;
      await db.query(
        `INSERT INTO reports_and_abuse
          (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
         VALUES ($1,$2,$3,$4,$5,'VERIFICATION','AI_MANIPULATION','CRITICAL',$6,$7,'VELOCITY_RULE','OPEN')`,
        [
          crypto.randomUUID(),
          caseCode,
          req.user!.sub,
          req.user!.name,
          req.user!.rollNo,
          `Prompt injection attempted inside verification answer: ${answerManip.reasons.join('; ')}`,
          data.answers.map((a) => a.answer).join(' | ').slice(0, 240),
        ]
      );
      await db.query(
        `UPDATE users SET fraud_strikes = fraud_strikes + 1, trust_score = GREATEST(10, trust_score - 20), updated_at = NOW() WHERE id = $1`,
        [req.user!.sub]
      );
      res.status(400).json({
        error: 'Verification blocked: suspicious manipulation attempt detected and escalated to Admin.',
      });
      return;
    }

    const mRes = await db.query(
      `SELECT m.*, l.user_id AS owner_id, l.item_name, l.description AS lost_desc, l.distinctive_private_features,
              f.value_tier, f.category, f.asset_tag_code, f.current_custody_location, f.shelf_bin_code, f.custody_status,
              f.sealed_attributes_json, f.sensitivity_flags_json
       FROM matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE m.id = $1`,
      [data.matchId]
    );
    const m = mRes.rows[0];
    if (!m) {
      res.status(404).json({ error: 'Match record not found.' });
      return;
    }
    if (m.owner_id !== req.user!.sub && req.user!.role === 'student') {
      res.status(403).json({ error: 'Forbidden: you cannot submit verification for another user’s match.' });
      return;
    }
    if (m.custody_status === 'RELEASED' || m.custody_status === 'DISPOSED_ARCHIVED') {
      res.status(409).json({ error: 'This item has already been returned or archived.' });
      return;
    }

    // Rule: Low-confidence (< 60%) match cannot trigger a direct ownership claim
    const tier = (m.priority_tier as string | undefined) || classifyMatchScore(Number(m.composite_score));
    if (tier === 'LOW_PRIORITY' && req.user!.role === 'student') {
      res.status(400).json({
        error: `Low-confidence candidate (${m.composite_score}% < 60%) cannot trigger a direct ownership claim. Update your lost report with more specific details or request Admin review.`,
      });
      return;
    }

    // 2. Check active cooldown AND attempt limit (max 2 attempts per user per found item)
    const prevClaimsRes = await db.query<{ id: string; attempt_count: number; cooldown_until: string | null; status: string }>(
      `SELECT id, attempt_count, cooldown_until, status FROM recovery_requests
       WHERE found_item_id = $1 AND claimant_user_id = $2 ORDER BY created_at DESC`,
      [m.found_item_id, req.user!.sub]
    );

    const latestAttempt = prevClaimsRes.rows[0];
    if (latestAttempt?.cooldown_until) {
      const remainingMs = new Date(latestAttempt.cooldown_until).getTime() - Date.now();
      if (remainingMs > 0) {
        const retryAfterSeconds = Math.ceil(remainingMs / 1000);
        // Log repeated guessing attempt during active cooldown!
        await db.query(
          `INSERT INTO reports_and_abuse
            (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
           VALUES ($1,$2,$3,$4,$5,$6,'REPEATED_GUESSING','HIGH',$7,$8,'VELOCITY_RULE','OPEN')`,
          [
            crypto.randomUUID(),
            `SEC-2026-${Math.floor(100 + Math.random() * 899)}`,
            req.user!.sub,
            req.user!.name,
            req.user!.rollNo,
            String(m.asset_tag_code),
            `Claimant attempted repeated guessing during active verification cooldown on ${m.asset_tag_code}.`,
            `Blocked with ${retryAfterSeconds}s remaining cooldown.`,
          ]
        );
        await db.query(
          `INSERT INTO verification_audit_history (id, match_id, recovery_request_id, found_item_id, actor_user_id, actor_name, actor_role, event_type, outcome, risk_score, details_json)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'COOLDOWN_REPEATED_GUESS_BLOCKED','RATE_LIMITED',88,$8::jsonb)`,
          [
            crypto.randomUUID(),
            m.id,
            latestAttempt.id,
            m.found_item_id,
            req.user!.sub,
            req.user!.name,
            req.user!.role.toUpperCase(),
            JSON.stringify({ retryAfterSeconds }),
          ]
        );
        res.status(429).json({
          error: `Verification cooldown active after failed attempt. Please wait ${Math.ceil(retryAfterSeconds / 60)} minute(s) before trying again.`,
          retryAfterSeconds,
          cooldownUntil: latestAttempt.cooldown_until,
        });
        return;
      }
    }

    const attemptNumber = prevClaimsRes.rows.length + 1;
    if (attemptNumber > 2) {
      await db.query(
        `INSERT INTO reports_and_abuse
          (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
         VALUES ($1,$2,$3,$4,$5,$6,'REPEATED_GUESSING','CRITICAL',$7,'Exceeded max 2 verification attempts','VELOCITY_RULE','OPEN')`,
        [
          crypto.randomUUID(),
          `SEC-2026-${Math.floor(100 + Math.random() * 899)}`,
          req.user!.sub,
          req.user!.name,
          req.user!.rollNo,
          String(m.asset_tag_code),
          `Account exceeded max verification attempts (2/2) on ${m.asset_tag_code}. Escalated to Admin.`,
        ]
      );
      res.status(429).json({
        error: 'Maximum verification attempts (2/2) reached for this item. Escalated to Student Affairs — bring purchase proof in person.',
      });
      return;
    }

    // 3. Load decrypted private verification hints & evaluate answers strictly on backend!
    const storedQs = await db.query<{ id: string; question_text: string; expected_hint_private: string | null }>(
      'SELECT id, question_text, expected_hint_private FROM verification_questions WHERE found_item_id = $1 ORDER BY display_order ASC',
      [m.found_item_id]
    );
    const sealedFound = decryptJsonSecret<{ exactDistinguishingMarks?: string; innerContentsOrLockScreen?: string; serialOrIdHint?: string }>(
      m.sealed_attributes_json
    );
    const fallbackCombinedExpected = `${sealedFound.exactDistinguishingMarks ?? ''} ${sealedFound.innerContentsOrLockScreen ?? ''} ${sealedFound.serialOrIdHint ?? ''}`.trim();

    const uStrikesRes = await db.query<{ fraud_strikes: number }>('SELECT fraud_strikes FROM users WHERE id = $1', [
      req.user!.sub,
    ]);
    const userFraudStrikes = Number(uStrikesRes.rows[0]?.fraud_strikes ?? 0);

    const evalInput = data.answers.map((ans, idx) => {
      const matchedQ = storedQs.rows.find((q) => q.id === ans.questionId) ?? storedQs.rows[idx];
      const expectedHint = matchedQ?.expected_hint_private
        ? decryptSecret(matchedQ.expected_hint_private)
        : fallbackCombinedExpected;
      return {
        question: ans.question,
        answer: ans.answer,
        expectedHintPrivate: expectedHint || fallbackCombinedExpected,
      };
    });

    const validation = evaluateVerificationAnswers({
      answers: evalInput,
      attemptNumber,
      userFraudStrikes,
    });

    // 4. Detect Contested Claim (2+ distinct users claiming same found_item!)
    const otherClaims = await db.query<{ id: string }>(
      `SELECT id FROM recovery_requests
       WHERE found_item_id = $1 AND claimant_user_id <> $2 AND status NOT IN ('REJECTED','REVOKED','FAILED_ATTEMPT')`,
      [m.found_item_id, req.user!.sub]
    );
    const isContested = otherClaims.rows.length > 0 && validation.outcome !== 'ALL_INCORRECT';
    const sensitivityFlags = Array.isArray(m.sensitivity_flags_json) ? m.sensitivity_flags_json : [];
    const isSensitiveOrHighValue =
      m.value_tier === 'HIGH' || m.value_tier === 'CRITICAL' || sensitivityFlags.length > 0;
    const requiresFourEyes = isContested || isSensitiveOrHighValue;

    let initialStatus: string;
    if (validation.outcome === 'ALL_INCORRECT') {
      initialStatus = 'FAILED_ATTEMPT';
    } else if (isContested) {
      initialStatus = 'CONTESTED';
    } else if (validation.outcome === 'PARTIAL_UNCERTAIN') {
      initialStatus = 'UNCERTAIN_ADMIN_REVIEW';
    } else {
      // Even when ALL_CORRECT: AI NEVER auto-approves! Always routes to human Admin review.
      initialStatus = 'UNDER_REVIEW';
    }

    const cooldownUntil =
      validation.cooldownMinutes > 0
        ? new Date(Date.now() + validation.cooldownMinutes * 60 * 1000).toISOString()
        : null;

    const id = crypto.randomUUID();
    const claimCode = `CLM-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    const physicalChecks =
      m.category === 'Mobile Phone'
        ? [`Present physical College ID (#${req.user!.rollNo})`, 'Unlock device screen in front of Security Guard', 'Sign digital handover receipt']
        : [`Present physical College ID (#${req.user!.rollNo})`, 'Confirm distinguishing marks & sign handover receipt'];

    const timeline = [
      { step: 'Blind Claim Submitted', timestamp: 'Just now', detail: 'Lost report locked; encrypted proof validated privately on server.', done: true },
      {
        step: isContested
          ? 'Contested Ownership — Dual Admin Adjudication'
          : requiresFourEyes
          ? 'High-Value / Sensitive — Four-Eyes Admin Review'
          : 'Human Admin Review',
        timestamp: 'In Queue',
        detail: 'AI never auto-approves ownership. Target SLA: under 4 hours.',
        done: false,
      },
      { step: 'Rotating Pickup QR Issued', timestamp: 'Pending', detail: 'Unlocks upon human approval.', done: false },
      { step: 'Security Desk Handover', timestamp: 'Pending', detail: `Collect at ${m.current_custody_location}.`, done: false },
    ];

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO recovery_requests
          (id, claim_code, match_id, lost_item_id, found_item_id, claimant_user_id, status, verification_result, cooldown_until, attempt_count, max_attempts, fraud_risk_score, ai_evidence_summary, ai_contradictions_json, lost_snapshot_json, requires_four_eyes, totp_secret, required_physical_checks_json, timeline_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,2,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17::jsonb,$18::jsonb)`,
        [
          id,
          claimCode,
          data.matchId,
          m.lost_item_id,
          m.found_item_id,
          req.user!.sub,
          initialStatus,
          validation.outcome,
          cooldownUntil,
          attemptNumber,
          validation.fraudRiskScore,
          validation.aiEvidenceSummary,
          JSON.stringify(validation.aiContradictions),
          JSON.stringify({
            itemName: m.item_name,
            lostDesc: m.lost_desc,
            privateHintsLocked: true,
          }),
          requiresFourEyes,
          `${claimCode}-${crypto.randomBytes(8).toString('hex')}`,
          JSON.stringify(physicalChecks),
          JSON.stringify(timeline),
        ]
      );

      for (const ans of data.answers) {
        await tx.query(
          `INSERT INTO verification_answers (id, recovery_request_id, question_id, question_text, answer_text, claimant_user_id, attempt_number)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [crypto.randomUUID(), id, ans.questionId ?? null, ans.question, ans.answer, req.user!.sub, attemptNumber]
        );
      }

      // Freeze lost report snapshot so user can no longer edit it
      await tx.query(`UPDATE lost_items SET snapshot_locked = TRUE, updated_at = NOW() WHERE id = $1`, [m.lost_item_id]);
      await tx.query(`UPDATE matches SET status = 'CONVERTED_TO_CLAIM', updated_at = NOW() WHERE id = $1`, [data.matchId]);

      if (isContested) {
        // Lock ALL competing claims on this found item into CONTESTED + Four-Eyes!
        await tx.query(
          `UPDATE recovery_requests SET status = 'CONTESTED', requires_four_eyes = TRUE, updated_at = NOW()
           WHERE found_item_id = $1 AND status NOT IN ('REJECTED','REVOKED','FAILED_ATTEMPT')`,
          [m.found_item_id]
        );
        await tx.query(`UPDATE found_items SET custody_status = 'UNDER_CONTESTED_REVIEW', updated_at = NOW() WHERE id = $1`, [
          m.found_item_id,
        ]);
      } else if (validation.outcome !== 'ALL_INCORRECT') {
        await tx.query(`UPDATE found_items SET custody_status = 'CLAIM_UNDER_REVIEW', updated_at = NOW() WHERE id = $1`, [
          m.found_item_id,
        ]);
      }

      // Auto-escalate suspicious ALL_INCORRECT attempts to Admin Fraud Queue
      if (validation.outcome === 'ALL_INCORRECT') {
        await tx.query(
          `INSERT INTO reports_and_abuse
            (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
           VALUES ($1,$2,$3,$4,$5,$6,'FAKE_CLAIM_ATTEMPT',$7,$8,$9,'VELOCITY_RULE','OPEN')`,
          [
            crypto.randomUUID(),
            `SEC-2026-${Math.floor(100 + Math.random() * 899)}`,
            req.user!.sub,
            req.user!.name,
            req.user!.rollNo,
            String(m.asset_tag_code),
            attemptNumber >= 2 ? 'CRITICAL' : 'HIGH',
            `Failed all blind verification checks (0/${validation.totalQuestions}) on ${m.asset_tag_code} (Attempt ${attemptNumber}/2). Cooldown applied.`,
            validation.aiContradictions.join(' | ').slice(0, 240),
          ]
        );
      }

      // Write dedicated Verification Audit History entry
      await tx.query(
        `INSERT INTO verification_audit_history (id, match_id, recovery_request_id, found_item_id, actor_user_id, actor_name, actor_role, event_type, outcome, risk_score, details_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
        [
          crypto.randomUUID(),
          data.matchId,
          id,
          m.found_item_id,
          req.user!.sub,
          req.user!.name,
          req.user!.role.toUpperCase(),
          isContested ? 'CONTESTED_CLAIM_LOCKED' : 'VERIFICATION_ATTEMPT_EVALUATED',
          validation.outcome,
          validation.fraudRiskScore,
          JSON.stringify({
            attemptNumber,
            correctCount: validation.correctCount,
            totalQuestions: validation.totalQuestions,
            cooldownMinutes: validation.cooldownMinutes,
            requiresFourEyes,
          }),
        ]
      );

      await recordAuditAction(
        {
          actorUserId: req.user!.sub,
          actorName: req.user!.name,
          actorRole: req.user!.role.toUpperCase(),
          actionType: 'SUBMIT_BLIND_VERIFICATION',
          targetType: 'RECOVERY_REQUEST',
          targetId: `${claimCode} (${validation.outcome} -> ${initialStatus})`,
          details: { attemptNumber, riskScore: validation.fraudRiskScore, isContested },
        },
        tx
      );
    });

    // Coordinate Verification Agent -> Central Workflow Controller
    const wfEval = await workflowController.onVerificationEvaluated({
      matchId: data.matchId,
      recoveryRequestId: id,
      lostItemId: String(m.lost_item_id),
      foundItemId: String(m.found_item_id),
      ownerUserId: req.user!.sub,
      outcome: validation.outcome,
      isContested,
      riskScore: validation.fraudRiskScore,
      actor: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role.toUpperCase() },
    });

    // STRICT ZERO-LEAK RESPONSE TO CLAIMANT:
    // NEVER return expected answers, per-question right/wrong breakdown, or other claimants' identities!
    res.status(201).json({
      claim: {
        id,
        claimCode,
        workflowCaseId: wfEval.id,
        status: initialStatus,
        attemptCount: attemptNumber,
        maxAttempts: 2,
        cooldownUntil,
        requiresFourEyes,
        neutralMessage:
          validation.outcome === 'ALL_INCORRECT'
            ? 'Your verification submission could not be confirmed automatically and a temporary cooldown is active. If you have purchase proof, visit Campus Student Affairs.'
            : 'Your verification answers have been securely recorded for human Admin review. Expected clues are never disclosed.',
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/proxy — Owner authorizes proxy pickup
matchesAndRecoveryRouter.post('/recovery-requests/:id/proxy', requireAuth, async (req, res, next) => {
  try {
    const data = proxySchema.parse(req.body);
    const db = getDb();
    const rowRes = await db.query<{ claimant_user_id: string; claim_code: string }>(
      'SELECT claimant_user_id, claim_code FROM recovery_requests WHERE id = $1',
      [req.params.id]
    );
    if (!rowRes.rows[0]) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }
    if (rowRes.rows[0].claimant_user_id !== req.user!.sub && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const otpCode = Math.floor(100000 + Math.random() * 899999).toString();
    const proxyObj = { name: data.proxyName, rollNo: data.proxyRollNo.toUpperCase(), otpCode };
    await db.query('UPDATE recovery_requests SET authorized_proxy_json = $1::jsonb, updated_at = NOW() WHERE id = $2', [
      JSON.stringify(proxyObj),
      req.params.id,
    ]);
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role.toUpperCase(),
      actionType: 'AUTHORIZE_PROXY_PICKUP',
      targetType: 'RECOVERY_REQUEST',
      targetId: `${rowRes.rows[0].claim_code} -> ${proxyObj.rollNo}`,
    });

    res.json({ authorizedProxy: proxyObj });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/extend-hold — Owner extends safe vault hold
matchesAndRecoveryRouter.post('/recovery-requests/:id/extend-hold', requireAuth, async (req, res, next) => {
  try {
    const { days } = holdSchema.parse(req.body);
    const db = getDb();
    const rowRes = await db.query<{ claimant_user_id: string; claim_code: string }>(
      'SELECT claimant_user_id, claim_code FROM recovery_requests WHERE id = $1',
      [req.params.id]
    );
    if (!rowRes.rows[0]) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }
    if (rowRes.rows[0].claimant_user_id !== req.user!.sub && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const label = `Extended by ${days} days (Safe Vault Hold)`;
    await db.query(
      `UPDATE recovery_requests SET status = 'EXTENDED_HOLD', extended_hold_until = $1, updated_at = NOW() WHERE id = $2`,
      [label, req.params.id]
    );
    res.json({ extendedHoldUntil: label });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/approve — Admin Only (Supports Four-Eyes Stage-1 / Stage-2)
matchesAndRecoveryRouter.post('/recovery-requests/:id/approve', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { note } = approveSchema.parse(req.body);
    const db = getDb();

    const claimRes = await db.query('SELECT * FROM recovery_requests WHERE id = $1', [req.params.id]);
    const c = claimRes.rows[0];
    if (!c) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }

    let nextStatus = 'APPROVED_FOR_PICKUP';
    let stage1By = c.stage1_approved_by;
    let stage1Label = c.stage1_approver_label;
    let stage2By = c.stage2_approved_by;
    let stage2Label = c.stage2_approver_label;

    if (c.requires_four_eyes && !c.stage1_approver_label) {
      nextStatus = 'AWAITING_2ND_APPROVAL';
      stage1By = req.user!.sub;
      stage1Label = `${req.user!.name} (Stage 1)`;
    } else {
      nextStatus = 'APPROVED_FOR_PICKUP';
      stage2By = req.user!.sub;
      stage2Label = `${req.user!.name} (${note})`;
    }

    const timeline = Array.isArray(c.timeline_json) ? [...c.timeline_json] : [];
    if (nextStatus === 'APPROVED_FOR_PICKUP' && timeline.length >= 3) {
      timeline[1] = { ...timeline[1], done: true, timestamp: 'Just now' };
      timeline[2] = { ...timeline[2], done: true, timestamp: 'Active Now' };
    }

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE recovery_requests
         SET status = $1, stage1_approved_by = $2, stage1_approver_label = $3,
             stage2_approved_by = $4, stage2_approver_label = $5,
             timeline_json = $6::jsonb, version = version + 1, updated_at = NOW()
         WHERE id = $7`,
        [nextStatus, stage1By, stage1Label, stage2By, stage2Label, JSON.stringify(timeline), req.params.id]
      );

      if (nextStatus === 'APPROVED_FOR_PICKUP') {
        const foundInfo = await tx.query<{
          finder_user_id: string | null;
          asset_tag_code: string;
          custody_status: string;
          current_custody_location: string;
        }>(
          `SELECT finder_user_id, asset_tag_code, custody_status, current_custody_location FROM found_items WHERE id = $1`,
          [c.found_item_id]
        );
        const fItem = foundInfo.rows[0];

        await tx.query(`UPDATE found_items SET custody_status = 'APPROVED_FOR_PICKUP', updated_at = NOW() WHERE id = $1`, [
          c.found_item_id,
        ]);
        await tx.query(
          `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
           VALUES ($1,$2,'P0','VERIFICATION',$3,$4,'["IN_APP","CAMPUS_EMAIL","ALT_SMS"]'::jsonb,'/recovery','Open Pickup QR Pass')`,
          [
            crypto.randomUUID(),
            c.claimant_user_id,
            `Pickup Pass Approved (${c.claim_code})`,
            'Your ownership verification was approved! Bring physical College/Govt ID and open your rotating Pickup QR at the Security Desk.',
          ]
        );

        // Notify the finder with safe campus desk handover instructions (never expose owner's personal phone/PII)
        if (fItem?.finder_user_id && String(fItem.finder_user_id) !== String(c.claimant_user_id)) {
          const isWithFinder = fItem.custody_status === 'WITH_FINDER';
          const finderMsg = isWithFinder
            ? `Ownership verified for ${fItem.asset_tag_code} (${c.claim_code}). Safe Handover Instructions: Please deposit the item at ${fItem.current_custody_location || 'Main Gate Security Desk'} within 24 hours so Campus Security can verify the owner's College ID & rotating Pickup QR. Never meet privately off-campus or request money.`
            : `Ownership verified for ${fItem.asset_tag_code} (${c.claim_code}). Thank you! Because the item is already in custody at ${fItem.current_custody_location || 'Main Gate Security Desk'}, Campus Security will complete the verified ID + Pickup QR handover safely.`;
          await tx.query(
            `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
             VALUES ($1,$2,'P1','CUSTODY',$3,$4,'["IN_APP","CAMPUS_EMAIL"]'::jsonb,'/my-reports','View Handover Instructions')`,
            [
              crypto.randomUUID(),
              fItem.finder_user_id,
              `Handover Instructions (${fItem.asset_tag_code})`,
              finderMsg,
            ]
          );
        }
      }

      await recordAuditAction(
        {
          actorUserId: req.user!.sub,
          actorName: req.user!.name,
          actorRole: 'ADMIN',
          actionType: nextStatus === 'APPROVED_FOR_PICKUP' ? 'FINAL_APPROVE_CLAIM' : 'STAGE1_APPROVE_CLAIM',
          targetType: 'RECOVERY_REQUEST',
          targetId: String(c.claim_code),
          details: { note, nextStatus },
        },
        tx
      );
    });

      await workflowController.onAdminDecision({
        recoveryRequestId: String(req.params.id),
        lostItemId: String(c.lost_item_id),
        foundItemId: String(c.found_item_id),
        ownerUserId: String(c.claimant_user_id),
        decision: nextStatus === 'APPROVED_FOR_PICKUP' ? 'FINAL_APPROVE' : 'STAGE1_APPROVE',
        admin: { userId: req.user!.sub, name: req.user!.name, role: 'ADMIN' },
        note,
      });

      res.json({ status: nextStatus, claimCode: c.claim_code });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/reject — Admin Only
matchesAndRecoveryRouter.post('/recovery-requests/:id/reject', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { reason, addFraudStrike } = rejectSchema.parse(req.body);
    const db = getDb();

    const claimRes = await db.query<{ claimant_user_id: string; lost_item_id: string; found_item_id: string; claim_code: string }>(
      'SELECT claimant_user_id, lost_item_id, found_item_id, claim_code FROM recovery_requests WHERE id = $1',
      [req.params.id]
    );
    const c = claimRes.rows[0];
    if (!c) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.query(`UPDATE recovery_requests SET status = 'REJECTED', updated_at = NOW() WHERE id = $1`, [req.params.id]);
      await tx.query(`UPDATE found_items SET custody_status = 'IN_SECURITY_CUSTODY', updated_at = NOW() WHERE id = $1`, [
        c.found_item_id,
      ]);

      if (addFraudStrike) {
        await tx.query(
          `UPDATE users SET fraud_strikes = fraud_strikes + 1, trust_score = GREATEST(10, trust_score - 20), updated_at = NOW() WHERE id = $1`,
          [c.claimant_user_id]
        );
      }

      // Neutral non-leaking notification
      await tx.query(
        `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json)
         VALUES ($1,$2,'INFO','VERIFICATION',$3,'Verification did not conclusively match this item. Your lost report remains active for other campus matches.','["IN_APP"]'::jsonb)`,
        [crypto.randomUUID(), c.claimant_user_id, `Verification Update (${c.claim_code})`]
      );

      await recordAuditAction(
        {
          actorUserId: req.user!.sub,
          actorName: req.user!.name,
          actorRole: 'ADMIN',
          actionType: 'REJECT_CLAIM',
          targetType: 'RECOVERY_REQUEST',
          targetId: c.claim_code,
          details: { reason, addFraudStrike },
        },
        tx
      );
    });

    await workflowController.onAdminDecision({
      recoveryRequestId: String(req.params.id),
      lostItemId: c.lost_item_id,
      foundItemId: c.found_item_id,
      ownerUserId: c.claimant_user_id,
      decision: 'REJECT',
      admin: { userId: req.user!.sub, name: req.user!.name, role: 'ADMIN' },
      note: reason,
    });

    res.json({ status: 'REJECTED', addFraudStrike });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/revoke — Admin Only (Mistaken-Approval Safety Valve)
matchesAndRecoveryRouter.post('/recovery-requests/:id/revoke', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { note } = approveSchema.parse(req.body);
    const db = getDb();
    const updated = await db.query<{ found_item_id: string; claim_code: string }>(
      `UPDATE recovery_requests SET status = 'REVOKED', updated_at = NOW()
       WHERE id = $1 AND status IN ('APPROVED_FOR_PICKUP','EXTENDED_HOLD')
       RETURNING found_item_id, claim_code`,
      [req.params.id]
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Approved claim not found or already released.' });
      return;
    }
    await db.query(`UPDATE found_items SET custody_status = 'IN_SECURITY_CUSTODY', updated_at = NOW() WHERE id = $1`, [
      updated.rows[0].found_item_id,
    ]);
    await recordAuditAction({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: 'ADMIN',
      actionType: 'REVOKE_APPROVED_CLAIM',
      targetType: 'RECOVERY_REQUEST',
      targetId: updated.rows[0].claim_code,
      details: { reason: note },
    });
    res.json({ status: 'REVOKED' });
  } catch (err) {
    next(err);
  }
});

// POST /api/recovery-requests/:id/handover — Atomic Physical Desk Handover (Staff & Admin)
matchesAndRecoveryRouter.post(
  '/recovery-requests/:id/handover',
  requireAuth,
  requireRole('staff', 'admin'),
  async (req, res, next) => {
    try {
      const data = handoverSchema.parse(req.body);
      const db = getDb();

      const result = await db.transaction(async (tx) => {
        const cRes = await tx.query(
          `SELECT r.*, f.asset_tag_code FROM recovery_requests r JOIN found_items f ON f.id = r.found_item_id WHERE r.id = $1`,
          [req.params.id]
        );
        const c = cRes.rows[0];
        if (!c) {
          throw Object.assign(new Error('Recovery request not found.'), { statusCode: 404 });
        }
        if (!['APPROVED_FOR_PICKUP', 'EXTENDED_HOLD'].includes(String(c.status))) {
          throw Object.assign(new Error(`Claim is in state ${c.status} and cannot be released.`), { statusCode: 409 });
        }

        const handoverId = crypto.randomUUID();
        await tx.query(
          `INSERT INTO item_handover
            (id, recovery_request_id, found_item_id, released_by_user_id, collector_type, collector_id_verified, physical_checks_passed_json, condition_accepted, handover_notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,TRUE,$8)`,
          [
            handoverId,
            c.id,
            c.found_item_id,
            req.user!.sub,
            data.collectorType,
            data.collectorIdVerified.toUpperCase(),
            JSON.stringify(data.physicalChecksPassed),
            data.handoverNotes ?? null,
          ]
        );

        const timeline = Array.isArray(c.timeline_json)
          ? c.timeline_json.map((t: Record<string, unknown>) => ({
              ...t,
              done: true,
              timestamp: t.timestamp === 'Pending' ? 'Just now' : t.timestamp,
            }))
          : [];

        await tx.query(
          `UPDATE recovery_requests SET status = 'COMPLETED', timeline_json = $1::jsonb, version = version + 1, updated_at = NOW() WHERE id = $2`,
          [JSON.stringify(timeline), c.id]
        );
        await tx.query(`UPDATE found_items SET custody_status = 'RELEASED', updated_at = NOW() WHERE id = $1`, [
          c.found_item_id,
        ]);
        await tx.query(`UPDATE lost_items SET status = 'RECOVERED', updated_at = NOW() WHERE id = $1`, [c.lost_item_id]);

        await tx.query(
          `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
           VALUES ($1,$2,'P0','CUSTODY',$3,$4,'["IN_APP","CAMPUS_EMAIL","ALT_SMS"]'::jsonb,'/recovery','View Handover Receipt')`,
          [
            crypto.randomUUID(),
            c.claimant_user_id,
            `Item Released (${c.asset_tag_code})`,
            `Handed over to verified ID ${data.collectorIdVerified.toUpperCase()}. If this was NOT you, file an Emergency Dispute immediately.`,
          ]
        );

        await recordAuditAction(
          {
            actorUserId: req.user!.sub,
            actorName: req.user!.name,
            actorRole: req.user!.role.toUpperCase(),
            actionType: 'ATOMIC_DESK_HANDOVER_RELEASE',
            targetType: 'ITEM_HANDOVER',
            targetId: `${c.asset_tag_code} -> ID:${data.collectorIdVerified.toUpperCase()}`,
            details: { handoverId, collectorType: data.collectorType, checks: data.physicalChecksPassed },
          },
          tx
        );

        return {
          handoverId,
          assetTagCode: c.asset_tag_code,
          foundItemId: c.found_item_id,
          lostItemId: c.lost_item_id,
          ownerUserId: c.claimant_user_id,
        };
      });

      // Retire all remaining open matches for both the returned found item and recovered lost report
      await retireMatchesForFoundItem(String(result.foundItemId));
      await retireMatchesForLostItem(String(result.lostItemId));

      // Coordinate Recovery Agent -> request Owner Receipt Confirmation!
      const wfHandover = await workflowController.onPhysicalHandoverCompleted({
        recoveryRequestId: String(req.params.id),
        lostItemId: String(result.lostItemId),
        foundItemId: String(result.foundItemId),
        ownerUserId: String(result.ownerUserId),
        staff: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role.toUpperCase() },
        collectorIdVerified: data.collectorIdVerified.toUpperCase(),
      });

      res.status(201).json({
        released: true,
        handoverId: result.handoverId,
        assetTagCode: result.assetTagCode,
        workflowCaseId: wfHandover.id,
        ownerConfirmationRequested: true,
      });
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      if (e.statusCode) {
        res.status(e.statusCode).json({ error: e.message });
        return;
      }
      next(err);
    }
  }
);
