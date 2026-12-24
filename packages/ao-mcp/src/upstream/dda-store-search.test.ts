import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AO_DUCKDB_PYTHON_ENV, AO_RECALL_SNAPSHOTS_DIR_ENV } from '../runtime/recall-parquet-adapter.js';
import { searchRecallStores } from './dda-store-search.js';
import { createRecallUpstreamTools } from './recall-tools.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createSnapshotStubDir(options: { readonly withDimShop?: boolean; readonly escapeDimShop?: boolean } = {}): {
  readonly snapshotsDir: string;
  readonly snapshotId: string;
  readonly snapshotDir: string;
} {
  const snapshotsDir = mkdtempSync(join(tmpdir(), 'ao-dda-stores-'));
  tempDirs.push(snapshotsDir);
  const snapshotId = 'SNAP-TEST-STORES-01';
  const snapshotDir = join(snapshotsDir, snapshotId);
  mkdirSync(snapshotDir, { recursive: true });
  writeFileSync(
    join(snapshotDir, 'manifest.json'),
    JSON.stringify({
      snapshot_id: snapshotId,
      synthetic: true,
      contract_version: '1.1.0',
      coverage_min_month: '2026-01',
      coverage_max_month: '2026-11',
      quality_result: {
        gate: { passed: true, baseline_rate: 0.0002 },
        reconciliation: { status: 'PASS' },
        totals: { anomaly_rate: 0.0002 },
      },
    }),
    'utf8',
  );
  writeFileSync(join(snapshotDir, 'fact_member_monthly_active.parquet'), 'stub-fact', 'utf8');
  writeFileSync(join(snapshotDir, 'dim_member_profile.parquet'), 'stub-dim', 'utf8');
  if (options.withDimShop) {
    writeFileSync(join(snapshotDir, 'dim_shop.parquet'), 'stub-shop', 'utf8');
  }
  if (options.escapeDimShop) {
    const outsideDir = mkdtempSync(join(tmpdir(), 'ao-escape-shop-'));
    tempDirs.push(outsideDir);
    const outsideFile = join(outsideDir, 'outside.parquet');
    writeFileSync(outsideFile, 'outside', 'utf8');
    try {
      symlinkSync(outsideFile, join(snapshotDir, 'dim_shop.parquet'));
    } catch {
      // 某些平台禁止创建 symlink 时忽略；测试按是否存在链接决定断言
    }
  }
  return { snapshotsDir, snapshotId, snapshotDir };
}

function detectDuckDbPython(): string | null {
  const pyBin = process.env[AO_DUCKDB_PYTHON_ENV]?.trim() || 'python3';
  try {
    execFileSync(pyBin, ['-c', 'import duckdb'], { stdio: 'ignore' });
    return pyBin;
  } catch {
    return null;
  }
}

describe('dda_search_stores 只读门店检索工具（R6.3 / #48）', () => {
  const contract = createSyntheticUpstreamProvider().contract;

  it('内置合成模式：支持省/市行政后缀归一化、关键词、编码筛选与 limit 截断', () => {
    const sh = searchRecallStores({ contract, env: {}, query: { city: '上海市' } });
    expect(sh.source).toBe('synthetic');
    expect(sh.read_only).toBe(true);
    expect(sh.geo_match_mode).toBe('standard_geo');
    expect(sh.dim_shop_present).toBe(true);
    expect(sh.manual_review_required).toBe(false);
    expect(sh.total_matched).toBe(2);
    expect(sh.stores.map((s) => s.store_code)).toEqual(['SHOP-SYN-SH-03', 'SHOP-SYN-SH-04']);

    const limited = searchRecallStores({ contract, env: {}, query: { city: '上海', limit: 1 } });
    expect(limited.total_matched).toBe(2);
    expect(limited.returned_count).toBe(1);
    expect(limited.truncated).toBe(true);

    const yn = searchRecallStores({ contract, env: {}, query: { province: '云南' } });
    expect(yn.stores.map((s) => s.store_code)).toEqual(['SHOP-SYN-KM-01']);

    const byCodes = searchRecallStores({
      contract,
      env: {},
      query: { store_codes: ['shop-syn-cd-02', 'SHOP-SYN-HZ-05'] },
    });
    expect(byCodes.stores.map((s) => s.store_code)).toEqual(['SHOP-SYN-CD-02', 'SHOP-SYN-HZ-05']);
  });

  it('真实快照无 dim_shop.parquet 时自动降级为 name_keyword_fallback、强制标注人工复核并脱敏 PII', () => {
    const { snapshotsDir } = createSnapshotStubDir({ withDimShop: false });
    const leakedMk = `mk_${'c'.repeat(64)}`;
    const res = searchRecallStores({
      contract,
      env: { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
      query: { city: '上海市' },
      runDuckDbQuery: (req) => {
        expect(req.dimShopPath).toBeNull();
        return [
          {
            store_code: 'S-SH-01',
            store_name: `上海南京路店 ${leakedMk} 13812345678`,
            province: null,
            city: null,
            city_tier: null,
            region: null,
            store_status: null,
            business_status: null,
            member_count: 320,
          },
          {
            store_code: 'S-KM-01',
            store_name: '昆明南屏街店',
            province: null,
            city: null,
            city_tier: null,
            region: null,
            store_status: null,
            business_status: null,
            member_count: 210,
          },
        ];
      },
    });

    expect(res.source).toBe('synthetic');
    expect(res.geo_match_mode).toBe('name_keyword_fallback');
    expect(res.dim_shop_present).toBe(false);
    expect(res.geo_unmatched_store_count).toBe(2);
    expect(res.manual_review_required).toBe(true);
    expect(res.match_notice).toContain('name_keyword_fallback');
    expect(res.stores).toHaveLength(1);
    expect(res.stores[0]!.store_code).toBe('S-SH-01');
    expect(res.stores[0]!.store_name).not.toContain(leakedMk);
    expect(res.stores[0]!.store_name).not.toContain('13812345678');
    expect(res.stores[0]!.store_name).toContain('[REDACTED_KEY]');
    expect(res.stores[0]!.store_name).toContain('[REDACTED_PHONE]');
  });

  it('真实快照含 dim_shop.parquet 时启用 standard_geo 精确筛选，并在部分未匹配时保留门店且披露风险', () => {
    const { snapshotsDir } = createSnapshotStubDir({ withDimShop: true });
    const fullMatched = searchRecallStores({
      contract,
      env: { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
      query: { city: '上海市' },
      runDuckDbQuery: (req) => {
        expect(req.dimShopPath).not.toBeNull();
        return [
          {
            store_code: 'S-SH-WAITAN',
            store_name: '外滩一号专柜',
            province: '上海市',
            city: '上海市',
            city_tier: '一线',
            region: '黄浦区',
            store_status: 'open',
            business_status: 'active',
            member_count: 450,
          },
          {
            store_code: 'S-NJ-ROAD',
            store_name: '南京上海路店',
            province: '江苏省',
            city: '南京市',
            city_tier: '新一线',
            region: '鼓楼区',
            store_status: 'open',
            business_status: 'active',
            member_count: 300,
          },
        ];
      },
    });

    expect(fullMatched.source).toBe('synthetic');
    expect(fullMatched.geo_match_mode).toBe('standard_geo');
    expect(fullMatched.dim_shop_present).toBe(true);
    expect(fullMatched.geo_unmatched_store_count).toBe(0);
    expect(fullMatched.manual_review_required).toBe(false);
    expect(fullMatched.stores.map((s) => s.store_code)).toEqual(['S-SH-WAITAN']);

    // 部分覆盖（类似 DDA 47.6% 覆盖场景）：按城市筛时披露未匹配数并置 manual_review_required=true；按编码查仍可召回未匹配店
    const partialRows = [
      {
        store_code: 'S-SH-WAITAN',
        store_name: '外滩一号专柜',
        province: '上海市',
        city: '上海市',
        city_tier: '一线',
        region: null,
        store_status: 'open',
        business_status: 'active',
        member_count: 450,
      },
      {
        store_code: 'S-EZR-ONLY',
        store_name: 'EZR 未入渠门店',
        province: null,
        city: null,
        city_tier: null,
        region: null,
        store_status: null,
        business_status: null,
        member_count: 180,
      },
    ];
    const partialByCity = searchRecallStores({
      contract,
      env: { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
      query: { city: '上海市' },
      runDuckDbQuery: () => partialRows,
    });
    expect(partialByCity.geo_match_mode).toBe('standard_geo');
    expect(partialByCity.geo_unmatched_store_count).toBe(1);
    expect(partialByCity.manual_review_required).toBe(true);
    expect(partialByCity.match_notice).toContain('1 家门店未匹配到标准省市');
    expect(partialByCity.stores.map((s) => s.store_code)).toEqual(['S-SH-WAITAN']);

    const partialByCode = searchRecallStores({
      contract,
      env: { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
      query: { store_codes: ['S-EZR-ONLY'] },
      runDuckDbQuery: () => partialRows,
    });
    expect(partialByCode.geo_unmatched_store_count).toBe(1);
    expect(partialByCode.manual_review_required).toBe(false);
    expect(partialByCode.stores.map((s) => s.store_code)).toEqual(['S-EZR-ONLY']);
  });

  it('Fail-Closed：未知快照、越界 limit、空白关键词、非法参数、写意图与越界符号链接一律阻断', async () => {
    expect(() =>
      searchRecallStores({ contract, env: {}, query: { snapshot_id: 'SNAP-SYN-RECALL-UNKNOWN' } }),
    ).toThrow(/未找到快照/);
    expect(() =>
      searchRecallStores({ contract, env: {}, query: { snapshot_id: 'SNAP-NONEXISTENT' } }),
    ).toThrow(/未找到快照/);
    expect(() => searchRecallStores({ contract, env: {}, query: { keyword: '   ' } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { keyword: 'k'.repeat(81) } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { city: 'c'.repeat(41) } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { limit: 0 } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { limit: 201 } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { limit: 10.5 } })).toThrow();
    expect(() => searchRecallStores({ contract, env: {}, query: { store_codes: [] } })).toThrow();

    const { snapshotsDir, snapshotDir } = createSnapshotStubDir({ escapeDimShop: true });
    let hasSymlink = false;
    try {
      hasSymlink = lstatSync(join(snapshotDir, 'dim_shop.parquet')).isSymbolicLink();
    } catch {
      hasSymlink = false;
    }
    if (hasSymlink) {
      expect(() =>
        searchRecallStores({
          contract,
          env: { AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
          query: {},
          runDuckDbQuery: () => [],
        }),
      ).toThrow(/符号链接越界/);
    }

    const tools = createRecallUpstreamTools(createSyntheticUpstreamProvider(), {});
    const searchTool = tools.find((t) => t.name === 'dda_search_stores')!;
    const extraErr = await searchTool.handler({ extra_field: 1 });
    expect(extraErr.ok).toBe(false);
    const writeErr = await searchTool.handler({ mode: 'write', city: '上海' });
    expect(writeErr.ok).toBe(false);
    expect(JSON.stringify(writeErr.output)).toContain('UPSTREAM_WRITE_DENIED');

    // snapshot_id 含手机号或 mk_<64hex> 时一律收敛为 UPSTREAM_ENTITY_NOT_FOUND 并脱敏
    const leakedPhoneSnap = await searchTool.handler({ snapshot_id: 'SNAP-13800138000' });
    expect(leakedPhoneSnap.ok).toBe(false);
    expect(JSON.stringify(leakedPhoneSnap.output)).toContain('UPSTREAM_ENTITY_NOT_FOUND');
    expect(JSON.stringify(leakedPhoneSnap.output)).not.toContain('13800138000');

    const leakedMk = `mk_${'f'.repeat(64)}`;
    const leakedMkSnap = await searchTool.handler({ snapshot_id: `SNAP-${leakedMk}` });
    expect(leakedMkSnap.ok).toBe(false);
    expect(JSON.stringify(leakedMkSnap.output)).toContain('UPSTREAM_ENTITY_NOT_FOUND');
    expect(JSON.stringify(leakedMkSnap.output)).not.toContain(leakedMk);
  });

  const duckDbPy = detectDuckDbPython();
  it.skipIf(duckDbPy === null)(
    '真 DuckDB 引擎实测：无 dim_shop 名称降级聚合 + 有 dim_shop 标准省市检索，输出零 member_key',
    () => {
      const snapshotsDir = mkdtempSync(join(tmpdir(), 'ao-dda-duckdb-'));
      tempDirs.push(snapshotsDir);
      const snapshotId = 'SNAP-DUCK-STORE-01';
      const snapDir = join(snapshotsDir, snapshotId);
      mkdirSync(snapDir, { recursive: true });
      writeFileSync(
        join(snapDir, 'manifest.json'),
        JSON.stringify({
          snapshot_id: snapshotId,
          synthetic: true,
          contract_version: '1.1.0',
          coverage_min_month: '2026-01',
          coverage_max_month: '2026-11',
          quality_result: {
            gate: { passed: true, baseline_rate: 0.0002 },
            reconciliation: { status: 'PASS' },
            totals: { anomaly_rate: 0.0002 },
          },
        }),
        'utf8',
      );

      const mk1 = `mk_${'1'.repeat(64)}`;
      const mk2 = `mk_${'2'.repeat(64)}`;
      const mk3 = `mk_${'3'.repeat(64)}`;
      const mk4 = `mk_${'4'.repeat(64)}`;

      // 生成合成 fact & dim parquet（无 dim_shop，含 1 家仅出现在会员表的未入渠门店 S-EZR-ONLY-99）
      execFileSync(
        duckDbPy!,
        [
          '-c',
          `
import duckdb, sys
snap = sys.argv[1]
con = duckdb.connect()
con.execute("""
  COPY (
    SELECT 'mk_1' AS member_key, '2026-11' AS stat_month
    WHERE 1=0
  ) TO ? (FORMAT PARQUET)
""", [snap + "/fact_member_monthly_active.parquet"])
con.execute("""
  COPY (
    SELECT * FROM (VALUES
      ('${mk1}', DATE '2026-05-01', 'S-SH-01', '上海静安旗舰店', '2026-11', 'B1', '${snapshotId}', 'v1'),
      ('${mk2}', DATE '2026-04-01', 'S-SH-01', '上海静安旗舰店', '2026-11', 'B1', '${snapshotId}', 'v1'),
      ('${mk3}', DATE '2026-03-01', 'S-WT-02', '外滩一号专柜', '2026-11', 'B1', '${snapshotId}', 'v1'),
      ('${mk4}', DATE '2026-02-01', 'S-EZR-ONLY-99', 'EZR专享历史店', '2026-11', 'B1', '${snapshotId}', 'v1')
    ) AS t(member_key, first_order_date, latest_service_store_code, latest_service_store_name, latest_active_month, source_batch_id, snapshot_id, mapping_version)
  ) TO ? (FORMAT PARQUET)
""", [snap + "/dim_member_profile.parquet"])
`,
          snapDir,
        ],
        { stdio: 'pipe' },
      );

      // Subtest A：无 dim_shop.parquet -> name_keyword_fallback
      const fallback = searchRecallStores({
        contract,
        env: {
          AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir,
          [AO_DUCKDB_PYTHON_ENV]: duckDbPy!,
        },
        query: { snapshot_id: snapshotId, city: '上海市' },
      });
      expect(fallback.source).toBe('synthetic');
      expect(fallback.geo_match_mode).toBe('name_keyword_fallback');
      expect(fallback.dim_shop_present).toBe(false);
      expect(fallback.geo_unmatched_store_count).toBe(3);
      expect(fallback.manual_review_required).toBe(true);
      expect(fallback.stores).toEqual([
        {
          store_code: 'S-SH-01',
          store_name: '上海静安旗舰店',
          province: null,
          city: null,
          city_tier: null,
          region: null,
          store_status: null,
          business_status: null,
          member_count: 2,
        },
      ]);
      expect(JSON.stringify(fallback)).not.toContain('mk_');

      // Subtest B：补充 DDA 1.2.0 同构 dim_shop.parquet（shop_code/shop_name/province/city/city_tier/store_status/business_status/snapshot_id，部分覆盖）
      execFileSync(
        duckDbPy!,
        [
          '-c',
          `
import duckdb, sys
snap = sys.argv[1]
con = duckdb.connect()
con.execute("""
  COPY (
    SELECT * FROM (VALUES
      ('S-SH-01', '上海静安旗舰店', '上海市', '上海市', '一线', 'open', 'active', '${snapshotId}'),
      ('S-WT-02', '外滩一号专柜', '上海市', '上海市', '一线', 'open', 'active', '${snapshotId}')
    ) AS t(shop_code, shop_name, province, city, city_tier, store_status, business_status, snapshot_id)
  ) TO ? (FORMAT PARQUET)
""", [snap + "/dim_shop.parquet"])
`,
          snapDir,
        ],
        { stdio: 'pipe' },
      );

      const standardPartial = searchRecallStores({
        contract,
        env: {
          AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir,
          [AO_DUCKDB_PYTHON_ENV]: duckDbPy!,
        },
        query: { snapshot_id: snapshotId, city: '上海市' },
      });
      expect(standardPartial.source).toBe('synthetic');
      expect(standardPartial.geo_match_mode).toBe('standard_geo');
      expect(standardPartial.dim_shop_present).toBe(true);
      expect(standardPartial.geo_unmatched_store_count).toBe(1);
      expect(standardPartial.manual_review_required).toBe(true);
      expect(standardPartial.match_notice).toContain('1 家门店未匹配到标准省市');
      expect(standardPartial.stores).toEqual([
        {
          store_code: 'S-SH-01',
          store_name: '上海静安旗舰店',
          province: '上海市',
          city: '上海市',
          city_tier: '一线',
          region: null,
          store_status: 'open',
          business_status: 'active',
          member_count: 2,
        },
        {
          store_code: 'S-WT-02',
          store_name: '外滩一号专柜',
          province: '上海市',
          city: '上海市',
          city_tier: '一线',
          region: null,
          store_status: 'open',
          business_status: 'active',
          member_count: 1,
        },
      ]);

      // FULL OUTER JOIN 保留仅存在于 dim_member_profile 的 S-EZR-ONLY-99
      const ezrOnly = searchRecallStores({
        contract,
        env: {
          AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir,
          [AO_DUCKDB_PYTHON_ENV]: duckDbPy!,
        },
        query: { snapshot_id: snapshotId, store_codes: ['S-EZR-ONLY-99'] },
      });
      expect(ezrOnly.manual_review_required).toBe(false);
      expect(ezrOnly.stores).toEqual([
        {
          store_code: 'S-EZR-ONLY-99',
          store_name: 'EZR专享历史店',
          province: null,
          city: null,
          city_tier: null,
          region: null,
          store_status: null,
          business_status: null,
          member_count: 1,
        },
      ]);
      expect(JSON.stringify(standardPartial)).not.toContain('mk_');
      expect(JSON.stringify(ezrOnly)).not.toContain('mk_');

      // Subtest C：全量匹配时 geo_unmatched_store_count=0 且 manual_review_required=false
      execFileSync(
        duckDbPy!,
        [
          '-c',
          `
import duckdb, sys
snap = sys.argv[1]
con = duckdb.connect()
con.execute("""
  COPY (
    SELECT * FROM (VALUES
      ('S-SH-01', '上海静安旗舰店', '上海市', '上海市', '一线', 'open', 'active', '${snapshotId}'),
      ('S-WT-02', '外滩一号专柜', '上海市', '上海市', '一线', 'open', 'active', '${snapshotId}'),
      ('S-EZR-ONLY-99', 'EZR专享历史店', '浙江省', '杭州市', '新一线', 'open', 'active', '${snapshotId}')
    ) AS t(shop_code, shop_name, province, city, city_tier, store_status, business_status, snapshot_id)
  ) TO ? (FORMAT PARQUET)
""", [snap + "/dim_shop.parquet"])
`,
          snapDir,
        ],
        { stdio: 'pipe' },
      );

      const standardFull = searchRecallStores({
        contract,
        env: {
          AO_RECALL_SYNTHETIC_FIXTURES: '1', [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir,
          [AO_DUCKDB_PYTHON_ENV]: duckDbPy!,
        },
        query: { snapshot_id: snapshotId, city: '上海市' },
      });
      expect(standardFull.geo_unmatched_store_count).toBe(0);
      expect(standardFull.manual_review_required).toBe(false);
    },
  );
});
