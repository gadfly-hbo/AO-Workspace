/**
 * 合成夹具与派生规则。
 * 数据逐项移植自冻结 Demo docs/demo/ao-workbench-v2-dual-mode-demo.html（v2.3）
 * 的 1561–2566 行数据段（ENTITIES / SKUS / AO_RULES / CHANNELS / DKA_CROWD_DRAFTS），
 * 仅合成数据，不含任何真实业务数据。
 *
 * 断言来源：openspec/changes/ao-workbench-classic-m1-m7/spec.md §2–§3。
 */
import type { Quadrant } from '@/types';

export type EntityGrade = 'full' | 'degraded' | 'proxy' | 'unsupported';

export type MetricKey = 'P3' | 'S1' | 'S2';

export interface EntityScores {
  readonly P3: number | null;
  readonly S1: number | null;
  readonly S2: number | null;
  readonly L1: number | null;
  readonly L3: number | null;
  /** 单平台参考分：仅在 proxy 档出现，不参与跨平台融合。 */
  readonly proxyJdRef?: {
    readonly P3: number;
    readonly S1: number;
    readonly S2: number;
  };
}

export interface EntityCheck {
  readonly dim: string;
  readonly weight: string;
  readonly detail: string;
  readonly status: '通过' | '部分偏差' | '仅单平台' | '超限';
  readonly tone: 'ok' | 'neutral' | 'err';
}

export interface EntityFixture {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly typeLabel: string;
  readonly grade: EntityGrade;
  /** 四个价格带上的客群消费承接度（0–100）：M4 价格带 × 客群消费力对照。 */
  readonly priceAffinity: Readonly<Record<string, number>>;
  readonly gradeLabel: string;
  readonly plainGrade: string;
  readonly plainConfidence: string;
  readonly plainSample: string;
  readonly plainSummary: { readonly main: string; readonly seed: string };
  readonly plainDrawers: {
    readonly 人群特征: readonly string[];
    readonly 风格偏好: readonly string[];
    readonly 购买习惯: readonly string[];
  };
  readonly scores: { readonly main: EntityScores; readonly seed: EntityScores };
  readonly checks: readonly EntityCheck[];
  /** 专业口径（退居折叠区，不在首屏出现）。 */
  readonly plsCode: string;
  readonly drawers: {
    readonly P: readonly string[];
    readonly L: readonly string[];
    readonly S: readonly string[];
  };
  readonly seedNote: string;
  readonly degradeReason: string | null;
  /** 可真实执行的合成 Host 对象；null 表示未接入 Host。 */
  readonly mcpEntityId: string | null;
}

export interface ClassicDraftPayloadFixture {
  readonly physical_inference: string;
  readonly continuation_proof: string | null;
  readonly live_demo_checklist: readonly string[];
}

export interface SkuEntityMap {
  readonly M: number;
  readonly A: number;
  readonly quad: Quadrant;
  readonly note: string;
}

export interface SkuHostBinding {
  readonly m2ProductId: string | null;
  readonly m3ProductId: string | null;
  readonly m5ProductId: string | null;
  readonly m6ProductId: string | null;
  readonly m7AuditProductId: string | null;
  /** 路径 A 的合成预上市商品（Host 预测输入束）；null 表示该款无预测对象。 */
  readonly m7PredictProductId: string | null;
}

export interface DualTrackFixture {
  readonly predDate: string;
  readonly obsDate: string;
  readonly jsDivergence: string;
  readonly topTagDrifts: readonly {
    readonly dim: string;
    readonly pred: string;
    readonly obs: string;
    readonly delta: string;
    readonly note: string;
  }[];
  readonly predProfileTags: readonly string[];
  readonly obsProfileTags: readonly string[];
}

/** M7 路径 A 的外部预测画像样例（合成，非真实推理结果）。 */
export interface PredChannelScoreFixture {
  readonly entityId: string;
  readonly score: number;
  readonly recQty: number;
  readonly priority: string;
  readonly reason: string;
}

export interface PredProfileFixture {
  readonly plsSummary: string;
  readonly topTags: readonly string[];
  readonly channelScores: readonly PredChannelScoreFixture[];
}

/** M7 路径 B 的跨店调拨建议（合成，来自冻结 Demo 数据段）。 */
export interface TransferPlanFixture {
  readonly fromEntityId: string;
  readonly fromStock: number;
  readonly fromMatch: number;
  readonly toEntityId: string;
  readonly toMatch: number;
  readonly suggestQty: number;
  readonly reason: string;
}

export interface SkuFixture {
  readonly id: string;
  readonly name: string;
  readonly seasonBatch: string;
  readonly lifecycle: string;
  readonly isLaunched: boolean;
  readonly daysOnShelf: number;
  readonly tagPrice: number;
  readonly priceBand: string;
  readonly evidenceStage: 'V1_E0' | 'V2_E1';
  readonly stageLabel: string;
  readonly e1Count: number;
  readonly e1Target: number;
  readonly totalReviews: number;
  readonly uv: number;
  readonly sizeRate: number;
  readonly marginRate: number | null;
  readonly sellThrough: number | null;
  readonly avgDiscount: number | null;
  readonly defectRate: number | null;
  readonly isContinuation: boolean;
  readonly continuationRef: string;
  readonly fAttr: string;
  readonly aClaim: string;
  readonly v1SellPoint: string;
  readonly e0DraftDefault: ClassicDraftPayloadFixture | null;
  readonly e1Highlights: readonly { readonly word: string; readonly count: number; readonly note: string }[];
  readonly e1Negatives: readonly { readonly word: string; readonly count: number; readonly action: string }[];
  readonly mapByEntity: Readonly<Record<string, SkuEntityMap>>;
  readonly dualTrack: DualTrackFixture | null;
  /** 路径 A 外部预测模型版本；null 表示该款没有合成预测样例。 */
  readonly predModelId: string | null;
  readonly predProfile: PredProfileFixture | null;
  /** 路径 B 跨店调拨建议；null 表示当前无建议。 */
  readonly transferPlan: TransferPlanFixture | null;
  readonly host: SkuHostBinding;
}

export interface ChannelFixture {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly plainOrder: string;
  readonly focus: string;
}

export interface AoRuleFixture {
  readonly code: string;
  readonly name: string;
  readonly val: string;
  readonly scope: string;
  readonly desc: string;
}

const NO_HOST: SkuHostBinding = {
  m2ProductId: null,
  m3ProductId: null,
  m5ProductId: null,
  m6ProductId: null,
  m7AuditProductId: null,
  m7PredictProductId: null,
};

export const ENTITIES: readonly EntityFixture[] = [
  {
    id: 'SH-KM01',
    name: '森马昆明南屏街一店',
    shortName: '昆明南屏街',
    typeLabel: '线下门店',
    grade: 'full',
    priceAffinity: { '¥0-399': 72, '¥400-699': 88, '¥700-999': 76, '¥1000+': 38 },
    gradeLabel: 'full · 全量融合',
    plainGrade: '数据可信',
    plainConfidence: '数据可信 · 94%',
    plainSample: '31,000 人',
    plainSummary: {
      main: '以 24–35 岁昆明备婚及宝妈女性为主，偏好显瘦百搭、好打理的国货羽绒，爱领 7–9 折店铺券，下单前高度看重买家真实好评。',
      seed: '优先触达爱买新品、下单更果断的门店复购老客（下单犹豫度从 64 降至 32），适合作为新品首批破冰与口碑积累人群。',
    },
    plainDrawers: {
      人群特征: [
        '24–35 岁昆明本地女性主导（省会二三线）',
        '多处于备婚、新婚及孕产育儿阶段',
        '主力客单预算 ¥450–¥799，复购频次高',
      ],
      风格偏好: [
        '看重显瘦版型与日常好打理',
        '常连带购买美妆护肤、居家日用与孕婴服饰',
        '国货品牌信赖度高，对新品接受度强',
      ],
      购买习惯: [
        '习惯先领 7–9 折店铺优惠券再下单',
        '超半数买家下单前必看带图好评与直播实测',
        '10–12 月冬装换季需求旺，晚间 17–21 点活跃',
      ],
    },
    scores: {
      main: { P3: 58, S1: 68, S2: 64, L1: 76, L3: 82 },
      seed: { P3: 61, S1: 56, S2: 32, L1: 79, L3: 91 },
    },
    checks: [
      {
        dim: '年龄段分布差异 (≤30/31-40/41+)',
        weight: '40%',
        detail: '猫 49.9% / 抖 45.4% / 京 48.3% → 极差 4.5 pp (≤6 pp)',
        status: '通过',
        tone: 'ok',
      },
      {
        dim: '女性占比差异 (容差 15pp)',
        weight: '30%',
        detail: '抖 60.1% / 京 66.7% / 猫 74.7% → 抖-京 6.6 pp / 猫-抖 14.6 pp',
        status: '通过',
        tone: 'ok',
      },
      {
        dim: '苹果手机占比差异',
        weight: '20%',
        detail: '抖 24.1% / 京 27.9% → 极差 3.8 pp (≤7 pp)',
        status: '通过',
        tone: 'ok',
      },
      {
        dim: '核心所在省份一致',
        weight: '10%',
        detail: '云南省一致（抖 80.1% / 京 87.7%，差值 7.6 pp ≤12 pp）',
        status: '通过',
        tone: 'ok',
      },
    ],
    plsCode: 'P[备婚孕产·中腰] × L[潮流实用·国货新品] × S[7-9折用券·抖音直播]',
    drawers: {
      P: [
        'P1: 24-35岁昆明女性主导，省会二三线重算',
        'P2: 备婚/新婚/孕产跃迁期（抖音孕产 TGI 404–793）',
        'P3: 中腰部高频消费 (58分)，客单耐受 ¥450–¥799',
      ],
      L: [
        'L1: 潮流颜值 + 实用通勤双核 (显瘦/易打理)',
        'L2: 美妆护肤 + 居家日用 + 孕婴服饰跨类目',
        'L3: 高性价比国货心智 (森马 TGI 887 / 新品高敏 TGI 224)',
      ],
      S: [
        'S1: 7-9折店铺券敏 (68分 · 热衷用券 TGI 194)',
        'S2: 评价高度敏感 52.1% (64分) · 千川直播 TGI 226',
        'S3: 安卓主流 · 10-12月冬装换季 & 晚间 17–21 时脉冲',
      ],
    },
    seedNote: '破冰种子水位：筛选 L3 新品高偏好 (TGI≥150) + S2 冲动低敏群 + 门店复购老客，摩擦分 S2 从 64 降至 32。',
    degradeReason: null,
    mcpEntityId: 'SHOP-SYN-KM-01',
  },
  {
    id: 'CA-DY01',
    name: '森马抖音官方旗舰直播间',
    shortName: '抖音直播间',
    typeLabel: '抖音账号',
    grade: 'full',
    priceAffinity: { '¥0-399': 68, '¥400-699': 90, '¥700-999': 84, '¥1000+': 52 },
    gradeLabel: 'full · 全量融合',
    plainGrade: '数据可信',
    plainConfidence: '数据可信 · 96%',
    plainSample: '128,400 人',
    plainSummary: {
      main: '22–34 岁新一线与二线年轻通勤客群，偏好轻潮实穿款式，看重主播现场实测，晚间 19–23 点领限时券下单转化快。',
      seed: '优先触达直播间铁粉与新品预约老客（下单犹豫度从 48 降至 29），尝鲜意愿极强，适合新品首发冲量与快速带起热度。',
    },
    plainDrawers: {
      人群特征: ['22–34 岁新一线与二线年轻客群', '以职场通勤族和年轻小家庭为主', '主力客单预算 ¥599–¥899，品质消费意愿稳'],
      风格偏好: ['偏好极简轻潮与防风防泼水实穿款', '常在直播间一站式搭配运动休闲单品', '全站新品尝鲜意愿非常强'],
      购买习惯: ['受直播间限时礼券与直降活动驱动明显', '下单较爽快，主播现场实测即可快速打消顾虑', '晚间 19–23 点为直播转化高峰时段'],
    },
    scores: {
      main: { P3: 66, S1: 62, S2: 48, L1: 81, L3: 85 },
      seed: { P3: 68, S1: 58, S2: 29, L1: 83, L3: 93 },
    },
    checks: [
      { dim: '年龄段分布差异', weight: '40%', detail: '猫 54.2% / 抖 51.8% / 京 55.7% → 极差 3.9 pp (≤6 pp)', status: '通过', tone: 'ok' },
      { dim: '女性占比差异', weight: '30%', detail: '抖 62.4% / 京 67.6% / 猫 74.2% → 抖-京 5.2 pp / 猫-抖 11.8 pp', status: '通过', tone: 'ok' },
      { dim: '苹果手机占比差异', weight: '20%', detail: '抖 33.4% / 京 37.8% → 极差 4.4 pp (≤7 pp)', status: '通过', tone: 'ok' },
      { dim: '核心所在省份一致', weight: '10%', detail: '浙江省一致（抖 18.2% / 京 24.3%，差值 6.1 pp）', status: '通过', tone: 'ok' },
    ],
    plsCode: 'P[年轻通勤·中坚] × L[轻潮机能·直播冲动] × S[限时券直降·千川直播]',
    drawers: {
      P: ['P1: 22-34岁新一线/二线城市年轻客群', 'P2: 年轻职场通勤 + 初阶小家庭', 'P3: 中坚品质消费 (66分)，接受 ¥599–¥899 主力羽绒'],
      L: ['L1: 极简轻潮 + 三防实穿场景偏好', 'L2: 直播间快反穿搭 + 运动休闲连带', 'L3: 全站新品尝鲜意愿强 (TGI 241)'],
      S: ['S1: 限时直播间礼券直降驱动 (62分)', 'S2: 冲动下单偏高，现场实测可快速消解疑虑 (48分)', 'S3: 晚间 19–23 时高并发直播转化场域'],
    },
    seedNote: '破冰种子水位：直播间铁粉团 + 新品预约人群，S2 摩擦降至 29。',
    degradeReason: null,
    mcpEntityId: 'ACC-SYN-DY-003',
  },
  {
    id: 'SH-GZ02',
    name: '森马广州北京路旗舰店',
    shortName: '广州北京路',
    typeLabel: '线下门店',
    grade: 'degraded',
    priceAffinity: { '¥0-399': 44, '¥400-699': 74, '¥700-999': 91, '¥1000+': 78 },
    gradeLabel: 'degraded · 降权',
    plainGrade: '部分缺失',
    plainConfidence: '部分缺失 · 72%',
    plainSample: '24,600 人',
    plainSummary: {
      main: '一线广深都市白领为主，消费力较强，偏好极简廓形与羊毛质感面料，正价接受度高、对低价满减不敏感，看重门店试穿体验（当前缺少抖音侧数据，以猫京为主）。',
      seed: '优先触达门店高价值储值老客（下单犹豫度从 55 降至 34），下单更果断且重品质，适合高客单新款首发试穿与导购 1 对 1 邀约。',
    },
    plainDrawers: {
      人群特征: ['一线广深常驻白领，苹果手机占比高', '都市精致通勤与品质生活阶段', '主力客单预算 ¥699–¥1,199，消费力偏高'],
      风格偏好: ['偏爱极简廓形、通勤质感与羊毛呢/轻暖面料', '兼顾商务休闲与周末轻户外穿搭', '更看重品牌调性与剪裁细节，不追低价'],
      购买习惯: ['正价接受度高，对低价清仓式满减不敏感', '选购较理性，重点查看面料成分与上身版型', '习惯周末到店试穿，接受企微导购 1 对 1 服务'],
    },
    scores: {
      main: { P3: 72, S1: 46, S2: 55, L1: 84, L3: 74 },
      seed: { P3: 74, S1: 40, S2: 34, L1: 86, L3: 82 },
    },
    checks: [
      { dim: '年龄段分布差异', weight: '40%', detail: '猫 38.1% / 抖缺口替代 / 京 47.5% → 极差 9.4 pp (6–12 pp)', status: '部分偏差', tone: 'neutral' },
      { dim: '女性占比差异', weight: '30%', detail: '猫 76.0% / 京 64.8% → 差值 11.2 pp（共有维权重下调）', status: '部分偏差', tone: 'neutral' },
      { dim: '苹果手机占比差异', weight: '20%', detail: '近样本 44.2% vs 52.7% → 极差 8.5 pp (7–12 pp)', status: '部分偏差', tone: 'neutral' },
      { dim: '核心所在省份一致', weight: '10%', detail: '广东省一致（差值 9.8 pp ≤12 pp）', status: '通过', tone: 'ok' },
    ],
    plsCode: 'P[一线都市白领·中高] × L[极简都市·品质通勤] × S[会员满减·货架+私域]',
    drawers: {
      P: ['P1: 一线广深都市常驻人口，高 iOS 占比', 'P2: 都市白领与精致生活阶段', 'P3: 高净值倾向 (72分)，接受 ¥699–¥1,199 品质单品'],
      L: ['L1: 极简廓形、通勤质感与羊毛呢/轻暖面料偏好', 'L2: 商务休闲 + 都市周末轻户外', 'L3: 品牌调性与剪裁质感敏感，折扣不敏感'],
      S: ['S1: 正价接受度高 (46分)，忌低价满减', 'S2: 中等理性 (55分)，看重面料成分与实穿版型', 'S3: 门店周末试穿 + 企微导购 1v1 触达'],
    },
    seedNote: '破冰种子水位：门店 VIP 储值老客，S2 降至 34。抖音触点维缺失已降权（×0.5）。',
    degradeReason: '缺少抖音侧样本，已自动下调共有维度权重（×0.5），当前画像主要由天猫与京东数据支撑。',
    mcpEntityId: 'SHOP-SYN-GZ-04',
  },
  {
    id: 'SH-HD09',
    name: '森马华东奥莱特卖店',
    shortName: '华东奥莱',
    typeLabel: '线下门店',
    grade: 'proxy',
    priceAffinity: { '¥0-399': 92, '¥400-699': 61, '¥700-999': 28, '¥1000+': 12 },
    gradeLabel: 'proxy · 仅京东单平台',
    plainGrade: '单平台参考',
    plainConfidence: '单平台参考 · 48%',
    plainSample: '11,200 人 · 仅单平台',
    plainSummary: {
      main: '华东三四线家庭实用客群，高度关注价格与折扣，偏好基础款卫衣与清仓特卖（当前仅有京东单平台样本，暂不出具跨平台综合分）。',
      seed: '当前仅京东单平台参考，优先触达奥莱高频复购捡漏客群，更适合尾货清仓与基础刚需款快速消化。',
    },
    plainDrawers: {
      人群特征: ['华东奥莱周边三四线家庭采买客群', '以家庭日常刚需采购为主', '价格敏感，主力承接 ¥399 以下平价款'],
      风格偏好: ['缺少天猫审美偏好数据，目前以基础休闲款为主', '常购居家日用与高频基础卫衣', '对正价新品关注度低，偏重性价比'],
      购买习惯: ['对大额满减、奥莱清仓折扣高度敏感', '遇到低价好物容易果断捡漏下单', '主要在线下奥莱大促档期集中消费'],
    },
    scores: {
      main: { P3: null, S1: null, S2: null, L1: 48, L3: 39, proxyJdRef: { P3: 38, S1: 86, S2: 41 } },
      seed: { P3: null, S1: null, S2: null, L1: 50, L3: 42, proxyJdRef: { P3: 40, S1: 84, S2: 35 } },
    },
    checks: [
      { dim: '年龄段分布差异', weight: '40%', detail: '仅京东单平台（≤30岁 34.2%），缺少天猫与抖音交叉核验', status: '仅单平台', tone: 'neutral' },
      { dim: '女性占比差异', weight: '30%', detail: '仅京东（女 51.0%），无法做跨平台比对', status: '仅单平台', tone: 'neutral' },
      { dim: '苹果手机占比差异', weight: '20%', detail: '仅京东（Apple 14.2%）', status: '仅单平台', tone: 'neutral' },
      { dim: '核心所在省份一致', weight: '10%', detail: '仅京东（江苏省 42.1%），无交叉比对', status: '仅单平台', tone: 'neutral' },
    ],
    plsCode: 'P[价格敏感实用·基础(Proxy)] × L[基础刚需] × S[重度满减·货架尾货]',
    drawers: {
      P: ['P1: 华东奥莱辐射三四线家庭消费群（仅京 Proxy）', 'P2: 家庭实用采买角色', 'P3: 跨平台融合总分拒出（仅京单平台参考分 38 · 基础实用）'],
      L: ['L1: 缺失天猫 L1 审美主源，仅见基础休闲类目', 'L2: 居家日用与高频基础卫衣', 'L3: 品牌新品心智弱，高度价格导向'],
      S: ['S1: 重度折扣/奥莱清仓价敏感（仅京参考 86）', 'S2: 冲动捡漏特征明显', 'S3: 线下奥莱大促档期与大额满减'],
    },
    seedNote: '单平台参考说明：因仅京东有样本，暂不输出跨平台融合总分（显示 —），仅作为尾货库存来源门店参与对比。',
    degradeReason: '当前仅有京东单平台样本，暂不出具跨平台综合打分（消费力/优惠敏感度/下单犹豫度显示为 —）。',
    mcpEntityId: null,
  },
  {
    id: 'CA-DY99',
    name: '森马抖音轻户外测试号',
    shortName: '轻户外测试号',
    typeLabel: '抖音账号',
    grade: 'unsupported',
    priceAffinity: { '¥0-399': 0, '¥400-699': 0, '¥700-999': 0, '¥1000+': 0 },
    gradeLabel: 'unsupported · 数据异常',
    plainGrade: '数据异常',
    plainConfidence: '数据异常 · 12%',
    plainSample: '1,850 人 · 数据失真',
    plainSummary: {
      main: '当前账号各平台客群数据严重冲突（可信度仅 12%），疑似存在异常流量干扰，暂无法生成可靠客群画像。',
      seed: '当前账号数据异常，暂无法圈选新品尝鲜客群，请先排查投放渠道与样本来源。',
    },
    plainDrawers: {
      人群特征: ['各平台年龄、性别与省份分布严重冲突，疑似异常流量干扰'],
      风格偏好: ['数据失真状态下暂不展示风格偏好，避免误导选品'],
      购买习惯: ['已暂停直接选品与新品分货流转，排查修复后自动恢复'],
    },
    scores: {
      main: { P3: null, S1: null, S2: null, L1: null, L3: null },
      seed: { P3: null, S1: null, S2: null, L1: null, L3: null },
    },
    checks: [
      { dim: '年龄段分布差异', weight: '40%', detail: '≤30岁 抖 61.2% vs 京 44.4% → 极差 16.8 pp (>12 pp 红线)', status: '超限', tone: 'err' },
      { dim: '女性占比差异', weight: '30%', detail: '抖女 38.0% vs 猫女 74.5% → 性别主导反转 + 极差 23.5 pp', status: '超限', tone: 'err' },
      { dim: '苹果手机占比差异', weight: '20%', detail: '抖 41.0% vs 京 25.9% → 极差 15.1 pp (>12 pp)', status: '超限', tone: 'err' },
      { dim: '核心所在省份一致', weight: '10%', detail: '抖 Top1 四川省 vs 京 Top1 江苏省（核心省不一致）', status: '超限', tone: 'err' },
    ],
    plsCode: '熔断屏蔽 · 禁止生成跨平台 PLS 编码',
    drawers: {
      P: ['数据异常：三平台匹配样本错位，存在异常投流污染'],
      L: ['数据异常：禁止在失真画像上生成卖点建议'],
      S: ['数据异常：已暂停流转至货品匹配评估与新品分货'],
    },
    seedNote: '数据异常：4 项跨平台一致性校验全部超限，暂不支持直接选品。',
    degradeReason: '4 项跨平台一致性校验全部超限（年龄、性别、机型与核心省份均严重冲突），已暂停直接选品。',
    mcpEntityId: null,
  },
];

export const SKUS: readonly SkuFixture[] = [
  {
    id: 'SM26Q4-D01',
    name: '轻暖三防极简短款羽绒服',
    seasonBatch: '2026Q4 · 第一批(10月)',
    lifecycle: '未上市新品',
    isLaunched: false,
    daysOnShelf: 0,
    tagPrice: 699,
    priceBand: '¥400-699',
    evidenceStage: 'V1_E0',
    stageLabel: '上新预估版',
    e1Count: 0,
    e1Target: 30,
    totalReviews: 0,
    uv: 0,
    sizeRate: 100,
    marginRate: null,
    sellThrough: null,
    avgDiscount: null,
    defectRate: null,
    isContinuation: true,
    continuationRef: '2025Q4 爆款版型 KM-D2508 延续升级',
    fAttr: '90% 鸭绒充绒量 145g + 70D 拒水防污防油三防面料 + 短款微落肩H版型',
    aClaim: '对比同价位常规短羽绒：充绒蓬松度提升 12%，表面防泼水抗咖啡渍一擦即净，小个子显高不压身高',
    v1SellPoint: '轻暖三防好打理，短款显腿长通勤百搭',
    e0DraftDefault: {
      physical_inference:
        '基于 product_attr_value 客观字段（90% 鸭绒 145g / 70D 三防科技面料）：按蓬松度物理阻热特性，支撑零下 5℃~10℃ 城市通勤锁温与防泼水。',
      continuation_proof: '延续款自证：对应版单号 2025Q4 KM-D2508 历史复购客群肩宽与衣长满意度高，本季优化领口防风立领高度。',
      live_demo_checklist: [
        '主播现场演示清单：矿泉水泼洒测试滚落效果',
        '电子秤称重对比轻盈体感',
        '158cm/165cm 员工试穿展示版型',
      ],
    },
    e1Highlights: [],
    e1Negatives: [],
    mapByEntity: {
      'SH-KM01': {
        M: 74,
        A: 52,
        quad: 'Q2',
        note: '款式吸引力高（74 分，命中轻暖通勤与显瘦）；因未上市暂无买家好评且当地客群下单偏谨慎，建议搭配上市前实拍背书与 7–9 折券（守 7.0 折底价）。',
      },
      'CA-DY01': { M: 79, A: 66, quad: 'Q1', note: '款式吸引力高（79 分，契合直播轻潮客群），价格带吻合且下单果断，建议优先主推。' },
      'SH-GZ02': { M: 71, A: 68, quad: 'Q1', note: '款式吸引力稳健（71 分），广州白领客群承接 ¥699 无压力，建议优先主推。' },
      'SH-HD09': { M: 52, A: 44, quad: 'Q4', note: '单平台参考：¥699 高于奥莱主力价格带，不建议首发铺货。' },
    },
    dualTrack: null,
    predModelId: 'ext-apparel-pls-pred-v2.4',
    predProfile: {
      plsSummary: '预计核心买家：22–35 岁通勤与备婚女性，偏好极简轻潮、三防好打理款式，习惯直播看实测并领 7.5–8.5 折券下单。',
      topTags: ['22–35 岁女性占比 68%', '偏好极简三防实穿款', '爱买当季新品', '看重直播现场演示'],
      channelScores: [
        { entityId: 'CA-DY01', score: 91, recQty: 320, priority: '首推渠道', reason: '新品三防实测契合直播高转化场景' },
        { entityId: 'SH-KM01', score: 85, recQty: 140, priority: '重点铺货', reason: '昆明女性中腰客群匹配度高，配试穿物料' },
        { entityId: 'SH-GZ02', score: 78, recQty: 95, priority: '常规铺货', reason: '极简版型契合白领，控制华南温区首单深度' },
        { entityId: 'SH-HD09', score: 39, recQty: 0, priority: '不建议首发', reason: '奥莱价格带错配（仅单平台参考）' },
        { entityId: 'CA-DY99', score: 0, recQty: 0, priority: '数据异常', reason: '该账号客群数据异常，暂停分货' },
      ],
    },
    transferPlan: null,
    host: {
      ...NO_HOST,
      m2ProductId: 'PROD-SYN-26Q4-001',
      m5ProductId: 'PROD-SYN-26Q4-001',
      m7PredictProductId: 'PROD-SYN-26Q4-301',
    },
  },
  {
    id: 'SM26Q4-D08',
    name: '重工机能三合一羽绒冲锋衣',
    seasonBatch: '2026Q4 · 第二批(11月)',
    lifecycle: '未上市新品',
    isLaunched: false,
    daysOnShelf: 0,
    tagPrice: 1199,
    priceBand: '¥1000+',
    evidenceStage: 'V1_E0',
    stageLabel: '上新预估版',
    e1Count: 0,
    e1Target: 30,
    totalReviews: 0,
    uv: 0,
    sizeRate: 92,
    marginRate: null,
    sellThrough: null,
    avgDiscount: null,
    defectRate: null,
    isContinuation: false,
    continuationRef: '全新开发版型（无延续款记录）',
    fAttr: '3L 压胶防风防水外壳 + 可拆卸 85% 白鸭绒内胆 + 机能多口袋工装廓形',
    aClaim: '对比常规单层羽绒：一衣三穿覆盖 5℃~-15℃ 温区，全压胶接缝防风防雪',
    v1SellPoint: '户外机能三合一，抗风抗雪一衣三穿',
    e0DraftDefault: {
      physical_inference: '基于客观属性 F（3L压胶外壳+可拆85%白鸭绒内胆）：具备两段式温区适应与接缝防风特征。',
      continuation_proof: '无历史延续款（全新开发），无法使用老客复购自证，必须依赖现场试穿补充。',
      live_demo_checklist: ['可拆卸内胆拆装演示', '风扇吹风测防风性（禁止虚构静水压实验室数值）'],
    },
    e1Highlights: [],
    e1Negatives: [],
    mapByEntity: {
      'SH-KM01': {
        M: 46,
        A: 38,
        quad: 'Q4',
        note: '不建议推：昆明女性客群对 ¥1,199 机能冲锋衣吸引力偏低（46 分）且明显超出主力价格带（顺畅度 38 分）。',
      },
      'CA-DY01': { M: 54, A: 49, quad: 'Q4', note: '不建议推：高客单重工款在常规女装直播间转化低，建议转户外专场。' },
      'SH-GZ02': { M: 64, A: 66, quad: 'Q1', note: '优先主推：广州白领消费力较强，可小批试陈列。' },
      'SH-HD09': { M: 31, A: 22, quad: 'Q4', note: '不建议推：风格与价格带双错配。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: null,
    host: { ...NO_HOST, m3ProductId: 'PROD-SYN-26Q4-014' },
  },
  {
    id: 'SM26Q4-D02',
    name: '显瘦收腰狐狸毛领中长羽绒服',
    seasonBatch: '2026Q4 · 第一批(10月)',
    lifecycle: '在售 28 天',
    isLaunched: true,
    daysOnShelf: 28,
    tagPrice: 799,
    priceBand: '¥700-999',
    evidenceStage: 'V2_E1',
    stageLabel: '市场实证版',
    e1Count: 64,
    e1Target: 30,
    totalReviews: 82,
    uv: 3860,
    sizeRate: 83,
    marginRate: 58.4,
    sellThrough: 64.2,
    avgDiscount: 8.3,
    defectRate: 2.1,
    isContinuation: true,
    continuationRef: '2025Q4 经典收腰款迭代',
    fAttr: '90% 白鸭绒 195g + 可拆卸大狐狸毛领 + 内置抽绳收腰中长A字版型 + 高密防钻绒内胆',
    aClaim: '对比常规直筒中长羽绒：腰线抽绳调节不显臃肿，孕产/大衣内搭空间余量大',
    v1SellPoint: '收腰显瘦中长款，狐狸毛领保暖有质感',
    e0DraftDefault: null,
    e1Highlights: [
      { word: '抱娃不勾丝', count: 19, note: '宝妈高频自发评价面料密实耐刮' },
      { word: '机洗不跑绒', count: 15, note: '高密内胆实证打消清洗顾虑' },
      { word: '不勒肚子显腰身', count: 12, note: '抽绳弹性余量适配孕产身材波动' },
    ],
    e1Negatives: [{ word: '毛领初次有轻微浮毛', count: 4, action: '详情页增加「拍打悬吊 10 分钟恢复蓬松」贴士' }],
    mapByEntity: {
      'SH-KM01': { M: 88, A: 76, quad: 'Q1', note: '优先主推：已有 64 条买家好评降低顾虑，收腰不勒腹直击昆明孕产女性需求。' },
      'CA-DY01': { M: 84, A: 79, quad: 'Q1', note: '优先主推：直播间高毛利主力款（58.4%），齐码率 83% 健康。' },
      'SH-GZ02': { M: 75, A: 74, quad: 'Q1', note: '优先主推：毛领质感与一线白领偏好匹配。' },
      'SH-HD09': { M: 41, A: 46, quad: 'Q4', note: '不建议推：华东奥莱店积压 142 件，匹配度仅 41，建议调拨至昆明南屏街店（88 分）。' },
    },
    dualTrack: {
      predDate: '2026-10-08（上新前预测快照）',
      obsDate: '2026-11-28（3,860 位真实买家）',
      jsDivergence: '0.14',
      topTagDrifts: [
        { dim: '孕产育儿客群占比', pred: '24.0%', obs: '35.2%', delta: '+11.2 pp', note: '实购中宝妈因「抱娃不勾丝/不勒腹」自发扩散' },
        { dim: '易打理/耐脏需求', pred: '18.5%', obs: '27.8%', delta: '+9.3 pp', note: '「机洗不跑绒」成为真实成交驱动词' },
        { dim: '看重带图好评占比', pred: '45.0%', obs: '51.5%', delta: '+6.5 pp', note: '中长羽绒高客单下买家更依赖带图评价' },
        { dim: '中腰消费客群占比', pred: '61.0%', obs: '59.4%', delta: '-1.6 pp', note: '价格带预测较为准确，偏差较小' },
      ],
      predProfileTags: ['都市通勤白领 48%', '中腰消费客群 61%', '偏好显瘦气质 42%', '习惯 8–9 折轻券 50%'],
      obsProfileTags: ['备婚与育儿宝妈 35.2%（↑）', '中腰消费客群 59.4%', '看重耐刮易机洗 27.8%（↑）', '高度看重好评 51.5%（↑）'],
    },
    predModelId: null,
    predProfile: null,
    transferPlan: {
      fromEntityId: 'SH-HD09',
      fromStock: 142,
      fromMatch: 41,
      toEntityId: 'SH-KM01',
      toMatch: 88,
      suggestQty: 80,
      reason: '华东奥莱店匹配度仅 41 且积压 142 件；昆明南屏街店真实匹配度 88 且 28 天售罄 64.2%，建议调拨 80 件至昆明店。',
    },
    host: {
      ...NO_HOST,
      m6ProductId: 'PROD-SYN-26Q4-203',
      m7AuditProductId: 'PROD-SYN-26Q4-303',
    },
  },
  {
    id: 'SM26Q4-J03',
    name: '复古仿羊羔毛拼接立领外套',
    seasonBatch: '2026Q4 · 第二批(11月)',
    lifecycle: '在售 6 天',
    isLaunched: true,
    daysOnShelf: 6,
    tagPrice: 459,
    priceBand: '¥400-699',
    evidenceStage: 'V1_E0',
    stageLabel: '上新预估版',
    e1Count: 9,
    e1Target: 30,
    totalReviews: 11,
    uv: 1240,
    sizeRate: 95,
    marginRate: 54.0,
    sellThrough: 18.5,
    avgDiscount: 8.8,
    defectRate: 1.8,
    isContinuation: false,
    continuationRef: '2026Q4 新增潮流拼接款',
    fAttr: '双面复合颗粒仿羊羔毛 + 哑光尼龙拼接立领防风门襟 + 宽松落肩版型',
    aClaim: '对比纯毛呢外套：自重轻 35%，撞色拼接更减龄，机洗不易起球',
    v1SellPoint: '复古撞色立领，温暖软糯减龄',
    e0DraftDefault: {
      physical_inference: '复合双面羊羔毛克重 420g/㎡，立领尼龙拼接减少颈部摩擦与灌风。',
      continuation_proof: '当前在售第 6 天，已有 9 条正向评价，但未满 E1(30条) 及聚类(14天/20条) 门槛，继续使用 E0。',
      live_demo_checklist: ['主播现场近景展示羊羔毛颗粒纹理，对比轻盈感'],
    },
    e1Highlights: [],
    e1Negatives: [],
    mapByEntity: {
      'SH-KM01': { M: 72, A: 56, quad: 'Q2', note: '好评 9/30 尚未达标，建议作为新品试推款，先配上市前实拍背书与店铺券。' },
      'CA-DY01': { M: 76, A: 62, quad: 'Q1', note: '价格 ¥459 亲民且客群下单果断，可作直播间引流主推款。' },
      'SH-GZ02': { M: 58, A: 69, quad: 'Q3', note: '偏学生减龄风，对广州都市白领吸引力偏弱（58 分），建议换卖点或换款。' },
      'SH-HD09': { M: 63, A: 64, quad: 'Q1', note: '单平台参考：¥459 接近奥莱接受价格带。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: null,
    host: NO_HOST,
  },
  {
    id: 'SM26Q4-D05',
    name: '泡芙轻盈连帽羽绒面包服',
    seasonBatch: '2026Q4 · 第一批(10月)',
    lifecycle: '在售 22 天',
    isLaunched: true,
    daysOnShelf: 22,
    tagPrice: 599,
    priceBand: '¥400-699',
    evidenceStage: 'V2_E1',
    stageLabel: '市场实证版',
    e1Count: 52,
    e1Target: 30,
    totalReviews: 74,
    uv: 4520,
    sizeRate: 42,
    marginRate: 55.6,
    sellThrough: 71.0,
    avgDiscount: 8.1,
    defectRate: 6.8,
    isContinuation: true,
    continuationRef: '2025Q4 面包服升级版',
    fAttr: '90% 鸭绒 165g + 哑光糯感锦纶面料 + 连帽宽松短面包廓形',
    aClaim: '对比传统羽绒：蓬松回弹好，上身轻量无压迫感',
    v1SellPoint: '泡芙轻量保暖，连帽减龄显白',
    e0DraftDefault: null,
    e1Highlights: [{ word: '很轻很蓬松', count: 28, note: '正向卖点已验证' }],
    e1Negatives: [{ word: '袖口偏紧 / 码偏小', count: 16, action: '退疵率 6.8%（超标）：前端挂「建议拍大一码·袖口偏紧排雷提示」，企划侧立项放宽袖笼' }],
    mapByEntity: {
      'SH-KM01': { M: 77, A: 54, quad: 'Q2', note: '买家好评已达标，但齐码率仅 42%（已断码）且退疵率 6.8%，拉低购买顺畅度至 54 分。' },
      'CA-DY01': { M: 81, A: 57, quad: 'Q2', note: '断码预警：主码 M/L 已缺货，上新试推建议踢出补位。' },
      'SH-GZ02': { M: 66, A: 58, quad: 'Q2', note: '断码影响门店试穿成交。' },
      'SH-HD09': { M: 69, A: 65, quad: 'Q1', note: '适合尾货清仓承接。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: {
      fromEntityId: 'SH-KM01',
      fromStock: 26,
      fromMatch: 54,
      toEntityId: 'SH-HD09',
      toMatch: 69,
      suggestQty: 26,
      reason: 'D05 在正价门店齐码率 42% 已断码，建议归集至华东奥莱店尾货清仓。',
    },
    host: NO_HOST,
  },
  {
    id: 'SM26Q4-K05',
    name: '基础重磅纯棉圆领卫衣',
    seasonBatch: '2026Q4 · 第一批(10月)',
    lifecycle: '在售 35 天',
    isLaunched: true,
    daysOnShelf: 35,
    tagPrice: 239,
    priceBand: '¥0-399',
    evidenceStage: 'V2_E1',
    stageLabel: '市场实证版',
    e1Count: 41,
    e1Target: 30,
    totalReviews: 53,
    uv: 2450,
    sizeRate: 78,
    marginRate: 51.2,
    sellThrough: 82.4,
    avgDiscount: 7.6,
    defectRate: 1.5,
    isContinuation: true,
    continuationRef: '常青基础重磅卫衣系列',
    fAttr: '380g 重磅新疆精梳纯棉 + 高密罗纹领口不易变形 + 微廓形中性剪裁',
    aClaim: '对比常规薄款卫衣：380g 挺括有骨感，机洗 20 次领口不松垮',
    v1SellPoint: '重磅纯棉百搭内搭，耐穿不变形',
    e0DraftDefault: null,
    e1Highlights: [
      { word: '羽绒服内搭合适', count: 17, note: '连带凑单高频场景词' },
      { word: '洗了不松领口', count: 14, note: '验证品质耐用度' },
    ],
    e1Negatives: [],
    mapByEntity: {
      'SH-KM01': { M: 55, A: 72, quad: 'Q3', note: '低分高销对照：单款吸引力仅 55 分，但作为冬季内搭刚需真实售罄达 82.4%。' },
      'CA-DY01': { M: 58, A: 76, quad: 'Q3', note: '直播间凑单高转化内搭款。' },
      'SH-GZ02': { M: 51, A: 79, quad: 'Q3', note: '适合连带基础打底。' },
      'SH-HD09': { M: 74, A: 84, quad: 'Q1', note: '高性价比刚需款。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: null,
    host: NO_HOST,
  },
  {
    id: 'SM26Q4-C06',
    name: '羊毛混纺双面呢大衣',
    seasonBatch: '2026Q4 · 第二批(11月)',
    lifecycle: '在售 19 天',
    isLaunched: true,
    daysOnShelf: 19,
    tagPrice: 999,
    priceBand: '¥700-999',
    evidenceStage: 'V2_E1',
    stageLabel: '市场实证版',
    e1Count: 33,
    e1Target: 30,
    totalReviews: 40,
    uv: 2180,
    sizeRate: 88,
    marginRate: 62.8,
    sellThrough: 29.4,
    avgDiscount: 9.1,
    defectRate: 2.4,
    isContinuation: false,
    continuationRef: '2026Q4 精品形象款',
    fAttr: '52% 澳洲美利奴羊毛混纺双面呢 + 手工对剖工艺 + H型落肩长款',
    aClaim: '对比普通化纤大衣：垂坠感强且轻盈保暖，通勤显质感',
    v1SellPoint: '含羊毛双面呢，垂坠显质感',
    e0DraftDefault: null,
    e1Highlights: [{ word: '版型正显质感', count: 14, note: '审美端口碑较好' }],
    e1Negatives: [{ word: '9折后仍偏贵/怕起球', count: 9, action: '提示实际能力端阻力大于模型预期（平均折扣 9.1 折偏硬）' }],
    mapByEntity: {
      'SH-KM01': {
        M: 76,
        A: 64,
        quad: 'Q1',
        note: '高分低销复盘：预估为优先主推（吸引 76 / 顺畅 64），但真实售罄 29.4%，9.1 折定价未迎合昆明客群领券习惯。',
      },
      'CA-DY01': { M: 73, A: 61, quad: 'Q1', note: '直播停留高但转化偏低。' },
      'SH-GZ02': { M: 82, A: 75, quad: 'Q1', note: '与广州都市白领匹配度高。' },
      'SH-HD09': { M: 35, A: 32, quad: 'Q4', note: '奥莱价格带错配。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: {
      fromEntityId: 'SH-KM01',
      fromStock: 58,
      fromMatch: 64,
      toEntityId: 'SH-GZ02',
      toMatch: 82,
      suggestQty: 35,
      reason: 'C06 在昆明店售罄 29.4% 滞缓，建议向高净值匹配的广州北京路旗舰店调拨 35 件。',
    },
    host: NO_HOST,
  },
  {
    id: 'SM26Q4-T09',
    name: '轻奢羊毛混纺针织开衫',
    seasonBatch: '2026Q4 · 第二批(11月)',
    lifecycle: '在售 16 天',
    isLaunched: true,
    daysOnShelf: 16,
    tagPrice: 399,
    priceBand: '¥0-399',
    evidenceStage: 'V1_E0',
    stageLabel: '上新预估版',
    e1Count: 8,
    e1Target: 30,
    totalReviews: 12,
    uv: 1580,
    sizeRate: 86,
    marginRate: 56.2,
    sellThrough: 34.0,
    avgDiscount: 8.6,
    defectRate: 1.9,
    isContinuation: false,
    continuationRef: '2026Q4 针织内搭测款',
    fAttr: '30% 美利奴羊毛 + 精梳抗起球混纺 + V领修身短开衫版型',
    aClaim: '对比常规腈纶开衫：亲肤不扎颈，轻薄显锁骨且抗起球提升 2 级',
    v1SellPoint: '软糯羊毛V领开衫，显瘦内搭',
    e0DraftDefault: {
      physical_inference: '含 30% 细支美利奴羊毛，贴肤柔软适合羽绒服叠穿。',
      continuation_proof: '当前已上架 16 天（≥14天达标），但累计有效评价 12 条（<20条未达标）且 UV 1,580 < 2,000，触发 AND 门禁。',
      live_demo_checklist: ['主播近景演示贴颈亲肤度与内搭羽绒叠穿效果'],
    },
    e1Highlights: [],
    e1Negatives: [],
    mapByEntity: {
      'SH-KM01': { M: 73, A: 58, quad: 'Q2', note: '买家好评 12/30 尚未达标，建议补充上市前实拍背书与店铺券。' },
      'CA-DY01': { M: 75, A: 64, quad: 'Q1', note: '轻薄内搭高匹配。' },
      'SH-GZ02': { M: 78, A: 72, quad: 'Q1', note: '适合都市白领通勤叠穿。' },
      'SH-HD09': { M: 61, A: 62, quad: 'Q1', note: '单平台参考。' },
    },
    dualTrack: null,
    predModelId: null,
    predProfile: null,
    transferPlan: null,
    host: NO_HOST,
  },
];

export const CHANNELS: readonly ChannelFixture[] = [
  {
    id: 'douyin_short_video',
    name: '抖音短视频',
    shortName: '短视频',
    plainOrder: '买家利益前置(0-3秒) → 实拍背书 → 面料与优势简述 → 领券挂车',
    focus: '3秒痛点画面与实拍测试降低滑走率',
  },
  {
    id: 'douyin_live',
    name: '抖音直播口播',
    shortName: '直播口播',
    plainOrder: '买家利益直击 → 现场演示/好评 → 限时优惠券 → 面料与优势收口',
    focus: '主播即刻实测 + 弹幕答疑 + 17-21点发券',
  },
  {
    id: 'tmall_jd_pdp',
    name: '猫京详情页排布',
    shortName: '猫京详情',
    plainOrder: '犹豫度高(≥60)先放好评背书 → 面料工艺 → 对比优势 → 买家利益 → 优惠券',
    focus: '满足货架端比价与买家看评价核验习惯',
  },
  {
    id: 'private_domain_1v1',
    name: '私域导购 1v1',
    shortName: '私域1v1',
    plainOrder: '个性化利益开场 → 对比优势补充 → 同类买家秀 → 专属到店邀约',
    focus: '企微老客使用历史同款升级参考',
  },
  {
    id: 'offline_store',
    name: '线下门店话术',
    shortName: '线下门店',
    plainOrder: '口语化利益切入 → 触摸面料与对比 → 上身试穿体验 → 门店专享券',
    focus: '试穿体验与镜前对比替代书面说明',
  },
];

export const AO_RULES: readonly AoRuleFixture[] = [
  { code: 'R-01', name: '新品上市期最低折扣红线（缺口#1兜底）', val: '7.0 折 (0.70)', scope: 'M2 / M3 / M5', desc: 'DDA 货品倍率全空，AO 配置面强制校验新品折扣 ≥ 7.0 折' },
  { code: 'R-02', name: 'E1 主证据升级阈值', val: '有效好评 ≥ 30 条', scope: 'M2 / M5 / M6', desc: '达标后由 E0 冷启动证据切至 E1 市场实证主证据' },
  { code: 'R-03', name: 'E1 评价文本聚类门槛', val: '上架 ≥ 14 天 且 有效评价 ≥ 20 条', scope: 'M6', desc: '双条件 AND 门槛，单边不满足即灰置锁定' },
  { code: 'R-04', name: '主推款齐码率断码阈值', val: '齐码率 < 60%', scope: 'M4', desc: '有库存尺码数 / 总尺码数 < 60% 触发断码警示' },
  { code: 'R-05', name: '货渠真实画像审计准入门槛', val: '累计购买人数 UV ≥ 2,000 人', scope: 'M7', desc: '不足 2,000 UV 显式标注“样本不足，暂不评估”' },
  { code: 'R-06', name: '门店铺货 / 直播排品配比基准', val: 'Q1:50% / Q2:30% / Q3:20% / Q4≤5% · 0评价≤25%', scope: 'M4', desc: '仅配置于 AO 产品规则面，不下沉至 DOA' },
];

export const DKA_CROWD_DRAFTS: Readonly<Record<string, readonly string[]>> = {
  '备婚孕产·中腰': [
    '不勒小腹的立体剪裁，孕期产后通勤逛街都显瘦好打理',
    '抱娃耐刮不勾丝、溅上奶渍咖啡一擦即净，省心穿整个冬天',
    '比传统厚羽绒轻一半，久走不累肩，备婚见家长体面又有温度',
  ],
  '年轻通勤·中坚': [
    '早上挤地铁不怕泼洒沾灰，轻盈锁温穿脱方便不臃肿',
    '小个子友好的衣长比例，拉出腿长显干练',
    '机洗不变形不跑绒，加班通勤整周免打理',
  ],
  '一线都市白领·中高': [
    '哑光极简廓形具备通勤质感，室内外温差轻松应对',
    '高密防钻绒内胆搭配精工走线，适合写字楼通勤场景',
    '版型余量合理，羊绒衫与西装都能轻松叠穿',
  ],
};

/** 合成人工字段：仅用于离线演练，非真实员工。 */
export const SYNTHETIC_IDENTITIES = {
  reviewer: 'SYN-REVIEWER-01',
  operator: 'SYN-OPERATOR-01',
  decidedBy: 'SYN-DECIDER-01',
  approvedBy: 'SYN-GOV-01',
} as const;

/**
 * M5 签发工单的 DKA 词表落点：客群视角 → 合成利益点编号与话术模板。
 * 编号对齐 packages/ao-mcp 的合成《人群 B 利益翻译词表》（DKA-B-SYN-2026-001x）。
 */
export const DKA_BENEFIT_BY_CROWD: Readonly<
  Record<string, { readonly benefitId: string; readonly templates: readonly string[] }>
> = {
  '备婚孕产·中腰': {
    benefitId: 'DKA-B-SYN-2026-0014',
    templates: ['合成·不勒小腹好打理，孕期产后通勤都能穿'],
  },
  '年轻通勤·中坚': {
    benefitId: 'DKA-B-SYN-2026-0015',
    templates: ['合成·一衣三季通勤叠穿不臃肿'],
  },
  '一线都市白领·中高': {
    benefitId: 'DKA-B-SYN-2026-0016',
    templates: ['合成·机洗不起球，带娃通勤两不误'],
  },
};

export function benefitOfCrowd(crowd: string): {
  readonly benefitId: string;
  readonly templates: readonly string[];
} {
  return (
    DKA_BENEFIT_BY_CROWD[crowd] ?? {
      benefitId: 'DKA-B-SYN-2026-0014',
      templates: ['合成·不勒小腹好打理，孕期产后通勤都能穿'],
    }
  );
}

export function entityById(id: string): EntityFixture {
  const found = ENTITIES.find((entity) => entity.id === id);
  if (found === undefined) throw new Error(`未知实体：${id}`);
  return found;
}

export function skuById(id: string): SkuFixture {
  const found = SKUS.find((sku) => sku.id === id);
  if (found === undefined) throw new Error(`未知商品：${id}`);
  return found;
}

export function channelById(id: string): ChannelFixture {
  const found = CHANNELS.find((channel) => channel.id === id);
  if (found === undefined) throw new Error(`未知渠道：${id}`);
  return found;
}

/** 三指标人话分档：只输出运营白话，不出现 P3/S1/S2 代号。 */
export function describeMetricLevel(kind: MetricKey, value: number | null, isProxy: boolean, proxyValue?: number | null): string {
  if (isProxy) {
    return proxyValue === null || proxyValue === undefined ? '仅单平台样本' : `单平台参考 ${String(proxyValue)} 分`;
  }
  if (value === null) return '数据异常，暂不可用';
  if (kind === 'P3') {
    if (value >= 70) return '偏高 · 可承接中高端正价款';
    if (value >= 45) return '中等 · 主力价格带稳定';
    return '偏低 · 偏好高性价比款';
  }
  if (kind === 'S1') {
    if (value >= 65) return '较敏感 · 领券转化明显';
    if (value >= 40) return '适中 · 适度满减即可';
    return '不敏感 · 正价接受度高';
  }
  if (value >= 60) return '偏谨慎 · 高度依赖真实好评';
  if (value >= 35) return '适中 · 看重实拍与试穿';
  return '较果断 · 下单决策快';
}

/** 四象限：60 分为双轴阈值。 */
export function quadOf(scoreM: number, scoreA: number): Quadrant {
  if (scoreM >= 60) return scoreA >= 60 ? 'Q1' : 'Q2';
  return scoreA >= 60 ? 'Q3' : 'Q4';
}

export function quadMeta(quad: Quadrant): {
  readonly label: string;
  readonly shortLabel: string;
  readonly tone: 'ok' | 'neutral' | 'err';
} {
  if (quad === 'Q1') return { label: '优先主推', shortLabel: '优先主推', tone: 'ok' };
  if (quad === 'Q2') return { label: '需补评价与券', shortLabel: '补评价与券', tone: 'neutral' };
  if (quad === 'Q3') return { label: '需换卖点', shortLabel: '需换卖点', tone: 'neutral' };
  return { label: '不建议推', shortLabel: '不建议推', tone: 'err' };
}

/** 双轨偏差：评分偏差率 = 各维度绝对偏差均值；推荐重合度 = 预测 Top3 与真实 Top3 交集。 */
export function dualTrackMetrics(sku: SkuFixture): {
  readonly maeDim: string;
  readonly maeDimNum: number;
  readonly topKOverlap: string;
  readonly jsDivergence: string;
} {
  const track = sku.dualTrack;
  if (track === null) {
    return { maeDim: '0.00', maeDimNum: 0, topKOverlap: 'N/A', jsDivergence: '0.00' };
  }
  const deltas = track.topTagDrifts.map((drift) => Math.abs(Number.parseFloat(drift.delta) || 0));
  const maeNum = deltas.length === 0 ? 0 : deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
  const predTop3 = track.predProfileTags.slice(0, 3).map((tag) => tag.split(' ')[0] ?? '');
  const obsTop3 = track.obsProfileTags.slice(0, 3).map((tag) => tag.split(' ')[0] ?? '');
  const overlap = predTop3.filter((key) => obsTop3.includes(key)).length;
  const ratio = predTop3.length === 0 ? 'N/A' : `${((overlap / predTop3.length) * 100).toFixed(1)}% (${String(overlap)}/${String(predTop3.length)})`;
  return {
    maeDim: maeNum.toFixed(2),
    maeDimNum: Number(maeNum.toFixed(2)),
    topKOverlap: ratio,
    jsDivergence: track.jsDivergence,
  };
}

/**
 * M4 踢出补位（纯函数）：先剔除齐码率 < 60% 的断码款与 Q4 不建议推款，
 * 再按「吸引力 + 顺畅度」从高到低补足目标坑位；不改动入参。
 */
export function optimizeClassicAssortment(
  before: readonly string[],
  entityId: string,
  targetSlots: number,
): { readonly removed: readonly string[]; readonly added: readonly string[]; readonly kept: readonly string[] } {
  const mapOf = (id: string): SkuEntityMap | undefined => SKUS.find((sku) => sku.id === id)?.mapByEntity[entityId];
  const kept: string[] = [];
  const removed: string[] = [];
  for (const id of before) {
    const sku = SKUS.find((entry) => entry.id === id);
    const mapping = mapOf(id);
    if (sku !== undefined && sku.sizeRate >= 60 && mapping !== undefined && mapping.quad !== 'Q4') kept.push(id);
    else removed.push(id);
  }
  const candidates = SKUS.filter((sku) => {
    const mapping = sku.mapByEntity[entityId];
    return !kept.includes(sku.id) && sku.sizeRate >= 60 && mapping !== undefined && mapping.quad !== 'Q4';
  }).sort((left, right) => {
    const leftMap = left.mapByEntity[entityId];
    const rightMap = right.mapByEntity[entityId];
    const leftScore = (leftMap?.M ?? 0) + (leftMap?.A ?? 0);
    const rightScore = (rightMap?.M ?? 0) + (rightMap?.A ?? 0);
    return rightScore - leftScore;
  });
  const added: string[] = [];
  for (const candidate of candidates) {
    if (kept.length >= targetSlots) break;
    kept.push(candidate.id);
    added.push(candidate.id);
  }
  return { removed, added, kept };
}
