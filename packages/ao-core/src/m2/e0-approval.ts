import { createHash, randomUUID } from 'node:crypto';
import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import type { RuntimeStore, StoredRecord } from '../runtime/store.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M2KernelError } from './errors.js';
import { assertE0DraftPayload, checkE0Fabrication } from './fabrication.js';
import { validateProductFabeCard } from './product-card.js';
import type {
  M2ApprovalData,
  M2ApprovalResult,
  M2Deps,
  M2DraftPayload,
  M2FabricationCheck,
  M2Input,
  M2ProductCard,
  M2ProductCardValidation,
} from './types.js';

const TABLE = 'ao_e0_ai_draft_approval' as const;
const ACTION_KEYS = {
  save_draft: new Set(['action', 'product', 'draft_payload']),
  approve: new Set([
    'action',
    'product',
    'approval_id',
    'reviewer_id',
    'edited_payload',
    'review_note',
  ]),
  reject: new Set(['action', 'product', 'approval_id', 'reviewer_id', 'review_note']),
} as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function invalidInput(message: string): never {
  throw new M2KernelError('E0_INPUT_INVALID', message);
}

function validateInput(input: unknown): M2Input {
  if (!isPlainObject(input)) invalidInput('input 必须是普通对象');
  const action = input.action;
  if (action !== 'save_draft' && action !== 'approve' && action !== 'reject') {
    invalidInput('input.action 必须是 save_draft、approve 或 reject');
  }
  const unexpected = Object.keys(input).filter((key) => !ACTION_KEYS[action].has(key));
  if (unexpected.length > 0) {
    invalidInput(`input.${action} 不接受入参 ${unexpected.join('、')}`);
  }
  if (!Object.hasOwn(input, 'product') || input.product === undefined) {
    invalidInput('input.product 是必填商品卡');
  }
  if (!isPlainObject(input.product)) invalidInput('input.product 必须是普通对象');
  if (action === 'save_draft') {
    if (!Object.hasOwn(input, 'draft_payload') || input.draft_payload === undefined) {
      invalidInput('input.draft_payload 是 save_draft 的必填报草案');
    }
    return input as unknown as M2Input;
  }
  if (!nonBlank(input.approval_id)) {
    invalidInput('input.approval_id 必须是非空白字符串');
  }
  if (!nonBlank(input.reviewer_id)) {
    throw new M2KernelError(
      'E0_REVIEWER_REQUIRED',
      'input.reviewer_id 必须是非空白字符串，审批或驳回必须由人工审核人执行',
    );
  }
  if (Object.hasOwn(input, 'review_note') && !nonBlank(input.review_note)) {
    invalidInput('input.review_note 提供时必须是非空白字符串');
  }
  return input as unknown as M2Input;
}

function makeTraceability(deps: M2Deps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M2KernelError('E0_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

function validateDeps(deps: M2Deps): void {
  if (
    deps === null ||
    typeof deps !== 'object' ||
    deps.store === null ||
    typeof deps.store !== 'object' ||
    typeof deps.store.insert !== 'function' ||
    typeof deps.store.get !== 'function' ||
    typeof deps.store.update !== 'function' ||
    typeof deps.store.transaction !== 'function'
  ) {
    throw new M2KernelError('E0_STORE_REQUIRED', 'deps.store 是必需的 Runtime Store');
  }
}

function assertValidProduct(product: M2ProductCard): M2ProductCardValidation {
  const validation = validateProductFabeCard(product);
  if (!validation.valid) {
    const fields = validation.violations.map((violation) => violation.field).join('、');
    throw new M2KernelError(
      'E0_PRODUCT_CARD_INVALID',
      `商品卡 FABE 结构不合法，禁止起草或审批 E0；违规字段：${fields}`,
    );
  }
  return validation;
}

function copyDraft(payload: M2DraftPayload): M2DraftPayload {
  return {
    physical_inference: payload.physical_inference,
    continuation_proof: payload.continuation_proof,
    live_demo_checklist: [...payload.live_demo_checklist],
  };
}

function compareCodePoints(left: string, right: string): number {
  const a = Array.from(left);
  const b = Array.from(right);
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index]?.codePointAt(0) ?? 0) - (b[index]?.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return a.length - b.length;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort(compareCodePoints)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(',')}}`;
}

function snapshotHash(product: M2ProductCard): string {
  const snapshot = {
    product_id: product.product_id,
    skc_id: product.skc_id ?? null,
    tag_price: product.tag_price,
    product_season: product.product_season,
    batch_code: product.batch_code,
    is_continuation: product.is_continuation,
    pattern_code: product.pattern_code ?? null,
    objective_attrs: product.objective_attrs,
  };
  return `sha256:${createHash('sha256').update(stableStringify(snapshot)).digest('hex')}`;
}

function violationStrings(check: M2FabricationCheck): readonly string[] {
  return Object.freeze(
    check.violations.map((violation) => `${violation.field}:${violation.code}:${violation.evidence}`),
  );
}

function frozenResult(input: {
  readonly approvalId: string;
  readonly product: M2ProductCard;
  readonly status: M2ApprovalData['approval_status'];
  readonly lastAction: M2ApprovalData['last_action'];
  readonly validation: M2ProductCardValidation;
  readonly checkPassed: boolean;
  readonly violations: readonly string[];
}): M2ApprovalResult {
  return Object.freeze({
    approval_id: input.approvalId,
    product_id: input.product.product_id,
    skc_id: input.product.skc_id ?? null,
    approval_status: input.status,
    last_action: input.lastAction,
    badge_stage: input.validation.badge_stage,
    evidence_track: input.validation.evidence_track,
    fabrication_check_passed: input.checkPassed,
    fabrication_violations: Object.freeze([...input.violations]),
  });
}

function nextApprovalId(deps: M2Deps): string {
  const approvalId = deps.nextApprovalId?.() ?? `APPR-E0-${randomUUID()}`;
  if (!nonBlank(approvalId)) {
    invalidInput('deps.nextApprovalId 必须返回非空白字符串');
  }
  return approvalId;
}

function saveDraft(
  input: Extract<M2Input, { readonly action: 'save_draft' }>,
  deps: M2Deps,
  traceability: Traceability,
): AoEnvelope<M2ApprovalResult> {
  const validation = assertValidProduct(input.product);
  const draft = copyDraft(assertE0DraftPayload(input.draft_payload));
  const fabrication = checkE0Fabrication(draft);
  const fabricationViolations = violationStrings(fabrication);
  const approvalId = nextApprovalId(deps);
  const data: M2ApprovalData = {
    approval_id: approvalId,
    product_id: input.product.product_id,
    skc_id: input.product.skc_id ?? null,
    input_f_snapshot_hash: snapshotHash(input.product),
    ai_draft_payload: draft,
    approval_status: 'ai_draft',
    edited_payload_json: null,
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
    last_action: 'save_draft',
    fabrication_check_passed: fabrication.passed,
    fabrication_violations: fabricationViolations,
    badge_stage: validation.badge_stage,
    drafted_at: traceability.executed_at,
  };
  deps.store.insert(
    TABLE,
    { id: approvalId, data },
    { traceability, summary: `商品 ${data.product_id} 的 E0 AI 草案已保存，等待人工审批` },
  );
  return successEnvelope(
    frozenResult({
      approvalId,
      product: input.product,
      status: 'ai_draft',
      lastAction: 'save_draft',
      validation,
      checkPassed: fabrication.passed,
      violations: fabricationViolations,
    }),
    traceability,
  );
}

function review(
  input: Extract<M2Input, { readonly action: 'approve' | 'reject' }>,
  deps: M2Deps,
  traceability: Traceability,
): AoEnvelope<M2ApprovalResult> {
  const outcome = deps.store.transaction((tx) => {
    const validation =
      input.action === 'reject'
        ? validateProductFabeCard(input.product)
        : assertValidProduct(input.product);
    const record = tx.get<M2ApprovalData>(TABLE, input.approval_id);
    if (record === null) {
      throw new M2KernelError(
        'E0_APPROVAL_NOT_FOUND',
        `审批记录 ${input.approval_id} 不存在，未写入任何状态`,
      );
    }
    const currentSkcId = input.product.skc_id ?? null;
    if (record.data.product_id !== input.product.product_id || record.data.skc_id !== currentSkcId) {
      throw new M2KernelError(
        'E0_PRODUCT_MISMATCH',
        `审批记录 ${input.approval_id} 绑定的 product_id 或 skc_id 与当前商品不一致`,
      );
    }
    if (record.data.approval_status !== 'ai_draft') {
      throw new M2KernelError(
        'E0_APPROVAL_STATE_INVALID',
        `审批记录 ${input.approval_id} 当前状态为 ${record.data.approval_status}，approved 与 rejected 均为终态`,
      );
    }

    let effectiveCheck: M2FabricationCheck | null = null;
    let editedPayload: M2DraftPayload | null = null;
    if (input.action === 'approve') {
      if (snapshotHash(input.product) !== record.data.input_f_snapshot_hash) {
        throw new M2KernelError(
          'E0_INPUT_F_CHANGED',
          '商品只读卡快照 input_f_snapshot_hash 已变化，禁止批准，请重新起草并复审',
        );
      }
      editedPayload =
        input.edited_payload === undefined
          ? null
          : copyDraft(assertE0DraftPayload(input.edited_payload));
      effectiveCheck = checkE0Fabrication(editedPayload ?? record.data.ai_draft_payload);
      if (!effectiveCheck.passed) {
        const details = violationStrings(effectiveCheck).join('；');
        throw new M2KernelError(
          'E0_FABRICATION_BLOCKED',
          `生效草案未通过 E0 反编造校验，禁止批准；违禁明细：${details}`,
        );
      }
    }

    const lastAction: M2ApprovalData['last_action'] =
      input.action === 'reject' ? 'reject' : editedPayload === null ? 'approve' : 'edit_approve';
    const data: M2ApprovalData = {
      approval_id: record.data.approval_id,
      product_id: record.data.product_id,
      skc_id: record.data.skc_id,
      input_f_snapshot_hash: record.data.input_f_snapshot_hash,
      ai_draft_payload: record.data.ai_draft_payload,
      approval_status: input.action === 'approve' ? 'approved' : 'rejected',
      edited_payload_json: editedPayload,
      reviewed_by: input.reviewer_id,
      reviewed_at: traceability.executed_at,
      review_note: input.review_note ?? null,
      last_action: lastAction,
      // 原草案的校验结果是审计事实；人工修订获批不改写这两项落盘值。
      fabrication_check_passed: record.data.fabrication_check_passed,
      fabrication_violations: record.data.fabrication_violations,
      badge_stage: validation.badge_stage,
      drafted_at: record.data.drafted_at,
    };
    const updated = tx.update(
      TABLE,
      input.approval_id,
      { data },
      {
        traceability,
        summary:
          input.action === 'approve'
            ? `商品 ${data.product_id} 的 E0 草案已由人工审核通过`
            : `商品 ${data.product_id} 的 E0 草案已由人工驳回`,
      },
    );
    return { validation, updated, effectiveCheck, lastAction };
  });

  const checkPassed =
    input.action === 'approve'
      ? (outcome.effectiveCheck?.passed ?? false)
      : outcome.updated.data.fabrication_check_passed;
  const violations =
    input.action === 'approve'
      ? violationStrings(outcome.effectiveCheck ?? { passed: false, violations: [] })
      : outcome.updated.data.fabrication_violations;
  return successEnvelope(
    frozenResult({
      approvalId: input.approval_id,
      product: input.product,
      status: outcome.updated.data.approval_status,
      lastAction: outcome.lastAction,
      validation: outcome.validation,
      checkPassed,
      violations,
    }),
    traceability,
  );
}

export function draftAndApproveE0(
  input: M2Input,
  deps: M2Deps,
): AoEnvelope<M2ApprovalResult> {
  const normalized = validateInput(input);
  validateDeps(deps);
  const traceability = makeTraceability(deps);
  return normalized.action === 'save_draft'
    ? saveDraft(normalized, deps, traceability)
    : review(normalized, deps, traceability);
}

export function getE0Approval(
  store: RuntimeStore,
  approvalId: string,
): StoredRecord<M2ApprovalData> | null {
  return store.get<M2ApprovalData>(TABLE, approvalId);
}
