/**
 * 上游只读 Provider 抽象（可插拔）。
 *
 * 输出 / 入参类型逐项对齐 v2 规格书 §2.4 的 outputSchema / inputSchema；
 * 接口只暴露查询方法，不含任何写方法（spec §5.4）。默认合成 Provider 与未来
 * 真实 DDA / DKA / DOA 只读实现都实现本接口，上层工具与 CLI 零改动（spec §5.2）。
 * 运行态 hydration 用的输入束查询属分段 B，不在本接口内。
 */

export type AssetStatus = 'available' | 'incremental_pending' | 'source_gap';

export interface DdaAssetSummary {
  readonly asset_id: string;
  readonly table: string;
  readonly domain: string;
  readonly kind: string;
  readonly status: AssetStatus;
}

export interface DdaContractSummary {
  readonly contract_id: string;
  readonly version: string;
  readonly read_only: true;
  readonly assets: readonly DdaAssetSummary[];
  readonly incremental_gaps: readonly string[];
  readonly non_public_tables: readonly string[];
  readonly declared_gaps?: readonly string[];
}

export type PortraitPlatform = 'tmall' | 'douyin' | 'jd';

export interface PlatformPortrait {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly ios_ratio: number;
  readonly top1_province: string;
  readonly top1_province_ratio: number;
  readonly top_tags?: readonly string[];
}

export interface AudiencePortraitOutput {
  readonly entity_type: string;
  readonly entity_id: string;
  readonly entity_name: string;
  readonly platforms_available: readonly PortraitPlatform[];
  readonly distinct_buyer_uv?: number | null;
  readonly portraits_by_platform: Readonly<Record<string, PlatformPortrait>>;
}

export type ProductLifecycleStage = 'pre_launch' | 'icebreak' | 'scale' | 'clearance';

export interface ProductReviewStats {
  readonly days_since_launch?: number;
  readonly valid_review_count?: number;
  readonly valid_positive_count?: number;
  readonly defect_return_rate?: number | null;
}

export interface ProductOpsSnapshot {
  readonly size_completeness_rate?: number | null;
  readonly gross_margin_rate?: number | null;
  readonly sell_through_rate?: number | null;
  readonly avg_discount?: number | null;
  readonly cost_multiplier?: number | null;
}

export interface ProductFabeAndOpsOutput {
  readonly product_id: string;
  readonly skc_id?: string | null;
  readonly product_name?: string;
  readonly product_season?: string;
  readonly batch_code?: string;
  readonly lifecycle_stage: ProductLifecycleStage;
  readonly tag_price: number;
  readonly is_continuation?: boolean;
  readonly pattern_code?: string | null;
  readonly objective_attrs: Readonly<Record<string, unknown>>;
  readonly selling_points?: readonly string[];
  readonly review_stats?: ProductReviewStats;
  readonly ops_snapshot: ProductOpsSnapshot;
  readonly source_gaps: readonly string[];
}

export interface StoreStockEntry {
  readonly shop_id: string;
  readonly shop_name: string;
  readonly available_stock_qty: number;
  readonly in_stock_sizes: number;
  readonly total_sizes: number;
}

export interface StoreStockOutput {
  readonly product_id: string;
  readonly snapshot_date: string;
  readonly store_stocks: readonly StoreStockEntry[];
}

export interface BenefitVocabEntry {
  readonly benefit_rule_id: string;
  readonly entry_id: string;
  readonly pls_p2_role: string;
  readonly translated_b_templates: readonly string[];
  readonly provenance_case: string;
}

export interface BenefitVocabOutput {
  readonly dka_version: string;
  readonly entries: readonly BenefitVocabEntry[];
}

export const CHANNEL_CODES = Object.freeze([
  'douyin_short_video',
  'douyin_live',
  'tmall_jd_pdp',
  'private_domain_1v1',
  'offline_store',
] as const);

export type ChannelCode = (typeof CHANNEL_CODES)[number];

export interface ChannelFabeOrderOutput {
  readonly contract_id: string;
  readonly schema_version: string;
  readonly channel_code: string;
  readonly slot_order: readonly string[];
  readonly evidence_priority: readonly string[];
  readonly high_friction_override_applied?: boolean;
}

export const SHACL_SHAPE_IDS = Object.freeze([
  'AudiencePLS',
  'ProductFABE',
  'ContentWorkOrder',
] as const);

export type ShaclShapeId = (typeof SHACL_SHAPE_IDS)[number];

export const RECALL_SHACL_SHAPE_IDS = Object.freeze([
  'MemberOriginMatrix',
  'DormantRecallPool',
  'AmountMetricBlocked',
  'PublicPayloadNoPII',
] as const);

export type RecallShaclShapeId = (typeof RECALL_SHACL_SHAPE_IDS)[number];

export const ALL_SHACL_SHAPE_IDS = Object.freeze([
  ...SHACL_SHAPE_IDS,
  ...RECALL_SHACL_SHAPE_IDS,
] as const);

export type AnyShaclShapeId = (typeof ALL_SHACL_SHAPE_IDS)[number];

export interface ShaclViolation {
  readonly path: string;
  readonly message: string;
  readonly severity: 'Violation' | 'Warning';
}

export interface ShaclValidationOutput {
  readonly conforms: boolean;
  readonly doa_contract_version: string;
  readonly violations: readonly ShaclViolation[];
}

export interface ListAssetsQuery {
  readonly domain?: 'product' | 'channel' | 'audience' | 'all';
  readonly include_incremental_status?: boolean;
}

export interface AudiencePortraitQuery {
  readonly entity_type: 'shop' | 'channel_account' | 'product';
  readonly entity_id: string;
  readonly view_mode?: 'seed' | 'sensitive';
}

export interface ProductFabeQuery {
  readonly product_id: string;
  readonly skc_id?: string | null;
  readonly include_reviews_sample?: boolean;
}

export interface StoreStockQuery {
  readonly product_id: string;
  readonly shop_ids?: readonly string[];
}

export interface BenefitVocabQuery {
  readonly pls_p2_role: string;
  readonly pls_l_focus?: string;
  readonly claim_a_pattern?: string;
}

export interface ChannelFabeOrderQuery {
  readonly channel_code: ChannelCode;
  readonly pls_s2_friction?: number;
}

export interface ShaclValidationQuery {
  readonly shape_id: AnyShaclShapeId;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** 只读 Provider 的方法名清单；写语义方法不得出现在该接口中（spec §5.4）。 */
export const UPSTREAM_READONLY_METHODS = Object.freeze([
  'listAssets',
  'getAudiencePortrait',
  'getProductFabeAndOps',
  'getStoreStockSnapshot',
  'lookupBenefitVocab',
  'getChannelFabeOrder',
  'validateShacl',
] as const);

export interface UpstreamReadonlyProvider {
  readonly contract: DdaContractSummary;
  listAssets(query: ListAssetsQuery): DdaListAssetsOutput;
  getAudiencePortrait(query: AudiencePortraitQuery): AudiencePortraitOutput;
  getProductFabeAndOps(query: ProductFabeQuery): ProductFabeAndOpsOutput;
  getStoreStockSnapshot(query: StoreStockQuery): StoreStockOutput;
  lookupBenefitVocab(query: BenefitVocabQuery): BenefitVocabOutput;
  getChannelFabeOrder(query: ChannelFabeOrderQuery): ChannelFabeOrderOutput;
  validateShacl(query: ShaclValidationQuery): ShaclValidationOutput;
}

export interface DdaListAssetsOutput {
  readonly contract_id: string;
  readonly version: string;
  readonly read_only: true;
  readonly assets: readonly DdaAssetSummary[];
  readonly incremental_gaps: readonly string[];
}