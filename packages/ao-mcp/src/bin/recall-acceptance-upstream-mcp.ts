#!/usr/bin/env node
/** G03-WB-01·002 A 阶段专用临时验收：召回上游端（仅 3 项只读工具）。 */
import { createRecallAcceptanceUpstreamServer } from '../acceptance/upstream-server.js';
import { runAcceptanceStdioServer } from '../acceptance/process.js';

const { server, close, context, verifyFinalSnapshot, checkSnapshotIdentity } = createRecallAcceptanceUpstreamServer({
  env: process.env,
  executablePath: process.argv[1] ?? '',
});
await runAcceptanceStdioServer(server, close, context, { verifyFinalSnapshot, checkSnapshotIdentity });
