import crypto from 'node:crypto';
import {
  ADVISORY_DISCLAIMER,
  classifyMatchScore,
  getMatchingConfig,
  MatchPriorityTier,
} from '../config/matchingConfig.js';
import { getDb } from '../db/database.js';
import { StructuredImageAnalysis } from './aiImageAnalysisService.js';
import { decryptJsonSecret, decryptSecret } from './cryptoVault.js';
import {
  compareDescriptionsSemantic,
  computeColourSimilarity,
  computeMaterialSimilarity,
  isFuzzyWordMatch,
  normalizeCampusText,
} from './textUnderstandingService.js';

export interface LostItemForMatch {
  id: string;
  userId: string;
  itemName: string;
  category: string;
  description: string;
  colour: string;
  brand: string;
  material: string;
  location: string;
  zones: string[];
  locationUnknown: boolean;
  distinctivePrivateFeatures: string;
  originalLanguage: string;
  originalTranscript?: string | null;
  lostDateTime?: string | null;
  createdAt: string;
  urgency: string;
  imageAnalysis?: StructuredImageAnalysis | null;
}

export interface FoundItemForMatch {
  id: string;
  assetTagCode: string;
  category: string;
  description: string;
  colour: string;
  brand: string;
  material: string;
  foundLocation: string;
  currentCustodyLocation: string;
  custodyStatus: string;
  valueTier: string;
  originalLanguage: string;
  originalTranscript?: string | null;
  foundDateTime: string;
  sealedMarks?: string;
  imageAnalysis?: StructuredImageAnalysis | null;
}

export interface EvaluatedMatch {
  compositeScore: number;
  priorityTier: MatchPriorityTier;
  qualifiesForRecord: boolean;
  matchEngine: 'HYBRID_AI' | 'SQL_FALLBACK' | 'DETERMINISTIC_ID';
  isFallback: boolean;
  fallbackNotice: string | null;
  advisoryDisclaimer: string;
  crossLingualMatched: boolean;
  scoreBreakdown: {
    imageSimilarity: number | null; // null when one/both lack usable photo (weight renormalized!)
    descriptionSimilarity: number;
    categoryAndAttributes: number;
    locationProximity: number;
    timeProximity: number;
    /** Back-compat keys for UI progress bars */
    visual: number;
    crossLingualText: number;
    categoryColor: number;
    campusProximity: number;
    timePlausibility: number;
  };
  safeMatchReasons: string[];
  guardrailApplied: string | null;
}

// Related campus category clusters so "Wallet" <-> "Bag/Other (purse)" or "Charger" <-> "Other" don't hard-fail
const RELATED_CATEGORY_PAIRS: [string, string, number][] = [
  ['wallet', 'bag', 78],
  ['wallet', 'other', 70],
  ['bag', 'other', 70],
  ['earbuds', 'other', 65],
  ['books', 'documents', 70],
  ['college id card', 'wallet', 65],
  ['college id card', 'documents', 80],
  ['charger', 'laptop', 60],
  ['charger', 'mobile phone', 55],
];

// Campus walk-graph adjacency map (connected campus corridors)
const CAMPUS_ADJACENCY: Record<string, string[]> = {
  'central library': ['academic block c (cse)', 'academic block a & b', 'central canteen & food court'],
  'academic block c (cse)': ['central library', 'central canteen & food court', 'academic block a & b'],
  'academic block a & b': ['central library', 'academic block c (cse)', 'main auditorium & sac'],
  'central canteen & food court': ['academic block c (cse)', 'central library', 'boys & girls hostel blocks (h1–h6)'],
  'main auditorium & sac': ['academic block a & b', 'main gate & campus bus bay', 'sports complex & courts'],
  'sports complex & courts': ['boys & girls hostel blocks (h1–h6)', 'main auditorium & sac'],
  'boys & girls hostel blocks (h1–h6)': ['central canteen & food court', 'sports complex & courts'],
  'main gate & campus bus bay': ['main auditorium & sac', 'off-campus adjacent (outside gate)'],
};

function computeCategoryCompatibility(cat1: string, cat2: string, sharedConcepts: string[]): number {
  const a = cat1.trim().toLowerCase();
  const b = cat2.trim().toLowerCase();
  if (a === b) return 100;
  if (sharedConcepts.length > 0) return 84;
  for (const [x, y, score] of RELATED_CATEGORY_PAIRS) {
    if ((a === x && b === y) || (a === y && b === x)) return score;
  }
  return 10;
}

function computeLocationProximity(
  lostZones: string[],
  lostPrimary: string,
  lostUnknown: boolean,
  foundLoc: string
): { score: number; reason: string | null } {
  if (lostUnknown) {
    return {
      score: 65,
      reason: 'Owner marked exact location unsure — widened to campus-wide search.',
    };
  }
  const fNorm = foundLoc.trim().toLowerCase();
  const allLost = Array.from(new Set([lostPrimary, ...lostZones].map((z) => z.trim().toLowerCase()).filter(Boolean)));

  for (const lz of allLost) {
    if (lz === fNorm || lz.includes(fNorm) || fNorm.includes(lz)) {
      return { score: 100, reason: `Both reports concern ${foundLoc}.` };
    }
  }
  for (const lz of allLost) {
    const neighbors = CAMPUS_ADJACENCY[lz] ?? [];
    if (neighbors.some((n) => n === fNorm || fNorm.includes(n) || n.includes(fNorm))) {
      return { score: 78, reason: `Found in an adjacent campus zone (${foundLoc}) connected to your reported route.` };
    }
  }
  return { score: 45, reason: null };
}

function computeTimeProximity(lostIso: string | null | undefined, lostCreatedIso: string, foundIso: string): { score: number; reason: string | null } {
  const tLost = new Date(lostIso || lostCreatedIso).getTime();
  const tFound = new Date(foundIso).getTime();
  if (Number.isNaN(tLost) || Number.isNaN(tFound)) {
    return { score: 70, reason: null };
  }
  const diffHours = Math.abs(tFound - tLost) / (1000 * 60 * 60);
  if (diffHours <= 36) return { score: 98, reason: 'Reported dates and times are very close.' };
  if (diffHours <= 72) return { score: 88, reason: 'Reported within a few days of each other.' };
  if (diffHours <= 24 * 14) return { score: 72, reason: 'Within a 2-week recovery window.' };
  if (diffHours <= 24 * 45) return { score: 56, reason: 'Older open report matched against newly found item.' };
  // Floor >= 42 so even 60-90 day old reports can still match when attributes are strong!
  return { score: 44, reason: 'Historical open report matched against newly found item.' };
}

function computeStructuredImageSimilarity(
  imgA?: StructuredImageAnalysis | null,
  imgB?: StructuredImageAnalysis | null
): { score: number | null; reason: string | null } {
  // Missing photograph or unverified fallback image -> return null so image weight redistributes cleanly
  if (!imgA || !imgB) return { score: null, reason: null };
  if (imgA.isFallback || imgB.isFallback) return { score: null, reason: null };

  const catSim = imgA.objectCategory.toLowerCase() === imgB.objectCategory.toLowerCase() ? 100 : 35;
  const colSim = computeColourSimilarity(imgA.mainColour, imgB.mainColour);
  const matSim = computeMaterialSimilarity(imgA.material, imgB.material);
  const shapeSim =
    imgA.shape.toLowerCase() === imgB.shape.toLowerCase() ? 95 : 55;
  const brandSim =
    imgA.visibleBrandOrModel && imgB.visibleBrandOrModel
      ? imgA.visibleBrandOrModel.toLowerCase() === imgB.visibleBrandOrModel.toLowerCase()
        ? 100
        : 25
      : 65;

  const raw = Math.round(catSim * 0.3 + colSim * 0.25 + matSim * 0.15 + shapeSim * 0.15 + brandSim * 0.15);
  const minQuality = Math.min(imgA.imageQualityScore, imgB.imageQualityScore);
  // Attenuate confidence if one image is blurry/dark (never claim visual certainty!)
  const qualityAdjusted = minQuality < 0.5 ? Math.min(raw, 65) : raw;

  return {
    score: qualityAdjusted,
    reason:
      qualityAdjusted >= 70
        ? minQuality < 0.5
          ? 'Possible visual similarity (attenuated because one photograph is dark or blurry).'
          : 'Similar visible design, colour, and material across uploaded photographs.'
        : null,
  };
}

/**
 * Evaluates a single Lost <-> Found candidate pair with full guardrails and explainability.
 */
export async function evaluateMatchPair(
  lost: LostItemForMatch,
  found: FoundItemForMatch
): Promise<EvaluatedMatch> {
  const cfg = getMatchingConfig();

  const lostFullText = `${lost.itemName} ${lost.description} ${lost.originalTranscript ?? ''}`.trim();
  const foundFullText = `${found.description} ${found.originalTranscript ?? ''}`.trim();

  // 1. Semantic Description Understanding (English, Indian English, Telugu/Tenglish)
  const textComp = await compareDescriptionsSemantic({
    lostText: lostFullText,
    lostLang: lost.originalLanguage,
    foundText: foundFullText,
    foundLang: found.originalLanguage,
  });

  // 2. Category & Physical Attributes (Colour, Material, Brand)
  const lostNorm = normalizeCampusText(lostFullText);
  const foundNorm = normalizeCampusText(foundFullText);

  const catCompat = computeCategoryCompatibility(lost.category, found.category, textComp.sharedConcepts);
  const colSim = computeColourSimilarity(
    lost.colour || lostNorm.detectedColours[0] || '',
    found.colour || foundNorm.detectedColours[0] || ''
  );
  const matSim = computeMaterialSimilarity(
    lost.material !== 'Unspecified' ? lost.material : lostNorm.detectedMaterials[0] || '',
    found.material !== 'Unspecified' ? found.material : foundNorm.detectedMaterials[0] || ''
  );

  let brandSim = 60;
  const b1 = lost.brand.trim().toLowerCase();
  const b2 = found.brand.trim().toLowerCase();
  if (b1 && b2 && b1 !== 'unspecified' && b2 !== 'unspecified' && b1 !== 'unbranded' && b2 !== 'unbranded') {
    if (b1 === b2) {
      brandSim = 100;
    } else if (b1.includes(b2) || b2.includes(b1) || isFuzzyWordMatch(b1, b2)) {
      brandSim = 90; // Brand + model line or close typo match (e.g., "Wildcrft" <-> "Wildcraft")
    } else {
      brandSim = 20;
    }
  }

  // Soft internal distinctive feature boost (NEVER exposed verbatim in public reasons!)
  let distinctiveBoost = 0;
  if (lost.distinctivePrivateFeatures && found.sealedMarks) {
    const privA = normalizeCampusText(lost.distinctivePrivateFeatures);
    const privB = normalizeCampusText(found.sealedMarks);
    const sharedPrivTokens = privA.canonicalTokens.filter((t) => privB.canonicalTokens.includes(t));
    if (sharedPrivTokens.length >= 2) distinctiveBoost = 8;
    else if (sharedPrivTokens.length === 1) distinctiveBoost = 4;
  }

  const physicalAttrOnly = Math.round(colSim * 0.45 + matSim * 0.25 + brandSim * 0.3);
  const categoryAndAttributes = Math.round(catCompat * 0.45 + physicalAttrOnly * 0.55);

  // 3. Image Similarity (30% when both photos have verified analysis; cleanly redistributed if missing!)
  const imgComp = computeStructuredImageSimilarity(lost.imageAnalysis, found.imageAnalysis);

  // 4. Location Proximity (15%)
  const locComp = computeLocationProximity(lost.zones, lost.location, lost.locationUnknown, found.foundLocation);

  // 5. Time Proximity (10%)
  const timeComp = computeTimeProximity(lost.lostDateTime, lost.createdAt, found.foundDateTime);

  // Compute weighted score with dynamic renormalization when photographs are absent
  const w = cfg.weights;
  let weightedSum = 0;
  let activeWeightTotal = 0;

  if (imgComp.score !== null) {
    weightedSum += w.image * imgComp.score;
    activeWeightTotal += w.image;
  }
  weightedSum += w.description * textComp.score;
  activeWeightTotal += w.description;

  weightedSum += w.categoryAttributes * categoryAndAttributes;
  activeWeightTotal += w.categoryAttributes;

  // Reduce location weight slightly if owner explicitly marked location unknown
  const effLocWeight = lost.locationUnknown ? w.location * 0.5 : w.location;
  weightedSum += effLocWeight * locComp.score;
  activeWeightTotal += effLocWeight;

  weightedSum += w.time * timeComp.score;
  activeWeightTotal += w.time;

  let compositeScore = Math.min(99, Math.round(weightedSum / activeWeightTotal + distinctiveBoost));
  let guardrailApplied: string | null = null;

  // HARD GUARDRAIL 1: A matching colour alone must NEVER be sufficient
  if (catCompat < 40 && textComp.sharedConcepts.length === 0 && textComp.score < 50) {
    compositeScore = Math.min(compositeScore, 32);
    guardrailApplied = 'COLOUR_ALONE_INSUFFICIENT';
  }

  // HARD GUARDRAIL 2: A matching category alone must NEVER be sufficient
  // (e.g., two completely different items in the same category with conflicting colour/brand & no visual proof)
  const strongImage = imgComp.score !== null && imgComp.score >= 55;
  const physicalConflict = colSim <= 25 || brandSim <= 25;
  const strongPhysical = !physicalConflict && physicalAttrOnly >= 52 && colSim >= 45 && brandSim >= 50;
  const specificNonCategoryText = !physicalConflict && textComp.score >= 55;
  if (!strongImage && !strongPhysical && !specificNonCategoryText) {
    compositeScore = Math.min(compositeScore, 44);
    guardrailApplied = guardrailApplied ?? 'CATEGORY_ALONE_INSUFFICIENT';
  }

  const priorityTier = classifyMatchScore(compositeScore, cfg);
  const qualifiesForRecord = compositeScore >= cfg.thresholds.minimumRecordScore;

  // Build crisp, human-readable, ZERO-LEAK match reasons
  const reasons: string[] = [];
  if (textComp.score >= 55 && textComp.safeExplanation) {
    reasons.push(textComp.safeExplanation);
  }
  if (colSim >= 75) {
    reasons.push(
      colSim === 100
        ? `Both reports describe a ${lost.colour.toLowerCase()} ${lost.category.toLowerCase()}.`
        : `Compatible colour family (${lost.colour.toLowerCase()} ↔ ${found.colour.toLowerCase()}).`
    );
  }
  if (imgComp.reason) {
    reasons.push(imgComp.reason);
  }
  if (locComp.reason) {
    reasons.push(locComp.reason);
  }
  if (timeComp.reason) {
    reasons.push(timeComp.reason);
  }
  if (distinctiveBoost > 0) {
    reasons.push('Private distinctive traits show preliminary alignment (details remain sealed).');
  }
  if (reasons.length === 0) {
    reasons.push('Low-confidence preliminary overlap — additional verification required.');
  }

  const usedGemini = textComp.usedGemini || Boolean(imgComp.score !== null);
  const isFallback = !usedGemini;

  return {
    compositeScore,
    priorityTier,
    qualifiesForRecord,
    matchEngine: usedGemini ? 'HYBRID_AI' : 'SQL_FALLBACK',
    isFallback,
    fallbackNotice: isFallback
      ? 'Controlled Fallback Matching: Gemini AI API is currently unavailable. Score computed deterministically via bilingual synonym, attribute, location, and time rules.'
      : null,
    advisoryDisclaimer: ADVISORY_DISCLAIMER,
    crossLingualMatched: textComp.crossLingualMatched,
    scoreBreakdown: {
      imageSimilarity: imgComp.score,
      descriptionSimilarity: textComp.score,
      categoryAndAttributes,
      locationProximity: locComp.score,
      timeProximity: timeComp.score,
      visual: imgComp.score ?? 0,
      crossLingualText: textComp.score,
      categoryColor: categoryAndAttributes,
      campusProximity: locComp.score,
      timePlausibility: timeComp.score,
    },
    safeMatchReasons: reasons,
    guardrailApplied,
  };
}

async function getLatestImageAnalysis(
  entityType: 'LOST' | 'FOUND',
  entityId: string
): Promise<StructuredImageAnalysis | null> {
  const db = getDb();
  const col = entityType === 'LOST' ? 'lost_item_id' : 'found_item_id';
  const res = await db.query<{ ai_analysis_json: StructuredImageAnalysis | null }>(
    `SELECT ai_analysis_json FROM item_images WHERE ${col} = $1 AND ai_analysis_json IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
    [entityId]
  );
  return res.rows[0]?.ai_analysis_json ?? null;
}

/** Batch-fetches latest image analysis per entity ID in 1 query (eliminates N+1 queries during matching). */
async function getLatestImageAnalysesBatch(
  entityType: 'LOST' | 'FOUND',
  entityIds: string[]
): Promise<Map<string, StructuredImageAnalysis>> {
  const map = new Map<string, StructuredImageAnalysis>();
  if (entityIds.length === 0) return map;
  const db = getDb();
  const col = entityType === 'LOST' ? 'lost_item_id' : 'found_item_id';
  const res = await db.query<{ entity_id: string; ai_analysis_json: StructuredImageAnalysis }>(
    `SELECT DISTINCT ON (${col}) ${col} AS entity_id, ai_analysis_json
     FROM item_images
     WHERE ${col} = ANY($1::uuid[]) AND ai_analysis_json IS NOT NULL
     ORDER BY ${col}, created_at DESC`,
    [entityIds]
  );
  for (const row of res.rows) {
    if (row.entity_id && row.ai_analysis_json) {
      map.set(String(row.entity_id), row.ai_analysis_json);
    }
  }
  return map;
}

function rowToLost(row: Record<string, unknown>, img: StructuredImageAnalysis | null): LostItemForMatch {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    itemName: String(row.item_name),
    category: String(row.category),
    description: String(row.description),
    colour: String(row.colour),
    brand: String(row.brand ?? 'Unspecified'),
    material: String(row.material ?? 'Unspecified'),
    location: String(row.location),
    zones: Array.isArray(row.zones_json) ? row.zones_json.map(String) : [String(row.location)],
    locationUnknown: Boolean(row.location_unknown),
    distinctivePrivateFeatures: decryptSecret(String(row.distinctive_private_features ?? '')),
    originalLanguage: String(row.original_language ?? 'en'),
    originalTranscript: row.original_transcript ? String(row.original_transcript) : null,
    lostDateTime: row.lost_date_time ? String(row.lost_date_time) : null,
    createdAt: String(row.created_at),
    urgency: String(row.urgency ?? 'NORMAL'),
    imageAnalysis: img,
  };
}

function rowToFound(row: Record<string, unknown>, img: StructuredImageAnalysis | null): FoundItemForMatch {
  const sealed = decryptJsonSecret<{ exactDistinguishingMarks?: string }>(row.sealed_attributes_json);
  return {
    id: String(row.id),
    assetTagCode: String(row.asset_tag_code),
    category: String(row.category),
    description: String(row.description),
    colour: String(row.colour),
    brand: String(row.brand ?? 'Unspecified'),
    material: String(row.material ?? 'Unspecified'),
    foundLocation: String(row.found_location),
    currentCustodyLocation: String(row.current_custody_location),
    custodyStatus: String(row.custody_status),
    valueTier: String(row.value_tier),
    originalLanguage: String(row.original_language ?? 'en'),
    originalTranscript: row.original_transcript ? String(row.original_transcript) : null,
    foundDateTime: String(row.found_date_time ?? row.created_at),
    sealedMarks: sealed.exactDistinguishingMarks,
    imageAnalysis: img,
  };
}

/** Retires open matches whenever a lost item is closed/recovered so it never keeps matching. */
export async function retireMatchesForLostItem(lostItemId: string): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE matches SET status = 'RETIRED_ITEM_CLOSED', updated_at = NOW()
     WHERE lost_item_id = $1 AND status IN ('NEW', 'VERIFICATION_STARTED')`,
    [lostItemId]
  );
}

/** Retires open matches whenever a found item is released/disposed so returned items never stay available. */
export async function retireMatchesForFoundItem(foundItemId: string): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE matches SET status = 'RETIRED_ITEM_CLOSED', updated_at = NOW()
     WHERE found_item_id = $1 AND status IN ('NEW', 'VERIFICATION_STARTED')`,
    [foundItemId]
  );
}

async function upsertEvaluatedMatch(
  lost: LostItemForMatch,
  found: FoundItemForMatch,
  evalRes: EvaluatedMatch,
  ambiguityWarning: boolean
): Promise<'CREATED' | 'UPDATED' | 'SKIPPED'> {
  const db = getDb();
  if (!evalRes.qualifiesForRecord) return 'SKIPPED';

  const existing = await db.query<{ id: string; status: string }>(
    'SELECT id, status FROM matches WHERE lost_item_id = $1 AND found_item_id = $2',
    [lost.id, found.id]
  );

  // Never overwrite a dismissed or already-converted match
  if (existing.rows[0] && ['DISMISSED', 'CONVERTED_TO_CLAIM'].includes(existing.rows[0].status)) {
    return 'SKIPPED';
  }

  const ambiguityNote = ambiguityWarning
    ? 'Multiple lookalike candidates detected in campus custody. Hardware/serial or sealed proof is mandatory.'
    : null;

  if (existing.rows[0]) {
    await db.query(
      `UPDATE matches
       SET match_engine = $1, composite_score = $2, score_breakdown_json = $3::jsonb,
           safe_match_reasons_json = $4::jsonb, ambiguity_warning = $5, ambiguity_note = $6,
           cross_lingual_matched = $7, priority_tier = $8, is_fallback = $9,
           fallback_notice = $10, advisory_disclaimer = $11, updated_at = NOW()
       WHERE id = $12`,
      [
        evalRes.matchEngine,
        evalRes.compositeScore,
        JSON.stringify(evalRes.scoreBreakdown),
        JSON.stringify(evalRes.safeMatchReasons),
        ambiguityWarning,
        ambiguityNote,
        evalRes.crossLingualMatched,
        evalRes.priorityTier,
        evalRes.isFallback,
        evalRes.fallbackNotice,
        evalRes.advisoryDisclaimer,
        existing.rows[0].id,
      ]
    );
    return 'UPDATED';
  }

  await db.query(
    `INSERT INTO matches
      (id, lost_item_id, found_item_id, match_engine, composite_score, score_breakdown_json, safe_match_reasons_json, ambiguity_warning, ambiguity_note, cross_lingual_matched, status, priority_tier, is_fallback, fallback_notice, advisory_disclaimer)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,'NEW',$11,$12,$13,$14)`,
    [
      crypto.randomUUID(),
      lost.id,
      found.id,
      evalRes.matchEngine,
      evalRes.compositeScore,
      JSON.stringify(evalRes.scoreBreakdown),
      JSON.stringify(evalRes.safeMatchReasons),
      ambiguityWarning,
      ambiguityNote,
      evalRes.crossLingualMatched,
      evalRes.priorityTier,
      evalRes.isFallback,
      evalRes.fallbackNotice,
      evalRes.advisoryDisclaimer,
    ]
  );
  return 'CREATED';
}

/** Runs matching for a newly created or updated Lost Item across ALL available Found Items. */
export async function runMatchingForLostItem(lostItemId: string): Promise<{ created: number; updated: number; highOrPossible: number }> {
  const db = getDb();
  const lRes = await db.query('SELECT * FROM lost_items WHERE id = $1', [lostItemId]);
  const lRow = lRes.rows[0];
  if (!lRow) return { created: 0, updated: 0, highOrPossible: 0 };

  if (['RECOVERED', 'CLOSED'].includes(String(lRow.status))) {
    await retireMatchesForLostItem(lostItemId);
    return { created: 0, updated: 0, highOrPossible: 0 };
  }

  const lostImg = await getLatestImageAnalysis('LOST', lostItemId);
  const lostObj = rowToLost(lRow, lostImg);

  // Query ALL active non-returned found items (including cross-category synonym candidates like Wallet <-> Bag/Other!)
  const fRes = await db.query(
    `SELECT * FROM found_items
     WHERE custody_status IN ('IN_SECURITY_CUSTODY', 'WITH_FINDER', 'CLAIM_UNDER_REVIEW', 'UNDER_CONTESTED_REVIEW')
     ORDER BY created_at DESC LIMIT 60`
  );

  const foundImgMap = await getLatestImageAnalysesBatch(
    'FOUND',
    fRes.rows.map((r) => String(r.id))
  );
  const evaluations: { found: FoundItemForMatch; evalRes: EvaluatedMatch }[] = [];
  for (const fRow of fRes.rows) {
    const foundImg = foundImgMap.get(String(fRow.id)) ?? null;
    const foundObj = rowToFound(fRow, foundImg);
    const evalRes = await evaluateMatchPair(lostObj, foundObj);
    if (evalRes.qualifiesForRecord) {
      evaluations.push({ found: foundObj, evalRes });
    }
  }

  // Rank candidates descending
  evaluations.sort((a, b) => b.evalRes.compositeScore - a.evalRes.compositeScore);
  const strongCount = evaluations.filter((e) => e.evalRes.priorityTier !== 'LOW_PRIORITY').length;
  const ambiguity = strongCount >= 2;

  let created = 0;
  let updated = 0;
  for (const entry of evaluations.slice(0, 10)) {
    const outcome = await upsertEvaluatedMatch(lostObj, entry.found, entry.evalRes, ambiguity);
    if (outcome === 'CREATED') created++;
    if (outcome === 'UPDATED') updated++;
  }

  // Only notify and mark MATCH_FOUND when at least 1 POSSIBLE or HIGH_PRIORITY (>= 60) match exists
  if (strongCount > 0 && String(lRow.status) === 'ACTIVE') {
    await db.query(`UPDATE lost_items SET status = 'MATCH_FOUND', updated_at = NOW() WHERE id = $1`, [lostItemId]);
  }
  if (created > 0 && strongCount > 0) {
    const top = evaluations[0];
    try {
      if (process.env.SIMULATE_NOTIFICATION_FAILURE === 'true') {
        throw new Error('Simulated notification gateway failure');
      }
      await db.query(
        `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
         VALUES ($1,$2,$3,'MATCH',$4,$5,$6::jsonb,'/matches','Inspect Match')`,
        [
          crypto.randomUUID(),
          lostObj.userId,
          top.evalRes.priorityTier === 'HIGH_PRIORITY' ? 'P0' : 'P1',
          `${top.evalRes.priorityTier === 'HIGH_PRIORITY' ? 'High-Priority' : 'Possible'} Match (${top.evalRes.compositeScore}%) — ${lostObj.itemName}`,
          `${top.evalRes.safeMatchReasons[0]} ${top.evalRes.isFallback ? '(Computed via controlled fallback logic)' : '(AI recommendation — human verification required)'}`,
          JSON.stringify(lostObj.category === 'Mobile Phone' ? ['IN_APP', 'CAMPUS_EMAIL', 'ALT_SMS'] : ['IN_APP', 'CAMPUS_EMAIL']),
        ]
      );
    } catch {
      // Graceful degradation: notification outage never breaks lost-item persistence
    }
  }

  return { created, updated, highOrPossible: strongCount };
}

/** Runs matching for a newly created or updated Found Item across ALL active (including old!) Lost Items. */
export async function runMatchingForFoundItem(foundItemId: string): Promise<{ created: number; updated: number; highOrPossible: number }> {
  const db = getDb();
  const fRes = await db.query('SELECT * FROM found_items WHERE id = $1', [foundItemId]);
  const fRow = fRes.rows[0];
  if (!fRow) return { created: 0, updated: 0, highOrPossible: 0 };

  if (['RELEASED', 'DISPOSED_ARCHIVED', 'RESTRICTED_VAULT'].includes(String(fRow.custody_status))) {
    await retireMatchesForFoundItem(foundItemId);
    return { created: 0, updated: 0, highOrPossible: 0 };
  }

  // Do not match unconfirmed anonymous guest drops of high-value items until Security confirms custody
  if (
    String(fRow.custody_status) === 'UNCONFIRMED_DROP' &&
    ['HIGH', 'CRITICAL'].includes(String(fRow.value_tier))
  ) {
    return { created: 0, updated: 0, highOrPossible: 0 };
  }

  const foundImg = await getLatestImageAnalysis('FOUND', foundItemId);
  const foundObj = rowToFound(fRow, foundImg);

  // Query ALL open lost reports — explicitly including OLD reports!
  const lRes = await db.query(
    `SELECT * FROM lost_items
     WHERE status IN ('ACTIVE', 'MATCH_FOUND', 'PARTIALLY_RECOVERED')
     ORDER BY created_at DESC LIMIT 80`
  );

  const lostImgMap = await getLatestImageAnalysesBatch(
    'LOST',
    lRes.rows.map((r) => String(r.id))
  );
  const evaluations: { lost: LostItemForMatch; evalRes: EvaluatedMatch }[] = [];
  for (const lRow of lRes.rows) {
    const lostImg = lostImgMap.get(String(lRow.id)) ?? null;
    const lostObj = rowToLost(lRow, lostImg);
    const evalRes = await evaluateMatchPair(lostObj, foundObj);
    if (evalRes.qualifiesForRecord) {
      evaluations.push({ lost: lostObj, evalRes });
    }
  }

  evaluations.sort((a, b) => b.evalRes.compositeScore - a.evalRes.compositeScore);
  const strongCount = evaluations.filter((e) => e.evalRes.priorityTier !== 'LOW_PRIORITY').length;
  const ambiguity = strongCount >= 2;

  let created = 0;
  let updated = 0;
  for (const entry of evaluations.slice(0, 10)) {
    const outcome = await upsertEvaluatedMatch(entry.lost, foundObj, entry.evalRes, ambiguity);
    // Also mark ambiguity_warning=TRUE when a lost report now matches >=2 qualifying found items (TC-14)
    const lostMatchesCnt = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM matches
       WHERE lost_item_id = $1 AND priority_tier <> 'LOW_PRIORITY' AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')`,
      [entry.lost.id]
    );
    if (Number(lostMatchesCnt.rows[0]?.cnt ?? 0) >= 2) {
      await db.query(
        `UPDATE matches
         SET ambiguity_warning = TRUE,
             ambiguity_note = COALESCE(ambiguity_note, 'Multiple similar found items match this lost report. Distinguishing sealed proof is mandatory.')
         WHERE lost_item_id = $1 AND priority_tier <> 'LOW_PRIORITY' AND status NOT IN ('DISMISSED', 'RETIRED_ITEM_CLOSED')`,
        [entry.lost.id]
      );
    }

    if (outcome === 'CREATED') {
      created++;
      if (entry.evalRes.priorityTier !== 'LOW_PRIORITY') {
        await db.query(`UPDATE lost_items SET status = 'MATCH_FOUND', updated_at = NOW() WHERE id = $1 AND status = 'ACTIVE'`, [
          entry.lost.id,
        ]);
        try {
          if (process.env.SIMULATE_NOTIFICATION_FAILURE === 'true') {
            throw new Error('Simulated notification gateway failure');
          }
          await db.query(
            `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, action_url, action_label)
             VALUES ($1,$2,$3,'MATCH',$4,$5,'["IN_APP","CAMPUS_EMAIL"]'::jsonb,'/matches','Inspect Match')`,
            [
              crypto.randomUUID(),
              entry.lost.userId,
              entry.evalRes.priorityTier === 'HIGH_PRIORITY' ? 'P0' : 'P1',
              `${entry.evalRes.priorityTier === 'HIGH_PRIORITY' ? 'High-Priority' : 'Possible'} Match (${entry.evalRes.compositeScore}%) — ${entry.lost.itemName}`,
              `A newly logged item at ${foundObj.currentCustodyLocation} may match your lost report. ${entry.evalRes.safeMatchReasons[0]}`,
            ]
          );
        } catch {
          // Graceful fault-isolation: notification outage never aborts matching persistence
        }
      }
    } else if (outcome === 'UPDATED') {
      updated++;
    }
  }

  return { created, updated, highOrPossible: strongCount };
}

/** Recomputes & re-ranks all open active matches (used after Admin tunes weights/thresholds). */
export async function recomputeAllActiveMatches(): Promise<{ lostProcessed: number; created: number; updated: number }> {
  const db = getDb();
  const openLost = await db.query<{ id: string }>(
    `SELECT id FROM lost_items WHERE status IN ('ACTIVE', 'MATCH_FOUND', 'PARTIALLY_RECOVERED') ORDER BY created_at DESC LIMIT 50`
  );
  let created = 0;
  let updated = 0;
  for (const row of openLost.rows) {
    const res = await runMatchingForLostItem(row.id);
    created += res.created;
    updated += res.updated;
  }
  return { lostProcessed: openLost.rows.length, created, updated };
}
