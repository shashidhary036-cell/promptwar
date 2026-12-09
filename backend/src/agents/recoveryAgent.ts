import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { recordAuditAction } from '../services/auditService.js';
import {
  assertValidStatusTransition,
  CanonicalRecoveryStatus,
} from '../workflow/recoveryStateMachine.js';

/**
 * AGENT 4: RECOVERY AGENT
 *
 * Responsibilities:
 *  - Notify relevant users (owner, finder, admin/security) cleanly without duplicates
 *  - Track user/finder responses and detect stalls/no-response timeouts
 *  - Coordinate item handover (HANDOVER_PENDING -> physical scan)
 *  - Enforce strict 9-state transitions and record immutable workflow_status_history
 *  - Request and process Owner Confirmation of Receipt (confirm received vs NOT received)
 */

export interface TransitionParams {
  workflowCaseId: string;
  toStatus: CanonicalRecoveryStatus;
  triggeredByAgent: 'ANALYSIS_AGENT' | 'MATCHING_AGENT' | 'VERIFICATION_AGENT' | 'RECOVERY_AGENT' | 'WORKFLOW_CONTROLLER';
  actorUserId?: string | null;
  actorName: string;
  actorRole: string;
  reason: string;
  explicitAdminOverride?: boolean;
  edgeCaseFlag?: string | null;
  ownerConfirmationStatus?: 'NOT_REQUESTED' | 'PENDING' | 'CONFIRMED' | 'DISPUTED_NOT_RECEIVED';
  markHandoverCompleted?: boolean;
  metadata?: Record<string, unknown>;
}

export const recoveryAgent = {
  async notifyUser(params: {
    userId: string;
    priority: 'P0' | 'P1' | 'INFO';
    category: 'MATCH' | 'VERIFICATION' | 'CUSTODY' | 'SAFETY' | 'SYSTEM';
    title: string;
    message: string;
    channels?: string[];
    actionUrl?: string;
    actionLabel?: string;
    dedupeWindowMinutes?: number;
  }): Promise<boolean> {
    try {
      if (process.env.SIMULATE_NOTIFICATION_FAILURE === 'true') {
        throw new Error('Simulated notification gateway failure');
      }
      const db = getDb();
      const dedupeMins = params.dedupeWindowMinutes ?? 10;
      const dup = await db.query<{ id: string }>(
        `SELECT id FROM notifications
         WHERE user_id = $1 AND title = $2 AND created_at > NOW() - ($3::text || ' minutes')::interval
         LIMIT 1`,
        [params.userId, params.title, String(dedupeMins)]
      );
      if (dup.rows.length > 0) return false;

      await db.query(
        `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
        [
          crypto.randomUUID(),
          params.userId,
          params.priority,
          params.category,
          params.title,
          params.message,
          JSON.stringify(params.channels ?? ['IN_APP']),
          params.actionUrl ?? null,
          params.actionLabel ?? null,
        ]
      );
      return true;
    } catch {
      // Fault-isolation: notification delivery outage never breaks core recovery workflow
      return false;
    }
  },

  async transitionStatus(params: TransitionParams): Promise<{
    workflowCaseId: string;
    caseCode: string;
    fromStatus: CanonicalRecoveryStatus;
    toStatus: CanonicalRecoveryStatus;
  }> {
    const db = getDb();
    const res = await db.query<{
      id: string;
      case_code: string;
      current_status: CanonicalRecoveryStatus;
      handover_completed: boolean;
      agent_trace_json: unknown[];
    }>('SELECT id, case_code, current_status, handover_completed, agent_trace_json FROM workflow_cases WHERE id = $1', [
      params.workflowCaseId,
    ]);
    const row = res.rows[0];
    if (!row) {
      throw Object.assign(new Error('Workflow case not found.'), { statusCode: 404 });
    }

    const fromStatus = row.current_status;
    const hasVerifiedHandover = Boolean(row.handover_completed) || Boolean(params.markHandoverCompleted);

    // Enforce strict finite state machine transition rules!
    assertValidStatusTransition({
      from: fromStatus,
      to: params.toStatus,
      hasVerifiedHandover,
      explicitAdminOverride: params.explicitAdminOverride,
    });

    const nextTrace = [
      ...(Array.isArray(row.agent_trace_json) ? row.agent_trace_json : []),
      {
        agent: params.triggeredByAgent,
        from: fromStatus,
        to: params.toStatus,
        reason: params.reason,
        timestamp: new Date().toISOString(),
      },
    ];

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE workflow_cases
         SET current_status = $1,
             active_agent = $2,
             agent_trace_json = $3::jsonb,
             edge_case_flag = COALESCE($4, edge_case_flag),
             owner_confirmation_status = COALESCE($5, owner_confirmation_status),
             handover_completed = CASE WHEN $6 THEN TRUE ELSE handover_completed END,
             last_response_at = NOW(),
             updated_at = NOW()
         WHERE id = $7`,
        [
          params.toStatus,
          params.triggeredByAgent,
          JSON.stringify(nextTrace),
          params.edgeCaseFlag ?? null,
          params.ownerConfirmationStatus ?? null,
          Boolean(params.markHandoverCompleted),
          params.workflowCaseId,
        ]
      );

      await tx.query(
        `INSERT INTO workflow_status_history
          (id, workflow_case_id, from_status, to_status, triggered_by_agent, actor_user_id, actor_name, reason, metadata_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [
          crypto.randomUUID(),
          params.workflowCaseId,
          fromStatus,
          params.toStatus,
          params.triggeredByAgent,
          params.actorUserId ?? null,
          params.actorName,
          params.reason,
          JSON.stringify(params.metadata ?? {}),
        ]
      );

      await recordAuditAction(
        {
          actorUserId: params.actorUserId ?? null,
          actorName: params.actorName,
          actorRole: params.actorRole,
          actionType: `WORKFLOW_${params.toStatus}`,
          targetType: 'WORKFLOW_CASE',
          targetId: `${row.case_code} (${fromStatus} -> ${params.toStatus})`,
          details: { agent: params.triggeredByAgent, reason: params.reason, edgeCaseFlag: params.edgeCaseFlag },
        },
        tx
      );
    });

    return {
      workflowCaseId: row.id,
      caseCode: row.case_code,
      fromStatus,
      toStatus: params.toStatus,
    };
  },
};
