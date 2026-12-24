import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUNTIME_DB_PATH_ENV, openRecallStore } from '@ao/core';
import { AO_RECALL_ANOMALY_REVIEW_INPUT_SCHEMA } from '../schemas/recall.js';
import { RecallDoaGateError, resolveDoaShaclContext, validateAnomalyReviewWithDoa } from './recall-doa-gate.js';
import { createParquetRecallAdapter } from './recall-parquet-adapter.js';
import { createRecallRuntimeTools } from './recall-tools.js';

const realEnv = {
  DOA_ROOT: process.env['DOA_ROOT'],
  DKA_ROOT: process.env['DKA_ROOT'],
  DDA_CONTRACT_PATH: process.env['DDA_CONTRACT_PATH'],
  AO_RECALL_QUALIFICATION_PATH: process.env['AO_RECALL_QUALIFICATION_PATH'],
  AO_G03_HANDOVER_ROOT: process.env['AO_G03_HANDOVER_ROOT'],
  AO_RECALL_SNAPSHOTS_DIR: process.env['AO_RECALL_SNAPSHOTS_DIR'],
  AO_DUCKDB_PYTHON: process.env['AO_DUCKDB_PYTHON'],
};
const hasReal = Object.values(realEnv).every((v) => typeof v === 'string' && v.trim() !== '');
const realIt = hasReal ? it : it.skip;

describe('异常列表独立隔离核验（G03-WB-01 第一项并行单验）', () => {
  it('仅只读计数：schema 不含强制剔除或裁定参数，handler 拒绝额外参数', async () => {
    expect(AO_RECALL_ANOMALY_REVIEW_INPUT_SCHEMA['additionalProperties']).toBe(false);
    const props = AO_RECALL_ANOMALY_REVIEW_INPUT_SCHEMA['properties'] as Record<string, unknown>;
    expect(Object.keys(props).sort()).toEqual(['action', 'snapshot_id', 'stat_month', 'store_codes']);
    expect(props).not.toHaveProperty('exclude_unconfirmed_candidates');
    expect(props).not.toHaveProperty('force_exclude');

    const tools = createRecallRuntimeTools({
      runtimeContext: {
        bundleSource: {} as never,
        getStore: () => {
          throw new Error('不应访问运行库');
        },
      },
      getRecallStore: () => {
        throw new Error('不应访问运行库');
      },
      env: {},
    });
    const tool = tools.find((t) => t.name === 'ao_recall_anomaly_review');
    expect(tool).toBeDefined();
    const result = await tool!.handler({
      action: 'list',
      snapshot_id: 'SNAP-202611-002',
      stat_month: '2026-11',
      exclude_unconfirmed_candidates: true,
    });
    expect(result.ok).toBe(false);
    const output = result.output as { error?: { code?: string; message?: string } };
    expect(output.error?.code).toBe('RUNTIME_INPUT_INVALID');
    expect(output.error?.message ?? '').toContain('不支持参数');
    expect(output.error?.message ?? '').toContain('严禁强制剔除');
  });

  it('来源矩阵与沉睡池处理器拒绝未知参数（含强制剔除等越权键）', async () => {
    const tools = createRecallRuntimeTools({
      runtimeContext: {
        bundleSource: {} as never,
        getStore: () => {
          throw new Error('不应访问运行库');
        },
      },
      getRecallStore: () => {
        throw new Error('不应访问运行库');
      },
      env: {},
    });
    for (const [name, args] of [
      ['ao_recall_origin_matrix', { snapshot_id: 'SNAP-202611-002', start_mode: 'fixed', analysis_months: ['2026-11'], exclude_unconfirmed_candidates: true }],
      ['ao_recall_dormant_pool', { snapshot_id: 'SNAP-202611-002', stat_month: '2026-11', action: 'approve' }],
    ] as const) {
      const tool = tools.find((t) => t.name === name);
      expect(tool).toBeDefined();
      const result = await tool!.handler(args);
      expect(result.ok).toBe(false);
      const output = result.output as { error?: { code?: string; message?: string } };
      expect(output.error?.code).toBe('RUNTIME_INPUT_INVALID');
      expect(output.error?.message ?? '').toContain('不支持参数');
    }
  });

  realIt('隔离核验路径同输入一致、真实 DOA 约束通过且零会员标识；产品工具锁保持拒绝', () => {
    const adapter = createParquetRecallAdapter({
      snapshotsDir: realEnv.AO_RECALL_SNAPSHOTS_DIR!,
      env: realEnv,
      pythonBin: realEnv.AO_DUCKDB_PYTHON!,
    });
    const meta = adapter.readManifest('SNAP-202611-002');
    const input = {
      snapshotId: 'SNAP-202611-002',
      statMonth: '2026-11',
      anomalyThreshold: 11,
    };
    const first = adapter.queryAnomalyCandidatesVerificationOnly(input);
    const second = adapter.queryAnomalyCandidatesVerificationOnly(input);
    expect(second).toEqual(first);
    expect(first.stat_month).toBe('2026-11');
    expect(first.dka_default_threshold).toBe(11);
    expect(first.active_threshold).toBe(11);
    expect(Number.isInteger(first.total_candidates)).toBe(true);
    expect(first.total_candidates).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(first.candidates_by_store)).toBe(true);
    expect(JSON.stringify(first)).not.toMatch(/mk_[0-9a-f]{64}|1[3-9]\d{9}/i);

    const ctx = {
      ...resolveDoaShaclContext(realEnv),
      snapshot: meta.snapshot,
      ...(meta.monthly ? { monthly: meta.monthly } : {}),
    };
    const publicData = {
      dda_contract_version: meta.snapshot.dda_contract_version,
      declared_gaps: [...meta.snapshot.declared_gaps],
      stat_month: first.stat_month,
      ruling_mode: 'conservative_default_no_exclusion',
      dka_default_threshold: first.dka_default_threshold,
      active_threshold: first.active_threshold,
      total_candidates: first.total_candidates,
      candidates_by_store: first.candidates_by_store.map((row) => ({ ...row })),
      status_counts: { ...first.status_counts },
    };
    const receipt = validateAnomalyReviewWithDoa(publicData, ctx);
    expect(receipt).toMatchObject({
      doa_shacl_validated: true,
      doa_shacl_source: 'real',
      doa_contract_version: '0.3.0-draft',
      doa_shapes_checked: expect.arrayContaining(['PublicPayloadNoPII', 'MonthlyAmountMetricBlocked']),
    });
    expect(() => validateAnomalyReviewWithDoa({
      ...publicData,
      metrics: [{ metric_id: 'transaction_amount', value: 1 }],
    }, ctx)).toThrow(RecallDoaGateError);

    // 六项锁未开放该工具：产品查询路径继续受控拒绝。
    expect(() => adapter.queryAnomalyCandidates(input)).toThrow(/未获准/);
  });

  it('异常处理器输出阈值审计并核对非默认阈值与已裁定状态（合成数据）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-anomaly-audit-'));
    const dbPath = join(dir, 'runtime.sqlite');
    const store = openRecallStore(dbPath);
    try {
      const env = { [RUNTIME_DB_PATH_ENV]: dbPath };
      const build = () => createRecallRuntimeTools({
        runtimeContext: {
          bundleSource: {} as never,
          getStore: () => {
            throw new Error('unused');
          },
        },
        getRecallStore: () => store,
        env,
      }).find((t) => t.name === 'ao_recall_anomaly_review')!;
      const base = await build().handler({ snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11', action: 'list' });
      expect(base.ok).toBe(true);
      const baseData = (base.output as { data: Record<string, unknown> }).data;
      expect(baseData['threshold_audit']).toEqual({
        source: 'dka_default', dka_default_value: 11, actual_value: 11, config_version: null, updated_at: null,
      });
      expect(baseData['total_candidates']).toBeGreaterThanOrEqual(1);

      store.setAnomalyThreshold({
        key: 'anomaly_threshold', dka_default_value: 11, actual_value: 5, config_version: 'cfg-v2',
        actor: 'operator', reason: 'synthetic test', updated_at: '2026-12-20T00:00:00.000Z',
      });
      store.appendAnomalyRuling({
        member_key: 'SYN-RM-ANOMALY-001', status: 'kept', actor: 'operator', reason: 'synthetic ruling',
        stat_month: '2026-11', dka_default_threshold: 11, actual_threshold: 5, ruled_at: '2026-12-20T00:00:00.000Z',
      });
      const res = await build().handler({ snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11', action: 'list' });
      expect(res.ok).toBe(true);
      const data = (res.output as { data: Record<string, unknown> }).data;
      expect(data['active_threshold']).toBe(5);
      expect(data['threshold_audit']).toEqual({
        source: 'runtime_config', dka_default_value: 11, actual_value: 5,
        config_version: 'cfg-v2', updated_at: '2026-12-20T00:00:00.000Z',
      });
      expect(data['status_counts']).toMatchObject({ kept: 1 });
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

});
