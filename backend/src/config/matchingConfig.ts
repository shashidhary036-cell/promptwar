/**
 * CONFIGURABLE MATCHING WEIGHTS & PRIORITY THRESHOLDS
 *
 * Starting weights (tunable via environment variables or Admin Config API and validated via test fixtures):
 *  - Image similarity: 30%
 *  - Description similarity: 25%
 *  - Category & physical attributes (colour/material/brand): 20%
 *  - Location proximity: 15%
 *  - Time proximity: 10%
 */

export interface MatchingWeights {
  image: number;
  description: number;
  categoryAttributes: number;
  location: number;
  time: number;
}

export interface MatchingThresholds {
  highPriorityMin: number; // Default 80 (80–100: High-priority potential match)
  possibleMatchMin: number; // Default 60 (60–79: Possible match)
  minimumRecordScore: number; // Default 38 (Below 60: Low-priority candidate; <38 suppressed as noise)
}

export interface MatchingConfig {
  weights: MatchingWeights;
  thresholds: MatchingThresholds;
  allowClaimOnLowPriority: boolean;
}

let activeConfig: MatchingConfig = {
  weights: {
    image: Number(process.env.MATCH_WEIGHT_IMAGE ?? 0.3),
    description: Number(process.env.MATCH_WEIGHT_DESC ?? 0.25),
    categoryAttributes: Number(process.env.MATCH_WEIGHT_CAT_ATTR ?? 0.2),
    location: Number(process.env.MATCH_WEIGHT_LOCATION ?? 0.15),
    time: Number(process.env.MATCH_WEIGHT_TIME ?? 0.1),
  },
  thresholds: {
    highPriorityMin: Number(process.env.MATCH_THRESHOLD_HIGH ?? 80),
    possibleMatchMin: Number(process.env.MATCH_THRESHOLD_POSSIBLE ?? 60),
    minimumRecordScore: Number(process.env.MATCH_THRESHOLD_MIN ?? 38),
  },
  allowClaimOnLowPriority: false,
};

export function getMatchingConfig(): MatchingConfig {
  return structuredClone(activeConfig);
}

export function updateMatchingConfig(patch: {
  weights?: Partial<MatchingWeights>;
  thresholds?: Partial<MatchingThresholds>;
}): MatchingConfig {
  const nextWeights: MatchingWeights = {
    ...activeConfig.weights,
    ...(patch.weights ?? {}),
  };
  const sum =
    nextWeights.image +
    nextWeights.description +
    nextWeights.categoryAttributes +
    nextWeights.location +
    nextWeights.time;
  if (sum <= 0) {
    throw new Error('Matching weights must sum to a positive value.');
  }
  // Normalize weights to sum cleanly to 1.0
  const normalized: MatchingWeights = {
    image: Number((nextWeights.image / sum).toFixed(4)),
    description: Number((nextWeights.description / sum).toFixed(4)),
    categoryAttributes: Number((nextWeights.categoryAttributes / sum).toFixed(4)),
    location: Number((nextWeights.location / sum).toFixed(4)),
    time: Number((nextWeights.time / sum).toFixed(4)),
  };

  const nextThresholds: MatchingThresholds = {
    ...activeConfig.thresholds,
    ...(patch.thresholds ?? {}),
  };
  if (nextThresholds.highPriorityMin <= nextThresholds.possibleMatchMin) {
    throw new Error('highPriorityMin must be strictly greater than possibleMatchMin.');
  }
  if (nextThresholds.possibleMatchMin <= nextThresholds.minimumRecordScore) {
    throw new Error('possibleMatchMin must be strictly greater than minimumRecordScore.');
  }

  activeConfig = {
    ...activeConfig,
    weights: normalized,
    thresholds: nextThresholds,
  };
  return getMatchingConfig();
}

export type MatchPriorityTier = 'HIGH_PRIORITY' | 'POSSIBLE_MATCH' | 'LOW_PRIORITY';

export function classifyMatchScore(score: number, cfg: MatchingConfig = activeConfig): MatchPriorityTier {
  if (score >= cfg.thresholds.highPriorityMin) return 'HIGH_PRIORITY';
  if (score >= cfg.thresholds.possibleMatchMin) return 'POSSIBLE_MATCH';
  return 'LOW_PRIORITY';
}

export const ADVISORY_DISCLAIMER =
  'AI matching is strictly a recommendation system. It never automatically declares ownership — blind proof verification, human review, and physical ID check are mandatory.';
