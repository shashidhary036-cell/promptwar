export type UserRole = 'guest' | 'student' | 'staff' | 'security' | 'admin';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'TRUST_RESTRICTED' | 'ALUMNI_GRACE' | 'DELETION_HOLD';
export type LanguageCode = 'en' | 'te';

export type ItemCategory =
  | 'Mobile Phone'
  | 'Laptop'
  | 'Earbuds'
  | 'Wallet'
  | 'College ID Card'
  | 'Watch'
  | 'Bag'
  | 'Books'
  | 'Keys'
  | 'Documents'
  | 'Jewellery'
  | 'Water Bottle'
  | 'Charger'
  | 'Sports Equipment'
  | 'Other';

export type ValueTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type CustodyStatus =
  | 'UNCONFIRMED_DROP'
  | 'WITH_FINDER'
  | 'IN_SECURITY_CUSTODY'
  | 'IN_TRANSIT_INTER_DESK'
  | 'RESTRICTED_VAULT'
  | 'CLAIM_UNDER_REVIEW'
  | 'UNDER_CONTESTED_REVIEW'
  | 'APPROVED_FOR_PICKUP'
  | 'EXTENDED_HOLD'
  | 'RELEASED'
  | 'DISPOSED_ARCHIVED';

export type LostReportStatus = 'ACTIVE' | 'MATCH_FOUND' | 'PARTIALLY_RECOVERED' | 'RECOVERED' | 'CLOSED';

export type ClaimStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'UNCERTAIN_ADMIN_REVIEW'
  | 'FAILED_ATTEMPT'
  | 'CONTESTED'
  | 'AWAITING_2ND_APPROVAL'
  | 'APPROVED_FOR_PICKUP'
  | 'EXTENDED_HOLD'
  | 'COMPLETED'
  | 'REJECTED'
  | 'REVOKED'
  | 'DISPUTED';

export interface UserProfile {
  id: string;
  name: string;
  rollNo: string;
  department: string;
  role: UserRole;
  status: UserStatus;
  campusEmail: string;
  altRecoveryEmail: string;
  altPhone: string;
  preferredLang: LanguageCode;
  trustScore: number;
  fraudStrikes: number;
  karmaPoints: number;
  activeRecoveries: number;
  joinedAt: string;
  registeredBelongings: RegisteredBelonging[];
}

export interface RegisteredBelonging {
  id: string;
  label: string;
  category: ItemCategory;
  qrTagCode: string;
  serialHint: string;
  color: string;
}

export interface CampusZone {
  id: string;
  officialName: string;
  aliases: string[];
  zoneType: 'ACADEMIC' | 'HOSTEL' | 'CANTEEN' | 'BUS' | 'SPORTS' | 'LIBRARY' | 'OFF_CAMPUS';
}

export interface CampusDesk {
  id: string;
  name: string;
  location: string;
  hours: string;
  is24x7: boolean;
  supportsHighValueSafe: boolean;
  currentItemsCount: number;
  capacity: number;
  onDutyGuard: string;
  lastShiftHandover: string;
}

export interface LostContainedItem {
  id: string;
  name: string;
  category: ItemCategory;
  status: 'MISSING' | 'RECOVERED';
}

export interface LostReport {
  id: string;
  trackingCode: string;
  ownerId: string;
  ownerName: string;
  title: string;
  category: ItemCategory;
  colorFamilies: string[];
  brand: string;
  zones: string[];
  locationUnknown: boolean;
  lostDateWindow: string;
  description: string;
  originalLanguage: LanguageCode;
  originalTranscript?: string;
  /** Encrypted / hidden from public browse board */
  sealedProofHints: string;
  containedItems?: LostContainedItem[];
  hasReferencePhoto: boolean;
  photoLabel?: string;
  altContactProvided: boolean;
  status: LostReportStatus;
  createdAt: string;
  snapshotLocked: boolean;
  urgency: 'NORMAL' | 'HIGH' | 'P0_URGENT';
}

export interface SealedFoundAttributes {
  exactDistinguishingMarks: string;
  innerContentsOrLockScreen: string;
  serialOrIdHint?: string;
  cashAmountRecorded?: string;
  verificationPrompts: string[];
}

export interface FoundItem {
  id: string;
  assetTagCode: string;
  finderId: string | null;
  finderLabel: string;
  finderTrustTier: 'SECURITY_DESK' | 'VERIFIED_STUDENT' | 'ANONYMOUS_GUEST';
  category: ItemCategory;
  colorFamily: string;
  valueTier: ValueTier;
  custodyStatus: CustodyStatus;
  custodyDeskId: string;
  custodyDeskName: string;
  shelfBinCode: string;
  foundZone: string;
  foundAt: string;
  conditionPill: 'Intact' | 'Minor Scratches' | 'Cracked / Damaged' | 'Wet / Perishable';
  sensitivityFlags: ('PII_REDACTED' | 'MEDICAL_P0' | 'HAZMAT' | 'CONTRABAND' | 'PERISHABLE')[];
  /** Publicly safe summary — ONLY shown on public browse board for LOW value items */
  publicCoarseSummary: string;
  publicBrowsable: boolean;
  /** Strictly NEVER exposed in public or claimant APIs */
  sealedAttributes: SealedFoundAttributes;
  originalLanguage: LanguageCode;
  originalTranscript?: string;
  canonicalEnglishSummary: string;
  imageQualityScore: number;
  exifStripped: boolean;
  piiRedacted: boolean;
  depositSlaDueAt?: string;
  retentionExpiresAt: string;
  aiStatus: 'ENRICHED' | 'PENDING_ENRICHMENT' | 'SQL_FALLBACK';
}

export interface MatchCandidate {
  id: string;
  rank?: number;
  lostReportId: string;
  foundItemId: string;
  lostTitle: string;
  foundCoarseLabel: string;
  category: ItemCategory;
  matchEngine: 'DETERMINISTIC_ID' | 'HYBRID_AI' | 'SQL_FALLBACK';
  compositeScore: number;
  priorityTier?: 'HIGH_PRIORITY' | 'POSSIBLE_MATCH' | 'LOW_PRIORITY';
  isFallback?: boolean;
  fallbackNotice?: string;
  advisoryDisclaimer?: string;
  canClaimDirectly?: boolean;
  scoreBreakdown: {
    visual: number;
    crossLingualText: number;
    categoryColor: number;
    campusProximity: number;
    timePlausibility: number;
    imageSimilarity?: number | null;
    descriptionSimilarity?: number;
    categoryAndAttributes?: number;
    locationProximity?: number;
    timeProximity?: number;
  };
  ambiguityWarning: boolean;
  ambiguityNote?: string;
  crossLingualMatched?: boolean;
  status: 'NEW' | 'VERIFICATION_STARTED' | 'DISMISSED' | 'CONVERTED_TO_CLAIM';
  interestConfirmed?: boolean;
  createdAt: string;
  /** Safe high-level explanation that never leaks sealed attributes */
  safeMatchReasons: string[];
  custodyDeskName: string;
  valueTier: ValueTier;
}

export interface ClaimRecord {
  id: string;
  claimCode: string;
  matchId: string;
  lostReportId: string;
  foundItemId: string;
  assetTagCode: string;
  itemLabel: string;
  category: ItemCategory;
  valueTier: ValueTier;
  claimantId: string;
  claimantName: string;
  claimantRollNo: string;
  status: ClaimStatus;
  verificationResult?: 'PENDING' | 'ALL_CORRECT' | 'PARTIAL_UNCERTAIN' | 'ALL_INCORRECT';
  cooldownUntil?: string;
  attemptCount: number;
  maxAttempts: number;
  fraudRiskScore: number;
  blindAnswers: { question: string; answer: string }[];
  aiEvidenceSummary: string;
  aiContradictions: string[];
  requiresFourEyes: boolean;
  stage1ApprovedBy?: string;
  stage2ApprovedBy?: string;
  deskName: string;
  deskLocation: string;
  shelfBinCode: string;
  requiredPhysicalChecks: string[];
  authorizedProxy?: { name: string; rollNo: string; otpCode: string };
  extendedHoldUntil?: string;
  createdAt: string;
  updatedAt: string;
  timeline: { step: string; timestamp: string; detail: string; done: boolean }[];
}

export interface NotificationItem {
  id: string;
  priority: 'P0' | 'P1' | 'INFO';
  category: 'MATCH' | 'VERIFICATION' | 'CUSTODY' | 'SAFETY' | 'SYSTEM';
  title: string;
  message: string;
  channelsSent: ('IN_APP' | 'CAMPUS_EMAIL' | 'ALT_SMS')[];
  timestamp: string;
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

export interface FraudReport {
  id: string;
  caseCode: string;
  type: 'EXTORTION_UPI' | 'FISHING_RING' | 'SLA_REFUSAL' | 'FAKE_CLAIM_ATTEMPT' | 'NSFW_SPAM' | 'MISTAKEN_HANDOVER';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  reportedUser: string;
  reportedRollNo: string;
  relatedItemCode: string;
  summary: string;
  evidenceSnippet: string;
  detectedBy: 'AI_CHAT_GUARD' | 'VELOCITY_RULE' | 'USER_REPORT' | 'SECURITY_AUDIT';
  status: 'OPEN' | 'ESCALATED_CSO' | 'RESOLVED';
  createdAt: string;
}

export interface DraftReport {
  id: string;
  type: 'LOST' | 'FOUND';
  title: string;
  category: ItemCategory;
  updatedAt: string;
  step: number;
  formData: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  hashSnippet: string;
}
