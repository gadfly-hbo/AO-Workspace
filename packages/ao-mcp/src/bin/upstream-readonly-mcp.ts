#!/usr/bin/env node
/**
 * `upstream-readonly-mcp` stdio 入口（分段 A3）。
 *
 * 纯 stdin/stdout JSON-RPC，无网络出网、无遥测；本文件是**只执行不导出**的薄壳：
 * 装配（含 `DDA_CONTRACT_PATH` 读取与契约 Fail-Closed 校验）全部在
 * `createUpstreamReadonlyServer` 内，这里只负责接入 stdio 与优雅退出。
 *
 * 契约路径缺失 → 使用内置合成契约样本；注入的契约不可读 / 不合规 → 启动即失败退出，
 * 绝不静默降级（spec §5.3 / §8）。
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createUpstreamReadonlyServer } from '../upstream/server.js';
import { loadRuntimeQualificationProfile } from '../upstream/recall-daily-formal.js';

const formalConfigured = ['DDA_CONTRACT_PATH', 'DOA_ROOT', 'DKA_ROOT'].every(
  (key) => (process.env[key] ?? '').trim() !== '',
);
const server = createUpstreamReadonlyServer({
  env: process.env,
  includeRecall: true,
  ...(formalConfigured ? { recallProfileLoader: (env) => loadRuntimeQualificationProfile(env) } : {}),
});
const transport = new StdioServerTransport();

let shuttingDown = false;

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void server.close().finally(() => {
      process.exit(0);
    });
  });
}

await server.connect(transport);