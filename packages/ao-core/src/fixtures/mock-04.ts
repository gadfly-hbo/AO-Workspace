import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock04Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type Mock04Scene = 'store_normal' | 'store_promo' | 'live_normal' | 'live_promo';

export interface Mock04Candidate {
  readonly product_id: string;
  readonly product_name: string;
  readonly tag_price: number;
  readonly quadrant: Mock04Quadrant;
  readonly size_completeness_rate: number;
  readonly valid_review_count: number;
  readonly is_pre_launch: boolean;
  readonly is_hero: boolean;
}

export interface Mock04RiskLights {
  readonly q4_overflow: boolean;
  readonly zero_review_overflow: boolean;
  readonly size_shortage_detected: boolean;
}

export interface Mock04Data {
  readonly entity_type: 'shop' | 'channel_account';
  readonly entity_id: string;
  readonly scene: Mock04Scene;
  readonly season_batch_filter: string;
  readonly target_slots_k: number;
  readonly candidates: readonly Mock04Candidate[];
  readonly initial_selected_product_ids: readonly string[];
}

export interface Mock04Expected {
  readonly initial_risk_lights: Mock04RiskLights;
  readonly kicked_product_ids: readonly string[];
  readonly final_selected_count: number;
  readonly final_risk_lights: Mock04RiskLights;
}

function makeCandidate(
  suffix: string,
  name: string,
  tagPrice: number,
  quadrant: Mock04Quadrant,
  sizeCompletenessRate: number,
  validReviewCount: number,
  extras: { readonly isHero?: boolean; readonly isPreLaunch?: boolean } = {},
): Mock04Candidate {
  return {
    product_id: `PROD-SYN-26Q4-${suffix}`,
    product_name: `合成·${name}`,
    tag_price: tagPrice,
    quadrant,
    size_completeness_rate: sizeCompletenessRate,
    valid_review_count: validReviewCount,
    is_pre_launch: extras.isPreLaunch ?? false,
    is_hero: extras.isHero ?? false,
  };
}

/**
 * MOCK-04 · M4 货盘体检与排品（PRD §5.7）。
 *
 * 24 款合成羽绒服 / 外套候选池、坑位 K=16、门店平销场景（store_normal）。
 * 体检阈值取 PRD 第 4 章默认值：Q4 占比 >5%、0 评价款占比 >25%、
 * 主推款齐码率 <0.60 亮断码红灯（m4.assortment.*）。
 * 补位选中哪几款由 #7 的补位算法决定，`expected` 只钉可推导结论（R13）：
 * 踢出清单、最终坑位数与三盏灯终态；候选池内「存在 4 款补位使全绿」由测试穷举证明。
 */
export const MOCK_04: SyntheticFixture<'MOCK-04', Mock04Data, Mock04Expected> =
  defineSyntheticFixture({
    id: 'MOCK-04',
    synthetic: true,
    module: 'M4',
    description: 'M4 货盘体检与排品：24 款候选池、K=16，含 2 款 Q4 与 2 款断码主推，一键踢出补位后红灯全灭',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      scene: 'store_normal',
      season_batch_filter: '26Q4',
      target_slots_k: 16,
      candidates: [
        makeCandidate('101', '轻暖三防极简短款羽绒服', 899, 'Q1', 0.47, 46, { isHero: true }),
        makeCandidate('102', '哑光燕麦白中长款羽绒服', 1099, 'Q1', 0.52, 39, { isHero: true }),
        makeCandidate('103', '雾蓝轻薄排骨羽绒服', 699, 'Q1', 0.88, 52, { isHero: true }),
        makeCandidate('104', '焦糖棕廓形厚羽绒服', 1299, 'Q1', 0.82, 61),
        makeCandidate('105', '奶白立领短款面包服', 799, 'Q1', 0.76, 33),
        makeCandidate('106', '石墨灰工装连帽羽绒服', 959, 'Q1', 0.9, 41),
        makeCandidate('107', '雾霾蓝轻薄羽绒马甲', 499, 'Q1', 0.84, 28),
        makeCandidate('108', '浅卡其菱格绗缝羽绒服', 749, 'Q1', 0.81, 25),
        makeCandidate('109', '黛蓝收腰中长羽绒服', 1049, 'Q1', 0.79, 37),
        makeCandidate('110', '奶油白短款羽绒服', 599, 'Q2', 0.72, 8),
        makeCandidate('111', '黑色基础款轻羽绒', 459, 'Q2', 0.68, 0),
        makeCandidate('112', '燕麦色宽松面包服', 549, 'Q2', 0.75, 0),
        makeCandidate('113', '军绿工装短羽绒', 629, 'Q2', 0.77, 0),
        makeCandidate('114', '浅灰连帽轻薄羽绒', 519, 'Q2', 0.7, 12),
        makeCandidate('115', '奶茶色短款羽绒马甲', 429, 'Q2', 0.86, 5),
        makeCandidate('116', '雾粉短款羽绒服', 579, 'Q2', 0.88, 0),
        makeCandidate('117', '象牙白廓形长羽绒服', 1399, 'Q3', 0.74, 22),
        makeCandidate('118', '棕绿撞色机能羽绒服', 1199, 'Q3', 0.66, 18),
        makeCandidate('119', '银灰金属感短羽绒', 999, 'Q3', 0.71, 16),
        makeCandidate('120', '绛红新中式羽绒服', 1499, 'Q3', 0.8, 14),
        makeCandidate('121', '墨黑长款羽绒大衣', 1599, 'Q3', 0.78, 11),
        makeCandidate('122', '米白绗缝长款羽绒服', 999, 'Q3', 0.0, 0, { isPreLaunch: true }),
        makeCandidate('123', '荧光绿短款羽绒服', 899, 'Q4', 0.73, 19),
        makeCandidate('124', '紫罗兰拼接羽绒服', 1099, 'Q4', 0.7, 15),
      ],
      initial_selected_product_ids: [
        'PROD-SYN-26Q4-101',
        'PROD-SYN-26Q4-102',
        'PROD-SYN-26Q4-103',
        'PROD-SYN-26Q4-104',
        'PROD-SYN-26Q4-105',
        'PROD-SYN-26Q4-106',
        'PROD-SYN-26Q4-110',
        'PROD-SYN-26Q4-111',
        'PROD-SYN-26Q4-112',
        'PROD-SYN-26Q4-113',
        'PROD-SYN-26Q4-114',
        'PROD-SYN-26Q4-117',
        'PROD-SYN-26Q4-118',
        'PROD-SYN-26Q4-119',
        'PROD-SYN-26Q4-123',
        'PROD-SYN-26Q4-124',
      ],
    },
    expected: {
      initial_risk_lights: {
        q4_overflow: true,
        zero_review_overflow: false,
        size_shortage_detected: true,
      },
      kicked_product_ids: [
        'PROD-SYN-26Q4-101',
        'PROD-SYN-26Q4-102',
        'PROD-SYN-26Q4-123',
        'PROD-SYN-26Q4-124',
      ],
      final_selected_count: 16,
      final_risk_lights: {
        q4_overflow: false,
        zero_review_overflow: false,
        size_shortage_detected: false,
      },
    },
  });