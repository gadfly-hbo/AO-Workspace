import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RecallKernelError,
  exportRecallBatch,
  issueRecallBatch,
  openRecallStore,
  previewRecallBatch,
  recordHumanBatchDecision,
  reviewRecallBatch,
} from './index.js';
import type { RecallMemberRecord, RecallSnapshotMeta, RecallStore } from './index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const TEST_HMAC_KEY = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8'); // 32 bytes

const FIXED_SNAPSHOT: RecallSnapshotMeta = {
  snapshot_id: 'SNAP-202612-001',
  published: true,
  quality_passed: true,
  coverage_min_month: '2024-01',
  coverage_max_month: '2026-12',
  dda_contract_version: '1.1.0',
  declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
};

const FIXED_TRACEABILITY = {
  dda_contract_version: '1.1.0',
  dda_snapshot_id: 'SNAP-202612-001',
  doa_contract_version: '0.2.0-draft',
  external_model_version: null,
};

function makeSyntheticMembers(count: number): RecallMemberRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    member_key: `mk_${String(idx + 1).padStart(64, '0')}`,
    active_months: ['2026-03'],
    latest_store_code: '1ZHRAS0141',
    first_order_date: '2026-03-01',
    reachable: true,
  }));
}

describe('召回协议硬锁（I2 / I3 / I4 / I5）与 DDA recall-restore-request/1 HMAC 互验', () => {
  it('I2：缺失、伪造、过期或参数篡改的 gate_token 均拒绝 issue，且 preview 不泄露 member_key', () => {
    const dbPath = join(makeTempDir('ao-recall-hl-'), 'runtime.db');
    const store = openRecallStore(dbPath);
    try {
      const members = makeSyntheticMembers(10);
      let currentMs = Date.parse('2026-12-15T10:00:00Z');
      const now = (): Date => new Date(currentMs);

      const preview = previewRecallBatch(
        {
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-hardlock-1',
          segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      expect(preview.ok).toBe(true);
      if (!preview.ok) throw new Error('expected ok');
      // I5：preview 输出不含任何 member_key
      expect(JSON.stringify(preview)).not.toContain('mk_');

      for (const changed of [{ dda_contract_version: '1.2.2' }, { doa_contract_version: '0.3.0-draft' }]) {
        expect(() => issueRecallBatch({
          run_id: preview.data.run_id, gate_token: preview.data.gate_token,
          snapshot: { ...FIXED_SNAPSHOT, dda_contract_version: changed.dda_contract_version ?? '1.1.0' },
          stat_month: '2026-12', seed: 'seed-hardlock-1',
          segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }], members,
        }, { store, traceability: { ...FIXED_TRACEABILITY, ...changed }, now }))
          .toThrow(expect.objectContaining({ code: 'GATE_TOKEN_INVALID' }));
      }

      // 1) 伪造凭证
      expect(() =>
        issueRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: 'forged-token',
            snapshot: FIXED_SNAPSHOT,
            stat_month: '2026-12',
            seed: 'seed-hardlock-1',
            segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
            members,
          },
          { store, traceability: FIXED_TRACEABILITY, now },
        ),
      ).toThrowError(RecallKernelError);

      // 2) 篡改参数（更换 stat_month 或 segments）
      try {
        issueRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            snapshot: FIXED_SNAPSHOT,
            stat_month: '2026-11',
            seed: 'seed-hardlock-1',
            segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
            members,
          },
          { store, traceability: FIXED_TRACEABILITY, now },
        );
        throw new Error('期望参数篡改被拒');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('GATE_TOKEN_INVALID');
      }

      // 3) 过期凭证（TTL 超时）
      currentMs += 60 * 60 * 1000;
      try {
        issueRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            snapshot: FIXED_SNAPSHOT,
            stat_month: '2026-12',
            seed: 'seed-hardlock-1',
            segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
            members,
          },
          { store, traceability: FIXED_TRACEABILITY, now },
        );
        throw new Error('期望过期凭证被拒');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('GATE_TOKEN_INVALID');
      }

      // 4) P1-1：在其余参数不变时篡改 members（如新增或修改会员），必须拒绝复用 preview 凭证
      currentMs = Date.parse('2026-12-15T10:05:00Z');
      const tamperedMembers = members.slice(0, 8);
      try {
        issueRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            snapshot: FIXED_SNAPSHOT,
            stat_month: '2026-12',
            seed: 'seed-hardlock-1',
            segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
            members: tamperedMembers,
          },
          { store, traceability: FIXED_TRACEABILITY, now },
        );
        throw new Error('期望篡改 members 被 GATE_TOKEN_INVALID 拒绝');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('GATE_TOKEN_INVALID');
      }
    } finally {
      store.close();
    }
  });

  it('I3 & I4 & DDA HMAC：未审批禁导出、改摘要禁导出、禁改小对照组，签核后导出经 Python 逐字节验签一致', () => {
    const dbDir = makeTempDir('ao-recall-db-');
    const exportDir = makeTempDir('ao-recall-export-');
    const store = openRecallStore(join(dbDir, 'runtime.db'));
    try {
      const members = makeSyntheticMembers(10);
      const now = (): Date => new Date('2026-12-15T10:00:00+08:00');

      // I4：试图调小对照组比例或取消对照组
      for (const badRatio of [0.1, 0]) {
        try {
          previewRecallBatch(
            {
              snapshot: FIXED_SNAPSHOT,
              stat_month: '2026-12',
              seed: 'seed-holdout',
              holdout_ratio: badRatio,
              segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
              members,
            },
            { store, traceability: FIXED_TRACEABILITY, now },
          );
          throw new Error('期望拒绝调小对照组');
        } catch (error) {
          expect((error as RecallKernelError).code).toBe('HOLDOUT_CONTACT_FORBIDDEN');
        }
      }

      const preview = previewRecallBatch(
        {
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-export-1',
          segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      expect(preview.ok).toBe(true);
      if (!preview.ok) throw new Error('expected ok');

      const issued = issueRecallBatch(
        {
          run_id: preview.data.run_id,
          gate_token: preview.data.gate_token,
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-export-1',
          segments: [{ store_code: '1ZHRAS0141', bucket: 'B2', activity_tier: 'all' }],
          members,
          upstream_ref: { taskCode: 'T-000012', handoffSequence: 1, briefVersion: 2 },
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      expect(issued.ok).toBe(true);
      if (!issued.ok) throw new Error('expected ok');
      expect(issued.data.work_orders[0]!.code).toMatch(/^RC-\d{4}-\d{5}$/);
      expect(issued.data.work_orders[0]!.status).toBe('draft');
      expect(issued.data.approval_ticket).toBeTruthy();

      // I3：未签核前请求导出 -> RECALL_APPROVAL_REQUIRED
      try {
        exportRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            batch_id: issued.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1',
            skill_version: 'ao-member-recall@0.1.0',
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望未审批前禁止导出');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('RECALL_APPROVAL_REQUIRED');
      }

      // 预览指纹不变时，改动签发时可回读的身份也不能获得批准。
      const original = store.getBatch(issued.data.batch_id)!;
      for (const delta of [
        { doa_contract_version: '0.3.0-draft' }, { doa_contract_version: '' },
        { dda_snapshot_id: 'SNAP-202611-001' },
      ]) {
        const changed = { ...original, snapshot_id: delta.dda_snapshot_id ?? original.snapshot_id,
          traceability: { ...original.traceability, ...delta } };
        const changedStore = { ...store, getBatchByTicket: () => changed };
        expect(() => recordHumanBatchDecision({
          approval_ticket: original.approval_ticket, decision: 'approved', approver_id: 'test',
          expected_summary_digest: original.summary_digest,
        }, { store: changedStore, now })).toThrow(expect.objectContaining({ code: 'APPROVAL_FINGERPRINT_MISMATCH' }));
        expect(store.getLatestApproval(original.batch_id)).toBeNull();
      }

      // 经独立人工签核入口批准
      const approval = recordHumanBatchDecision(
        {
          approval_ticket: issued.data.approval_ticket,
          decision: 'approved',
          approver_id: 'huangbo',
          expected_summary_digest: issued.data.summary_digest,
        },
        { store, now },
      );
      expect(approval.status).toBe('approved');

      // I3：若审批后传入篡改后的摘要或库内摘要不一致 -> APPROVAL_FINGERPRINT_MISMATCH
      store.unsafeTamperBatchSummaryForTest(issued.data.batch_id, 'tampered-digest');
      try {
        exportRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            batch_id: issued.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2',
            skill_version: 'ao-member-recall@0.1.0',
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望摘要篡改触发 APPROVAL_FINGERPRINT_MISMATCH');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('APPROVAL_FINGERPRINT_MISMATCH');
      }

      // 恢复正确摘要后正常导出
      store.unsafeTamperBatchSummaryForTest(issued.data.batch_id, issued.data.summary_digest);
      const exported = exportRecallBatch(
        {
          run_id: preview.data.run_id,
          gate_token: preview.data.gate_token,
          batch_id: issued.data.batch_id,
          dka_entry_versions: '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1',
          skill_version: 'ao-member-recall@0.1.0',
        },
        { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
      );
      expect(exported.ok).toBe(true);
      if (!exported.ok) throw new Error('expected ok');
      expect(exported.data.export_files).toHaveLength(1);
      const requestFile = exported.data.export_files[0]!;
      expect(requestFile.path.startsWith(exportDir)).toBe(true);
      const batchRow = store.getBatch(issued.data.batch_id)!;
      expect(batchRow.upstream_ref).toEqual({ taskCode: 'T-000012', handoffSequence: 1, briefVersion: 2 });

      // 重复使用已消耗的 gate_token 导出 -> GATE_TOKEN_INVALID
      try {
        exportRecallBatch(
          {
            run_id: preview.data.run_id,
            gate_token: preview.data.gate_token,
            batch_id: issued.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2',
            skill_version: 'ao-member-recall@0.1.0',
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望已消费凭证不能重复导出');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('GATE_TOKEN_INVALID');
      }

      // 核对导出 JSON 符合 DDA recall-restore-request/1 并与 Python HMAC-SHA256 口径逐字节一致
      const rawJson = readFileSync(requestFile.path, 'utf8');
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      expect(parsed.schema_version).toBe('recall-restore-request/1');
      expect(parsed.member_keys).toHaveLength(8);
      // 确认对照组不包含在导出名单内
      const batchDetails = store.getBatch(issued.data.batch_id)!;
      const controlSet = new Set(batchDetails.control_member_keys);
      for (const mk of parsed.member_keys as string[]) {
        expect(controlSet.has(mk)).toBe(false);
      }

      const pyCheck = execFileSync(
        'python3',
        [
          '-c',
          `import hmac, hashlib, json, sys
obj = json.loads(open(sys.argv[1], 'r', encoding='utf-8').read())
sig = obj.pop('signature')
msg = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
expected = hmac.new(sys.argv[2].encode('utf-8'), msg, hashlib.sha256).hexdigest()
assert sig['alg'] == 'HMAC-SHA256'
assert sig['key_id'] == 'recall-hmac-v1'
assert hmac.compare_digest(sig['hex'], expected), f"{sig['hex']} != {expected}"
print('HMAC_OK')`,
          requestFile.path,
          '0123456789abcdef0123456789abcdef',
        ],
        { encoding: 'utf8' },
      );
      expect(pyCheck.trim()).toBe('HMAC_OK');
    } finally {
      store.close();
    }
  });

  it('驳回工单禁导出、注入对照组禁导出、n<5 不设对照，且中文门店名在无 upstream_ref 下 HMAC 与 Python 一致', () => {
    const dbDir = makeTempDir('ao-recall-db2-');
    const exportDir = makeTempDir('ao-recall-export2-');
    const store = openRecallStore(join(dbDir, 'runtime.db'));
    try {
      const now = (): Date => new Date('2026-12-15T11:00:00+08:00');
      const smallMembers: RecallMemberRecord[] = Array.from({ length: 4 }, (_, idx) => ({
        member_key: `mk_${'b'.repeat(63)}${String(idx)}`,
        active_months: ['2026-03'],
        latest_store_code: '上海旗舰店',
        first_order_date: '2026-03-01',
        reachable: true,
      }));
      const largeMembers: RecallMemberRecord[] = Array.from({ length: 6 }, (_, idx) => ({
        member_key: `mk_${'c'.repeat(63)}${String(idx)}`,
        active_months: ['2026-03'],
        latest_store_code: '杭州西湖店',
        first_order_date: '2026-03-01',
        reachable: true,
      }));
      const members = [...smallMembers, ...largeMembers];

      // 用例 A：人工驳回后禁止导出
      const pRej = previewRecallBatch(
        {
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-rej',
          segments: [{ store_code: '杭州西湖店', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      if (!pRej.ok) throw new Error('expected ok');
      const iRej = issueRecallBatch(
        {
          run_id: pRej.data.run_id,
          gate_token: pRej.data.gate_token,
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-rej',
          segments: [{ store_code: '杭州西湖店', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      if (!iRej.ok) throw new Error('expected ok');
      expect(iRej.data.upstream_ref).toBeNull();
      recordHumanBatchDecision(
        {
          approval_ticket: iRej.data.approval_ticket,
          decision: 'rejected',
          approver_id: 'huangbo',
          expected_summary_digest: iRej.data.summary_digest,
          reject_note: '门店备货不足',
        },
        { store, now },
      );
      try {
        exportRecallBatch(
          {
            run_id: pRej.data.run_id,
            gate_token: pRej.data.gate_token,
            batch_id: iRej.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2',
            skill_version: 'ao-member-recall@0.1.0',
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望驳回工单不能导出');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('RECALL_BATCH_REJECTED');
      }

      // 用例 B：n<5 不设对照（上海旗舰店），杭州西湖店设 1 人对照，注入对照组成员被拦截，正常导出含中文门店名过 Python 验签
      const pMix = previewRecallBatch(
        {
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-mix',
          segments: [
            { store_code: '上海旗舰店', bucket: 'B2', activity_tier: 'all' },
            { store_code: '杭州西湖店', bucket: 'B2', activity_tier: 'all' },
          ],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      if (!pMix.ok) throw new Error('expected ok');
      expect(pMix.data.strata).toEqual([
        { store_code: '上海旗舰店', bucket: 'B2', eligible_count: 4, treatment_count: 4, control_count: 0, no_lift: true },
        { store_code: '杭州西湖店', bucket: 'B2', eligible_count: 6, treatment_count: 4, control_count: 2, no_lift: false },
      ]);
      const iMix = issueRecallBatch(
        {
          run_id: pMix.data.run_id,
          gate_token: pMix.data.gate_token,
          snapshot: FIXED_SNAPSHOT,
          stat_month: '2026-12',
          seed: 'seed-mix',
          segments: [
            { store_code: '上海旗舰店', bucket: 'B2', activity_tier: 'all' },
            { store_code: '杭州西湖店', bucket: 'B2', activity_tier: 'all' },
          ],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY, now },
      );
      if (!iMix.ok) throw new Error('expected ok');
      recordHumanBatchDecision(
        {
          approval_ticket: iMix.data.approval_ticket,
          decision: 'approved',
          approver_id: 'huangbo',
          expected_summary_digest: iMix.data.summary_digest,
        },
        { store, now },
      );

      const stored = store.getBatch(iMix.data.batch_id)!;
      expect(stored.control_member_keys).toHaveLength(2);

      // P1-2：若库内 payload_json.treatment_by_store 被篡改（替换为对照组成员），导出必须被 APPROVAL_FINGERPRINT_MISMATCH 拦截
      const rawDb = new DatabaseSync(store.dbPath);
      const origPayload = (
        rawDb
          .prepare('SELECT payload_json FROM ao_recall_batch WHERE batch_id = ?')
          .get(iMix.data.batch_id) as { payload_json: string }
      ).payload_json;
      const tamperedObj = JSON.parse(origPayload) as {
        treatment_by_store: Record<string, string[]>;
        control_member_keys: string[];
      };
      const origStoreKeys = [...tamperedObj.treatment_by_store['杭州西湖店']!];
      tamperedObj.treatment_by_store['杭州西湖店'] = [
        ...origStoreKeys.slice(0, -1),
        tamperedObj.control_member_keys[0]!,
      ];
      rawDb
        .prepare('UPDATE ao_recall_batch SET payload_json = ? WHERE batch_id = ?')
        .run(JSON.stringify(tamperedObj), iMix.data.batch_id);
      try {
        exportRecallBatch(
          {
            run_id: pMix.data.run_id,
            gate_token: pMix.data.gate_token,
            batch_id: iMix.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2',
            skill_version: 'ao-member-recall@0.1.0',
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望 treatment_by_store 篡改被 APPROVAL_FINGERPRINT_MISMATCH 拒绝');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('APPROVAL_FINGERPRINT_MISMATCH');
      } finally {
        rawDb
          .prepare('UPDATE ao_recall_batch SET payload_json = ? WHERE batch_id = ?')
          .run(origPayload, iMix.data.batch_id);
        rawDb.close();
      }
      try {
        exportRecallBatch(
          {
            run_id: pMix.data.run_id,
            gate_token: pMix.data.gate_token,
            batch_id: iMix.data.batch_id,
            dka_entry_versions: '12-01-04+v0.2',
            skill_version: 'ao-member-recall@0.1.0',
            inject_member_keys_for_guard_check: stored.control_member_keys,
          },
          { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
        );
        throw new Error('期望注入对照组成员触发 HOLDOUT_CONTACT_FORBIDDEN');
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('HOLDOUT_CONTACT_FORBIDDEN');
      }

      const expMix = exportRecallBatch(
        {
          run_id: pMix.data.run_id,
          gate_token: pMix.data.gate_token,
          batch_id: iMix.data.batch_id,
          dka_entry_versions: '12-01-04+v0.2',
          skill_version: 'ao-member-recall@0.1.0',
        },
        { store, traceability: FIXED_TRACEABILITY, exportDir, hmacKey: TEST_HMAC_KEY, now },
      );
      if (!expMix.ok) throw new Error('expected ok');
      expect(expMix.data.export_files).toHaveLength(2);
      for (const f of expMix.data.export_files) {
        const pyCheck = execFileSync(
          'python3',
          [
            '-c',
            `import hmac, hashlib, json, sys
obj = json.loads(open(sys.argv[1], 'r', encoding='utf-8').read())
sig = obj.pop('signature')
msg = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
expected = hmac.new(sys.argv[2].encode('utf-8'), msg, hashlib.sha256).hexdigest()
assert hmac.compare_digest(sig['hex'], expected)
print('HMAC_OK')`,
            f.path,
            '0123456789abcdef0123456789abcdef',
          ],
          { encoding: 'utf8' },
        );
        expect(pyCheck.trim()).toBe('HMAC_OK');
      }
    } finally {
      store.close();
    }
  });

  it('Issue #54：分段对照组人数使用 ceil 取整并含浮点误差与非空实验组守卫', () => {
    const dbPath = join(makeTempDir('ao-ceil-'), 'ceil-holdout.sqlite');
    const store = openRecallStore(dbPath);
    const now = () => new Date('2026-12-10T12:00:00.000Z');
    const makeMembers = (count: number, storeCode: string): RecallMemberRecord[] =>
      Array.from({ length: count }, (_, idx) => ({
        member_key: `mk_${String(idx + 1).padStart(64, '0')}`,
        active_months: ['2026-04'],
        first_order_date: '2026-04-01',
        latest_store_code: storeCode,
        reachable: true,
      }));
    try {
      const cases = [
        { eligible: 5, ratio: 0.2, expControl: 1, expTreatment: 4 },
        { eligible: 6, ratio: 0.2, expControl: 2, expTreatment: 4 },
        { eligible: 25, ratio: 0.28, expControl: 7, expTreatment: 18 }, // 25 * 0.28 IEEE-754 = 7.000000000000001
        { eligible: 5, ratio: 0.9, expControl: 4, expTreatment: 1 }, // Math.min(n - 1, ...) 保实验组非空
      ];
      for (const [idx, c] of cases.entries()) {
        const sc = `CEIL-STORE-${String(idx)}`;
        const p = previewRecallBatch(
          {
            snapshot: FIXED_SNAPSHOT,
            stat_month: '2026-12',
            seed: `seed-ceil-${String(idx)}`,
            holdout_ratio: c.ratio,
            segments: [{ store_code: sc, bucket: 'B2', activity_tier: 'all' }],
            members: makeMembers(c.eligible, sc),
          },
          { store, traceability: FIXED_TRACEABILITY, now },
        );
        if (!p.ok) throw new Error('expected ok');
        expect(p.data.strata[0]).toEqual({
          store_code: sc,
          bucket: 'B2',
          eligible_count: c.eligible,
          treatment_count: c.expTreatment,
          control_count: c.expControl,
          no_lift: false,
        });
        if (Math.ceil(c.eligible * c.ratio - 1e-12) <= c.eligible - 1) {
          expect(p.data.strata[0]!.control_count / p.data.strata[0]!.eligible_count).toBeGreaterThanOrEqual(
            c.ratio - 1e-12,
          );
        }
      }
    } finally {
      store.close();
    }
  });

  it('reviewRecallBatch 在内核层拒绝 002/003 批次的复盘写入', () => {
    const dbDir = makeTempDir('ao-hl-review-002-');
    const store = openRecallStore(join(dbDir, 'runtime.db'));
    try {
      for (const snapshotId of ['SNAP-202611-002', 'SNAP-202611-003']) {
        expect(() => reviewRecallBatch({
          batch_id: 'synthetic-review-002',
          issue_snapshot_id: snapshotId,
          review_snapshot: { ...FIXED_SNAPSHOT, snapshot_id: snapshotId },
          stat_month: '2026-11',
          strata_outcomes: [],
        }, { store, traceability: { ...FIXED_TRACEABILITY, dda_snapshot_id: snapshotId }, now: () => new Date('2026-12-15T10:00:00Z') }))
          .toThrow(expect.objectContaining({ code: 'APPROVAL_FINGERPRINT_MISMATCH' }));
      }
    } finally {
      store.close();
    }
  });

  it('002/003 真实形态草稿的批准与驳回均被内核拒绝且零写入副作用', () => {
    for (const snapshotId of ['SNAP-202611-002', 'SNAP-202611-003']) {
      const dbDir = makeTempDir('ao-hl-002-');
      const store = openRecallStore(join(dbDir, 'runtime.db'));
      try {
        const snapshot: RecallSnapshotMeta = { ...FIXED_SNAPSHOT, snapshot_id: snapshotId };
        const traceability = { ...FIXED_TRACEABILITY, dda_snapshot_id: snapshotId };
        const members = makeSyntheticMembers(10);
        const now = (): Date => new Date('2026-12-15T10:00:00Z');
        const segments = [{ store_code: '1ZHRAS0141', bucket: 'B2' as const, activity_tier: 'all' as const }];
        const preview = previewRecallBatch({
          snapshot, stat_month: '2026-12', seed: `seed-${snapshotId}`, segments, members,
        }, { store, traceability, now });
        expect(preview.ok).toBe(true);
        if (!preview.ok) continue;
        const issued = issueRecallBatch({
          run_id: preview.data.run_id, gate_token: preview.data.gate_token, snapshot,
          stat_month: '2026-12', seed: `seed-${snapshotId}`, segments, members,
        }, { store, traceability, now });
        expect(issued.ok).toBe(true);
        if (!issued.ok) continue;
        const batch = store.getBatch(issued.data.batch_id);
        expect(batch).not.toBeNull();
        for (const decision of ['approved', 'rejected'] as const) {
          const writes: string[] = [];
          const fakeStore = {
            getBatchByTicket: () => batch,
            saveApproval: () => {
              writes.push('saveApproval');
              throw new Error('不得对 002/003 草稿写入审批');
            },
            updateBatchStatus: () => {
              writes.push('updateBatchStatus');
            },
          } as unknown as RecallStore;
          expect(() => recordHumanBatchDecision({
            approval_ticket: batch!.approval_ticket,
            approver_id: 'test',
            expected_summary_digest: batch!.summary_digest,
            decision,
            ...(decision === 'rejected' ? { reject_note: 'synthetic test only' } : {}),
          }, { store: fakeStore })).toThrow(expect.objectContaining({ code: 'APPROVAL_FINGERPRINT_MISMATCH' }));
          expect(writes).toEqual([]);
        }
        expect(store.getBatch(issued.data.batch_id)?.status).toBe('draft');
        expect(store.getLatestApproval(issued.data.batch_id)).toBeNull();
      } finally {
        store.close();
      }
    }
  });

});
