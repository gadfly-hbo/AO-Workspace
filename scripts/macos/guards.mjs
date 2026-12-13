import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const MIN_NODE_VERSION = Object.freeze([22, 13, 0]);
export const DEFAULT_WORKBENCH_PORT = 8787;
export const WORKBENCH_SERVICE_ID = 'ao-workbench-local';

export const TRUSTED_ORIGIN_URLS = new Set([
  'https://github.com/gadfly-hbo/AO-Workspace.git',
  'https://github.com/gadfly-hbo/AO-Workspace',
]);

export function isTrustedOrigin(url) {
  return typeof url === 'string' && TRUSTED_ORIGIN_URLS.has(url.trim());
}

export function parseNodeVersion(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isNodeVersionSupported(raw, minimum = MIN_NODE_VERSION) {
  const parsed = parseNodeVersion(raw);
  if (parsed === null) return false;
  for (let index = 0; index < 3; index += 1) {
    if (parsed[index] > minimum[index]) return true;
    if (parsed[index] < minimum[index]) return false;
  }
  return true;
}

export function matchesProcess(record, snapshot) {
  return (
    Number.isInteger(record?.pid) &&
    record.pid > 1 &&
    typeof record.token === 'string' &&
    record.token.length > 0 &&
    typeof record.worker === 'string' &&
    record.worker.length > 0 &&
    typeof snapshot === 'string' &&
    snapshot.length > 0 &&
    snapshot === record.snapshot &&
    snapshot.includes(`${record.worker} ${record.token}`)
  );
}

export function processIdentityEnvironment() {
  // ps lstart is display text. Keep creation and observation independent of
  // Terminal/Finder locale and caller TZ, without changing the Host environment.
  const environment = { ...process.env, LC_ALL: 'C' };
  delete environment.TZ;
  return environment;
}

export const REQUIRED_BUILD_ARTIFACTS = Object.freeze([
  'packages/ao-core/dist/index.js',
  'packages/ao-mcp/dist/index.js',
  'packages/ao-cli/dist/index.js',
  'packages/ao-host/dist/index.js',
  'apps/ao-workbench/dist/index.html',
]);

export function missingBuildArtifacts(repo, existsFn = existsSync) {
  return REQUIRED_BUILD_ARTIFACTS.filter((relativePath) => !existsFn(join(repo, relativePath)));
}

export function validatePort(portInput) {
  const text = String(portInput ?? DEFAULT_WORKBENCH_PORT).trim();
  if (!/^[1-9]\d{0,4}$/.test(text) || Number(text) > 65535) {
    throw new Error('Launcher port must be an integer between 1 and 65535.');
  }
  return Number(text);
}

export function normalizeMacSystemPath(inputPath, { platform = process.platform, realpathFn = realpathSync } = {}) {
  let target = inputPath;
  if (platform === 'darwin') {
    for (const alias of ['/tmp', '/var']) {
      if (target === alias || target.startsWith(`${alias}/`)) {
        if (realpathFn(alias) !== `/private${alias}`) {
          throw new Error('Unexpected system directory alias.');
        }
        target = `/private${target}`;
      }
    }
  }
  return target;
}

export function validateStateDirectory(configuredPath, repo, options = {}) {
  if (typeof configuredPath !== 'string' || !isAbsolute(configuredPath)) {
    throw new Error('Launcher state directory must be an absolute path.');
  }
  const normalizedRepo = normalizeMacSystemPath(resolve(repo), options);
  const resolved = normalizeMacSystemPath(resolve(configuredPath), options);
  if (resolved === normalizedRepo || resolved.startsWith(`${normalizedRepo}/`)) {
    throw new Error('Launcher state and logs must be stored outside the source repository.');
  }
  return resolved;
}
