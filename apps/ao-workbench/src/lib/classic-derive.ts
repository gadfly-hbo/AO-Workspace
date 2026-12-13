/**
 * 传统模式派生：把共享 SSR/动作回执还原成页面可读状态。
 * 只读 state，不写库；真实写入一律经 Host/MCP。
 */
import type { ActionKind, ClassicOutcome, WorkbenchState } from '@/types';
import { SKUS } from '@/lib/fixtures';

export type E0Status = 'pending' | 'approved' | 'rejected';

export interface E0StateInfo {
  readonly status: E0Status;
  readonly approvalId: string | null;
}

export function envelopeDataOf(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const data = record['data'];
  if (data !== null && data !== undefined && typeof data === 'object') {
    return data as Record<string, unknown>;
  }
  return record;
}

function text(record: Record<string, unknown> | null, key: string): string | null {
  if (record === null) return null;
  const value = record[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function num(record: Record<string, unknown> | null, key: string): number | null {
  if (record === null) return null;
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function statusOfOutcome(outcome: ClassicOutcome): E0Status | null {
  if (!outcome.ok) return null;
  if (outcome.status === 'approved') return 'approved';
  if (outcome.status === 'rejected') return 'rejected';
  if (outcome.kind === 'classic.m2.approve') return 'approved';
  if (outcome.kind === 'classic.m2.reject') return 'rejected';
  if (outcome.kind === 'classic.m2.draft') return 'pending';
  return null;
}

/** E0 审批状态：智能助手工具结果与传统动作回执合流，按事件序号取最新。 */
export function e0StateOf(state: WorkbenchState, productId: string | null): E0StateInfo {
  if (productId === null) return { status: 'pending', approvalId: null };
  const candidates: { readonly at: number; readonly status: E0Status; readonly approvalId: string | null }[] = [];
  for (const trace of state.traces) {
    const data = envelopeDataOf(trace.result);
    if (text(data, 'product_id') !== productId) continue;
    const approvalStatus = text(data, 'approval_status');
    if (approvalStatus === null) continue;
    const status: E0Status = approvalStatus === 'approved' ? 'approved' : approvalStatus === 'rejected' ? 'rejected' : 'pending';
    candidates.push({ at: trace.startedSeq, status, approvalId: text(data, 'approval_id') });
  }
  for (const outcome of state.classicOutcomes) {
    if (outcome.kind !== 'classic.m2.draft' && outcome.kind !== 'classic.m2.approve' && outcome.kind !== 'classic.m2.reject') {
      continue;
    }
    if (outcome.objectId !== undefined && outcome.objectId !== productId) continue;
    const status = statusOfOutcome(outcome);
    if (status === null) continue;
    const data = envelopeDataOf(outcome.data);
    candidates.push({ at: outcome.at, status, approvalId: text(data, 'approvalId') ?? text(data, 'approval_id') });
  }
  for (const message of state.messages) {
    for (const card of message.cards) {
      if (card.cardType !== 'E0ApprovalCard') continue;
      const data = envelopeDataOf(card.payload);
      if (text(data, 'product_id') !== productId) continue;
      const status: E0Status =
        card.status === 'approved' ? 'approved' : card.status === 'rejected' ? 'rejected' : 'pending';
      candidates.push({ at: card.seq, status, approvalId: text(data, 'approval_id') });
    }
  }
  if (candidates.length === 0) return { status: 'pending', approvalId: null };
  const latest = [...candidates].sort((left, right) => left.at - right.at).at(-1);
  const withId = [...candidates].reverse().find((entry) => entry.approvalId !== null);
  return { status: latest?.status ?? 'pending', approvalId: withId?.approvalId ?? null };
}

export interface Q4AuditRow {
  readonly id: string;
  readonly entityId: string;
  readonly skuId: string;
  readonly mScore: number | null;
  readonly aScore: number | null;
  readonly reason: string | null;
  readonly target: string;
  readonly time: string;
}

/** Q4 特批留痕：工具结果与共享运行台账合流，按编号去重。 */
export function q4AuditsOf(state: WorkbenchState): readonly Q4AuditRow[] {
  const rows: Q4AuditRow[] = [];
  const seen = new Set<string>();
  const push = (row: Q4AuditRow): void => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    rows.push(row);
  };
  for (const outcome of state.classicOutcomes) {
    if (outcome.kind !== 'classic.m3.release' || !outcome.ok) continue;
    const data = envelopeDataOf(outcome.data);
    const id = text(data, 'auditId');
    if (id === null) continue;
    push({
      id,
      entityId: '—',
      skuId: '—',
      mScore: null,
      aScore: null,
      reason: text(data, 'reason'),
      target: 'M4 / M5',
      time: text(data, 'releasedAt') ?? '—',
    });
  }
  for (const trace of state.traces) {
    const data = envelopeDataOf(trace.result);
    const id = text(data, 'override_audit_id');
    if (id === null) continue;
    push({
      id,
      entityId: text(data, 'entity_id') ?? '—',
      skuId: text(data, 'product_id') ?? '—',
      mScore: num(data, 'm_score'),
      aScore: num(data, 'a_score'),
      reason: text(data, 'q4_override_reason'),
      target: data?.['pushed'] === true ? 'M4 / M5' : '—',
      time: trace.time,
    });
  }
  for (const entry of state.ledger) {
    if (entry.table !== 'ao_map_soft_override_audit') continue;
    push({
      id: entry.recordId,
      entityId: '—',
      skuId: '—',
      mScore: null,
      aScore: null,
      reason: entry.summary,
      target: 'M4 / M5',
      time: entry.time,
    });
  }
  return rows;
}

/** 传统动作是否处理中：无卡片 key 的动作按 kind 维度去重。 */
export function classicPending(state: WorkbenchState, kind: string): boolean {
  return state.actionStatus[kind] === 'running';
}

/** 最近一次该动作回执（数组即按落地顺序追加）。 */
export function latestOutcomeOf(state: WorkbenchState, kinds: readonly ActionKind[]): ClassicOutcome | null {
  const wanted = new Set<string>(kinds);
  for (let index = state.classicOutcomes.length - 1; index >= 0; index -= 1) {
    const outcome = state.classicOutcomes[index];
    if (outcome !== undefined && wanted.has(outcome.kind)) return outcome;
  }
  return null;
}

/** 最近一次成功的该动作回执；未成功时返回 null。 */
export function latestOkOutcomeOf(state: WorkbenchState, kinds: readonly ActionKind[]): ClassicOutcome | null {
  const wanted = new Set<string>(kinds);
  for (let index = state.classicOutcomes.length - 1; index >= 0; index -= 1) {
    const outcome = state.classicOutcomes[index];
    if (outcome !== undefined && outcome.ok && wanted.has(outcome.kind)) return outcome;
  }
  return null;
}

export interface WorkOrderView {
  readonly code: string;
  readonly skuId: string;
  readonly channel: string;
  readonly evidence: string;
  readonly discount: string;
  readonly crowd: string;
}

function skuIdOfProductId(productId: string | null): string {
  if (productId === null) return '—';
  const match = SKUS.find((sku) => Object.values(sku.host).includes(productId));
  return match?.id ?? '—';
}

function manifestOf(data: Record<string, unknown> | null): Record<string, unknown> | null {
  if (data === null) return null;
  return recordOf(data['manifest']);
}

/** 折扣统一口径：「X 折」（保留 1 位小数）；缺失时回退「—」。 */
function foldLabelOf(fold: number | null): string {
  return fold === null ? '—' : `${String(Number(fold.toFixed(1)))} 折`;
}

function discountLabelOf(manifest: Record<string, unknown> | null): string {
  const value = num(manifest, 'prompt_discount');
  return foldLabelOf(value === null ? null : value * 10);
}

/** 已签发脚本工单：Host 工具回执与经典动作回执合流，按工单号去重。 */
export function workOrdersOf(state: WorkbenchState): readonly WorkOrderView[] {
  const rows: WorkOrderView[] = [];
  const seen = new Set<string>();
  const push = (row: WorkOrderView): void => {
    if (seen.has(row.code)) return;
    seen.add(row.code);
    rows.push(row);
  };
  for (const outcome of state.classicOutcomes) {
    if (outcome.kind !== 'classic.m5.issue' || !outcome.ok) continue;
    const data = envelopeDataOf(outcome.data);
    const code = text(data, 'workOrderCode');
    if (code === null) continue;
    push({
      code,
      skuId: skuIdOfProductId(text(data, 'productId') ?? text(data, 'product_id')),
      channel: text(data, 'channel') ?? '—',
      evidence: 'E0',
      discount: foldLabelOf(num(data, 'discount')),
      crowd: text(data, 'crowd') ?? '—',
    });
  }
  for (const trace of state.traces) {
    const data = envelopeDataOf(trace.result);
    const code = text(data, 'work_order_code');
    if (code === null) continue;
    const manifest = manifestOf(data);
    push({
      code,
      skuId: skuIdOfProductId(text(data, 'product_id')),
      channel: text(manifest, 'channel_code') ?? text(data, 'channel_code') ?? '—',
      evidence: text(data, 'evidence_track') ?? 'E0',
      discount: discountLabelOf(manifest),
      crowd: '—',
    });
  }
  return rows;
}

/** 已采纳/已被实证的好评词（含合成前缀），来自工具轨迹与经典动作回执。 */
export function adoptedTermsOf(state: WorkbenchState): readonly string[] {
  const terms: string[] = [];
  const seen = new Set<string>();
  const push = (term: string): void => {
    if (term === '' || seen.has(term)) return;
    seen.add(term);
    terms.push(term);
  };
  for (const trace of state.traces) {
    const data = envelopeDataOf(trace.result);
    const adopted = data?.['adopted_v2_benefit'];
    if (!Array.isArray(adopted)) continue;
    for (const entry of adopted) {
      const term = text(recordOf(entry), 'term');
      if (term !== null) push(term);
    }
  }
  for (const outcome of state.classicOutcomes) {
    if (outcome.kind !== 'classic.m6.adopt' || !outcome.ok) continue;
    const data = envelopeDataOf(outcome.data);
    const adopted = data?.['adoptedTerms'];
    if (!Array.isArray(adopted)) continue;
    for (const entry of adopted) {
      if (typeof entry === 'string') push(entry);
    }
  }
  return terms;
}

export interface M6StateView {
  readonly adopted: readonly string[];
  readonly evolutionId: string | null;
  readonly proposalBatchId: string | null;
}

function evolutionIdOf(state: WorkbenchState): string | null {
  for (let index = state.traces.length - 1; index >= 0; index -= 1) {
    const id = text(envelopeDataOf(state.traces[index]?.result), 'evolution_id');
    if (id !== null) return id;
  }
  const outcome = latestOkOutcomeOf(state, ['classic.m6.adopt']);
  return text(envelopeDataOf(outcome?.data), 'evolutionId');
}

function proposalBatchIdOf(state: WorkbenchState): string | null {
  const outcome = latestOkOutcomeOf(state, ['classic.m6.export']);
  return text(envelopeDataOf(outcome?.data), 'proposalBatchId');
}

/** M6 复盘状态：采纳词、升级台账与提案批次。 */
export function m6StateOf(state: WorkbenchState): M6StateView {
  return {
    adopted: adoptedTermsOf(state),
    evolutionId: evolutionIdOf(state),
    proposalBatchId: proposalBatchIdOf(state),
  };
}

export type TransferDecisionStatus = 'adopted' | 'rejected';

export interface TransferDecisionView {
  readonly status: TransferDecisionStatus;
  readonly ledgerId: string | null;
}

/** M7 路径 B 的调拨终态：工具轨迹与经典动作回执合流。 */
export function transferDecisionOf(state: WorkbenchState): TransferDecisionView | null {
  for (let index = state.traces.length - 1; index >= 0; index -= 1) {
    const data = envelopeDataOf(state.traces[index]?.result);
    const status = text(data, 'decision_status');
    if (status !== 'adopted' && status !== 'rejected') continue;
    return { status, ledgerId: text(data, 'ledger_id') };
  }
  const outcome = latestOkOutcomeOf(state, ['classic.m7.transferAdopt', 'classic.m7.transferReject']);
  if (outcome === null) return null;
  return {
    status: outcome.kind === 'classic.m7.transferAdopt' ? 'adopted' : 'rejected',
    ledgerId: text(envelopeDataOf(outcome.data), 'ledgerId'),
  };
}

export interface PredictFailureView {
  readonly error: string;
  readonly errorCode: string | null;
}

/** M7 路径 A 最近一次预测失败：外部模型 Fail-Closed 时用于前台说明。 */
export function predictFailureOf(state: WorkbenchState): PredictFailureView | null {
  const outcome = latestOutcomeOf(state, ['classic.m7.predict']);
  if (outcome === null || outcome.ok) return null;
  return {
    error: outcome.error ?? '外部预测模型暂不可用',
    errorCode: outcome.errorCode ?? null,
  };
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}