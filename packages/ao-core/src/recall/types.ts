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

export interface SyntheticRecallBinding {
  readonly synthetic_only: true;
  readonly synthetic_run_id: string;
  readonly fixture_manifest_sha256: string;
  readonly snapshot_id: 'SNAP-202611-002';
  readonly snapshot_contract_version: '1.2.2';
  readonly snapshot_contract_sha256: string;
  readonly consumption_contract_version: '1.3.1';
  readonly consumption_contract_sha256: string;
  readonly processing_version: 'member-monthly-snapshot-v2';
  readonly dka_tag: string;
  readonly dka_commit: string;
  readonly dka_anchors: readonly {
    readonly entry_id: string;
    readonly version: string;
    readonly role: string;
    readonly sha256: string;
  }[];
  readonly doa_base_version: '0.2.0-draft';
  readonly doa_monthly_version: '0.3.0-draft';
  readonly doa_extension_sha256: string;
  readonly build_digest: string;
  readonly exclusion_policy_sha256: string;
  readonly decisions_digest: string;
  readonly allowed_actions: readonly string[];
  readonly expires_at: string;
  readonly revocation_state: 'active' | 'revoked';
}

export interface DailyRecallBinding {
  readonly binding_kind: 'daily_formal_v1';
  readonly grant_id: string;
  readonly issuer_id: string;
  readonly key_id: string;
  readonly authority_ref: string;
  readonly snapshot_id: 'SNAP-202611-002';
  readonly snapshot_contract_version: '1.2.2';
  readonly snapshot_contract_sha256: string;
  readonly consumption_contract_version: '1.3.1';
  readonly consumption_contract_sha256: string;
  readonly processing_version: 'member-monthly-snapshot-v2';
  readonly coverage_min_month: '2024-01';
  readonly coverage_max_month: '2026-11';
  readonly dda_manifest_sha256: string;
  readonly dka_tag: string;
  readonly dka_commit: string;
  readonly dka_anchors: readonly {
    readonly entry_id: string;
    readonly version: string;
    readonly role: string;
    readonly sha256: string;
  }[];
  readonly doa_base_version: '0.2.0-draft';
  readonly doa_monthly_version: '0.3.0-draft';
  readonly doa_base_sha256: string;
  readonly doa_extension_sha256: string;
  readonly doa_shape_sha256: string;
  readonly doa_lock_sha256: string;
  readonly candidate_manifest_sha256: string;
  readonly release_manifest_sha256: string;
  readonly release_sha256_file_digest: string;
  readonly release_lock_sha256: string;
  readonly build_digest: string;
  readonly config_sha256: string;
  readonly runtime_db_path_sha256: string;
  readonly allowed_store_codes: readonly string[];
  readonly allowed_actions: readonly string[];
  readonly allowed_tools: readonly string[];
  readonly list_purpose: 'operational_candidate_list';
  readonly exclusion_source_sha256: string;
  readonly exclusion_decisions_digest: string;
  readonly valid_from: string;
  readonly expires_exclusive?: string;
  readonly term_type?: 'until_revoked';
  readonly continuation?: DailyGrantContinuation;
  readonly revocation_state: 'active' | 'revoked';
}

export interface DailyGrantContinuation {
  readonly predecessor_grant_id: string;
  readonly predecessor_qualification_sha256: string;
  readonly predecessor_binding_sha256: string;
  readonly predecessor_expires_exclusive: string;
}

export interface DailyExternalKnowledgeWindow {
  readonly valid_from: string;
  readonly expires_exclusive: string;
}

export interface C02IsolatedPreviewBinding {
  readonly binding_kind: 'c02_isolated_preview_v1';
  readonly work_order_id: 'G03-WB-01/002-C02';
  readonly purpose: 'single_isolated_real_operational_candidate_preview';
  readonly daily_use: false;
  readonly reusable: false;
  readonly grant_id: string;
  readonly run_id: string;
  readonly issuer_id: string;
  readonly key_id: string;
  readonly authority_ref: string;
  readonly snapshot_id: 'SNAP-202611-002';
  readonly snapshot_contract_version: '1.2.2';
  readonly snapshot_contract_sha256: string;
  readonly consumption_contract_version: '1.3.1';
  readonly consumption_contract_sha256: string;
  readonly processing_version: 'member-monthly-snapshot-v2';
  readonly coverage_min_month: '2024-01';
  readonly coverage_max_month: '2026-11';
  readonly dda_manifest_sha256: string;
  readonly dka_tag: string;
  readonly dka_commit: string;
  readonly dka_anchors: readonly {
    readonly entry_id: string;
    readonly version: string;
    readonly role: string;
    readonly sha256: string;
  }[];
  readonly doa_base_version: '0.2.0-draft';
  readonly doa_monthly_version: '0.3.0-draft';
  readonly doa_base_sha256: string;
  readonly doa_extension_sha256: string;
  readonly doa_shape_sha256: string;
  readonly doa_lock_sha256: string;
  readonly doa_purpose_scope_sha256: string;
  readonly candidate_manifest_sha256: string;
  readonly release_manifest_sha256: string;
  readonly release_sha256_file_digest: string;
  readonly release_lock_sha256: string;
  readonly build_digest: string;
  readonly config_sha256: string;
  readonly runtime_db_path_sha256: string;
  readonly allowed_store_code_sha256: string;
  readonly stat_month: '2026-10';
  readonly max_observation_month: '2026-10';
  readonly bucket: 'B2';
  readonly activity_tier: 'all';
  readonly holdout_ratio: 0.2;
  readonly max_runs: 1;
  readonly max_previews: 1;
  readonly max_token_writes: 1;
  readonly allowed_actions: readonly ['read', 'batch_preview'];
  readonly allowed_tools: readonly string[];
  readonly list_purpose: 'operational_candidate_list';
  readonly c01_summary_sha256: string;
  readonly exclusion_source_sha256: string;
  readonly exclusion_decisions_digest: string;
  readonly valid_from: string;
  readonly expires_exclusive: string;
  readonly revocation_state: 'active' | 'revoked';
}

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
  readonly synthetic_test_binding?: SyntheticRecallBinding;
  readonly daily_binding?: DailyRecallBinding;
  readonly c02_preview_binding?: C02IsolatedPreviewBinding;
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
