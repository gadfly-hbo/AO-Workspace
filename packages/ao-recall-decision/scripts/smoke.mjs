/**
 * `@ao/recall-decision` 构建产物真实进程冒烟（127.0.0.1 随机端口）。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BIN = join(HERE, '..', 'dist', 'bin', 'decision-server.js');
const tempRoot = mkdtempSync(join(tmpdir(), 'ao-recall-decision-smoke-'));
const dbDir = join(tempRoot, 'db');
mkdirSync(dbDir, { recursive: true });
const dbPath = join(dbDir, 'ao.sqlite');

function fail(msg) {
  console.error(`[decision-smoke] FAIL: ${msg}`);
  process.exit(1);
}

const child = spawn(process.execPath, [BIN], {
  env: {
    ...process.env,
    AO_RUNTIME_DB_PATH: dbPath,
    AO_RECALL_DECISION_PORT: '0',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  const baseUrl = await new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`启动超时; stderr=${stderr}`)), 10_000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const m = /http:\/\/127\.0\.0\.1:\d+/.exec(stdout);
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`进程提前退出 code=${String(code)}; stderr=${stderr}`));
    });
  });

  const health = await fetch(`${baseUrl}/health`);
  if (health.status !== 200) fail(`/health 状态码非 200：${String(health.status)}`);
  const hJson = await health.json();
  if (hJson.host !== '127.0.0.1') fail(`/health host 非 127.0.0.1：${String(hJson.host)}`);

  const notFound = await fetch(`${baseUrl}/decisions/TKT-SMOKE-NONE`);
  if (notFound.status !== 404) fail(`未知票据状态码应为 404：${String(notFound.status)}`);

  console.log(`[decision-smoke] OK: 构建产物仅绑定 127.0.0.1（${baseUrl}），/health 200 与 /decisions/:ticket 404 通过`);
} finally {
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      child.kill('SIGKILL');
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
  rmSync(tempRoot, { recursive: true, force: true });
}
