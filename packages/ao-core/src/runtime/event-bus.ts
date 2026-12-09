import { TRACEABILITY_KEYS } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { RuntimeStoreError } from './errors.js';
import { isRuntimeTableName } from './ledgers.js';
import type { RuntimeTableName } from './ledgers.js';

/** 规格书 §4.3 SSE 事件表中的 `runtime.mutated`（进程内广播，R10）。 */
export const RUNTIME_MUTATED_EVENT = 'runtime.mutated' as const;

export type RuntimeMutationAction = 'insert' | 'update' | 'delete';

/** 广播事件：键顺序固定为 type / table / recordId / action / summary / traceability。 */
export interface RuntimeMutatedEvent {
  readonly type: typeof RUNTIME_MUTATED_EVENT;
  readonly table: RuntimeTableName;
  readonly recordId: string;
  readonly action: RuntimeMutationAction;
  readonly summary: string;
  readonly traceability: Traceability;
}

export type RuntimeEventListener = (event: RuntimeMutatedEvent) => void;

export type RuntimeListenerErrorHandler = (error: unknown, event: RuntimeMutatedEvent) => void;

export interface RuntimeEventBus {
  readonly subscriberCount: number;
  readonly listenerErrorCount: number;
  subscribe(listener: RuntimeEventListener): () => void;
  publish(event: RuntimeMutatedEvent): void;
  close(): void;
}

export interface RuntimeEventBusOptions {
  readonly onListenerError?: RuntimeListenerErrorHandler;
}

export interface RuntimeMutatedEventInput {
  readonly table: RuntimeTableName;
  readonly recordId: string;
  readonly action: RuntimeMutationAction;
  readonly summary: string;
  readonly traceability: Traceability;
}

function invalidEvent(message: string): RuntimeStoreError {
  return new RuntimeStoreError('AO_RUNTIME_EVENT_INVALID', message);
}

function assertRuntimeMutatedEvent(event: RuntimeMutatedEvent): void {
  if (event === null || typeof event !== 'object' || Array.isArray(event)) {
    throw invalidEvent('runtime.mutated 事件必须是对象');
  }
  const candidate = event as unknown as Record<string, unknown>;
  if (candidate.type !== RUNTIME_MUTATED_EVENT) {
    throw invalidEvent(`runtime.mutated.type 非法：${String(candidate.type)}`);
  }
  if (!isRuntimeTableName(candidate.table)) {
    throw invalidEvent(`runtime.mutated.table 未登记：${String(candidate.table)}`);
  }
  if (candidate.action !== 'insert' && candidate.action !== 'update' && candidate.action !== 'delete') {
    throw invalidEvent(`runtime.mutated.action 非法：${String(candidate.action)}`);
  }
  for (const key of ['recordId', 'summary'] as const) {
    const value = candidate[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw invalidEvent(`runtime.mutated.${key} 必须是非空字符串`);
    }
  }
  const traceability = candidate.traceability;
  if (traceability === null || typeof traceability !== 'object' || Array.isArray(traceability)) {
    throw invalidEvent('runtime.mutated.traceability 必须是包含 7 个非空键的对象');
  }
  const fields = traceability as Record<string, unknown>;
  for (const key of TRACEABILITY_KEYS) {
    const value = fields[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw invalidEvent(`runtime.mutated.traceability.${key} 缺失或为空白`);
    }
  }
}

export function createRuntimeMutatedEvent(input: RuntimeMutatedEventInput): RuntimeMutatedEvent {
  return Object.freeze({
    type: RUNTIME_MUTATED_EVENT,
    table: input.table,
    recordId: input.recordId,
    action: input.action,
    summary: input.summary,
    traceability: input.traceability,
  });
}

/**
 * 双模共享事件总线：同步按订阅顺序投递。
 * 单个订阅者抛错被隔离并计数，转交可注入的 `onListenerError`，绝不向写入方抛出。
 */
export function createRuntimeEventBus(options: RuntimeEventBusOptions = {}): RuntimeEventBus {
  let listeners: RuntimeEventListener[] = [];
  let listenerErrorCount = 0;
  let closed = false;
  const onListenerError = options.onListenerError;

  return {
    get subscriberCount(): number {
      return listeners.length;
    },
    get listenerErrorCount(): number {
      return listenerErrorCount;
    },
    subscribe(listener: RuntimeEventListener): () => void {
      if (typeof listener !== 'function') {
        throw new RuntimeStoreError(
          'AO_RUNTIME_LISTENER_INVALID',
          `事件订阅者必须是函数，实际收到 ${typeof listener}`,
        );
      }
      if (closed) return () => {};
      listeners = [...listeners, listener];
      return () => {
        listeners = listeners.filter((entry) => entry !== listener);
      };
    },
    publish(event: RuntimeMutatedEvent): void {
      assertRuntimeMutatedEvent(event);
      if (closed) return;
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          listenerErrorCount += 1;
          if (onListenerError !== undefined) {
            try {
              onListenerError(error, event);
            } catch {
              // 错误处理器自身失败也不能影响写入方；计数已记录。
            }
          }
        }
      }
    },
    close(): void {
      closed = true;
      listeners = [];
    },
  };
}