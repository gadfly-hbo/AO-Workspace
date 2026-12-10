/**
 * 合成运行态输入束查询（spec §6.2 / D2）。
 *
 * 输入束按模块组织，字面量在 `synthetic-data.ts`（覆盖率只排数据、不排逻辑）；
 * 本模块只做**按键查找与按请求顺序投影**，未知实体一律返回 `null`，
 * 绝不返回 0 / 固定分 / 占位伪装完整能力。
 */
import type {
  M1PlsPack,
  M1PortraitsByPlatform,
  M1ViewMode,
  M2ProductCard,
  M3Audience,
  M3Motivation,
  M4Candidate,
  M6Product,
  M7CandidateEntity,
  M7ObservedPortraitInput,
  M7PredictProduct,
  M7StoreMatch,
} from '@ao/core';
import {
  M1_RUNTIME_BUNDLES,
  M2_RUNTIME_BUNDLES,
  M3_RUNTIME_BUNDLES,
  M4_RUNTIME_BUNDLES,
  M5_RUNTIME_BUNDLES,
  M6_RUNTIME_BUNDLES,
  M7_RUNTIME_AUDIT_BUNDLES,
  M7_RUNTIME_CANDIDATE_ENTITIES,
  M7_RUNTIME_PREDICT_PRODUCTS,
} from './synthetic-data.js';

export type RuntimeEntityType = 'shop' | 'channel_account';

export interface M1RuntimeBundle {
  readonly entity_type: RuntimeEntityType;
  readonly entity_id: string;
  readonly portraits_by_platform: M1PortraitsByPlatform;
  /** PLS 包恒显式给出：无特征事实的实体为空包（内核如实标 `PLS_FEATURES_MISSING`，不编造）。 */
  readonly pls: Readonly<Partial<Record<M1ViewMode, M1PlsPack>>>;
}

export interface M2RuntimeBundle {
  readonly product: M2ProductCard;
}

export interface M3RuntimeBundle {
  readonly product: M2ProductCard;
  readonly audience: M3Audience;
  readonly motivation: M3Motivation;
}

export interface M4RuntimeBundle {
  readonly candidates: readonly M4Candidate[];
  /** 合成方案冻结的初始货盘（hydration 必须原样带入，不静默改成自动选款）。 */
  readonly selected_product_ids: readonly string[];
}

export interface M5RuntimeBundle {
  readonly product: M2ProductCard;
  readonly pls_code: string;
  readonly pls_s2_friction?: number;
  /** E1 轨好评词；E0 轨为空数组（不伪造 E1 证据）。 */
  readonly e1_positive_terms: readonly string[];
}

export interface M6RuntimeBundle {
  readonly product: M6Product;
  readonly v1_selling_points: readonly string[];
  readonly e1_positive_terms: readonly string[];
  readonly e1_negative_terms: readonly string[];
  readonly review_ref_counts: Readonly<Record<string, number>>;
}

export interface M7PredictRuntimeBundle {
  readonly products: readonly M7PredictProduct[];
  readonly candidate_entities: readonly M7CandidateEntity[];
}

export interface M7AuditRuntimeBundle {
  readonly product_id: string;
  readonly lifecycle_stage?: string;
  readonly distinct_buyer_uv: number;
  readonly stores?: readonly M7StoreMatch[];
  readonly observed_portrait?: M7ObservedPortraitInput;
}

export interface M1BundleQuery {
  readonly entity_type: RuntimeEntityType;
  readonly entity_id: string;
}

export interface M3BundleQuery {
  readonly entity_id: string;
  readonly product_id: string;
}

export interface M7PredictBundleQuery {
  readonly product_ids: readonly string[];
  readonly candidate_entity_ids: readonly string[];
}

/** 运行态 hydration 的输入束来源；未知实体一律 `null`（Fail-Closed 由 hydration 承担）。 */
export interface RuntimeBundleSource {
  readonly getM1Bundle: (query: M1BundleQuery) => M1RuntimeBundle | null;
  readonly getM2Bundle: (productId: string) => M2RuntimeBundle | null;
  readonly getM3Bundle: (query: M3BundleQuery) => M3RuntimeBundle | null;
  readonly getM4Bundle: (entityId: string) => M4RuntimeBundle | null;
  readonly getM5Bundle: (productId: string) => M5RuntimeBundle | null;
  readonly getM6Bundle: (productId: string) => M6RuntimeBundle | null;
  readonly getM7PredictBundle: (query: M7PredictBundleQuery) => M7PredictRuntimeBundle | null;
  readonly getM7AuditBundle: (productId: string) => M7AuditRuntimeBundle | null;
}

function pickM1Bundle(query: M1BundleQuery): M1RuntimeBundle | null {
  return (
    M1_RUNTIME_BUNDLES.find(
      (bundle) =>
        bundle.entity_type === query.entity_type && bundle.entity_id === query.entity_id,
    ) ?? null
  );
}

function pickM2Bundle(productId: string): M2RuntimeBundle | null {
  return M2_RUNTIME_BUNDLES.find((bundle) => bundle.product_id === productId) ?? null;
}

function pickM3Bundle(query: M3BundleQuery): M3RuntimeBundle | null {
  return (
    M3_RUNTIME_BUNDLES.find(
      (bundle) => bundle.entity_id === query.entity_id && bundle.product_id === query.product_id,
    ) ?? null
  );
}

function pickM4Bundle(entityId: string): M4RuntimeBundle | null {
  return M4_RUNTIME_BUNDLES.find((bundle) => bundle.entity_id === entityId) ?? null;
}

function pickM5Bundle(productId: string): M5RuntimeBundle | null {
  return M5_RUNTIME_BUNDLES.find((bundle) => bundle.product_id === productId) ?? null;
}

function pickM6Bundle(productId: string): M6RuntimeBundle | null {
  return M6_RUNTIME_BUNDLES.find((bundle) => bundle.product_id === productId) ?? null;
}

function pickM7PredictBundle(query: M7PredictBundleQuery): M7PredictRuntimeBundle | null {
  const products: M7PredictProduct[] = [];
  for (const productId of query.product_ids) {
    const product = M7_RUNTIME_PREDICT_PRODUCTS.find((entry) => entry.product_id === productId);
    if (product === undefined) return null;
    products.push(product);
  }
  const candidateEntities: M7CandidateEntity[] = [];
  for (const entityId of query.candidate_entity_ids) {
    const entity = M7_RUNTIME_CANDIDATE_ENTITIES.find((entry) => entry.entity_id === entityId);
    if (entity === undefined) return null;
    candidateEntities.push(entity);
  }
  return Object.freeze({
    products: Object.freeze(products),
    candidate_entities: Object.freeze(candidateEntities),
  });
}

function pickM7AuditBundle(productId: string): M7AuditRuntimeBundle | null {
  return M7_RUNTIME_AUDIT_BUNDLES.find((bundle) => bundle.product_id === productId) ?? null;
}

/** 默认合成输入束来源：键控规范合成 ID，未知 id 返回 `null`。 */
export function createSyntheticRuntimeBundleSource(): RuntimeBundleSource {
  return Object.freeze({
    getM1Bundle: pickM1Bundle,
    getM2Bundle: pickM2Bundle,
    getM3Bundle: pickM3Bundle,
    getM4Bundle: pickM4Bundle,
    getM5Bundle: pickM5Bundle,
    getM6Bundle: pickM6Bundle,
    getM7PredictBundle: pickM7PredictBundle,
    getM7AuditBundle: pickM7AuditBundle,
  });
}