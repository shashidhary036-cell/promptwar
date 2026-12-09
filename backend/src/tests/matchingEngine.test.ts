/**
 * RECLAIMAI — AI Matching Engine, Text Understanding, Image Fallback & Guardrails Test Suite
 * Validates all 12 core requirements of Prompt 4 rigorously.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PG_DATA_DIR = './data/pgdata_matching_test';
process.env.DATABASE_URL = '';
process.env.GEMINI_API_KEY = ''; // Explicitly test honest non-fabricating fallback behavior!

import { createApp } from '../app.js';
import { getMatchingConfig, updateMatchingConfig } from '../config/matchingConfig.js';
import { closeDatabase, getDb, initDatabase } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';
import { analyzeItemImage } from '../services/aiImageAnalysisService.js';
import { evaluateMatchPair, FoundItemForMatch, LostItemForMatch } from '../services/matchingEngine.js';

function baseLost(overrides: Partial<LostItemForMatch> = {}): LostItemForMatch {
  return {
    id: 'l-1',
    userId: 'u-1',
    itemName: 'Black leather wallet',
    category: 'Wallet',
    description: 'Black leather wallet lost near library.',
    colour: 'Black',
    brand: 'Unspecified',
    material: 'Leather',
    location: 'Central Library',
    zones: ['Central Library'],
    locationUnknown: false,
    distinctivePrivateFeatures: 'SBI card inside',
    originalLanguage: 'en',
    createdAt: new Date().toISOString(),
    urgency: 'P0_URGENT',
    ...overrides,
  };
}

function baseFound(overrides: Partial<FoundItemForMatch> = {}): FoundItemForMatch {
  return {
    id: 'f-1',
    assetTagCode: 'REC-TEST-1',
    category: 'Wallet',
    description: 'Dark brown small purse found near reading room.',
    colour: 'Dark Brown',
    brand: 'Unspecified',
    material: 'Leather',
    foundLocation: 'Central Library',
    currentCustodyLocation: 'Central Library Circulation Desk',
    custodyStatus: 'IN_SECURITY_CUSTODY',
    valueTier: 'CRITICAL',
    originalLanguage: 'en',
    foundDateTime: new Date().toISOString(),
    ...overrides,
  };
}

async function run() {
  console.log('\nRunning ReclaimAI Matching Engine & Guardrails Test Suite\n');

  // 1. Prompt Example: "Black leather wallet" vs "Dark brown small purse"
  const walletPurse = await evaluateMatchPair(
    baseLost({ itemName: 'Black leather wallet', description: 'Black leather wallet.' }),
    baseFound({ category: 'Other', description: 'Dark brown small purse.', colour: 'Dark Brown' })
  );
  assert.ok(walletPurse.compositeScore >= 65 && walletPurse.compositeScore <= 95, `Expected 65–95, got ${walletPurse.compositeScore}`);
  assert.equal(walletPurse.isFallback, true);
  assert.ok(walletPurse.fallbackNotice && walletPurse.fallbackNotice.includes('Fallback'));
  assert.ok(walletPurse.advisoryDisclaimer.includes('recommendation'));
  console.log(`✓ [1] Synonym & nuance check ("Black leather wallet" ↔ "Dark brown small purse"): ${walletPurse.compositeScore}% (${walletPurse.priorityTier})`);

  // 2. Telugu + Indian English cross-lingual match
  const teluguMatch = await evaluateMatchPair(
    baseLost({
      category: 'Other',
      itemName: 'Yellow cloth bag with medicines',
      description: 'My mother lost her yellow cloth bag with BP tablets and steel dabba',
      colour: 'Yellow',
      material: 'Cloth',
      location: 'Main Auditorium & SAC',
      zones: ['Main Auditorium & SAC'],
      originalLanguage: 'en',
    }),
    baseFound({
      category: 'Other',
      description: 'పసుపు రంగు బట్ట సంచి ఆడిటోరియం దగ్గర దొరికింది, లోపల మందులు మరియు స్టీల్ డబ్బా ఉన్నాయి.',
      colour: 'Yellow',
      material: 'Cloth',
      foundLocation: 'Main Auditorium & SAC',
      originalLanguage: 'te',
    })
  );
  assert.ok(teluguMatch.compositeScore >= 80, `Expected HIGH_PRIORITY >= 80, got ${teluguMatch.compositeScore}`);
  assert.equal(teluguMatch.priorityTier, 'HIGH_PRIORITY');
  assert.equal(teluguMatch.crossLingualMatched, true);
  console.log(`✓ [2] Cross-lingual English ↔ Telugu match: ${teluguMatch.compositeScore}% (${teluguMatch.priorityTier})`);

  // 3. Missing photos must NOT disqualify
  assert.equal(teluguMatch.scoreBreakdown.imageSimilarity, null);
  assert.ok(teluguMatch.compositeScore >= 80, 'Missing photograph must smoothly renormalize weight without disqualifying');
  console.log('✓ [3] Missing photograph weight renormalization verified (no unfair disqualification)');

  // 4. Matching colour ALONE must NEVER be sufficient
  const colourOnly = await evaluateMatchPair(
    baseLost({ category: 'Water Bottle', itemName: 'Black Milton bottle', description: 'Black steel flask', colour: 'Black', material: 'Metal' }),
    baseFound({ category: 'Laptop', description: 'Black Dell notebook laptop', colour: 'Black', material: 'Plastic', brand: 'Dell' })
  );
  assert.equal(colourOnly.guardrailApplied, 'COLOUR_ALONE_INSUFFICIENT');
  assert.ok(colourOnly.compositeScore <= 35, `Colour alone must score <= 35, got ${colourOnly.compositeScore}`);
  assert.equal(colourOnly.qualifiesForRecord, false);
  console.log(`✓ [4] Guardrail: Colour alone disqualified (${colourOnly.compositeScore}%, ${colourOnly.guardrailApplied})`);

  // 5. Matching category ALONE must NEVER be sufficient
  const categoryOnly = await evaluateMatchPair(
    baseLost({ category: 'Mobile Phone', itemName: 'Red iPhone 15 Pro', description: 'Red titanium flagship phone', colour: 'Red', brand: 'Apple', location: 'Sports Complex & Courts', zones: ['Sports Complex & Courts'] }),
    baseFound({ category: 'Mobile Phone', description: 'White tiny keypad handset with cracked plastic cover', colour: 'White', brand: 'Nokia', foundLocation: 'Main Gate & Campus Bus Bay' })
  );
  assert.equal(categoryOnly.guardrailApplied, 'CATEGORY_ALONE_INSUFFICIENT');
  assert.ok(categoryOnly.compositeScore < 60, `Category alone must stay LOW_PRIORITY (<60), got ${categoryOnly.compositeScore}`);
  assert.equal(categoryOnly.priorityTier, 'LOW_PRIORITY');
  console.log(`✓ [5] Guardrail: Category alone capped to LOW_PRIORITY (${categoryOnly.compositeScore}%, ${categoryOnly.guardrailApplied})`);

  // 6. Old report (45 days old) can STILL match newly found item
  const fortyFiveDaysAgo = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
  const oldReportMatch = await evaluateMatchPair(
    baseLost({
      category: 'Charger',
      itemName: 'Dell 65W Type-C Laptop Charger',
      description: 'Black Dell 65W USB-C power adapter left in Block C',
      colour: 'Black',
      brand: 'Dell',
      location: 'Academic Block C (CSE)',
      zones: ['Academic Block C (CSE)'],
      lostDateTime: fortyFiveDaysAgo,
      createdAt: fortyFiveDaysAgo,
    }),
    baseFound({
      category: 'Charger',
      description: 'Black Dell 65W Type-C laptop charger found in Block C Lab',
      colour: 'Black',
      brand: 'Dell',
      foundLocation: 'Academic Block C (CSE)',
      foundDateTime: new Date().toISOString(),
    })
  );
  assert.ok(oldReportMatch.compositeScore >= 72, `45-day-old report should still match strongly, got ${oldReportMatch.compositeScore}`);
  console.log(`✓ [6] 45-day-old historical report matches newly found item cleanly (${oldReportMatch.compositeScore}%)`);

  // 7. Honest Image Analysis Fallback (NEVER invents AI brand/category!)
  const tinyBuf = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]);
  const fallbackImg = await analyzeItemImage({
    imageBuffer: tinyBuf,
    mimeType: 'image/jpeg',
    reportedCategory: 'Mobile Phone',
  });
  assert.equal(fallbackImg.analysisSource, 'FALLBACK_LOCAL_HEURISTIC');
  assert.equal(fallbackImg.isFallback, true);
  assert.equal(fallbackImg.visibleBrandOrModel, null, 'Fallback must NEVER fabricate a brand/model');
  assert.equal(fallbackImg.imageQuality, 'LOW_BLURRY');
  assert.ok(fallbackImg.uncertaintyNotice && fallbackImg.uncertaintyNotice.includes('NOT invented'));
  console.log('✓ [7] Honest AI Image Fallback verified (flags tiny/blurry quality, invents zero AI facts)');

  // 8–12. End-to-End DB + API Checks: Ranking, Low-Confidence Claim Block, Update Re-Match, Returned Retirement, Config Tuning
  const testDir = path.resolve(process.cwd(), './data/pgdata_matching_test');
  fs.rmSync(testDir, { recursive: true, force: true });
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

  const stuLogin = await reqApi('POST', '/api/auth/login', undefined, { email: 'arjun.reddy@campus.edu.in', password: 'Reclaim@123' });
  const admLogin = await reqApi('POST', '/api/auth/login', undefined, { email: 'kavitha.menon@campus.edu.in', password: 'Reclaim@123' });
  const stuToken = stuLogin.data.token as string;
  const admToken = admLogin.data.token as string;

  // Create 2 found bottles (one exact match, one weaker adjacent match) + 1 lost bottle -> verify ranked & no duplicates!
  await reqApi('POST', '/api/found-items', admToken, {
    category: 'Water Bottle',
    description: 'Green Cello sports shaker bottle left in Sports Complex.',
    colour: 'Green',
    brand: 'Cello',
    foundLocation: 'Sports Complex & Courts',
    keepingOrDeposited: 'DEPOSITED_SECURITY',
    currentCustodyLocation: 'Sports Complex Custodian Room',
    sealedDistinguishingMarks: 'White gym decal on cap',
  });
  await reqApi('POST', '/api/found-items', admToken, {
    category: 'Water Bottle',
    description: 'Blue plain plastic bottle near Hostel Gate.',
    colour: 'Dark Blue',
    brand: 'Generic',
    foundLocation: 'Boys & Girls Hostel Blocks (H1–H6)',
    keepingOrDeposited: 'DEPOSITED_SECURITY',
    currentCustodyLocation: 'Hostel Complex Warden Office',
    sealedDistinguishingMarks: 'Scratched bottom',
  });

  const lostBottle = await reqApi('POST', '/api/lost-items', stuToken, {
    category: 'Water Bottle',
    itemName: 'Green Cello Shaker Bottle',
    description: 'Green Cello protein shaker bottle left at Sports Complex.',
    colour: 'Green',
    brand: 'Cello',
    location: 'Sports Complex & Courts',
    distinctivePrivateFeatures: 'White gym decal on cap',
  });
  assert.equal(lostBottle.status, 201);
  const lostBottleId = lostBottle.data.item.id as string;

  const matchesList = await reqApi('GET', '/api/matches', stuToken);
  const bottleMatches = matchesList.data.items.filter((m: { lostReportId: string }) => m.lostReportId === lostBottleId);
  assert.ok(bottleMatches.length >= 1);
  // Assert strictly ranked descending
  for (let i = 1; i < bottleMatches.length; i++) {
    assert.ok(bottleMatches[i - 1].compositeScore >= bottleMatches[i].compositeScore, 'Matches must be ranked descending');
  }
  console.log(`✓ [8] Multiple candidates ranked cleanly descending (top score ${bottleMatches[0].compositeScore}%)`);

  // Update lost report -> triggers re-match WITHOUT creating duplicate match rows!
  const beforeCount = bottleMatches.length;
  const updRes = await reqApi('PATCH', `/api/lost-items/${lostBottleId}`, stuToken, {
    description: 'Updated: Green Cello protein shaker bottle with gym decal near Sports Complex.',
  });
  assert.equal(updRes.status, 200);
  const afterMatches = (await reqApi('GET', '/api/matches', stuToken)).data.items.filter(
    (m: { lostReportId: string }) => m.lostReportId === lostBottleId
  );
  assert.equal(afterMatches.length, beforeCount, 'Re-matching on update must upsert without creating duplicate matches');
  console.log('✓ [9] Re-matching on report update & zero duplicate matches verified');

  // Verify LOW_PRIORITY (< 60%) match CANNOT trigger a direct ownership claim by Student
  const db = getDb();
  const lowMatchId = '99999999-9999-4999-8999-999999999999';
  const anyFound = await db.query<{ id: string }>(`SELECT id FROM found_items WHERE custody_status = 'IN_SECURITY_CUSTODY' LIMIT 1`);
  await db.query(
    `INSERT INTO matches (id, lost_item_id, found_item_id, match_engine, composite_score, priority_tier, is_fallback, status)
     VALUES ($1,$2,$3,'SQL_FALLBACK',42,'LOW_PRIORITY',TRUE,'NEW')
     ON CONFLICT (lost_item_id, found_item_id) DO UPDATE SET composite_score = 42, priority_tier = 'LOW_PRIORITY'`,
    [lowMatchId, lostBottleId, anyFound.rows[0].id]
  );
  const insertedLow = await db.query<{ id: string }>(
    'SELECT id FROM matches WHERE lost_item_id = $1 AND found_item_id = $2',
    [lostBottleId, anyFound.rows[0].id]
  );
  const lowClaimAttempt = await reqApi('POST', '/api/recovery-requests', stuToken, {
    matchId: insertedLow.rows[0].id,
    answers: [{ question: 'Marks', answer: 'Guessing details on low match' }],
  });
  assert.equal(lowClaimAttempt.status, 400, 'LOW_PRIORITY match (<60%) must be blocked from direct ownership claims');
  console.log('✓ [10] Low-confidence match (<60%) blocked from direct claim (HTTP 400)');

  // Closing lost report retires all its open matches immediately
  await reqApi('PATCH', `/api/lost-items/${lostBottleId}`, stuToken, { status: 'CLOSED' });
  const postCloseMatches = (await reqApi('GET', '/api/matches', stuToken)).data.items.filter(
    (m: { lostReportId: string }) => m.lostReportId === lostBottleId
  );
  assert.equal(postCloseMatches.length, 0, 'Closed/returned items must NOT remain available in active matches');
  console.log('✓ [11] Returned/closed item immediately retired from active matches');

  // Configurable weights & thresholds Admin API + Recompute
  const cfgPatch = await reqApi('PATCH', '/api/admin/matching-config', admToken, {
    weights: { image: 0.25, description: 0.30, categoryAttributes: 0.20, location: 0.15, time: 0.10 },
    thresholds: { highPriorityMin: 82, possibleMatchMin: 62 },
  });
  assert.equal(cfgPatch.status, 200);
  assert.equal(getMatchingConfig().thresholds.highPriorityMin, 82);
  const recompute = await reqApi('POST', '/api/admin/matches/recompute', admToken);
  assert.equal(recompute.status, 200);
  assert.equal(recompute.data.recomputed, true);
  // Restore defaults
  updateMatchingConfig({ thresholds: { highPriorityMin: 80, possibleMatchMin: 60 } });
  console.log('✓ [12] Configurable weights, priority thresholds & live match recompute API verified\n');

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  try {
    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Ignore transient Windows/OneDrive directory lock on cleanup
  }
  console.log('ALL 12 AI MATCHING, GUARDRAILS & FALLBACK VERIFICATION TESTS PASSED!\n');
}

run().catch(async (err) => {
  console.error('MATCHING TEST FAILURE:', err);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
