#!/usr/bin/env node
/**
 * `ao-recall-decision` 独立进程入口（仅绑定 `127.0.0.1`）。
 */
import { parseDecisionServerCliArgs, startRecallDecisionServerFromCli } from '../cli-start.js';

const { readOnlyPreview } = parseDecisionServerCliArgs(process.argv.slice(2));
const handle = await startRecallDecisionServerFromCli(process.argv.slice(2), process.env);
process.stdout.write(
  `[ao-recall-decision] listening on ${handle.baseUrl} (loopback only${readOnlyPreview ? ', read-only preview' : ''})\n`,
);

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void handle.close().finally(() => {
      process.exit(0);
    });
  });
}
