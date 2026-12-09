import { analyzeItemImage, StructuredImageAnalysis } from '../services/aiImageAnalysisService.js';
import { NormalizedTextProfile, normalizeCampusText } from '../services/textUnderstandingService.js';
import { detectAiManipulation, ManipulationCheckResult } from '../services/verificationEngine.js';

/**
 * AGENT 1: ANALYSIS AGENT
 *
 * Responsibilities:
 *  - Analyse uploaded images (Gemini Vision when available, honest fallback otherwise)
 *  - Extract object attributes (category, type, colours, material, shape, brand when clear)
 *  - Understand English / Indian English / Telugu / Tenglish descriptions
 *  - Identify poor-quality / blurry / dark images
 *  - Return structured analysis without inventing facts
 */

export interface AnalysisAgentInput {
  reportedCategory: string;
  title?: string;
  description: string;
  colour?: string;
  brand?: string;
  material?: string;
  originalTranscript?: string | null;
  imageBuffer?: Buffer | null;
  mimeType?: string;
}

export interface AnalysisAgentOutput {
  agent: 'ANALYSIS_AGENT';
  textProfile: NormalizedTextProfile;
  imageAnalysis: StructuredImageAnalysis | null;
  isPoorQualityImage: boolean;
  manipulationCheck: ManipulationCheckResult;
  extractedAttributes: {
    category: string;
    primaryColour: string;
    detectedMaterial: string;
    visibleBrandOrModel: string | null;
    conceptClusters: string[];
  };
  summary: string;
}

export const analysisAgent = {
  async run(input: AnalysisAgentInput): Promise<AnalysisAgentOutput> {
    const combinedText = `${input.title ?? ''} ${input.description} ${input.originalTranscript ?? ''}`.trim();
    const textProfile = normalizeCampusText(combinedText);
    const manipulationCheck = detectAiManipulation(`${combinedText} ${input.brand ?? ''}`);

    let imageAnalysis: StructuredImageAnalysis | null = null;
    if (input.imageBuffer && input.mimeType) {
      imageAnalysis = await analyzeItemImage({
        imageBuffer: input.imageBuffer,
        mimeType: input.mimeType,
        reportedCategory: input.reportedCategory,
        reportedDescription: input.description,
      });
    }

    const isPoorQualityImage = Boolean(
      imageAnalysis &&
        (imageAnalysis.imageQuality === 'LOW_BLURRY' ||
          imageAnalysis.imageQuality === 'DARK_UNCLEAR' ||
          imageAnalysis.imageQualityScore < 0.5)
    );

    const primaryColour =
      (imageAnalysis && !imageAnalysis.isFallback && imageAnalysis.mainColour !== 'Unclear'
        ? imageAnalysis.mainColour
        : input.colour || textProfile.detectedColours[0] || 'Unspecified');

    const detectedMaterial =
      (imageAnalysis && !imageAnalysis.isFallback && imageAnalysis.material !== 'Unclear'
        ? imageAnalysis.material
        : input.material && input.material !== 'Unspecified'
        ? input.material
        : textProfile.detectedMaterials[0] || 'Unspecified');

    const visibleBrandOrModel =
      imageAnalysis && !imageAnalysis.isFallback ? imageAnalysis.visibleBrandOrModel : null;

    const summary = imageAnalysis
      ? `Analysed description (${textProfile.detectedLanguage}) and photo via ${imageAnalysis.analysisSource} (quality=${imageAnalysis.imageQuality}).`
      : `Analysed text description (${textProfile.detectedLanguage}, ${textProfile.conceptClusters.length} concept cluster(s)); no photograph attached.`;

    return {
      agent: 'ANALYSIS_AGENT',
      textProfile,
      imageAnalysis,
      isPoorQualityImage,
      manipulationCheck,
      extractedAttributes: {
        category: input.reportedCategory,
        primaryColour,
        detectedMaterial,
        visibleBrandOrModel,
        conceptClusters: textProfile.conceptClusters,
      },
      summary,
    };
  },
};
