/**
 * 终审页只读聚合视图构造与 I5 出站脱敏防线。
 *
 * 硬锁约定：
 * - 严禁读取或传递 `treatment_member_keys`、`control_member_keys`、`treatment_by_store`；
 * - 任何导出文本（HTML / API JSON）写回响应前必须通过 `assertDecisionOutputSafe`。
 */
import { RecallKernelError, assertNoPiiString } from '@ao/core';
import type { RecallApprovalRecord, StoredBatchRecord } from '@ao/core';
import type {
  DecisionBucketSlice,
  DecisionStoreOrderCard,
  DecisionTicketState,
  DecisionViewModel,
} from './types.js';

const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/i;
const MEMBER_KEYS_FIELD_RE = /"(?:treatment_member_keys|control_member_keys|treatment_by_store|member_key|member_keys)"/i;
const SYNTHETIC_MEMBER_RE = /(?<![A-Za-z0-9-])SYN-R(?:M|[0-9]+)-[A-Z0-9-]+/i;
const STANDALONE_HEX64_WITH_ALPHA_RE =
  /(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;

/** I5 出站硬拦截：扫描渲染 HTML 与 API JSON，确保零会员明细、零真实/合成会员键、零手机号。 */
export function assertDecisionOutputSafe(text: string, label: string): void {
  if (MEMBER_KEY_RE.test(text) || MEMBER_KEYS_FIELD_RE.test(text) || SYNTHETIC_MEMBER_RE.test(text)) {
    throw new RecallKernelError(
      'PII_LEAK_BLOCKED',
      `终审页输出 ${label} 疑似包含会员级数据或会员键，已阻断展示`,
    );
  }
  const masked = text.replace(STANDALONE_HEX64_WITH_ALPHA_RE, '<HEX64>');
  assertNoPiiString(masked, label);
}

/** 脱敏报错字符串中可能回显的手机号或真实会员键。 */
export function redactPiiText(message: string): string {
  const tokens: string[] = [];
  const keepHex = message.replace(
    /(?<!mk_)(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi,
    (m) => {
      tokens.push(m);
      return `[HEX64_${String(tokens.length - 1)}]`;
    },
  );
  const cleaned = keepHex
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![A-Za-z0-9-])SYN-R(?:M|[0-9]+)-[A-Z0-9-]+/gi, '[REDACTED_KEY]')
    .replace(
      /"(?:treatment_member_keys|control_member_keys|treatment_by_store|member_key|member_keys)"/gi,
      '"[REDACTED_FIELD]"',
    )
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g, '[REDACTED_PHONE]');
  return cleaned.replace(/\[HEX64_(\d+)\]/g, (_, i) => tokens[Number(i)] ?? '');
}

export function buildDecisionViewModel(params: {
  readonly ticket: string;
  readonly batch: StoredBatchRecord | null;
  readonly approval: RecallApprovalRecord | null;
  readonly nowMs: number;
  readonly ttlSeconds: number;
  readonly approverHint: string;
  readonly gateExpiresAt?: string | null;
}): DecisionViewModel {
  const { ticket, batch, approval, nowMs, ttlSeconds, approverHint, gateExpiresAt } = params;

  if (batch === null) {
    return {
      ticket,
      ticket_state: 'invalid',
      state_reason: '未找到对应签核票据，可能编号有误或批次尚未生成。',
      batch_id: null,
      run_id: null,
      snapshot_id: null,
      stat_month: null,
      created_at: null,
      expires_at: null,
      holdout_ratio: 0.2,
      total_eligible_count: 0,
      total_treatment_count: 0,
      total_control_count: 0,
      low_sample_strata_count: 0,
      store_cards: [],
      upstream_ref: null,
      summary_digest: null,
      params_digest: null,
      dda_contract_version: null,
      doa_contract_version: null,
      ao_rule_version: null,
      approver_hint: null,
      approval: null,
    };
  }

  const isDailyOperationalList = batch.traceability.daily_binding !== undefined;
  const createdMs = Date.parse(batch.created_at);
  const ticketExpiresMs = Number.isFinite(createdMs) ? createdMs + ttlSeconds * 1000 : Number.NaN;
  const gateExpiresMs =
    typeof gateExpiresAt === 'string' && gateExpiresAt.trim() !== ''
      ? Date.parse(gateExpiresAt)
      : Number.NaN;
  const missingDailyGateToken = isDailyOperationalList && !Number.isFinite(gateExpiresMs);
  const expiresMs = isDailyOperationalList
    ? missingDailyGateToken
      ? Number.NaN
      : Number.isFinite(ticketExpiresMs)
        ? Math.min(ticketExpiresMs, gateExpiresMs)
        : gateExpiresMs
    : ticketExpiresMs;
  const expiresAt = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null;

  let ticketState: DecisionTicketState = 'pending';
  let stateReason: string | null = null;

  const dailyExpiredAfterApproval =
    isDailyOperationalList && (missingDailyGateToken || (Number.isFinite(expiresMs) && nowMs > expiresMs));

  if (approval !== null) {
    ticketState = approval.status === 'rejected' ? 'rejected' : 'approved';
    if (approval.status === 'rejected') {
      stateReason = '本批次工单已被人工驳回，请停顿核查后再重新预览生成新批次。';
    } else if (isDailyOperationalList) {
      if (batch.status === 'export_requested' || batch.status === 'reviewed') {
        stateReason = '本批次已完成人工批准记录及后续受控导出/复盘记录。';
      } else if (dailyExpiredAfterApproval) {
        stateReason =
          '本批次已完成人工批准记录；当前已超过预览起算的实际有效截止时刻（或缺少可核验凭证），不承诺可导出交付，已建批次与审批记录完整保全，请停核确认，禁止自动重建，重新预览无法恢复旧批次。';
      } else {
        stateReason =
          '本批次已完成人工批准记录；是否可导出须在原 AO 本机会话有效期限内经运行端实时校验（过期或进程丢失时将拒绝导出且不承诺可交付，重新预览无法恢复旧批次）。';
      }
    } else {
      stateReason = '本批次工单已完成人工签核批准，可继续执行受控导出。';
    }
  } else if (batch.status === 'approved' || batch.status === 'export_requested' || batch.status === 'reviewed') {
    ticketState = 'approved';
    if (isDailyOperationalList && batch.status === 'approved') {
      stateReason = dailyExpiredAfterApproval
        ? '本批次已完成人工批准记录；当前已超过预览起算的实际有效截止时刻（或缺少可核验凭证），不承诺可导出交付，已建批次与审批记录完整保全，请停核确认，禁止自动重建，重新预览无法恢复旧批次。'
        : '本批次已完成人工批准记录；是否可导出须在原 AO 本机会话有效期限内经运行端实时校验（过期或进程丢失时将拒绝导出且不承诺可交付，重新预览无法恢复旧批次）。';
    } else {
      stateReason = '本批次工单已完成批准，票据已消费。';
    }
  } else if (batch.status === 'rejected') {
    ticketState = 'rejected';
    stateReason = '本批次工单已驳回，请停顿。';
  } else if (missingDailyGateToken) {
    ticketState = 'expired';
    stateReason =
      '该 002 日常批次缺少可核验的预览凭证记录，已建批次已完整保全，请停核确认；禁止自动重建批次或重复交付，重新预览无法恢复旧批次。';
  } else if (Number.isFinite(expiresMs) && nowMs > expiresMs) {
    ticketState = 'expired';
    stateReason = isDailyOperationalList
      ? '该 002 日常批次已超过预览起算的实际有效截止时刻，已建批次已完整保全，请停核确认；禁止自动重建批次或重复交付，重新预览无法恢复旧批次。'
      : '该一次性签核票据已超过有效期，请在对话中重新预览并生成工单。';
  }

  const strataByStore = new Map<string, DecisionBucketSlice[]>();
  let totalEligible = 0;
  let totalTreatment = 0;
  let totalControl = 0;
  let lowSampleStrata = 0;

  for (const s of batch.strata) {
    totalEligible += s.eligible_count;
    totalTreatment += s.treatment_count;
    totalControl += s.control_count;
    if (s.no_lift) lowSampleStrata += 1;
    const list = strataByStore.get(s.store_code) ?? [];
    list.push({
      bucket: s.bucket,
      eligible_count: s.eligible_count,
      treatment_count: s.treatment_count,
      control_count: s.control_count,
      no_lift: s.no_lift,
    });
    strataByStore.set(s.store_code, list);
  }

  const storeCards: DecisionStoreOrderCard[] = batch.work_orders.map((wo) => {
    const buckets = strataByStore.get(wo.store_code) ?? [];
    const controlCount = buckets.reduce((acc, b) => acc + b.control_count, 0);
    const eligibleCount = buckets.reduce((acc, b) => acc + b.eligible_count, 0);
    const noLiftCount = buckets.filter((b) => b.no_lift).length;
    return {
      rc_code: wo.code,
      store_code: wo.store_code,
      status: wo.status,
      treatment_count: wo.treatment_count,
      control_count: controlCount,
      eligible_count: eligibleCount,
      no_lift_count: noLiftCount,
      buckets,
    };
  });

  return {
    ticket,
    ticket_state: ticketState,
    state_reason: stateReason,
    batch_id: batch.batch_id,
    run_id: batch.run_id,
    snapshot_id: batch.snapshot_id,
    stat_month: batch.stat_month,
    created_at: batch.created_at,
    expires_at: expiresAt,
    holdout_ratio: batch.holdout_ratio,
    ...(batch.traceability.daily_binding !== undefined ? { is_daily_operational_list: true } : {}),
    total_eligible_count: totalEligible,
    total_treatment_count: totalTreatment,
    total_control_count: totalControl,
    low_sample_strata_count: lowSampleStrata,
    store_cards: storeCards,
    upstream_ref: batch.upstream_ref,
    summary_digest: batch.summary_digest,
    params_digest: batch.params_digest,
    dda_contract_version: batch.traceability.dda_contract_version,
    doa_contract_version: batch.traceability.doa_contract_version,
    ao_rule_version: batch.traceability.ao_rule_version,
    approver_hint: approverHint,
    approval:
      approval === null
        ? null
        : {
            approval_id: approval.approval_id,
            status: approval.status,
            approver_id: approval.approver_id,
            summary_digest: approval.summary_digest,
            reject_note: approval.reject_note,
            decided_at: approval.decided_at,
          },
  };
}
