import { existsSync, readdirSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AO_CODE_VERSION } from './index.js';

interface PackageJson {
  name?: string;
  version?: string;
  private?: boolean;
  type?: string;
  packageManager?: string;
  engines?: { node?: string };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  exports?: Record<string, { types?: string; import?: string }>;
  files?: string[];
}

/** 从测试文件位置向上找含 pnpm-workspace.yaml 的目录，不写死绝对路径。 */
function findRepoRoot(start: string): string {
  let current = resolve(start);
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('未找到仓库根：向上未发现 pnpm-workspace.yaml');
    current = parent;
  }
}

const REPO_ROOT = findRepoRoot(dirname(fileURLToPath(import.meta.url)));
const PACKAGE_ROOT = join(REPO_ROOT, 'packages', 'ao-core');
const EXACT_VERSION = /^\d+\.\d+\.\d+$/;

async function readPackageJson(dir: string): Promise<PackageJson> {
  return JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as PackageJson;
}

async function listFilesRecursively(dir: string, skip: ReadonlySet<string>): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skip.has(entry.name)) continue;
      found.push(...(await listFilesRecursively(join(dir, entry.name), skip)));
    } else if (entry.isFile()) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

describe('仓库约定（AO-BASE-01 / R6 / R11）', () => {
  it('根 package.json：私有、ESM、packageManager 钉定 pnpm、声明 engines.node 与门禁脚本', async () => {
    const root = await readPackageJson(REPO_ROOT);

    expect(root.private).toBe(true);
    expect(root.type).toBe('module');
    expect(root.packageManager).toBe('pnpm@12.6.0');
    expect(root.engines?.node).toBe('>=22.13.0');
    for (const script of ['typecheck', 'build', 'test', 'test:coverage', 'smoke', 'check']) {
      expect(root.scripts?.[script], `缺少根脚本 ${script}`).toBeTruthy();
    }
    expect(root.dependencies).toBeUndefined();
  });

  it('根 devDependencies 仅含 TypeScript、Vitest、覆盖率工具且全部为精确版本', async () => {
    const root = await readPackageJson(REPO_ROOT);
    const devDependencies = root.devDependencies ?? {};

    expect(Object.keys(devDependencies).sort()).toEqual([
      '@vitest/coverage-v8',
      'typescript',
      'vitest',
    ]);
    for (const [name, version] of Object.entries(devDependencies)) {
      expect(version, `${name} 必须是精确版本`).toMatch(EXACT_VERSION);
    }
  });

  it('pnpm-workspace.yaml 登记 packages/* 且 pnpm-lock.yaml 存在', async () => {
    const workspace = await readFile(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspace).toContain('packages/*');
    expect(existsSync(join(REPO_ROOT, 'pnpm-lock.yaml'))).toBe(true);
  });

  it('pnpm 自有设置落在 pnpm-workspace.yaml（pnpm 12 不读 .npmrc），仓库根无 .npmrc', async () => {
    const workspace = await readFile(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspace).toMatch(/^\s*saveExact:\s*true\s*$/m);
    expect(workspace).toMatch(/^\s*updateNotifier:\s*false\s*$/m);
    expect(existsSync(join(REPO_ROOT, '.npmrc'))).toBe(false);
  });

  it('@ao/core 包：无运行时依赖，devDependencies 全为精确版本，入口指向 dist', async () => {
    const pkg = await readPackageJson(PACKAGE_ROOT);

    expect(pkg.name).toBe('@ao/core');
    expect(pkg.version).toBe('0.1.0');
    expect(pkg.private).toBe(true);
    expect(pkg.type).toBe('module');
    expect(pkg.engines?.node).toBe('>=22.13.0');
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.exports?.['.']?.types).toBe('./dist/index.d.ts');
    expect(pkg.exports?.['.']?.import).toBe('./dist/index.js');
    expect(pkg.files).toEqual(['dist']);

    const devDependencies = pkg.devDependencies ?? {};
    expect(Object.keys(devDependencies).sort()).toEqual(['@types/node']);
    for (const [name, version] of Object.entries(devDependencies)) {
      expect(version, `${name} 必须是精确版本`).toMatch(EXACT_VERSION);
    }
  });

  it('版本漂移断言：AO_CODE_VERSION 与 @ao/core package.json 的 version 一致', async () => {
    const pkg = await readPackageJson(PACKAGE_ROOT);
    expect(AO_CODE_VERSION).toBe(pkg.version);
  });

  it('工作树内不存在数据库与原始数据文件（从仓库根递归扫描，跳过 node_modules/.git/.local）', async () => {
    const files = await listFilesRecursively(REPO_ROOT, new Set(['node_modules', '.git', '.local']));
    const forbiddenSuffixes = ['.db', '.sqlite', '.duckdb', '.wal', '.shm', '.csv'];
    const forbidden = files.filter((file) => {
      const lower = file.toLowerCase();
      return (
        forbiddenSuffixes.some((suffix) => lower.endsWith(suffix)) ||
        lower.endsWith('.sql')
      );
    });

    expect(forbidden).toEqual([]);
  });

  it('构建配置声明 types: ["node"]（R17：引入 node:sqlite 后必需）', async () => {
    const buildConfig = JSON.parse(
      await readFile(join(PACKAGE_ROOT, 'tsconfig.build.json'), 'utf8'),
    ) as { compilerOptions?: { types?: string[] } };
    expect(buildConfig.compilerOptions?.types).toContain('node');
  });

  it('.local/ 内不存在数据库产物（排除 .local/货渠匹配讨论/ 用户资料）', () => {
    const localRoot = join(REPO_ROOT, '.local');
    if (!existsSync(localRoot)) return;
    const forbidden: string[] = [];
    const forbiddenSuffixes = ['.db', '.sqlite', '.duckdb', '.wal', '.shm'];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (entry.name === '货渠匹配讨论') continue;
          walk(join(dir, entry.name));
        } else if (entry.isFile()) {
          const lower = entry.name.toLowerCase();
          if (forbiddenSuffixes.some((suffix) => lower.endsWith(suffix))) {
            forbidden.push(join(dir, entry.name));
          }
        }
      }
    };
    walk(localRoot);
    expect(forbidden).toEqual([]);
  });
});