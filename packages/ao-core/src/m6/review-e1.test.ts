import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_06 } from '../fixtures/mock-06.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { TRACEABILITY_MANDATORY_KEYS } from '../traceability.js';
import { M6KernelError, reviewE1AndExportProposal } from './index.js';
import type {
  M6AdoptInput,
  M6Deps,
  M6EvolutionData,
  M6ExportInput,
  M6ExportReview,
  M6Input,
  M6InspectInput,
  M6KernelErrorCode,
  M6Product,
  M6Review,
} from './index.js';

const NOW = '2026-12-10T08:00:00.000Z';
const LATER = '2026-12-10T09:30:00.000Z';
const TABLE = 'ao_e1_benefit_evolution' as const;
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.1',
  dda_snapshot_id: 'SNAP-SYN-M6-001',
  doa_contract_version: '1.0.0',
} as const;
const DIAGNOSTIC_KEYS = [
  'product_id',
  'scope',
  'clustering_unlocked',
  'days_since_launch',
  'valid_review_count',
  'required_min_days',
  'required_min_reviews',
  'gap_days',
  'gap_reviews',
  'ops_snapshot',
] as const;
const REVIEW_KEYS = [
  'product_id',
  'action',
  'scope',
  'clustering_unlocked',
  'days_since_launch',
  'valid_review_count',
  'gap_days',
  'gap_reviews',
  'defect_return_rate',
  'ops_snapshot',
  'prior_map',
  'new_positive_terms',
  'top_negative_clusters',
  'term_review_ref_counts',
  'anomaly_tag',
  'size_warning_to_m5',
  'planning_redesign_note',
  'adopted_v2_benefit',
  'evolution_id',
  'governance_proposal_bundle',
] as const;
const EXPORT_REVIEW_KEYS = [
  'product_id',
  'action',
  'scope',
  'clustering_unlocked',
  'days_since_launch',
  'valid_review_count',
  'gap_days',
  'gap_reviews',
  'defect_return_rate',
  'ops_snapshot',
  'prior_map',
  'anomaly_tag',
  'adopted_v2_benefit',
  'evolution_id',
  'governance_proposal_bundle',
] as const;
const RECORD_KEYS = [
  'evolution_id',
  'product_id',
  'days_since_launch',
  'valid_review_count',
  'defect_return_rate',
  'new_positive_terms_json',
  'adopted_v2_benefit',
  'size_warning_to_m5',
  'planning_redesign_note',
  'anomaly_tag',
  'governance_export_batch',
  'approved_by',
  'approved_at',
  'exported_by',
  'exported_at',
] as const;
const BUNDLE_KEYS = [
  'proposal_batch_id',
  'product_id',
  'e1_to_v2_benefit_upgrades',
  'ao_weight_calibration_notes',
  'traceability',
] as const;

interface ProductOptions {
  readonly productId?: string;
  readonly days?: number;
  readonly reviews?: number;
  readonly positiveReviews?: number;
  readonly mScore?: number;
  readonly quadrant?: M6Product['prior_quadrant'];
  readonly defectRate?: number;
  readonly sellThrough?: number;
  readonly avgDiscount?: number;
  readonly grossMargin?: number;
  readonly weeksOfSupply?: number;
}

function validProduct(options: ProductOptions = {}): M6Product {
  const reviews = options.reviews ?? 30;
  return {
    product_id: options.productId ?? 'PROD-SYN-M6-001',
    days_since_launch: options.days ?? 20,
    prior_m_score: options.mScore ?? 72,
    prior_quadrant: options.quadrant ?? 'Q1',
    review_stats: {
      valid_review_count: reviews,
      valid_positive_count: options.positiveReviews ?? Math.min(25, reviews),
      defect_return_rate: options.defectRate ?? 0.12,
    },
    ops_snapshot: {
      sell_through_rate: options.sellThrough ?? 0.28,
      avg_discount: options.avgDiscount ?? 0.86,
      gross_margin_rate: options.grossMargin ?? 0.5,
      weeks_of_supply: options.weeksOfSupply ?? 2.5,
    },
  };
}

function inspectInput(
  product: M6Product = validProduct(),
  overrides: Partial<M6InspectInput> = {},
): M6InspectInput {
  return {
    action: 'inspect',
    product_id: product.product_id,
    product,
    v1_selling_points: ['合成·轻暖'],
    e1_positive_terms: ['合成·轻暖', '合成·柔软', '合成·防风'],
    e1_negative_terms: ['合成·偏小', '合成·袖长'],
    review_ref_counts: {
      '合成·轻暖': 12,
      '合成·柔软': 8,
      '合成·防风': 5,
      '合成·偏小': 3,
    },
    ...overrides,
  };
}

function adoptInput(
  product: M6Product = validProduct(),
  overrides: Partial<M6AdoptInput> = {},
): M6AdoptInput {
  return {
    ...inspectInput(product),
    action: 'adopt_v2_b',
    adopted_benefit_terms: ['合成·柔软'],
    approved_by: 'GOV-SYN-M6-001',
    ...overrides,
  };
}

function exportInput(
  product: M6Product = validProduct(),
  overrides: Partial<M6ExportInput> = {},
): M6ExportInput {
  return {
    action: 'export_proposal',
    product_id: product.product_id,
    product,
    approved_by: 'GOV-SYN-M6-001',
    ...overrides,
  };
}

function withoutKey<T>(value: T, key: string): T {
  return Object.fromEntries(
    Object.entries(value as object).filter(([name]) => name !== key),
  ) as T;
}

function asInput(value: unknown): M6Input {
  return value as M6Input;
}

function dataOf<T>(envelope: AoEnvelope<T>): T {
  if (!envelope.ok) throw new Error(`期望 M6 成功信封，实际得到 ${envelope.error.code}`);
  return envelope.data;
}

function expectKernelError(
  fn: () => unknown,
  code: M6KernelErrorCode,
  messagePart?: string,
): M6KernelError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof M6KernelError)) throw error;
    expect(error.code).toBe(code);
    if (messagePart !== undefined) expect(error.message).toContain(messagePart);
    return error;
  }
  throw new Error(`期望抛出 ${code}`);
}

let root: string;
let store: RuntimeStore;
let stores: RuntimeStore[];
let events: RuntimeMutatedEvent[];

function openStore(path = join(root, 'runtime', 'runtime.db'), now = NOW): RuntimeStore {
  const opened = openRuntimeStore({
    dbPath: path,
    extraRepoRoots: [],
    now: () => new Date(now),
  });
  stores.push(opened);
  return opened;
}

function subscribe(target: RuntimeStore): void {
  target.events.subscribe((event) => events.push(event));
}

function makeDeps(target: RuntimeStore | null = store, now = NOW): M6Deps {
  return {
    traceability: TRACEABILITY_INPUT,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(now),
    nextEvolutionId: () => 'EVO-E1-SYN-0001',
    nextProposalBatchId: () => 'GOV-E1-SYN-0001',
  } as M6Deps;
}

function review(
  input?: M6InspectInput | M6AdoptInput,
  deps?: M6Deps,
): AoEnvelope<M6Review>;
function review(
  input: M6ExportInput,
  deps?: M6Deps,
): AoEnvelope<M6ExportReview>;
function review(
  input: M6Input,
  deps?: M6Deps,
): AoEnvelope<M6Review | M6ExportReview>;
function review(
  input: M6Input = inspectInput(),
  deps: M6Deps = makeDeps(),
): AoEnvelope<M6Review | M6ExportReview> {
  return reviewE1AndExportProposal(input, deps);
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

function seedAdopted(
  product: M6Product = validProduct(),
  terms: readonly string[] = ['合成·柔软'],
): M6Review {
  const adopted = dataOf(review(adoptInput(product, { adopted_benefit_terms: terms })));
  events.length = 0;
  return adopted;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m6-kernel-'));
  stores = [];
  store = openStore();
  events = [];
  subscribe(store);
});

afterEach(() => {
  for (const opened of stores) opened.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M6 聚类门禁（AO-M6-01 / R3 / R13）', () => {
  it('恰 14 天且 20 条解锁，成功诊断间隙均为 0', () => {
    const product = validProduct({ days: 14, reviews: 20, positiveReviews: 20 });
    const result = dataOf(review(inspectInput(product)));
    expect(result.clustering_unlocked).toBe(true);
    expect(result.scope).toBe('product_global_only');
    expect(result.gap_days).toBe(0);
    expect(result.gap_reviews).toBe(0);
    expect(result.days_since_launch).toBe(14);
    expect(result.valid_review_count).toBe(20);
    expectNoSideEffects();
  });

  it.each([
    [13, 19, 1, 1],
    [13, 25, 1, 0],
    [20, 19, 0, 1],
  ])('%i 天 / %i 条锁止并披露差 %i 天 / %i 条', (days, reviews, gapDays, gapReviews) => {
    const product = validProduct({ days, reviews, positiveReviews: Math.min(10, reviews) });
    const envelope = review(inspectInput(product));
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('预期锁止失败信封');
    expect(envelope.error).toEqual({
      code: 'CLUSTERING_GATE_UNMET',
      message: `商品 ${product.product_id} 上架 ${String(days)} 天、有效评价 ${String(reviews)} 条，未满足「上架 ≥ 14 天且有效评价 ≥ 20 条」的聚类门槛（还差 ${String(gapDays)} 天 / ${String(gapReviews)} 条），暂不输出评价聚类。`,
      recovery_action: 'KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP',
    });
    expect(Object.keys(envelope.data ?? {})).toEqual(DIAGNOSTIC_KEYS);
    expect(envelope.data).toEqual({
      product_id: product.product_id,
      scope: 'product_global_only',
      clustering_unlocked: false,
      days_since_launch: days,
      valid_review_count: reviews,
      required_min_days: 14,
      required_min_reviews: 20,
      gap_days: gapDays,
      gap_reviews: gapReviews,
      ops_snapshot: product.ops_snapshot,
    });
    expect(envelope.data).not.toHaveProperty('anomaly_tag');
    expect(envelope.data).not.toHaveProperty('new_positive_terms');
    expect(envelope.data).not.toHaveProperty('size_warning_to_m5');
    expect(envelope.data).not.toHaveProperty('planning_redesign_note');
    expect(JSON.stringify(envelope.data)).not.toContain('合成·柔软');
    expectNoSideEffects();
  });

  it.each(['inspect', 'adopt_v2_b', 'export_proposal'] as const)(
    '%s 在锁止态均被同一门禁拦截且零副作用',
    (action) => {
      const product = validProduct({ days: 13, reviews: 19, positiveReviews: 10 });
      const input = action === 'inspect'
        ? inspectInput(product)
        : action === 'adopt_v2_b'
          ? adoptInput(product)
          : exportInput(product);
      const envelope = review(input);
      expect(envelope.ok).toBe(false);
      if (!envelope.ok) expect(envelope.error.code).toBe('CLUSTERING_GATE_UNMET');
      expectNoSideEffects();
    },
  );
});

describe('M6 新增好评词与词计数（AO-M6-02 / R1 / R2）', () => {
  it('仅按 trim 后逐字比较过滤 V1 卖点，保持正向词输入顺序且不改写语义词', () => {
    const result = dataOf(review(inspectInput(validProduct(), {
      v1_selling_points: [' 合成·轻暖 ', '合成·通勤'],
      e1_positive_terms: [' 合成·柔软 ', '合成·轻暖 ', '合成·轻盈保暖', ' 合成·通勤', '合成·防风'],
      e1_negative_terms: [],
      review_ref_counts: {
        '合成·柔软': 8,
        '合成·轻暖': 12,
        '合成·轻盈保暖': 4,
        '合成·通勤': 3,
        '合成·防风': 2,
      },
    })));
    expect(result.new_positive_terms).toEqual(['合成·柔软', '合成·轻盈保暖', '合成·防风']);
    expect(Object.keys(result.term_review_ref_counts)).toEqual([
      '合成·柔软',
      '合成·轻暖',
      '合成·轻盈保暖',
      '合成·通勤',
      '合成·防风',
    ]);
    expect(result.term_review_ref_counts).toEqual({
      '合成·柔软': 8,
      '合成·轻暖': 12,
      '合成·轻盈保暖': 4,
      '合成·通勤': 3,
      '合成·防风': 2,
    });
  });

  it('词引用计数先列全部正向词再列负向词，缺省如实为 null', () => {
    const result = dataOf(review());
    expect(Object.keys(result.term_review_ref_counts)).toEqual([
      '合成·轻暖',
      '合成·柔软',
      '合成·防风',
      '合成·偏小',
      '合成·袖长',
    ]);
    expect(result.term_review_ref_counts['合成·袖长']).toBeNull();
  });

  it.each([
    ['正向词空白', inspectInput(validProduct(), { e1_positive_terms: ['合成·柔软', '  '] })],
    ['负向词空白', inspectInput(validProduct(), { e1_negative_terms: ['\t'] })],
    ['V1 卖点空白', inspectInput(validProduct(), { v1_selling_points: [' '] })],
    ['负向词 trim 后重复', inspectInput(validProduct(), { e1_negative_terms: ['合成·偏小', '合成·偏小 '] })],
  ])('%s 抛 M6_INPUT_INVALID，零写入零广播', (_name, input) => {
    expectKernelError(() => review(input), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('正向词 trim 后重复因重复本身抛 M6_INPUT_INVALID（F-6）', () => {
    expectKernelError(
      () => review(inspectInput(validProduct(), {
        e1_positive_terms: ['合成·柔软', ' 合成·柔软 '],
        review_ref_counts: {},
      })),
      'M6_INPUT_INVALID',
      '重复',
    );
    expectNoSideEffects();
  });

  it('正负向词交叉重复因重复本身抛 M6_INPUT_INVALID（F-6）', () => {
    expectKernelError(
      () => review(inspectInput(validProduct(), {
        e1_negative_terms: [' 合成·柔软'],
        review_ref_counts: {},
      })),
      'M6_INPUT_INVALID',
      '重复',
    );
    expectNoSideEffects();
  });
});

describe('M6 异常捞取（AO-M6-03 / R3）', () => {
  it.each([
    [60, 'Q1', 0.349, 'high_score_low_sale'],
    [60, 'Q2', 0.35, 'normal'],
    [72, 'Q1', 0.8, 'normal'],
    [59, 'Q3', 0.7, 'low_score_hit'],
    [59, 'Q4', 0.699, 'normal'],
    [59, 'Q3', 0.2, 'normal'],
  ] as const)('M=%i / %s / 售罄率 %s 标记为 %s', (mScore, quadrant, sellThrough, expected) => {
    const product = validProduct({ mScore, quadrant, sellThrough });
    expect(dataOf(review(inspectInput(product))).anomaly_tag).toBe(expected);
  });

  it.each([
    [60, 'Q3'],
    [60, 'Q4'],
    [59, 'Q1'],
    [59, 'Q2'],
  ] as const)('M=%i 与象限 %s 不一致时抛 M6_INPUT_INVALID', (mScore, quadrant) => {
    expectKernelError(
      () => review(inspectInput(validProduct({ mScore, quadrant }))),
      'M6_INPUT_INVALID',
      'prior_quadrant',
    );
    expectNoSideEffects();
  });
});

describe('M6 差评双路分流与固定模板（AO-M6-04 / R4）', () => {
  it('有负向词时逐字拼装排雷与改版事实，trim 词且百分比保留一位', () => {
    const result = dataOf(review(inspectInput(validProduct({ defectRate: 0.12 }), {
      e1_positive_terms: [],
      e1_negative_terms: [' 合成·偏小一码 ', '合成·袖长偏长'],
      review_ref_counts: {},
    })));
    expect(result.top_negative_clusters).toEqual(['合成·偏小一码', '合成·袖长偏长']);
    expect(result.size_warning_to_m5).toBe(
      '尺码/版型排雷：买家集中反馈「合成·偏小一码」「合成·袖长偏长」；终端退疵率 12.0%。',
    );
    expect(result.planning_redesign_note).toBe(
      '企划改版反馈：款 PROD-SYN-M6-001 终端退疵率 12.0%，负向高频词「合成·偏小一码」「合成·袖长偏长」。',
    );
  });

  it('无负向词时两段文案均为 null，不生成建议话术', () => {
    const result = dataOf(review(inspectInput(validProduct(), {
      e1_negative_terms: [],
      review_ref_counts: {
        '合成·轻暖': 12,
        '合成·柔软': 8,
        '合成·防风': 5,
      },
    })));
    expect(result.top_negative_clusters).toEqual([]);
    expect(result.size_warning_to_m5).toBeNull();
    expect(result.planning_redesign_note).toBeNull();
    expect(Object.keys(result)).not.toContain('recommended_copy_tip');
  });
});

describe('M6 inspect 与 V2 实证 B 升级（AO-M6-05 / R6 / R8 / R12）', () => {
  it('inspect 返回固定键序、当前口碑结论与空升级状态，不写库不广播', () => {
    const envelope = review();
    const result = dataOf(envelope);
    expect(Object.keys(result)).toEqual(REVIEW_KEYS);
    expect(Object.keys(result.ops_snapshot)).toEqual([
      'sell_through_rate',
      'avg_discount',
      'gross_margin_rate',
      'weeks_of_supply',
    ]);
    expect(Object.keys(result.prior_map)).toEqual(['m_score', 'quadrant']);
    expect(result).toMatchObject({
      action: 'inspect',
      new_positive_terms: ['合成·柔软', '合成·防风'],
      adopted_v2_benefit: [],
      evolution_id: null,
      governance_proposal_bundle: null,
    });
    expectNoSideEffects();
  });

  it('adopt_v2_b 新建恰一条固定键序记录并广播一次 insert', () => {
    const result = dataOf(review(adoptInput()));
    expect(result.evolution_id).toBe('EVO-E1-SYN-0001');
    expect(result.adopted_v2_benefit).toEqual([
      { term: '合成·柔软', review_ref_count: 8, adopted_at: NOW },
    ]);
    expect(result.governance_proposal_bundle).toBeNull();
    const records = store.list<M6EvolutionData>(TABLE);
    expect(records).toHaveLength(1);
    expect(Object.keys(records[0]!.data)).toEqual(RECORD_KEYS);
    expect(records[0]!.data).toEqual({
      evolution_id: 'EVO-E1-SYN-0001',
      product_id: 'PROD-SYN-M6-001',
      days_since_launch: 20,
      valid_review_count: 30,
      defect_return_rate: 0.12,
      new_positive_terms_json: [
        { term: '合成·柔软', review_ref_count: 8 },
        { term: '合成·防风', review_ref_count: 5 },
      ],
      adopted_v2_benefit: [
        { term: '合成·柔软', review_ref_count: 8, adopted_at: NOW },
      ],
      size_warning_to_m5: '尺码/版型排雷：买家集中反馈「合成·偏小」「合成·袖长」；终端退疵率 12.0%。',
      planning_redesign_note: '企划改版反馈：款 PROD-SYN-M6-001 终端退疵率 12.0%，负向高频词「合成·偏小」「合成·袖长」。',
      anomaly_tag: 'high_score_low_sale',
      governance_export_batch: null,
      approved_by: 'GOV-SYN-M6-001',
      approved_at: NOW,
      exported_by: null,
      exported_at: null,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: TABLE,
      recordId: 'EVO-E1-SYN-0001',
      action: 'insert',
    });
    const inspected = dataOf(review());
    expect(inspected.evolution_id).toBe('EVO-E1-SYN-0001');
    expect(inspected.adopted_v2_benefit).toEqual(result.adopted_v2_benefit);
    expect(events).toHaveLength(1);
  });

  it('全部词已采纳时幂等返回，零写入零广播且标识生成器不再调用', () => {
    const first = seedAdopted();
    const before = store.get(TABLE, first.evolution_id!);
    let idCalls = 0;
    const deps = { ...makeDeps(), nextEvolutionId: () => {
      idCalls += 1;
      return 'EVO-E1-SYN-UNUSED';
    } };
    const repeated = dataOf(review(adoptInput(), deps));
    expect(repeated).toEqual(first);
    expect(store.get(TABLE, first.evolution_id!)?.updated_at).toBe(before?.updated_at);
    expect(store.list(TABLE)).toHaveLength(1);
    expect(events).toEqual([]);
    expect(idCalls).toBe(0);
  });

  it('部分词已采纳时只追加新词，保留原 adopted_at 并恰广播一次 update', () => {
    const first = seedAdopted();
    const result = dataOf(review(
      adoptInput(validProduct(), { adopted_benefit_terms: ['合成·柔软', ' 合成·防风 '] }),
      makeDeps(store, LATER),
    ));
    expect(result.evolution_id).toBe(first.evolution_id);
    expect(result.adopted_v2_benefit).toEqual([
      { term: '合成·柔软', review_ref_count: 8, adopted_at: NOW },
      { term: '合成·防风', review_ref_count: 5, adopted_at: LATER },
    ]);
    const record = store.get<M6EvolutionData>(TABLE, first.evolution_id!);
    expect(Object.keys(record!.data)).toEqual(RECORD_KEYS);
    expect(record?.data.approved_at).toBe(LATER);
    expect(record?.data.adopted_v2_benefit[0]?.adopted_at).toBe(NOW);
    expect(store.list(TABLE)).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'update', recordId: first.evolution_id });
  });

  it.each([
    ['缺失', withoutKey(adoptInput(), 'approved_by')],
    ['空白', adoptInput(validProduct(), { approved_by: ' \t' })],
  ])('adopt_v2_b 审核人%s 抛 M6_REVIEWER_REQUIRED，零副作用', (_name, input) => {
    expectKernelError(() => review(input), 'M6_REVIEWER_REQUIRED');
    expectNoSideEffects();
  });

  it('adopted_benefit_terms 为空或 trim 后重复均抛 M6_INPUT_INVALID', () => {
    expectKernelError(
      () => review(adoptInput(validProduct(), { adopted_benefit_terms: [] })),
      'M6_INPUT_INVALID',
    );
    expectKernelError(
      () => review(adoptInput(validProduct(), {
        adopted_benefit_terms: ['合成·柔软', ' 合成·柔软 '],
      })),
      'M6_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it.each(['合成·轻暖', '买家未提及'])('不能采纳非新增好评词 %s', (term) => {
    expectKernelError(
      () => review(adoptInput(validProduct(), { adopted_benefit_terms: [term] })),
      'M6_TERM_NOT_ADOPTABLE',
    );
    expectNoSideEffects();
  });

  it.each(['', ' ', 7])('新建标识返回 %s 时抛 M6_INPUT_INVALID，零写入零广播', (value) => {
    const deps = { ...makeDeps(), nextEvolutionId: () => value } as unknown as M6Deps;
    expectKernelError(() => review(adoptInput(), deps), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('默认进化与提案标识带规定前缀', () => {
    const deps: M6Deps = {
      traceability: TRACEABILITY_INPUT,
      store,
      now: () => new Date(NOW),
    };
    const adopted = dataOf(review(adoptInput(), deps));
    expect(adopted.evolution_id).toMatch(/^EVO-E1-[0-9a-f-]{36}$/);
    events.length = 0;
    const exported = dataOf(review(exportInput(), deps));
    expect(exported.governance_proposal_bundle?.proposal_batch_id).toMatch(
      /^GOV-E1-[0-9a-f-]{36}$/,
    );
  });
});

describe('M6 治理提案包（AO-M6-06 / R9 / R10 / R11）', () => {
  it('导出全部已采纳词与高分低销校准说明，记录批次并广播一次 update', () => {
    const adopted = seedAdopted(validProduct({ sellThrough: 0.285, avgDiscount: 0.7 }), [
      '合成·柔软',
      '合成·防风',
    ]);
    const result = dataOf(review(
      exportInput(validProduct({ sellThrough: 0.285, avgDiscount: 0.7 })),
      makeDeps(store, LATER),
    ));
    expect(Object.keys(result)).toEqual(EXPORT_REVIEW_KEYS);
    for (const key of [
      'new_positive_terms',
      'top_negative_clusters',
      'term_review_ref_counts',
      'size_warning_to_m5',
      'planning_redesign_note',
    ]) {
      expect(result).not.toHaveProperty(key);
    }
    const bundle = result.governance_proposal_bundle;
    expect(bundle).not.toBeNull();
    expect(Object.keys(bundle!)).toEqual(BUNDLE_KEYS);
    expect(bundle).toEqual({
      proposal_batch_id: 'GOV-E1-SYN-0001',
      product_id: 'PROD-SYN-M6-001',
      e1_to_v2_benefit_upgrades: [
        {
          product_id: 'PROD-SYN-M6-001',
          term: '合成·柔软',
          review_ref_count: 8,
          adopted_at: NOW,
        },
        {
          product_id: 'PROD-SYN-M6-001',
          term: '合成·防风',
          review_ref_count: 5,
          adopted_at: NOW,
        },
      ],
      ao_weight_calibration_notes: [
        {
          product_id: 'PROD-SYN-M6-001',
          anomaly_tag: 'high_score_low_sale',
          prior_m_score: 72,
          prior_quadrant: 'Q1',
          sell_through_rate: 0.285,
          avg_discount: 0.7,
          note: 'MAP 前期判定 Q1（M=72），款级累计售罄率 28.5% 低于高分低销线 35%，建议复核 M 分权重与定价折扣（平均折扣 7 折）。',
        },
      ],
      traceability: {
        dda_contract_version: '1.0.1',
        dda_snapshot_id: 'SNAP-SYN-M6-001',
        doa_contract_version: '1.0.0',
        ao_rule_version: 'ao-rules-v2.0.0',
        external_model_version: 'N/A',
      },
    });
    expect(Object.keys(bundle!.traceability)).toEqual(TRACEABILITY_MANDATORY_KEYS);
    expect(bundle!.e1_to_v2_benefit_upgrades.every((entry) =>
      Object.keys(entry).join(',') === 'product_id,term,review_ref_count,adopted_at')).toBe(true);
    expect(bundle!.ao_weight_calibration_notes.every((entry) =>
      Object.keys(entry).join(',') === 'product_id,anomaly_tag,prior_m_score,prior_quadrant,sell_through_rate,avg_discount,note')).toBe(true);
    const record = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(record?.data.governance_export_batch).toBe('GOV-E1-SYN-0001');
    expect(record?.data.exported_by).toBe('GOV-SYN-M6-001');
    expect(record?.data.exported_at).toBe(LATER);
    expect(record?.data.approved_by).toBe('GOV-SYN-M6-001');
    expect(record?.data.approved_at).toBe(NOW);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'update', recordId: adopted.evolution_id });
  });

  it('低分爆卖恰 0.70 时生成固定校准说明；记录不存在也可导出非空包', () => {
    const product = validProduct({ mScore: 59, quadrant: 'Q3', sellThrough: 0.7 });
    const result = dataOf(review(exportInput(product)));
    expect(result.governance_proposal_bundle?.e1_to_v2_benefit_upgrades).toEqual([]);
    expect(result.governance_proposal_bundle?.ao_weight_calibration_notes).toEqual([
      {
        product_id: product.product_id,
        anomaly_tag: 'low_score_hit',
        prior_m_score: 59,
        prior_quadrant: 'Q3',
        sell_through_rate: 0.7,
        avg_discount: 0.86,
        note: 'MAP 前期判定 Q3（M=59），款级累计售罄率 70% 达到低分爆卖线 70%，建议复核 M 分是否低估。',
      },
    ]);
    const record = store.get<M6EvolutionData>(TABLE, result.evolution_id!);
    expect(Object.keys(record!.data)).toEqual(RECORD_KEYS);
    expect(record?.data).toMatchObject({
      new_positive_terms_json: [],
      adopted_v2_benefit: [],
      size_warning_to_m5: null,
      planning_redesign_note: null,
      anomaly_tag: 'low_score_hit',
      governance_export_batch: 'GOV-E1-SYN-0001',
      approved_by: null,
      approved_at: null,
      exported_by: 'GOV-SYN-M6-001',
      exported_at: NOW,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'insert' });
  });

  it('normal 异常不产校准说明，但有已采纳词时仍可导出', () => {
    const product = validProduct({ sellThrough: 0.5 });
    seedAdopted(product);
    const result = dataOf(review(exportInput(product)));
    expect(result.anomaly_tag).toBe('normal');
    expect(result.governance_proposal_bundle?.ao_weight_calibration_notes).toEqual([]);
    expect(result.governance_proposal_bundle?.e1_to_v2_benefit_upgrades).toHaveLength(1);
  });

  it('导出只在事务视图读取记录，事务外 list 被禁止时仍返回同一份已采纳词', () => {
    const product = validProduct();
    const adopted = seedAdopted(product);
    const transactionalStore: RuntimeStore = {
      dbPath: store.dbPath,
      events: store.events,
      insert: store.insert.bind(store),
      get: store.get.bind(store),
      list: () => {
        throw new Error('禁止在事务外读取 M6 进化记录');
      },
      update: store.update.bind(store),
      delete: store.delete.bind(store),
      transaction: store.transaction.bind(store),
      close: store.close.bind(store),
    };
    let envelope: ReturnType<typeof review> | undefined;
    expect(() => {
      envelope = review(exportInput(product), makeDeps(transactionalStore));
    }).not.toThrow();
    const result = dataOf(envelope!);
    expect(result.adopted_v2_benefit).toEqual(adopted.adopted_v2_benefit);
    expect(result.governance_proposal_bundle?.e1_to_v2_benefit_upgrades).toEqual([
      {
        product_id: product.product_id,
        term: '合成·柔软',
        review_ref_count: 8,
        adopted_at: NOW,
      },
    ]);
    expect(events).toHaveLength(1);
  });

  it('升级词与异常说明皆空时抛 M6_PROPOSAL_EMPTY，不取批次号且零副作用', () => {
    const product = validProduct({ sellThrough: 0.5 });
    let idCalls = 0;
    const deps = { ...makeDeps(), nextProposalBatchId: () => {
      idCalls += 1;
      return 'GOV-E1-SYN-UNUSED';
    } };
    expectKernelError(() => review(exportInput(product), deps), 'M6_PROPOSAL_EMPTY');
    expect(idCalls).toBe(0);
    expectNoSideEffects();
  });

  it('已有空记录转为 normal 后仍拒绝空包，不改记录不广播', () => {
    const product = validProduct();
    const abnormal = dataOf(review(exportInput(product)));
    events.length = 0;
    const before = store.get(TABLE, abnormal.evolution_id!);
    const normalProduct = validProduct({ sellThrough: 0.5 });
    expectKernelError(
      () => review(exportInput(normalProduct), makeDeps(store, LATER)),
      'M6_PROPOSAL_EMPTY',
    );
    expect(store.get(TABLE, abnormal.evolution_id!)?.data).toEqual(before?.data);
    expect(events).toEqual([]);
  });

  it('导出只刷新异常、批次与导出审计，既有口碑和采纳字段逐项保留', () => {
    const originalProduct = validProduct();
    const adopted = seedAdopted(originalProduct);
    const before = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!)!.data;
    const changedProduct = validProduct({ days: 99, reviews: 40, defectRate: 0.01, sellThrough: 0.7 });
    const result = dataOf(review(exportInput(changedProduct), makeDeps(store, LATER)));
    const after = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!)!.data;
    expect(Object.keys(after)).toEqual(RECORD_KEYS);
    expect(after).toEqual({
      ...before,
      anomaly_tag: 'normal',
      governance_export_batch: 'GOV-E1-SYN-0001',
      exported_by: 'GOV-SYN-M6-001',
      exported_at: LATER,
    });
    expect(result.governance_proposal_bundle?.ao_weight_calibration_notes).toEqual([]);
  });

  it.each([
    ['缺失', withoutKey(exportInput(), 'approved_by')],
    ['空白', exportInput(validProduct(), { approved_by: '' })],
  ])('export_proposal 审核人%s 抛 M6_REVIEWER_REQUIRED，零副作用', (_name, input) => {
    expectKernelError(() => review(input), 'M6_REVIEWER_REQUIRED');
    expectNoSideEffects();
  });

  it.each(['', '\n'])('非空提案的批次标识返回 %s 时抛 M6_INPUT_INVALID，零副作用', (value) => {
    const product = validProduct();
    const deps = { ...makeDeps(), nextProposalBatchId: () => value } as unknown as M6Deps;
    expectKernelError(() => review(exportInput(product), deps), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });
});

describe('M6 MOCK-06 黄金样例（AO-M6-07）', () => {
  it.each(MOCK_06.expected.cases.map((expected, index) => [expected.product_id, expected, index] as const))(
    '%s 与夹具逐字段一致',
    (_productId, expected, index) => {
      const fixture = MOCK_06.data.products[index]!;
      const product: M6Product = {
        product_id: fixture.product_id,
        days_since_launch: fixture.days_since_launch,
        prior_m_score: fixture.prior_m_score,
        prior_quadrant: fixture.prior_quadrant,
        review_stats: { ...fixture.review_stats },
        ops_snapshot: { ...fixture.ops_snapshot },
      };
      const allTerms = [...fixture.positive_terms, ...fixture.negative_terms];
      const envelope = review(inspectInput(product, {
        v1_selling_points: ['合成·V1 企划卖点'],
        e1_positive_terms: fixture.positive_terms,
        e1_negative_terms: fixture.negative_terms,
        review_ref_counts: Object.fromEntries(allTerms.map((term, termIndex) => [term, termIndex + 1])),
      }));
      expect(envelope.ok).toBe(expected.clustering_unlocked);
      if (expected.clustering_unlocked) {
        const result = dataOf(envelope);
        expect(result.scope).toBe(MOCK_06.expected.scope);
        expect(result.clustering_unlocked).toBe(expected.clustering_unlocked);
        expect(result.gap_days).toBe(expected.gap_days);
        expect(result.gap_reviews).toBe(expected.gap_reviews);
        expect(result.anomaly_tag).toBe(expected.anomaly_tag);
        expect(envelope.error).toBeNull();
      } else {
        if (envelope.ok) throw new Error('预期黄金样例锁止');
        expect(envelope.error.code).toBe(expected.error_code);
        expect(envelope.data?.scope).toBe(MOCK_06.expected.scope);
        expect(envelope.data?.clustering_unlocked).toBe(expected.clustering_unlocked);
        expect(envelope.data?.gap_days).toBe(expected.gap_days);
        expect(envelope.data?.gap_reviews).toBe(expected.gap_reviews);
        expect(envelope.data).not.toHaveProperty('anomaly_tag');
        expect(JSON.stringify(envelope.data)).not.toContain(fixture.positive_terms[0]);
        expect(JSON.stringify(envelope.data)).not.toContain(fixture.negative_terms[0]);
      }
      expectNoSideEffects();
    },
  );
});

describe('M6 落盘、重放与不可变（AO-M6-08）', () => {
  it('关闭重开后记录 data 与升级状态一致', () => {
    const adopted = dataOf(review(adoptInput()));
    const before = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!)?.data;
    store.close();
    store = openStore();
    events = [];
    subscribe(store);
    const reopened = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(reopened?.data).toEqual(before);
    expect(Object.keys(reopened!.data)).toEqual(RECORD_KEYS);
    const inspected = dataOf(review());
    expect(inspected.evolution_id).toBe(adopted.evolution_id);
    expect(inspected.adopted_v2_benefit).toEqual(adopted.adopted_v2_benefit);
    expect(events).toEqual([]);
  });

  it('同输入、同时钟与标识在两个全新 Store 上 JSON.stringify 完全相等', () => {
    const second = openStore(join(root, 'runtime', 'second.db'));
    const firstEnvelope = review(adoptInput(), makeDeps(store));
    const secondEnvelope = review(adoptInput(), makeDeps(second));
    expect(JSON.stringify(firstEnvelope)).toBe(JSON.stringify(secondEnvelope));
    const firstExport = review(exportInput(), makeDeps(store));
    const secondExport = review(exportInput(), makeDeps(second));
    expect(JSON.stringify(firstExport)).toBe(JSON.stringify(secondExport));
  });

  it('inspect、adopt 与 export 返回对象及全部嵌套结构均深冻结', () => {
    expectDeepFrozen(review());
    const adoptedEnvelope = review(adoptInput());
    expectDeepFrozen(adoptedEnvelope);
    const exportedEnvelope = review(exportInput());
    expectDeepFrozen(exportedEnvelope);
    const lockedEnvelope = review(inspectInput(validProduct({ days: 1 })));
    expectDeepFrozen(lockedEnvelope);
  });
});

describe('M6 严格输入与失败零副作用（AO-M6-09 / R5 / R7）', () => {
  it.each([
    ['input=null', null],
    ['input=array', []],
    ['action 非法', { ...inspectInput(), action: 'unknown' }],
    ['未知键', { ...inspectInput(), extra: true }],
    ['product_id 不一致', { ...inspectInput(), product_id: 'PROD-OTHER' }],
    ['product 非普通对象', { ...inspectInput(), product: [] }],
    ['product 未知键', { ...inspectInput(), product: { ...validProduct(), extra: true } }],
    ['review_stats 未知键', {
      ...inspectInput(),
      product: { ...validProduct(), review_stats: { ...validProduct().review_stats, extra: 1 } },
    }],
    ['ops_snapshot 未知键', {
      ...inspectInput(),
      product: { ...validProduct(), ops_snapshot: { ...validProduct().ops_snapshot, extra: 1 } },
    }],
    ['days 非整数', { ...inspectInput(), product: validProduct({ days: 14.5 }) }],
    ['days 负数', { ...inspectInput(), product: validProduct({ days: -1 }) }],
    ['M 分越界', { ...inspectInput(), product: validProduct({ mScore: 101 }) }],
    ['M 分非整数', { ...inspectInput(), product: validProduct({ mScore: 59.5 }) }],
    ['象限非法', { ...inspectInput(), product: { ...validProduct(), prior_quadrant: 'Q5' } }],
    ['评价数负数', { ...inspectInput(), product: validProduct({ reviews: -1 }) }],
    ['好评数大于评价数', { ...inspectInput(), product: validProduct({ reviews: 20, positiveReviews: 21 }) }],
    ['退疵率越界', { ...inspectInput(), product: validProduct({ defectRate: 1.01 }) }],
    ['售罄率越界', { ...inspectInput(), product: validProduct({ sellThrough: -0.01 }) }],
    ['平均折扣越界', { ...inspectInput(), product: validProduct({ avgDiscount: 1.01 }) }],
    ['毛利率非有限数', { ...inspectInput(), product: validProduct({ grossMargin: Number.NaN }) }],
    ['可销周负数', { ...inspectInput(), product: validProduct({ weeksOfSupply: -1 }) }],
  ])('%s 抛 M6_INPUT_INVALID，零写入零广播', (_name, input) => {
    expectKernelError(() => review(asInput(input)), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('product_id 与 product.product_id 同时空白时因非空白约束抛 M6_INPUT_INVALID（F-10）', () => {
    expectKernelError(
      () => review(inspectInput(validProduct({ productId: ' ' }), { product_id: ' ' })),
      'M6_INPUT_INVALID',
      '非空白',
    );
    expectNoSideEffects();
  });

  it.each([
    'product_id',
    'product',
    'v1_selling_points',
    'e1_positive_terms',
    'e1_negative_terms',
  ])('inspect 缺必填键 %s 抛 M6_INPUT_INVALID', (key) => {
    expectKernelError(() => review(withoutKey(inspectInput(), key)), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('adopt_v2_b 缺 adopted_benefit_terms 抛 M6_INPUT_INVALID', () => {
    expectKernelError(
      () => review(withoutKey(adoptInput(), 'adopted_benefit_terms')),
      'M6_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it.each(['product_id', 'product'])('export_proposal 缺必填键 %s 抛 M6_INPUT_INVALID', (key) => {
    expectKernelError(() => review(withoutKey(exportInput(), key)), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it.each([
    ['inspect 携带 adopted_benefit_terms', { ...inspectInput(), adopted_benefit_terms: ['合成·柔软'] }],
    ['inspect 携带 approved_by', { ...inspectInput(), approved_by: 'GOV-SYN-M6-001' }],
    ['export_proposal 携带 v1_selling_points', { ...exportInput(), v1_selling_points: [] }],
    ['export_proposal 携带 e1_positive_terms', { ...exportInput(), e1_positive_terms: [] }],
    ['export_proposal 携带 e1_negative_terms', { ...exportInput(), e1_negative_terms: [] }],
    ['export_proposal 携带 review_ref_counts', { ...exportInput(), review_ref_counts: {} }],
    ['export_proposal 携带 adopted_benefit_terms', { ...exportInput(), adopted_benefit_terms: ['合成·柔软'] }],
    ['adopt_v2_b 携带未知键', { ...adoptInput(), decision_note: '不允许' }],
  ])('%s 抛 M6_INPUT_INVALID，零副作用', (_name, input) => {
    expectKernelError(() => review(asInput(input)), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it.each([
    ['未知词键', { '买家未提及': 1 }],
    ['带首尾空白的键不等于规范词', { ' 合成·柔软 ': 8 }],
    ['负数', { '合成·柔软': -1 }],
    ['非整数', { '合成·柔软': 1.5 }],
    ['大于有效评价数', { '合成·柔软': 31 }],
    ['非数字', { '合成·柔软': '8' }],
    ['数组而非普通对象', []],
    ['null 而非普通对象', null],
  ])('review_ref_counts %s 抛 M6_INPUT_INVALID', (_name, counts) => {
    expectKernelError(
      () => review(asInput({ ...inspectInput(), review_ref_counts: counts })),
      'M6_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('缺 deps.store 或 store 不是 RuntimeStore 时抛 M6_STORE_REQUIRED，并先于入参校验', () => {
    expectKernelError(() => review(inspectInput(), makeDeps(null)), 'M6_STORE_REQUIRED');
    expectKernelError(
      () => review(asInput(null), { ...makeDeps(null) }),
      'M6_STORE_REQUIRED',
    );
    expectKernelError(
      () => review(inspectInput(), { ...makeDeps(), store: {} } as M6Deps),
      'M6_STORE_REQUIRED',
    );
    expectNoSideEffects();
  });

  it.each(['now', 'nextEvolutionId', 'nextProposalBatchId'] as const)(
    'deps.%s 非函数时抛 M6_INPUT_INVALID',
    (key) => {
      const deps = { ...makeDeps(), [key]: 'not-a-function' } as unknown as M6Deps;
      expectKernelError(() => review(inspectInput(), deps), 'M6_INPUT_INVALID');
      expectNoSideEffects();
    },
  );

  it('traceability 不合法或时钟无效时包装为 M6_INPUT_INVALID', () => {
    const badTraceability = {
      ...makeDeps(),
      traceability: { dda_contract_version: '1.0.1' },
    } as M6Deps;
    expectKernelError(() => review(inspectInput(), badTraceability), 'M6_INPUT_INVALID');
    const badClock = { ...makeDeps(), now: () => new Date('invalid') };
    expectKernelError(() => review(inspectInput(), badClock), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });
});

describe('修单 R1：M6 任意非空白词的引用计数（AO-M6-05 / R44 / F-3）', () => {
  it('__proto__ 的自有计数在 inspect、采纳落盘与关闭重开后均为 5', () => {
    const counts = JSON.parse('{"__proto__":5}') as NonNullable<M6InspectInput['review_ref_counts']>;
    const inspected = dataOf(review(inspectInput(validProduct(), {
      v1_selling_points: [],
      e1_positive_terms: ['__proto__'],
      e1_negative_terms: [],
      review_ref_counts: counts,
    })));
    expect(Object.hasOwn(inspected.term_review_ref_counts, '__proto__')).toBe(true);
    expect(inspected.term_review_ref_counts.__proto__).toBe(5);

    const adopted = dataOf(review(adoptInput(validProduct(), {
      v1_selling_points: [],
      e1_positive_terms: ['__proto__'],
      e1_negative_terms: [],
      review_ref_counts: counts,
      adopted_benefit_terms: ['__proto__'],
    })));
    expect(adopted.adopted_v2_benefit).toEqual([
      { term: '__proto__', review_ref_count: 5, adopted_at: NOW },
    ]);
    const record = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(record?.data.new_positive_terms_json).toEqual([{ term: '__proto__', review_ref_count: 5 }]);
    expect(record?.data.adopted_v2_benefit).toEqual(adopted.adopted_v2_benefit);

    store.close();
    store = openStore();
    events = [];
    subscribe(store);
    const reopened = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(reopened?.data.new_positive_terms_json).toEqual([{ term: '__proto__', review_ref_count: 5 }]);
    expect(reopened?.data.adopted_v2_benefit).toEqual(adopted.adopted_v2_benefit);
  });

  it.each(['constructor', 'toString', 'hasOwnProperty'])(
    '%s 未提供计数时输出与落盘均为 null，采纳成功',
    (term) => {
      const inspected = dataOf(review(inspectInput(validProduct(), {
        v1_selling_points: [],
        e1_positive_terms: [term],
        e1_negative_terms: [],
        review_ref_counts: {},
      })));
      expect(Object.hasOwn(inspected.term_review_ref_counts, term)).toBe(true);
      expect(inspected.term_review_ref_counts[term]).toBeNull();

      const adopted = dataOf(review(adoptInput(validProduct(), {
        v1_selling_points: [],
        e1_positive_terms: [term],
        e1_negative_terms: [],
        review_ref_counts: {},
        adopted_benefit_terms: [term],
      })));
      expect(adopted.adopted_v2_benefit.at(-1)).toEqual({
        term,
        review_ref_count: null,
        adopted_at: NOW,
      });
      const record = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
      expect(record?.data.adopted_v2_benefit.at(-1)?.review_ref_count).toBeNull();
      expect(record?.data.new_positive_terms_json).toEqual([{ term, review_ref_count: null }]);
    },
  );

  it('__proto__ 词经采纳后导出的提案包里计数仍为 5，JSON 往返不丢（R2-S4）', () => {
    const product = validProduct();
    const counts = JSON.parse('{"__proto__":5}') as NonNullable<M6InspectInput['review_ref_counts']>;
    dataOf(review(adoptInput(product, {
      v1_selling_points: [],
      e1_positive_terms: ['__proto__'],
      e1_negative_terms: [],
      review_ref_counts: counts,
      adopted_benefit_terms: ['__proto__'],
    })));
    const exported = dataOf(review(exportInput(product)));
    const upgrades = exported.governance_proposal_bundle?.e1_to_v2_benefit_upgrades;
    expect(upgrades).toEqual([
      { product_id: product.product_id, term: '__proto__', review_ref_count: 5, adopted_at: NOW },
    ]);
    expect(Object.keys(upgrades![0]!)).toEqual(['product_id', 'term', 'review_ref_count', 'adopted_at']);
    const roundTripped = JSON.parse(JSON.stringify(upgrades)) as Array<{ term: string; review_ref_count: number }>;
    expect(roundTripped[0]).toEqual({ product_id: product.product_id, term: '__proto__', review_ref_count: 5, adopted_at: NOW });
  });

  it('词表以外的 __proto__ 计数键仍按 R2 拒绝，R44 不放宽校验', () => {
    const counts = JSON.parse('{"__proto__":5}') as NonNullable<M6InspectInput['review_ref_counts']>;
    expectKernelError(
      () => review(inspectInput(validProduct(), { review_ref_counts: counts })),
      'M6_INPUT_INVALID',
      'review_ref_counts.__proto__',
    );
    expectNoSideEffects();
  });
});

describe('修单 R1：M6 规格边界与返回结构补强（F-6 / F-8～F-10 / S-3）', () => {
  it('K10：一致的计数表下，正向词 trim 后重复只能因重复被拒绝', () => {
    expectKernelError(
      () => review(inspectInput(validProduct(), {
        v1_selling_points: [],
        e1_positive_terms: ['a', ' a '],
        e1_negative_terms: [],
        review_ref_counts: {},
      })),
      'M6_INPUT_INVALID',
      '重复',
    );
    expectNoSideEffects();
  });

  it('K11：一致的计数表下，正负向交叉重复只能因重复被拒绝', () => {
    expectKernelError(
      () => review(inspectInput(validProduct(), {
        v1_selling_points: [],
        e1_positive_terms: ['a'],
        e1_negative_terms: [' a'],
        review_ref_counts: {},
      })),
      'M6_INPUT_INVALID',
      '重复',
    );
    expectNoSideEffects();
  });

  it('K12：计数 0 在输出、采纳返回值与落盘记录中都保持为 0（F-9）', () => {
    const inspected = dataOf(review(inspectInput(validProduct(), {
      review_ref_counts: { '合成·柔软': 0 },
    })));
    expect(inspected.term_review_ref_counts['合成·柔软']).toBe(0);
    const adopted = dataOf(review(adoptInput(validProduct(), {
      review_ref_counts: { '合成·柔软': 0 },
    })));
    expect(adopted.adopted_v2_benefit[0]?.review_ref_count).toBe(0);
    const record = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(record?.data.adopted_v2_benefit[0]?.review_ref_count).toBe(0);
    expect(record?.data.new_positive_terms_json).toContainEqual({ term: '合成·柔软', review_ref_count: 0 });
  });

  it('K13：inspect 可整体省略 review_ref_counts，所有词如实为 null（F-9）', () => {
    const result = dataOf(review(withoutKey(inspectInput(), 'review_ref_counts')));
    expect(result.term_review_ref_counts).toEqual({
      '合成·轻暖': null,
      '合成·柔软': null,
      '合成·防风': null,
      '合成·偏小': null,
      '合成·袖长': null,
    });
  });

  it('K34：adopt_v2_b 也可整体省略 review_ref_counts（F-9）', () => {
    const result = dataOf(review(withoutKey(adoptInput(), 'review_ref_counts')));
    expect(result.adopted_v2_benefit).toEqual([
      { term: '合成·柔软', review_ref_count: null, adopted_at: NOW },
    ]);
  });

  it('K14：导出返回固定动作、解锁状态、零间隙与 prior_map 键序（F-8 / R39）', () => {
    const result = dataOf(review(exportInput()));
    expect(result).toMatchObject({
      action: 'export_proposal',
      clustering_unlocked: true,
      gap_days: 0,
      gap_reviews: 0,
    });
    expect(Object.keys(result.prior_map)).toEqual(['m_score', 'quadrant']);
  });

  it('K15：上架 0 天、评价与好评均为 0 是合法输入并由聚类门禁拦截（F-10）', () => {
    const product = validProduct({ days: 0, reviews: 0, positiveReviews: 0, defectRate: 0 });
    const envelope = review(inspectInput(product, { review_ref_counts: {} }));
    expect(envelope).toMatchObject({ ok: false, error: { code: 'CLUSTERING_GATE_UNMET' } });
    expectNoSideEffects();
  });

  it('K16：可销周为 0 且各项比率取 0 或 1 均为合法输入（F-10）', () => {
    const first = validProduct({
      defectRate: 0,
      sellThrough: 0,
      avgDiscount: 1,
      grossMargin: 0,
      weeksOfSupply: 0,
    });
    const second = validProduct({
      defectRate: 1,
      sellThrough: 1,
      avgDiscount: 0,
      grossMargin: 1,
      weeksOfSupply: 0,
    });
    expect(review(inspectInput(first)).ok).toBe(true);
    expect(review(inspectInput(second)).ok).toBe(true);
  });

  it.each(['v1_selling_points', 'e1_positive_terms', 'e1_negative_terms'] as const)(
    'K17：%s 非数组时抛 M6_INPUT_INVALID（F-10）',
    (key) => {
      expectKernelError(
        () => review(asInput({ ...inspectInput(), [key]: '不是数组' })),
        'M6_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );

  it.each([
    ['product=null', null],
    ['product=number', 42],
    ['product=array', []],
    ['review_stats=null', { ...validProduct(), review_stats: null }],
    ['review_stats=array', { ...validProduct(), review_stats: [] }],
    ['review_stats=number', { ...validProduct(), review_stats: 42 }],
    ['ops_snapshot=null', { ...validProduct(), ops_snapshot: null }],
    ['ops_snapshot=array', { ...validProduct(), ops_snapshot: [] }],
    ['ops_snapshot=number', { ...validProduct(), ops_snapshot: 42 }],
  ] as const)('K18/K30：%s 时抛 M6_INPUT_INVALID 而非 TypeError（F-10）', (_name, product) => {
    expectKernelError(
      () => review(inspectInput(validProduct(), { product: product as unknown as M6Product })),
      'M6_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it.each([null, [], 'deps'] as unknown[])(
    'K19：deps=%s 时抛 M6_STORE_REQUIRED（F-10）',
    (deps) => {
      expectKernelError(() => review(inspectInput(), deps as M6Deps), 'M6_STORE_REQUIRED');
      expectNoSideEffects();
    },
  );

  it('K20：V1 企划卖点允许 trim 后重复（F-10）', () => {
    const result = review(inspectInput(validProduct(), {
      v1_selling_points: ['x', ' x '],
      review_ref_counts: {},
    }));
    expect(result.ok).toBe(true);
  });

  it.each([
    ['Q5', 59],
    [7, 59],
    ['Q5', 0],
  ] as const)('K30：M<60 时象限 %s 非法仍抛 M6_INPUT_INVALID（F-10）', (quadrant, mScore) => {
    const product = { ...validProduct({ mScore }), prior_quadrant: quadrant } as unknown as M6Product;
    expectKernelError(() => review(inspectInput(product)), 'M6_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('K30：M 分 0 与 100、引用计数等于有效评价数均为合法边界（F-10）', () => {
    expect(review(inspectInput(validProduct({ mScore: 0, quadrant: 'Q3' }))).ok).toBe(true);
    expect(review(inspectInput(validProduct({ mScore: 100, quadrant: 'Q1' }))).ok).toBe(true);
    const counted = dataOf(review(inspectInput(validProduct(), {
      review_ref_counts: { '合成·柔软': 30 },
    })));
    expect(counted.term_review_ref_counts['合成·柔软']).toBe(30);
  });

  it('K33：单个负向词仍生成两段文案，售罄率与折扣按两位小数格式化（F-10 / §6.2）', () => {
    const product = validProduct({ sellThrough: 0.28555, avgDiscount: 0.8633 });
    const inspected = dataOf(review(inspectInput(product, {
      e1_negative_terms: ['n1'],
      review_ref_counts: {},
    })));
    expect(inspected.anomaly_tag).toBe('high_score_low_sale');
    expect(inspected.size_warning_to_m5).toBe('尺码/版型排雷：买家集中反馈「n1」；终端退疵率 12.0%。');
    expect(inspected.planning_redesign_note).toBe(
      '企划改版反馈：款 PROD-SYN-M6-001 终端退疵率 12.0%，负向高频词「n1」。',
    );
    const exported = dataOf(review(exportInput(product)));
    expect(exported.governance_proposal_bundle.ao_weight_calibration_notes[0]?.note).toBe(
      'MAP 前期判定 Q1（M=72），款级累计售罄率 28.56% 低于高分低销线 35%，建议复核 M 分权重与定价折扣（平均折扣 8.63 折）。',
    );
    const lowHit = validProduct({ mScore: 59, quadrant: 'Q3', sellThrough: 0.70004 });
    const hit = dataOf(review(exportInput(lowHit), {
      ...makeDeps(),
      nextProposalBatchId: () => 'GOV-E1-SYN-0002',
    }));
    expect(hit.governance_proposal_bundle.ao_weight_calibration_notes[0]?.note).toContain(
      '款级累计售罄率 70% 达到低分爆卖线 70%',
    );
  });

  it('S-3：采纳项、新增词落盘项与提案升级项的内部键序固定', () => {
    const adopted = dataOf(review(adoptInput()));
    expect(Object.keys(adopted.adopted_v2_benefit[0]!)).toEqual([
      'term',
      'review_ref_count',
      'adopted_at',
    ]);
    const record = store.get<M6EvolutionData>(TABLE, adopted.evolution_id!);
    expect(Object.keys(record!.data.new_positive_terms_json[0]!)).toEqual(['term', 'review_ref_count']);
    expect(Object.keys(record!.data.adopted_v2_benefit[0]!)).toEqual([
      'term',
      'review_ref_count',
      'adopted_at',
    ]);
    const exported = dataOf(review(exportInput()));
    expect(Object.keys(exported.governance_proposal_bundle.e1_to_v2_benefit_upgrades[0]!)).toEqual([
      'product_id',
      'term',
      'review_ref_count',
      'adopted_at',
    ]);
  });
});
