import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_02 } from '../fixtures/mock-02.js';
import { MOCK_05 } from '../fixtures/mock-05.js';
import type {
  M2ApprovalData,
  M2ApprovalStatus,
  M2DraftPayload,
  M2ProductCard,
} from '../m2/index.js';
import { RuntimeStoreError } from '../runtime/errors.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { createTraceability, TRACEABILITY_MANDATORY_KEYS } from '../traceability.js';
import { issueContentWorkorder, M5KernelError } from './index.js';
import type {
  M5ChannelCode,
  M5Deps,
  M5Input,
  M5KernelErrorCode,
  M5WorkOrder,
  M5WorkOrderData,
} from './index.js';

const NOW = '2026-05-20T08:00:00.000Z';
const NEXT_MONTH = '2026-06-01T00:00:00.000Z';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261207-01',
  doa_contract_version: '1.0.0',
} as const;
const WORK_ORDER_TABLE = 'ao_content_work_order' as const;
const APPROVAL_TABLE = 'ao_e0_ai_draft_approval' as const;
const WORK_ORDER_KEYS = [
  'work_order_code',
  'evidence_track',
  'fabe_slot_order',
  'high_friction_override_applied',
  'parent_batch_id',
  'manifest',
  'script_blocks',
] as const;
const MANIFEST_KEYS = [
  'work_order_code',
  'product_id',
  'skc_id',
  'target_entity_type',
  'target_entity_id',
  'lifecycle_stage',
  'channel_code',
  'pls_code',
  'selected_benefit_id',
  'evidence_track',
  'evidence_refs',
  'prompt_discount_floor',
  'fabe_sequence_contract',
  'high_friction_override_applied',
  'traceability',
] as const;
const RECORD_KEYS = [
  'work_order_code',
  'product_id',
  'skc_id',
  'target_entity_type',
  'target_entity_id',
  'lifecycle_stage',
  'channel_code',
  'pls_code',
  'selected_benefit_id',
  'evidence_track',
  'evidence_refs',
  'prompt_discount',
  'prompt_discount_floor',
  'parent_batch_id',
  'fabe_slot_order',
  'high_friction_override_applied',
  'manifest_json',
  'script_body_json',
  'issued_by',
  'issued_at',
] as const;

interface ProductOptions {
  readonly productId?: string;
  readonly skcId?: string | null;
  readonly reviewCount?: number;
  readonly positiveCount?: number;
  readonly costMultiplier?: number | null;
  readonly objectiveAttrs?: Readonly<Record<string, string>>;
  readonly sellingPoints?: readonly string[];
}

function validProduct(options: ProductOptions = {}): M2ProductCard {
  const reviewCount = options.reviewCount ?? 12;
  return {
    product_id: options.productId ?? 'PROD-SYN-M5-001',
    skc_id: options.skcId === undefined ? 'SKC-SYN-M5-001-BLK' : options.skcId,
    lifecycle_stage: 'icebreak',
    tag_price: 899,
    product_season: '26Q4',
    batch_code: 'BATCH-SYN-M5-001',
    is_continuation: false,
    objective_attrs: options.objectiveAttrs ?? {
      fabric: '合成·高密防风面料',
      fill: '合成·90%白鸭绒',
      silhouette: '合成·短款直筒版型',
    },
    review_stats: {
      days_since_launch: 6,
      valid_review_count: reviewCount,
      valid_positive_count: options.positiveCount ?? Math.min(10, reviewCount),
    },
    ops_snapshot: {
      size_completeness_rate: 0.72,
      gross_margin_rate: 0.51,
      sell_through_rate: 0.18,
      avg_discount: 0.86,
      cost_multiplier: options.costMultiplier ?? null,
    },
    selling_points: options.sellingPoints ?? ['合成·轻暖不压身', '合成·可机洗易打理'],
  };
}

function compliantDraft(overrides: Partial<M2DraftPayload> = {}): M2DraftPayload {
  return {
    physical_inference: '合成·依据高密面料与短款版型，适合通勤叠穿。',
    continuation_proof: null,
    live_demo_checklist: ['合成·现场展示版型与通勤穿搭'],
    ...overrides,
  };
}

function approvalData(
  product: M2ProductCard = validProduct(),
  overrides: Partial<M2ApprovalData> = {},
): M2ApprovalData {
  return {
    approval_id: 'APPR-SYN-M5-001',
    product_id: product.product_id,
    skc_id: product.skc_id ?? null,
    input_f_snapshot_hash: 'sha256:SYN-M5-001',
    ai_draft_payload: compliantDraft(),
    approval_status: 'approved',
    edited_payload_json: null,
    reviewed_by: 'REVIEWER-SYN-M5',
    reviewed_at: '2026-05-01T09:00:00.000Z',
    review_note: null,
    last_action: 'approve',
    fabrication_check_passed: true,
    fabrication_violations: [],
    badge_stage: product.review_stats.valid_review_count >= 30 ? 'V2_E1_READY' : 'V1_E0_ONLY',
    drafted_at: '2026-05-01T08:00:00.000Z',
    ...overrides,
  };
}

function makeInput(overrides: Partial<M5Input> = {}): M5Input {
  const product = validProduct();
  return {
    product_id: product.product_id,
    skc_id: product.skc_id ?? null,
    target_entity_type: 'channel_account',
    target_entity_id: 'ACC-SYN-M5-001',
    channel_code: 'douyin_live',
    pls_code: 'PLS-SYN-M5-001',
    selected_benefit_id: 'DKA-B-SYN-M5-001',
    selected_benefit_text: '合成·通勤叠穿不臃肿',
    prompt_discount: 0.78,
    product,
    parent_batch_id: null,
    issued_by: 'OP-SYN-M5',
    ...overrides,
  };
}

function inputForProduct(product: M2ProductCard, overrides: Partial<M5Input> = {}): M5Input {
  return makeInput({
    product_id: product.product_id,
    skc_id: product.skc_id ?? null,
    product,
    ...overrides,
  });
}

function tmallInput(friction: number, overrides: Partial<M5Input> = {}): M5Input {
  return makeInput({ channel_code: 'tmall_jd_pdp', pls_s2_friction: friction, ...overrides });
}

function withoutKey(value: object, key: string): M5Input {
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)) as M5Input;
}

function asInput(value: unknown): M5Input {
  return value as M5Input;
}

function dataOf(envelope: AoEnvelope<M5WorkOrder>): M5WorkOrder {
  if (!envelope.ok) throw new Error(`期望 M5 成功信封，实际得到 ${envelope.error.code}`);
  return envelope.data;
}

function expectKernelError(
  fn: () => unknown,
  code: M5KernelErrorCode,
  messagePart?: string,
): M5KernelError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof M5KernelError)) throw error;
    expect(error.code).toBe(code);
    if (messagePart !== undefined) expect(error.message).toContain(messagePart);
    return error;
  }
  throw new Error(`期望抛出 ${code}`);
}

function runtimeErrorOf(fn: () => unknown): RuntimeStoreError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof RuntimeStoreError)) throw error;
    return error;
  }
  throw new Error('期望抛出 RuntimeStoreError');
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

function makeDeps(target: RuntimeStore | null = store, now = NOW): M5Deps {
  const deps = {
    traceability: TRACEABILITY_INPUT,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(now),
  };
  return deps as M5Deps;
}

function issue(input: M5Input = makeInput(), deps: M5Deps = makeDeps()): AoEnvelope<M5WorkOrder> {
  return issueContentWorkorder(input, deps);
}

function seedApproval(overrides: Partial<M2ApprovalData> = {}, target: RuntimeStore = store): M2ApprovalData {
  const data = approvalData(validProduct(), overrides);
  target.insert<M2ApprovalData>(
    APPROVAL_TABLE,
    { id: data.approval_id, data },
    {
      traceability: createTraceability(TRACEABILITY_INPUT, { now: () => new Date(NOW) }),
      summary: '写入 M5 合成审批种子',
    },
  );
  if (target === store) events.length = 0;
  return data;
}

function expectNoSideEffects(): void {
  expect(store.list(WORK_ORDER_TABLE)).toEqual([]);
  expect(events).toEqual([]);
}

function expectFailure(
  envelope: AoEnvelope<M5WorkOrder>,
  code: 'E0_NOT_APPROVED' | 'DISCOUNT_BELOW_70',
  diagnostics: Readonly<Record<string, unknown>>,
): void {
  expect(envelope.ok).toBe(false);
  if (envelope.ok) throw new Error('预期失败信封');
  expect(envelope.error.code).toBe(code);
  expect(Object.keys(envelope.data ?? {})).toEqual(Object.keys(diagnostics));
  expect(envelope.data).toEqual(diagnostics);
  expectNoSideEffects();
}

type StoreOverrides = Partial<Pick<RuntimeStore, 'list' | 'insert' | 'transaction'>>;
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

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m5-kernel-'));
  stores = [];
  store = openStore();
  events = [];
  store.events.subscribe((event) => events.push(event));
});

afterEach(() => {
  for (const opened of stores) opened.close();
  rmSync(root, { recursive: true, force: true });
});

const R43_FACT_SLOTS: readonly string[] = ['F', 'A', 'F/A'];
const EXPECTED_READONLY_SLOTS_BY_CHANNEL: Readonly<Record<M5ChannelCode, readonly string[]>> = {
  douyin_short_video: ['F/A'],
  douyin_live: ['F/A'],
  tmall_jd_pdp: ['F', 'A'],
  private_domain_1v1: ['A'],
  offline_store: ['F/A'],
};

describe('M5 槽位序、只读 F/A 与逐字模板（AO-M5-01 / R24 / R42 / R43）', () => {
  it.each(Object.entries(MOCK_05.expected.fabe_slot_order_by_channel) as [M5ChannelCode, readonly string[]][])(
    '%s 按夹具槽位序组装，readonly 恰由 F/A 两类事实槽位决定',
    (channel, expectedOrder) => {
      seedApproval();
      const order = dataOf(
        issue(
          makeInput({
            channel_code: channel,
            ...(channel === 'tmall_jd_pdp' ? { pls_s2_friction: 59 } : {}),
          }),
        ),
      );
      expect(order.fabe_slot_order).toEqual(expectedOrder);
      expect(order.script_blocks.map((block) => block.slot)).toEqual(expectedOrder);
      expect(order.script_blocks.map((block) => Object.keys(block))).toEqual(
        expectedOrder.map(() => ['slot', 'readonly', 'content']),
      );
      expect(MOCK_05.expected.readonly_slots).toEqual(['F', 'A']);
      expect(order.script_blocks.map((block) => block.readonly)).toEqual(
        expectedOrder.map((slot) => R43_FACT_SLOTS.includes(slot)),
      );
      expect(order.script_blocks.filter((block) => block.readonly).map((block) => block.slot)).toEqual(
        EXPECTED_READONLY_SLOTS_BY_CHANNEL[channel],
      );
    },
  );

  it('猫京详情 59 不覆写、60 覆写为 E→F→A→B，两种顺序的 F、A 均只读', () => {
    seedApproval();
    const at59 = dataOf(issue(tmallInput(59)));
    const at60 = dataOf(issue(tmallInput(60)));
    expect(at59.fabe_slot_order).toEqual(['F', 'A', 'B', 'E']);
    expect(at59.high_friction_override_applied).toBe(false);
    expect(at59.script_blocks.map((block) => block.readonly)).toEqual([true, true, false, false]);
    expect(at59.script_blocks.filter((block) => block.readonly).map((block) => block.slot)).toEqual(['F', 'A']);
    expect(at60.fabe_slot_order).toEqual(['E', 'F', 'A', 'B']);
    expect(at60.high_friction_override_applied).toBe(true);
    expect(at60.script_blocks.map((block) => block.readonly)).toEqual([false, true, true, false]);
    expect(at60.script_blocks.filter((block) => block.readonly).map((block) => block.slot)).toEqual(['F', 'A']);
  });

  it('F、A、F/A、B、E0、P 的内容逐字符合 R42', () => {
    const product = validProduct({
      objectiveAttrs: { first: '合成·属性一', second: '合成·属性二' },
      sellingPoints: ['合成·卖点一', '合成·卖点二'],
    });
    const draft = compliantDraft({
      physical_inference: '合成·物理背书原文',
      continuation_proof: '合成·延续款自证原文',
      live_demo_checklist: ['合成·演示一', '合成·演示二'],
    });
    seedApproval({ ai_draft_payload: draft });
    const benefitText = '  合成·权益原文\n第二行保留  ';
    const input = inputForProduct(product, {
      channel_code: 'tmall_jd_pdp',
      pls_s2_friction: 59,
      selected_benefit_text: benefitText,
    });
    const blocks = dataOf(issue(input)).script_blocks;
    const bySlot = new Map(blocks.map((block) => [block.slot, block.content]));
    expect(bySlot.get('F')).toBe('合成·属性一\n合成·属性二');
    expect(bySlot.get('A')).toBe('合成·卖点一\n合成·卖点二');
    expect(bySlot.get('B')).toBe(benefitText);
    expect(bySlot.get('E')).toBe(
      '物理特征推理背书：合成·物理背书原文\n延续款自证：合成·延续款自证原文\n主播演示清单：\n1. 合成·演示一\n2. 合成·演示二',
    );
    expect(bySlot.get('P')).toBeUndefined();

    const combined = dataOf(issue(inputForProduct(product, { channel_code: 'douyin_live' })));
    expect(combined.script_blocks.find((block) => block.slot === 'F/A')?.content).toBe(
      '合成·属性一\n合成·属性二\n\n合成·卖点一\n合成·卖点二',
    );
    expect(combined.script_blocks.find((block) => block.slot === 'F/A')?.readonly).toBe(true);
    expect(combined.script_blocks.find((block) => block.slot === 'P')?.content).toBe(
      '限时券后 7.8 折，领券下单',
    );
  });

  it('E0 无延续款自证时省略该行；0.70 的 P 文案保留一位小数', () => {
    seedApproval({ ai_draft_payload: compliantDraft({ continuation_proof: null }) });
    const order = dataOf(issue(makeInput({ prompt_discount: 0.7 })));
    const e = order.script_blocks.find((block) => block.slot === 'E')?.content;
    expect(e).toBe(
      '物理特征推理背书：合成·依据高密面料与短款版型，适合通勤叠穿。\n主播演示清单：\n1. 合成·现场展示版型与通勤穿搭',
    );
    expect(order.script_blocks.find((block) => block.slot === 'P')?.content).toBe(
      '限时券后 7.0 折，领券下单',
    );
  });

  it('prompt_discount=1 时 P 槽位逐字为正价文案，不使用 10.0 折优惠券模板', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28, costMultiplier: 3 });
    const order = dataOf(
      issue(inputForProduct(product, {
        prompt_discount: 1,
        e1_positive_terms: ['轻暖'],
      })),
    );
    expect(order.manifest.prompt_discount_floor).toBeNull();
    expect(order.script_blocks.find((block) => block.slot === 'P')?.content).toBe(
      '按吊牌价正价销售，暂无优惠券',
    );
  });

  it.each([
    [0.99, '限时券后 9.9 折，领券下单'],
    [1, '按吊牌价正价销售，暂无优惠券'],
  ])('prompt_discount=%s 的 P 槽位逐字使用邻值文案 %s', (discount, expected) => {
    const order = dataOf(
      issue(
        inputForProduct(validProduct({ reviewCount: 30, positiveCount: 28 }), {
          prompt_discount: discount,
          e1_positive_terms: ['轻暖'],
        }),
      ),
    );
    expect(order.manifest.prompt_discount_floor).toBe(0.7);
    expect(order.script_blocks.find((block) => block.slot === 'P')?.content).toBe(expected);
  });

  it('E1 证据文本按「词」「词」直接相连', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const order = dataOf(
      issue(
        inputForProduct(product, {
          e1_positive_terms: ['轻暖', '可机洗', '通勤'],
        }),
      ),
    );
    expect(order.evidence_track).toBe('E1');
    expect(order.manifest.evidence_track).toBe('E1');
    expect(order.manifest.evidence_refs).toEqual([]);
    expect(order.script_blocks.find((block) => block.slot === 'E')?.content).toBe(
      '买家真实高频好评：「轻暖」「可机洗」「通勤」',
    );
  });

  it.each(['F', 'A', 'f_override', 'a_override', 'f_content', 'a_content'])(
    '出现 F/A 覆盖入参 %s 即拒绝且零副作用',
    (key) => {
      expectKernelError(
        () => issue(asInput({ ...makeInput(), [key]: '伪造内容' })),
        'WO_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );
});

describe('M5 E0 审批门禁与记录选择（AO-M5-02 / R26）', () => {
  it.each([
    ['无记录', null],
    ['仅 ai_draft', 'ai_draft'],
    ['仅 rejected', 'rejected'],
  ] as const)('E0 轨 %s 返回 E0_NOT_APPROVED，零写入零广播', (_name, status) => {
    if (status !== null) seedApproval({ approval_status: status as M2ApprovalStatus });
    expectFailure(issue(), 'E0_NOT_APPROVED', {
      product_id: 'PROD-SYN-M5-001',
      skc_id: 'SKC-SYN-M5-001-BLK',
      evidence_track: 'E0',
      required_approval_status: 'approved',
    });
  });

  it('E0 有 approved 放行；29 条仍需审批，30 条无需审批', () => {
    seedApproval();
    expect(dataOf(issue()).evidence_track).toBe('E0');

    const at29 = validProduct({ productId: 'PROD-SYN-M5-29', reviewCount: 29, positiveCount: 20 });
    const at29Envelope = issue(inputForProduct(at29));
    expect(at29Envelope.ok).toBe(false);
    if (!at29Envelope.ok) {
      expect(at29Envelope.error.code).toBe('E0_NOT_APPROVED');
      expect(at29Envelope.data).toEqual({
        product_id: at29.product_id,
        skc_id: at29.skc_id,
        evidence_track: 'E0',
        required_approval_status: 'approved',
      });
    }
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(1);
    expect(events).toHaveLength(1);

    const at30 = validProduct({ productId: 'PROD-SYN-M5-30', reviewCount: 30, positiveCount: 25 });
    const e1 = dataOf(issue(inputForProduct(at30, { e1_positive_terms: ['轻暖'] })));
    expect(e1.evidence_track).toBe('E1');
    expect(e1.manifest.evidence_refs).toEqual([]);
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(2);
  });

  it('款色工单接受同 SKC 或款级 null 审批，拒绝其他 SKC；不带 SKC 时只接受 null', () => {
    seedApproval({ approval_id: 'APPR-OTHER-SKC', skc_id: 'SKC-OTHER' });
    expect(issue().ok).toBe(false);
    expectNoSideEffects();

    seedApproval({ approval_id: 'APPR-PRODUCT-LEVEL', skc_id: null });
    const accepted = dataOf(issue());
    expect(accepted.manifest.evidence_refs).toEqual(['APPR-PRODUCT-LEVEL']);

    const noSkcProduct = validProduct({ productId: 'PROD-SYN-M5-NO-SKC', skcId: null });
    seedApproval({
      approval_id: 'APPR-NO-SKC-WRONG',
      product_id: noSkcProduct.product_id,
      skc_id: 'SKC-NONNULL',
    });
    expect(issue(inputForProduct(noSkcProduct)).ok).toBe(false);
    seedApproval({
      approval_id: 'APPR-NO-SKC',
      product_id: noSkcProduct.product_id,
      skc_id: null,
    });
    expect(dataOf(issue(inputForProduct(noSkcProduct))).manifest.skc_id).toBeNull();
  });

  it('多条 approved 取 reviewed_at 最晚者；并列取 approval_id 码点升序', () => {
    seedApproval({
      approval_id: 'APPR-OLD',
      reviewed_at: '2026-05-01T08:00:00.000Z',
      ai_draft_payload: compliantDraft({ physical_inference: '旧草案' }),
    });
    seedApproval({
      approval_id: 'APPR-NEW',
      reviewed_at: '2026-05-02T08:00:00.000Z',
      ai_draft_payload: compliantDraft({ physical_inference: '新草案' }),
    });
    const latest = dataOf(issue());
    expect(latest.manifest.evidence_refs).toEqual(['APPR-NEW']);
    expect(latest.script_blocks.find((block) => block.slot === 'E')?.content).toContain('新草案');

    seedApproval({
      approval_id: 'APPR-B',
      reviewed_at: '2026-05-03T08:00:00.000Z',
    });
    seedApproval({
      approval_id: 'APPR-A',
      reviewed_at: '2026-05-03T08:00:00.000Z',
    });
    expect(dataOf(issue()).manifest.evidence_refs).toEqual(['APPR-A']);
  });

  it('并列决胜按码点序而非本地化排序：同时刻的 APPR-a 与 APPR-B 取 APPR-B', () => {
    seedApproval({
      approval_id: 'APPR-a',
      reviewed_at: '2026-05-05T08:00:00.000Z',
      ai_draft_payload: compliantDraft({ physical_inference: '小写编号草案' }),
    });
    seedApproval({
      approval_id: 'APPR-B',
      reviewed_at: '2026-05-05T08:00:00.000Z',
      ai_draft_payload: compliantDraft({ physical_inference: '大写编号草案' }),
    });
    const order = dataOf(issue());
    expect(order.manifest.evidence_refs).toEqual(['APPR-B']);
    expect(order.script_blocks.find((block) => block.slot === 'E')?.content).toContain('大写编号草案');
  });
});

describe('M5 折扣红线、证据与防编造（AO-M5-03 / AO-M5-05 / R27-R29）', () => {
  it('折率低于底线返回 DISCOUNT_BELOW_70，诊断键与值精确且零副作用', () => {
    seedApproval();
    expectFailure(issue(makeInput({ prompt_discount: 0.69 })), 'DISCOUNT_BELOW_70', {
      product_id: 'PROD-SYN-M5-001',
      skc_id: 'SKC-SYN-M5-001-BLK',
      evidence_track: 'E0',
      prompt_discount: 0.69,
      discount_floor_applied: 0.7,
    });
  });

  it('恰等于 0.70 放行；有货品倍率且折率=1 时底线 null，无折扣正常放行', () => {
    seedApproval();
    expect(dataOf(issue(makeInput({ prompt_discount: 0.7 }))).manifest.prompt_discount_floor).toBe(0.7);

    const product = validProduct({ reviewCount: 30, positiveCount: 28, costMultiplier: 3 });
    const order = dataOf(
      issue(inputForProduct(product, { prompt_discount: 1, e1_positive_terms: ['轻暖'] })),
    );
    expect(order.manifest.prompt_discount_floor).toBeNull();
    expect(order.work_order_code).toBe('CG-2605-00002');
  });

  it.each([0.78, 0.1])('有货品倍率且折率=%s 小于 1 时毛利红线不可判定，Fail-Closed 且零副作用', (discount) => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28, costMultiplier: 3 });
    expectKernelError(
      () => issue(inputForProduct(product, {
        prompt_discount: discount,
        e1_positive_terms: ['轻暖'],
      })),
      'WO_MARGIN_FLOOR_UNAVAILABLE',
      '商品已有货品倍率，AO 尚未实现已上市款毛利红线，无法判定该折率是否合规',
    );
    expectNoSideEffects();
  });

  it.each([0.5])('E0 轨带货品倍率且折率=%s：无审批先返回 E0_NOT_APPROVED，有审批则抛 WO_MARGIN_FLOOR_UNAVAILABLE', (discount) => {
    const product = validProduct({ costMultiplier: 2.5 });
    const input = inputForProduct(product, { prompt_discount: discount });
    expectFailure(issue(input), 'E0_NOT_APPROVED', {
      product_id: product.product_id,
      skc_id: product.skc_id,
      evidence_track: 'E0',
      required_approval_status: 'approved',
    });

    seedApproval();
    expectKernelError(
      () => issue(input),
      'WO_MARGIN_FLOOR_UNAVAILABLE',
      '商品已有货品倍率，AO 尚未实现已上市款毛利红线，无法判定该折率是否合规',
    );
    expectNoSideEffects();
  });

  it('门禁顺序为 E0 审批→折扣→证据：前置失败不泄漏后置错误', () => {
    const notApproved = issue(makeInput({ prompt_discount: 0.1 }));
    expect(notApproved.ok).toBe(false);
    if (!notApproved.ok) expect(notApproved.error.code).toBe('E0_NOT_APPROVED');
    expectNoSideEffects();

    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    expectFailure(
      issue(inputForProduct(product, { prompt_discount: 0.1 })),
      'DISCOUNT_BELOW_70',
      {
        product_id: product.product_id,
        skc_id: product.skc_id,
        evidence_track: 'E1',
        prompt_discount: 0.1,
        discount_floor_applied: 0.7,
      },
    );
  });

  it('合法 edited_payload_json 优先于 AI 草案；非法修订说明回退 AI 草案', () => {
    seedApproval({
      edited_payload_json: compliantDraft({ physical_inference: '人工修订生效草案' }),
      ai_draft_payload: compliantDraft({ physical_inference: 'AI 草案' }),
    });
    expect(dataOf(issue()).script_blocks.find((block) => block.slot === 'E')?.content).toContain(
      '人工修订生效草案',
    );

    seedApproval({
      approval_id: 'APPR-FALLBACK',
      reviewed_at: '2026-05-04T08:00:00.000Z',
      edited_payload_json: { editor_note: '仅修订说明' },
      ai_draft_payload: compliantDraft({ physical_inference: '回退 AI 草案' }),
    });
    expect(dataOf(issue()).script_blocks.find((block) => block.slot === 'E')?.content).toContain(
      '回退 AI 草案',
    );
  });

  it.each([
    ['AI 草案为 null', null],
    ['AI 草案缺三段式键', { physical_inference: '缺其余键' }],
    ['AI 草案演示清单为空', compliantDraft({ live_demo_checklist: [] })],
  ])('E0 生效草案缺失或不合法（%s）抛 WO_EVIDENCE_UNAVAILABLE，零副作用', (_name, draft) => {
    seedApproval({
      edited_payload_json: { editor_note: '不是草案' },
      ai_draft_payload: draft as M2DraftPayload,
    });
    expectKernelError(() => issue(), 'WO_EVIDENCE_UNAVAILABLE');
    expectNoSideEffects();
  });

  it('折扣红线先于证据解析：已批准但草案不合法且折率低于底线时返回 DISCOUNT_BELOW_70', () => {
    seedApproval({
      edited_payload_json: { editor_note: '不是草案' },
      ai_draft_payload: { physical_inference: '缺其余键' } as unknown as M2DraftPayload,
    });
    expectFailure(issue(makeInput({ prompt_discount: 0.69 })), 'DISCOUNT_BELOW_70', {
      product_id: 'PROD-SYN-M5-001',
      skc_id: 'SKC-SYN-M5-001-BLK',
      evidence_track: 'E0',
      prompt_discount: 0.69,
      discount_floor_applied: 0.7,
    });
  });

  it('底线无法判定的判定同样先于证据解析：E0 轨带货品倍率、草案不合法、折率 0.5 → WO_MARGIN_FLOOR_UNAVAILABLE', () => {
    const product = validProduct({ costMultiplier: 2.5 });
    seedApproval({
      edited_payload_json: { editor_note: '不是草案' },
      ai_draft_payload: { physical_inference: '缺其余键' } as unknown as M2DraftPayload,
    });
    expectKernelError(
      () => issue(inputForProduct(product, { prompt_discount: 0.5 })),
      'WO_MARGIN_FLOOR_UNAVAILABLE',
    );
    expectNoSideEffects();
  });

  it.each([
    ['未提供', undefined],
    ['空数组', []],
    ['仅空白词', ['  ']],
  ] as const)('E1 轨%s好评词抛 WO_E1_TERMS_REQUIRED，零副作用', (_name, terms) => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const base = inputForProduct(product);
    const input = terms === undefined ? base : { ...base, e1_positive_terms: terms };
    expectKernelError(() => issue(input), 'WO_E1_TERMS_REQUIRED');
    expectNoSideEffects();
  });

  it('B 槽位文本命中黑名单抛 WO_FABRICATION_BLOCKED，消息含明细且零写入', () => {
    seedApproval();
    const error = expectKernelError(
      () => issue(makeInput({ selected_benefit_text: '大牌同源供应链，合成权益' })),
      'WO_FABRICATION_BLOCKED',
      'E0_BRAND_ORIGIN',
    );
    expect(error.message).toContain('大牌');
    expectNoSideEffects();
  });

  it('E1 轨好评词进入送检载荷，命中黑名单抛 WO_FABRICATION_BLOCKED 且零写入', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const error = expectKernelError(
      () => issue(inputForProduct(product, { e1_positive_terms: ['大牌同源供应链'] })),
      'WO_FABRICATION_BLOCKED',
      'E0_BRAND_ORIGIN',
    );
    expect(error.message).toContain('e1_positive_terms[0]');
    expect(error.message).toContain('大牌');
    expectNoSideEffects();
  });

  it('E1 轨多个好评词全部送检：违禁词在第 2 项同样阻断，明细定位到 e1_positive_terms[1]', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const error = expectKernelError(
      () =>
        issue(
          inputForProduct(product, {
            e1_positive_terms: ['合成·轻暖不压身', '大牌同源供应链'],
          }),
        ),
      'WO_FABRICATION_BLOCKED',
      'E0_BRAND_ORIGIN',
    );
    expect(error.message).toContain('e1_positive_terms[1] / E0_BRAND_ORIGIN');
    expect(error.message).not.toContain('e1_positive_terms[0]');
    expect(error.message).toContain('大牌');
    expectNoSideEffects();
  });

  it('签发前送检的明细字段名按送检位置映射：B 文案记为 B，不沿用 M2 的草案字段名', () => {
    seedApproval();
    const error = expectKernelError(
      () => issue(makeInput({ selected_benefit_text: '大牌同源供应链，合成权益' })),
      'WO_FABRICATION_BLOCKED',
    );
    expect(error.message).toContain('B / E0_BRAND_ORIGIN / 大牌');
    expect(error.message).not.toContain('physical_inference');
    expect(error.message).not.toContain('P /');
    expect(error.message).not.toContain('continuation_proof');
    expectNoSideEffects();
  });

  it('E1 轨好评词下标达到两位数时明细定位仍准确：第 11 项命中记为 e1_positive_terms[10]', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const terms = Array.from({ length: 11 }, (_item, index) =>
      index === 10 ? '大牌同源供应链' : `合成·好评词${String(index + 1)}`,
    );
    const error = expectKernelError(
      () => issue(inputForProduct(product, { e1_positive_terms: terms })),
      'WO_FABRICATION_BLOCKED',
    );
    expect(error.message).toContain('e1_positive_terms[10] / E0_BRAND_ORIGIN');
    expect(error.message).not.toContain('live_demo_checklist[');
    expectNoSideEffects();
  });

  it('生效 E0 草案自身命中黑名单同样阻断，不因 approved 放行', () => {
    seedApproval({
      ai_draft_payload: compliantDraft({ physical_inference: '同一工厂生产，合成背书' }),
    });
    const error = expectKernelError(
      () => issue(),
      'WO_FABRICATION_BLOCKED',
      'E0_BRAND_ORIGIN',
    );
    expect(error.message).toContain('同一工厂');
    expect(error.message).toContain('physical_inference / E0_BRAND_ORIGIN');
    expectNoSideEffects();
  });
});

describe('M5 落盘、严格输入与不可变输出（§6.6 / AO-CORE-07）', () => {
  it('成功返回 7 键工单、15 键 Manifest、20 键记录并恰广播一次', () => {
    seedApproval();
    const order = dataOf(issue());
    expect(Object.keys(order)).toEqual(WORK_ORDER_KEYS);
    expect(Object.keys(order.manifest)).toEqual(MANIFEST_KEYS);
    expect(order.manifest.traceability.executed_at).toBe(NOW);
    expect(order.manifest.fabe_sequence_contract).toBe(
      'doa-channel-fabe-assembly-sequence#douyin_live@1.0.0',
    );
    const record = store.get<M5WorkOrderData>(WORK_ORDER_TABLE, order.work_order_code);
    expect(record).not.toBeNull();
    expect(Object.keys(record!.data)).toEqual(RECORD_KEYS);
    expect(record!.data).toMatchObject({
      work_order_code: order.work_order_code,
      product_id: 'PROD-SYN-M5-001',
      prompt_discount: 0.78,
      prompt_discount_floor: 0.7,
      parent_batch_id: null,
      issued_by: 'OP-SYN-M5',
      issued_at: NOW,
      manifest_json: order.manifest,
      script_body_json: order.script_blocks,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: WORK_ORDER_TABLE,
      recordId: order.work_order_code,
      action: 'insert',
    });
  });

  it('skc_id、parent_batch_id、issued_by 缺省均为 null；输出与嵌套结构冻结', () => {
    const product = validProduct({ skcId: null });
    seedApproval({ skc_id: null });
    let input = inputForProduct(product);
    input = withoutKey(input, 'skc_id');
    input = withoutKey(input, 'parent_batch_id');
    input = withoutKey(input, 'issued_by');
    const order = dataOf(issue(input));
    expect(order.manifest.skc_id).toBeNull();
    expect(order.parent_batch_id).toBeNull();
    expect(store.get<M5WorkOrderData>(WORK_ORDER_TABLE, order.work_order_code)?.data.issued_by).toBeNull();
    expect(Object.isFrozen(order)).toBe(true);
    expect(Object.isFrozen(order.manifest)).toBe(true);
    expect(Object.isFrozen(order.manifest.evidence_refs)).toBe(true);
    expect(Object.isFrozen(order.fabe_slot_order)).toBe(true);
    expect(Object.isFrozen(order.script_blocks)).toBe(true);
    expect(order.script_blocks.every((block) => Object.isFrozen(block))).toBe(true);
  });

  it.each([
    ['input=null', null],
    ['input=array', []],
    ['未知键', { ...makeInput(), extra: true }],
    ['product_id 空白', { ...makeInput(), product_id: ' ' }],
    ['product_id 与商品卡不一致', { ...makeInput(), product_id: 'PROD-OTHER' }],
    ['skc_id 与商品卡不一致', { ...makeInput(), skc_id: 'SKC-OTHER' }],
    ['target_entity_type 非法', { ...makeInput(), target_entity_type: 'warehouse' }],
    ['target_entity_id 空白', { ...makeInput(), target_entity_id: '' }],
    ['channel_code 非法', { ...makeInput(), channel_code: 'unknown' }],
    ['pls_code 空白', { ...makeInput(), pls_code: ' ' }],
    ['selected_benefit_id 空白', { ...makeInput(), selected_benefit_id: '' }],
    ['selected_benefit_text 空白', { ...makeInput(), selected_benefit_text: ' ' }],
    ['parent_batch_id 非字符串/null', { ...makeInput(), parent_batch_id: 1 }],
    ['issued_by 空白', { ...makeInput(), issued_by: ' ' }],
    ['e1_positive_terms 非数组', { ...makeInput(), e1_positive_terms: '轻暖' }],
    ['e1_positive_terms 含空白项', { ...makeInput(), e1_positive_terms: ['轻暖', ' '] }],
    ['E0 轨 e1_positive_terms 含非字符串', { ...makeInput(), e1_positive_terms: [1] }],
    ['selling_points 含空白字符串', inputForProduct(validProduct({ sellingPoints: ['  '] }))],
  ])('%s 抛 WO_INPUT_INVALID，零写入零广播', (_name, input) => {
    expectKernelError(() => issue(asInput(input)), 'WO_INPUT_INVALID');
    expectNoSideEffects();
  });

  it('猫京详情缺 pls_s2_friction 拒绝；其他渠道缺省合法且不覆写', () => {
    expectKernelError(
      () => issue(withoutKey(tmallInput(59), 'pls_s2_friction')),
      'WO_INPUT_INVALID',
      'pls_s2_friction',
    );
    expectNoSideEffects();
    seedApproval();
    const douyin = dataOf(issue(makeInput({ pls_s2_friction: 100 })));
    expect(douyin.high_friction_override_applied).toBe(false);
    expect(douyin.fabe_slot_order).toEqual(['B', 'E', 'F/A', 'P']);
  });

  it.each([-1, 101, Number.NaN, Number.POSITIVE_INFINITY, '60'])(
    'pls_s2_friction=%s 非法时拒绝',
    (friction) => {
      expectKernelError(() => issue(tmallInput(friction as number)), 'WO_INPUT_INVALID');
      expectNoSideEffects();
    },
  );

  it('prompt_discount=0.1 是合法入参边界，但在正常 0.7 底线下返回 DISCOUNT_BELOW_70', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    expectFailure(
      issue(inputForProduct(product, {
        prompt_discount: 0.1,
        e1_positive_terms: ['轻暖'],
      })),
      'DISCOUNT_BELOW_70',
      {
        product_id: product.product_id,
        skc_id: product.skc_id,
        evidence_track: 'E1',
        prompt_discount: 0.1,
        discount_floor_applied: 0.7,
      },
    );
  });

  it('prompt_discount=1 是合法入参边界，在正常 0.7 底线下放行', () => {
    const product = validProduct({ reviewCount: 30, positiveCount: 28 });
    const order = dataOf(
      issue(inputForProduct(product, {
        prompt_discount: 1,
        e1_positive_terms: ['轻暖'],
      })),
    );
    expect(order.manifest.prompt_discount_floor).toBe(0.7);
  });

  it.each([0, 0.09, 1.01, 0.781, Number.NaN, Number.POSITIVE_INFINITY, '0.78'])(
    'prompt_discount=%s 非法时抛 WO_INPUT_INVALID',
    (discount) => {
      expectKernelError(
        () => issue(makeInput({ prompt_discount: discount as number })),
        'WO_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );

  it('商品卡不合法抛 WO_PRODUCT_CARD_INVALID；卖点缺失或为空抛 WO_INPUT_INVALID', () => {
    expectKernelError(
      () => issue(inputForProduct(validProduct({ objectiveAttrs: {} }))),
      'WO_PRODUCT_CARD_INVALID',
    );
    expectNoSideEffects();
    expectKernelError(
      () => issue(inputForProduct(validProduct({ sellingPoints: [] }))),
      'WO_INPUT_INVALID',
      'selling_points',
    );
    expectNoSideEffects();
  });

  it('缺 deps.store 抛 WO_STORE_REQUIRED；非法 traceability 包装为 WO_INPUT_INVALID', () => {
    expectKernelError(() => issue(makeInput(), makeDeps(null)), 'WO_STORE_REQUIRED');
    expectNoSideEffects();
    const deps = { ...makeDeps(), traceability: { dda_contract_version: '1.0.0' } } as M5Deps;
    expectKernelError(() => issue(makeInput(), deps), 'WO_INPUT_INVALID', 'traceability');
    expectNoSideEffects();
  });
});

describe('M5 工单号与同步事务（AO-M5-04 / R30 / R38）', () => {
  it('空库从 CG-2605-00001 起号，同月 +1，换月重新从 00001 起号', () => {
    seedApproval();
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00001');
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00002');
    expect(dataOf(issue(makeInput(), makeDeps(store, NEXT_MONTH))).work_order_code).toBe(
      'CG-2606-00001',
    );
    expect(store.list(WORK_ORDER_TABLE).map((record) => record.id)).toEqual([
      'CG-2605-00001',
      'CG-2605-00002',
      'CG-2606-00001',
    ]);
  });

  it('工单号 YYMM 固定取 UTC：非 UTC 进程时区已跨月也不影响', () => {
    seedApproval();
    const previousTimezone = process.env.TZ;
    process.env.TZ = 'Asia/Shanghai';
    try {
      const order = dataOf(
        issue(makeInput(), makeDeps(store, '2026-05-31T17:00:00.000Z')),
      );
      expect(order.work_order_code).toBe('CG-2605-00001');
    } finally {
      if (previousTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTimezone;
      }
    }
  });

  it('关闭重开续号', () => {
    seedApproval();
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00001');
    store.close();
    store = openStore();
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00002');
  });

  it('两个 Store 实例交替签发零撞号，各自恰广播自己的写入', () => {
    seedApproval();
    const second = openStore();
    const secondEvents: RuntimeMutatedEvent[] = [];
    second.events.subscribe((event) => secondEvents.push(event));
    expect(dataOf(issue(makeInput(), makeDeps(store))).work_order_code).toBe('CG-2605-00001');
    expect(dataOf(issue(makeInput(), makeDeps(second))).work_order_code).toBe('CG-2605-00002');
    expect(dataOf(issue(makeInput(), makeDeps(store))).work_order_code).toBe('CG-2605-00003');
    expect(store.list(WORK_ORDER_TABLE).map((record) => record.id)).toEqual([
      'CG-2605-00001',
      'CG-2605-00002',
      'CG-2605-00003',
    ]);
    expect(events.map((event) => event.recordId)).toEqual(['CG-2605-00001', 'CG-2605-00003']);
    expect(secondEvents.map((event) => event.recordId)).toEqual(['CG-2605-00002']);
  });

  it('事务回滚不占号、不广播，随后签发仍得到 00001', () => {
    seedApproval();
    const rollbackError = new Error('合成回滚');
    const rollbackStore = facade(store, (target) => ({
      transaction: ((fn: (tx: RuntimeStore) => unknown): unknown =>
        target.transaction((tx) => {
          fn(tx);
          throw rollbackError;
        })) as RuntimeStore['transaction'],
    }));
    let thrown: unknown;
    try {
      issue(makeInput(), makeDeps(rollbackStore));
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(rollbackError);
    expectNoSideEffects();
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00001');
  });

  it('事务内交错的第二次签发被 RuntimeStore 拒绝，第一次成功且恰一条记录一次广播', () => {
    seedApproval();
    let nestedError: unknown;
    let triggered = false;
    const interleaved = facade(store, (target) => ({
      list: ((table: Parameters<RuntimeStore['list']>[0], filter?: Parameters<RuntimeStore['list']>[1]) => {
        const records = target.list(table, filter);
        if (table === WORK_ORDER_TABLE && !triggered) {
          triggered = true;
          try {
            issue(makeInput(), makeDeps(store));
          } catch (error) {
            nestedError = error;
          }
        }
        return records;
      }) as RuntimeStore['list'],
    }));
    const first = dataOf(issue(makeInput(), makeDeps(interleaved)));
    expect(first.work_order_code).toBe('CG-2605-00001');
    expect(triggered).toBe(true);
    expect(nestedError).toBeInstanceOf(RuntimeStoreError);
    expect((nestedError as RuntimeStoreError).code).toBe('AO_RUNTIME_TRANSACTION_ACTIVE');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it('预置 99998 时可签发 99999，再签发才抛 WO_SEQUENCE_EXHAUSTED', () => {
    seedApproval();
    const first = dataOf(issue());
    const firstRecord = store.get<M5WorkOrderData>(WORK_ORDER_TABLE, first.work_order_code)!;
    const nearMaxCode = 'CG-2605-99998';
    const nearMaxData: M5WorkOrderData = {
      ...firstRecord.data,
      work_order_code: nearMaxCode,
      manifest_json: { ...firstRecord.data.manifest_json, work_order_code: nearMaxCode },
    };
    store.insert<M5WorkOrderData>(
      WORK_ORDER_TABLE,
      { id: nearMaxCode, data: nearMaxData },
      { traceability: firstRecord.traceability, summary: '写入合成近最大序号种子' },
    );
    events.length = 0;
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-99999');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(3);
    expect(events).toHaveLength(1);

    events.length = 0;
    expectKernelError(() => issue(), 'WO_SEQUENCE_EXHAUSTED');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(3);
    expect(events).toEqual([]);
  });

  it('序号 99999 后抛 WO_SEQUENCE_EXHAUSTED，零新增零广播', () => {
    seedApproval();
    const first = dataOf(issue());
    const firstRecord = store.get<M5WorkOrderData>(WORK_ORDER_TABLE, first.work_order_code)!;
    const maxCode = 'CG-2605-99999';
    const maxData: M5WorkOrderData = {
      ...firstRecord.data,
      work_order_code: maxCode,
      manifest_json: { ...firstRecord.data.manifest_json, work_order_code: maxCode },
    };
    store.insert<M5WorkOrderData>(
      WORK_ORDER_TABLE,
      { id: maxCode, data: maxData },
      { traceability: firstRecord.traceability, summary: '写入合成最大序号种子' },
    );
    events.length = 0;
    expectKernelError(() => issue(), 'WO_SEQUENCE_EXHAUSTED');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(2);
    expect(events).toEqual([]);
  });

  it('撞号时原样抛出 AO_RUNTIME_RECORD_EXISTS，不写第二条不广播', () => {
    seedApproval();
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00001');
    events.length = 0;
    const collisionStore = facade(store, (target) => ({
      list: ((table: Parameters<RuntimeStore['list']>[0], filter?: Parameters<RuntimeStore['list']>[1]) => {
        const records = target.list(table, filter);
        return table === WORK_ORDER_TABLE ? [] : records;
      }) as RuntimeStore['list'],
    }));
    const error = runtimeErrorOf(() => issue(makeInput(), makeDeps(collisionStore)));
    expect(error.code).toBe('AO_RUNTIME_RECORD_EXISTS');
    expect(error.message).toContain('CG-2605-00001');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(1);
    expect(events).toEqual([]);
  });

  it('只统计同月且后缀恰为 5 位数字的记录', () => {
    seedApproval();
    const first = dataOf(issue());
    const firstRecord = store.get<M5WorkOrderData>(WORK_ORDER_TABLE, first.work_order_code)!;
    for (const code of ['CG-2605-00007', 'CG-2605-100000', 'CG-2605-12', 'CG-2605-ABCDE', 'CG-2604-99999']) {
      const data: M5WorkOrderData = {
        ...firstRecord.data,
        work_order_code: code,
        manifest_json: { ...firstRecord.data.manifest_json, work_order_code: code },
      };
      store.insert<M5WorkOrderData>(
        WORK_ORDER_TABLE,
        { id: code, data },
        { traceability: firstRecord.traceability, summary: '写入合成短码边界种子' },
      );
    }
    events.length = 0;
    expect(dataOf(issue()).work_order_code).toBe('CG-2605-00008');
  });
});

describe('M5 MOCK-05 黄金样例（AO-M5-06）', () => {
  function goldenProduct(): M2ProductCard {
    const source = MOCK_02.data.products[0]!;
    const fixtureProduct = MOCK_05.data.product;
    return {
      ...source,
      objective_attrs: Object.fromEntries(
        fixtureProduct.F.map((value, index) => [`F${String(index + 1)}`, value]),
      ),
      selling_points: [...fixtureProduct.A],
      review_stats: { ...source.review_stats },
      ops_snapshot: { ...source.ops_snapshot },
    };
  }

  function seedGoldenApprovals(): void {
    for (const fixtureApproval of MOCK_02.data.e0_approvals) {
      if (store.get(APPROVAL_TABLE, fixtureApproval.approval_id) !== null) continue;
      const data: M2ApprovalData = {
        approval_id: fixtureApproval.approval_id,
        product_id: fixtureApproval.product_id,
        skc_id: fixtureApproval.skc_id,
        input_f_snapshot_hash: fixtureApproval.input_f_snapshot_hash,
        ai_draft_payload: fixtureApproval.ai_draft_payload,
        approval_status: fixtureApproval.approval_status,
        edited_payload_json: fixtureApproval.edited_payload_json,
        reviewed_by: fixtureApproval.reviewed_by,
        reviewed_at: fixtureApproval.reviewed_at,
        review_note: null,
        last_action: fixtureApproval.approval_status === 'approved' ? 'edit_approve' : 'save_draft',
        fabrication_check_passed: true,
        fabrication_violations: [],
        badge_stage: 'V1_E0_ONLY',
        drafted_at: '2026-12-07T08:00:00.000Z',
      };
      seedApproval(data);
    }
  }

  function goldenInput(audienceIndex: 0 | 1): M5Input {
    const product = goldenProduct();
    const audience = MOCK_05.data.audiences[audienceIndex]!;
    const expected = MOCK_05.expected.work_orders[audienceIndex]!;
    return inputForProduct(product, {
      target_entity_type: audienceIndex === 0 ? 'channel_account' : 'shop',
      target_entity_id: audienceIndex === 0 ? 'ACC-SYN-DY-003' : 'SHOP-SYN-TMALL-001',
      channel_code: expected.channel_code,
      pls_code: audience.pls_code,
      pls_s2_friction: audience.pls_s2_friction,
      selected_benefit_id: audience.selected_benefit_id,
      selected_benefit_text: audience.selected_benefit_text,
      prompt_discount: MOCK_05.data.prompt_discount,
      parent_batch_id: expected.parent_batch_id,
    });
  }

  it('两张工单共享 parent_batch_id，短码、渠道、证据轨与高摩擦覆写逐项复现', () => {
    seedGoldenApprovals();
    const first = dataOf(issue(goldenInput(0)));
    const second = dataOf(issue(goldenInput(1)));
    expect(first).toMatchObject({
      work_order_code: 'CG-2605-00001',
      evidence_track: 'E0',
      fabe_slot_order: ['B', 'E', 'F/A', 'P'],
      high_friction_override_applied: false,
      parent_batch_id: 'BATCH-SYN-2605-0001',
    });
    expect(second).toMatchObject({
      work_order_code: 'CG-2605-00002',
      evidence_track: 'E0',
      fabe_slot_order: ['E', 'F', 'A', 'B'],
      high_friction_override_applied: true,
      parent_batch_id: first.parent_batch_id,
    });
    expect(first.manifest.evidence_refs).toEqual(['APPR-SYN-E0-26Q4-001']);
    expect(second.manifest.channel_code).toBe('tmall_jd_pdp');
  });

  it('首张 Manifest 全部同名业务字段与 manifest_sample 相等，溯源按注入时钟', () => {
    seedGoldenApprovals();
    const first = dataOf(issue(goldenInput(0)));
    const sample = MOCK_05.data.manifest_sample;
    const { traceability: sampleTraceability, ...sampleBusiness } = sample;
    const { traceability: actualTraceability, ...actualBusiness } = first.manifest;
    expect(actualBusiness).toMatchObject(sampleBusiness);
    for (const key of TRACEABILITY_MANDATORY_KEYS) {
      expect(actualTraceability[key]).toBe(sampleTraceability[key]);
    }
    expect(actualTraceability.executed_at).toBe(NOW);
    expect(actualTraceability.executed_at).not.toBe(sampleTraceability.executed_at);
    expect(first.script_blocks.find((block) => block.slot === 'F/A')?.content).toBe(
      `${MOCK_05.data.product.F.join('\n')}\n\n${MOCK_05.data.product.A.join('\n')}`,
    );
  });

  it('夹具两条负向用例分别复现 E0_NOT_APPROVED 与 DISCOUNT_BELOW_70', () => {
    const [notApproved, belowFloor] = MOCK_05.expected.negative_cases;
    expect(notApproved?.error_code).toBe('E0_NOT_APPROVED');
    expect(belowFloor?.error_code).toBe('DISCOUNT_BELOW_70');

    const aiDraftOnly = MOCK_02.data.e0_approvals[0]!;
    seedApproval({
      approval_id: aiDraftOnly.approval_id,
      product_id: aiDraftOnly.product_id,
      skc_id: aiDraftOnly.skc_id,
      input_f_snapshot_hash: aiDraftOnly.input_f_snapshot_hash,
      ai_draft_payload: aiDraftOnly.ai_draft_payload,
      approval_status: 'ai_draft',
      edited_payload_json: null,
      reviewed_by: null,
      reviewed_at: null,
      last_action: 'save_draft',
    });
    const notApprovedResult = issue(goldenInput(0));
    expect(notApprovedResult.ok).toBe(false);
    if (!notApprovedResult.ok) {
      expect(notApprovedResult.error.code).toBe(notApproved?.error_code);
    }
    expectNoSideEffects();

    seedGoldenApprovals();
    const blocked = issue(goldenInput(0));
    expect(blocked.ok).toBe(true);
    const below = issue({
      ...goldenInput(0),
      prompt_discount: Number(belowFloor?.prompt_discount),
    });
    expect(below.ok).toBe(false);
    if (!below.ok) expect(below.error.code).toBe('DISCOUNT_BELOW_70');
    expect(store.list(WORK_ORDER_TABLE)).toHaveLength(1);
  });
});
