import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock03Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type Mock03Direction = 'person_to_product' | 'product_to_person';
export type Mock03FeatureScope = 'pre_launch_f_only' | 'post_launch_full';
export type Mock03ErrorCode =
  | 'DISCOUNT_BELOW_70'
  | 'Q4_INTERCEPT_REQUIRED'
  | 'UNSUPPORTED_ENTITY';

export interface Mock03Product {
  readonly product_id: string;
  readonly product_name: string;
  readonly tag_price: number;
  readonly lifecycle_stage: 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
  readonly quadrant: Mock03Quadrant;
  readonly size_completeness_rate: number | null;
}

export interface Mock03Case {
  readonly case_id: string;
  readonly direction: Mock03Direction;
  readonly entity_type: 'shop' | 'channel_account';
  readonly entity_id: string;
  readonly product_id: string;
  readonly lifecycle_stage: 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
  readonly map_scores: { readonly m_score: number; readonly a_score: number };
  readonly size_completeness_rate: number | null;
  readonly proposed_discount: number;
  readonly push_target: 'none' | 'M4' | 'M5';
  readonly q4_override_reason: string | null;
  readonly q4_push_without_reason: boolean;
}

export interface Mock03ExpectedCase {
  readonly case_id: string;
  readonly quadrant: Mock03Quadrant;
  readonly feature_scope_used: Mock03FeatureScope;
  readonly discount_floor_applied: number;
  readonly size_warning: boolean;
  readonly pushed: boolean;
  readonly error_code: Mock03ErrorCode | null;
}

export interface Mock03Data {
  readonly products: readonly Mock03Product[];
  readonly cases: readonly Mock03Case[];
}

export interface Mock03Expected {
  readonly cases: readonly Mock03ExpectedCase[];
}

/**
 * MOCK-03 · M3 双向 + 软拦截 + 防泄漏（PRD §5.7）。
 *
 * 象限分界取 PRD 第 4 章 `m3.map.quadrant_cutoffs`：M >= 60, A >= 60；
 * 新品 7 折红线取 `m3.margin.new_product_discount_floor = 0.70`；
 * 断码预警取 `m4.assortment.size_completeness_min = 0.60`。
 * 过检实体引用 MOCK-01 的 full / unsupported 实体，数值全部虚构。
 */
export const MOCK_03: SyntheticFixture<'MOCK-03', Mock03Data, Mock03Expected> =
  defineSyntheticFixture({
    id: 'MOCK-03',
    synthetic: true,
    module: 'M3',
    description: 'M3 双向 + 软拦截 + 防泄漏：Q1–Q4 四象限、1 款未上市新品、齐码 45% 款与 Q4 红区款',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      products: [
        {
          product_id: 'PROD-SYN-26Q4-011',
          product_name: '合成·轻暖三防极简短款羽绒服',
          tag_price: 899,
          lifecycle_stage: 'icebreak',
          quadrant: 'Q1',
          size_completeness_rate: 0.45,
        },
        {
          product_id: 'PROD-SYN-26Q4-012',
          product_name: '合成·哑光燕麦白中长款羽绒服',
          tag_price: 1099,
          lifecycle_stage: 'pre_launch',
          quadrant: 'Q2',
          size_completeness_rate: null,
        },
        {
          product_id: 'PROD-SYN-26Q4-013',
          product_name: '合成·雾蓝轻薄排骨羽绒服',
          tag_price: 699,
          lifecycle_stage: 'icebreak',
          quadrant: 'Q3',
          size_completeness_rate: 0.78,
        },
        {
          product_id: 'PROD-SYN-26Q4-014',
          product_name: '合成·焦糖棕廓形厚羽绒服',
          tag_price: 1299,
          lifecycle_stage: 'scale',
          quadrant: 'Q4',
          size_completeness_rate: 0.68,
        },
      ],
      cases: [
        {
          case_id: 'CASE-SYN-M3-01',
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-011',
          lifecycle_stage: 'icebreak',
          map_scores: { m_score: 72, a_score: 68 },
          size_completeness_rate: 0.45,
          proposed_discount: 0.82,
          push_target: 'M4',
          q4_override_reason: null,
          q4_push_without_reason: false,
        },
        {
          case_id: 'CASE-SYN-M3-02',
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-012',
          lifecycle_stage: 'pre_launch',
          map_scores: { m_score: 70, a_score: 52 },
          size_completeness_rate: null,
          proposed_discount: 0.65,
          push_target: 'M4',
          q4_override_reason: null,
          q4_push_without_reason: false,
        },
        {
          case_id: 'CASE-SYN-M3-03',
          direction: 'product_to_person',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-013',
          lifecycle_stage: 'icebreak',
          map_scores: { m_score: 48, a_score: 74 },
          size_completeness_rate: 0.78,
          proposed_discount: 0.75,
          push_target: 'M5',
          q4_override_reason: null,
          q4_push_without_reason: false,
        },
        {
          case_id: 'CASE-SYN-M3-04',
          direction: 'product_to_person',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-014',
          lifecycle_stage: 'scale',
          map_scores: { m_score: 45, a_score: 42 },
          size_completeness_rate: 0.68,
          proposed_discount: 0.8,
          push_target: 'M5',
          q4_override_reason: null,
          q4_push_without_reason: true,
        },
        {
          case_id: 'CASE-SYN-M3-05',
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-GZ-04',
          product_id: 'PROD-SYN-26Q4-011',
          lifecycle_stage: 'icebreak',
          map_scores: { m_score: 72, a_score: 68 },
          size_completeness_rate: 0.45,
          proposed_discount: 0.82,
          push_target: 'none',
          q4_override_reason: null,
          q4_push_without_reason: false,
        },
      ],
    },
    expected: {
      cases: [
        {
          case_id: 'CASE-SYN-M3-01',
          quadrant: 'Q1',
          feature_scope_used: 'post_launch_full',
          discount_floor_applied: 0.7,
          size_warning: true,
          pushed: true,
          error_code: null,
        },
        {
          case_id: 'CASE-SYN-M3-02',
          quadrant: 'Q2',
          feature_scope_used: 'pre_launch_f_only',
          discount_floor_applied: 0.7,
          size_warning: false,
          pushed: false,
          error_code: 'DISCOUNT_BELOW_70',
        },
        {
          case_id: 'CASE-SYN-M3-03',
          quadrant: 'Q3',
          feature_scope_used: 'post_launch_full',
          discount_floor_applied: 0.7,
          size_warning: false,
          pushed: true,
          error_code: null,
        },
        {
          case_id: 'CASE-SYN-M3-04',
          quadrant: 'Q4',
          feature_scope_used: 'post_launch_full',
          discount_floor_applied: 0.7,
          size_warning: false,
          pushed: false,
          error_code: 'Q4_INTERCEPT_REQUIRED',
        },
        {
          case_id: 'CASE-SYN-M3-05',
          quadrant: 'Q1',
          feature_scope_used: 'post_launch_full',
          discount_floor_applied: 0.7,
          size_warning: false,
          pushed: false,
          error_code: 'UNSUPPORTED_ENTITY',
        },
      ],
    },
  });