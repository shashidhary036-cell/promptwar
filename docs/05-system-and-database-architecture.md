# RECLAIMAI — System Architecture & Database Requirements (Deliverables 7 & 8)

---

## 1. System Architecture (Deliverable 7)

### 1.1 Architectural Philosophy & Critical Critique
> **Critical Reality Check — Rejecting Premature Microservices:**
> A 10,000-student college generates roughly **50–150 reports/day** normally and **500–1,000 reports/day** during fest/exam surges (~5–15 requests/sec peak). Building 12 Kubernetes microservices with Kafka, Neo4j, and Pinecone would burn engineering budget, multiply failure modes, and become unmaintainable by a college IT team.
>
> **Recommended Architecture:** A **Modular Monolith** (TypeScript/Node.js or Python/FastAPI) backed by **PostgreSQL 16 + `pgvector` + `pg_trgm`**, **Redis** (rate limits, rotating TOTP/QR nonces, durable job queue), **S3-compatible Object Storage** (two isolated buckets: `quarantine-ingest` and `encrypted-vault/clean-media`), and a **Dedicated Async AI & Media Worker** decoupled via the **Transactional Outbox Pattern**.
> This architecture scales effortlessly to 100,000+ users, keeps operational cost under ₹15,000–₹35,000/month (~$180–$400/mo), and survives total AI outages with zero downtime.

### 1.2 High-Level System Architecture Diagram

```mermaid
flowchart LR
    subgraph Clients["Client Layer (Mobile-First & Desk-Optimized)"]
        PWA["Student/Staff PWA (English + Telugu, IndexedDB Offline Queue)"]
        GuestWeb["Zero-Signup Guest QR Web Form"]
        DeskUI["Security & Sub-Desk Tablet/PC UI (QR Scanner + Bulk Mode)"]
        AdminUI["Admin Triage & CSO Audit Console"]
    end

    subgraph Edge["Edge & Security Gateway"]
        WAF["WAF + Rate Limiter + Turnstile CAPTCHA + TLS 1.3"]
        Auth["Auth Module (Campus OIDC/SAML SSO + SMS OTP + Step-Up Auth)"]
    end

    subgraph Core["RECLAIMAI Modular Monolith API (Stateless Replicas)"]
        IntakeMod["Intake & Custody Module (UUIDv7 Idempotency)"]
        MatchMod["Hybrid Match Orchestrator (SQL Fallback + Vector)"]
        ClaimMod["Blind Claim & Adjudication Engine (Optimistic Locks)"]
        HandoverMod["Atomic Handover & Rotating TOTP QR Engine"]
        NotifyMod["Multi-Channel Notification Router (Email/SMS/Push/Alternate)"]
        AuditMod["Append-Only Hash-Chained Audit Service"]
    end

    subgraph Data["Data & Storage Layer"]
        PG[("PostgreSQL 16 + pgvector + pg_trgm (Primary + Read Replica)")]
        Redis[("Redis (Queues, Rate Limits, QR Nonces, Sessions)")]
        S3Q[("Bucket 1: quarantine-ingest (Private, 24h TTL)")]
        S3Clean[("Bucket 2: clean-redacted-media (Presigned URLs Only)")]
        S3Vault[("Bucket 3: restricted-pii-vault (KMS Encrypted, 7d Post-Release Purge)")]
    end

    subgraph Async["Async Workers (Decoupled via Transactional Outbox)"]
        MediaW["Media Sanitizer (EXIF Strip + Compress + pHash)"]
        AIW["AI Enrichment Worker (PII Redact + Telugu STT + Vision + Embeddings)"]
        CronW["Lifecycle & SLA Worker (Deposit SLA, Ghost Cleanup, ERP Sync, Hash Audit)"]
    end

    subgraph Ext["External Services (Circuit-Broken)"]
        ERP["Campus ERP / LDAP Directory"]
        AIExt["Multimodal LLM / STT APIs (Zero-Data-Retention DPA)"]
        Comms["SMS / WhatsApp / SMTP / WebPush Gateways"]
    end

    Clients --> WAF --> Auth --> Core
    Core --> PG
    Core --> Redis
    IntakeMod -->|"Direct Presigned Upload"| S3Q
    PG -->|"Outbox Polling / LISTEN"| MediaW
    MediaW --> S3Q
    MediaW --> AIW
    AIW -->|"Fail-Closed Redaction"| S3Clean
    AIW -->|"Unredacted PII Only"| S3Vault
    AIW -->|"Circuit Breaker"| AIExt
    AIW -->|"Write Embeddings & Triggers"| PG
    CronW --> ERP
    NotifyMod --> Comms
```

### 1.3 Key Architectural Guarantees
1. **Strict Synchronous vs. Asynchronous Split:** User intake (`POST /api/v1/reports`) ONLY writes core metadata, stores an Outbox event, and returns `201 Created` in `< 500ms`. Heavy image sanitization, PII blurring, Telugu STT, embeddings, and candidate matching run asynchronously—so slow AI calls or API outages (`INC-34`) NEVER degrade API responsiveness.
2. **Fail-Closed Media Pipeline:** Clients upload raw images directly via short-lived presigned URLs to `quarantine-ingest` (completely inaccessible to web clients). Only after `MediaW` strips EXIF and `AIW` completes NSFW + PII redaction does a clean image copy move to `clean-redacted-media`. If `AIW` is down, media remains quarantined (never leaked!).
3. **Zero-Leak API Serialization Boundary:** All API responses pass through strict schema DTO serializers (`PublicItemDTO`, `ClaimantMatchDTO`, `AdminAdjudicationDTO`). `sealed_attributes` are encrypted at the application layer (envelope encryption via KMS) and only decrypted inside `AdminAdjudicationService` and `AIQuestionService` with mandatory audit logging.
4. **Database-Enforced Atomicity:** Handover (`POST /api/v1/handovers/commit`) executes inside a single PostgreSQL `SERIALIZABLE` / `SELECT ... FOR UPDATE` transaction that validates the rotating TOTP QR, checks `found_item.version`, updates `found_items.status = 'RELEASED'`, updates `claims.status = 'COMPLETED'`, writes the hash-chained `custody_audit_logs` row, and enqueues the release SMS in `outbox_events`.

---

## 2. Database Requirements & Schema Design (Deliverable 8)

### 2.1 Database Engine & Extension Selection
* **Primary Store:** **PostgreSQL 16** — Chosen for ACID transactions, row-level locking, JSONB flexibility for varied item attributes, partial unique indexes (for double-claim prevention), Row-Level Security (RLS) enforcement, and built-in vector/text search extensions:
  * `pgvector` (`HNSW` index): Stores 768/1024-dim multilingual text embeddings and 512/768-dim visual embeddings right alongside relational metadata—eliminating cross-database sync drift between a separate vector DB and SQL!
  * `pg_trgm` + `tsvector`: Powers instant typo-tolerant fallback matching (`INC-34`) and campus-slang autocomplete (`PROB-33`).
  * `pgcrypto`: Supports deterministic salted hashing (e.g., for Roll No / IMEI last-4 blind comparison) and hash-chain verification.

### 2.2 Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ LOST_REPORTS : "submits"
    USERS ||--o{ FOUND_ITEMS : "reports_finding"
    USERS ||--o{ CLAIMS : "initiates"
    CAMPUS_ZONES ||--o{ FOUND_ITEMS : "found_in"
    CAMPUS_DESKS ||--o{ FOUND_ITEMS : "held_at"
    CAMPUS_DESKS ||--o{ CUSTODY_TRANSFERS : "transfers"

    LOST_REPORTS ||--o{ LOST_CONTAINED_ITEMS : "contains_sub_items"
    LOST_REPORTS ||--o{ MATCH_CANDIDATES : "matched_with"
    FOUND_ITEMS ||--o{ MATCH_CANDIDATES : "matched_with"
    FOUND_ITEMS ||--o{ ITEM_MEDIA : "has_photos_audio"
    FOUND_ITEMS ||--o{ CLAIMS : "claimed_by"
    FOUND_ITEMS ||--o{ CUSTODY_TRANSFERS : "tracks_hops"

    CLAIMS ||--o{ CLAIM_VERIFICATIONS : "answers_challenges"
    CLAIMS ||--o{ ADMIN_DECISIONS : "adjudicated_by"
    CLAIMS ||--o| PICKUP_TOKENS : "issues_qr"
    CLAIMS ||--o| HANDOVER_RECEIPTS : "finalizes"

    FOUND_ITEMS ||--o{ CUSTODY_AUDIT_LOGS : "immutable_chain"
```

### 2.3 Core Table Definitions & Critical Constraints

| Table | Key Columns & Types | Critical Indexes, Security & Integrity Constraints |
| :--- | :--- | :--- |
| **`users`** | `id (UUID PK)`, `campus_roll_no (TEXT UNIQUE)`, `role (ENUM)`, `status (ACTIVE/SUSPENDED/ALUMNI_GRACE/DELETION_HOLD)`, `preferred_lang (en/te)`, `campus_email`, `alt_recovery_email`, `alt_phone_encrypted`, `trust_score (SMALLINT)`, `fraud_strikes (SMALLINT)`, `deleted_at` | `UNIQUE(campus_roll_no)` where not null; PII columns encrypted at rest; ERP nightly sync updates `status` safely without deleting rows. |
| **`campus_zones`** | `id (UUID PK)`, `official_name`, `zone_type (ACADEMIC/HOSTEL/CANTEEN/BUS/OFF_CAMPUS)`, `aliases (TEXT[])`, `geo_centroid (POINT)`, `adjacent_zone_ids (UUID[])` | GIN index on `aliases` + `pg_trgm` for slang lookup (`"Maggi Point"`, `"New CSE"`, Telugu names). |
| **`campus_desks`** | `id (UUID PK)`, `desk_name`, `zone_id (FK)`, `open_hours_json`, `is_24x7 (BOOL)`, `supports_high_value_safe (BOOL)` | Tracks Main Gate, Library, Hostels, Sports, Transport desks (`PROB-01`). |
| **`found_items`** | `id (UUID PK)`, `asset_tag_code (TEXT UNIQUE)`, `idempotency_key (UUID)`, `finder_user_id (UUID NULL)`, `finder_trust_tier (ENUM)`, `custody_status (ENUM)`, `custody_desk_id (FK)`, `shelf_bin_code (TEXT)`, `value_tier (LOW/MEDIUM/HIGH/CRITICAL)`, `sensitivity_flags (PII/MEDICAL/HAZMAT/CONTRABAND/PERISHABLE)`, `category`, `color_family`, `public_summary_json` *(NULL for Med/High/Critical!)*, **`sealed_attributes_enc (BYTEA)`**, `canonical_en_text`, `original_text`, `detected_lang`, `text_embedding (vector(1024))`, `image_embedding (vector(768))`, `found_zone_id (FK)`, `found_time_est (TIMESTAMPTZ)`, `condition_pill`, `ai_status (ENUM)`, `deposit_sla_due_at`, `retention_expires_at`, `merged_into_id (UUID NULL)`, **`version (INT NOT NULL DEFAULT 1)`** | `UNIQUE(finder_user_id, idempotency_key)`; HNSW vector indexes on `text_embedding` and `image_embedding` (filtered `WHERE custody_status IN ('IN_SECURITY_CUSTODY','WITH_FINDER') AND merged_into_id IS NULL`); GIN `tsvector` + `pg_trgm` on `canonical_en_text`. `version` enforces optimistic locking. |
| **`lost_reports`** | `id (UUID PK)`, `owner_user_id (FK)`, `idempotency_key (UUID)`, `status (ACTIVE/PARTIALLY_RECOVERED/RECOVERED/CLOSED)`, `category`, `color_families (TEXT[])`, `zone_ids (UUID[])`, `location_unknown (BOOL)`, `lost_time_start`, `lost_time_end`, `description_original`, `canonical_en_text`, `sealed_proof_hints_enc (BYTEA)`, `alt_contact_ref`, `text_embedding (vector(1024))`, `image_embedding (vector(768))`, `snapshot_locked_at (TIMESTAMPTZ)`, `revisions_json (JSONB)` | `snapshot_locked_at` freezes original user claims once matched (`Case 8` anti-retroactive editing). |
| **`lost_contained_items`** | `id (UUID PK)`, `parent_lost_report_id (FK)`, `sub_category`, `description`, `status (MISSING/RECOVERED)`, `text_embedding (vector(1024))` | Supports `1-to-Many` partial bag recovery (`PROB-24`). |
| **`item_media`** | `id (UUID PK)`, `entity_type`, `entity_id`, `storage_bucket (QUARANTINE/CLEAN/VAULT)`, `object_key`, `media_type (LIVE/GALLERY/STOCK_REF/AUDIO)`, `exif_stripped (BOOL)`, `pii_redacted (BOOL)`, `nsfw_status`, `quality_score (REAL)`, `phash (BIGINT)`, `purge_after (TIMESTAMPTZ)` | `phash` index detects duplicate uploads & stock images (`PROB-23`, `PROB-26`). `purge_after` drives automated DPDP cleanup. |
| **`match_candidates`** | `id (UUID PK)`, `lost_report_id (FK)`, `lost_sub_item_id (UUID NULL)`, `found_item_id (FK)`, `match_engine (DETERMINISTIC/HYBRID_AI/SQL_FALLBACK)`, `composite_score (REAL)`, `score_breakdown_json (JSONB)`, `ambiguity_warning (BOOL)`, `status (PENDING/NOTIFIED/DISMISSED/CONVERTED_TO_CLAIM)` | `UNIQUE(lost_report_id, COALESCE(lost_sub_item_id, zero_uuid), found_item_id)`. Stores full explainability breakdown for Admin UI. |
| **`claims`** | `id (UUID PK)`, `found_item_id (FK)`, `lost_report_id (FK)`, `claimant_user_id (FK)`, `status (SUBMITTED/UNDER_REVIEW/CONTESTED/AWAITING_2ND_APPROVAL/APPROVED_FOR_PICKUP/EXTENDED_HOLD/COMPLETED/REJECTED/REVOKED/DISPUTED)`, `attempt_count (SMALLINT CHECK <= 2)`, `fraud_risk_score (REAL)`, `lost_report_frozen_snapshot (JSONB)`, `authorized_proxy_user_id (UUID NULL)`, `proxy_otp_hash (TEXT NULL)`, `version (INT)` | **CRITICAL ANTI-DOUBLE-RELEASE CONSTRAINT:** `CREATE UNIQUE INDEX uniq_one_active_approved_claim ON claims(found_item_id) WHERE status IN ('APPROVED_FOR_PICKUP', 'EXTENDED_HOLD', 'COMPLETED');` Makes approving two people for one physical item mathematically impossible! |
| **`admin_decisions`** | `id (UUID PK)`, `claim_id (FK)`, `admin_user_id (FK)`, `approval_stage (STAGE_1/STAGE_2_FOUR_EYES/REVOKE/APPEAL)`, `decision (APPROVE/REJECT/REQUEST_IN_PERSON)`, `rationale (TEXT)`, `evidence_snapshot_hash (TEXT)`, `created_at` | Enforces `CHECK (stage1_admin_id <> stage2_admin_id)` via trigger so one admin cannot self-approve both Four-Eyes stages! |
| **`pickup_tokens`** | `id (UUID PK)`, `claim_id (FK)`, `totp_secret_enc (BYTEA)`, `required_physical_checks (TEXT[])`, `expires_at`, `consumed_at`, `revoked_at` | 60-second rotating TOTP QR defeats screenshot sharing (`INC-23`). |
| **`handover_receipts`** | `id (UUID PK)`, `claim_id (FK)`, `found_item_id (FK)`, `security_operator_id (FK)`, `collector_type (OWNER/PROXY)`, `collector_id_verified_type (COLLEGE_ID/GOVT_ID)`, `collector_id_last4_hash`, `physical_checks_passed (JSONB)`, `condition_accepted (BOOL)`, `signature_media_id (UUID)`, `released_at (TIMESTAMPTZ)` | Trigger enforces `security_operator_id != approving_admin_id` for High/Critical value items (Segregation of Duties!). |
| **`custody_audit_logs`** | `seq_id (BIGSERIAL PK)`, `event_type`, `entity_type`, `entity_id`, `actor_user_id`, `actor_role`, `desk_id`, `payload_json (JSONB)`, `prev_row_hash (BYTEA)`, **`row_hash (BYTEA NOT NULL)`**, `created_at` | **Append-Only:** DB application role has `REVOKE UPDATE, DELETE ON custody_audit_logs`. `row_hash = SHA256(prev_row_hash || seq_id || payload_json || created_at)`. |
| **`outbox_events`** | `id (BIGSERIAL PK)`, `event_type`, `payload_json`, `status (PENDING/PROCESSING/DONE/DLQ)`, `retry_count`, `next_retry_at` | Guarantees zero lost AI jobs or notifications on crash or AI outage. |

### 2.4 Data Retention, Archival & Backup Policy
* **Active Matching Indexes:** Items remain in active vector/SQL match pools while `IN_SECURITY_CUSTODY` or `ACTIVE` (auto-archived after 90 days for standard lost reports, 180 days for Critical documents).
* **Sensitive Media Auto-Purge:** Unredacted PII vault images purged **7 days** after `RELEASED` or `DISPOSED`; raw voice audio clips purged after **30 days** (keeping only normalized text).
* **Audit & Custody Ledger:** Retained in immutable WORM-backed daily encrypted snapshots for **3 academic years** (or campus statutory requirement) to resolve legal/police/insurance inquiries (`PROB-34`).
* **Disaster Recovery Targets:** **RPO ≤ 15 minutes** (PostgreSQL WAL continuous archiving) and **RTO ≤ 2 hours**.
