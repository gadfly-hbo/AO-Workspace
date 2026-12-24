#!/usr/bin/env node
/** 日常只读候选：召回专用运行端 MCP（只注册 3 项召回只读工具，独立召回运行库）。 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createRecallDailyRuntimeServer } from '../runtime/recall-daily-server.js';

const { server, close } = await createRecallDailyRuntimeServer({ env: process.env });
const transport = new StdioServerTransport();
let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void close().finally(() => process.exit(0));
  });
}
await server.connect(transport);
