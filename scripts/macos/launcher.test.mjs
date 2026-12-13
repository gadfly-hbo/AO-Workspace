import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKBENCH_PORT,
  WORKBENCH_SERVICE_ID,
  isNodeVersionSupported,
  isTrustedOrigin,
  matchesProcess,
  missingBuildArtifacts,
  parseNodeVersion,
  validatePort,
  validateStateDirectory,
} from './guards.mjs';
import { openProductPage, productUrl, verifyWorkbenchHealth } from './open-product.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const freePort = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(freePort));
    });
  });
}

describe('根目录 macOS 一键 .command 入口', () => {
  const COMMANDS = [
    ['启动 AO-Workbench.command', 'start'],
    ['停止 AO-Workbench.command', 'stop'],
    ['更新并启动 AO-Workbench.command', 'update'],
  ];

  for (const [filename, action] of COMMANDS) {
    it(`${filename} 存在、具备可执行权限且指向 scripts/macos/command.sh ${action}`, () => {
      const fullPath = join(REPO_ROOT, filename);
      expect(existsSync(fullPath)).toBe(true);
      const mode = statSync(fullPath).mode;
      expect(mode & 0o111, `${filename} 必须带可执行权限`).not.toBe(0);
      const content = readFileSync(fullPath, 'utf8');
      expect(content).toContain('#!/bin/bash');
      expect(content).toContain(`scripts/macos/command.sh" ${action}`);
    });
  }

  it('scripts/macos/command.sh 存在且可执行', () => {
    const scriptPath = join(REPO_ROOT, 'scripts/macos/command.sh');
    expect(existsSync(scriptPath)).toBe(true);
    expect(statSync(scriptPath).mode & 0o111).not.toBe(0);
  });
});

describe('macOS 启动器守卫逻辑（guards.mjs）', () => {
  it('Node 版本下限 22.13.0 校验准确', () => {
    expect(parseNodeVersion('v25.9.0')).toEqual([25, 9, 0]);
    expect(isNodeVersionSupported('v22.13.0')).toBe(true);
    expect(isNodeVersionSupported('v25.9.0')).toBe(true);
    expect(isNodeVersionSupported('v22.12.9')).toBe(false);
    expect(isNodeVersionSupported('v20.19.0')).toBe(false);
    expect(isNodeVersionSupported('not-a-version')).toBe(false);
  });

  it('仅放行权威 AO HTTPS origin，拒绝伪造远端', () => {
    expect(isTrustedOrigin('https://github.com/gadfly-hbo/AO-Workspace.git')).toBe(true);
    expect(isTrustedOrigin('https://github.com/gadfly-hbo/AO-Workspace')).toBe(true);
    expect(isTrustedOrigin('https://github.com/evil/AO-Workspace.git')).toBe(false);
    expect(isTrustedOrigin('git@github.com:gadfly-hbo/AO-Workspace.git')).toBe(false);
  });

  it('PID 进程快照防误杀校验：精准匹配才返回 true', () => {
    const rec = {
      pid: 4242,
      token: 'tok-abc',
      worker: '/repo/scripts/macos/instance.mjs',
      snapshot: 'Sun Dec 13 10:00:00 2026 node /repo/scripts/macos/instance.mjs tok-abc /repo /state',
    };
    expect(matchesProcess(rec, rec.snapshot)).toBe(true);
    expect(matchesProcess(rec, `${rec.snapshot} extra`)).toBe(false);
    expect(matchesProcess({ ...rec, pid: 1 }, rec.snapshot)).toBe(false);
    expect(matchesProcess({ ...rec, token: 'other' }, rec.snapshot)).toBe(false);
  });

  it('状态目录严禁落在仓库内或使用相对路径（Fail-Closed）', () => {
    expect(() => validateStateDirectory('relative/dir', REPO_ROOT)).toThrow(/absolute/i);
    expect(() => validateStateDirectory(REPO_ROOT, REPO_ROOT)).toThrow(/outside/i);
    expect(() => validateStateDirectory(join(REPO_ROOT, '.local/launcher'), REPO_ROOT)).toThrow(/outside/i);
    const external = validateStateDirectory(join(tmpdir(), 'ao-launcher-test-check'), REPO_ROOT);
    expect(external).toContain('ao-launcher-test-check');
  });

  it('端口边界校验：默认 8787，拒绝 0 / 越界 / 非数字', () => {
    expect(validatePort(undefined)).toBe(DEFAULT_WORKBENCH_PORT);
    expect(validatePort('8787')).toBe(8787);
    expect(validatePort(65535)).toBe(65535);
    expect(() => validatePort(0)).toThrow();
    expect(() => validatePort(65536)).toThrow();
    expect(() => validatePort('abc')).toThrow();
  });

  it('构建产物缺失检测可精准列出缺失项', () => {
    const allMissing = missingBuildArtifacts('/fake/repo', () => false);
    expect(allMissing).toContain('apps/ao-workbench/dist/index.html');
    expect(allMissing).toContain('packages/ao-core/dist/index.js');
    expect(missingBuildArtifacts('/fake/repo', () => true)).toEqual([]);
  });
});

describe('前端入口核验与浏览器打开（open-product.mjs）', () => {
  it('productUrl 校验端口范围', () => {
    expect(productUrl(8787)).toBe('http://127.0.0.1:8787/');
    expect(() => productUrl(0)).toThrow();
  });

  it('健康检查与 HTML 均通过时在 macOS 上调用 /usr/bin/open', async () => {
    const calls = [];
    const fetcher = async (url) => {
      if (url.endsWith('/api/health')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            ready: true,
            service: WORKBENCH_SERVICE_ID,
            commit: 'abc123',
            sessionId: 'sess-1',
            skills: 6,
            tools: 15,
          }),
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      };
    };
    const execute = async (cmd, args) => {
      calls.push([cmd, args]);
      return { stdout: '', stderr: '' };
    };

    const result = await openProductPage(
      { port: 8787, commit: 'abc123' },
      { platform: 'darwin', fetcher, execute, disableBrowser: false },
    );
    expect(result.state).toBe('requested');
    expect(result.url).toBe('http://127.0.0.1:8787/');
    expect(calls).toEqual([['/usr/bin/open', ['http://127.0.0.1:8787/']]]);
  });

  it('service 身份不匹配或非 HTML 时拒绝打开浏览器并降级 manual', async () => {
    const fetcher = async () => ({
      ok: true,
      json: async () => ({ ok: true, ready: true, service: 'other-app', sessionId: 'x', skills: 6, tools: 15 }),
      headers: new Headers({ 'content-type': 'text/plain' }),
    });
    await expect(verifyWorkbenchHealth(8787, { fetcher })).rejects.toThrow(/identity/i);
    const result = await openProductPage(
      { port: 8787 },
      { platform: 'darwin', fetcher, disableBrowser: false },
    );
    expect(result.state).toBe('manual');
    expect(result.reason).toBe('product_unavailable');
  });

  it('/usr/bin/open 失败时降级 manual 且不抛异常', async () => {
    const fetcher = async (url) =>
      url.endsWith('/api/health')
        ? {
            ok: true,
            json: async () => ({
              ok: true,
              ready: true,
              service: WORKBENCH_SERVICE_ID,
              sessionId: 'sess-1',
              skills: 6,
              tools: 15,
            }),
          }
        : { ok: true, headers: new Headers({ 'content-type': 'text/html' }) };
    const result = await openProductPage(
      { port: 8787 },
      {
        platform: 'darwin',
        fetcher,
        execute: async () => {
          throw new Error('open failed');
        },
        disableBrowser: false,
      },
    );
    expect(result.state).toBe('manual');
    expect(result.reason).toBe('automatic_open_failed');
  });
});

describe('macOS 启动器真实生命周期集成（start → 复开 → stop → already_stopped）', () => {
  let tempStateDir = '';
  let testPort = 0;

  function runLauncher(action) {
    const output = execFileSync(process.execPath, [join(REPO_ROOT, 'scripts/macos/launcher.mjs'), action], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 120_000,
      env: {
        ...process.env,
        AO_LAUNCHER_STATE_DIR: tempStateDir,
        AO_WORKBENCH_PORT: String(testPort),
        AO_LAUNCHER_NO_BROWSER: '1',
      },
    }).trim();
    const lines = output.split('\n').filter(Boolean);
    return JSON.parse(lines.at(-1) ?? '{}');
  }

  beforeAll(async () => {
    tempStateDir = mkdtempSync(join(tmpdir(), 'ao-launcher-it-'));
    testPort = await getFreePort();
  });

  afterAll(() => {
    try {
      runLauncher('stop');
    } catch {
      // Best-effort cleanup if a test aborted mid-flight.
    }
    if (tempStateDir) {
      rmSync(tempStateDir, { recursive: true, force: true });
    }
  });

  it('可真实拉起脱离终端的 AO 工作台、复开不重复启进程、优雅停止并清理回执', async () => {
    const started = runLauncher('start');
    expect(started.event).toBe('running');
    expect(started.reused).toBe(false);
    expect(started.port).toBe(testPort);
    expect(started.skills).toBe(6);
    expect(started.tools).toBe(15);
    expect(started.browser?.reason).toBe('browser_disabled');
    expect(existsSync(join(tempStateDir, 'instance.json'))).toBe(true);
    expect(existsSync(join(tempStateDir, 'operation.lock'))).toBe(false);

    // Repeat start must reuse the exact same PID rather than spawning a second instance.
    const reused = runLauncher('start');
    expect(reused.event).toBe('running');
    expect(reused.reused).toBe(true);
    expect(reused.pid).toBe(started.pid);

    // Stop gracefully and clean receipt.
    const stopped = runLauncher('stop');
    expect(stopped.event).toBe('stopped');
    expect(stopped.pid).toBe(started.pid);
    expect(existsSync(join(tempStateDir, 'instance.json'))).toBe(false);

    // Repeat stop is idempotent.
    const alreadyStopped = runLauncher('stop');
    expect(alreadyStopped.event).toBe('already_stopped');
  }, 120_000);
});
