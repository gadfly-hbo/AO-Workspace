#!/usr/bin/env node
/**
 * G03-WB-01/002-C02 方案 A 专用一次性隔离预览入口（未激活）。
 * 严禁从环境变量/参数注入测试公钥、自定义信任根或状态根。
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  C02_STATE_ROOT_DEFAULT,
  C02_TRUST_ROOT_DEFAULT,
  PINNED_C02_TRUSTED_ISSUERS,
  preflightC02IsolatedPreviewQualification,
  computeRecallBuildDigestFromPackageRoots,
} from '@ao/core';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRecallC02PreviewServer } from '../c02/preview-server.js';

if (process.argv.includes('--preflight')) {
  const mcpPackageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const decisionPackageRoot = resolve(mcpPackageRoot, '../ao-recall-decision');
  const actualBuildDigest = computeRecallBuildDigestFromPackageRoots(mcpPackageRoot, decisionPackageRoot);
  if (actualBuildDigest === null) {
    throw new Error('无法计算当前 C02 构建身份');
  }
  const loaded = preflightC02IsolatedPreviewQualification(process.env, {
    trustRootDir: C02_TRUST_ROOT_DEFAULT,
    stateRootDir: C02_STATE_ROOT_DEFAULT,
    runtimeRoot: resolve(mcpPackageRoot, '../..'),
    actualBuildDigest,
    pinnedIssuers: PINNED_C02_TRUSTED_ISSUERS,
  });
  console.log(JSON.stringify({
    ok: true,
    mode: 'preflight',
    work_order_id: loaded.binding.work_order_id,
    consumed: false,
    grant_id: loaded.binding.grant_id,
    run_id: loaded.binding.run_id,
  }));
  process.exit(0);
}

const { server, close } = createRecallC02PreviewServer({
  env: process.env,
  trustRootDir: C02_TRUST_ROOT_DEFAULT,
  stateRootDir: C02_STATE_ROOT_DEFAULT,
  pinnedIssuers: PINNED_C02_TRUSTED_ISSUERS,
});
const transport = new StdioServerTransport();

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void close(`closed_signal_${signal}`).finally(() => process.exit(0));
  });
}

await server.connect(transport);
