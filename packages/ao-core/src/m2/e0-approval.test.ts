import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_02 } from '../fixtures/mock-02.js';
import type { RuntimeEventBus, RuntimeMutatedEvent } from '../runtime/event-bus.js';
import type { RuntimeTableName } from '../runtime/ledgers.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type {
  RuntimeRecordFilter,
  RuntimeRecordInput,
  RuntimeStore,
  RuntimeWriteContext,
  StoredRecord,
} from '../runtime/store.js';
import { createTraceability, TRACEABILITY_KEYS } from '../traceability.js';
import {
  draftAndApproveE0,
  getE0Approval,
  M2KernelError,
} from './index.js';
import type {
  M2ApprovalData,
  M2ApprovalResult,
  M2Deps,
  M2DraftPayload,
  M2Input,
  M2KernelErrorCode,
  M2ProductCard,
} from './index.js';

const INITIAL_TIME = '2026-12-09T02:00:00.000Z';
const REVIEW_TIME = '2026-12-09T03:00:00.000Z';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-M2-001',
  doa_contract_version: '1.0.0',
} as const;
const APPROVAL_DATA_KEYS = [
  'approval_id',
  'product_id',
  'skc_id',
  'input_f_snapshot_hash',
  'ai_draft_payload',
  'approval_status',
  'edited_payload_json',
  'reviewed_by',
  'reviewed_at',
  'review_note',
  'last_action',
  'fabrication_check_passed',
  'fabrication_violations',
  'badge_stage',
  'drafted_at',
] as const;

function validProduct(): M2ProductCard {
  return {
    product_id: 'PROD-SYN-M2-APPROVAL',
    skc_id: 'SKC-SYN-M2-APPROVAL',
    lifecycle_stage: 'pre_launch',
    tag_price: 599,
    product_season: '26Q4',
    batch_code: 'BATCH-SYN-M2-APPROVAL',
    is_continuation: true,
    pattern_code: 'PTN-SYN-M2-APPROVAL',
    objective_attrs: { fabric: '合成·高密面料', fill: '合成·90%白鸭绒' },
    review_stats: { days_since_launch: 0, valid_review_count: 12, valid_positive_count: 10 },
    ops_snapshot: {
      size_completeness_rate: 0.8,
      gross_margin_rate: 0.5,
      sell_through_rate: null,
      avg_discount: 0.9,
      cost_multiplier: null,
    },
  };
}

function compliantDraft(): M2DraftPayload {
  return {
    physical_inference: '依据合成客观属性推断轻暖通勤场景，不引用检测结论。',
    continuation_proof: '延续款历史评价中的轻量反馈可作为穿着自证。',
    live_demo_checklist: ['主播现场称重并演示叠穿'],
  };
}

function violatingDraft(): M2DraftPayload {
  return { ...compliantDraft(), physical_inference: '大牌同源供应链，静水压10000mm。' };
}

function resultOf(envelope: AoEnvelope<M2ApprovalResult>): M2ApprovalResult {
  if (!envelope.ok) throw new Error('M2 只应返回成功信封');
  return envelope.data;
}

function kernelErrorOf(fn: () => unknown): M2KernelError {
  try {
    fn();
  } catch (error) {
    if (error instanceof M2KernelError) return error;
    throw error;
  }
  throw new Error('期望抛出 M2KernelError');
}

function expectKernelError(
  fn: () => unknown,
  code: M2KernelErrorCode,
  messagePart?: string,
): M2KernelError {
  const error = kernelErrorOf(fn);
  expect(error.code).toBe(code);
  if (messagePart !== undefined) expect(error.message).toContain(messagePart);
  return error;
}

let root: string;
let store: RuntimeStore;
let runtimeNow = INITIAL_TIME;
let actionNow = INITIAL_TIME;
let approvalSequence = 0;
let events: RuntimeMutatedEvent[];

function openStore(dbPath = join(root, 'runtime', 'runtime.db')): RuntimeStore {
  return openRuntimeStore({
    dbPath,
    extraRepoRoots: [],
    now: () => new Date(runtimeNow),
  });
}

function makeDeps(target: RuntimeStore = store, approvalId?: string): M2Deps {
  return {
    traceability: TRACEABILITY_INPUT,
    store: target,
    now: () => new Date(actionNow),
    nextApprovalId: () =>
      approvalId ?? `APPR-SYN-M2-${String(++approvalSequence).padStart(3, '0')}`,
  };
}

class RecordingStore implements RuntimeStore {
  constructor(
    private readonly target: RuntimeStore,
    private readonly calls: string[],
    private readonly prefix: 'public' | 'tx' = 'public',
  ) {}

  get dbPath(): string {
    return this.target.dbPath;
  }

  get events(): RuntimeEventBus {
    return this.target.events;
  }

  insert<T = Record<string, unknown>>(
    table: RuntimeTableName,
    record: RuntimeRecordInput<T>,
    context: RuntimeWriteContext,
  ): StoredRecord<T> {
    this.calls.push(`${this.prefix}.insert`);
    return this.target.insert(table, record, context);
  }

  get<T = Record<string, unknown>>(table: RuntimeTableName, id: string): StoredRecord<T> | null {
    this.calls.push(`${this.prefix}.get`);
    return this.target.get<T>(table, id);
  }

  list<T = Record<string, unknown>>(
    table: RuntimeTableName,
    filter?: RuntimeRecordFilter<T>,
  ): StoredRecord<T>[] {
    this.calls.push(`${this.prefix}.list`);
    return filter === undefined ? this.target.list<T>(table) : this.target.list<T>(table, filter);
  }

  update<T = Record<string, unknown>>(
    table: RuntimeTableName,
    id: string,
    next: { readonly data: T },
    context: RuntimeWriteContext,
  ): StoredRecord<T> {
    this.calls.push(`${this.prefix}.update`);
    return this.target.update(table, id, next, context);
  }

  delete(table: RuntimeTableName, id: string, context: RuntimeWriteContext): boolean {
    this.calls.push(`${this.prefix}.delete`);
    return this.target.delete(table, id, context);
  }

  transaction<T>(fn: (tx: RuntimeStore) => T extends PromiseLike<unknown> ? never : T): T {
    this.calls.push('transaction:start');
    const outcome = this.target.transaction((tx) => {
      this.calls.push('tx:callback:start');
      const result = fn(new RecordingStore(tx, this.calls, 'tx'));
      this.calls.push('tx:callback:return');
      return result;
    });
    this.calls.push('transaction:return');
    return outcome;
  }

  close(): void {
    this.calls.push(`${this.prefix}.close`);
    this.target.close();
  }
}

function saveDraft(
  product: M2ProductCard = validProduct(),
  draftPayload: M2DraftPayload = compliantDraft(),
  approvalId?: string,
): M2ApprovalResult {
  return resultOf(
    draftAndApproveE0(
      { action: 'save_draft', product, draft_payload: draftPayload },
      makeDeps(store, approvalId),
    ),
  );
}

function recordOf(approvalId: string, target: RuntimeStore = store) {
  const record = getE0Approval(target, approvalId);
  if (record === null) throw new Error(`审批记录 ${approvalId} 不存在`);
  return record;
}

function approveInput(approvalId: string): M2Input {
  return {
    action: 'approve',
    product: validProduct(),
    approval_id: approvalId,
    reviewer_id: 'REVIEWER-SYN-01',
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m2-kernel-'));
  runtimeNow = INITIAL_TIME;
  actionNow = INITIAL_TIME;
  approvalSequence = 0;
  store = openStore();
  events = [];
  store.events.subscribe((event) => events.push(event));
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M2 审批落盘与广播（AO-M2-03）', () => {
  it('save_draft 落盘 ai_draft，15 个键齐全且恰好广播一条 insert', () => {
    const result = saveDraft(validProduct(), compliantDraft(), 'APPR-SYN-SAVE-01');
    const record = recordOf(result.approval_id);
    expect(result).toEqual({
      approval_id: 'APPR-SYN-SAVE-01',
      product_id: validProduct().product_id,
      skc_id: validProduct().skc_id,
      approval_status: 'ai_draft',
      last_action: 'save_draft',
      badge_stage: 'V1_E0_ONLY',
      evidence_track: 'E0',
      fabrication_check_passed: true,
      fabrication_violations: [],
    });
    expect(Object.keys(record.data)).toEqual(APPROVAL_DATA_KEYS);
    expect(record.data).toMatchObject({
      approval_id: record.id,
      approval_status: 'ai_draft',
      edited_payload_json: null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      last_action: 'save_draft',
      drafted_at: INITIAL_TIME,
    });
    expect(record.data.input_f_snapshot_hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: 'ao_e0_ai_draft_approval',
      recordId: result.approval_id,
      action: 'insert',
    });
    expect(events[0]?.summary).toMatch(/[\u3400-\u9fff]/);
  });

  it('违禁草案 save_draft 仍落盘并保留违禁明细', () => {
    const result = saveDraft(validProduct(), violatingDraft());
    const record = recordOf(result.approval_id);
    expect(result.approval_status).toBe('ai_draft');
    expect(result.fabrication_check_passed).toBe(false);
    expect(result.fabrication_violations.length).toBeGreaterThan(0);
    expect(record.data.fabrication_check_passed).toBe(false);
    expect(record.data.fabrication_violations).toEqual(result.fabrication_violations);
    expect(events).toHaveLength(1);
  });

  it('approve 正向写入审批人与时间，库中仍一条记录并恰好广播一条 update', () => {
    const draft = saveDraft();
    runtimeNow = REVIEW_TIME;
    actionNow = REVIEW_TIME;
    const envelope = draftAndApproveE0(approveInput(draft.approval_id), makeDeps());
    const result = resultOf(envelope);
    const record = recordOf(draft.approval_id);
    expect(result).toMatchObject({ approval_status: 'approved', last_action: 'approve' });
    expect(record.data).toMatchObject({
      approval_status: 'approved',
      last_action: 'approve',
      edited_payload_json: null,
      reviewed_by: 'REVIEWER-SYN-01',
      reviewed_at: REVIEW_TIME,
      review_note: null,
    });
    expect(store.list('ao_e0_ai_draft_approval')).toHaveLength(1);
    expect(record.updated_at > record.created_at).toBe(true);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ action: 'update', recordId: draft.approval_id });
    expect(getE0Approval(store, draft.approval_id)?.data.approval_status).toBe('approved');
  });

  it.each([
    { action: 'approve', status: 'approved' },
    { action: 'reject', status: 'rejected' },
  ] as const)('R1-B：$action 恰好事务一次，读写走事务视图且回调返回后才广播', ({ action, status }) => {
    const draft = saveDraft();
    const calls: string[] = [];
    const recordingStore = new RecordingStore(store, calls);
    store.events.subscribe((event) => calls.push(`event:${event.action}`));

    const result = resultOf(
      draftAndApproveE0(
        { ...approveInput(draft.approval_id), action } as M2Input,
        makeDeps(recordingStore),
      ),
    );

    expect(result.approval_status).toBe(status);
    expect(calls.filter((call) => call === 'transaction:start')).toHaveLength(1);
    expect(calls).toEqual([
      'transaction:start',
      'tx:callback:start',
      'tx.get',
      'tx.update',
      'tx:callback:return',
      'event:update',
      'transaction:return',
    ]);
  });

  it('违禁 AI 草案经合规修订稿可 edit_approve，原草案审计结果不被改写', () => {
    const draft = saveDraft(validProduct(), violatingDraft());
    const before = recordOf(draft.approval_id).data;
    const editedPayload = compliantDraft();
    actionNow = REVIEW_TIME;
    const result = resultOf(
      draftAndApproveE0(
        { ...approveInput(draft.approval_id), edited_payload: editedPayload } as M2Input,
        makeDeps(),
      ),
    );
    const after = recordOf(draft.approval_id).data;
    expect(result).toMatchObject({
      approval_status: 'approved',
      last_action: 'edit_approve',
      fabrication_check_passed: true,
      fabrication_violations: [],
    });
    expect(after.edited_payload_json).toEqual(editedPayload);
    expect(after.fabrication_check_passed).toBe(before.fabrication_check_passed);
    expect(after.fabrication_violations).toEqual(before.fabrication_violations);
    expect(after.fabrication_check_passed).toBe(false);
  });

  it.each(['approve', 'reject'] as const)('%s 缺 reviewer_id 时状态不变且零新增事件', (action) => {
    const draft = saveDraft();
    const input = {
      action,
      product: validProduct(),
      approval_id: draft.approval_id,
    } as unknown as M2Input;
    expectKernelError(
      () => draftAndApproveE0(input, makeDeps()),
      'E0_REVIEWER_REQUIRED',
      'reviewer_id',
    );
    expect(recordOf(draft.approval_id).data.approval_status).toBe('ai_draft');
    expect(events).toHaveLength(1);
  });

  it('approval_id 不存在时报错且零写入零广播', () => {
    expectKernelError(
      () => draftAndApproveE0(approveInput('APPR-SYN-NOT-FOUND'), makeDeps()),
      'E0_APPROVAL_NOT_FOUND',
      'APPR-SYN-NOT-FOUND',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
    expect(events).toEqual([]);
  });

  it.each([
    { first: 'approve', second: 'approve' },
    { first: 'approve', second: 'reject' },
    { first: 'reject', second: 'approve' },
    { first: 'reject', second: 'reject' },
  ] as const)('$first 终态后不能再 $second', ({ first, second }) => {
    const draft = saveDraft();
    const firstInput = {
      action: first,
      product: validProduct(),
      approval_id: draft.approval_id,
      reviewer_id: 'REVIEWER-SYN-01',
    } as M2Input;
    resultOf(draftAndApproveE0(firstInput, makeDeps()));
    const secondInput = { ...firstInput, action: second } as M2Input;
    expectKernelError(
      () => draftAndApproveE0(secondInput, makeDeps()),
      'E0_APPROVAL_STATE_INVALID',
    );
    expect(recordOf(draft.approval_id).data.approval_status).toBe(
      first === 'approve' ? 'approved' : 'rejected',
    );
    expect(events).toHaveLength(2);
  });

  it.each([
    { action: 'approve', name: 'product_id 不同', patch: { product_id: 'PROD-SYN-OTHER' } },
    { action: 'approve', name: 'skc_id 不同', patch: { skc_id: 'SKC-SYN-OTHER' } },
    { action: 'reject', name: 'product_id 不同', patch: { product_id: 'PROD-SYN-OTHER' } },
    { action: 'reject', name: 'skc_id 不同', patch: { skc_id: 'SKC-SYN-OTHER' } },
  ] as const)('R2-E：$action 时 $name 仍受商品一致守卫', ({ action, patch }) => {
    const draft = saveDraft();
    expectKernelError(
      () =>
        draftAndApproveE0(
          {
            ...approveInput(draft.approval_id),
            action,
            product: { ...validProduct(), ...patch },
          } as M2Input,
          makeDeps(),
        ),
      'E0_PRODUCT_MISMATCH',
    );
    expect(recordOf(draft.approval_id).data.approval_status).toBe('ai_draft');
    expect(events).toHaveLength(1);
  });

  it.each(['approve', 'reject'] as const)(
    'R3-D：记录带 skc_id 而 %s 入参缺省时商品不一致，状态不变且零新增事件',
    (action) => {
      const draft = saveDraft();
      const before = recordOf(draft.approval_id).data;
      const withoutSkc = Object.fromEntries(
        Object.entries(validProduct()).filter(([key]) => key !== 'skc_id'),
      ) as M2ProductCard;

      expectKernelError(
        () =>
          draftAndApproveE0(
            {
              ...approveInput(draft.approval_id),
              action,
              product: withoutSkc,
            } as M2Input,
            makeDeps(),
          ),
        'E0_PRODUCT_MISMATCH',
        'skc_id',
      );
      expect(recordOf(draft.approval_id).data).toEqual(before);
      expect(recordOf(draft.approval_id).data.approval_status).toBe('ai_draft');
      expect(events).toHaveLength(1);
    },
  );

  it('reject 正向写入审核人与备注，之后 approve 被终态门禁拒绝', () => {
    const draft = saveDraft();
    actionNow = REVIEW_TIME;
    const result = resultOf(
      draftAndApproveE0(
        {
          action: 'reject',
          product: validProduct(),
          approval_id: draft.approval_id,
          reviewer_id: 'REVIEWER-SYN-02',
          review_note: '合成·背书依据不足',
        },
        makeDeps(),
      ),
    );
    expect(result).toMatchObject({ approval_status: 'rejected', last_action: 'reject' });
    expect(recordOf(draft.approval_id).data).toMatchObject({
      reviewed_by: 'REVIEWER-SYN-02',
      reviewed_at: REVIEW_TIME,
      review_note: '合成·背书依据不足',
    });
    expectKernelError(
      () => draftAndApproveE0(approveInput(draft.approval_id), makeDeps()),
      'E0_APPROVAL_STATE_INVALID',
    );
  });
});

describe('M2 只读快照与生效草案保护（AO-M2-04）', () => {
  it.each([
    { name: 'tag_price 变化', patch: { tag_price: 699 } },
    { name: 'objective_attrs 变化', patch: { objective_attrs: { fabric: '合成·另一种面料' } } },
    { name: 'pattern_code 变化', patch: { pattern_code: 'PTN-SYN-CHANGED' } },
  ])('$name 后 approve 抛 E0_INPUT_F_CHANGED', ({ patch }) => {
    const draft = saveDraft();
    expectKernelError(
      () =>
        draftAndApproveE0(
          { ...approveInput(draft.approval_id), product: { ...validProduct(), ...patch } } as M2Input,
          makeDeps(),
        ),
      'E0_INPUT_F_CHANGED',
    );
    expect(recordOf(draft.approval_id).data.approval_status).toBe('ai_draft');
    expect(events).toHaveLength(1);
  });

  it('只读卡变化后 reject 仍成功且不校验原草案违禁内容', () => {
    const draft = saveDraft(validProduct(), violatingDraft());
    const result = resultOf(
      draftAndApproveE0(
        {
          action: 'reject',
          product: { ...validProduct(), tag_price: 699 },
          approval_id: draft.approval_id,
          reviewer_id: 'REVIEWER-SYN-01',
        },
        makeDeps(),
      ),
    );
    expect(result.approval_status).toBe('rejected');
    expect(recordOf(draft.approval_id).data.approval_status).toBe('rejected');
  });

  it('R1-E：延续款缺版单号时 reject 成功并保留校验阶段，approve 仍拒绝', () => {
    const readyProduct: M2ProductCard = {
      ...validProduct(),
      review_stats: { ...validProduct().review_stats, valid_review_count: 35 },
    };
    const rejectedDraft = saveDraft(readyProduct);
    const approvedDraft = saveDraft(readyProduct);
    const invalidProduct = { ...readyProduct, pattern_code: null };

    const result = resultOf(
      draftAndApproveE0(
        {
          action: 'reject',
          product: invalidProduct,
          approval_id: rejectedDraft.approval_id,
          reviewer_id: 'REVIEWER-SYN-INVALID-CARD',
        },
        makeDeps(),
      ),
    );

    expect(result).toMatchObject({
      approval_status: 'rejected',
      last_action: 'reject',
      badge_stage: 'V2_E1_READY',
      evidence_track: 'E1',
    });
    expect(recordOf(rejectedDraft.approval_id).data).toMatchObject({
      approval_status: 'rejected',
      badge_stage: 'V2_E1_READY',
    });
    expectKernelError(
      () =>
        draftAndApproveE0(
          { ...approveInput(approvedDraft.approval_id), product: invalidProduct } as M2Input,
          makeDeps(),
        ),
      'E0_PRODUCT_CARD_INVALID',
      'pattern_code',
    );
    expect(recordOf(approvedDraft.approval_id).data.approval_status).toBe('ai_draft');
    expect(events).toHaveLength(3);
  });

  it.each([
    { name: '违禁原草案直接批准', original: violatingDraft(), edited: null },
    { name: '修订稿本身违禁', original: compliantDraft(), edited: violatingDraft() },
  ])('$name 时拒绝且状态不变零新增事件', ({ original, edited }) => {
    const draft = saveDraft(validProduct(), original);
    const input = {
      ...approveInput(draft.approval_id),
      ...(edited === null ? {} : { edited_payload: edited }),
    } as M2Input;
    const error = expectKernelError(
      () => draftAndApproveE0(input, makeDeps()),
      'E0_FABRICATION_BLOCKED',
      'E0_',
    );
    expect(error.message).toContain('physical_inference');
    expect(recordOf(draft.approval_id).data.approval_status).toBe('ai_draft');
    expect(events).toHaveLength(1);
  });

  it('规范哈希不受对象键顺序影响，skc_id 缺省与 null 等价', () => {
    const product = validProduct();
    const reordered = {
      ...Object.fromEntries(Object.entries(product).reverse()),
      objective_attrs: { fill: '合成·90%白鸭绒', fabric: '合成·高密面料' },
    } as unknown as M2ProductCard;
    const withoutSkc = Object.fromEntries(
      Object.entries(product).filter(([key]) => key !== 'skc_id'),
    ) as M2ProductCard;
    const nullSkc = { ...product, skc_id: null };
    const first = saveDraft(product, compliantDraft(), 'APPR-SYN-HASH-A');
    const second = saveDraft(reordered, compliantDraft(), 'APPR-SYN-HASH-B');
    const third = saveDraft(withoutSkc, compliantDraft(), 'APPR-SYN-HASH-C');
    const fourth = saveDraft(nullSkc, compliantDraft(), 'APPR-SYN-HASH-D');
    expect(recordOf(second.approval_id).data.input_f_snapshot_hash).toBe(
      recordOf(first.approval_id).data.input_f_snapshot_hash,
    );
    expect(recordOf(fourth.approval_id).data.input_f_snapshot_hash).toBe(
      recordOf(third.approval_id).data.input_f_snapshot_hash,
    );
  });

  it.each([
    { name: 'product_id', patch: { product_id: 'PROD-SYN-HASH-CHANGED' } },
    { name: 'skc_id', patch: { skc_id: 'SKC-SYN-HASH-CHANGED' } },
    { name: 'tag_price', patch: { tag_price: 601 } },
    { name: 'product_season', patch: { product_season: '27Q1' } },
    { name: 'batch_code', patch: { batch_code: 'BATCH-SYN-HASH-CHANGED' } },
    { name: 'is_continuation', patch: { is_continuation: false } },
    { name: 'pattern_code', patch: { pattern_code: 'PTN-SYN-HASH-CHANGED' } },
    { name: 'objective_attrs', patch: { objective_attrs: { fabric: '合成· changed' } } },
  ])('只读字段 $name 变化会改变规范哈希', ({ patch }) => {
    const first = saveDraft();
    const second = saveDraft({ ...validProduct(), ...patch });
    expect(recordOf(second.approval_id).data.input_f_snapshot_hash).not.toBe(
      recordOf(first.approval_id).data.input_f_snapshot_hash,
    );
  });
});

describe('M2 输入与依赖校验', () => {
  it.each([
    { name: 'save_draft 带 approval_id', input: { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft(), approval_id: 'X' } },
    { name: 'save_draft 带 reviewer_id', input: { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft(), reviewer_id: 'R' } },
    { name: 'save_draft 带 edited_payload', input: { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft(), edited_payload: compliantDraft() } },
    { name: 'save_draft 带 review_note', input: { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft(), review_note: '备注' } },
    { name: 'approve 带 draft_payload', input: { action: 'approve', product: validProduct(), approval_id: 'X', reviewer_id: 'R', draft_payload: compliantDraft() } },
    { name: 'reject 带 draft_payload', input: { action: 'reject', product: validProduct(), approval_id: 'X', reviewer_id: 'R', draft_payload: compliantDraft() } },
    { name: 'reject 带 edited_payload', input: { action: 'reject', product: validProduct(), approval_id: 'X', reviewer_id: 'R', edited_payload: compliantDraft() } },
    { name: 'action 非法', input: { action: 'publish', product: validProduct() } },
    { name: 'approval_id 空白', input: { action: 'approve', product: validProduct(), approval_id: ' ', reviewer_id: 'R' } },
    { name: 'review_note 为空白字符串', input: { action: 'approve', product: validProduct(), approval_id: 'X', reviewer_id: 'R', review_note: ' ' } },
    { name: 'product 缺失', input: { action: 'save_draft', draft_payload: compliantDraft() } },
    { name: 'draft_payload 缺失', input: { action: 'save_draft', product: validProduct() } },
  ])('$name 时抛 E0_INPUT_INVALID', ({ input }) => {
    expectKernelError(
      () => draftAndApproveE0(input as M2Input, makeDeps()),
      'E0_INPUT_INVALID',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
    expect(events).toEqual([]);
  });

  it.each(
    (['save_draft', 'approve', 'reject'] as const).flatMap((action) =>
      [
        { name: 'null', product: null },
        { name: '数字', product: 42 },
        { name: '字符串', product: 'PROD-SYN-M2-APPROVAL' },
        { name: '数组', product: [] },
      ].map((testCase) => ({ ...testCase, action })),
    ),
  )('R2-D：$action 的 product 为 $name 时抛 E0_INPUT_INVALID 且零副作用', ({ action, product }) => {
    const input = (
      action === 'save_draft'
        ? { action, product, draft_payload: compliantDraft() }
        : {
            action,
            product,
            approval_id: 'APPR-SYN-INVALID-PRODUCT',
            reviewer_id: 'REVIEWER-SYN-INVALID-PRODUCT',
          }
    ) as unknown as M2Input;

    const error = expectKernelError(
      () => draftAndApproveE0(input, makeDeps()),
      'E0_INPUT_INVALID',
      'input.product',
    );
    expect(error.message).toContain('普通对象');
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
    expect(events).toEqual([]);
  });

  it('R4-C：null 原型商品卡在 save_draft 下被接受并落盘', () => {
    const product = Object.assign(Object.create(null) as object, validProduct()) as M2ProductCard;
    const result = saveDraft(product, compliantDraft(), 'APPR-SYN-NULL-PROTOTYPE');

    expect(result).toMatchObject({
      approval_id: 'APPR-SYN-NULL-PROTOTYPE',
      product_id: product.product_id,
      approval_status: 'ai_draft',
      last_action: 'save_draft',
    });
    expect(recordOf(result.approval_id).data).toMatchObject({
      approval_id: result.approval_id,
      product_id: product.product_id,
      approval_status: 'ai_draft',
      last_action: 'save_draft',
    });
    expect(store.list('ao_e0_ai_draft_approval')).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'insert', recordId: result.approval_id });
  });

  it('R4-C：类实例商品卡即使字段相同也抛 E0_INPUT_INVALID 且零写入零广播', () => {
    const product = Object.assign(new class {}, validProduct());

    expectKernelError(
      () => saveDraft(product),
      'E0_INPUT_INVALID',
      'input.product 必须是普通对象',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
    expect(events).toEqual([]);
  });

  it('save_draft 商品卡无效时抛 E0_PRODUCT_CARD_INVALID 且零写入', () => {
    expectKernelError(
      () => saveDraft({ ...validProduct(), tag_price: 0 }),
      'E0_PRODUCT_CARD_INVALID',
      'tag_price',
    );
    expect(events).toEqual([]);
  });

  it('approve 商品卡无效时先于记录读取抛 E0_PRODUCT_CARD_INVALID', () => {
    expectKernelError(
      () =>
        draftAndApproveE0(
          { ...approveInput('APPR-SYN-MISSING'), product: { ...validProduct(), tag_price: 0 } } as M2Input,
          makeDeps(),
        ),
      'E0_PRODUCT_CARD_INVALID',
      'tag_price',
    );
    expect(events).toEqual([]);
  });

  it('草案结构不合法时抛 E0_PAYLOAD_INVALID', () => {
    expectKernelError(
      () =>
        draftAndApproveE0(
          {
            action: 'save_draft',
            product: validProduct(),
            draft_payload: { ...compliantDraft(), tag_price: 599 },
          } as unknown as M2Input,
          makeDeps(),
        ),
      'E0_PAYLOAD_INVALID',
    );
    expect(events).toEqual([]);
  });

  it('缺 store 时抛 E0_STORE_REQUIRED', () => {
    const deps = { ...makeDeps(), store: undefined } as unknown as M2Deps;
    expectKernelError(
      () =>
        draftAndApproveE0(
          { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft() },
          deps,
        ),
      'E0_STORE_REQUIRED',
      'store',
    );
  });

  it('deps.traceability 缺失时抛 E0_INPUT_INVALID', () => {
    const deps = { ...makeDeps(), traceability: undefined } as unknown as M2Deps;
    expectKernelError(
      () =>
        draftAndApproveE0(
          { action: 'save_draft', product: validProduct(), draft_payload: compliantDraft() },
          deps,
        ),
      'E0_INPUT_INVALID',
      'traceability',
    );
  });
});

describe('M2 存储重开、溯源、重放与不可变性', () => {
  it('关闭重开及同文件另一 RuntimeStore 实例均能读到已批准状态', () => {
    const draft = saveDraft();
    resultOf(draftAndApproveE0(approveInput(draft.approval_id), makeDeps()));
    const second = openStore();
    try {
      expect(recordOf(draft.approval_id, second).data.approval_status).toBe('approved');
    } finally {
      second.close();
    }
    const before = recordOf(draft.approval_id);
    store.close();
    store = openStore();
    expect(recordOf(draft.approval_id)).toEqual(before);
  });

  it('记录级与信封溯源均含固定 7 键，reviewed_at 等于执行时间', () => {
    const draft = saveDraft();
    actionNow = REVIEW_TIME;
    const envelope = draftAndApproveE0(approveInput(draft.approval_id), makeDeps());
    const record = recordOf(draft.approval_id);
    expect(Object.keys(envelope.traceability)).toEqual([...TRACEABILITY_KEYS]);
    expect(Object.keys(record.traceability)).toEqual([...TRACEABILITY_KEYS]);
    expect(record.traceability).toEqual(envelope.traceability);
    expect(record.data.reviewed_at).toBe(envelope.traceability.executed_at);
    expect(record.data.reviewed_at).toBe(REVIEW_TIME);
  });

  it('固定时钟与标识生成器时两次 save_draft 逐字节一致', () => {
    const firstRoot = mkdtempSync(join(tmpdir(), 'ao-m2-replay-a-'));
    const secondRoot = mkdtempSync(join(tmpdir(), 'ao-m2-replay-b-'));
    const firstStore = openStore(join(firstRoot, 'runtime.db'));
    const secondStore = openStore(join(secondRoot, 'runtime.db'));
    try {
      const input: M2Input = {
        action: 'save_draft',
        product: validProduct(),
        draft_payload: compliantDraft(),
      };
      const first = draftAndApproveE0(input, makeDeps(firstStore, 'APPR-SYN-REPLAY'));
      const second = draftAndApproveE0(input, makeDeps(secondStore, 'APPR-SYN-REPLAY'));
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    } finally {
      firstStore.close();
      secondStore.close();
      rmSync(firstRoot, { recursive: true, force: true });
      rmSync(secondRoot, { recursive: true, force: true });
    }
  });

  it('未注入标识生成器时使用 APPR-E0- 前缀且每次不同', () => {
    const deps: M2Deps = {
      traceability: TRACEABILITY_INPUT,
      store,
      now: () => new Date(actionNow),
    };
    const input: M2Input = {
      action: 'save_draft',
      product: validProduct(),
      draft_payload: compliantDraft(),
    };
    const first = resultOf(draftAndApproveE0(input, deps));
    const second = resultOf(draftAndApproveE0(input, deps));
    expect(first.approval_id).toMatch(/^APPR-E0-/);
    expect(second.approval_id).toMatch(/^APPR-E0-/);
    expect(second.approval_id).not.toBe(first.approval_id);
  });

  it('返回 data 与嵌套数组冻结，落盘数据 JSON 往返后深度相等', () => {
    const result = saveDraft(validProduct(), violatingDraft());
    const record = recordOf(result.approval_id);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.fabrication_violations)).toBe(true);
    expect(() => {
      (result as { approval_status: string }).approval_status = 'approved';
    }).toThrow(TypeError);
    expect(() => {
      (result.fabrication_violations as unknown as unknown[]).push('新增');
    }).toThrow(TypeError);
    expect(JSON.parse(JSON.stringify(record.data))).toEqual(record.data);
  });

  it.each(MOCK_02.data.e0_approvals)('夹具审批 $approval_id 补齐追加字段后可直接落盘读取', (fixtureApproval) => {
    const common = {
      approval_id: fixtureApproval.approval_id,
      product_id: fixtureApproval.product_id,
      skc_id: fixtureApproval.skc_id,
      input_f_snapshot_hash: fixtureApproval.input_f_snapshot_hash,
      ai_draft_payload: fixtureApproval.ai_draft_payload,
      approval_status: fixtureApproval.approval_status,
      edited_payload_json: fixtureApproval.edited_payload_json,
      reviewed_by: fixtureApproval.reviewed_by,
      reviewed_at: fixtureApproval.reviewed_at,
    };
    const data: M2ApprovalData = {
      ...common,
      review_note: null,
      last_action: fixtureApproval.approval_status === 'approved' ? 'edit_approve' : 'save_draft',
      fabrication_check_passed: true,
      fabrication_violations: [],
      badge_stage: 'V1_E0_ONLY',
      drafted_at: INITIAL_TIME,
    };
    const traceability = createTraceability(TRACEABILITY_INPUT, {
      now: () => new Date(INITIAL_TIME),
    });
    store.insert(
      'ao_e0_ai_draft_approval',
      { id: fixtureApproval.approval_id, data },
      { traceability, summary: '写入合成夹具审批记录' },
    );
    expect(recordOf(fixtureApproval.approval_id).data).toEqual(data);
    expect(Object.keys(data).filter((key) => key in fixtureApproval)).toEqual([
      'approval_id',
      'product_id',
      'skc_id',
      'input_f_snapshot_hash',
      'ai_draft_payload',
      'approval_status',
      'edited_payload_json',
      'reviewed_by',
      'reviewed_at',
    ]);
  });
});
