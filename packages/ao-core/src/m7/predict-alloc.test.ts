import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_07 } from '../fixtures/mock-07.js';
import { SYNTHETIC_EXTERNAL_MODEL_VERSION } from '../fixtures/synthetic.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { M7KernelError, predictChannelAllocation } from './index.js';
import type {
  M7AllocationPlan,
  M7CandidateEntity,
  M7ExternalPortraitProvider,
  M7InferencePrediction,
  M7InferenceRequest,
  M7InferenceResponse,
  M7KernelErrorCode,
  M7LedgerData,
  M7PortraitNumericVector,
  M7PredictDeps,
  M7PredictInput,
  M7PredictProduct,
} from './index.js';

const NOW = '2026-12-10T08:00:00.000Z';
const GENERATED_AT = '2026-12-10T07:59:59.000Z';
const TABLE = 'ao_transfer_allocation_ledger' as const;
const MODEL_VERSION = 'ao-external-portrait-MOCK-v0.1.0';
const PRODUCT_ID = 'PROD-SYN-M7A-001';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.1',
  dda_snapshot_id: 'SNAP-SYN-M7A-001',
  doa_contract_version: '1.0.0',
} as const;
const PLAN_KEYS = [
  'request_id',
  'external_model_version',
  'feature_scope',
  'recommendations',
  'unpredicted_products',
  'persisted_ledger_count',
] as const;
const RECOMMENDATION_KEYS = [
  'product_id',
  'predicted_pls_code',
  'target_entity_id',
  'match_score',
  'priority_tier',
  'suggested_initial_alloc_ratio',
  'ledger_id',
] as const;
const LEDGER_KEYS = [
  'ledger_id',
  'path_type',
  'product_id',
  'request_id',
  'predicted_at',
  'predicted_pls_code',
  'prediction_confidence',
  'predicted_portrait_json',
  'external_model_version',
  'feature_scope',
  'source_shop_id',
  'target_shop_or_account_id',
  'buyer_uv_at_eval',
  'match_score_source',
  'match_score_target',
  'match_delta',
  'source_stock_qty',
  'suggested_qty',
  'suggested_alloc_ratio',
  'priority_tier',
  'decision_status',
  'decision_note',
  'decided_by',
  'decided_at',
] as const;
const PORTRAIT_KEYS = [
  'age_le30',
  'age_31_40',
  'age_ge41',
  'female_ratio',
  's_p3_score',
  's_s1_score',
  's_fric_score',
  'top_l_genes',
] as const;

type SuccessfulPrediction = Extract<M7InferencePrediction, { readonly status: 'ok' }>;
type ResponseTransform = (response: M7InferenceResponse) => unknown;

interface ScriptedProviderOptions {
  readonly predictions?: Readonly<Record<string, M7InferencePrediction>>;
  readonly modelVersion?: string;
  readonly generatedAt?: string;
  readonly mode?: 'ok' | 'throw' | 'reject' | 'hang';
  readonly failure?: unknown;
  readonly transformResponse?: ResponseTransform;
}

interface ScriptedProvider extends M7ExternalPortraitProvider {
  readonly requests: M7InferenceRequest[];
  readonly callCount: number;
}

function validVector(): M7PortraitNumericVector {
  return {
    age_le30: 0.4,
    age_31_40: 0.35,
    age_ge41: 0.25,
    female_ratio: 0.7,
    s_p3_score: 65,
    s_s1_score: 55,
    s_fric_score: 45,
  };
}

function validProduct(overrides: Partial<M7PredictProduct> = {}): M7PredictProduct {
  return {
    product_id: PRODUCT_ID,
    lifecycle_stage: 'pre_launch',
    tag_price: 899,
    product_season: '26Q4',
    objective_attrs: {
      fabric: '合成·高密防风面料',
      silhouette: '合成·短款直筒版型',
    },
    selling_points: ['合成·轻暖', '合成·易打理'],
    ...overrides,
  };
}

function validEntity(entityId = 'SHOP-SYN-M7A-001'): M7CandidateEntity {
  return { entity_id: entityId, portrait_vector: validVector() };
}

function okPrediction(productId = PRODUCT_ID): SuccessfulPrediction {
  return {
    product_id: productId,
    status: 'ok',
    predicted_pls_code: 'P[合成通勤]×L[合成轻暖]×S[合成新品]',
    predicted_pls_vector: {
      ...validVector(),
      top_l_genes: ['L1-合成通勤', 'L2-合成轻暖', 'L3-合成新品'],
    },
    confidence: 0.87,
  };
}

function rejectedPrediction(productId = PRODUCT_ID): M7InferencePrediction {
  return {
    product_id: productId,
    status: 'rejected_missing_features',
    confidence: 0,
  };
}

function makeResponse(
  request: M7InferenceRequest,
  options: ScriptedProviderOptions = {},
): M7InferenceResponse {
  return {
    request_id: request.request_id,
    external_model_version: options.modelVersion ?? MODEL_VERSION,
    generated_at: options.generatedAt ?? GENERATED_AT,
    predictions: request.products.map((product) =>
      options.predictions?.[product.product_id] ?? okPrediction(product.product_id)),
  };
}

function scriptedProvider(options: ScriptedProviderOptions = {}): ScriptedProvider {
  const requests: M7InferenceRequest[] = [];
  return {
    requests,
    get callCount(): number {
      return requests.length;
    },
    infer(request: M7InferenceRequest): Promise<M7InferenceResponse> {
      requests.push(request);
      if (options.mode === 'throw') throw options.failure ?? new Error('合成同步失败');
      if (options.mode === 'reject') return Promise.reject(options.failure ?? new Error('合成异步失败'));
      if (options.mode === 'hang') return new Promise<M7InferenceResponse>(() => {});
      const response = makeResponse(request, options);
      const transformed = options.transformResponse === undefined
        ? response
        : options.transformResponse(response);
      return Promise.resolve(transformed as M7InferenceResponse);
    },
  };
}

function validInput(
  products: readonly M7PredictProduct[] = [validProduct()],
  candidateEntities: readonly M7CandidateEntity[] = [validEntity()],
): M7PredictInput {
  return { products, candidate_entities: candidateEntities, persist_ledger: false };
}

function nextLedgerIds(...ids: readonly string[]): () => string {
  let index = 0;
  return () => ids[index++] ?? `LEDGER-SYN-M7A-${String(index).padStart(4, '0')}`;
}

function withoutKey<T>(value: T, key: string): T {
  return Object.fromEntries(
    Object.entries(value as object).filter(([name]) => name !== key),
  ) as T;
}

function asInput(value: unknown): M7PredictInput {
  return value as M7PredictInput;
}

function dataOf<T>(envelope: AoEnvelope<T>): T {
  if (!envelope.ok) throw new Error(`期望 M7 成功信封，实际得到 ${envelope.error.code}`);
  return envelope.data;
}

async function expectCode(
  promise: Promise<unknown>,
  code: M7KernelErrorCode,
): Promise<M7KernelError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(M7KernelError);
    expect(error).toMatchObject({ name: 'M7KernelError', code });
    return error as M7KernelError;
  }
  throw new Error(`期望 rejected promise 携带 ${code}`);
}

function entityForScore(entityId: string, score: number): M7CandidateEntity {
  const cosine = score / 100;
  return {
    entity_id: entityId,
    portrait_vector: {
      age_le30: cosine,
      age_31_40: Math.sqrt(1 - cosine * cosine),
      age_ge41: 0,
      female_ratio: 0,
      s_p3_score: 0,
      s_s1_score: 0,
      s_fric_score: 0,
    },
  };
}

function unitPrediction(productId = PRODUCT_ID): SuccessfulPrediction {
  return {
    ...okPrediction(productId),
    predicted_pls_vector: {
      age_le30: 1,
      age_31_40: 0,
      age_ge41: 0,
      female_ratio: 0,
      s_p3_score: 0,
      s_s1_score: 0,
      s_fric_score: 0,
      top_l_genes: ['L1-合成通勤', 'L2-合成轻暖', 'L3-合成新品'],
    },
  };
}

type StoreOverrides = Partial<Pick<RuntimeStore, 'insert' | 'transaction'>>;
type StoreOverrideFactory = (target: RuntimeStore) => StoreOverrides;

function facade(target: RuntimeStore, overrideFactory: StoreOverrideFactory): RuntimeStore {
  const proxyTarget = { dbPath: target.dbPath, events: target.events } as RuntimeStore;
  return new Proxy(proxyTarget, {
    get(_object, property) {
      if (property === 'transaction') {
        return (fn: (tx: RuntimeStore) => unknown): unknown => {
          const override = overrideFactory(target).transaction;
          if (override !== undefined) return override(fn as never);
          return target.transaction((tx) => fn(facade(tx, overrideFactory)) as never);
        };
      }
      const overrides = overrideFactory(target);
      if (Reflect.has(overrides, property)) return Reflect.get(overrides, property);
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

let root: string;
let store: RuntimeStore;
let stores: RuntimeStore[];
let events: RuntimeMutatedEvent[];

function openStore(path = join(root, 'runtime', 'runtime.db')): RuntimeStore {
  const opened = openRuntimeStore({
    dbPath: path,
    extraRepoRoots: [],
    now: () => new Date(NOW),
  });
  stores.push(opened);
  return opened;
}

function makeDeps(
  externalModel: M7ExternalPortraitProvider = scriptedProvider(),
  target: RuntimeStore | null = store,
): M7PredictDeps {
  return {
    traceability: TRACEABILITY_INPUT,
    externalModel,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(NOW),
    nextRequestId: () => 'REQ-PRED-SYN-M7A-0001',
    nextLedgerId: nextLedgerIds(),
  };
}

function predict(
  input: M7PredictInput = validInput(),
  deps: M7PredictDeps = makeDeps(),
): Promise<AoEnvelope<M7AllocationPlan>> {
  return predictChannelAllocation(input, deps);
}

function expectNoSideEffects(): void {
  expect(store.list(TABLE)).toEqual([]);
  expect(events).toEqual([]);
}

function expectDeepFrozen(value: unknown): void {
  if (value === null || typeof value !== 'object') return;
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value)) expectDeepFrozen(nested);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m7a-kernel-'));
  stores = [];
  store = openStore();
  events = [];
  store.events.subscribe((event) => events.push(event));
});

afterEach(() => {
  for (const opened of stores) opened.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M7 路径 A 请求白名单与脚本化 Provider（AO-M7-01 / AO-M7-02 / R22 / R42）', () => {
  it('请求键序与 PRD 一致，完整商品卡的上市后字段不进入序列化请求', async () => {
    const provider = scriptedProvider();
    const fullProductCard = {
      ...validProduct(),
      product_name: '合成·完整商品卡',
      review_stats: { valid_review_count: 99, valid_positive_count: 88 },
      ops_snapshot: { sell_through_rate: 0.9, available_stock_qty: 500 },
      distinct_buyer_uv: 9999,
      inventory_qty: 500,
    };
    const envelope = await predict(validInput([fullProductCard]), makeDeps(provider));
    const result = dataOf(envelope);
    expect(envelope.ok).toBe(true);
    expect(result.request_id).toBe('REQ-PRED-SYN-M7A-0001');
    expect(provider.requests).toHaveLength(1);
    const request = provider.requests[0]!;
    expect(Object.keys(request)).toEqual(['request_id', 'dda_snapshot_id', 'feature_scope', 'products']);
    expect(Object.keys(request.products[0]!)).toEqual([
      'product_id',
      'product_season',
      'tag_price',
      'objective_attrs',
      'selling_points',
    ]);
    expect(request).toEqual({
      request_id: 'REQ-PRED-SYN-M7A-0001',
      dda_snapshot_id: 'SNAP-SYN-M7A-001',
      feature_scope: 'pre_launch_only',
      products: [{
        product_id: PRODUCT_ID,
        product_season: '26Q4',
        tag_price: 899,
        objective_attrs: {
          fabric: '合成·高密防风面料',
          silhouette: '合成·短款直筒版型',
        },
        selling_points: ['合成·轻暖', '合成·易打理'],
      }],
    });
    const serialized = JSON.stringify(request);
    for (const forbidden of [
      'lifecycle_stage',
      'review_stats',
      'ops_snapshot',
      'distinct_buyer_uv',
      'inventory_qty',
      'available_stock_qty',
      'sell_through_rate',
      'valid_review_count',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expectNoSideEffects();
  });

  it.each([
    ['缺省', withoutKey(validProduct(), 'selling_points'), false],
    ['空数组', validProduct({ selling_points: [] }), false],
    ['非空数组', validProduct({ selling_points: ['合成·唯一卖点'] }), true],
  ] as const)('selling_points %s 按四种字面情形构造请求', async (_name, product, present) => {
    const provider = scriptedProvider();
    await predict(validInput([product]), makeDeps(provider));
    const requestProduct = provider.requests[0]!.products[0]!;
    expect(Object.hasOwn(requestProduct, 'selling_points')).toBe(present);
    if (present) expect(requestProduct.selling_points).toEqual(['合成·唯一卖点']);
  });

  it('脚本化 Provider 的 infer 返回 Promise，且能预置响应并记录请求', async () => {
    const provider = scriptedProvider();
    const request: M7InferenceRequest = {
      request_id: 'REQ-PRED-SYN-DIRECT',
      dda_snapshot_id: 'SNAP-SYN-M7A-001',
      feature_scope: 'pre_launch_only',
      products: [],
    };
    const returned = provider.infer(request);
    expect(returned).toBeInstanceOf(Promise);
    await expect(returned).resolves.toMatchObject({ request_id: request.request_id });
    expect(provider.callCount).toBe(1);
    expect(provider.requests[0]).toBe(request);
  });

  it.each([
    ['空白项', ['合成·有效', '  ']],
    ['非字符串项', ['合成·有效', 7]],
    ['非数组', '合成·卖点'],
  ])('selling_points 含%s 时抛 M7_INPUT_INVALID，未调用模型且零副作用', async (_name, sellingPoints) => {
    const provider = scriptedProvider();
    await expectCode(predict(
      asInput(validInput([validProduct({ selling_points: sellingPoints as never })])),
      makeDeps(provider),
    ), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it.each(['icebreak', 'scale', 'clearance'])('生命周期 %s 抛 M7_PRODUCT_NOT_PRE_LAUNCH，未调用模型', async (stage) => {
    const provider = scriptedProvider();
    await expectCode(predict(
      validInput([validProduct({ lifecycle_stage: stage })]),
      makeDeps(provider),
    ), 'M7_PRODUCT_NOT_PRE_LAUNCH');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });
});

describe('M7 外部模型失败与超时（AO-M7-03 / R21）', () => {
  it('未提供 Provider 抛 M7_EXTERNAL_MODEL_REQUIRED，零副作用', async () => {
    const deps = { ...makeDeps(), externalModel: undefined } as unknown as M7PredictDeps;
    await expectCode(predict(validInput(), deps), 'M7_EXTERNAL_MODEL_REQUIRED');
    expectNoSideEffects();
  });

  it('Provider 同步抛错时保留原始 cause，零副作用', async () => {
    const cause = new Error('合成同步不可用');
    const provider = scriptedProvider({ mode: 'throw', failure: cause });
    const error = await expectCode(predict(validInput(), makeDeps(provider)), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(error.cause).toBe(cause);
    expect(provider.callCount).toBe(1);
    expectNoSideEffects();
  });

  it('Provider reject 时保留原始 cause，零副作用', async () => {
    const cause = new Error('合成异步不可用');
    const provider = scriptedProvider({ mode: 'reject', failure: cause });
    const error = await expectCode(predict(validInput(), makeDeps(provider)), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(error.cause).toBe(cause);
    expectNoSideEffects();
  });

  it('挂起超过注入超时时抛 M7_EXTERNAL_MODEL_UNAVAILABLE 并保留超时 cause', async () => {
    const provider = scriptedProvider({ mode: 'hang' });
    const deps = { ...makeDeps(provider), timeoutMs: 10 };
    const error = await expectCode(predict(validInput(), deps), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(error.cause).toBeInstanceOf(Error);
    expect((error.cause as Error).message).toContain('10');
    expectNoSideEffects();
  });

  it('Provider 以非 Error 值（null）失败时仍抛 M7_EXTERNAL_MODEL_UNAVAILABLE，原始值保留为 cause', async () => {
    const rejecting = { infer: () => Promise.reject(null) } as unknown as M7ExternalPortraitProvider;
    const rejected = await expectCode(predict(validInput(), makeDeps(rejecting)), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(rejected.cause).toBeNull();
    const throwing = {
      infer: (): Promise<M7InferenceResponse> => {
        throw null;
      },
    } as unknown as M7ExternalPortraitProvider;
    await expectCode(predict(validInput(), makeDeps(throwing)), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expectNoSideEffects();
  });

  it('超时后的迟到 reject 被丢弃且不形成未处理拒绝', async () => {
    const lateCause = new Error('合成迟到拒绝');
    let rejectLate: ((reason: unknown) => void) | undefined;
    const provider: M7ExternalPortraitProvider = {
      infer: () => new Promise<M7InferenceResponse>((_resolve, reject) => {
        rejectLate = reject;
      }),
    };
    const deps = { ...makeDeps(provider), timeoutMs: 5 };
    const error = await expectCode(predict(validInput(), deps), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(error.cause).not.toBe(lateCause);
    rejectLate!(lateCause);
    await Promise.resolve();
    await Promise.resolve();
    expectNoSideEffects();
  });
});

describe('M7 外部响应严格校验（AO-M7-04 / R23 / R24）', () => {
  const responseCases: readonly (readonly [string, ResponseTransform])[] = [
    ['响应不是普通对象', () => null],
    ['request_id 不一致', (response) => ({ ...response, request_id: 'REQ-OTHER' })],
    ['external_model_version 空白', (response) => ({ ...response, external_model_version: ' ' })],
    ['generated_at 不可解析', (response) => ({ ...response, generated_at: 'not-a-date' })],
    ['predictions 非数组', (response) => ({ ...response, predictions: {} })],
    ['缺款', (response) => ({ ...response, predictions: [] })],
    ['多出款', (response) => ({ ...response, predictions: [okPrediction(), okPrediction('PROD-SYN-EXTRA')] })],
    ['重复款', (response) => ({ ...response, predictions: [okPrediction(), okPrediction()] })],
    ['款集合不符', (response) => ({ ...response, predictions: [okPrediction('PROD-SYN-OTHER')] })],
    ['prediction 非普通对象', (response) => ({ ...response, predictions: [null] })],
    ['status 非法', (response) => ({ ...response, predictions: [{ ...okPrediction(), status: 'unknown' }] })],
    ['confidence 小于 0', (response) => ({ ...response, predictions: [{ ...okPrediction(), confidence: -0.01 }] })],
    ['confidence 大于 1', (response) => ({ ...response, predictions: [{ ...okPrediction(), confidence: 1.01 }] })],
    ['confidence 非有限数', (response) => ({ ...response, predictions: [{ ...okPrediction(), confidence: Number.NaN }] })],
    ['ok 款缺 predicted_pls_code', (response) => ({ ...response, predictions: [withoutKey(okPrediction(), 'predicted_pls_code')] })],
    ['predicted_pls_code 空白', (response) => ({ ...response, predictions: [{ ...okPrediction(), predicted_pls_code: ' ' }] })],
    ['向量缺维', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: withoutKey(okPrediction().predicted_pls_vector, 'age_le30') }],
    })],
    ['占比维越界', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, female_ratio: 1.01 } }],
    })],
    ['评分维越界', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, s_p3_score: -0.01 } }],
    })],
    ['向量数值非有限数', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, s_s1_score: Number.POSITIVE_INFINITY } }],
    })],
    ['预测向量全零', (response) => ({
      ...response,
      predictions: [{
        ...okPrediction(),
        predicted_pls_vector: {
          age_le30: 0,
          age_31_40: 0,
          age_ge41: 0,
          female_ratio: 0,
          s_p3_score: 0,
          s_s1_score: 0,
          s_fric_score: 0,
          top_l_genes: ['L1-合成一', 'L2-合成二', 'L3-合成三'],
        },
      }],
    })],
    ['top_l_genes 缺失', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: withoutKey(okPrediction().predicted_pls_vector, 'top_l_genes') }],
    })],
    ['top_l_genes 不足 3 个', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, top_l_genes: ['L1-合成一', 'L2-合成二'] } }],
    })],
    ['top_l_genes 含空白', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, top_l_genes: ['L1-合成一', ' ', 'L3-合成三'] } }],
    })],
    ['top_l_genes 重复', (response) => ({
      ...response,
      predictions: [{ ...okPrediction(), predicted_pls_vector: { ...okPrediction().predicted_pls_vector, top_l_genes: ['L1-合成一', 'L1-合成一', 'L3-合成三'] } }],
    })],
  ];

  it.each(responseCases)('%s 抛 M7_EXTERNAL_RESPONSE_INVALID，零写入零广播', async (_name, transformResponse) => {
    const provider = scriptedProvider({ transformResponse });
    await expectCode(predict(validInput(), makeDeps(provider)), 'M7_EXTERNAL_RESPONSE_INVALID');
    expectNoSideEffects();
  });

  it('调用方溯源模型版本与响应不一致时抛 M7_EXTERNAL_RESPONSE_INVALID', async () => {
    const deps = {
      ...makeDeps(),
      traceability: { ...TRACEABILITY_INPUT, external_model_version: 'ao-external-portrait-MOCK-other' },
    };
    await expectCode(predict(validInput(), deps), 'M7_EXTERNAL_RESPONSE_INVALID');
    expectNoSideEffects();
  });

  it.each([undefined, null, MODEL_VERSION])('调用方模型版本为 %s 时响应版本通过校验并写入溯源', async (version) => {
    const deps = {
      ...makeDeps(),
      traceability: {
        ...TRACEABILITY_INPUT,
        ...(version === undefined ? {} : { external_model_version: version }),
      },
    };
    const envelope = await predict(validInput(), deps);
    expect(dataOf(envelope).external_model_version).toBe(MODEL_VERSION);
    expect(envelope.traceability.external_model_version).toBe(MODEL_VERSION);
  });

  it('响应顶层、款与向量的未知键被忽略，不影响合法结论', async () => {
    const provider = scriptedProvider({
      transformResponse: (response) => ({
        ...response,
        future_top_level: true,
        predictions: response.predictions.map((prediction) => ({
          ...prediction,
          future_prediction_field: 1,
          predicted_pls_vector: {
            ...okPrediction().predicted_pls_vector,
            future_vector_field: 2,
          },
        })),
      }),
    });
    const result = dataOf(await predict(validInput(), makeDeps(provider)));
    expect(result.recommendations).toHaveLength(1);
    expectNoSideEffects();
  });
});

describe('M7 匹配分、优先级与最大余额分货（AO-M7-05 / AO-M7-06 / R15-R17）', () => {
  it('候选实体零向量在调用模型前抛 M7_INPUT_INVALID，零副作用（AO-M7-05 / AO-M7-15 / R43①）', async () => {
    const provider = scriptedProvider();
    const zeroEntity: M7CandidateEntity = {
      entity_id: 'SHOP-SYN-ZERO',
      portrait_vector: {
        age_le30: 0,
        age_31_40: 0,
        age_ge41: 0,
        female_ratio: 0,
        s_p3_score: 0,
        s_s1_score: 0,
        s_fric_score: 0,
      },
    };
    await expectCode(predict(validInput([validProduct()], [zeroEntity]), makeDeps(provider)), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it('候选实体零向量与其他合法候选并存时同样在调用模型前整体拒绝', async () => {
    const provider = scriptedProvider();
    const zeroEntity: M7CandidateEntity = {
      entity_id: 'SHOP-SYN-ZERO',
      portrait_vector: {
        age_le30: 0,
        age_31_40: 0,
        age_ge41: 0,
        female_ratio: 0,
        s_p3_score: 0,
        s_s1_score: 0,
        s_fric_score: 0,
      },
    };
    await expectCode(
      predict(validInput([validProduct()], [validEntity(), zeroEntity]), makeDeps(provider)),
      'M7_INPUT_INVALID',
    );
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it('69 / 70 与 44 / 45 边界按整数分档，比例只分给不低于 45 的候选', async () => {
    const entities = [
      entityForScore('SHOP-SYN-69', 69),
      entityForScore('SHOP-SYN-70', 70),
      entityForScore('SHOP-SYN-44', 44),
      entityForScore('SHOP-SYN-45', 45),
    ];
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: unitPrediction() } });
    const result = dataOf(await predict(validInput([validProduct()], entities), makeDeps(provider)));
    expect(result.recommendations.map((entry) => [entry.target_entity_id, entry.match_score, entry.priority_tier])).toEqual([
      ['SHOP-SYN-70', 70, 'S'],
      ['SHOP-SYN-69', 69, 'A'],
      ['SHOP-SYN-45', 45, 'A'],
      ['SHOP-SYN-44', 44, 'B'],
    ]);
    expect(result.recommendations.map((entry) => entry.suggested_initial_alloc_ratio)).toEqual([
      0.3804,
      0.375,
      0.2446,
      0,
    ]);
    expect(result.recommendations.reduce((sum, entry) => sum + entry.suggested_initial_alloc_ratio, 0)).toBeCloseTo(1);
  });

  it('手算例 [80,40,60,10] 在输出顺序下比例为 [0.5714,0.4286,0,0]', async () => {
    const entities = [
      entityForScore('SHOP-SYN-80', 80),
      entityForScore('SHOP-SYN-40', 40),
      entityForScore('SHOP-SYN-60', 60),
      entityForScore('SHOP-SYN-10', 10),
    ];
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: unitPrediction() } });
    const result = dataOf(await predict(validInput([validProduct()], entities), makeDeps(provider)));
    expect(result.recommendations.map((entry) => entry.match_score)).toEqual([80, 60, 40, 10]);
    expect(result.recommendations.map((entry) => entry.suggested_initial_alloc_ratio)).toEqual([
      0.5714,
      0.4286,
      0,
      0,
    ]);
  });

  it('手算例 [100,100,100] 小数并列时余数给输出下标最小者', async () => {
    const entities = ['SHOP-SYN-A', 'SHOP-SYN-B', 'SHOP-SYN-C'].map((id) => entityForScore(id, 100));
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: unitPrediction() } });
    const result = dataOf(await predict(validInput([validProduct()], entities), makeDeps(provider)));
    expect(result.recommendations.map((entry) => entry.suggested_initial_alloc_ratio)).toEqual([
      0.3334,
      0.3333,
      0.3333,
    ]);
    expect(result.recommendations.reduce((sum, entry) => sum + entry.suggested_initial_alloc_ratio, 0)).toBeCloseTo(1);
  });

  it('无不低于 45 分候选时全部比例为 0', async () => {
    const entities = [entityForScore('SHOP-SYN-44', 44), entityForScore('SHOP-SYN-0', 0)];
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: unitPrediction() } });
    const result = dataOf(await predict(validInput([validProduct()], entities), makeDeps(provider)));
    expect(result.recommendations.map((entry) => entry.suggested_initial_alloc_ratio)).toEqual([0, 0]);
  });

  it('排序先保持商品输入顺序，再按分数降序与 entity_id 逐码点升序', async () => {
    const first = validProduct({ product_id: 'PROD-SYN-FIRST' });
    const second = validProduct({ product_id: 'PROD-SYN-SECOND' });
    const entities = [
      entityForScore('SHOP-SYN-LOW', 45),
      entityForScore('SHOP-SYN-\u{10000}', 100),
      entityForScore('SHOP-SYN-\u{E000}', 100),
    ];
    const provider = scriptedProvider({
      predictions: {
        'PROD-SYN-FIRST': unitPrediction('PROD-SYN-FIRST'),
        'PROD-SYN-SECOND': unitPrediction('PROD-SYN-SECOND'),
      },
      transformResponse: (response) => ({ ...response, predictions: [...response.predictions].reverse() }),
    });
    const result = dataOf(await predict(validInput([first, second], entities), makeDeps(provider)));
    expect(result.recommendations.map((entry) => [entry.product_id, entry.target_entity_id])).toEqual([
      ['PROD-SYN-FIRST', 'SHOP-SYN-\u{E000}'],
      ['PROD-SYN-FIRST', 'SHOP-SYN-\u{10000}'],
      ['PROD-SYN-FIRST', 'SHOP-SYN-LOW'],
      ['PROD-SYN-SECOND', 'SHOP-SYN-\u{E000}'],
      ['PROD-SYN-SECOND', 'SHOP-SYN-\u{10000}'],
      ['PROD-SYN-SECOND', 'SHOP-SYN-LOW'],
    ]);
  });
});

describe('M7 路径 A 输出、事务落盘与广播（AO-M7-07 / R25 / R26）', () => {
  it('默认 persist_ledger=true 在一个事务写全部推荐，提交后每条广播一次', async () => {
    let transactionCalls = 0;
    const countingStore = facade(store, (target) => ({
      transaction: ((fn: (tx: RuntimeStore) => unknown): unknown => {
        transactionCalls += 1;
        return target.transaction(fn as never);
      }) as RuntimeStore['transaction'],
    }));
    const committedAtEvent: boolean[] = [];
    store.events.subscribe((event) => {
      committedAtEvent.push(store.get(TABLE, event.recordId) !== null);
    });
    const input = withoutKey(validInput([validProduct()], [validEntity('SHOP-SYN-A'), validEntity('SHOP-SYN-B')]), 'persist_ledger');
    const deps = {
      ...makeDeps(scriptedProvider(), countingStore),
      nextLedgerId: nextLedgerIds('LEDGER-SYN-A', 'LEDGER-SYN-B'),
    };
    const result = dataOf(await predict(input, deps));
    expect(transactionCalls).toBe(1);
    expect(result.persisted_ledger_count).toBe(2);
    expect(result.recommendations.map((entry) => entry.ledger_id)).toEqual(['LEDGER-SYN-A', 'LEDGER-SYN-B']);
    expect(store.list(TABLE)).toHaveLength(2);
    expect(events.map((event) => [event.recordId, event.action])).toEqual([
      ['LEDGER-SYN-A', 'insert'],
      ['LEDGER-SYN-B', 'insert'],
    ]);
    expect(committedAtEvent).toEqual([true, true]);
  });

  it('A_pre_launch 台账完整键序、预测快照与溯源逐字段正确', async () => {
    const input = withoutKey(validInput(), 'persist_ledger');
    const deps = { ...makeDeps(), nextLedgerId: () => 'LEDGER-SYN-M7A-DETAIL' };
    const result = dataOf(await predict(input, deps));
    expect(Object.keys(result)).toEqual(PLAN_KEYS);
    expect(Object.keys(result.recommendations[0]!)).toEqual(RECOMMENDATION_KEYS);
    const record = store.get<M7LedgerData>(TABLE, 'LEDGER-SYN-M7A-DETAIL');
    expect(record).not.toBeNull();
    expect(Object.keys(record!.data)).toEqual(LEDGER_KEYS);
    expect(Object.keys(record!.data.predicted_portrait_json!)).toEqual([
      'snapshot_id',
      'source',
      'captured_at',
      'vector',
    ]);
    expect(Object.keys(record!.data.predicted_portrait_json!.vector)).toEqual(PORTRAIT_KEYS);
    expect(record!.data).toEqual({
      ledger_id: 'LEDGER-SYN-M7A-DETAIL',
      path_type: 'A_pre_launch',
      product_id: PRODUCT_ID,
      request_id: 'REQ-PRED-SYN-M7A-0001',
      predicted_at: NOW,
      predicted_pls_code: 'P[合成通勤]×L[合成轻暖]×S[合成新品]',
      prediction_confidence: 0.87,
      predicted_portrait_json: {
        snapshot_id: 'REQ-PRED-SYN-M7A-0001',
        source: 'external_model_prediction',
        captured_at: NOW,
        vector: {
          ...validVector(),
          top_l_genes: ['L1-合成通勤', 'L2-合成轻暖', 'L3-合成新品'],
        },
      },
      external_model_version: MODEL_VERSION,
      feature_scope: 'pre_launch_only',
      source_shop_id: null,
      target_shop_or_account_id: 'SHOP-SYN-M7A-001',
      buyer_uv_at_eval: null,
      match_score_source: null,
      match_score_target: 100,
      match_delta: null,
      source_stock_qty: null,
      suggested_qty: null,
      suggested_alloc_ratio: 1,
      priority_tier: 'S',
      decision_status: 'pending',
      decision_note: null,
      decided_by: null,
      decided_at: null,
    });
    expect(record!.traceability.external_model_version).toBe(MODEL_VERSION);
    expect(record!.traceability.executed_at).toBe(NOW);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: TABLE,
      recordId: 'LEDGER-SYN-M7A-DETAIL',
      action: 'insert',
      summary: expect.stringContaining(PRODUCT_ID),
    });
  });

  it('persist_ledger=false 时 ledger_id 为 null，且不需要 Store、零写入零广播', async () => {
    const result = dataOf(await predict(validInput(), makeDeps(scriptedProvider(), null)));
    expect(result.persisted_ledger_count).toBe(0);
    expect(result.recommendations[0]!.ledger_id).toBeNull();
    expectNoSideEffects();
  });

  it('persist_ledger=true 缺 Store 抛 M7_STORE_REQUIRED，未调用模型', async () => {
    const provider = scriptedProvider();
    const input = { ...validInput(), persist_ledger: true };
    await expectCode(predict(input, makeDeps(provider, null)), 'M7_STORE_REQUIRED');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it('rejected_missing_features 只进 unpredicted_products，其他款正常落盘', async () => {
    const accepted = validProduct({ product_id: 'PROD-SYN-ACCEPTED' });
    const rejected = validProduct({ product_id: 'PROD-SYN-REJECTED' });
    const provider = scriptedProvider({
      predictions: {
        'PROD-SYN-ACCEPTED': okPrediction('PROD-SYN-ACCEPTED'),
        'PROD-SYN-REJECTED': rejectedPrediction('PROD-SYN-REJECTED'),
      },
    });
    const input = { ...validInput([rejected, accepted]), persist_ledger: true };
    const result = dataOf(await predict(input, makeDeps(provider)));
    expect(result.unpredicted_products).toEqual([
      { product_id: 'PROD-SYN-REJECTED', status: 'rejected_missing_features' },
    ]);
    expect(Object.keys(result.unpredicted_products[0]!)).toEqual(['product_id', 'status']);
    expect(result.recommendations.map((entry) => entry.product_id)).toEqual(['PROD-SYN-ACCEPTED']);
    expect(store.list<M7LedgerData>(TABLE).map((record) => record.data.product_id)).toEqual(['PROD-SYN-ACCEPTED']);
    expect(events).toHaveLength(1);
  });

  it('全部款被拒时返回空推荐成功信封，即使默认落盘也零写入零广播', async () => {
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: rejectedPrediction() } });
    const input = withoutKey(validInput(), 'persist_ledger');
    const envelope = await predict(input, makeDeps(provider));
    const result = dataOf(envelope);
    expect(result.recommendations).toEqual([]);
    expect(result.unpredicted_products).toEqual([
      { product_id: PRODUCT_ID, status: 'rejected_missing_features' },
    ]);
    expect(Object.keys(result.unpredicted_products[0]!)).toEqual(['product_id', 'status']);
    expect(result.persisted_ledger_count).toBe(0);
    expectNoSideEffects();
  });

  it('重复注入台账标识由 Runtime Store 原样抛错并整体回滚', async () => {
    const input = {
      ...validInput([validProduct()], [validEntity('SHOP-SYN-A'), validEntity('SHOP-SYN-B')]),
      persist_ledger: true,
    };
    const deps = { ...makeDeps(), nextLedgerId: () => 'LEDGER-SYN-DUPLICATE' };
    await expect(predict(input, deps)).rejects.toMatchObject({ code: 'AO_RUNTIME_RECORD_EXISTS' });
    expectNoSideEffects();
  });

  it.each(['', ' ', 7])('nextLedgerId 返回 %s 时抛 M7_INPUT_INVALID，零副作用', async (value) => {
    const input = { ...validInput(), persist_ledger: true };
    const deps = { ...makeDeps(), nextLedgerId: () => value } as unknown as M7PredictDeps;
    await expectCode(predict(input, deps), 'M7_INPUT_INVALID');
    expectNoSideEffects();
  });
});

describe('M7 黄金样例 MOCK-07 ①（AO-M7-08）', () => {
  it('只读夹具预测响应得到预期特征范围、模型版本、推荐数与溯源', async () => {
    const fixture = MOCK_07.data.pre_launch_product;
    const product = validProduct({
      product_id: fixture.product_id,
      tag_price: 1299,
      product_season: '26Q4',
      objective_attrs: { fabric: '合成·轻薄防风', category: '合成·短款羽绒服' },
    });
    const entities = fixture.candidate_entities.map((entity) => ({
      entity_id: entity.entity_id,
      portrait_vector: entity.portrait_vector,
    }));
    const provider = scriptedProvider({
      modelVersion: SYNTHETIC_EXTERNAL_MODEL_VERSION,
      predictions: {
        [fixture.product_id]: {
          product_id: fixture.product_id,
          status: 'ok',
          predicted_pls_code: fixture.predicted_pls_code,
          predicted_pls_vector: fixture.predicted_pls_vector,
          confidence: 0.82,
        },
      },
    });
    const deps = {
      ...makeDeps(provider),
      traceability: {
        dda_contract_version: MOCK_07.traceability.dda_contract_version,
        dda_snapshot_id: MOCK_07.traceability.dda_snapshot_id,
        doa_contract_version: MOCK_07.traceability.doa_contract_version,
        external_model_version: MOCK_07.traceability.external_model_version,
      },
    };
    const envelope = await predict(validInput([product], entities), deps);
    const result = dataOf(envelope);
    expect(result.feature_scope).toBe(MOCK_07.expected.pre_launch_verdict.feature_scope);
    expect(result.external_model_version).toBe(MOCK_07.expected.pre_launch_verdict.external_model_version);
    expect(result.recommendations).toHaveLength(MOCK_07.expected.pre_launch_verdict.recommendation_count);
    expect(result.recommendations).toHaveLength(fixture.candidate_entities.length);
    expect(envelope.traceability.external_model_version).toBe(SYNTHETIC_EXTERNAL_MODEL_VERSION);
  });
});

describe('M7 路径 A 重放与不可变（AO-M7-14）', () => {
  it('同输入、同 Provider 响应、同时钟与标识在两个全新 Store 上序列化相等', async () => {
    const second = openStore(join(root, 'runtime', 'second.db'));
    const input = { ...validInput(), persist_ledger: true };
    const makeReplayDeps = (target: RuntimeStore): M7PredictDeps => ({
      ...makeDeps(scriptedProvider(), target),
      nextLedgerId: () => 'LEDGER-SYN-REPLAY',
    });
    const first = await predict(input, makeReplayDeps(store));
    const repeated = await predict(input, makeReplayDeps(second));
    expect(JSON.stringify(first)).toBe(JSON.stringify(repeated));
    expect(store.get(TABLE, 'LEDGER-SYN-REPLAY')?.data).toEqual(second.get(TABLE, 'LEDGER-SYN-REPLAY')?.data);
  });

  it('关闭重开后 A_pre_launch 记录 data 完全一致', async () => {
    const input = { ...validInput(), persist_ledger: true };
    const deps = { ...makeDeps(), nextLedgerId: () => 'LEDGER-SYN-REOPEN' };
    await predict(input, deps);
    const before = store.get(TABLE, 'LEDGER-SYN-REOPEN')?.data;
    store.close();
    store = openStore();
    const reopened = store.get(TABLE, 'LEDGER-SYN-REOPEN');
    expect(reopened?.data).toEqual(before);
    expect(Object.keys(reopened!.data)).toEqual(LEDGER_KEYS);
  });

  it('成功、拒判与全部嵌套返回结构均深冻结', async () => {
    expectDeepFrozen(await predict());
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: rejectedPrediction() } });
    expectDeepFrozen(await predict(validInput(), makeDeps(provider)));
    const persisted = { ...makeDeps(), nextLedgerId: () => 'LEDGER-SYN-FROZEN' };
    expectDeepFrozen(await predict({ ...validInput(), persist_ledger: true }, persisted));
  });
});

describe('M7 路径 A 严格输入与失败零副作用（AO-M7-15 / §6.6）', () => {
  const invalidInputs: readonly (readonly [string, unknown])[] = [
    ['input=null', null],
    ['input=array', []],
    ['未知键', { ...validInput(), extra: true }],
    ['products 缺失', withoutKey(validInput(), 'products')],
    ['products 空数组', { ...validInput(), products: [] }],
    ['candidate_entities 缺失', withoutKey(validInput(), 'candidate_entities')],
    ['candidate_entities 空数组', { ...validInput(), candidate_entities: [] }],
    ['persist_ledger 非布尔', { ...validInput(), persist_ledger: 'false' }],
    ['商品不是普通对象', validInput([null as never])],
    ['product_id 空白', validInput([validProduct({ product_id: ' ' })])],
    ['product_id 重复', validInput([validProduct(), validProduct()])],
    ['tag_price 为 0', validInput([validProduct({ tag_price: 0 })])],
    ['tag_price 非有限数', validInput([validProduct({ tag_price: Number.NaN })])],
    ['product_season 空白', validInput([validProduct({ product_season: ' ' })])],
    ['objective_attrs 为空', validInput([validProduct({ objective_attrs: {} })])],
    ['objective_attrs 键空白', validInput([validProduct({ objective_attrs: { ' ': '合成值' } })])],
    ['objective_attrs 值空白', validInput([validProduct({ objective_attrs: { fabric: ' ' } })])],
    ['objective_attrs 值非字符串', validInput([validProduct({ objective_attrs: { fabric: 7 as never } })])],
    ['候选不是普通对象', validInput([validProduct()], [null as never])],
    ['entity_id 空白', validInput([validProduct()], [validEntity(' ')])],
    ['entity_id 重复', validInput([validProduct()], [validEntity('SHOP-SYN-DUP'), validEntity('SHOP-SYN-DUP')])],
    ['候选缺画像', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-NO-PORTRAIT' } as never])],
    ['画像缺维', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-MISSING', portrait_vector: withoutKey(validVector(), 'age_le30') }])],
    ['画像多维', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-EXTRA', portrait_vector: { ...validVector(), extra: 1 } } as never])],
    ['画像占比维越界', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-RANGE', portrait_vector: { ...validVector(), age_le30: -0.01 } }])],
    ['画像评分维越界', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-RANGE', portrait_vector: { ...validVector(), s_fric_score: 100.01 } }])],
    ['画像非有限数', validInput([validProduct()], [{ entity_id: 'SHOP-SYN-NAN', portrait_vector: { ...validVector(), s_s1_score: Number.NaN } }])],
  ];

  it.each(invalidInputs)('%s 抛 M7_INPUT_INVALID，未调用模型且零副作用', async (_name, input) => {
    const provider = scriptedProvider();
    await expectCode(predict(asInput(input), makeDeps(provider)), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it.each(['dda_contract_version', 'dda_snapshot_id', 'doa_contract_version'] as const)(
    'deps.traceability.%s 空白时抛 M7_INPUT_INVALID，未调用模型不读时钟',
    async (key) => {
      const provider = scriptedProvider();
      let nowCalls = 0;
      const deps = {
        ...makeDeps(provider),
        traceability: { ...TRACEABILITY_INPUT, [key]: ' ' },
        now: () => {
          nowCalls += 1;
          return new Date(NOW);
        },
      };
      await expectCode(predict(validInput(), deps), 'M7_INPUT_INVALID');
      expect(provider.callCount).toBe(0);
      expect(nowCalls).toBe(0);
      expectNoSideEffects();
    },
  );

  it.each([
    ['规则版本空白', { ...TRACEABILITY_INPUT, ao_rule_version: ' ' }],
    ['规则版本非字符串', { ...TRACEABILITY_INPUT, ao_rule_version: 7 }],
    ['模型版本非字符串', { ...TRACEABILITY_INPUT, external_model_version: 7 }],
    ['模型版本空白字符串', { ...TRACEABILITY_INPUT, external_model_version: '  ' }],
  ] as const)(
    'deps.traceability 的%s时抛 M7_INPUT_INVALID，未调用模型不读时钟（R43②）',
    async (_name, traceability) => {
      const provider = scriptedProvider();
      let nowCalls = 0;
      const deps = {
        ...makeDeps(provider),
        traceability: traceability as unknown as M7PredictDeps['traceability'],
        now: () => {
          nowCalls += 1;
          return new Date(NOW);
        },
      };
      await expectCode(predict(validInput(), deps), 'M7_INPUT_INVALID');
      expect(provider.callCount).toBe(0);
      expect(nowCalls).toBe(0);
      expectNoSideEffects();
    },
  );

  it('deps.traceability 自带规则版本且模型版本与响应一致时照常通过并写入溯源（R43②）', async () => {
    const result = await predict(validInput(), {
      ...makeDeps(),
      traceability: {
        ...TRACEABILITY_INPUT,
        ao_rule_version: 'ao-rules-v2.0.1',
        external_model_version: MODEL_VERSION,
      },
    });
    expect(result.ok).toBe(true);
    expect(result.traceability.ao_rule_version).toBe('ao-rules-v2.0.1');
    expect(result.traceability.external_model_version).toBe(MODEL_VERSION);
  });

  it('模型版本为 null 时视为未提供，不触发 R43② 的类型校验', async () => {
    const result = await predict(validInput(), {
      ...makeDeps(),
      traceability: { ...TRACEABILITY_INPUT, external_model_version: null },
    });
    expect(result.ok).toBe(true);
    expect(result.traceability.external_model_version).toBe(MODEL_VERSION);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('timeoutMs=%s 抛 M7_INPUT_INVALID，未调用模型', async (timeoutMs) => {
    const provider = scriptedProvider();
    await expectCode(predict(validInput(), { ...makeDeps(provider), timeoutMs }), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it.each(['now', 'nextRequestId', 'nextLedgerId'] as const)('deps.%s 非函数时抛 M7_INPUT_INVALID', async (key) => {
    const provider = scriptedProvider();
    const deps = { ...makeDeps(provider), [key]: 'not-a-function' } as unknown as M7PredictDeps;
    await expectCode(predict(validInput(), deps), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it.each(['', ' ', 7])('nextRequestId 返回 %s 时抛 M7_INPUT_INVALID，未调用模型', async (value) => {
    const provider = scriptedProvider();
    const deps = { ...makeDeps(provider), nextRequestId: () => value } as unknown as M7PredictDeps;
    await expectCode(predict(validInput(), deps), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });

  it('响应校验通过后才读取时钟；模型失败时不构造溯源元包', async () => {
    let nowCalls = 0;
    const now = (): Date => {
      nowCalls += 1;
      return new Date(NOW);
    };
    const unavailable = scriptedProvider({ mode: 'reject', failure: new Error('合成失败') });
    await expectCode(predict(validInput(), { ...makeDeps(unavailable), now }), 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    expect(nowCalls).toBe(0);
    await predict(validInput(), { ...makeDeps(), now });
    expect(nowCalls).toBe(1);
  });
});

describe('M7 路径 A 的 deps 边界补强（AO-M7-03 / AO-M7-15 / R43）', () => {
  it('deps.now 返回无效 Date 时在响应校验之后才抛 M7_INPUT_INVALID，零写入零广播', async () => {
    const provider = scriptedProvider();
    const deps = {
      ...makeDeps(provider),
      now: () => new Date('不是时间') as Date,
    };
    await expectCode(predict(validInput(), deps), 'M7_INPUT_INVALID');
    expect(provider.callCount).toBe(1);
    expectNoSideEffects();
  });

  it('persist_ledger=true 而 store 缺少写入或事务能力时抛 M7_STORE_REQUIRED，未调用模型', async () => {
    const provider = scriptedProvider();
    for (const broken of [{}, { insert: () => undefined }, { transaction: () => undefined }]) {
      await expectCode(
        predict({ ...validInput(), persist_ledger: true }, makeDeps(provider, broken as unknown as RuntimeStore)),
        'M7_STORE_REQUIRED',
      );
    }
    expect(provider.callCount).toBe(0);
    expectNoSideEffects();
  });
});

describe('修单 R1：M7 路径 A 规格边界补强（F-10 / S-9 / S-10）', () => {
  it('K21：confidence=1 是合法响应边界', async () => {
    const provider = scriptedProvider({
      predictions: { [PRODUCT_ID]: { ...okPrediction(), confidence: 1 } },
    });
    expect((await predict(validInput(), makeDeps(provider))).ok).toBe(true);
  });

  it('K22：generated_at 非字符串时抛 M7_EXTERNAL_RESPONSE_INVALID', async () => {
    const provider = scriptedProvider({
      transformResponse: (response) => ({ ...response, generated_at: 12345 }),
    });
    await expectCode(predict(validInput(), makeDeps(provider)), 'M7_EXTERNAL_RESPONSE_INVALID');
    expectNoSideEffects();
  });

  it('K23：tag_price=1 是合法商品边界', async () => {
    const result = await predict(validInput([validProduct({ tag_price: 1 })]), makeDeps());
    expect(result.ok).toBe(true);
  });

  it.each(['x', 42, null, [['k', 'v']]] as unknown[])(
    'K24：objective_attrs=%s 非普通对象时抛 M7_INPUT_INVALID 且不调用模型',
    async (objectiveAttrs) => {
      const provider = scriptedProvider();
      await expectCode(
        predict(validInput([validProduct({ objective_attrs: objectiveAttrs as never })]), makeDeps(provider)),
        'M7_INPUT_INVALID',
      );
      expect(provider.callCount).toBe(0);
      expectNoSideEffects();
    },
  );

  it.each([null, [], 'deps'] as unknown[])(
    'K25：deps=%s 时抛 M7_EXTERNAL_MODEL_REQUIRED',
    async (deps) => {
      await expectCode(predict(validInput(), deps as M7PredictDeps), 'M7_EXTERNAL_MODEL_REQUIRED');
      expectNoSideEffects();
    },
  );

  it.each([null, []] as unknown[])(
    'K26：deps.traceability=%s 时抛 M7_INPUT_INVALID 且不调用模型',
    async (traceability) => {
      const provider = scriptedProvider();
      await expectCode(predict(validInput(), {
        ...makeDeps(provider),
        traceability: traceability as M7PredictDeps['traceability'],
      }), 'M7_INPUT_INVALID');
      expect(provider.callCount).toBe(0);
      expectNoSideEffects();
    },
  );

  it.each([null, 42, []] as unknown[])(
    'K27：候选 portrait_vector=%s 时抛 M7_INPUT_INVALID 且不调用模型',
    async (portraitVector) => {
      const provider = scriptedProvider();
      const entity = { entity_id: 'E', portrait_vector: portraitVector } as unknown as M7CandidateEntity;
      await expectCode(predict(validInput([validProduct()], [entity]), makeDeps(provider)), 'M7_INPUT_INVALID');
      expect(provider.callCount).toBe(0);
      expectNoSideEffects();
    },
  );

  it('K28：timeoutMs=1 是合法正超时', async () => {
    const result = await predict(validInput(), { ...makeDeps(), timeoutMs: 1 });
    expect(result.ok).toBe(true);
  });

  it('K32：最大余额法一次分配两个余数，比例输出为 0.3382/0.3309/0.3309', async () => {
    const entities = [
      entityForScore('E0', 46),
      entityForScore('E1', 45),
      entityForScore('E2', 45),
    ];
    const provider = scriptedProvider({ predictions: { [PRODUCT_ID]: unitPrediction() } });
    const result = dataOf(await predict(validInput([validProduct()], entities), makeDeps(provider)));
    const ratios = result.recommendations.map((entry) => entry.suggested_initial_alloc_ratio);
    expect(ratios).toEqual([0.3382, 0.3309, 0.3309]);
    expect(ratios.reduce((sum, ratio) => sum + ratio, 0)).toBeCloseTo(1, 12);
  });

  it('S-9：Provider 正常结算后清理超时定时器，不留下悬挂任务', async () => {
    vi.useFakeTimers();
    try {
      const result = await predict(validInput(), makeDeps());
      expect(result.ok).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('S-10：两款商品共享候选店时分别计算比例且各自合计为 1', async () => {
    const first = validProduct({ product_id: 'PROD-SYN-SHARED-1' });
    const second = validProduct({ product_id: 'PROD-SYN-SHARED-2' });
    const entities = [entityForScore('SHOP-SYN-80', 80), entityForScore('SHOP-SYN-60', 60)];
    const provider = scriptedProvider({
      predictions: {
        'PROD-SYN-SHARED-1': unitPrediction('PROD-SYN-SHARED-1'),
        'PROD-SYN-SHARED-2': unitPrediction('PROD-SYN-SHARED-2'),
      },
    });
    const result = dataOf(await predict(validInput([first, second], entities), makeDeps(provider)));
    for (const productId of [first.product_id, second.product_id]) {
      const ratios = result.recommendations
        .filter((entry) => entry.product_id === productId)
        .map((entry) => entry.suggested_initial_alloc_ratio);
      expect(ratios).toEqual([0.5714, 0.4286]);
      expect(ratios.reduce((sum, ratio) => sum + ratio, 0)).toBeCloseTo(1, 12);
    }
  });
});
