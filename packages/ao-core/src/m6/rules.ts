export const M6_RULES = Object.freeze({
  clustering: Object.freeze({ minDays: 14, minReviews: 20 }),
  anomalySellThroughCutoffs: Object.freeze({ highScoreLowSale: 0.35, lowScoreHit: 0.7 }),
  scope: 'product_global_only',
  templates: Object.freeze({
    clusteringGate: '商品 {product_id} 上架 {days} 天、有效评价 {reviews} 条，未满足「上架 ≥ {minDays} 天且有效评价 ≥ {minReviews} 条」的聚类门槛（还差 {gap_days} 天 / {gap_reviews} 条），暂不输出评价聚类。',
    sizeWarningToM5: '尺码/版型排雷：买家集中反馈{terms}；终端退疵率 {defect_return_rate}%。',
    planningRedesignNote: '企划改版反馈：款 {product_id} 终端退疵率 {defect_return_rate}%，负向高频词{terms}。',
    weightCalibrationNotes: Object.freeze({
      high_score_low_sale: 'MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {sell_through_rate}% 低于高分低销线 {low_sale_cutoff}%，建议复核 M 分权重与定价折扣（平均折扣 {avg_discount} 折）。',
      low_score_hit: 'MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {sell_through_rate}% 达到低分爆卖线 {hit_cutoff}%，建议复核 M 分是否低估。',
    }),
  }),
} as const);
