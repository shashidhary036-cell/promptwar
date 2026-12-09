import crypto from 'node:crypto';
import { analysisAgent, AnalysisAgentInput } from '../agents/analysisAgent.js';
import { matchingAgent } from '../agents/matchingAgent.js';
import { recoveryAgent } from '../agents/recoveryAgent.js';
import { verificationAgent } from '../agents/verificationAgent.js';
import { getDb } from '../db/database.js';
import { CanonicalRecoveryStatus } from './recoveryStateMachine.js';

/**
 * CENTRAL WORKFLOW CONTROLLER
 *
 * Single orchestrator coordinating all four specialized agents:
 *   Analysis Agent -> Matching Agent -> Verification Agent -> Recovery Agent
 *
 * Enforces the 9 canonical recovery statuses, prevents invalid transitions,
 * writes immutable `workflow_status_history`, and handles all 8 recovery edge cases.
 */

export interface ActorContext {
  userId?: string | null;
  name: string;
  role: string;
}

export type RecoveryEdgeCaseAction =
  | 'USER_NO_RESPONSE'
  | 'FINDER_NO_RESPONSE'
  | 'ITEM_UNAVAILABLE'
  | 'ADMIN_REJECT_MATCH'
  | 'CANCEL_HANDOVER'
  | 'RESCHEDULE_HANDOVER';

async function createInitialCase(params: {
  lostItemId?: string | null;
  foundItemId?: string | null;
  matchId?: string | null;
  recoveryRequestId?: string | null;
  ownerUserId?: string | null;
  finderUserId?: string | null;
  actor: ActorContext;
  reason: string;
}): Promise<{ id: string; caseCode: string }> {
  const db = getDb();
  const id = crypto.randomUUID();
  const caseCode = `WF-2026-${Math.floor(10000 + Math.random() * 89999)}`;
  const initialTrace = [
    {
      agent: 'ANALYSIS_AGENT',
      from: null,
      to: 'REPORTED',
      reason: params.reason,
      timestamp: new Date().toISOString(),
    },
  ];

  await db.query(
    `INSERT INTO workflow_cases
      (id, case_code, lost_item_id, found_item_id, match_id, recovery_request_id, owner_user_id, finder_user_id, current_status, active_agent, agent_trace_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REPORTED','ANALYSIS_AGENT',$9::jsonb)`,
    [
      id,
      caseCode,
      params.lostItemId ?? null,
      params.foundItemId ?? null,
      params.matchId ?? null,
      params.recoveryRequestId ?? null,
      params.ownerUserId ?? null,
      params.finderUserId ?? null,
      JSON.stringify(initialTrace),
    ]
  );

  await db.query(
    `INSERT INTO workflow_status_history
      (id, workflow_case_id, from_status, to_status, triggered_by_agent, actor_user_id, actor_name, reason)
     VALUES ($1,$2,NULL,'REPORTED','ANALYSIS_AGENT',$3,$4,$5)`,
    [crypto.randomUUID(), id, params.actor.userId ?? null, params.actor.name, params.reason]
  );

  return { id, caseCode };
}

async function findOrCreateCaseByLinks(params: {
  lostItemId?: string | null;
  foundItemId?: string | null;
  matchId?: string | null;
  recoveryRequestId?: string | null;
  ownerUserId?: string | null;
  finderUserId?: string | null;
  actor: ActorContext;
  reason: string;
}): Promise<{ id: string; caseCode: string; currentStatus: CanonicalRecoveryStatus }> {
  const db = getDb();
  let existing: { id: string; case_code: string; current_status: CanonicalRecoveryStatus } | undefined;

  if (params.recoveryRequestId) {
    const r = await db.query<{ id: string; case_code: string; current_status: CanonicalRecoveryStatus }>(
      'SELECT id, case_code, current_status FROM workflow_cases WHERE recovery_request_id = $1 LIMIT 1',
      [params.recoveryRequestId]
    );
    existing = r.rows[0];
  }
  if (!existing && params.matchId) {
    const r = await db.query<{ id: string; case_code: string; current_status: CanonicalRecoveryStatus }>(
      'SELECT id, case_code, current_status FROM workflow_cases WHERE match_id = $1 LIMIT 1',
      [params.matchId]
    );
    existing = r.rows[0];
  }
  if (!existing && params.lostItemId) {
    const r = await db.query<{ id: string; case_code: string; current_status: CanonicalRecoveryStatus }>(
      `SELECT id, case_code, current_status FROM workflow_cases
       WHERE lost_item_id = $1 AND current_status <> 'EXPIRED_OR_CLOSED' ORDER BY created_at DESC LIMIT 1`,
      [params.lostItemId]
    );
    existing = r.rows[0];
  }
  if (!existing && params.foundItemId) {
    const r = await db.query<{ id: string; case_code: string; current_status: CanonicalRecoveryStatus }>(
      `SELECT id, case_code, current_status FROM workflow_cases
       WHERE found_item_id = $1 AND lost_item_id IS NULL AND current_status <> 'EXPIRED_OR_CLOSED' ORDER BY created_at DESC LIMIT 1`,
      [params.foundItemId]
    );
    existing = r.rows[0];
  }

  if (existing) {
    await db.query(
      `UPDATE workflow_cases
       SET lost_item_id = COALESCE(lost_item_id, $1),
           found_item_id = COALESCE(found_item_id, $2),
           match_id = COALESCE(match_id, $3),
           recovery_request_id = COALESCE(recovery_request_id, $4),
           owner_user_id = COALESCE(owner_user_id, $5),
           finder_user_id = COALESCE(finder_user_id, $6),
           updated_at = NOW()
       WHERE id = $7`,
      [
        params.lostItemId ?? null,
        params.foundItemId ?? null,
        params.matchId ?? null,
        params.recoveryRequestId ?? null,
        params.ownerUserId ?? null,
        params.finderUserId ?? null,
        existing.id,
      ]
    );
    return { id: existing.id, caseCode: existing.case_code, currentStatus: existing.current_status };
  }

  const created = await createInitialCase(params);
  return { ...created, currentStatus: 'REPORTED' };
}

export const workflowController = {
  /**
   * Flow 1: New Found Report -> Analysis Agent -> Matching Agent -> Potential Match -> Notify Owner(s)
   */
  async onFoundReportSubmitted(params: {
    foundItemId: string;
    finderUserId?: string | null;
    analysisInput: AnalysisAgentInput;
    actor: ActorContext;
  }) {
    const analysis = await analysisAgent.run(params.analysisInput);
    const matchRes = await matchingAgent.matchFoundItem(params.foundItemId);

    const db = getDb();
    const matchedRows = await db.query<{
      match_id: string;
      lost_item_id: string;
      owner_user_id: string;
      item_name: string;
      composite_score: number;
      priority_tier: string;
    }>(
      `SELECT m.id AS match_id, m.lost_item_id, l.user_id AS owner_user_id, l.item_name, m.composite_score, m.priority_tier
       FROM matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       WHERE m.found_item_id = $1 AND m.priority_tier <> 'LOW_PRIORITY' AND m.status = 'NEW'
       ORDER BY m.composite_score DESC LIMIT 5`,
      [params.foundItemId]
    );

    const caseIds: string[] = [];
    if (matchedRows.rows.length === 0) {
      const wf = await findOrCreateCaseByLinks({
        foundItemId: params.foundItemId,
        finderUserId: params.finderUserId,
        actor: params.actor,
        reason: `Found report analysed by Analysis Agent (${analysis.summary}). Awaiting matching lost report.`,
      });
      caseIds.push(wf.id);
    } else {
      for (const m of matchedRows.rows) {
        const wf = await findOrCreateCaseByLinks({
          lostItemId: m.lost_item_id,
          foundItemId: params.foundItemId,
          matchId: m.match_id,
          ownerUserId: m.owner_user_id,
          finderUserId: params.finderUserId,
          actor: params.actor,
          reason: `Found item linked by Analysis & Matching Agents (${m.composite_score}% score).`,
        });

        if (wf.currentStatus === 'REPORTED' || wf.currentStatus === 'UNDER_REVIEW') {
          await recoveryAgent.transitionStatus({
            workflowCaseId: wf.id,
            toStatus: 'POTENTIAL_MATCH',
            triggeredByAgent: 'MATCHING_AGENT',
            actorUserId: params.actor.userId,
            actorName: params.actor.name,
            actorRole: params.actor.role,
            reason: `Potential match identified (${m.composite_score}% • ${m.priority_tier}). Owner notified.`,
            edgeCaseFlag: matchedRows.rows.length > 1 ? 'COMPETING_MATCHES' : null,
            metadata: { matchId: m.match_id, score: m.composite_score },
          });
        }

        // Deduplicated owner alert via Matching Agent
        await matchingAgent.notifyMatchDeduplicated({
          userId: m.owner_user_id,
          matchId: m.match_id,
          priority: m.priority_tier === 'HIGH_PRIORITY' ? 'P0' : 'P1',
          title: `Potential Match (${m.composite_score}%) — ${m.item_name}`,
          message: 'Please confirm interest and answer blind verification questions to prove ownership.',
        });
        caseIds.push(wf.id);
      }
    }

    return { analysis, matching: matchRes, workflowCaseIds: caseIds };
  },

  /**
   * Flow 2: New Lost Report -> Analysis Agent -> Matching Agent -> Potential Match
   */
  async onLostReportSubmitted(params: {
    lostItemId: string;
    ownerUserId: string;
    analysisInput: AnalysisAgentInput;
    actor: ActorContext;
  }) {
    const analysis = await analysisAgent.run(params.analysisInput);
    const matchRes = await matchingAgent.matchLostReport(params.lostItemId);

    const db = getDb();
    let foundItemId: string | null = null;
    let finderUserId: string | null = null;
    if (matchRes.topMatchId) {
      const fRes = await db.query<{ found_item_id: string; finder_user_id: string | null }>(
        'SELECT m.found_item_id, f.finder_user_id FROM matches m JOIN found_items f ON f.id = m.found_item_id WHERE m.id = $1',
        [matchRes.topMatchId]
      );
      foundItemId = fRes.rows[0]?.found_item_id ?? null;
      finderUserId = fRes.rows[0]?.finder_user_id ?? null;
    }

    const wf = await findOrCreateCaseByLinks({
      lostItemId: params.lostItemId,
      foundItemId,
      matchId: matchRes.topMatchId,
      ownerUserId: params.ownerUserId,
      finderUserId,
      actor: params.actor,
      reason: `Lost report processed by Analysis Agent (${analysis.summary}).`,
    });

    if (matchRes.highOrPossibleCount > 0 && wf.currentStatus === 'REPORTED') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'POTENTIAL_MATCH',
        triggeredByAgent: 'MATCHING_AGENT',
        actorUserId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        reason: `Matching Agent ranked ${matchRes.highOrPossibleCount} candidate(s); top score ${matchRes.topScore}%.`,
        edgeCaseFlag: matchRes.competingMatchesOnFoundItem > 1 ? 'COMPETING_MATCHES' : null,
      });
    }

    return { analysis, matching: matchRes, workflowCaseId: wf.id, caseCode: wf.caseCode };
  },

  /**
   * Flow 3: Owner Confirms Interest -> Verification Pending -> Verification Agent generates zero-leak questions
   */
  async onOwnerConfirmsInterest(params: {
    matchId: string;
    lostItemId: string;
    foundItemId: string;
    ownerUserId: string;
    finderUserId?: string | null;
    actor: ActorContext;
  }) {
    const wf = await findOrCreateCaseByLinks({
      lostItemId: params.lostItemId,
      foundItemId: params.foundItemId,
      matchId: params.matchId,
      ownerUserId: params.ownerUserId,
      finderUserId: params.finderUserId,
      actor: params.actor,
      reason: 'Owner initiated interest confirmation.',
    });

    if (wf.currentStatus === 'REPORTED') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'POTENTIAL_MATCH',
        triggeredByAgent: 'MATCHING_AGENT',
        actorUserId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        reason: 'Match linked prior to verification.',
      });
    }

    if (wf.currentStatus !== 'VERIFICATION_PENDING') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'VERIFICATION_PENDING',
        triggeredByAgent: 'VERIFICATION_AGENT',
        actorUserId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        reason: 'Owner confirmed interest. Report locked & zero-leak verification questions issued.',
      });
    }

    return wf;
  },

  /**
   * Flow 4: Verification Submitted -> Verification Agent evaluates -> UNDER_REVIEW or VERIFICATION_FAILED
   * Handles Edge Case 4 (Verification Fails) & Edge Case 6 (Two Matches Compete for One Found Item)
   */
  async onVerificationEvaluated(params: {
    matchId: string;
    recoveryRequestId: string;
    lostItemId: string;
    foundItemId: string;
    ownerUserId: string;
    outcome: 'ALL_CORRECT' | 'PARTIAL_UNCERTAIN' | 'ALL_INCORRECT';
    isContested: boolean;
    riskScore: number;
    actor: ActorContext;
  }) {
    const wf = await findOrCreateCaseByLinks({
      lostItemId: params.lostItemId,
      foundItemId: params.foundItemId,
      matchId: params.matchId,
      recoveryRequestId: params.recoveryRequestId,
      ownerUserId: params.ownerUserId,
      actor: params.actor,
      reason: 'Verification answers submitted.',
    });

    const targetStatus: CanonicalRecoveryStatus =
      params.outcome === 'ALL_INCORRECT' ? 'VERIFICATION_FAILED' : 'UNDER_REVIEW';

    if (wf.currentStatus === 'REPORTED') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'POTENTIAL_MATCH',
        triggeredByAgent: 'MATCHING_AGENT',
        actorUserId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        reason: 'Match synchronized.',
      });
    }
    if (wf.currentStatus === 'POTENTIAL_MATCH' || wf.currentStatus === 'REPORTED') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'VERIFICATION_PENDING',
        triggeredByAgent: 'VERIFICATION_AGENT',
        actorUserId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        reason: 'Blind verification initiated.',
      });
    }

    await recoveryAgent.transitionStatus({
      workflowCaseId: wf.id,
      toStatus: targetStatus,
      triggeredByAgent: 'VERIFICATION_AGENT',
      actorUserId: params.actor.userId,
      actorName: params.actor.name,
      actorRole: params.actor.role,
      reason:
        params.outcome === 'ALL_INCORRECT'
          ? 'Verification failed (0 answers matched encrypted clues). Cooldown active & escalated.'
          : params.isContested
          ? 'Competing claims detected on same found item — locked for Dual-Admin adjudication.'
          : params.outcome === 'PARTIAL_UNCERTAIN'
          ? 'Partial/uncertain verification answers — recommended for human Admin review.'
          : 'All blind answers aligned — routed for mandatory human Admin approval (AI never auto-approves).',
      edgeCaseFlag: params.isContested ? 'COMPETING_MATCHES' : params.outcome === 'ALL_INCORRECT' ? 'VERIFICATION_FAILED' : null,
      metadata: { outcome: params.outcome, riskScore: params.riskScore, isContested: params.isContested },
    });

    // Edge Case 6: If competing matches target this found item, mark ALL competing open workflow cases UNDER_REVIEW!
    if (params.isContested) {
      const db = getDb();
      const others = await db.query<{ id: string; current_status: CanonicalRecoveryStatus }>(
        `SELECT id, current_status FROM workflow_cases
         WHERE found_item_id = $1 AND id <> $2 AND current_status NOT IN ('EXPIRED_OR_CLOSED', 'RETURNED')`,
        [params.foundItemId, wf.id]
      );
      for (const other of others.rows) {
        if (other.current_status !== 'UNDER_REVIEW') {
          await recoveryAgent.transitionStatus({
            workflowCaseId: other.id,
            toStatus: 'UNDER_REVIEW',
            triggeredByAgent: 'VERIFICATION_AGENT',
            actorUserId: params.actor.userId,
            actorName: 'Verification Agent',
            actorRole: 'SYSTEM',
            reason: 'Another claimant matched the same found item — placed under Dual-Admin contested review.',
            edgeCaseFlag: 'COMPETING_MATCHES',
          });
        }
      }
    }

    return wf;
  },

  /**
   * Flow 5: Admin Review Decision -> VERIFIED -> HANDOVER_PENDING (or VERIFICATION_FAILED on reject)
   */
  async onAdminDecision(params: {
    recoveryRequestId: string;
    lostItemId: string;
    foundItemId: string;
    ownerUserId: string;
    decision: 'STAGE1_APPROVE' | 'FINAL_APPROVE' | 'REJECT' | 'REVOKE';
    admin: ActorContext;
    note: string;
  }) {
    const wf = await findOrCreateCaseByLinks({
      lostItemId: params.lostItemId,
      foundItemId: params.foundItemId,
      recoveryRequestId: params.recoveryRequestId,
      ownerUserId: params.ownerUserId,
      actor: params.admin,
      reason: 'Admin adjudication started.',
    });

    if (params.decision === 'STAGE1_APPROVE') {
      if (wf.currentStatus !== 'UNDER_REVIEW') {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'UNDER_REVIEW',
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.admin.userId,
          actorName: params.admin.name,
          actorRole: params.admin.role,
          reason: `Stage-1 Admin approved (${params.note}); awaiting Tier-2 Four-Eyes confirmation.`,
        });
      }
      return wf;
    }

    if (params.decision === 'FINAL_APPROVE') {
      if (wf.currentStatus === 'REPORTED' || wf.currentStatus === 'POTENTIAL_MATCH') {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'UNDER_REVIEW',
          triggeredByAgent: 'WORKFLOW_CONTROLLER',
          actorUserId: params.admin.userId,
          actorName: params.admin.name,
          actorRole: params.admin.role,
          reason: 'Synchronized for Admin adjudication.',
        });
      }
      if (wf.currentStatus !== 'VERIFIED' && wf.currentStatus !== 'HANDOVER_PENDING') {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'VERIFIED',
          triggeredByAgent: 'VERIFICATION_AGENT',
          actorUserId: params.admin.userId,
          actorName: params.admin.name,
          actorRole: params.admin.role,
          reason: `Ownership verified by Admin (${params.note}).`,
        });
      }
      if (wf.currentStatus !== 'HANDOVER_PENDING') {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'HANDOVER_PENDING',
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.admin.userId,
          actorName: params.admin.name,
          actorRole: params.admin.role,
          reason: 'Recovery Agent issued rotating Pickup QR and coordinated Security Desk handover.',
        });
      }
      return wf;
    }

    if (params.decision === 'REJECT') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'VERIFICATION_FAILED',
        triggeredByAgent: 'VERIFICATION_AGENT',
        actorUserId: params.admin.userId,
        actorName: params.admin.name,
        actorRole: params.admin.role,
        reason: `Admin rejected ownership claim: ${params.note}`,
      });
      return wf;
    }

    // REVOKE -> back to UNDER_REVIEW
    await recoveryAgent.transitionStatus({
      workflowCaseId: wf.id,
      toStatus: 'UNDER_REVIEW',
      triggeredByAgent: 'RECOVERY_AGENT',
      actorUserId: params.admin.userId,
      actorName: params.admin.name,
      actorRole: params.admin.role,
      reason: `Admin revoked approved Pickup Pass: ${params.note}`,
      edgeCaseFlag: 'APPROVAL_REVOKED',
    });
    return wf;
  },

  /**
   * Flow 6: Security Desk Physical Handover -> Requests Owner Receipt Confirmation
   */
  async onPhysicalHandoverCompleted(params: {
    recoveryRequestId: string;
    lostItemId: string;
    foundItemId: string;
    ownerUserId: string;
    staff: ActorContext;
    collectorIdVerified: string;
  }) {
    const wf = await findOrCreateCaseByLinks({
      lostItemId: params.lostItemId,
      foundItemId: params.foundItemId,
      recoveryRequestId: params.recoveryRequestId,
      ownerUserId: params.ownerUserId,
      actor: params.staff,
      reason: 'Physical handover initiated.',
    });

    // Ensure workflow reached HANDOVER_PENDING cleanly (even on seeded approved claims)
    let st = wf.currentStatus;
    if (st === 'REPORTED' || st === 'POTENTIAL_MATCH') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'UNDER_REVIEW',
        triggeredByAgent: 'WORKFLOW_CONTROLLER',
        actorUserId: params.staff.userId,
        actorName: params.staff.name,
        actorRole: params.staff.role,
        reason: 'Sync seeded approved claim.',
      });
      st = 'UNDER_REVIEW';
    }
    if (st === 'UNDER_REVIEW' || st === 'VERIFICATION_PENDING') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'VERIFIED',
        triggeredByAgent: 'VERIFICATION_AGENT',
        actorUserId: params.staff.userId,
        actorName: params.staff.name,
        actorRole: params.staff.role,
        reason: 'Admin verification confirmed prior to desk handover.',
      });
      st = 'VERIFIED';
    }
    if (st === 'VERIFIED') {
      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'HANDOVER_PENDING',
        triggeredByAgent: 'RECOVERY_AGENT',
        actorUserId: params.staff.userId,
        actorName: params.staff.name,
        actorRole: params.staff.role,
        reason: 'Ready at Security Desk for physical handover.',
      });
    }

    // Mark physical handover recorded & request explicit Owner Receipt Confirmation
    const db = getDb();
    await db.query(
      `UPDATE workflow_cases
       SET handover_completed = TRUE,
           owner_confirmation_status = 'PENDING',
           active_agent = 'RECOVERY_AGENT',
           updated_at = NOW()
       WHERE id = $1`,
      [wf.id]
    );

    await db.query(
      `INSERT INTO workflow_status_history
        (id, workflow_case_id, from_status, to_status, triggered_by_agent, actor_user_id, actor_name, reason, metadata_json)
       VALUES ($1,$2,'HANDOVER_PENDING','HANDOVER_PENDING','RECOVERY_AGENT',$3,$4,$5,$6::jsonb)`,
      [
        crypto.randomUUID(),
        wf.id,
        params.staff.userId ?? null,
        params.staff.name,
        `Physical desk handover signed (ID ${params.collectorIdVerified}). Requested owner confirmation of receipt.`,
        JSON.stringify({ collectorIdVerified: params.collectorIdVerified }),
      ]
    );

    await recoveryAgent.notifyUser({
      userId: params.ownerUserId,
      priority: 'P0',
      category: 'CUSTODY',
      title: `Confirm Receipt of Your Item (${wf.caseCode})`,
      message: `Campus Security logged physical handover to ID ${params.collectorIdVerified}. Please confirm you received your item — or tap "I Did NOT Receive It" immediately.`,
      channels: ['IN_APP', 'CAMPUS_EMAIL', 'ALT_SMS'],
      actionUrl: '/recovery',
      actionLabel: 'Confirm Receipt',
    });

    return wf;
  },

  /**
   * Flow 7: Owner Confirms Receipt -> RETURNED (or DISPUTED_NOT_RECEIVED -> UNDER_REVIEW + CSO escalation!)
   */
  async onOwnerReceiptConfirmation(params: {
    workflowCaseId: string;
    owner: ActorContext;
    received: boolean;
    note?: string;
  }) {
    const db = getDb();
    const res = await db.query<{
      id: string;
      case_code: string;
      owner_user_id: string | null;
      finder_user_id: string | null;
      found_item_id: string | null;
      lost_item_id: string | null;
      handover_completed: boolean;
      current_status: CanonicalRecoveryStatus;
    }>('SELECT * FROM workflow_cases WHERE id = $1', [params.workflowCaseId]);

    const wf = res.rows[0];
    if (!wf) {
      throw Object.assign(new Error('Workflow case not found.'), { statusCode: 404 });
    }
    if (wf.owner_user_id && wf.owner_user_id !== params.owner.userId && params.owner.role !== 'admin') {
      throw Object.assign(new Error('Forbidden: only the verified owner or Admin can confirm receipt.'), { statusCode: 403 });
    }

    if (params.received) {
      // Strictly enforces that handover_completed is TRUE (or explicit admin override) before RETURNED!
      const transition = await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'RETURNED',
        triggeredByAgent: 'RECOVERY_AGENT',
        actorUserId: params.owner.userId,
        actorName: params.owner.name,
        actorRole: params.owner.role,
        reason: params.note || 'Owner confirmed physical receipt of item. Recovery complete.',
        ownerConfirmationStatus: 'CONFIRMED',
        explicitAdminOverride: params.owner.role === 'admin',
      });

      // Reward honest finder anonymously!
      if (wf.finder_user_id) {
        await db.query('UPDATE users SET karma_points = karma_points + 25, updated_at = NOW() WHERE id = $1', [
          wf.finder_user_id,
        ]);
        await recoveryAgent.notifyUser({
          userId: wf.finder_user_id,
          priority: 'INFO',
          category: 'CUSTODY',
          title: 'Thank You! Found Item Safely Returned (+25 Karma)',
          message: `The item linked to case ${wf.case_code} was confirmed received by its rightful owner. Thank you for helping our campus!`,
        });
      }

      // Close any competing cases for the same found_item cleanly
      if (wf.found_item_id) {
        const competing = await db.query<{ id: string; owner_user_id: string | null; current_status: CanonicalRecoveryStatus }>(
          `SELECT id, owner_user_id, current_status FROM workflow_cases
           WHERE found_item_id = $1 AND id <> $2 AND current_status NOT IN ('EXPIRED_OR_CLOSED', 'RETURNED')`,
          [wf.found_item_id, wf.id]
        );
        for (const comp of competing.rows) {
          await recoveryAgent.transitionStatus({
            workflowCaseId: comp.id,
            toStatus: 'EXPIRED_OR_CLOSED',
            triggeredByAgent: 'RECOVERY_AGENT',
            actorName: 'Recovery Agent',
            actorRole: 'SYSTEM',
            reason: 'Competing match closed after verified rightful owner completed handover.',
            edgeCaseFlag: 'COMPETING_CLAIM_CLOSED',
          });
          if (comp.owner_user_id) {
            await recoveryAgent.notifyUser({
              userId: comp.owner_user_id,
              priority: 'INFO',
              category: 'VERIFICATION',
              title: 'Match Update — Your Lost Report Remains Active',
              message: 'A candidate item was verified as belonging to another owner. Your lost report remains active for new campus matches.',
            });
          }
        }
      }

      return { status: transition.toStatus, ownerConfirmationStatus: 'CONFIRMED' };
    }

    // EDGE CASE 8: User confirms the item was NOT received!
    const caseCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;
    await recoveryAgent.transitionStatus({
      workflowCaseId: wf.id,
      toStatus: 'UNDER_REVIEW',
      triggeredByAgent: 'RECOVERY_AGENT',
      actorUserId: params.owner.userId,
      actorName: params.owner.name,
      actorRole: params.owner.role,
      reason: `DISPUTE: Owner confirmed item was NOT received (${params.note || 'No additional note'}). Escalated to CSO.`,
      ownerConfirmationStatus: 'DISPUTED_NOT_RECEIVED',
      edgeCaseFlag: 'ITEM_NOT_RECEIVED_DISPUTE',
    });

    await db.query(
      `INSERT INTO reports_and_abuse
        (id, case_code, reporter_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
       VALUES ($1,$2,$3,'Handover Recall Investigation','SECURITY_DESK',$4,'MISTAKEN_HANDOVER','CRITICAL',$5,$6,'USER_REPORT','ESCALATED_CSO')`,
      [
        crypto.randomUUID(),
        caseCode,
        params.owner.userId ?? null,
        wf.case_code,
        `Owner confirmed item in workflow ${wf.case_code} was NOT received despite handover log. Immediate Security recall required.`,
        params.note || 'Owner clicked Item Not Received',
      ]
    );

    if (wf.owner_user_id) {
      await recoveryAgent.notifyUser({
        userId: wf.owner_user_id,
        priority: 'P0',
        category: 'SAFETY',
        title: `Emergency Handover Dispute Opened (${caseCode})`,
        message: 'Campus Security Chief & Tier-2 Admin have been alerted immediately to investigate and recall the item.',
        channels: ['IN_APP', 'CAMPUS_EMAIL', 'ALT_SMS'],
      });
    }

    return { status: 'UNDER_REVIEW', ownerConfirmationStatus: 'DISPUTED_NOT_RECEIVED', disputeCaseCode: caseCode };
  },

  /**
   * Handles Recovery Edge Cases:
   *  - USER_NO_RESPONSE
   *  - FINDER_NO_RESPONSE
   *  - ITEM_UNAVAILABLE
   *  - ADMIN_REJECT_MATCH
   *  - CANCEL_HANDOVER / RESCHEDULE_HANDOVER
   */
  async handleEdgeCase(params: {
    workflowCaseId: string;
    action: RecoveryEdgeCaseAction;
    actor: ActorContext;
    reason?: string;
  }) {
    const db = getDb();
    const res = await db.query<{
      id: string;
      case_code: string;
      owner_user_id: string | null;
      finder_user_id: string | null;
      found_item_id: string | null;
      lost_item_id: string | null;
      match_id: string | null;
      current_status: CanonicalRecoveryStatus;
    }>('SELECT * FROM workflow_cases WHERE id = $1', [params.workflowCaseId]);

    const wf = res.rows[0];
    if (!wf) {
      throw Object.assign(new Error('Workflow case not found.'), { statusCode: 404 });
    }

    switch (params.action) {
      case 'USER_NO_RESPONSE': {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'EXPIRED_OR_CLOSED',
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.actor.userId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          reason: params.reason || 'Owner did not respond within grace period. Case expired and custody item returned to active pool.',
          edgeCaseFlag: 'USER_NO_RESPONSE',
        });
        if (wf.found_item_id) {
          await db.query(
            `UPDATE found_items SET custody_status = 'IN_SECURITY_CUSTODY', updated_at = NOW() WHERE id = $1 AND custody_status <> 'RELEASED'`,
            [wf.found_item_id]
          );
        }
        if (wf.owner_user_id) {
          await recoveryAgent.notifyUser({
            userId: wf.owner_user_id,
            priority: 'INFO',
            category: 'CUSTODY',
            title: `Recovery Case Closed Due to No Response (${wf.case_code})`,
            message: 'You did not respond before the pickup/verification deadline. Contact Student Affairs if you still need to reclaim your item.',
          });
        }
        return { action: params.action, status: 'EXPIRED_OR_CLOSED' };
      }

      case 'FINDER_NO_RESPONSE': {
        const secCode = `SEC-2026-${Math.floor(100 + Math.random() * 899)}`;
        if (wf.current_status !== 'UNDER_REVIEW') {
          await recoveryAgent.transitionStatus({
            workflowCaseId: wf.id,
            toStatus: 'UNDER_REVIEW',
            triggeredByAgent: 'RECOVERY_AGENT',
            actorUserId: params.actor.userId,
            actorName: params.actor.name,
            actorRole: params.actor.role,
            reason: params.reason || 'Finder did not respond or deposit item within SLA. Escalated to Campus Security.',
            edgeCaseFlag: 'FINDER_NO_RESPONSE',
          });
        }
        if (wf.finder_user_id) {
          await db.query(
            `UPDATE users SET status = 'TRUST_RESTRICTED', fraud_strikes = fraud_strikes + 1, updated_at = NOW() WHERE id = $1`,
            [wf.finder_user_id]
          );
        }
        await db.query(
          `INSERT INTO reports_and_abuse
            (id, case_code, reporter_user_id, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
           VALUES ($1,$2,$3,$4,'Unresponsive Finder','SLA_BREACH',$5,'SLA_REFUSAL','CRITICAL',$6,$7,'SECURITY_AUDIT','ESCALATED_CSO')`,
          [
            crypto.randomUUID(),
            secCode,
            params.actor.userId ?? null,
            wf.finder_user_id,
            wf.case_code,
            `Finder unresponsive for workflow ${wf.case_code}; escalated to Campus Security.`,
            params.reason || 'Missed deposit & response SLA',
          ]
        );
        if (wf.owner_user_id) {
          await recoveryAgent.notifyUser({
            userId: wf.owner_user_id,
            priority: 'P1',
            category: 'SAFETY',
            title: `Update on ${wf.case_code}: Escalated to Campus Security`,
            message: 'The finder did not respond within the required window. Campus Security has taken over retrieval — do not contact or pay anyone privately.',
          });
        }
        return { action: params.action, status: 'UNDER_REVIEW', securityCaseCode: secCode };
      }

      case 'ITEM_UNAVAILABLE': {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'EXPIRED_OR_CLOSED',
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.actor.userId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          reason: params.reason || 'Found item is no longer available in campus custody. Case closed and owner’s lost report kept active.',
          edgeCaseFlag: 'ITEM_UNAVAILABLE',
        });
        if (wf.found_item_id) {
          await matchingAgent.retireForFound(wf.found_item_id);
        }
        if (wf.owner_user_id) {
          await recoveryAgent.notifyUser({
            userId: wf.owner_user_id,
            priority: 'P1',
            category: 'CUSTODY',
            title: `Candidate Item No Longer Available (${wf.case_code})`,
            message: 'The matched item is no longer available. Your lost report stays open automatically so we can keep matching new campus drops.',
          });
        }
        return { action: params.action, status: 'EXPIRED_OR_CLOSED' };
      }

      case 'ADMIN_REJECT_MATCH': {
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: 'EXPIRED_OR_CLOSED',
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.actor.userId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          reason: params.reason || 'Admin rejected candidate match during review.',
          edgeCaseFlag: 'ADMIN_REJECTED_MATCH',
        });
        if (wf.match_id) {
          await db.query(`UPDATE matches SET status = 'DISMISSED', updated_at = NOW() WHERE id = $1`, [wf.match_id]);
        }
        if (wf.owner_user_id) {
          await recoveryAgent.notifyUser({
            userId: wf.owner_user_id,
            priority: 'INFO',
            category: 'MATCH',
            title: `Match Review Update (${wf.case_code})`,
            message: 'Campus Admin determined this candidate item does not match your report. Your lost report remains active.',
          });
        }
        return { action: params.action, status: 'EXPIRED_OR_CLOSED' };
      }

      case 'CANCEL_HANDOVER':
      case 'RESCHEDULE_HANDOVER': {
        const nextStatus: CanonicalRecoveryStatus =
          params.action === 'RESCHEDULE_HANDOVER' ? 'VERIFIED' : 'EXPIRED_OR_CLOSED';
        await recoveryAgent.transitionStatus({
          workflowCaseId: wf.id,
          toStatus: nextStatus,
          triggeredByAgent: 'RECOVERY_AGENT',
          actorUserId: params.actor.userId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          reason:
            params.reason ||
            (params.action === 'RESCHEDULE_HANDOVER'
              ? 'Handover cancelled & rescheduled back to VERIFIED; fresh Pickup QR required.'
              : 'Handover cancelled permanently; item returned to custody shelf.'),
          edgeCaseFlag: params.action,
        });
        if (wf.owner_user_id) {
          await recoveryAgent.notifyUser({
            userId: wf.owner_user_id,
            priority: 'P1',
            category: 'CUSTODY',
            title:
              params.action === 'RESCHEDULE_HANDOVER'
                ? `Handover Rescheduled (${wf.case_code})`
                : `Handover Cancelled (${wf.case_code})`,
            message:
              params.action === 'RESCHEDULE_HANDOVER'
                ? 'Your previous Pickup QR was invalidated. Open Recovery Tracking when ready to generate a fresh pass.'
                : 'Handover was cancelled and the item has been returned to secure campus storage.',
          });
        }
        return { action: params.action, status: nextStatus };
      }
    }
  },

  /** Exposes Verification Agent helper cleanly through the central controller */
  verificationAgent,
};
