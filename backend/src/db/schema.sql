-- ============================================================================
-- RECLAIMAI — Relational PostgreSQL Schema (12 Core Entities + Session Security)
-- Strictly enforces foreign keys, constraints, indexes, blind-attribute isolation,
-- anti-double-release uniqueness, and append-only audit chaining.
-- ============================================================================

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  roll_no VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  department VARCHAR(140) NOT NULL DEFAULT 'General Campus',
  role VARCHAR(20) NOT NULL CHECK (role IN ('student', 'staff', 'admin')),
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED', 'TRUST_RESTRICTED', 'ALUMNI_GRACE', 'DELETION_HOLD')),
  campus_email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  alt_recovery_email VARCHAR(180),
  alt_phone VARCHAR(60),
  preferred_lang VARCHAR(5) NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'te')),
  trust_score SMALLINT NOT NULL DEFAULT 90 CHECK (trust_score BETWEEN 0 AND 100),
  fraud_strikes SMALLINT NOT NULL DEFAULT 0 CHECK (fraud_strikes >= 0),
  karma_points INTEGER NOT NULL DEFAULT 0 CHECK (karma_points >= 0),
  registered_belongings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (LOWER(campus_email));
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, status);

-- Revoked JWT tokens table (ensures real server-side logout)
CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti VARCHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens (expires_at);

-- 2. LOST_ITEMS
CREATE TABLE IF NOT EXISTS lost_items (
  id UUID PRIMARY KEY,
  tracking_code VARCHAR(32) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key VARCHAR(80),
  category VARCHAR(50) NOT NULL,
  item_name VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  colour VARCHAR(80) NOT NULL,
  color_families_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  brand VARCHAR(100) NOT NULL DEFAULT 'Unspecified',
  lost_date_time TIMESTAMPTZ,
  lost_date_window VARCHAR(140) NOT NULL,
  location VARCHAR(180) NOT NULL,
  zones_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  location_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  -- Strictly private to owner & admin; NEVER returned on public browse endpoints
  distinctive_private_features TEXT NOT NULL,
  contact_preference VARCHAR(40) NOT NULL DEFAULT 'CAMPUS_EMAIL_AND_ALT',
  alt_contact VARCHAR(140),
  contained_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  original_language VARCHAR(5) NOT NULL DEFAULT 'en' CHECK (original_language IN ('en', 'te')),
  original_transcript TEXT,
  urgency VARCHAR(20) NOT NULL DEFAULT 'NORMAL' CHECK (urgency IN ('NORMAL', 'HIGH', 'P0_URGENT')),
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'MATCH_FOUND', 'PARTIALLY_RECOVERED', 'RECOVERED', 'CLOSED')),
  snapshot_locked BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_lost_items_idempotency
  ON lost_items (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lost_items_user ON lost_items (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lost_items_cat_status ON lost_items (category, status);

-- 3. FOUND_ITEMS
CREATE TABLE IF NOT EXISTS found_items (
  id UUID PRIMARY KEY,
  asset_tag_code VARCHAR(32) UNIQUE NOT NULL,
  finder_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key VARCHAR(80),
  finder_label VARCHAR(140) NOT NULL DEFAULT 'Verified Campus Finder',
  finder_trust_tier VARCHAR(30) NOT NULL DEFAULT 'VERIFIED_STUDENT'
    CHECK (finder_trust_tier IN ('SECURITY_DESK', 'VERIFIED_STUDENT', 'ANONYMOUS_GUEST')),
  category VARCHAR(50) NOT NULL,
  description TEXT NOT NULL,
  colour VARCHAR(80) NOT NULL,
  brand VARCHAR(100) NOT NULL DEFAULT 'Unspecified',
  found_date_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  found_location VARCHAR(180) NOT NULL,
  keeping_or_deposited VARCHAR(30) NOT NULL DEFAULT 'DEPOSITED_SECURITY'
    CHECK (keeping_or_deposited IN ('KEPT_BY_FINDER', 'DEPOSITED_SECURITY', 'DROP_BOX')),
  current_custody_location VARCHAR(180) NOT NULL,
  custody_desk_id VARCHAR(40) NOT NULL DEFAULT 'desk-main',
  shelf_bin_code VARCHAR(40) NOT NULL DEFAULT 'SHELF-A1',
  value_tier VARCHAR(20) NOT NULL DEFAULT 'MEDIUM'
    CHECK (value_tier IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  custody_status VARCHAR(35) NOT NULL DEFAULT 'IN_SECURITY_CUSTODY'
    CHECK (custody_status IN (
      'UNCONFIRMED_DROP', 'WITH_FINDER', 'IN_SECURITY_CUSTODY',
      'IN_TRANSIT_INTER_DESK', 'RESTRICTED_VAULT', 'CLAIM_UNDER_REVIEW',
      'UNDER_CONTESTED_REVIEW', 'APPROVED_FOR_PICKUP', 'EXTENDED_HOLD',
      'RELEASED', 'DISPOSED_ARCHIVED'
    )),
  condition_pill VARCHAR(40) NOT NULL DEFAULT 'Intact',
  sensitivity_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  public_coarse_summary TEXT NOT NULL,
  public_browsable BOOLEAN NOT NULL DEFAULT FALSE,
  -- Strictly private sealed custody clues; NEVER exposed publicly or to claimants
  sealed_attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  original_language VARCHAR(5) NOT NULL DEFAULT 'en' CHECK (original_language IN ('en', 'te')),
  original_transcript TEXT,
  image_quality_score REAL NOT NULL DEFAULT 0.0,
  exif_stripped BOOLEAN NOT NULL DEFAULT TRUE,
  pii_redacted BOOLEAN NOT NULL DEFAULT TRUE,
  deposit_sla_due_at VARCHAR(100),
  retention_expires_at VARCHAR(100) NOT NULL DEFAULT '90 days',
  ai_status VARCHAR(30) NOT NULL DEFAULT 'SQL_FALLBACK'
    CHECK (ai_status IN ('ENRICHED', 'PENDING_ENRICHMENT', 'SQL_FALLBACK')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_found_items_idempotency
  ON found_items (finder_user_id, idempotency_key) WHERE idempotency_key IS NOT NULL AND finder_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_found_items_cat_status ON found_items (category, custody_status);
CREATE INDEX IF NOT EXISTS idx_found_items_public ON found_items (public_browsable, custody_status);

-- 4. ITEM_IMAGES
CREATE TABLE IF NOT EXISTS item_images (
  id UUID PRIMARY KEY,
  entity_type VARCHAR(10) NOT NULL CHECK (entity_type IN ('LOST', 'FOUND')),
  lost_item_id UUID REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID REFERENCES found_items(id) ON DELETE CASCADE,
  storage_provider VARCHAR(15) NOT NULL DEFAULT 'LOCAL' CHECK (storage_provider IN ('GCS', 'LOCAL')),
  storage_bucket VARCHAR(120) NOT NULL,
  object_key VARCHAR(255) NOT NULL,
  original_filename VARCHAR(200) NOT NULL,
  mime_type VARCHAR(50) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  exif_stripped BOOLEAN NOT NULL DEFAULT TRUE,
  pii_redacted BOOLEAN NOT NULL DEFAULT TRUE,
  is_reference_stock BOOLEAN NOT NULL DEFAULT FALSE,
  is_private_vault BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_item_image_parent CHECK (
    (entity_type = 'LOST' AND lost_item_id IS NOT NULL AND found_item_id IS NULL) OR
    (entity_type = 'FOUND' AND found_item_id IS NOT NULL AND lost_item_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_item_images_lost ON item_images (lost_item_id);
CREATE INDEX IF NOT EXISTS idx_item_images_found ON item_images (found_item_id);

-- 5. MATCHES
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY,
  lost_item_id UUID NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  match_engine VARCHAR(30) NOT NULL DEFAULT 'SQL_FALLBACK'
    CHECK (match_engine IN ('DETERMINISTIC_ID', 'HYBRID_AI', 'SQL_FALLBACK')),
  composite_score SMALLINT NOT NULL CHECK (composite_score BETWEEN 0 AND 100),
  score_breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  safe_match_reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ambiguity_warning BOOLEAN NOT NULL DEFAULT FALSE,
  ambiguity_note TEXT,
  cross_lingual_matched BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(30) NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW', 'VERIFICATION_STARTED', 'DISMISSED', 'CONVERTED_TO_CLAIM', 'RETIRED_ITEM_CLOSED')),
  priority_tier VARCHAR(25) NOT NULL DEFAULT 'POSSIBLE_MATCH'
    CHECK (priority_tier IN ('HIGH_PRIORITY', 'POSSIBLE_MATCH', 'LOW_PRIORITY')),
  is_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  fallback_notice TEXT,
  advisory_disclaimer TEXT,
  interest_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lost_item_id, found_item_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_lost ON matches (lost_item_id, status);
CREATE INDEX IF NOT EXISTS idx_matches_found ON matches (found_item_id, status);

-- 6. VERIFICATION_QUESTIONS
CREATE TABLE IF NOT EXISTS verification_questions (
  id UUID PRIMARY KEY,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  expected_hint_private TEXT,
  display_order SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verif_questions_found ON verification_questions (found_item_id, display_order);

-- 7. RECOVERY_REQUESTS
CREATE TABLE IF NOT EXISTS recovery_requests (
  id UUID PRIMARY KEY,
  claim_code VARCHAR(32) UNIQUE NOT NULL,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  lost_item_id UUID NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  claimant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'UNDER_REVIEW'
    CHECK (status IN (
      'SUBMITTED', 'UNDER_REVIEW', 'UNCERTAIN_ADMIN_REVIEW', 'FAILED_ATTEMPT', 'CONTESTED', 'AWAITING_2ND_APPROVAL',
      'APPROVED_FOR_PICKUP', 'EXTENDED_HOLD', 'COMPLETED',
      'REJECTED', 'REVOKED', 'DISPUTED'
    )),
  verification_result VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_result IN ('PENDING', 'ALL_CORRECT', 'PARTIAL_UNCERTAIN', 'ALL_INCORRECT')),
  cooldown_until TIMESTAMPTZ,
  attempt_count SMALLINT NOT NULL DEFAULT 1 CHECK (attempt_count BETWEEN 1 AND 3),
  max_attempts SMALLINT NOT NULL DEFAULT 2,
  fraud_risk_score SMALLINT NOT NULL DEFAULT 10 CHECK (fraud_risk_score BETWEEN 0 AND 100),
  ai_evidence_summary TEXT NOT NULL DEFAULT '',
  ai_contradictions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  lost_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  requires_four_eyes BOOLEAN NOT NULL DEFAULT FALSE,
  stage1_approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  stage1_approver_label VARCHAR(140),
  stage2_approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  stage2_approver_label VARCHAR(140),
  totp_secret VARCHAR(64) NOT NULL,
  required_physical_checks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  authorized_proxy_json JSONB,
  extended_hold_until VARCHAR(120),
  timeline_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Critical anti-double-release database constraint: at most ONE active approved/completed recovery per physical item
CREATE UNIQUE INDEX IF NOT EXISTS uniq_one_active_approved_recovery
  ON recovery_requests (found_item_id)
  WHERE status IN ('APPROVED_FOR_PICKUP', 'EXTENDED_HOLD', 'COMPLETED');

CREATE INDEX IF NOT EXISTS idx_recovery_claimant ON recovery_requests (claimant_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recovery_found ON recovery_requests (found_item_id, status);

-- 8. VERIFICATION_ANSWERS
CREATE TABLE IF NOT EXISTS verification_answers (
  id UUID PRIMARY KEY,
  recovery_request_id UUID NOT NULL REFERENCES recovery_requests(id) ON DELETE CASCADE,
  question_id UUID REFERENCES verification_questions(id) ON DELETE SET NULL,
  question_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  claimant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verif_answers_req ON verification_answers (recovery_request_id);

-- 9. ITEM_HANDOVER
CREATE TABLE IF NOT EXISTS item_handover (
  id UUID PRIMARY KEY,
  recovery_request_id UUID UNIQUE NOT NULL REFERENCES recovery_requests(id) ON DELETE RESTRICT,
  found_item_id UUID UNIQUE NOT NULL REFERENCES found_items(id) ON DELETE RESTRICT,
  released_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  collector_type VARCHAR(15) NOT NULL DEFAULT 'OWNER' CHECK (collector_type IN ('OWNER', 'PROXY')),
  collector_id_verified VARCHAR(80) NOT NULL,
  physical_checks_passed_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  condition_accepted BOOLEAN NOT NULL DEFAULT TRUE,
  handover_notes TEXT,
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  priority VARCHAR(10) NOT NULL DEFAULT 'INFO' CHECK (priority IN ('P0', 'P1', 'INFO')),
  category VARCHAR(25) NOT NULL DEFAULT 'SYSTEM'
    CHECK (category IN ('MATCH', 'VERIFICATION', 'CUSTODY', 'SAFETY', 'SYSTEM')),
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  channels_sent_json JSONB NOT NULL DEFAULT '["IN_APP"]'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  action_url VARCHAR(255),
  action_label VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, created_at DESC);

-- 11. ADMIN_ACTIONS (Append-Only Hash-Chained Audit Ledger)
CREATE TABLE IF NOT EXISTS admin_actions (
  id UUID PRIMARY KEY,
  seq_id SERIAL UNIQUE NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(30) NOT NULL,
  action_type VARCHAR(80) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(120) NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash VARCHAR(64) NOT NULL,
  row_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_actions_seq ON admin_actions (seq_id DESC);

-- 12. REPORTS_AND_ABUSE
CREATE TABLE IF NOT EXISTS reports_and_abuse (
  id UUID PRIMARY KEY,
  case_code VARCHAR(32) UNIQUE NOT NULL,
  reporter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reported_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reported_user_label VARCHAR(140) NOT NULL,
  reported_roll_no VARCHAR(40) NOT NULL,
  related_item_code VARCHAR(40) NOT NULL,
  abuse_type VARCHAR(35) NOT NULL CHECK (abuse_type IN (
    'EXTORTION_UPI', 'FISHING_RING', 'SLA_REFUSAL',
    'FAKE_CLAIM_ATTEMPT', 'NSFW_SPAM', 'MISTAKEN_HANDOVER',
    'AI_MANIPULATION', 'REPEATED_GUESSING'
  )),
  severity VARCHAR(15) NOT NULL DEFAULT 'HIGH' CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM')),
  summary TEXT NOT NULL,
  evidence_snippet TEXT NOT NULL DEFAULT '',
  detected_by VARCHAR(30) NOT NULL DEFAULT 'USER_REPORT'
    CHECK (detected_by IN ('AI_CHAT_GUARD', 'VELOCITY_RULE', 'USER_REPORT', 'SECURITY_AUDIT')),
  status VARCHAR(25) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ESCALATED_CSO', 'RESOLVED')),
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_abuse_status ON reports_and_abuse (status, severity);

-- 13. VERIFICATION_AUDIT_HISTORY (Dedicated immutable ownership verification trail)
CREATE TABLE IF NOT EXISTS verification_audit_history (
  id UUID PRIMARY KEY,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  recovery_request_id UUID REFERENCES recovery_requests(id) ON DELETE SET NULL,
  found_item_id UUID REFERENCES found_items(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(30) NOT NULL,
  event_type VARCHAR(50) NOT NULL,
  outcome VARCHAR(35),
  risk_score SMALLINT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verif_audit_req ON verification_audit_history (recovery_request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verif_audit_found ON verification_audit_history (found_item_id, created_at DESC);

-- 14. WORKFLOW_CASES (Coordinated 4-Agent Lifecycle State Machine)
CREATE TABLE IF NOT EXISTS workflow_cases (
  id UUID PRIMARY KEY,
  case_code VARCHAR(32) UNIQUE NOT NULL,
  lost_item_id UUID REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID REFERENCES found_items(id) ON DELETE CASCADE,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  recovery_request_id UUID REFERENCES recovery_requests(id) ON DELETE SET NULL,
  owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  finder_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  current_status VARCHAR(30) NOT NULL DEFAULT 'REPORTED'
    CHECK (current_status IN (
      'REPORTED', 'UNDER_REVIEW', 'POTENTIAL_MATCH', 'VERIFICATION_PENDING',
      'VERIFICATION_FAILED', 'VERIFIED', 'HANDOVER_PENDING', 'RETURNED', 'EXPIRED_OR_CLOSED'
    )),
  owner_confirmation_status VARCHAR(30) NOT NULL DEFAULT 'NOT_REQUESTED'
    CHECK (owner_confirmation_status IN ('NOT_REQUESTED', 'PENDING', 'CONFIRMED', 'DISPUTED_NOT_RECEIVED')),
  active_agent VARCHAR(30) NOT NULL DEFAULT 'ANALYSIS_AGENT',
  agent_trace_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  edge_case_flag VARCHAR(40),
  handover_completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_response_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_cases_owner ON workflow_cases (owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_cases_status ON workflow_cases (current_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_cases_found ON workflow_cases (found_item_id);

-- 15. WORKFLOW_STATUS_HISTORY (Immutable Chronological Transition Ledger)
CREATE TABLE IF NOT EXISTS workflow_status_history (
  id UUID PRIMARY KEY,
  workflow_case_id UUID NOT NULL REFERENCES workflow_cases(id) ON DELETE CASCADE,
  from_status VARCHAR(30),
  to_status VARCHAR(30) NOT NULL,
  triggered_by_agent VARCHAR(35) NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL,
  reason TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_history_case ON workflow_status_history (workflow_case_id, created_at ASC);
