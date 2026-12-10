/**
 * 合成人群画像数据（synthetic：全部为虚构实体与数值，不含任何真实业务数据）。
 *
 * 对齐来源：
 * - 店铺 / 渠道账号三平台画像逐字段对齐 `MOCK-01`（`packages/ao-core/src/fixtures/mock-01.ts`）；
 * - 商品级 `distinct_buyer_uv` 对齐 `MOCK-07`（`1420` / `2650`），商品平台画像仅取
 *   `MOCK-07` 的 DDA 观察画像（`dda_observed_portrait`）数值，缺失维度不编造；
 * - 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块）。
 */
import { deepFreeze } from '../../schemas/upstream.js';
import type { PlatformPortrait, PortraitPlatform } from '../provider.js';

type PortraitsByPlatform = Readonly<Partial<Record<PortraitPlatform, SyntheticTaggedPortrait>>>;

/** 合成画像恒带人群标签 `top_tags`（seed 视图才逐平台略去）。 */
export interface SyntheticTaggedPortrait extends PlatformPortrait {
  readonly top_tags: readonly string[];
}

export interface SyntheticPortraitEntity {
  readonly entity_type: 'shop' | 'channel_account';
  readonly entity_id: string;
  readonly entity_name: string;
  readonly platforms_available: readonly PortraitPlatform[];
  readonly portraits_by_platform: PortraitsByPlatform;
}

export interface SyntheticProductPortrait {
  readonly product_id: string;
  readonly product_name: string;
  readonly platforms_available: readonly PortraitPlatform[];
  readonly portraits_by_platform: PortraitsByPlatform;
  readonly distinct_buyer_uv: number;
}

/** 店铺与渠道账号画像（MOCK-01 四实体）。`SHOP-SYN-SZ-05` 无平台画像事实，故不在此表。 */
export const SHOP_AND_ACCOUNT_PORTRAITS: readonly SyntheticPortraitEntity[] = deepFreeze([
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
  },
]);

/**
 * 商品级画像：`distinct_buyer_uv` 对齐 MOCK-07（1420 / 2650）。
 * 平台画像只保留 MOCK-07 DDA 观察画像可支撑的维度；302 未钉平台画像故为空对象。
 */
export const PRODUCT_PORTRAITS: readonly SyntheticProductPortrait[] = deepFreeze([
  {
    product_id: 'PROD-SYN-26Q4-302',
    product_name: '合成·奶咖色短款面包羽绒服',
    platforms_available: [],
    portraits_by_platform: {},
    distinct_buyer_uv: 1420,
  },
  {
    product_id: 'PROD-SYN-26Q4-303',
    product_name: '合成·雾蓝轻薄排骨羽绒服',
    platforms_available: ['douyin'],
    portraits_by_platform: {
      douyin: {
        age_le30: 0.31,
        age_31_40: 0.47,
        age_ge41: 0.22,
        female_ratio: 0.74,
        ios_ratio: 0.42,
        top1_province: '广东',
        top1_province_ratio: 0.18,
        top_tags: ['通勤极简', '轻户外', '品质先锋'],
      },
    },
    distinct_buyer_uv: 2650,
  },
]);