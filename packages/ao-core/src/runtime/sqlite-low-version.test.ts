import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTraceability } from '../traceability.js';
import { openRuntimeStore } from './sqlite-store.js';
import type { RuntimeStore, RuntimeWriteContext } from './store.js';

vi.mock('node:sqlite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:sqlite')>();
  class WrappedDatabaseSync extends actual.DatabaseSync {
    constructor(...args: ConstructorParameters<typeof actual.DatabaseSync>) {
      super(...args);
      return new Proxy(this, {
        get(target, property) {
          if (property === 'isTransaction') return false;
          const value = Reflect.get(target, property, target) as unknown;
          return typeof value === 'function'
            ? (value as (...args: unknown[]) => unknown).bind(target)
            : value;
        },
      });
    }
  }
  return { ...actual, DatabaseSync: WrappedDatabaseSync };
});

const TABLE = 'ao_assortment_plan' as const;

function context(): RuntimeWriteContext {
  return {
    traceability: createTraceability(
      {
        dda_contract_version: '1.0.0',
        dda_snapshot_id: 'SNAP-SYN-20261207-01',
        doa_contract_version: '1.0.0',
      },
      { now: () => new Date('2026-12-08T00:00:00.000Z') },
    ),
  };
}

let root: string;
let store: RuntimeStore;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-low-version-'));
  store = openRuntimeStore({ dbPath: join(root, 'runtime.db'), extraRepoRoots: [] });
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('Runtime Store · 低版本 node:sqlite 兼容（R22）', () => {
  it('DatabaseSync.isTransaction 不可信时仍回滚、不广播，且连接可继续写入', () => {
    store.insert(
      TABLE,
      { id: 'PLAN-A', data: { plan_id: 'PLAN-A' } },
      context(),
    );
    const received: string[] = [];
    store.events.subscribe((event) => received.push(event.recordId));

    expect(() =>
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-B', data: { plan_id: 'PLAN-B' } }, context());
        throw new Error('boom');
      }),
    ).toThrow('boom');

    expect(store.get(TABLE, 'PLAN-A')).not.toBeNull();
    expect(store.get(TABLE, 'PLAN-B')).toBeNull();
    expect(received).toEqual([]);

    store.insert(TABLE, { id: 'PLAN-C', data: { plan_id: 'PLAN-C' } }, context());
    expect(store.get(TABLE, 'PLAN-C')).not.toBeNull();
    expect(received).toEqual(['PLAN-C']);
  });
});
