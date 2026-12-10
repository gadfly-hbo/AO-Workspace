import { M7_RULES } from './rules.js';
import type { M7DeviationMetrics, M7PortraitVector } from './types.js';
import { normalizePortraitVector } from './validation.js';

export function roundToScale(value: number): number {
  return Math.round(value * M7_RULES.deviation.roundScale) / M7_RULES.deviation.roundScale;
}

export function computeDeviationMetrics(
  pred: M7PortraitVector,
  obs: M7PortraitVector,
): M7DeviationMetrics {
  const predicted = normalizePortraitVector(pred, 'pred', 'M7_INPUT_INVALID');
  const observed = normalizePortraitVector(obs, 'obs', 'M7_INPUT_INVALID');
  const differences = M7_RULES.portraitDimensions.map((key) => Math.abs(predicted[key] - observed[key]));
  const topK = M7_RULES.deviation.topK;
  const predictedTop = new Set(predicted.top_l_genes.slice(0, topK));
  const hits = observed.top_l_genes.slice(0, topK).filter((gene) => predictedTop.has(gene)).length;
  return Object.freeze({
    dimension_mae: Object.freeze({
      age_le30: roundToScale(differences[0]!),
      age_31_40: roundToScale(differences[1]!),
      age_ge41: roundToScale(differences[2]!),
      female_ratio: roundToScale(differences[3]!),
      s_p3_score: roundToScale(differences[4]!),
      s_s1_score: roundToScale(differences[5]!),
      s_fric_score: roundToScale(differences[6]!),
    }),
    mae_dim: roundToScale(differences.reduce((sum, difference) => sum + difference, 0) / differences.length),
    topk_overlap: hits / topK,
  });
}
