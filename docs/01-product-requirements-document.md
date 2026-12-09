# RECLAIMAI — Product Requirements Document, Automation Matrix, Priorities & RBAC

---

## 1. Product Requirements Document (PRD)

### 1.1 Executive Summary & Product Vision
**RECLAIMAI** is a campus-grade, privacy-first, AI-assisted Lost & Found and Physical Chain-of-Custody platform engineered for a real residential college of **10,000 students, 500 staff, daily visitors, and campus security**.

Unlike naive "public classifieds" Lost & Found apps (which collapse under fraud, privacy leaks, low finder adoption, and security-desk friction), RECLAIMAI is designed around **four foundational operational truths**:
1. **Zero-Leak Blind Matching:** Valuable found items are *never* publicly browsable with photos or identifying marks. Owners submit lost reports; the system matches privately and verifies ownership via *sealed attributes*.
2. **Physical Custody First:** In real colleges, 50%+ of recoveries flow through Security Desks, Library Desks, Drop Boxes, and janitors. RECLAIMAI is built as a **30-second Security Desk Custody & Intake tool** just as much as a student app.
3. **Inclusive, Low-Friction Intake:** Supports **Telugu + English + Tenglish voice & text**, zero-signup QR guest reporting, offline PWA queueing, and staff-assisted proxy entry.
4. **AI Assists; Humans & Deterministic Rules Decide:** AI extracts attributes, bridges languages, redacts PII, and narrows candidates—but **never** autonomously releases physical property, overrides fraud flags, or bypasses physical ID verification.

### 1.2 Critical Reality Checks — Impractical Ideas We Explicitly Reject

| Impractical Idea Often Proposed | Why It Fails in a 10,000-Student College | Better Solution Built into RECLAIMAI |
| :--- | :--- | :--- |
| **Public photo feed of all found items** ("OLX/Instagram for Lost & Found") | Instant paradise for thieves—claimants copy visible scratches, stickers, and card details (`INC-11`, `INC-29`); leaks PII (`INC-13`); creates stalking/harassment (`PROB-12`). | **Blind Submit-to-Match** architecture. High/medium-value items never appear publicly; low-value commodities show only coarse text (`"Water bottle, Library"`). |
| **AI fully auto-approving claims** based on high similarity score (e.g. > 90%) | Two black iPhones (`INC-01`) or identical AirPods (`INC-07`) score > 94% visually. One wrong auto-release of a ₹1L laptop destroys institutional trust and creates legal liability. | **Risk-Tiered Adjudication**: AI scores and builds evidence matrices; human Admin approves medium/high-value claims, and Security performs physical unlock/ID proof. |
| **Requiring every finder to install a native mobile app & sign up** | 60% of finders (visitors, bus drivers, rushed students like `Persona 3`) will abandon immediately and just leave the item on a desk or ignore it. | **Zero-Install PWA + QR Guest Web Form (15-sec submit)** + **Physical Drop Boxes** + **Security Rapid Bulk Intake Mode (8 sec/item)**. |
| **Peer-to-peer student meetups for phones, wallets, laptops** | Triggers extortion/ransom (`PROB-11`), AirTag midnight dorm confrontations (`PROB-16`), false theft accusations (`PROB-15`), and harassment (`PROB-12`). | **Security-Desk-Mediated Handover** mandatory for all Medium/High-value items. Finders get an instant digital **Custody Clearance Receipt**. |
| **Cash finder's rewards integrated in-app** | Incentivizes intentional theft-and-"return" scams and extortion disputes. | **Zero-Cash Policy** enforced in chat + non-monetary **Good Samaritan Merit Badges / Dean's Appreciation Points**. |
| **Pure LLM / Pure Vector-Embedding Matching** | Hallucinates brands (`PROB-22`), ignores deterministic IDs (Roll No / IMEI), fails when API is down (`INC-34`), and costs too much per query. | **Hybrid Deterministic + Semantic Engine**: Exact ID/OCR fast-path + soft SQL rules + multilingual/visual embeddings + full SQL fallback when AI is offline. |

### 1.3 Target Users & Operational Context
* **Students (10,000):** Hostellers + Day Scholars; mix of high-tech smartphones and budget Android phones; English + Telugu + Tenglish speakers.
* **Faculty & Staff (500):** Professors, lab assistants, librarians, housekeeping staff, bus drivers, hostel wardens.
* **Visitors (200–2,000/day):** Parents, delivery partners, vendors, exam candidates, fest guests (no `@college.edu` SSO).
* **Campus Security & Sub-Desk Operators (30–50):** Shift-based guards across Main Gate, Library, Hostels, Sports Complex, Admin Block.
* **Administrators (3–10):** Student Affairs Coordinators, Chief Security Officer (CSO), Dean / Auditors.

### 1.4 Core Functional Requirements

| Req ID | Module | Requirement Specification |
| :--- | :--- | :--- |
| **FR-01** | Dual Intake (Student & Guest) | Report Lost or Found items in `< 45s` via PWA (English/Telugu UI + Voice-to-Form + Photo). Guest Found submission requires zero login via QR code. |
| **FR-02** | Security Rapid Intake | Dedicated Desk UI allowing continuous photo + pre-printed Asset Tag QR scan + Shelf-Bin assignment in `< 30s` (and `< 10s` in Post-Fest Bulk Mode). |
| **FR-03** | Blind-Attribute Separation | Every found item partitions data into `public_metadata` (if low-value) and encrypted `sealed_attributes` (never returned in claimant APIs). |
| **FR-04** | Automated Privacy & PII Sanitization | Mandatory server-side EXIF GPS stripping + AI PII/Card/Face/Lock-Screen redaction before media leaves `quarantine-ingest`. Fail-closed on error. |
| **FR-05** | Hybrid Cross-Lingual Matching | Bidirectional matching (new Lost ↔ existing Custody; new Found ↔ existing Lost) combining deterministic ID lookup, structured soft-scoring, and multilingual (Telugu/English) + visual embeddings. |
| **FR-06** | Split-Item / Contained-Item Support | A lost bag can list sealed inner items (Laptop, ID, Charger), allowing `1-to-Many` partial recoveries without closing the remaining search. |
| **FR-07** | Blind Challenge-Response Claims | Matched claimants answer neutral, open-ended verification challenges derived from sealed attributes (max 2 attempts; frozen original lost report). |
| **FR-08** | Risk-Tiered Adjudication | P0/P1/P2 Admin Triage Queue with side-by-side redacted evidence, AI mismatch red flags, and mandatory Four-Eyes Dual Approval for Critical/Contested items. |
| **FR-09** | Atomic Desk Handover | Rotating 60-second signed Pickup QR + mandatory physical ID check + physical unlock/proof checklist + atomic DB release + instant owner SMS/email confirmation. |
| **FR-10** | Lost-Phone Paradox Resilience | Mandatory alternate contact (Campus Email + Friend/Parent Phone) + Web/Walk-in Assisted Claim so users who lost their phone can still receive alerts and collect it. |
| **FR-11** | Multi-Desk Chain of Custody | Track custody hops (`Finder → Drop Box → Sub-Desk → Runner → Central Security → Shelf Bin → Released/Disposed`) with scan-in/scan-out ACKs and immutable hash-chained audit logs. |
| **FR-12** | Safety, Escalation & Disposal | 1-tap Contraband/Exam-Paper quarantine, P0 Medical alert bypass, Proxy Pickup authorization, 12h High-Value Deposit SLA, and Committee-signed Retention Disposal Manifests. |

### 1.5 Non-Functional Requirements (NFRs)

| Category | Requirement |
| :--- | :--- |
| **Availability** | 99.5% core CRUD & Security Desk availability; **zero dependency on external AI APIs** for intake, search fallback, or desk handover. |
| **Performance** | Report submit API `< 500ms` p95 (excluding async AI); Security Desk barcode/QR release scan `< 300ms` p95; PWA initial JS bundle `< 350KB` gzipped for budget Android 4G. |
| **Offline Resilience** | PWA IndexedDB offline draft queue + client-side image compression + UUIDv7 idempotency keys + resumable uploads for basement labs and fest grounds. |
| **Security & Privacy** | DPDP Act 2023 compliant; AES-256 encryption at rest (KMS-managed for PII vault); TLS 1.3; zero EXIF retention; append-only hash-chained custody audit logs. |
| **Localization** | Full UI & notifications in **English** and **Telugu (తెలుగు)**; voice/text comprehension of English, Telugu, and romanized Tenglish. |
| **Scalability** | Comfortably handle 10,500+ users, 50–150 daily reports, and **10x Fest/Exam spikes (500+ reports in 2 hours)** without throttling desk operations. |

### 1.6 Operational SLAs & Success KPIs (North-Star Metrics)
* **True Recovery Rate:** ≥ 65% for items physically deposited at Security Desks within 7 days (vs. ~15–20% campus paper-register baseline).
* **ID Card & P0 Medical Time-to-Notify:** `< 15 minutes` from desk intake.
* **False Handover / Fraudulent Release Rate:** `< 0.1%` (Target: **0** for High-Value items).
* **Security Desk Intake Time:** `< 30 seconds` standard, `< 10 seconds` bulk mode.
* **AI Fallback Uptime:** 100% report intake & rule-based matching continuity during AI outages.

---

## 2. Automation Boundary Matrix (STEP 5)

> **Guiding Principle:** Automate *speed, hygiene, routing, and math*. Keep *ownership judgment, physical custody transfer, disciplinary action, and legal disposal* firmly under accountable human control.

### A. Fully Automated Tasks (Deterministic Code — No Human Needed)
1. **EXIF / GPS / Camera Metadata Stripping** on every uploaded image prior to storage.
2. **Idempotency Deduplication** & offline queue background sync retries (`UUIDv7` keys).
3. **Deterministic Campus ID Card / Roll Number Lookup** (verified Roll No barcode/exact match → silent direct notification to owner's campus email/SMS — *note: physical desk ID verification still required for handover*).
4. **Notification Fan-Out & Escalation Timers** (Push → Email → Alternate SMS → Warden reminder; T+6h/T+11h deposit SLA nudges; T+48h ghost-report closure prompts).
5. **Pickup QR Generation, 60-Second TOTP Rotation, Expiry & Single-Use Invalidation** upon atomic `RELEASED` state commit.
6. **Optimistic Concurrency & Database Double-Release Locking** (`SELECT FOR UPDATE` + unique partial index).
7. **Rate Limiting, Velocity Throttling & Brute-Force Verification Lockouts** (max 2 verification attempts/item).
8. **Immutable Hash-Chain Audit Logging & Nightly Integrity Verification** of custody transitions.
9. **Scheduled Media Purges** (deleting sensitive vault card photos 7 days post-release; purging raw voice clips after 30 days; auto-expiring unconfirmed ghost drops after 48h).
10. **Nightly Campus ERP / LDAP User Status Sync** (`ACTIVE → ALUMNI_GRACE_90D`) and graceful failover to deterministic SQL matching when AI circuit breaker opens.

### B. AI-Assisted Tasks (AI Proposes / Scores / Redacts — Humans Confirm or Override)
1. **Multimodal Intake Auto-Fill:** Suggesting item category, color family, brand (only if confidence ≥ 0.70), and editable tags from photo or Telugu/Tenglish voice audio.
2. **Cross-Lingual Normalization & Translation:** Converting Telugu/Tenglish voice & text into canonical English search attributes + displaying bilingual side-by-side transcripts for Admins.
3. **Candidate Match Ranking & Scoring:** Computing top-K candidate pairs combining visual similarity, text semantics, color affinity, and campus walk-graph proximity.
4. **Automated Visual PII Detection & Redaction:** Detecting and blurring faces, Aadhaar/PAN/Debit cards, QR codes, and phone lock-screen notifications *(auto-applied defensively, with human reveal/override if needed)*.
5. **Blind Verification Question Drafting:** Generating neutral, non-leading verification questions from `sealed_attributes` and summarizing claimant answers vs. sealed facts into an **Admin Evidence Matrix** with contradiction red flags.
6. **Image Quality, Stock-Photo, Duplicate & NSFW Triage:** Nudging users on blurry photos; flagging probable stock screenshots, near-duplicate found reports, or unsafe content.
7. **Chat Extortion / Harassment & Insider Anomaly Flagging:** Detecting UPI/ransom demands in peer chat or suspicious release ratios by staff and pushing P0 alerts to Admin/CSO.
8. **Urgency & Hazard Auto-Tagging:** Detecting probable medical devices (`EpiPen`, `inhaler`), swollen batteries, or exam question papers to immediately quarantine/prioritize for human review.

### C. Human Approval Required (Mandatory Human-in-the-Loop Gate)
1. **Approving Ownership Claims for Medium & High-Value Items** (Tier-1 Admin reviews Evidence Matrix; **Dual-Admin Four-Eyes Approval** required for Critical items > ₹15,000, Passports, Jewellery, or Contested multi-claimant items).
2. **Physical Handover Verification at Security Desk:** Guard MUST physically inspect College/Govt ID, witness phone unlock / Bluetooth pairing / receipt check, and confirm live Pickup QR before clicking `RELEASED`.
3. **Merging or Un-merging Duplicate Found Reports** (to guarantee two genuinely identical phones `INC-01` aren't collapsed into one).
4. **Approving Low-Value Commodity Self-Inspection Sign-Outs** (Security supervises the 2-minute bottle/umbrella table check and scans student College ID).
5. **Authorizing Proxy Pickup for Critical Items** (> ₹25,000 or Passports) and approving Hold Extensions beyond 14 days.
6. **Releasing Quarantined Images** (when PII/NSFW redaction fails closed or detects sensitive documents) and **Downgrading False-Positive Contraband Flags** (CSO only).
7. **Revoking an Approved Claim or Handling Post-Release Disputes / Appeals** (Tier-2 Senior Admin).
8. **Disposing, Donating, or Returning Unclaimed Inventory** past retention TTL (Committee sign-off: Admin + Security Chief).

### D. Tasks That Must NEVER Be Automated Without Explicit Legal / Executive Authorization
1. **Auto-Releasing Any High-Value, Electronic, Financial, Key, or Identity Item** based purely on an AI confidence score—regardless of how high (even 99.9%).
2. **Auto-Publishing Unredacted Found-Item Photos, Hostel Room Numbers, ID Numbers, or Sealed Attributes** to public feeds or unverified claimants.
3. **Automated Disciplinary Penalties, Account Expulsion, or Police FIR Filing** against a student suspected of fraud, extortion, or delayed handover (AI flags; Dean/CSO decides).
4. **Automated Destruction / Charity Disposal of Government IDs, Passports, Academic Certificates, or High-Value Electronics** without documented Committee Sign-Off & statutory notice verification.
5. **Automated Access to / Inspection of Personal Digital Data** on found laptops, phones, or USB drives (strictly prohibited; violates privacy law and malware security policy).
6. **Automated Facial Recognition Tracking of Students** across campus CCTV cameras or automated geolocation tracking of finders' personal smartphones (severe privacy/surveillance overreach—explicitly out of scope without legal institutional mandate).
7. **Hard-Deleting Custody or Financial/Audit Records** (including on user account deletion requests while a legal hold or active custody obligation exists).

---

## 3. Feature Priority List (Deliverable 5)

### Tier 1: Essential MVP (Launch-Blocking — Campus Pilot Core)
*Built first to solve 80% of real recoveries safely with zero fraud/privacy disasters.*
1. **Campus SSO Login + Visitor/Guest Quick-Report (QR Web Form + SMS OTP).**
2. **Responsive Lightweight PWA (< 350KB) with English & Telugu UI Localization.**
3. **Blind Lost & Found Intake** with `public_metadata` vs `sealed_attributes` split + multi-zone/unknown location + Campus Slang Alias Gazetteer.
4. **Mandatory Server-Side EXIF Stripping + Basic PII/Card Redaction Pipeline (Fail-Closed Quarantine).**
5. **Security Desk Rapid Intake UI** (Photo + Asset Tag QR + Shelf-Bin assignment + Condition Pill + Multi-Desk Selector + Printable Daily Ledger).
6. **Hybrid Matching Engine v1** (Exact Roll No/ID fast-path + Deterministic Soft-SQL Matcher + Multilingual Text/Cross-Lingual Embeddings + Automated SQL Fallback when AI is down).
7. **Blind Claim Verification Workflow** (Admin side-by-side adjudication, rate-limited verification attempts, frozen lost-report snapshots, optimistic concurrency locking).
8. **Atomic Security Desk Handover** (Single-use 60s rotating Pickup QR + Physical College/Govt ID verification + Physical Unlock Checklist + Instant Release SMS/Email).
9. **Lost-Phone Paradox Support** (Mandatory Alternate Contact + Web/Walk-in Assisted Claim).
10. **Append-Only Hash-Chained Audit Log + Offline Draft Queue (IndexedDB + UUIDv7 Idempotency).**

### Tier 2: Important Features (Full 10,000-Student Campus Rollout)
*Built immediately post-pilot to handle scale bursts, voice inclusivity, and complex edge cases.*
1. **Telugu / English / Tenglish Voice-to-Structured-Report Intake (STT + LLM Normalization).**
2. **Multimodal Visual Embeddings + Image Quality Gate (Blur/Dark Nudge) + Stock/NSFW Filter.**
3. **Post-Fest / Exam Bulk Rapid-Intake Mode** (8-second continuous photo + QR roll scanning + overnight AI batch enrichment).
4. **Split / Contained-Item Bag Recovery (`1-to-Many` partial claims).**
5. **Four-Eyes Dual-Admin Approval** for Critical (> ₹15,000) & Contested Claims + Appeal/Recall Workflow.
6. **Authorized Proxy Pickup (OTP + Proxy ID) & Extended Hold / Warden Escalation (P0 Medical/Passport).**
7. **Security Shift-Handover Reconciliation Checklist & Inter-Desk Transfer Scan Tracking.**
8. **Masked Relay Chat (Low-Value Only) with AI Extortion/Harassment Guardrails + 12h High-Value Deposit SLA Enforcement.**
9. **Perishable/Hazmat & Contraband/Exam-Paper Restricted Quarantine Flows.**
10. **Retention Policy Engine + Committee Disposal Manifest Generator.**

### Tier 3: Advanced Features (Operational Maturity & Optimization)
1. **Pre-Registered Personal Belongings & Printable Campus QR Asset Stickers** (students pre-register laptop serial, charger, bottle QR stickers for instant owner lookup upon scan!).
2. **AI Discriminative Question Generator** (dynamically selects highest-entropy sealed differentiator when 5+ similar items match).
3. **Insider Collusion & Fraud-Ring Anomaly Detection Dashboard** (CSO integrity analytics).
4. **Campus ERP / Hostel / Library Automated Sync** (auto-routing library-barcoded books to Library Desk; alumni grace transition).
5. **Dedicated Lobby Kiosk Mode** (tablet kiosks at Library & Main Gate with auto-session wipe & voice intake).
6. **Interactive Campus Loss Heatmap & Analytics** (shows Campus Ops where thefts/losses spike—e.g., poorly lit Bus Bay or broken locker latch—for proactive physical fixes).

### Tier 4: Future Expansion (Multi-Campus & Ecosystem)
1. **Multi-Campus / University Network Federation** (shared shuttle buses, inter-college fest visitors, sister institutions).
2. **WhatsApp Business Bot & IVR Toll-Free Voice Channel** (report and check status directly via WhatsApp or phone call without opening any browser).
3. **Smart IoT Drop-Box Lockers** (PIN/QR-actuated smart compartments enabling 24x7 self-service pickup for verified low/medium-value items without waking night security).
4. **CEIR / Local Police E-Lost API Integration** (1-click export of verified campus theft/off-campus loss dossier to statutory portals).
5. **Smart Transit / City-Wide Partner Network** (linking nearby metro stations, bus depots, and college-town shops).

---

## 4. Role & Permission Matrix (Deliverable 6)

> **Segregation of Duties (SoD) Rule:** No single operational account below `Super-Admin` may simultaneously **intake physical custody**, **approve a high-value claim**, and **release physical custody** on the same item.

| Capability / Resource | Anonymous Guest | Verified Student / Staff | Sub-Desk Staff (Library/Hostel) | Security Desk Operator | Tier-1 Admin (Student Affairs) | Tier-2 Senior Admin / CSO | Super-Admin / Auditor |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Submit Found Report (Web/QR) | Yes (Rate-Limited) | Yes | Yes | Yes (Rapid/Bulk) | Yes | Yes | Read-Only |
| Submit Lost Report | Yes (SMS OTP) | Yes | Yes | Assisted Proxy | Assisted Proxy | Assisted Proxy | No |
| Browse Low-Value Blind Summary | No | Yes (Redacted) | Yes | Yes | Yes | Yes | Yes |
| Browse High/Med-Value Found Items | **NEVER** | **NEVER** | Own Desk Only | Own Desk Only | Assigned Queue | All Campus | Read-Only |
| View `sealed_attributes` | **NEVER** | **NEVER** | Masked (Intake Only) | Masked on Pickup | Yes (Audited) | Yes (Audited) | Yes (Audited) |
| View Unredacted PII Vault Media | **NEVER** | **NEVER** | **NEVER** | **NEVER** | Reveal w/ Reason | Reveal w/ Reason | Audit Only |
| Intake / Tag / Assign Shelf Bin | No | No | Own Desk | All Security Desks | No (SoD) | Override Only | No |
| Inter-Desk Custody Transfer Scan | No | No | Yes | Yes | No | Yes | No |
| Approve Low/Med-Value Claim | No | No | No | Low-Value Table Sign-Out | Yes | Yes | No |
| Approve High-Value / Contested Claim | No | No | No | **NEVER (SoD)** | 1st Approver | **2nd Approver (Required)** | No |
| Execute Physical Desk Handover | No | No | Own Desk (Low/Med) | Yes (All Tiers w/ Approval) | **NEVER (SoD)** | Emergency Override | No |
| Flag Contraband / Exam Paper | Yes (Report) | Yes (Report) | Yes (Quarantine) | Yes (Quarantine) | Escalate Only | **Full Vault Access** | Audit Only |
| Revoke Approval / Handle Appeals | No | File Appeal | No | Flag Dispute | Escalate | **Yes (Audited)** | Audit Only |
| Approve Unclaimed Disposal Manifest | No | No | No | No | Co-Sign #1 | **Co-Sign #2 (Required)** | Audit Only |
| Suspend User / Fraud Strikes | No | No | No | Flag Only | Temp Restrict | **Full Suspend** | Audit Only |
| Export Legal Audit Dossier | No | Own Data (DPDP) | No | No | No | **Yes (Watermarked)** | **Yes (Read-Only)** |
| Delete / Modify Audit Logs | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER (Immutable)** |
