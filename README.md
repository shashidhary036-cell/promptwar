# ReclaimAI — Privacy-First Campus Lost & Found Platform

**ReclaimAI** is a full-stack, AI-powered Lost & Found and physical chain-of-custody platform engineered for a **10,000+ student, 500+ staff** college campus. Instead of publishing photos of lost phones, wallets, and laptops on public boards where opportunists copy clues, ReclaimAI hides valuable items behind **encrypted private clues**, **explainable AI + multilingual matching (English, Indian English & Telugu)**, **blind ownership verification**, **Four-Eyes Admin approval**, and **rotating 60-second Pickup QRs**.

---

## Live Screenshots

| Public Landing Page | Student Portal Dashboard |
| :---: | :---: |
| ![Landing Page](docs/screenshots/01-landing-page.png) | ![Student Dashboard](docs/screenshots/02-student-dashboard.png) |

| Explainable AI Potential Matches | Admin & Security Operations Console |
| :---: | :---: |
| ![Explainable Matches](docs/screenshots/03-explainable-matches.png) | ![Admin Dashboard](docs/screenshots/04-admin-security-dashboard.png) |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["React 19 + Vite + Tailwind SPA (27 Pages)"]
    UI_Pub["Public & Auth (6 pages)"]
    UI_User["Student / Staff Portal (12 pages)"]
    UI_Admin["Admin & Security Console (9 lazy-loaded pages)"]
  end

  subgraph CloudRun["Google Cloud Run (Unified Express + TypeScript Service)"]
    API["REST API (50+ RBAC Endpoints)\nHelmet • CORS • Rate Limits • Zod"]
    Vault["AES-256-GCM Clue Vault\n& EXIF Stripper"]
    Controller["Central Workflow Controller\n(Strict 9-State Recovery FSM)"]
    A1["1. Analysis Agent\n(Gemini Vision + Honest Fallback)"]
    A2["2. Matching Agent\n(5-Signal Explainable Scorer\nEN / Indian-EN / Telugu + Fuzzy)"]
    A3["3. Verification Agent\n(Zero-Leak Blind Q&A\n& Fraud Risk Engine)"]
    A4["4. Recovery Agent\n(Rotating TOTP Pickup QR\n& Desk Handover)"]
  end

  subgraph Data["Persistence & Cloud Services"]
    PG[("PostgreSQL (15 Tables)\nCloud SQL pg.Pool / Local PGlite\nSHA-256 Hash-Chained Audit Ledger")]
    GCS[("Google Cloud Storage\nQuarantined Images\n(or Local Disk Fallback)")]
    Gemini["Google Gemini API\n(gemini-2.5-flash)"]
  end

  Client -->|"HTTPS / JWT"| API
  API --> Vault
  API --> Controller
  Controller --> A1 & A2 & A3 & A4
  A1 -.->|"Optional w/ Key\n(SQL_FALLBACK if offline)"| Gemini
  A2 -.->|"Optional w/ Key"| Gemini
  Vault --> GCS
  API & Controller --> PG
```

---

## Completed & Verified Features

- **27-Page Responsive SaaS Web App:** 6 Public/Auth pages, 12 Student/Staff Portal pages, and 9 code-split Admin & Security Console pages (`0` horizontal overflow on `375×812` mobile & `768×1024` tablet, `0` console errors).
- **Real Authentication & RBAC:** `bcrypt` password hashing, JWT + server-side `revoked_tokens` logout list, password reset tokens, strict `student` / `staff` / `admin` role enforcement, and cross-user object-level `403` isolation.
- **Persistent Relational PostgreSQL (15 Tables):** Dual-mode PostgreSQL (`pg.Pool` for Cloud SQL / `DATABASE_URL`, or real on-disk PostgreSQL via `@electric-sql/pglite` locally) with idempotent schema migrations and tamper-evident SHA-256 hash-chained `admin_actions`.
- **Zero-Leak Privacy & Fraud Defense:**
  - High/medium-value found items are strictly excluded from `/api/found-items/public`.
  - Private ownership clues (`distinctive_private_features`, `sealed_attributes_json`, `expected_hint_private`) are encrypted at rest with **AES-256-GCM**.
  - Post-verification edit locks (`HTTP 409`), attempt cooldowns (`HTTP 429`), competing-claim `CONTESTED` locks, prompt-injection/score-tamper blocking, and **Four-Eyes dual admin approval** for high-value items.
- **Explainable Hybrid AI + Honest Fallback Matching:**
  - Configurable 5-signal weighted scoring (Image `30%`, Description `25%`, Category/Attributes `20%`, Location `15%`, Time `10%`), automatic weight renormalization when no photo is uploaded, and strict guardrails (colour alone or category alone never triggers a strong match).
  - Supports **English, Indian English, Telugu**, and bounded Levenshtein **spelling-mistake tolerance**.
  - Transparently reports `GEMINI_HYBRID` vs `SQL_FALLBACK` (never fabricates AI attributes when Gemini is unavailable or images are blurry).
- **4-Agent Coordinated Workflow & 9-State FSM:** Analysis, Matching, Verification, and Recovery agents orchestrated through a strict 9-state machine (`REPORTED` → `RETURNED`) handling all 8 recovery edge cases including accidental admin rejection reopen (`POST /api/workflow/cases/:id/reopen`).
- **Secure Image Pipeline:** Magic-byte validation (blocks SVG/HTML XSS & `> 5MB`), EXIF GPS metadata stripping, GCS or local quarantine storage, and `HTTP 503` graceful degradation on storage outage.

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** and **npm 10+**

### 1. Clone & Configure Environment
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd reclaimai
cp backend/.env.example backend/.env
```
*(No external database or API key is required for local evaluation—leaving `DATABASE_URL` and `GEMINI_API_KEY` blank automatically uses persistent on-disk PostgreSQL in `backend/data/pgdata` and transparent `SQL_FALLBACK` matching.)*

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Run Frontend & Backend
Open two terminals:
```bash
# Terminal 1 — Express + PostgreSQL Backend (http://localhost:4000)
npm run dev:backend

# Terminal 2 — React + Vite Frontend (http://localhost:5173)
npm run dev:frontend
```

Open **http://localhost:5173** in your browser.

---

## Environment Variables

See [`.env.example`](.env.example), [`backend/.env.example`](backend/.env.example), and [`frontend/.env.example`](frontend/.env.example) for full templates (zero real secrets are committed).

| Variable | Required in Prod | Description |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes | `production` enables fail-fast secret validation & structured Cloud Logging JSON. |
| `PORT` | Yes | Port to bind (`8080` on Cloud Run, `4000` locally). |
| `JWT_SECRET` | **Yes (`>= 32` chars)** | Signing key for JWT authentication tokens (use Secret Manager in prod). |
| `VAULT_ENCRYPTION_KEY` | **Yes (`>= 32` chars)** | Master key for AES-256-GCM encryption of private ownership clues. |
| `DATABASE_URL` | Recommended | PostgreSQL connection string (`postgresql://...`) or use `CLOUD_SQL_CONNECTION_NAME`. |
| `DATABASE_SSL` | Optional | Set `true` for managed PostgreSQL TLS. |
| `GEMINI_API_KEY` | Optional | Google Gemini API key (`gemini-2.5-flash`). Falls back honestly to `SQL_FALLBACK` if unset. |
| `GCS_BUCKET_NAME` | Optional | Google Cloud Storage bucket for quarantined images (local disk fallback if unset). |
| `CORS_ORIGIN` | Optional | Comma-separated allowed origins when frontend/backend run on separate domains. |
| `SERVE_FRONTEND` | Optional | Defaults to `true` — Express serves `frontend/dist` + SPA routes on a single Cloud Run URL. |

---

## Google Cloud Run Deployment

ReclaimAI ships with a multi-stage [`Dockerfile`](Dockerfile), [`cloudbuild.yaml`](cloudbuild.yaml), and turnkey deployment scripts ([`scripts/deploy-cloud-run.ps1`](scripts/deploy-cloud-run.ps1) / [`scripts/deploy-cloud-run.sh`](scripts/deploy-cloud-run.sh)) that build both the React SPA and Express API into a **single public HTTPS Cloud Run service** (`--allow-unauthenticated`).

### Option A: One-Command Deploy from Source (Windows PowerShell)
```powershell
gcloud auth login
$env:GCP_PROJECT_ID = "your-gcp-project-id"
$env:GEMINI_API_KEY = "your-gemini-api-key"       # optional
$env:DATABASE_URL   = "postgresql://..."          # optional (Cloud SQL / Neon / Supabase)
.\scripts\deploy-cloud-run.ps1
```

### Option B: One-Command Deploy from Source (Bash / Google Cloud Shell)
```bash
export GCP_PROJECT_ID="your-gcp-project-id"
export GEMINI_API_KEY="your-gemini-api-key"
export DATABASE_URL="postgresql://..."
chmod +x scripts/deploy-cloud-run.sh
./scripts/deploy-cloud-run.sh
```

### Option C: Cloud Build CI/CD with Secret Manager
```bash
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_REGION=asia-south1,_SERVICE=reclaimai,_REPO=reclaimai
```

Verify deployment health at `https://<your-service>.run.app/api/health` and `https://<your-service>.run.app/api/health/live`.

---

## API & Architecture Documentation

- **Full REST API Reference (50+ Endpoints):** [`docs/09-api-documentation.md`](docs/09-api-documentation.md)
- **Product Requirements & Edge Cases:** [`docs/01-product-requirements-document.md`](docs/01-product-requirements-document.md) | [`docs/03-edge-cases-and-solution-design.md`](docs/03-edge-cases-and-solution-design.md)
- **System, DB & Security Architecture:** [`docs/05-system-and-database-architecture.md`](docs/05-system-and-database-architecture.md) | [`docs/06-ai-and-security-architecture.md`](docs/06-ai-and-security-architecture.md)

---

## Automated Test Results

Run the entire 72-test backend verification suite:
```bash
npm run test:all
```

| Suite | Result | Highlights |
| :--- | :---: | :--- |
| `test:qa` (30 Scenarios + 100-User Load + Security) | **32 / 32 PASS** | `TC-01`–`TC-30`, 100 unique users / 210 requests / `0` 5xx errors (`p50=163ms`, `p95=1598ms`), 106-row unbroken SHA-256 audit chain. |
| `test:workflow` (4 Agents + 9-State FSM + 8 Edge Cases) | **6 / 6 PASS** | Illegal state jumps blocked, competing claims auto-closed, non-receipt dispute escalation. |
| `test:fraud` (9 Fraud Scenarios + AES-256 Vault) | **10 / 10 PASS** | Ciphertext at rest, zero-leak questions, `409` edit lock, `429` guessing cooldown, prompt-injection block. |
| `test:matching` (AI / Fallback Matching Guardrails) | **12 / 12 PASS** | Synonyms, Telugu↔English, typos, missing photo weight renormalization, colour/category-alone guardrails. |
| `test:api` (Auth, RBAC, Uploads & Disk Persistence) | **12 / 12 PASS** | EXIF GPS strip, SVG XSS rejection, cross-user `403`, persistence verified across full DB restart. |
| Mobile (`375×812`) & Tablet (`768×1024`) + A11y Audit | **PASS** | `0` horizontal overflow across 11 route/viewport checks, `0` console errors, WCAG AA contrast & form labels verified. |

Full baseline vs. post-fix report: [`docs/08-qa-adversarial-testing-report.md`](docs/08-qa-adversarial-testing-report.md).

---

## 3-Minute Demo Instructions (Seeded Accounts)

All seeded accounts share the demo password **`Reclaim@123`** (or use the one-click role buttons in the top demo bar on the Landing Page):

| Role | Email | Suggested Walkthrough |
| :--- | :--- | :--- |
| **Student** | `arjun.reddy@campus.edu.in` | Sign in → view `/dashboard` → submit a Lost Report on `/report/lost` (try the Telugu voice intake demo or enter private clues) → inspect explainable match scores on `/matches` → view the live 60-second rotating Pickup QR on `/recovery`. |
| **Staff / Security** | `mohan.security@campus.edu.in` | Sign in → open `/admin/custody` → log/verify desk custody handovers and check shelf bin tracking. |
| **Admin** | `kavitha.menon@campus.edu.in` | Sign in → open `/admin` → inspect P0 Triage Queue, SHA-256 Hash-Chained Audit Ledger, Four-Eyes Verification Review (`/admin/verifications`), Fraud Alerts (`/admin/fraud`), and Live AI Outage Fallback toggle. |

---

## Remaining Limitations (Honest Disclosure)

1. **External Cloud Services Not Live-Provisioned in This Workspace:** Because `gcloud`, `gh`, and `docker` CLIs are not installed in this local workstation, live Cloud Run deployment and GitHub push require running the provided scripts from an authenticated machine/Cloud Shell. Live billed Gemini Vision & GCS calls also require configuring real `GEMINI_API_KEY` / `GCS_BUCKET_NAME` credentials.
2. **Local Single-Process DB Write Contention:** Local dev runs on-disk `@electric-sql/pglite` (WASM) (`p95 = 1.6s` under 100 concurrent writes). Production Cloud Run should connect to managed Cloud SQL PostgreSQL (`DATABASE_URL` / `CLOUD_SQL_CONNECTION_NAME`).
3. **External Notification Carriers & Live Mic STT:** In-app DB notifications and fault-isolation are live; SMS/SMTP carrier gateways and live browser microphone Telugu Speech-to-Text are not wired to paid telecom providers.
4. **Offline Binary Drafts & Multi-Instance Rate Limits:** Offline drafts persist text in `localStorage` (not binary blobs in IndexedDB), rate limiting is per-container in-memory (needs Redis for multi-instance Cloud Run scaling), and `multer@1.x` should be upgraded to `2.x` before full production launch.
