import type { Traceability, TraceabilityInput } from '../traceability.js';

export type YearMonth = string;

export type RecallBucket = 'B0' | 'B1' | 'B2' | 'B3' | 'B4';

export type RecallActivityTier = 'high_freq_active' | 'other_member';

export type RecallActivityFilter = RecallActivityTier | 'all';

export type AnomalyRulingStatus = 'candidate' | 'excluded' | 'kept' | 'revoked';

export type RecallWorkOrderStatus = 'draft' | 'approved' | 'rejected' | 'export_requested' | 'reviewed';

export type RecallDataReadiness = 'full' | 'degraded' | 'proxy' | 'unsupported';

export type RecallAllowlistedMetric =
  | 'member_count'
  | 'recall_rate'
  | 'incremental_recall_rate'
  | 'returned_member_count'
  | 'prior_pool_count';

export interface RecallSnapshotMeta {
  readonly snapshot_id: string;
  readonly published: boolean;
  readonly quality_passed: boolean;
  readonly coverage_min_month: YearMonth;
  readonly coverage_max_month: YearMonth;
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
  readonly phone_anomaly_rate?: number;
  readonly baseline_anomaly_rate?: number;
}

export interface RecallMemberRecord {
  readonly member_key: string;
  readonly active_months: readonly YearMonth[];
  readonly first_order_date?: string | null;
  readonly latest_store_code?: string;
  readonly monthly_stores?: Readonly<Record<YearMonth, string>>;
  readonly reachable?: boolean;
}

export interface UpstreamRef {
  readonly taskCode: string;
  readonly handoffSequence: number;
  readonly briefVersion: number;
  readonly handoffId?: string;
}

export interface RecallKernelDeps {
  readonly traceability: TraceabilityInput;
  readonly now?: () => Date;
}

export interface OriginMatrixInput {
  readonly snapshot: RecallSnapshotMeta;
  readonly start_mode: 'fixed' | 'rolling';
  readonly start_month?: YearMonth;
  readonly rolling_months?: number;
  readonly analysis_months: readonly YearMonth[];
  readonly store_codes?: readonly string[];
  readonly members: readonly RecallMemberRecord[];
  readonly requested_metrics?: readonly string[];
}

export interface OriginAssignment {
  readonly member_key: string;
  readonly origin_type: 'recent_history_month' | 'pre_start_history' | 'pure_new' | 'pending_verification';
  readonly origin_month?: YearMonth;
  readonly first_order_date: string | null;
}

export interface OriginSourceEntry {
  readonly category: string;
  readonly count: number;
  readonly share: number;
}

export interface OriginMatrixRow {
  readonly analysis_month: YearMonth;
  readonly start_month: YearMonth;
  readonly matrix_status: 'verified' | 'pending_review';
  readonly total_members: number;
  readonly identity_check: 'pass';
  readonly sources: readonly OriginSourceEntry[];
  readonly assignments: readonly OriginAssignment[];
  readonly reserved_month_cells: Readonly<Record<YearMonth, null>>;
}

export interface OriginMatrixResult {
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
  readonly data_readiness: RecallDataReadiness;
  readonly rows: readonly OriginMatrixRow[];
}

export interface DormantPoolInput {
  readonly snapshot: RecallSnapshotMeta;
  readonly stat_month: YearMonth;
  readonly store_codes?: readonly string[];
  readonly members: readonly RecallMemberRecord[];
  readonly exclude_unconfirmed_candidates?: boolean;
  readonly requested_metrics?: readonly string[];
}

export interface DormantAssignment {
  readonly member_key: string;
  readonly r_months: number | null;
  readonly bucket: RecallBucket | null;
  readonly coverage_status: 'sufficient' | 'insufficient' | 'restricted_pre_2026_01';
  readonly activity_tier: RecallActivityTier;
  readonly latest_store_code: string | null;
  readonly critical_warning: boolean;
}

export interface DormantBucketSummary {
  readonly bucket: RecallBucket;
  readonly pool_status: 'available' | 'no_pool' | 'pending';
  readonly current_pool_count: number;
  readonly prior_pool_count: number;
  readonly returned_count: number;
  readonly recall_rate: number | null;
}

export interface CriticalWarningItem {
  readonly member_key: string;
  readonly r_months: 3 | 6 | 12;
  readonly current_bucket: RecallBucket;
  readonly next_bucket: RecallBucket;
  readonly latest_store_code: string | null;
}

export interface DormantPoolResult {
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
  readonly stat_month: YearMonth;
  readonly data_readiness: RecallDataReadiness;
  readonly pending_review_count: number;
  readonly assignments: readonly DormantAssignment[];
  readonly pools: readonly DormantBucketSummary[];
  readonly critical_warnings: readonly CriticalWarningItem[];
}

export interface AnomalyCandidate {
  readonly member_key: string;
  readonly active_months_in_window: number;
  readonly latest_store_code: string | null;
  readonly status: AnomalyRulingStatus;
}

export interface AnomalyRulingRecord {
  readonly ruling_id: string;
  readonly member_key: string;
  readonly status: Exclude<AnomalyRulingStatus, 'candidate'>;
  readonly actor: string;
  readonly reason: string;
  readonly stat_month: YearMonth;
  readonly dka_default_threshold: number;
  readonly actual_threshold: number;
  readonly ruled_at: string;
}

export interface ConfigAuditRecord {
  readonly config_audit_id: string;
  readonly key: string;
  readonly dka_default_value: number;
  readonly actual_value: number;
  readonly config_version: string;
  readonly actor: string;
  readonly reason: string;
  readonly updated_at: string;
}

export interface BatchSegmentSpec {
  readonly store_code: string;
  readonly bucket: Exclude<RecallBucket, 'B0'>;
  readonly activity_tier: RecallActivityFilter;
}

export interface BatchStratumSummary {
  readonly store_code: string;
  readonly bucket: Exclude<RecallBucket, 'B0'>;
  readonly eligible_count: number;
  readonly treatment_count: number;
  readonly control_count: number;
  readonly no_lift: boolean;
}

export interface RecallWorkOrderSummary {
  readonly code: string;
  readonly store_code: string;
  readonly status: RecallWorkOrderStatus;
  readonly treatment_count: number;
}

export interface PreviewBatchInput {
  readonly snapshot: RecallSnapshotMeta;
  readonly stat_month: YearMonth;
  readonly seed?: string;
  readonly holdout_ratio?: number;
  readonly segments: readonly BatchSegmentSpec[];
  readonly members: readonly RecallMemberRecord[];
  readonly requested_metrics?: readonly string[];
  readonly ttl_seconds?: number;
}

export interface PreviewBatchData {
  readonly run_id: string;
  readonly gate_token: string;
  readonly expires_at: string;
  readonly stat_month: YearMonth;
  readonly seed: string;
  readonly holdout_ratio: number;
  readonly summary_digest: string;
  readonly strata: readonly BatchStratumSummary[];
  readonly total_treatment_count: number;
  readonly total_control_count: number;
  readonly data_readiness: RecallDataReadiness;
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
}

export interface IssueBatchInput {
  readonly run_id: string;
  readonly gate_token: string;
  readonly snapshot: RecallSnapshotMeta;
  readonly stat_month: YearMonth;
  readonly seed: string;
  readonly holdout_ratio?: number;
  readonly segments: readonly BatchSegmentSpec[];
  readonly members: readonly RecallMemberRecord[];
  readonly upstream_ref?: UpstreamRef;
}

export interface IssueBatchData {
  readonly run_id: string;
  readonly batch_id: string;
  readonly approval_ticket: string;
  readonly decision_url_path: string;
  readonly summary_digest: string;
  readonly status: RecallWorkOrderStatus;
  readonly strata: readonly BatchStratumSummary[];
  readonly work_orders: readonly RecallWorkOrderSummary[];
  readonly upstream_ref: UpstreamRef | null;
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
}

export interface HumanDecisionInput {
  readonly approval_ticket: string;
  readonly decision: 'approved' | 'rejected';
  readonly approver_id: string;
  readonly expected_summary_digest: string;
  readonly reject_note?: string;
}

export interface RecallApprovalRecord {
  readonly approval_id: string;
  readonly approval_ticket: string;
  readonly batch_id: string;
  readonly status: 'approved' | 'rejected';
  readonly approver_id: string;
  readonly summary_digest: string;
  readonly reject_note: string | null;
  readonly decided_at: string;
}

export interface ExportBatchInput {
  readonly run_id: string;
  readonly gate_token: string;
  readonly batch_id: string;
  readonly dka_entry_versions: string;
  readonly skill_version: string;
  readonly inject_member_keys_for_guard_check?: readonly string[];
}

export interface ExportedRequestFile {
  readonly rc_code: string;
  readonly store_code: string;
  readonly path: string;
  readonly treatment_count: number;
  readonly sha256: string;
}

export interface ExportBatchData {
  readonly batch_id: string;
  readonly status: RecallWorkOrderStatus;
  readonly export_files: readonly ExportedRequestFile[];
}

export interface StoredBatchRecord {
  readonly batch_id: string;
  readonly run_id: string;
  readonly snapshot_id: string;
  readonly stat_month: YearMonth;
  readonly seed: string;
  readonly holdout_ratio: number;
  readonly params_digest: string;
  readonly summary_digest: string;
  readonly status: RecallWorkOrderStatus;
  readonly approval_ticket: string;
  readonly strata: readonly BatchStratumSummary[];
  readonly work_orders: readonly RecallWorkOrderSummary[];
  readonly treatment_by_store: Readonly<Record<string, readonly string[]>>;
  readonly treatment_member_keys: readonly string[];
  readonly control_member_keys: readonly string[];
  readonly upstream_ref: UpstreamRef | null;
  readonly traceability: Traceability;
  readonly created_at: string;
}

export interface StratumReviewInput {
  readonly store_code: string;
  readonly bucket: Exclude<RecallBucket, 'B0'>;
  readonly treatment_count: number;
  readonly control_count: number;
  readonly treatment_returned: number;
  readonly control_returned: number;
  readonly historical_p0: number | null;
}

export type SampleTier = 'insufficient_sample' | 'empty_arm' | 'exploratory' | 'decision_grade';

export interface StratumReviewResult {
  readonly store_code: string;
  readonly bucket: Exclude<RecallBucket, 'B0'>;
  readonly treatment_count: number;
  readonly control_count: number;
  readonly treatment_returned: number;
  readonly control_returned: number;
  readonly treatment_rate: number | null;
  readonly control_rate: number | null;
  readonly lift_pp: number | null;
  readonly p_value: number | null;
  readonly statistically_significant: boolean | null;
  readonly required_treatment: number | null;
  readonly required_control: number | null;
  readonly sample_tier: SampleTier;
  readonly disclosure: string;
}

export interface ReviewBatchInput {
  readonly batch_id: string;
  readonly issue_snapshot_id: string;
  readonly review_snapshot: RecallSnapshotMeta;
  readonly stat_month: YearMonth;
  readonly strata_outcomes: readonly StratumReviewInput[];
  readonly requested_metrics?: readonly string[];
}

export interface ReviewBatchData {
  readonly batch_id: string;
  readonly issue_snapshot_id: string;
  readonly review_snapshot_id: string;
  readonly observation_month: YearMonth;
  readonly locked: true;
  readonly strata: readonly StratumReviewResult[];
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
}
