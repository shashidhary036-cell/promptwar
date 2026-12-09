import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import {
  retireMatchesForFoundItem,
  retireMatchesForLostItem,
  runMatchingForFoundItem,
  runMatchingForLostItem,
} from '../services/matchingEngine.js';

/**
 * AGENT 2: MATCHING AGENT
 *
 * Responsibilities:
 *  - Find relevant candidate reports across active campus inventory
 *  - Compare attributes, calculate configurable 5-signal scores & rank candidates
 *  - Explain matching reasons clearly without leaking hidden clues
 *  - Detect competing matches targeting the same found item
 *  - Avoid duplicate notifications for the same (user, match)
 */

export interface MatchingAgentResult {
  agent: 'MATCHING_AGENT';
  created: number;
  updated: number;
  highOrPossibleCount: number;
  topMatchId: string | null;
  topScore: number;
  competingMatchesOnFoundItem: number;
  summary: string;
}

export const matchingAgent = {
  async matchLostReport(lostItemId: string): Promise<MatchingAgentResult> {
    const db = getDb();
    const stats = await runMatchingForLostItem(lostItemId);

    const topRes = await db.query<{ id: string; composite_score: number; found_item_id: string }>(
      `SELECT id, composite_score, found_item_id FROM matches
       WHERE lost_item_id = $1 AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')
       ORDER BY composite_score DESC LIMIT 1`,
      [lostItemId]
    );
    const top = topRes.rows[0];
    let competing = 0;
    if (top) {
      const compRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM matches
         WHERE found_item_id = $1 AND priority_tier <> 'LOW_PRIORITY' AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')`,
        [top.found_item_id]
      );
      competing = Number(compRes.rows[0]?.cnt ?? 0);
    }

    return {
      agent: 'MATCHING_AGENT',
      created: stats.created,
      updated: stats.updated,
      highOrPossibleCount: stats.highOrPossible,
      topMatchId: top?.id ?? null,
      topScore: Number(top?.composite_score ?? 0),
      competingMatchesOnFoundItem: competing,
      summary:
        stats.highOrPossible > 0
          ? `Ranked ${stats.highOrPossible} qualifying candidate(s); top score ${top?.composite_score ?? 0}%.`
          : 'No qualifying (>=60%) candidate match identified yet; report stays active.',
    };
  },

  async matchFoundItem(foundItemId: string): Promise<MatchingAgentResult> {
    const db = getDb();
    const stats = await runMatchingForFoundItem(foundItemId);

    const topRes = await db.query<{ id: string; composite_score: number }>(
      `SELECT id, composite_score FROM matches
       WHERE found_item_id = $1 AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')
       ORDER BY composite_score DESC LIMIT 1`,
      [foundItemId]
    );
    const top = topRes.rows[0];

    const compRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM matches
       WHERE found_item_id = $1 AND priority_tier <> 'LOW_PRIORITY' AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')`,
      [foundItemId]
    );
    const competing = Number(compRes.rows[0]?.cnt ?? 0);

    return {
      agent: 'MATCHING_AGENT',
      created: stats.created,
      updated: stats.updated,
      highOrPossibleCount: stats.highOrPossible,
      topMatchId: top?.id ?? null,
      topScore: Number(top?.composite_score ?? 0),
      competingMatchesOnFoundItem: competing,
      summary:
        stats.highOrPossible > 0
          ? `Found item matched ${stats.highOrPossible} open lost report(s); top score ${top?.composite_score ?? 0}%.${competing > 1 ? ' Competing claims detected.' : ''}`
          : 'No open lost reports matched yet; found item stored safely in custody pool.',
    };
  },

  /** Emits a match notification ONLY if an identical notification wasn't already sent recently. */
  async notifyMatchDeduplicated(params: {
    userId: string;
    matchId: string;
    priority: 'P0' | 'P1' | 'INFO';
    title: string;
    message: string;
    channels?: string[];
  }): Promise<boolean> {
    const db = getDb();
    const actionUrl = `/matches/${params.matchId}`;
    const existing = await db.query<{ id: string }>(
      `SELECT id FROM notifications
       WHERE user_id = $1 AND action_url = $2 AND created_at > NOW() - INTERVAL '12 hours'
       LIMIT 1`,
      [params.userId, actionUrl]
    );
    if (existing.rows.length > 0) {
      return false; // Duplicate notification prevented!
    }

    await db.query(
      `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
       VALUES ($1,$2,$3,'MATCH',$4,$5,$6::jsonb,$7,'Inspect Match')`,
      [
        crypto.randomUUID(),
        params.userId,
        params.priority,
        params.title,
        params.message,
        JSON.stringify(params.channels ?? ['IN_APP', 'CAMPUS_EMAIL']),
        actionUrl,
      ]
    );
    return true;
  },

  retireForLost: retireMatchesForLostItem,
  retireForFound: retireMatchesForFoundItem,
};
