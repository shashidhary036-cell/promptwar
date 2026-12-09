# ReclaimAI — Hackathon Presentation & Repeatable Live Demo Playbook

---

## Slide 1 — The Problem
On a 10,000-student college campus, Lost & Found is broken in three dangerous ways:
1. **Fragmented, chaotic channels:** Lost phones, wallets, and IDs are posted across dozens of WhatsApp groups, paper registers, and disconnected security desks—making recovery slow and luck-based.
2. **Public boards enable theft & social engineering:** Posting a photo of a found wallet or phone reveals its brand, sticker, and contents publicly, allowing opportunists to claim someone else's property.
3. **Zero accountability or multilingual access:** Non-tech-savvy or Telugu-speaking students struggle to report items, finders face awkward unsafe meetups or extortion disputes, and admins have no tamper-evident handover audit trail.

---

## Slide 2 — Our Solution: ReclaimAI
**ReclaimAI** is a privacy-first, AI-powered campus Lost & Found and physical chain-of-custody platform built for **10,000+ students, 500+ staff, visitors, and 24×7 campus security desks**:
- **Zero-Leak Public Privacy:** High- and medium-value items (wallets, phones, laptops, IDs, keys, jewellery) are **never shown publicly**—only matched privately behind encrypted clues.
- **Accessible Reporting:** 4-step guided intake with English & Telugu support, spelling-mistake tolerance, optional photos (missing photos never disqualify a report), and unknown-location/drifted-date resilience.
- **Verified Safe Handover:** Blind ownership verification → Four-Eyes Admin approval → 60-second rotating Pickup QR + physical ID check at a Campus Security Desk.

---

## Slide 3 — How AI Is Used (Responsibly & Honestly)
ReclaimAI uses **Google Gemini (`gemini-2.5-flash`)** where reasoning genuinely adds value, paired with deterministic guardrails:
- **Visual Attribute Extraction:** Extracts object category, type, main/secondary colours, shape, material, distinctive visible marks, and image quality—**strictly abstaining from guessing brands on blurry/dark photos**.
- **Cross-Lingual & Typo-Tolerant Understanding:** Connects synonyms (`"black leather wallet"` ↔ `"dark brown small purse"`), **Telugu ↔ English** descriptions, Indian English phrasing, and spelling mistakes (bounded Levenshtein matching).
- **Explainable 5-Signal Matching Score:** Image (`30%`) + Description (`25%`) + Category/Attributes (`20%`) + Location (`15%`) + Time (`10%`), with automatic weight renormalization when no photo is uploaded and strict guardrails (colour alone or category alone never triggers a strong match).
- **Honest Non-Fabricating Fallback:** If Gemini is unavailable or unconfigured, ReclaimAI seamlessly switches to deterministic `SQL_FALLBACK`, explicitly discloses `isFallback: true` in the UI/API, and **never invents AI claims**.
- **Human-in-the-Loop Rule:** AI recommends matches and highlights contradictions—it **never** automatically approves ownership.

---

## Slide 4 — How the 4 Agents Coordinate

```mermaid
sequenceDiagram
  autonumber
  participant R as Rahul (Owner)
  participant K as Kiran (Finder)
  participant C as Workflow Controller (9-State FSM)
  participant A1 as 1. Analysis Agent
  participant A2 as 2. Matching Agent
  participant A3 as 3. Verification Agent
  participant AD as Admin (Four-Eyes)
  participant A4 as 4. Recovery Agent

  R->>C: Report Lost Black Wallet (AES-256 encrypted clues)
  K->>C: Submit Found Black Wallet (hidden from public board)
  C->>A1: Analyze text/image & quality
  A1-->>C: Structured canonical attributes
  C->>A2: Score & rank candidates (5 signals)
  A2-->>C: 99% HIGH_PRIORITY match + safe reasons
  C->>R: P0 Notification (Potential Match)
  R->>C: Confirm Interest (locks lost report snapshot -> 409 on edit)
  C->>A3: Generate zero-leak blind questions & score answers
  A3-->>AD: Route High-Value wallet for Four-Eyes Admin Review
  AD->>C: Approve Claim -> APPROVED_FOR_PICKUP
  C->>A4: Unlock 60s rotating Pickup QR & send Kiran safe handover instructions
  AD->>A4: Record Atomic Desk Handover (ID #23EC1045 + QR verified)
  R->>C: Confirm Physical Receipt -> RETURNED (Found item RETIRED)
```

All transitions are enforced by a strict **9-state Recovery FSM** (`REPORTED → UNDER_REVIEW → POTENTIAL_MATCH → VERIFICATION_PENDING → VERIFICATION_FAILED / VERIFIED → HANDOVER_PENDING → RETURNED / EXPIRED_OR_CLOSED`) that rejects illegal jumps (e.g., jumping straight to `RETURNED` without verified handover).

---

## Slide 5 — How Ownership Is Verified
1. **Encrypted Private Clues at Intake:** Owners enter secret distinguishing details (e.g., `"HDFC Debit Card ending 7314, silver Ganesha coin in zip pocket"`), encrypted at rest with **AES-256-GCM** and never returned on public routes.
2. **Zero-Leak Blind Q&A:** When interest is confirmed, the original lost report is **frozen** (subsequent edits return `HTTP 409`) and the Verification Agent serves neutral questions without exposing expected answers or digits.
3. **Human Four-Eyes Approval:** High-value items require human Admin adjudication (Stage-1 + Stage-2 approval).
4. **Physical Desk Proof:** Owner presents physical College/Govt ID + a **60-second rotating TOTP Pickup QR** (defeating screenshot theft) before atomic release, followed by explicit owner receipt confirmation.

---

## Slide 6 — How Fraud Is Prevented (Proven Live in Phase 2)
- **Zero Public Clue Exposure:** Valuable found items are hidden from `/api/found-items/public`; uploaded photos are EXIF-GPS stripped and quarantined.
- **Anti-Oracle Blind Scoring:** Claimants receive neutral responses (never told which specific answer was wrong).
- **Anti-Guessing Cooldown & Escalation:** Failed attempts trigger a **15-minute `HTTP 429` cooldown**, raise `fraud_risk_score`, and auto-create an alert in `reports_and_abuse` (`REPEATED_GUESSING` / `FAKE_CLAIM_ATTEMPT`).
- **Database Double-Release Lock:** PostgreSQL unique partial index (`uniq_one_active_approved_recovery`) prevents two claimants from ever being approved for the same physical item simultaneously (`HTTP 409`).
- **Retired Item Protection & Handover Lock:** Returned items are immediately excluded from future matching, and the handover endpoint strictly rejects any unverified/failed claim (`HTTP 409`).
- **Tamper-Evident Audit Chain:** Every sensitive action writes a SHA-256 hash-chained row into `admin_actions`.

---

## Slide 7 — Technology Stack
- **Frontend:** React 19, TypeScript, Vite (code-split chunks), Tailwind CSS, Lucide Icons (27 responsive pages).
- **Backend:** Node.js 20, Express, TypeScript, Zod validation, Helmet security headers, `bcryptjs`, JWT + server-side `revoked_tokens`, `express-rate-limit`.
- **Database:** PostgreSQL (15 relational tables; Cloud SQL `pg.Pool` in production, real on-disk PostgreSQL via `@electric-sql/pglite` locally).
- **AI & Cloud:** Google Gemini API (`gemini-2.5-flash`) + honest deterministic fallback, Google Cloud Storage (quarantined images), Google Cloud Run (single-service multi-stage Docker container + Cloud Build).

---

## Slide 8 — Real-World Campus Impact
- **Faster Recovery:** Reduces campus Lost & Found lookup from days of searching WhatsApp groups to **seconds** via continuous back-matching (even 35–45 days later).
- **Zero Opportunistic Theft:** Eliminates public clue leakage and unsafe off-campus stranger meetups.
- **Inclusive Campus Operations:** Bridges language and literacy gaps with English + Telugu support and typo tolerance.
- **Audit-Ready Governance:** Gives campus security and student affairs an immutable SHA-256 custody ledger with **72 / 72** passing automated tests (including 100-user load & 30 adversarial scenarios).

---

## Repeatable Live Demo Playbook (Guaranteed Reliable)

### One-Command Automated Live Run (Against Running Backend + PostgreSQL)
```powershell
npm run demo:live
```
This script ([`backend/src/scripts/runLiveDemo.ts`](../backend/src/scripts/runLiveDemo.ts)):
1. Verifies `/api/health` and cleanly resets **only** the 3 demo personas via `POST /api/admin/demo-reset` (100% repeatable every time!).
2. Runs **all 12 real end-to-end steps** over HTTP against PostgreSQL:
   - **Rahul** (`rahul.verma@campus.edu.in` / `Demo@2026`, Roll `23EC1045`) registers, logs in, and reports a lost black Wildcraft leather wallet with encrypted private clues.
   - **Kiran** (`kiran.kumar@campus.edu.in` / `Demo@2026`, Roll `23ME2088`) registers and submits the found black leather wallet (verified hidden from `/api/found-items/public`).
   - **Analysis + Matching Agents** score a **99% `HIGH_PRIORITY`** match and persist a `[P0]` notification for Rahul.
   - **Rahul** confirms interest, answers zero-leak blind verification questions, **Admin** (`kavitha.menon@campus.edu.in` / `Reclaim@123`) completes Four-Eyes approval, **Kiran** receives real safe handover instructions in `/notifications`, **Rahul** collects the wallet at Main Gate Security Desk, confirms receipt (`RETURNED`), and **Admin** sees the completed recovery + SHA-256 audit row.
3. Runs the **Negative Fraud Scenario**:
   - **Vikram** (`vikram.impostor@campus.edu.in` / `Demo@2026`, Roll `23CS9999`) first gets `0` matches against Rahul's retired/returned wallet, then attempts to claim an active black wallet in custody using wrong guesses → fails verification (`FAILED_ATTEMPT`, `AdminFraudRisk = 84%`), gets blocked by `HTTP 429` cooldown on retry, is blocked from desk handover (`HTTP 409`), and triggers an automatic `REPEATED_GUESSING` alert in `/admin/fraud`.

### Live Browser Showcase After Running `npm run demo:live`
Open `http://localhost:5173/login` and show judges the real persisted PostgreSQL records:
- **Sign in as Rahul** (`rahul.verma@campus.edu.in` / `Demo@2026`) → `/recovery` (completed `RETURNED` wallet) & `/notifications`.
- **Sign in as Kiran** (`kiran.kumar@campus.edu.in` / `Demo@2026`) → `/notifications` (`Handover Instructions (REC-2026-...)`).
- **Sign in as Admin** (`kavitha.menon@campus.edu.in` / `Reclaim@123`) → `/admin` (SHA-256 `ATOMIC_DESK_HANDOVER_RELEASE` audit row) & `/admin/fraud` (Vikram's flagged `REPEATED_GUESSING` fraud alert).
