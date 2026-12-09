import type { M3Quadrant } from './types.js';

const RECOMMENDED_ACTIONS: Readonly<Record<M3Quadrant, string>> = Object.freeze({
  Q1: '信号型：守住正价与常规会员价，推 L2 连带搭配；齐码率 < 60% 亮断码预警；B 精简前置缩短下单链路；按 S3 活跃时段与脉冲月放量挂车；严禁盲目打折',
  Q2: '引导型：重兵投入 E（货架 E 前置，直播 B→E）；E1 未达标先推破冰权益包走 E0，达标后配 S1 券且新品守 7.0 折红线；切忌无 E 无券只投曝光',
  Q3: '火花型：换货或升维（切 L1 高阶 / L3 先锋款）；重写 A→B，点燃场景与审美情绪价值；新品优先购与 VIP 体验权益；严禁发 10 元小券硬推老款',
  Q4: '策略熔断：从常规货盘池剔除，仅经软拦截审批后特批流转；默认不生成定制 FABE；暂停付费曝光与发券；严禁迷信加频强推',
});

export const M3_RULES = Object.freeze({
  quadrantCutoffs: Object.freeze({ m: 60, a: 60 }),
  sizeCompletenessMin: 0.6,
  q4MinReasonChars: 10,
  discountComparisonTolerance: 1e-9,
  priceCap: Object.freeze({ base: 400, perP3Point: 12 }),
  aWeights: Object.freeze({ priceFit: 0.6, friction: 0.4 }),
  e1FrictionReduction: 0.3,
  sizePenalty: Object.freeze({ base: 0.8, rateWeight: 0.2 }),
  recommendedAction: RECOMMENDED_ACTIONS,
});
