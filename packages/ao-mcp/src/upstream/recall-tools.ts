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
import type { DdaStoreSearchQuery, StoreSearchCache } from './dda-store-search.js';
import { DKA_ROOT_ENV, loadDkaRecallRules } from './dka-recall-loader.js';
import type { DkaRecallTopic } from './dka-recall-loader.js';
import { MONTHLY_PACKAGE, analysisBasisDisclosure, monthlyAllowsAction, monthlyAllowsSyntheticAction, monthlyAllowsTool } from './recall-monthly.js';
import { loadRuntimeQualificationProfile } from './recall-daily-formal.js';
import type { QualificationProfileLoader } from './recall-monthly.js';
import { isSyntheticProfileEvidenceValid } from './synthetic-evidence.js';
import { redactRecallModelText, sanitizeRecallModelResult } from '../runtime/recall-model-projection.js';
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
    .replace(/(?<![A-Za-z0-9_])\/(?:Users|tmp|private|var|home|opt)\/[^\s"'\]\)]+/g, '[REDACTED_PATH]')
    .replace(/file:\/\/[^\s"'\]\)]+/g, '[REDACTED_PATH]')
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
  options: { readonly profileLoader?: QualificationProfileLoader } = {},
): Record<string, unknown> {
  assertReadOnly(args as UpstreamAccessIntent);
  const requiredProfile = options.profileLoader === undefined ? undefined : options.profileLoader(env);
  if (requiredProfile !== undefined && !monthlyAllowsTool(requiredProfile, 'dda_get_member_snapshot_meta')) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常候选未获准读取快照元信息');
  }
  if (requiredProfile?.dailyGrant !== undefined &&
      !monthlyAllowsAction(requiredProfile, 'read')) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常正式资格未获准读取');
  }
  if (requiredProfile?.receipt.candidate_use === 'synthetic_test_only' &&
      (requiredProfile.syntheticTest === undefined ||
        !monthlyAllowsSyntheticAction(requiredProfile, 'read') ||
        !isSyntheticProfileEvidenceValid(requiredProfile, env))) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 合成测试用途未获准读取');
  }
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
    const adapter = createParquetRecallAdapter({
      snapshotsDir,
      env,
      ...(options.profileLoader === undefined ? {} : { profileLoader: options.profileLoader }),
    });
    if (options.profileLoader === undefined) {
      const monthlyTarget = typeof rawSnapshotId === 'string'
        ? rawSnapshotId.trim().toUpperCase() === MONTHLY_PACKAGE
        : adapter.hasSnapshot(MONTHLY_PACKAGE);
      if (monthlyTarget) {
        let monthlyProfile;
        try {
          monthlyProfile = loadRuntimeQualificationProfile(env);
        } catch {
          throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 月度快照资格未通过');
        }
        if (!monthlyAllowsTool(monthlyProfile, 'dda_get_member_snapshot_meta') ||
            (monthlyProfile.dailyGrant !== undefined && !monthlyAllowsAction(monthlyProfile, 'read'))) {
          throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常候选未获准读取快照元信息');
        }
      }
    }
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
      if (meta.monthly && (contract.version !== meta.snapshot.dda_contract_version || !isRealDda11)) {
        throw new Error('月度快照与加载的消费契约不符');
      }
      return deepFreeze({
        contract_id: contract.contract_id,
        dda_contract_version: meta.snapshot.dda_contract_version,
        declared_gaps: meta.snapshot.declared_gaps,
        ...(meta.monthly ? { monthly: meta.monthly.receipt } : {}),
        ...(meta.monthly ? { snapshot_basis_disclosure: analysisBasisDisclosure(meta.monthly) } : {}),
        read_only: true as const,
        snapshot_id: meta.snapshot.snapshot_id,
        published: meta.snapshot.published,
        quality_passed: meta.snapshot.quality_passed,
        coverage_min_month: meta.snapshot.coverage_min_month,
        coverage_max_month: meta.snapshot.coverage_max_month,
        assets_present: presentRecallAssets,
        source: meta.monthly?.receipt.candidate_use === 'synthetic_test_only' ? 'synthetic' as const : meta.monthly ? 'real' as const : 'synthetic' as const,
        ...(includeQualityDetail ? { quality_detail: meta.qualityDetail } : {}),
      });
    } catch (err) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  if (isRealDda11 || env['DDA_CONTRACT_PATH'] !== undefined) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '已指定契约，缺少对应的月度快照目录');
  }
  const snapshotId = typeof rawSnapshotId === 'string' ? rawSnapshotId.trim() : 'SNAP-SYN-RECALL-2026-11';

  const knownSynthetic = new Set([
    'SNAP-SYN-RECALL-2026-11',
    'SNAP-SYN-RECALL-2026-12',
    'SNAP-SYN-RECALL-BAD',
  ]);
  if (
    snapshotId === 'SNAP-SYN-RECALL-UNKNOWN' ||
    !knownSynthetic.has(snapshotId) ||
    sanitizeUpstreamErrorMessage(snapshotId) !== snapshotId
  ) {
    throw new UpstreamReadonlyError('UPSTREAM_ENTITY_NOT_FOUND', `未找到快照元数据：${snapshotId}`);
  }

  const badSnapshot = snapshotId === 'SNAP-SYN-RECALL-BAD';

  return deepFreeze({
    contract_id: contract.contract_id,
    dda_contract_version: '1.1.0',
    declared_gaps: declaredGaps,
    read_only: true as const,
    snapshot_id: snapshotId,
    published: !badSnapshot,
    quality_passed: !badSnapshot,
    coverage_min_month: '2024-09',
    coverage_max_month: snapshotId.includes('2026-12') ? '2026-12' : '2026-11',
    assets_present: [...REQUIRED_RECALL_ASSETS],
    source: 'synthetic',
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
  'offset',
]);

function searchDdaStores(
  args: Readonly<Record<string, unknown>>,
  contract: DdaContractSummary,
  env: Readonly<Record<string, string | undefined>>,
  options: { readonly profileLoader?: QualificationProfileLoader; readonly storeSearchCache?: StoreSearchCache } = {},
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
    ...(options.profileLoader === undefined ? {} : { profileLoader: options.profileLoader }),
    ...(options.storeSearchCache === undefined ? {} : { storeSearchCache: options.storeSearchCache }),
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
  options: { readonly profileLoader?: QualificationProfileLoader; readonly now?: Date } = {},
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
  // 真实契约或日常候选入口下，DKA 原文摘录属于 002 六项白名单；缺证/错证/过期默认拒绝。
  if (options.profileLoader !== undefined) {
    let allowed = false;
    try {
      const now = options.now ?? new Date();
      const profile = options.profileLoader(env);
      if (profile.dailyGrant !== undefined) {
        allowed = monthlyAllowsTool(profile, 'dka_get_recall_rules', now) &&
          monthlyAllowsAction(profile, 'read', now);
      } else {
        const syntheticOk = profile.receipt.candidate_use === 'synthetic_test_only'
          ? profile.syntheticTest !== undefined &&
            monthlyAllowsSyntheticAction(profile, 'read') && isSyntheticProfileEvidenceValid(profile, env)
          : (profile.syntheticTest === undefined ||
            (monthlyAllowsSyntheticAction(profile, 'read') && isSyntheticProfileEvidenceValid(profile, env)));
        allowed = monthlyAllowsTool(profile, 'dka_get_recall_rules') && syntheticOk;
      }
    } catch {
      allowed = false;
    }
    if (!allowed) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常候选未获准读取 DKA 规则');
    }
  } else if (env['DDA_CONTRACT_PATH'] !== undefined) {
    let allowed = false;
    try {
      const now = options.now ?? new Date();
      const profile = loadRuntimeQualificationProfile(env, now);
      allowed = monthlyAllowsTool(profile, 'dka_get_recall_rules', now) &&
        (profile.dailyGrant !== undefined
          ? monthlyAllowsAction(profile, 'read', now)
          : (profile.syntheticTest === undefined || monthlyAllowsSyntheticAction(profile, 'read')));
    } catch {
      allowed = false;
    }
    if (!allowed) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '月度 002 资格校验未通过，拒绝读取 DKA 规则');
    }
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
    ...(args['max_chars'] === undefined ? {} : { maxChars: options.profileLoader !== undefined && typeof args['max_chars'] === 'number'
      ? Math.min(args['max_chars'], 4000)
      : (args['max_chars'] as number) }),
  });
}

export function createRecallUpstreamTools(
  provider: UpstreamReadonlyProvider,
  env: Readonly<Record<string, string | undefined>> = {},
  options: { readonly profileLoader?: QualificationProfileLoader; readonly storeSearchCache?: StoreSearchCache; readonly now?: () => Date } = {},
): readonly ToolDefinition[] {
  const handlers: Readonly<Record<RecallUpstreamToolName, ToolHandler>> = Object.freeze({
    dda_get_member_snapshot_meta: (args) =>
      invokeUpstream(() => getMemberSnapshotMeta(isRecord(args) ? args : {}, provider.contract, env, options)),
    dda_search_stores: (args) =>
      invokeUpstream(() => searchDdaStores(isRecord(args) ? args : {}, provider.contract, env, options)),
    dka_get_recall_rules: (args) =>
      invokeUpstream(() => getDkaRecallRules(isRecord(args) ? args : {}, env, {
        ...(options.profileLoader !== undefined ? { profileLoader: options.profileLoader } : {}),
        ...(options.now !== undefined ? { now: options.now() } : {}),
      })),
  });

  const tools = RECALL_UPSTREAM_TOOL_SCHEMAS.map((schema) =>
    Object.freeze({
      name: schema.name,
      description: schema.description,
      inputSchema: schema.inputSchema,
      ...(schema.outputSchema === undefined ? {} : { outputSchema: schema.outputSchema }),
      handler: handlers[schema.name],
    } satisfies ToolDefinition),
  );
  if (options.profileLoader === undefined) return Object.freeze(tools);
  return Object.freeze(tools.map((tool) => Object.freeze({
    ...tool,
    handler: async (args: Readonly<Record<string, unknown>>): Promise<ToolInvocationResult> => {
      try {
        const result = await tool.handler(args);
        return sanitizeRecallModelResult(result, tool.name);
      } catch (error) {
        return {
          ok: false,
          output: {
            error: {
              code: 'TOOL_INTERNAL_ERROR',
              message: redactRecallModelText(error instanceof Error ? error.message : String(error)),
            },
          },
        };
      }
    },
  })));
}
