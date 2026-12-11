import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REPO_ROOT } from './test-support.js';

const SCRIPT = join(REPO_ROOT, 'packages/ao-host/scripts/check-sdk-boundary.mjs');
// 运行时拼接，避免本测试源码自身成为静态扫描的违规样本。
const PI_CODING_AGENT = ['@earendil-works', 'pi-coding-agent'].join('/');
const PI_MCP = ['@earendil-works', 'pi-mcp'].join('/');
const MCP_SDK = ['@modelcontextprotocol', 'sdk'].join('/');
const HOST_DIR = join(REPO_ROOT, 'packages/ao-host');

interface RunResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runScript(args: readonly string[]): RunResult {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const tempDirs: string[] = [];

function fixtureRepo(): { repoRoot: string; hostDir: string } {
  const repoRoot = mkdtempSync(join(tmpdir(), 'ao-boundary-test-'));
  tempDirs.push(repoRoot);
  const hostDir = join(repoRoot, 'packages/ao-host');
  mkdirSync(join(hostDir, 'src'), { recursive: true });
  writeFileSync(
    join(repoRoot, 'package.json'),
    JSON.stringify({ name: 'fixture', private: true }),
    'utf8',
  );
  writeFileSync(
    join(hostDir, 'package.json'),
    JSON.stringify({
      name: '@ao/host',
      dependencies: {
        [PI_CODING_AGENT]: '1.9.1',
        [PI_MCP]: '1.9.1',
      },
    }),
    'utf8',
  );
  writeFileSync(
    join(hostDir, 'src', 'sdk.ts'),
    `export { VERSION } from '${PI_CODING_AGENT}';\nexport { McpClient } from '${PI_MCP}';\nexport { InMemoryTransport, createInMemoryTransportPair } from '${PI_MCP}/testing';\n`,
    'utf8',
  );
  return { repoRoot, hostDir };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('单一官方导入面静态边界（H01）', () => {
  it('当前仓库通过：精确 1.9.1、仅 sdk.ts 导入、无 patchedDependencies/深层导入', () => {
    const result = runScript(['--repo-root', REPO_ROOT, '--host-dir', HOST_DIR]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout) as { ok: boolean; violations: unknown[]; checkedFiles: string[] };
    expect(report.ok).toBe(true);
    expect(report.violations).toEqual([]);
    expect(report.checkedFiles).toContain('packages/ao-host/src/sdk.ts');
    expect(report.checkedFiles.length).toBeGreaterThan(5);
  });

  it('第二个 Host 模块导入 Pi SDK 时失败（sdk-import-surface）', () => {
    const { repoRoot, hostDir } = fixtureRepo();
    writeFileSync(
      join(hostDir, 'src', 'leak.ts'),
      `import { VERSION } from '${PI_CODING_AGENT}';\nexport const v = VERSION;\n`,
      'utf8',
    );
    const result = runScript(['--repo-root', repoRoot, '--host-dir', hostDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout) as { ok: boolean; violations: { code: string }[] };
    expect(report.ok).toBe(false);
    expect(report.violations.map((item) => item.code)).toContain('sdk-import-surface');
  });

  it('sdk.ts 深层导入 node_modules 或非公开子路径时失败', () => {
    const { repoRoot, hostDir } = fixtureRepo();
    writeFileSync(
      join(hostDir, 'src', 'sdk.ts'),
      `export { VERSION } from '${PI_CODING_AGENT}/dist/index.js';\nexport { x } from '/repo/node_modules/${PI_MCP}/dist/index.js';\n`,
      'utf8',
    );
    const result = runScript(['--repo-root', repoRoot, '--host-dir', hostDir]);
    expect(result.status).toBe(1);
    const codes = (JSON.parse(result.stdout) as { violations: { code: string }[] }).violations.map(
      (item) => item.code,
    );
    expect(codes).toContain('sdk-import-specifier');
    expect(codes).toContain('node-modules-import');
  });

  it('版本漂移、patchedDependencies 与直接导入 MCP SDK 均失败', () => {
    const { repoRoot, hostDir } = fixtureRepo();
    writeFileSync(
      join(hostDir, 'package.json'),
      JSON.stringify({
        name: '@ao/host',
        dependencies: {
          [PI_CODING_AGENT]: '1.9.2',
          [PI_MCP]: '1.9.1',
        },
        patchedDependencies: { something: 'patches/x.patch' },
      }),
      'utf8',
    );
    writeFileSync(
      join(repoRoot, 'package.json'),
      JSON.stringify({ name: 'fixture', patchedDependencies: {} }),
      'utf8',
    );
    writeFileSync(join(repoRoot, 'pnpm-workspace.yaml'), 'patchedDependencies:\n  x: y\n', 'utf8');
    writeFileSync(
      join(hostDir, 'src', 'mcp.ts'),
      `import { Server } from '${MCP_SDK}/server/index.js';\nexport const s = Server;\n`,
      'utf8',
    );
    const result = runScript(['--repo-root', repoRoot, '--host-dir', hostDir]);
    expect(result.status).toBe(1);
    const codes = new Set(
      (JSON.parse(result.stdout) as { violations: { code: string }[] }).violations.map(
        (item) => item.code,
      ),
    );
    expect(codes.has('sdk-version')).toBe(true);
    expect(codes.has('patched-dependencies')).toBe(true);
    expect(codes.has('mcp-sdk-import')).toBe(true);
  });

  it('缺少 Host package.json 时失败（manifest-missing）', () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'ao-boundary-empty-'));
    tempDirs.push(repoRoot);
    const hostDir = join(repoRoot, 'packages/ao-host');
    mkdirSync(hostDir, { recursive: true });
    writeFileSync(join(repoRoot, 'package.json'), '{}', 'utf8');
    const result = runScript(['--repo-root', repoRoot, '--host-dir', hostDir]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('manifest-missing');
  });
});