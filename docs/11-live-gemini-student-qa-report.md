# ReclaimAI — Live-Gemini Student Workflow QA Report

> **Test Suite:** `backend/src/tests/studentWorkflowGemini.test.ts` (`npm --prefix backend run test:e2e-gemini`)
> **AI Runtime Tested:** Real **Google Gemini `gemini-2.5-flash`** (`@google/genai`, key loaded from git-ignored `backend/.env`, never printed) + real Express HTTP API + isolated on-disk PostgreSQL (`@electric-sql/pglite`).
> **Controlled Fictional Data Only:** Fictional students (`Aarav Nair / 24QA1001`, `Diya Sharma / 24QA1002`, `Rohan Impostor / 24QA1003`, `Meera Rao / 24QA1004`, `Siddharth Sen / 24QA1005`), fictional brand names (`FictionalCraft`, `SoundPod`, `MountainPeak`, `UrbanMini`), synthetic harmless PNG images (zero PII).

---

## 1. Executive Summary

| Run | Passed | Failed | Highlights |
| :--- | :---: | :---: | :--- |
| **Baseline Run (Pre-Fix)** | 14 / 16 | **2** (`S-14`, `S-15`) | Live Gemini Vision & Text succeeded (`99% HYBRID_AI`, `imgSim=94%`, `descSim=85%`, Telugu `97% HYBRID_AI`). **Uncovered 1 genuine verification bug (`S-14`)** and 1 test-expectation mismatch (`S-15`). |
| **Post-Fix Re-Execution** | **16 / 16** | **0** | Fixed `verificationEngine.ts` placeholder bug; verified **16/16 PASS** (`test:e2e-gemini`) + **10/10 PASS** (`test:fraud` regression) + **`0` TS build errors**. |

---

## 2. Genuine Bug Discovered & Fixed (With Reproduction Steps)

### Bug #1 (`S-14` Baseline Failure) — Optional `sealedInnerContents` Default (`"Recorded at intake"`) Broke Blind Verification for True Owners

- **Severity:** **High** (Legitimate owners could fail verification when finders left the optional inner-contents field blank.)
- **Observed Failure:** In `S-14`, two fictional students submitted accurate answers describing the true private marks of a found earbuds case (`"Tiny red paint dot on hinge and right tip is small size."`), yet the second claimant received `FAILED_ATTEMPT` instead of `CONTESTED`.
- **Exact Reproduction Steps:**
  1. Submit `POST /api/found-items` with `category: "Earbuds"`, `sealedDistinguishingMarks: "Tiny red paint dot on hinge and right tip is small size."`, and omit optional `sealedInnerContents` (Zod defaulted it to `"Recorded at intake"`).
  2. Call `POST /api/matches/:id/confirm-interest` to generate verification questions.
  3. Because the truthy string `"Recorded at intake"` passed `params.sealedInnerContents || params.sealedMarks` in `backend/src/services/verificationEngine.ts`, both `INNER_CONTENTS` and `GENERAL_CONTENTS` questions stored `"Recorded at intake"` as their private expected answer instead of `sealedMarks`.
  4. When the true owner submitted `"Red dot on hinge and small right earbud tip."`, token validation scored `0/2` (`ALL_INCORRECT` → `FAILED_ATTEMPT`).
- **Fix Applied (`backend/src/services/verificationEngine.ts`):**
  - Normalized placeholder values (`"Recorded at intake"`, `"None"`, `"N/A"`, `"Not applicable"`, `"Unspecified"`) to empty string `""` before generating expected hints, so questions fall back cleanly to `sealedMarks` / `combinedHint`. Also expanded physical-mark detection regex to recognize `dot`, `paint`, and `hinge`.
- **Re-Execution Proof:** `S-14` re-ran and **PASSED** (`Both owners matched; competing 2nd claim locked to CONTESTED (no auto-handover)`), and all 10 tests in `npm --prefix backend run test:fraud` continued passing **10 / 10**.

### Test Assertion Note (`S-15` Baseline)
- In `S-15`, re-submitting with the **exact same** `idempotencyKey` intentionally returned `HTTP 200` (`deduplicated: true`, same `item.id` — safe network-retry behavior), whereas a duplicate submission with a **new** `idempotencyKey` and identical item within 10 minutes returns `HTTP 409`. Updated `S-15` to assert **both** behaviors (`200` idempotent retry + `409` duplicate rejection + `possibleDuplicateOf` cross-finder warning); re-ran and **PASSED**.

---

## 3. Complete Executed Scenario Results (16 Automated Checks Covering All 19 Prompt Scenarios)

| ID | Scenario | Status | Actual Executed Result |
| :--- | :--- | :---: | :--- |
| **S-01** | Student reports lost black wallet with description & synthetic PNG image | **PASS** | `LR-2026-6635` created; private clue (`ZEBRA-7741`) verified absent from `/api/lost-items/public`; `lost-wallet.png` analyzed by **LIVE `GEMINI_AI`** (`colour="Black"`, `cat="Wallet"`). |
| **S-02/03** | Second student reports found black wallet with PNG image + **LIVE Gemini** analyses both | **PASS** | `REC-2026-76997` verified hidden from `/api/found-items/public` (zero-leak); `found-wallet.png` analyzed by **LIVE `GEMINI_AI`** (`colour="Black"`, `cat="Wallet"`). |
| **S-04/05** | Matching engine ranks match with live Gemini signals & safe explanations | **PASS** | **`Score=99%` (`HIGH_PRIORITY`, `engine=HYBRID_AI`, `imgSim=94%`, `descSim=90%`, `isFallback=false`)**. Live Gemini reason: *"Both items are black leather wallets with border stitching found in the same Central Library location."* Zero private clues in payload. |
| **S-06** | Owner receives match notification | **PASS** | Persisted `[P0] "Potential Match (99%) — Black Leather Bi-Fold Wallet"` in PostgreSQL `notifications`. |
| **S-07/08** | Private-clue blind questions + incorrect impostor answers blocked | **PASS** | Zero-leak questions confirmed (`ZEBRA-7741` & `brass star` absent); impostor `Rohan Impostor` failed (`FAILED_ATTEMPT`); desk handover strictly blocked (`HTTP 409`). |
| **S-09** | Correct verification follows safe Four-Eyes Admin workflow (AI never auto-approves) | **PASS** | `CLM-2026-2557` routed `UNDER_REVIEW → AWAITING_2ND_APPROVAL → APPROVED_FOR_PICKUP` via human Admin Four-Eyes approval (never auto-approved by Gemini). |
| **S-10** | Custody recording, atomic desk handover & owner confirmation | **PASS** | Staff logged bin `VAULT-W12` (`IN_SECURITY_CUSTODY`) → atomic handover `11cf59bb` (`RELEASED`) → owner confirmed receipt (`Workflow RETURNED`). |
| **S-11** | Reports without images | **PASS** | Matched silver Casio watch at **`99%`** with `imageSimilarity=null` (remaining weights cleanly renormalized). |
| **S-12** | Telugu & Tenglish descriptions matching English found item | **PASS** | Baseline run: **Telugu `97%` (`HYBRID_AI` live Gemini)** + Tenglish `99%` (`SQL_FALLBACK`). Post-fix run under back-to-back free-tier RPM load: Telugu `96%` + Tenglish `99%` (seamless `SQL_FALLBACK` with zero user failure). |
| **S-13** | Similar-looking items & brand/colour discrimination | **PASS** | Exact brand black Dell charger ranked **#1 (`99%`)** cleanly above similar black Lenovo charger (`44%`). |
| **S-14** | Multiple potential owners | **PASS** | Both owners matched on black earbuds; 2nd competing claim locked to **`CONTESTED`** (no auto-handover). *(Fixed genuine bug above.)* |
| **S-15** | Duplicate reports (same-user + cross-finder) | **PASS** | Same `idempotencyKey` retry → `HTTP 200` (same ID, zero duplicate row); new-key duplicate within 10 min → `HTTP 409`; cross-finder duplicate within 2h flagged `possibleDuplicateOf=REC-2026-99909`. |
| **S-16** | Low-confidence matches (`< 60%`) | **PASS** | Conflicting green leather sling vs red hiking backpack capped at `44%` (`LOW_PRIORITY`, `canClaimDirectly=false`); direct claim blocked (`HTTP 400`). |
| **S-17** | Gemini API quota error (`HTTP 429`) | **PASS** | Classified as `QUOTA_RATE_LIMIT` (`retryable=true`) and degrades cleanly to fallback without breaking student submission. |
| **S-18** | Missing `GEMINI_API_KEY` | **PASS** | `/api/health` reports `aiMode="SQL_FALLBACK"`; image upload returns `FALLBACK_LOCAL_HEURISTIC` (`mainColour="Unverified"`, zero fabricated attributes). |
| **S-19** | Database failure | **PASS** | `/api/health` returns `HTTP 503 (degraded)`; API returns `HTTP 500` sanitized JSON with zero SQL or stack-trace leakage. |

---

## 4. Security & Operational Observations
- **Privacy Guarantee Held 100%:** Private clues (`ZEBRA-7741`, brass star charm) never appeared in `/api/lost-items/public`, `/api/found-items/public`, `/api/matches`, or verification question prompts.
- **No AI Auto-Approval:** Even with a `99%` live Gemini `HYBRID_AI` match and `ALL_CORRECT` answers, the valuable wallet strictly required two-stage human Admin approval (`Four-Eyes`) before Pickup QR activation.
- **Free-Tier RPM Reality Observed Live:** Running multiple live Gemini Vision + Text requests within 60 seconds occasionally hits Google's free-tier rate/demand limits (`429`/`503`). Because `geminiClient.ts` retries transient `503` spikes and all services degrade transparently to `SQL_FALLBACK`, students experience **zero crashes or lost reports** even during free-tier quota bursts.
