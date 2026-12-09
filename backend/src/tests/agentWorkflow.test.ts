/**
 * RECLAIMAI — Prompt 6 Coordinated 4-Agent Workflow, 9-State FSM & 8 Recovery Edge-Cases Suite
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PG_DATA_DIR = './data/pgdata_workflow_test';
process.env.DATABASE_URL = '';
process.env.GEMINI_API_KEY = '';

import { matchingAgent } from '../agents/matchingAgent.js';
import { createApp } from '../app.js';
import { closeDatabase, getDb, initDatabase } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';
import {
  assertValidStatusTransition,
  InvalidStatusTransitionError,
} from '../workflow/recoveryStateMachine.js';

async function run() {
  const testDir = path.resolve(process.cwd(), './data/pgdata_workflow_test');
  try {
    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  } catch {
    // Ignore
  }

  await initDatabase();
  await seedDatabaseIfEmpty();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const reqApi = async (method: string, route: string, token?: string, body?: unknown) => {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };

  console.log('\nRunning ReclaimAI Coordinated 4-Agent Workflow & Recovery Edge-Case Suite\n');

  // 1. Strict FSM Unit Rules — Block Invalid Transitions!
  assert.throws(
    () => assertValidStatusTransition({ from: 'REPORTED', to: 'RETURNED' }),
    InvalidStatusTransitionError
  );
  assert.throws(
    () => assertValidStatusTransition({ from: 'POTENTIAL_MATCH', to: 'RETURNED' }),
    InvalidStatusTransitionError
  );
  assert.throws(
    () => assertValidStatusTransition({ from: 'VERIFICATION_PENDING', to: 'RETURNED' }),
    InvalidStatusTransitionError
  );
  assert.throws(
    () => assertValidStatusTransition({ from: 'VERIFICATION_FAILED', to: 'HANDOVER_PENDING' }),
    InvalidStatusTransitionError
  );
  assert.throws(
    () => assertValidStatusTransition({ from: 'HANDOVER_PENDING', to: 'RETURNED', hasVerifiedHandover: false }),
    InvalidStatusTransitionError
  );
  console.log('✓ [1] Strict 9-state FSM rejects all illegal jumps (REPORTED/MATCH/VERIFICATION -> RETURNED)');

  // Auth setup
  const adminToken = (
    await reqApi('POST', '/api/auth/login', undefined, { email: 'kavitha.menon@campus.edu.in', password: 'Reclaim@123' })
  ).data.token as string;
  const staffToken = (
    await reqApi('POST', '/api/auth/login', undefined, { email: 'mohan.security@campus.edu.in', password: 'Reclaim@123' })
  ).data.token as string;

  const regUser = async (name: string, rollNo: string, email: string) => {
    const r = await reqApi('POST', '/api/auth/register', undefined, {
      name,
      rollNo,
      department: 'B.Tech CSE',
      campusEmail: email,
      password: 'Password123!',
      role: 'student',
      altRecoveryEmail: `alt.${email}`,
      altPhone: '+91 98480 66666',
    });
    assert.equal(r.status, 201);
    return { token: r.data.token as string, id: r.data.user.id as string };
  };

  const owner1 = await regUser('Workflow Owner 1', '25WF0001', 'wf.owner1@campus.edu.in');
  const owner2 = await regUser('Competing Owner 2', '25WF0002', 'wf.owner2@campus.edu.in');
  const finder1 = await regUser('Good Finder 1', '25WF0003', 'wf.finder1@campus.edu.in');

  // 2. Full Coordinated 4-Agent Happy Path + Competing Claim Closure:
  // Lost1 + Lost2 created -> Found submitted -> Analysis Agent -> Matching Agent -> Potential Match ->
  // Owner1 & Owner2 verify (COMPETING!) -> Admin approves Owner1 -> Handover -> Owner1 confirms receipt -> RETURNED
  const lost1 = await reqApi('POST', '/api/lost-items', owner1.token, {
    category: 'Watch',
    itemName: 'Fastrack Black Sports Watch',
    description: 'Black Fastrack analog sports watch lost near Sports Complex.',
    colour: 'Black',
    brand: 'Fastrack',
    location: 'Sports Complex & Courts',
    distinctivePrivateFeatures: 'Orange stripe on strap and initials WF1 scratched on clasp.',
  });
  assert.equal(lost1.status, 201);
  const wf1Id = lost1.data.workflowCaseId as string;

  // Attempt illegal API jump REPORTED -> RETURNED -> HTTP 409!
  const illegalApiJump = await reqApi('POST', `/api/workflow/cases/${wf1Id}/transition`, adminToken, {
    toStatus: 'RETURNED',
    reason: 'Trying illegal jump',
  });
  assert.equal(illegalApiJump.status, 409);

  // Competing lost report from Owner 2
  const lost2 = await reqApi('POST', '/api/lost-items', owner2.token, {
    category: 'Watch',
    itemName: 'Fastrack Black Watch',
    description: 'Black Fastrack watch lost near Sports Complex.',
    colour: 'Black',
    brand: 'Fastrack',
    location: 'Sports Complex & Courts',
    distinctivePrivateFeatures: 'Black strap with minor wear.',
  });
  assert.equal(lost2.status, 201);

  // Finder 1 submits matching Found Watch -> triggers Analysis Agent -> Matching Agent -> POTENTIAL_MATCH!
  const foundWatch = await reqApi('POST', '/api/found-items', finder1.token, {
    category: 'Watch',
    description: 'Black Fastrack analog sports watch found at Sports Complex.',
    colour: 'Black',
    brand: 'Fastrack',
    foundLocation: 'Sports Complex & Courts',
    keepingOrDeposited: 'DEPOSITED_SECURITY',
    currentCustodyLocation: 'Sports Complex Custodian Room',
    sealedDistinguishingMarks: 'Orange stripe on strap and initials WF1 scratched on clasp.',
  });
  assert.equal(foundWatch.status, 201);
  const foundWatchId = foundWatch.data.item.id as string;

  // Deduplicated notification check
  const m1 = (await reqApi('GET', '/api/matches', owner1.token)).data.items.find(
    (m: { foundItemId: string }) => m.foundItemId === foundWatchId
  );
  assert.ok(m1);
  const firstNotif = await matchingAgent.notifyMatchDeduplicated({
    userId: owner1.id,
    matchId: m1.id,
    priority: 'P1',
    title: 'Dedup Check',
    message: 'Check duplicate suppression',
  });
  const secondNotif = await matchingAgent.notifyMatchDeduplicated({
    userId: owner1.id,
    matchId: m1.id,
    priority: 'P1',
    title: 'Dedup Check',
    message: 'Check duplicate suppression',
  });
  assert.equal(secondNotif, false, 'Duplicate notification for same (user, match) must be suppressed');
  console.log(`✓ [2] Duplicate notification suppression verified (firstSent=${firstNotif}, secondSent=${secondNotif})`);

  // Owner 1 & Owner 2 both confirm interest and submit verification -> Edge Case 6 (Competing Matches!)
  const conf1 = await reqApi('POST', `/api/matches/${m1.id}/confirm-interest`, owner1.token);
  const qs1 = conf1.data.verificationQuestions as { id: string; questionText: string }[];
  const claim1 = await reqApi('POST', '/api/recovery-requests', owner1.token, {
    matchId: m1.id,
    answers: [
      { questionId: qs1[0].id, question: qs1[0].questionText, answer: 'Orange stripe on strap and initials WF1 scratched on clasp.' },
      { questionId: qs1[1].id, question: qs1[1].questionText, answer: 'Orange stripe on rubber strap, WF1 on clasp.' },
    ],
  });
  assert.equal(claim1.status, 201);

  const m2 = (await reqApi('GET', '/api/matches', owner2.token)).data.items.find(
    (m: { foundItemId: string }) => m.foundItemId === foundWatchId
  );
  const conf2 = await reqApi('POST', `/api/matches/${m2.id}/confirm-interest`, owner2.token);
  const qs2 = conf2.data.verificationQuestions as { id: string; questionText: string }[];
  const claim2 = await reqApi('POST', '/api/recovery-requests', owner2.token, {
    matchId: m2.id,
    answers: [
      { questionId: qs2[0].id, question: qs2[0].questionText, answer: 'Orange stripe on strap.' },
      { questionId: qs2[1].id, question: qs2[1].questionText, answer: 'No initials, plain buckle.' },
    ],
  });
  assert.equal(claim2.status, 201);
  assert.equal(claim2.data.claim.status, 'CONTESTED');

  // Admin Four-Eyes approves Owner 1 -> VERIFIED -> HANDOVER_PENDING
  await reqApi('POST', `/api/recovery-requests/${claim1.data.claim.id}/approve`, adminToken, { note: 'Stage 1 WF1 match' });
  await reqApi('POST', `/api/recovery-requests/${claim1.data.claim.id}/approve`, adminToken, { note: 'Final approve Owner 1' });

  // Edge Case 7a: Owner cancels/reschedules handover -> HANDOVER_PENDING -> VERIFIED, then Admin re-opens HANDOVER_PENDING
  const resched = await reqApi('POST', `/api/workflow/cases/${wf1Id}/edge-case`, owner1.token, {
    action: 'RESCHEDULE_HANDOVER',
    reason: 'Running late for lab, will collect tomorrow.',
  });
  assert.equal(resched.status, 200);
  assert.equal(resched.data.status, 'VERIFIED');
  await reqApi('POST', `/api/workflow/cases/${wf1Id}/transition`, staffToken, {
    toStatus: 'HANDOVER_PENDING',
    reason: 'Owner arrived at desk for rescheduled pickup.',
  });
  console.log('✓ [3] Edge Case (Handover cancelled & rescheduled) verified cleanly');

  // Trying to confirm receipt BEFORE physical handover is recorded must be blocked (409)!
  const prematureReturn = await reqApi('POST', `/api/workflow/cases/${wf1Id}/confirm-receipt`, owner1.token, {
    received: true,
  });
  assert.equal(prematureReturn.status, 409, 'Cannot mark RETURNED before physical handover is recorded!');

  // Staff records physical handover -> Recovery Agent requests owner confirmation
  const handover1 = await reqApi('POST', `/api/recovery-requests/${claim1.data.claim.id}/handover`, staffToken, {
    collectorIdVerified: '25WF0001',
    physicalChecksPassed: ['Verified College ID 25WF0001', 'Confirmed WF1 clasp engraving'],
  });
  assert.equal(handover1.status, 201);
  assert.equal(handover1.data.ownerConfirmationRequested, true);

  // Owner 1 confirms receipt -> RETURNED + Finder Karma credited + Competing case closed automatically!
  const confirmReceipt = await reqApi('POST', `/api/workflow/cases/${wf1Id}/confirm-receipt`, owner1.token, {
    received: true,
    note: 'Received my watch intact!',
  });
  assert.equal(confirmReceipt.status, 200);
  assert.equal(confirmReceipt.data.status, 'RETURNED');

  const casesAfter = await reqApi('GET', '/api/workflow/cases', adminToken);
  const wf1Full = casesAfter.data.items.find((c: { id: string }) => c.id === wf1Id);
  assert.equal(wf1Full.currentStatus, 'RETURNED');
  assert.ok(wf1Full.statusHistory.length >= 7, 'Full transition history must be recorded across all 4 agents');
  const agentsSeen = new Set(wf1Full.statusHistory.map((h: { triggeredByAgent: string }) => h.triggeredByAgent));
  assert.ok(agentsSeen.has('ANALYSIS_AGENT'));
  assert.ok(agentsSeen.has('MATCHING_AGENT'));
  assert.ok(agentsSeen.has('VERIFICATION_AGENT'));
  assert.ok(agentsSeen.has('RECOVERY_AGENT'));

  const wf2Full = casesAfter.data.items.find((c: { lostItemId: string }) => c.lostItemId === lost2.data.item.id);
  assert.equal(wf2Full.currentStatus, 'EXPIRED_OR_CLOSED', 'Competing claim workflow must close cleanly once rightful owner receives item');
  console.log('✓ [4] Complete 4-Agent Happy Path (REPORTED -> ... -> RETURNED) + Competing Case Closure verified');

  // 3. Edge Case 8: User confirms item was NOT received -> UNDER_REVIEW + CRITICAL CSO Dispute!
  const lostDispute = await reqApi('POST', '/api/lost-items', owner2.token, {
    category: 'Earbuds',
    itemName: 'Sony WF Earbuds Case',
    description: 'Black Sony earbuds case lost in Central Library.',
    colour: 'Black',
    brand: 'Sony',
    location: 'Central Library',
    distinctivePrivateFeatures: 'Red tape strip on bottom of case.',
  });
  const wfDisputeId = lostDispute.data.workflowCaseId as string;
  const foundEar = await reqApi('POST', '/api/found-items', staffToken, {
    category: 'Earbuds',
    description: 'Black Sony earbuds case found in Central Library.',
    colour: 'Black',
    brand: 'Sony',
    foundLocation: 'Central Library',
    keepingOrDeposited: 'DEPOSITED_SECURITY',
    currentCustodyLocation: 'Central Library Circulation Desk',
    sealedDistinguishingMarks: 'Red tape strip on bottom of case.',
  });
  const mDisp = (await reqApi('GET', '/api/matches', owner2.token)).data.items.find(
    (m: { foundItemId: string }) => m.foundItemId === foundEar.data.item.id
  );
  const confDisp = await reqApi('POST', `/api/matches/${mDisp.id}/confirm-interest`, owner2.token);
  const qsDisp = confDisp.data.verificationQuestions as { id: string; questionText: string }[];
  const clmDisp = await reqApi('POST', '/api/recovery-requests', owner2.token, {
    matchId: mDisp.id,
    answers: [
      { questionId: qsDisp[0].id, question: qsDisp[0].questionText, answer: 'Red tape strip on bottom of Sony case.' },
      { questionId: qsDisp[1].id, question: qsDisp[1].questionText, answer: 'Red electrical tape underneath.' },
    ],
  });
  await reqApi('POST', `/api/recovery-requests/${clmDisp.data.claim.id}/approve`, adminToken, { note: 'S1' });
  await reqApi('POST', `/api/recovery-requests/${clmDisp.data.claim.id}/approve`, adminToken, { note: 'S2' });
  await reqApi('POST', `/api/recovery-requests/${clmDisp.data.claim.id}/handover`, staffToken, {
    collectorIdVerified: '25WF0002',
    physicalChecksPassed: ['ID Checked'],
  });

  const notReceived = await reqApi('POST', `/api/workflow/cases/${wfDisputeId}/confirm-receipt`, owner2.token, {
    received: false,
    note: 'I never visited the desk today — someone else took it!',
  });
  assert.equal(notReceived.status, 200);
  assert.equal(notReceived.data.status, 'UNDER_REVIEW');
  assert.equal(notReceived.data.ownerConfirmationStatus, 'DISPUTED_NOT_RECEIVED');
  assert.ok(notReceived.data.disputeCaseCode);
  console.log(`✓ [5] Edge Case (Owner confirms item NOT received): reverted to UNDER_REVIEW + CSO dispute ${notReceived.data.disputeCaseCode}`);

  // 4. Remaining Edge Cases: USER_NO_RESPONSE, FINDER_NO_RESPONSE, ITEM_UNAVAILABLE, ADMIN_REJECT_MATCH
  const createSimpleCase = async (name: string) => {
    const r = await reqApi('POST', '/api/lost-items', owner1.token, {
      category: 'Keys',
      itemName: name,
      description: `Brass hostel keyring ${name} lost near Gate 1.`,
      colour: 'Gold',
      location: 'Main Gate & Campus Bus Bay',
      distinctivePrivateFeatures: 'Blue ribbon loop attached to keyring.',
    });
    return r.data.workflowCaseId as string;
  };

  const wfNoResp = await createSimpleCase('Keyring NoResp');
  const ec1 = await reqApi('POST', `/api/workflow/cases/${wfNoResp}/edge-case`, adminToken, { action: 'USER_NO_RESPONSE' });
  assert.equal(ec1.status, 200);
  assert.equal(ec1.data.status, 'EXPIRED_OR_CLOSED');

  const wfFinderNoResp = await createSimpleCase('Keyring FinderNoResp');
  const ec2 = await reqApi('POST', `/api/workflow/cases/${wfFinderNoResp}/edge-case`, adminToken, { action: 'FINDER_NO_RESPONSE' });
  assert.equal(ec2.status, 200);
  assert.equal(ec2.data.status, 'UNDER_REVIEW');
  assert.ok(ec2.data.securityCaseCode);

  const wfUnavail = await createSimpleCase('Keyring Unavailable');
  const ec3 = await reqApi('POST', `/api/workflow/cases/${wfUnavail}/edge-case`, adminToken, { action: 'ITEM_UNAVAILABLE' });
  assert.equal(ec3.status, 200);
  assert.equal(ec3.data.status, 'EXPIRED_OR_CLOSED');

  const wfRejMatch = await createSimpleCase('Keyring AdminReject');
  const ec4 = await reqApi('POST', `/api/workflow/cases/${wfRejMatch}/edge-case`, adminToken, { action: 'ADMIN_REJECT_MATCH' });
  assert.equal(ec4.status, 200);
  assert.equal(ec4.data.status, 'EXPIRED_OR_CLOSED');

  // Verify notifications + status history persisted in PostgreSQL
  const db = getDb();
  const histCnt = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM workflow_status_history');
  assert.ok(Number(histCnt.rows[0]?.cnt ?? 0) >= 15);
  console.log(`✓ [6] Edge Cases (USER_NO_RESPONSE, FINDER_NO_RESPONSE, ITEM_UNAVAILABLE, ADMIN_REJECT_MATCH) + ${histCnt.rows[0].cnt} history rows verified\n`);

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  try {
    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Ignore transient OneDrive lock
  }
  console.log('ALL COORDINATED 4-AGENT WORKFLOW, FSM & 8 RECOVERY EDGE-CASE TESTS PASSED!\n');
}

run().catch(async (err) => {
  console.error('WORKFLOW TEST FAILURE:', err);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
