# ReclaimAI — Complete REST API Documentation

**Base URL:**
- Local Dev: `http://localhost:4000` (proxied at `/api` from `http://localhost:5173`)
- Google Cloud Run (Unified Single-Service): `https://<your-cloud-run-service>.run.app`

**Authentication:**
- JWT Bearer token (`Authorization: Bearer <token>`) or HTTP-only `reclaimai_token` cookie.
- Roles: `student`, `staff`, `admin`. Server always re-verifies role and suspension status against PostgreSQL on every request.
- Logout immediately writes the token's `jti` into `revoked_tokens`.

---

## 1. Health & Telemetry

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health/live` | Public | Fast Cloud Run liveness probe (`{ status: "alive", uptimeSeconds }`). |
| `GET` | `/api/health` | Public | Readiness probe verifying PostgreSQL (`SELECT 1`) and reporting `databaseMode`, `aiMode` (`GEMINI_HYBRID` \| `SQL_FALLBACK`), and `storageMode` (`GCS` \| `LOCAL_QUARANTINE_DISK`). Returns `503` if DB is unreachable. |

---

## 2. Authentication & Profile (`/api/auth`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/auth/register` | Public (Rate-limited) | Register a new campus account (`name`, `campusEmail`, `rollNo`, `password`, optional `altPhone`, `preferredLanguage`). Always forces `role = "student"` server-side. |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Authenticate with `campusEmail` + `password` (`bcrypt`), returns JWT + user profile. |
| `POST` | `/api/auth/logout` | Authenticated | Revokes active JWT `jti` in `revoked_tokens` and clears session cookie. |
| `GET` | `/api/auth/me` | Authenticated | Returns current authenticated user profile. |
| `PATCH` | `/api/auth/profile` | Authenticated | Update own `name`, `altPhone`, or `preferredLanguage` (`en` \| `te`). |
| `POST` | `/api/auth/forgot-password` | Public (Rate-limited) | Initiates password reset token generation. |
| `POST` | `/api/auth/reset-password` | Public (Rate-limited) | Resets password using valid unexpired reset token. |

---

## 3. Lost Item Reports (`/api/lost-items`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/lost-items/public` | Public | Redacted, non-sensitive summary board (never exposes private clues, owner PII, or phone numbers). |
| `GET` | `/api/lost-items` | Authenticated | Paginated list (`?page=&limit=&category=&status=&q=`). Students see only their own reports; Staff/Admin see all. |
| `GET` | `/api/lost-items/:id` | Owner / Staff / Admin | Fetch full lost report details (`403` for unauthorized cross-user access). |
| `POST` | `/api/lost-items` | Authenticated | Submit private lost report. Encrypts `distinctivePrivateFeatures` at rest (AES-256-GCM), enforces `idempotencyKey` deduplication and per-user spam velocity limit (`5` / `10 min` → `429`), triggers Analysis + Matching Agents. |
| `PATCH` | `/api/lost-items/:id` | Owner / Admin | Edit report fields. Returns **`409 Conflict`** if ownership verification has already begun (prevents post-match tampering). |
| `DELETE` | `/api/lost-items/:id` | Owner / Admin | Close/delete own lost report (`403` for other users). |

---

## 4. Found Item Reports & Custody (`/api/found-items`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/found-items/public` | Public | Zero-leak redacted board showing **only low-value, photo-free** summaries. High/medium-value items (phones, laptops, wallets, IDs, keys, jewellery) are strictly hidden behind blind matching. |
| `GET` | `/api/found-items` | Authenticated | Paginated inventory (`?page=&limit=&category=&custodyStatus=`). Students receive redacted non-clue views; Staff/Admin receive custody details. |
| `POST` | `/api/found-items` | Optional Auth | Log a found item (supports authenticated students/staff or anonymous drop-offs). Detects 2-hour cross-finder duplicates (`possibleDuplicateOf`), assigns `REC-YYYY-XXXXX` asset tag, runs Analysis + Matching Agents. |
| `PATCH` | `/api/found-items/:id/custody` | `staff` / `admin` | Update physical custody status (`WITH_FINDER`, `IN_SECURITY_CUSTODY`, `UNDER_CONTESTED_REVIEW`, `RELEASED`), desk location, and shelf bin code. |
| `POST` | `/api/found-items/:id/report-refusal` | Authenticated | Flag a finder refusing handover or demanding UPI payment; escalates to Campus Security (`reports_and_abuse`). |
| `DELETE` | `/api/found-items/:id` | `admin` | Remove/archive found item record. |

---

## 5. Secure Image Upload & AI Analysis (`/api/images`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/images/upload` | Optional Auth | `multipart/form-data` (`image`, `entityType`, `entityId`, `isReferenceStock`). Validates MIME/magic bytes (rejects SVG/HTML XSS & `> 5MB`), strips EXIF GPS metadata, stores in GCS or local quarantine disk (`503` on storage outage), and runs Gemini Vision (or honest `FALLBACK_LOCAL_HEURISTIC` without fabricating attributes). |
| `GET` | `/api/images/:id/analysis` | Owner / Staff / Admin | Returns structured visual attributes, image quality grade, uncertainty notice, and `analysisSource`. |
| `GET` | `/api/images/:id` | Owner / Staff / Admin | Streams quarantined image bytes only to authorized owners/staff/admins (`403` otherwise). |

---

## 6. Matching, Verification & Recovery (`/api`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/matches` | Authenticated | Ranked potential matches with explainable scoring breakdown, priority tier (`HIGH_PRIORITY` / `POSSIBLE_MATCH` / `LOW_PRIORITY`), `isFallback`, and `ambiguityWarning`. |
| `GET` | `/api/matches/:id` | Owner / Staff / Admin | Detailed match explanation and attribute comparison (never leaks sealed found-item answers). |
| `POST` | `/api/matches/:id/confirm-interest` | Owner | Confirms interest in a match (blocks low-confidence matches) and invokes **Verification Agent** to generate zero-leak blind questions. |
| `POST` | `/api/matches/:id/dismiss` | Owner / Admin | Dismisses a non-matching candidate. |
| `GET` | `/api/recovery-requests` | Authenticated | Lists own claims (or all claims for Staff/Admin) with verification status, fraud risk score, and rotating Pickup QR metadata. |
| `POST` | `/api/recovery-requests` | Owner | Submits blind answers to verification questions. Enforces attempt limits, cooldown (`429`), competing-claim contention (`CONTESTED`), and escalates high-value/uncertain claims to Admin review (AI never auto-approves ownership). |
| `GET` | `/api/recovery-requests/:id/answers` | Owner / Admin | Fetches submitted answers (`403` for any other user; never exposes private expected hints to non-admins). |
| `GET` | `/api/recovery-requests/:id/audit-history` | Owner / Staff / Admin | Full verification attempt & decision audit trail. |
| `POST` | `/api/recovery-requests/:id/proxy` | Owner | Authorizes a named campus proxy with Roll No. for pickup. |
| `POST` | `/api/recovery-requests/:id/extend-hold` | Owner | Requests extended security desk storage hold (`EXTENDED_HOLD`). |
| `POST` | `/api/recovery-requests/:id/approve` | `admin` | Admin approval (enforces Four-Eyes dual approval for high-value/critical items). |
| `POST` | `/api/recovery-requests/:id/reject` | `admin` | Rejects claim with reason; logs immutable SHA-256 audit row. |
| `POST` | `/api/recovery-requests/:id/revoke` | `admin` | Revokes an active Pickup QR immediately. |
| `POST` | `/api/recovery-requests/:id/handover` | `staff` / `admin` | Records physical security desk handover with ID check, rotating TOTP verification, and digital receipt. |

---

## 7. Coordinated 4-Agent Workflow (`/api/workflow`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/workflow/cases` | Authenticated | Lists workflow cases with active agent, 9-state FSM status (`REPORTED` → `RETURNED`), and full transition history. |
| `POST` | `/api/workflow/cases/:id/confirm-receipt` | Owner | Owner confirms physical receipt (`HANDOVER_PENDING → RETURNED`) or reports non-receipt dispute. |
| `POST` | `/api/workflow/cases/:id/edge-case` | Owner / Staff / Admin | Handles structured recovery edge cases (`OWNER_NO_RESPONSE`, `FINDER_NO_RESPONSE`, `ITEM_UNAVAILABLE`, `HANDOVER_CANCELLED`, `COMPETING_CLAIMS`). |
| `POST` | `/api/workflow/cases/:id/reopen` | `admin` | Reverses an accidental admin rejection (`EXPIRED_OR_CLOSED → UNDER_REVIEW`), un-dismisses the match, and notifies the owner. |
| `POST` | `/api/workflow/cases/:id/admin-override` | `admin` | Audited admin recovery override with mandatory justification. |

---

## 8. Notifications, Abuse & Admin Operations (`/api`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/notifications` | Authenticated | Lists user notifications with priority (`P0`–`P2`) and channel audit. |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Marks single notification read. |
| `POST` | `/api/notifications/read-all` | Authenticated | Marks all user notifications read. |
| `POST` | `/api/reports-abuse` | Authenticated | Files extortion, phishing, spam, or refusal ticket. |
| `GET` | `/api/admin/users` | `staff` / `admin` | Lists campus accounts and trust restriction flags. |
| `PATCH` | `/api/admin/users/:id/status` | `admin` | Updates user status (`ACTIVE`, `TRUST_RESTRICTED`, `SUSPENDED`). |
| `GET` / `PATCH` | `/api/admin/fraud` & `/:id` | `staff` / `admin` | Reviews and resolves fraud/abuse investigations. |
| `GET` | `/api/admin/audit-logs` | `staff` / `admin` | Inspects tamper-evident SHA-256 hash-chained `admin_actions` ledger. |
| `GET` | `/api/admin/analytics` | `staff` / `admin` | Campus recovery KPIs, desk utilization, and fraud metrics. |
| `GET` / `PATCH` / `POST` | `/api/admin/matching-config` & `/recompute` | `admin` | Inspects/tunes configurable matching weights & thresholds and re-runs matching on demand. |
