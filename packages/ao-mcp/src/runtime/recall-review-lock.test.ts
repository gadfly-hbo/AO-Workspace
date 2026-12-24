import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  canonicalJson,
  issueRecallBatch,
  openRecallStore,
  previewRecallBatch,
  recordHumanBatchDecision,
  sha256Hex,
} from '@ao/core';
import type { RecallMemberRecord, RecallSnapshotMeta, SyntheticRecallBinding } from '@ao/core';
import { MONTHLY_UNSUPPORTED } from '../upstream/contract.js';
import {
  exportRecallDeliveryPack,
  exportReviewDeliveryPackForInitialCommitDetailed,
} from './recall-delivery.js';
import { createRecallRuntimeTools } from './recall-tools.js';

vi.mock('../upstream/synthetic-evidence.js', () => ({
  isSyntheticProfileEvidenceValid: () => true,
  hasSyntheticSourceFiles: () => true,
}));

const SNAP = 'SNAP-202611-002';
const NOW = () => new Date('2026-12-22T00:00:00.000Z');

function makeSyntheticBatch() {
  const root = mkdtempSync(join(tmpdir(), 'ao-review-lock-test-'));
  const store = openRecallStore(join(root, 'runtime.sqlite'));
  const binding: SyntheticRecallBinding = {
    synthetic_only: true,
    synthetic_run_id: 'SYN-UNIT-REVIEW-LOCK',
    fixture_manifest_sha256: 'a'.repeat(64),
    snapshot_id: SNAP,
    snapshot_contract_version: '1.2.2',
    snapshot_contract_sha256: 'b'.repeat(64),
    consumption_contract_version: '1.3.1',
    consumption_contract_sha256: 'c'.repeat(64),
    processing_version: 'member-monthly-snapshot-v2',
    dka_tag: 'member-recall-2026.12.14',
    dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
    dka_anchors: ['12-01-04', '12-01-05', '12-01-06', '14-03'].map((entry_id) => ({
      entry_id, version: 'v0.2', role: 'domain', sha256: 'd'.repeat(64),
    })),
    doa_base_version: '0.2.0-draft',
    doa_monthly_version: '0.3.0-draft',
    doa_extension_sha256: 'e'.repeat(64),
    build_digest: 'f'.repeat(64),
    exclusion_policy_sha256: '1'.repeat(64),
    decisions_digest: sha256Hex(canonicalJson([])),
    allowed_actions: [
      'read', 'anomaly_list', 'batch_preview', 'batch_issue', 'batch_export',
      'decision_approve', 'decision_reject', 'review_run', 'review_get', 'review_delivery_pack',
    ],
    expires_at: '2099-12-14T00:00:00.000Z',
    revocation_state: 'active',
  };
  const snapshot: RecallSnapshotMeta = {
    snapshot_id: SNAP,
    published: true,
    quality_passed: true,
    coverage_min_month: '2024-01',
    coverage_max_month: '2026-11',
    dda_contract_version: '1.3.1',
    declared_gaps: [...MONTHLY_UNSUPPORTED],
    synthetic_test_binding: binding,
  };
  const traceability = {
    dda_snapshot_id: SNAP,
    dda_contract_version: '1.3.1',
    doa_contract_version: '0.3.0-draft',
    ao_rule_version: '1.0.0',
    external_model_version: 'N/A',
    synthetic_test_binding: binding,
  };
  const members: readonly RecallMemberRecord[] = Array.from({ length: 10 }, (_, i) => ({
    member_key: `mk_${String(i).padStart(64, '0')}`,
    active_months: ['2025-01', '2026-01'],
    first_order_date: '2025-01-05',
    latest_store_code: 'SHOP-SYN-LOCK-01',
    reachable: true,
  }));
  const segments = [{ store_code: 'SHOP-SYN-LOCK-01', bucket: 'B2' as const, activity_tier: 'all' as const }];
  const pv = previewRecallBatch(
    { snapshot, stat_month: '2026-10', seed: 'review-lock-unit', holdout_ratio: 0.2, segments, members },
    { traceability, store, now: NOW },
  );
  if (!pv.ok) throw new Error('preview failed');
  const iss = issueRecallBatch(
    {
      run_id: pv.data.run_id,
      gate_token: pv.data.gate_token,
      snapshot,
      stat_month: '2026-10',
      seed: 'review-lock-unit',
      holdout_ratio: 0.2,
      segments,
      members,
    },
    { traceability, store, now: NOW },
  );
  if (!iss.ok) throw new Error('issue failed');
  const batch = store.getBatch(iss.data.batch_id);
  if (!batch) throw new Error('batch missing');
  recordHumanBatchDecision(
    {
      approval_ticket: iss.data.approval_ticket,
      approver_id: 'synthetic-unit',
      expected_summary_digest: iss.data.summary_digest,
      decision: 'approved',
    },
    { store, now: NOW },
  );
  const monthly = {
    receipt: {
      status: 'daily_read_only_candidate',
      daily_use: false,
      business_writes: false,
      activated: false,
      real_data_access: false,
      qualification_version: 'synthetic-unit',
      qualification_sha256: '3'.repeat(64),
      package_id: SNAP,
      snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: binding.snapshot_contract_sha256,
      processing_version: 'member-monthly-snapshot-v2',
      manifest_sha256: binding.fixture_manifest_sha256,
      dda_contract_version: '1.3.1',
      schema_migration: '011',
      contract_sha256: binding.consumption_contract_sha256,
      declared_gaps: [...MONTHLY_UNSUPPORTED],
      monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
      doa_contract_version: '0.3.0-draft',
      base_contract_version: '0.2.0-draft',
      extension_sha256: binding.doa_extension_sha256,
      shape_sha256: '4'.repeat(64),
      dka_tag: binding.dka_tag,
      dka_commit: binding.dka_commit,
      candidate_use: 'synthetic_test_only',
      effective_tools: ['ao_recall_issue_batch', 'ao_recall_review_batch'],
      proposed_read_only: ['dda_get_member_snapshot_meta'],
      valid_from: '2026-12-20',
      expires_exclusive: '2099-12-14',
    },
    snapshot: {
      snapshot_id: SNAP, contract_version: '1.2.2', processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01', coverage_max_month: '2026-11',
      manifest_sha256: binding.fixture_manifest_sha256,
    },
    metricIds: ['member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count'],
    identityGap: { id: 'unit', sha256: '5'.repeat(64), triples: [] },
    allowedTools: ['ao_recall_issue_batch', 'ao_recall_review_batch'],
    proposedTools: ['dda_get_member_snapshot_meta'],
    analysisBasis: {
      scope: 'synthetic_test_only', disclosure: 'unit synthetic',
      inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false, existing_global_exclusions_remain_effective: true,
      allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 10 },
    syntheticTest: binding,
  } as never;
  return { root, store, batch, snapshot, monthly, binding };
}

describe('G03-WB-01 / 002 复盘锁定公开交付守卫', () => {
  it('公开直调 002 无锁复盘交付被拒且零文件、库状态不变；内部函数不从公开入口导出', async () => {
    const { root, store, batch, snapshot, monthly } = makeSyntheticBatch();
    try {
      const deliveryDir = join(root, 'delivery');
      const reviewData = {
        batch_id: batch.batch_id,
        issue_snapshot_id: SNAP,
        review_snapshot_id: SNAP,
        observation_month: '2026-11',
        locked: true as const,
        strata: [],
        dda_contract_version: '1.3.1',
        declared_gaps: [...MONTHLY_UNSUPPORTED],
      };
      const processEnvSwitches: Record<string, string> = {
        AO_RECALL_ALLOW_UNLOCKED_REVIEW: '1',
        AO_RECALL_INITIAL_REVIEW_TRUST: '1',
        AO_RECALL_TRUSTED_INITIAL_REVIEW: 'true',
        AO_RECALL_ALLOW_UNLOCKED: '1',
        AO_RECALL_REVIEW_TRUSTED: '1',
        NODE_ENV: 'test',
      };
      const savedProcessEnv: Record<string, string | undefined> = {};
      for (const [key, value] of Object.entries(processEnvSwitches)) {
        savedProcessEnv[key] = process.env[key];
        process.env[key] = value;
      }
      try {
        expect(() => exportRecallDeliveryPack({
          batch_id: batch.batch_id,
          store,
          env: { AO_RECALL_DELIVERY_DIR: deliveryDir },
          snapshot,
          doaContext: { source: 'synthetic', contractVersion: '0.3.0-draft', snapshot, monthly },
          exportFiles: [],
          reviewData,
        })).toThrowError(/RECALL_REVIEW_LOCKED|尚未落库锁定/);
      } finally {
        for (const [key, value] of Object.entries(savedProcessEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
      expect(existsSync(deliveryDir) ? readdirSync(deliveryDir) : []).toEqual([]);
      expect(store.getReview(batch.batch_id)).toBeNull();
      expect(store.getBatch(batch.batch_id)?.status).toBe('approved');

      const publicApi = await import('../index.js');
      expect(Object.prototype.hasOwnProperty.call(publicApi, 'exportReviewDeliveryPackForInitialCommit')).toBe(false);
      expect(typeof publicApi.exportRecallDeliveryPack).toBe('function');
      expect(publicApi.exportRecallDeliveryPack.length).toBe(1);
      const publicSource = publicApi.exportRecallDeliveryPack.toString();
      expect(publicSource).toMatch(/function exportRecallDeliveryPack\(input\)\s*\{\s*return writeRecallDeliveryPack\(input, false\);\s*\}/);
      expect(publicSource).not.toContain('process.env');
      const deliverySource = readFileSync(new URL('./recall-delivery.ts', import.meta.url), 'utf8');
      expect(deliverySource).not.toContain('process.env');
      const deliveryEnvKeyReads = [...deliverySource.matchAll(/\benv\s*(?:(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)|\[\s*([^\]]+?)\s*\])/g)]
        .map((match) => (match[1] ?? match[2] ?? '').replace(/\s+/g, ' '))
        .sort();
      expect(deliveryEnvKeyReads).toEqual([
        'AO_RECALL_DECISION_BASE_URL_ENV',
        'AO_RECALL_DELIVERY_DIR_ENV',
        'RECALL_EXPORT_DIR_ENV',
      ]);
      const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { exports?: Record<string, unknown> };
      expect(Object.keys(pkg.exports ?? {})).toEqual(['.']);
      expect(pkg.exports?.['.']).toMatchObject({ import: './dist/index.js' });
      const internal = await import('./recall-delivery.js');
      expect(typeof internal.exportReviewDeliveryPackForInitialCommit).toBe('function');
    } finally {
      store.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('首次复盘交付归属：新建返回本次创建路径，复用返回空路径且保留原三件', () => {
    const { root, store, batch, snapshot, monthly } = makeSyntheticBatch();
    try {
      const deliveryDir = join(root, 'delivery');
      const reviewData = {
        batch_id: batch.batch_id,
        issue_snapshot_id: SNAP,
        review_snapshot_id: SNAP,
        observation_month: '2026-11',
        locked: true as const,
        strata: [],
        dda_contract_version: '1.3.1',
        declared_gaps: [...MONTHLY_UNSUPPORTED],
      };
      const input = {
        batch_id: batch.batch_id,
        store,
        env: {
          AO_RECALL_DELIVERY_DIR: deliveryDir,
          AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18911',
        },
        snapshot,
        doaContext: { source: 'synthetic' as const, contractVersion: '0.2.0-draft', snapshot, monthly },
        exportFiles: [],
        reviewData,
      };
      const first = exportReviewDeliveryPackForInitialCommitDetailed(input);
      expect(first.created_paths).toHaveLength(3);
      expect(new Set(first.created_paths)).toEqual(new Set([
        first.pack.report_path, first.pack.report_html_path, first.pack.manifest_path,
      ]));
      for (const path of first.created_paths) expect(existsSync(path)).toBe(true);
      const reused = exportReviewDeliveryPackForInitialCommitDetailed(input);
      expect(reused.created_paths).toEqual([]);
      expect(reused.pack.report_path).toBe(first.pack.report_path);
      expect(reused.pack.report_html_path).toBe(first.pack.report_html_path);
      expect(reused.pack.manifest_path).toBe(first.pack.manifest_path);
      for (const path of first.created_paths) expect(existsSync(path)).toBe(true);
    } finally {
      store.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('首次复盘落库失败只清理本次新建交付文件（不遗留产物）', async () => {
    const { root, store, batch, snapshot, monthly } = makeSyntheticBatch();
    const dbPath = join(root, 'runtime.sqlite');
    const deliveryDir = join(root, 'delivery');
    const triggerDb = new DatabaseSync(dbPath);
    try {
      const adapter = {
        snapshotsDir: root,
        hasSnapshot: () => true,
        resolveLatestSnapshotId: () => SNAP,
        readManifest: () => ({ snapshot, monthly }),
        queryReviewStrataOutcomes: () => batch.strata.map((s) => ({
          store_code: s.store_code, bucket: s.bucket,
          treatment_count: s.treatment_count, control_count: s.control_count,
          treatment_returned: 0, control_returned: 0, historical_p0: 0.1,
        })),
      };
      const tools = createRecallRuntimeTools({
        runtimeContext: { now: NOW } as never,
        getRecallStore: () => store,
        recallAdapter: adapter as never,
        profileLoader: () => monthly,
        env: {
          AO_RECALL_DELIVERY_DIR: deliveryDir,
          AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18911',
        },
      });
      const reviewTool = tools.find((t) => t.name === 'ao_recall_review_batch')!;
      triggerDb.exec("CREATE TRIGGER unit_fail_review BEFORE INSERT ON ao_recall_review BEGIN SELECT RAISE(ABORT, 'unit synthetic failure'); END");
      let captured: Array<[string, Buffer]> = [];
      const originalPrepare = DatabaseSync.prototype.prepare;
      DatabaseSync.prototype.prepare = function (this: InstanceType<typeof DatabaseSync>, sql: string, ...args: unknown[]) {
        if (/INSERT INTO ao_recall_review/i.test(sql) && captured.length === 0 &&
            existsSync(deliveryDir) && readdirSync(deliveryDir).length > 0) {
          captured = readdirSync(deliveryDir).sort().map((name) => [name, readFileSync(join(deliveryDir, name))]);
        }
        return originalPrepare.call(this, sql, ...(args as []));
      } as typeof DatabaseSync.prototype.prepare;
      try {
        const failed = await reviewTool.handler({
          action: 'run', batch_id: batch.batch_id, review_snapshot_id: SNAP, include_delivery_pack: true,
        });
        expect(failed.ok).toBe(false);
        expect(existsSync(deliveryDir) ? readdirSync(deliveryDir) : []).toEqual([]);
        expect(store.getReview(batch.batch_id)).toBeNull();
        expect(captured).toHaveLength(3);
        for (const [name, data] of captured) writeFileSync(join(deliveryDir, name), data, { flag: 'wx' });
        const before = captured.map(([name]) => ({
          name,
          sha: sha256Hex(readFileSync(join(deliveryDir, name))),
          ino: statSync(join(deliveryDir, name)).ino,
          mtimeMs: statSync(join(deliveryDir, name)).mtimeMs,
        }));
        const failedReuse = await reviewTool.handler({
          action: 'run', batch_id: batch.batch_id, review_snapshot_id: SNAP, include_delivery_pack: true,
        });
        expect(failedReuse.ok).toBe(false);
        const after = readdirSync(deliveryDir).sort().map((name) => ({
          name,
          sha: sha256Hex(readFileSync(join(deliveryDir, name))),
          ino: statSync(join(deliveryDir, name)).ino,
          mtimeMs: statSync(join(deliveryDir, name)).mtimeMs,
        }));
        expect(after).toEqual(before);
      } finally {
        DatabaseSync.prototype.prepare = originalPrepare;
      }
    } finally {
      triggerDb.close();
      store.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
