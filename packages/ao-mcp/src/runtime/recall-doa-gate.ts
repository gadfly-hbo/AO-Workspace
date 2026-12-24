/**
 * R6.1（#46）：DOA SHACL 运行时自动门禁校验器（AO 侧强制触发，Fail-Closed）。
 *
 * - 当 `DOA_ROOT` 注入时读取真实 `ontology/validation/member-recall-shapes.json`（`source: 'real'`），
 *   路径无效 / 文件缺失 / JSON 非法一律抛 `DOA_SHACL_VALIDATION_FAILED`，绝不静默回退；
 * - 未注入 `DOA_ROOT` 时使用 `doa-recall-shacl.ts` 内置同构冻结文档（显式标注 `source: 'synthetic'`）；
 * - 公开类型声明保持平台无关纯 TS 接口。
 */
import type { MonthlyProfile } from '../upstream/recall-monthly.js';
import { equalGaps } from '../upstream/recall-monthly.js';
import type { OriginMatrixRow, RecallSnapshotMeta } from '@ao/core';
import type { RecallShaclShapeId, ShaclValidationOutput, ShaclViolation } from '../upstream/provider.js';
import {
  DOA_RECALL_CONTRACT_VERSION,
  DOA_ROOT_ENV,
  parseDoaRecallShapesDocument,
  validateRecallShacl,
  validateMonthlyAmount,
} from '../upstream/doa-recall-shacl.js';
import type { DoaRecallShaclOptions } from '../upstream/doa-recall-shacl.js';

export const DOA_SHACL_GATE_ERROR_CODE = 'DOA_SHACL_VALIDATION_FAILED' as const;

export type DoaValidationSource = 'real' | 'synthetic';

type CheckedShape = RecallShaclShapeId | 'MonthlyAmountMetricBlocked';

export interface RecallDoaValidationReceipt {
  readonly dda_contract_version?: string;
  readonly monthly?: MonthlyProfile['receipt'];
  readonly doa_shacl_validated: true;
  readonly doa_shacl_source: DoaValidationSource;
  readonly doa_contract_version: string;
  readonly doa_shapes_checked: readonly CheckedShape[];
}

export interface RecallDoaShaclContext {
  readonly snapshot?: RecallSnapshotMeta;
  readonly monthly?: MonthlyProfile;
  readonly unmatchedGeoStoreCount?: number;
  readonly source: DoaValidationSource;
  readonly contractVersion: string;
  readonly doaRoot?: string;
}

export class RecallDoaGateError extends Error {
  readonly code = DOA_SHACL_GATE_ERROR_CODE;
  readonly shapeId?: RecallShaclShapeId;
  readonly violations?: readonly ShaclViolation[];

  constructor(
    message: string,
    options: {
      readonly shapeId?: RecallShaclShapeId;
      readonly violations?: readonly ShaclViolation[];
      readonly cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'RecallDoaGateError';
    if (options.shapeId !== undefined) this.shapeId = options.shapeId;
    if (options.violations !== undefined) this.violations = options.violations;
  }
}

const STANDALONE_HEX64_WITH_ALPHA_RE =
  /(?<!mk_)(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;
const SYSTEM_UUID_RE =
  /\b(?:(?:RUN|GATE|TKT|APR)-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const MEMBER_KEY_REDACT_RE = /mk_[0-9a-f]{64}/gi;
const PHONE_REDACT_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
const PHONE_FORMATTED_REDACT_RE = /(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g;

function sanitizeDiagnosticText(text: string): string {
  const tokens: string[] = [];
  const withPlaceholders = text.replace(STANDALONE_HEX64_WITH_ALPHA_RE, (m) => {
    tokens.push(m);
    return `__HEX64_${String(tokens.length - 1)}__`;
  });
  const redacted = withPlaceholders
    .replace(MEMBER_KEY_REDACT_RE, '[REDACTED_MK]')
    .replace(PHONE_FORMATTED_REDACT_RE, '[REDACTED_PHONE]')
    .replace(PHONE_REDACT_RE, '[REDACTED_PHONE]');
  return redacted.replace(/__HEX64_(\d+)__/g, (_, idx) => tokens[Number(idx)] ?? '');
}

/** 仅脱敏独立 64 位摘要 hex 与标准 RFC-4122 系统 UUID（避开 SHACL 手机号正则误报），保留 `mk_` 与潜在 PII。 */
function maskDigestsForShacl(value: unknown): unknown {
  if (typeof value === 'string') {
    if (/^mk_/i.test(value)) return value;
    return value
      .replace(STANDALONE_HEX64_WITH_ALPHA_RE, '<HEX64>')
      .replace(SYSTEM_UUID_RE, '<UUID>');
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskDigestsForShacl(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = maskDigestsForShacl(v);
    }
    return out;
  }
  return value;
}

function buildShaclOptions(ctx: RecallDoaShaclContext): DoaRecallShaclOptions {
  return ctx.doaRoot === undefined ? {} : { doaRoot: ctx.doaRoot };
}

/** 从环境变量解析 DOA SHACL 上下文；若注入了无效 `DOA_ROOT` 则 Fail-Closed 阻断。 */
export function resolveDoaShaclContext(
  env: Readonly<Record<string, string | undefined>> = {},
): RecallDoaShaclContext {
  const hasKey = Object.hasOwn(env, DOA_ROOT_ENV) && env[DOA_ROOT_ENV] !== undefined;
  if (!hasKey) {
    const parsed = parseDoaRecallShapesDocument({});
    return {
      source: 'synthetic',
      contractVersion: parsed.contractVersion || DOA_RECALL_CONTRACT_VERSION,
    };
  }
  const raw = env[DOA_ROOT_ENV] ?? '';
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new RecallDoaGateError(
      `${DOA_SHACL_GATE_ERROR_CODE}: ${DOA_ROOT_ENV} 不能为空白字符串，拒绝静默回退合成 Shape`,
    );
  }
  try {
    const parsed = parseDoaRecallShapesDocument({ doaRoot: trimmed });
    return {
      source: 'real',
      contractVersion: parsed.contractVersion,
      doaRoot: trimmed,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new RecallDoaGateError(
      `${DOA_SHACL_GATE_ERROR_CODE}: 无法加载 DOA SHACL 形状定义（${sanitizeDiagnosticText(detail)}）`,
      { cause: error },
    );
  }
}

function assertShaclConforms(
  shapeId: RecallShaclShapeId,
  payload: unknown,
  ctx: RecallDoaShaclContext,
): ShaclValidationOutput {
  let result: ShaclValidationOutput;
  try {
    result = validateRecallShacl(shapeId, payload, buildShaclOptions(ctx));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new RecallDoaGateError(
      `${DOA_SHACL_GATE_ERROR_CODE} [${shapeId}]: ${sanitizeDiagnosticText(detail)}`,
      { shapeId, cause: error },
    );
  }
  if (!result.conforms) {
    const summary = result.violations
      .map((v) => sanitizeDiagnosticText(v.message))
      .slice(0, 3)
      .join('；');
    throw new RecallDoaGateError(
      `${DOA_SHACL_GATE_ERROR_CODE} [${shapeId}]: ${summary}`,
      {
        shapeId,
        violations: result.violations.map((v) => ({
          path: sanitizeDiagnosticText(v.path),
          message: sanitizeDiagnosticText(v.message),
          severity: v.severity,
        })),
      },
    );
  }
  return result;
}

// 适配器只能提交顶层选用版本、原始缺口和业务字段。发布身份及回执由门禁独立生成。
const RESERVED_EVIDENCE = new Set([
  'receipt', 'traceability', 'doa_validation', 'monthly', 'package_id', 'snapshot_contract_version',
  'processing_version', 'manifest_sha256', 'contract_sha256', 'shape_sha256', 'extension_sha256',
  'dda_snapshot_id', 'doa_contract_version', 'base_contract_version', 'schema_migration',
  'dka_tag', 'dka_commit', 'monthly_unsupported', 'snapshot_kind', 'contract_version',
]);

function assertNoEmbeddedEvidence(value: unknown, root = true): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (RESERVED_EVIDENCE.has(key) ||
        (!root && ['dda_contract_version', 'declared_gaps', 'snapshot_id', 'metrics'].includes(key))) {
      throw new RecallDoaGateError('适配器出参不得附加版本证据或回执');
    }
    assertNoEmbeddedEvidence(child, false);
  }
}

function runCommonPiiAndAmountCheck(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
  metricValue: number,
  enforceDeclaredGapsFromData: boolean,
  allowRootVersionEvidence = false,
): CheckedShape[] {
  if (!allowRootVersionEvidence && (ctx.monthly || enforceDeclaredGapsFromData)) assertNoEmbeddedEvidence(data);
  const masked = maskDigestsForShacl(data) as Record<string, unknown>;
  assertShaclConforms(
    'PublicPayloadNoPII',
    {
      ...masked,
      doa_contract_version: ctx.contractVersion,
    },
    ctx,
  );
  const snapshot = ctx.snapshot;
  const version = Object.hasOwn(data, 'dda_contract_version') || enforceDeclaredGapsFromData
    ? data['dda_contract_version'] : snapshot?.dda_contract_version;
  const gaps = Object.hasOwn(data, 'declared_gaps') || enforceDeclaredGapsFromData
    ? data['declared_gaps'] : snapshot?.declared_gaps;
  const receipt = ctx.monthly?.receipt;
  const expectedDoa = receipt?.doa_contract_version ?? ctx.contractVersion;
  if ((snapshot && (version !== snapshot.dda_contract_version || !equalGaps(gaps, snapshot.declared_gaps))) ||
      (Object.hasOwn(data, 'doa_contract_version') && data['doa_contract_version'] !== expectedDoa) ||
      (Object.hasOwn(data, 'snapshot_id') && data['snapshot_id'] !== snapshot?.snapshot_id)) {
    throw new RecallDoaGateError('月度载荷与选用身份冲突');
  }
  const metrics = Object.hasOwn(data, 'metrics') ? data['metrics'] : [{ metric_id: 'member_count', value: metricValue }];
  if (ctx.monthly && receipt) {
    const result = validateMonthlyAmount({
      '@context': { '@vocab': 'urn:doa:member-recall:' },
      '@type': 'MonthlyAmountMetricBlockedPayload',
      doa_contract_version: expectedDoa, dda_contract_version: version, declared_gaps: gaps,
      package_id: snapshot?.snapshot_id, snapshot_contract_version: receipt.snapshot_contract_version,
      processing_version: receipt.processing_version, metrics,
    }, ctx.monthly, masked);
    if (!result.conforms) throw new RecallDoaGateError('月度 002 指标校验失败', { violations: result.violations });
    return ['PublicPayloadNoPII', 'MonthlyAmountMetricBlocked'];
  }
  assertShaclConforms('AmountMetricBlocked', {
    ...masked, doa_contract_version: ctx.contractVersion,
    dda_contract_version: version, declared_gaps: gaps, metrics,
  }, ctx);
  return ['PublicPayloadNoPII', 'AmountMetricBlocked'];
}

function makeReceipt(
  ctx: RecallDoaShaclContext,
  shapes: readonly CheckedShape[],
): RecallDoaValidationReceipt {
  return {
    doa_shacl_validated: true,
    doa_shacl_source: ctx.source,
    doa_contract_version: ctx.monthly?.receipt.doa_contract_version ?? ctx.contractVersion,
    ...(ctx.snapshot ? { dda_contract_version: ctx.snapshot.dda_contract_version } : {}),
    ...(ctx.monthly ? { monthly: ctx.monthly.receipt } : {}),
    doa_shapes_checked: [...new Set(shapes)],
  };
}

/** 校验 L1 来源矩阵出参（含内存路径下匿名化 MemberOriginMatrix SHACL 全量校验）。 */
export function validateOriginMatrixWithDoa(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
  rawRows?: readonly OriginMatrixRow[],
): RecallDoaValidationReceipt {
  const rows = Array.isArray(data['rows']) ? (data['rows'] as Record<string, unknown>[]) : [];
  const firstTotal =
    rows.length > 0 && typeof rows[0]?.['total_members'] === 'number'
      ? (rows[0]['total_members'] as number)
      : 0;
  const shapesChecked = runCommonPiiAndAmountCheck(data, ctx, firstTotal, true);

  if (rawRows) {
    for (const row of rawRows) {
      if (row.total_members <= 0 || row.assignments.length === 0) continue;
      const assignments = row.assignments.map((a, idx) => {
        const originType =
          a.origin_type === 'pending_verification' ? 'pending_review' : a.origin_type;
        const dataStatus =
          a.origin_type === 'pending_verification'
            ? a.first_order_date === null
              ? 'first_order_missing'
              : 'coverage_insufficient'
            : 'ok';
        return {
          member_key: `M-${String(idx)}`,
          origin_type: originType,
          data_status: dataStatus,
          ...(a.origin_month !== undefined ? { origin_month: a.origin_month } : {}),
          ...(a.first_order_date !== null ? { first_order_date: a.first_order_date } : {}),
        };
      });
      const sources = row.sources
        .filter((s) => s.count > 0)
        .map((s) => ({
          category: s.category === 'pending_verification' ? 'pending_review' : s.category,
          count: s.count,
          share: s.share,
        }));
      assertShaclConforms(
        'MemberOriginMatrix',
        {
          doa_contract_version: ctx.contractVersion,
          analysis_month: row.analysis_month,
          start_month: row.start_month,
          matrix_status: row.matrix_status === 'pending_review' ? 'limited' : row.matrix_status,
          total_members: row.total_members,
          assignments,
          sources,
          reserved_month_cells: row.reserved_month_cells,
        },
        ctx,
      );
      shapesChecked.push('MemberOriginMatrix');
    }
  }

  return makeReceipt(ctx, shapesChecked);
}

/** 校验 L2 沉睡存量池出参（DormantRecallPool + AmountMetricBlocked + PublicPayloadNoPII）。 */
export function validateDormantPoolWithDoa(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
): RecallDoaValidationReceipt {
  const totalMembers = typeof data['total_members'] === 'number' ? data['total_members'] : 0;
  const shapesChecked = runCommonPiiAndAmountCheck(data, ctx, totalMembers, true);

  const rawPools = Array.isArray(data['pools']) ? (data['pools'] as Record<string, unknown>[]) : [];
  const pools = rawPools.map((p) => {
    const rawStatus = p['pool_status'];
    const prior = p['prior_pool_count'];
    const mappedStatus =
      rawStatus === 'no_pool'
        ? 'no_stock'
        : rawStatus === 'pending'
          ? 'pending_review'
          : rawStatus;
    if (mappedStatus === 'pending_review') {
      return {
        bucket: p['bucket'],
        pool_status: mappedStatus,
      };
    }
    const base: Record<string, unknown> = {
      bucket: p['bucket'],
      pool_status: mappedStatus,
      prior_pool_count: prior,
      returned_count: p['returned_count'],
    };
    const rate = p['recall_rate'];
    if (prior === 0) {
      if (rate !== null && rate !== undefined) {
        base['recall_rate'] = rate;
      }
    } else {
      base['recall_rate'] = rate;
    }
    return base;
  });

  assertShaclConforms(
    'DormantRecallPool',
    {
      doa_contract_version: ctx.contractVersion,
      stat_month: data['stat_month'],
      assignments: [],
      pools,
    },
    ctx,
  );
  shapesChecked.push('DormantRecallPool');

  return makeReceipt(ctx, shapesChecked);
}

/** 校验异常候选只读审查出参。 */
export function validateAnomalyReviewWithDoa(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
): RecallDoaValidationReceipt {
  const count = typeof data['total_candidates'] === 'number' ? data['total_candidates'] : 0;
  const shapesChecked = runCommonPiiAndAmountCheck(data, ctx, count, true);
  return makeReceipt(ctx, shapesChecked);
}

/** 校验 L3 `preview` / `issue` / `export` 出参。 */
export function validateBatchActionWithDoa(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
): RecallDoaValidationReceipt {
  const count =
    typeof data['total_treatment_count'] === 'number' ? data['total_treatment_count'] : 0;
  const shapesChecked = runCommonPiiAndAmountCheck(data, ctx, count, false);
  return makeReceipt(ctx, shapesChecked);
}

/** 校验 L4 次月复盘出参。 */
export function validateReviewBatchWithDoa(
  data: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
): RecallDoaValidationReceipt {
  const shapesChecked = runCommonPiiAndAmountCheck(data, ctx, 0, false);
  return makeReceipt(ctx, shapesChecked);
}

/** 校验交付包 manifest 写盘前 PII 与 DOA 合约一致性。 */
export function validateDeliveryManifestWithDoa(
  manifest: Record<string, unknown>,
  ctx: RecallDoaShaclContext,
): RecallDoaValidationReceipt {
  if (ctx.snapshot) {
    return makeReceipt(ctx, runCommonPiiAndAmountCheck(manifest, ctx, 0, true, true));
  }
  const masked = maskDigestsForShacl(manifest) as Record<string, unknown>;
  assertShaclConforms(
    'PublicPayloadNoPII',
    {
      ...masked,
      doa_contract_version: ctx.contractVersion,
    },
    ctx,
  );
  return makeReceipt(ctx, ['PublicPayloadNoPII']);
}
