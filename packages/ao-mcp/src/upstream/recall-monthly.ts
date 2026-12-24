/**
 * G03-WB-01 第二阶段：002 未激活日常只读候选资格（daily_read_only_candidate，phase=2）。
 *
 * 只接受 DOA 交付根内固定原字节的日常候选资格附件；旧隔离附件、错摘要、过期、撤回、
 * 伪造状态、环境开关或测试信任根均不能授予放行。候选附件 effective_tools 为空，
 * 因此交付候选只允许静态校验与拒绝，不允许任何真实业务调用。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { deepFreeze } from '../schemas/upstream.js';
import { loadDkaRecallRules } from './dka-recall-loader.js';
import { parseDdaContract } from './contract.js';
import { isDailyExternalKnowledgeWindowActive, isRecall002C02PreviewBinding, isRecall002DailyBinding } from '@ao/core';
import type { DailyExternalKnowledgeWindow } from '@ao/core';
import type { C02IsolatedPreviewBinding, DailyRecallBinding, SyntheticRecallBinding } from '@ao/core';

export const MONTHLY_PACKAGE = 'SNAP-202611-002';
export const MONTHLY_QUALIFICATION_SHA256 =
  'e20a04d57f4f9fb1717b8fbd73fcac4b7148a25f9369fdaffb2bf7c53aa7feaf';
export const DAILY_CANDIDATE_QUALIFICATION_SHA256 = MONTHLY_QUALIFICATION_SHA256;
export const QUALIFICATION_PATH_ENV = 'AO_RECALL_QUALIFICATION_PATH';
export const HANDOVER_ROOT_ENV = 'AO_G03_HANDOVER_ROOT';

/** 资格附件 proposed_read_only 的六项拟用只读工具（非当前生效工具）。 */
export const PROPOSED_READ_ONLY_TOOLS = Object.freeze([
  'dda_get_member_snapshot_meta',
  'dka_get_recall_rules',
  'dda_search_stores',
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_diagnosis_report',
] as const);
export const MONTHLY_READ_TOOLS = PROPOSED_READ_ONLY_TOOLS;

export const SNAPSHOT_ANALYSIS_DISCLOSURE =
  '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。';

const MONTHLY_UNSUPPORTED_EXPECTED = Object.freeze([
  'transaction_amount', 'refund', 'coupon_redemption', 'roi',
]);
const EXPECTED_DOA_FILES = Object.freeze([
  'contracts/domain-ontology-contract-v1.json',
  'ontology/validation/member-recall-shapes.json',
  'contracts/recall-monthly-v1.json',
  'contracts/recall-monthly-locks.json',
  'ontology/validation/recall-monthly-shapes.json',
]);
const EXPECTED_DAILY_TRIPLE_MONTHS = Object.freeze([
  '2026-04', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
]);
const EXPECTED_DENIED_ACTIONS = Object.freeze([
  'batch_preview', 'issue', 'approval', 'export', 'delivery_pack', 'review_run', 'review_get',
  'outreach', 'identity_merge', 'rewrite_history', 'anomaly_review', 'execution_reuse',
  'historical_net_count', 'contactable_count',
]);
const REQUIRED_ACTIVATION_ITEMS = Object.freeze([
  'separate_authorized_release_lock', 'DDA_DKA_DOA_G_UP', 'independent_review',
  'AO_PMA_acceptance', 'explicit_user_switch_authorization',
  'separate_real_data_acceptance_authorization_and_pass', 'independent_release_and_environment_pin',
  'approved_gap_semantics', 'approved_remote_boundary', 'verified_isolation_and_rollback',
]);

interface QualificationAnchor {
  readonly entry_id: string;
  readonly version: string;
  readonly role: string;
  readonly sha256: string;
}

interface Qualification {
  readonly work_item: string;
  readonly version: string;
  readonly phase: number;
  readonly product: string;
  readonly status: 'daily_read_only_candidate' | 'temporary_acceptance_only' | 'daily_formal_granted' | 'c02_isolated_preview_granted';
  readonly daily_use: boolean;
  readonly business_writes: boolean;
  readonly default: 'deny';
  readonly on_mismatch: string;
  readonly on_revocation: string;
  readonly metric_denial: string;
  readonly consumption: {
    readonly version: string;
    readonly sha256: string;
    readonly schema_migration: string;
    readonly declared_gaps: readonly string[];
  };
  readonly snapshot: {
    readonly snapshot_id: string;
    readonly contract_version: string;
    readonly processing_version: string;
    readonly manifest_sha256: string;
    readonly coverage_min_month: string;
    readonly coverage_max_month: string;
  };
  readonly snapshot_contract_sha256: string;
  readonly knowledge: {
    readonly binding_path: string;
    readonly binding_sha256: string;
    readonly release_tag: string;
    readonly commit: string;
    readonly anchors: readonly QualificationAnchor[];
    readonly valid_from: string;
    readonly expires_exclusive: string;
  };
  readonly base_version: string;
  readonly extension_version: string;
  readonly doa: Readonly<Record<string, string>>;
  readonly required_checks: readonly string[];
  readonly monthly_unsupported: readonly string[];
  readonly metric_policy: string;
  readonly store_search: {
    readonly quality_passed: boolean;
    readonly disclose_manual_review_required: boolean;
  };
  readonly store_subset: {
    readonly require_standard_code: boolean;
    readonly origin_and_report: string;
    readonly dormant_pool: string;
  };
  readonly identity_gap: {
    readonly policy_id: string;
    readonly action: string;
    readonly detection_start_month: string;
    readonly all_stores_unfiltered_no_exclusions: boolean;
    readonly store_subset_exception: boolean;
    readonly require_exact_monthly_tuple_set: boolean;
    readonly reject_active_before_first_order: boolean;
    readonly preserve_original_conflicts: boolean;
    readonly unknown_first_order_conflict: string;
    readonly no_proven_previous_activity: string;
    readonly count_pending_once: boolean;
    readonly disclose_and_degrade_if_pending: boolean;
    readonly evidence: Readonly<Record<string, string>>;
    readonly reference_policy_id: string;
    readonly reference_status: string;
    readonly reference_authorization: string;
    readonly reference_use: string;
    readonly require_new_release_scope: boolean;
    readonly triple_order: readonly string[];
    readonly allowed_triples: readonly (readonly [string, string, string])[];
    readonly detection: string;
    readonly matching: string;
    readonly first_active_equals_T: string;
    readonly previous_activity: string;
    readonly prohibit: readonly string[];
    readonly dormant_pool_exception: boolean;
  };
  readonly dormant_pool: { readonly no_future_data: boolean; readonly balance: string };
  readonly report: {
    readonly include_anomaly: boolean;
    readonly validate_before_output: boolean;
    readonly output: string;
    readonly no_scripts: boolean;
    readonly no_pii: boolean;
    readonly loopback_preview_only: boolean;
    readonly require_dual_version_trace: boolean;
    readonly disclose_pending_and_gaps: boolean;
  };
  readonly anomaly_review: {
    readonly enabled: boolean;
    readonly separate_evidence: readonly string[];
  };
  readonly denied_actions: readonly string[];
  readonly daily_activation_requires: readonly string[];
  readonly stop_if: readonly string[];
  readonly real_data_access: false;
  readonly activated: false;
  readonly valid_from: string;
  readonly expires_exclusive: string;
  readonly timezone: string;
  readonly snapshot_schema_migration: string;
  readonly reference_only: Readonly<Record<string, string>>;
  readonly proposed_read_only: readonly string[];
  readonly effective_tools: readonly string[];
  readonly candidate_use: string;
  readonly synthetic_test: string;
  readonly activation: {
    readonly candidate_is_authority: boolean;
    readonly candidate_mutation_permitted: boolean;
    readonly requires_separate_approved_release_lock: boolean;
    readonly required_release_bindings: readonly string[];
    readonly check_before_every_call: boolean;
    readonly reject_unknown_authority: boolean;
    readonly reject_as_grant: readonly string[];
    readonly never_inherit_authority: boolean;
  };
  readonly analysis_basis: {
    readonly scope: string;
    readonly inherit_historical_exclusions: boolean;
    readonly inherit_historical_anomaly_decisions: boolean;
    readonly alter_existing_rulings: boolean;
    readonly existing_global_exclusions_remain_effective: boolean;
    readonly allow_execution_reuse: boolean;
    readonly disclose_on: readonly string[];
    readonly disclosure: string;
    readonly if_historical_net_required: string;
  };
}

interface Property {
  'sh:path': string;
  'sh:hasValue'?: string;
  'sh:in'?: { '@list': string[] };
  'sh:node'?: { 'sh:property': Property[] };
}
interface MonthlyShape {
  'sh:property': Property[];
  'sh:xone': { '@list': { 'sh:property': Property[] }[] };
}

export interface MonthlyQualificationReceipt {
  readonly status: 'daily_read_only_candidate' | 'temporary_acceptance_only' | 'daily_formal_granted' | 'c02_isolated_preview_granted';
  readonly daily_use: boolean;
  readonly business_writes: boolean;
  readonly qualification_version: string;
  readonly qualification_sha256: string;
  readonly package_id: string;
  readonly snapshot_contract_version: string;
  readonly snapshot_contract_sha256: string;
  readonly processing_version: string;
  readonly manifest_sha256: string;
  readonly dda_contract_version: string;
  readonly schema_migration: string;
  readonly contract_sha256: string;
  readonly declared_gaps: readonly string[];
  readonly monthly_unsupported: readonly string[];
  readonly doa_contract_version: string;
  readonly base_contract_version: string;
  readonly extension_sha256: string;
  readonly shape_sha256: string;
  readonly dka_tag: string;
  readonly dka_commit: string;
  readonly candidate_use: 'static_validation_only' | 'synthetic_test_only' | 'temporary_acceptance_only' | 'daily_formal_granted' | 'c02_isolated_preview_granted';
  readonly effective_tools: readonly string[];
  readonly proposed_read_only: readonly string[];
  readonly activated: boolean;
  readonly real_data_access: boolean;
  readonly valid_from: string;
  readonly expires_exclusive?: string;
}

export interface MonthlyGapPolicy {
  readonly id: string;
  readonly sha256: string;
  readonly triples: readonly (readonly [string, string, string])[];
}

export interface MonthlyAnalysisBasis {
  readonly scope: string;
  readonly disclosure: string;
  readonly inherit_historical_exclusions: boolean;
  readonly inherit_historical_anomaly_decisions: boolean;
  readonly alter_existing_rulings: boolean;
  readonly existing_global_exclusions_remain_effective: boolean;
  readonly allow_execution_reuse: boolean;
}

export interface AcceptanceProfileBinding {
  readonly permit_sha256: string;
  readonly window_id: string;
  readonly run_id: string;
  readonly purpose: string;
  readonly authority_id: string;
  readonly evidence_root: string;
  readonly valid_from: string;
  readonly valid_to: string;
}

export interface MonthlyProfile {
  readonly receipt: MonthlyQualificationReceipt;
  readonly acceptance?: AcceptanceProfileBinding;
  readonly syntheticTest?: SyntheticRecallBinding;
  readonly dailyGrant?: DailyRecallBinding;
  readonly externalKnowledgeWindow?: DailyExternalKnowledgeWindow;
  readonly c02PreviewGrant?: C02IsolatedPreviewBinding;
  readonly snapshot: {
    readonly snapshot_id: string;
    readonly contract_version: string;
    readonly processing_version: string;
    readonly coverage_min_month: string;
    readonly coverage_max_month: string;
    readonly manifest_sha256: string;
  };
  readonly metricIds: readonly string[];
  readonly identityGap: MonthlyGapPolicy;
  readonly allowedTools: readonly string[];
  readonly proposedTools: readonly string[];
  readonly analysisBasis: MonthlyAnalysisBasis;
  readonly readOnlyLimits?: { readonly store_search_max: number };
}

function requireMatch(ok: unknown): asserts ok {
  if (!ok) throw new Error('002 日常候选资格、契约、快照或知识证据不匹配');
}

function digest(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function pinnedText(path: string, sha256: string): string {
  const bytes = readFileSync(path);
  requireMatch(digest(bytes) === sha256);
  return bytes.toString('utf8');
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function equalList(value: unknown, expected: readonly string[]): boolean {
  return Array.isArray(value) && value.length === expected.length &&
    expected.every((v, i) => value[i] === v);
}

function equalSet(value: unknown, expected: readonly string[]): boolean {
  return Array.isArray(value) && value.length === expected.length &&
    new Set(value).size === expected.length && expected.every((v) => value.includes(v));
}

export function equalGaps(value: unknown, expected: readonly string[]): boolean {
  return equalSet(value, expected);
}

function assertSafeRelative(rel: string): void {
  requireMatch(typeof rel === 'string' && rel !== '' && !isAbsolute(rel) && !rel.split('/').includes('..'));
}

function pinnedInside(root: string, rel: string, sha256: string): string {
  assertSafeRelative(rel);
  const full = resolve(root, rel);
  requireMatch(isInside(root, full));
  return pinnedText(full, sha256);
}

function todayInShanghai(now: Date): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

/** 校验日常候选资格原字节、三仓引用摘要、有效期与范围，返回候选只读画像。 */
export function loadMonthlyProfile(env: Readonly<Record<string, string | undefined>>, now: Date = new Date()): MonthlyProfile {
  const doa = env['DOA_ROOT']?.trim();
  const dka = env['DKA_ROOT']?.trim();
  const dda = env['DDA_CONTRACT_PATH']?.trim();
  const handover = env[HANDOVER_ROOT_ENV]?.trim();
  const qpath = env[QUALIFICATION_PATH_ENV]?.trim();
  requireMatch(
    doa && dka && dda && handover && qpath &&
      [doa, dka, dda, handover, qpath].every(isAbsolute),
  );
  const handoverRoot = resolve(handover);
  const qualificationPath = resolve(qpath);
  requireMatch(isInside(handoverRoot, qualificationPath));

  const qualificationBytes = readFileSync(qualificationPath);
  requireMatch(digest(qualificationBytes) === MONTHLY_QUALIFICATION_SHA256);
  const q = JSON.parse(qualificationBytes.toString('utf8')) as Qualification;

  const expectedChecks = [
    'independent_digest_pin', 'validate_original_verification_only_assets',
    'all_sources_same_on_both_servers', 'valid_knowledge_tag_commit_dates_hashes',
    'exact_contract_and_schema', 'snapshot_published_quality_passed',
    'verify_manifest_and_all_table_hashes', 'current_authority_not_revoked',
    'no_rehearsal_grant_inheritance', 'no_other_snapshot', 'no_private_output',
    'no_production_connection', 'exact_discovery_and_dispatch_scope',
    'separate_recall_store_no_production_fallback', 'no_legacy_approval_or_export_access',
    'only_explicit_verified_read_only_loopback_preview_not_18799',
    'disclose_snapshot_basis_on_all_aggregates', 'no_real_input_under_candidate',
    'no_credential_or_private_path_in_output',
  ];
  requireMatch(
    q.work_item === 'G03-WB-01' && q.version === '0.2.0-draft' && q.phase === 2 &&
      q.product === 'AO-Headless' && q.status === 'daily_read_only_candidate' &&
      q.daily_use === false && q.business_writes === false && q.default === 'deny' &&
      q.on_mismatch === 'deny' && q.on_revocation === 'stop_affected_use' &&
      q.metric_denial === 'CAPABILITY_GAP_BLOCKED' &&
      q.metric_policy === 'require_pinned_monthly_shape_and_tool_scope' &&
      q.consumption.version === '1.3.1' && q.consumption.schema_migration === '011' &&
      equalGaps(q.consumption.declared_gaps, ['coupon_redemption', 'inventory_availability']) &&
      q.snapshot.snapshot_id === MONTHLY_PACKAGE && q.snapshot.contract_version === '1.2.2' &&
      q.snapshot.processing_version === 'member-monthly-snapshot-v2' &&
      q.snapshot.coverage_min_month === '2024-01' && q.snapshot.coverage_max_month === '2026-11' &&
      q.knowledge.release_tag === 'member-recall-2026.12.14' &&
      q.knowledge.commit === 'e67960461e39c32a46ec37e7266a20c35f7d97cc' &&
      q.knowledge.anchors.length === 4 &&
      q.base_version === '0.2.0-draft' && q.extension_version === '0.3.0-draft' &&
      equalSet(q.monthly_unsupported, MONTHLY_UNSUPPORTED_EXPECTED) &&
      equalList(q.proposed_read_only, PROPOSED_READ_ONLY_TOOLS) &&
      equalList(q.effective_tools, []) && q.candidate_use === 'static_validation_only' &&
      q.real_data_access === false && q.activated === false &&
      q.timezone === 'Asia/Shanghai' && q.snapshot_schema_migration === '009' &&
      q.store_search.quality_passed === true &&
      q.store_search.disclose_manual_review_required === true &&
      q.store_subset.require_standard_code === true &&
      q.store_subset.origin_and_report === 'deny_on_any_first_order_conflict' &&
      q.store_subset.dormant_pool === 'standard_rules_without_gap_exception' &&
      q.dormant_pool.no_future_data === true &&
      q.dormant_pool.balance === 'B0+B1+B2+B3+B4+pending_review_count=total_members' &&
      q.report.include_anomaly === false && q.report.validate_before_output === true &&
      q.report.output === 'isolated_local_html_only' && q.report.no_scripts === true &&
      q.report.no_pii === true && q.report.loopback_preview_only === true &&
      q.report.require_dual_version_trace === true && q.report.disclose_pending_and_gaps === true &&
      q.anomaly_review.enabled === false &&
      equalSet(q.denied_actions, EXPECTED_DENIED_ACTIONS) &&
      REQUIRED_ACTIVATION_ITEMS.every((a) => q.daily_activation_requires.includes(a)) &&
      q.stop_if.includes('permission_drift') && q.stop_if.includes('activation_missing') &&
      equalSet(q.required_checks, expectedChecks) &&
      q.activation.candidate_is_authority === false &&
      q.activation.candidate_mutation_permitted === false &&
      q.activation.requires_separate_approved_release_lock === true &&
      q.activation.check_before_every_call === true &&
      q.activation.reject_unknown_authority === true &&
      q.activation.never_inherit_authority === true &&
      q.activation.reject_as_grant.includes('old_isolated_candidate') &&
      q.activation.reject_as_grant.includes('synthetic') &&
      q.activation.reject_as_grant.includes('environment_flag') &&
      q.activation.reject_as_grant.includes('request_flag') &&
      q.activation.reject_as_grant.includes('candidate_alone') &&
      q.reference_only['G03-WB-01-第一阶段/DOA/recall-002-readonly.json'] !== undefined &&
      q.reference_only['G03-WB-01-日常切换准备/002日常只读切换方案-v0.2.md'] !== undefined &&
      Object.keys(q.doa).length === EXPECTED_DOA_FILES.length &&
      EXPECTED_DOA_FILES.every((k) => typeof q.doa[k] === 'string') &&
      q.snapshot.manifest_sha256 === '9569246d79ad9b8a6b2c9c15c01b6c5b94ad3d1828fa23a63405d7bc2ed688d6',
  );

  const gap = q.identity_gap;
  requireMatch(
    gap.policy_id === 'G03-WB-01-002-snapshot-analysis-candidate' &&
      gap.action === 'origin_matrix' && gap.detection_start_month === '2024-01' &&
      gap.all_stores_unfiltered_no_exclusions === true && gap.store_subset_exception === false &&
      gap.require_exact_monthly_tuple_set === true && gap.reject_active_before_first_order === true &&
      gap.preserve_original_conflicts === true &&
      gap.unknown_first_order_conflict === 'FIRST_ORDER_CONFLICT_BLOCKED' &&
      gap.no_proven_previous_activity === 'pending_verification' &&
      gap.count_pending_once === true && gap.disclose_and_degrade_if_pending === true &&
      gap.reference_policy_id === 'G03-002-identity-gap' &&
      gap.reference_status === 'verification_only' &&
      gap.reference_authorization === 'isolated_local_replay_only' &&
      gap.reference_use === 'fact_and_constraint_evidence_only' &&
      gap.require_new_release_scope === true &&
      equalList(gap.triple_order, ['analysis_month', 'first_order_month', 'first_active_month']) &&
      gap.detection === 'full_history_from_coverage_start_independent_of_display_window' &&
      gap.matching === 'exact_distinct_triples_per_analysis_month' &&
      gap.first_active_equals_T === 'pending_verification' &&
      gap.previous_activity === 'latest_actual_before_T_same_source_same_member' &&
      gap.dormant_pool_exception === false &&
      Array.isArray(gap.allowed_triples) && gap.allowed_triples.length === 9 &&
      new Set(gap.allowed_triples.map((t) => t[0])).size === 7 &&
      equalSet([...new Set(gap.allowed_triples.map((t) => t[0]))], [...EXPECTED_DAILY_TRIPLE_MONTHS]) &&
      gap.prohibit.includes('earlier_active_than_first_order') &&
      gap.prohibit.includes('unknown_or_missing_tuple') &&
      gap.prohibit.includes('L2_override') &&
      gap.prohibit.includes('production_switch'),
  );
  const tripleRe = /^\d{4}-(0[1-9]|1[0-2])$/;
  const triples = gap.allowed_triples.map((item) => {
    requireMatch(Array.isArray(item) && item.length === 3 &&
      item.every((v) => typeof v === 'string' && tripleRe.test(v)));
    return Object.freeze([item[0], item[1], item[2]] as [string, string, string]);
  });

  const basis = q.analysis_basis;
  requireMatch(
    basis.scope === 'SNAP-202611-002_snapshot_statistics_only' &&
      basis.inherit_historical_exclusions === false &&
      basis.inherit_historical_anomaly_decisions === false &&
      basis.alter_existing_rulings === false &&
      basis.existing_global_exclusions_remain_effective === true &&
      basis.allow_execution_reuse === false &&
      equalList(basis.disclose_on, ['origin_matrix', 'dormant_pool', 'diagnosis_report', 'all_aggregates']) &&
      basis.disclosure === SNAPSHOT_ANALYSIS_DISCLOSURE &&
      basis.if_historical_net_required === 'stop_and_request_separate_review',
  );

  const today = todayInShanghai(now);
  requireMatch(
    today >= q.valid_from && today < q.expires_exclusive &&
      q.valid_from === '2026-12-20' && q.expires_exclusive === '2027-12-14' &&
      today >= q.knowledge.valid_from && today < q.knowledge.expires_exclusive &&
      q.knowledge.valid_from === '2026-12-14' && q.knowledge.expires_exclusive === '2027-12-14',
  );

  // 1) DOA 原始文件逐件固定摘要
  for (const rel of EXPECTED_DOA_FILES) {
    pinnedInside(doa, rel, q.doa[rel] ?? '');
  }
  const extension = JSON.parse(pinnedInside(doa, 'contracts/recall-monthly-v1.json',
    q.doa['contracts/recall-monthly-v1.json'] ?? '')) as Record<string, unknown>;
  requireMatch(
    extension['contract_id'] === 'recall-monthly' &&
      extension['version'] === q.extension_version &&
      extension['base_contract_version'] === q.base_version,
  );
  const shapeRef = extension['shape'] as { path?: string; sha256?: string } | undefined;
  const locksRef = extension['locks'] as { path?: string; sha256?: string } | undefined;
  const shapePath = shapeRef?.path ?? '';
  const locksPath = locksRef?.path ?? '';
  requireMatch(
    shapePath === 'ontology/validation/recall-monthly-shapes.json' &&
      shapeRef?.sha256 === q.doa[shapePath] &&
      locksPath === 'contracts/recall-monthly-locks.json' &&
      locksRef?.sha256 === q.doa[locksPath],
  );
  const lock = JSON.parse(pinnedInside(doa, locksPath, q.doa[locksPath] ?? '')) as {
    version: string; scope: string; status: string;
    snapshot: Record<string, string>;
    contracts: { version: string; sha256: string; declared_gaps: string[]; schema_migration: string }[];
    knowledge: Record<string, unknown>;
  };
  requireMatch(
    lock.version === q.extension_version && lock.scope === 'member_monthly_only' &&
      lock.status === 'verification_only' &&
      lock.snapshot['snapshot_id'] === q.snapshot.snapshot_id &&
      lock.snapshot['contract_version'] === q.snapshot.contract_version &&
      lock.snapshot['processing_version'] === q.snapshot.processing_version &&
      lock.snapshot['manifest_sha256'] === q.snapshot.manifest_sha256 &&
      lock.snapshot['coverage_min_month'] === q.snapshot.coverage_min_month &&
      lock.snapshot['coverage_max_month'] === q.snapshot.coverage_max_month &&
      lock.knowledge['release_tag'] === q.knowledge.release_tag &&
      lock.knowledge['commit'] === q.knowledge.commit &&
      lock.knowledge['valid_from'] === q.knowledge.valid_from &&
      lock.knowledge['expires_exclusive'] === q.knowledge.expires_exclusive &&
      lock.knowledge['binding_sha256'] === q.knowledge.binding_sha256,
  );
  const selectedContract = lock.contracts.find((c) => c.version === q.consumption.version);
  const publishedContract = lock.contracts.find((c) => c.version === q.snapshot.contract_version);
  requireMatch(
    selectedContract?.sha256 === q.consumption.sha256 &&
      selectedContract?.schema_migration === q.consumption.schema_migration &&
      equalGaps(selectedContract?.declared_gaps, q.consumption.declared_gaps) &&
      publishedContract?.sha256 === q.snapshot_contract_sha256 &&
      publishedContract?.schema_migration === '009',
  );

  const graph = JSON.parse(pinnedInside(doa, shapePath, q.doa[shapePath] ?? '')) as {
    '@graph': MonthlyShape[];
  };
  const shape = graph['@graph'][0] as MonthlyShape;
  const matches = shape['sh:xone']['@list'].filter((group) => {
    const props = group['sh:property'];
    const versions = props.find((p) => p['sh:path'] === 'doa:dda_contract_version');
    const gaps = props.flatMap((p) => p['sh:hasValue'] ?? []);
    return versions?.['sh:in']?.['@list'].includes(q.consumption.version) === true &&
      equalGaps(q.consumption.declared_gaps, gaps);
  });
  requireMatch(matches.length === 1);
  const metrics = shape['sh:property'].find((p) => p['sh:path'] === 'doa:metrics');
  const metricIds = metrics?.['sh:node']?.['sh:property'].find(
    (p) => p['sh:path'] === 'doa:metric_id',
  )?.['sh:in']?.['@list'];
  requireMatch(metricIds?.length === 5);

  // 2) DDA 消费契约原字节
  const contractBytes = readFileSync(dda);
  requireMatch(digest(contractBytes) === q.consumption.sha256);
  const contract = parseDdaContract(contractBytes.toString('utf8'));
  const contractRaw = JSON.parse(contractBytes.toString('utf8')) as Record<string, unknown>;
  requireMatch(
    contract.version === q.consumption.version &&
      contractRaw['schema_migration'] === q.consumption.schema_migration &&
      equalGaps(contract.declared_gaps, q.consumption.declared_gaps),
  );

  // 3) DKA 绑定、四锚点与规则标签
  pinnedInside(doa, q.knowledge.binding_path, q.knowledge.binding_sha256);
  const hashes = new Map<string, string>();
  const rules = loadDkaRecallRules({
    dkaRoot: dka,
    fs: {
      readFileSync(path) {
        const bytes = readFileSync(path);
        hashes.set(path, digest(bytes));
        return bytes.toString('utf8');
      },
    },
  });
  requireMatch(
    rules.source === 'real' && rules.dka_tag === q.knowledge.release_tag &&
      rules.anchors.length === q.knowledge.anchors.length &&
      q.knowledge.anchors.every((a) => {
        const actual = rules.anchors.find((b) => b.entry_id === a.entry_id && b.version === a.version);
        return actual !== undefined && hashes.get(join(dka, actual.file)) === a.sha256;
      }),
  );

  // 4) 保留旧隔离附件与 v0.2 方案原字节作为参考，不授予旧权限
  for (const [rel, sha] of Object.entries(q.reference_only)) {
    pinnedInside(handoverRoot, rel, sha);
  }

  // 5) 身份断档证据与旧 verification_only 策略：只作事实与约束依据
  const evidenceText = new Map<string, string>();
  for (const [rel, sha] of Object.entries(gap.evidence)) {
    const text = pinnedInside(handoverRoot, rel, sha);
    evidenceText.set(rel, text);
  }
  const evidenceKey = (suffix: string): string => {
    const key = Object.keys(gap.evidence).find((k) => k.endsWith(suffix));
    requireMatch(key !== undefined);
    return key as string;
  };
  const policyKey = evidenceKey('identity-gap-002.json');
  const policy = JSON.parse(evidenceText.get(policyKey) ?? '') as {
    policy_id: string; status: string; version: string; forbid: string[];
    scope: Record<string, unknown>; allowed_triples: unknown; triple_order: unknown;
    shape_sha256: string; anchors: Record<string, string>; evidence: Record<string, string>;
  };
  requireMatch(
    policy.policy_id === gap.reference_policy_id && policy.status === gap.reference_status &&
      policy.status === 'verification_only' &&
      policy.version === '0.1.0-draft' &&
      JSON.stringify(policy.triple_order) === JSON.stringify(gap.triple_order) &&
      JSON.stringify(policy.allowed_triples) === JSON.stringify(gap.allowed_triples) &&
      policy.shape_sha256 === gap.evidence[evidenceKey('-shapes.jsonld')] &&
      policy.anchors['dka_supplement_sha256'] === gap.evidence[evidenceKey('身份断档知识补充单.md')] &&
      policy.evidence['dda_receipt_sha256'] === gap.evidence[evidenceKey('业务裁决与数据可用回执.md')] &&
      policy.anchors['doa_extension_sha256'] === q.doa['contracts/recall-monthly-v1.json'] &&
      policy.anchors['doa_locks_sha256'] === q.doa['contracts/recall-monthly-locks.json'] &&
      policy.anchors['dka_tag'] === q.knowledge.release_tag &&
      policy.anchors['dka_valid_from'] === q.knowledge.valid_from &&
      policy.anchors['dka_expires_exclusive'] === q.knowledge.expires_exclusive &&
      gap.evidence[policyKey] === '401a8223b1eac9cc6c9ec9abaab3897d6785fe8e925a52e25cd3ff4088d4240f',
  );
  const scope = policy.scope;
  requireMatch(
    scope['snapshot_id'] === q.snapshot.snapshot_id &&
      scope['manifest_sha256'] === q.snapshot.manifest_sha256 &&
      scope['contract_version'] === q.consumption.version &&
      scope['contract_sha256'] === q.consumption.sha256 &&
      scope['snapshot_contract_version'] === q.snapshot.contract_version &&
      scope['processing_version'] === q.snapshot.processing_version &&
      scope['coverage_min_month'] === q.snapshot.coverage_min_month &&
      scope['coverage_max_month'] === q.snapshot.coverage_max_month &&
      scope['detection_start_month'] === gap.detection_start_month &&
      scope['all_stores'] === true && scope['unfiltered'] === true &&
      scope['action'] === 'origin_matrix',
  );

  const receipt: MonthlyQualificationReceipt = deepFreeze({
    status: q.status,
    daily_use: q.daily_use,
    business_writes: q.business_writes,
    qualification_version: q.version,
    qualification_sha256: MONTHLY_QUALIFICATION_SHA256,
    package_id: q.snapshot.snapshot_id,
    snapshot_contract_version: q.snapshot.contract_version,
    snapshot_contract_sha256: q.snapshot_contract_sha256,
    processing_version: q.snapshot.processing_version,
    manifest_sha256: q.snapshot.manifest_sha256,
    dda_contract_version: selectedContract.version,
    schema_migration: selectedContract.schema_migration,
    contract_sha256: selectedContract.sha256,
    declared_gaps: Object.freeze([...selectedContract.declared_gaps]),
    monthly_unsupported: Object.freeze([...q.monthly_unsupported]),
    doa_contract_version: q.extension_version,
    base_contract_version: q.base_version,
    extension_sha256: q.doa['contracts/recall-monthly-v1.json'] ?? '',
    shape_sha256: q.doa['ontology/validation/recall-monthly-shapes.json'] ?? '',
    dka_tag: q.knowledge.release_tag,
    dka_commit: q.knowledge.commit,
    candidate_use: 'static_validation_only',
    effective_tools: Object.freeze([]),
    proposed_read_only: PROPOSED_READ_ONLY_TOOLS,
    activated: false,
    real_data_access: false,
    valid_from: q.valid_from,
    expires_exclusive: q.expires_exclusive,
  });
  for (const prop of shape['sh:property']) {
    if (prop['sh:hasValue'] !== undefined) {
      const key = prop['sh:path'].slice(4) as keyof MonthlyQualificationReceipt;
      requireMatch(receipt[key] === prop['sh:hasValue']);
    }
  }
  const snapshot = deepFreeze({
    snapshot_id: q.snapshot.snapshot_id,
    contract_version: q.snapshot.contract_version,
    processing_version: q.snapshot.processing_version,
    coverage_min_month: q.snapshot.coverage_min_month,
    coverage_max_month: q.snapshot.coverage_max_month,
    manifest_sha256: q.snapshot.manifest_sha256,
  });
  const identityGap: MonthlyGapPolicy = deepFreeze({
    id: gap.policy_id,
    sha256: gap.evidence[policyKey] ?? '',
    triples,
  });
  return deepFreeze({
    receipt,
    snapshot,
    metricIds: Object.freeze([...metricIds]),
    identityGap,
    allowedTools: Object.freeze([]),
    proposedTools: PROPOSED_READ_ONLY_TOOLS,
    analysisBasis: deepFreeze({
      scope: basis.scope,
      disclosure: basis.disclosure,
      inherit_historical_exclusions: basis.inherit_historical_exclusions,
      inherit_historical_anomaly_decisions: basis.inherit_historical_anomaly_decisions,
      alter_existing_rulings: basis.alter_existing_rulings,
      existing_global_exclusions_remain_effective: basis.existing_global_exclusions_remain_effective,
      allow_execution_reuse: basis.allow_execution_reuse,
    }),
    readOnlyLimits: deepFreeze({ store_search_max: 10 }),
  });
}

export type { MonthlyProfile as DailyCandidateProfile };
export type QualificationProfileLoader =
  (env: Readonly<Record<string, string | undefined>>) => MonthlyProfile;
export const loadDailyCandidateProfile = loadMonthlyProfile;

export type SyntheticFullFlowAction =
  | 'read' | 'anomaly_list' | 'batch_preview' | 'batch_issue' | 'batch_export'
  | 'decision_approve' | 'decision_reject' | 'review_run' | 'review_get' | 'review_delivery_pack';

/** 仅测试注入的 syntheticTest 画像可按动作放行；普通只读/验收/静态资格永不放行写动作。 */
export function monthlyAllowsSyntheticAction(
  profile: MonthlyProfile | undefined,
  action: SyntheticFullFlowAction,
  now: Date = new Date(),
): boolean {
  if (!profile || profile.receipt.candidate_use !== 'synthetic_test_only') return false;
  const binding = profile.syntheticTest;
  if (!binding || binding.synthetic_only !== true || binding.revocation_state !== 'active') return false;
  const expires = Date.parse(binding.expires_at);
  if (!Number.isFinite(expires) || expires <= now.getTime()) return false;
  return binding.allowed_actions.includes(action);
}

/** 正式日常资格动作判定：仅由隔离信任根验签后的 dailyGrant 放行；旧静态/测试/Acceptance 不共用。 */
export type RecallQualificationAction = SyntheticFullFlowAction | 'diagnosis_report';

export function monthlyAllowsAction(
  profile: MonthlyProfile | undefined,
  action: RecallQualificationAction,
  now: Date = new Date(),
): boolean {
  if (!profile) return false;
  if (profile.c02PreviewGrant !== undefined) {
    if (profile.receipt.status !== 'c02_isolated_preview_granted' ||
        profile.receipt.candidate_use !== 'c02_isolated_preview_granted' ||
        profile.receipt.daily_use !== false ||
        profile.receipt.business_writes !== false ||
        !isRecall002C02PreviewBinding(profile.c02PreviewGrant, {
          snapshotId: MONTHLY_PACKAGE, now,
        })) return false;
    if (!profile.c02PreviewGrant.allowed_tools.every((tool) => profile.allowedTools.includes(tool))) return false;
    return action === 'read' || action === 'batch_preview';
  }
  if (profile.dailyGrant !== undefined) {
    if (profile.receipt.status !== 'daily_formal_granted' ||
        !isRecall002DailyBinding(profile.dailyGrant, {
          snapshotId: MONTHLY_PACKAGE, now,
        })) return false;
    if (profile.dailyGrant.term_type === 'until_revoked' &&
        !isDailyExternalKnowledgeWindowActive(profile.externalKnowledgeWindow, now)) return false;
    if (!profile.dailyGrant.allowed_tools.every((tool) => profile.allowedTools.includes(tool))) return false;
    return profile.dailyGrant.allowed_actions.includes(action);
  }
  if (profile.syntheticTest !== undefined) {
    const mapped: SyntheticFullFlowAction = action === 'diagnosis_report' ? 'read' : action;
    return monthlyAllowsSyntheticAction(profile, mapped, now);
  }
  return action === 'read' || action === 'diagnosis_report';
}

/** 仅候选的有效工具留空；测试信任根必须独立注入且不得经环境/参数自授。 */
export function monthlyAllowsTool(profile: MonthlyProfile | undefined, tool: string, now: Date = new Date()): boolean {
  if (!profile) return false;
  if (profile.c02PreviewGrant !== undefined) {
    if (profile.receipt.status !== 'c02_isolated_preview_granted' ||
        profile.receipt.candidate_use !== 'c02_isolated_preview_granted' ||
        profile.receipt.daily_use !== false ||
        profile.receipt.business_writes !== false ||
        !isRecall002C02PreviewBinding(profile.c02PreviewGrant, { snapshotId: MONTHLY_PACKAGE, now: new Date() })) {
      return false;
    }
    return profile.c02PreviewGrant.allowed_tools.includes(tool) && profile.allowedTools.includes(tool);
  }
  if (profile.dailyGrant !== undefined) {
    if (profile.receipt.status !== 'daily_formal_granted' ||
        !isRecall002DailyBinding(profile.dailyGrant, { snapshotId: MONTHLY_PACKAGE, now })) return false;
    if (profile.dailyGrant.term_type === 'until_revoked' &&
        !isDailyExternalKnowledgeWindowActive(profile.externalKnowledgeWindow, now)) return false;
    return profile.dailyGrant.allowed_tools.includes(tool) && profile.allowedTools.includes(tool);
  }
  const receipt = profile.receipt;
  if (receipt.daily_use !== false || receipt.business_writes !== false ||
      receipt.activated !== false || !profile.allowedTools.includes(tool)) return false;
  if (receipt.status === 'temporary_acceptance_only') {
    const acceptance = profile.acceptance;
    return (
      receipt.candidate_use === 'temporary_acceptance_only' &&
      receipt.real_data_access === false &&
      acceptance !== undefined &&
      acceptance.permit_sha256 === receipt.qualification_sha256 &&
      acceptance.purpose === 'G03-WB-01-002-read-only-differential-acceptance' &&
      receipt.effective_tools.length === PROPOSED_READ_ONLY_TOOLS.length &&
      PROPOSED_READ_ONLY_TOOLS.every((name, index) => receipt.effective_tools[index] === name) &&
      profile.allowedTools.length === PROPOSED_READ_ONLY_TOOLS.length &&
      PROPOSED_READ_ONLY_TOOLS.every((name) => profile.allowedTools.includes(name))
    );
  }
  if (receipt.status !== 'daily_read_only_candidate' || receipt.real_data_access !== false) return false;
  if (receipt.candidate_use === 'static_validation_only') return profile.allowedTools.length === 0;
  if (receipt.candidate_use !== 'synthetic_test_only') return false;
  if (!Array.isArray(receipt.effective_tools) ||
      receipt.effective_tools.length !== profile.allowedTools.length ||
      !profile.allowedTools.every((tool) => receipt.effective_tools.includes(tool))) return false;
  if (profile.syntheticTest !== undefined) {
    const b = profile.syntheticTest;
    const expires = Date.parse(b.expires_at);
    if (!b.synthetic_only || b.revocation_state !== 'active' || !Number.isFinite(expires) || expires <= Date.now()) return false;
  }
  return true;
}

/** 身份断档例外仅在候选/测试画像且工具获准时返回。 */
export function identityGapFor(
  _env: Readonly<Record<string, string | undefined>> | undefined,
  profile: MonthlyProfile | undefined,
): MonthlyGapPolicy | undefined {
  if (!profile || !monthlyAllowsTool(profile, 'ao_recall_origin_matrix')) return undefined;
  return profile.identityGap;
}

export function analysisBasisDisclosure(profile: MonthlyProfile | undefined): string | undefined {
  return profile?.analysisBasis?.disclosure;
}
