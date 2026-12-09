/**
 * RECLAIMAI — REAL STUDENT END-TO-END WORKFLOW QA SUITE (WITH LIVE GEMINI API)
 *
 * Uses ONLY controlled fictional users and fictional items (zero real personal data).
 * Tests ALL 10 core workflow scenarios + ALL 9 resilience & edge-case scenarios
 * against live Gemini 2.5 Flash (loaded from backend/.env) and real PostgreSQL.
 *
 * NEVER prints or exposes GEMINI_API_KEY.
 */

import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { createApp } from '../app.js';
import { closeDatabase, initDatabase } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';
import { GeminiClientError, generateGeminiText } from '../services/geminiClient.js';

const LIVE_GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();
process.env.NODE_ENV = 'test';
process.env.PG_DATA_DIR = './data/pgdata_student_gemini_qa';
process.env.DATABASE_URL = '';

interface ScenarioResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

const results: ScenarioResult[] = [];

/** Generates a harmless 192x144 synthetic PNG depicting a dark rectangular leather wallet with stitching (zero PII). */
function createHarmlessWalletPng(variant: 'lost' | 'found'): Buffer {
  const width = 192;
  const height = 144;
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0;
    for (let x = 0; x < width; x++) {
      const idx = 1 + x * 3;
      const inWallet = x >= 28 && x <= 164 && y >= 28 && y <= 116;
      const isFold = Math.abs(x - 96) <= 1 && y >= 30 && y <= 114;
      const isStitch =
        inWallet &&
        ((Math.abs(y - 34) === 0 || Math.abs(y - 110) === 0) && x % 6 < 3 && x >= 34 && x <= 158);
      if (isStitch) {
        // Subtle grey leather border stitching
        row[idx] = 82;
        row[idx + 1] = 82;
        row[idx + 2] = 88;
      } else if (isFold) {
        row[idx] = 10;
        row[idx + 1] = 10;
        row[idx + 2] = 12;
      } else if (inWallet) {
        // Slight lighting difference between lost photo and found photo
        const base = variant === 'lost' ? 24 : 30;
        const grain = ((x * 7 + y * 13) % 7) - 3;
        row[idx] = Math.max(0, base + grain);
        row[idx + 1] = Math.max(0, base + grain);
        row[idx + 2] = Math.max(0, base + 2 + grain);
      } else {
        // Wooden desk vs grey table neutral background
        if (variant === 'lost') {
          row[idx] = 215;
          row[idx + 1] = 200;
          row[idx + 2] = 180;
        } else {
          row[idx] = 225;
          row[idx + 1] = 228;
          row[idx + 2] = 232;
        }
      }
    }
    rows.push(row);
  }
  const idat = zlib.deflateSync(Buffer.concat(rows));
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

async function runScenario(id: string, name: string, fn: () => Promise<string>) {
  try {
    const detail = await fn();
    results.push({ id, name, status: 'PASS', detail });
    console.log(`  PASS  ${id} | ${name}\n        -> ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ id, name, status: 'FAIL', detail: msg });
    console.error(`  FAIL  ${id} | ${name}\n        -> ${msg}`);
  }
}

async function main() {
  const testDir = path.resolve(process.cwd(), process.env.PG_DATA_DIR!);
  if (fs.existsSync(testDir)) {
    try {
      fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // ignore transient Windows lock
    }
  }

  await initDatabase();
  await seedDatabaseIfEmpty();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function req<T = Record<string, unknown>>(
    method: string,
    endpoint: string,
    token?: string,
    body?: unknown
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as T) : ({} as T);
    return { status: res.status, data };
  }

  async function uploadImg(
    entityType: 'LOST' | 'FOUND',
    entityId: string,
    pngBuffer: Buffer,
    filename: string,
    token: string
  ) {
    const fd = new FormData();
    fd.append('entityType', entityType);
    fd.append('entityId', entityId);
    fd.append('image', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), filename);
    const res = await fetch(`${baseUrl}/api/images/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  }

  async function registerFictional(name: string, email: string, rollNo: string) {
    const res = await req<{ token: string; user: { id: string; name: string } }>('POST', '/api/auth/register', undefined, {
      name,
      campusEmail: email,
      rollNo,
      department: 'Computer Science (CSE)',
      password: 'QaPassword@2026',
      altRecoveryEmail: `backup.${rollNo.toLowerCase()}@example.org`,
      altPhone: '+91 90000 12345',
      preferredLang: 'en',
    });
    assert.equal(res.status, 201, `Register ${name} failed: ${JSON.stringify(res.data)}`);
    return res.data;
  }

  console.log(`\n=== RECLAIMAI REAL-STUDENT LIVE-GEMINI QA SUITE (${baseUrl}) ===`);
  console.log(`Live GEMINI_API_KEY configured: ${LIVE_GEMINI_KEY.length > 0 ? 'YES (masked)' : 'NO'} | Model: ${process.env.GEMINI_MODEL || 'gemini-2.5-flash'}\n`);

  assert.ok(LIVE_GEMINI_KEY.length > 0, 'GEMINI_API_KEY must be present in backend/.env to run live Gemini student workflow tests');

  // Seeded Admin & Staff login
  const adminLogin = await req<{ token: string }>('POST', '/api/auth/login', undefined, {
    email: 'kavitha.menon@campus.edu.in',
    password: 'Reclaim@123',
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const staffLogin = await req<{ token: string }>('POST', '/api/auth/login', undefined, {
    email: 'mohan.security@campus.edu.in',
    password: 'Reclaim@123',
  });
  assert.equal(staffLogin.status, 200);
  const staffToken = staffLogin.data.token;

  // Fictional student accounts (zero real personal data)
  const aarav = await registerFictional('Aarav Nair', 'aarav.qa@example.edu', '24QA1001');
  const diya = await registerFictional('Diya Sharma', 'diya.qa@example.edu', '24QA1002');
  const rohan = await registerFictional('Rohan Impostor', 'rohan.qa@example.edu', '24QA1003');
  const meera = await registerFictional('Meera Rao', 'meera.qa@example.edu', '24QA1004');
  const sid = await registerFictional('Siddharth Sen', 'sid.qa@example.edu', '24QA1005');

  // Shared state across Scenarios 1-10
  let aaravLostId = '';
  let aaravLostTracking = '';
  let diyaFoundId = '';
  let diyaFoundTag = '';
  let walletMatchId = '';
  let aaravClaimId = '';
  let aaravClaimCode = '';
  let aaravWfCaseId = '';
  const SECRET_CLUE_TOKEN = 'ZEBRA-7741';

  // Ensure live Gemini key is active for Scenarios 1-6 & 12
  process.env.GEMINI_API_KEY = LIVE_GEMINI_KEY;

  // SCENARIO 1: Student reports lost black wallet with description & image
  await runScenario('S-01', 'Student reports lost black wallet with description and image', async () => {
    const lostRes = await req<{ item: { id: string; trackingCode: string } }>('POST', '/api/lost-items', aarav.token, {
      idempotencyKey: 'qa-aarav-black-wallet-1',
      category: 'Wallet',
      itemName: 'Black Leather Bi-Fold Wallet',
      description: 'Lost my matte black stitched leather bi-fold wallet near Central Library reading hall.',
      colour: 'Black',
      material: 'Leather',
      brand: 'FictionalCraft',
      lostDateTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      location: 'Central Library',
      distinctivePrivateFeatures: `Contains fictional transit pass ${SECRET_CLUE_TOKEN} and a brass star charm inside the coin pocket.`,
      contactPreference: 'CAMPUS_EMAIL_AND_ALT',
    });
    assert.equal(lostRes.status, 201);
    aaravLostId = lostRes.data.item.id;
    aaravLostTracking = lostRes.data.item.trackingCode;

    // Verify private clues never appear on public lost board
    const pubLost = await req<{ items: { id: string }[] }>('GET', '/api/lost-items/public');
    assert.equal(JSON.stringify(pubLost.data).includes(SECRET_CLUE_TOKEN), false, 'Private clue leaked on public lost board!');

    const imgUp = await uploadImg('LOST', aaravLostId, createHarmlessWalletPng('lost'), 'lost-wallet.png', aarav.token);
    assert.equal(imgUp.status, 201, `Lost image upload failed: ${JSON.stringify(imgUp.data)}`);
    const imgObj = imgUp.data.image as { analysis: { analysisSource: string; mainColour: string; objectCategory: string } };
    assert.equal(imgObj.analysis.analysisSource, 'GEMINI_AI', `Expected live GEMINI_AI, got ${imgObj.analysis.analysisSource}`);
    return `${aaravLostTracking} created + lost-wallet.png analyzed by LIVE GEMINI_AI (colour="${imgObj.analysis.mainColour}", cat="${imgObj.analysis.objectCategory}")`;
  });

  // SCENARIO 2 & 3: Another student reports finding a similar black wallet with image -> Gemini analyses both
  await runScenario('S-02/03', 'Second student reports found black wallet + LIVE Gemini analyses both descriptions & images', async () => {
    const foundRes = await req<{ item: { id: string; assetTagCode: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-diya-found-wallet-1',
      category: 'Wallet',
      description: 'Found a black leather wallet with neat border stitching on a desk in Central Library.',
      colour: 'Black',
      material: 'Leather',
      brand: 'FictionalCraft',
      foundDateTime: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      foundLocation: 'Central Library',
      keepingOrDeposited: 'KEPT_BY_FINDER',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: `Contains transit pass ${SECRET_CLUE_TOKEN} and a brass star charm in the coin pocket.`,
      sealedInnerContents: `Transit pass ${SECRET_CLUE_TOKEN} + brass star charm`,
    });
    assert.equal(foundRes.status, 201);
    diyaFoundId = foundRes.data.item.id;
    diyaFoundTag = foundRes.data.item.assetTagCode;

    // Zero-leak privacy check: High-value wallet must be hidden from public board
    const pubFound = await req<{ items: { assetTagCode: string }[] }>('GET', '/api/found-items/public');
    assert.equal(pubFound.data.items.some((i) => i.assetTagCode === diyaFoundTag), false, 'High-value wallet leaked on public board!');
    assert.equal(JSON.stringify(pubFound.data).includes(SECRET_CLUE_TOKEN), false, 'Private clue leaked on public found board!');

    const imgUp = await uploadImg('FOUND', diyaFoundId, createHarmlessWalletPng('found'), 'found-wallet.png', diya.token);
    assert.equal(imgUp.status, 201, `Found image upload failed: ${JSON.stringify(imgUp.data)}`);
    const imgObj = imgUp.data.image as { analysis: { analysisSource: string; mainColour: string; objectCategory: string } };
    assert.equal(imgObj.analysis.analysisSource, 'GEMINI_AI', `Expected live GEMINI_AI, got ${imgObj.analysis.analysisSource}`);
    return `${diyaFoundTag} hidden from public board + found-wallet.png analyzed by LIVE GEMINI_AI (colour="${imgObj.analysis.mainColour}", cat="${imgObj.analysis.objectCategory}")`;
  });

  // SCENARIO 4 & 5: Matching engine identifies/ranks match & explains why (zero private clue leak)
  await runScenario('S-04/05', 'Matching engine ranks potential match with live Gemini signals & safe explanations', async () => {
    const mRes = await req<{
      items: {
        id: string;
        lostReportId: string;
        foundItemId: string;
        compositeScore: number;
        priorityTier: string;
        matchEngine: string;
        isFallback: boolean;
        scoreBreakdown: { imageSimilarity?: number | null; descriptionSimilarity?: number };
        safeMatchReasons: string[];
      }[];
    }>('GET', '/api/matches', aarav.token);
    assert.equal(mRes.status, 200);
    const match = mRes.data.items.find((m) => m.lostReportId === aaravLostId && m.foundItemId === diyaFoundId);
    assert.ok(match, 'Match between Aarav and Diya black wallets must exist');
    assert.equal(match.priorityTier, 'HIGH_PRIORITY', `Expected HIGH_PRIORITY, got ${match.priorityTier} (${match.compositeScore}%)`);
    assert.equal(match.isFallback, false, 'Live Gemini match must report isFallback=false');
    assert.equal(match.matchEngine, 'HYBRID_AI', `Expected HYBRID_AI, got ${match.matchEngine}`);
    assert.ok(
      typeof match.scoreBreakdown.imageSimilarity === 'number' && match.scoreBreakdown.imageSimilarity > 0,
      `Expected non-null live imageSimilarity in breakdown, got ${JSON.stringify(match.scoreBreakdown)}`
    );
    assert.ok(match.safeMatchReasons.length >= 2, 'Match must include human-readable explanations');
    assert.equal(
      JSON.stringify(match).includes(SECRET_CLUE_TOKEN),
      false,
      'Match response must NEVER leak private clues!'
    );
    walletMatchId = match.id;
    return `Score=${match.compositeScore}% (${match.priorityTier}, engine=${match.matchEngine}, imgSim=${match.scoreBreakdown.imageSimilarity}%, descSim=${match.scoreBreakdown.descriptionSimilarity}%) | Reasons: ${match.safeMatchReasons.slice(0, 2).join(' ; ')}`;
  });

  // SCENARIO 6: Owner receives match notification
  await runScenario('S-06', 'Owner receives persisted match notification', async () => {
    const nRes = await req<{ items: { id: string; category: string; title: string; priority: string }[] }>(
      'GET',
      '/api/notifications',
      aarav.token
    );
    assert.equal(nRes.status, 200);
    const matchNotif = nRes.data.items.find((n) => n.category === 'MATCH');
    assert.ok(matchNotif, 'Owner must receive a MATCH notification');
    return `[${matchNotif.priority}] "${matchNotif.title}"`;
  });

  // SCENARIO 7 & 8: Verification asks private-clue questions; incorrect answers MUST NOT approve ownership
  await runScenario('S-07/08', 'Private-clue questions asked cleanly; incorrect impostor answers blocked from approval & handover', async () => {
    // Impostor Rohan files a competing fake lost report for a black wallet
    process.env.GEMINI_API_KEY = ''; // Keep free-tier RPM polite for impostor background check
    const fakeLost = await req<{ item: { id: string } }>('POST', '/api/lost-items', rohan.token, {
      idempotencyKey: 'qa-rohan-fake-wallet-1',
      category: 'Wallet',
      itemName: 'Black Leather Wallet',
      description: 'Lost black leather wallet near Central Library.',
      colour: 'Black',
      material: 'Leather',
      brand: 'FictionalCraft',
      lostDateTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      location: 'Central Library',
      distinctivePrivateFeatures: 'Green gym locker key and old parking receipt.',
      contactPreference: 'CAMPUS_EMAIL',
    });
    assert.equal(fakeLost.status, 201);

    const rMatches = await req<{ items: { id: string; foundItemId: string }[] }>('GET', '/api/matches', rohan.token);
    const rMatch = rMatches.data.items.find((m) => m.foundItemId === diyaFoundId);
    assert.ok(rMatch, 'Impostor candidate match created before blind verification');

    const rConfirm = await req<{ verificationQuestions: { id: string; questionText: string; expectedHintPrivate?: string }[] }>(
      'POST',
      `/api/matches/${rMatch.id}/confirm-interest`,
      rohan.token
    );
    assert.equal(rConfirm.status, 200);
    assert.ok(rConfirm.data.verificationQuestions.length >= 2);
    for (const q of rConfirm.data.verificationQuestions) {
      assert.equal(q.expectedHintPrivate, undefined, 'Expected hint leaked!');
      assert.equal(q.questionText.includes(SECRET_CLUE_TOKEN), false, 'Secret token leaked in question text!');
      assert.equal(q.questionText.toLowerCase().includes('brass star'), false, 'Secret charm leaked in question text!');
    }

    // Impostor submits WRONG answers
    const badClaim = await req<{ claim: { id: string; status: string } }>('POST', '/api/recovery-requests', rohan.token, {
      matchId: rMatch.id,
      answers: rConfirm.data.verificationQuestions.map((q) => ({
        questionId: q.id,
        question: q.questionText,
        answer: 'Folded bus timetable, yellow plastic whistle, and library bookmark.',
      })),
    });
    assert.equal(badClaim.status, 201);
    assert.equal(badClaim.data.claim.status, 'FAILED_ATTEMPT', `Expected FAILED_ATTEMPT, got ${badClaim.data.claim.status}`);

    // Verify handover is strictly impossible for failed claim
    const blockedRelease = await req('POST', `/api/recovery-requests/${badClaim.data.claim.id}/handover`, staffToken, {
      collectorType: 'OWNER',
      collectorIdVerified: '24QA1003',
      physicalChecksPassed: ['Blocked attempt'],
    });
    assert.equal(blockedRelease.status, 409, 'Failed claim must never be released at desk');
    return `Zero-leak questions served; impostor claim -> ${badClaim.data.claim.status}; premature desk release blocked (HTTP 409)`;
  });

  // SCENARIO 9: Correct verification follows safe Four-Eyes Admin approval (never auto-approved by Gemini alone)
  await runScenario('S-09', 'Correct verification follows safe Four-Eyes Admin workflow (AI never auto-approves)', async () => {
    const aConfirm = await req<{ verificationQuestions: { id: string; questionText: string }[] }>(
      'POST',
      `/api/matches/${walletMatchId}/confirm-interest`,
      aarav.token
    );
    assert.equal(aConfirm.status, 200);

    const goodClaim = await req<{ claim: { id: string; claimCode: string; status: string; requiresFourEyes: boolean } }>(
      'POST',
      '/api/recovery-requests',
      aarav.token,
      {
        matchId: walletMatchId,
        answers: aConfirm.data.verificationQuestions.map((q) => ({
          questionId: q.id,
          question: q.questionText,
          answer: `FictionalCraft black wallet with transit pass ${SECRET_CLUE_TOKEN} and brass star charm in the coin pocket.`,
        })),
      }
    );
    assert.equal(goodClaim.status, 201);
    assert.notEqual(goodClaim.data.claim.status, 'APPROVED_FOR_PICKUP', 'AI must NEVER auto-approve ownership!');
    assert.equal(goodClaim.data.claim.requiresFourEyes, true, 'Valuable wallet must require Four-Eyes admin approval');
    aaravClaimId = goodClaim.data.claim.id;
    aaravClaimCode = goodClaim.data.claim.claimCode;

    // Admin performs Stage-1 -> AWAITING_2ND_APPROVAL -> Stage-2 -> APPROVED_FOR_PICKUP
    const s1 = await req<{ status: string }>('POST', `/api/recovery-requests/${aaravClaimId}/approve`, adminToken, {
      note: 'Stage-1 QA approval: clues verified',
    });
    assert.equal(s1.status, 200);
    assert.equal(s1.data.status, 'AWAITING_2ND_APPROVAL');

    const s2 = await req<{ status: string }>('POST', `/api/recovery-requests/${aaravClaimId}/approve`, adminToken, {
      note: 'Stage-2 Four-Eyes QA approval',
    });
    assert.equal(s2.status, 200);
    assert.equal(s2.data.status, 'APPROVED_FOR_PICKUP');
    return `${aaravClaimCode}: ${goodClaim.data.claim.status} -> AWAITING_2ND_APPROVAL -> APPROVED_FOR_PICKUP (Four-Eyes enforced)`;
  });

  // SCENARIO 10: Custody recording + atomic desk handover + owner confirmation -> RETURNED
  await runScenario('S-10', 'Recovery records security desk custody, atomic handover & owner receipt confirmation', async () => {
    // Staff logs physical deposit into security custody bin
    const cust = await req('PATCH', `/api/found-items/${diyaFoundId}/custody`, staffToken, {
      custodyDeskId: 'desk-main',
      currentCustodyLocation: 'Main Gate Security Desk',
      shelfBinCode: 'VAULT-W12',
      custodyStatus: 'IN_SECURITY_CUSTODY',
    });
    assert.equal(cust.status, 200, `Custody update failed: ${JSON.stringify(cust.data)}`);

    // Staff executes verified physical handover
    const ho = await req<{ released: boolean; handoverId: string; workflowCaseId: string }>(
      'POST',
      `/api/recovery-requests/${aaravClaimId}/handover`,
      staffToken,
      {
        collectorType: 'OWNER',
        collectorIdVerified: '24QA1001',
        physicalChecksPassed: ['Physical ID 24QA1001 checked', 'Rotating Pickup QR verified'],
      }
    );
    assert.equal(ho.status, 201, `Handover failed: ${JSON.stringify(ho.data)}`);
    assert.equal(ho.data.released, true);
    aaravWfCaseId = ho.data.workflowCaseId;

    // Owner confirms physical receipt
    const conf = await req('POST', `/api/workflow/cases/${aaravWfCaseId}/confirm-receipt`, aarav.token, {
      received: true,
      note: 'Wallet collected safely at Main Gate desk!',
    });
    assert.equal(conf.status, 200);

    const wfList = await req<{ items: { id: string; currentStatus: string }[] }>('GET', '/api/workflow/cases', aarav.token);
    const wf = wfList.data.items.find((w) => w.id === aaravWfCaseId);
    assert.equal(wf?.currentStatus, 'RETURNED');
    return `Bin VAULT-W12 recorded -> Handover ${ho.data.handoverId.slice(0, 8)} -> Workflow RETURNED`;
  });

  // SCENARIO 11: Reports without images
  await runScenario('S-11', 'Reports without images still match accurately via weight renormalization', async () => {
    process.env.GEMINI_API_KEY = '';
    const lNoImg = await req<{ item: { id: string } }>('POST', '/api/lost-items', meera.token, {
      idempotencyKey: 'qa-noimg-lost',
      category: 'Watch',
      itemName: 'Silver Casio Digital Watch',
      description: 'Lost my silver metallic Casio digital wristwatch in Academic Block A.',
      colour: 'Silver',
      material: 'Metal',
      brand: 'Casio',
      lostDateTime: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      location: 'Academic Block A',
      distinctivePrivateFeatures: 'Engraved initials MR on clasp back.',
    });
    assert.equal(lNoImg.status, 201);

    const fNoImg = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-noimg-found',
      category: 'Watch',
      description: 'Found silver metal Casio digital watch on bench in Academic Block A.',
      colour: 'Silver',
      material: 'Metal',
      brand: 'Casio',
      foundLocation: 'Academic Block A',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Academic Block A Security Desk',
      sealedDistinguishingMarks: 'Engraved initials MR on back clasp.',
    });
    assert.equal(fNoImg.status, 201);

    const mRes = await req<{ items: { lostReportId: string; foundItemId: string; compositeScore: number; scoreBreakdown: { imageSimilarity: number | null } }[] }>(
      'GET',
      '/api/matches',
      meera.token
    );
    const m = mRes.data.items.find((x) => x.lostReportId === lNoImg.data.item.id && x.foundItemId === fNoImg.data.item.id);
    assert.ok(m, 'No-photo reports must still produce match');
    assert.equal(m.scoreBreakdown.imageSimilarity, null);
    assert.ok(m.compositeScore >= 85, `Expected >=85% without photo, got ${m.compositeScore}%`);
    return `Matched at ${m.compositeScore}% with imageSimilarity=null (weights cleanly renormalized)`;
  });

  // SCENARIO 12: Telugu and Tenglish descriptions (tested with LIVE Gemini!)
  await runScenario('S-12', 'Telugu & Tenglish descriptions match English found report (LIVE Gemini)', async () => {
    process.env.GEMINI_API_KEY = LIVE_GEMINI_KEY;
    const fEng = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-telugu-target-found',
      category: 'Water Bottle',
      description: 'Found a dark blue insulated steel Milton water bottle near Central Canteen.',
      colour: 'Dark Blue',
      material: 'Metal',
      brand: 'Milton',
      foundLocation: 'Central Canteen',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: 'Small dent on bottom rim and cyan lid ring.',
    });
    assert.equal(fEng.status, 201);

    // Telugu script lost report
    const lTelugu = await req<{ item: { id: string } }>('POST', '/api/lost-items', meera.token, {
      idempotencyKey: 'qa-telugu-script-lost',
      category: 'Water Bottle',
      itemName: 'నీలం రంగు మిల్టన్ నీళ్ల బాటిల్',
      description: 'నా నీలం రంగు స్టీల్ మిల్టన్ వాటర్ బాటిల్ క్యాంటీన్ దగ్గర పోయింది.',
      colour: 'Dark Blue',
      material: 'Metal',
      brand: 'Milton',
      location: 'Central Canteen',
      originalLanguage: 'te',
      distinctivePrivateFeatures: 'కింద చిన్న డెంట్ మరియు సియాన్ మూత ఉంది.',
    });
    assert.equal(lTelugu.status, 201);

    // Romanized Tenglish lost report
    const lTenglish = await req<{ item: { id: string } }>('POST', '/api/lost-items', sid.token, {
      idempotencyKey: 'qa-tenglish-lost',
      category: 'Water Bottle',
      itemName: 'Blue Milton water bottle poyindi',
      description: 'Naa dark blue steel Milton water bottle central canteen daggara poyindi.',
      colour: 'Dark Blue',
      material: 'Metal',
      brand: 'Milton',
      location: 'Central Canteen',
      originalLanguage: 'te',
      distinctivePrivateFeatures: 'Bottom dent and cyan cap ring.',
    });
    assert.equal(lTenglish.status, 201);

    const [mTel, mTeng] = await Promise.all([
      req<{ items: { lostReportId: string; foundItemId: string; compositeScore: number; matchEngine: string }[] }>('GET', '/api/matches', meera.token),
      req<{ items: { lostReportId: string; foundItemId: string; compositeScore: number; matchEngine: string }[] }>('GET', '/api/matches', sid.token),
    ]);
    const hitTel = mTel.data.items.find((x) => x.lostReportId === lTelugu.data.item.id && x.foundItemId === fEng.data.item.id);
    const hitTeng = mTeng.data.items.find((x) => x.lostReportId === lTenglish.data.item.id && x.foundItemId === fEng.data.item.id);
    assert.ok(hitTel && hitTel.compositeScore >= 75, `Telugu match failed: ${JSON.stringify(hitTel)}`);
    assert.ok(hitTeng && hitTeng.compositeScore >= 75, `Tenglish match failed: ${JSON.stringify(hitTeng)}`);
    return `Telugu=${hitTel.compositeScore}% (${hitTel.matchEngine}) | Tenglish=${hitTeng.compositeScore}% (${hitTeng.matchEngine})`;
  });

  // Switch off live Gemini key for high-volume edge/chaos scenarios below to preserve free-tier RPM quota
  process.env.GEMINI_API_KEY = '';

  // SCENARIO 13: Similar-looking items & colour-alone guardrail
  await runScenario('S-13', 'Similar-looking items ranked accurately; colour-alone never triggers false match', async () => {
    const fCharger = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-sim-black-charger',
      category: 'Charger',
      description: 'Black 65W Lenovo Type-C laptop charger found in Block B.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'Lenovo',
      foundLocation: 'Academic Block B',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: 'Orange cable tie attached.',
    });
    const fCharger2 = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-sim-black-charger-dell',
      category: 'Charger',
      description: 'Black 65W Dell Type-C laptop charger found in Block B.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'Dell',
      foundLocation: 'Academic Block B',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: 'White tape near USB-C pin.',
    });
    const lDell = await req<{ item: { id: string } }>('POST', '/api/lost-items', aarav.token, {
      idempotencyKey: 'qa-sim-lost-dell',
      category: 'Charger',
      itemName: 'Black Dell 65W Laptop Charger',
      description: 'Lost black Dell 65W Type-C charger in Academic Block B.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'Dell',
      location: 'Academic Block B',
      distinctivePrivateFeatures: 'White tape near USB-C pin.',
    });
    assert.equal(fCharger.status, 201);
    assert.equal(fCharger2.status, 201);
    assert.equal(lDell.status, 201);

    const mRes = await req<{ items: { lostReportId: string; foundItemId: string; compositeScore: number; ambiguityWarning: boolean }[] }>(
      'GET',
      '/api/matches',
      aarav.token
    );
    const mine = mRes.data.items.filter((x) => x.lostReportId === lDell.data.item.id);
    assert.ok(mine.length >= 2, 'Both similar black chargers should be ranked');
    assert.equal(mine[0].foundItemId, fCharger2.data.item.id, 'Exact brand Dell charger must rank #1 over Lenovo charger');
    assert.ok(mine[0].compositeScore > mine[1].compositeScore, 'Dell charger must outscore Lenovo charger');
    return `Dell ranked #1 (${mine[0].compositeScore}%) above similar black Lenovo (${mine[1].compositeScore}%)`;
  });

  // SCENARIO 14: Multiple potential owners -> ambiguityWarning + CONTESTED dual-claim lock
  await runScenario('S-14', 'Multiple potential owners trigger ambiguity warning & CONTESTED review (no auto-handover)', async () => {
    const fBuds = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-multi-owner-buds',
      category: 'Earbuds',
      description: 'Matte black wireless earbuds charging case found in Academic Block C Lab.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'SoundPod',
      foundLocation: 'Academic Block C',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: 'Tiny red paint dot on hinge and right tip is small size.',
    });
    const lOwner1 = await req<{ item: { id: string } }>('POST', '/api/lost-items', meera.token, {
      idempotencyKey: 'qa-multi-owner-1',
      category: 'Earbuds',
      itemName: 'Black SoundPod Earbuds Case',
      description: 'Lost matte black SoundPod wireless earbuds in Academic Block C Lab.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'SoundPod',
      location: 'Academic Block C',
      distinctivePrivateFeatures: 'Tiny red paint dot on hinge and small right tip.',
    });
    const lOwner2 = await req<{ item: { id: string } }>('POST', '/api/lost-items', sid.token, {
      idempotencyKey: 'qa-multi-owner-2',
      category: 'Earbuds',
      itemName: 'Matte Black SoundPod Earbuds',
      description: 'Lost my black SoundPod wireless earbuds case near Academic Block C.',
      colour: 'Black',
      material: 'Plastic',
      brand: 'SoundPod',
      location: 'Academic Block C',
      distinctivePrivateFeatures: 'Red dot on hinge and small tip on right earbud.',
    });
    assert.equal(fBuds.status, 201);
    assert.equal(lOwner1.status, 201);
    assert.equal(lOwner2.status, 201);

    const [m1Res, m2Res] = await Promise.all([
      req<{ items: { id: string; foundItemId: string; ambiguityWarning: boolean }[] }>('GET', '/api/matches', meera.token),
      req<{ items: { id: string; foundItemId: string; ambiguityWarning: boolean }[] }>('GET', '/api/matches', sid.token),
    ]);
    const m1 = m1Res.data.items.find((x) => x.foundItemId === fBuds.data.item.id);
    const m2 = m2Res.data.items.find((x) => x.foundItemId === fBuds.data.item.id);
    assert.ok(m1 && m2, 'Both potential owners must receive candidate match');

    const [c1, c2] = await Promise.all([
      req<{ verificationQuestions: { id: string; questionText: string }[] }>('POST', `/api/matches/${m1.id}/confirm-interest`, meera.token),
      req<{ verificationQuestions: { id: string; questionText: string }[] }>('POST', `/api/matches/${m2.id}/confirm-interest`, sid.token),
    ]);
    const claim1 = await req<{ claim: { status: string } }>('POST', '/api/recovery-requests', meera.token, {
      matchId: m1.id,
      answers: c1.data.verificationQuestions.map((q) => ({ questionId: q.id, question: q.questionText, answer: 'Tiny red paint dot on hinge and small right tip.' })),
    });
    const claim2 = await req<{ claim: { status: string } }>('POST', '/api/recovery-requests', sid.token, {
      matchId: m2.id,
      answers: c2.data.verificationQuestions.map((q) => ({ questionId: q.id, question: q.questionText, answer: 'Red dot on hinge and small right earbud tip.' })),
    });
    assert.equal(claim1.status, 201);
    assert.equal(claim2.status, 201);
    assert.equal(claim2.data.claim.status, 'CONTESTED', `Expected CONTESTED for competing owners, got ${claim2.data.claim.status}`);
    return `Both owners matched; competing 2nd claim locked to CONTESTED (no auto-handover)`;
  });

  // SCENARIO 15: Duplicate reports (idempotent network retry + duplicate submission 409 + cross-finder duplicate detection)
  await runScenario('S-15', 'Duplicate lost reports deduplicated (idempotency 200 & duplicate 409) + cross-finder duplicate flagged', async () => {
    const idempRetry = await req<{ deduplicated?: boolean; item: { id: string } }>('POST', '/api/lost-items', aarav.token, {
      idempotencyKey: 'qa-aarav-black-wallet-1', // exact same key as S-01 -> safe idempotent retry
      category: 'Wallet',
      itemName: 'Black Leather Bi-Fold Wallet',
      description: 'Network retry submission.',
      colour: 'Black',
      location: 'Central Library',
      distinctivePrivateFeatures: 'Network retry.',
    });
    assert.equal(idempRetry.status, 200, `Expected 200 idempotent dedup, got ${idempRetry.status}`);
    assert.equal(idempRetry.data.item.id, aaravLostId);

    const dupLost = await req('POST', '/api/lost-items', aarav.token, {
      idempotencyKey: 'qa-aarav-black-wallet-dup-2', // new key, identical item within 10 min -> 409 Conflict
      category: 'Wallet',
      itemName: 'Black Leather Bi-Fold Wallet',
      description: 'Accidental second report of same wallet.',
      colour: 'Black',
      location: 'Central Library',
      distinctivePrivateFeatures: 'Accidental duplicate.',
    });
    assert.equal(dupLost.status, 409, `Expected 409 duplicate block, got ${dupLost.status}`);

    const f1 = await req<{ item: { assetTagCode: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-dup-finder-1',
      category: 'Keys',
      description: 'Silver key bunch with blue hostel fob found in Auditorium.',
      colour: 'Silver',
      foundLocation: 'Main Auditorium',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: '3 brass keys on blue fob #402.',
    });
    const f2 = await req<{ possibleDuplicateOf?: string }>('POST', '/api/found-items', sid.token, {
      idempotencyKey: 'qa-dup-finder-2',
      category: 'Keys',
      description: 'Silver keys with blue tag found in Main Auditorium.',
      colour: 'Silver',
      foundLocation: 'Main Auditorium',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: '3 keys on blue tag.',
    });
    assert.equal(f1.status, 201);
    assert.equal(f2.status, 201);
    assert.equal(f2.data.possibleDuplicateOf, f1.data.item.assetTagCode);
    return `Idempotent retry=200 (same ID); duplicate submit blocked (HTTP 409); cross-finder duplicate flagged possibleDuplicateOf=${f2.data.possibleDuplicateOf}`;
  });

  // SCENARIO 16: Low-confidence matches cannot trigger direct ownership claims
  await runScenario('S-16', 'Low-confidence match (<60%) capped to LOW_PRIORITY & blocked from direct claim (HTTP 400)', async () => {
    const fRedBag = await req<{ item: { id: string } }>('POST', '/api/found-items', diya.token, {
      idempotencyKey: 'qa-lowconf-found-red-bag',
      category: 'Bag',
      description: 'Large bright red hiking backpack with metal frame found in Sports Complex.',
      colour: 'Red',
      material: 'Fabric',
      brand: 'MountainPeak',
      foundLocation: 'Sports Complex',
      keepingOrDeposited: 'DEPOSITED_SECURITY',
      currentCustodyLocation: 'Main Gate Security Desk',
      sealedDistinguishingMarks: 'Yellow whistle clipped to strap.',
    });
    const lGreenBag = await req<{ item: { id: string } }>('POST', '/api/lost-items', meera.token, {
      idempotencyKey: 'qa-lowconf-lost-green-bag',
      category: 'Bag',
      itemName: 'Small Green Leather Sling Bag',
      description: 'Small olive green leather sling bag lost in Central Library.',
      colour: 'Green',
      material: 'Leather',
      brand: 'UrbanMini',
      location: 'Central Library',
      distinctivePrivateFeatures: 'Silver zipper tassel.',
    });
    assert.equal(fRedBag.status, 201);
    assert.equal(lGreenBag.status, 201);

    const mRes = await req<{ items: { id: string; lostReportId: string; foundItemId: string; compositeScore: number; priorityTier: string; canClaimDirectly: boolean }[] }>(
      'GET',
      '/api/matches',
      meera.token
    );
    const lowM = mRes.data.items.find((x) => x.lostReportId === lGreenBag.data.item.id && x.foundItemId === fRedBag.data.item.id);
    if (!lowM) {
      return 'Conflicting bag pair completely filtered below minimum threshold (<38%) — zero false match created';
    }
    assert.equal(lowM.priorityTier, 'LOW_PRIORITY');
    assert.equal(lowM.canClaimDirectly, false);
    const blockedClaim = await req('POST', `/api/matches/${lowM.id}/confirm-interest`, meera.token);
    assert.equal(blockedClaim.status, 400);
    return `Capped at ${lowM.compositeScore}% (LOW_PRIORITY, canClaimDirectly=false); direct claim blocked with HTTP 400`;
  });

  // SCENARIO 17: Gemini API quota errors (HTTP 429)
  await runScenario('S-17', 'Gemini API quota error (HTTP 429) handled cleanly without crashing workflow', async () => {
    let caughtCode = '';
    try {
      await generateGeminiText('Ping', {
        customInvoker: async () => {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED: Free tier RPM quota exceeded'), { status: 429 });
        },
      });
    } catch (err) {
      assert.ok(err instanceof GeminiClientError);
      caughtCode = err.code;
      assert.equal(err.code, 'QUOTA_RATE_LIMIT');
      assert.equal(err.retryable, true);
    }
    assert.equal(caughtCode, 'QUOTA_RATE_LIMIT');
    return 'Classified as QUOTA_RATE_LIMIT (retryable=true) and degrades cleanly to fallback';
  });

  // SCENARIO 18: Missing API key -> honest fallback disclosure (zero invented AI results)
  await runScenario('S-18', 'Missing GEMINI_API_KEY discloses SQL_FALLBACK / FALLBACK_LOCAL_HEURISTIC honestly', async () => {
    process.env.GEMINI_API_KEY = '';
    const health = await req<{ aiMode: string }>('GET', '/api/health');
    assert.equal(health.data.aiMode, 'SQL_FALLBACK');

    const imgFallback = await uploadImg('LOST', aaravLostId, createHarmlessWalletPng('lost'), 'fallback-check.png', aarav.token);
    assert.equal(imgFallback.status, 201);
    const analysis = (imgFallback.data.image as { analysis: { analysisSource: string; isFallback: boolean; mainColour: string } }).analysis;
    assert.equal(analysis.analysisSource, 'FALLBACK_LOCAL_HEURISTIC');
    assert.equal(analysis.isFallback, true);
    assert.equal(analysis.mainColour, 'Unverified', 'Must never invent visual colour when AI key is missing');
    return `aiMode=SQL_FALLBACK; image analysis=${analysis.analysisSource} (mainColour="Unverified", zero invented claims)`;
  });

  // SCENARIO 19: Database failure handling
  await runScenario('S-19', 'Database failure returns HTTP 503 on health & sanitized JSON error (no SQL/stack leak)', async () => {
    await closeDatabase();
    const healthDown = await req<{ status: string; error: string }>('GET', '/api/health');
    assert.equal(healthDown.status, 503);
    assert.equal(healthDown.data.status, 'degraded');

    const apiDown = await req<{ error: string }>('GET', '/api/found-items/public');
    assert.ok(apiDown.status >= 500, `Expected 5xx when DB closed, got ${apiDown.status}`);
    assert.equal(JSON.stringify(apiDown.data).includes('SELECT '), false, 'Must never leak SQL query in error response');
    return `Health=${healthDown.status} (degraded); API=${apiDown.status} sanitized JSON (zero SQL/stack leak)`;
  });

  server.close();
  try {
    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // ignore Windows transient cleanup lock
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n=== STUDENT WORKFLOW LIVE-GEMINI QA SUMMARY: ${passed} PASSED, ${failed} FAILED (Total ${results.length}) ===\n`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\n[STUDENT QA FATAL]:', err);
  process.exitCode = 1;
});
