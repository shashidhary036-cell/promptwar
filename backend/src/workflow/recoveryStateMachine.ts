/**
 * STRICT 9-STATE RECOVERY FINITE STATE MACHINE
 *
 * Canonical Recovery Statuses (Prompt 6):
 *  1. REPORTED
 *  2. UNDER_REVIEW
 *  3. POTENTIAL_MATCH
 *  4. VERIFICATION_PENDING
 *  5. VERIFICATION_FAILED
 *  6. VERIFIED
 *  7. HANDOVER_PENDING
 *  8. RETURNED
 *  9. EXPIRED_OR_CLOSED
 *
 * Invalid transitions (such as jumping from REPORTED or VERIFICATION_PENDING
 * straight to RETURNED before verification & handover) are strictly blocked!
 */

export const CANONICAL_RECOVERY_STATUSES = [
  'REPORTED',
  'UNDER_REVIEW',
  'POTENTIAL_MATCH',
  'VERIFICATION_PENDING',
  'VERIFICATION_FAILED',
  'VERIFIED',
  'HANDOVER_PENDING',
  'RETURNED',
  'EXPIRED_OR_CLOSED',
] as const;

export type CanonicalRecoveryStatus = (typeof CANONICAL_RECOVERY_STATUSES)[number];

export const ALLOWED_TRANSITIONS: Record<CanonicalRecoveryStatus, CanonicalRecoveryStatus[]> = {
  REPORTED: ['UNDER_REVIEW', 'POTENTIAL_MATCH', 'EXPIRED_OR_CLOSED'],
  UNDER_REVIEW: ['POTENTIAL_MATCH', 'VERIFICATION_PENDING', 'VERIFIED', 'VERIFICATION_FAILED', 'EXPIRED_OR_CLOSED'],
  POTENTIAL_MATCH: ['VERIFICATION_PENDING', 'UNDER_REVIEW', 'EXPIRED_OR_CLOSED'],
  VERIFICATION_PENDING: ['VERIFIED', 'UNDER_REVIEW', 'VERIFICATION_FAILED', 'EXPIRED_OR_CLOSED'],
  VERIFICATION_FAILED: ['VERIFICATION_PENDING', 'UNDER_REVIEW', 'EXPIRED_OR_CLOSED'],
  VERIFIED: ['HANDOVER_PENDING', 'UNDER_REVIEW', 'EXPIRED_OR_CLOSED'],
  HANDOVER_PENDING: ['RETURNED', 'VERIFIED', 'UNDER_REVIEW', 'EXPIRED_OR_CLOSED'],
  RETURNED: ['UNDER_REVIEW'], // Emergency post-release dispute/recall only
  EXPIRED_OR_CLOSED: ['UNDER_REVIEW'], // Explicit admin reopen only
};

export class InvalidStatusTransitionError extends Error {
  statusCode = 409;
  fromStatus: CanonicalRecoveryStatus;
  toStatus: CanonicalRecoveryStatus;

  constructor(fromStatus: CanonicalRecoveryStatus, toStatus: CanonicalRecoveryStatus, detail?: string) {
    super(
      detail ||
        `Invalid recovery status transition: cannot move directly from ${fromStatus} to ${toStatus}.`
    );
    this.name = 'InvalidStatusTransitionError';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

export function assertValidStatusTransition(params: {
  from: CanonicalRecoveryStatus;
  to: CanonicalRecoveryStatus;
  hasVerifiedHandover?: boolean;
  explicitAdminOverride?: boolean;
}): void {
  if (params.from === params.to) return;

  const allowed = ALLOWED_TRANSITIONS[params.from] ?? [];
  if (!allowed.includes(params.to)) {
    throw new InvalidStatusTransitionError(
      params.from,
      params.to,
      `Blocked invalid transition ${params.from} -> ${params.to}. Allowed next states: ${allowed.join(', ')}.`
    );
  }

  // Hard business rule: An item MUST NOT become RETURNED before verification AND handover
  // have been completed (or explicitly approved through an audited admin process).
  if (params.to === 'RETURNED' && !params.hasVerifiedHandover && !params.explicitAdminOverride) {
    throw new InvalidStatusTransitionError(
      params.from,
      params.to,
      'Item cannot transition to RETURNED until verification and physical handover are completed (or explicitly approved via audited Admin override).'
    );
  }
}
