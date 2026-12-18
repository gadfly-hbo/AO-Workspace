/**
 * 上游只读召回工具实现（+3）：
 * - `dda_get_member_snapshot_meta`
 * - `dda_search_stores`
 * - `dka_get_recall_rules`
 */
import { RECALL_UPSTREAM_TOOL_SCHEMAS } from '../schemas/recall.js';
import type { RecallUpstreamToolName } from '../schemas/recall.js';
import { deepFreeze } from '../schemas/upstream.js';
import type { ToolDefinition, ToolHandler, ToolInvocationResult } from '../server.js';
import { searchRecallStores } from './dda-store-search.js';
import type { DdaStoreSearchQuery } from './dda-store-search.js';
import { DKA_ROOT_ENV, loadDkaRecallRules } from './dka-recall-loader.js';
import type { DkaRecallTopic } from './dka-recall-loader.js';
import {
  createParquetRecallAdapter,
  resolveSnapshotsDir,
} from '../runtime/recall-parquet-adapter.js';
import type { DdaContractSummary, UpstreamReadonlyProvider } from './provider.js';
import { UpstreamReadonlyError, assertReadOnly } from './security.js';
import type { UpstreamAccessIntent } from './security.js';

const REQUIRED_RECALL_ASSETS = ['fact_member_monthly_active', 'dim_member_profile'] as const;
const DEFAULT_DECLARED_GAPS = ['transaction_amount', 'refund', 'coupon_redemption'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeUpstreamErrorMessage(message: string): string {
  return message
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g, '[REDACTED_PHONE]');
}

function invokeUpstream(fn: () => unknown): ToolInvocationResult {
  try {
    const output = fn();
    return { ok: true, output, structuredContent: output };
  } catch (error) {
    if (error instanceof UpstreamReadonlyError) {
      return {
        ok: false,
        output: {
          error: { code: error.code, message: sanitizeUpstreamErrorMessage(error.message) },
        },
      };
    }
    throw error;
  }
}

function getMemberSnapshotMeta(
  args: Readonly<Record<string, unknown>>,
  contract: DdaContractSummary,
  env: Readonly<Record<string, string | undefined>>,
): Record<string, unknown> {
  assertReadOnly(args as UpstreamAccessIntent);
  const rawSnapshotId = args['snapshot_id'];
  if (rawSnapshotId !== undefined && (typeof rawSnapshotId !== 'string' || rawSnapshotId.trim() === '')) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'snapshot_id 必须是非空字符串');
  }
  const includeQualityDetail = args['include_quality_detail'] ?? true;
  if (typeof includeQualityDetail !== 'boolean') {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'include_quality_detail 必须是布尔值');
  }

  const presentRecallAssets = REQUIRED_RECALL_ASSETS.filter((id) =>
    contract.assets.some((asset) => asset.asset_id === id),
  );
  const isRealDda11 = presentRecallAssets.length === REQUIRED_RECALL_ASSETS.length;
  const declaredGaps =
    contract.declared_gaps && contract.declared_gaps.length > 0
      ? [...contract.declared_gaps]
      : [...DEFAULT_DECLARED_GAPS];

  let snapshotsDir: string | null = null;
  try {
    snapshotsDir = resolveSnapshotsDir(env);
  } catch (err) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      err instanceof Error ? err.message : String(err),
    );
  }

  if (snapshotsDir !== null) {
    const adapter = createParquetRecallAdapter({ snapshotsDir });
    const targetId =
      typeof rawSnapshotId === 'string' ? rawSnapshotId.trim() : adapter.resolveLatestSnapshotId();
    if (targetId === null || !adapter.hasSnapshot(targetId)) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_ENTITY_NOT_FOUND',
        `未找到快照元数据：${String(targetId ?? '')}`,
      );
    }
    try {
      const meta = adapter.readManifest(targetId);
      return deepFreeze({
        contract_id: contract.contract_id,
        dda_contract_version: meta.snapshot.dda_contract_version,
        declared_gaps: declaredGaps,
        read_only: true as const,
        snapshot_id: meta.snapshot.snapshot_id,
        published: meta.snapshot.published,
        quality_passed: meta.snapshot.quality_passed,
        coverage_min_month: meta.snapshot.coverage_min_month,
        coverage_max_month: meta.snapshot.coverage_max_month,
        assets_present: isRealDda11 ? presentRecallAssets : [...REQUIRED_RECALL_ASSETS],
        source: 'real' as const,
        ...(includeQualityDetail ? { quality_detail: meta.qualityDetail } : {}),
      });
    } catch (err) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  const snapshotId =
    typeof rawSnapshotId === 'string'
      ? rawSnapshotId.trim()
      : isRealDda11
        ? `SNAP-DDA-${contract.version}-LATEST`
        : 'SNAP-SYN-RECALL-2026-11';

  const knownSynthetic = new Set([
    'SNAP-SYN-RECALL-2026-11',
    'SNAP-SYN-RECALL-2026-12',
    'SNAP-SYN-RECALL-BAD',
  ]);
  if (
    snapshotId === 'SNAP-SYN-RECALL-UNKNOWN' ||
    (!isRealDda11 && !knownSynthetic.has(snapshotId)) ||
    sanitizeUpstreamErrorMessage(snapshotId) !== snapshotId
  ) {
    throw new UpstreamReadonlyError('UPSTREAM_ENTITY_NOT_FOUND', `未找到快照元数据：${snapshotId}`);
  }

  const badSnapshot = snapshotId === 'SNAP-SYN-RECALL-BAD';

  return deepFreeze({
    contract_id: contract.contract_id,
    dda_contract_version: isRealDda11 ? contract.version : '1.1.0',
    declared_gaps: declaredGaps,
    read_only: true as const,
    snapshot_id: snapshotId,
    published: !badSnapshot,
    quality_passed: !badSnapshot,
    coverage_min_month: '2024-09',
    coverage_max_month: snapshotId.includes('2026-12') ? '2026-12' : '2026-11',
    assets_present: isRealDda11 ? presentRecallAssets : [...REQUIRED_RECALL_ASSETS],
    source: isRealDda11 ? 'real' : 'synthetic',
    ...(includeQualityDetail
      ? {
          quality_detail: {
            first_order_conflict_count: 0,
            phone_anomaly_rate: badSnapshot ? 0.12 : 0.01,
            baseline_anomaly_rate: 0.01,
            pii_exposure_blocked: true,
          },
        }
      : {}),
  });
}

const ALLOWED_DDA_STORE_SEARCH_ARGS = new Set([
  'snapshot_id',
  'keyword',
  'province',
  'city',
  'region',
  'store_codes',
  'limit',
]);

function searchDdaStores(
  args: Readonly<Record<string, unknown>>,
  contract: DdaContractSummary,
  env: Readonly<Record<string, string | undefined>>,
) {
  assertReadOnly(args as UpstreamAccessIntent);
  for (const key of Object.keys(args)) {
    if (!ALLOWED_DDA_STORE_SEARCH_ARGS.has(key)) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', `dda_search_stores 不支持参数：${key}`);
    }
  }
  return searchRecallStores({
    contract,
    env,
    query: args as unknown as DdaStoreSearchQuery,
  });
}

const ALLOWED_DKA_RULE_ARGS = new Set([
  'topic',
  'include_card_excerpt',
  'section_query',
  'max_chars',
]);

function getDkaRecallRules(
  args: Readonly<Record<string, unknown>>,
  env: Readonly<Record<string, string | undefined>>,
): ReturnType<typeof loadDkaRecallRules> {
  assertReadOnly(args as UpstreamAccessIntent);
  for (const key of Object.keys(args)) {
    if (!ALLOWED_DKA_RULE_ARGS.has(key)) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', `dka_get_recall_rules 不支持参数：${key}`);
    }
  }
  const topic = args['topic'] === undefined ? 'all' : args['topic'];
  if (typeof topic !== 'string') {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'topic 必须是字符串');
  }
  const hasDka = Object.hasOwn(env, DKA_ROOT_ENV);
  return loadDkaRecallRules({
    ...(hasDka ? { env } : {}),
    topic: topic as DkaRecallTopic,
    ...(args['include_card_excerpt'] === undefined
      ? {}
      : { includeCardExcerpt: args['include_card_excerpt'] as boolean }),
    ...(args['section_query'] === undefined
      ? {}
      : { sectionQuery: args['section_query'] as string }),
    ...(args['max_chars'] === undefined ? {} : { maxChars: args['max_chars'] as number }),
  });
}

export function createRecallUpstreamTools(
  provider: UpstreamReadonlyProvider,
  env: Readonly<Record<string, string | undefined>> = {},
): readonly ToolDefinition[] {
  const handlers: Readonly<Record<RecallUpstreamToolName, ToolHandler>> = Object.freeze({
    dda_get_member_snapshot_meta: (args) =>
      invokeUpstream(() => getMemberSnapshotMeta(isRecord(args) ? args : {}, provider.contract, env)),
    dda_search_stores: (args) =>
      invokeUpstream(() => searchDdaStores(isRecord(args) ? args : {}, provider.contract, env)),
    dka_get_recall_rules: (args) =>
      invokeUpstream(() => getDkaRecallRules(isRecord(args) ? args : {}, env)),
  });

  return Object.freeze(
    RECALL_UPSTREAM_TOOL_SCHEMAS.map((schema) =>
      Object.freeze({
        name: schema.name,
        description: schema.description,
        inputSchema: schema.inputSchema,
        ...(schema.outputSchema === undefined ? {} : { outputSchema: schema.outputSchema }),
        handler: handlers[schema.name],
      } satisfies ToolDefinition),
    ),
  );
}
