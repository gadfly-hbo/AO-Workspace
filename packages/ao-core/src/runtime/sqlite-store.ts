import { DatabaseSync } from 'node:sqlite';
import { TRACEABILITY_KEYS } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import {
  resolveRuntimeDbPath,
  resolveRuntimeDbPathValue,
} from './db-path.js';
import { RuntimeStoreError } from './errors.js';
import { createRuntimeEventBus, createRuntimeMutatedEvent } from './event-bus.js';
import type { RuntimeEventBus, RuntimeMutatedEvent, RuntimeMutationAction } from './event-bus.js';
import { isRuntimeTableName, primaryKeyOf } from './ledgers.js';
import type { RuntimeTableName } from './ledgers.js';
import type {
  OpenRuntimeStoreFromEnvDeps,
  OpenRuntimeStoreOptions,
  RuntimeRecordFilter,
  RuntimeRecordInput,
  RuntimeStore,
  RuntimeWriteContext,
  StoredRecord,
} from './store.js';

const DEFAULT_BUSY_TIMEOUT_MS = 5000;
const RECORDS_TABLE = 'ao_runtime_records';

/** PRD §5.6 要求无 DDL 脚本：建表语句写在代码里，仓库内不出现 `.sql` 文件。 */
const CREATE_RECORDS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS ${RECORDS_TABLE} (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  traceability_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (table_name, record_id)
)`;

const CREATE_RECORDS_INDEX_SQL = `CREATE INDEX IF NOT EXISTS ${RECORDS_TABLE}_by_name ON ${RECORDS_TABLE} (table_name)`;

interface RecordRow {
  readonly table_name: string;
  readonly record_id: string;
  readonly data_json: string;
  readonly traceability_json: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface PreparedEvent {
  readonly traceability: Traceability;
  readonly timestamp: string;
  readonly event: RuntimeMutatedEvent;
}

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return String(value);
}

function invalidRecord(message: string): RuntimeStoreError {
  return new RuntimeStoreError('AO_RUNTIME_RECORD_INVALID', message);
}

function assertJsonValue(value: unknown, path: string, seen: Set<object>): void {
  if (value === null) return;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return;
    case 'number':
      if (!Number.isFinite(value)) throw invalidRecord(`${path} 必须是有限数字`);
      return;
    case 'object': {
      if (seen.has(value)) throw invalidRecord(`${path} 存在循环引用`);
      seen.add(value);
      try {
        if (Array.isArray(value)) {
          value.forEach((item, index) => {
            assertJsonValue(item, `${path}[${index}]`, seen);
          });
        } else {
          const proto = Object.getPrototypeOf(value) as unknown;
          if (proto !== Object.prototype && proto !== null) {
            throw invalidRecord(`${path} 必须是普通对象（不能是类实例）`);
          }
          for (const [key, item] of Object.entries(value)) {
            assertJsonValue(item, `${path}.${key}`, seen);
          }
        }
      } finally {
        seen.delete(value);
      }
      return;
    }
    default:
      throw invalidRecord(`${path} 的类型 ${typeof value} 不能 JSON 序列化`);
  }
}

/** 写入的 `data` 必须是可以 JSON 序列化的普通对象（数组 / null / 循环引用 / BigInt 等拒绝）。 */
function assertWritableData(data: unknown): asserts data is Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw invalidRecord(`data 必须是普通对象，实际收到 ${describeValue(data)}`);
  }
  const proto = Object.getPrototypeOf(data) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    throw invalidRecord('data 必须是普通对象（不能是类实例）');
  }
  assertJsonValue(data, 'data', new Set());
}

function requireNonBlankSummary(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidRecord(`summary 必须是非空字符串，实际收到 ${describeValue(value)}`);
  }
  return value;
}

/** 校验并冻结写入上下文的溯源元包（复用 `TRACEABILITY_KEYS`，不另抄键名）。 */
function freezeWriteTraceability(context: RuntimeWriteContext): Traceability {
  if (context === null || typeof context !== 'object') {
    throw new RuntimeStoreError(
      'AO_RUNTIME_TRACEABILITY_INVALID',
      `写入上下文必须是对象，实际收到 ${describeValue(context)}`,
    );
  }
  const value = (context as { readonly traceability?: unknown }).traceability;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_TRACEABILITY_INVALID',
      `写入上下文缺少合法 traceability 对象，实际收到 ${describeValue(value)}`,
    );
  }
  const copy = {} as Record<string, string>;
  for (const key of TRACEABILITY_KEYS) {
    const field = (value as Record<string, unknown>)[key];
    if (typeof field !== 'string' || field.trim() === '') {
      throw new RuntimeStoreError(
        'AO_RUNTIME_TRACEABILITY_INVALID',
        `写入溯源缺少或空白：traceability.${key}，实际收到 ${describeValue(field)}`,
      );
    }
    copy[key] = field;
  }
  return Object.freeze(copy) as unknown as Traceability;
}

function toStoredRecord<T>(row: RecordRow): StoredRecord<T> {
  return Object.freeze({
    table: row.table_name as RuntimeTableName,
    id: row.record_id,
    data: JSON.parse(row.data_json) as T,
    traceability: Object.freeze(JSON.parse(row.traceability_json) as Traceability),
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
}

function isBusyError(error: unknown): boolean {
  const candidate = error as { readonly errcode?: unknown; readonly message?: unknown };
  if (candidate.errcode === 5) return true;
  return typeof candidate.message === 'string' && /database is locked|SQLITE_BUSY/i.test(candidate.message);
}

function mapSqliteError(error: unknown): unknown {
  if (error instanceof RuntimeStoreError) return error;
  if (isBusyError(error)) {
    const message = (error as { readonly message?: unknown }).message;
    return new RuntimeStoreError(
      'AO_RUNTIME_DB_BUSY',
      `AO Runtime 数据库写入冲突（SQLITE_BUSY）：${String(message ?? error)}`,
      { cause: error },
    );
  }
  return error;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') return false;
  return typeof (value as { readonly then?: unknown }).then === 'function';
}

class SqliteRuntimeStore implements RuntimeStore {
  readonly dbPath: string;
  readonly events: RuntimeEventBus;
  private readonly db: DatabaseSync;
  private readonly clock: () => Date;
  private readonly ownsBus: boolean;
  private closed = false;
  private transactionDepth = 0;
  private sqlTransactionActive = false;
  private transactionToken: symbol | null = null;
  private pendingEvents: RuntimeMutatedEvent[] = [];

  constructor(dbPath: string, db: DatabaseSync, clock: () => Date, bus: RuntimeEventBus, ownsBus: boolean) {
    this.dbPath = dbPath;
    this.db = db;
    this.clock = clock;
    this.events = bus;
    this.ownsBus = ownsBus;
  }

  insert<T>(table: RuntimeTableName, record: RuntimeRecordInput<T>, context: RuntimeWriteContext): StoredRecord<T> {
    return this.insertInternal(table, record, context, null);
  }

  get<T>(table: RuntimeTableName, id: string): StoredRecord<T> | null {
    return this.getInternal<T>(table, id, null);
  }

  list<T>(table: RuntimeTableName, filter?: RuntimeRecordFilter<T>): StoredRecord<T>[] {
    return this.listInternal<T>(table, filter, null);
  }

  update<T>(
    table: RuntimeTableName,
    id: string,
    next: { readonly data: T },
    context: RuntimeWriteContext,
  ): StoredRecord<T> {
    return this.updateInternal(table, id, next, context, null);
  }

  delete(table: RuntimeTableName, id: string, context: RuntimeWriteContext): boolean {
    return this.deleteInternal(table, id, context, null);
  }

  transaction<T>(fn: (tx: RuntimeStore) => T extends PromiseLike<unknown> ? never : T): T {
    if (this.closed) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_STORE_CLOSED',
        `Runtime Store 已关闭：${this.dbPath}`,
      );
    }
    if (this.transactionDepth > 0) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_TRANSACTION_NESTED',
        '不支持嵌套事务：事务回调内请直接使用事务视图',
      );
    }
    if (typeof fn !== 'function') {
      throw invalidRecord(`transaction 回调必须是函数，实际收到 ${describeValue(fn)}`);
    }

    this.begin();
    const token = Symbol('ao-runtime-transaction');
    this.transactionDepth = 1;
    this.transactionToken = token;
    this.pendingEvents = [];
    const view = this.createTransactionView(token);

    let result: T;
    try {
      result = fn(view);
      if (isThenable(result)) {
        try {
          void Promise.resolve(result).catch(() => {});
        } catch {
          // thenable 的 then 可同步抛错；保留下面的统一异步事务错误。
        }
        throw new RuntimeStoreError(
          'AO_RUNTIME_TRANSACTION_ASYNC',
          'transaction 回调必须同步返回；检测到 Promise / thenable，事务已回滚',
        );
      }
      this.commit();
    } catch (error) {
      this.rollbackQuietly();
      this.pendingEvents = [];
      this.transactionDepth = 0;
      this.transactionToken = null;
      throw mapSqliteError(error);
    }

    const committed = this.pendingEvents;
    this.pendingEvents = [];
    this.transactionDepth = 0;
    this.transactionToken = null;
    for (const event of committed) {
      this.events.publish(event);
    }
    return result;
  }

  close(): void {
    if (this.closed) return;
    if (this.transactionDepth > 0) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_TRANSACTION_ACTIVE',
        '事务进行中不允许关闭 Runtime Store；请先提交或回滚',
      );
    }
    this.closed = true;
    this.db.close();
    if (this.ownsBus) this.events.close();
  }

  private insertInternal<T>(
    table: RuntimeTableName,
    record: RuntimeRecordInput<T>,
    context: RuntimeWriteContext,
    token: symbol | null,
  ): StoredRecord<T> {
    this.assertCallable(token);
    if (record === null || typeof record !== 'object' || Array.isArray(record)) {
      throw invalidRecord(`record 必须是对象，实际收到 ${describeValue(record)}`);
    }
    const id = record.id;
    const data = record.data;
    this.assertTable(table);
    this.assertId(id);
    assertWritableData(data);
    this.assertPrimaryKeyMatch(table, id, data);
    const prepared = this.prepareEvent('insert', table, id, context);

    this.executeWrite(() => {
      const existing = this.db
        .prepare(`SELECT 1 AS hit FROM ${RECORDS_TABLE} WHERE table_name = ? AND record_id = ?`)
        .get(table, id);
      if (existing !== undefined) {
        throw new RuntimeStoreError(
          'AO_RUNTIME_RECORD_EXISTS',
          `${table} 已存在记录 ${JSON.stringify(id)}；insert 不做隐式覆盖`,
        );
      }
      this.db
        .prepare(
          `INSERT INTO ${RECORDS_TABLE} (table_name, record_id, data_json, traceability_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          table,
          id,
          JSON.stringify(data),
          JSON.stringify(prepared.traceability),
          prepared.timestamp,
          prepared.timestamp,
        );
      return true;
    }, prepared.event);

    return Object.freeze({
      table,
      id,
      data: JSON.parse(JSON.stringify(data)) as T,
      traceability: prepared.traceability,
      created_at: prepared.timestamp,
      updated_at: prepared.timestamp,
    });
  }

  private updateInternal<T>(
    table: RuntimeTableName,
    id: string,
    next: { readonly data: T },
    context: RuntimeWriteContext,
    token: symbol | null,
  ): StoredRecord<T> {
    this.assertCallable(token);
    if (next === null || typeof next !== 'object' || Array.isArray(next)) {
      throw invalidRecord(`next 必须是对象，实际收到 ${describeValue(next)}`);
    }
    const data = next.data;
    this.assertTable(table);
    this.assertId(id);
    assertWritableData(data);
    this.assertPrimaryKeyMatch(table, id, data);
    const prepared = this.prepareEvent('update', table, id, context);

    let createdAt = '';
    this.executeWrite(() => {
      const row = this.db
        .prepare(
          `SELECT created_at FROM ${RECORDS_TABLE} WHERE table_name = ? AND record_id = ?`,
        )
        .get(table, id) as { readonly created_at?: unknown } | undefined;
      if (row === undefined) {
        throw new RuntimeStoreError(
          'AO_RUNTIME_RECORD_NOT_FOUND',
          `${table} 不存在记录 ${JSON.stringify(id)}；update 不隐式插入`,
        );
      }
      createdAt = String(row.created_at);
      this.db
        .prepare(
          `UPDATE ${RECORDS_TABLE} SET data_json = ?, traceability_json = ?, updated_at = ? WHERE table_name = ? AND record_id = ?`,
        )
        .run(
          JSON.stringify(data),
          JSON.stringify(prepared.traceability),
          prepared.timestamp,
          table,
          id,
        );
      return true;
    }, prepared.event);

    return Object.freeze({
      table,
      id,
      data: JSON.parse(JSON.stringify(data)) as T,
      traceability: prepared.traceability,
      created_at: createdAt,
      updated_at: prepared.timestamp,
    });
  }

  private deleteInternal(
    table: RuntimeTableName,
    id: string,
    context: RuntimeWriteContext,
    token: symbol | null,
  ): boolean {
    this.assertCallable(token);
    this.assertTable(table);
    this.assertId(id);
    const prepared = this.prepareEvent('delete', table, id, context);

    return this.executeWrite(() => {
      const info = this.db
        .prepare(`DELETE FROM ${RECORDS_TABLE} WHERE table_name = ? AND record_id = ?`)
        .run(table, id);
      return Number(info.changes) > 0;
    }, prepared.event);
  }

  private getInternal<T>(
    table: RuntimeTableName,
    id: string,
    token: symbol | null,
  ): StoredRecord<T> | null {
    this.assertCallable(token);
    this.assertTable(table);
    this.assertId(id);
    const row = this.db
      .prepare(
        `SELECT table_name, record_id, data_json, traceability_json, created_at, updated_at FROM ${RECORDS_TABLE} WHERE table_name = ? AND record_id = ?`,
      )
      .get(table, id) as RecordRow | undefined;
    return row === undefined ? null : toStoredRecord<T>(row);
  }

  private listInternal<T>(
    table: RuntimeTableName,
    filter: RuntimeRecordFilter<T> | undefined,
    token: symbol | null,
  ): StoredRecord<T>[] {
    this.assertCallable(token);
    this.assertTable(table);
    const rows = this.db
      .prepare(
        `SELECT table_name, record_id, data_json, traceability_json, created_at, updated_at FROM ${RECORDS_TABLE} WHERE table_name = ? ORDER BY rowid`,
      )
      .all(table) as unknown as RecordRow[];
    const records = rows.map((row) => toStoredRecord<T>(row));
    return filter === undefined ? records : records.filter((record) => filter(record));
  }

  private assertCallable(token: symbol | null): void {
    if (this.closed) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_STORE_CLOSED',
        `Runtime Store 已关闭：${this.dbPath}`,
      );
    }
    if (token === null) {
      if (this.transactionDepth > 0) {
        throw new RuntimeStoreError(
          'AO_RUNTIME_TRANSACTION_ACTIVE',
          '事务进行中，请使用事务视图；事务外不得读写未提交数据',
        );
      }
      return;
    }
    if (this.transactionToken !== token || this.transactionDepth === 0) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_TRANSACTION_CLOSED',
        '事务视图已失效：事务已提交或回滚',
      );
    }
  }

  private assertTable(table: RuntimeTableName): void {
    if (!isRuntimeTableName(table)) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_TABLE_UNKNOWN',
        `${JSON.stringify(table)} 不是 PRD §5.6 登记的 AO Runtime 台账表`,
      );
    }
  }

  private assertId(id: string): void {
    if (typeof id !== 'string' || id.trim() === '') {
      throw invalidRecord(`记录 ID 必须是非空字符串，实际收到 ${describeValue(id)}`);
    }
  }

  private assertPrimaryKeyMatch(
    table: RuntimeTableName,
    id: string,
    data: Record<string, unknown>,
  ): void {
    const primaryKey = primaryKeyOf(table);
    if (!Object.hasOwn(data, primaryKey)) return;
    const value = data[primaryKey];
    if (value !== id) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_PRIMARY_KEY_MISMATCH',
        `${table} 的逻辑主键 ${primaryKey} 必须与记录 ID 一致：id=${JSON.stringify(id)}，data.${primaryKey}=${describeValue(value)}`,
      );
    }
  }

  private prepareEvent(
    action: RuntimeMutationAction,
    table: RuntimeTableName,
    id: string,
    context: RuntimeWriteContext,
  ): PreparedEvent {
    const traceability = freezeWriteTraceability(context);
    const summary =
      context.summary === undefined
        ? `${action} ${table}:${id}`
        : requireNonBlankSummary(context.summary);
    const now = this.clock();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      throw invalidRecord('注入时钟必须返回有效 Date；拒绝写入无时间戳的记录');
    }
    const timestamp = now.toISOString();
    return {
      traceability,
      timestamp,
      event: createRuntimeMutatedEvent({ table, recordId: id, action, summary, traceability }),
    };
  }

  private executeWrite(action: () => boolean, event: RuntimeMutatedEvent): boolean {
    const ownTransaction = this.transactionDepth === 0;
    if (ownTransaction) this.begin();
    let emitted: boolean;
    try {
      emitted = action();
      if (ownTransaction) this.commit();
    } catch (error) {
      if (ownTransaction) this.rollbackQuietly();
      throw mapSqliteError(error);
    }
    if (emitted) {
      if (this.transactionDepth > 0) this.pendingEvents.push(event);
      else this.events.publish(event);
    }
    return emitted;
  }

  private begin(): void {
    try {
      this.db.exec('BEGIN IMMEDIATE');
      this.sqlTransactionActive = true;
    } catch (error) {
      throw mapSqliteError(error);
    }
  }

  private commit(): void {
    try {
      this.db.exec('COMMIT');
      this.sqlTransactionActive = false;
    } catch (error) {
      throw mapSqliteError(error);
    }
  }

  private rollbackQuietly(): void {
    if (!this.sqlTransactionActive) return;
    try {
      this.db.exec('ROLLBACK');
      this.sqlTransactionActive = false;
    } catch {
      // 回滚失败不掩盖原始错误；连接会随 close 释放。
    }
  }

  private createTransactionView(token: symbol): RuntimeStore {
    const store = this;
    return Object.freeze({
      dbPath: store.dbPath,
      events: store.events,
      insert<T>(table: RuntimeTableName, record: RuntimeRecordInput<T>, context: RuntimeWriteContext): StoredRecord<T> {
        return store.insertInternal(table, record, context, token);
      },
      get<T>(table: RuntimeTableName, id: string): StoredRecord<T> | null {
        return store.getInternal<T>(table, id, token);
      },
      list<T>(table: RuntimeTableName, filter?: RuntimeRecordFilter<T>): StoredRecord<T>[] {
        return store.listInternal<T>(table, filter, token);
      },
      update<T>(
        table: RuntimeTableName,
        id: string,
        next: { readonly data: T },
        context: RuntimeWriteContext,
      ): StoredRecord<T> {
        return store.updateInternal(table, id, next, context, token);
      },
      delete(table: RuntimeTableName, id: string, context: RuntimeWriteContext): boolean {
        return store.deleteInternal(table, id, context, token);
      },
      transaction<T>(): T {
        store.assertCallable(token);
        throw new RuntimeStoreError(
          'AO_RUNTIME_TRANSACTION_NESTED',
          '不支持嵌套事务：事务回调内请直接使用事务视图',
        );
      },
      close(): void {
        store.assertCallable(token);
        throw new RuntimeStoreError(
          'AO_RUNTIME_TRANSACTION_ACTIVE',
          '事务进行中不允许关闭 Runtime Store；请先提交或回滚',
        );
      },
    });
  }
}

/**
 * 打开本地实现：路径必须由注入值给出（不写死本机绝对路径），
 * 打开前再次校验不在仓库工作树内；建表以代码完成并开启 WAL 与 busy_timeout。
 */
export function openRuntimeStore(options: OpenRuntimeStoreOptions): RuntimeStore {
  const configuredBusyTimeoutMs = options.busyTimeoutMs;
  if (
    configuredBusyTimeoutMs !== undefined &&
    (typeof configuredBusyTimeoutMs !== 'number' ||
      !Number.isFinite(configuredBusyTimeoutMs) ||
      configuredBusyTimeoutMs < 0)
  ) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_OPTION_INVALID',
      `busyTimeoutMs 必须是大于等于 0 的有限数字，实际收到 ${describeValue(configuredBusyTimeoutMs)}`,
    );
  }
  const busyTimeoutMs = Math.trunc(configuredBusyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS);
  const dbPath = resolveRuntimeDbPathValue(options.dbPath, {
    ...(options.extraRepoRoots === undefined ? {} : { extraRepoRoots: options.extraRepoRoots }),
  });

  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(`PRAGMA busy_timeout = ${String(busyTimeoutMs)};`);
    db.exec(CREATE_RECORDS_TABLE_SQL);
    db.exec(CREATE_RECORDS_INDEX_SQL);
  } catch (error) {
    if (db !== undefined) {
      try {
        db.close();
      } catch {
        // 关闭失败不覆盖初始化失败的原始原因。
      }
    }
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_OPEN_FAILED',
      `无法打开 AO Runtime 数据库：${dbPath}`,
      { cause: error },
    );
  }

  const bus = options.bus ?? createRuntimeEventBus();
  const clock = options.now ?? ((): Date => new Date());
  return new SqliteRuntimeStore(dbPath, db, clock, bus, options.bus === undefined);
}

/** 从 `AO_RUNTIME_DB_PATH` 读取路径后打开本地实现（唯一受支持的路径来源）。 */
export function openRuntimeStoreFromEnv(
  env: Readonly<Record<string, string | undefined>>,
  deps: OpenRuntimeStoreFromEnvDeps = {},
): RuntimeStore {
  const dbPath = resolveRuntimeDbPath(env, deps);
  return openRuntimeStore({
    dbPath,
    ...(deps.now === undefined ? {} : { now: deps.now }),
    ...(deps.busyTimeoutMs === undefined ? {} : { busyTimeoutMs: deps.busyTimeoutMs }),
    ...(deps.bus === undefined ? {} : { bus: deps.bus }),
    ...(deps.extraRepoRoots === undefined ? {} : { extraRepoRoots: deps.extraRepoRoots }),
  });
}