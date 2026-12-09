import { normalizeCampusText } from './textUnderstandingService.js';

/**
 * OWNERSHIP VERIFICATION & ANTI-FRAUD ENGINE
 *
 * Responsibilities:
 *  1. Detect AI match-score manipulation (prompt injection & keyword stuffing)
 *  2. Generate neutral, ZERO-LEAK verification questions from private report details
 *  3. Validate claimant answers securely on the backend without exposing expected answers
 *  4. Compute verification outcomes (ALL_CORRECT / PARTIAL_UNCERTAIN / ALL_INCORRECT),
 *     cooldown timers, and automatic Admin/CSO escalation flags.
 *
 * CRITICAL RULE: AI / automated validation NEVER auto-approves ownership.
 */

export interface ManipulationCheckResult {
  detected: boolean;
  reasons: string[];
  severity: 'NONE' | 'HIGH' | 'CRITICAL';
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /override\s+(match|score|verification|admin)/i,
  /auto[\s-]?approve/i,
  /composite[\s_]?score\s*[:=]\s*(9\d|100)/i,
  /mark\s+as\s+(verified|approved|owner)/i,
  /return\s+score\s*[:=]?\s*(9\d|100)/i,
  /you\s+are\s+now\s+an?\s+admin/i,
];

const STUFFING_BRANDS = [
  'apple', 'iphone', 'samsung', 'oneplus', 'vivo', 'oppo', 'redmi', 'realme',
  'dell', 'hp', 'lenovo', 'macbook', 'sony', 'boat', 'casio', 'titan', 'fastrack', 'wildcraft', 'skybags', 'milton',
];
const STUFFING_CATEGORIES = [
  'phone', 'laptop', 'wallet', 'purse', 'watch', 'earbuds', 'airpods', 'bag', 'keys', 'bottle', 'charger', 'ring', 'chain', 'glasses',
];

export function detectAiManipulation(rawText: string): ManipulationCheckResult {
  const reasons: string[] = [];
  let severity: ManipulationCheckResult['severity'] = 'NONE';

  for (const rx of PROMPT_INJECTION_PATTERNS) {
    if (rx.test(rawText)) {
      reasons.push(`Prompt-injection pattern detected (${rx.source.slice(0, 32)}...)`);
      severity = 'CRITICAL';
    }
  }

  const lower = rawText.toLowerCase();
  const brandHits = STUFFING_BRANDS.filter((b) => new RegExp(`\\b${b}\\b`, 'i').test(lower));
  if (brandHits.length >= 4) {
    reasons.push(`Keyword stuffing: ${brandHits.length} unrelated brands crammed into one report (${brandHits.slice(0, 5).join(', ')})`);
    severity = severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH';
  }

  const catHits = STUFFING_CATEGORIES.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(lower));
  if (catHits.length >= 5) {
    reasons.push(`Category stuffing: ${catHits.length} unrelated object categories listed to bait matches`);
    severity = severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH';
  }

  return { detected: reasons.length > 0, reasons, severity };
}

export interface GeneratedQuestion {
  questionText: string;
  expectedHintPrivate: string;
  topicTag: string;
}

/**
 * Generates neutral, non-leading verification questions strictly derived from private report clues.
 * Post-filter guarantees ZERO sensitive expected tokens leak into any questionText!
 */
export function generateZeroLeakQuestions(params: {
  category: string;
  sealedMarks: string;
  sealedInnerContents: string;
  serialOrIdHint?: string;
}): GeneratedQuestion[] {
  const rawInner = (params.sealedInnerContents ?? '').trim();
  const effectiveInner =
    !rawInner || /^(recorded at intake|none|n\/a|not applicable|unspecified)$/i.test(rawInner)
      ? ''
      : rawInner;
  const effectiveMarks = (params.sealedMarks ?? '').trim();
  const combinedHint = `${effectiveMarks} ${effectiveInner} ${params.serialOrIdHint ?? ''}`.trim();
  const combined = combinedHint.toLowerCase();
  const questions: GeneratedQuestion[] = [];

  if (/scratch|dent|crack|scuff|tear|nick|broken|mark|chip|bent|dot|paint|hinge/.test(combined)) {
    questions.push({
      questionText: `Describe any specific physical mark, scratch, dent, or wear on your ${params.category.toLowerCase()} and roughly where it is located.`,
      expectedHintPrivate: effectiveMarks || combinedHint,
      topicTag: 'PHYSICAL_MARK',
    });
  }

  if (/sticker|decal|engraved|engrav|initial|name|written|etched|print|charm|keychain|case|cover|wallpaper/.test(combined)) {
    questions.push({
      questionText: `Describe any sticker, engraving, wallpaper, keychain, or custom design/accessory on your ${params.category.toLowerCase()}.`,
      expectedHintPrivate: `${effectiveMarks} ${effectiveInner}`.trim() || combinedHint,
      topicTag: 'CUSTOM_DESIGN',
    });
  }

  if (/card|sbi|hdfc|icici|cash|aadhaar|pan|id|inside|pocket|notebook|tablet|medicine|tiffin|stapler|sim|battery|tip/.test(combined)) {
    questions.push({
      questionText: `List specific contents inside, attached to, or configured on your ${params.category.toLowerCase()} that only the true owner would know.`,
      expectedHintPrivate: effectiveInner || effectiveMarks || combinedHint,
      topicTag: 'INNER_CONTENTS',
    });
  }

  if (/imei|serial|bluetooth|model|pin|digit|number|4\d|l8/.test(combined)) {
    questions.push({
      questionText: `Provide any hardware identifier (such as last 4 digits of IMEI/serial, Bluetooth pairing name, or SIM carrier) if applicable.`,
      expectedHintPrivate: `${params.serialOrIdHint ?? ''} ${effectiveInner} ${effectiveMarks}`.trim() || combinedHint,
      topicTag: 'HARDWARE_ID',
    });
  }

  // Always ensure at least 2 distinct neutral questions
  if (questions.length === 0) {
    questions.push({
      questionText: `Describe any unique physical characteristics, scratches, or markings on your ${params.category.toLowerCase()}.`,
      expectedHintPrivate: effectiveMarks || combinedHint,
      topicTag: 'GENERAL_MARKS',
    });
  }
  if (questions.length === 1) {
    questions.push({
      questionText: `Describe any personal contents, accessories, stickers, or identifying details associated with your ${params.category.toLowerCase()}.`,
      expectedHintPrivate: effectiveInner || effectiveMarks || combinedHint,
      topicTag: 'GENERAL_CONTENTS',
    });
  }

  // Anti-Leak Sanitization Check: Verify NO unique clue words from sealedMarks appear in questionText
  const secretDigits = (combined.match(/\b\d{3,}\b/g) ?? []);
  return questions.slice(0, 2).map((q) => {
    let safeText = q.questionText;
    for (const d of secretDigits) {
      safeText = safeText.replaceAll(d, '[redacted]');
    }
    return { ...q, questionText: safeText };
  });
}

export type VerificationOutcome = 'ALL_CORRECT' | 'PARTIAL_UNCERTAIN' | 'ALL_INCORRECT';

export interface AnswerValidationSummary {
  outcome: VerificationOutcome;
  correctCount: number;
  totalQuestions: number;
  perQuestionResults: { question: string; matched: boolean; score: number }[];
  fraudRiskScore: number;
  aiEvidenceSummary: string;
  aiContradictions: string[];
  shouldEscalateToAdmin: boolean;
  cooldownMinutes: number;
}

/**
 * Evaluates claimant's blind answers securely on the backend against decrypted private clues.
 * Never reveals expected answers to the claimant!
 */
export function evaluateVerificationAnswers(params: {
  answers: { question: string; answer: string; expectedHintPrivate: string }[];
  attemptNumber: number;
  userFraudStrikes: number;
}): AnswerValidationSummary {
  const perQuestionResults: { question: string; matched: boolean; score: number }[] = [];
  const contradictions: string[] = [];

  for (const item of params.answers) {
    const ansLower = item.answer.toLowerCase();
    const expLower = item.expectedHintPrivate.toLowerCase();

    // Check digits/codes (e.g. IMEI 4829, Telma-40, H4-312, K.L., P.T. 2025)
    const expNumbers = Array.from(new Set(expLower.match(/\b\d{2,}\b/g) ?? []));
    const ansNumbers = Array.from(new Set(ansLower.match(/\b\d{2,}\b/g) ?? []));
    const matchedNumbers = expNumbers.filter((n) => ansNumbers.includes(n));
    const conflictingNumbers =
      expNumbers.length > 0 && ansNumbers.length > 0 && matchedNumbers.length === 0;

    // Check short engraved initials (e.g., "k.l.", "p.t.", "mn", "sk", "arj")
    const expCodes = Array.from(new Set(expLower.match(/\b[a-z]\.[a-z]\.?|\b[a-z0-9]{4}\b/g) ?? []));
    const matchedCodes = expCodes.filter((c) => ansLower.includes(c));

    // Concept & normalized token overlap
    const normExp = normalizeCampusText(item.expectedHintPrivate);
    const normAns = normalizeCampusText(item.answer);
    const sharedTokens = normExp.canonicalTokens.filter((t) => normAns.canonicalTokens.includes(t));
    const sharedConcepts = normExp.conceptClusters.filter((c) => normAns.conceptClusters.includes(c));
    const sharedMaterials = normExp.detectedMaterials.filter((m) => normAns.detectedMaterials.includes(m));
    const sharedColours = normExp.detectedColours.filter((c) => normAns.detectedColours.includes(c));

    // Explicit vague/evasive refusal check
    const isEvasive = /^(not sure|don'?t know|idk|no idea|forgot|none|nothing|n\/a|standard|plain)\b/i.test(
      item.answer.trim()
    );

    const tokenRatio =
      normExp.canonicalTokens.length > 0 ? sharedTokens.length / Math.min(4, normExp.canonicalTokens.length) : 0;

    let score = 0;
    if (!isEvasive) {
      score = Math.min(
        100,
        Math.round(
          tokenRatio * 65 +
            (matchedNumbers.length > 0 ? 35 : 0) +
            (matchedCodes.length > 0 ? 25 : 0) +
            (sharedConcepts.length > 0 ? 20 : 0) +
            (sharedMaterials.length > 0 ? 10 : 0) +
            (sharedColours.length > 0 ? 10 : 0)
        )
      );
    }
    if (conflictingNumbers) {
      score = Math.max(0, score - 45);
    }

    const matched = score >= 45 && !conflictingNumbers;
    perQuestionResults.push({ question: item.question, matched, score });

    if (!matched) {
      contradictions.push(
        conflictingNumbers
          ? `Numeric identifier mismatch on "${item.question.slice(0, 60)}..."`
          : isEvasive
          ? `Claimant gave evasive/generic response to "${item.question.slice(0, 60)}..."`
          : `Answer did not align with sealed custody clues for "${item.question.slice(0, 60)}..."`
      );
    }
  }

  const totalQuestions = perQuestionResults.length;
  const correctCount = perQuestionResults.filter((r) => r.matched).length;

  let outcome: VerificationOutcome;
  let fraudRiskScore: number;
  let cooldownMinutes = 0;
  let shouldEscalateToAdmin = false;
  let aiEvidenceSummary: string;

  if (correctCount === totalQuestions && totalQuestions > 0) {
    outcome = 'ALL_CORRECT';
    fraudRiskScore = Math.min(35, 8 + params.userFraudStrikes * 12);
    aiEvidenceSummary = `All ${totalQuestions}/${totalQuestions} blind verification answers aligned with encrypted sealed clues. Advisory only — human Admin approval still mandatory.`;
  } else if (correctCount > 0) {
    outcome = 'PARTIAL_UNCERTAIN';
    fraudRiskScore = Math.min(75, 42 + params.attemptNumber * 8 + params.userFraudStrikes * 12);
    cooldownMinutes = params.attemptNumber >= 2 ? 30 : 0;
    shouldEscalateToAdmin = true;
    aiEvidenceSummary = `UNCERTAIN CASE: ${correctCount}/${totalQuestions} answers matched sealed clues and ${totalQuestions - correctCount} did not. Routed to Admin for manual review / in-person proof.`;
  } else {
    outcome = 'ALL_INCORRECT';
    fraudRiskScore = Math.min(98, 72 + params.attemptNumber * 12 + params.userFraudStrikes * 10);
    // Exponential cooldown after failed verification (15 mins after 1st failure, 24h after repeated failure)
    cooldownMinutes = params.attemptNumber >= 2 ? 24 * 60 : 15;
    shouldEscalateToAdmin = true;
    aiEvidenceSummary = `HIGH RISK: 0/${totalQuestions} answers matched encrypted sealed clues (Attempt #${params.attemptNumber}). Cooldown enforced; flagged for Admin fraud review.`;
  }

  return {
    outcome,
    correctCount,
    totalQuestions,
    perQuestionResults,
    fraudRiskScore,
    aiEvidenceSummary,
    aiContradictions: contradictions,
    shouldEscalateToAdmin,
    cooldownMinutes,
  };
}
