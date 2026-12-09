# RECLAIMAI — Complete Product & Systems Engineering Blueprint

> **Status:** Pre-Code Architecture & Operational Discovery Complete (Zero code written yet, per instructions).
> **Target Deployment:** Real residential + day-scholar college campus (**10,000 students, 500 faculty/staff, daily visitors, multi-desk campus security**).

---

## Executive Critical Review: The 5 Brutal Truths of Campus Lost & Found

Before building RECLAIMAI, our engineering team stress-tested naive "AI Lost & Found" ideas against real college operations. Five conclusions reshape the entire architecture:

1. **A public photo feed of found items is a security disaster.** Showing photos or distinguishing marks publicly enables effortless claim-from-listing fraud (`INC-11`), exposes hostel room numbers on keys (`INC-29`), leaks Aadhaar/ATM cards (`INC-13`), and enables stalking (`PROB-12`). **Solution:** *Zero-Leak Blind Matching* — valuable items are never publicly browsable; ownership is verified via encrypted `sealed_attributes`.
2. **Expecting finders to install an app and fill 10 fields will fail.** Over half of campus recoveries come from rushed students, bus drivers, janitors, and visitors (`Persona 3`, `Persona 5`). **Solution:** *Zero-Signup QR Guest Web Form (15s)*, *Telugu/English/Tenglish Voice Intake*, *Physical Drop Boxes*, and an *8-second Security Desk Bulk Intake Mode*.
3. **AI cannot—and must never—auto-approve ownership.** Two black Samsung S24 phones (`INC-01`) or 19 Casio calculators (`INC-43`) score >94% visual similarity, and vision models hallucinate brands on blurry night photos (`INC-03`, `PROB-22`). **Solution:** Hybrid deterministic + semantic AI narrows candidates and flags contradictions; *accountable humans* approve claims and Security verifies physical ID + live unlock/pairing.
4. **The Lost-Phone Paradox breaks standard auth/alerts.** Sending a match SMS/OTP to the exact phone sitting locked in the Security Desk fails (`PROB-31`). **Solution:** Mandatory Alternate Recovery Contact (Campus Email + Friend/Parent Phone) + Web/Walk-In Assisted Claim.
5. **Over-engineered microservices + hard AI dependencies will break on Fest Night.** **Solution:** A resilient **Modular Monolith + PostgreSQL 16 (`pgvector` + `pg_trgm`) + Transactional Outbox** that runs 100% of core intake, fail-closed PII quarantine, deterministic SQL fallback matching, and atomic desk handovers even if external AI services go completely offline (`INC-34`).

---

## Complete Deliverables Index (Steps 1–6 & Deliverables 1–12)

| Document | Covers (Steps & Deliverables) | Key Highlights |
| :--- | :--- | :--- |
| **[01-product-requirements-document.md](./01-product-requirements-document.md)** | **Deliverable 1 (PRD)**, **Step 5 (Automation Matrix A–D)**, **Deliverable 5 (4-Tier Priorities)**, **Deliverable 6 (RBAC & SoD Matrix)** | Executive critique of impractical ideas, FR/NFRs, SLAs, strict A/B/C/D automation boundaries, MVP→Future tiers, Segregation of Duties. |
| **[02-real-world-simulation-report.md](./02-real-world-simulation-report.md)** | **Step 1 (10 User Personas)**, **Step 2 (55 Campus Incidents)**, **Deliverable 2 (Simulation Report)** | All 10 realistic personas simulated end-to-end; 55 incidents (`INC-01`–`INC-55`) covering all 15 item categories & all 19 mandatory difficult cases with traceability matrix. |
| **[03-edge-cases-and-solution-design.md](./03-edge-cases-and-solution-design.md)** | **Step 3 (35 Unseen Problems)**, **Step 4 (9-Dimension Solutions)**, **Deliverable 3 (Edge-Case Matrix)** | 35 concrete operational/fraud/privacy/AI/scale problems (`PROB-01`–`PROB-35`) + complete 9-dimension solutions (`UA/AR/BV/AI/AD/SC/NR/RP/FH`) for all 19 difficult cases and all 35 problems. |
| **[04-user-journeys.md](./04-user-journeys.md)** | **Deliverable 4 (User Journey Diagrams)** | 4 Mermaid diagrams: Blind-Match & High-Value Handover Sequence, Inclusive Multi-Channel/Offline Flow, Contested/Recall Adjudication, and Full Item Lifecycle State Machine. |
| **[05-system-and-database-architecture.md](./05-system-and-database-architecture.md)** | **Deliverable 7 (System Architecture)**, **Deliverable 8 (Database Requirements)** | Modular Monolith + Async Worker architecture diagram, 3-bucket Fail-Closed media pipeline, full ER diagram, PostgreSQL 16 + `pgvector` schema, anti-double-release unique indexes, hash-chained audit ledger. |
| **[06-ai-and-security-architecture.md](./06-ai-and-security-architecture.md)** | **Deliverable 9 (AI Architecture)**, **Deliverable 10 (Security & Privacy)** | 4-stage local-PII-redaction + Telugu/Tenglish multimodal pipeline, adaptive weighted matching formula, circuit-breaker SQL fallback, STRIDE threat model, India DPDP Act 2023 compliance, BadUSB/AirTag/Extortion SOPs. |
| **[07-testing-strategy-and-roadmap.md](./07-testing-strategy-and-roadmap.md)** | **Deliverable 11 (Testing Strategy)**, **Deliverable 12 (Development Roadmap)** | Concurrency/SoD/Zero-Leak CI gates, 300-pair Telugu & PII AI eval benchmarks, red-team fraud & chaos drills, campus UAT pilot, 4-phase rollout roadmap + pre-code sign-off checklist. |
