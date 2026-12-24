/**
 * 终审服务命令行入口参数解析：仅接受已知参数，未知参数 Fail-Closed。
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAILY_FORMAL_TRUST_ROOT, RecallKernelError, computeRecallBuildDigestFromPackageRoots, loadDailyQualification } from '@ao/core';
import { DecisionServerError } from './server.js';
import { createRecallDecisionServer } from './server.js';
import type { DecisionCurrentQualification, DecisionServerHandle } from './types.js';

export interface DecisionCliOptions {
  readonly readOnlyPreview: boolean;
}

export function parseDecisionServerCliArgs(argv: readonly string[]): DecisionCliOptions {
  let readOnlyPreview = false;
  for (const arg of argv) {
    if (arg === '--read-only-preview') {
      readOnlyPreview = true;
      continue;
    }
    throw new DecisionServerError('DECISION_ARG_INVALID', `未知参数：${arg}`);
  }
  return { readOnlyPreview };
}

export async function startRecallDecisionServerFromCli(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): Promise<DecisionServerHandle> {
  const { readOnlyPreview } = parseDecisionServerCliArgs(argv);
  const distDir = dirname(fileURLToPath(import.meta.url));
  const mcpPackageRoot = resolve(distDir, '../../ao-mcp');
  const decisionPackageRoot = resolve(distDir, '..');
  const runtimeRoot = resolve(distDir, '../../..');
  const qualificationProfileLoader = (envValue: Readonly<Record<string, string | undefined>>): DecisionCurrentQualification => {
    if (!existsSync(DAILY_FORMAL_TRUST_ROOT)) {
      throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '缺少日常正式资格守卫，禁止签核');
    }
    const actualBuildDigest = computeRecallBuildDigestFromPackageRoots(mcpPackageRoot, decisionPackageRoot);
    if (actualBuildDigest === null) {
      throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '无法计算当前 AO 构建身份，禁止签核');
    }
    const loaded = loadDailyQualification(envValue, { actualBuildDigest, runtimeRoot });
    return { dailyGrant: loaded.binding, externalKnowledgeWindow: loaded.externalKnowledge };
  };
  return createRecallDecisionServer({
    env,
    ...(readOnlyPreview ? { readOnlyPreview: true } : { qualificationProfileLoader }),
  });
}
