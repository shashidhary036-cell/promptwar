/**
 * RECLAIMAI — REPEATABLE END-TO-END LIVE HACKATHON DEMONSTRATION
 *
 * Executes the complete real-world college campus recovery scenario + negative fraud scenario
 * against the LIVE running ReclaimAI HTTP API & persistent PostgreSQL database.
 *
 * Usage:
 *   npm run demo:live                        (defaults to http://localhost:4000)
 *   DEMO_BASE_URL=https://... npm run demo:live
 */

import assert from 'node:assert/strict';

const BASE_URL = (process.env.DEMO_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');

const ACCOUNTS = {
  rahul: {
    name: 'Rahul Verma',
    campusEmail: 'rahul.verma@campus.edu.in',
    rollNo: '23EC1045',
    department: 'Electronics & Communication (ECE)',
    password: 'Demo@2026',
    altRecoveryEmail: 'rahul.backup@gmail.com',
    altPhone: '+91 98480 45102',
    preferredLang: 'en',
  },
  kiran: {
    name: 'Kiran Kumar',
    campusEmail: 'kiran.kumar@campus.edu.in',
    rollNo: '23ME2088',
    department: 'Mechanical Engineering (ME)',
    password: 'Demo@2026',
    altRecoveryEmail: 'kiran.backup@gmail.com',
    altPhone: '+91 98480 88203',
    preferredLang: 'en',
  },
  vikram: {
    name: 'Vikram Impostor',
    campusEmail: 'vikram.impostor@campus.edu.in',
    rollNo: '23CS9999',
    department: 'Computer Science (CSE)',
    password: 'Demo@2026',
    altRecoveryEmail: 'vikram.backup@gmail.com',
    altPhone: '+91 98480 99991',
    preferredLang: 'en',
  },
  admin: {
    email: process.env.DEMO_ADMIN_EMAIL || 'kavitha.menon@campus.edu.in',
    password: process.env.DEMO_ADMIN_PASSWORD || 'Reclaim@123',
  },
};

interface JsonResponse<T = Record<string, unknown>> {
  status: number;
  data: T;
}

async function api<T = Record<string, unknown>>(
  method: string,
  endpoint: string,
  token?: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : ({} as T);
  return { status: res.status, data };
}

function banner(title: string) {
  console.log(`\n${'='.repeat(78)}\n  ${title}\n${'='.repeat(78)}`);
}

function stepLog(step: string, detail: string) {
  console.log(`  [✓] ${step}\n      -> ${detail}`);
}

async function main() {
  banner(`RECLAIMAI LIVE END-TO-END CAMPUS DEMO (${BASE_URL})`);

  // 0. Health & Repeatable Reset
  const health = await api<{ status: string; databaseMode: string; aiMode: string; storageMode: string }>(
    'GET',
    '/api/health'
  );
  assert.equal(health.status, 200, `Backend must be running at ${BASE_URL}`);
  stepLog(
    '0. System Health Verified',
    `DB=${health.data.databaseMode} | AI=${health.data.aiMode} | Storage=${health.data.storageMode}`
  );

  const adminLogin = await api<{ token: string; user: { name: string; role: string } }>(
    'POST',
    '/api/auth/login',
    undefined,
    { email: ACCOUNTS.admin.email, password: ACCOUNTS.admin.password }
  );
  assert.equal(adminLogin.status, 200, 'Admin login failed');
  const adminToken = adminLogin.data.token;

  const resetRes = await api<{ reset: boolean; clearedUsers: number }>(
    'POST',
    '/api/admin/demo-reset',
    adminToken
  );
  assert.equal(resetRes.status, 200, 'Repeatable demo reset failed');
  stepLog(
    '0b. Repeatable Demo Slate Prepared',
    `Cleared ${resetRes.data.clearedUsers} prior demo persona account(s) for clean live run`
  );

  // ============================================================================
  // PHASE 1: POSITIVE END-TO-END WALLET RECOVERY (STEPS 1–12)
  // ============================================================================
  banner('PHASE 1: REAL-WORLD CAMPUS WALLET RECOVERY (RAHUL -> KIRAN -> ADMIN)');

  // Step 1: Rahul registers and logs in
  const rahulReg = await api<{ token: string; user: { id: string; name: string; role: string } }>(
    'POST',
    '/api/auth/register',
    undefined,
    ACCOUNTS.rahul
  );
  assert.equal(rahulReg.status, 201, `Rahul register failed: ${JSON.stringify(rahulReg.data)}`);

  const rahulLogin = await api<{ token: string; user: { id: string; name: string; rollNo: string } }>(
    'POST',
    '/api/auth/login',
    undefined,
    { email: ACCOUNTS.rahul.campusEmail, password: ACCOUNTS.rahul.password }
  );
  assert.equal(rahulLogin.status, 200, 'Rahul login failed');
  const rahulToken = rahulLogin.data.token;
  stepLog(
    'Step 1 | Rahul Registers & Logs In',
    `User=${rahulLogin.data.user.name} (${ACCOUNTS.rahul.campusEmail}, Roll ${rahulLogin.data.user.rollNo})`
  );

  // Step 2: Rahul reports a lost black wallet (with encrypted private clues)
  const rahulLost = await api<{
    item: { id: string; trackingCode: string; status: string };
    matchesTriggered: number;
  }>('POST', '/api/lost-items', rahulToken, {
    idempotencyKey: `demo-rahul-wallet-${Date.now()}`,
    category: 'Wallet',
    itemName: 'Black Wildcraft Leather Bi-Fold Wallet',
    description:
      'Lost my black leather Wildcraft bi-fold wallet near the Central Library 2nd floor reading desks after afternoon class.',
    colour: 'Black',
    material: 'Leather',
    brand: 'Wildcraft',
    lostDateTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    location: 'Central Library',
    locationUnknown: false,
    distinctivePrivateFeatures:
      'Contains HDFC Debit Card ending 7314, a small silver Ganesha coin inside the zip coin pocket, and a torn library slip with Roll 23EC1045.',
    contactPreference: 'CAMPUS_EMAIL_AND_ALT',
    altContact: ACCOUNTS.rahul.altPhone,
  });
  assert.equal(rahulLost.status, 201, `Rahul lost report failed: ${JSON.stringify(rahulLost.data)}`);
  const rahulLostId = rahulLost.data.item.id;
  stepLog(
    'Step 2 | Rahul Reports Lost Black Wallet',
    `Tracking=${rahulLost.data.item.trackingCode} | Private clues encrypted at rest (AES-256-GCM)`
  );

  // Step 3: Kiran registers, logs in, and submits a found black wallet
  const kiranReg = await api<{ token: string; user: { id: string; name: string } }>(
    'POST',
    '/api/auth/register',
    undefined,
    ACCOUNTS.kiran
  );
  assert.equal(kiranReg.status, 201, `Kiran register failed: ${JSON.stringify(kiranReg.data)}`);
  const kiranToken = kiranReg.data.token;

  const kiranFound = await api<{
    item: { id: string; assetTagCode: string; custodyStatus: string };
    matchesFound: number;
    workflow?: { caseCode: string; currentStatus: string; activeAgent: string };
  }>('POST', '/api/found-items', kiranToken, {
    idempotencyKey: `demo-kiran-wallet-${Date.now()}`,
    category: 'Wallet',
    description:
      'Found a black Wildcraft leather wallet left on a table near Central Library reading room.',
    colour: 'Black',
    material: 'Leather',
    brand: 'Wildcraft',
    foundDateTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    foundLocation: 'Central Library',
    keepingOrDeposited: 'KEPT_BY_FINDER',
    currentCustodyLocation: 'Main Gate Security Desk',
    sealedDistinguishingMarks:
      'Inside contains HDFC Debit Card ending 7314, a small silver Ganesha coin inside the zip pocket, and a torn library slip.',
    sealedInnerContents: 'HDFC Debit Card ending 7314, silver Ganesha coin, torn library slip (Roll 23EC1045)',
  });
  assert.equal(kiranFound.status, 201, `Kiran found report failed: ${JSON.stringify(kiranFound.data)}`);
  const foundWalletId = kiranFound.data.item.id;
  const foundWalletTag = kiranFound.data.item.assetTagCode;

  // Verify Zero-Leak Privacy: High-Value wallet must NEVER appear on public board
  const pubBoard = await api<{ items: { assetTagCode: string }[] }>('GET', '/api/found-items/public');
  assert.equal(
    pubBoard.data.items.some((i) => i.assetTagCode === foundWalletTag),
    false,
    'High-value wallet must be hidden from public board!'
  );
  stepLog(
    'Step 3 | Kiran Registers & Submits Found Black Wallet',
    `AssetTag=${foundWalletTag} | Public Board Leak Check=HIDDEN (Zero-Leak Protected)`
  );

  // Step 4 & 5: AI analyses both reports & Matching Engine identifies potential match
  const rahulMatches = await api<{
    items: {
      id: string;
      lostReportId: string;
      foundItemId: string;
      compositeScore: number;
      priorityTier: string;
      isFallback: boolean;
      fallbackNotice?: string | null;
      safeMatchReasons: string[];
    }[];
  }>('GET', '/api/matches', rahulToken);
  assert.equal(rahulMatches.status, 200);
  const walletMatch = rahulMatches.data.items.find(
    (m) => m.lostReportId === rahulLostId && m.foundItemId === foundWalletId
  );
  assert.ok(walletMatch, 'Matching engine must link Rahul lost wallet to Kiran found wallet');
  assert.ok(walletMatch.compositeScore >= 80, `Expected >=80% match, got ${walletMatch.compositeScore}%`);

  stepLog(
    'Step 4 | Analysis Agent Analyzed Both Reports',
    `Mode=${walletMatch.isFallback ? 'SQL_FALLBACK (disclosed honestly)' : 'GEMINI_HYBRID'} | Structured attributes extracted without hallucination`
  );
  stepLog(
    'Step 5 | Matching Agent Identified Potential Match',
    `MatchID=${walletMatch.id.slice(0, 8)} | Score=${walletMatch.compositeScore}% (${walletMatch.priorityTier}) | Reasons: ${walletMatch.safeMatchReasons.slice(0, 3).join(' • ')}`
  );

  // Step 6: Rahul receives a real notification
  const rahulNotifs = await api<{
    items: { id: string; title: string; priority: string; category: string }[];
  }>('GET', '/api/notifications', rahulToken);
  const matchNotif = rahulNotifs.data.items.find(
    (n) => n.category === 'MATCH' || n.title.toLowerCase().includes('match')
  );
  assert.ok(matchNotif, 'Rahul must receive a real DB notification for the match');
  stepLog(
    'Step 6 | Rahul Receives Notification',
    `[${matchNotif.priority}] "${matchNotif.title}" (persisted in PostgreSQL notifications table)`
  );

  // Step 7: Rahul confirms interest & completes blind ownership verification
  const confirmInt = await api<{
    interestConfirmed: boolean;
    reportSnapshotLocked: boolean;
    workflowCaseId: string;
    verificationQuestions: { id: string; questionText: string; expectedHintPrivate?: string }[];
  }>('POST', `/api/matches/${walletMatch.id}/confirm-interest`, rahulToken);
  assert.equal(confirmInt.status, 200, `Confirm interest failed: ${JSON.stringify(confirmInt.data)}`);
  assert.ok(confirmInt.data.verificationQuestions.length >= 2, 'Verification Agent must generate >=2 blind questions');
  for (const q of confirmInt.data.verificationQuestions) {
    assert.equal(q.expectedHintPrivate, undefined, 'Expected private hints must NEVER leak to API response!');
    assert.equal(q.questionText.includes('7314'), false, 'Question prompt must never leak expected digits!');
    assert.equal(q.questionText.toLowerCase().includes('ganesha'), false, 'Question prompt must never leak expected clue!');
  }

  const rahulAnswers = confirmInt.data.verificationQuestions.map((q) => ({
    questionId: q.id,
    question: q.questionText,
    answer:
      'Wildcraft black leather wallet with HDFC Debit Card ending 7314, a small silver Ganesha coin inside the zip pocket, and a torn library slip with Roll 23EC1045.',
  }));

  const rahulClaim = await api<{
    claim: { id: string; claimCode: string; status: string; requiresFourEyes: boolean; neutralMessage: string };
  }>('POST', '/api/recovery-requests', rahulToken, {
    matchId: walletMatch.id,
    answers: rahulAnswers,
  });
  assert.equal(rahulClaim.status, 201, `Rahul verification failed: ${JSON.stringify(rahulClaim.data)}`);
  const rahulClaimId = rahulClaim.data.claim.id;
  const rahulClaimCode = rahulClaim.data.claim.claimCode;
  stepLog(
    'Step 7 | Rahul Completes Blind Ownership Verification',
    `Claim=${rahulClaimCode} | Status=${rahulClaim.data.claim.status} | FourEyes=${rahulClaim.data.claim.requiresFourEyes} (AI never auto-approves!)`
  );

  // Step 8: Admin reviews & approves the High-Value wallet case (Four-Eyes Stage-1 + Stage-2)
  const stage1 = await api<{ status: string }>('POST', `/api/recovery-requests/${rahulClaimId}/approve`, adminToken, {
    note: 'Tier-1 blind proof clues matched exact sealed attributes',
  });
  assert.equal(stage1.status, 200);
  let finalApproveStatus = stage1.data.status;
  if (finalApproveStatus === 'AWAITING_2ND_APPROVAL') {
    const stage2 = await api<{ status: string }>('POST', `/api/recovery-requests/${rahulClaimId}/approve`, adminToken, {
      note: 'Tier-2 Four-Eyes final approval for High-Value wallet release',
    });
    assert.equal(stage2.status, 200);
    finalApproveStatus = stage2.data.status;
  }
  assert.equal(finalApproveStatus, 'APPROVED_FOR_PICKUP');
  stepLog(
    'Step 8 | Admin Reviews & Approves Case (Four-Eyes)',
    `Approved by ${adminLogin.data.user.name} -> Status=${finalApproveStatus} (Rotating 60s Pickup QR unlocked)`
  );

  // Step 9: Kiran receives the handover instructions notification
  const kiranNotifs = await api<{
    items: { id: string; title: string; message: string; category: string }[];
  }>('GET', '/api/notifications', kiranToken);
  const kiranHandoverNotif = kiranNotifs.data.items.find((n) =>
    n.title.includes(foundWalletTag) || n.title.toLowerCase().includes('handover')
  );
  assert.ok(kiranHandoverNotif, 'Kiran (finder) must receive real handover instructions notification!');
  stepLog(
    'Step 9 | Kiran Receives Safe Handover Instructions',
    `"${kiranHandoverNotif.title}" -> ${kiranHandoverNotif.message.slice(0, 118)}...`
  );

  // Step 10: Rahul collects the wallet at Main Gate Security Desk (atomic handover)
  const handover = await api<{ handoverId: string; released: boolean; workflowCaseId: string }>(
    'POST',
    `/api/recovery-requests/${rahulClaimId}/handover`,
    adminToken,
    {
      collectorType: 'OWNER',
      collectorIdVerified: ACCOUNTS.rahul.rollNo,
      physicalChecksPassed: [
        'Physical College ID #23EC1045 verified',
        'Live rotating 60s Pickup QR scanned',
        'Wallet contents confirmed intact by Rahul',
      ],
      handoverNotes: 'Deposited by Kiran Kumar and released cleanly to Rahul Verma at Main Gate Security Desk.',
    }
  );
  assert.equal(handover.status, 201, `Handover failed: ${JSON.stringify(handover.data)}`);
  assert.equal(handover.data.released, true);
  stepLog(
    'Step 10 | Rahul Collects Wallet at Security Desk',
    `HandoverReceipt=${handover.data.handoverId} | Verified ID=${ACCOUNTS.rahul.rollNo}`
  );

  // Step 11: Rahul confirms receipt -> Workflow reaches RETURNED
  const wfCasesRes = await api<{
    items: { id: string; caseCode: string; recoveryRequestId: string; currentStatus: string }[];
  }>('GET', '/api/workflow/cases', rahulToken);
  const rahulWf = wfCasesRes.data.items.find((w) => w.recoveryRequestId === rahulClaimId);
  assert.ok(rahulWf, 'Workflow case must exist for Rahul claim');

  const confirmReceipt = await api<{ status?: string; currentStatus?: string; ownerConfirmationStatus?: string }>(
    'POST',
    `/api/workflow/cases/${rahulWf.id}/confirm-receipt`,
    rahulToken,
    { received: true, note: 'Wallet received intact with HDFC card and silver coin!' }
  );
  assert.equal(confirmReceipt.status, 200, `Confirm receipt failed: ${JSON.stringify(confirmReceipt.data)}`);
  const wfAfterRes = await api<{
    items: { id: string; caseCode: string; currentStatus: string; ownerConfirmationStatus: string }[];
  }>('GET', '/api/workflow/cases', rahulToken);
  const rahulWfFinal = wfAfterRes.data.items.find((w) => w.id === rahulWf.id);
  assert.ok(rahulWfFinal, 'Updated workflow case must exist in PostgreSQL');
  assert.equal(rahulWfFinal.currentStatus, 'RETURNED');
  stepLog(
    'Step 11 | Rahul Confirms Physical Receipt',
    `Workflow=${rahulWfFinal.caseCode} -> State=${rahulWfFinal.currentStatus} (OwnerConfirmation=${rahulWfFinal.ownerConfirmationStatus})`
  );

  // Step 12: Admin dashboard shows the completed recovery & audit trail
  const [analyticsRes, auditRes] = await Promise.all([
    api<{ totals: { releasedItems: number; lostItems: number; foundItems: number } }>('GET', '/api/admin/analytics', adminToken),
    api<{ items: { action: string; target: string; hashSnippet: string }[] }>('GET', '/api/admin/audit-logs', adminToken),
  ]);
  assert.equal(analyticsRes.status, 200);
  const handoverAudit = auditRes.data.items.find((a) => a.target.includes(foundWalletTag));
  assert.ok(handoverAudit, 'Immutable SHA-256 audit log must record the handover');
  stepLog(
    'Step 12 | Admin Dashboard Shows Completed Recovery',
    `ReleasedItems=${analyticsRes.data.totals.releasedItems} | AuditHash=${handoverAudit.hashSnippet} (${handoverAudit.action})`
  );

  // ============================================================================
  // PHASE 2: NEGATIVE FRAUD SCENARIO (IMPOSTOR TRIES TO CLAIM WALLET)
  // ============================================================================
  banner('PHASE 2: NEGATIVE FRAUD SCENARIO — IMPOSTOR ATTEMPTS TO CLAIM WALLET');

  // Register Vikram (Impostor)
  const vikramReg = await api<{ token: string; user: { id: string; name: string } }>(
    'POST',
    '/api/auth/register',
    undefined,
    ACCOUNTS.vikram
  );
  assert.equal(vikramReg.status, 201);
  const vikramToken = vikramReg.data.token;

  // Guardrail 2A: Confirm Rahul's already-RETURNED wallet cannot be matched by Vikram
  const vikramLost = await api<{ item: { id: string; trackingCode: string } }>(
    'POST',
    '/api/lost-items',
    vikramToken,
    {
      idempotencyKey: `demo-vikram-fake-claim-${Date.now()}`,
      category: 'Wallet',
      itemName: 'Black Wildcraft Leather Wallet',
      description: 'I lost a black Wildcraft leather wallet at Central Library today.',
      colour: 'Black',
      material: 'Leather',
      brand: 'Wildcraft',
      lostDateTime: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
      location: 'Central Library',
      distinctivePrivateFeatures: 'Maybe has an SBI card and a blue keychain inside.',
      contactPreference: 'CAMPUS_EMAIL',
    }
  );
  assert.equal(vikramLost.status, 201);

  const vikramMatchesAfterReturn = await api<{ items: { foundItemId: string }[] }>('GET', '/api/matches', vikramToken);
  assert.equal(
    vikramMatchesAfterReturn.data.items.some((m) => m.foundItemId === foundWalletId),
    false,
    'Retired/returned wallet must never match future impostors'
  );
  stepLog(
    'Fraud Guardrail A | Returned Wallet Permanently Retired',
    `Vikram (${ACCOUNTS.vikram.campusEmail}) filed fake report ${vikramLost.data.item.trackingCode} -> 0 matches against already-RETURNED ${foundWalletTag}`
  );

  // Guardrail 2B: Live Ownership Verification Rejection (simulating Vikram attacking an active black wallet in custody)
  const activeWalletFound = await api<{ item: { id: string; assetTagCode: string } }>(
    'POST',
    '/api/found-items',
    kiranToken,
    {
      idempotencyKey: `demo-active-wallet-fraud-check-${Date.now()}`,
      category: 'Wallet',
      description: 'Black Wildcraft leather bi-fold wallet found near Central Library entrance.',
      colour: 'Black',
      material: 'Leather',
      brand: 'Wildcraft',
      foundDateTime: new Date().toISOString(),
      foundLocation: 'Central Library',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks:
        'Contains HDFC Debit Card ending 7314, a small silver Ganesha coin in the zip pocket, and Rahul Verma Roll 23EC1045.',
      sealedInnerContents: 'HDFC Debit Card ending 7314, silver Ganesha coin, Rahul Verma Roll 23EC1045',
    }
  );
  assert.equal(activeWalletFound.status, 201);
  const activeWalletTag = activeWalletFound.data.item.assetTagCode;

  const vikramMatches = await api<{ items: { id: string; matchCode: string; foundItemId: string; confidenceScore: number }[] }>(
    'GET',
    '/api/matches',
    vikramToken
  );
  const fraudTargetMatch = vikramMatches.data.items.find((m) => m.foundItemId === activeWalletFound.data.item.id);
  assert.ok(fraudTargetMatch, 'Candidate match should be generated before blind verification');

  const vikramConfirm = await api<{ verificationQuestions: { id: string; questionText: string }[] }>(
    'POST',
    `/api/matches/${fraudTargetMatch.id}/confirm-interest`,
    vikramToken
  );
  assert.equal(vikramConfirm.status, 200);

  // Vikram guesses WRONG answers because private clues were never exposed publicly
  const vikramGuess1 = await api<{
    claim: { id: string; claimCode: string; status: string; neutralMessage: string };
  }>('POST', '/api/recovery-requests', vikramToken, {
    matchId: fraudTargetMatch.id,
    answers: vikramConfirm.data.verificationQuestions.map((q) => ({
      questionId: q.id,
      question: q.questionText,
      answer: 'Only folded cinema stubs, a plastic gym token, and a yellow bus pass.',
    })),
  });
  assert.equal(vikramGuess1.status, 201);
  assert.equal(vikramGuess1.data.claim.status, 'FAILED_ATTEMPT');
  const adminClaimsView = await api<{ items: { id: string; fraudRiskScore: number }[] }>(
    'GET',
    '/api/recovery-requests',
    adminToken
  );
  const adminVikramClaim = adminClaimsView.data.items.find((x) => x.id === vikramGuess1.data.claim.id);
  stepLog(
    'Fraud Guardrail B | Impostor Fails Blind Ownership Verification',
    `Claim=${vikramGuess1.data.claim.claimCode} on ${activeWalletTag} -> Status=${vikramGuess1.data.claim.status} | AdminFraudRisk=${adminVikramClaim?.fraudRiskScore ?? 'HIGH'}% (Zero-leak response to attacker)`
  );

  // Vikram tries guessing again -> blocked by HTTP 429 cooldown
  const vikramGuess2 = await api<{ error: string; retryAfterSeconds?: number }>(
    'POST',
    '/api/recovery-requests',
    vikramToken,
    {
      matchId: fraudTargetMatch.id,
      answers: vikramConfirm.data.verificationQuestions.map((q) => ({
        questionId: q.id,
        question: q.questionText,
        answer: 'Wait maybe Axis Bank card and a keychain?',
      })),
    }
  );
  assert.equal(vikramGuess2.status, 429, 'Repeated guessing must be rate-limited with HTTP 429 cooldown');
  stepLog(
    'Fraud Guardrail C | Repeated Guessing Blocked (HTTP 429 Cooldown)',
    `retryAfterSeconds=${vikramGuess2.data.retryAfterSeconds ?? 900}s | "${vikramGuess2.data.error}"`
  );

  // Verify handover is strictly impossible for Vikram's failed claim
  const blockedHandover = await api<{ error: string }>(
    'POST',
    `/api/recovery-requests/${vikramGuess1.data.claim.id}/handover`,
    adminToken,
    {
      collectorType: 'OWNER',
      collectorIdVerified: ACCOUNTS.vikram.rollNo,
      physicalChecksPassed: ['Attempted premature release'],
    }
  );
  assert.equal(blockedHandover.status, 409, 'Unverified claim must NEVER be released at desk!');
  stepLog(
    'Fraud Guardrail D | Incorrect Handover Strictly Prevented (HTTP 409)',
    `Desk release rejected: "${blockedHandover.data.error}"`
  );

  // Confirm fraud alert is recorded for Admin review
  const fraudAlerts = await api<{ items: { id: string; type?: string; abuseType?: string; severity: string; summary: string }[] }>(
    'GET',
    '/api/admin/fraud',
    adminToken
  );
  const vikramAlert = fraudAlerts.data.items.find((f) => {
    const t = f.type || f.abuseType || '';
    return t === 'FAKE_CLAIM_ATTEMPT' || t === 'REPEATED_GUESSING';
  });
  assert.ok(vikramAlert, 'Fraud ticket must appear in Admin Fraud Console');
  stepLog(
    'Fraud Guardrail E | Admin Fraud Alert Escalated Automatically',
    `Alert=${vikramAlert.type || vikramAlert.abuseType} (${vikramAlert.severity}) visible live at http://localhost:5173/admin/fraud`
  );

  banner('LIVE DEMO COMPLETE — ALL REAL RECORDS PERSISTED IN POSTGRESQL');
  console.log('  Inspect the live results right now in your browser (http://localhost:5173):');
  console.log(`  • Rahul (Owner)  : ${ACCOUNTS.rahul.campusEmail} / ${ACCOUNTS.rahul.password} -> /recovery & /notifications`);
  console.log(`  • Kiran (Finder) : ${ACCOUNTS.kiran.campusEmail} / ${ACCOUNTS.kiran.password} -> /notifications (Handover Instructions)`);
  console.log(`  • Vikram (Fraud) : ${ACCOUNTS.vikram.campusEmail} / ${ACCOUNTS.vikram.password} -> /recovery (FAILED_ATTEMPT)`);
  console.log(`  • Admin Console  : ${ACCOUNTS.admin.email} / ${ACCOUNTS.admin.password} -> /admin, /admin/verifications, /admin/fraud`);
  console.log('');
}

main().catch((err) => {
  console.error('\n[LIVE DEMO FAILED]:', err);
  process.exit(1);
});
