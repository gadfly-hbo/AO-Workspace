import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import {
  RUNTIME_DB_PATH_ENV,
  RUNTIME_MUTATED_EVENT,
  RuntimeStoreError,
  createRuntimeEventBus,
  discoverRepoRoots,
  openRuntimeStore,
  openRuntimeStoreFromEnv,
  resolveRuntimeDbPath,
} from '../index.js';
import * as runtimeEntry from './index.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DIST_DIR = join(REPO_ROOT, 'packages', 'ao-core', 'dist');

function listDtsFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listDtsFiles(path));
    } else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      found.push(path);
    }
  }
  return found;
}

/** R17：公开 .d.ts 不得泄漏 Node 内置模块类型、NodeJS 命名空间或 Buffer。 */
function findNodeTypeLeaks(files: readonly string[]): string[] {
  const offenders: string[] = [];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    if (
      /from\s+['"]node:/.test(content) ||
      /\bNodeJS\./.test(content) ||
      /\bBuffer\b/.test(content)
    ) {
      offenders.push(file);
    }
  }
  return offenders;
}

describe('公开导出（AO-BASE-05 / AO-BASE-06）', () => {
  it('主入口导出 Runtime Store 与事件总线的全部公开符号', () => {
    expect(core.RUNTIME_LEDGERS).toBe(runtimeEntry.RUNTIME_LEDGERS);
    expect(core.RUNTIME_TABLE_NAMES).toBe(runtimeEntry.RUNTIME_TABLE_NAMES);
    expect(core.isRuntimeTableName).toBe(runtimeEntry.isRuntimeTableName);
    expect(core.primaryKeyOf).toBe(runtimeEntry.primaryKeyOf);
    expect(core.RUNTIME_DB_PATH_ENV).toBe(RUNTIME_DB_PATH_ENV);
    expect(core.resolveRuntimeDbPath).toBe(resolveRuntimeDbPath);
    expect(core.discoverRepoRoots).toBe(discoverRepoRoots);
    expect(core.RuntimeStoreError).toBe(RuntimeStoreError);
    expect(core.openRuntimeStore).toBe(openRuntimeStore);
    expect(core.openRuntimeStoreFromEnv).toBe(openRuntimeStoreFromEnv);
    expect(core.RUNTIME_MUTATED_EVENT).toBe(RUNTIME_MUTATED_EVENT);
    expect(core.createRuntimeEventBus).toBe(createRuntimeEventBus);
    expect(core.createRuntimeMutatedEvent).toBe(runtimeEntry.createRuntimeMutatedEvent);

    for (const value of [
      core.isRuntimeTableName,
      core.primaryKeyOf,
      core.resolveRuntimeDbPath,
      core.discoverRepoRoots,
      core.openRuntimeStore,
      core.openRuntimeStoreFromEnv,
      core.createRuntimeEventBus,
      core.createRuntimeMutatedEvent,
    ]) {
      expect(typeof value).toBe('function');
    }
    expect(core.RUNTIME_DB_PATH_ENV).toBe('AO_RUNTIME_DB_PATH');
    expect(core.RUNTIME_MUTATED_EVENT).toBe('runtime.mutated');
    expect(core.RUNTIME_TABLE_NAMES).toHaveLength(9);
    expect(core.RUNTIME_LEDGERS).toHaveLength(9);
  });

  it('夹具仍不从主入口导出', () => {
    const leaking = Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key));
    expect(leaking).toEqual([]);
  });
});

describe('构建产物的类型面不泄漏 Node 类型（R17）', () => {
  it('dist 已构建时，所有 .d.ts 不含 node: 导入、NodeJS. 或 Buffer', () => {
    if (!existsSync(DIST_DIR)) {
      // 未构建时该断言不适用；pnpm check 会先 build 再跑 smoke，构建后本用例照常生效。
      return;
    }
    const dtsFiles = listDtsFiles(DIST_DIR);
    expect(dtsFiles.length).toBeGreaterThan(0);
    expect(findNodeTypeLeaks(dtsFiles)).toEqual([]);
    expect(existsSync(join(DIST_DIR, 'fixtures'))).toBe(false);
  });

  it('泄漏扫描器具备判别力（变异副本上能分别识别三种泄漏）', () => {
    const mutationRoot = mkdtempSync(join(tmpdir(), 'ao-mutation-types-'));
    try {
      if (existsSync(DIST_DIR)) {
        cpSync(DIST_DIR, join(mutationRoot, 'dist'), { recursive: true });
      }
      const baseline = join(mutationRoot, 'baseline.d.ts');
      writeFileSync(baseline, 'export declare const ok: string;\n');
      expect(findNodeTypeLeaks([baseline])).toEqual([]);

      const cases: ReadonlyArray<readonly [string, string]> = [
        ['node-import.d.ts', "import type { Stats } from 'node:fs';\nexport declare const s: Stats;\n"],
        ['nodejs-ns.d.ts', 'export declare const timer: NodeJS.Timeout;\n'],
        ['buffer.d.ts', 'export declare const raw: Buffer;\n'],
      ];
      const files: string[] = [];
      for (const [name, content] of cases) {
        const file = join(mutationRoot, name);
        writeFileSync(file, content);
        files.push(file);
      }
      const leaks = findNodeTypeLeaks(files).map((file) => file.slice(mutationRoot.length + 1));
      expect(leaks.sort()).toEqual(['buffer.d.ts', 'node-import.d.ts', 'nodejs-ns.d.ts']);

      if (existsSync(DIST_DIR)) {
        // 真实构建副本原样通过扫描，证明判别力不是靠空目录得来。
        const copied = listDtsFiles(join(mutationRoot, 'dist'));
        expect(copied.length).toBeGreaterThan(0);
        expect(findNodeTypeLeaks(copied)).toEqual([]);
      }
    } finally {
      rmSync(mutationRoot, { recursive: true, force: true });
    }
  });
});