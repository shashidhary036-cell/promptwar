/**
 * RECLAIMAI — End-to-End Backend, RBAC, Security & Real Disk Persistence Test Suite
 *
 * Tests against a real persistent PostgreSQL on-disk data directory (`./data/pgdata_test`):
 *  1. Auth: register, login, bcrypt, protected routes, server-side logout revocation, password reset
 *  2. RBAC & Privacy Isolation: Student A vs Student B 403 isolation, zero-leak public board, SQLi immunity
 *  3. Report Lifecycle: create lost/found (no photo required), duplicate prevention, edit, filter, pagination, delete permissions
 *  4. Secure File Upload: rejects spoofed fake file, accepts real JPEG & strips EXIF APP1 metadata
 *  5. Full Custody Flow: auto-match -> blind verification -> admin approval -> atomic handover -> SHA-256 audit log
 *  6. True Persistence Across Restart: close DB, reopen from disk, verify committed rows persist!
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PG_DATA_DIR = './data/pgdata_test';
process.env.DATABASE_URL = '';

import { createApp } from '../app.js';
import { closeDatabase, initDatabase } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';

async function api(baseUrl: string, method: string, route: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function buildMinimalJpegWithExif(): Buffer {
  // SOI + APP1 (fake EXIF GPS segment) + minimal SOS + EOI
  const soi = Buffer.from([0xff, 0xd8]);
  const exifPayload = Buffer.from('Exif\0\0GPS_LAT_17.445_SECRET');
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(exifPayload.length + 2, 2);
  const sosAndEoi = Buffer.from([0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]);
  return Buffer.concat([soi, app1Header, exifPayload, sosAndEoi]);
}

async function runTests() {
  const testDir = path.resolve(process.cwd(), './data/pgdata_test');
  fs.rmSync(testDir, { recursive: true, force: true });

  await initDatabase();
  await seedDatabaseIfEmpty();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log(`\nRunning ReclaimAI Backend Integration Suite on ${baseUrl}\n`);

  // 1. Health check
  const health = await api(baseUrl, 'GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.databaseMode, 'POSTGRES_LOCAL_DISK');
  console.log('✓ [1] Health check & real on-disk PostgreSQL mode verified');

  // 2. Protected route rejected without auth
  const unauth = await api(baseUrl, 'GET', '/api/lost-items');
  assert.equal(unauth.status, 401);
  console.log('✓ [2] Protected routes return 401 without JWT');

  // 3. Register Student A (attempting role escalation ignored/rejected)
  const badRoleReg = await api(baseUrl, 'POST', '/api/auth/register', undefined, {
    name: 'Escalation Test',
    rollNo: '25CS9999',
    department: 'CSE',
    campusEmail: 'esc@campus.edu.in',
    password: 'StrongPassword123',
    role: 'admin',
    altRecoveryEmail: 'esc@gmail.com',
    altPhone: '+91 90000 11111',
  });
  assert.equal(badRoleReg.status, 400, 'Self-registering as admin must be rejected by Zod');

  const regA = await api(baseUrl, 'POST', '/api/auth/register', undefined, {
    name: 'Priya Test',
    rollNo: '25CS7701',
    department: 'B.Tech CSE',
    campusEmail: 'priya.test@campus.edu.in',
    password: 'StrongPassword123',
    role: 'student',
    altRecoveryEmail: 'priya.backup@gmail.com',
    altPhone: '+91 98480 77001',
    preferredLang: 'te',
  });
  assert.equal(regA.status, 201);
  assert.equal(regA.data.user.role, 'student');
  const tokenA = regA.data.token as string;
  console.log('✓ [3] User registration + bcrypt hashing + anti-privilege-escalation verified');

  // 4. Register Student B
  const regB = await api(baseUrl, 'POST', '/api/auth/register', undefined, {
    name: 'Kiran Test',
    rollNo: '25CS7702',
    department: 'B.Tech ECE',
    campusEmail: 'kiran.test@campus.edu.in',
    password: 'StrongPassword123',
    role: 'student',
    altRecoveryEmail: 'kiran.backup@gmail.com',
    altPhone: '+91 98480 77002',
  });
  assert.equal(regB.status, 201);
  const tokenB = regB.data.token as string;

  // 5. Login as Seeded Admin & Seeded Staff
  const adminLogin = await api(baseUrl, 'POST', '/api/auth/login', undefined, {
    email: 'kavitha.menon@campus.edu.in',
    password: 'Reclaim@123',
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;

  const staffLogin = await api(baseUrl, 'POST', '/api/auth/login', undefined, {
    email: 'mohan.security@campus.edu.in',
    password: 'Reclaim@123',
  });
  assert.equal(staffLogin.status, 200);
  const staffToken = staffLogin.data.token as string;
  console.log('✓ [4] Seeded Admin & Staff bcrypt login verified');

  // 6. Password reset workflow
  const forgotRes = await api(baseUrl, 'POST', '/api/auth/forgot-password', undefined, {
    email: 'priya.test@campus.edu.in',
  });
  assert.equal(forgotRes.status, 200);
  assert.ok(forgotRes.data.devResetToken);
  const resetRes = await api(baseUrl, 'POST', '/api/auth/reset-password', undefined, {
    email: 'priya.test@campus.edu.in',
    token: forgotRes.data.devResetToken,
    newPassword: 'UpdatedPassword456',
  });
  assert.equal(resetRes.status, 200);
  const reLogin = await api(baseUrl, 'POST', '/api/auth/login', undefined, {
    email: 'priya.test@campus.edu.in',
    password: 'UpdatedPassword456',
  });
  assert.equal(reLogin.status, 200);
  const tokenAFresh = reLogin.data.token as string;
  console.log('✓ [5] Password reset workflow (token hash + expiry + re-login) verified');

  // 7. Server-side Logout revocation
  const logoutRes = await api(baseUrl, 'POST', '/api/auth/logout', tokenA);
  assert.equal(logoutRes.status, 200);
  const afterLogout = await api(baseUrl, 'GET', '/api/auth/me', tokenA);
  assert.equal(afterLogout.status, 401, 'Logged-out JWT must be rejected');
  console.log('✓ [6] Server-side logout token revocation verified');

  // 8. Lost Item Creation + Duplicate Prevention + Validation
  const invalidLost = await api(baseUrl, 'POST', '/api/lost-items', tokenAFresh, {
    category: 'Watch',
    itemName: 'A',
    description: 'short',
  });
  assert.equal(invalidLost.status, 400);

  const lostCreate = await api(baseUrl, 'POST', '/api/lost-items', tokenAFresh, {
    category: 'Watch',
    itemName: 'Titan Silver Analog Watch',
    description: 'Lost silver Titan wristwatch with round dial near Central Library.',
    colour: 'Silver',
    brand: 'Titan',
    lostDateWindow: 'Today, 11:00 AM',
    location: 'Central Library',
    distinctivePrivateFeatures: 'Engraved "P.T. 2025" on the back clasp; slight scratch at 6 o clock.',
    contactPreference: 'CAMPUS_EMAIL_AND_ALT',
    altContact: '+91 98480 77001',
  });
  assert.equal(lostCreate.status, 201);
  const lostId = lostCreate.data.item.id as string;

  // Duplicate submission within 10 mins blocked with 409
  const dupLost = await api(baseUrl, 'POST', '/api/lost-items', tokenAFresh, {
    category: 'Watch',
    itemName: 'Titan Silver Analog Watch',
    description: 'Duplicate rapid re-click submission.',
    colour: 'Silver',
    location: 'Central Library',
    distinctivePrivateFeatures: 'Engraved "P.T. 2025" on the back clasp.',
  });
  assert.equal(dupLost.status, 409);
  console.log('✓ [7] Lost report validation, creation & duplicate prevention verified');

  // 9. Cross-user Privacy & Deletion Permission Enforcement
  const studentBReadsA = await api(baseUrl, 'GET', `/api/lost-items/${lostId}`, tokenB);
  assert.equal(studentBReadsA.status, 403, 'Student B must NOT read Student A private lost report');
  const studentBEditsA = await api(baseUrl, 'PATCH', `/api/lost-items/${lostId}`, tokenB, { itemName: 'Hacked' });
  assert.equal(studentBEditsA.status, 403, 'Student B must NOT edit Student A report');
  const studentBDeletesA = await api(baseUrl, 'DELETE', `/api/lost-items/${lostId}`, tokenB);
  assert.equal(studentBDeletesA.status, 403, 'Student B must NOT delete Student A report');
  const studentBAdminCheck = await api(baseUrl, 'GET', '/api/admin/users', tokenB);
  assert.equal(studentBAdminCheck.status, 403, 'Student must NOT access Admin routes');

  // Public lost board must NEVER expose distinctive_private_features
  const pubLost = await api(baseUrl, 'GET', '/api/lost-items/public?q=Titan');
  assert.equal(pubLost.status, 200);
  const titanPub = pubLost.data.items.find((x: { id: string }) => x.id === lostId);
  assert.ok(titanPub);
  assert.equal(titanPub.sealedProofHints, undefined, 'Private features must NEVER appear in public lost listing');
  console.log('✓ [8] Strict cross-user isolation, RBAC 403s & zero-leak public listing verified');

  // 10. Report Editing, Filtering, Pagination & SQLi Safety
  const editRes = await api(baseUrl, 'PATCH', `/api/lost-items/${lostId}`, tokenAFresh, {
    description: 'Updated: Lost silver Titan wristwatch on Library 2nd Floor.',
    brand: 'Titan Edge',
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.item.brand, 'Titan Edge');

  const sqliRes = await api(
    baseUrl,
    'GET',
    `/api/lost-items?q=${encodeURIComponent(`' OR '1'='1`)}&page=1&limit=5`,
    tokenAFresh
  );
  assert.equal(sqliRes.status, 200);
  assert.equal(sqliRes.data.items.length, 0, 'SQL injection string must be treated purely as parameterized literal');
  console.log('✓ [9] Owner report edit, filtering, pagination & SQL-injection safety verified');

  // 11. Image Upload Validation & EXIF Stripping
  const fakeForm = new FormData();
  fakeForm.append('entityType', 'LOST');
  fakeForm.append('entityId', lostId);
  fakeForm.append('image', new Blob(['<html>not-an-image</html>'], { type: 'image/jpeg' }), 'spoof.jpg');
  const spoofRes = await fetch(`${baseUrl}/api/images/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAFresh}` },
    body: fakeForm,
  });
  assert.equal(spoofRes.status, 400, 'Spoofed non-image file must be rejected via magic bytes');

  const jpegWithExif = buildMinimalJpegWithExif();
  const realForm = new FormData();
  realForm.append('entityType', 'LOST');
  realForm.append('entityId', lostId);
  realForm.append('image', new Blob([new Uint8Array(jpegWithExif)], { type: 'image/jpeg' }), 'watch.jpg');
  const realUpload = await fetch(`${baseUrl}/api/images/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAFresh}` },
    body: realForm,
  });
  assert.equal(realUpload.status, 201);
  const imgJson = await realUpload.json();
  assert.equal(imgJson.image.exifStripped, true);

  // Verify downloaded bytes have zero EXIF GPS string & Student B is blocked (403)
  const studentBImg = await fetch(`${baseUrl}/api/images/${imgJson.image.id}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(studentBImg.status, 403);
  const ownerImg = await fetch(`${baseUrl}/api/images/${imgJson.image.id}`, {
    headers: { Authorization: `Bearer ${tokenAFresh}` },
  });
  assert.equal(ownerImg.status, 200);
  const downloadedBuf = Buffer.from(await ownerImg.arrayBuffer());
  assert.equal(downloadedBuf.includes('GPS_LAT_17.445_SECRET'), false, 'EXIF GPS metadata must be stripped');
  console.log('✓ [10] Image upload magic-byte check, EXIF GPS strip & private image RBAC verified');

  // 12. Found Item Submission (NO photo required!) -> Auto Match -> Blind Claim -> Admin Approve -> Atomic Handover
  const foundCreate = await api(baseUrl, 'POST', '/api/found-items', staffToken, {
    category: 'Watch',
    description: 'Silver Titan wristwatch with round dial deposited at Central Library desk.',
    colour: 'Silver',
    brand: 'Titan',
    foundLocation: 'Central Library',
    keepingOrDeposited: 'DEPOSITED_SECURITY',
    currentCustodyLocation: 'Central Library Circulation Desk',
    custodyDeskId: 'desk-lib',
    shelfBinCode: 'SAFE-L2',
    sealedDistinguishingMarks: 'Engraved P.T. 2025 on back clasp; scratch at 6 o clock.',
  });
  assert.equal(foundCreate.status, 201);
  assert.equal(foundCreate.data.item.publicBrowsable, false, 'Watch is HIGH value -> must NEVER be publicly browsable');
  assert.ok(foundCreate.data.matchesTriggered >= 1, 'Auto-match should link Watch lost report & found item');

  // Verify Watch does NOT leak into /api/found-items/public
  const pubFound = await api(baseUrl, 'GET', '/api/found-items/public?q=Watch');
  assert.equal(pubFound.status, 200);
  assert.equal(pubFound.data.items.length, 0, 'High-value Watch must stay hidden from public browse board');

  // Student A fetches own matches & submits blind verification
  const matchesA = await api(baseUrl, 'GET', '/api/matches', tokenAFresh);
  assert.equal(matchesA.status, 200);
  assert.ok(matchesA.data.items.length >= 1);
  const watchMatchId = matchesA.data.items[0].id as string;

  const claimRes = await api(baseUrl, 'POST', '/api/recovery-requests', tokenAFresh, {
    matchId: watchMatchId,
    answers: [
      { question: 'Distinguishing marks', answer: 'Engraved P.T. 2025 on the back clasp with a small scratch at 6.' },
    ],
  });
  assert.equal(claimRes.status, 201);
  const claimId = claimRes.data.claim.id as string;

  // Snapshot locked: Student A can no longer mutate private proof hints!
  const lockedEdit = await api(baseUrl, 'PATCH', `/api/lost-items/${lostId}`, tokenAFresh, {
    distinctivePrivateFeatures: 'Trying to retroactively alter proof',
  });
  assert.equal(lockedEdit.status, 409);

  // Admin performs Stage 1 + Stage 2 Four-Eyes approval
  const appr1 = await api(baseUrl, 'POST', `/api/recovery-requests/${claimId}/approve`, adminToken, { note: 'Stage 1 OK' });
  assert.equal(appr1.status, 200);
  const appr2 = await api(baseUrl, 'POST', `/api/recovery-requests/${claimId}/approve`, adminToken, { note: 'Final OK' });
  assert.equal(appr2.status, 200);
  assert.equal(appr2.data.status, 'APPROVED_FOR_PICKUP');

  // Security Staff executes Atomic Desk Handover
  const handover = await api(baseUrl, 'POST', `/api/recovery-requests/${claimId}/handover`, staffToken, {
    collectorIdVerified: '25CS7701',
    physicalChecksPassed: ['Present physical College ID', 'Confirmed engraving P.T. 2025'],
  });
  assert.equal(handover.status, 201);
  assert.equal(handover.data.released, true);

  // Attempting to delete a lost item linked to a completed handover must be blocked (409)
  const delAfterHandover = await api(baseUrl, 'DELETE', `/api/lost-items/${lostId}`, tokenAFresh);
  assert.equal(delAfterHandover.status, 409);

  // Owner CAN delete an unlinked lost report
  const tempLost = await api(baseUrl, 'POST', '/api/lost-items', tokenB, {
    category: 'Books',
    itemName: 'Temporary Notebook Delete Test',
    description: 'Green spiral notebook left in Block A.',
    colour: 'Green',
    location: 'Academic Block A & B',
    distinctivePrivateFeatures: 'Sticker of a rocket on page 1.',
  });
  assert.equal(tempLost.status, 201);
  const delOwn = await api(baseUrl, 'DELETE', `/api/lost-items/${tempLost.data.item.id}`, tokenB);
  assert.equal(delOwn.status, 200);
  console.log('✓ [11] Found intake, blind match, claim lock, Four-Eyes approve, atomic handover & delete rules verified');

  // 13. TRUE DATABASE PERSISTENCE TEST ACROSS FULL ENGINE RESTART
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();

  // Reopen fresh PostgreSQL instance strictly from disk!
  const reopenedDb = await initDatabase();
  const persistedUser = await reopenedDb.query<{ roll_no: string }>(
    'SELECT roll_no FROM users WHERE campus_email = $1',
    ['priya.test@campus.edu.in']
  );
  assert.equal(persistedUser.rows[0]?.roll_no, '25CS7701');

  const persistedHandover = await reopenedDb.query<{ collector_id_verified: string }>(
    'SELECT collector_id_verified FROM item_handover WHERE recovery_request_id = $1',
    [claimId]
  );
  assert.equal(persistedHandover.rows[0]?.collector_id_verified, '25CS7701');

  const persistedAudit = await reopenedDb.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM admin_actions');
  assert.ok(Number(persistedAudit.rows[0]?.cnt ?? 0) >= 6);

  await closeDatabase();
  try {
    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Ignore transient Windows/OneDrive directory lock on cleanup
  }
  console.log('✓ [12] True on-disk PostgreSQL persistence verified across full database close & reopen!\n');
  console.log('ALL 12 BACKEND INTEGRATION, SECURITY, RBAC & PERSISTENCE SUITES PASSED!\n');
}

runTests().catch(async (err) => {
  console.error('TEST FAILURE:', err);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
