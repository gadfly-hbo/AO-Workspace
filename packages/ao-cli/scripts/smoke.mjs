/**
 * `ao` CLI 真实子进程冒烟（spec §9.8）。
 *
 * 以子进程运行**构建产物** `dist/bin/ao.js`：
 * - 上游命令 `dda list-assets --json`：退出 0、stdout 可解析；
 * - 运行态命令 `m1 check-pls --json`（临时 `AO_RUNTIME_DB_PATH`）：退出 0、信封 ok；
 * - Fail-Closed 命令（M6 聚类门禁）：退出 1、stdout 为失败信封；
 * - 参数错误（未知命令）：退出 2。
 * 任一不符即非 0 退出；临时库落在仓库外并在结束时清理。
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_BIN = join(HERE, '..', 'dist', 'bin', 'ao.js');

function fail(message) {
  console.error(`[smoke] FAIL: ${message}`);
  process.exit(1);
}

function runCli(args, env) {
  const result = spawnSync(process.execPath, [CLI_BIN, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 30000,
  });
  if (result.error !== undefined && result.error !== null) {
    fail(`无法运行 CLI：${String(result.error)}`);
  }
  return result;
}

function parseStdout(result, label) {
  try {
    return JSON.parse(result.stdout);
  } catch {
    return fail(`${label} stdout 不是合法 JSON：${String(result.stdout).slice(0, 300)}`);
  }
}

const tempRoot = mkdtempSync(join(tmpdir(), 'ao-cli-smoke-'));
const runtimeEnv = { AO_RUNTIME_DB_PATH: join(tempRoot, 'runtime', 'runtime.db') };

try {
  const upstream = runCli(['dda', 'list-assets', '--json'], {});
  if (upstream.status !== 0) {
    fail(`dda list-assets 退出码应为 0，实际 ${String(upstream.status)}（stderr：${upstream.stderr}）`);
  }
  const assets = parseStdout(upstream, 'dda list-assets');
  if (assets.contract_id !== 'domain-data-contract' || !Array.isArray(assets.assets)) {
    fail(`dda list-assets 输出不符合预期：${upstream.stdout.slice(0, 300)}`);
  }

  const runtime = runCli(
    ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist', '--json'],
    runtimeEnv,
  );
  if (runtime.status !== 0) {
    fail(`m1 check-pls 退出码应为 0，实际 ${String(runtime.status)}（stderr：${runtime.stderr}）`);
  }
  const envelope = parseStdout(runtime, 'm1 check-pls');
  if (envelope.ok !== true || envelope.data?.gate_status !== 'full') {
    fail(`m1 check-pls 信封不符合预期：${runtime.stdout.slice(0, 300)}`);
  }

  const failClosed = runCli(
    ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-202', '--action', 'inspect', '--json'],
    runtimeEnv,
  );
  if (failClosed.status !== 1) {
    fail(`M6 聚类门禁退出码应为 1，实际 ${String(failClosed.status)}`);
  }
  const failure = parseStdout(failClosed, 'M6 聚类门禁');
  if (failure.ok !== false || failure.error?.code !== 'CLUSTERING_GATE_UNMET') {
    fail(`M6 聚类门禁失败信封不符合预期：${failClosed.stdout.slice(0, 300)}`);
  }

  const usage = runCli(['foo', 'bar'], {});
  if (usage.status !== 2 || !String(usage.stderr).includes('未知命令')) {
    fail(`未知命令退出码应为 2 且在 stderr 提示，实际 ${String(usage.status)}（stderr：${usage.stderr}）`);
  }
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

console.log('[smoke] OK: ao CLI 可经真实子进程运行（上游 / 运行态 / Fail-Closed / 参数错误 四路退出码与 --json 输出通过）');