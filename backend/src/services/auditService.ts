import crypto from 'node:crypto';
import { DbClient, getDb } from '../db/database.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorName: string;
  actorRole: string;
  actionType: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}

/**
 * Append-only SHA-256 hash-chained audit ledger (`admin_actions` table).
 * Every row cryptographically commits to the previous row's hash.
 */
export async function recordAuditAction(input: AuditInput, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? getDb();
  const prevRes = await db.query<{ row_hash: string }>(
    'SELECT row_hash FROM admin_actions ORDER BY seq_id DESC LIMIT 1'
  );
  const prevHash = prevRes.rows[0]?.row_hash ?? 'GENESIS_00000000000000000000000000000000000000000000000000000000';
  const id = crypto.randomUUID();
  const payload = JSON.stringify({
    id,
    actorUserId: input.actorUserId ?? null,
    actorName: input.actorName,
    actorRole: input.actorRole,
    actionType: input.actionType,
    targetType: input.targetType,
    targetId: input.targetId,
    details: input.details ?? {},
  });
  const rowHash = crypto.createHash('sha256').update(`${prevHash}|${payload}`).digest('hex');

  await db.query(
    `INSERT INTO admin_actions
      (id, actor_user_id, actor_name, actor_role, action_type, target_type, target_id, details_json, prev_hash, row_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)`,
    [
      id,
      input.actorUserId ?? null,
      input.actorName,
      input.actorRole,
      input.actionType,
      input.targetType,
      input.targetId,
      JSON.stringify(input.details ?? {}),
      prevHash,
      rowHash,
    ]
  );
}
