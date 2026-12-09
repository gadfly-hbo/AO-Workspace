import type { Traceability } from '../traceability.js';
import type { ResolveRuntimeDbPathDeps } from './db-path.js';
import type { RuntimeEventBus } from './event-bus.js';
import type { RuntimeTableName } from './ledgers.js';

/** 一条持久化的台账记录；`created_at` / `updated_at` 均为 ISO-8601 UTC 字符串。 */
export interface StoredRecord<T = Record<string, unknown>> {
  readonly table: RuntimeTableName;
  readonly id: string;
  readonly data: T;
  readonly traceability: Traceability;
  readonly created_at: string;
  readonly updated_at: string;
}

/** 每次写入必须携带的上下文：合法溯源元包 + 可选广播摘要。 */
export interface RuntimeWriteContext {
  readonly traceability: Traceability;
  readonly summary?: string;
}

export interface RuntimeRecordInput<T> {
  readonly id: string;
  readonly data: T;
}

export type RuntimeRecordFilter<T> = (record: StoredRecord<T>) => boolean;

/**
 * AO Runtime Store 的可替换仓储接口（R3）。
 *
 * 行为口径见 `openspec/changes/ao-core-foundation-ts-monorepo/spec.md` §5：
 * 写入前置校验、事务全成或全回滚、提交后广播 `runtime.mutated`。
 */
export interface RuntimeStore {
  readonly dbPath: string;
  readonly events: RuntimeEventBus;
  insert<T = Record<string, unknown>>(
    table: RuntimeTableName,
    record: RuntimeRecordInput<T>,
    context: RuntimeWriteContext,
  ): StoredRecord<T>;
  get<T = Record<string, unknown>>(table: RuntimeTableName, id: string): StoredRecord<T> | null;
  list<T = Record<string, unknown>>(
    table: RuntimeTableName,
    filter?: RuntimeRecordFilter<T>,
  ): StoredRecord<T>[];
  update<T = Record<string, unknown>>(
    table: RuntimeTableName,
    id: string,
    next: { readonly data: T },
    context: RuntimeWriteContext,
  ): StoredRecord<T>;
  delete(table: RuntimeTableName, id: string, context: RuntimeWriteContext): boolean;
  transaction<T>(fn: (tx: RuntimeStore) => T extends PromiseLike<unknown> ? never : T): T;
  close(): void;
}

export interface OpenRuntimeStoreOptions {
  readonly dbPath: string;
  readonly now?: () => Date;
  readonly busyTimeoutMs?: number;
  readonly bus?: RuntimeEventBus;
  readonly extraRepoRoots?: readonly string[];
}

export interface OpenRuntimeStoreFromEnvDeps extends ResolveRuntimeDbPathDeps {
  readonly now?: () => Date;
  readonly busyTimeoutMs?: number;
  readonly bus?: RuntimeEventBus;
}