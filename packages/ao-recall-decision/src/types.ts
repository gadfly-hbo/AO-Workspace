/**
 * `@ao/recall-decision` 公开结构化类型（零 Node 内置类型泄漏）。
 */
import type { DailyExternalKnowledgeWindow, DailyRecallBinding, RecallApprovalRecord, RecallWorkOrderStatus, SyntheticRecallBinding, UpstreamRef } from '@ao/core';

export type DecisionTicketState = 'pending' | 'approved' | 'rejected' | 'expired' | 'invalid';

export interface DecisionBucketSlice {
  readonly bucket: 'B1' | 'B2' | 'B3' | 'B4';
  readonly eligible_count: number;
  readonly treatment_count: number;
  readonly control_count: number;
  readonly no_lift: boolean;
}

export interface DecisionStoreOrderCard {
  readonly rc_code: string;
  readonly store_code: string;
  readonly status: RecallWorkOrderStatus;
  readonly treatment_count: number;
  readonly control_count: number;
  readonly eligible_count: number;
  readonly no_lift_count: number;
  readonly buckets: readonly DecisionBucketSlice[];
}

export interface DecisionViewModel {
  readonly ticket: string;
  readonly ticket_state: DecisionTicketState;
  readonly state_reason: string | null;
  readonly batch_id: string | null;
  readonly run_id: string | null;
  readonly snapshot_id: string | null;
  readonly stat_month: string | null;
  readonly created_at: string | null;
  readonly expires_at: string | null;
  readonly holdout_ratio: number;
  readonly is_daily_operational_list?: boolean;
  readonly total_eligible_count: number;
  readonly total_treatment_count: number;
  readonly total_control_count: number;
  readonly low_sample_strata_count: number;
  readonly store_cards: readonly DecisionStoreOrderCard[];
  readonly upstream_ref: UpstreamRef | null;
  readonly summary_digest: string | null;
  readonly params_digest: string | null;
  readonly dda_contract_version: string | null;
  readonly doa_contract_version: string | null;
  readonly ao_rule_version: string | null;
  readonly approver_hint: string | null;
  readonly approval: Pick<
    RecallApprovalRecord,
    'approval_id' | 'status' | 'approver_id' | 'summary_digest' | 'reject_note' | 'decided_at'
  > | null;
}

export interface DecisionCurrentQualification {
  readonly syntheticTest?: SyntheticRecallBinding;
  readonly dailyGrant?: DailyRecallBinding;
  readonly externalKnowledgeWindow?: DailyExternalKnowledgeWindow;
}

export type DecisionQualificationProfileLoader = (
  env: Readonly<Record<string, string | undefined>>,
) => DecisionCurrentQualification;

export interface DecisionServerOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** 只读报告预览模式：仅挂载 /health 与 /reports，不挂载终审写路由、不打开业务库。 */
  readonly readOnlyPreview?: boolean;
  readonly host?: string;
  readonly port?: number;
  readonly ticketTtlSeconds?: number;
  readonly deliveryDir?: string;
  readonly now?: () => Date;
  readonly resolveApprover?: () => string;
  /** 临时验收入口的逐请求复核钩子；抛错即拒绝请求。 */
  readonly requestGuard?: () => void | Promise<void>;
  /** 仅测试/受控入口注入的当前合成资格加载器；002 合成批次无此守卫时 Fail-Closed。 */
  readonly qualificationProfileLoader?: DecisionQualificationProfileLoader;
}

export interface DecisionServerHandle {
  readonly host: string;
  readonly port: number;
  readonly baseUrl: string;
  readonly close: () => Promise<void>;
}

export interface DecisionApiSuccess {
  readonly ok: true;
  readonly approval: RecallApprovalRecord;
  readonly halt_agent: boolean;
  readonly next_step: string;
}

export interface DecisionApiFailure {
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
}
