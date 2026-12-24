import { execFileSync } from 'node:child_process';
import { constants as fsConstants, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createParquetRecallAdapter, readSnapshotManifest } from './recall-parquet-adapter.js';
import { openRecallStore } from '@ao/core';
import { createRecallUpstreamTools } from '../upstream/recall-tools.js';
import { createRecallRuntimeTools } from './recall-tools.js';
import { loadMonthlyProfile } from '../upstream/recall-monthly.js';
import { createSyntheticUpstreamProvider } from '../upstream/synthetic.js';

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
const describeReal = hasReal ? describe : describe.skip;

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function findStandardStores(): { clean: string; conflict: string; empty: string } {
  const py = `
import duckdb, json, sys
root = sys.argv[1]
con = duckdb.connect()
con.execute("SET enable_progress_bar=false")
con.execute(f"CREATE VIEW fact AS SELECT member_key, stat_month FROM read_parquet('{root}/fact_member_monthly_active.parquet')")
con.execute(f"CREATE VIEW dim AS SELECT member_key, CAST(first_order_date AS DATE) AS fo_date, latest_service_store_code AS store FROM read_parquet('{root}/dim_member_profile.parquet')")
con.execute(f"CREATE VIEW shops AS SELECT DISTINCT shop_code AS store FROM read_parquet('{root}/dim_shop.parquet')")
q = """
WITH ma AS (SELECT f.member_key, MIN(f.stat_month) earliest_active, strftime(d.fo_date,'%Y-%m') fo_month, d.store
            FROM fact f JOIN dim d ON d.member_key=f.member_key GROUP BY f.member_key, d.fo_date, d.store),
     act AS (SELECT DISTINCT m.member_key, m.earliest_active, m.fo_month, m.store
             FROM fact f JOIN ma m ON m.member_key=f.member_key WHERE f.stat_month='2026-11'),
     per AS (SELECT s.store AS store, COUNT(a.member_key) active,
               COUNT(*) FILTER (WHERE a.earliest_active < a.fo_month) early,
               COUNT(*) FILTER (WHERE a.fo_month >= '2024-01' AND a.fo_month < a.earliest_active) gap
             FROM shops s LEFT JOIN act a ON a.store = s.store GROUP BY s.store)
SELECT store, active, early, gap FROM per
"""
rows = con.execute(q).fetchall()
clean = sorted([r for r in rows if r[1] >= 200 and r[2] == 0 and r[3] == 0], key=lambda r: -r[1])
conflict = sorted([r for r in rows if r[1] >= 20 and (r[2] > 0 or r[3] > 0)], key=lambda r: -r[1])
empty = sorted([r for r in rows if r[1] == 0], key=lambda r: r[0])
print(json.dumps({
  "clean": clean[0][0] if clean else None,
  "conflict": conflict[0][0] if conflict else None,
  "empty": empty[0][0] if empty else None,
}))
`;
  const out = execFileSync(realEnv.AO_DUCKDB_PYTHON!, ['-c', py, `${realEnv.AO_RECALL_SNAPSHOTS_DIR}/SNAP-202611-002`], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: 120000,
  });
  const parsed = JSON.parse(out) as { clean: string | null; conflict: string | null; empty: string | null };
  expect(parsed.clean).not.toBeNull();
  expect(parsed.conflict).not.toBeNull();
  expect(parsed.empty).not.toBeNull();
  return { clean: parsed.clean as string, conflict: parsed.conflict as string, empty: parsed.empty as string };
}

describeReal('G03-WB-01 第一阶段真实数据永久回归（需真实资格 env）', () => {
  it('缩短展示起点也不能绕过冲突分店阻断（full_coverage_guard 回归）', () => {
    const conflictStore = findStandardStores().conflict;
    const adapter = createParquetRecallAdapter({
      snapshotsDir: realEnv.AO_RECALL_SNAPSHOTS_DIR!,
      env: realEnv,
      pythonBin: realEnv.AO_DUCKDB_PYTHON!,
    });
    for (const startMonth of ['2026-11', '2026-10', '2024-01']) {
      expect(() => adapter.queryOriginMatrix({
        snapshotId: 'SNAP-202611-002',
        startMode: 'fixed',
        startMonth,
        analysisMonths: ['2026-11'],
        storeCodes: [conflictStore],
        excludedMemberKeys: [],
      }), startMonth).toThrow(expect.objectContaining({ code: 'FIRST_ORDER_CONFLICT_BLOCKED' }));
    }
  }, 180000);

  it('002 三表摘要校验生效：manifest 字节正确但表字节不符即拒绝', () => {
    const root = makeTempDir('ao-live-tables-');
    const snapshotsDir = join(root, 'snapshots');
    const snapDir = join(snapshotsDir, 'SNAP-202611-002');
    mkdirSync(snapDir, { recursive: true });
    const realManifest = readFileSync(
      join(realEnv.AO_RECALL_SNAPSHOTS_DIR!, 'SNAP-202611-002', 'manifest.json'),
    );
    writeFileSync(join(snapDir, 'manifest.json'), realManifest);
    const parsed = JSON.parse(realManifest.toString('utf8')) as {
      tables: Record<string, { file: string; bytes: number }>;
    };
    for (const table of Object.values(parsed.tables)) {
      const path = join(snapDir, table.file);
      writeFileSync(path, '');
      // 稀疏文件：字节数与 manifest 完全一致、内容为全零，确保走到表内容 SHA-256 比对而非先被大小校验拦下。
      truncateSync(path, table.bytes);
    }
    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-202611-002', realEnv)).toThrow(
      /缺少有效的来源、版本或摘要凭据/,
    );
  });

  it('资格附件固定摘要钉住：交接根内追加 1 字节仍拒绝（先于内容校验）', () => {
    const tempRoot = makeTempDir('ao-live-qual-pin-');
    const realQualPath = realEnv.AO_RECALL_QUALIFICATION_PATH!;
    const relQual = 'G03-WB-01-第一阶段/DOA/recall-002-readonly.json';
    const qualification = JSON.parse(readFileSync(realQualPath, 'utf8')) as {
      identity_gap: { evidence: Record<string, string> };
    };
    for (const rel of Object.keys(qualification.identity_gap.evidence)) {
      const dst = join(tempRoot, rel);
      mkdirSync(dirname(dst), { recursive: true });
      writeFileSync(dst, readFileSync(join(realEnv.AO_G03_HANDOVER_ROOT!, rel)));
    }
    const dstQual = join(tempRoot, relQual);
    mkdirSync(dirname(dstQual), { recursive: true });
    writeFileSync(dstQual, `${readFileSync(realQualPath, 'utf8')} `);
    expect(() => loadMonthlyProfile({
      ...realEnv,
      AO_G03_HANDOVER_ROOT: tempRoot,
      AO_RECALL_QUALIFICATION_PATH: dstQual,
    })).toThrow(/月度 002 资格、契约、快照或知识证据不匹配/);
  });

  it('002 manifest 摘要钉住：追加 1 字节的同内容 manifest 仍拒绝', () => {
    const root = makeTempDir('ao-live-manifest-pin-');
    const snapshotsDir = join(root, 'snapshots');
    const snapDir = join(snapshotsDir, 'SNAP-202611-002');
    mkdirSync(snapDir, { recursive: true });
    const realDir = join(realEnv.AO_RECALL_SNAPSHOTS_DIR!, 'SNAP-202611-002');
    const realManifest = readFileSync(join(realDir, 'manifest.json'));
    writeFileSync(join(snapDir, 'manifest.json'), Buffer.concat([realManifest, Buffer.from(' ')]));
    for (const file of ['fact_member_monthly_active.parquet', 'dim_member_profile.parquet', 'dim_shop.parquet']) {
      // COPYFILE_FICLONE（本机回退普通复制），只读打开源文件，不创建硬链接、不触碰上游 inode/ctime/nlink。
      copyFileSync(join(realDir, file), join(snapDir, file), fsConstants.COPYFILE_FICLONE);
    }
    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-202611-002', realEnv)).toThrow(
      /缺少有效的来源、版本或摘要凭据/,
    );
  });

  it('DKA 知识有效期边界：2026-12-13 拒绝、2026-12-14 放行、2027-12-14 拒绝', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-13T15:59:00.000Z'));
      expect(() => loadMonthlyProfile(realEnv)).toThrow(/月度 002 资格、契约、快照或知识证据不匹配/);
      vi.setSystemTime(new Date('2026-12-13T16:00:00.000Z'));
      expect(() => loadMonthlyProfile(realEnv)).not.toThrow();
      vi.setSystemTime(new Date('2027-12-13T15:59:00.000Z'));
      expect(() => loadMonthlyProfile(realEnv)).not.toThrow();
      vi.setSystemTime(new Date('2027-12-13T16:00:00.000Z'));
      expect(() => loadMonthlyProfile(realEnv)).toThrow(/月度 002 资格、契约、快照或知识证据不匹配/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('门店范围边界：空/空白/未知/混合编码拒绝且不落报告，范围文字由服务端生成，冲突分店阻断', async () => {
    const samples = findStandardStores();
    const dir = makeTempDir('ao-live-scope-');
    const delivery = join(dir, 'delivery');
    const exportDir = join(dir, 'exports');
    mkdirSync(delivery, { recursive: true });
    mkdirSync(exportDir, { recursive: true });
    const dbPath = join(dir, 'runtime.sqlite');
    const env = {
      ...realEnv,
      AO_RUNTIME_DB_PATH: dbPath,
      AO_RECALL_DELIVERY_DIR: delivery,
      AO_RECALL_EXPORT_DIR: exportDir,
      AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18799',
    };
    const store = openRecallStore(dbPath);
    try {
      const tools = createRecallRuntimeTools({
        runtimeContext: {
          bundleSource: {} as never,
          getStore: () => {
            throw new Error('unused');
          },
        },
        getRecallStore: () => store,
        env,
      });
      const originTool = tools.find((t) => t.name === 'ao_recall_origin_matrix')!;
      const dormantTool = tools.find((t) => t.name === 'ao_recall_dormant_pool')!;
      const reportTool = tools.find((t) => t.name === 'ao_recall_diagnosis_report')!;
      const baseOrigin = { snapshot_id: 'SNAP-202611-002', start_mode: 'fixed', start_month: '2024-01', analysis_months: ['2026-11'] };
      const baseDormant = { snapshot_id: 'SNAP-202611-002', stat_month: '2026-11' };
      const baseReport = { snapshot_id: 'SNAP-202611-002', stat_month: '2026-11', start_mode: 'fixed', start_month: '2024-01' };
      const errorOf = (res: Awaited<ReturnType<typeof originTool.handler>>) =>
        (res.output as { error?: { code?: string; message?: string } }).error;

      for (const [label, codes] of [
        ['empty', []],
        ['blank', ['   ']],
        ['unknown', ['UNKNOWN-STORE-CODE-XYZ']],
        ['mixed', [samples.clean, 'UNKNOWN-STORE-CODE-XYZ']],
      ] as const) {
        for (const [name, tool, base] of [
          ['origin', originTool, baseOrigin],
          ['dormant', dormantTool, baseDormant],
          ['report', reportTool, baseReport],
        ] as const) {
          const res = await tool.handler({ ...base, store_codes: [...codes] });
          expect(res.ok, `${name}:${label}`).toBe(false);
        }
      }
      expect(readdirSync(delivery)).toEqual([]);

      const scopeLabelRejected = await reportTool.handler({ ...baseReport, store_codes: [samples.clean], scope_label: '虚构分店' });
      expect(scopeLabelRejected.ok).toBe(false);
      expect(errorOf(scopeLabelRejected)?.message ?? '').toContain('不支持参数');
      const unmatchedRejected = await reportTool.handler({ ...baseReport, store_codes: [samples.clean], unmatched_geo_store_count: 3 });
      expect(unmatchedRejected.ok).toBe(false);
      expect(errorOf(unmatchedRejected)?.message ?? '').toContain('不支持参数');

      const originClean = await originTool.handler({ ...baseOrigin, store_codes: [samples.clean] });
      expect(originClean.ok, JSON.stringify(errorOf(originClean))).toBe(true);
      const cleanRow = (originClean.output as { data: { rows: { total_members: number; identity_gap?: unknown }[] } }).data.rows[0]!;
      expect(cleanRow.total_members).toBeGreaterThan(0);
      expect(cleanRow.identity_gap).toBeUndefined();

      const dormantClean = await dormantTool.handler({ ...baseDormant, store_codes: [samples.clean] });
      expect(dormantClean.ok, JSON.stringify(errorOf(dormantClean))).toBe(true);
      const cleanPool = (dormantClean.output as { data: { total_members: number; pending_review_count: number; pools: { current_pool_count: number }[] } }).data;
      expect(cleanPool.pools.reduce((acc, p) => acc + p.current_pool_count, 0) + cleanPool.pending_review_count)
        .toBe(cleanPool.total_members);

      const reportClean = await reportTool.handler({ ...baseReport, store_codes: [samples.clean] });
      expect(reportClean.ok, JSON.stringify(errorOf(reportClean))).toBe(true);
      const cleanReportData = (reportClean.output as { data: { scope_label: string; report_html_path: string } }).data;
      expect(cleanReportData.scope_label).toBe('已选 1 家门店');
      const cleanHtml = readFileSync(cleanReportData.report_html_path, 'utf8');
      expect(cleanHtml).toContain('已选 1 家门店');
      expect(cleanHtml).not.toContain('0 家门店');
      expect(cleanHtml).not.toContain('虚构分店');
      expect(cleanHtml).toContain('部分历史门店缺少标准省市标签');

      const originEmpty = await originTool.handler({ ...baseOrigin, store_codes: [samples.empty] });
      expect(originEmpty.ok, JSON.stringify(errorOf(originEmpty))).toBe(true);
      const emptyRow = (originEmpty.output as { data: { rows: { total_members: number }[] } }).data.rows[0]!;
      expect(emptyRow.total_members).toBe(0);

      for (const startMonth of ['2024-01', '2026-11']) {
        const blocked = await originTool.handler({ ...baseOrigin, start_month: startMonth, store_codes: [samples.conflict] });
        expect(blocked.ok, startMonth).toBe(false);
        expect(errorOf(blocked)?.code).toBe('FIRST_ORDER_CONFLICT_BLOCKED');
        const reportBlocked = await reportTool.handler({ ...baseReport, start_month: startMonth, store_codes: [samples.conflict] });
        expect(reportBlocked.ok, startMonth).toBe(false);
        expect(errorOf(reportBlocked)?.code).toBe('FIRST_ORDER_CONFLICT_BLOCKED');
      }
      expect(readdirSync(delivery).length).toBe(1);

      const dormantConflict = await dormantTool.handler({ ...baseDormant, store_codes: [samples.conflict] });
      expect(dormantConflict.ok, JSON.stringify(errorOf(dormantConflict))).toBe(true);
      const conflictPool = (dormantConflict.output as { data: { total_members: number; pending_review_count: number; pools: { current_pool_count: number }[] } }).data;
      expect(conflictPool.pools.reduce((acc, p) => acc + p.current_pool_count, 0) + conflictPool.pending_review_count)
        .toBe(conflictPool.total_members);
    } finally {
      store.close();
    }
  }, 300000);

  it('DKA 规则摘录在真实契约环境下受资格默认拒绝约束', async () => {
    const provider = createSyntheticUpstreamProvider();
    const goodTools = createRecallUpstreamTools(provider, realEnv);
    const good = await goodTools.find((t) => t.name === 'dka_get_recall_rules')!.handler({
      topic: 'origin_matrix',
    });
    expect(good.ok, JSON.stringify(good.output).slice(0, 200)).toBe(true);

    const dir = makeTempDir('ao-live-dka-');
    const tampered = join(dir, 'tampered-qualification.json');
    writeFileSync(tampered, `${readFileSync(realEnv.AO_RECALL_QUALIFICATION_PATH!, 'utf8')} `);
    for (const env of [
      { ...realEnv, AO_RECALL_QUALIFICATION_PATH: tampered },
      { ...realEnv, AO_RECALL_QUALIFICATION_PATH: undefined },
    ]) {
      const tools = createRecallUpstreamTools(provider, env);
      const res = await tools.find((t) => t.name === 'dka_get_recall_rules')!.handler({
        topic: 'origin_matrix',
      });
      expect(res.ok).toBe(false);
      const output = res.output as { error?: { code?: string; message?: string } };
      expect(output.error?.code).toBe('UPSTREAM_INPUT_INVALID');
      expect(output.error?.message ?? '').toContain('资格校验未通过');
    }
  });
});
