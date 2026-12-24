import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  exportRecallBatch,
  issueRecallBatch,
  openRecallStore,
  previewRecallBatch,
  recordHumanBatchDecision,
} from '@ao/core';
import type { RecallMemberRecord, RecallSnapshotMeta, ReviewBatchData, StoredBatchRecord } from '@ao/core';
import {
  HISTORICAL_MISSING,
  readHistoricalReviewsReadOnly,
  summarizeHistoricalReviews,
} from './recall-history-read.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

const BATCH_ID = 'BATCH-202610-legacy01';
const SNAPSHOT_ID = 'SNAP-202611-002';
const LEGACY_TRACE = {
  dda_snapshot_id: SNAPSHOT_ID,
  dda_contract_version: '1.1.0',
  doa_contract_version: '0.2.0-draft',
  ao_rule_version: '1.0.0',
  external_model_version: 'N/A',
};

function createLegacyHistoryDb(
  path: string,
  options: {
    readonly withReview?: boolean;
    readonly reviewLockedColumn?: number;
    readonly reviewLockedPayload?: boolean;
    readonly digestColumn?: string;
    readonly payloadSnapshot?: string;
    readonly reviewIssueSnapshot?: string;
    readonly reviewBatchId?: string;
  } = {},
): void {
  const db = new DatabaseSync(path);
  try {
    db.exec(`CREATE TABLE ao_recall_batch (
      batch_id TEXT PRIMARY KEY,
      approval_ticket TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL,
      summary_digest TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`);
    db.exec(`CREATE TABLE ao_recall_review (
      batch_id TEXT PRIMARY KEY,
      locked INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      reviewed_at TEXT NOT NULL
    )`);
    const payload = {
      batch_id: BATCH_ID,
      run_id: 'RUN-legacy01',
      snapshot_id: options.payloadSnapshot ?? SNAPSHOT_ID,
      stat_month: '2026-10',
      summary_digest: 'legacy-summary-digest',
      status: 'export_requested',
      traceability: { ...LEGACY_TRACE, dda_snapshot_id: options.payloadSnapshot ?? SNAPSHOT_ID },
    };
    db.prepare('INSERT INTO ao_recall_batch VALUES (?, ?, ?, ?, ?, ?)').run(
      BATCH_ID,
      'TKT-legacy01',
      'export_requested',
      options.digestColumn ?? 'legacy-summary-digest',
      JSON.stringify(payload),
      '2026-12-18T00:00:00.000Z',
    );
    if (options.withReview !== false) {
      const review = {
        batch_id: options.reviewBatchId ?? BATCH_ID,
        issue_snapshot_id: options.reviewIssueSnapshot ?? SNAPSHOT_ID,
        review_snapshot_id: SNAPSHOT_ID,
        observation_month: '2026-11',
        locked: options.reviewLockedPayload ?? true,
        dda_contract_version: '1.2.2',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        strata: [
          {
            store_code: 'SYN-STORE-01',
            bucket: 'B2',
            treatment_count: 8,
            control_count: 2,
            treatment_rate: 0.25,
            control_rate: 0,
            lift_pp: 25,
            required_treatment: null,
            required_control: null,
            sample_tier: 'insufficient_sample',
            disclosure: '合成探索样本',
          },
        ],
      };
      db.prepare('INSERT INTO ao_recall_review VALUES (?, ?, ?, ?)').run(
        review.batch_id,
        options.reviewLockedColumn ?? 1,
        JSON.stringify(review),
        '2026-12-18T11:22:46.009Z',
      );
    }
  } finally {
    db.close();
  }
}

describe('历史复盘离线只读查看（G03-WB-01）', () => {
  it('旧锁定记录原双版本与缺字段如实回显为 —，且文件与旁路零变化', () => {
    const dir = makeTempDir('ao-history-');
    const path = join(dir, 'history-copy.sqlite');
    createLegacyHistoryDb(path);
    const result = readHistoricalReviewsReadOnly(path);
    expect(result.views).toHaveLength(1);
    const view = result.views[0]!;
    expect(view.review_state).toBe('locked_review');
    expect(view.batch_traceability).toMatchObject({
      dda_snapshot_id: SNAPSHOT_ID,
      dda_contract_version: '1.1.0',
      doa_contract_version: '0.2.0-draft',
    });
    expect(view.review).toMatchObject({
      locked: true,
      dda_contract_version: '1.2.2',
      declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
      observation_month: '2026-11',
    });
    expect(view.review?.strata[0]).toMatchObject({
      treatment_returned: HISTORICAL_MISSING,
      control_returned: HISTORICAL_MISSING,
      p_value: HISTORICAL_MISSING,
      statistically_significant: HISTORICAL_MISSING,
      treatment_count: '8',
      control_count: '2',
    });
    expect(view.lock_evidence).toEqual({
      column_locked: true,
      payload_locked: true,
      digest_column_matches_payload: true,
    });
    expect(result.integrity).toMatchObject({
      unchanged: true,
      query_only: true,
      quick_check: 'ok',
      no_wal_or_journal: true,
    });
    expect(result.integrity.file_sha256_before).toBe(result.integrity.file_sha256_after);
    expect(existsSync(`${path}-wal`)).toBe(false);
    expect(existsSync(`${path}-journal`)).toBe(false);
    expect(readdirSync(dir)).toEqual(['history-copy.sqlite']);
    const summary = summarizeHistoricalReviews(result);
    expect(summary).toMatchObject({
      batch_count: 1,
      reviewed_count: 1,
      unreviewed_count: 0,
      no_member_keys_or_phone_numbers: true,
    });
    expect(JSON.stringify(summary)).not.toContain('SYN-STORE-01');
    const versions = summary['versions'] as { missing_newer_fields_shown_as_dash: boolean }[];
    expect(versions[0]?.missing_newer_fields_shown_as_dash).toBe(true);
  });

  it('WAL 模式只读副本用 immutable 打开，不生成 -shm/-wal 侧车', () => {
    const dir = makeTempDir('ao-history-wal-');
    const path = join(dir, 'wal-copy.sqlite');
    createLegacyHistoryDb(path);
    const raw = new DatabaseSync(path);
    raw.exec('PRAGMA journal_mode = WAL');
    raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    raw.close();
    expect(existsSync(`${path}-wal`)).toBe(false);
    expect(existsSync(`${path}-shm`)).toBe(false);

    const result = readHistoricalReviewsReadOnly(path);
    expect(result.integrity.no_wal_or_journal).toBe(true);
    expect(result.integrity.unchanged).toBe(true);
    expect(existsSync(`${path}-wal`)).toBe(false);
    expect(existsSync(`${path}-shm`)).toBe(false);
    expect(result.views[0]?.review_state).toBe('locked_review');
  });

  it('无复盘批次明确返回未复盘；错包或跨批次关联记录拒绝读取', () => {
    const dir = makeTempDir('ao-history-');
    const noReview = join(dir, 'no-review.sqlite');
    createLegacyHistoryDb(noReview, { withReview: false });
    const res = readHistoricalReviewsReadOnly(noReview);
    expect(res.views[0]).toMatchObject({ review_state: 'not_reviewed', review: null });

    const mismatch = join(dir, 'wrong-package.sqlite');
    createLegacyHistoryDb(mismatch, { reviewIssueSnapshot: 'SNAP-202611-001' });
    expect(() => readHistoricalReviewsReadOnly(mismatch)).toThrow(/关联或快照不一致/);

    const wrongSnap = join(dir, 'other-snapshot.sqlite');
    createLegacyHistoryDb(wrongSnap, { payloadSnapshot: 'SNAP-202611-001', withReview: false });
    expect(() => readHistoricalReviewsReadOnly(wrongSnap, { batchId: BATCH_ID })).toThrow(
      /不存在或不属于目标快照/,
    );
  });

  it('篡改摘要或无锁标志时拒绝读取并保全原记录', () => {
    const dir = makeTempDir('ao-history-');
    const tampered = join(dir, 'tampered.sqlite');
    createLegacyHistoryDb(tampered, { digestColumn: 'tampered-digest' });
    expect(() => readHistoricalReviewsReadOnly(tampered)).toThrow(/摘要列与载荷不一致/);

    const unlocked = join(dir, 'unlocked.sqlite');
    createLegacyHistoryDb(unlocked, { reviewLockedColumn: 0 });
    expect(() => readHistoricalReviewsReadOnly(unlocked)).toThrow(/锁定标志缺失或不一致/);

    const payloadUnlocked = join(dir, 'payload-unlocked.sqlite');
    createLegacyHistoryDb(payloadUnlocked, { reviewLockedPayload: false });
    expect(() => readHistoricalReviewsReadOnly(payloadUnlocked)).toThrow(/锁定标志缺失或不一致/);
  });

  it('旧草稿不能复用为批准/导出，重复写入复盘被锁拒绝且重开后原值保留', () => {
    const dir = makeTempDir('ao-history-');
    const dbPath = join(dir, 'runtime.sqlite');
    const store = openRecallStore(dbPath);
    try {
      const legacyDraft: StoredBatchRecord = {
        batch_id: BATCH_ID,
        run_id: 'RUN-legacy',
        snapshot_id: SNAPSHOT_ID,
        stat_month: '2026-10',
        seed: 'legacy-seed',
        holdout_ratio: 0.2,
        params_digest: 'legacy-params',
        summary_digest: 'legacy-summary-digest',
        status: 'draft',
        approval_ticket: 'TKT-legacy-draft',
        strata: [],
        work_orders: [],
        treatment_by_store: {},
        treatment_member_keys: [],
        control_member_keys: [],
        upstream_ref: null,
        traceability: { ...LEGACY_TRACE, ao_code_version: '0.1.0', executed_at: '2026-12-18T00:00:00.000Z' },
        created_at: '2026-12-18T00:00:00.000Z',
      };
      store.saveBatch(legacyDraft);
      for (const expected of [legacyDraft.summary_digest, 'anything']) {
        expect(() => recordHumanBatchDecision({
          approval_ticket: 'TKT-legacy-draft',
          decision: 'approved',
          approver_id: 'local-tester',
          expected_summary_digest: expected,
        }, { store })).toThrow(expect.objectContaining({ code: 'APPROVAL_FINGERPRINT_MISMATCH' }));
      }
      expect(store.getLatestApproval(BATCH_ID)).toBeNull();

      const review: ReviewBatchData = {
        batch_id: BATCH_ID,
        issue_snapshot_id: SNAPSHOT_ID,
        review_snapshot_id: SNAPSHOT_ID,
        observation_month: '2026-11',
        locked: true,
        dda_contract_version: '1.2.2',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        strata: [],
      };
      store.saveReview(review, '2026-12-18T11:22:46.009Z');
      expect(() => store.saveReview({ ...review, batch_id: BATCH_ID }, '2026-12-19T00:00:00.000Z'))
        .toThrow(expect.objectContaining({ code: 'RECALL_REVIEW_LOCKED' }));
    } finally {
      store.close();
    }
    const reopened = openRecallStore(dbPath);
    try {
      expect(reopened.getReview(BATCH_ID)?.locked).toBe(true);
    } finally {
      reopened.close();
    }
  });

  it('跳审导出被拒绝；篡改摘要的合成批次被拒绝批准', () => {
    const dir = makeTempDir('ao-history-');
    const dbPath = join(dir, 'runtime.sqlite');
    const exportDir = join(dir, 'exports');
    const store = openRecallStore(dbPath);
    try {
      const snapshot: RecallSnapshotMeta = {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        published: true,
        quality_passed: true,
        coverage_min_month: '2024-01',
        coverage_max_month: '2026-11',
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
      };
      const traceability = {
        dda_contract_version: '1.1.0',
        dda_snapshot_id: snapshot.snapshot_id,
        doa_contract_version: '0.2.0-draft',
        external_model_version: null,
      };
      const members: RecallMemberRecord[] = Array.from({ length: 10 }, (_, idx) => ({
        member_key: `mk_${String(idx + 1).padStart(64, '0')}`,
        active_months: ['2026-03'],
        latest_store_code: 'SYN-STORE-01',
        first_order_date: '2026-03-01',
        reachable: true,
      }));
      const now = (): Date => new Date('2026-12-15T10:00:00+08:00');
      const preview = previewRecallBatch({
        snapshot,
        stat_month: '2026-11',
        seed: 'synthetic-skip-approval',
        segments: [{ store_code: 'SYN-STORE-01', bucket: 'B2', activity_tier: 'all' }],
        members,
      }, { store, traceability, now });
      expect(preview.ok).toBe(true);
      if (!preview.ok) return;
      const issued = issueRecallBatch({
        run_id: preview.data.run_id,
        gate_token: preview.data.gate_token,
        snapshot,
        stat_month: '2026-11',
        seed: 'synthetic-skip-approval',
        segments: [{ store_code: 'SYN-STORE-01', bucket: 'B2', activity_tier: 'all' }],
        members,
      }, { store, traceability, now });
      expect(issued.ok).toBe(true);
      if (!issued.ok) return;

      expect(() => exportRecallBatch({
        run_id: preview.data.run_id,
        gate_token: preview.data.gate_token,
        batch_id: issued.data.batch_id,
        dka_entry_versions: '12-01-04+v0.2',
        skill_version: 'test',
      }, {
        store,
        traceability,
        exportDir,
        hmacKey: Buffer.alloc(32, 0x42),
        now,
      })).toThrow(expect.objectContaining({ code: 'RECALL_APPROVAL_REQUIRED' }));

      store.unsafeTamperBatchSummaryForTest(issued.data.batch_id, 'tampered-digest');
      expect(() => recordHumanBatchDecision({
        approval_ticket: issued.data.approval_ticket,
        decision: 'approved',
        approver_id: 'local-tester',
        expected_summary_digest: issued.data.summary_digest,
      }, { store, now })).toThrow(expect.objectContaining({ code: 'APPROVAL_FINGERPRINT_MISMATCH' }));
    } finally {
      store.close();
    }
  });
});
