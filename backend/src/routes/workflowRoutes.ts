import { Router } from 'express';
import { z } from 'zod';
import { recoveryAgent } from '../agents/recoveryAgent.js';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  CANONICAL_RECOVERY_STATUSES,
  CanonicalRecoveryStatus,
  InvalidStatusTransitionError,
} from '../workflow/recoveryStateMachine.js';
import { RecoveryEdgeCaseAction, workflowController } from '../workflow/workflowController.js';

export const workflowRouter = Router();

const confirmReceiptSchema = z.object({
  received: z.boolean(),
  note: z.string().trim().max(1000).optional(),
});

const edgeCaseSchema = z.object({
  action: z.enum([
    'USER_NO_RESPONSE',
    'FINDER_NO_RESPONSE',
    'ITEM_UNAVAILABLE',
    'ADMIN_REJECT_MATCH',
    'CANCEL_HANDOVER',
    'RESCHEDULE_HANDOVER',
  ]),
  reason: z.string().trim().max(1000).optional(),
});

const transitionSchema = z.object({
  toStatus: z.enum(CANONICAL_RECOVERY_STATUSES),
  reason: z.string().trim().min(3).max(500),
  explicitAdminOverride: z.boolean().optional().default(false),
});

// GET /api/workflow/cases — Students see ONLY their own cases; Staff/Admin see all campus cases
workflowRouter.get('/cases', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    const params: unknown[] = [];
    const where = isPrivileged ? '' : (params.push(req.user!.sub), 'WHERE w.owner_user_id = $1');

    const rowsRes = await db.query(
      `SELECT w.*, l.item_name AS lost_title, f.asset_tag_code, f.category AS found_category,
              r.claim_code
       FROM workflow_cases w
       LEFT JOIN lost_items l ON l.id = w.lost_item_id
       LEFT JOIN found_items f ON f.id = w.found_item_id
       LEFT JOIN recovery_requests r ON r.id = w.recovery_request_id
       ${where}
       ORDER BY w.updated_at DESC LIMIT 80`,
      params
    );

    // Batch-fetch status histories in 1 query (eliminates N+1 queries)
    const caseIds = rowsRes.rows.map((r) => String(r.id));
    const histMap = new Map<string, Record<string, unknown>[]>();
    if (caseIds.length > 0) {
      const histAll = await db.query(
        'SELECT * FROM workflow_status_history WHERE workflow_case_id = ANY($1::uuid[]) ORDER BY created_at ASC',
        [caseIds]
      );
      for (const h of histAll.rows) {
        const cid = String(h.workflow_case_id);
        const bucket = histMap.get(cid);
        if (bucket) bucket.push(h);
        else histMap.set(cid, [h]);
      }
    }

    const cases = rowsRes.rows.map((row) => {
      const histRows = histMap.get(String(row.id)) ?? [];
      return {
        id: row.id,
        caseCode: row.case_code,
        lostItemId: row.lost_item_id,
        foundItemId: row.found_item_id,
        matchId: row.match_id,
        recoveryRequestId: row.recovery_request_id,
        claimCode: row.claim_code ?? undefined,
        lostTitle: row.lost_title ?? row.found_category ?? 'Campus Item',
        assetTagCode: row.asset_tag_code ?? undefined,
        currentStatus: row.current_status,
        ownerConfirmationStatus: row.owner_confirmation_status,
        activeAgent: row.active_agent,
        handoverCompleted: Boolean(row.handover_completed),
        edgeCaseFlag: row.edge_case_flag ?? undefined,
        agentTrace: Array.isArray(row.agent_trace_json) ? row.agent_trace_json : [],
        statusHistory: histRows.map((h) => ({
          id: h.id,
          fromStatus: h.from_status,
          toStatus: h.to_status,
          triggeredByAgent: h.triggered_by_agent,
          actorName: h.actor_name,
          reason: h.reason,
          createdAt: h.created_at,
        })),
        updatedAt: row.updated_at,
      };
    });

    res.json({ items: cases });
  } catch (err) {
    next(err);
  }
});

// POST /api/workflow/cases/:id/confirm-receipt — Owner confirms received (RETURNED) or NOT received (DISPUTE -> UNDER_REVIEW)
workflowRouter.post('/cases/:id/confirm-receipt', requireAuth, async (req, res, next) => {
  try {
    const data = confirmReceiptSchema.parse(req.body);
    const result = await workflowController.onOwnerReceiptConfirmation({
      workflowCaseId: String(req.params.id),
      owner: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role },
      received: data.received,
      note: data.note,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof InvalidStatusTransitionError) {
      res.status(409).json({ error: err.message, fromStatus: err.fromStatus, toStatus: err.toStatus });
      return;
    }
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    next(err);
  }
});

// POST /api/workflow/cases/:id/edge-case — Handles recovery edge cases cleanly
workflowRouter.post('/cases/:id/edge-case', requireAuth, async (req, res, next) => {
  try {
    const data = edgeCaseSchema.parse(req.body);
    const db = getDb();
    const caseRes = await db.query<{ owner_user_id: string | null }>(
      'SELECT owner_user_id FROM workflow_cases WHERE id = $1',
      [req.params.id]
    );
    if (!caseRes.rows[0]) {
      res.status(404).json({ error: 'Workflow case not found.' });
      return;
    }

    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    const ownerAllowed: RecoveryEdgeCaseAction[] = ['CANCEL_HANDOVER', 'RESCHEDULE_HANDOVER', 'FINDER_NO_RESPONSE'];
    if (!isPrivileged) {
      if (caseRes.rows[0].owner_user_id !== req.user!.sub || !ownerAllowed.includes(data.action)) {
        res.status(403).json({ error: 'Forbidden: only Campus Staff/Admin can execute this recovery edge-case action.' });
        return;
      }
    }

    const result = await workflowController.handleEdgeCase({
      workflowCaseId: String(req.params.id),
      action: data.action,
      actor: { userId: req.user!.sub, name: req.user!.name, role: req.user!.role.toUpperCase() },
      reason: data.reason,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof InvalidStatusTransitionError) {
      res.status(409).json({ error: err.message, fromStatus: err.fromStatus, toStatus: err.toStatus });
      return;
    }
    next(err);
  }
});

// POST /api/workflow/cases/:id/reopen — Admin Recovery for Accidentally Rejected Genuine Match (TC-30)
const reopenSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason required to reopen a closed/rejected case').max(500),
});

workflowRouter.post(
  '/cases/:id/reopen',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const { reason } = reopenSchema.parse(req.body);
      const db = getDb();
      const wfRes = await db.query<{ id: string; case_code: string; match_id: string | null; owner_user_id: string | null }>(
        'SELECT id, case_code, match_id, owner_user_id FROM workflow_cases WHERE id = $1',
        [req.params.id]
      );
      const wf = wfRes.rows[0];
      if (!wf) {
        res.status(404).json({ error: 'Workflow case not found.' });
        return;
      }

      await recoveryAgent.transitionStatus({
        workflowCaseId: wf.id,
        toStatus: 'UNDER_REVIEW',
        triggeredByAgent: 'WORKFLOW_CONTROLLER',
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: 'ADMIN',
        reason: `Admin reopened mistakenly closed/rejected case: ${reason}`,
        edgeCaseFlag: 'ADMIN_REOPENED_GENUINE_MATCH',
      });

      if (wf.match_id) {
        await db.query(`UPDATE matches SET status = 'NEW', updated_at = NOW() WHERE id = $1 AND status = 'DISMISSED'`, [
          wf.match_id,
        ]);
      }

      if (wf.owner_user_id) {
        await recoveryAgent.notifyUser({
          userId: wf.owner_user_id,
          priority: 'P1',
          category: 'MATCH',
          title: `Good News: Your Match Was Reopened (${wf.case_code})`,
          message: 'A Campus Administrator reviewed and reopened your candidate match for verification.',
          actionUrl: '/matches',
          actionLabel: 'Continue Verification',
        });
      }

      res.json({ reopened: true, caseCode: wf.case_code, status: 'UNDER_REVIEW' });
    } catch (err) {
      if (err instanceof InvalidStatusTransitionError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

// POST /api/workflow/cases/:id/transition — Strict FSM Guarded Status Transition (Admin/Staff)
workflowRouter.post(
  '/cases/:id/transition',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req, res, next) => {
    try {
      const data = transitionSchema.parse(req.body);
      const result = await recoveryAgent.transitionStatus({
        workflowCaseId: String(req.params.id),
        toStatus: data.toStatus as CanonicalRecoveryStatus,
        triggeredByAgent: 'WORKFLOW_CONTROLLER',
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: req.user!.role.toUpperCase(),
        reason: data.reason,
        explicitAdminOverride: data.explicitAdminOverride && req.user!.role === 'admin',
      });
      res.json(result);
    } catch (err) {
      if (err instanceof InvalidStatusTransitionError) {
        res.status(409).json({ error: err.message, fromStatus: err.fromStatus, toStatus: err.toStatus });
        return;
      }
      next(err);
    }
  }
);
