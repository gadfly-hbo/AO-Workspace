import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RecallKernelError,
  assertAllowlistedMetrics,
  assertNoPiiPayload,
  assertSnapshotQuality,
  buildDormantPool,
  buildOriginMatrix,
  openRecallStore,
  recordHumanBatchDecision,
  resolveRecallExportDir,
  reviewRecallBatch,
  ruleAnomalyCandidate,
} from './index.js';

import { recallUuid } from './guards.js';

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

describe('召回 8 类 Fail-Closed 门禁与边界校验（guards）', () => {
  it('本机生成编号遇手机号模式重抽，外来同值仍拒绝', () => {
    const collision = 'abcde138-1234-4567-8abc-abcdefabcdef';
    const clean = 'abcdefab-1234-4567-8abc-abcdefabcdef';
    const ids = [collision, clean];
    expect(recallUuid(() => ids.shift()!)).toBe(clean);
    expect(() => assertNoPiiPayload({ run_id: 'RUN-' + collision })).toThrow();
  });

  it('PII_LEAK_BLOCKED：拦截 11 位与带分隔符手机号且不回显原号码，放行纯小数 0.13800138000', () => {
    for (const badPayload of [
      { note: '联系 13800138000' },
      { nested: ['139-1234-5678'] },
      { spaced: '186 8888 9999' },
      '15812345678',
    ]) {
      try {
        assertNoPiiPayload(badPayload);
        throw new Error('期望拦截手机号');
      } catch (error) {
        expect(error).toBeInstanceOf(RecallKernelError);
        const err = error as RecallKernelError;
        expect(err.code).toBe('PII_LEAK_BLOCKED');
        expect(err.message).not.toMatch(/1[3-9]\d{9}/);
        expect(err.message).not.toContain('1234');
        expect(err.message).not.toContain('8888');
      }
    }

    // DOA §6 已知取舍：纯小数不做手机号判定；含十六进制字母的 64 位 SHA256 摘要不误判为手机号
    expect(() =>
      assertNoPiiPayload({
        rate_str: '0.13800138000',
        rate_num: 0.13800138000,
        member_key: 'mk_' + 'a'.repeat(64),
        sha256_with_phone_digits: 'a13800138000' + 'b'.repeat(52),
      }),
    ).not.toThrow();

    // 非合法 SHA256（如含非 hex 字母 z 或长度不足 64）仍必须按手机号拦截
    expect(() => assertNoPiiPayload('13800138000' + 'z'.repeat(53))).toThrow();
    expect(() => assertNoPiiPayload('a13800138000b')).toThrow();
  });

  it('CAPABILITY_GAP_BLOCKED：请求金额、客单价、退款、发券 ROI 时拦截并列出缺口', () => {
    for (const metric of ['gmv', 'unit_price', 'refund_amount', 'coupon_roi', 'transaction_amount']) {
      try {
        assertAllowlistedMetrics([metric], ['transaction_amount', 'refund', 'coupon_redemption']);
        throw new Error(`期望拦截非允许指标 ${metric}`);
      } catch (error) {
        expect(error).toBeInstanceOf(RecallKernelError);
        const err = error as RecallKernelError;
        expect(err.code).toBe('CAPABILITY_GAP_BLOCKED');
        expect(err.diagnostics?.declared_gaps).toEqual([
          'transaction_amount',
          'refund',
          'coupon_redemption',
        ]);
      }
    }

    expect(() =>
      assertAllowlistedMetrics(
        ['member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count'],
        ['transaction_amount', 'refund', 'coupon_redemption'],
      ),
    ).not.toThrow();
  });

  it('UPSTREAM_QUALITY_BLOCKED：快照未发布、质量失败或质量字段缺失均阻断', () => {
    for (const badSnapshot of [
      {
        snapshot_id: 'SNAP-202611-001',
        published: false,
        quality_passed: true,
        coverage_min_month: '2024-01',
        coverage_max_month: '2026-11',
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount'],
      },
      {
        snapshot_id: 'SNAP-202611-001',
        published: true,
        quality_passed: false,
        coverage_min_month: '2024-01',
        coverage_max_month: '2026-11',
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount'],
      },
      {
        snapshot_id: 'SNAP-202611-001',
        published: true,
        quality_passed: undefined as unknown as boolean,
        coverage_min_month: '2024-01',
        coverage_max_month: '2026-11',
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount'],
      },
    ]) {
      try {
        assertSnapshotQuality(badSnapshot);
        throw new Error('期望质量门禁阻断');
      } catch (error) {
        expect(error).toBeInstanceOf(RecallKernelError);
        expect((error as RecallKernelError).code).toBe('UPSTREAM_QUALITY_BLOCKED');
      }
    }
  });

  it('EXPORT_PATH_INVALID：AO_RECALL_EXPORT_DIR 缺失、相对路径、位于仓库内或符号链接指向仓库内均拒绝', () => {
    let repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
    while (!existsSync(join(repoRoot, 'pnpm-workspace.yaml'))) {
      const parent = dirname(repoRoot);
      if (parent === repoRoot) throw new Error('未找到仓库根');
      repoRoot = parent;
    }
    for (const env of [
      {},
      { AO_RECALL_EXPORT_DIR: '   ' },
      { AO_RECALL_EXPORT_DIR: './relative-export' },
      { AO_RECALL_EXPORT_DIR: join(repoRoot, 'tmp-export') },
    ]) {
      try {
        resolveRecallExportDir(env);
        throw new Error('期望拒绝非法导出目录');
      } catch (error) {
        expect(error).toBeInstanceOf(RecallKernelError);
        expect((error as RecallKernelError).code).toBe('EXPORT_PATH_INVALID');
      }
    }

    const linkHolder = makeTempDir('ao-recall-symlink-');
    const symlinkTarget = join(linkHolder, 'link-into-repo');
    symlinkSync(join(repoRoot, 'packages'), symlinkTarget);
    try {
      resolveRecallExportDir({ AO_RECALL_EXPORT_DIR: join(symlinkTarget, 'out') });
      throw new Error('期望拒绝指向仓库内的符号链接路径');
    } catch (error) {
      expect(error).toBeInstanceOf(RecallKernelError);
      expect((error as RecallKernelError).code).toBe('EXPORT_PATH_INVALID');
    }

    const validOut = makeTempDir('ao-recall-valid-export-');
    expect(resolveRecallExportDir({ AO_RECALL_EXPORT_DIR: validOut })).toBe(validOut);
  });

  it('COVERAGE_INSUFFICIENT & 数字型 PII：覆盖上界/下界越界阻断，数字型 11 位手机号拦截而纯小数放行', () => {
    expect(() => assertNoPiiPayload({ mobile: 13800138000 })).toThrowError(RecallKernelError);
    expect(() => assertNoPiiPayload({ rate: 0.13800138000 })).not.toThrow();

    const snap = {
      snapshot_id: 'SNAP-202612-001',
      published: true,
      quality_passed: true,
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-12',
      dda_contract_version: '1.1.0',
      declared_gaps: ['transaction_amount'],
    };
    const trace = {
      dda_contract_version: '1.1.0',
      dda_snapshot_id: 'SNAP-202612-001',
      doa_contract_version: '0.2.0-draft',
      external_model_version: null,
    };

    // L1 超出 coverage_max_month -> COVERAGE_INSUFFICIENT
    expect(() =>
      buildOriginMatrix(
        { snapshot: snap, start_mode: 'fixed', start_month: '2025-01', analysis_months: ['2027-01'], members: [] },
        { traceability: trace },
      ),
    ).toThrowError(RecallKernelError);
    try {
      buildOriginMatrix(
        { snapshot: snap, start_mode: 'fixed', start_month: '2025-01', analysis_months: ['2027-01'], members: [] },
        { traceability: trace },
      );
    } catch (error) {
      expect((error as RecallKernelError).code).toBe('COVERAGE_INSUFFICIENT');
    }

    // L1 start_month > analysis_month -> RECALL_INPUT_INVALID
    try {
      buildOriginMatrix(
        { snapshot: snap, start_mode: 'fixed', start_month: '2026-10', analysis_months: ['2026-08'], members: [] },
        { traceability: trace },
      );
      throw new Error('期望拒绝 start_month > analysis_month');
    } catch (error) {
      expect((error as RecallKernelError).code).toBe('RECALL_INPUT_INVALID');
    }

    // L2 stat_month 超出 coverage_max_month 或早于 coverage_min_month -> COVERAGE_INSUFFICIENT
    for (const badStatMonth of ['2027-01', '2023-12']) {
      try {
        buildDormantPool(
          { snapshot: snap, stat_month: badStatMonth, members: [] },
          { traceability: trace },
        );
        throw new Error(`期望拒绝越界 stat_month ${badStatMonth}`);
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('COVERAGE_INSUFFICIENT');
      }
    }
  });

  it('RECALL_INPUT_INVALID：复盘计数越界及非法的异常裁定/审批枚举均被拒绝', () => {
    const dbDir = makeTempDir('ao-recall-enum-');
    const store = openRecallStore(join(dbDir, 'runtime.db'));
    try {
      const snap = {
        snapshot_id: 'SNAP-202701-001',
        published: true,
        quality_passed: true,
        coverage_min_month: '2024-01',
        coverage_max_month: '2027-01',
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount'],
      };
      const trace = {
        dda_contract_version: '1.1.0',
        dda_snapshot_id: 'SNAP-202701-001',
        doa_contract_version: '0.2.0-draft',
        external_model_version: null,
      };
      expect(() =>
        reviewRecallBatch(
          {
            batch_id: 'B1',
            issue_snapshot_id: 'S0',
            review_snapshot: snap,
            stat_month: '2026-12',
            strata_outcomes: [
              {
                store_code: 'S1',
                bucket: 'B2',
                treatment_count: 10,
                control_count: 2,
                treatment_returned: 11,
                control_returned: 0,
                historical_p0: null,
              },
            ],
          },
          { store, traceability: trace },
        ),
      ).toThrowError(RecallKernelError);

      expect(() =>
        ruleAnomalyCandidate(
          {
            member_key: 'M1',
            status: 'invalid_status' as unknown as 'excluded',
            actor: 'ops',
            reason: 'test',
            stat_month: '2026-12',
          },
          { store },
        ),
      ).toThrowError(RecallKernelError);

      expect(() =>
        recordHumanBatchDecision(
          {
            approval_ticket: 'TKT-NONE',
            decision: 'invalid' as unknown as 'approved',
            approver_id: 'huangbo',
            expected_summary_digest: 'x',
          },
          { store },
        ),
      ).toThrowError(RecallKernelError);
    } finally {
      store.close();
    }
  });
});
