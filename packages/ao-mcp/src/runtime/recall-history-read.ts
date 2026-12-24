/**
 * G03-WB-01 历史复盘离线只读查看（不注册 MCP/CLI，不开放日常 get）。
 *
 * - 仅打开调用方准备的只读副本（`readOnly: true`），绝不连接原运行库或初始化表/WAL；
 * - 不做迁移、补写、重算或改锁，只按数据库既有字段回显；
 * - 旧锁定记录缺少新版字段时统一显示 `—`，不伪造 `0` / `false`。
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

export const HISTORICAL_MISSING = '—';
const DEFAULT_SNAPSHOT_ID = 'SNAP-202611-002';

export interface HistoricalStratumView {
  readonly store_code: string;
  readonly bucket: string;
  readonly treatment_count: string;
  readonly control_count: string;
  readonly treatment_returned: string;
  readonly control_returned: string;
  readonly treatment_rate: string;
  readonly control_rate: string;
  readonly lift_pp: string;
  readonly p_value: string;
  readonly statistically_significant: string;
  readonly required_treatment: string;
  readonly required_control: string;
  readonly sample_tier: string;
  readonly disclosure: string;
}

export interface HistoricalReviewView {
  readonly batch_id: string;
  readonly batch_status: string;
  readonly snapshot_id: string;
  readonly stat_month: string;
  readonly batch_traceability: {
    readonly dda_snapshot_id: string;
    readonly dda_contract_version: string;
    readonly doa_contract_version: string;
  };
  readonly review_state: 'not_reviewed' | 'locked_review';
  readonly review: null | {
    readonly reviewed_at: string;
    readonly locked: boolean;
    readonly dda_contract_version: string;
    readonly declared_gaps: readonly string[];
    readonly issue_snapshot_id: string;
    readonly review_snapshot_id: string;
    readonly observation_month: string;
    readonly strata: readonly HistoricalStratumView[];
  };
  readonly lock_evidence: {
    readonly column_locked: boolean;
    readonly payload_locked: boolean;
    readonly digest_column_matches_payload: boolean;
  };
}

export interface HistoricalReadIntegrity {
  readonly file_sha256_before: string;
  readonly file_sha256_after: string;
  readonly unchanged: boolean;
  readonly query_only: true;
  readonly quick_check: 'ok';
  readonly no_wal_or_journal: true;
}

export interface HistoricalReviewReadResult {
  readonly views: readonly HistoricalReviewView[];
  readonly integrity: HistoricalReadIntegrity;
}

function sha256File(path: string): string {
  const hash = createHash('sha256');
  const bytes = readFileSync(path);
  hash.update(bytes);
  return hash.digest('hex');
}

function display(value: unknown): string {
  if (value === null || value === undefined) return HISTORICAL_MISSING;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function assertQuiescentSidecars(dbPath: string): void {
  for (const ext of ['-wal', '-journal', '-shm']) {
    const side = `${dbPath}${ext}`;
    if (!existsSync(side)) continue;
    const st = lstatSync(side);
    if (st.isSymbolicLink() || st.size !== 0) {
      throw new Error(`历史副本存在非空或符号链接 ${ext}，停止离线只读查看`);
    }
  }
}

function assertRegularFile(path: string): string {
  if (!isAbsolute(path)) throw new Error('离线历史只读路径必须是绝对路径');
  if (!existsSync(path)) throw new Error('离线历史只读副本不存在');
  const st = lstatSync(path);
  if (st.isSymbolicLink() || !st.isFile()) throw new Error('离线历史只读副本必须是常规文件');
  return realpathSync.native(path);
}

function listSidecars(dbPath: string): readonly string[] {
  const base = dbPath.split('/').pop() ?? '';
  return readdirSync(dirname(dbPath)).filter(
    (name) => name === base || name === `${base}-wal` || name === `${base}-journal` || name === `${base}-shm`,
  );
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') throw new Error('历史记录 payload 不是字符串');
  const value = JSON.parse(raw) as unknown;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('历史记录 payload 不是对象');
  }
  return value as Record<string, unknown>;
}

/**
 * 从调用方准备的只读副本读取 002 历史批次与已锁复盘。
 * 不修改文件、不执行写 SQL、不接触原库。
 */
export function readHistoricalReviewsReadOnly(
  rawDbPath: string,
  options: { readonly batchId?: string; readonly snapshotId?: string } = {},
): HistoricalReviewReadResult {
  const snapshotId = options.snapshotId ?? DEFAULT_SNAPSHOT_ID;
  const dbPath = assertRegularFile(rawDbPath);
  assertQuiescentSidecars(dbPath);
  const beforeHash = sha256File(dbPath);
  const filesBefore = listSidecars(dbPath);
  // immutable=1 避免以 WAL 模式打开时创建 -shm/-wal 侧车。
  const immutableUri = `${pathToFileURL(dbPath).href}?immutable=1&mode=ro`;
  const db = new DatabaseSync(immutableUri, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON');
    const tables = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('ao_recall_batch', 'ao_recall_review')",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    if (!tables.includes('ao_recall_batch') || !tables.includes('ao_recall_review')) {
      throw new Error('历史副本缺少批次或复盘表');
    }
    const quick = db.prepare('PRAGMA quick_check').all() as { quick_check?: string }[];
    if (quick.length !== 1 || quick[0]?.quick_check !== 'ok') throw new Error('历史副本快捷检查未通过');

    const batchRows = db
      .prepare(
        `SELECT batch_id, status, summary_digest, payload_json
           FROM ao_recall_batch
          WHERE json_extract(payload_json, '$.snapshot_id') = ?
          ORDER BY batch_id`,
      )
      .all(snapshotId) as { batch_id: string; status: string; summary_digest: string; payload_json: string }[];
    const filtered = options.batchId === undefined
      ? batchRows
      : batchRows.filter((row) => row.batch_id === options.batchId);
    if (options.batchId !== undefined && filtered.length === 0) {
      throw new Error('指定批次在只读副本中不存在或不属于目标快照');
    }

    const views: HistoricalReviewView[] = [];
    for (const row of filtered) {
      const payload = parseJsonObject(row.payload_json);
      if (payload['batch_id'] !== row.batch_id || payload['snapshot_id'] !== snapshotId) {
        throw new Error('历史批次身份不一致');
      }
      const trace = (payload['traceability'] ?? {}) as Record<string, unknown>;
      if (trace['dda_snapshot_id'] !== snapshotId) throw new Error('历史批次快照追溯不一致');
      if (row.summary_digest !== payload['summary_digest']) {
        throw new Error('历史批次摘要列与载荷不一致，停止读取并保全原记录');
      }
      const reviewRow = db
        .prepare('SELECT locked, payload_json, reviewed_at FROM ao_recall_review WHERE batch_id = ?')
        .get(row.batch_id) as { locked: number; payload_json: string; reviewed_at: string } | undefined;

      if (reviewRow === undefined) {
        views.push({
          batch_id: row.batch_id,
          batch_status: row.status,
          snapshot_id: snapshotId,
          stat_month: display(payload['stat_month']),
          batch_traceability: {
            dda_snapshot_id: display(trace['dda_snapshot_id']),
            dda_contract_version: display(trace['dda_contract_version']),
            doa_contract_version: display(trace['doa_contract_version']),
          },
          review_state: 'not_reviewed',
          review: null,
          lock_evidence: {
            column_locked: false,
            payload_locked: false,
            digest_column_matches_payload: row.summary_digest === payload['summary_digest'],
          },
        });
        continue;
      }

      const review = parseJsonObject(reviewRow.payload_json);
      if (
        review['batch_id'] !== row.batch_id ||
        review['issue_snapshot_id'] !== snapshotId ||
        review['review_snapshot_id'] !== snapshotId
      ) {
        throw new Error('历史复盘与批次关联或快照不一致');
      }
      const columnLocked = reviewRow.locked === 1;
      const payloadLocked = review['locked'] === true;
      if (!columnLocked || !payloadLocked) {
        throw new Error('历史复盘锁定标志缺失或不一致，停止读取并保全原记录');
      }
      const strataRaw = review['strata'];
      if (!Array.isArray(strataRaw)) throw new Error('历史复盘 strata 结构异常');
      const strata: HistoricalStratumView[] = strataRaw.map((item) => {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) {
          throw new Error('历史复盘 stratum 结构异常');
        }
        const s = item as Record<string, unknown>;
        return {
          store_code: display(s['store_code']),
          bucket: display(s['bucket']),
          treatment_count: display(s['treatment_count']),
          control_count: display(s['control_count']),
          treatment_returned: display(s['treatment_returned']),
          control_returned: display(s['control_returned']),
          treatment_rate: display(s['treatment_rate']),
          control_rate: display(s['control_rate']),
          lift_pp: display(s['lift_pp']),
          p_value: display(s['p_value']),
          statistically_significant: display(s['statistically_significant']),
          required_treatment: display(s['required_treatment']),
          required_control: display(s['required_control']),
          sample_tier: display(s['sample_tier']),
          disclosure: display(s['disclosure']),
        };
      });
      const declaredGaps = Array.isArray(review['declared_gaps'])
        ? (review['declared_gaps'] as unknown[]).map((v) => display(v))
        : [];
      views.push({
        batch_id: row.batch_id,
        batch_status: row.status,
        snapshot_id: snapshotId,
        stat_month: display(payload['stat_month']),
        batch_traceability: {
          dda_snapshot_id: display(trace['dda_snapshot_id']),
          dda_contract_version: display(trace['dda_contract_version']),
          doa_contract_version: display(trace['doa_contract_version']),
        },
        review_state: 'locked_review',
        review: {
          reviewed_at: display(reviewRow.reviewed_at),
          locked: payloadLocked,
          dda_contract_version: display(review['dda_contract_version']),
          declared_gaps: declaredGaps,
          issue_snapshot_id: display(review['issue_snapshot_id']),
          review_snapshot_id: display(review['review_snapshot_id']),
          observation_month: display(review['observation_month']),
          strata,
        },
        lock_evidence: {
          column_locked: columnLocked,
          payload_locked: payloadLocked,
          digest_column_matches_payload: row.summary_digest === payload['summary_digest'],
        },
      });
    }
    const afterHash = sha256File(dbPath);
    const filesAfter = listSidecars(dbPath);
    const noSidecarChange =
      JSON.stringify(filesAfter) === JSON.stringify(filesBefore) &&
      filesAfter.every((name) => !name.endsWith('-wal') && !name.endsWith('-journal') && !name.endsWith('-shm'));
    if (!noSidecarChange) throw new Error('离线查看过程产生了 WAL/日志副本文件');
    if (afterHash !== beforeHash) throw new Error('离线查看后副本字节发生变化');
    const queryOnly = db.prepare('PRAGMA query_only').get() as { query_only?: number };
    if (queryOnly?.query_only !== 1) throw new Error('离线查看未处于 query_only 模式');
    return {
      views,
      integrity: {
        file_sha256_before: beforeHash,
        file_sha256_after: afterHash,
        unchanged: afterHash === beforeHash,
        query_only: true,
        quick_check: 'ok',
        no_wal_or_journal: true,
      },
    };
  } finally {
    db.close();
  }
}

/** 生成脱敏摘要，供核验脚本/回执只输出计数与状态，不泄露门店或版本外的业务明细。 */
export function summarizeHistoricalReviews(result: HistoricalReviewReadResult): Record<string, unknown> {
  const serialized = JSON.stringify(result.views);
  return {
    batch_count: result.views.length,
    reviewed_count: result.views.filter((v) => v.review_state === 'locked_review').length,
    unreviewed_count: result.views.filter((v) => v.review_state === 'not_reviewed').length,
    versions: result.views.map((v) => ({
      batch: v.batch_traceability,
      review_state: v.review_state,
      review_contract_version: v.review?.dda_contract_version ?? HISTORICAL_MISSING,
      review_declared_gaps: v.review?.declared_gaps ?? [],
      locked: v.review?.locked ?? false,
      strata_count: v.review?.strata.length ?? 0,
      missing_newer_fields_shown_as_dash: v.review !== null && v.review.strata.length > 0
        ? v.review.strata.every((s) => s.p_value === HISTORICAL_MISSING &&
            s.statistically_significant === HISTORICAL_MISSING &&
            s.treatment_returned === HISTORICAL_MISSING &&
            s.control_returned === HISTORICAL_MISSING)
        : false,
    })),
    integrity: result.integrity,
    // 门店主数据编码可能是纯数字，这里只核会员标识与带分隔手机号形态，避免把纯数字门店码误判为手机号。
    no_member_keys_or_phone_numbers: !/mk_[0-9a-f]{64}/i.test(serialized) &&
      !/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/.test(serialized),
  };
}
