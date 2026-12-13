// Single detached process owning the real AO Workbench Host bridge.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { missingBuildArtifacts, processIdentityEnvironment, validatePort } from './guards.mjs';

const [token, repo, stateDir] = process.argv.slice(2);
if (!token || !repo || !stateDir) {
  throw new Error('Usage: node scripts/macos/instance.mjs <token> <repo> <stateDir>');
}

const missing = missingBuildArtifacts(repo);
if (missing.length > 0) {
  throw new Error(`Missing built AO artifacts: ${missing.join(', ')}`);
}

const port = validatePort(process.env.AO_WORKBENCH_PORT);
const commit = process.env.AO_WORKBENCH_COMMIT?.trim() || null;
const staticDir = join(repo, 'apps/ao-workbench/dist');
const instancePath = join(stateDir, 'instance.json');

const snapshot = execFileSync('/bin/ps', ['-ww', '-p', String(process.pid), '-o', 'lstart=', '-o', 'command='], {
  encoding: 'utf8',
  env: processIdentityEnvironment(),
}).trim();

writeFileSync(
  instancePath,
  JSON.stringify({
    pid: process.pid,
    token,
    repo,
    worker: process.argv[1],
    snapshot,
    commit,
    port,
    stateDir,
  }),
  { mode: 0o600 },
);

let bridge = null;
let closing = false;

function removeOwnReceipt() {
  try {
    if (!existsSync(instancePath)) return;
    const current = JSON.parse(readFileSync(instancePath, 'utf8'));
    if (current?.token === token && current?.pid === process.pid) {
      unlinkSync(instancePath);
    }
  } catch {
    // Preserve receipt on unexpected inspection errors.
  }
}

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  try {
    if (bridge !== null) await bridge.close();
  } catch {
    // Closing errors do not override exit code.
  }
  removeOwnReceipt();
  process.exit(code);
}

process.once('SIGINT', () => {
  void shutdown(0);
});
process.once('SIGTERM', () => {
  void shutdown(0);
});

try {
  const bridgeModulePath = join(repo, 'apps/ao-workbench/server/host-bridge.mjs');
  const { startHostBridge } = await import(pathToFileURL(bridgeModulePath).href);
  bridge = await startHostBridge({
    port,
    staticDir,
    allowedHosts: [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`],
    ...(commit !== null ? { commit } : {}),
  });
  console.log(
    JSON.stringify({
      event: 'ready',
      pid: process.pid,
      url: bridge.url,
      port: bridge.port,
      commit,
      staticDir,
    }),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  await shutdown(1);
}
