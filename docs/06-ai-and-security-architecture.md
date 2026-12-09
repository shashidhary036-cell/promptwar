# RECLAIMAI — AI Architecture & Security/Privacy Requirements (Deliverables 9 & 10)

---

## 1. AI Architecture (Deliverable 9)

### 1.1 Critical Engineering Critique — Why Naive AI Lost & Found Systems Fail
1. **Pure Vector Similarity Fails on Commodity Lookalikes:** Two black Samsung Galaxy S24 phones (`INC-01`) or 19 Casio fx-991EX calculators (`INC-43`) have cosine similarity `> 0.94`. Visual embeddings alone cannot prove ownership; they can only narrow 500 shelf items down to 2–5 candidates.
2. **Vision LLMs Hallucinate Brands on Blurry Photos:** Asking a multimodal LLM `"What brand is this?"` on a dim photo (`INC-03`, `PROB-22`) produces confident hallucinations (`"Apple AirPods"` on a ₹900 knockoff). If you filter by AI-predicted brand, you silently destroy recall!
3. **English-Only Pipelines Miss Half of Real Campus Finders:** Housekeeping staff, bus drivers, and regional students speak Telugu or type romanized Tenglish (`"nalla purse library daggara poyindi"`, `PROB-21`). English-only embeddings collapse completely.
4. **Sending Raw Unredacted Wallet/ID Photos to External AI APIs Violates Privacy Law:** Uploading Aadhaar, PAN, Debit Cards, or Exam Papers (`INC-13`, `INC-18`) to consumer third-party APIs that log training data is a catastrophic legal violation.

### 1.2 Four-Stage Hybrid AI Pipeline Architecture

```mermaid
flowchart TD
    Ingest["Sanitized Media + Raw Text / Audio (English / Telugu / Tenglish)"] --> Stage1

    subgraph Stage1["Stage 1: Local Safety, Quality & Privacy Gate (Zero External Data Leak)"]
        QCheck["Blur / Brightness Quality Score + Stock / pHash Check"]
        Mod["Local NSFW / Abuse Classifier"]
        PIIRedact["Local OCR + Object Detector (Aadhaar/PAN/Card/Face/QR/Exam Paper)"]
        Blur["Auto-Blur Sensitive Regions -> Promote to clean-media; Raw -> Vault"]
    end

    Stage1 --> Stage2

    subgraph Stage2["Stage 2: Multilingual & Multimodal Normalization"]
        STT["Multilingual STT (Telugu / English / Tenglish Audio -> Transcript)"]
        Norm["Structured Extraction LLM (Zero-Retention Enterprise API / Self-Hosted VLM)"]
        Canon["Canonical JSON: Category, Color Family, Brand (with conf), Zone Alias, Sealed Attributes"]
        Embed["Dual Embeddings: Multilingual Text (1024d) + Cropped-Object Visual (768d)"]
    end

    Stage2 --> Stage3

    subgraph Stage3["Stage 3: Hybrid Multi-Signal Matching Engine"]
        Det["Path A: Deterministic Fast-Path (Exact Roll No / Barcode / Pre-Registered QR / Serial Hash)"]
        Hyb["Path B: Hybrid Weighted Retrieval (pgvector HNSW + Color Affinity + Walk-Graph + Time Decay)"]
        Fall["Path C: Offline SQL Fallback (PostgreSQL tsvector + pg_trgm + Rule Scoring)"]
    end

    Stage3 --> Stage4

    subgraph Stage4["Stage 4: Blind Verification & Admin Decision Support (Human-in-the-Loop)"]
        QGen["Neutral Non-Leading Verification Prompt Generator (From sealed_attributes Only)"]
        EvMat["Side-by-Side Evidence Matrix + Contradiction Red-Flag Highlighter"]
        Safety["Chat Extortion/Harassment Monitor + Insider Anomaly Scorer"]
    end
```

### 1.3 Detailed Model & Pipeline Specifications

| Component | Recommended Implementation | Why / Guardrail |
| :--- | :--- | :--- |
| **Stage 1: Local PII & Visual Redaction** | **Self-hosted lightweight local pipeline** (PaddleOCR / EasyOCR + YOLOv8-nano fine-tuned for ID cards/credit cards/faces/QR codes + regex validators for 12-digit Verhoeff Aadhaar, PAN `[A-Z]{5}[0-9]{4}[A-Z]`, 16-digit Luhn card numbers, `"QUESTION PAPER"` / `"CONFIDENTIAL"` headers). | Runs **100% inside campus VPC / private server**—raw sensitive documents NEVER touch external cloud AI APIs! Fail-closed: if this worker crashes, images stay quarantined. |
| **Stage 1: Stock / Duplicate / Quality Gate** | On-device JS Laplacian blur + brightness check; server-side perceptual hash (`dHash/pHash`) + lightweight stock-photo classifier (pure white background ratio + UI overlay detection). | Stops stock-image index pollution (`INC-08`) and alerts Security Desk to retake dark photos (`INC-03`). |
| **Stage 2: Telugu / Tenglish / English Voice STT** | **IndicConformer / Whisper Large-v3-Turbo (self-hosted or zero-retention API)** or **Google Chirp 2 (`te-IN` + `en-IN` auto-detect)**. | Handles rapid code-switching (*"Block C lab lo black dell charger dorikindi"*) cleanly. Audio purged after 30 days. |
| **Stage 2: Attribute & Sealed-Detail Extraction** | Structured JSON extraction (strict schema, `temperature = 0`) with explicit **Abstention Prompting**: *"If brand, logo, or model is not clearly legible, output `brand: null, brand_conf: 0.0`. Never guess."* | Prevents hallucinated brand filters (`PROB-22`). Separates `public_summary` from `sealed_attributes` cleanly. |
| **Stage 2: Cropped-Object Visual Embeddings** | Foreground object segmentation (e.g., SAM2-tiny / GroundingDINO crop) → **SigLIP / DINOv2 / OpenCLIP (`768d`)**. | Cropping out floor tiles, hostel beds, and security desk wood prevents matching two unrelated items just because both were photographed on the same Security Desk! |
| **Stage 2: Cross-Lingual Text Embeddings** | **BGE-M3** (self-hosted, 1024-dim, strong Indic/Telugu + English dense & sparse retrieval) or **Gemini Multilingual Embedding** (zero-retention enterprise tier). | Connects Telugu `"పసుపు బట్ట సంచి"` seamlessly to English `"yellow cloth shopping bag"` (`INC-55`). |

### 1.4 Dynamic Hybrid Matching Formula (Adaptive Reweighting)

Instead of rigid weights that break when photos are blurry, absent (`INC-20`), or location is unknown (`Persona 6`), RECLAIMAI computes an **adaptive composite score** $S \in [0, 1]$:

$$S = \frac{w_v \cdot S_{\text{vis}} + w_t \cdot S_{\text{text}} + w_c \cdot S_{\text{cat\_color}} + w_g \cdot S_{\text{geo}} + w_\tau \cdot S_{\text{time}}}{w_v + w_t + w_c + w_g + w_\tau}$$

Where dynamic weights adapt automatically per pair:
* **Visual weight ($w_v$):** Base `0.35`, multiplied by `min(lost_img_quality, found_img_quality)`. Drops to `0.0` if either side has no photo (`INC-20`) or uses a stock reference image (capped at `0.15` coarse weight for stock references).
* **Cross-Lingual Text/Attribute weight ($w_t$):** Base `0.35` (auto-absorbs weight when $w_v = 0$). Combines cosine similarity of multilingual embeddings + BM25/trigram lexical score.
* **Category & Soft Color-Family weight ($w_c$):** Base `0.15`. Uses a **Category Equivalence Graph** (e.g., `USB-C Charger ↔ Laptop Charger = 0.85`) and **LAB Color Affinity Matrix** (`Black ↔ Navy = 0.75`). Never hard-excludes on noisy user fields!
* **Campus Walk-Graph Proximity ($w_g$):** Base `0.10`. Drops to `0.0` if owner selected `"Location Unknown"` (`Persona 6`) or halves if `time_gap > 4 hours` (`INC-06` item transported across buildings).
* **Temporal Plausibility ($w_\tau$):** Base `0.05`. Full `1.0` inside `[lost_start - 36h, lost_end + 14d]` (`PROB-27` clock-drift & `Persona 7` delayed-report tolerance), gentle exponential decay thereafter.
* **Deterministic Fast-Path Override:** If exact Campus Roll No, Library Barcode, Pre-Registered QR Sticker, or Salted IMEI/Serial Hash matches → bypasses heuristic threshold (`S = 0.99`, `match_engine = DETERMINISTIC`), immediately triggering owner notification (still requiring physical ID desk check!).

### 1.5 Ambiguity Detection, Anti-Leak Question Generation & Graceful Degradation
* **Ambiguity Guard:** If `count(found_candidates with S >= 0.75) >= 2` OR `count(lost_candidates with S >= 0.75) >= 2`, system attaches `ambiguity_warning = true` (visual similarity flagged as non-conclusive; requires hardware/serial/sealed proof).
* **Zero-Leak Prompting for Blind Questions:** The Verification Question Generator receives `sealed_attributes` under strict negative constraints: *"Ask open-ended questions about the CATEGORY of secret evidence (e.g., 'Describe any stickers, cracks, or items inside the front pocket') — NEVER mention the actual color, sticker text, or card brand."* Automated post-check regex verifies zero sealed tokens appear in the generated question before sending!
* **Circuit Breaker & Total AI Outage Fallback (`INC-34`):**
  * Consecutive errors ≥ 5 or latency > 8s opens circuit breaker for 60s (half-open probe).
  * Core CRUD runs uninterrupted; **Path C (PostgreSQL `tsvector` + `pg_trgm` + Category/Color/Zone SQL scoring)** automatically handles all matching at 0ms external latency.
  * When AI recovers, an automated backfill job drains `ai_status = PENDING_ENRICHMENT` items in priority order (`P0 → High-Value → Recent`).
* **AI Cost Governance:** Per-campus monthly AI budget estimate at 10,000 students (~100 reports/day): self-hosting PaddleOCR + BGE-M3 + SigLIP on a single small GPU/CPU node (or serverless batch worker) plus enterprise LLM calls strictly for structured normalization/evidence summaries keeps total AI spend **under ₹4,000–₹8,000/month (~$50–$100/mo)**, protected by hard per-day token caps.

---

## 2. Security & Privacy Requirements (Deliverable 10)

### 2.1 Core Security Principle: "Zero-Leak Blind Matching"
Traditional Lost & Found apps leak ownership secrets by showing photos and details publicly. RECLAIMAI enforces **three concentric walls**:
1. **Wall 1 — Data Partitioning:** `sealed_attributes` are envelope-encrypted using KMS/AES-256-GCM and NEVER included in claimant/student API DTOs, search snippets, or notification text.
2. **Wall 2 — Oracle-Leak Prevention:** Claim verification never tells a claimant *which* answer was wrong (no `"Incorrect color"` hints), caps attempts at **2 per item**, freezes the original lost report snapshot upon first match (`snapshot_locked_at`), and rate-limits fishing (`max 3 lost reports / 7 days`).
3. **Wall 3 — Physical Out-of-Band Binding:** Even a compromised SSO account (`PROB-30`) or stolen QR screenshot (`INC-23`) CANNOT steal an item because handover requires:
   * **Live 60-second rotating TOTP QR** (rendered inside authenticated session),
   * **Physical College/Govt ID match** verified face-to-face by Security, and
   * **Live hardware proof** (unlocking phone/laptop, Bluetooth auto-connect, or sealed-content attestation).

### 2.2 Campus-Specific STRIDE Threat Model

| Threat Category | Concrete Campus Attack Vector | Architectural & Operational Countermeasure |
| :--- | :--- | :--- |
| **Spoofing** | Attacker uses phished student SSO (`PROB-30`) or forwarded Pickup QR screenshot (`INC-23`) to collect a laptop. | Step-up re-auth on high-value claims; 60-second rotating TOTP QR; mandatory physical College ID photo match + live device unlock at Security Desk; instant release SMS with Emergency Dispute link. |
| **Tampering** | Colluding guard/admin edits custody logs (`PROB-13`, `PROB-34`) or claimant edits lost report after discovering clues (`Case 8`). | `REVOKE UPDATE, DELETE` on `custody_audit_logs` + SHA-256 hash chain verified nightly; immutable `lost_report_frozen_snapshot` on claim open; Segregation of Duties (Guard cannot approve; Admin cannot release). |
| **Repudiation** | Finder denies ever picking up phone (`INC-04`), owner denies collecting wallet, or admin denies approving wrong claimant (`INC-24`). | Cryptographically timestamped Custody Receipts (`Finder → Desk → Owner`); digital pickup signature + verified ID hash + immutable `admin_decisions` evidence snapshot hash. |
| **Information Disclosure** | Raw wallet photo leaks Aadhaar/CVV (`INC-13`); EXIF leaks dorm GPS (`PROB-18`); room key `"H4-312"` leaks burglable room (`INC-29`); exam question paper leaked (`INC-18`). | Mandatory server-side EXIF stripping; local VPC fail-closed PII redaction before media leaves `quarantine-ingest`; `RESTRICTED_VAULT` isolation for exam papers/contraband; zero public listing of Med/High-value items. |
| **Denial of Service** | Prankster bots flood anonymous guest QR form with 5,000 meme reports during fest night (`PROB-23`), exhausting AI quota and admin queues. | Edge WAF + Cloudflare Turnstile CAPTCHA + IP/device rate-limiting on guest endpoints; `UNCONFIRMED_DROP` items excluded from high-value alerts until Security scans physical item; daily AI token circuit breakers. |
| **Elevation of Privilege** | Student volunteer retains Tier-1 Admin access after graduating (`PROB-35`); shared Security Desk password hides insider theft (`PROB-02`). | Automated nightly ERP role revocation on graduation/suspension; individual Guard RFID+PIN accounts (zero shared logins); Four-Eyes Dual Approval enforced at DB trigger level (`stage1_admin_id <> stage2_admin_id`). |

### 2.3 Privacy & Regulatory Compliance (India DPDP Act 2023 & Campus Governance)
1. **Purpose Limitation & Data Minimization:** Collect ONLY attributes necessary to identify and return property. Never store full Aadhaar, PAN, or payment card numbers in plain text (auto-blur in photos; store salted hashes or last-4 digits only if needed for verification).
2. **Explicit Notice & Bilingual Consent:** Concise English & Telugu privacy notice at intake explaining what data is stored, retention periods (`30/60/90/180 days`), and auto-purge schedules.
3. **Zero-Training Enterprise AI Guarantee:** Raw PII images never leave campus VPC; any cloud LLM/STT vendor MUST operate under a Zero-Data-Retention / No-Training enterprise DPA—or run entirely self-hosted.
4. **Right to Erasure Balanced with Legal Hold (`INC-22`):** Users can export their personal data and request deletion; active custody/claim obligations place a transparent temporary hold until physical handover completes, after which personal profile PII is purged while legally required custody ledger rows retain only non-identifying pseudonymized hashes (`USER_HASH_88A1`).
5. **Physical & Endpoint Cybersecurity SOPs:**
   * **BadUSB Prohibition (`PROB-19`):** Hardware/OS USB data-port lockdown on all Security Desk PCs + bright-red UI banner prohibiting plugging found USB/SD cards into campus workstations.
   * **USB Data-Blocker Charging Cables:** Security Desk charging station for dead lost phones (`INC-01`, `INC-12`) uses power-only USB data-blocker adapters.
   * **Anti-Stalking & Anti-Extortion (`PROB-11`, `PROB-12`):** Zero phone/email/hostel-room disclosure between students; AI extortion/harassment scanner on low-value masked relay chat; high-value items strictly Desk-Mediated.
   * **Public Kiosk Hygiene (`PROB-32`):** 5-minute idle timeout, non-persistent `HttpOnly; SameSite=Strict` cookies, and disabled IndexedDB caching in public/kiosk mode.
