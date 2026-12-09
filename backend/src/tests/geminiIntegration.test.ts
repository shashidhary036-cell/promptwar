/**
 * MINIMAL BACKEND GEMINI API INTEGRATION & ERROR-HANDLING TEST SUITE
 *
 * Verifies:
 *  1. Connects to Gemini with backend GEMINI_API_KEY
 *  2. Sends a simple test request & receives a valid response
 *  3. Handles invalid API keys safely (without leaking any secret)
 *  4. Handles quota / rate-limit (HTTP 429) errors cleanly
 *  5. Handles network / timeout failures cleanly
 *  6. Tests multimodal image-analysis capability using a harmless synthetic PNG
 *
 * NEVER prints or logs the full GEMINI_API_KEY.
 */

import 'dotenv/config';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { analyzeItemImage } from '../services/aiImageAnalysisService.js';
import { GeminiClientError, generateGeminiText, getGeminiConfig } from '../services/geminiClient.js';

/** Generates a harmless 128x128 synthetic PNG (blue rectangle on white background — zero PII). */
function createHarmlessSamplePng(width = 128, height = 128): Buffer {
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rawRows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0; // no filter
    for (let x = 0; x < width; x++) {
      // Draw a dark blue cylindrical water bottle silhouette in the center on a light grey desk
      const inBottleBody = x >= 44 && x <= 84 && y >= 32 && y <= 112;
      const inBottleCap = x >= 54 && x <= 74 && y >= 18 && y <= 32;
      const idx = 1 + x * 3;
      if (inBottleCap) {
        row[idx] = 30;
        row[idx + 1] = 35;
        row[idx + 2] = 45;
      } else if (inBottleBody) {
        row[idx] = 25;
        row[idx + 1] = 75;
        row[idx + 2] = 175;
      } else {
        row[idx] = 240;
        row[idx + 1] = 242;
        row[idx + 2] = 245;
      }
    }
    rawRows.push(row);
  }
  const idat = zlib.deflateSync(Buffer.concat(rawRows));
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

async function run() {
  const { apiKey, model } = getGeminiConfig();
  const keyMasked = apiKey ? `configured (ends with ...${apiKey.slice(-4)})` : 'NOT CONFIGURED';
  console.log(`\n=== RECLAIMAI GEMINI BACKEND INTEGRATION TEST ===`);
  console.log(`Model: ${model} | GEMINI_API_KEY: ${keyMasked}\n`);

  // --- ERROR-HANDLING TESTS (ALWAYS EXECUTED) ---

  // Test A: Invalid API key handling (never leaks secret)
  const fakeInvalidKey = 'INVALID_TEST_KEY_FOR_RECLAIMAI_NOT_A_SECRET';
  let invalidCaught = false;
  try {
    await generateGeminiText('Reply with OK', { apiKey: fakeInvalidKey, timeoutMs: 8000 });
  } catch (err) {
    invalidCaught = true;
    assert.ok(err instanceof GeminiClientError, 'Must throw structured GeminiClientError');
    assert.ok(
      err.code === 'INVALID_API_KEY' || err.code === 'API_ERROR' || err.code === 'NETWORK_ERROR',
      `Unexpected error code for invalid key: ${err.code}`
    );
    assert.equal(err.message.includes(fakeInvalidKey), false, 'API key must NEVER appear in error message');
    console.log(`  [PASS] Invalid API Key Handled -> code=${err.code} (key sanitized)`);
  }
  assert.equal(invalidCaught, true, 'Invalid API key call must fail cleanly');

  // Test B: Quota / Rate-limit (HTTP 429) handling
  let quotaCaught = false;
  try {
    await generateGeminiText('Reply with OK', {
      customInvoker: async () => {
        const e = Object.assign(new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric'), { status: 429 });
        throw e;
      },
    });
  } catch (err) {
    quotaCaught = true;
    assert.ok(err instanceof GeminiClientError);
    assert.equal(err.code, 'QUOTA_RATE_LIMIT');
    assert.equal(err.retryable, true);
    console.log(`  [PASS] Quota / Rate-Limit (429) Handled -> code=${err.code}, retryable=${err.retryable}`);
  }
  assert.equal(quotaCaught, true);

  // Test C: Network failure handling
  let networkCaught = false;
  try {
    await generateGeminiText('Reply with OK', {
      customInvoker: async () => {
        throw new Error('TypeError: fetch failed (ECONNREFUSED)');
      },
    });
  } catch (err) {
    networkCaught = true;
    assert.ok(err instanceof GeminiClientError);
    assert.equal(err.code, 'NETWORK_ERROR');
    assert.equal(err.retryable, true);
    console.log(`  [PASS] Network Failure Handled -> code=${err.code}, retryable=${err.retryable}`);
  }
  assert.equal(networkCaught, true);

  // --- LIVE GEMINI API TESTS (REQUIRES GEMINI_API_KEY IN backend/.env) ---
  if (!apiKey) {
    console.log('\n  [PENDING_KEY] Live Gemini text & image-analysis checks skipped because GEMINI_API_KEY is empty in backend/.env.');
    console.log('  Paste your key into backend/.env (GEMINI_API_KEY=...) and re-run `npm --prefix backend run test:gemini`.\n');
    process.exitCode = 2;
    return;
  }

  // Test D: Live text connectivity & valid response
  const textRes = await generateGeminiText(
    'You are testing connectivity for ReclaimAI. Respond with valid JSON: {"status":"connected","service":"reclaimai-gemini"}',
    { responseMimeType: 'application/json', temperature: 0, timeoutMs: 12000 }
  );
  assert.ok(textRes.text.length > 0, 'Gemini response must be non-empty');
  const parsedPing = JSON.parse(textRes.text) as { status?: string };
  assert.equal(parsedPing.status, 'connected', `Unexpected JSON response: ${textRes.text}`);
  console.log(`  [PASS] Live Gemini Text Request Connected -> model=${textRes.model}, response=${textRes.text}`);

  // Test E: Live multimodal image analysis using harmless synthetic PNG
  const samplePng = createHarmlessSamplePng(128, 128);
  const visionRes = await analyzeItemImage({
    imageBuffer: samplePng,
    mimeType: 'image/png',
    reportedCategory: 'Water Bottle',
    reportedDescription: 'Blue bottle silhouette test image',
  });
  assert.equal(visionRes.analysisSource, 'GEMINI_AI', `Expected GEMINI_AI, got ${visionRes.analysisSource}: ${visionRes.uncertaintyNotice}`);
  assert.equal(visionRes.isFallback, false);
  assert.ok(visionRes.mainColour && visionRes.mainColour !== 'Unverified', 'Expected parsed colour from Gemini Vision');
  console.log(
    `  [PASS] Live Gemini Image Analysis -> source=${visionRes.analysisSource}, category="${visionRes.objectCategory}", type="${visionRes.objectType}", mainColour="${visionRes.mainColour}", quality=${visionRes.imageQuality}`
  );

  console.log('\nALL GEMINI INTEGRATION, ERROR-HANDLING & VISION TESTS PASSED!\n');
}

run().catch((err) => {
  console.error('\n[GEMINI TEST FAILED]:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
