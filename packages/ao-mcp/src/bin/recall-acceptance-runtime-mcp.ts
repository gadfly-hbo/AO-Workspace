#!/usr/bin/env node
/** G03-WB-01·002 A 阶段专用临时验收：召回运行端（仅 3 项只读工具）。 */
import { createRecallAcceptanceRuntimeServer } from '../acceptance/runtime-server.js';
import { runAcceptanceStdioServer } from '../acceptance/process.js';

const { server, close, context, verifyFinalSnapshot, checkSnapshotIdentity } = await createRecallAcceptanceRuntimeServer({
  env: process.env,
  executablePath: process.argv[1] ?? '',
});
await runAcceptanceStdioServer(server, close, context, { verifyFinalSnapshot, checkSnapshotIdentity });
