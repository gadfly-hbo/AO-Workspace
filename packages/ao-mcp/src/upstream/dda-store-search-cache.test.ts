import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AO_RECALL_SNAPSHOTS_DIR_ENV } from '../runtime/recall-parquet-adapter.js';
import { PROPOSED_READ_ONLY_TOOLS } from './recall-monthly.js';
import type { MonthlyProfile } from './recall-monthly.js';
import { searchRecallStores } from './dda-store-search.js';
import type { RecallStoreEntry } from './dda-store-search.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';

const tempDirs: string[] = [];
afterEach(() => { for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function makeSnapshot(withDimShop = true) {
  const snapshotsDir = mkdtempSync(join(tmpdir(), 'ao-store-cache-'));
  tempDirs.push(snapshotsDir);
  const snapshotId = 'SNAP-CACHE-PERF-01';
  const snapshotDir = join(snapshotsDir, snapshotId);
  mkdirSync(snapshotDir, { recursive: true });
  writeFileSync(join(snapshotDir, 'manifest.json'), JSON.stringify({
    snapshot_id: snapshotId, synthetic: true, contract_version: '1.1.0',
    coverage_min_month: '2024-01', coverage_max_month: '2026-11',
    quality_result: { gate: { passed: true, baseline_rate: 0.0002 }, reconciliation: { status: 'PASS' }, totals: { anomaly_rate: 0.0002 } },
  }));
  writeFileSync(join(snapshotDir, 'fact_member_monthly_active.parquet'), 'stub');
  writeFileSync(join(snapshotDir, 'dim_member_profile.parquet'), 'stub');
  if (withDimShop) writeFileSync(join(snapshotDir, 'dim_shop.parquet'), 'stub');
  return { snapshotsDir, snapshotId, snapshotDir };
}

function acceptanceProfile(snapshotId: string, permitSha = 'a'.repeat(64)): MonthlyProfile {
  return {
    receipt: {
      status: 'temporary_acceptance_only', daily_use: false, business_writes: false,
      qualification_version: 'acceptance-temporary-v1', qualification_sha256: permitSha,
      package_id: snapshotId, snapshot_contract_version: '1.2.2', snapshot_contract_sha256: 'synthetic',
      processing_version: 'member-monthly-snapshot-v2', manifest_sha256: 'synthetic',
      dda_contract_version: '1.3.1', schema_migration: '011', contract_sha256: 'synthetic',
      declared_gaps: ['coupon_redemption', 'inventory_availability'],
      monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
      doa_contract_version: '0.3.0-draft', base_contract_version: '0.2.0-draft',
      extension_sha256: 'synthetic', shape_sha256: 'synthetic', dka_tag: 'member-recall-2026.12.14', dka_commit: 'synthetic',
      candidate_use: 'temporary_acceptance_only', effective_tools: [...PROPOSED_READ_ONLY_TOOLS],
      proposed_read_only: PROPOSED_READ_ONLY_TOOLS, activated: false, real_data_access: false,
      valid_from: '2026-12-20', expires_exclusive: '2027-12-14',
    },
    acceptance: {
      permit_sha256: permitSha, window_id: 'WIN-CACHE-TEST', run_id: 'RUN-CACHE-TEST',
      purpose: 'G03-WB-01-002-read-only-differential-acceptance', authority_id: 'DAPM',
      evidence_root: '/tmp/synthetic-evidence', valid_from: '2026-12-20T00:00:00.000Z', valid_to: '2026-12-20T01:00:00.000Z',
    },
    snapshot: {
      snapshot_id: snapshotId, contract_version: '1.2.2', processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01', coverage_max_month: '2026-11', manifest_sha256: 'synthetic',
    },
    metricIds: ['member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count'],
    identityGap: { id: 'synthetic-test', sha256: 'synthetic', triples: [] },
    allowedTools: [...PROPOSED_READ_ONLY_TOOLS],
    proposedTools: PROPOSED_READ_ONLY_TOOLS,
    analysisBasis: {
      scope: 'synthetic_test_only',
      disclosure: '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。',
      inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false, existing_global_exclusions_remain_effective: true, allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 10 },
  };
}

function countingCache() {
  const map = new Map<string, unknown>();
  return {
    map, gets: 0, sets: 0, clears: 0,
    get(key: string) { this.gets += 1; return map.get(key); },
    set(key: string, value: unknown) { this.sets += 1; map.set(key, value); },
    clear() { this.clears += 1; map.clear(); },
  };
}

const rowSpecs: Readonly<Record<string, { readonly count: number; readonly province: string }>> = {
  'SYN-S-01': { count: 1, province: '上海市' },
  'SYN-S-02': { count: 5, province: '上海市' },
  'SYN-S-03': { count: 4, province: '上海市' },
  'SYN-S-04': { count: 4, province: '上海市' },
  'SYN-S-05': { count: 3, province: '上海市' },
  'SYN-S-06': { count: 2, province: '江苏省' },
  'SYN-S-07': { count: 1, province: '江苏省' },
  'SYN-S-08': { count: 1, province: '江苏省' },
  'SYN-S-09': { count: 1, province: '江苏省' },
  'SYN-S-10': { count: 1, province: '江苏省' },
  'SYN-S-11': { count: 1, province: '江苏省' },
  'SYN-S-12': { count: 5, province: '江苏省' },
};
const inputOrder = ['SYN-S-07', 'SYN-S-02', 'SYN-S-11', 'SYN-S-04', 'SYN-S-09', 'SYN-S-01', 'SYN-S-06', 'SYN-S-03', 'SYN-S-12', 'SYN-S-05', 'SYN-S-08', 'SYN-S-10'];

function rows(): RecallStoreEntry[] {
  return inputOrder.map((store_code) => ({
    store_code,
    store_name: `合成门店${store_code.slice(-2)}`,
    province: rowSpecs[store_code]!.province,
    city: rowSpecs[store_code]!.province,
    city_tier: '一线', region: '合成区', store_status: 'open', business_status: 'active',
    member_count: rowSpecs[store_code]!.count,
  }));
}

const expectedOrder = rows()
  .sort((a, b) => (b.member_count - a.member_count) || a.store_code.localeCompare(b.store_code))
  .map((s) => s.store_code);

describe('dda_search_stores 验收作用域内聚合与分页复用', () => {
  const contract = createSyntheticUpstreamProvider().contract;

  it('仅首次聚合与全表读取；连续翻页/重复页/过滤变化只切片或重滤，跨运行不复用', () => {
    const { snapshotsDir, snapshotId, snapshotDir } = makeSnapshot();
    const profile = acceptanceProfile(snapshotId);
    const cache = countingCache();
    const env = { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir };
    let runCalls = 0;
    const run = () => { runCalls += 1; return rows(); };
    const call = (query: Record<string, unknown>, prof: MonthlyProfile = profile) => searchRecallStores({
      contract, env, query: query as never, runDuckDbQuery: run, profileLoader: () => prof,
      storeSearchCache: cache as never,
    });

    const p1 = call({ snapshot_id: snapshotId, limit: 10, offset: 0 });
    expect(runCalls).toBe(1);
    expect(cache.sets).toBe(1);
    expect(p1.total_matched).toBe(12);
    expect(p1.returned_count).toBe(10);
    expect(p1.next_offset).toBe(10);
    expect(p1.truncated).toBe(true);
    expect(p1.stores.map((s) => s.store_code)).toEqual(expectedOrder.slice(0, 10));

    const p2 = call({ snapshot_id: snapshotId, limit: 10, offset: 10 });
    expect(runCalls).toBe(1);
    expect(cache.sets).toBe(1);
    expect(p2.returned_count).toBe(2);
    expect(p2.next_offset).toBeNull();
    expect(p2.truncated).toBe(false);
    expect(p2.stores.map((s) => s.store_code)).toEqual(expectedOrder.slice(10));

    const repeat = call({ snapshot_id: snapshotId, limit: 10, offset: 0 });
    expect(runCalls).toBe(1);
    expect(cache.sets).toBe(1);
    expect(repeat.stores.map((s) => s.store_code)).toEqual(p1.stores.map((s) => s.store_code));

    const filtered = call({ snapshot_id: snapshotId, limit: 10, city: '上海市' });
    expect(runCalls).toBe(1);
    expect(cache.sets).toBe(1);
    expect(filtered.total_matched).toBe(5);
    expect(filtered.stores.map((s) => s.store_code)).toEqual(expectedOrder.filter((c) => ['SYN-S-01', 'SYN-S-02', 'SYN-S-03', 'SYN-S-04', 'SYN-S-05'].includes(c)));
    expect(filtered.stores.map((s) => s.store_code)).toEqual(['SYN-S-02', 'SYN-S-03', 'SYN-S-04', 'SYN-S-05', 'SYN-S-01']);

    // 命中缓存后不得再读 manifest/全表摘要：删除文件仍可翻页；清除缓存后才失败
    const manifestPath = join(snapshotDir, 'manifest.json');
    const manifestBytes = readFileSync(manifestPath);
    rmSync(manifestPath);
    const afterRemoval = call({ snapshot_id: snapshotId, limit: 10, offset: 0 });
    expect(afterRemoval.returned_count).toBe(10);
    expect(runCalls).toBe(1);
    cache.clear();
    expect(() => call({ snapshot_id: snapshotId, limit: 10, offset: 0 })).toThrow();
    writeFileSync(manifestPath, manifestBytes);
    cache.clear();

    // 只缓存门店级汇总，不含会员行
    expect(JSON.stringify([...cache.map.values()])).not.toMatch(/member_key|mk_[0-9a-f]{64}/i);
  });

  it('缓存 key 按 permit/window/run/manifest 作用域隔离，不清缓存也不复用', () => {
    const { snapshotsDir, snapshotId } = makeSnapshot();
    const cache = countingCache();
    const env = { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir };
    let runCalls = 0;
    const run = () => { runCalls += 1; return rows(); };
    const call = (prof: MonthlyProfile) => searchRecallStores({
      contract, env, query: { snapshot_id: snapshotId, limit: 10, offset: 0 } as never,
      runDuckDbQuery: run, profileLoader: () => prof, storeSearchCache: cache as never,
    });
    const profileA = acceptanceProfile(snapshotId, 'a'.repeat(64));
    const base = acceptanceProfile(snapshotId, 'a'.repeat(64));
    const variants: ReadonlyArray<readonly [string, MonthlyProfile]> = [
      ['permit', acceptanceProfile(snapshotId, 'b'.repeat(64))],
      ['window', { ...base, acceptance: { ...base.acceptance!, window_id: 'WIN-ONLY' } } as MonthlyProfile],
      ['run', { ...base, acceptance: { ...base.acceptance!, run_id: 'RUN-ONLY' } } as MonthlyProfile],
      ['manifest', { ...base, snapshot: { ...base.snapshot, manifest_sha256: 'manifest-only' } } as MonthlyProfile],
    ];

    call(profileA);
    expect(runCalls).toBe(1);
    expect(cache.sets).toBe(1);
    expect(cache.map.size).toBe(1);

    for (const [label, prof] of variants) {
      const before = { runCalls, sets: cache.sets, size: cache.map.size };
      call(prof);
      expect(runCalls, label).toBe(before.runCalls + 1);
      expect(cache.sets, label).toBe(before.sets + 1);
      expect(cache.map.size, label).toBe(before.size + 1);
      call(prof);
      expect(runCalls, `${label} repeat`).toBe(before.runCalls + 1);
      expect(cache.sets, `${label} repeat`).toBe(before.sets + 1);
      expect(cache.map.size, `${label} repeat`).toBe(before.size + 1);
    }
  });

  it('未注入缓存（通用/日常入口）保持每次读取原行为', () => {
    const { snapshotsDir, snapshotId } = makeSnapshot();
    const profile = acceptanceProfile(snapshotId);
    const env = { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir };
    let runCalls = 0;
    const run = () => { runCalls += 1; return rows(); };
    for (let i = 0; i < 2; i += 1) {
      searchRecallStores({ contract, env, query: { snapshot_id: snapshotId, limit: 10, offset: 0 } as never, runDuckDbQuery: run, profileLoader: () => profile });
    }
    expect(runCalls).toBe(2);
  });
});
