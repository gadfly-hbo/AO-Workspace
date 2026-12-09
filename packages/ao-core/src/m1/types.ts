import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M1EntityType = 'shop' | 'channel_account';
export type M1Platform = 'tmall' | 'douyin' | 'jd';
export type M1Dimension = 'age' | 'sex' | 'ios' | 'province';
export type M1Light = 'green' | 'yellow' | 'red' | 'na';
export type M1GateStatus = 'full' | 'degraded' | 'proxy' | 'unsupported';
export type M1ViewMode = 'seed' | 'sensitive';
export type M1WarningCode =
  | 'UNSUPPORTED_ENTITY'
  | 'PROXY_SCORE_DISABLED'
  | 'DEGRADED_DIMENSION_WEIGHTED'
  | 'PLS_FEATURES_MISSING'
  | 'PLS_GENE_MISSING';
export type M1DegradedDimension = M1Dimension | `${M1Platform}_missing`;

export interface M1Portrait {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly ios_ratio: number;
  readonly top1_province: string;
  readonly top1_province_ratio: number;
  readonly top_tags?: readonly string[];
}

export type M1PortraitsByPlatform = Readonly<Partial<Record<M1Platform, M1Portrait>>>;

export interface M1PlatformLights {
  readonly age_light: M1Light;
  readonly sex_light: M1Light;
  readonly ios_light: M1Light;
  readonly province_light: M1Light;
}

export interface M1GateResult {
  readonly gate_status: M1GateStatus;
  readonly allow_enter_m3: boolean;
  readonly platform_lights: M1PlatformLights;
  readonly available_platforms: readonly M1Platform[];
  readonly removed_platforms: readonly M1Platform[];
  readonly degraded_dimensions: readonly M1DegradedDimension[];
  readonly warning_codes: readonly M1WarningCode[];
}

export interface M1JdP3Features {
  readonly very_high: number;
  readonly high: number;
  readonly mid: number;
  readonly low: number;
  readonly house_tgi?: number;
  readonly plus_tgi?: number;
}

export interface M1JdS1Features {
  readonly promo_extreme_or_high: number;
  readonly promo_mid: number;
  readonly coupon_modifier: number;
}

export interface M1JdS2Features {
  readonly review_extreme: number;
  readonly review_high: number;
  readonly review_mid: number;
  readonly impulse_ratio: number;
  readonly impulse_tgi: number;
}

export interface M1TmallP3Features {
  readonly l1: number;
  readonly l2: number;
  readonly l3: number;
  readonly l4: number;
  readonly l5: number;
}

export interface M1TmallS1Features {
  readonly discount_high: number;
  readonly discount_mid: number;
}

export interface M1DouyinP3Features {
  readonly high: number;
  readonly mid: number;
  readonly low: number;
  readonly annual_spend_over_1000: number;
}

export interface M1PlsFeaturePack {
  readonly jd?: Readonly<{
    p3?: M1JdP3Features;
    s1?: M1JdS1Features;
    s2?: M1JdS2Features;
  }>;
  readonly tmall?: Readonly<{
    p3?: M1TmallP3Features;
    s1?: M1TmallS1Features;
  }>;
  readonly douyin?: Readonly<{
    p3?: M1DouyinP3Features;
  }>;
}

export type M1PlsGeneCategory = 'static' | 'transaction';

export interface M1PlsGene {
  readonly drawer: M1Drawer;
  readonly platform: M1Platform;
  readonly label: string;
  readonly ratio: number;
  readonly tgi: number;
  readonly category: M1PlsGeneCategory;
}

export interface M1PlsPack {
  readonly features?: M1PlsFeaturePack;
  readonly genes?: readonly M1PlsGene[];
}

export interface M1Input {
  readonly entity_type: M1EntityType;
  readonly entity_id: string;
  readonly portraits_by_platform: M1PortraitsByPlatform;
  readonly pls?: Readonly<Partial<Record<M1ViewMode, M1PlsPack>>>;
  readonly view_mode?: M1ViewMode;
  readonly persist_snapshot?: boolean;
  readonly assessed_by?: string;
}

export interface M1Deps {
  readonly traceability: TraceabilityInput;
  readonly store?: RuntimeStore;
  readonly now?: () => Date;
  readonly nextAssessmentId?: () => string;
}

export interface M1CrossPlatformScores {
  readonly s_p3: number;
  readonly s_s1: number;
  readonly s_s2_friction: number;
}

export type M1Drawer = 'P1' | 'P2' | 'P3' | 'L1' | 'L2' | 'L3' | 'S1' | 'S2' | 'S3';

export interface M1PlsDrawerGene {
  readonly label: string;
  readonly significance: number;
  readonly category: M1PlsGeneCategory;
  readonly representative: boolean;
}

export type M1PlsDrawerGenes = Readonly<
  Record<M1Drawer, readonly M1PlsDrawerGene[]>
>;

export interface M1ConflictOverrideTrace {
  readonly entity_id: string;
  readonly static_fact_platform: M1Platform;
  readonly static_tag_label: string;
  readonly transaction_fact_platform: M1Platform;
  readonly transaction_tag_label: string;
  readonly override_rule: 'transaction_behavior_overrides_static_prediction';
  readonly note: string;
}

export type M1Assessment = Readonly<{
  assessment_id: string;
  entity_type: M1EntityType;
  entity_id: string;
  view_mode: M1ViewMode;
  gate_status: M1GateStatus;
  allow_enter_m3: boolean;
  platform_lights: M1PlatformLights;
  available_platforms: readonly M1Platform[];
  removed_platforms: readonly M1Platform[];
  degraded_dimensions: readonly M1DegradedDimension[];
  warning_codes: readonly M1WarningCode[];
  cross_platform_scores: M1CrossPlatformScores | null;
  pls_code: string | null;
  pls_drawer_genes: M1PlsDrawerGenes | null;
  conflict_override_trace: readonly M1ConflictOverrideTrace[];
  assessed_at: string;
  assessed_by: string | null;
}>;

export type M1AssessmentData = M1Assessment &
  Readonly<{
    s_p3: number | null;
    s_s1: number | null;
    s_fric: number | null;
    rule_version: string;
  }>;
