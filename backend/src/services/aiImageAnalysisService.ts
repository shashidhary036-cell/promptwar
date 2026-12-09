/**
 * AI IMAGE ANALYSIS SERVICE (Gemini Vision + Honest Local Heuristic Fallback)
 *
 * Extracts structured visual characteristics from an EXIF-stripped image:
 *  - objectCategory, objectType, mainColour, secondaryColours, shape, material
 *  - visibleBrandOrModel (STRICTLY abstains / null when blurry or unclear!)
 *  - distinctiveVisibleFeatures (stored privately only)
 *  - imageQuality & uncertaintyNotice
 *  - containsReportedObject & consistencyNote
 *
 * CRITICAL HONESTY RULE: Never invents AI results when Gemini API is unavailable.
 */

import { z } from 'zod';
import { GeminiClientError, generateGeminiMultimodal } from './geminiClient.js';

const geminiVisionResponseSchema = z.object({
  objectCategory: z.string().trim().min(1).max(80).optional(),
  objectType: z.string().trim().min(1).max(120).optional(),
  mainColour: z.string().trim().min(1).max(60).optional(),
  secondaryColours: z.array(z.string().trim().max(40)).max(6).optional(),
  shape: z.string().trim().max(80).optional(),
  material: z.string().trim().max(80).optional(),
  visibleBrandOrModel: z.string().trim().max(100).nullable().optional(),
  brandConfidence: z.coerce.number().min(0).max(1).optional(),
  distinctiveVisibleFeatures: z.array(z.string().trim().max(160)).max(8).optional(),
  imageQuality: z.enum(['HIGH', 'MEDIUM', 'LOW_BLURRY', 'DARK_UNCLEAR']).optional(),
  imageQualityScore: z.coerce.number().min(0).max(1).optional(),
  uncertaintyNotice: z.string().trim().max(400).nullable().optional(),
  containsReportedObject: z.boolean().nullable().optional(),
  reportedObjectConsistencyNote: z.string().trim().max(300).optional(),
});

/** Scrubs long digit sequences (card/Aadhaar/phone numbers) if an LLM ever accidentally transcribes PII. */
function scrubPiiDigits(text: string): string {
  return text.replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
}

export type ImageQualityGrade = 'HIGH' | 'MEDIUM' | 'LOW_BLURRY' | 'DARK_UNCLEAR';

export interface StructuredImageAnalysis {
  objectCategory: string;
  objectType: string;
  mainColour: string;
  secondaryColours: string[];
  shape: string;
  material: string;
  visibleBrandOrModel: string | null;
  brandConfidence: number;
  distinctiveVisibleFeatures: string[];
  imageQuality: ImageQualityGrade;
  imageQualityScore: number;
  uncertaintyNotice: string | null;
  containsReportedObject: boolean | null;
  reportedObjectConsistencyNote: string;
  analysisSource: 'GEMINI_AI' | 'FALLBACK_LOCAL_HEURISTIC';
  isFallback: boolean;
}

/**
 * Computes basic honest local signal from raw image size/headers without fabricating
 * visual claims when Gemini API is unavailable.
 */
function buildHonestFallbackAnalysis(
  imageBuffer: Buffer,
  reportedCategory: string,
  reason: string
): StructuredImageAnalysis {
  const bytes = imageBuffer.length;
  // Very tiny compressed images (< 12KB) are typically low-resolution/blurry thumbnails
  const isTiny = bytes < 12 * 1024;
  const quality: ImageQualityGrade = isTiny ? 'LOW_BLURRY' : 'MEDIUM';
  const qualityScore = isTiny ? 0.35 : 0.65;

  return {
    objectCategory: 'Unverified (AI Unavailable)',
    objectType: 'Unverified — awaiting Gemini visual pass',
    mainColour: 'Unverified',
    secondaryColours: [],
    shape: 'Unverified',
    material: 'Unverified',
    visibleBrandOrModel: null,
    brandConfidence: 0,
    distinctiveVisibleFeatures: [],
    imageQuality: quality,
    imageQualityScore: qualityScore,
    uncertaintyNotice: isTiny
      ? `Fallback mode (${reason}): Image file is very small (${bytes} bytes) and may be low resolution or blurry. Visual attributes were NOT invented.`
      : `Fallback mode (${reason}): Gemini Vision API is currently unavailable. Image was validated, EXIF-stripped, and stored safely without fabricating AI visual claims.`,
    containsReportedObject: null,
    reportedObjectConsistencyNote: `Visual object verification for reported category "${reportedCategory}" deferred until Gemini Vision is available or Admin reviews manually.`,
    analysisSource: 'FALLBACK_LOCAL_HEURISTIC',
    isFallback: true,
  };
}

export async function analyzeItemImage(params: {
  imageBuffer: Buffer;
  mimeType: string;
  reportedCategory: string;
  reportedDescription?: string;
}): Promise<StructuredImageAnalysis> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildHonestFallbackAnalysis(params.imageBuffer, params.reportedCategory, 'GEMINI_API_KEY not configured');
  }

  try {
    const prompt = `You are a cautious forensic Lost & Found vision analyst for a college campus.
Analyze the uploaded photograph and return STRICT JSON matching this exact schema:
{
  "objectCategory": "one of: Mobile Phone, Laptop, Earbuds, Wallet, College ID Card, Watch, Bag, Books, Keys, Documents, Jewellery, Water Bottle, Charger, Sports Equipment, Other, Unknown",
  "objectType": "concise object type e.g. Bi-fold wallet, Wireless earbuds case, Insulated steel bottle",
  "mainColour": "primary perceived colour of the object (ignore table/floor background)",
  "secondaryColours": ["array of secondary colours, or empty array"],
  "shape": "e.g. Rectangular flat, Cylindrical, Rounded square, Irregular",
  "material": "e.g. Leather, Faux leather, Matte plastic, Metal, Fabric, Glass, Paper, Unclear",
  "visibleBrandOrModel": "exact brand/model ONLY if logo or text is clearly legible; otherwise null",
  "brandConfidence": 0.0,
  "distinctiveVisibleFeatures": ["scratches, stickers, charms, tears, cracks — DO NOT include Aadhaar/PAN/Card numbers or private PII"],
  "imageQuality": "HIGH | MEDIUM | LOW_BLURRY | DARK_UNCLEAR",
  "imageQualityScore": 0.85,
  "uncertaintyNotice": "null if clear, otherwise explain what is blurry/dark/occluded",
  "containsReportedObject": true,
  "reportedObjectConsistencyNote": "brief explanation of whether photo matches reported category: ${params.reportedCategory}"
}

CRITICAL RULES:
1. NEVER guess or hallucinate a brand/model if the photo is blurry, dark, or partially covered. Output visibleBrandOrModel: null and brandConfidence: 0.0.
2. If the image is dark, blurry, or obscured, set imageQuality to LOW_BLURRY or DARK_UNCLEAR, imageQualityScore <= 0.45, and fill uncertaintyNotice clearly.
3. Never transcribe credit card numbers, Aadhaar/PAN numbers, or lock-screen OTP notifications into distinctiveVisibleFeatures.
4. Check honestly whether the image actually shows a "${params.reportedCategory}" (user description: "${(params.reportedDescription || '').slice(0, 200)}").`;

    const { text: rawText } = await generateGeminiMultimodal(
      prompt,
      params.imageBuffer,
      params.mimeType,
      { temperature: 0, responseMimeType: 'application/json', timeoutMs: 12000 }
    );

    const rawJson: unknown = JSON.parse(rawText);
    const validated = geminiVisionResponseSchema.safeParse(rawJson);
    if (!validated.success) {
      return buildHonestFallbackAnalysis(
        params.imageBuffer,
        params.reportedCategory,
        'Gemini Vision response failed strict schema validation'
      );
    }
    const parsed = validated.data;
    const qualityGrade: ImageQualityGrade = parsed.imageQuality ?? 'MEDIUM';
    const qualityScore = Math.max(0, Math.min(1, parsed.imageQualityScore ?? 0.7));
    const brandConf = Math.max(0, Math.min(1, parsed.brandConfidence ?? 0));

    // Strict anti-hallucination guardrail: suppress brand claim whenever image quality is low or confidence < 0.70
    const isUnclear = qualityGrade === 'LOW_BLURRY' || qualityGrade === 'DARK_UNCLEAR' || qualityScore < 0.5;
    const safeBrand = !isUnclear && brandConf >= 0.7 && parsed.visibleBrandOrModel ? parsed.visibleBrandOrModel : null;

    return {
      objectCategory: parsed.objectCategory || 'Unknown',
      objectType: parsed.objectType || 'Unspecified item',
      mainColour: parsed.mainColour || 'Unclear',
      secondaryColours: (parsed.secondaryColours ?? []).slice(0, 4),
      shape: parsed.shape || 'Unspecified',
      material: parsed.material || 'Unclear',
      visibleBrandOrModel: safeBrand,
      brandConfidence: safeBrand ? brandConf : 0,
      distinctiveVisibleFeatures: (parsed.distinctiveVisibleFeatures ?? []).slice(0, 6).map(scrubPiiDigits),
      imageQuality: qualityGrade,
      imageQualityScore: qualityScore,
      uncertaintyNotice:
        parsed.uncertaintyNotice ||
        (isUnclear ? 'Image is dark or blurry — fine details and brand cannot be confirmed with certainty.' : null),
      containsReportedObject: parsed.containsReportedObject ?? null,
      reportedObjectConsistencyNote:
        parsed.reportedObjectConsistencyNote || 'Visual category compared against reported category.',
      analysisSource: 'GEMINI_AI',
      isFallback: false,
    };
  } catch (err) {
    const reason =
      err instanceof GeminiClientError
        ? `${err.code}: ${err.message}`
        : err instanceof Error
        ? err.message
        : 'Gemini API unreachable';
    return buildHonestFallbackAnalysis(params.imageBuffer, params.reportedCategory, reason);
  }
}
