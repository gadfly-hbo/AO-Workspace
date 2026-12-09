import type { M2ProductCard } from '../m2/index.js';
import { M3_RULES } from './rules.js';
import type {
  M3ABreakdown,
  M3CrossPlatformScores,
  M3FMatch,
  M3MBreakdown,
  M3Motivation,
  M3Quadrant,
  M3ScoreCalculation,
} from './types.js';

export function clampM3Score(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function resolveMapQuadrant(mScore: number, aScore: number): M3Quadrant {
  const mHigh = mScore >= M3_RULES.quadrantCutoffs.m;
  const aHigh = aScore >= M3_RULES.quadrantCutoffs.a;
  if (mHigh && aHigh) return 'Q1';
  if (mHigh) return 'Q2';
  if (aHigh) return 'Q3';
  return 'Q4';
}

export function calculateM3Scores(
  product: M2ProductCard,
  motivation: M3Motivation,
  audienceScores: M3CrossPlatformScores,
  e1Ready: boolean,
): M3ScoreCalculation {
  const preLaunch = product.lifecycle_stage === 'pre_launch';
  const fMatch: M3FMatch = Object.freeze({
    L1: motivation.f_match.L1,
    L2: motivation.f_match.L2,
    L3: motivation.f_match.L3,
    P2: motivation.f_match.P2,
  });
  const fMatchScore = (fMatch.L1 + fMatch.L2 + fMatch.L3 + fMatch.P2) / 4;
  const motivationComponents = [fMatchScore];
  if (!preLaunch) {
    if (motivation.selling_point_match !== undefined) {
      motivationComponents.push(motivation.selling_point_match);
    }
    if (e1Ready && motivation.e1_positive_match !== undefined) {
      motivationComponents.push(motivation.e1_positive_match);
    }
  }
  const mRaw =
    motivationComponents.reduce((sum, component) => sum + component, 0) /
    motivationComponents.length;

  const priceCap =
    M3_RULES.priceCap.base + M3_RULES.priceCap.perP3Point * audienceScores.s_p3;
  const priceFit = 100 * Math.min(1, priceCap / product.tag_price);
  const frictionReduction = e1Ready ? M3_RULES.e1FrictionReduction : 0;
  const adjustedFriction = audienceScores.s_s2_friction * (1 - frictionReduction);
  const aRaw =
    M3_RULES.aWeights.priceFit * priceFit +
    M3_RULES.aWeights.friction * (100 - adjustedFriction);
  const size = product.ops_snapshot.size_completeness_rate;
  const sizePenaltyFactor =
    preLaunch || size === null || size >= M3_RULES.sizeCompletenessMin
      ? 1
      : M3_RULES.sizePenalty.base +
        M3_RULES.sizePenalty.rateWeight * (size / M3_RULES.sizeCompletenessMin);

  const mScore = clampM3Score(mRaw);
  const aScore = clampM3Score(aRaw * sizePenaltyFactor);
  const mBreakdown: M3MBreakdown = Object.freeze({
    f_match: fMatch,
    f_match_score: fMatchScore,
    selling_point_match: preLaunch ? null : (motivation.selling_point_match ?? null),
    e1_positive_match:
      preLaunch || !e1Ready ? null : (motivation.e1_positive_match ?? null),
  });
  const aBreakdown: M3ABreakdown = Object.freeze({
    s_p3: audienceScores.s_p3,
    tag_price: product.tag_price,
    price_cap: priceCap,
    price_fit: priceFit,
    s_fric: audienceScores.s_s2_friction,
    e1_ready: e1Ready,
    e1_friction_reduction: frictionReduction,
    s_fric_adjusted: adjustedFriction,
    size_completeness_rate: size,
    size_penalty_factor: sizePenaltyFactor,
  });

  return Object.freeze({
    m_score: mScore,
    a_score: aScore,
    quadrant: resolveMapQuadrant(mScore, aScore),
    feature_scope_used: preLaunch ? 'pre_launch_f_only' : 'post_launch_full',
    size_warning:
      !preLaunch && size !== null && size < M3_RULES.sizeCompletenessMin,
    m_breakdown: mBreakdown,
    a_breakdown: aBreakdown,
  });
}
