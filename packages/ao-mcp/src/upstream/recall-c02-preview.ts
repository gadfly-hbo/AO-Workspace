/**
 * G03-WB-01/002-C02 方案 A 专用隔离预览资格加载器（未激活，非日常）。
 *
 * - 固定信任 DAPM C02-issuer.public.json（PINNED_C02_TRUSTED_ISSUERS），绝不用于日常根。
 * - 不提供环境变量/请求参数自授或测试公钥注入；测试仅通过代码显式传 options.pinnedIssuers。
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAILY_002_DECLARED_GAPS,
  RecallKernelError,
  computeRecallBuildDigestFromPackageRoots,
  loadC02IsolatedPreviewQualification,
} from '@ao/core';
import type { LoadedC02Qualification, PinnedC02IssuerKey } from '@ao/core';
import { deepFreeze } from '../schemas/upstream.js';
import { PROPOSED_READ_ONLY_TOOLS } from './recall-monthly.js';
import type { MonthlyProfile } from './recall-monthly.js';

export interface LoadC02IsolatedPreviewProfileOptions {
  readonly trustRootDir?: string;
  readonly stateRootDir?: string;
  readonly runtimeRootDir?: string;
  readonly now?: Date;
  readonly verifySnapshotFiles?: boolean;
  /** 仅限隔离合成测试代码注入测试签发公钥；真实 bin 永不传入此参数。 */
  readonly pinnedIssuers?: readonly PinnedC02IssuerKey[];
}

export interface LoadedC02ProfileResult {
  readonly profile: MonthlyProfile;
  readonly qualification: LoadedC02Qualification;
}

const C02_PREVIEW_DISCLOSURE =
  'G03-WB-01/002-C02 单店单月（2026-10、B2、全活跃度、向上取整 20% 对照）一次性隔离运营候选预览；严禁纳入 11 月观察或受其影响的近期门店归属；零有效剔除依据 C01 与用户裁决仅限本单；不包含触达许可核验，不宣称可触达。';

export function loadC02IsolatedPreviewProfileWithContext(
  env: Readonly<Record<string, string | undefined>>,
  options: LoadC02IsolatedPreviewProfileOptions = {},
): LoadedC02ProfileResult {
  const mcpPackageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const decisionPackageRoot = resolve(mcpPackageRoot, '../ao-recall-decision');
  const actualBuildDigest = computeRecallBuildDigestFromPackageRoots(mcpPackageRoot, decisionPackageRoot);
  if (actualBuildDigest === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '无法计算当前 C02 构建身份，拒绝隔离预览资格');
  }
  const runtimeRoot = options.runtimeRootDir ?? resolve(mcpPackageRoot, '../..');
  const qualification = loadC02IsolatedPreviewQualification(env, {
    ...(options.trustRootDir === undefined ? {} : { trustRootDir: options.trustRootDir }),
    ...(options.stateRootDir === undefined ? {} : { stateRootDir: options.stateRootDir }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.verifySnapshotFiles === undefined ? {} : { verifySnapshotFiles: options.verifySnapshotFiles }),
    ...(options.pinnedIssuers === undefined ? {} : { pinnedIssuers: options.pinnedIssuers }),
    runtimeRoot,
    actualBuildDigest,
  });
  const binding = qualification.binding;
  const receipt = {
    status: 'c02_isolated_preview_granted' as const,
    daily_use: false,
    business_writes: false,
    qualification_version: 'c02-isolated-preview-v1',
    qualification_sha256: qualification.qualificationSha256,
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
    candidate_use: 'c02_isolated_preview_granted' as const,
    effective_tools: [...binding.allowed_tools],
    proposed_read_only: [...PROPOSED_READ_ONLY_TOOLS],
    activated: false,
    real_data_access: true,
    valid_from: binding.valid_from,
    expires_exclusive: binding.expires_exclusive,
  };
  const profile: MonthlyProfile = {
    receipt,
    c02PreviewGrant: binding,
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
      id: 'c02-isolated-preview-no-gap-exception',
      sha256: binding.release_lock_sha256,
      triples: [],
    },
    allowedTools: [...binding.allowed_tools],
    proposedTools: [...PROPOSED_READ_ONLY_TOOLS],
    analysisBasis: {
      scope: 'c02_isolated_preview_scope',
      disclosure: C02_PREVIEW_DISCLOSURE,
      inherit_historical_exclusions: false,
      inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false,
      existing_global_exclusions_remain_effective: true,
      allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 1 },
  };
  return Object.freeze({ profile: deepFreeze(profile), qualification });
}

export function loadC02IsolatedPreviewProfile(
  env: Readonly<Record<string, string | undefined>>,
  options: LoadC02IsolatedPreviewProfileOptions = {},
): MonthlyProfile {
  return loadC02IsolatedPreviewProfileWithContext(env, options).profile;
}
