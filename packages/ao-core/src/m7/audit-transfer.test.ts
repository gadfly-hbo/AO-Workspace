import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_07 } from '../fixtures/mock-07.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { auditChannelTransferAndEval, M7KernelError, predictChannelAllocation } from './index.js';
import type {
  M7AuditActionInput,
  M7AuditActionOutput,
  M7AuditDeps,
  M7AuditInput,
  M7AuditResult,
  M7DecisionInput,
  M7DecisionOutput,
  M7DeviationExportOutput,
  M7ExportDeviationInput,
  M7ExternalPortraitProvider,
  M7InferenceRequest,
  M7KernelErrorCode,
  M7LedgerData,
  M7ObservedPortraitInput,
  M7PortraitNumericVector,
  M7PortraitSnapshot,
  M7PortraitVector,
  M7StoreMatch,
} from './index.js';

const NOW = '2026-12-10T08:00:00.000Z';
const SEED_NOW = '2026-12-09T08:00:00.000Z';
const LEDGER_TABLE = 'ao_transfer_allocation_ledger' as const;
const REPORT_TABLE = 'ao_model_deviation_report' as const;
const MODEL_VERSION = 'ao-external-portrait-MOCK-v0.1.0';
const PRODUCT_ID = 'PROD-SYN-M7B-001';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.1',
  dda_snapshot_id: 'SNAP-SYN-M7B-001',
  doa_contract_version: '1.0.0',
} as const;
const UV_GATE_MESSAGE =
  '商品累计去重购买人数 UV=1420，未达 2000 刚性门槛，样本不足，暂不评估货渠匹配与跨店调拨。';
const UV_DIAGNOSTICS_KEYS = ['product_id', 'current_uv', 'required_uv'];
const AUDIT_KEYS = [
  'product_id',
  'action',
  'lifecycle_stage',
  'buyer_uv',
  'required_uv',
  'store_matches',
  'transfer_suggestions',
  'deviation_eval',
  'persisted_ledger_count',
] as const;
const SUGGESTION_KEYS = [
  'ledger_id',
  'product_id',
  'source_shop_id',
  'source_match_score',
  'source_stock_qty',
  'target_shop_id',
  'target_match_score',
  'match_delta',
  'suggested_transfer_qty',
  'decision_status',
] as const;
const EVAL_KEYS = [
  'report_id',
  'pred_portrait_snapshot',
  'obs_portrait_snapshot',
  'mae_dim',
  'topk_overlap',
] as const;
const DECISION_KEYS = [
  'ledger_id',
  'product_id',
  'action',
  'path_type',
  'source_shop_id',
  'target_shop_or_account_id',
  'suggested_qty',
  'decision_status',
  'decision_note',
  'decided_by',
  'decided_at',
] as const;
const EXPORT_KEYS = [
  'report_id',
  'product_id',
  'action',
  'lifecycle_stage',
  'buyer_uv',
  'required_uv',
  'pred_portrait_snapshot',
  'obs_portrait_snapshot',
  'dimension_mae',
  'mae_dim',
  'topk_overlap',
  'exported_to_external_at',
] as const;
const REPORT_KEYS = [
  'report_id',
  'product_id',
  'buyer_uv',
  'pred_portrait_snapshot_json',
  'obs_portrait_snapshot_json',
  'dimension_mae_json',
  'mae_dim',
  'top_gene_overlap_rate',
  'external_model_version',
  'exported_to_external_at',
  'generated_at',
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
const GENES = ['L1-合成通勤', 'L2-合成轻暖', 'L3-合成新品'] as const;
const VECTOR_KEYS = [
  'age_le30',
  'age_31_40',
  'age_ge41',
  'female_ratio',
  's_p3_score',
  's_s1_score',
  's_fric_score',
  'top_l_genes',
] as const;

type PathBCall = (input: M7AuditInput, deps: M7AuditDeps) => AoEnvelope<M7AuditResult>;

const run = auditChannelTransferAndEval as unknown as PathBCall;

function shop(shopId: string, matchScore: number, availableStockQty: number): M7StoreMatch {
  return { shop_id: shopId, match_score: matchScore, available_stock_qty: availableStockQty };
}

function numeric(overrides: Partial<M7PortraitNumericVector> = {}): M7PortraitNumericVector {
  return {
    age_le30: 0.3,
    age_31_40: 0.45,
    age_ge41: 0.25,
    female_ratio: 0.75,
    s_p3_score: 60,
    s_s1_score: 50,
    s_fric_score: 40,
    ...overrides,
  };
}

const ZERO: M7PortraitNumericVector = {
  age_le30: 0,
  age_31_40: 0,
  age_ge41: 0,
  female_ratio: 0,
  s_p3_score: 0,
  s_s1_score: 0,
  s_fric_score: 0,
};

function portraitVector(genes: readonly string[] = GENES): M7PortraitVector {
  return { ...numeric(), top_l_genes: [...genes] };
}

function observed(overrides: Partial<M7ObservedPortraitInput> = {}): M7ObservedPortraitInput {
  return {
    snapshot_id: 'SNAP-SYN-OBS-M7B-0001',
    captured_at: '2026-12-09T02:00:00.000Z',
    vector: portraitVector(),
    ...overrides,
  };
}

function auditInput(overrides: Partial<M7AuditActionInput> = {}): M7AuditActionInput {
  return {
    action: 'audit',
    product_id: PRODUCT_ID,
    lifecycle_stage: 'scale',
    distinct_buyer_uv: 2650,
    stores: [shop('SHOP-SYN-SRC', 38, 96), shop('SHOP-SYN-DST', 76, 12)],
    observed_portrait: observed(),
    ...overrides,
  };
}

function exportInput(overrides: Partial<M7ExportDeviationInput> = {}): M7ExportDeviationInput {
  return {
    action: 'export_deviation',
    product_id: PRODUCT_ID,
    lifecycle_stage: 'scale',
    distinct_buyer_uv: 2650,
    observed_portrait: observed(),
    ...overrides,
  };
}

function decisionInput(
  action: 'adopt' | 'reject',
  overrides: Partial<M7DecisionInput> = {},
): M7DecisionInput {
  return {
    action,
    product_id: PRODUCT_ID,
    ledger_id: 'LEDGER-SYN-M7B-0001',
    decided_by: 'OPS-SYN-001',
    ...overrides,
  };
}

function sequential(prefix: string): () => string {
  let count = 0;
  return () => {
    count += 1;
    return `${prefix}-${String(count).padStart(4, '0')}`;
  };
}

function makeDeps(target: RuntimeStore | null = store): M7AuditDeps {
  return {
    traceability: TRACEABILITY_INPUT,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(NOW),
    nextLedgerId: sequential('LEDGER-SYN-M7B'),
    nextReportId: sequential('RPT-SYN-M7B'),
  } as M7AuditDeps;
}

function seedTraceability(): Traceability {
  return createTraceability(TRACEABILITY_INPUT, { now: () => new Date(SEED_NOW) });
}

function historyData(overrides: Partial<M7LedgerData> = {}): M7LedgerData {
  return {
    ledger_id: 'LEDGER-SYN-HIST-0001',
    path_type: 'A_pre_launch',
    product_id: PRODUCT_ID,
    request_id: 'REQ-SYN-HIST-0001',
    predicted_at: '2026-11-20T02:00:00.000Z',
    predicted_pls_code: 'P[合成通勤]×L[合成轻暖]×S[合成新品]',
    prediction_confidence: 0.8,
    predicted_portrait_json: {
      snapshot_id: 'REQ-SYN-HIST-0001',
      source: 'external_model_prediction',
      captured_at: '2026-11-20T02:00:00.000Z',
      vector: portraitVector(),
    },
    external_model_version: MODEL_VERSION,
    feature_scope: 'pre_launch_only',
    source_shop_id: null,
    target_shop_or_account_id: 'SHOP-SYN-HIST-TARGET',
    buyer_uv_at_eval: null,
    match_score_source: null,
    match_score_target: 90,
    match_delta: null,
    source_stock_qty: null,
    suggested_qty: null,
    suggested_alloc_ratio: 1,
    priority_tier: 'S',
    decision_status: 'pending',
    decision_note: null,
    decided_by: null,
    decided_at: null,
    ...overrides,
  };
}

function pendingData(overrides: Partial<M7LedgerData> = {}): M7LedgerData {
  return {
    ledger_id: 'LEDGER-SYN-M7B-0001',
    path_type: 'B_post_launch',
    product_id: PRODUCT_ID,
    request_id: null,
    predicted_at: null,
    predicted_pls_code: null,
    prediction_confidence: null,
    predicted_portrait_json: null,
    external_model_version: null,
    feature_scope: null,
    source_shop_id: 'SHOP-SYN-SRC',
    target_shop_or_account_id: 'SHOP-SYN-DST',
    buyer_uv_at_eval: 2650,
    match_score_source: 38,
    match_score_target: 76,
    match_delta: 38,
    source_stock_qty: 96,
    suggested_qty: 48,
    suggested_alloc_ratio: null,
    priority_tier: null,
    decision_status: 'pending',
    decision_note: null,
    decided_by: null,
    decided_at: null,
    ...overrides,
  };
}

function seedRecord(data: M7LedgerData, target: RuntimeStore = store): void {
  target.insert(LEDGER_TABLE, { id: data.ledger_id, data }, { traceability: seedTraceability() });
  events.length = 0;
}

function withoutKey<T>(value: T, key: string): T {
  return Object.fromEntries(
    Object.entries(value as object).filter(([name]) => name !== key),
  ) as T;
}

function asInput(value: unknown): M7AuditInput {
  return value as M7AuditInput;
}

type OutputOf<Action extends M7AuditResult['action']> = Action extends 'audit'
  ? M7AuditActionOutput
  : Action extends 'export_deviation'
    ? M7DeviationExportOutput
    : M7DecisionOutput;

function dataOf<Action extends M7AuditResult['action']>(
  envelope: AoEnvelope<M7AuditResult>,
  action: Action,
): OutputOf<Action> {
  if (!envelope.ok) throw new Error(`期望成功信封，实际得到 ${envelope.error.code}`);
  if (envelope.data.action !== action) {
    throw new Error(`期望 ${action} 输出，实际 ${String(envelope.data.action)}`);
  }
  return envelope.data as OutputOf<Action>;
}

function expectCode(fn: () => unknown, code: M7KernelErrorCode): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(M7KernelError);
  expect(caught).toMatchObject({ name: 'M7KernelError', code });
}

function expectUvFailure(envelope: AoEnvelope<M7AuditResult>, productId: string, uv: number): void {
  if (envelope.ok) throw new Error('期望 UV 门禁失败信封');
  expect(envelope.error.code).toBe('INSUFFICIENT_UV_SAMPLE');
  expect(envelope.error.recovery_action).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
  expect(envelope.error.message).toBe(UV_GATE_MESSAGE.replace('1420', String(uv)));
  expect(Object.keys(envelope.data ?? {})).toEqual(UV_DIAGNOSTICS_KEYS);
  expect(envelope.data).toEqual({ product_id: productId, current_uv: uv, required_uv: 2000 });
  const serialized = JSON.stringify(envelope.data);
  expect(serialized).not.toMatch(/match|transfer|deviation|suggestion/i);
}

function expectDeepFrozen(value: unknown): void {
  if (value === null || typeof value !== 'object') return;
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value)) expectDeepFrozen(nested);
}

let root: string;
let store: RuntimeStore;
let stores: RuntimeStore[];
let events: RuntimeMutatedEvent[];

function openStore(path = join(root, 'runtime', 'runtime.db')): RuntimeStore {
  const opened = openRuntimeStore({ dbPath: path, extraRepoRoots: [], now: () => new Date(NOW) });
  stores.push(opened);
  return opened;
}

function resetStore(path?: string): void {
  store = openStore(path);
  events = [];
  store.events.subscribe((event) => events.push(event));
}

function expectNoSideEffects(ledgers = 0, reports = 0): void {
  expect(store.list(LEDGER_TABLE)).toHaveLength(ledgers);
  expect(store.list(REPORT_TABLE)).toHaveLength(reports);
  expect(events).toEqual([]);
}

function runAudit(
  input: M7AuditActionInput = auditInput(),
  deps: M7AuditDeps = makeDeps(),
): M7AuditActionOutput {
  return dataOf(run(input, deps), 'audit');
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m7b-kernel-'));
  stores = [];
  events = [];
  resetStore();
});

afterEach(() => {
  for (const opened of stores) opened.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M7 路径 B 的 UV 门禁（AO-M7-09 / R29 / R30）', () => {
  it('MOCK-07 ②：UV=1420 返回 INSUFFICIENT_UV_SAMPLE，诊断只有三键且与夹具一致', () => {
    const insufficient = MOCK_07.data.insufficient_uv_product;
    const envelope = run(
      {
        action: 'audit',
        product_id: insufficient.product_id,
        lifecycle_stage: insufficient.lifecycle_stage,
        distinct_buyer_uv: insufficient.distinct_buyer_uv,
      },
      makeDeps(),
    );
    expectUvFailure(envelope, insufficient.product_id, 1420);
    expect(MOCK_07.expected.insufficient_uv_verdict.sample_gate).toBe(2000);
    expectNoSideEffects();
  });

  it('边界：1999 拦、2000 放', () => {
    expectUvFailure(run(auditInput({ distinct_buyer_uv: 1999 }), makeDeps()), PRODUCT_ID, 1999);
    expectNoSideEffects();
    const passed = runAudit(auditInput({ distinct_buyer_uv: 2000 }));
    expect(passed.buyer_uv).toBe(2000);
  });

  it('UV 未达标且省略 lifecycle_stage 时仍返回 UV 失败信封，而不是输入错误（§6.8 / R2-F3）', () => {
    const envelope = run({ action: 'audit', product_id: PRODUCT_ID, distinct_buyer_uv: 1420 }, makeDeps());
    expectUvFailure(envelope, PRODUCT_ID, 1420);
    expectNoSideEffects();
  });

  it('audit 未达标时即使带了门店匹配分与观察画像，也不输出任何匹配或调拨结论', () => {
    const envelope = run(auditInput({ distinct_buyer_uv: 1420 }), makeDeps());
    expectUvFailure(envelope, PRODUCT_ID, 1420);
    expect(JSON.stringify(envelope)).not.toContain('SHOP-SYN-SRC');
    expectNoSideEffects();
  });

  it('audit 未达标时门店数据形状不合法也先由 UV 门禁拦截，不抛输入错误', () => {
    const envelope = run(
      asInput({ ...auditInput({ distinct_buyer_uv: 1500 }), stores: '不是数组' }),
      makeDeps(),
    );
    expectUvFailure(envelope, PRODUCT_ID, 1500);
    expectNoSideEffects();
  });

  it.each(['export_deviation'] as const)('%s 同样受 UV 门禁，诊断三键且零副作用', () => {
    const envelope = run(exportInput({ distinct_buyer_uv: 1999 }), makeDeps());
    expectUvFailure(envelope, PRODUCT_ID, 1999);
    expectNoSideEffects();
  });

  it.each([
    ['audit 在 UV 达标时', auditInput({ lifecycle_stage: 'pre_launch' })],
    ['audit 在 UV 未达标时', auditInput({ lifecycle_stage: 'pre_launch', distinct_buyer_uv: 1200 })],
    ['export_deviation', exportInput({ lifecycle_stage: 'pre_launch' })],
  ] as const)('%s 带 pre_launch 商品抛 M7_PRODUCT_PRE_LAUNCH，零副作用', (_name, input) => {
    expectCode(() => run(input, makeDeps()), 'M7_PRODUCT_PRE_LAUNCH');
    expectNoSideEffects();
  });

  it('UV 必须是非负整数：负数、小数、非数字都抛 M7_INPUT_INVALID', () => {
    for (const uv of [-1, 1.5, Number.NaN, '2650'] as unknown[]) {
      expectCode(() => run(asInput({ ...auditInput(), distinct_buyer_uv: uv }), makeDeps()), 'M7_INPUT_INVALID');
    }
    expectNoSideEffects();
  });
});

describe('M7 路径 B 的跨店调拨建议（AO-M7-10 / R18 / R28 / R34）', () => {
  it('调出 < 45 且有货、调入 ≥ 70、差值 ≥ 20 时生成恰一条 pending 建议，输出与台账键序固定', () => {
    const result = runAudit();
    expect(Object.keys(result)).toEqual([...AUDIT_KEYS]);
    expect(Object.keys(result.transfer_suggestions[0]!)).toEqual([...SUGGESTION_KEYS]);
    expect(result.transfer_suggestions).toEqual([
      {
        ledger_id: 'LEDGER-SYN-M7B-0001',
        product_id: PRODUCT_ID,
        source_shop_id: 'SHOP-SYN-SRC',
        source_match_score: 38,
        source_stock_qty: 96,
        target_shop_id: 'SHOP-SYN-DST',
        target_match_score: 76,
        match_delta: 38,
        suggested_transfer_qty: 48,
        decision_status: 'pending',
      },
    ]);
    expect(result.store_matches).toEqual([
      shop('SHOP-SYN-SRC', 38, 96),
      shop('SHOP-SYN-DST', 76, 12),
    ]);
    expect(result.required_uv).toBe(2000);
    expect(result.lifecycle_stage).toBe('scale');
    expect(result.persisted_ledger_count).toBe(1);
    expect(result.deviation_eval).toBeNull();
    const record = store.get<M7LedgerData>(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data;
    expect(Object.keys(record)).toEqual([...LEDGER_KEYS]);
    expect(record).toEqual(pendingData());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'insert', table: LEDGER_TABLE, recordId: 'LEDGER-SYN-M7B-0001' });
  });

  it('边界：44.9 是调出、45 不是；69.9 不是调入、70 是', () => {
    const result = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-44.9', 44.9, 10),
          shop('SHOP-SYN-45', 45, 10),
          shop('SHOP-SYN-69.9', 69.9, 10),
          shop('SHOP-SYN-70', 70, 10),
        ],
      }),
    );
    expect(result.transfer_suggestions).toHaveLength(1);
    expect(result.transfer_suggestions[0]).toMatchObject({
      source_shop_id: 'SHOP-SYN-44.9',
      target_shop_id: 'SHOP-SYN-70',
      match_delta: 25.1,
      suggested_transfer_qty: 5,
    });
  });

  it.each([
    ['无货的错配店不出建议', shop('SHOP-SYN-SRC', 38, 0)],
    ['库存 1 件建议 1 件', shop('SHOP-SYN-SRC', 38, 1)],
    ['库存 3 件向下取整为 1 件', shop('SHOP-SYN-SRC', 38, 3)],
    ['库存 5 件建议 2 件', shop('SHOP-SYN-SRC', 38, 5)],
  ] as const)('%s', (name, source) => {
    const result = runAudit(auditInput({ stores: [source, shop('SHOP-SYN-DST', 76, 12)] }));
    if (name === '无货的错配店不出建议') {
      expect(result.transfer_suggestions).toEqual([]);
      expect(result.persisted_ledger_count).toBe(0);
      expect(events).toEqual([]);
      return;
    }
    expect(result.transfer_suggestions[0]?.suggested_transfer_qty).toBe(
      name === '库存 1 件建议 1 件' ? 1 : name === '库存 3 件向下取整为 1 件' ? 1 : 2,
    );
  });

  it('没有达标调入店时不出建议；多个调入店取匹配分最高者；并列取 shop_id 码点升序', () => {
    const deps = makeDeps();
    const none = runAudit(
      auditInput({ stores: [shop('SHOP-SYN-SRC', 38, 96), shop('SHOP-SYN-MID', 60, 12)] }),
      deps,
    );
    expect(none.transfer_suggestions).toEqual([]);
    const highest = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-SRC', 38, 96),
          shop('SHOP-SYN-A', 80, 12),
          shop('SHOP-SYN-B', 90, 12),
          shop('SHOP-SYN-C', 85, 12),
        ],
      }),
      deps,
    );
    expect(highest.transfer_suggestions[0]?.target_shop_id).toBe('SHOP-SYN-B');
    const tied = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-SRC', 38, 96),
          shop('SHOP-SYN-B', 80, 12),
          shop('SHOP-SYN-A', 80, 12),
        ],
      }),
      deps,
    );
    expect(tied.transfer_suggestions[0]?.target_shop_id).toBe('SHOP-SYN-A');
  });

  it('多个调出门店各出一条建议，顺序等于输入顺序，台账标识按序取用', () => {
    const result = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-SRC-2', 30, 20),
          shop('SHOP-SYN-DST', 76, 12),
          shop('SHOP-SYN-SRC-1', 40, 8),
        ],
      }),
      makeDeps(),
    );
    expect(result.transfer_suggestions.map((suggestion) => suggestion.source_shop_id)).toEqual([
      'SHOP-SYN-SRC-2',
      'SHOP-SYN-SRC-1',
    ]);
    expect(result.transfer_suggestions.map((suggestion) => suggestion.ledger_id)).toEqual([
      'LEDGER-SYN-M7B-0001',
      'LEDGER-SYN-M7B-0002',
    ]);
    expect(result.transfer_suggestions.map((suggestion) => suggestion.suggested_transfer_qty)).toEqual([10, 4]);
    expect(events.map((event) => event.action)).toEqual(['insert', 'insert']);
  });

  it('match_delta 取 4 位小数，不残留浮点噪声', () => {
    const result = runAudit(auditInput({ stores: [shop('SHOP-SYN-SRC', 44.9, 10), shop('SHOP-SYN-DST', 70.5, 12)] }));
    expect(result.transfer_suggestions[0]?.match_delta).toBe(25.6);
  });

  it('MOCK-07 的对照结构：KM 38 / CD 76 / GZ 54 / SZ 66 只生成 KM → CD 一条', () => {
    const result = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-KM-01', 38, 96),
          shop('SHOP-SYN-CD-02', 76, 12),
          shop('SHOP-SYN-GZ-04', 54, 40),
          shop('SHOP-SYN-SZ-05', 66, 25),
        ],
      }),
    );
    expect(result.transfer_suggestions).toHaveLength(1);
    expect(result.transfer_suggestions[0]).toMatchObject({
      source_shop_id: 'SHOP-SYN-KM-01',
      target_shop_id: 'SHOP-SYN-CD-02',
    });
  });
});

describe('M7 黄金样例 MOCK-07 ③：调拨台账与双轨偏差（AO-M7-11 / AO-M7-13）', () => {
  it('由真实路径 A 落盘的预测快照驱动的审计：建议、偏差、报告逐项与夹具相等', async () => {
    const eligible = MOCK_07.data.eligible_uv_product;
    const { top_l_genes: _genes, ...entityVector } = eligible.pred_portrait_snapshot.vector;
    const provider: M7ExternalPortraitProvider = {
      infer(request: M7InferenceRequest) {
        return Promise.resolve({
          request_id: request.request_id,
          external_model_version: MODEL_VERSION,
          generated_at: '2026-11-20T01:59:59.000Z',
          predictions: request.products.map((product) => ({
            product_id: product.product_id,
            status: 'ok' as const,
            predicted_pls_code: 'P[合成通勤]×L[合成轻暖]×S[合成新品]',
            predicted_pls_vector: eligible.pred_portrait_snapshot.vector,
            confidence: 0.82,
          })),
        });
      },
    };
    const seeded = await predictChannelAllocation(
      {
        products: [
          {
            product_id: eligible.product_id,
            lifecycle_stage: 'pre_launch',
            tag_price: 799,
            product_season: '26Q4',
            objective_attrs: { fill: '合成·90% 白鸭绒' },
          },
        ],
        candidate_entities: [{ entity_id: 'SHOP-SYN-SEED-01', portrait_vector: entityVector }],
        persist_ledger: true,
      },
      {
        traceability: TRACEABILITY_INPUT,
        externalModel: provider,
        store,
        now: () => new Date(eligible.pred_portrait_snapshot.captured_at),
        nextRequestId: () => eligible.pred_portrait_snapshot.snapshot_id,
        nextLedgerId: () => 'LEDGER-SYN-SEED-0001',
      },
    );
    expect(seeded.ok).toBe(true);
    events.length = 0;
    const stockByShop = new Map(
      eligible.store_stock_snapshot.store_stocks.map((entry) => [entry.shop_id, entry.available_stock_qty]),
    );
    const result = runAudit(
      auditInput({
        product_id: eligible.product_id,
        distinct_buyer_uv: eligible.buyer_uv,
        stores: eligible.store_match_scores.map((entry) =>
          shop(entry.shop_id, entry.match_score, stockByShop.get(entry.shop_id) ?? 0),
        ),
        observed_portrait: {
          snapshot_id: eligible.obs_portrait_snapshot.snapshot_id,
          captured_at: eligible.obs_portrait_snapshot.captured_at,
          vector: eligible.obs_portrait_snapshot.vector,
        },
      }),
      {
        ...makeDeps(),
        nextLedgerId: () => MOCK_07.expected.transfer_suggestion.ledger_id,
        nextReportId: () => MOCK_07.expected.deviation_report_id,
      },
    );
    expect(result.buyer_uv).toBe(2650);
    // 夹具按 #5 R13 刻意不钉调拨件数（只有 9 个键），因此逐键比对，另单独断言件数与完整键序。
    expect(result.transfer_suggestions).toHaveLength(1);
    expect(result.transfer_suggestions[0]).toMatchObject(MOCK_07.expected.transfer_suggestion);
    expect(Object.keys(result.transfer_suggestions[0]!)).toEqual([...SUGGESTION_KEYS]);
    expect(result.transfer_suggestions[0]?.suggested_transfer_qty).toBe(48);
    expect(result.deviation_eval).not.toBeNull();
    expect(Object.keys(result.deviation_eval!)).toEqual([...EVAL_KEYS]);
    expect(result.deviation_eval!.report_id).toBe(MOCK_07.expected.deviation_report_id);
    expect(result.deviation_eval!.mae_dim).toBe(MOCK_07.expected.mae_dim);
    expect(result.deviation_eval!.topk_overlap).toBeCloseTo(MOCK_07.expected.topk_overlap, 12);
    expect(result.deviation_eval!.pred_portrait_snapshot).toEqual(eligible.pred_portrait_snapshot);
    expect(result.deviation_eval!.obs_portrait_snapshot).toEqual(eligible.obs_portrait_snapshot);
    expect(store.list(REPORT_TABLE)).toHaveLength(1);
    expect(events.map((event) => event.table)).toEqual([LEDGER_TABLE, REPORT_TABLE]);
  });
});

describe('M7 路径 B 的双轨偏差与报告（AO-M7-13 / R19 / R31 / R32）', () => {
  it('有历史预测时 audit 落盘一条未导出的报告，并回显 report_id 与两份独立快照', () => {
    const history = historyData();
    seedRecord(history);
    const result = runAudit();
    expect(result.persisted_ledger_count).toBe(1);
    expect(Object.keys(result.deviation_eval!)).toEqual([...EVAL_KEYS]);
    expect(result.deviation_eval!.report_id).toBe('RPT-SYN-M7B-0001');
    expect(result.deviation_eval!.pred_portrait_snapshot).toEqual(history.predicted_portrait_json);
    expect(result.deviation_eval!.obs_portrait_snapshot).toEqual({
      snapshot_id: 'SNAP-SYN-OBS-M7B-0001',
      source: 'dda_observed_portrait',
      captured_at: '2026-12-09T02:00:00.000Z',
      vector: portraitVector(),
    });
    const report = store.get(REPORT_TABLE, 'RPT-SYN-M7B-0001')!;
    expect(Object.keys(report.data)).toEqual([...REPORT_KEYS]);
    expect(report.data).toEqual({
      report_id: 'RPT-SYN-M7B-0001',
      product_id: PRODUCT_ID,
      buyer_uv: 2650,
      pred_portrait_snapshot_json: history.predicted_portrait_json!,
      obs_portrait_snapshot_json: {
        snapshot_id: 'SNAP-SYN-OBS-M7B-0001',
        source: 'dda_observed_portrait',
        captured_at: '2026-12-09T02:00:00.000Z',
        vector: portraitVector(),
      },
      dimension_mae_json: ZERO,
      mae_dim: 0,
      top_gene_overlap_rate: 1,
      external_model_version: MODEL_VERSION,
      exported_to_external_at: null,
      generated_at: NOW,
    });
    expect(report.traceability.external_model_version).toBe(MODEL_VERSION);
    expect(report.traceability.executed_at).toBe(NOW);
    expect(events.map((event) => event.action)).toEqual(['insert', 'insert']);
  });

  it('物理隔离：预测与观察是两个独立对象、来源标识不同，改动一方不影响另一方', () => {
    const history = historyData();
    seedRecord(history);
    const result = runAudit();
    const evaluation = result.deviation_eval!;
    expect(evaluation.pred_portrait_snapshot).not.toBe(evaluation.obs_portrait_snapshot);
    expect(evaluation.pred_portrait_snapshot.source).toBe('external_model_prediction');
    expect(evaluation.obs_portrait_snapshot.source).toBe('dda_observed_portrait');
    expect(Object.keys(evaluation.pred_portrait_snapshot)).toEqual(['snapshot_id', 'source', 'captured_at', 'vector']);
    expect(Object.keys(evaluation.pred_portrait_snapshot.vector)).toEqual([...VECTOR_KEYS]);
    expect(Object.keys(evaluation.obs_portrait_snapshot.vector)).toEqual([...VECTOR_KEYS]);
    expect(evaluation.pred_portrait_snapshot.vector).not.toBe(history.predicted_portrait_json!.vector);
    expect(evaluation.obs_portrait_snapshot.vector).not.toBe(result.deviation_eval?.pred_portrait_snapshot.vector);
  });

  it('无历史预测时 audit 的 deviation_eval 为 null，且不写报告', () => {
    let reportIdCalls = 0;
    const withoutHistory = runAudit(auditInput(), {
      ...makeDeps(),
      nextReportId: () => {
        reportIdCalls += 1;
        return 'RPT-SYN-UNUSED';
      },
    });
    expect(withoutHistory.deviation_eval).toBeNull();
    expect(reportIdCalls).toBe(0);
    expect(store.list(REPORT_TABLE)).toEqual([]);
  });

  it('历史预测取 predicted_at 最晚者，即使它的 request_id 码点更小', () => {
    seedRecord(
      historyData({
        request_id: 'REQ-SYN-HIST-B',
        predicted_portrait_json: {
          snapshot_id: 'REQ-SYN-HIST-B',
          source: 'external_model_prediction',
          captured_at: '2026-11-20T02:00:00.000Z',
          vector: portraitVector(['L1-较早', 'L2-合成轻暖', 'L3-合成新品']),
        },
      }),
    );
    seedRecord(
      historyData({
        ledger_id: 'LEDGER-SYN-HIST-0002',
        request_id: 'REQ-SYN-HIST-A',
        predicted_at: '2026-11-25T02:00:00.000Z',
        predicted_portrait_json: {
          snapshot_id: 'REQ-SYN-HIST-A',
          source: 'external_model_prediction',
          captured_at: '2026-11-25T02:00:00.000Z',
          vector: portraitVector(['L1-较晚', 'L2-合成轻暖', 'L3-合成新品']),
        },
      }),
    );
    expect(runAudit().deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-SYN-HIST-A');
  });

  it('predicted_at 并列时取 request_id 码点最大者；再并列取 ledger_id 码点最大者', () => {
    seedRecord(
      historyData({
        request_id: 'REQ-SYN-HIST-A',
        predicted_portrait_json: {
          snapshot_id: 'REQ-SYN-HIST-A',
          source: 'external_model_prediction',
          captured_at: '2026-11-20T02:00:00.000Z',
          vector: portraitVector(['L1-并列A', 'L2-合成轻暖', 'L3-合成新品']),
        },
      }),
    );
    seedRecord(
      historyData({
        ledger_id: 'LEDGER-SYN-HIST-0002',
        request_id: 'REQ-SYN-HIST-B',
        predicted_portrait_json: {
          snapshot_id: 'REQ-SYN-HIST-B',
          source: 'external_model_prediction',
          captured_at: '2026-11-20T02:00:00.000Z',
          vector: portraitVector(['L1-并列B', 'L2-合成轻暖', 'L3-合成新品']),
        },
      }),
    );
    expect(runAudit().deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-SYN-HIST-B');

    const tieStore = openStore(join(root, 'tie', 'runtime.db'));
    for (const [index, requestId] of ['REQ-SYN-HIST-A', 'REQ-SYN-HIST-B'].entries()) {
      tieStore.insert(
        LEDGER_TABLE,
        {
          id: `LEDGER-SYN-TIE-000${index + 1}`,
          data: historyData({
            ledger_id: `LEDGER-SYN-TIE-000${index + 1}`,
            request_id: requestId,
            predicted_portrait_json: {
              snapshot_id: requestId,
              source: 'external_model_prediction',
              captured_at: '2026-11-20T02:00:00.000Z',
              vector: portraitVector(),
            },
          }),
        },
        { traceability: seedTraceability() },
      );
    }
    const tied = runAudit(auditInput(), makeDeps(tieStore));
    expect(tied.deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-SYN-HIST-B');
  });

  it('B 记录与其他款的 A 记录不参与历史预测的选取', () => {
    seedRecord(historyData({ ledger_id: 'LEDGER-SYN-OTHER', product_id: 'PROD-SYN-OTHER' }));
    seedRecord(pendingData({ ledger_id: 'LEDGER-SYN-PENDING', predicted_at: '2026-12-01T00:00:00.000Z' }));
    const result = runAudit();
    expect(result.deviation_eval).toBeNull();
  });

  it('export_deviation 新建一条已导出的报告，输出键序固定且溯源带模型版本', () => {
    const history = historyData();
    seedRecord(history);
    const envelope = run(exportInput(), makeDeps());
    const result = dataOf(envelope, 'export_deviation');
    expect(Object.keys(result)).toEqual([...EXPORT_KEYS]);
    expect(result.report_id).toBe('RPT-SYN-M7B-0001');
    expect(result.exported_to_external_at).toBe(NOW);
    expect(result.pred_portrait_snapshot).toEqual(history.predicted_portrait_json);
    expect(result.obs_portrait_snapshot.source).toBe('dda_observed_portrait');
    expect(result.dimension_mae).toEqual(ZERO);
    expect(result.mae_dim).toBe(0);
    expect(result.topk_overlap).toBe(1);
    const report = store.get(REPORT_TABLE, 'RPT-SYN-M7B-0001')!;
    expect(report.data.exported_to_external_at).toBe(NOW);
    expect(report.data.generated_at).toBe(NOW);
    expect(report.traceability.external_model_version).toBe(MODEL_VERSION);
    expect(envelope.traceability.external_model_version).toBe('N/A');
    expect(store.list(REPORT_TABLE)).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it('export_deviation 没有历史预测时抛 M7_PREDICTION_HISTORY_MISSING，零副作用', () => {
    expectCode(() => run(exportInput(), makeDeps()), 'M7_PREDICTION_HISTORY_MISSING');
    expectNoSideEffects();
    seedRecord(historyData({ product_id: 'PROD-SYN-OTHER' }));
    expectCode(() => run(exportInput(), makeDeps()), 'M7_PREDICTION_HISTORY_MISSING');
    expect(store.list(REPORT_TABLE)).toEqual([]);
    expect(events).toEqual([]);
  });

  it('重复导出各开一条报告；audit 信封的溯源不带模型版本', () => {
    seedRecord(historyData());
    const deps = makeDeps();
    const first = run(exportInput(), deps);
    const second = run(exportInput(), deps);
    expect(dataOf(first, 'export_deviation').report_id).toBe('RPT-SYN-M7B-0001');
    expect(dataOf(second, 'export_deviation').report_id).toBe('RPT-SYN-M7B-0002');
    expect(store.list(REPORT_TABLE)).toHaveLength(2);
    const auditEnvelope = run(auditInput(), deps);
    expect(auditEnvelope.traceability.external_model_version).toBe('N/A');
    expect(dataOf(auditEnvelope, 'audit').deviation_eval?.report_id).toBe('RPT-SYN-M7B-0003');
  });
});

describe('M7 路径 B 的采纳 / 驳回（AO-M7-12 / R27 / R33 / R38）', () => {
  it('对 audit 生成的 pending 建议采纳：事务内更新、恰好一条广播、其余字段逐项保留', () => {
    const audit = runAudit();
    events.length = 0;
    const envelope = run(decisionInput('adopt'), { ...makeDeps(), now: () => new Date('2026-12-10T09:00:00.000Z') });
    const result = dataOf(envelope, 'adopt');
    expect(Object.keys(result)).toEqual([...DECISION_KEYS]);
    expect(result).toEqual({
      ledger_id: 'LEDGER-SYN-M7B-0001',
      product_id: PRODUCT_ID,
      action: 'adopt',
      path_type: 'B_post_launch',
      source_shop_id: 'SHOP-SYN-SRC',
      target_shop_or_account_id: 'SHOP-SYN-DST',
      suggested_qty: 48,
      decision_status: 'adopted',
      decision_note: null,
      decided_by: 'OPS-SYN-001',
      decided_at: '2026-12-10T09:00:00.000Z',
    });
    const record = store.get<M7LedgerData>(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data;
    expect(Object.keys(record)).toEqual([...LEDGER_KEYS]);
    expect(record).toEqual({
      ...pendingData(),
      decision_status: 'adopted',
      decided_by: 'OPS-SYN-001',
      decided_at: '2026-12-10T09:00:00.000Z',
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'update', table: LEDGER_TABLE, recordId: 'LEDGER-SYN-M7B-0001' });
    expect(audit.transfer_suggestions[0]?.decision_status).toBe('pending');
  });

  it('驳回可带备注；备注缺省归一为 null', () => {
    seedRecord(pendingData());
    const rejected = dataOf(
      run(decisionInput('reject', { decision_note: '目标门店即将闭店改造' }), makeDeps()),
      'reject',
    );
    expect(rejected.decision_status).toBe('rejected');
    expect(rejected.decision_note).toBe('目标门店即将闭店改造');
    seedRecord(pendingData({ ledger_id: 'LEDGER-SYN-M7B-0002' }));
    const adopted = dataOf(
      run(decisionInput('adopt', { ledger_id: 'LEDGER-SYN-M7B-0002', decision_note: null }), makeDeps()),
      'adopt',
    );
    expect(adopted.decision_note).toBeNull();
    expect(
      store.get<M7LedgerData>(LEDGER_TABLE, 'LEDGER-SYN-M7B-0002')!.data.decision_note,
    ).toBeNull();
  });

  it.each([
    ['重复采纳', 'adopt', 'adopted'],
    ['采纳后再驳回', 'reject', 'adopted'],
    ['驳回后再采纳', 'adopt', 'rejected'],
  ] as const)('%s抛 M7_LEDGER_ALREADY_DECIDED，记录与广播都不变', (_name, action, current) => {
    seedRecord(pendingData({ decision_status: current, decided_by: 'OPS-SYN-000', decided_at: SEED_NOW }));
    const before = JSON.stringify(store.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data);
    expectCode(() => run(decisionInput(action), makeDeps()), 'M7_LEDGER_ALREADY_DECIDED');
    expect(JSON.stringify(store.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data)).toBe(before);
    expect(events).toEqual([]);
  });

  it.each([
    ['记录不存在', {}, { ledger_id: 'LEDGER-SYN-MISSING' }, 'M7_LEDGER_NOT_FOUND'],
    ['product_id 不符', {}, { product_id: 'PROD-SYN-OTHER' }, 'M7_LEDGER_PRODUCT_MISMATCH'],
    ['A 记录不是调拨建议', { path_type: 'A_pre_launch' }, {}, 'M7_LEDGER_PATH_MISMATCH'],
  ] as const)('%s抛对应模块错误，零副作用', (_name, recordOverrides, inputOverrides, code) => {
    const record = { ...pendingData(), ...recordOverrides };
    seedRecord(record as M7LedgerData);
    const before = JSON.stringify(store.get(LEDGER_TABLE, record.ledger_id)!.data);
    expectCode(() => run(decisionInput('adopt', inputOverrides), makeDeps()), code);
    expect(JSON.stringify(store.get(LEDGER_TABLE, record.ledger_id)!.data)).toBe(before);
    expect(events).toEqual([]);
  });

  it('decided_by 缺失或空白抛 M7_DECIDER_REQUIRED；decision_note 空白抛 M7_INPUT_INVALID', () => {
    seedRecord(pendingData());
    const before = JSON.stringify(store.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data);
    expectCode(() => run(withoutKey(decisionInput('adopt'), 'decided_by'), makeDeps()), 'M7_DECIDER_REQUIRED');
    expectCode(() => run(decisionInput('adopt', { decided_by: ' ' }), makeDeps()), 'M7_DECIDER_REQUIRED');
    expectCode(() => run(decisionInput('reject', { decision_note: '\n' }), makeDeps()), 'M7_INPUT_INVALID');
    expect(JSON.stringify(store.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data)).toBe(before);
    expect(events).toEqual([]);
  });

  it('采纳状态关闭重开仍然在', () => {
    seedRecord(pendingData());
    const path = join(root, 'runtime', 'runtime.db');
    run(decisionInput('adopt'), makeDeps());
    store.close();
    resetStore(path);
    expect(store.get<M7LedgerData>(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data.decision_status).toBe('adopted');
  });
});

describe('M7 路径 B 的重放与不可变（AO-M7-14）', () => {
  it('同输入、同注入时钟与标识在两个全新 Store 上序列化相等，关闭重开后记录一致', () => {
    const left = openStore(join(root, 'a', 'runtime.db'));
    const right = openStore(join(root, 'b', 'runtime.db'));
    const first = runAudit(auditInput(), makeDeps(left));
    const second = runAudit(auditInput(), makeDeps(right));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(first.deviation_eval).toBeNull();
    expect(second.deviation_eval).toBeNull();
    expect(JSON.stringify(right.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data)).toBe(
      JSON.stringify(left.get(LEDGER_TABLE, 'LEDGER-SYN-M7B-0001')!.data),
    );
  });

  it('带历史预测的 audit 在两个全新 Store 上序列化相等', () => {
    const left = openStore(join(root, 'left', 'runtime.db'));
    seedRecord(historyData(), left);
    const right = openStore(join(root, 'right', 'runtime.db'));
    seedRecord(historyData(), right);
    const a = run(auditInput(), makeDeps(left));
    const b = run(auditInput(), makeDeps(right));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(JSON.stringify(left.get(REPORT_TABLE, 'RPT-SYN-M7B-0001')!.data)).toBe(
      JSON.stringify(right.get(REPORT_TABLE, 'RPT-SYN-M7B-0001')!.data),
    );
  });

  it('audit、export_deviation 与 adopt 的返回对象及全部嵌套结构深冻结', () => {
    seedRecord(historyData());
    const deps = makeDeps();
    const auditEnvelope = run(auditInput(), deps);
    expectDeepFrozen(auditEnvelope.data);
    const exportEnvelope = run(exportInput(), deps);
    expectDeepFrozen(exportEnvelope.data);
    seedRecord(pendingData({ ledger_id: 'LEDGER-SYN-M7B-0002' }));
    const decisionEnvelope = run(decisionInput('adopt', { ledger_id: 'LEDGER-SYN-M7B-0002' }), deps);
    expectDeepFrozen(decisionEnvelope.data);
  });
});

describe('M7 路径 B 的输入与 deps 校验（AO-M7-15 / §6.8）', () => {
  it.each([
    ['audit 出现键集以外的键', { ...auditInput(), extra: 1 }],
    ['audit 携带 ledger_id', { ...auditInput(), ledger_id: 'LEDGER-SYN-X' }],
    ['audit 携带 decided_by', { ...auditInput(), decided_by: 'OPS-SYN-001' }],
    ['export_deviation 携带 stores', { ...exportInput(), stores: [] }],
    ['export_deviation 携带 ledger_id', { ...exportInput(), ledger_id: 'LEDGER-SYN-X' }],
    ['adopt 携带 stores', { ...decisionInput('adopt'), stores: [] }],
    ['adopt 携带 observed_portrait', { ...decisionInput('adopt'), observed_portrait: observed() }],
    ['action 非法', { ...auditInput(), action: 'audit_all' }],
    ['audit 的 product_id 空白', auditInput({ product_id: ' ' })],
    ['audit 的 lifecycle_stage 非字符串', auditInput({ lifecycle_stage: 7 as unknown as string })],
    ['audit 达标后缺 lifecycle_stage', withoutKey(auditInput(), 'lifecycle_stage')],
    ['audit 达标后 lifecycle_stage 不在三档内', auditInput({ lifecycle_stage: 'foo' })],
    ['audit 达标后缺 stores', withoutKey(auditInput(), 'stores')],
    ['audit 达标后缺 observed_portrait', withoutKey(auditInput(), 'observed_portrait')],
    ['stores 为空数组', auditInput({ stores: [] })],
    ['stores 的 shop_id 重复', auditInput({ stores: [shop('SHOP-SYN-DUP', 38, 96), shop('SHOP-SYN-DUP', 76, 12)] })],
    ['stores 的 shop_id 空白', auditInput({ stores: [shop(' ', 38, 96)] })],
    ['stores 出现键集以外的键', { ...auditInput(), stores: [{ ...shop('SHOP-SYN-SRC', 38, 96), note: 'x' }] }],
    ['match_score 为负数', auditInput({ stores: [shop('SHOP-SYN-SRC', -0.1, 96)] })],
    ['match_score 超过 100', auditInput({ stores: [shop('SHOP-SYN-SRC', 100.1, 96)] })],
    ['match_score 非数字', auditInput({ stores: [shop('SHOP-SYN-SRC', Number.NaN, 96)] })],
    ['available_stock_qty 为负数', auditInput({ stores: [shop('SHOP-SYN-SRC', 38, -1)] })],
    ['available_stock_qty 为小数', auditInput({ stores: [shop('SHOP-SYN-SRC', 38, 1.5)] })],
    ['observed_portrait 出现键集以外的键', { ...auditInput(), observed_portrait: { ...observed(), source: 'x' } }],
    ['observed_portrait 缺 captured_at', { ...auditInput(), observed_portrait: withoutKey(observed(), 'captured_at') }],
    ['observed_portrait 的 snapshot_id 空白', auditInput({ observed_portrait: observed({ snapshot_id: '' }) })],
    ['observed_portrait 的 captured_at 不可解析', auditInput({ observed_portrait: observed({ captured_at: '昨天' }) })],
    ['observed_portrait 的向量缺维', auditInput({ observed_portrait: observed({ vector: { ...portraitVector(), s_fric_score: undefined } as unknown as M7PortraitVector }) })],
    ['observed_portrait 的向量基因不足 3 个', auditInput({ observed_portrait: observed({ vector: portraitVector(['L1-甲', 'L2-乙']) }) })],
    ['export_deviation 缺 observed_portrait', withoutKey(exportInput(), 'observed_portrait')],
    ['export_deviation 缺 lifecycle_stage', withoutKey(exportInput(), 'lifecycle_stage')],
    ['export_deviation 的 UV 为负数', exportInput({ distinct_buyer_uv: -5 })],
    ['adopt 的 ledger_id 空白', decisionInput('adopt', { ledger_id: '' })],
    ['adopt 的 product_id 空白', decisionInput('adopt', { product_id: '' })],
    ['adopt 的 action 不在枚举内', { ...decisionInput('adopt'), action: 'decide' }],
  ] as const)('%s时抛 M7_INPUT_INVALID，零副作用', (_name, input) => {
    expectCode(() => run(asInput(input), makeDeps()), 'M7_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('deps 缺 store 抛 M7_STORE_REQUIRED；溯源上游空白、now 非函数抛 M7_INPUT_INVALID', () => {
    expectCode(() => run(auditInput(), makeDeps(null)), 'M7_STORE_REQUIRED');
    expectCode(() => run(auditInput(), { ...makeDeps(), traceability: { ...TRACEABILITY_INPUT, dda_snapshot_id: ' ' } }), 'M7_INPUT_INVALID');
    expectCode(() => run(auditInput(), { ...makeDeps(), now: 'not-a-function' as unknown as () => Date }), 'M7_INPUT_INVALID');
    expectCode(() => run(auditInput(), { ...makeDeps(), nextLedgerId: 'not-a-function' as unknown as () => string }), 'M7_INPUT_INVALID');
    expectCode(() => run(auditInput(), { ...makeDeps(), nextReportId: 'not-a-function' as unknown as () => string }), 'M7_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('注入的台账或报告标识为空白（含空串）时抛 M7_INPUT_INVALID，整体回滚', () => {
    for (const blank of ['', ' ']) {
      expectCode(() => run(auditInput(), { ...makeDeps(), nextLedgerId: () => blank }), 'M7_INPUT_INVALID');
      expect(store.list(LEDGER_TABLE)).toEqual([]);
      expect(events).toEqual([]);
    }
    seedRecord(historyData());
    for (const blank of ['', '\t']) {
      expectCode(() => run(auditInput(), { ...makeDeps(), nextReportId: () => blank }), 'M7_INPUT_INVALID');
      expect(store.list(REPORT_TABLE)).toEqual([]);
      expect(events).toEqual([]);
    }
  });

  it('类型层：三种动作的输出按 action 收窄', () => {
    seedRecord(historyData());
    const deps = makeDeps();
    const audit: M7AuditActionOutput = dataOf(run(auditInput(), deps), 'audit');
    const exportOutput: M7DeviationExportOutput = dataOf(run(exportInput(), deps), 'export_deviation');
    expect(audit.transfer_suggestions).toHaveLength(1);
    expect(exportOutput.report_id).toBe('RPT-SYN-M7B-0002');
    const decided: M7DecisionOutput = dataOf(run(decisionInput('adopt'), deps), 'adopt');
    expect(decided.decision_status).toBe('adopted');
  });
});

describe('M7 路径 B 的快照形状', () => {
  it('M7PortraitSnapshot 类型固定为四键，来源只有两种', () => {
    const snapshot: M7PortraitSnapshot = {
      snapshot_id: 'SNAP-SYN-0001',
      source: 'dda_observed_portrait',
      captured_at: NOW,
      vector: portraitVector(),
    };
    expect(Object.keys(snapshot)).toEqual(['snapshot_id', 'source', 'captured_at', 'vector']);
  });
});

describe('M7 路径 B 的 deps 边界补强（AO-M7-15）', () => {
  it('deps 为 null、数组或 store 缺少读写能力时抛 M7_STORE_REQUIRED，零副作用', () => {
    for (const broken of [null, [], 'deps'] as unknown[]) {
      expectCode(() => run(auditInput(), broken as M7AuditDeps), 'M7_STORE_REQUIRED');
    }
    for (const broken of [{}, { insert: () => undefined }, { get: () => undefined, transaction: () => undefined }]) {
      expectCode(
        () => run(auditInput(), { ...makeDeps(), store: broken as unknown as RuntimeStore }),
        'M7_STORE_REQUIRED',
      );
    }
    expectNoSideEffects();
  });

  it('deps.now 返回无效 Date 时抛 M7_INPUT_INVALID，零副作用', () => {
    expectCode(
      () => run(auditInput(), { ...makeDeps(), now: () => new Date('不是时间') as Date }),
      'M7_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('调入店并列且 shop_id 互为前缀时，码点序较短者在前', () => {
    const result = runAudit(
      auditInput({
        stores: [
          shop('SHOP-SYN-SRC', 38, 96),
          shop('SHOP-SYN-AA', 80, 12),
          shop('SHOP-SYN-A', 80, 12),
        ],
      }),
    );
    expect(result.transfer_suggestions[0]?.target_shop_id).toBe('SHOP-SYN-A');
  });
});

describe('修单 R1：export_deviation 校验顺序（§6.9 / S-6）', () => {
  it('pre_launch 且观察画像畸形时先抛 M7_INPUT_INVALID，零副作用', () => {
    expectCode(
      () => run(exportInput({
        lifecycle_stage: 'pre_launch',
        observed_portrait: null as unknown as M7ObservedPortraitInput,
      }), makeDeps()),
      'M7_INPUT_INVALID',
    );
    expectNoSideEffects();
  });
});

describe('修单 R1：M7 路径 B 规格边界补强（F-4 / F-5 / F-7 / F-10 / S-2）', () => {
  function seedHistory(ledgerId: string, requestId: string, predictedAt: string): void {
    seedRecord(historyData({
      ledger_id: ledgerId,
      request_id: requestId,
      predicted_at: predictedAt,
      predicted_portrait_json: {
        snapshot_id: requestId,
        source: 'external_model_prediction',
        captured_at: predictedAt,
        vector: portraitVector(),
      },
    }));
  }

  it('K01：最新预测即使先插入也优先于较旧预测（F-4 / R31）', () => {
    seedHistory('LEDGER-K01-NEW', 'REQ-K01-AAA', '2026-11-25T02:00:00.000Z');
    seedHistory('LEDGER-K01-OLD', 'REQ-K01-ZZZ', '2026-11-20T02:00:00.000Z');
    expect(runAudit().deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-K01-AAA');
  });

  it('K02：时间并列时 request_id 优先于 ledger_id（F-4 / R31）', () => {
    seedHistory('LEDGER-K02-9', 'REQ-K02-A', '2026-11-20T02:00:00.000Z');
    seedHistory('LEDGER-K02-1', 'REQ-K02-B', '2026-11-20T02:00:00.000Z');
    expect(runAudit().deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-K02-B');
  });

  it('K03：三条历史记录中不得恒取最后插入者（F-4 / R31）', () => {
    seedHistory('LEDGER-K01-NEW', 'REQ-K03-A', '2026-11-28T02:00:00.000Z');
    seedHistory('LEDGER-K03-OLD', 'REQ-K03-Z', '2026-11-20T02:00:00.000Z');
    seedHistory('LEDGER-K03-MID', 'REQ-K03-M', '2026-11-25T02:00:00.000Z');
    expect(runAudit().deviation_eval?.pred_portrait_snapshot.snapshot_id).toBe('REQ-K03-A');
  });

  it('K04：调入店同分时较小 shop_id 即使排在输入前面也胜出（F-5）', () => {
    const result = runAudit(auditInput({
      stores: [shop('SRC', 38, 96), shop('SHOP-SYN-A', 80, 1), shop('SHOP-SYN-B', 80, 1)],
    }));
    expect(result.transfer_suggestions[0]?.target_shop_id).toBe('SHOP-SYN-A');
  });

  it('K05：高分调入店即使 shop_id 更大也优先于低分店（F-5）', () => {
    const result = runAudit(auditInput({
      stores: [shop('SRC', 38, 96), shop('SHOP-SYN-B', 90, 1), shop('SHOP-SYN-A', 80, 1)],
    }));
    expect(result.transfer_suggestions[0]?.target_shop_id).toBe('SHOP-SYN-B');
  });

  it('K06：match_delta 四舍五入到四位小数而非截断（F-7）', () => {
    const result = runAudit(auditInput({
      stores: [shop('SRC', 44.9, 10), shop('DST', 70.123456, 12)],
    }));
    expect(result.transfer_suggestions[0]?.match_delta).toBe(25.2235);
  });

  it('K07：UV 失败信封及其 data 全部深冻结（S-2）', () => {
    const envelope = run({
      action: 'audit',
      product_id: 'P',
      lifecycle_stage: 'scale',
      distinct_buyer_uv: 1420,
    }, makeDeps());
    expectDeepFrozen(envelope);
    expectNoSideEffects();
  });

  it('K31：icebreak 与 clearance 两档在售商品均可审计（F-10）', () => {
    const deps = { ...makeDeps(), nextLedgerId: sequential('LEDGER-SYN-STAGE') };
    for (const lifecycleStage of ['icebreak', 'clearance'] as const) {
      expect(runAudit(auditInput({ lifecycle_stage: lifecycleStage }), deps).lifecycle_stage).toBe(lifecycleStage);
    }
  });

  it.each([null, 42, []] as unknown[])(
    'K31：stores 含非普通对象 %s 时抛 M7_INPUT_INVALID（F-10）',
    (broken) => {
      expectCode(
        () => run(asInput({ ...auditInput(), stores: [broken, shop('DST', 76, 1)] }), makeDeps()),
        'M7_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );

  it('K31：match_score 的 0 与 100 均为合法边界并生成对应建议（F-10）', () => {
    const result = runAudit(auditInput({
      stores: [shop('SRC-0', 0, 10), shop('DST-100', 100, 1)],
    }));
    expect(result.transfer_suggestions[0]).toMatchObject({
      source_shop_id: 'SRC-0',
      source_match_score: 0,
      target_shop_id: 'DST-100',
      target_match_score: 100,
    });
  });

  it.each([null, []] as unknown[])('K31：input=%s 时抛 M7_INPUT_INVALID（F-10）', (input) => {
    expectCode(() => run(input as M7AuditInput, makeDeps()), 'M7_INPUT_INVALID');
    expectNoSideEffects();
  });

  it.each([null, []] as unknown[])(
    'K31：deps.traceability=%s 时抛 M7_INPUT_INVALID（F-10）',
    (traceability) => {
      expectCode(
        () => run(auditInput(), {
          ...makeDeps(),
          traceability: traceability as M7AuditDeps['traceability'],
        }),
        'M7_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );

  it('K31：调入店并列时按首码点不同的 shop_id 码点升序选取（F-10）', () => {
    const result = runAudit(auditInput({
      stores: [shop('SRC', 38, 96), shop('B1', 80, 1), shop('A1', 80, 1)],
    }));
    expect(result.transfer_suggestions[0]?.target_shop_id).toBe('A1');
  });
});
