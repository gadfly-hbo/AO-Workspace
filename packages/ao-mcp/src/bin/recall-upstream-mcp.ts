#!/usr/bin/env node
/** 日常只读候选：召回专用上游 MCP（只注册 3 项召回上游工具，无通用/写工具）。 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createRecallDailyUpstreamServer } from '../upstream/recall-daily-server.js';

const server = createRecallDailyUpstreamServer({ env: process.env });
const transport = new StdioServerTransport();
let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void server.close().finally(() => process.exit(0));
  });
}
await server.connect(transport);
