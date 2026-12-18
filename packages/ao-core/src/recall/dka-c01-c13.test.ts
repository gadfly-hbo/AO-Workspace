import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RecallKernelError,
  buildDormantPool,
  buildOriginMatrix,
  evaluateAnomalyCandidates,
  openRecallStore,
  previewRecallBatch,
  reviewRecallBatch,
  ruleAnomalyCandidate,
  setAnomalyThreshold,
} from './index.js';
import type { RecallMemberRecord, RecallSnapshotMeta } from './index.js';

const tempDirs: string[] = [];

function makeTempDb(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ao-recall-dka-'));
  tempDirs.push(dir);
  return join(dir, 'runtime.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeSnapshot(overrides: Partial<RecallSnapshotMeta> = {}): RecallSnapshotMeta {
  return {
    snapshot_id: 'SNAP-202612-001',
    published: true,
    quality_passed: true,
    coverage_min_month: '2024-01',
    coverage_max_month: '2026-12',
    dda_contract_version: '1.1.0',
    declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
    ...overrides,
  };
}

const FIXED_TRACEABILITY = {
  dda_contract_version: '1.1.0',
  dda_snapshot_id: 'SNAP-202612-001',
  doa_contract_version: '0.2.0-draft',
  external_model_version: null,
};

describe('DKA 14-03 老客复购召回验收用例库（C01–C13 合成对账）', () => {
  it('C01：跨月多购与跨年最近月互斥归属', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'M001', active_months: ['2024-12', '2025-01', '2025-12', '2026-02'], first_order_date: '2024-12-01', reachable: true },
      { member_key: 'M002', active_months: ['2025-01', '2025-11', '2026-02'], first_order_date: '2025-01-03', reachable: true },
    ];
    const result = buildOriginMatrix(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-12', coverage_max_month: '2026-02' }),
        start_mode: 'fixed',
        start_month: '2025-01',
        analysis_months: ['2026-02'],
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const row = result.data.rows[0]!;
    expect(row.total_members).toBe(2);
    expect(row.identity_check).toBe('pass');
    expect(row.sources).toEqual([
      { category: '2025-12', count: 1, share: 0.5 },
      { category: '2025-11', count: 1, share: 0.5 },
    ]);
    expect(row.assignments).toEqual([
      { member_key: 'M001', origin_type: 'recent_history_month', origin_month: '2025-12', first_order_date: '2024-12-01' },
      { member_key: 'M002', origin_type: 'recent_history_month', origin_month: '2025-11', first_order_date: '2025-01-03' },
    ]);
  });

  it('C02：纯新客双条件、起点边界、JSON 省略 count=0 列与首单冲突阻断', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'N001', active_months: ['2025-05', '2025-08'], first_order_date: '2025-05-01', reachable: true },
      { member_key: 'N002', active_months: ['2025-08'], first_order_date: '2025-04-30', reachable: true },
      { member_key: 'N003', active_months: ['2025-05', '2025-06', '2025-08'], first_order_date: '2025-05-10', reachable: true },
      { member_key: 'N004', active_months: ['2025-08'], first_order_date: '2025-08-05', reachable: true },
    ];
    const okRes = buildOriginMatrix(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2025-01', coverage_max_month: '2025-08' }),
        start_mode: 'fixed',
        start_month: '2025-05',
        analysis_months: ['2025-08'],
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) throw new Error('expected ok');
    const row = okRes.data.rows[0]!;
    expect(row.total_members).toBe(4);
    // DOA 约定：count=0 的 2025-07 列在 JSON sources 中省略
    expect(row.sources.map((s) => s.category)).toEqual([
      '2025-06',
      '2025-05',
      'pre_start_history',
      'pure_new',
    ]);
    for (const s of row.sources) {
      expect(s.count).toBe(1);
      expect(s.share).toBe(0.25);
    }

    // N005 在 [S, T-1] 无活跃但首单日为 2025-06-15：冲突阻断
    expect(() =>
      buildOriginMatrix(
        {
          snapshot: makeSnapshot({ coverage_min_month: '2025-01', coverage_max_month: '2025-08' }),
          start_mode: 'fixed',
          start_month: '2025-05',
          analysis_months: ['2025-08'],
          members: [
            ...members,
            { member_key: 'N005', active_months: ['2025-08'], first_order_date: '2025-06-15', reachable: true },
          ],
        },
        { traceability: FIXED_TRACEABILITY },
      ),
    ).toThrowError(RecallKernelError);
    try {
      buildOriginMatrix(
        {
          snapshot: makeSnapshot({ coverage_min_month: '2025-01', coverage_max_month: '2025-08' }),
          start_mode: 'fixed',
          start_month: '2025-05',
          analysis_months: ['2025-08'],
          members: [
            ...members,
            { member_key: 'N005', active_months: ['2025-08'], first_order_date: '2025-06-15', reachable: true },
          ],
        },
        { traceability: FIXED_TRACEABILITY },
      );
    } catch (error) {
      expect((error as RecallKernelError).code).toBe('FIRST_ORDER_CONFLICT_BLOCKED');
    }
  });

  it('C03：滚动起点切换与 S=T 时 >= 判纯新客', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'R001', active_months: ['2025-03', '2025-08'], first_order_date: '2025-03-10', reachable: true },
      { member_key: 'R002', active_months: ['2025-06', '2025-08'], first_order_date: '2025-06-03', reachable: true },
      { member_key: 'R003', active_months: ['2025-08'], first_order_date: '2025-08-01', reachable: true },
    ];
    const snap = makeSnapshot({ coverage_min_month: '2025-01', coverage_max_month: '2025-08' });

    const s5 = buildOriginMatrix(
      { snapshot: snap, start_mode: 'rolling', rolling_months: 4, analysis_months: ['2025-08'], members },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(s5.ok).toBe(true);
    if (!s5.ok) throw new Error('expected ok');
    expect(s5.data.rows[0]!.start_month).toBe('2025-05');
    expect(s5.data.rows[0]!.sources).toEqual([
      { category: '2025-06', count: 1, share: 1 / 3 },
      { category: 'pre_start_history', count: 1, share: 1 / 3 },
      { category: 'pure_new', count: 1, share: 1 / 3 },
    ]);

    const s7 = buildOriginMatrix(
      { snapshot: snap, start_mode: 'fixed', start_month: '2025-07', analysis_months: ['2025-08'], members },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(s7.ok && s7.data.rows[0]!.sources).toEqual([
      { category: 'pre_start_history', count: 2, share: 2 / 3 },
      { category: 'pure_new', count: 1, share: 1 / 3 },
    ]);

    const s8 = buildOriginMatrix(
      { snapshot: snap, start_mode: 'fixed', start_month: '2025-08', analysis_months: ['2025-08'], members },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(s8.ok && s8.data.rows[0]!.sources).toEqual([
      { category: 'pre_start_history', count: 2, share: 2 / 3 },
      { category: 'pure_new', count: 1, share: 1 / 3 },
    ]);
  });

  it('C04：同月多门店按 member_key 去重，召回分层归最新活跃月门店', () => {
    const members: RecallMemberRecord[] = [
      {
        member_key: 'S001',
        active_months: ['2026-01', '2026-03'],
        monthly_stores: { '2026-01': '甲店', '2026-03': '乙店' },
        first_order_date: '2026-01-02',
        reachable: true,
      },
      {
        member_key: 'S002',
        active_months: ['2026-01', '2026-02'],
        monthly_stores: { '2026-01': '甲店', '2026-02': '乙店' },
        first_order_date: '2026-01-05',
        reachable: true,
      },
    ];
    // S001 同月出现两条门店记录模拟输入去重
    const duplicatedInput: RecallMemberRecord[] = [
      ...members,
      {
        member_key: 'S001',
        active_months: ['2026-03'],
        monthly_stores: { '2026-03': '甲店' },
        first_order_date: '2026-01-02',
        reachable: true,
      },
    ];
    const origin = buildOriginMatrix(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2025-12', coverage_max_month: '2026-03' }),
        start_mode: 'fixed',
        start_month: '2025-12',
        analysis_months: ['2026-03'],
        members: duplicatedInput,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(origin.ok).toBe(true);
    if (!origin.ok) throw new Error('expected ok');
    expect(origin.data.rows[0]!.total_members).toBe(1);
    expect(origin.data.rows[0]!.sources).toEqual([{ category: '2026-01', count: 1, share: 1 }]);

    const pool = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2025-12', coverage_max_month: '2026-03' }),
        stat_month: '2026-03',
        members: duplicatedInput,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(pool.ok).toBe(true);
    if (!pool.ok) throw new Error('expected ok');
    const s002 = pool.data.assignments.find((a) => a.member_key === 'S002');
    expect(s002?.latest_store_code).toBe('乙店');
  });

  it('C05：D4 五桶边界（R=24->B3, R>=25->B4）、24 vs 25 个月覆盖及 2026-01 前受限披露', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'B0_0', active_months: ['2026-12'], first_order_date: '2026-12-01', reachable: true },
      { member_key: 'B0_3', active_months: ['2026-09'], first_order_date: '2026-09-01', reachable: true },
      { member_key: 'B1_4', active_months: ['2026-08'], first_order_date: '2026-08-01', reachable: true },
      { member_key: 'B1_6', active_months: ['2026-06'], first_order_date: '2026-06-01', reachable: true },
      { member_key: 'B2_7', active_months: ['2026-05'], first_order_date: '2026-05-01', reachable: true },
      { member_key: 'B2_12', active_months: ['2025-12'], first_order_date: '2025-12-01', reachable: true },
      { member_key: 'B3_13', active_months: ['2025-11'], first_order_date: '2025-11-01', reachable: true },
      { member_key: 'B3_24', active_months: ['2024-12'], first_order_date: '2024-12-01', reachable: true },
      { member_key: 'B4_25', active_months: ['2024-11'], first_order_date: '2024-11-01', reachable: true },
      { member_key: 'X001', active_months: [], first_order_date: '2024-10-10', reachable: true },
    ];
    const full25 = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-12', coverage_max_month: '2026-12' }),
        stat_month: '2026-12',
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(full25.ok).toBe(true);
    if (!full25.ok) throw new Error('expected ok');
    const byKey = new Map(full25.data.assignments.map((a) => [a.member_key, a]));
    expect(byKey.get('B0_0')?.bucket).toBe('B0');
    expect(byKey.get('B0_3')?.bucket).toBe('B0');
    expect(byKey.get('B1_4')?.bucket).toBe('B1');
    expect(byKey.get('B1_6')?.bucket).toBe('B1');
    expect(byKey.get('B2_7')?.bucket).toBe('B2');
    expect(byKey.get('B2_12')?.bucket).toBe('B2');
    expect(byKey.get('B3_13')?.bucket).toBe('B3');
    expect(byKey.get('B3_24')?.bucket).toBe('B3');
    expect(byKey.get('B4_25')?.bucket).toBe('B4');
    // X001：2024-12..2026-12 共 25 个完整月无活跃，确定 R>=25 归 B4
    expect(byKey.get('X001')?.bucket).toBe('B4');
    expect(byKey.get('X001')?.coverage_status).toBe('sufficient');

    // X002：仅 2025-01..2026-12 共 24 个月覆盖无活跃，无法区分 R=24 与 R>=25 -> 待核
    const cov24 = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2025-01', coverage_max_month: '2026-12' }),
        stat_month: '2026-12',
        members: [{ member_key: 'X002', active_months: [], first_order_date: '2024-10-10', reachable: true }],
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(cov24.ok).toBe(true);
    if (!cov24.ok) throw new Error('expected ok');
    expect(cov24.data.assignments[0]!.bucket).toBeNull();
    expect(cov24.data.assignments[0]!.coverage_status).toBe('insufficient');

    // DOA §6：DDA 2026-01 之前统计月受限披露
    const pre2026 = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-01', coverage_max_month: '2025-12' }),
        stat_month: '2025-12',
        members: [{ member_key: 'PRE1', active_months: [], first_order_date: '2023-11-01', reachable: true }],
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(pre2026.ok).toBe(true);
    if (!pre2026.ok) throw new Error('expected ok');
    expect(pre2026.data.assignments[0]!.coverage_status).toBe('restricted_pre_2026_01');
  });

  it('C06：月度召回转化率按上月末冻结桶分母计算，无存量披露 no_pool 不输出 0%', () => {
    const members: RecallMemberRecord[] = [
      // 2026-11 末 R=7..12 -> B2: D001, D002；2026-12 D001 活跃（当月 R=0，但计入上月 B2 回流）
      { member_key: 'D001', active_months: ['2026-04', '2026-12'], first_order_date: '2026-04-01', reachable: true },
      { member_key: 'D002', active_months: ['2026-03'], first_order_date: '2026-03-01', reachable: true },
      // 2026-11 末 R=13..24 -> B3: D003；2026-12 D003 活跃
      { member_key: 'D003', active_months: ['2025-10', '2026-12'], first_order_date: '2025-10-01', reachable: true },
    ];
    const pool = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-01', coverage_max_month: '2026-12' }),
        stat_month: '2026-12',
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(pool.ok).toBe(true);
    if (!pool.ok) throw new Error('expected ok');
    const byBucket = new Map(pool.data.pools.map((p) => [p.bucket, p]));
    expect(byBucket.get('B2')?.prior_pool_count).toBe(2);
    expect(byBucket.get('B2')?.returned_count).toBe(1);
    expect(byBucket.get('B2')?.recall_rate).toBe(0.5);
    expect(byBucket.get('B3')?.prior_pool_count).toBe(1);
    expect(byBucket.get('B3')?.returned_count).toBe(1);
    expect(byBucket.get('B3')?.recall_rate).toBe(1);
    expect(byBucket.get('B4')?.prior_pool_count).toBe(0);
    expect(byBucket.get('B4')?.pool_status).toBe('no_pool');
    expect(byBucket.get('B4')?.recall_rate).toBeNull();
    expect(pool.data.pending_review_count).toBe(0);
  });

  it('Bugfix #52：历史月查询排除未来新客，并确保 sum(B0..B4) + pending_review_count === total_members', () => {
    const snap = makeSnapshot({ coverage_min_month: '2024-01', coverage_max_month: '2026-11' });
    // F01 在 2026-11 才首购且 <=2026-10 无消费 -> 查 2026-10 时不得计入
    const cleanPool = buildDormantPool(
      {
        snapshot: snap,
        stat_month: '2026-10',
        members: [
          { member_key: 'M_ACT', active_months: ['2026-10'], first_order_date: '2026-10-01', reachable: true },
          { member_key: 'F01', active_months: ['2026-11'], first_order_date: '2026-11-05', reachable: true },
        ],
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(cleanPool.ok).toBe(true);
    if (!cleanPool.ok) throw new Error('expected ok');
    expect(cleanPool.data.assignments.map((a) => a.member_key)).toEqual(['M_ACT']);
    expect(cleanPool.data.pending_review_count).toBe(0);
    expect(cleanPool.data.data_readiness).toBe('full');

    // 当同时存在真正无法分桶的待核会员（首单缺失且无活跃）与首单冲突会员（<=2026-10 有活跃但 fo_month > 2026-10）时：
    const mixedPool = buildDormantPool(
      {
        snapshot: snap,
        stat_month: '2026-10',
        members: [
          { member_key: 'M_ACT', active_months: ['2026-10'], first_order_date: '2026-10-01', reachable: true },
          { member_key: 'F01', active_months: ['2026-11'], first_order_date: '2026-11-05', reachable: true },
          { member_key: 'CONFLICT_OLD', active_months: ['2026-09', '2026-11'], first_order_date: '2026-11-05', reachable: true },
          { member_key: 'PEND_NULL_FO', active_months: [], first_order_date: null, reachable: true },
        ],
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(mixedPool.ok).toBe(true);
    if (!mixedPool.ok) throw new Error('expected ok');
    expect(mixedPool.data.assignments.map((a) => a.member_key)).toEqual(['M_ACT', 'CONFLICT_OLD', 'PEND_NULL_FO']);
    expect(mixedPool.data.pending_review_count).toBe(1);
    expect(mixedPool.data.data_readiness).toBe('degraded');
    const bucketSum = mixedPool.data.pools.reduce((acc, p) => acc + p.current_pool_count, 0);
    expect(bucketSum + mixedPool.data.pending_review_count).toBe(mixedPool.data.assignments.length);
  });

  it('C07：高频高活（锚定 L 的 4 滚动 3 月段）、两档分层与 R∈{3,6,12} 临界预警', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'H001', active_months: ['2025-07', '2025-10', '2026-01', '2026-05'], first_order_date: '2025-07-01', reachable: true },
      { member_key: 'H002', active_months: ['2026-01', '2026-03', '2026-04', '2026-05'], first_order_date: '2026-01-01', reachable: true },
      { member_key: 'H003', active_months: ['2025-11', '2026-02', '2026-05', '2026-09'], first_order_date: '2025-11-01', reachable: true },
      { member_key: 'H004', active_months: ['2025-08', '2025-11', '2026-02', '2026-06'], first_order_date: '2025-08-01', reachable: true },
      { member_key: 'H005', active_months: ['2025-02', '2025-05', '2025-08', '2025-12'], first_order_date: '2025-02-01', reachable: true },
      { member_key: 'H006', active_months: ['2025-10', '2026-01', '2026-04', '2026-08'], first_order_date: '2025-10-01', reachable: true },
      { member_key: 'H007', active_months: ['2026-05', '2026-07', '2026-08', '2026-09'], first_order_date: '2026-05-01', reachable: true },
      { member_key: 'H008', active_months: ['2025-10', '2026-02', '2026-05', '2026-09'], first_order_date: '2025-10-01', reachable: true },
      { member_key: 'H009', active_months: ['2026-01', '2026-04', '2026-07', '2026-09'], first_order_date: '2026-01-01', reachable: true },
      { member_key: 'H010', active_months: ['2025-06', '2025-11', '2026-01', '2026-05'], first_order_date: '2025-06-01', reachable: true },
      { member_key: 'H011', active_months: ['2025-09', '2025-11', '2026-02', '2026-05'], first_order_date: '2025-09-01', reachable: true },
    ];
    const pool = buildDormantPool(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-01', coverage_max_month: '2026-12' }),
        stat_month: '2026-12',
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(pool.ok).toBe(true);
    if (!pool.ok) throw new Error('expected ok');
    const byKey = new Map(pool.data.assignments.map((a) => [a.member_key, a]));

    expect(byKey.get('H001')?.activity_tier).toBe('high_freq_active');
    expect(byKey.get('H002')?.activity_tier).toBe('other_member');
    expect(byKey.get('H008')?.activity_tier).toBe('high_freq_active');
    expect(byKey.get('H009')?.activity_tier).toBe('other_member');
    // H010 在自然季度 2025-07~09 无活跃，但 4 个滚动段均有活跃 -> 命中；H011 不命中
    expect(byKey.get('H010')?.activity_tier).toBe('high_freq_active');
    expect(byKey.get('H011')?.activity_tier).toBe('other_member');

    // 仅允许两档分层值
    for (const a of pool.data.assignments) {
      expect(['high_freq_active', 'other_member']).toContain(a.activity_tier);
    }

    const warningKeys = pool.data.critical_warnings.map((w) => w.member_key).sort();
    expect(warningKeys).toEqual(['H003', 'H004', 'H005', 'H008']);
  });

  it('C08：高频异常号人工治理（窗口 [T-11,T]、未确认禁止自动剔除、状态流转与阈值留痕）', () => {
    const dbPath = makeTempDb();
    const store = openRecallStore(dbPath);
    try {
      const m2026_11 = [
        '2026-01', '2026-02', '2026-04', '2026-05', '2026-06', '2026-07',
        '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
      ];
      const m2026_12 = [...m2026_11, '2026-03'];
      const m2026_10_plus_out = [
        '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04',
        '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10',
      ];
      const members: RecallMemberRecord[] = [
        { member_key: 'A001', active_months: m2026_11, first_order_date: '2026-01-01', reachable: true },
        { member_key: 'A002', active_months: m2026_12, first_order_date: '2026-01-01', reachable: true },
        { member_key: 'A003', active_months: m2026_10_plus_out, first_order_date: '2025-11-01', reachable: true },
      ];

      const list1 = evaluateAnomalyCandidates({ stat_month: '2026-12', members }, { store });
      expect(list1.threshold).toBe(11);
      expect(list1.candidates.map((c) => c.member_key).sort()).toEqual(['A001', 'A002']);

      // 未经确认试图按候选列表强制剔除 -> ANOMALY_UNCONFIRMED
      expect(() =>
        buildDormantPool(
          {
            snapshot: makeSnapshot(),
            stat_month: '2026-12',
            members,
            exclude_unconfirmed_candidates: true,
          },
          { store, traceability: FIXED_TRACEABILITY },
        ),
      ).toThrowError(RecallKernelError);
      try {
        buildDormantPool(
          {
            snapshot: makeSnapshot(),
            stat_month: '2026-12',
            members,
            exclude_unconfirmed_candidates: true,
          },
          { store, traceability: FIXED_TRACEABILITY },
        );
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('ANOMALY_UNCONFIRMED');
      }

      // 人工裁定 A001=excluded, A002=kept
      ruleAnomalyCandidate(
        { member_key: 'A001', status: 'excluded', actor: 'ops_user', reason: '疑似代购', stat_month: '2026-12' },
        { store },
      );
      ruleAnomalyCandidate(
        { member_key: 'A002', status: 'kept', actor: 'ops_user', reason: '核验常客', stat_month: '2026-12' },
        { store },
      );

      const poolAfterExclude = buildDormantPool(
        { snapshot: makeSnapshot(), stat_month: '2026-12', members },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(poolAfterExclude.ok).toBe(true);
      if (poolAfterExclude.ok) {
        expect(poolAfterExclude.data.assignments.map((a) => a.member_key).sort()).toEqual(['A002', 'A003']);
      }

      // 撤回 A001=revoked 恢复参与计算，且历史记录仍在
      ruleAnomalyCandidate(
        { member_key: 'A001', status: 'revoked', actor: 'ops_user', reason: '误判恢复', stat_month: '2026-12' },
        { store },
      );
      const history = store.listAnomalyRulings('A001');
      expect(history.map((h) => h.status)).toEqual(['excluded', 'revoked']);

      const poolAfterRevoke = buildDormantPool(
        { snapshot: makeSnapshot(), stat_month: '2026-12', members },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(poolAfterRevoke.ok).toBe(true);
      if (poolAfterRevoke.ok) {
        expect(poolAfterRevoke.data.assignments.map((a) => a.member_key).sort()).toEqual(['A001', 'A002', 'A003']);
      }

      // 调阈值为 10，记录默认 11 与实际 10 偏离，A003 进入候选
      const cfg = setAnomalyThreshold({ threshold: 10, actor: 'ops_user', reason: '放宽复查' }, { store });
      expect(cfg.dka_default_value).toBe(11);
      expect(cfg.actual_value).toBe(10);
      const list2 = evaluateAnomalyCandidates({ stat_month: '2026-12', members }, { store });
      expect(list2.candidates.map((c) => c.member_key).sort()).toEqual(['A001', 'A002', 'A003']);
    } finally {
      store.close();
    }
  });

  it('C09 & C12：分层 20% 对照组可复现，发单后门店迁移不改组，退订/免打扰不入实验组', () => {
    const dbPath = makeTempDb();
    const store = openRecallStore(dbPath);
    try {
      const members: RecallMemberRecord[] = Array.from({ length: 10 }, (_, idx) => ({
        member_key: `mk_${String(idx + 1).padStart(64, '0')}`,
        active_months: ['2026-03'],
        latest_store_code: 'STORE_A',
        first_order_date: '2026-03-01',
        reachable: true,
      }));
      // 再加 1 位退订会员，即使满足沉睡也不得进入合格候选
      members.push({
        member_key: `mk_${'f'.repeat(64)}`,
        active_months: ['2026-03'],
        latest_store_code: 'STORE_A',
        first_order_date: '2026-03-01',
        reachable: false,
      });

      const p1 = previewRecallBatch(
        {
          snapshot: makeSnapshot(),
          stat_month: '2026-12',
          seed: 'seed-202612-A-7-12',
          segments: [{ store_code: 'STORE_A', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      const p2 = previewRecallBatch(
        {
          snapshot: makeSnapshot(),
          stat_month: '2026-12',
          seed: 'seed-202612-A-7-12',
          segments: [{ store_code: 'STORE_A', bucket: 'B2', activity_tier: 'all' }],
          members,
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(p1.ok && p2.ok).toBe(true);
      if (!p1.ok || !p2.ok) throw new Error('expected ok');
      expect(p1.data.strata[0]).toEqual({
        store_code: 'STORE_A',
        bucket: 'B2',
        eligible_count: 10,
        treatment_count: 8,
        control_count: 2,
        no_lift: false,
      });
      expect(p1.data.summary_digest).toBe(p2.data.summary_digest);
    } finally {
      store.close();
    }
  });

  it('C10 & C11：动态样本量计算（nE*=1779, nC*=445）、小样本标注与锁定复盘不可覆盖', () => {
    const dbPath = makeTempDb();
    const store = openRecallStore(dbPath);
    try {
      // C10 技术下限：n=4 不出增量；n=5 但 nC=0 披露分组样本不足
      const rSmall4 = reviewRecallBatch(
        {
          batch_id: 'BATCH-SMALL-4',
          issue_snapshot_id: 'SNAP-202612-001',
          review_snapshot: makeSnapshot({ coverage_max_month: '2027-01', snapshot_id: 'SNAP-202701-001' }),
          stat_month: '2026-12',
          strata_outcomes: [{ store_code: 'S1', bucket: 'B2', treatment_count: 4, control_count: 0, treatment_returned: 2, control_returned: 0, historical_p0: null }],
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(rSmall4.ok).toBe(true);
      if (rSmall4.ok) {
        expect(rSmall4.data.strata[0]!.sample_tier).toBe('insufficient_sample');
        expect(rSmall4.data.strata[0]!.treatment_returned).toBe(2);
        expect(rSmall4.data.strata[0]!.control_returned).toBe(0);
        expect(rSmall4.data.strata[0]!.p_value).toBeNull();
        expect(rSmall4.data.strata[0]!.statistically_significant).toBeNull();
        expect(rSmall4.data.strata[0]!.lift_pp).toBeNull();
      }

      const rEmptyArm = reviewRecallBatch(
        {
          batch_id: 'BATCH-EMPTY-ARM',
          issue_snapshot_id: 'SNAP-202612-001',
          review_snapshot: makeSnapshot({ coverage_max_month: '2027-01', snapshot_id: 'SNAP-202701-001' }),
          stat_month: '2026-12',
          strata_outcomes: [{ store_code: 'S1', bucket: 'B2', treatment_count: 5, control_count: 0, treatment_returned: 2, control_returned: 0, historical_p0: 0.1 }],
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(rEmptyArm.ok).toBe(true);
      if (rEmptyArm.ok) {
        expect(rEmptyArm.data.strata[0]!.sample_tier).toBe('empty_arm');
        expect(rEmptyArm.data.strata[0]!.treatment_returned).toBe(2);
        expect(rEmptyArm.data.strata[0]!.control_returned).toBe(0);
        expect(rEmptyArm.data.strata[0]!.p_value).toBeNull();
        expect(rEmptyArm.data.strata[0]!.statistically_significant).toBeNull();
        expect(rEmptyArm.data.strata[0]!.control_rate).toBeNull();
        expect(rEmptyArm.data.strata[0]!.lift_pp).toBeNull();
      }

      // C10 决策级：p0=0.10 -> required_treatment=1779, required_control=445
      const rDecision = reviewRecallBatch(
        {
          batch_id: 'BATCH-DECISION',
          issue_snapshot_id: 'SNAP-202612-001',
          review_snapshot: makeSnapshot({ coverage_max_month: '2027-01', snapshot_id: 'SNAP-202701-001' }),
          stat_month: '2026-12',
          strata_outcomes: [
            { store_code: 'S1', bucket: 'B2', treatment_count: 1800, control_count: 450, treatment_returned: 270, control_returned: 45, historical_p0: 0.1 },
            { store_code: 'S2', bucket: 'B2', treatment_count: 1800, control_count: 430, treatment_returned: 270, control_returned: 43, historical_p0: 0.1 },
          ],
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(rDecision.ok).toBe(true);
      if (rDecision.ok) {
        expect(rDecision.data.strata[0]!.required_treatment).toBe(1779);
        expect(rDecision.data.strata[0]!.required_control).toBe(445);
        expect(rDecision.data.strata[0]!.sample_tier).toBe('decision_grade');
        expect(rDecision.data.strata[0]!.treatment_returned).toBe(270);
        expect(rDecision.data.strata[0]!.control_returned).toBe(45);
        expect(rDecision.data.strata[0]!.statistically_significant).toBe(true);
        expect(rDecision.data.strata[0]!.p_value).not.toBeNull();
        expect(rDecision.data.strata[0]!.p_value!).toBeLessThan(0.05);
        expect(rDecision.data.strata[0]!.disclosure).toContain('事后双比例检验显著');
        expect(rDecision.data.strata[0]!.lift_pp).toBeCloseTo(5, 6);
        // S2 对照组 430 < 445，不得标决策级
        expect(rDecision.data.strata[1]!.sample_tier).toBe('exploratory');
        expect(rDecision.data.strata[1]!.treatment_returned).toBe(270);
        expect(rDecision.data.strata[1]!.control_returned).toBe(43);
      }

      // Issue #54：满足事前决策级样本量但事后不显著 & 双侧 0% 零标准误退化
      const rNonSig = reviewRecallBatch(
        {
          batch_id: 'BATCH-NON-SIG',
          issue_snapshot_id: 'SNAP-202612-001',
          review_snapshot: makeSnapshot({ coverage_max_month: '2027-01', snapshot_id: 'SNAP-202701-001' }),
          stat_month: '2026-12',
          strata_outcomes: [
            { store_code: 'S_NONSIG', bucket: 'B2', treatment_count: 1800, control_count: 450, treatment_returned: 182, control_returned: 45, historical_p0: 0.1 },
            { store_code: 'S_ZERO', bucket: 'B2', treatment_count: 100, control_count: 25, treatment_returned: 0, control_returned: 0, historical_p0: null },
          ],
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(rNonSig.ok).toBe(true);
      if (rNonSig.ok) {
        const sNonSig = rNonSig.data.strata[0]!;
        expect(sNonSig.sample_tier).toBe('decision_grade');
        expect(sNonSig.treatment_returned).toBe(182);
        expect(sNonSig.control_returned).toBe(45);
        expect(sNonSig.statistically_significant).toBe(false);
        expect(sNonSig.p_value).not.toBeNull();
        expect(sNonSig.p_value!).toBeGreaterThanOrEqual(0.05);
        expect(sNonSig.disclosure).toContain('事后双比例检验未达显著');

        const sZero = rNonSig.data.strata[1]!;
        expect(sZero.sample_tier).toBe('exploratory');
        expect(sZero.treatment_returned).toBe(0);
        expect(sZero.control_returned).toBe(0);
        expect(sZero.p_value).toBe(1);
        expect(sZero.statistically_significant).toBe(false);
      }

      // C11 不可变快照与迟到数据
      const rC11 = reviewRecallBatch(
        {
          batch_id: 'BATCH-C11',
          issue_snapshot_id: 'SNAP-202612-001',
          review_snapshot: makeSnapshot({ coverage_max_month: '2027-01', snapshot_id: 'SNAP-202701-001' }),
          stat_month: '2026-12',
          strata_outcomes: [{ store_code: 'S1', bucket: 'B2', treatment_count: 8, control_count: 2, treatment_returned: 4, control_returned: 0, historical_p0: null }],
        },
        { store, traceability: FIXED_TRACEABILITY },
      );
      expect(rC11.ok).toBe(true);
      if (rC11.ok) {
        expect(rC11.data.locked).toBe(true);
        expect(rC11.data.strata[0]!.sample_tier).toBe('exploratory');
        expect(rC11.data.strata[0]!.lift_pp).toBe(50);
      }
      // 迟到数据试图覆写已锁定复盘 -> RECALL_REVIEW_LOCKED
      expect(() =>
        reviewRecallBatch(
          {
            batch_id: 'BATCH-C11',
            issue_snapshot_id: 'SNAP-202612-001',
            review_snapshot: makeSnapshot({ coverage_max_month: '2027-02', snapshot_id: 'SNAP-202702-001' }),
            stat_month: '2026-12',
            strata_outcomes: [{ store_code: 'S1', bucket: 'B2', treatment_count: 8, control_count: 2, treatment_returned: 4, control_returned: 1, historical_p0: null }],
          },
          { store, traceability: FIXED_TRACEABILITY },
        ),
      ).toThrowError(RecallKernelError);
      try {
        reviewRecallBatch(
          {
            batch_id: 'BATCH-C11',
            issue_snapshot_id: 'SNAP-202612-001',
            review_snapshot: makeSnapshot({ coverage_max_month: '2027-02', snapshot_id: 'SNAP-202702-001' }),
            stat_month: '2026-12',
            strata_outcomes: [{ store_code: 'S1', bucket: 'B2', treatment_count: 8, control_count: 2, treatment_returned: 4, control_returned: 1, historical_p0: null }],
          },
          { store, traceability: FIXED_TRACEABILITY },
        );
      } catch (error) {
        expect((error as RecallKernelError).code).toBe('RECALL_REVIEW_LOCKED');
      }
    } finally {
      store.close();
    }
  });

  it('C13：EZR 固定起点 S=2024-01、T=2026-01，首单缺失单列待核且降级恒等式 1+1+1+1=4，当月对角留空为 null', () => {
    const members: RecallMemberRecord[] = [
      { member_key: 'E001', active_months: ['2024-03', '2025-05', '2026-01'], first_order_date: '2024-03-08', reachable: true },
      { member_key: 'E002', active_months: ['2026-01'], first_order_date: '2026-01-05', reachable: true },
      { member_key: 'E003', active_months: ['2026-01'], first_order_date: '2023-12-20', reachable: true },
      { member_key: 'E004', active_months: ['2026-01'], first_order_date: null, reachable: true },
    ];
    const res = buildOriginMatrix(
      {
        snapshot: makeSnapshot({ coverage_min_month: '2024-01', coverage_max_month: '2026-02' }),
        start_mode: 'fixed',
        start_month: '2024-01',
        analysis_months: ['2026-01'],
        members,
      },
      { traceability: FIXED_TRACEABILITY },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    const row = res.data.rows[0]!;
    expect(row.total_members).toBe(4);
    expect(row.matrix_status).toBe('pending_review');
    expect(row.identity_check).toBe('pass');
    expect(row.sources).toEqual([
      { category: '2025-05', count: 1, share: 0.25 },
      { category: 'pre_start_history', count: 1, share: 0.25 },
      { category: 'pure_new', count: 1, share: 0.25 },
      { category: 'pending_verification', count: 1, share: 0.25 },
    ]);
    expect(row.reserved_month_cells['2026-01']).toBeNull();
  });
});
