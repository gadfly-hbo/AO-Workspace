#!/usr/bin/env node
/**
 * `ao-runtime-mcp` stdio 入口（分段 B2）。
 *
 * 纯 stdin/stdout JSON-RPC，无网络出网、无遥测；本文件是**只执行不导出**的薄壳：
 * 装配（含 `AO_RUNTIME_DB_PATH` 惰性打开与共享库生命周期）全部在
 * `createAoRuntimeServer` 内，这里只负责接入 stdio 与优雅退出。
 *
 * 未注入 `AO_RUNTIME_DB_PATH` 时服务可启动（只读工具可用），需写库的工具
 * 会 Fail-Closed 返回 `AO_RUNTIME_DB_PATH_MISSING`，绝不回落默认路径（spec §8）。
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createAoRuntimeServer } from '../runtime/server.js';
import { loadRuntimeQualificationProfile } from '../upstream/recall-daily-formal.js';

const formalConfigured = ['DDA_CONTRACT_PATH', 'DOA_ROOT', 'DKA_ROOT'].every(
  (key) => (process.env[key] ?? '').trim() !== '',
);
const { server, close } = createAoRuntimeServer({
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
    void close().finally(() => {
      process.exit(0);
    });
  });
}

await server.connect(transport);