/**
 * G03-WB-01·002 日常完整入口正式资格加载器（未激活）。
 *
 * - 普通入口默认从稳定私有根读取并验签正式资格；不存在正式根的普通入口退回旧静态候选（仍全部拒绝写入）。
 * - 测试进程可在隔离信任根内使用同一套验签、版本/来源/撤回/绑定判定与原业务处理器；
 *   不提供环境布尔开关、模板放行或请求自授权。
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RecallKernelError, DAILY_002_DECLARED_GAPS, DAILY_FORMAL_TRUST_ROOT, loadDailyQualification, computeRecallBuildDigestFromPackageRoots } from '@ao/core';
import type { PinnedDailyIssuerKey } from '@ao/core';
import { deepFreeze } from '../schemas/upstream.js';
import { loadMonthlyProfile, PROPOSED_READ_ONLY_TOOLS, SNAPSHOT_ANALYSIS_DISCLOSURE } from './recall-monthly.js';
import type { MonthlyProfile } from './recall-monthly.js';

export interface LoadDailyQualificationProfileOptions {
  readonly trustRootDir?: string;
  readonly runtimeRootDir?: string;
  readonly now?: Date;
  readonly pinnedIssuers?: readonly PinnedDailyIssuerKey[];
  readonly revocationStatePath?: string;
}

const DAILY_DISCLOSURE = '002 月度快照统计与运营名单圈选以本次获准来源、版本、业务入选条件及已生效排除依据为限；不包含会员触达许可核验，不能据此声称已核准触达，导出人数不等同于实际触达人数。';

export function loadDailyQualificationProfile(
  env: Readonly<Record<string, string | undefined>>,
  options: LoadDailyQualificationProfileOptions = {},
): MonthlyProfile {
  const mcpPackageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const decisionPackageRoot = resolve(mcpPackageRoot, '../ao-recall-decision');
  const actualBuildDigest = computeRecallBuildDigestFromPackageRoots(mcpPackageRoot, decisionPackageRoot);
  if (actualBuildDigest === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '无法计算当前 AO 构建身份，拒绝日常正式资格');
  }
  const runtimeRoot = options.runtimeRootDir ?? resolve(mcpPackageRoot, '../..');
  const loaded = loadDailyQualification(env, {
    ...(options.trustRootDir === undefined ? {} : { trustRootDir: options.trustRootDir }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.pinnedIssuers === undefined ? {} : { pinnedIssuers: options.pinnedIssuers }),
    ...(options.revocationStatePath === undefined ? {} : { revocationStatePath: options.revocationStatePath }),
    runtimeRoot,
    actualBuildDigest,
  });
  const binding = loaded.binding;
  const receipt = {
    status: 'daily_formal_granted' as const,
    daily_use: true,
    business_writes: true,
    qualification_version: 'daily-formal-v1',
    qualification_sha256: loaded.qualificationSha256,
    package_id: binding.snapshot_id,
    snapshot_contract_version: binding.snapshot_contract_version,
    snapshot_contract_sha256: binding.snapshot_contract_sha256,
    processing_version: binding.processing_version,
    manifest_sha256: binding.dda_manifest_sha256,
    dda_contract_version: binding.consumption_contract_version,
    schema_migration: '011',
    contract_sha256: binding.consumption_contract_sha256,
    declared_gaps: [...DAILY_002_DECLARED_GAPS],
    monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
    doa_contract_version: binding.doa_monthly_version,
    base_contract_version: binding.doa_base_version,
    extension_sha256: binding.doa_extension_sha256,
    shape_sha256: binding.doa_shape_sha256,
    dka_tag: binding.dka_tag,
    dka_commit: binding.dka_commit,
    candidate_use: 'daily_formal_granted' as const,
    effective_tools: [...binding.allowed_tools],
    proposed_read_only: [...PROPOSED_READ_ONLY_TOOLS],
    activated: true,
    real_data_access: true,
    valid_from: binding.valid_from,
    ...(binding.expires_exclusive === undefined ? {} : { expires_exclusive: binding.expires_exclusive }),
  };
  const profile: MonthlyProfile = {
    receipt,
    dailyGrant: binding,
    externalKnowledgeWindow: loaded.externalKnowledge,
    snapshot: {
      snapshot_id: binding.snapshot_id,
      contract_version: binding.snapshot_contract_version,
      processing_version: binding.processing_version,
      coverage_min_month: binding.coverage_min_month,
      coverage_max_month: binding.coverage_max_month,
      manifest_sha256: binding.dda_manifest_sha256,
    },
    metricIds: [
      'member_count', 'recall_rate', 'incremental_recall_rate',
      'returned_member_count', 'prior_pool_count',
    ],
    identityGap: {
      id: 'daily-formal-store-scoped',
      sha256: binding.release_lock_sha256,
      triples: [],
    },
    allowedTools: [...binding.allowed_tools],
    proposedTools: [...PROPOSED_READ_ONLY_TOOLS],
    analysisBasis: {
      scope: 'daily_formal_grant_scope',
      disclosure: DAILY_DISCLOSURE,
      inherit_historical_exclusions: true,
      inherit_historical_anomaly_decisions: true,
      alter_existing_rulings: false,
      existing_global_exclusions_remain_effective: true,
      allow_execution_reuse: true,
    },
    readOnlyLimits: { store_search_max: 10 },
  };
  return deepFreeze(profile);
}

/** 普通入口默认：稳定正式资格根存在则走正式验签，否则保持旧静态候选（无写入授权）。 */
export function loadRuntimeQualificationProfile(
  env: Readonly<Record<string, string | undefined>>,
  now: Date = new Date(),
): MonthlyProfile {
  if (existsSync(DAILY_FORMAL_TRUST_ROOT)) {
    return loadDailyQualificationProfile(env, { now });
  }
  return loadMonthlyProfile(env, now);
}

export { SNAPSHOT_ANALYSIS_DISCLOSURE };
