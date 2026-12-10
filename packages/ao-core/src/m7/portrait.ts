import { M7KernelError } from './errors.js';
import { M7_RULES } from './rules.js';
import type { M7PortraitNumericVector } from './types.js';
import { normalizeNumericVector } from './validation.js';

const SCORE_DIMENSIONS = new Set(['s_p3_score', 's_s1_score', 's_fric_score']);

function normalizedValues(vector: M7PortraitNumericVector): readonly number[] {
  return M7_RULES.portraitDimensions.map((key) => {
    const value = vector[key];
    return SCORE_DIMENSIONS.has(key) ? value / 100 : value;
  });
}

export function computePortraitMatchScore(
  product: M7PortraitNumericVector,
  entity: M7PortraitNumericVector,
): number {
  const validProduct = normalizeNumericVector(
    product,
    'product',
    'M7_EXTERNAL_RESPONSE_INVALID',
    false,
  );
  const validEntity = normalizeNumericVector(entity, 'entity', 'M7_INPUT_INVALID', false);
  const predicted = normalizedValues(validProduct);
  const candidate = normalizedValues(validEntity);
  if (predicted.every((value) => value === 0)) {
    throw new M7KernelError('M7_EXTERNAL_RESPONSE_INVALID', '预测画像 7 维不得全为 0');
  }
  if (candidate.every((value) => value === 0)) {
    throw new M7KernelError('M7_INPUT_INVALID', '候选实体画像 7 维不得全为 0');
  }
  let dot = 0;
  let productNorm = 0;
  let entityNorm = 0;
  for (let index = 0; index < M7_RULES.portraitDimensions.length; index += 1) {
    const key = M7_RULES.portraitDimensions[index]!;
    const weight = M7_RULES.portraitWeights[key];
    const left = predicted[index]!;
    const right = candidate[index]!;
    dot += weight * left * right;
    productNorm += weight * left * left;
    entityNorm += weight * right * right;
  }
  return Math.round(100 * dot / (Math.sqrt(productNorm) * Math.sqrt(entityNorm)));
}
