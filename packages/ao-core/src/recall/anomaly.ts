import { RecallKernelError } from './errors.js';
import { assertMonthFormat, assertNoPiiPayload, shiftMonth } from './guards.js';
import { mergeMembersByKey } from './origin-matrix.js';
import { DKA_DEFAULT_ANOMALY_THRESHOLD } from './store.js';
import type { RecallStore } from './store.js';
import type {
  AnomalyCandidate,
  AnomalyRulingRecord,
  AnomalyRulingStatus,
  ConfigAuditRecord,
  RecallMemberRecord,
  YearMonth,
} from './types.js';

export function evaluateAnomalyCandidates(
  input: {
    readonly stat_month: YearMonth;
    readonly members: readonly RecallMemberRecord[];
  },
  deps: { readonly store: RecallStore },
): {
  readonly stat_month: YearMonth;
  readonly threshold: number;
  readonly dka_default_threshold: number;
  readonly candidates: readonly AnomalyCandidate[];
} {
  assertNoPiiPayload(input, 'anomaly_eval_input');
  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  const windowStart = shiftMonth(statMonth, -11);
  const threshold = deps.store.getAnomalyThreshold();
  const rulingMap = deps.store.getEffectiveAnomalyStatusMap();

  const merged = mergeMembersByKey(input.members, new Set());
  const candidates: AnomalyCandidate[] = [];

  for (const member of merged) {
    const countInWindow = member.active_months.filter(
      (ym) => ym >= windowStart && ym <= statMonth,
    ).length;
    if (countInWindow >= threshold) {
      candidates.push({
        member_key: member.member_key,
        active_months_in_window: countInWindow,
        latest_store_code: member.latest_store_code,
        status: rulingMap.get(member.member_key) ?? 'candidate',
      });
    }
  }

  return {
    stat_month: statMonth,
    threshold,
    dka_default_threshold: DKA_DEFAULT_ANOMALY_THRESHOLD,
    candidates,
  };
}

export function ruleAnomalyCandidate(
  input: {
    readonly member_key: string;
    readonly status: Exclude<AnomalyRulingStatus, 'candidate'>;
    readonly actor: string;
    readonly reason: string;
    readonly stat_month: YearMonth;
  },
  deps: { readonly store: RecallStore; readonly now?: () => Date },
): AnomalyRulingRecord {
  assertNoPiiPayload(input, 'anomaly_ruling_input');
  if (input.status !== 'excluded' && input.status !== 'kept' && input.status !== 'revoked') {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'status 必须是 excluded、kept 或 revoked');
  }
  if (!input.member_key.trim() || !input.actor.trim() || !input.reason.trim()) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'member_key、actor 与 reason 均不能为空');
  }
  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  const now = deps.now ? deps.now() : new Date();
  return deps.store.appendAnomalyRuling({
    member_key: input.member_key,
    status: input.status,
    actor: input.actor,
    reason: input.reason,
    stat_month: statMonth,
    dka_default_threshold: DKA_DEFAULT_ANOMALY_THRESHOLD,
    actual_threshold: deps.store.getAnomalyThreshold(),
    ruled_at: now.toISOString(),
  });
}

export function setAnomalyThreshold(
  input: {
    readonly threshold: number;
    readonly actor: string;
    readonly reason: string;
    readonly config_version?: string;
  },
  deps: { readonly store: RecallStore; readonly now?: () => Date },
): ConfigAuditRecord {
  assertNoPiiPayload(input, 'anomaly_threshold_input');
  if (!Number.isInteger(input.threshold) || input.threshold < 1 || input.threshold > 12) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'anomaly_threshold 必须是 1..12 的整数');
  }
  if (!input.actor.trim() || !input.reason.trim()) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'actor 与 reason 不能为空');
  }
  const now = deps.now ? deps.now() : new Date();
  return deps.store.setAnomalyThreshold({
    key: 'anomaly_threshold',
    dka_default_value: DKA_DEFAULT_ANOMALY_THRESHOLD,
    actual_value: input.threshold,
    config_version: input.config_version ?? 'recall-config-v1',
    actor: input.actor,
    reason: input.reason,
    updated_at: now.toISOString(),
  });
}
