/**
 * MULTILINGUAL & INDIAN-ENGLISH TEXT UNDERSTANDING SERVICE
 *
 * Understands realistic campus wording variations across English, Indian English,
 * Telugu script, and romanized Tenglish without assuming similar items are identical.
 *
 * Example handled natively:
 *   Lost:  "Black leather wallet."
 *   Found: "Dark brown small purse."
 *   -> Recognizes shared concept cluster (`wallet_purse`), adjacent dark colour family
 *      (`black ↔ dark brown`), and plausible material similarity without assuming 100% identity.
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import { generateGeminiText } from './geminiClient.js';

const geminiSemanticSchema = z.object({
  score: z.coerce.number().min(0).max(100),
  safeExplanation: z.string().trim().min(3).max(280).optional(),
});

interface SemanticCacheEntry {
  score: number;
  safeExplanation: string;
  expiresAt: number;
}

const SEMANTIC_CACHE_MAX = 250;
const SEMANTIC_CACHE_TTL_MS = 10 * 60 * 1000;
const semanticCache = new Map<string, SemanticCacheEntry>();

function buildSemanticCacheKey(lostText: string, foundText: string): string {
  const normalized = `${lostText.trim().toLowerCase().slice(0, 400)}||${foundText.trim().toLowerCase().slice(0, 400)}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function getCachedSemantic(key: string): SemanticCacheEntry | null {
  const hit = semanticCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    semanticCache.delete(key);
    return null;
  }
  return hit;
}

function setCachedSemantic(key: string, entry: Omit<SemanticCacheEntry, 'expiresAt'>): void {
  if (semanticCache.size >= SEMANTIC_CACHE_MAX) {
    const oldestKey = semanticCache.keys().next().value;
    if (oldestKey) semanticCache.delete(oldestKey);
  }
  semanticCache.set(key, { ...entry, expiresAt: Date.now() + SEMANTIC_CACHE_TTL_MS });
}

export interface NormalizedTextProfile {
  canonicalTokens: string[];
  conceptClusters: string[];
  detectedColours: string[];
  detectedMaterials: string[];
  detectedSizeCues: string[];
  detectedLanguage: 'en' | 'te' | 'mixed';
}

// Concept clusters uniting English, Indian English, Telugu script, and romanized Tenglish
const CONCEPT_LEXICON: Record<string, string[]> = {
  wallet_purse: [
    'wallet', 'purse', 'pouch', 'billfold', 'cardholder', 'card holder', 'money bag', 'batua',
    'పర్సు', 'వాలెట్', 'money purse', 'leather purse', 'small purse', 'ladies purse',
  ],
  mobile_phone: [
    'phone', 'mobile', 'smartphone', 'cell', 'cellphone', 'handset', 'iphone', 'samsung', 'oneplus', 'vivo', 'oppo', 'redmi', 'realme', 'pixel',
    'ఫోన్', 'మొబైల్', 'cell phone',
  ],
  laptop_computer: ['laptop', 'macbook', 'notebook pc', 'thinkpad', 'chromebook', 'ల్యాప్‌టాప్'],
  earbuds_audio: [
    'earbuds', 'earbud', 'airpods', 'airdopes', 'buds', 'pods', 'earphones', 'headset', 'headphones', 'neckband', 'tws', 'boat', 'charging case',
    'ఇయర్‌బడ్స్', 'హెడ్‌ఫోన్స్',
  ],
  charger_cable: ['charger', 'adapter', 'adaptor', 'power brick', 'type-c', 'usb-c', 'cable', 'cord', '65w', 'చార్జర్'],
  watch_timepiece: ['watch', 'wristwatch', 'smartwatch', 'titan', 'casio', 'fastrack', 'timex', 'dial', 'strap', 'వాచ్', 'గడియారం'],
  bag_backpack: [
    'bag', 'backpack', 'rucksack', 'knapsack', 'tote', 'satchel', 'sling', 'handbag', 'carry bag', 'cloth bag', 'skybags', 'wildcraft', 'sanchi',
    'సంచి', 'బ్యాగ్', 'బట్ట సంచి',
  ],
  books_notes: [
    'book', 'textbook', 'notebook', 'manual', 'lab record', 'record', 'observation', 'diary', 'novel', 'binder', 'pustakam',
    'పుస్తకం', 'నోట్‌బుక్',
  ],
  spectacles_glasses: ['glasses', 'spectacles', 'specs', 'eyewear', 'chasma', 'goggles', 'frames', 'kalladdalu', 'కళ్ళద్దాలు'],
  lunchbox_tiffin: ['tiffin', 'lunchbox', 'lunch box', 'lunch carrier', 'carrier', 'dabba', 'food box', 'డబ్బా', 'టిఫిన్'],
  bottle_flask: ['bottle', 'water bottle', 'flask', 'thermos', 'milton', 'cello', 'shaker', 'tumbler', 'బాటిల్'],
  keys_keyring: ['key', 'keys', 'keyring', 'keychain', 'bike key', 'room key', 'hostel key', 'car key', 'fob', 'తాళం', 'తాళాలు'],
  id_documents: [
    'id card', 'college id', 'hall ticket', 'admit card', 'passport', 'aadhaar', 'aadhar', 'pan card', 'license', 'licence', 'certificate', 'marksheet', 'folder', 'documents', 'smart card',
    'ఐడీ కార్డు', 'హాల్ టికెట్',
  ],
  usb_storage: ['pendrive', 'pen drive', 'usb', 'flash drive', 'hard drive', 'hdd', 'ssd', 'sd card', 'sandisk'],
  calculator: ['calculator', 'calc', 'scientific calculator', 'fx-991ex', 'fx-991ms', 'casio'],
  medicines_health: ['medicine', 'medicines', 'tablets', 'tablet', 'pills', 'inhaler', 'epipen', 'insulin', 'bp tablets', 'మందులు'],
  jewellery_ornament: ['ring', 'chain', 'bracelet', 'earring', 'bangle', 'anklet', 'pendant', 'gold', 'silver', 'jewellery', 'jewelry', 'ఉంగరం', 'గొలుసు'],
  umbrella_rain: ['umbrella', 'raincoat', 'brolly', 'గొడుగు'],
};

const COLOUR_SYNONYMS: Record<string, string[]> = {
  black: ['black', 'matte black', 'jet black', 'dark', 'charcoal', 'nalla', 'nallati', 'నల్ల', 'నల్లటి'],
  'dark brown': ['dark brown', 'brown', 'chocolate', 'tan', 'coffee', 'camel', 'గోధుమ'],
  'dark blue': ['dark blue', 'navy', 'navy blue', 'midnight', 'blue', 'నీలం'],
  silver: ['silver', 'grey', 'gray', 'metallic', 'steel', 'chrome', 'వెండి'],
  white: ['white', 'cream', 'ivory', 'off-white', 'తెల్ల', 'తెల్లటి'],
  red: ['red', 'maroon', 'crimson', 'burgundy', 'ఎరుపు'],
  yellow: ['yellow', 'mustard', 'pasupu', 'పసుపు'],
  gold: ['gold', 'golden', 'brass', 'rose gold', 'బంగారం'],
  green: ['green', 'olive', 'emerald', 'mint', 'ఆకుపచ్చ'],
  pink: ['pink', 'rose', 'magenta', 'గులాబీ'],
};

const MATERIAL_SYNONYMS: Record<string, string[]> = {
  leather: ['leather', 'faux leather', 'rexine', 'pu leather', 'suede', 'లెదర్'],
  cloth: ['cloth', 'fabric', 'canvas', 'cotton', 'denim', 'nylon', 'polyester', 'బట్ట'],
  metal: ['metal', 'steel', 'stainless steel', 'aluminium', 'aluminum', 'brass', 'gold', 'silver', 'స్టీల్'],
  plastic: ['plastic', 'silicone', 'rubber', 'acrylic', 'polycarbonate', 'matte'],
  paper: ['paper', 'cardboard', 'paperback', 'hardcover'],
};

// Soft colour-family proximity matrix (0..100)
const COLOUR_PROXIMITY: Record<string, Record<string, number>> = {
  black: { black: 100, 'dark brown': 76, 'dark blue': 80, silver: 40 },
  'dark brown': { 'dark brown': 100, black: 76, gold: 55, red: 45 },
  'dark blue': { 'dark blue': 100, black: 80, silver: 45 },
  silver: { silver: 100, white: 75, 'dark blue': 45, black: 40 },
  white: { white: 100, silver: 75, yellow: 45 },
  gold: { gold: 100, yellow: 82, 'dark brown': 55 },
  yellow: { yellow: 100, gold: 82, white: 45 },
  red: { red: 100, pink: 74, 'dark brown': 45 },
  pink: { pink: 100, red: 74, white: 50 },
  green: { green: 100, 'dark blue': 48 },
};

const MATERIAL_PROXIMITY: Record<string, Record<string, number>> = {
  leather: { leather: 100, cloth: 62, plastic: 45 },
  cloth: { cloth: 100, leather: 62 },
  metal: { metal: 100, plastic: 35 },
  plastic: { plastic: 100, leather: 45, metal: 35 },
  paper: { paper: 100 },
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'lost', 'found', 'item', 'left', 'somewhere',
  'around', 'inside', 'outside', 'campus', 'college', 'block', 'today', 'yesterday', 'small',
  'large', 'very', 'this', 'that', 'have', 'been', 'was', 'were', 'daggara', 'poyindi', 'dorikindi',
]);

const COLOUR_WORDS_SET = new Set(
  Object.values(COLOUR_SYNONYMS)
    .flat()
    .flatMap((phrase) => phrase.toLowerCase().split(/\s+/))
);

/** Fast bounded Levenshtein distance for typo-tolerant matching (e.g. "walet" <-> "wallet", "lether" <-> "leather"). */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function isFuzzyWordMatch(w1: string, w2: string): boolean {
  if (w1 === w2) return true;
  if (w1.length < 4 || w2.length < 4) return false;
  const maxDist = Math.max(w1.length, w2.length) >= 6 ? 2 : 1;
  return levenshteinDistance(w1, w2) <= maxDist;
}

function matchesTermFuzzy(rawLower: string, rawWords: string[], term: string): boolean {
  if (rawLower.includes(term)) return true;
  if (term.includes(' ') || term.length < 4) return false;
  return rawWords.some((w) => isFuzzyWordMatch(w, term));
}

export function normalizeCampusText(rawText: string): NormalizedTextProfile {
  const lower = rawText.toLowerCase();
  const hasTelugu = /[\u0C00-\u0C7F]/.test(rawText);
  const hasLatin = /[a-zA-Z]/.test(rawText);
  const detectedLanguage: 'en' | 'te' | 'mixed' =
    hasTelugu && hasLatin ? 'mixed' : hasTelugu ? 'te' : 'en';

  const rawWords = lower
    .replace(/[^a-z0-9\s\u0C00-\u0C7F]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const conceptClusters: string[] = [];
  for (const [cluster, terms] of Object.entries(CONCEPT_LEXICON)) {
    if (terms.some((term) => matchesTermFuzzy(lower, rawWords, term))) {
      conceptClusters.push(cluster);
    }
  }

  const detectedColours: string[] = [];
  for (const [colour, terms] of Object.entries(COLOUR_SYNONYMS)) {
    if (terms.some((term) => matchesTermFuzzy(lower, rawWords, term))) {
      detectedColours.push(colour);
    }
  }

  const detectedMaterials: string[] = [];
  for (const [mat, terms] of Object.entries(MATERIAL_SYNONYMS)) {
    if (terms.some((term) => matchesTermFuzzy(lower, rawWords, term))) {
      detectedMaterials.push(mat);
    }
  }

  const detectedSizeCues: string[] = [];
  for (const cue of ['small', 'mini', 'compact', 'tiny', 'medium', 'large', 'big', 'heavy', 'slim', 'chinna', 'pedda']) {
    if (matchesTermFuzzy(lower, rawWords, cue)) detectedSizeCues.push(cue);
  }

  // Exclude colour-only adjectives (including close typos like "blak") from object tokens
  const tokens = rawWords.filter(
    (w) =>
      w.length > 2 &&
      !STOP_WORDS.has(w) &&
      !COLOUR_WORDS_SET.has(w) &&
      !Array.from(COLOUR_WORDS_SET).some((cw) => cw.length >= 4 && isFuzzyWordMatch(w, cw))
  );

  return {
    canonicalTokens: Array.from(new Set(tokens)),
    conceptClusters,
    detectedColours,
    detectedMaterials,
    detectedSizeCues,
    detectedLanguage,
  };
}

export function computeColourSimilarity(c1: string, c2: string): number {
  const norm = (s: string): string => {
    const low = s.trim().toLowerCase();
    const words = low.split(/\s+/).filter(Boolean);
    for (const [canon, terms] of Object.entries(COLOUR_SYNONYMS)) {
      if (low === canon || terms.some((t) => matchesTermFuzzy(low, words, t))) return canon;
    }
    return low;
  };
  const n1 = norm(c1);
  const n2 = norm(c2);
  if (!n1 || !n2 || n1 === 'unspecified' || n2 === 'unspecified' || n1 === 'unverified' || n2 === 'unverified') {
    return 50;
  }
  if (n1 === n2) return 100;
  return COLOUR_PROXIMITY[n1]?.[n2] ?? COLOUR_PROXIMITY[n2]?.[n1] ?? 18;
}

export function computeMaterialSimilarity(m1: string, m2: string): number {
  const norm = (s: string): string => {
    const low = s.trim().toLowerCase();
    const words = low.split(/\s+/).filter(Boolean);
    for (const [canon, terms] of Object.entries(MATERIAL_SYNONYMS)) {
      if (low === canon || terms.some((t) => matchesTermFuzzy(low, words, t))) return canon;
    }
    return low;
  };
  const n1 = norm(m1);
  const n2 = norm(m2);
  if (!n1 || !n2 || n1 === 'unspecified' || n2 === 'unspecified' || n1 === 'unverified' || n2 === 'unverified') {
    return 55;
  }
  if (n1 === n2) return 100;
  return MATERIAL_PROXIMITY[n1]?.[n2] ?? MATERIAL_PROXIMITY[n2]?.[n1] ?? 25;
}

export interface SemanticTextComparison {
  score: number;
  sharedConcepts: string[];
  safeExplanation: string;
  usedGemini: boolean;
  crossLingualMatched: boolean;
}

export async function compareDescriptionsSemantic(params: {
  lostText: string;
  lostLang: string;
  foundText: string;
  foundLang: string;
}): Promise<SemanticTextComparison> {
  const pLost = normalizeCampusText(params.lostText);
  const pFound = normalizeCampusText(params.foundText);

  const sharedConcepts = pLost.conceptClusters.filter((c) => pFound.conceptClusters.includes(c));
  const sharedTokens = pLost.canonicalTokens.filter((t) => pFound.canonicalTokens.includes(t));
  const crossLingualMatched =
    params.lostLang !== params.foundLang ||
    pLost.detectedLanguage !== pFound.detectedLanguage ||
    pLost.detectedLanguage === 'mixed' ||
    pFound.detectedLanguage === 'mixed';

  // Deterministic concept + lexical + attribute-cue similarity
  let fallbackScore = 0;
  const conceptRatio =
    pLost.conceptClusters.length > 0 && pFound.conceptClusters.length > 0
      ? sharedConcepts.length / Math.max(pLost.conceptClusters.length, pFound.conceptClusters.length)
      : 0;

  const tokenRatio =
    pLost.canonicalTokens.length > 0 && pFound.canonicalTokens.length > 0
      ? sharedTokens.length / Math.min(pLost.canonicalTokens.length, pFound.canonicalTokens.length)
      : 0;

  if (sharedConcepts.length > 0) {
    // Recognizes synonyms like "wallet" <-> "purse" strongly (68–95) without assuming identicality
    fallbackScore = Math.min(94, Math.round(64 + conceptRatio * 20 + tokenRatio * 14));
  } else if (sharedTokens.length > 0) {
    fallbackScore = Math.min(78, Math.round(35 + tokenRatio * 42));
  } else {
    fallbackScore = 15;
  }

  // Colour & material nuance in text
  let bestCol = 50;
  if (pLost.detectedColours.length > 0 && pFound.detectedColours.length > 0) {
    bestCol = Math.max(
      ...pLost.detectedColours.flatMap((c1) => pFound.detectedColours.map((c2) => computeColourSimilarity(c1, c2)))
    );
    if (sharedConcepts.length > 0 && bestCol >= 70) {
      fallbackScore = Math.min(95, fallbackScore + 6);
    } else if (bestCol <= 25) {
      fallbackScore = Math.max(15, fallbackScore - 18);
    }
  }

  const conceptHumanLabel =
    sharedConcepts.length > 0
      ? sharedConcepts.map((c) => c.replace('_', ' / ')).join(', ')
      : null;

  // Optional Gemini Semantic Comparison via @google/genai SDK (with bounded TTL cache & strict Zod validation)
  if (process.env.GEMINI_API_KEY?.trim()) {
    const cacheKey = buildSemanticCacheKey(params.lostText, params.foundText);
    const cached = getCachedSemantic(cacheKey);
    if (cached) {
      return {
        score: cached.score,
        sharedConcepts,
        safeExplanation: cached.safeExplanation,
        usedGemini: true,
        crossLingualMatched,
      };
    }

    try {
      const { text: rawText } = await generateGeminiText(
        `Compare two campus Lost & Found item descriptions (English, Indian English, Telugu, or Tenglish).
Treat synonyms like "Black leather wallet" and "Dark brown small purse" as potentially similar (around 72-86) without assuming they are identical.
Return STRICT JSON: {"score": 0-100, "safeExplanation": "1 concise non-leaking reason"}.
Lost: ${params.lostText.slice(0, 400)}
Found: ${params.foundText.slice(0, 400)}`,
        { temperature: 0, responseMimeType: 'application/json', timeoutMs: 10000 }
      );
      const validated = geminiSemanticSchema.safeParse(JSON.parse(rawText));
      if (validated.success) {
        const aiScore = Math.max(0, Math.min(100, Math.round(validated.data.score)));
        const safeExplanation =
          validated.data.safeExplanation ||
          (conceptHumanLabel
            ? `Both descriptions refer to similar item type (${conceptHumanLabel}).`
            : 'Descriptions share semantic similarity.');
        setCachedSemantic(cacheKey, { score: aiScore, safeExplanation });
        return {
          score: aiScore,
          sharedConcepts,
          safeExplanation,
          usedGemini: true,
          crossLingualMatched,
        };
      }
    } catch {
      // Controlled fallback below
    }
  }

  return {
    score: fallbackScore,
    sharedConcepts,
    safeExplanation: conceptHumanLabel
      ? `Both descriptions refer to related object types (${conceptHumanLabel})${crossLingualMatched ? ' across languages' : ''}.`
      : sharedTokens.length > 0
      ? `Descriptions share common keywords (${sharedTokens.slice(0, 3).join(', ')}).`
      : 'Limited wording overlap between descriptions.',
    usedGemini: false,
    crossLingualMatched,
  };
}
