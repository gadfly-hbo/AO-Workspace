import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeStoreError } from './errors.js';
import { openRuntimeStore } from './sqlite-store.js';

const sqliteMock = vi.hoisted(() => ({
  closeCalls: 0,
  instances: [] as Array<{ close(): void }>,
}));

vi.mock('node:sqlite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:sqlite')>();
  class ExecFailDatabaseSync extends actual.DatabaseSync {
    constructor(...args: ConstructorParameters<typeof actual.DatabaseSync>) {
      super(...args);
      sqliteMock.instances.push(this);
    }

    override exec(_sql: string): void {
      throw new Error('forced exec failure');
    }

    override close(): void {
      sqliteMock.closeCalls += 1;
      super.close();
    }
  }
  return { ...actual, DatabaseSync: ExecFailDatabaseSync };
});

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-open-failure-'));
  sqliteMock.closeCalls = 0;
  sqliteMock.instances = [];
});

afterEach(() => {
  for (const instance of sqliteMock.instances) {
    try {
      instance.close();
    } catch {
      // 实现已关闭的句柄无需重复清理。
    }
  }
  rmSync(root, { recursive: true, force: true });
});

describe('Runtime Store · 打开失败资源释放（G5a）', () => {
  it('DatabaseSync 创建成功但初始化 exec 失败时先关闭句柄再抛错', () => {
    let thrown: unknown;
    try {
      openRuntimeStore({ dbPath: join(root, 'runtime.db'), extraRepoRoots: [] });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(RuntimeStoreError);
    expect((thrown as RuntimeStoreError).code).toBe('AO_RUNTIME_DB_OPEN_FAILED');
    expect(sqliteMock.instances).toHaveLength(1);
    expect(sqliteMock.closeCalls).toBe(1);
  });
});
