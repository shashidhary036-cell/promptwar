# RECLAIMAI — User Journey Diagrams (Deliverable 4)

All core operational journeys below reflect our **Zero-Leak Blind Matching**, **Security-Custody-First**, **Bilingual (Telugu/English)**, and **Offline/AI-Degraded Resilience** architecture.

---

## Journey 1: Blind-Match Discovery, Verification & High-Value Handover (End-to-End)

```mermaid
sequenceDiagram
    actor Finder as Finder (Student / Guest)
    actor Security as Security Desk Guard
    participant App as RECLAIMAI Backend & AI
    actor Owner as Owner (Student / Staff)
    actor Admin as Admin (Tier-1 / Tier-2)

    Finder->>Security: Drops Found iPhone at Main Gate Desk
    Security->>App: Rapid Intake (2 photos + Asset Tag REC-4812 + Shelf SAFE-1)
    App->>App: Strip EXIF + Redact Lock-Screen PII (Fail-Closed)
    App->>App: Store public_metadata = HIDDEN, encrypt sealed_attributes
    App-->>Finder: Digital Custody Clearance Receipt (Liability Cleared)

    Owner->>App: Submits Lost Report (Alternate Contact + Multi-Zone + Marks)
    App->>App: Freeze original Lost Report snapshot + Hybrid Match Sweep
    App-->>Owner: Private Alert on Campus Email + Alternate Phone ("Potential Match")
    Note over Owner,App: ZERO found-item photos or sealed clues shown!

    Owner->>App: Answers Blind Verification Challenge (IMEI last-4, wallpaper, case mark)
    App->>App: Rate-limit check (<= 2 tries) + AI Evidence Matrix vs sealed_attributes
    App->>Admin: Route to P0/P1 Triage Queue (with mismatch red flags)

    Admin->>App: Reviews side-by-side matrix (Dual-Admin if Critical/Contested)
    Admin->>App: Approves Claim -> Issues 24h Live Rotating Pickup QR
    App-->>Owner: Pickup Pass (Desk Location + Required Physical Proof: Unlock Phone)

    Owner->>Security: Shows Rotating Pickup QR + Physical College ID
    Security->>App: Scans QR + Scans College ID + Asset Tag REC-4812
    Owner->>Security: Unlocks phone screen in front of Guard
    Security->>App: Ticks DEVICE_UNLOCK_VERIFIED + Signature -> Commit RELEASED
    App->>App: Atomic DB Lock + Hash-Chained Audit Log + Invalidate QR
    App-->>Owner: Instant Release Confirmation ("Not you? Tap Emergency Dispute")
    App-->>Finder: Anonymous Thank-You ("Item #4812 returned! +10 Campus Karma")
```

---

## Journey 2: Inclusive Multi-Channel Intake (Telugu Voice, Guest QR, Bulk Fest & Offline)

```mermaid
flowchart TD
    Start["Person Finds or Loses Item on Campus"] --> Channel{"Which User Channel?"}

    Channel -->|"Student / Staff App (PWA)"| Lang["Select Language: English or Telugu"]
    Channel -->|"Reluctant / Visitor (No App)"| QR["Scan Corridor Poster QR -> Zero-Signup Web Form"]
    Channel -->|"Low-Tech / No Smartphone"| Desk["Walk to Security / Library Desk (Staff Assisted)"]
    Channel -->|"Post-Fest 100+ Items"| Bulk["Security Bulk Rapid-Intake Mode (8 sec/item)"]

    Lang --> InputMode{"Input Mode?"}
    InputMode -->|"Voice (Telugu / Tenglish / English)"| Voice["Record 15s Voice Note"]
    InputMode -->|"Photo + Quick Form"| Photo["Take Photo -> On-Device Blur/Light Check"]

    Voice --> NetCheck{"Internet Available?"}
    Photo --> NetCheck
    QR --> NetCheck
    Desk --> SyncAPI["Submit with UUIDv7 Idempotency Key"]
    Bulk --> NetCheck

    NetCheck -->|"Offline (Basement / Fest)"| OfflineQ["Save to IndexedDB Queue + Compress Images"]
    OfflineQ -->|"Signal Restored"| SyncAPI
    NetCheck -->|"Online"| SyncAPI

    SyncAPI --> DB["Persist Core Record Immediately (< 500ms)"]
    DB --> Outbox["Transactional Outbox -> Async Enrichment Worker"]

    Outbox --> AIState{"AI Services Healthy?"}
    AIState -->|"Yes"| AIPipe["EXIF Strip -> PII Redact -> STT/Normalize -> Embeddings -> Hybrid Match"]
    AIState -->|"Degraded / Down"| Fallback["Quarantine Unredacted Media + Deterministic SQL/Trigram Fallback Match"]
```

---

## Journey 3: Contested Ownership & Admin Error Recall Flow

```mermaid
flowchart TD
    Found["1 Found AirPods Pro in Security Custody"] --> C1["Claimant A submits blind proof"]
    Found --> C2["Claimant B submits blind proof"]
    Found --> C3["Claimant C submits vague fishing claim"]

    C1 --> Contested["State Locked: UNDER_CONTESTED_REVIEW"]
    C2 --> Contested
    C3 --> Contested

    Contested --> AI["AI Compares All 3 Blind Answers Against sealed_attributes"]
    AI --> FlagC["Claimant C Flagged: Contradictions + High Fishing Risk"]
    AI --> Matrix["Generate Side-by-Side Evidence Matrix (Redacting Cross-Claimant IDs)"]

    Matrix --> Dual{"Tier-1 + Tier-2 Dual Admin Review"}
    Dual -->|"Tie / Indistinguishable"| InPerson["Schedule Staggered In-Person Verification (Bluetooth Auto-Pair / Invoice)"]
    Dual -->|"Clear Winner (e.g. Claimant A)"| Approve["Atomic DB Lock: Approve Claimant A, Neutral Close B & C"]

    InPerson --> Approve
    Approve --> Pickup["Claimant A Collects via Live QR + Physical ID"]

    Pickup --> Dispute{"True Owner Files Post-Release Appeal?"}
    Dispute -->|"No"| Closed["Case Closed + Sensitive Vault Auto-Purged in 7d"]
    Dispute -->|"Yes (With Receipt / IMEI Proof)"| Recall["Tier-2 Admin Opens Mistaken-Handover Recall"]
    Recall --> Summon["Security Contacts Verified Recipient (Logged Roll No + Signed Receipt)"]
    Summon --> Reissue["Item Retrieved -> Re-Verified -> Reissued to True Owner (Audit Logged)"]
```

---

## Journey 4: Found-Item Physical & Digital Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> UNCONFIRMED_DROP: Anonymous / Guest Drop Report
    [*] --> WITH_FINDER: Authenticated Student Report (SLA Timer Starts)
    [*] --> IN_SECURITY_CUSTODY: Direct Security Desk Intake

    UNCONFIRMED_DROP --> IN_SECURITY_CUSTODY: Guard Sweeps & Scans Asset Tag
    UNCONFIRMED_DROP --> ARCHIVED_GHOST: No Physical Item After 48h

    WITH_FINDER --> IN_SECURITY_CUSTODY: Finder Deposits at Desk (Receipt Issued)
    WITH_FINDER --> SLA_BREACH_ESCALATED: Unreturned Past 12h (High-Val) / 48h (Med)
    WITH_FINDER --> RELEASED: Low-Value Confirmed Handoff
    SLA_BREACH_ESCALATED --> IN_SECURITY_CUSTODY: Security Retrieves Item

    IN_SECURITY_CUSTODY --> IN_TRANSIT_INTER_DESK: Sub-Desk Scan-Out to Runner
    IN_TRANSIT_INTER_DESK --> IN_SECURITY_CUSTODY: Central Desk Scan-In ACK

    IN_SECURITY_CUSTODY --> RESTRICTED_VAULT: Contraband / Exam Paper / P0 Hazard
    IN_SECURITY_CUSTODY --> CLAIM_UNDER_REVIEW: 1st Blind Claim Submitted
    CLAIM_UNDER_REVIEW --> UNDER_CONTESTED_REVIEW: > 1 Competing Claim

    CLAIM_UNDER_REVIEW --> APPROVED_FOR_PICKUP: Admin Approves (Dual if Critical)
    UNDER_CONTESTED_REVIEW --> APPROVED_FOR_PICKUP: Dual Admin Selects Winner
    CLAIM_UNDER_REVIEW --> IN_SECURITY_CUSTODY: Claim Rejected

    APPROVED_FOR_PICKUP --> EXTENDED_HOLD: Owner Unavailable (Hold / Proxy Set)
    EXTENDED_HOLD --> APPROVED_FOR_PICKUP: Owner Returns & Refreshes QR
    APPROVED_FOR_PICKUP --> RELEASED: Atomic Desk Scan + Physical ID + Unlock Proof

    RELEASED --> DISPUTED_RECALL: Post-Release Appeal Filed
    DISPUTED_RECALL --> IN_SECURITY_CUSTODY: Item Recalled by Security

    IN_SECURITY_CUSTODY --> ELIGIBLE_FOR_DISPOSAL: Past Retention TTL (30/60/90/180d)
    ELIGIBLE_FOR_DISPOSAL --> DISPOSED_ARCHIVED: Committee Dual-Signed Disposal Manifest
    RELEASED --> [*]
    DISPOSED_ARCHIVED --> [*]
```
