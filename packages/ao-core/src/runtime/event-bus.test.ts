import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TRACEABILITY_KEYS, createTraceability } from '../traceability.js';
import { RuntimeStoreError } from './errors.js';
import {
  RUNTIME_MUTATED_EVENT,
  createRuntimeEventBus,
  createRuntimeMutatedEvent,
} from './event-bus.js';
import type { RuntimeMutatedEvent } from './event-bus.js';
import { openRuntimeStore } from './sqlite-store.js';
import type { RuntimeStore } from './store.js';

const TABLE = 'ao_assortment_plan';

function makeTraceability() {
  return createTraceability(
    {
      dda_contract_version: '1.0.0',
      dda_snapshot_id: 'SNAP-SYN-20261207-01',
      doa_contract_version: '1.0.0',
    },
    { now: () => new Date('2026-12-08T00:00:00.000Z') },
  );
}

function makeEvent(action: 'insert' | 'update' | 'delete' = 'insert'): RuntimeMutatedEvent {
  return createRuntimeMutatedEvent({
    table: TABLE,
    recordId: 'PLAN-1',
    action,
    summary: `${action} ${TABLE}:PLAN-1`,
    traceability: makeTraceability(),
  });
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

describe('双模共享事件总线（AO-BASE-06 / R10）', () => {
  it('事件形状：type=runtime.mutated，键顺序固定，对象与溯源冻结', () => {
    const event = makeEvent();
    expect(event.type).toBe(RUNTIME_MUTATED_EVENT);
    expect(event.type).toBe('runtime.mutated');
    expect(Object.keys(event)).toEqual([
      'type',
      'table',
      'recordId',
      'action',
      'summary',
      'traceability',
    ]);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.traceability)).toBe(true);
    expect(() => {
      (event as unknown as { summary: string }).summary = '改写';
    }).toThrow(TypeError);
  });

  it('按订阅顺序同步投递给全部订阅者，subscriberCount 正确', () => {
    const bus = createRuntimeEventBus();
    const order: string[] = [];
    const first = (event: RuntimeMutatedEvent): void => {
      order.push(`first:${event.recordId}`);
    };
    const second = (event: RuntimeMutatedEvent): void => {
      order.push(`second:${event.recordId}`);
    };
    bus.subscribe(first);
    bus.subscribe(second);
    expect(bus.subscriberCount).toBe(2);
    bus.publish(makeEvent());
    expect(order).toEqual(['first:PLAN-1', 'second:PLAN-1']);
    expect(bus.listenerErrorCount).toBe(0);
  });

  it('单个订阅者抛错：不影响其它订阅者与发布方，onListenerError 收到错误并计数', () => {
    const reported: unknown[] = [];
    const bus = createRuntimeEventBus({ onListenerError: (error) => reported.push(error) });
    const received: string[] = [];
    const boom = new Error('订阅者内部错误');
    bus.subscribe(() => {
      throw boom;
    });
    bus.subscribe((event) => received.push(event.recordId));
    expect(() => bus.publish(makeEvent())).not.toThrow();
    expect(received).toEqual(['PLAN-1']);
    expect(reported).toEqual([boom]);
    expect(bus.listenerErrorCount).toBe(1);
  });

  it('onListenerError 自身抛错也不影响发布方', () => {
    const bus = createRuntimeEventBus({
      onListenerError: () => {
        throw new Error('错误处理也炸了');
      },
    });
    const received: string[] = [];
    bus.subscribe(() => {
      throw new Error('订阅者错误');
    });
    bus.subscribe((event) => received.push(event.recordId));
    expect(() => bus.publish(makeEvent())).not.toThrow();
    expect(received).toEqual(['PLAN-1']);
    expect(bus.listenerErrorCount).toBe(1);
  });

  it('未配置 onListenerError 时错误被计数且不向外抛', () => {
    const bus = createRuntimeEventBus();
    bus.subscribe(() => {
      throw new Error('静默前必须计数');
    });
    bus.publish(makeEvent());
    expect(bus.listenerErrorCount).toBe(1);
  });

  it('退订后不再收到，重复退订安全', () => {
    const bus = createRuntimeEventBus();
    const received: string[] = [];
    const unsubscribe = bus.subscribe((event) => received.push(event.recordId));
    bus.publish(makeEvent());
    unsubscribe();
    unsubscribe();
    bus.publish(makeEvent());
    expect(received).toEqual(['PLAN-1']);
    expect(bus.subscriberCount).toBe(0);
  });

  it('close 后清空订阅、投递为空操作，之后的订阅不生效且 close 幂等', () => {
    const bus = createRuntimeEventBus();
    const received: string[] = [];
    bus.subscribe((event) => received.push(event.recordId));
    bus.close();
    expect(bus.subscriberCount).toBe(0);
    bus.publish(makeEvent());
    const unsubscribe = bus.subscribe((event) => received.push(event.recordId));
    expect(bus.subscriberCount).toBe(0);
    bus.publish(makeEvent());
    unsubscribe();
    bus.close();
    expect(received).toEqual([]);
  });

  it('订阅者必须是函数', () => {
    const bus = createRuntimeEventBus();
    try {
      bus.subscribe('nope' as unknown as (event: RuntimeMutatedEvent) => void);
      throw new Error('期望抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(RuntimeStoreError);
      expect((error as RuntimeStoreError).code).toBe('AO_RUNTIME_LISTENER_INVALID');
    }
  });

  it.each([
    ['type 非法', { type: 'runtime.other' }],
    ['table 未登记', { table: 'ao_unknown_table' }],
    ['action 非法', { action: 'upsert' }],
    ['recordId 空白', { recordId: '   ' }],
    ['recordId 非字符串', { recordId: 7 }],
    ['summary 空白', { summary: '   ' }],
    ['summary 非字符串', { summary: null }],
    ['traceability 非对象', { traceability: null }],
  ] as const)('publish 拒绝 %s 且不投递', (_label, patch) => {
    const bus = createRuntimeEventBus();
    const received: RuntimeMutatedEvent[] = [];
    bus.subscribe((event) => received.push(event));
    const event = { ...makeEvent(), ...patch } as RuntimeMutatedEvent;

    const error = runtimeErrorOf(() => bus.publish(event));
    expect(error.code).toBe('AO_RUNTIME_EVENT_INVALID');
    expect(received).toEqual([]);
  });

  it.each(TRACEABILITY_KEYS)('publish 对溯源键 %s 缺失或空白均拒绝且不投递', (key) => {
    const bus = createRuntimeEventBus();
    const received: RuntimeMutatedEvent[] = [];
    bus.subscribe((event) => received.push(event));
    const missing: Record<string, unknown> = { ...makeTraceability() };
    delete missing[key];
    const blank = { ...makeTraceability(), [key]: '   ' };

    const missingError = runtimeErrorOf(() =>
      bus.publish({ ...makeEvent(), traceability: missing as never }),
    );
    expect(missingError.code).toBe('AO_RUNTIME_EVENT_INVALID');
    const blankError = runtimeErrorOf(() =>
      bus.publish({ ...makeEvent(), traceability: blank }),
    );
    expect(blankError.code).toBe('AO_RUNTIME_EVENT_INVALID');
    expect(received).toEqual([]);
  });

  it('publish 拒绝非对象事件且不投递', () => {
    const bus = createRuntimeEventBus();
    const received: RuntimeMutatedEvent[] = [];
    bus.subscribe((event) => received.push(event));
    expect(runtimeErrorOf(() => bus.publish(null as never)).code).toBe('AO_RUNTIME_EVENT_INVALID');
    expect(received).toEqual([]);
  });
});

describe('事件总线与 Runtime Store 的接线（AO-BASE-06）', () => {
  let dir: string;
  let store: RuntimeStore;
  let events: RuntimeMutatedEvent[];
  let unsubscribe: () => void;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ao-runtime-events-'));
    store = openRuntimeStore({ dbPath: join(dir, 'runtime.db'), extraRepoRoots: [] });
    events = [];
    unsubscribe = store.events.subscribe((event) => events.push(event));
  });

  afterEach(() => {
    unsubscribe();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('插入提交后广播一条，缺省 summary 为 `insert <table>:<id>`，溯源取写入上下文', () => {
    const traceability = makeTraceability();
    store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability });
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: 'runtime.mutated',
      table: TABLE,
      recordId: 'PLAN-1',
      action: 'insert',
      summary: `insert ${TABLE}:PLAN-1`,
      traceability,
    });
    const broadcast = events[0]!;
    expect(Object.isFrozen(broadcast.traceability)).toBe(true);
    expect(() => {
      (broadcast.traceability as unknown as { dda_snapshot_id: string }).dda_snapshot_id = 'MUTATED';
    }).toThrow(TypeError);
    expect(broadcast.traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');
  });

  it('更新使用自定义 summary，删除使用缺省 summary；删除不存在不广播', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
    store.update(
      TABLE,
      'PLAN-1',
      { data: { plan_id: 'PLAN-1', target_slots_k: 20 } },
      { traceability: makeTraceability(), summary: '人工调整坑位数' },
    );
    expect(store.delete(TABLE, 'PLAN-9', { traceability: makeTraceability() })).toBe(false);
    expect(store.delete(TABLE, 'PLAN-1', { traceability: makeTraceability() })).toBe(true);
    expect(events.map((event) => [event.action, event.summary])).toEqual([
      ['insert', `insert ${TABLE}:PLAN-1`],
      ['update', '人工调整坑位数'],
      ['delete', `delete ${TABLE}:PLAN-1`],
    ]);
  });

  it('事务内多次写入在提交后按发生顺序逐条广播，提交前不广播', () => {
    const seenDuringTransaction: number[] = [];
    store.transaction((tx) => {
      tx.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
      seenDuringTransaction.push(events.length);
      tx.insert(TABLE, { id: 'PLAN-2', data: { plan_id: 'PLAN-2' } }, { traceability: makeTraceability() });
      seenDuringTransaction.push(events.length);
    });
    expect(seenDuringTransaction).toEqual([0, 0]);
    expect(events.map((event) => `${event.action}:${event.recordId}`)).toEqual([
      'insert:PLAN-1',
      'insert:PLAN-2',
    ]);
  });

  it('回滚与写入失败都不广播', () => {
    expect(() =>
      store.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
        throw new Error('业务中止');
      }),
    ).toThrow('业务中止');
    expect(events).toEqual([]);

    expect(() =>
      store.insert(TABLE, { id: 'PLAN-2', data: [] as never }, { traceability: makeTraceability() }),
    ).toThrow(RuntimeStoreError);
    expect(events).toEqual([]);
  });

  it('重复插入在 SQL 执行层失败后不广播，随后成功写入只广播一条', () => {
    store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
    const beforeFailure = events.length;

    expect(
      runtimeErrorOf(() =>
        store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() }),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_EXISTS');
    expect(events).toHaveLength(beforeFailure);

    store.insert(TABLE, { id: 'PLAN-2', data: { plan_id: 'PLAN-2' } }, { traceability: makeTraceability() });
    expect(events).toHaveLength(beforeFailure + 1);
    expect(events.at(-1)?.recordId).toBe('PLAN-2');
  });

  it('更新不存在记录在 SQL 执行层失败后不广播，随后成功写入只广播一条', () => {
    const beforeFailure = events.length;
    expect(
      runtimeErrorOf(() =>
        store.update(
          TABLE,
          'PLAN-404',
          { data: { plan_id: 'PLAN-404' } },
          { traceability: makeTraceability() },
        ),
      ).code,
    ).toBe('AO_RUNTIME_RECORD_NOT_FOUND');
    expect(events).toHaveLength(beforeFailure);

    store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
    expect(events).toHaveLength(beforeFailure + 1);
    expect(events.at(-1)?.recordId).toBe('PLAN-1');
  });

  it('SQLITE_BUSY 单条写入失败后不广播，锁释放后的成功写入只广播一条', () => {
    const busyDir = mkdtempSync(join(tmpdir(), 'ao-runtime-sql-busy-event-'));
    const dbPath = join(busyDir, 'runtime.db');
    const blocker = openRuntimeStore({ dbPath, extraRepoRoots: [] });
    const writer = openRuntimeStore({ dbPath, extraRepoRoots: [], busyTimeoutMs: 20 });
    const writerEvents: RuntimeMutatedEvent[] = [];
    writer.events.subscribe((event) => writerEvents.push(event));
    try {
      blocker.transaction((tx) => {
        tx.insert(TABLE, { id: 'PLAN-LOCK', data: { plan_id: 'PLAN-LOCK' } }, { traceability: makeTraceability() });
        const beforeFailure = writerEvents.length;
        expect(
          runtimeErrorOf(() =>
            writer.insert(
              TABLE,
              { id: 'PLAN-BUSY', data: { plan_id: 'PLAN-BUSY' } },
              { traceability: makeTraceability() },
            ),
          ).code,
        ).toBe('AO_RUNTIME_DB_BUSY');
        expect(writerEvents).toHaveLength(beforeFailure);
        return null;
      });

      writer.insert(
        TABLE,
        { id: 'PLAN-BUSY', data: { plan_id: 'PLAN-BUSY' } },
        { traceability: makeTraceability() },
      );
      expect(writerEvents).toHaveLength(1);
      expect(writerEvents[0]?.recordId).toBe('PLAN-BUSY');
    } finally {
      writer.close();
      blocker.close();
      rmSync(busyDir, { recursive: true, force: true });
    }
  });

  it('订阅者抛错不影响写入方与其它订阅者，错误计数可读', () => {
    const other: string[] = [];
    const failing = store.events.subscribe(() => {
      throw new Error('渲染订阅者失败');
    });
    const receiving = store.events.subscribe((event) => other.push(event.recordId));

    expect(() =>
      store.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() }),
    ).not.toThrow();
    expect(store.get(TABLE, 'PLAN-1')).not.toBeNull();
    expect(other).toEqual(['PLAN-1']);
    expect(events.map((event) => event.recordId)).toEqual(['PLAN-1']);
    expect(store.events.listenerErrorCount).toBe(1);
    failing();
    receiving();
  });

  it('可注入总线：onListenerError 收到订阅者错误，写入方不受影响', () => {
    const reported: unknown[] = [];
    const bus = createRuntimeEventBus({ onListenerError: (error) => reported.push(error) });
    const ownDir = mkdtempSync(join(tmpdir(), 'ao-runtime-bus-inject-'));
    const ownStore = openRuntimeStore({
      dbPath: join(ownDir, 'runtime.db'),
      extraRepoRoots: [],
      bus,
    });
    try {
      expect(ownStore.events).toBe(bus);
      bus.subscribe(() => {
        throw new Error('外部订阅者错误');
      });
      ownStore.insert(TABLE, { id: 'PLAN-1', data: { plan_id: 'PLAN-1' } }, { traceability: makeTraceability() });
      expect(ownStore.get(TABLE, 'PLAN-1')).not.toBeNull();
      expect(reported).toHaveLength(1);
      expect(bus.listenerErrorCount).toBe(1);
    } finally {
      ownStore.close();
      rmSync(ownDir, { recursive: true, force: true });
    }
  });

  it('注入总线由注入方管理：存储关闭后订阅保留、合法事件仍送达，存储写入仍拒绝', () => {
    const bus = createRuntimeEventBus();
    const ownDir = mkdtempSync(join(tmpdir(), 'ao-runtime-bus-owned-by-caller-'));
    const ownStore = openRuntimeStore({
      dbPath: join(ownDir, 'runtime.db'),
      extraRepoRoots: [],
      bus,
    });
    const received: RuntimeMutatedEvent[] = [];
    bus.subscribe((event) => received.push(event));
    try {
      ownStore.close();
      expect(bus.subscriberCount).toBe(1);
      expect(() => bus.publish(makeEvent())).not.toThrow();
      expect(received).toHaveLength(1);
      expect(
        runtimeErrorOf(() =>
          ownStore.insert(
            TABLE,
            { id: 'PLAN-CLOSED', data: { plan_id: 'PLAN-CLOSED' } },
            { traceability: makeTraceability() },
          ),
        ).code,
      ).toBe('AO_RUNTIME_STORE_CLOSED');
    } finally {
      ownStore.close();
      bus.close();
      rmSync(ownDir, { recursive: true, force: true });
    }
  });

  it('自建总线随存储关闭：清空订阅，直接投递不再送达', () => {
    store.close();
    expect(store.events.subscriberCount).toBe(0);
    store.events.publish(makeEvent());
    expect(events).toEqual([]);
  });
});