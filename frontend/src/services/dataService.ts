/**
 * APPLICATION DATA SERVICE LAYER
 *
 * Clean boundary between UI components and data persistence.
 * - Initial prototype hydration pulls strictly from `src/data/mock/sampleData.ts`.
 * - User drafts & real runtime mutations persist cleanly in browser storage (`reclaimai_real_*` keys),
 *   isolated from mock seed defaults, and can be reset or swapped to live REST APIs effortlessly.
 */

import {
  CAMPUS_DESKS,
  CAMPUS_ZONES,
  SAMPLE_AUDIT_LOGS,
  SAMPLE_CLAIMS,
  SAMPLE_DATA_TAG,
  SAMPLE_FOUND_ITEMS,
  SAMPLE_FRAUD_REPORTS,
  SAMPLE_LOST_REPORTS,
  SAMPLE_MATCHES,
  SAMPLE_NOTIFICATIONS,
  SAMPLE_USERS,
} from '../data/mock/sampleData';
import {
  AuditLogEntry,
  CampusDesk,
  CampusZone,
  ClaimRecord,
  DraftReport,
  FoundItem,
  FraudReport,
  LostReport,
  MatchCandidate,
  NotificationItem,
  UserProfile,
} from '../types/domain';

const DRAFTS_STORAGE_KEY = 'reclaimai_real_user_drafts_v1';

export interface PrototypeDatasetSnapshot {
  sourceTag: string;
  isMockSeed: boolean;
  users: UserProfile[];
  zones: CampusZone[];
  desks: CampusDesk[];
  lostReports: LostReport[];
  foundItems: FoundItem[];
  matches: MatchCandidate[];
  claims: ClaimRecord[];
  notifications: NotificationItem[];
  fraudReports: FraudReport[];
  auditLogs: AuditLogEntry[];
}

export const dataService = {
  /** Loads initial prototype seed data (replace with fetch('/api/v1/bootstrap') when backend goes live). */
  loadInitialDataset(): PrototypeDatasetSnapshot {
    return {
      sourceTag: SAMPLE_DATA_TAG,
      isMockSeed: true,
      users: structuredClone(SAMPLE_USERS),
      zones: structuredClone(CAMPUS_ZONES),
      desks: structuredClone(CAMPUS_DESKS),
      lostReports: structuredClone(SAMPLE_LOST_REPORTS),
      foundItems: structuredClone(SAMPLE_FOUND_ITEMS),
      matches: structuredClone(SAMPLE_MATCHES),
      claims: structuredClone(SAMPLE_CLAIMS),
      notifications: structuredClone(SAMPLE_NOTIFICATIONS),
      fraudReports: structuredClone(SAMPLE_FRAUD_REPORTS),
      auditLogs: structuredClone(SAMPLE_AUDIT_LOGS),
    };
  },

  /** Real user drafts stored locally (offline-ready PWA IndexedDB/localStorage layer). */
  loadDrafts(): DraftReport[] {
    try {
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveDraft(draft: DraftReport): DraftReport[] {
    const existing = dataService.loadDrafts();
    const idx = existing.findIndex((d) => d.id === draft.id);
    const updated =
      idx >= 0 ? existing.map((d) => (d.id === draft.id ? draft : d)) : [draft, ...existing];
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors gracefully
    }
    return updated;
  },

  deleteDraft(draftId: string): DraftReport[] {
    const updated = dataService.loadDrafts().filter((d) => d.id !== draftId);
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
    return updated;
  },

  /** Generates a deterministic-looking rotating 6-digit TOTP code every 60 seconds */
  computeRotatingTotp(seed: string, epochSeconds: number): { code: string; secondsLeft: number } {
    const windowIdx = Math.floor(epochSeconds / 60);
    const secondsLeft = 60 - (epochSeconds % 60);
    let hash = 2166136261;
    const input = `${seed}:${windowIdx}`;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const num = Math.abs(hash) % 1000000;
    return { code: num.toString().padStart(6, '0'), secondsLeft };
  },
};
