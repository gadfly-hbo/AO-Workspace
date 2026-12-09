import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_03 } from '../fixtures/mock-03.js';
import type { M2LifecycleStage, M2ProductCard } from '../m2/index.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { evalMapAndPush, M3KernelError, resolveMapQuadrant } from './index.js';
import type {
  M3Audience,
  M3Deps,
  M3Evaluation,
  M3GateStatus,
  M3Input,
  M3KernelErrorCode,
  M3Motivation,
  M3OverrideAuditData,
  M3PushTarget,
  M3Quadrant,
} from './index.js';
import { M3_RULES } from './rules.js';
import { clampM3Score } from './scoring.js';

const NOW = '2026-12-09T04:05:06.000Z';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-M3-001',
  doa_contract_version: '1.0.0',
} as const;
const EVALUATION_KEYS = [
  'm_score',
  'a_score',
  'quadrant',
  'feature_scope_used',
  'discount_floor_applied',
  'size_warning',
  'recommended_action',
  'pushed',
  'override_audit_id',
  'direction',
  'entity_type',
  'entity_id',
  'product_id',
  'lifecycle_stage',
  'push_target',
  'proposed_discount',
  'm_breakdown',
  'a_breakdown',
] as const;
const AUDIT_KEYS = [
  'override_id',
  'product_id',
  'entity_type',
  'entity_id',
  'direction',
  'm_score',
  'a_score',
  'quadrant',
  'override_reason',
  'target_module',
  'operator_id',
  'operated_at',
] as const;
const UNSUPPORTED_DIAGNOSTIC_KEYS = [
  'direction',
  'entity_type',
  'entity_id',
  'product_id',
  'gate_status',
  'allow_enter_m3',
  'pushed',
] as const;

interface ProductOptions {
  readonly productId?: string;
  readonly lifecycleStage?: M2LifecycleStage;
  readonly tagPrice?: number;
  readonly size?: number | null;
  readonly reviewCount?: number;
  readonly positiveCount?: number;
  readonly costMultiplier?: number | null;
}

function validProduct(options: ProductOptions = {}): M2ProductCard {
  const lifecycleStage = options.lifecycleStage ?? 'icebreak';
  const reviewCount = options.reviewCount ?? (lifecycleStage === 'pre_launch' ? 0 : 10);
  return {
    product_id: options.productId ?? 'PROD-SYN-M3-001',
    skc_id: 'SKC-SYN-M3-001',
    lifecycle_stage: lifecycleStage,
    tag_price: options.tagPrice ?? 899,
    product_season: '26Q4',
    batch_code: 'BATCH-SYN-M3-001',
    is_continuation: false,
    objective_attrs: { fabric: '合成·高密面料', fill: '合成·90%白鸭绒' },
    review_stats: {
      days_since_launch: lifecycleStage === 'pre_launch' ? 0 : 30,
      valid_review_count: reviewCount,
      valid_positive_count: options.positiveCount ?? Math.min(reviewCount, 8),
    },
    ops_snapshot: {
      size_completeness_rate:
        options.size === undefined ? (lifecycleStage === 'pre_launch' ? null : 0.8) : options.size,
      gross_margin_rate: 0.5,
      sell_through_rate: 0.4,
      avg_discount: 0.9,
      cost_multiplier: options.costMultiplier ?? null,
    },
    selling_points: ['合成·轻暖通勤'],
  };
}

function validAudience(
  sP3 = 50,
  sS2Friction = 70,
  gateStatus: M3GateStatus = 'full',
  allowEnterM3 = true,
): M3Audience {
  return {
    gate_status: gateStatus,
    allow_enter_m3: allowEnterM3,
    cross_platform_scores: { s_p3: sP3, s_s2_friction: sS2Friction },
  };
}

function validMotivation(fScore = 60, sellingPoint?: number, e1Positive?: number): M3Motivation {
  return {
    f_match: { L1: fScore, L2: fScore, L3: fScore, P2: fScore },
    ...(sellingPoint === undefined ? {} : { selling_point_match: sellingPoint }),
    ...(e1Positive === undefined ? {} : { e1_positive_match: e1Positive }),
  };
}

function makeInput(overrides: Partial<M3Input> = {}): M3Input {
  const product = validProduct();
  return {
    direction: 'person_to_product',
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-M3-001',
    product_id: product.product_id,
    product,
    audience: validAudience(),
    motivation: validMotivation(60, 80),
    push_target: 'none',
    q4_override_reason: null,
    ...overrides,
  };
}

function asInput(value: unknown): M3Input {
  return value as M3Input;
}

function q4Input(overrides: Partial<M3Input> = {}): M3Input {
  const product = validProduct({
    lifecycleStage: 'scale',
    tagPrice: 1299,
    size: 0.68,
    reviewCount: 45,
    positiveCount: 40,
  });
  return makeInput({
    direction: 'product_to_person',
    product_id: product.product_id,
    product,
    audience: validAudience(30, 90),
    motivation: validMotivation(45, 45, 45),
    push_target: 'M5',
    ...overrides,
  });
}

function inputForQuadrant(quadrant: Exclude<M3Quadrant, 'Q4'>, pushTarget: M3PushTarget): M3Input {
  if (quadrant === 'Q1') return makeInput({ push_target: pushTarget });
  if (quadrant === 'Q2') {
    const product = validProduct({ lifecycleStage: 'pre_launch', tagPrice: 1099, size: null });
    return makeInput({
      product_id: product.product_id,
      product,
      audience: validAudience(0, 70),
      motivation: validMotivation(70),
      push_target: pushTarget,
    });
  }
  const product = validProduct({ tagPrice: 699, size: 0.78 });
  return makeInput({
    product_id: product.product_id,
    product,
    audience: validAudience(100, 50),
    motivation: validMotivation(40),
    push_target: pushTarget,
  });
}

function dataOf(envelope: AoEnvelope<M3Evaluation>): M3Evaluation {
  if (envelope.data === null) throw new Error('期望信封带 M3 评估结论或完整诊断上下文');
  return envelope.data as M3Evaluation;
}

function expectKernelError(
  fn: () => unknown,
  code: M3KernelErrorCode,
  messagePart?: string,
): M3KernelError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof M3KernelError)) throw error;
    expect(error.code).toBe(code);
    if (messagePart !== undefined) expect(error.message).toContain(messagePart);
    return error;
  }
  throw new Error(`期望抛出 ${code}`);
}

let root: string;
let store: RuntimeStore;
let events: RuntimeMutatedEvent[];

function openStore(path = join(root, 'runtime', 'runtime.db')): RuntimeStore {
  return openRuntimeStore({
    dbPath: path,
    extraRepoRoots: [],
    now: () => new Date(NOW),
  });
}

function makeDeps(target: RuntimeStore | null = store, overrideId = 'OVR-SYN-Q4-001'): M3Deps {
  return {
    traceability: TRACEABILITY_INPUT,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(NOW),
    nextOverrideId: () => overrideId,
  };
}

function evaluate(input: M3Input = makeInput(), deps: M3Deps = makeDeps()): AoEnvelope<M3Evaluation> {
  return evalMapAndPush(input, deps);
}

function expectNoSideEffects(): void {
  expect(store.list('ao_map_soft_override_audit')).toEqual([]);
  expect(events).toEqual([]);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m3-kernel-'));
  store = openStore();
  events = [];
  store.events.subscribe((event) => events.push(event));
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M3 M / A 算分与象限（AO-M3-01）', () => {
  it('手算例 A：未上市仅 F，M=65、A=67、Q1，逐维中间量不取整', () => {
    const product = validProduct({ lifecycleStage: 'pre_launch', tagPrice: 1099, size: null });
    const envelope = evaluate(
      makeInput({
        product_id: product.product_id,
        product,
        audience: validAudience(50, 70),
        motivation: { f_match: { L1: 80, L2: 60, L3: 70, P2: 50 } },
      }),
    );
    expect(envelope.ok).toBe(true);
    const data = dataOf(envelope);
    expect(data).toMatchObject({
      m_score: 65,
      a_score: 67,
      quadrant: 'Q1',
      feature_scope_used: 'pre_launch_f_only',
      size_warning: false,
    });
    expect(data.m_breakdown).toEqual({
      f_match: { L1: 80, L2: 60, L3: 70, P2: 50 },
      f_match_score: 65,
      selling_point_match: null,
      e1_positive_match: null,
    });
    expect(data.a_breakdown.price_cap).toBe(1000);
    expect(data.a_breakdown.price_fit).toBeCloseTo(100 * (1000 / 1099), 10);
    expect(data.a_breakdown).toMatchObject({
      s_p3: 50,
      tag_price: 1099,
      s_fric: 70,
      e1_ready: false,
      e1_friction_reduction: 0,
      s_fric_adjusted: 70,
      size_completeness_rate: null,
      size_penalty_factor: 1,
    });
    expect(Object.keys(data)).toEqual(EVALUATION_KEYS);
    expect(Object.keys(data.m_breakdown)).toEqual([
      'f_match',
      'f_match_score',
      'selling_point_match',
      'e1_positive_match',
    ]);
    expect(Object.keys(data.a_breakdown)).toEqual([
      's_p3',
      'tag_price',
      'price_cap',
      'price_fit',
      's_fric',
      'e1_ready',
      'e1_friction_reduction',
      's_fric_adjusted',
      'size_completeness_rate',
      'size_penalty_factor',
    ]);
  });

  it('手算例 B：已上市两分量等权，0.45 齐码率因子 0.95，M=70、A=68', () => {
    const product = validProduct({ tagPrice: 899, size: 0.45, reviewCount: 10 });
    const data = dataOf(
      evaluate(
        makeInput({
          product_id: product.product_id,
          product,
          audience: validAudience(50, 70),
          motivation: validMotivation(60, 80),
        }),
      ),
    );
    expect(data).toMatchObject({
      m_score: 70,
      a_score: 68,
      quadrant: 'Q1',
      feature_scope_used: 'post_launch_full',
      size_warning: true,
    });
    expect(data.m_breakdown.f_match_score).toBe(60);
    expect(data.m_breakdown.selling_point_match).toBe(80);
    expect(data.m_breakdown.e1_positive_match).toBeNull();
    expect(data.a_breakdown).toMatchObject({
      price_cap: 1000,
      price_fit: 100,
      e1_ready: false,
      e1_friction_reduction: 0,
      s_fric_adjusted: 70,
      size_completeness_rate: 0.45,
    });
    expect(data.a_breakdown.size_penalty_factor).toBeCloseTo(0.95, 12);
  });

  it('手算例 C：E1 就绪降低摩擦 30%，三分量均 45，M=45、A=50、Q4', () => {
    const data = dataOf(evaluate(q4Input({ push_target: 'none' })));
    expect(data).toMatchObject({
      m_score: 45,
      a_score: 50,
      quadrant: 'Q4',
      feature_scope_used: 'post_launch_full',
      size_warning: false,
    });
    expect(data.m_breakdown).toMatchObject({
      f_match_score: 45,
      selling_point_match: 45,
      e1_positive_match: 45,
    });
    expect(data.a_breakdown.price_cap).toBe(760);
    expect(data.a_breakdown.price_fit).toBeCloseTo(100 * (760 / 1299), 10);
    expect(data.a_breakdown).toMatchObject({
      s_fric: 90,
      e1_ready: true,
      e1_friction_reduction: 0.3,
      size_completeness_rate: 0.68,
      size_penalty_factor: 1,
    });
    expect(data.a_breakdown.s_fric_adjusted).toBeCloseTo(63, 12);
  });

  it('已上市在已提供且允许的分量间等权平均，中间值不取整', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 25, size: 0.8 });
    const data = dataOf(
      evaluate(
        makeInput({
          product,
          motivation: validMotivation(40, 80, 100),
        }),
      ),
    );
    expect(data.m_score).toBe(73);
    expect(data.m_breakdown).toMatchObject({
      f_match_score: 40,
      selling_point_match: 80,
      e1_positive_match: 100,
    });
  });

  it('分数先截断到 [0,100] 再按 Math.round 取整', () => {
    expect(clampM3Score(-0.01)).toBe(0);
    expect(clampM3Score(0.49)).toBe(0);
    expect(clampM3Score(59.5)).toBe(60);
    expect(clampM3Score(99.5)).toBe(100);
    expect(clampM3Score(140)).toBe(100);
  });

  it.each([
    [60, 60, 'Q1'],
    [60, 59, 'Q2'],
    [59, 60, 'Q3'],
    [59, 59, 'Q4'],
    [100, 0, 'Q2'],
    [0, 100, 'Q3'],
    [0, 0, 'Q4'],
    [100, 100, 'Q1'],
  ] as const)('resolveMapQuadrant(%s, %s) => %s，60 恰归高位侧', (m, a, expected) => {
    expect(resolveMapQuadrant(m, a)).toBe(expected);
  });

  it('四象限 recommended_action 逐字取 M3_RULES 对应文案且四条互不相同', () => {
    const actions = new Map<M3Quadrant, string>();
    for (const quadrant of ['Q1', 'Q2', 'Q3', 'Q4'] as const) {
      const input = quadrant === 'Q4'
        ? q4Input({ push_target: 'none' })
        : inputForQuadrant(quadrant, 'none');
      const data = dataOf(evaluate(input));
      expect(data.quadrant).toBe(quadrant);
      expect(data.recommended_action).toBe(M3_RULES.recommendedAction[quadrant]);
      actions.set(quadrant, data.recommended_action);
    }
    expect(new Set(actions.values()).size).toBe(4);
  });
});

describe('M3 入参形状与商品卡门禁（AO-M3-01 / AO-M3-02）', () => {
  it.each([
    ['顶层出现未知键', () => ({ ...makeInput(), unexpected: true })],
    ['direction 非法', () => ({ ...makeInput(), direction: 'both' })],
    ['entity_type 非法', () => ({ ...makeInput(), entity_type: 'person' })],
    ['entity_id 空白', () => ({ ...makeInput(), entity_id: '  ' })],
    ['product_id 空白', () => ({ ...makeInput(), product_id: '' })],
    ['product 与上层 product_id 不一致', () => ({ ...makeInput(), product_id: 'PROD-OTHER' })],
    ['product 不是对象', () => ({ ...makeInput(), product: null })],
    ['audience 不是对象', () => ({ ...makeInput(), audience: [] })],
    ['gate_status 非法', () => ({ ...makeInput(), audience: { ...validAudience(), gate_status: 'unknown' } })],
    ['allow_enter_m3 非布尔', () => ({ ...makeInput(), audience: { ...validAudience(), allow_enter_m3: 1 } })],
    ['motivation 不是对象', () => ({ ...makeInput(), motivation: null })],
    ['motivation 出现未知键', () => ({ ...makeInput(), motivation: { ...validMotivation(), extra: 1 } })],
    ['f_match 缺抽屉', () => ({ ...makeInput(), motivation: { f_match: { L1: 1, L2: 2, L3: 3 } } })],
    ['f_match 出现未知抽屉', () => ({ ...makeInput(), motivation: { f_match: { L1: 1, L2: 2, L3: 3, P2: 4, S1: 5 } } })],
    ['F 分量小于 0', () => ({ ...makeInput(), motivation: { f_match: { L1: -1, L2: 2, L3: 3, P2: 4 } } })],
    ['F 分量大于 100', () => ({ ...makeInput(), motivation: { f_match: { L1: 101, L2: 2, L3: 3, P2: 4 } } })],
    ['F 分量 NaN', () => ({ ...makeInput(), motivation: { f_match: { L1: Number.NaN, L2: 2, L3: 3, P2: 4 } } })],
    ['卖点分量非有限数字', () => ({ ...makeInput(), motivation: validMotivation(60, Number.POSITIVE_INFINITY) })],
    ['E1 分量越界', () => ({ ...makeInput(), motivation: validMotivation(60, 80, 101) })],
    ['proposed_discount 小于 0.1', () => ({ ...makeInput(), proposed_discount: 0.09 })],
    ['proposed_discount 大于 1', () => ({ ...makeInput(), proposed_discount: 1.01 })],
    ['proposed_discount 超过两位小数', () => ({ ...makeInput(), proposed_discount: 0.291 })],
    ['proposed_discount 非有限数字', () => ({ ...makeInput(), proposed_discount: Number.NaN })],
    ['push_target 非法', () => ({ ...makeInput(), push_target: 'M6' })],
    ['q4_override_reason 非字符串或 null', () => ({ ...makeInput(), q4_override_reason: 10 })],
    ['operator_id 空白', () => ({ ...makeInput(), operator_id: '  ' })],
  ])('非法入参：%s 抛 M3_INPUT_INVALID 且零副作用', (_name, build) => {
    expectKernelError(() => evaluate(asInput(build())), 'M3_INPUT_INVALID');
    expectNoSideEffects();
  });

  it.each([
    1234567890,
    { reason: '对象理由' },
    true,
  ])('Q4 推送的非字符串理由 %# 抛 M3_INPUT_INVALID，消息点名字段且零副作用', (reason) => {
    expectKernelError(
      () => evaluate(asInput({ ...q4Input(), q4_override_reason: reason })),
      'M3_INPUT_INVALID',
      'q4_override_reason',
    );
    expectNoSideEffects();
  });

  it.each([0.1, 0.29, 1])('合法折率 %s（含两位小数浮点表示）通过入参校验并进入正常底线门禁', (discount) => {
    const envelope = evaluate(makeInput({ proposed_discount: discount }));
    expect(dataOf(envelope).proposed_discount).toBe(discount);
    if (discount < 0.7) {
      expect(envelope.ok).toBe(false);
      if (!envelope.ok) expect(envelope.error.code).toBe('DISCOUNT_BELOW_70');
    } else {
      expect(envelope.ok).toBe(true);
    }
  });

  it('商品卡自身不合法抛 M3_PRODUCT_CARD_INVALID，不伪装为失败信封', () => {
    const product = { ...validProduct(), objective_attrs: {} };
    expectKernelError(
      () => evaluate(makeInput({ product })),
      'M3_PRODUCT_CARD_INVALID',
      'objective_attrs',
    );
    expectNoSideEffects();
  });

  it('deps.traceability 缺上游项或时钟无效均包装成 M3_INPUT_INVALID', () => {
    expectKernelError(
      () =>
        evaluate(makeInput(), {
          ...makeDeps(),
          traceability: { dda_contract_version: '1.0.0' } as never,
        }),
      'M3_INPUT_INVALID',
      'traceability',
    );
    expectKernelError(
      () => evaluate(makeInput(), { ...makeDeps(), now: () => new Date('invalid') }),
      'M3_INPUT_INVALID',
      'traceability',
    );
    expectNoSideEffects();
  });

  it('缺省折率为 1.0；未注入时钟时仍生成合法溯源时间', () => {
    const deps: M3Deps = { traceability: TRACEABILITY_INPUT, store };
    const envelope = evaluate(makeInput(), deps);
    expect(envelope.ok).toBe(true);
    expect(dataOf(envelope).proposed_discount).toBe(1);
    expect(Number.isNaN(Date.parse(envelope.traceability.executed_at))).toBe(false);
  });
});

describe('M3 实体门禁（AO-M3-03）', () => {
  it.each([
    ['unsupported', true],
    ['full', false],
  ] as const)('gate_status=%s / allow_enter_m3=%s 返回 UNSUPPORTED_ENTITY，七键诊断不含分数', (gateStatus, allow) => {
    const envelope = evaluate(makeInput({ audience: validAudience(50, 70, gateStatus, allow) }));
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('预期失败信封');
    expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    expect(envelope.data).not.toBeNull();
    const diagnostics = envelope.data as Readonly<Record<string, unknown>>;
    expect(Object.keys(diagnostics)).toEqual(UNSUPPORTED_DIAGNOSTIC_KEYS);
    expect(diagnostics).toEqual({
      direction: 'person_to_product',
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-M3-001',
      product_id: 'PROD-SYN-M3-001',
      gate_status: gateStatus,
      allow_enter_m3: allow,
      pushed: false,
    });
    expect(JSON.stringify(diagnostics)).not.toMatch(/score|quadrant|breakdown|discount_floor/);
    expectNoSideEffects();
  });

  it('unsupported 实体门禁先于商品卡校验，返回失败信封而非商品卡异常', () => {
    const product = { ...validProduct(), objective_attrs: {} };
    const envelope = evaluate(
      makeInput({
        product,
        audience: validAudience(50, 70, 'unsupported', true),
      }),
    );
    expect(envelope.ok).toBe(false);
    if (!envelope.ok) expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    expectNoSideEffects();
  });

  it('gate_status=proxy 且 allow_enter_m3=false 时 UNSUPPORTED_ENTITY 先于 M3_ENTITY_PROXY', () => {
    const envelope = evaluate(
      makeInput({ audience: validAudience(50, 70, 'proxy', false) }),
    );
    expect(envelope.ok).toBe(false);
    if (!envelope.ok) expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    expectNoSideEffects();
  });

  it('unsupported 优先于 proxy / 融合分缺失与后续算分', () => {
    const audience: M3Audience = {
      gate_status: 'unsupported',
      allow_enter_m3: false,
      cross_platform_scores: null,
    };
    const envelope = evaluate(makeInput({ audience }));
    expect(envelope.ok).toBe(false);
    if (!envelope.ok) expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    expectNoSideEffects();
  });

  it('proxy 实体抛 M3_ENTITY_PROXY，即使融合分也为 null', () => {
    const audience: M3Audience = {
      gate_status: 'proxy',
      allow_enter_m3: true,
      cross_platform_scores: null,
    };
    expectKernelError(() => evaluate(makeInput({ audience })), 'M3_ENTITY_PROXY');
    expectNoSideEffects();
  });

  it.each([
    null,
    { s_p3: -0.01, s_s2_friction: 50 },
    { s_p3: 100.01, s_s2_friction: 50 },
    { s_p3: 50, s_s2_friction: -1 },
    { s_p3: 50, s_s2_friction: 101 },
    { s_p3: Number.NaN, s_s2_friction: 50 },
    { s_p3: 50 },
  ])('融合分缺失或越界 %# 抛 M3_AUDIENCE_SCORES_UNAVAILABLE', (scores) => {
    const audience = {
      ...validAudience(),
      cross_platform_scores: scores,
    } as unknown as M3Audience;
    expectKernelError(
      () => evaluate(makeInput({ audience })),
      'M3_AUDIENCE_SCORES_UNAVAILABLE',
    );
    expectNoSideEffects();
  });
});

describe('M3 防泄漏与齐码（AO-M3-02）', () => {
  it.each([
    ['卖点分量', validMotivation(60, 80)],
    ['E1 分量', validMotivation(60, undefined, 80)],
    ['卖点与 E1 同时传入', validMotivation(60, 80, 90)],
  ])('pre_launch 传入%s 即 M3_INPUT_INVALID', (_name, motivation) => {
    const product = validProduct({ lifecycleStage: 'pre_launch', size: null });
    expectKernelError(
      () => evaluate(makeInput({ product, motivation })),
      'M3_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('pre_launch 仅评价数非 0 即拒绝，不允许评价结果泄漏进 M', () => {
    const product = validProduct({ lifecycleStage: 'pre_launch', reviewCount: 1, positiveCount: 0 });
    expectKernelError(
      () => evaluate(makeInput({ product, motivation: validMotivation(70) })),
      'M3_INPUT_INVALID',
      'valid_review_count',
    );
    expectNoSideEffects();
  });

  it.each([null, 0, 0.1, 1])('pre_launch 齐码率 %s 均豁免，因子 1 且 size_warning=false', (size) => {
    const product = validProduct({ lifecycleStage: 'pre_launch', size });
    const data = dataOf(evaluate(makeInput({ product, motivation: validMotivation(70) })));
    expect(data.size_warning).toBe(false);
    expect(data.a_breakdown.size_penalty_factor).toBe(1);
    expect(data.feature_scope_used).toBe('pre_launch_f_only');
  });

  it('E1 未就绪的已上市款传入 E1 分量即拒绝', () => {
    const product = validProduct({ reviewCount: 29, positiveCount: 20 });
    expectKernelError(
      () => evaluate(makeInput({ product, motivation: validMotivation(60, 80, 90) })),
      'M3_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('29 / 30 评价边界：30 条允许 E1 分量并启用 0.3 摩擦折减', () => {
    const product29 = validProduct({ reviewCount: 29, positiveCount: 20 });
    const withoutE1 = dataOf(evaluate(makeInput({ product: product29 })));
    expect(withoutE1.a_breakdown.e1_ready).toBe(false);
    expect(withoutE1.a_breakdown.e1_friction_reduction).toBe(0);

    const product30 = validProduct({ reviewCount: 30, positiveCount: 20 });
    const withE1 = dataOf(
      evaluate(makeInput({ product: product30, motivation: validMotivation(60, 80, 90) })),
    );
    expect(withE1.a_breakdown.e1_ready).toBe(true);
    expect(withE1.a_breakdown.e1_friction_reduction).toBe(0.3);
    expect(withE1.m_breakdown.e1_positive_match).toBe(90);
  });

  it('已上市款缺齐码率抛 M3_SIZE_RATE_REQUIRED', () => {
    const product = validProduct({ size: null });
    expectKernelError(() => evaluate(makeInput({ product })), 'M3_SIZE_RATE_REQUIRED');
    expectNoSideEffects();
  });

  it('齐码率 0.6 不告警且因子 1；略低于 0.6 才告警并惩罚', () => {
    const atBoundary = dataOf(evaluate(makeInput({ product: validProduct({ size: 0.6 }) })));
    expect(atBoundary.size_warning).toBe(false);
    expect(atBoundary.a_breakdown.size_penalty_factor).toBe(1);

    const below = dataOf(evaluate(makeInput({ product: validProduct({ size: 0.599 }) })));
    expect(below.size_warning).toBe(true);
    expect(below.a_breakdown.size_penalty_factor).toBeCloseTo(0.8 + 0.2 * (0.599 / 0.6), 12);
  });
});

describe('M3 折扣红线（AO-M3-04）', () => {
  it('低于 0.7 返回 DISCOUNT_BELOW_70，诊断是 pushed=false 的完整评估且零副作用', () => {
    const envelope = evaluate(makeInput({ proposed_discount: 0.69, push_target: 'M4' }));
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('预期折扣红线失败');
    expect(envelope.error.code).toBe('DISCOUNT_BELOW_70');
    const diagnostics = dataOf(envelope);
    expect(Object.keys(diagnostics)).toEqual(EVALUATION_KEYS);
    expect(diagnostics).toMatchObject({
      m_score: 70,
      a_score: 72,
      quadrant: 'Q1',
      discount_floor_applied: 0.7,
      proposed_discount: 0.69,
      push_target: 'M4',
      pushed: false,
      override_audit_id: null,
    });
    expectNoSideEffects();
  });

  it('恰等于 0.7 放行；非 Q4 推送不落审计', () => {
    const envelope = evaluate(makeInput({ proposed_discount: 0.7, push_target: 'M4' }));
    expect(envelope.ok).toBe(true);
    expect(dataOf(envelope)).toMatchObject({ proposed_discount: 0.7, pushed: true });
    expectNoSideEffects();
  });

  it('有货品倍率且折率=1 时 discount_floor_applied=null，无折扣正常放行', () => {
    const product = validProduct({ costMultiplier: 2.5 });
    const envelope = evaluate(makeInput({ product, proposed_discount: 1, push_target: 'M5' }));
    expect(envelope.ok).toBe(true);
    expect(dataOf(envelope)).toMatchObject({
      discount_floor_applied: null,
      proposed_discount: 1,
      pushed: true,
    });
    expectNoSideEffects();
  });

  it.each([0.99, 0.1])('有货品倍率且折率=%s 小于 1 时毛利红线不可判定，Fail-Closed 且零副作用', (discount) => {
    const product = validProduct({ costMultiplier: 2.5 });
    expectKernelError(
      () => evaluate(makeInput({ product, proposed_discount: discount, push_target: 'M5' })),
      'M3_MARGIN_FLOOR_UNAVAILABLE',
      '商品已有货品倍率，AO 尚未实现已上市款毛利红线，无法判定该折率是否合规',
    );
    expectNoSideEffects();
  });

  it('非 Q4 推送的理由用途门禁先于折扣红线', () => {
    expectKernelError(
      () => evaluate(makeInput({
        push_target: 'M4',
        q4_override_reason: '这是十个字的有效理由测试',
        proposed_discount: 0.69,
      })),
      'M3_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('底线无法判定先于「不推送」返回：不推送 + 底线 null + 折率 0.5 仍抛错', () => {
    const product = validProduct({ costMultiplier: 2.5 });
    expectKernelError(
      () => evaluate(makeInput({ product, proposed_discount: 0.5, push_target: 'none' })),
      'M3_MARGIN_FLOOR_UNAVAILABLE',
    );
    expectNoSideEffects();
  });

  it('理由用途门禁先于「底线无法判定」：底线 null + 折率 0.5 + 非 Q4 带理由抛 M3_INPUT_INVALID', () => {
    const product = validProduct({ costMultiplier: 2.5 });
    expectKernelError(
      () => evaluate(makeInput({
        product,
        proposed_discount: 0.5,
        push_target: 'M4',
        q4_override_reason: '这是十个字的有效理由测试',
      })),
      'M3_INPUT_INVALID',
      'q4_override_reason',
    );
    expectNoSideEffects();
  });

  it('折扣门禁先于 Q4 软拦截', () => {
    const envelope = evaluate(q4Input({ proposed_discount: 0.69 }));
    expect(envelope.ok).toBe(false);
    if (!envelope.ok) expect(envelope.error.code).toBe('DISCOUNT_BELOW_70');
    expect(envelope.data).not.toHaveProperty('min_reason_chars');
    expectNoSideEffects();
  });
});

describe('M3 Q4 软拦截、审计与推送（AO-M3-05）', () => {
  it.each([
    { reason: null, provided: 0 },
    { reason: '   \n\t ', provided: 0 },
    { reason: ' 一 二 三 四 五 六 七 八 九 ', provided: 9 },
    { reason: '😀'.repeat(9), provided: 9 },
    { reason: '\u200B'.repeat(10), provided: 0 },
    { reason: '十\u200B个\u200B汉\u200B字', provided: 4 },
    { reason: '\u0301'.repeat(10), provided: 0 },
    { reason: '\uFE0F'.repeat(10), provided: 0 },
    { reason: '\u034F'.repeat(10), provided: 0 },
    { reason: '\u20E3'.repeat(10), provided: 0 },
    { reason: '\u0903'.repeat(10), provided: 0 },
    { reason: '\u0001'.repeat(10), provided: 0 },
    { reason: '十\u0301个\uFE0F汉\u034F字', provided: 4 },
  ])('Q4 推送理由有效码点数 $provided < 10 时拦截且零副作用', ({ reason, provided }) => {
    const envelope = evaluate(q4Input({ q4_override_reason: reason }));
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('预期 Q4 软拦截');
    expect(envelope.error.code).toBe('Q4_INTERCEPT_REQUIRED');
    const diagnostics = dataOf(envelope);
    expect(Object.keys(diagnostics)).toEqual([
      ...EVALUATION_KEYS,
      'min_reason_chars',
      'provided_chars',
    ]);
    expect(diagnostics).toMatchObject({
      quadrant: 'Q4',
      pushed: false,
      override_audit_id: null,
      min_reason_chars: 10,
      provided_chars: provided,
    });
    expectNoSideEffects();
  });

  it.each([
    ['十个汉字', ' 一 二 三 四 五 六 七 八 九 十 '],
    ['十个 Unicode 码点表情', '😀'.repeat(10)],
    ['十个 ASCII 数字', '1234567890'],
    ['十个全角标点', '\uFF01'.repeat(10)],
  ])('Q4 理由%s 恰好放行，落一条 12 键审计并广播一次', (_name, reason) => {
    const input = q4Input({ q4_override_reason: reason, operator_id: 'OP-SYN-001' });
    const envelope = evaluate(input);
    expect(envelope.ok).toBe(true);
    const data = dataOf(envelope);
    expect(data).toMatchObject({
      quadrant: 'Q4',
      pushed: true,
      override_audit_id: 'OVR-SYN-Q4-001',
    });
    const record = store.get<M3OverrideAuditData>(
      'ao_map_soft_override_audit',
      'OVR-SYN-Q4-001',
    );
    expect(record).not.toBeNull();
    if (record === null) throw new Error('Q4 放行必须落审计');
    expect(Object.keys(record.data)).toEqual(AUDIT_KEYS);
    expect(record.data).toEqual({
      override_id: 'OVR-SYN-Q4-001',
      product_id: input.product_id,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      direction: input.direction,
      m_score: 45,
      a_score: 50,
      quadrant: 'Q4',
      override_reason: reason,
      target_module: 'M5',
      operator_id: 'OP-SYN-001',
      operated_at: NOW,
    });
    expect(record.traceability).toEqual(envelope.traceability);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: 'ao_map_soft_override_audit',
      recordId: 'OVR-SYN-Q4-001',
      action: 'insert',
    });
  });

  it('Q4 不推送时不需要理由、操作人或 store，也不落审计', () => {
    const envelope = evaluate(q4Input({ push_target: 'none' }), makeDeps(null));
    expect(envelope.ok).toBe(true);
    expect(dataOf(envelope)).toMatchObject({ pushed: false, override_audit_id: null });
    expectNoSideEffects();
  });

  it.each(['Q1', 'Q2', 'Q3'] as const)('%s 推送 M4 / M5 直接放行且零落盘零广播', (quadrant) => {
    for (const target of ['M4', 'M5'] as const) {
      const envelope = evaluate(inputForQuadrant(quadrant, target));
      expect(envelope.ok).toBe(true);
      expect(dataOf(envelope)).toMatchObject({
        quadrant,
        push_target: target,
        pushed: true,
        override_audit_id: null,
      });
      expectNoSideEffects();
    }
  });

  it.each([
    ['非 Q4 推送使用理由', makeInput({ push_target: 'M4', q4_override_reason: '这是十个字的有效理由测试' })],
    ['Q4 不推送却使用理由', q4Input({ push_target: 'none', q4_override_reason: '这是十个字的有效理由测试' })],
  ])('%s 抛 M3_INPUT_INVALID', (_name, input) => {
    expectKernelError(() => evaluate(input), 'M3_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('Q4 有效理由缺 operator_id 抛 M3_INPUT_INVALID，不能匿名放行', () => {
    expectKernelError(
      () => evaluate(q4Input({ q4_override_reason: '这是十个字的有效理由测试' })),
      'M3_INPUT_INVALID',
      'operator_id',
    );
    expectNoSideEffects();
  });

  it('Q4 有效理由缺 store 抛 M3_STORE_REQUIRED，不能无审计放行', () => {
    expectKernelError(
      () =>
        evaluate(
          q4Input({
            q4_override_reason: '这是十个字的有效理由测试',
            operator_id: 'OP-SYN-001',
          }),
          makeDeps(null),
        ),
      'M3_STORE_REQUIRED',
      'deps.store',
    );
    expectNoSideEffects();
  });

  it('Q4 有效理由同时缺 operator_id 与 deps.store 时先报操作人，不能无操作人放行', () => {
    expectKernelError(
      () =>
        evaluate(
          q4Input({ q4_override_reason: '这是十个字的有效理由测试' }),
          makeDeps(null),
        ),
      'M3_INPUT_INVALID',
      'operator_id',
    );
    expectNoSideEffects();
  });

  it('标识生成器返回空白时拒绝写入', () => {
    expectKernelError(
      () =>
        evaluate(
          q4Input({
            q4_override_reason: '这是十个字的有效理由测试',
            operator_id: 'OP-SYN-001',
          }),
          makeDeps(store, '  '),
        ),
      'M3_INPUT_INVALID',
      'nextOverrideId',
    );
    expectNoSideEffects();
  });

  it('未注入标识生成器时使用 OVR-Q4- 前缀', () => {
    const deps: M3Deps = {
      traceability: TRACEABILITY_INPUT,
      store,
      now: () => new Date(NOW),
    };
    const data = dataOf(
      evaluate(
        q4Input({
          q4_override_reason: '这是十个字的有效理由测试',
          operator_id: 'OP-SYN-001',
        }),
        deps,
      ),
    );
    expect(data.override_audit_id).toMatch(/^OVR-Q4-[0-9a-f-]{36}$/);
    expect(store.list('ao_map_soft_override_audit')).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it('审计主键撞号时原样抛存储错误，不写第二条也不广播第二次', () => {
    const input = q4Input({
      q4_override_reason: '这是十个字的有效理由测试',
      operator_id: 'OP-SYN-001',
    });
    expect(evaluate(input).ok).toBe(true);
    expect(() => evaluate(input)).toThrow();
    expect(store.list('ao_map_soft_override_audit')).toHaveLength(1);
    expect(events).toHaveLength(1);
  });
});

describe('M3 MOCK-03 黄金样例（AO-M3-06）', () => {
  function goldenInput(caseId: string): M3Input {
    const fixtureCase = MOCK_03.data.cases.find((candidate) => candidate.case_id === caseId);
    if (fixtureCase === undefined) throw new Error(`MOCK-03 缺少 ${caseId}`);
    const fixtureProduct = MOCK_03.data.products.find(
      (candidate) => candidate.product_id === fixtureCase.product_id,
    );
    if (fixtureProduct === undefined) throw new Error(`MOCK-03 缺少商品 ${fixtureCase.product_id}`);
    const reviewCount =
      fixtureProduct.lifecycle_stage === 'pre_launch'
        ? 0
        : fixtureProduct.lifecycle_stage === 'scale'
          ? 45
          : 10;
    const product = validProduct({
      productId: fixtureProduct.product_id,
      lifecycleStage: fixtureProduct.lifecycle_stage,
      tagPrice: fixtureProduct.tag_price,
      size: fixtureCase.size_completeness_rate,
      reviewCount,
      positiveCount: Math.min(reviewCount, 40),
    });
    const unsupported = caseId === 'CASE-SYN-M3-05';
    const audience = unsupported
      ? validAudience(50, 70, 'unsupported', false)
      : caseId === 'CASE-SYN-M3-02'
        ? validAudience(0, 70)
        : caseId === 'CASE-SYN-M3-03'
          ? validAudience(100, 50)
          : caseId === 'CASE-SYN-M3-04'
            ? validAudience(30, 90)
            : validAudience(50, 70);
    const motivation =
      caseId === 'CASE-SYN-M3-02'
        ? validMotivation(70)
        : caseId === 'CASE-SYN-M3-03'
          ? validMotivation(40)
          : caseId === 'CASE-SYN-M3-04'
            ? validMotivation(45, 45, 45)
            : validMotivation(60, 80);
    return makeInput({
      direction: fixtureCase.direction,
      entity_type: fixtureCase.entity_type,
      entity_id: fixtureCase.entity_id,
      product_id: fixtureCase.product_id,
      product,
      audience,
      motivation,
      proposed_discount: fixtureCase.proposed_discount,
      push_target: fixtureCase.push_target,
      q4_override_reason: fixtureCase.q4_override_reason,
    });
  }

  it.each(MOCK_03.expected.cases.map((expected) => [expected.case_id] as const))(
    '%s 的错误码、pushed 与适用的四个结论字段逐字段复现',
    (caseId) => {
      const fixtureCase = MOCK_03.data.cases.find((candidate) => candidate.case_id === caseId);
      const expected = MOCK_03.expected.cases.find((candidate) => candidate.case_id === caseId);
      if (fixtureCase === undefined || expected === undefined) throw new Error('黄金夹具行不完整');
      const envelope = evaluate(goldenInput(caseId));
      const data = dataOf(envelope);
      const actual = {
        error_code: envelope.ok ? null : envelope.error.code,
        pushed: data.pushed,
      };
      expect(actual).toEqual({ error_code: expected.error_code, pushed: expected.pushed });
      expect(resolveMapQuadrant(fixtureCase.map_scores.m_score, fixtureCase.map_scores.a_score)).toBe(
        expected.quadrant,
      );
      if (expected.error_code !== 'UNSUPPORTED_ENTITY') {
        expect({
          quadrant: data.quadrant,
          feature_scope_used: data.feature_scope_used,
          discount_floor_applied: data.discount_floor_applied,
          size_warning: data.size_warning,
        }).toEqual({
          quadrant: expected.quadrant,
          feature_scope_used: expected.feature_scope_used,
          discount_floor_applied: expected.discount_floor_applied,
          size_warning: expected.size_warning,
        });
      } else {
        expect(Object.keys(data)).toEqual(UNSUPPORTED_DIAGNOSTIC_KEYS);
        expect(JSON.stringify(data)).not.toMatch(/score|quadrant|breakdown|discount_floor/);
      }
      expectNoSideEffects();
    },
  );
});

describe('M3 重放与不可变（AO-M3-07）', () => {
  it('普通评估与折扣失败在同输入、同注入时钟下逐字节重放', () => {
    const successInput = makeInput();
    const first = evaluate(successInput);
    const second = evaluate(successInput);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const discountInput = makeInput({ proposed_discount: 0.69, push_target: 'M4' });
    const firstFailure = evaluate(discountInput);
    const secondFailure = evaluate(discountInput);
    expect(JSON.stringify(secondFailure)).toBe(JSON.stringify(firstFailure));
    expectNoSideEffects();
  });

  it('Q4 放行在两个空 Store 中以同时钟同标识重放，信封逐字节一致且各只写一条', () => {
    const input = q4Input({
      q4_override_reason: '这是十个字的有效理由测试',
      operator_id: 'OP-SYN-001',
    });
    const secondStore = openStore(join(root, 'runtime-replay', 'runtime.db'));
    const secondEvents: RuntimeMutatedEvent[] = [];
    secondStore.events.subscribe((event) => secondEvents.push(event));
    try {
      const first = evaluate(input, makeDeps(store, 'OVR-SYN-REPLAY'));
      const second = evaluate(input, makeDeps(secondStore, 'OVR-SYN-REPLAY'));
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(store.list('ao_map_soft_override_audit')).toHaveLength(1);
      expect(secondStore.list('ao_map_soft_override_audit')).toHaveLength(1);
      expect(events).toHaveLength(1);
      expect(secondEvents).toHaveLength(1);
    } finally {
      secondStore.close();
    }
  });

  it('成功信封、评估结论及所有嵌套拆解均冻结', () => {
    const envelope = evaluate();
    expect(Object.isFrozen(envelope)).toBe(true);
    expect(Object.isFrozen(envelope.traceability)).toBe(true);
    const data = dataOf(envelope);
    expect(Object.isFrozen(data)).toBe(true);
    expect(Object.isFrozen(data.m_breakdown)).toBe(true);
    expect(Object.isFrozen(data.m_breakdown.f_match)).toBe(true);
    expect(Object.isFrozen(data.a_breakdown)).toBe(true);
  });

  it('折扣与 Q4 失败信封、错误、诊断及嵌套拆解均冻结', () => {
    for (const envelope of [
      evaluate(makeInput({ proposed_discount: 0.69 })),
      evaluate(q4Input()),
      evaluate(makeInput({ audience: validAudience(50, 70, 'unsupported', false) })),
    ]) {
      expect(envelope.ok).toBe(false);
      expect(Object.isFrozen(envelope)).toBe(true);
      expect(Object.isFrozen(envelope.error)).toBe(true);
      expect(Object.isFrozen(envelope.traceability)).toBe(true);
      expect(Object.isFrozen(envelope.data)).toBe(true);
      const data = dataOf(envelope) as M3Evaluation & {
        readonly m_breakdown?: M3Evaluation['m_breakdown'];
      };
      if (data.m_breakdown !== undefined) {
        expect(Object.isFrozen(data.m_breakdown)).toBe(true);
        expect(Object.isFrozen(data.m_breakdown.f_match)).toBe(true);
        expect(Object.isFrozen(data.a_breakdown)).toBe(true);
      }
    }
    expectNoSideEffects();
  });
});
