/**
 * `@ao/recall-decision` 公开结构化类型（零 Node 内置类型泄漏）。
 */
import type { RecallApprovalRecord, RecallWorkOrderStatus, UpstreamRef } from '@ao/core';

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

export interface DecisionServerOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly host?: string;
  readonly port?: number;
  readonly ticketTtlSeconds?: number;
  readonly deliveryDir?: string;
  readonly now?: () => Date;
  readonly resolveApprover?: () => string;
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
