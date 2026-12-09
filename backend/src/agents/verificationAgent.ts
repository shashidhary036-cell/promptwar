import { decryptJsonSecret, decryptSecret } from '../services/cryptoVault.js';
import {
  AnswerValidationSummary,
  detectAiManipulation,
  evaluateVerificationAnswers,
  GeneratedQuestion,
  generateZeroLeakQuestions,
} from '../services/verificationEngine.js';

/**
 * AGENT 3: VERIFICATION AGENT
 *
 * Responsibilities:
 *  - Generate zero-leak verification questions from encrypted private clues
 *  - Protect hidden ownership information (never return expected answers to claimants)
 *  - Identify suspicious answer patterns (prompt injection, evasive guesses, numeric contradictions)
 *  - Recommend Admin review whenever uncertain, high-value/sensitive, or contested
 *  - NEVER auto-approve ownership!
 */

export interface VerificationAgentAssessment {
  agent: 'VERIFICATION_AGENT';
  validation: AnswerValidationSummary;
  manipulationDetected: boolean;
  manipulationReasons: string[];
  recommendAdminReview: boolean;
  recommendedNextStatus: 'UNDER_REVIEW' | 'VERIFICATION_FAILED';
  summary: string;
}

export const verificationAgent = {
  prepareZeroLeakQuestions(params: {
    category: string;
    encryptedSealedAttributes: unknown;
  }): GeneratedQuestion[] {
    const sealed = decryptJsonSecret<{
      exactDistinguishingMarks?: string;
      innerContentsOrLockScreen?: string;
      serialOrIdHint?: string;
    }>(params.encryptedSealedAttributes);

    return generateZeroLeakQuestions({
      category: params.category,
      sealedMarks: sealed.exactDistinguishingMarks ?? '',
      sealedInnerContents: sealed.innerContentsOrLockScreen ?? '',
      serialOrIdHint: sealed.serialOrIdHint,
    });
  },

  assessClaimAnswers(params: {
    answers: { question: string; answer: string; encryptedExpectedHint: string | null }[];
    fallbackSealedAttributes: unknown;
    attemptNumber: number;
    userFraudStrikes: number;
    isHighValueOrSensitive: boolean;
    isContested: boolean;
  }): VerificationAgentAssessment {
    const combinedAnswersText = params.answers.map((a) => a.answer).join(' ');
    const manip = detectAiManipulation(combinedAnswersText);

    const sealed = decryptJsonSecret<{
      exactDistinguishingMarks?: string;
      innerContentsOrLockScreen?: string;
      serialOrIdHint?: string;
    }>(params.fallbackSealedAttributes);
    const fallbackExpected = `${sealed.exactDistinguishingMarks ?? ''} ${sealed.innerContentsOrLockScreen ?? ''} ${sealed.serialOrIdHint ?? ''}`.trim();

    const validation = evaluateVerificationAnswers({
      answers: params.answers.map((a) => ({
        question: a.question,
        answer: a.answer,
        expectedHintPrivate: a.encryptedExpectedHint ? decryptSecret(a.encryptedExpectedHint) : fallbackExpected,
      })),
      attemptNumber: params.attemptNumber,
      userFraudStrikes: params.userFraudStrikes,
    });

    const recommendedNextStatus =
      manip.detected || validation.outcome === 'ALL_INCORRECT' ? 'VERIFICATION_FAILED' : 'UNDER_REVIEW';

    // Always recommend human Admin review for high-value, contested, uncertain, or suspicious cases
    const recommendAdminReview =
      manip.detected ||
      validation.shouldEscalateToAdmin ||
      params.isHighValueOrSensitive ||
      params.isContested ||
      validation.outcome === 'ALL_CORRECT'; // AI never auto-approves ownership!

    const summary = manip.detected
      ? `Blocked suspicious answer manipulation (${manip.reasons.join('; ')}).`
      : validation.outcome === 'ALL_CORRECT'
      ? `All ${validation.totalQuestions} answers aligned with encrypted clues. Human Admin sign-off required.`
      : validation.outcome === 'PARTIAL_UNCERTAIN'
      ? `Uncertain (${validation.correctCount}/${validation.totalQuestions} matched) — recommended for manual Admin review.`
      : `Failed verification (0/${validation.totalQuestions}); cooldown & fraud escalation triggered.`;

    return {
      agent: 'VERIFICATION_AGENT',
      validation,
      manipulationDetected: manip.detected,
      manipulationReasons: manip.reasons,
      recommendAdminReview,
      recommendedNextStatus,
      summary,
    };
  },
};
