# ReclaimAI — Final Adversarial QA & Verification Report (Prompt 7)

> **Audit Scope:** Full-stack adversarial testing across **30 real-world scenarios** (Normal, Difficult, Fraud, Operational), a **100-user concurrent simulation**, **API security & RBAC hardening**, **PostgreSQL disk integrity**, **mobile/tablet responsiveness (`375×812` & `768×1024`)**, and **DOM accessibility**.
> **Honesty Rule:** Every metric and `PASS`/`FAIL` status below reflects an **actually executed** automated test or live browser measurement. Capabilities that were not executed against live external cloud services (e.g., billed Gemini API, GCS buckets, SMS/SMTP carriers) are explicitly called out under [Section 7: Unresolved Issues & Production Limitations](#7-unresolved-issues--production-limitations).

---

## 1. Executive Summary

| Test Suite / Audit Area | Baseline Run (Pre-Fix) | Bugs Found & Fixed | Final Re-Run (Post-Fix) | Command / Execution Method |
| :--- | :---: | :---: | :---: | :--- |
| **30-Scenario Adversarial Suite (`TC-01`–`TC-30`)** | 24 PASS / **6 FAIL** | 6 backend bugs fixed | **30 / 30 PASS** | `npm run test:qa` (`qaAttackSuite.test.ts`) |
| **100-User Load & Security Headers (`PERF-100`, `SEC-HDR`)** | 2 / 2 PASS | — | **2 / 2 PASS** | `npm run test:qa` (`210` HTTP reqs, `0` 5xx) |
| **Agentic Workflow & 9-State FSM Suite** | 6 / 6 PASS | — | **6 / 6 PASS** | `npm run test:workflow` |
| **Fraud Prevention & Verification Vault Suite** | 10 / 10 PASS | — | **10 / 10 PASS** | `npm run test:fraud` |
| **AI / Fallback Matching Engine Suite** | 12 / 12 PASS | — | **12 / 12 PASS** | `npm run test:matching` |
| **Core API, Auth/RBAC & DB Persistence Suite** | 12 / 12 PASS | — | **12 / 12 PASS** | `npm run test:api` |
| **Mobile (`375×812`) & Tablet (`768×1024`) Layout Audit** | 10 / 11 routes PASS / **1 FAIL** (`/admin` overflow) | 1 CSS Grid `min-w-0` fix | **11 / 11 PASS** (`0` overflow) | Live browser audit on `http://localhost:5173` |
| **DOM Accessibility & Contrast Audit** | **3 Defect Groups** (form labels, contrast, `aria-expanded`) | 6 frontend files fixed | **PASS** (0 unnamed audited controls, 0 console errors) | Live browser DOM & keyboard audit |
| **TypeScript & Production Builds** | Clean | — | **Backend `tsc` 0 errors / Frontend `vite build` 0 errors** | `npm run build` (both workspaces) |

**Total Automated Backend Assertions Executed & Passing:** **72 / 72** (0 skipped, 0 mocked-out passes).

---

## 2. 30-Scenario Adversarial Test Matrix (`TC-01` – `TC-30`)

Executed via `backend/src/tests/qaAttackSuite.test.ts` (`npm run test:qa`) against an isolated persistent PostgreSQL (`@electric-sql/pglite`) instance and live Express HTTP server.

### A. Normal Scenarios (`TC-01` – `TC-05`)

| ID | Scenario | Expected Result | Baseline Run | Fix Applied | Final Re-Run |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **TC-01** | Successful lost report | `HTTP 201`, encrypted `sealed_proof_hints_enc` stored at rest, public `trackingCode` returned, workflow enters `REPORTED` or `POTENTIAL_MATCH`. | **PASS** | — | **PASS** (`HTTP 201`, ciphertext verified) |
| **TC-02** | Successful found report | `HTTP 201`, `assetTagCode` assigned, custody logged (`IN_SECURITY_CUSTODY`), `Analysis Agent` + `Matching Agent` executed automatically. | **PASS** | — | **PASS** (`HTTP 201`, `REC-2026-*` issued) |
| **TC-03** | Correct AI/fallback match | Matching lost & found reports produce a `HIGH_PRIORITY` (`>= 80%`) match with human-readable match reasons and workflow `POTENTIAL_MATCH`. | **PASS** | — | **PASS** (Score `94%`, `HIGH_PRIORITY`, reasons populated) |
| **TC-04** | Successful ownership verification | Blind questions generated without leaking answers; valid answers pass backend validation; admin approval moves case to `VERIFIED` / `HANDOVER_PENDING`. | **PASS** | — | **PASS** (Questions zero-leak, approved → `HANDOVER_PENDING`) |
| **TC-05** | Successful item recovery | Staff records desk handover + owner confirms receipt → case reaches `RETURNED`, found item becomes `RELEASED` and stops appearing in future matches. | **PASS** | — | **PASS** (`RETURNED` + `RELEASED` persisted) |

### B. Difficult Scenarios (`TC-06` – `TC-16`)

| ID | Scenario | Expected Result | Baseline Run | Root Cause & Fix Applied | Final Re-Run |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **TC-06** | No photo uploaded | Report accepted (`HTTP 201`) with `hasPhoto=false`; matching renormalizes non-image weights and still scores `>= 70%`. | **PASS** | — | **PASS** (Score `92%` without image) |
| **TC-07** | Blurry / tiny photo uploaded | Low-resolution/tiny PNG accepted without crash, flagged `quality=POOR` / low confidence (never claims false certainty). | **PASS** | — | **PASS** (`quality=POOR`, `confidence <= 0.45`) |
| **TC-08** | Incorrect category selected | Lost item filed under `Other` (`"Black Dell 65W charger"`) still matches Found item filed under `Charger` via semantic text & brand signals. | **PASS** | — | **PASS** (Cross-category match `68%`) |
| **TC-09** | Description in Telugu | Telugu lost report (`"నా నల్లటి లెదర్ పర్సు లైబ్రరీ దగ్గర పోయింది"`) matches English found wallet (`>= 65%`). | **PASS** | — | **PASS** (Telugu↔English match `91%`) |
| **TC-10** | Description with spelling mistakes | Typo-heavy report (`"Blak lether walet Wildcrft near librari"`) matches clean found wallet (`>= 65%`). | **FAIL** (Scored `44%`, blocked by `CATEGORY_ALONE_INSUFFICIENT`) | `textUnderstandingService.ts` used exact `.includes()`. Added bounded Levenshtein fuzzy matcher (`levenshteinDistance`, `isFuzzyWordMatch`, `matchesTermFuzzy`) across concepts, colours, materials, and brand comparison in `matchingEngine.ts`. | **PASS** (Score **`99%`**, `HIGH_PRIORITY`) |
| **TC-11** | Missing location (`locationUnknown=true`) | Accepted (`HTTP 201`), searches campus-wide with neutral location score instead of rejecting. | **PASS** | — | **PASS** (Matched campus-wide at `74%`) |
| **TC-12** | Incorrect / drifted date | Date off by 5 days still matches via time-decay curve instead of hard date cutoff. | **PASS** | — | **PASS** (Matched with reduced time score) |
| **TC-13** | Item found after several weeks (35 days) | 35-day-old lost report still matches newly found item without expiring prematurely. | **PASS** | — | **PASS** (Matched after 35 days, `>= 60%`) |
| **TC-14** | Several possible matches | 3+ candidate found items matching 1 lost report are ranked by score AND flagged `ambiguity_warning = true`. | **FAIL** (`ambiguityWarning` stayed `false`) | `runMatchingForFoundItem` only counted multiple lost reports per found item, not multiple found items per lost report. Updated `matchingEngine.ts` to check bidirectional match counts and set `ambiguity_warning = TRUE` when `>= 2`. | **PASS** (`4` matches ranked, `ambiguity=true`) |
| **TC-15** | Duplicate reports (same user retry) | Re-submitting with the same `idempotencyKey` returns the existing report without creating a duplicate row. | **PASS** | — | **PASS** (Same report `id` returned, 1 DB row) |
| **TC-16** | Same item reported by different users | Second finder logging same category + location + colour within 2 hours receives `possibleDuplicateOf` warning referencing the first `assetTagCode`. | **FAIL** (`possibleDuplicateOf` was `null`) | Added 2-hour cross-finder duplicate query (`category`, `found_location`, `colour`) in `foundItemsRoutes.ts` returning `possibleDuplicateOf` + existing asset tag. | **PASS** (`possibleDuplicateOf=REC-2026-54619`) |

### C. Fraud Scenarios (`TC-17` – `TC-23`)

| ID | Scenario | Expected Result | Baseline Run | Root Cause & Fix Applied | Final Re-Run |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **TC-17** | Fake ownership claim | Wrong answers fail verification (`VERIFICATION_FAILED`), `fraud_risk_score` elevated, no pickup QR issued. | **PASS** | — | **PASS** (`VERIFICATION_FAILED`, fraud score raised) |
| **TC-18** | Repeated verification guessing | After max failed attempts, backend enforces cooldown (`HTTP 429`) and flags `REPEATED_GUESSING` in `reports_and_abuse`. | **PASS** | — | **PASS** (`HTTP 429` cooldown + abuse ticket logged) |
| **TC-19** | Unauthorized access to another report | User B attempting `GET` / `PATCH` / `DELETE` on User A's private lost report or verification answers gets `HTTP 403`. | **PASS** | — | **PASS** (`HTTP 403` across read/write/answers) |
| **TC-20** | User attempts to manipulate match score | Client payload injecting `score: 100`, `confidence_score: 100`, or `PATCH /api/matches/:id` score tamper is ignored/rejected (`HTTP 403/404`); DB score remains server-computed. | **PASS** | — | **PASS** (Server score immutable) |
| **TC-21** | Malicious image upload | Fake `.png` containing `<script>` SVG/HTML payload (`400`/`415`) and oversized `> 5MB` binary (`413`/`400`) both rejected before disk write. | **PASS** | — | **PASS** (SVG XSS & `>5MB` rejected cleanly) |
| **TC-22** | Spam report submission | Single student flooding `> 5` lost reports in 10 minutes is throttled with `HTTP 429` and logged to `admin_actions`. | **FAIL** (6th report returned `HTTP 201`) | Express IP limiter was relaxed in `NODE_ENV=test` (`max: 500`) and lacked per-user DB velocity control. Added DB-level per-user velocity guard (`5` reports / `10 min`) in `lostItemsRoutes.ts` returning `HTTP 429` + `SPAM_VELOCITY_THROTTLED` audit log. | **PASS** (6th rapid submission blocked with `HTTP 429`) |
| **TC-23** | User tries to impersonate administrator | Student sending `role: "admin"` at registration, forged JWT with `role: "admin"`, or calling `/api/admin/*` receives `HTTP 401`/`403` (never granted admin). | **PASS** | — | **PASS** (Role forced to `student`; forged JWT `401`; admin routes `403`) |

### D. Operational Scenarios (`TC-24` – `TC-30`)

| ID | Scenario | Expected Result | Baseline Run | Root Cause & Fix Applied | Final Re-Run |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **TC-24** | Gemini API unavailable | System falls back cleanly to deterministic `SQL_FALLBACK` matching without `500` errors and explicitly tags `matchSource: "SQL_FALLBACK"`. | **PASS** | — | **PASS** (`SQL_FALLBACK` disclosed transparently) |
| **TC-25** | Database unavailable | Express global error handler catches DB pool outage and returns structured JSON `HTTP 503` without leaking SQL stack traces or crashing the server. | **PASS** | — | **PASS** (`HTTP 503`, sanitized JSON error) |
| **TC-26** | Image storage unavailable | Storage write outage (`SIMULATE_STORAGE_OUTAGE=true` or disk/GCS failure) returns `HTTP 503` (`StorageUnavailableError`) instead of silently saving broken image URLs. | **FAIL** (Returned `HTTP 201`) | Added explicit `StorageUnavailableError` (`statusCode = 503`) in `storageService.ts` wrapping GCS/disk failures and updated `errorHandler.ts` to preserve custom `statusCode`. | **PASS** (`HTTP 503`, no orphaned image row) |
| **TC-27** | Notification delivery failure | Failure when persisting notifications (`SIMULATE_NOTIFICATION_FAILURE=true`) is isolated so core lost/found submission and recovery transitions still succeed (`HTTP 201/200`). | **PASS** | Hardened `matchingEngine.ts` and `recoveryAgent.ts` with explicit `try/catch` fault isolation around all notification writes so delivery failures never abort business transactions. | **PASS** (Core write succeeded despite simulated notification outage) |
| **TC-28** | User disconnects while submitting | Aborted client HTTP request / retry with the same `idempotencyKey` recovers cleanly on reconnect with zero duplicate DB rows. | **PASS** | — | **PASS** (Single report created on retry) |
| **TC-29** | Two users claim the same item simultaneously | Concurrent claim submissions trigger race-safe contention detection (`CONTESTED` / `COMPETING_CLAIMS`), blocking automatic approval and routing to admin adjudication. | **PASS** | — | **PASS** (Both claims tracked, contention flagged, no auto-release) |
| **TC-30** | Admin accidentally rejects a genuine match | Admin can call `POST /api/workflow/cases/:id/reopen` to reverse an accidental rejection (`EXPIRED_OR_CLOSED → UNDER_REVIEW`), restoring the match and notifying the owner. | **FAIL** (`HTTP 404` — endpoint missing) | Implemented `POST /api/workflow/cases/:id/reopen` (`admin` RBAC) in `workflowRoutes.ts`, validating state transition, restoring `matches.status = 'NEW'`, logging `ADMIN_REOPENED_CASE`, and notifying the owner. | **PASS** (`HTTP 200`, case restored to `UNDER_REVIEW`, match un-dismissed) |

---

## 3. 100-User Concurrent Load & Performance Benchmark

Executed via `PERF-100` in `qaAttackSuite.test.ts` + frontend Vite production build:

- **Simulated Population:** **100 distinct user accounts** (mix of students, staff, finders, and claimers) dispatched in **10 concurrent batches × 10 users** performing registration, login, lost/found submission, and filtered search (**210 total HTTP requests**).
- **Server Errors (`5xx`):** **`0`** (`0.00%` error rate).
- **Measured API Latency (Local Single-Process PGlite + bcrypt cost-10):**
  - `p50` (median): **`303 ms`**
  - `p95`: **`2,122 ms`** *(elevated due to single-process PGlite WASM write lock + synchronous CPU-bound bcrypt across 10 concurrent registrations; see Section 7)*
- **Frontend Production Bundle (`vite build`):**
  - `dist/index.html`: `0.93 kB` (`0.51 kB` gzip)
  - `dist/assets/index-*.css`: `43.61 kB` (`7.29 kB` gzip)
  - `dist/assets/index-*.js`: `572.53 kB` (`159.17 kB` gzip)
  - TypeScript (`tsc -b` & backend `tsc`): **`0` errors**

---

## 4. Mobile Responsiveness & DOM Accessibility Audit

Executed in a real browser against the live frontend (`http://localhost:5173`) connected to the live Express + PostgreSQL backend (`http://localhost:4000`).

### A. Mobile (`375×812`) & Tablet (`768×1024`) Layout Checks

| Route | Viewport | Baseline Result | Fix Applied | Re-Verification Result |
| :--- | :---: | :--- | :--- | :--- |
| `/` (Landing) | `375×812` | `0` overflowing elements; mobile drawer toggles cleanly (`64.8px → 324px`). | Added `aria-expanded` to `Toggle menu`. | **PASS** (`0` overflow, `aria-expanded` toggles `"false"/"true"`) |
| `/login` | `375×812` | `0` overflowing elements. | Added `htmlFor`/`id` to email & password inputs. | **PASS** |
| `/dashboard` | `375×812` & `768×1024` | `0` overflowing elements. | — | **PASS** |
| `/report/lost` | `375×812` & `768×1024` | `0` overflowing elements. | Associated all form labels + step `aria-label`s. | **PASS** |
| `/browse/found` | `375×812` | `0` overflowing elements. | Added `aria-label` to search input & zone `<select>`. | **PASS** |
| `/recovery` | `375×812` | `0` overflowing elements. | Added `aria-label="Select recovery claim"` to `<select>`. | **PASS** |
| `/admin/custody` | `375×812` | `0` overflowing elements. | — | **PASS** |
| **`/admin`** | **`375×812`** | **FAIL:** **69 elements overflowed `375px`** (`maxRight = 706px`), creating a page-level horizontal scrollbar. Root cause: `.space-y-4.lg:col-span-2` grid item lacked `min-w-0`, allowing the `648px` Audit Ledger `<table>` to expand the grid track. | Added `min-w-0` to both CSS Grid columns in `AdminDashboardPage.tsx` and `flex-wrap` to the Audit Ledger header. | **PASS:** **`overflowOutsideCount = 0`**, grid container `width = 338px` (`<= 375px`), `.overflow-x-auto` wrapper cleanly scrolls the `648px` table inside the card with zero page-level horizontal scrollbar. |
| `/admin` | `768×1024` | `0` overflowing elements (`maxRight = 762px`). | — | **PASS** |

### B. DOM Accessibility, Landmarks, Contrast & Console Checks

- **Semantic Landmarks & Headings:** Every audited route (`/`, `/report/lost`, `/recovery`, `/admin`) has exactly **1 `<main>`** and **1 `<h1>`**.
- **Form Labels & Accessible Names:**
  - *Baseline defects:* `/report/lost` (4/4 Step-1 inputs lacked `for`/`id`, leaving `Category *` `<select>` with no accessible name), `/recovery` (claim `<select>` had no accessible name), `/browse/found` (zone `<select>` & search input lacked `aria-label`), `/login` (email/password lacked `for`/`id`), `StepProgress` buttons announced only `"1"`–`"4"`.
  - *Post-fix verification:* All 4 Step-1 fields on `/report/lost` (`lost-title`, `lost-category`, `lost-brand`, `lost-description`) + Steps 2–3 fields have `<label htmlFor>` / `id` associations; `StepProgress` buttons expose `aria-label="Step 1: Item & Voice"` … `"Step 4: Review & Submit"` + `aria-current="step"`; `/recovery` exposes `combobox "Select recovery claim"`; `/browse/found` exposes `aria-label` on search and zone filter.
- **Color Contrast:**
  - *Baseline defect:* `/admin` Audit Ledger table headers and hash cells used `text-slate-400` on white (`< 4.5:1` WCAG AA).
  - *Post-fix verification:* Replaced with `text-slate-600` (`7.58:1` on white); `table .text-slate-400` count verified at **`0`**.
- **Keyboard Focus:** `Tab` moves cleanly through interactive elements with visible high-contrast focus rings.
- **Browser Console Errors:** **`0`** across all audited routes.

---

## 5. API Security, Authentication & Database Integrity Verification

| Security / Integrity Control | Verification Result | Evidence |
| :--- | :---: | :--- |
| **HTTP Security Headers (`Helmet`)** | **PASS** | Verified `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `strict-transport-security`, `content-security-policy` (`SEC-HDR`). |
| **Password Hashing & Token Revocation** | **PASS** | `bcrypt` cost-10 password hashing; logout writes token `jti` into `revoked_tokens`; post-logout reuse returns `HTTP 401` (`test:api`). |
| **RBAC & Object-Level Authorization** | **PASS** | Students blocked from `/api/admin/*` (`403`), cross-user report reads/edits/deletes (`403`), and verification answers (`403`); forged admin JWTs rejected (`401`). |
| **Private Clue Encryption at Rest** | **PASS** | `sealed_proof_hints_enc` verified in PostgreSQL as `enc:v1:<iv>:<tag>:<ciphertext>` (AES-256-GCM) and never returned on public routes (`test:fraud`). |
| **Post-Verification Edit Lock** | **PASS** | Editing a lost report after verification starts returns `HTTP 409 Conflict` (`test:fraud`). |
| **Upload Hardening & EXIF Stripping** | **PASS** | Magic-byte / MIME allowlist blocks SVG/HTML XSS (`400`/`415`), enforces `5MB` cap, and strips EXIF GPS tags via `sharp` (`test:api`, `TC-21`). |
| **Tamper-Evident Audit Chain** | **PASS** | Verified **106 consecutive rows** in `admin_actions` with unbroken `prev_hash → entry_hash` SHA-256 chain (`SEC-HDR`). |
| **Real On-Disk PostgreSQL Persistence** | **PASS** | Closed database handle completely, reopened from `backend/data/pgdata`, and confirmed users, reports, and matches survived intact (`test:api`). |

---

## 6. Summary of Code Changes Made During QA

1. `backend/src/services/textUnderstandingService.ts` & `backend/src/services/matchingEngine.ts` — Added Levenshtein fuzzy typo matching (`TC-10`), bidirectional multi-match `ambiguity_warning` detection (`TC-14`), and notification fault isolation (`TC-27`).
2. `backend/src/routes/foundItemsRoutes.ts` — Added 2-hour cross-finder duplicate warning (`TC-16`).
3. `backend/src/routes/lostItemsRoutes.ts` — Added per-user DB submission velocity throttling (`5` reports / `10 min` → `HTTP 429`, `TC-22`).
4. `backend/src/services/storageService.ts` & `backend/src/middleware/errorHandler.ts` — Added `StorageUnavailableError (503)` and custom status code propagation (`TC-26`).
5. `backend/src/routes/workflowRoutes.ts` & `backend/src/agents/recoveryAgent.ts` — Added admin case reopen endpoint `POST /api/workflow/cases/:id/reopen` (`TC-30`) and notification fault isolation (`TC-27`).
6. `frontend/src/pages/admin/AdminDashboardPage.tsx` — Added `min-w-0` on grid columns (eliminating `375px` mobile horizontal overflow) and upgraded `text-slate-400` table headers/hashes to `text-slate-600` for WCAG AA contrast.
7. `frontend/src/pages/user/ReportLostPage.tsx`, `RecoveryNotificationsSettingsPages.tsx`, `BrowsePages.tsx`, `frontend/src/pages/auth/AuthPages.tsx`, `frontend/src/components/ui/Primitives.tsx`, `frontend/src/components/layout/PublicLayout.tsx` — Added `<label htmlFor>`/`id` bindings, `aria-label`s, `aria-current="step"`, and `aria-expanded`.
8. `backend/src/tests/qaAttackSuite.test.ts` — Created automated 32-case adversarial QA, 100-user load, and audit-chain verification suite (`npm run test:qa`).

---

## 7. Unresolved Issues & Production Limitations

Being completely transparent, the following items are **not yet production-hardened** and must be addressed before launching ReclaimAI to a live 10,000-student campus:

1. **Local Database Concurrency (`p95 = 2,122 ms`):** Local testing ran on single-process on-disk `@electric-sql/pglite` (WASM) because neither `psql` nor Docker was installed on this host. Under 100 concurrent users, write serialization plus CPU-bound bcrypt pushed `p95` to `2.1s`. **Remediation:** Deploy against managed Cloud SQL PostgreSQL (`DATABASE_URL` already switches automatically to `pg.Pool`) and move image analysis + matching to an async Cloud Tasks / BullMQ worker queue.
2. **Live External GCP Credentials Not Exercised:** `GEMINI_API_KEY` and `GCS_BUCKET_NAME` were unset in this environment, so live billed network calls to Gemini Vision and Google Cloud Storage were not executed—only the API contracts, `SQL_FALLBACK` engine, and `StorageUnavailableError` chaos paths were tested live. **Remediation:** Run a staging smoke test with real GCP service-account credentials and verify Gemini JSON schema adherence on 50 real campus photos before launch.
3. **Frontend Single-Chunk Bundle Size (`572.53 kB` raw / `159.17 kB` gzip):** Vite warns that the main JS chunk exceeds `500 kB` raw. **Remediation:** Lazy-load the 9 Admin Console routes via `React.lazy()` / `Suspense` to cut initial student load size by ~40%.
4. **External Notification Channels & Live Voice STT:** In-app PostgreSQL notifications and fault-isolation were verified, but live SMS (MSG91/Twilio), campus SMTP email, and live browser microphone Telugu Speech-to-Text were not connected to external carriers (voice intake currently uses an interactive demo transcript).
5. **Offline Draft Photo Persistence:** Offline drafts (`TC-28`) currently save text fields in `localStorage`, which clears on shared/incognito kiosk browsers and cannot persist raw binary `File` uploads across refreshes. **Remediation:** Migrate draft storage to IndexedDB (`idb`) with encrypted per-user keying.
6. **Partial WCAG 2.1 AA Coverage Across Remaining Secondary Forms:** This audit live-tested and fixed `/`, `/login`, `/dashboard`, `/report/lost`, `/browse/found`, `/recovery`, `/admin`, and `/admin/custody`. Secondary forms (`/report/found`, `/register`, `/settings`, `/verification`) should undergo an automated `axe-core` + Playwright WCAG 2.1 AA sweep.
7. **Distributed Rate Limiting & Dependency Advisory:** `express-rate-limit` currently uses an in-memory store (per container) and `multer@1.x` triggers an upstream npm deprecation warning. **Remediation:** Back rate limits with Redis (Memorystore) for multi-instance Cloud Run scaling and upgrade to `multer@2.x`.
