import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TRACEABILITY_KEYS, createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { RUNTIME_DB_PATH_ENV } from './db-path.js';
import { RuntimeStoreError } from './errors.js';
import { openRuntimeStore, openRuntimeStoreFromEnv } from './sqlite-store.js';
import type { RuntimeStore, RuntimeWriteContext } from './store.js';

const ENV = RUNTIME_DB_PATH_ENV;
const TABLE = 'ao_assortment_plan' as const;
const OTHER_TABLE = 'ao_config_rule_audit' as const;

type Data = Record<string, unknown>;

function makeTraceability(iso = '2026-12-08T00:00:00.000Z'): Traceability {
  return createTraceability(
    {
      dda_contract_version: '1.0.0',
      dda_snapshot_id: 'SNAP-SYN-20261207-01',
      doa_contract_version: '1.0.0',
    },
    { now: () => new Date(iso) },
  );
}

function makeClock(startIso = '2026-12-08T00:00:00.000Z') {
  const start = Date.parse(startIso);
  let tick = 0;
  return (): Date => new Date(start + tick++ * 1000);
}

function context(summary?: string): RuntimeWriteContext {
  const traceability = makeTraceability();
  return summary === undefined ? { traceability } : { traceability, summary };
}

function planData(id = 'PLAN-1', extra: Data = {}): Data {
  return { plan_id: id, entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', ...extra };
}

function runtimeErrorOf(fn: () => unknown): RuntimeStoreError {
  try {
    fn();
  } catch (error) {
    if (error instanceof RuntimeStoreError) return error;
    throw error;
  }
  throw new Error('期望抛出 RuntimeStoreError');
}

let root: string;
let store: RuntimeStore;

function openStore(overrides: { readonly now?: () => Date; readonly busyTimeoutMs?: number } = {}): RuntimeStore {
  const options = {
    dbPath: join(root, 'store', 'runtime.db'),
    extraRepoRoots: [] as readonly string[],
    now: overrides.now ?? makeClock(),
    ...(overrides.busyTimeoutMs === undefined ? {} : { busyTimeoutMs: overrides.busyTimeoutMs }),
  };
  return openRuntimeStore(options);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-store-'));
  store = openStore();
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('Runtime Store · CRUD（AO-BASE-05）', () => {
  it('插入后读取一致：记录形状、键顺序、时间戳与冻结', () => {
    const data = planData();
    const record = store.insert(TABLE, { id: 'PLAN-1', data }, context());
    expect(Object.keys(record)).toEqual([
      'table',
      'id',
      'data',
      'traceability',
      'created_at',
      'updated_at',
    ]);
    expect(record.table).toBe(TABLE);
    expect(record.id).toBe('PLAN-1');
    expect(record.data).toEqual(data);
    expect(record.created_at).toBe('2026-12-08T00:00:00.000Z');
    expect(record.updated_at).toBe(record.created_at);
    expect(Object.isFrozen(record)).toBe(true);
    expect(Object.isFrozen(record.traceability)).toBe(true);
    expect(() => {
      (record.traceability as unknown as { dda_snapshot_id: string }).dda_snapshot_id = 'MUTATED';
    }).toThrow(TypeError);
    expect(record.traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');

    const read = store.get(TABLE, 'PLAN-1');
    expect(read).toEqual(record);
    expect(read).not.toBe(record);
    expect(Object.isFrozen(read!.traceability)).toBe(true);
    expect(store.get(TABLE, 'PLAN-404')).toBeNull();
  });

  it('每次读取返回独立副本，修改返回对象不影响已存数据', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1', { nested: { k: 1 } }) }, context());
    const first = store.get(TABLE, 'PLAN-1')!;
    const second = store.get(TABLE, 'PLAN-1')!;
    expect(first.data).not.toBe(second.data);
    expect(first.data).toEqual(second.data);
    expect(() => {
      (first.data as Data).injected = true;
    }).not.toThrow();
    expect((store.get(TABLE, 'PLAN-1')!.data as Data).injected).toBeUndefined();
  });

  it('重复插入抛 AO_RUNTIME_RECORD_EXISTS，原记录不变', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData() }, context());
    const error = runtimeErrorOf(() =>
      store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1', { target_slots_k: 99 }) }, context()),
    );
    expect(error.code).toBe('AO_RUNTIME_RECORD_EXISTS');
    expect((store.get(TABLE, 'PLAN-1')!.data as Data).target_slots_k).toBeUndefined();
  });

  it('更新整体替换 data、保留 created_at、推进 updated_at', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1', { legacy: true }) }, context());
    const before = store.get(TABLE, 'PLAN-1')!;
    const updated = store.update(
      TABLE,
      'PLAN-1',
      { data: { plan_id: 'PLAN-1', target_slots_k: 20 } },
      context(),
    );
    expect(updated.created_at).toBe(before.created_at);
    expect(updated.updated_at).not.toBe(before.updated_at);
    expect(updated.updated_at > before.updated_at).toBe(true);
    expect(updated.data).toEqual({ plan_id: 'PLAN-1', target_slots_k: 20 });
    expect((updated.data as Data).legacy).toBeUndefined();
    expect(Object.isFrozen(updated.traceability)).toBe(true);
    expect(() => {
      (updated.traceability as unknown as { dda_snapshot_id: string }).dda_snapshot_id = 'MUTATED';
    }).toThrow(TypeError);
    expect(updated.traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');
    expect(store.get(TABLE, 'PLAN-1')!.data).toEqual(updated.data);
  });

  it('更新不存在的记录抛 AO_RUNTIME_RECORD_NOT_FOUND', () => {
    expect(
      runtimeErrorOf(() =>
        store.update(TABLE, 'PLAN-404', { data: planData('PLAN-404') }, context()),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_NOT_FOUND');
  });

  it('删除返回布尔值；删除不存在返回 false', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData() }, context());
    expect(store.delete(TABLE, 'PLAN-1', context())).toBe(true);
    expect(store.get(TABLE, 'PLAN-1')).toBeNull();
    expect(store.delete(TABLE, 'PLAN-1', context())).toBe(false);
  });

  it('list 按插入顺序返回，支持过滤函数；空表返回空数组', () => {
    expect(store.list(TABLE)).toEqual([]);
    store.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context());
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
    store.insert(TABLE, { id: 'PLAN-3', data: planData('PLAN-3') }, context());
    store.delete(TABLE, 'PLAN-2', context());
    store.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context());
    expect(store.list(TABLE).map((record) => record.id)).toEqual(['PLAN-1', 'PLAN-3', 'PLAN-2']);
    expect(store.list(TABLE, (record) => record.id.endsWith('3')).map((record) => record.id)).toEqual([
      'PLAN-3',
    ]);
    store.insert(OTHER_TABLE, { id: 'CFG-1', data: { config_audit_id: 'CFG-1' } }, context());
    expect(store.list(TABLE)).toHaveLength(3);
  });

  it('逻辑主键：与 id 一致通过，不一致拒绝，未带该字段也通过', () => {
    expect(() =>
      store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, context()),
    ).not.toThrow();
    const mismatch = runtimeErrorOf(() =>
      store.insert(TABLE, { id: 'PLAN-2', data: { plan_id: 'PLAN-9' } }, context()),
    );
    expect(mismatch.code).toBe('AO_RUNTIME_PRIMARY_KEY_MISMATCH');
    expect(mismatch.message).toContain('plan_id');
    expect(() =>
      store.insert(TABLE, { id: 'PLAN-3', data: { entity_type: 'shop' } }, context()),
    ).not.toThrow();
    expect(() =>
      store.insert(TABLE, { id: 'PLAN-4', data: { plan_id: null } }, context()),
    ).toThrow(RuntimeStoreError);
  });
});

describe('Runtime Store · 写入前置校验（AO-BASE-05）', () => {
  it('未知表名读写都被拒绝', () => {
    expect(
      runtimeErrorOf(() =>
        store.insert('ao_unknown_table' as never, { id: 'X-1', data: {} }, context()),
      ).code,
    ).toBe('AO_RUNTIME_TABLE_UNKNOWN');
    expect(
      runtimeErrorOf(() => store.get('ao_unknown_table' as never, 'X-1')).code,
    ).toBe('AO_RUNTIME_TABLE_UNKNOWN');
    expect(
      runtimeErrorOf(() => store.list('ao_unknown_table' as never)).code,
    ).toBe('AO_RUNTIME_TABLE_UNKNOWN');
    expect(
      runtimeErrorOf(() => store.delete('ao_unknown_table' as never, 'X-1', context())).code,
    ).toBe('AO_RUNTIME_TABLE_UNKNOWN');
    expect(
      runtimeErrorOf(() =>
        store.update('ao_unknown_table' as never, 'X-1', { data: {} }, context()),
      ).code,
    ).toBe('AO_RUNTIME_TABLE_UNKNOWN');
  });

  it('记录 ID 必须是非空字符串', () => {
    for (const id of ['', '   ', 42, null]) {
      const error = runtimeErrorOf(() =>
        store.insert(TABLE, { id: id as never, data: planData() }, context()),
      );
      expect(error.code, String(id)).toBe('AO_RUNTIME_RECORD_INVALID');
    }
  });

  it.each([null, undefined, 'record', 42, true])(
    'insert 的 record 为 %s 时抛 AO_RUNTIME_RECORD_INVALID，而不是原生 TypeError',
    (record) => {
      const error = runtimeErrorOf(() => store.insert(TABLE, record as never, context()));
      expect(error.code).toBe('AO_RUNTIME_RECORD_INVALID');
      expect(store.list(TABLE)).toEqual([]);
    },
  );

  it.each([null, undefined, 'next', 42, true])(
    'update 的 next 为 %s 时抛 AO_RUNTIME_RECORD_INVALID，而不是原生 TypeError',
    (next) => {
      const error = runtimeErrorOf(() => store.update(TABLE, 'PLAN-1', next as never, context()));
      expect(error.code).toBe('AO_RUNTIME_RECORD_INVALID');
      expect(store.list(TABLE)).toEqual([]);
    },
  );

  it('data 必须是可 JSON 序列化的普通对象：数组 / null / 标量一律拒绝', () => {
    for (const data of [[], null, 'text', 42, true] as unknown[]) {
      const error = runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: data as never }, context()),
      );
      expect(error.code, JSON.stringify(data)).toBe('AO_RUNTIME_RECORD_INVALID');
    }
  });

  it('循环引用 / BigInt / undefined / 函数 / NaN / 非普通对象拒绝', () => {
    const cyclic: Data = { plan_id: 'PLAN-1' };
    cyclic.self = cyclic;
    class NotPlain {
      readonly plan_id = 'PLAN-1';
    }
    const cases: Data[] = [
      cyclic,
      { plan_id: 'PLAN-1', big: BigInt(1) },
      { plan_id: 'PLAN-1', missing: undefined },
      { plan_id: 'PLAN-1', fn: (): number => 1 },
      { plan_id: 'PLAN-1', nan: Number.NaN },
      new NotPlain() as unknown as Data,
      { plan_id: 'PLAN-1', nested: [{ bad: undefined }] },
      { plan_id: 'PLAN-1', nested: [new NotPlain()] },
    ];
    for (const data of cases) {
      const error = runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data }, context()),
      );
      expect(error.code).toBe('AO_RUNTIME_RECORD_INVALID');
    }
    expect(store.list(TABLE)).toEqual([]);
  });

  it.each(TRACEABILITY_KEYS)('溯源键 %s 缺失或空白均点名拒绝', (key) => {
    const missing: Record<string, unknown> = { ...makeTraceability() };
    delete missing[key];
    const missingError = runtimeErrorOf(() =>
      store.insert(
        TABLE,
        { id: 'PLAN-1', data: planData() },
        { traceability: missing as never },
      ),
    );
    expect(missingError.code).toBe('AO_RUNTIME_TRACEABILITY_INVALID');
    expect(missingError.message).toContain(`traceability.${key}`);

    const blank = { ...makeTraceability(), [key]: '   ' };
    const blankError = runtimeErrorOf(() =>
      store.insert(TABLE, { id: 'PLAN-1', data: planData() }, { traceability: blank }),
    );
    expect(blankError.code).toBe('AO_RUNTIME_TRACEABILITY_INVALID');
    expect(blankError.message).toContain(`traceability.${key}`);
    expect(store.list(TABLE)).toEqual([]);
  });

  it('溯源对象或写入上下文缺失均拒绝', () => {
    expect(
      runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: planData() }, { traceability: null as never }),
      ).code,
    ).toBe('AO_RUNTIME_TRACEABILITY_INVALID');

    expect(
      runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: planData() }, null as never),
      ).code,
    ).toBe('AO_RUNTIME_TRACEABILITY_INVALID');

    expect(store.list(TABLE)).toEqual([]);
  });

  it('更新同样执行前置校验，失败时记录保持原样', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData() }, context());
    const before = store.get(TABLE, 'PLAN-1')!;
    expect(
      runtimeErrorOf(() =>
        store.update(TABLE, 'PLAN-1', { data: planData('PLAN-1', { bad: BigInt(2) }) }, context()),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_INVALID');
    expect(
      runtimeErrorOf(() =>
        store.update(TABLE, 'PLAN-1', { data: { plan_id: 'PLAN-9' } }, context()),
      ).code,
    ).toBe('AO_RUNTIME_PRIMARY_KEY_MISMATCH');
    expect(store.get(TABLE, 'PLAN-1')).toEqual(before);
  });

  it('summary 必须是非空白字符串（缺省时才用默认文案）', () => {
    expect(
      runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: planData() }, context('   ')),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_INVALID');
    expect(
      runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: planData() }, { traceability: makeTraceability(), summary: 7 as never }),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_INVALID');
  });
});

describe('Runtime Store · 事务（AO-BASE-05）', () => {
  it('两步写入提交后都可见，并返回回调结果', () => {
    const result = store.transaction((tx) => {
      tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
      tx.insert(OTHER_TABLE, { id: 'CFG-1', data: { config_audit_id: 'CFG-1' } }, context());
      expect(tx.get(TABLE, 'PLAN-1')).not.toBeNull();
      return 'done';
    });
    expect(result).toBe('done');
    expect(store.get(TABLE, 'PLAN-1')).not.toBeNull();
    expect(store.get(OTHER_TABLE, 'CFG-1')).not.toBeNull();
  });

  it('回调抛错全回滚，并把原错误对象原样抛出', () => {
    const failure = new Error('业务中止');
    let caught: unknown;
    try {
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
        tx.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context());
        throw failure;
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(failure);
    expect(store.list(TABLE)).toEqual([]);
  });

  it('内部写入失败同样回滚', () => {
    expect(() =>
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
        tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
      }),
    ).toThrow(RuntimeStoreError);
    expect(store.list(TABLE)).toEqual([]);
  });

  it('嵌套事务显式报错（事务视图与公共入口都拦）', () => {
    store.transaction((tx) => {
      expect(runtimeErrorOf(() => tx.transaction(() => 1)).code).toBe(
        'AO_RUNTIME_TRANSACTION_NESTED',
      );
      expect(runtimeErrorOf(() => store.transaction(() => 1)).code).toBe(
        'AO_RUNTIME_TRANSACTION_NESTED',
      );
      return null;
    });
  });

  it('事务回调必须是函数', () => {
    expect(runtimeErrorOf(() => store.transaction(null as never)).code).toBe(
      'AO_RUNTIME_RECORD_INVALID',
    );
  });

  it('async 回调显式拒绝，首个 await 前的写入回滚且不广播', async () => {
    const received: string[] = [];
    store.events.subscribe((event) => received.push(event.recordId));
    let thrown: unknown;
    try {
      // @ts-expect-error R20：类型层拒绝返回 Promise 的事务回调；此处同时验证运行时防线。
      store.transaction(async (tx) => {
        tx.insert(TABLE, { id: 'PLAN-ASYNC', data: planData('PLAN-ASYNC') }, context());
        await Promise.resolve();
        return null;
      });
    } catch (error) {
      thrown = error;
    }

    expect(store.get(TABLE, 'PLAN-ASYNC')).toBeNull();
    expect(received).toEqual([]);
    expect(thrown).toBeInstanceOf(RuntimeStoreError);
    expect((thrown as RuntimeStoreError).code).toBe('AO_RUNTIME_TRANSACTION_ASYNC');
  });

  it('async 回调在 await 后访问事务视图：同步拒绝、回滚且不产生未处理拒绝', async () => {
    const received: string[] = [];
    const unhandled: unknown[] = [];
    const onUnhandledRejection = (reason: unknown): void => {
      unhandled.push(reason);
    };
    store.events.subscribe((event) => received.push(event.recordId));
    process.on('unhandledRejection', onUnhandledRejection);
    try {
      let thrown: unknown;
      try {
        // @ts-expect-error R20 / R25：类型层拒绝 async 回调；运行时还必须善后其后续拒绝。
        store.transaction(async (tx) => {
          tx.insert(TABLE, { id: 'PLAN-ASYNC-AWAIT', data: planData('PLAN-ASYNC-AWAIT') }, context());
          await Promise.resolve();
          tx.get(TABLE, 'PLAN-ASYNC-AWAIT');
        });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(RuntimeStoreError);
      expect((thrown as RuntimeStoreError).code).toBe('AO_RUNTIME_TRANSACTION_ASYNC');
      expect(store.get(TABLE, 'PLAN-ASYNC-AWAIT')).toBeNull();
      expect(received).toEqual([]);
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandledRejection);
    }
  });

  it('事务进行中公共存储入口一律拒绝（事务外看不到未提交数据）', () => {
    store.transaction((tx) => {
      tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
      expect(runtimeErrorOf(() => store.get(TABLE, 'PLAN-1')).code).toBe(
        'AO_RUNTIME_TRANSACTION_ACTIVE',
      );
      expect(runtimeErrorOf(() => store.list(TABLE)).code).toBe('AO_RUNTIME_TRANSACTION_ACTIVE');
      expect(
        runtimeErrorOf(() => store.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context())).code,
      ).toBe('AO_RUNTIME_TRANSACTION_ACTIVE');
      expect(
        runtimeErrorOf(() => store.update(TABLE, 'PLAN-1', { data: planData() }, context())).code,
      ).toBe('AO_RUNTIME_TRANSACTION_ACTIVE');
      expect(runtimeErrorOf(() => store.delete(TABLE, 'PLAN-1', context())).code).toBe(
        'AO_RUNTIME_TRANSACTION_ACTIVE',
      );
      expect(runtimeErrorOf(() => store.close()).code).toBe('AO_RUNTIME_TRANSACTION_ACTIVE');
      return null;
    });
    expect(store.get(TABLE, 'PLAN-1')).not.toBeNull();
  });

  it('事务视图在提交后失效', () => {
    let view: RuntimeStore | null = null;
    store.transaction((tx) => {
      view = tx;
      tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
      return null;
    });
    expect(runtimeErrorOf(() => view!.get(TABLE, 'PLAN-1')).code).toBe(
      'AO_RUNTIME_TRANSACTION_CLOSED',
    );
    expect(
      runtimeErrorOf(() => view!.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context())).code,
    ).toBe('AO_RUNTIME_TRANSACTION_CLOSED');
    expect(runtimeErrorOf(() => view!.list(TABLE)).code).toBe('AO_RUNTIME_TRANSACTION_CLOSED');
    expect(runtimeErrorOf(() => view!.transaction(() => 1)).code).toBe(
      'AO_RUNTIME_TRANSACTION_CLOSED',
    );
    expect(runtimeErrorOf(() => view!.close()).code).toBe('AO_RUNTIME_TRANSACTION_CLOSED');
  });

  it('事务视图支持完整 CRUD：更新、删除与过滤读取提交后都生效', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
    store.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context());

    store.transaction((tx) => {
      const updated = tx.update(
        TABLE,
        'PLAN-1',
        { data: { plan_id: 'PLAN-1', target_slots_k: 18 } },
        context(),
      );
      expect(updated.data).toEqual({ plan_id: 'PLAN-1', target_slots_k: 18 });
      expect(tx.list(TABLE).map((record) => record.id)).toEqual(['PLAN-1', 'PLAN-2']);
      expect(tx.list(TABLE, (record) => record.id === 'PLAN-2')).toHaveLength(1);
      expect(tx.delete(TABLE, 'PLAN-2', context())).toBe(true);
      expect(tx.delete(TABLE, 'PLAN-404', context())).toBe(false);
      return null;
    });

    expect(store.get(TABLE, 'PLAN-1')!.data).toEqual({ plan_id: 'PLAN-1', target_slots_k: 18 });
    expect(store.get(TABLE, 'PLAN-2')).toBeNull();
  });

  it('另一实例在提交前读不到未提交数据，提交后读到', () => {
    const observer = openRuntimeStore({ dbPath: store.dbPath, extraRepoRoots: [] });
    try {
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
        expect(observer.get(TABLE, 'PLAN-1')).toBeNull();
        return null;
      });
      expect(observer.get(TABLE, 'PLAN-1')).not.toBeNull();
    } finally {
      observer.close();
    }
  });

  it('SQLITE_BUSY 转成 AO_RUNTIME_DB_BUSY；锁释放后重试成功', () => {
    const other = openRuntimeStore({
      dbPath: store.dbPath,
      extraRepoRoots: [],
      busyTimeoutMs: 50,
    });
    try {
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
        const busy = runtimeErrorOf(() =>
          other.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context()),
        );
        expect(busy.code).toBe('AO_RUNTIME_DB_BUSY');
        expect(other.get(TABLE, 'PLAN-2')).toBeNull();
        return null;
      });
      expect(() =>
        other.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context()),
      ).not.toThrow();
      expect(other.get(TABLE, 'PLAN-2')).not.toBeNull();
    } finally {
      other.close();
    }
  });
});

describe('Runtime Store · 持久化与生命周期（AO-BASE-05）', () => {
  it('关闭后重开读取一致（内容、时间戳、溯源保持）', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1', { target_slots_k: 16 }) }, context());
    const before = store.get(TABLE, 'PLAN-1')!;
    store.close();
    store = openStore();
    expect(store.get(TABLE, 'PLAN-1')).toEqual(before);
    expect(() =>
      store.insert(TABLE, { id: 'PLAN-2', data: planData('PLAN-2') }, context()),
    ).not.toThrow();
  });

  it('close 幂等；关闭后全部操作报 AO_RUNTIME_STORE_CLOSED', () => {
    store.close();
    expect(() => store.close()).not.toThrow();
    expect(runtimeErrorOf(() => store.get(TABLE, 'PLAN-1')).code).toBe('AO_RUNTIME_STORE_CLOSED');
    expect(runtimeErrorOf(() => store.list(TABLE)).code).toBe('AO_RUNTIME_STORE_CLOSED');
    expect(
      runtimeErrorOf(() => store.insert(TABLE, { id: 'PLAN-1', data: planData() }, context())).code,
    ).toBe('AO_RUNTIME_STORE_CLOSED');
    expect(
      runtimeErrorOf(() => store.update(TABLE, 'PLAN-1', { data: planData() }, context())).code,
    ).toBe('AO_RUNTIME_STORE_CLOSED');
    expect(runtimeErrorOf(() => store.delete(TABLE, 'PLAN-1', context())).code).toBe(
      'AO_RUNTIME_STORE_CLOSED',
    );
    expect(runtimeErrorOf(() => store.transaction(() => 1)).code).toBe('AO_RUNTIME_STORE_CLOSED');
  });

  it('两个实例同文件互见提交后的写入；事件按实例隔离', () => {
    const second = openRuntimeStore({ dbPath: store.dbPath, extraRepoRoots: [] });
    const secondEvents: string[] = [];
    const unsubscribe = second.events.subscribe((event) => secondEvents.push(event.recordId));
    try {
      // 事件是进程内、按实例的：A 的写入不会出现在 B 的订阅里。
      store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
      expect(second.get(TABLE, 'PLAN-1')).not.toBeNull();
      expect(secondEvents).toEqual([]);

      // B 的写入广播到 B 自己的总线，数据对 A 可见。
      second.update(TABLE, 'PLAN-1', { data: { plan_id: 'PLAN-1', target_slots_k: 20 } }, context());
      expect(store.get(TABLE, 'PLAN-1')!.data).toEqual({ plan_id: 'PLAN-1', target_slots_k: 20 });
      expect(secondEvents).toEqual(['PLAN-1']);
    } finally {
      unsubscribe();
      second.close();
    }
  });

  it('数据库文件与 -wal / -shm 只在注入目录，关闭后只剩数据库文件', () => {
    const dbPath = store.dbPath;
    expect(dirname(dbPath)).toBe(join(resolve(root), 'store'));
    expect(existsSync(dbPath)).toBe(true);
    store.insert(TABLE, { id: 'PLAN-1', data: planData('PLAN-1') }, context());
    const during = readdirSync(dirname(dbPath));
    expect(during).toContain('runtime.db');
    expect(during.every((name) => name.startsWith('runtime.db'))).toBe(true);
    store.close();
    expect(readdirSync(dirname(dbPath))).toEqual(['runtime.db']);
    expect(readdirSync(root)).toEqual(['store']);
  });
});

describe('Runtime Store · 打开与路径注入（AO-BASE-05）', () => {
  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -1,
    '100',
    null,
  ])('busyTimeoutMs 非法值 %s 抛 AO_RUNTIME_OPTION_INVALID 且不打开数据库', (value) => {
    const dbPath = join(root, 'invalid-busy-timeout', 'runtime.db');
    let opened: RuntimeStore | undefined;
    let thrown: unknown;
    try {
      opened = openRuntimeStore({
        dbPath,
        extraRepoRoots: [],
        busyTimeoutMs: value as never,
      });
    } catch (error) {
      thrown = error;
    } finally {
      opened?.close();
    }

    expect(thrown).toBeInstanceOf(RuntimeStoreError);
    expect((thrown as RuntimeStoreError).code).toBe('AO_RUNTIME_OPTION_INVALID');
    expect(existsSync(dbPath)).toBe(false);
  });

  it.each([0, 0.9, 12.9])('busyTimeoutMs 合法边界 %s 取整后可用', (value) => {
    const opened = openRuntimeStore({
      dbPath: join(root, `valid-busy-${String(value)}`, 'runtime.db'),
      extraRepoRoots: [],
      busyTimeoutMs: value,
    });
    try {
      expect(opened.list(TABLE)).toEqual([]);
    } finally {
      opened.close();
    }
  });

  it('相对路径拒绝且不创建文件', () => {
    expect(
      runtimeErrorOf(() =>
        openRuntimeStore({ dbPath: 'relative/runtime.db', extraRepoRoots: [] }),
      ).code,
    ).toBe('AO_RUNTIME_DB_PATH_RELATIVE');
    expect(existsSync(join(process.cwd(), 'relative'))).toBe(false);
  });

  it('仓库内路径拒绝且不写任何文件', () => {
    const fakeRepo = join(root, 'fake-repo');
    mkdirSync(join(fakeRepo, '.git'), { recursive: true });
    const target = join(fakeRepo, '.local', 'runtime.db');
    expect(
      runtimeErrorOf(() => openRuntimeStore({ dbPath: target, extraRepoRoots: [fakeRepo] })).code,
    ).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(target)).toBe(false);
    expect(existsSync(join(fakeRepo, '.local'))).toBe(false);
  });

  it('父目录自动创建，直接打开即可用', () => {
    const target = join(root, 'deep', 'a', 'b', 'runtime.db');
    const created = openRuntimeStore({ dbPath: target, extraRepoRoots: [] });
    try {
      expect(existsSync(dirname(target))).toBe(true);
      expect(() =>
        created.insert(TABLE, { id: 'PLAN-1', data: planData() }, context()),
      ).not.toThrow();
    } finally {
      created.close();
    }
  });

  it('打开失败（路径是目录）转成 AO_RUNTIME_DB_OPEN_FAILED', () => {
    const asDirectory = join(root, 'as-dir');
    mkdirSync(asDirectory, { recursive: true });
    expect(runtimeErrorOf(() => openRuntimeStore({ dbPath: asDirectory, extraRepoRoots: [] })).code).toBe(
      'AO_RUNTIME_DB_OPEN_FAILED',
    );
  });

  it('时钟返回非法 Date 时拒绝写入', () => {
    const broken = openRuntimeStore({
      dbPath: join(root, 'broken', 'runtime.db'),
      extraRepoRoots: [],
      now: () => new Date(Number.NaN),
    });
    try {
      const error = runtimeErrorOf(() =>
        broken.insert(TABLE, { id: 'PLAN-1', data: planData() }, context()),
      );
      expect(error.code).toBe('AO_RUNTIME_RECORD_INVALID');
      expect(broken.list(TABLE)).toEqual([]);
    } finally {
      broken.close();
    }
  });

  it('openRuntimeStoreFromEnv：缺失 / 空白即报错', () => {
    expect(runtimeErrorOf(() => openRuntimeStoreFromEnv({}, { extraRepoRoots: [] })).code).toBe(
      'AO_RUNTIME_DB_PATH_MISSING',
    );
    expect(
      runtimeErrorOf(() => openRuntimeStoreFromEnv({ [ENV]: '   ' }, { extraRepoRoots: [] })).code,
    ).toBe('AO_RUNTIME_DB_PATH_BLANK');
  });

  it('openRuntimeStoreFromEnv：`~/…` 展开后可用，dbPath 与解析结果一致', () => {
    const home = join(root, 'home');
    mkdirSync(home, { recursive: true });
    const fromEnv = openRuntimeStoreFromEnv(
      { [ENV]: '~/.ao-workbench/runtime.db' },
      { homedir: home, extraRepoRoots: [], now: makeClock() },
    );
    try {
      const expected = join(home, '.ao-workbench', 'runtime.db');
      expect(fromEnv.dbPath).toBe(expected);
      expect(existsSync(expected)).toBe(true);
      expect(() =>
        fromEnv.insert(TABLE, { id: 'PLAN-1', data: planData() }, context()),
      ).not.toThrow();
      expect(fromEnv.list(TABLE)).toHaveLength(1);
    } finally {
      fromEnv.close();
    }
  });

  it('openRuntimeStoreFromEnv：绝对路径注入并拒绝仓库内路径', () => {
    const fromEnv = openRuntimeStoreFromEnv(
      { [ENV]: join(root, 'env', 'runtime.db') },
      { extraRepoRoots: [] },
    );
    expect(fromEnv.dbPath).toBe(join(resolve(root), 'env', 'runtime.db'));
    fromEnv.close();

    const fakeRepo = join(root, 'fake-repo-2');
    mkdirSync(join(fakeRepo, '.git'), { recursive: true });
    expect(
      runtimeErrorOf(() =>
        openRuntimeStoreFromEnv(
          { [ENV]: join(fakeRepo, 'x.db') },
          { extraRepoRoots: [fakeRepo] },
        ),
      ).code,
    ).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(join(fakeRepo, 'x.db'))).toBe(false);
  });
});