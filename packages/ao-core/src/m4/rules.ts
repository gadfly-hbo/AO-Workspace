import type { M4Scene, M4SceneBenchmark } from './types.js';

const normalBenchmark: M4SceneBenchmark = Object.freeze({
  Q1: 0.5,
  Q2: 0.3,
  Q3: 0.2,
  Q4_max: 0.05,
});
const promoBenchmark: M4SceneBenchmark = Object.freeze({
  Q1: 0.4,
  Q2: 0.45,
  Q3: 0.15,
  Q4_max: 0.05,
});

export const M4_RULES = Object.freeze({
  q4RatioMax: 0.05,
  zeroReviewRatioMax: 0.25,
  sizeCompletenessMin: 0.6,
  e1ReadyReviewCount: 30,
  comparisonTolerance: 1e-9,
  maxTargetSlots: 200,
  sceneBenchmarks: Object.freeze({
    store_normal: normalBenchmark,
    store_promo: promoBenchmark,
    live_normal: normalBenchmark,
    live_promo: promoBenchmark,
  } satisfies Readonly<Record<M4Scene, M4SceneBenchmark>>),
  priceBandUpperBounds: Object.freeze([400, 700, 1000] as const),
});
