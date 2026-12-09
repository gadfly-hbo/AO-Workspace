import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock01Platform = 'tmall' | 'douyin' | 'jd';
export type Mock01Light = 'green' | 'yellow' | 'red' | 'na';
export type Mock01GateStatus = 'full' | 'degraded' | 'proxy' | 'unsupported';
export type Mock01TagCategory = 'static' | 'transaction';

/** 字段名与规格书 `dda_get_audience_portrait` 的 portraits_by_platform 逐字一致。 */
export interface Mock01Portrait {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly ios_ratio: number;
  readonly top1_province: string;
  readonly top1_province_ratio: number;
  readonly top_tags: readonly string[];
}

export interface Mock01TagFact {
  readonly platform: Mock01Platform;
  readonly tag_label: string;
  readonly tag_ratio: number;
  readonly tgi: number;
  readonly tag_category: Mock01TagCategory;
}

export interface Mock01Entity {
  readonly entity_type: 'shop' | 'channel_account';
  readonly entity_id: string;
  readonly entity_name: string;
  readonly platforms_available: readonly Mock01Platform[];
  readonly portraits_by_platform: Readonly<
    Partial<Record<Mock01Platform, Mock01Portrait>>
  >;
  readonly tag_facts: readonly Mock01TagFact[];
}

export interface Mock01PlatformLights {
  readonly age_light: Mock01Light;
  readonly sex_light: Mock01Light;
  readonly ios_light: Mock01Light;
  readonly province_light: Mock01Light;
}

export interface Mock01Assessment {
  readonly entity_id: string;
  readonly gate_status: Mock01GateStatus;
  readonly allow_enter_m3: boolean;
  readonly cross_platform_scores_allowed: boolean;
  readonly platform_lights: Mock01PlatformLights;
  readonly degraded_dimensions: readonly string[];
  readonly warning_codes: readonly string[];
}

export interface Mock01ConflictTrace {
  readonly entity_id: string;
  readonly static_fact_platform: Mock01Platform;
  readonly static_tag_label: string;
  readonly transaction_fact_platform: Mock01Platform;
  readonly transaction_tag_label: string;
  readonly override_rule: 'transaction_behavior_overrides_static_prediction';
  readonly note: string;
}

export interface Mock01Data {
  readonly entities: readonly Mock01Entity[];
}

export interface Mock01Expected {
  readonly assessments: readonly Mock01Assessment[];
  readonly conflict_override_trace: readonly Mock01ConflictTrace[];
}

/**
 * MOCK-01 · M1 四档降级矩阵（PRD §5.7）。
 *
 * 灯色按 PRD 第 4 章默认阈值构造（年龄极差绿 ≤6 / 黄 ≤12 pp；性别抖-京 ≤8 且 猫-抖 ≤15 绿、
 * 黄上限 15/20；Apple 抖-京 绿 ≤7 / 黄 ≤12 pp；Top1 省一致且差 ≤12 pp 绿）。
 * 全部实体、门店、账号与数值均为虚构。
 */
export const MOCK_01: SyntheticFixture<'MOCK-01', Mock01Data, Mock01Expected> =
  defineSyntheticFixture({
    id: 'MOCK-01',
    synthetic: true,
    module: 'M1',
    description: 'M1 四档降级矩阵：full / degraded / proxy / unsupported 各一，含强交易覆盖静态冲突样例',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      entities: [
        {
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          entity_name: '合成·昆明南屏街一店',
          platforms_available: ['tmall', 'douyin', 'jd'],
          portraits_by_platform: {
            tmall: {
              age_le30: 0.2,
              age_31_40: 0.45,
              age_ge41: 0.35,
              female_ratio: 0.72,
              ios_ratio: 0.38,
              top1_province: '云南',
              top1_province_ratio: 0.21,
              top_tags: ['通勤极简', '婚庆备货', '品质先锋'],
            },
            douyin: {
              age_le30: 0.22,
              age_31_40: 0.44,
              age_ge41: 0.34,
              female_ratio: 0.75,
              ios_ratio: 0.42,
              top1_province: '云南',
              top1_province_ratio: 0.23,
              top_tags: ['孕产', '轻户外', '国货新品'],
            },
            jd: {
              age_le30: 0.19,
              age_31_40: 0.46,
              age_ge41: 0.35,
              female_ratio: 0.7,
              ios_ratio: 0.4,
              top1_province: '云南',
              top1_province_ratio: 0.2,
              top_tags: ['未婚', '品质先锋', '高净值'],
            },
          },
          tag_facts: [
            {
              platform: 'jd',
              tag_label: '未婚',
              tag_ratio: 0.31,
              tgi: 128,
              tag_category: 'static',
            },
            {
              platform: 'douyin',
              tag_label: '孕产',
              tag_ratio: 0.18,
              tgi: 165,
              tag_category: 'transaction',
            },
            {
              platform: 'tmall',
              tag_label: '婚庆',
              tag_ratio: 0.12,
              tgi: 142,
              tag_category: 'transaction',
            },
          ],
        },
        {
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-CD-02',
          entity_name: '合成·成都春熙路二店',
          platforms_available: ['tmall', 'douyin', 'jd'],
          portraits_by_platform: {
            tmall: {
              age_le30: 0.2,
              age_31_40: 0.42,
              age_ge41: 0.38,
              female_ratio: 0.68,
              ios_ratio: 0.48,
              top1_province: '四川',
              top1_province_ratio: 0.18,
              top_tags: ['通勤极简', '居家育儿'],
            },
            douyin: {
              age_le30: 0.18,
              age_31_40: 0.47,
              age_ge41: 0.35,
              female_ratio: 0.85,
              ios_ratio: 0.5,
              top1_province: '四川',
              top1_province_ratio: 0.16,
              top_tags: ['孕产', '轻户外'],
            },
            jd: {
              age_le30: 0.16,
              age_31_40: 0.44,
              age_ge41: 0.4,
              female_ratio: 0.78,
              ios_ratio: 0.6,
              top1_province: '四川',
              top1_province_ratio: 0.15,
              top_tags: ['未婚', '性价比'],
            },
          },
          tag_facts: [
            {
              platform: 'jd',
              tag_label: '性价比',
              tag_ratio: 0.26,
              tgi: 133,
              tag_category: 'static',
            },
            {
              platform: 'douyin',
              tag_label: '居家育儿',
              tag_ratio: 0.22,
              tgi: 151,
              tag_category: 'transaction',
            },
          ],
        },
        {
          entity_type: 'channel_account',
          entity_id: 'ACC-SYN-DY-003',
          entity_name: '合成·抖音官旗直播间账号',
          platforms_available: ['douyin'],
          portraits_by_platform: {
            douyin: {
              age_le30: 0.26,
              age_31_40: 0.4,
              age_ge41: 0.34,
              female_ratio: 0.81,
              ios_ratio: 0.52,
              top1_province: '广东',
              top1_province_ratio: 0.17,
              top_tags: ['国货新品', '轻户外'],
            },
          },
          tag_facts: [
            {
              platform: 'douyin',
              tag_label: '国货新品偏好',
              tag_ratio: 0.29,
              tgi: 158,
              tag_category: 'transaction',
            },
          ],
        },
        {
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-GZ-04',
          entity_name: '合成·广州天河四店',
          platforms_available: ['tmall', 'douyin', 'jd'],
          portraits_by_platform: {
            tmall: {
              age_le30: 0.55,
              age_31_40: 0.3,
              age_ge41: 0.15,
              female_ratio: 0.4,
              ios_ratio: 0.3,
              top1_province: '广东',
              top1_province_ratio: 0.25,
              top_tags: ['潮流实用', '大促囤货'],
            },
            douyin: {
              age_le30: 0.3,
              age_31_40: 0.35,
              age_ge41: 0.35,
              female_ratio: 0.8,
              ios_ratio: 0.32,
              top1_province: '浙江',
              top1_province_ratio: 0.22,
              top_tags: ['婚庆', '孕产'],
            },
            jd: {
              age_le30: 0.25,
              age_31_40: 0.4,
              age_ge41: 0.35,
              female_ratio: 0.6,
              ios_ratio: 0.31,
              top1_province: '江苏',
              top1_province_ratio: 0.2,
              top_tags: ['未婚', '数码尝鲜'],
            },
          },
          tag_facts: [
            {
              platform: 'jd',
              tag_label: '未婚',
              tag_ratio: 0.35,
              tgi: 139,
              tag_category: 'static',
            },
            {
              platform: 'tmall',
              tag_label: '大促囤货',
              tag_ratio: 0.3,
              tgi: 147,
              tag_category: 'transaction',
            },
          ],
        },
      ],
    },
    expected: {
      assessments: [
        {
          entity_id: 'SHOP-SYN-KM-01',
          gate_status: 'full',
          allow_enter_m3: true,
          cross_platform_scores_allowed: true,
          platform_lights: {
            age_light: 'green',
            sex_light: 'green',
            ios_light: 'green',
            province_light: 'green',
          },
          degraded_dimensions: [],
          warning_codes: [],
        },
        {
          entity_id: 'SHOP-SYN-CD-02',
          gate_status: 'degraded',
          allow_enter_m3: true,
          cross_platform_scores_allowed: true,
          platform_lights: {
            age_light: 'green',
            sex_light: 'yellow',
            ios_light: 'yellow',
            province_light: 'green',
          },
          degraded_dimensions: ['sex', 'ios'],
          warning_codes: ['DEGRADED_DIMENSION_WEIGHTED'],
        },
        {
          entity_id: 'ACC-SYN-DY-003',
          gate_status: 'proxy',
          allow_enter_m3: true,
          // proxy 拒绝输出跨平台融合总分（规格书 §2.5 硬门禁）。
          cross_platform_scores_allowed: false,
          platform_lights: {
            age_light: 'na',
            sex_light: 'na',
            ios_light: 'na',
            province_light: 'na',
          },
          degraded_dimensions: ['tmall_missing', 'jd_missing'],
          warning_codes: ['PROXY_SCORE_DISABLED'],
        },
        {
          entity_id: 'SHOP-SYN-GZ-04',
          gate_status: 'unsupported',
          allow_enter_m3: false,
          // proxy 与 unsupported 两档均不输出跨平台融合总分（规格书 §2.5 + R16）。
          cross_platform_scores_allowed: false,
          platform_lights: {
            age_light: 'red',
            sex_light: 'red',
            ios_light: 'green',
            province_light: 'red',
          },
          degraded_dimensions: ['age', 'sex', 'province'],
          warning_codes: ['UNSUPPORTED_ENTITY'],
        },
      ],
      conflict_override_trace: [
        {
          entity_id: 'SHOP-SYN-KM-01',
          static_fact_platform: 'jd',
          static_tag_label: '未婚',
          transaction_fact_platform: 'douyin',
          transaction_tag_label: '孕产',
          override_rule: 'transaction_behavior_overrides_static_prediction',
          note: '低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）',
        },
      ],
    },
  });