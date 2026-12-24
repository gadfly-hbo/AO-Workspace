import { randomUUID } from 'node:crypto';
import { recallUuid } from './guards.js';
import { DatabaseSync } from 'node:sqlite';
import { resolveRuntimeDbPathValue } from '../runtime/db-path.js';
import type { ResolveRuntimeDbPathDeps } from '../runtime/db-path.js';
import { RecallKernelError } from './errors.js';
import type {
  AnomalyRulingRecord,
  AnomalyRulingStatus,
  ConfigAuditRecord,
  RecallApprovalRecord,
  RecallWorkOrderStatus,
  ReviewBatchData,
  StoredBatchRecord,
} from './types.js';

export const DKA_DEFAULT_ANOMALY_THRESHOLD = 11;

const VALID_EFFECTIVE_RULING_STATUSES = new Set<string>(['excluded', 'kept', 'revoked']);

export type GateTokenStage = 'previewed' | 'issued' | 'exported';

export interface GateTokenRecord {
  readonly gate_token: string;
  readonly run_id: string;
  readonly params_digest: string;
  readonly expires_at: string;
  readonly stage: GateTokenStage;
  readonly batch_id: string | null;
  readonly created_at: string;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ao_recall_config_audit (
    config_audit_id TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    dka_default_value INTEGER NOT NULL,
    actual_value INTEGER NOT NULL,
    config_version TEXT NOT NULL,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_anomaly_ruling (
    ruling_id TEXT PRIMARY KEY,
    member_key TEXT NOT NULL,
    status TEXT NOT NULL,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    stat_month TEXT NOT NULL,
    dka_default_threshold INTEGER NOT NULL,
    actual_threshold INTEGER NOT NULL,
    ruled_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_gate_token (
    gate_token TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    params_digest TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    stage TEXT NOT NULL,
    batch_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_batch (
    batch_id TEXT PRIMARY KEY,
    approval_ticket TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL,
    summary_digest TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_approval (
    approval_id TEXT PRIMARY KEY,
    approval_ticket TEXT NOT NULL,
    batch_id TEXT NOT NULL,
    status TEXT NOT NULL,
    approver_id TEXT NOT NULL,
    summary_digest TEXT NOT NULL,
    reject_note TEXT,
    decided_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_review (
    batch_id TEXT PRIMARY KEY,
    locked INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    reviewed_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ao_recall_sequence (
    yymm TEXT PRIMARY KEY,
    last_seq INTEGER NOT NULL
  )`,
] as const;

export interface RecallStore {
  readonly dbPath: string;
  getAnomalyThreshold(): number;
  getAnomalyThresholdAudit(): ConfigAuditRecord | null;
  setAnomalyThreshold(record: Omit<ConfigAuditRecord, 'config_audit_id'>): ConfigAuditRecord;
  appendAnomalyRuling(record: Omit<AnomalyRulingRecord, 'ruling_id'>): AnomalyRulingRecord;
  listAnomalyRulings(memberKey?: string): readonly AnomalyRulingRecord[];
  getEffectiveAnomalyStatusMap(): ReadonlyMap<string, Exclude<AnomalyRulingStatus, 'candidate'>>;
  getExcludedMemberKeys(): ReadonlySet<string>;
  createGateToken(token: GateTokenRecord): void;
  getGateToken(gateToken: string): GateTokenRecord | null;
  getGateTokenByBatchId(batchId: string): GateTokenRecord | null;
  advanceGateToken(gateToken: string, stage: GateTokenStage, batchId: string): void;
  nextRcWorkOrderCode(yymm: string): string;
  saveBatch(batch: StoredBatchRecord): void;
  getBatch(batchId: string): StoredBatchRecord | null;
  getBatchByTicket(approvalTicket: string): StoredBatchRecord | null;
  listBatches(limit?: number): readonly StoredBatchRecord[];
  updateBatchStatus(batchId: string, status: RecallWorkOrderStatus, payload?: StoredBatchRecord): void;
  /** 仅用于验证不变量 I3 摘要防篡改测试，不用于业务逻辑。 */
  unsafeTamperBatchSummaryForTest(batchId: string, summaryDigest: string): void;
  saveApproval(approval: Omit<RecallApprovalRecord, 'approval_id'>): RecallApprovalRecord;
  getLatestApproval(batchId: string): RecallApprovalRecord | null;
  saveReview(review: ReviewBatchData, reviewedAt: string): void;
  getReview(batchId: string): ReviewBatchData | null;
  close(): void;
}

export function openRecallStore(
  rawDbPath: string | undefined,
  deps: ResolveRuntimeDbPathDeps = {},
): RecallStore {
  const dbPath = resolveRuntimeDbPathValue(rawDbPath, deps);
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA journal_mode = WAL');
  for (const stmt of SCHEMA_STATEMENTS) {
    db.exec(stmt);
  }

  return {
    dbPath,

    getAnomalyThreshold(): number {
      const row = db
        .prepare(
          `SELECT actual_value FROM ao_recall_config_audit
           WHERE key = 'anomaly_threshold'
           ORDER BY rowid DESC LIMIT 1`,
        )
        .get() as { actual_value: number } | undefined;
      return row?.actual_value ?? DKA_DEFAULT_ANOMALY_THRESHOLD;
    },

    getAnomalyThresholdAudit(): ConfigAuditRecord | null {
      const row = db
        .prepare(
          `SELECT * FROM ao_recall_config_audit
           WHERE key = 'anomaly_threshold'
           ORDER BY rowid DESC LIMIT 1`,
        )
        .get() as ConfigAuditRecord | undefined;
      return row ?? null;
    },

    setAnomalyThreshold(record): ConfigAuditRecord {
      const full: ConfigAuditRecord = {
        config_audit_id: `CFG-${randomUUID()}`,
        ...record,
      };
      db.prepare(
        `INSERT INTO ao_recall_config_audit
         (config_audit_id, key, dka_default_value, actual_value, config_version, actor, reason, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        full.config_audit_id,
        full.key,
        full.dka_default_value,
        full.actual_value,
        full.config_version,
        full.actor,
        full.reason,
        full.updated_at,
      );
      return full;
    },

    appendAnomalyRuling(record): AnomalyRulingRecord {
      if (typeof record.member_key !== 'string' || record.member_key.trim() === '' ||
          typeof record.status !== 'string' || !VALID_EFFECTIVE_RULING_STATUSES.has(record.status)) {
        throw new RecallKernelError('RECALL_INPUT_INVALID', '异常裁定记录会员键或状态枚举无效');
      }
      const full: AnomalyRulingRecord = {
        ruling_id: `RUL-${randomUUID()}`,
        ...record,
      };
      db.prepare(
        `INSERT INTO ao_recall_anomaly_ruling
         (ruling_id, member_key, status, actor, reason, stat_month, dka_default_threshold, actual_threshold, ruled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        full.ruling_id,
        full.member_key,
        full.status,
        full.actor,
        full.reason,
        full.stat_month,
        full.dka_default_threshold,
        full.actual_threshold,
        full.ruled_at,
      );
      return full;
    },

    listAnomalyRulings(memberKey?: string): readonly AnomalyRulingRecord[] {
      const rows = (
        memberKey === undefined
          ? db.prepare(`SELECT * FROM ao_recall_anomaly_ruling ORDER BY rowid ASC`).all()
          : db
              .prepare(`SELECT * FROM ao_recall_anomaly_ruling WHERE member_key = ? ORDER BY rowid ASC`)
              .all(memberKey)
      ) as unknown as AnomalyRulingRecord[];
      return rows;
    },

    getEffectiveAnomalyStatusMap(): ReadonlyMap<string, Exclude<AnomalyRulingStatus, 'candidate'>> {
      const rows = db
        .prepare(`SELECT member_key, status FROM ao_recall_anomaly_ruling ORDER BY rowid ASC`)
        .all() as Array<{ member_key: unknown; status: unknown }>;
      const map = new Map<string, Exclude<AnomalyRulingStatus, 'candidate'>>();
      for (const row of rows) {
        if (typeof row.member_key !== 'string' || row.member_key.trim() === '' ||
            typeof row.status !== 'string' || !VALID_EFFECTIVE_RULING_STATUSES.has(row.status)) {
          throw new RecallKernelError(
            'RECALL_INPUT_INVALID',
            'ao_recall_anomaly_ruling 存在非法或非字符串枚举的裁定状态，拒绝静默忽略',
          );
        }
        map.set(row.member_key, row.status as Exclude<AnomalyRulingStatus, 'candidate'>);
      }
      return map;
    },

    getExcludedMemberKeys(): ReadonlySet<string> {
      const map = this.getEffectiveAnomalyStatusMap();
      const excluded = new Set<string>();
      for (const [memberKey, status] of map.entries()) {
        if (status === 'excluded') excluded.add(memberKey);
      }
      return excluded;
    },

    createGateToken(token): void {
      db.prepare(
        `INSERT INTO ao_recall_gate_token
         (gate_token, run_id, params_digest, expires_at, stage, batch_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        token.gate_token,
        token.run_id,
        token.params_digest,
        token.expires_at,
        token.stage,
        token.batch_id,
        token.created_at,
      );
    },

    getGateToken(gateToken): GateTokenRecord | null {
      const row = db
        .prepare(`SELECT * FROM ao_recall_gate_token WHERE gate_token = ?`)
        .get(gateToken) as GateTokenRecord | undefined;
      return row ?? null;
    },

    getGateTokenByBatchId(batchId): GateTokenRecord | null {
      const row = db
        .prepare(
          `SELECT * FROM ao_recall_gate_token WHERE batch_id = ? ORDER BY rowid DESC LIMIT 1`,
        )
        .get(batchId) as GateTokenRecord | undefined;
      return row ?? null;
    },

    advanceGateToken(gateToken, stage, batchId): void {
      db.prepare(
        `UPDATE ao_recall_gate_token SET stage = ?, batch_id = ? WHERE gate_token = ?`,
      ).run(stage, batchId, gateToken);
    },

    nextRcWorkOrderCode(yymm): string {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db
          .prepare(`SELECT last_seq FROM ao_recall_sequence WHERE yymm = ?`)
          .get(yymm) as { last_seq: number } | undefined;
        const next = (row?.last_seq ?? 0) + 1;
        if (row === undefined) {
          db.prepare(`INSERT INTO ao_recall_sequence (yymm, last_seq) VALUES (?, ?)`).run(yymm, next);
        } else {
          db.prepare(`UPDATE ao_recall_sequence SET last_seq = ? WHERE yymm = ?`).run(next, yymm);
        }
        db.exec('COMMIT');
        return `RC-${yymm}-${String(next).padStart(5, '0')}`;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    saveBatch(batch): void {
      db.prepare(
        `INSERT INTO ao_recall_batch
         (batch_id, approval_ticket, status, summary_digest, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        batch.batch_id,
        batch.approval_ticket,
        batch.status,
        batch.summary_digest,
        JSON.stringify(batch),
        batch.created_at,
      );
    },

    getBatch(batchId): StoredBatchRecord | null {
      const row = db
        .prepare(`SELECT status, summary_digest, payload_json FROM ao_recall_batch WHERE batch_id = ?`)
        .get(batchId) as { status: RecallWorkOrderStatus; summary_digest: string; payload_json: string } | undefined;
      if (row === undefined) return null;
      const parsed = JSON.parse(row.payload_json) as StoredBatchRecord;
      return {
        ...parsed,
        status: row.status,
        summary_digest: row.summary_digest,
      };
    },

    getBatchByTicket(approvalTicket): StoredBatchRecord | null {
      const row = db
        .prepare(
          `SELECT status, summary_digest, payload_json FROM ao_recall_batch WHERE approval_ticket = ?`,
        )
        .get(approvalTicket) as
        | { status: RecallWorkOrderStatus; summary_digest: string; payload_json: string }
        | undefined;
      if (row === undefined) return null;
      const parsed = JSON.parse(row.payload_json) as StoredBatchRecord;
      return {
        ...parsed,
        status: row.status,
        summary_digest: row.summary_digest,
      };
    },

    listBatches(limit = 50): readonly StoredBatchRecord[] {
      const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;
      const rows = db
        .prepare(
          `SELECT status, summary_digest, payload_json FROM ao_recall_batch ORDER BY created_at DESC, rowid DESC LIMIT ?`,
        )
        .all(safeLimit) as Array<{
        status: RecallWorkOrderStatus;
        summary_digest: string;
        payload_json: string;
      }>;
      return rows.map((row) => {
        const parsed = JSON.parse(row.payload_json) as StoredBatchRecord;
        return {
          ...parsed,
          status: row.status,
          summary_digest: row.summary_digest,
        };
      });
    },

    updateBatchStatus(batchId, status, payload): void {
      if (payload !== undefined) {
        db.prepare(
          `UPDATE ao_recall_batch SET status = ?, summary_digest = ?, payload_json = ? WHERE batch_id = ?`,
        ).run(status, payload.summary_digest, JSON.stringify({ ...payload, status }), batchId);
      } else {
        const existing = this.getBatch(batchId);
        if (existing === null) {
          throw new RecallKernelError('RECALL_INPUT_INVALID', `未找到批次 ${batchId}`);
        }
        const updatedWorkOrders = existing.work_orders.map((wo) => ({ ...wo, status }));
        const nextPayload: StoredBatchRecord = {
          ...existing,
          status,
          work_orders: updatedWorkOrders,
        };
        db.prepare(
          `UPDATE ao_recall_batch SET status = ?, payload_json = ? WHERE batch_id = ?`,
        ).run(status, JSON.stringify(nextPayload), batchId);
      }
    },

    unsafeTamperBatchSummaryForTest(batchId, summaryDigest): void {
      db.prepare(`UPDATE ao_recall_batch SET summary_digest = ? WHERE batch_id = ?`).run(
        summaryDigest,
        batchId,
      );
    },

    saveApproval(approval): RecallApprovalRecord {
      const full: RecallApprovalRecord = {
        approval_id: `APR-${recallUuid()}`,
        ...approval,
      };
      db.prepare(
        `INSERT INTO ao_recall_approval
         (approval_id, approval_ticket, batch_id, status, approver_id, summary_digest, reject_note, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        full.approval_id,
        full.approval_ticket,
        full.batch_id,
        full.status,
        full.approver_id,
        full.summary_digest,
        full.reject_note,
        full.decided_at,
      );
      return full;
    },

    getLatestApproval(batchId): RecallApprovalRecord | null {
      const row = db
        .prepare(`SELECT * FROM ao_recall_approval WHERE batch_id = ? ORDER BY rowid DESC LIMIT 1`)
        .get(batchId) as RecallApprovalRecord | undefined;
      return row ?? null;
    },

    saveReview(review, reviewedAt): void {
      const existing = db
        .prepare(`SELECT locked FROM ao_recall_review WHERE batch_id = ?`)
        .get(review.batch_id) as { locked: number } | undefined;
      if (existing !== undefined && existing.locked === 1) {
        throw new RecallKernelError(
          'RECALL_REVIEW_LOCKED',
          `批次 ${review.batch_id} 的次月复盘结果已锁定，迟到数据不得覆盖原结论`,
          { diagnostics: { batch_id: review.batch_id } },
        );
      }
      db.prepare(
        `INSERT INTO ao_recall_review (batch_id, locked, payload_json, reviewed_at)
         VALUES (?, 1, ?, ?)`,
      ).run(review.batch_id, JSON.stringify(review), reviewedAt);
    },

    getReview(batchId): ReviewBatchData | null {
      const row = db
        .prepare(`SELECT payload_json FROM ao_recall_review WHERE batch_id = ?`)
        .get(batchId) as { payload_json: string } | undefined;
      if (row === undefined) return null;
      return JSON.parse(row.payload_json) as ReviewBatchData;
    },

    close(): void {
      db.close();
    },
  };
}
