export const M1_RULES = Object.freeze({
  EPS: 1e-9,
  platforms: Object.freeze(['tmall', 'douyin', 'jd'] as const),
  dimensions: Object.freeze(['age', 'sex', 'ios', 'province'] as const),
  age: Object.freeze({ green_max_pp: 6, yellow_max_pp: 12 }),
  sex: Object.freeze({
    douyin_jd: Object.freeze({ green_max_pp: 8, yellow_max_pp: 15 }),
    tmall_douyin: Object.freeze({ green_max_pp: 15, yellow_max_pp: 20 }),
  }),
  ios: Object.freeze({ green_max_pp: 7, yellow_max_pp: 12 }),
  province: Object.freeze({ green_max_pp: 12 }),
  drawers: Object.freeze(['P1', 'P2', 'P3', 'L1', 'L2', 'L3', 'S1', 'S2', 'S3'] as const),
  p3: Object.freeze({
    platformWeights: Object.freeze({ jd: 0.4, tmall: 0.35, douyin: 0.25 }),
    highNetWorthMin: 70,
    midTierMin: 45,
    jdHouseTgiBonusMin: 150,
    jdPlusTgiBonusMin: 200,
  }),
  s1: Object.freeze({
    platformWeights: Object.freeze({ jd: 0.6, tmall: 0.4 }),
  }),
  genes: Object.freeze({
    minTgi: 120,
    minRatio: 0.01,
    tmallSharedConfidence: 0.8,
    sourceWeights: Object.freeze({
      P1: Object.freeze({ tmall: 0.7, douyin: 0.7, jd: 0.7 }),
      P2: Object.freeze({ tmall: 0.7, jd: 0.7, douyin: 0.3 }),
      P3: Object.freeze({ jd: 0.7, tmall: 0.7, douyin: 0.3 }),
      L1: Object.freeze({ tmall: 1, douyin: 0.3 }),
      L2: Object.freeze({ tmall: 0.7, douyin: 0.7, jd: 0.3 }),
      L3: Object.freeze({ douyin: 0.7, jd: 0.7, tmall: 0.7 }),
      S1: Object.freeze({ jd: 0.7, tmall: 0.3 }),
      S2: Object.freeze({ jd: 0.7, douyin: 0.7 }),
      S3: Object.freeze({ jd: 0.7, douyin: 0.7 }),
    }),
  }),
});
