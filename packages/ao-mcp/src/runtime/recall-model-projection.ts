/** 日常模型输出投影：六项工具按字段白名单、长度限制与敏感信息剥离输出给宿主。 */
import type { ToolInvocationResult } from '../server.js';

const MODEL_FORBIDDEN_KEYS = new Set([
  'gate_token', 'approval_ticket', 'decision_url_path', 'decision_url',
  'report_html_path', 'report_path', 'delivery_dir', 'manifest_path', 'report_html_dir',
  'member_key', 'member_keys', 'member_id', 'member_ids', 'members', 'member_list',
  'member_details', 'member_rows', 'sample_members', 'phone', 'mobile', 'phone_number',
  'contact', 'contacts', 'id_card', 'token', 'access_token', 'refresh_token', 'secret',
  'password', 'api_key', 'authorization', 'cookie', 'report_html', 'html', 'raw_log',
  'raw_logs', 'log_path', 'db_path', 'database_path', 'hmac_key_path', 'key_path',
  'qualification_path', 'snapshots_dir', 'small_groups', 'group_breakdown',
  'segment_breakdown', 'demographics', 'age_breakdown', 'gender_breakdown',
]);

const MAX_STRING_CHARS = 4000;
const MAX_ARRAY_ITEMS = 100;

const TRACEABILITY_FIELDS = [
  'ao_rule_version', 'ao_code_version', 'executed_at', 'dda_snapshot_id',
  'dda_contract_version', 'doa_contract_version', 'external_model_version',
] as const;
const DOA_VALIDATION_FIELDS = [
  'doa_shacl_validated', 'doa_shacl_source', 'doa_contract_version',
  'dda_contract_version', 'doa_shapes_checked',
] as const;
const QUALITY_DETAIL_FIELDS = [
  'first_order_conflict_count', 'phone_anomaly_rate', 'baseline_anomaly_rate', 'pii_exposure_blocked',
] as const;
const ORIGIN_ROW_FIELDS = [
  'analysis_month', 'start_month', 'matrix_status', 'total_members', 'identity_check',
  'sources', 'pending_count', 'identity_gap',
] as const;
const POOL_FIELDS = [
  'bucket', 'pool_status', 'current_pool_count', 'prior_pool_count', 'returned_count', 'recall_rate',
] as const;
const STORE_FIELDS = [
  'store_code', 'store_name', 'province', 'city', 'city_tier', 'region',
  'store_status', 'business_status', 'member_count',
] as const;
const CARD_EXCERPT_FIELDS = [
  'entry_id', 'version', 'title', 'file', 'section_heading', 'content', 'truncated',
] as const;
const SOURCE_FIELDS = ['category', 'count', 'share'] as const;
const WARNING_FIELDS = ['store_code', 'store_name', 'r_months', 'member_count'] as const;
const RULE_FIELDS = [
  'topic', 'dormancy_buckets', 'activity_tiers', 'default_anomaly_threshold', 'holdout_ratio_min',
  'allowlisted_metrics', 'count_zero_serialization', 'first_order_guardrail', 'dynamic_sample_size',
  'acceptance_case_count',
] as const;

const UPSTREAM_FIELDS: Readonly<Record<string, readonly string[]>> = {
  dda_get_member_snapshot_meta: [
    'contract_id', 'dda_contract_version', 'declared_gaps', 'read_only', 'snapshot_id',
    'published', 'quality_passed', 'coverage_min_month', 'coverage_max_month', 'assets_present',
    'source', 'quality_detail', 'snapshot_basis_disclosure',
  ],
  dka_get_recall_rules: ['dka_tag', 'source', 'anchors', 'rules', 'card_excerpts', 'excerpt_meta'],
  dda_search_stores: [
    'contract_id', 'dda_contract_version', 'read_only', 'snapshot_id', 'source', 'geo_match_mode',
    'dim_shop_present', 'geo_unmatched_store_count', 'manual_review_required', 'match_notice',
    'total_matched', 'returned_count', 'offset', 'next_offset', 'truncated', 'stores',
    'snapshot_basis_disclosure',
  ],
};

const RUNTIME_DATA_FIELDS: Readonly<Record<string, readonly string[]>> = {
  ao_recall_origin_matrix: [
    'dda_contract_version', 'declared_gaps', 'data_readiness', 'rows',
    'snapshot_basis_disclosure', 'doa_validation',
  ],
  ao_recall_dormant_pool: [
    'dda_contract_version', 'declared_gaps', 'stat_month', 'data_readiness', 'total_members',
    'pending_review_count', 'tier_counts', 'pools', 'critical_warning_summary',
    'snapshot_basis_disclosure', 'doa_validation',
  ],
  ao_recall_diagnosis_report: [
    'report_id', 'stat_month', 'scope_label', 'headline_summary', 'identity_gap',
    'action_suggestions', 'active_total_members', 'returning_old_count', 'pure_new_count',
    'pool_total_members', 'pool_pending_review_count', 'data_readiness', 'pending_origin_count',
    'pools', 'critical_warning_summary', 'report_html_sha256', 'report_url',
    'snapshot_basis_disclosure', 'dda_contract_version', 'declared_gaps', 'doa_validation',
  ],
  ao_recall_anomaly_review: [
    'dda_contract_version', 'declared_gaps', 'stat_month', 'ruling_mode', 'dka_default_threshold',
    'active_threshold', 'threshold_audit', 'total_candidates', 'candidates_by_store', 'status_counts',
    'snapshot_basis_disclosure', 'doa_validation',
  ],
  ao_recall_issue_batch: [
    'run_id', 'expires_at', 'batch_id', 'decision_nav_url', 'credential_custody',
    'list_purpose', 'contact_eligibility_assessed',
    'stat_month', 'holdout_ratio', 'summary_digest', 'status', 'strata', 'work_orders',
    'upstream_ref', 'total_treatment_count', 'total_control_count', 'data_readiness', 'export_files',
    'delivery_pack', 'dda_contract_version', 'declared_gaps', 'snapshot_basis_disclosure', 'doa_validation',
  ],
  ao_recall_review_batch: [
    'batch_id', 'issue_snapshot_id', 'review_snapshot_id', 'observation_month', 'locked', 'strata',
    'delivery_pack', 'dda_contract_version', 'declared_gaps', 'snapshot_basis_disclosure', 'doa_validation',
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function redactRecallModelText(value: string): string {
  return value
    .replace(/\/decisions\/TKT-[A-Za-z0-9-]+/g, '/decisions/[REDACTED_CREDENTIAL]')
    .replace(/\bGATE-[A-Za-z0-9-]+/g, '[REDACTED_CREDENTIAL]')
    .replace(/\bTKT-[A-Za-z0-9-]+/g, '[REDACTED_CREDENTIAL]')
    .replace(/(?<![A-Za-z0-9_])\/(?:Users|tmp|private|var|home|opt)\/[^\s"'\]\)]+/g, '[REDACTED_PATH]')
    .replace(/file:\/\/[^\s"'\]\)]+/g, '[REDACTED_PATH]')
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/\b(?:sk|pk|ghp|glpat)-[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_TOKEN]')
    .slice(0, MAX_STRING_CHARS);
}

function selectFields(value: unknown, fields: readonly string[]): unknown {
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of fields) {
    if (Object.hasOwn(value, key)) out[key] = value[key];
  }
  return out;
}

function projectNested(key: string, value: unknown, toolName?: string): unknown {
  if (key === 'traceability') return sanitizeRecallModelValue(selectFields(value, TRACEABILITY_FIELDS));
  if (key === 'doa_validation') return sanitizeRecallModelValue(selectFields(value, DOA_VALIDATION_FIELDS));
  if (key === 'quality_detail') return sanitizeRecallModelValue(selectFields(value, QUALITY_DETAIL_FIELDS));
  if (key === 'rules') return sanitizeRecallModelValue(selectFields(value, RULE_FIELDS));
  if (key === 'sources' && Array.isArray(value)) {
    return value.slice(0, 32).map((item) => sanitizeRecallModelValue(selectFields(item, SOURCE_FIELDS)));
  }
  if (key === 'rows' && toolName === 'ao_recall_origin_matrix' && Array.isArray(value)) {
    return value.slice(0, 60).map((row) => {
      const selected = selectFields(row, ORIGIN_ROW_FIELDS);
      return isRecord(selected)
        ? Object.fromEntries(Object.entries(selected).map(([k, v]) => [k, projectNested(k, v, toolName)]))
        : selected;
    });
  }
  if (key === 'pools' && Array.isArray(value)) {
    return value.slice(0, 5).map((item) => sanitizeRecallModelValue(selectFields(item, POOL_FIELDS)));
  }
  if (key === 'stores' && Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeRecallModelValue(selectFields(item, STORE_FIELDS)));
  }
  if (key === 'card_excerpts' && Array.isArray(value)) {
    return value.slice(0, 4).map((item) => sanitizeRecallModelValue(selectFields(item, CARD_EXCERPT_FIELDS)));
  }
  if (key === 'anchors' && Array.isArray(value)) return value.slice(0, 4).map((item) => sanitizeRecallModelValue(item));
  if (key === 'critical_warning_summary' && Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeRecallModelValue(selectFields(item, WARNING_FIELDS)));
  }
  if (key === 'action_suggestions' && Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeRecallModelValue(item));
  }
  if (key === 'assets_present' && Array.isArray(value)) return value.slice(0, 10).map((item) => sanitizeRecallModelValue(item));
  if (key === 'export_files' && Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => {
      if (!isRecord(item)) return sanitizeRecallModelValue(item);
      const rawPath = typeof item['path'] === 'string' ? item['path'] : undefined;
      const baseName = rawPath === undefined ? undefined : rawPath.split(/[\\/]/).pop();
      const projected: Record<string, unknown> = {};
      for (const f of ['rc_code', 'store_code', 'treatment_count', 'sha256'] as const) {
        if (Object.hasOwn(item, f)) projected[f] = item[f];
      }
      if (baseName) projected['filename'] = baseName;
      return sanitizeRecallModelValue(projected);
    });
  }
  if (key === 'excerpt_meta' && isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitizeRecallModelValue(v)]));
  }
  return sanitizeRecallModelValue(value);
}

export function sanitizeRecallModelValue(value: unknown): unknown {
  if (typeof value === 'string') return redactRecallModelText(value);
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeRecallModelValue(item));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (MODEL_FORBIDDEN_KEYS.has(k)) continue;
      out[k] = sanitizeRecallModelValue(v);
    }
    return out;
  }
  return value;
}

function projectToolPayload(toolName: string | undefined, value: unknown, runtimeData: boolean): unknown {
  if (!isRecord(value)) return sanitizeRecallModelValue(value);
  if (isRecord(value.error)) return sanitizeRecallModelValue({ error: value.error });

  if (toolName?.startsWith('ao_recall_')) {
    if (runtimeData) {
      const selected = selectFields(value, RUNTIME_DATA_FIELDS[toolName] ?? []);
      return isRecord(selected)
        ? Object.fromEntries(Object.entries(selected).map(([k, v]) => [k, projectNested(k, v, toolName)]))
        : selected;
    }
    const out: Record<string, unknown> = {};
    for (const key of ['ok', 'data', 'traceability'] as const) {
      if (!Object.hasOwn(value, key)) continue;
      if (key === 'data') out[key] = projectToolPayload(toolName, value[key], true);
      else if (key === 'traceability') out[key] = projectNested(key, value[key], toolName);
      else out[key] = sanitizeRecallModelValue(value[key]);
    }
    return out;
  }

  const selected = selectFields(value, toolName === undefined ? Object.keys(value) : (UPSTREAM_FIELDS[toolName] ?? []));
  return isRecord(selected)
    ? Object.fromEntries(Object.entries(selected).map(([k, v]) => [k, projectNested(k, v, toolName)]))
    : selected;
}

export function sanitizeRecallModelResult(result: ToolInvocationResult, toolName?: string): ToolInvocationResult {
  if (result.ok) {
    return {
      ok: true,
      output: projectToolPayload(toolName, result.output, false),
      structuredContent: projectToolPayload(toolName, result.structuredContent, true),
    };
  }
  return { ok: false, output: sanitizeRecallModelValue(result.output) };
}
