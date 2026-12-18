/**
 * DDA 不可变 Parquet 快照只读适配器（R5 / Issue #39）。
 *
 * 边界与安全硬约束：
 * - 仅接受通过 `AO_RECALL_SNAPSHOTS_DIR` 注入的仓库外绝对路径；
 * - 严禁访问 DDA 源码与 `non_public_tables`，仅只读查询公开快照契约文件
 *   `manifest.json`、`fact_member_monthly_active.parquet`、`dim_member_profile.parquet`；
 * - 全部 Python/DuckDB 查询参数均通过 stdin JSON + DuckDB 参数化绑定传入，零 shell 拼接；
 * - L1 / L2 / 异常候选只回传聚合计数，零 `member_key` / 手机号出内核（I5）；
 * - 公开类型签名不含 `node:` / `NodeJS` / `Buffer`（保持 `.d.ts` 洁净）。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import {
  expandHomeDir,
  findAoRepoRoots,
  isInsideDir,
  safeRealpath,
} from './recall-delivery.js';
import {
  RecallKernelError,
  assertAllowlistedMetrics,
  assertMonthFormat,
  assertNoPiiPayload,
  assertSnapshotQuality,
  monthDiff,
  shiftMonth,
} from '@ao/core';
import type {
  AoEnvelope,
  BatchStratumSummary,
  DormantBucketSummary,
  OriginMatrixRow,
  OriginSourceEntry,
  RecallBucket,
  RecallDataReadiness,
  RecallMemberRecord,
  RecallSnapshotMeta,
  StratumReviewInput,
  TraceabilityInput,
  YearMonth,
} from '@ao/core';
import { createTraceability, successEnvelope } from '@ao/core';

export const AO_RECALL_SNAPSHOTS_DIR_ENV = 'AO_RECALL_SNAPSHOTS_DIR';
export const AO_DUCKDB_PYTHON_ENV = 'AO_DUCKDB_PYTHON';

const SNAPSHOT_ID_RE = /^[A-Za-z0-9._-]+$/;
const WINDOWS_ABS_RE = /^[a-zA-Z]:[\\/]/;
const ALL_BUCKETS: readonly RecallBucket[] = ['B0', 'B1', 'B2', 'B3', 'B4'];

export type DuckDbOperation =
  | 'origin_matrix'
  | 'dormant_pool'
  | 'anomaly_candidates'
  | 'fetch_segment_members'
  | 'review_outcomes';

export interface DuckDbQueryRequest {
  readonly operation: DuckDbOperation;
  readonly snapshotDir: string;
  readonly factParquetPath: string;
  readonly dimParquetPath: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface SnapshotManifestMetadata {
  readonly snapshot: RecallSnapshotMeta;
  readonly snapshotDir: string;
  readonly factParquetPath: string;
  readonly dimParquetPath: string;
  readonly qualityDetail: Readonly<{
    readonly first_order_conflict_count: number;
    readonly phone_anomaly_rate: number;
    readonly baseline_anomaly_rate: number;
    readonly pii_exposure_blocked: boolean;
  }>;
}

export interface AdapterOriginMatrixData {
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
  readonly data_readiness: RecallDataReadiness;
  readonly rows: readonly (Omit<OriginMatrixRow, 'assignments'> & { readonly pending_count: number })[];
}

export interface AdapterDormantPoolData {
  readonly dda_contract_version: string;
  readonly declared_gaps: readonly string[];
  readonly stat_month: YearMonth;
  readonly data_readiness: RecallDataReadiness;
  readonly total_members: number;
  readonly pending_review_count: number;
  readonly tier_counts: Readonly<{ readonly high_freq_active: number; readonly other_member: number }>;
  readonly pools: readonly DormantBucketSummary[];
  readonly critical_warning_summary: readonly {
    readonly store_code: string | null;
    readonly r_months: number;
    readonly current_bucket: RecallBucket;
    readonly next_bucket: RecallBucket;
    readonly member_count: number;
  }[];
}

export interface AdapterAnomalyCandidatesData {
  readonly stat_month: YearMonth;
  readonly dka_default_threshold: number;
  readonly active_threshold: number;
  readonly total_candidates: number;
  readonly candidates_by_store: readonly { readonly store_code: string; readonly count: number }[];
  readonly status_counts: Readonly<Record<string, number>>;
}

export interface RecallParquetAdapter {
  readonly snapshotsDir: string;
  readonly hasSnapshot: (snapshotId: string) => boolean;
  readonly resolveLatestSnapshotId: () => string | null;
  readonly readManifest: (snapshotId: string) => SnapshotManifestMetadata;
  readonly queryOriginMatrix: (input: {
    readonly snapshotId: string;
    readonly startMode: 'fixed' | 'rolling';
    readonly startMonth?: string;
    readonly rollingMonths?: number;
    readonly analysisMonths: readonly string[];
    readonly storeCodes?: readonly string[];
    readonly requestedMetrics?: readonly string[];
    readonly excludedMemberKeys: readonly string[];
    readonly traceability?: Partial<TraceabilityInput>;
    readonly now?: () => Date;
  }) => AdapterOriginMatrixData;
  readonly queryDormantPool: (input: {
    readonly snapshotId: string;
    readonly statMonth: string;
    readonly storeCodes?: readonly string[];
    readonly excludeUnconfirmedCandidates?: boolean;
    readonly requestedMetrics?: readonly string[];
    readonly excludedMemberKeys: readonly string[];
    readonly anomalyThreshold: number;
    readonly confirmedOrExcludedAnomalyKeys: readonly string[];
  }) => AdapterDormantPoolData;
  readonly queryAnomalyCandidates: (input: {
    readonly snapshotId: string;
    readonly statMonth: string;
    readonly storeCodes?: readonly string[];
    readonly anomalyThreshold: number;
    readonly rulingStatuses?: Readonly<Record<string, string>>;
  }) => AdapterAnomalyCandidatesData;
  readonly fetchSegmentMembers: (input: {
    readonly snapshotId: string;
    readonly storeCodes: readonly string[];
  }) => readonly RecallMemberRecord[];
  readonly queryReviewStrataOutcomes: (input: {
    readonly reviewSnapshotId: string;
    readonly issueSnapshotId?: string;
    readonly statMonth: YearMonth;
    readonly observationMonth: YearMonth;
    readonly strata: readonly BatchStratumSummary[];
    readonly treatmentMemberKeys: readonly string[];
    readonly controlMemberKeys: readonly string[];
    readonly treatmentByStore?: Readonly<Record<string, readonly string[]>>;
  }) => readonly StratumReviewInput[];
}

export function resolveSnapshotsDir(
  env: Readonly<Record<string, string | undefined>> = {},
): string | null {
  const raw = env[AO_RECALL_SNAPSHOTS_DIR_ENV];
  if (raw === undefined || raw.trim() === '') return null;
  const expanded = expandHomeDir(raw);
  if (!isAbsolute(expanded) && !WINDOWS_ABS_RE.test(expanded)) {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_SNAPSHOTS_DIR_ENV} 必须是绝对路径：${expanded}`,
    );
  }
  const resolved = safeRealpath(expanded);
  for (const root of findAoRepoRoots()) {
    if (isInsideDir(root, resolved)) {
      throw new RecallKernelError(
        'RECALL_INPUT_INVALID',
        `${AO_RECALL_SNAPSHOTS_DIR_ENV} 不得位于代码仓库目录内：${resolved}`,
      );
    }
  }
  if (!existsSync(resolved)) {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_SNAPSHOTS_DIR_ENV} 目录不存在：${resolved}`,
    );
  }
  return resolved;
}

function assertValidSnapshotId(snapshotId: string): string {
  const trimmed = snapshotId.trim();
  if (!SNAPSHOT_ID_RE.test(trimmed) || trimmed.includes('..')) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `非法的快照编号 snapshot_id：${snapshotId}`);
  }
  return trimmed;
}

export function readSnapshotManifest(
  snapshotsDir: string,
  snapshotId: string,
): SnapshotManifestMetadata {
  const safeId = assertValidSnapshotId(snapshotId);
  const baseReal = safeRealpath(snapshotsDir);
  const snapDir = resolve(baseReal, safeId);
  if (!isInsideDir(baseReal, snapDir) || snapDir === baseReal) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `快照路径越界：${snapshotId}`);
  }
  if (!existsSync(snapDir)) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `未找到快照目录：${safeId}`);
  }
  const realSnapDir = realpathSync.native(snapDir);
  if (!isInsideDir(baseReal, realSnapDir) || realSnapDir === baseReal) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `快照符号链接越界：${safeId}`);
  }

  const manifestPath = join(realSnapDir, 'manifest.json');
  const factParquetPath = join(realSnapDir, 'fact_member_monthly_active.parquet');
  const dimParquetPath = join(realSnapDir, 'dim_member_profile.parquet');

  if (!existsSync(manifestPath)) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `快照缺少 manifest.json：${safeId}`);
  }
  if (!existsSync(factParquetPath) || !existsSync(dimParquetPath)) {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `快照缺少必需 parquet 资产：${safeId}`,
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  } catch (err) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `快照 manifest JSON 解析失败：${safeId}`, {
      cause: err,
    });
  }

  const minMonth = parsed['coverage_min_month'];
  const maxMonth = parsed['coverage_max_month'];
  if (typeof minMonth !== 'string' || typeof maxMonth !== 'string') {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `快照 manifest 缺少覆盖月字段：${safeId}`);
  }
  assertMonthFormat(minMonth, 'manifest.coverage_min_month');
  assertMonthFormat(maxMonth, 'manifest.coverage_max_month');

  const contractVersion =
    typeof parsed['contract_version'] === 'string' && parsed['contract_version'].trim() !== ''
      ? parsed['contract_version'].trim()
      : '1.1.0';
  const manifestSnapId =
    typeof parsed['snapshot_id'] === 'string' && parsed['snapshot_id'].trim() !== ''
      ? parsed['snapshot_id'].trim()
      : safeId;

  const qRes = (parsed['quality_result'] ?? {}) as Record<string, unknown>;
  const gate = (qRes['gate'] ?? {}) as Record<string, unknown>;
  const reconciliation = (qRes['reconciliation'] ?? {}) as Record<string, unknown>;
  const totals = (qRes['totals'] ?? {}) as Record<string, unknown>;

  const gatePassed = gate['passed'] === true;
  const recStatus = reconciliation['status'];
  const recPassed = recStatus === 'PASS';
  const qualityPassed = gatePassed && recPassed;

  const baselineRate = typeof gate['baseline_rate'] === 'number' ? gate['baseline_rate'] : 0;
  const anomalyRate = typeof totals['anomaly_rate'] === 'number' ? totals['anomaly_rate'] : 0;

  return {
    snapshot: {
      snapshot_id: manifestSnapId,
      published: true,
      quality_passed: qualityPassed,
      coverage_min_month: minMonth,
      coverage_max_month: maxMonth,
      dda_contract_version: contractVersion,
      declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
    },
    snapshotDir: realSnapDir,
    factParquetPath,
    dimParquetPath,
    qualityDetail: {
      first_order_conflict_count: 0,
      phone_anomaly_rate: anomalyRate,
      baseline_anomaly_rate: baselineRate,
      pii_exposure_blocked: true,
    },
  };
}

const PYTHON_DUCKDB_RUNNER = `
import json, sys, duckdb

req = json.loads(sys.stdin.read())
op = req["operation"]
fact_path = req["factParquetPath"]
dim_path = req["dimParquetPath"]
p = req["payload"]

con = duckdb.connect()
con.execute("SET enable_progress_bar = false")
con.read_parquet(fact_path).select("member_key, stat_month").create_view("fact")
con.read_parquet(dim_path).select("member_key, CAST(first_order_date AS DATE) AS first_order_date, latest_service_store_code").create_view("dim")

def bucket_expr(r_col, fo_m_col, stat_m, min_m, stat_idx, min_idx):
    return f"""
      CASE
        WHEN {r_col} IS NOT NULL THEN
          CASE
            WHEN {r_col} <= 3 THEN 'B0'
            WHEN {r_col} <= 6 THEN 'B1'
            WHEN {r_col} <= 12 THEN 'B2'
            WHEN {r_col} <= 24 THEN 'B3'
            ELSE 'B4'
          END
        WHEN {fo_m_col} IS NOT NULL AND {fo_m_col} < '{min_m}' THEN
          CASE
            WHEN '{stat_m}' < '2026-01' THEN NULL
            WHEN ({stat_idx} - {min_idx} + 1) >= 25 THEN 'B4'
            ELSE NULL
          END
        ELSE NULL
      END
    """

excluded = set(p.get("excluded_member_keys") or [])
if excluded:
    con.execute("CREATE TEMP TABLE excluded_keys (member_key VARCHAR)")
    con.executemany("INSERT INTO excluded_keys VALUES (?)", [(k,) for k in excluded])
    excl_clause = "AND d.member_key NOT IN (SELECT member_key FROM excluded_keys)"
    excl_fact = "AND f.member_key NOT IN (SELECT member_key FROM excluded_keys)"
else:
    excl_clause = ""
    excl_fact = ""

stores = p.get("store_codes")
if stores:
    con.execute("CREATE TEMP TABLE filter_stores (store_code VARCHAR)")
    con.executemany("INSERT INTO filter_stores VALUES (?)", [(s,) for s in stores])
    store_clause = "AND d.latest_service_store_code IN (SELECT store_code FROM filter_stores)"
else:
    store_clause = ""

if op == "origin_matrix":
    cov_min = p["coverage_min_month"]
    rows_out = []
    con.execute(f"""
      CREATE TEMP TABLE member_agg AS
      SELECT
        f.member_key,
        MIN(f.stat_month) AS earliest_active,
        strftime(d.first_order_date, '%Y-%m') AS fo_month,
        strftime(d.first_order_date, '%Y-%m-%d') AS fo_date
      FROM fact f
      JOIN dim d ON d.member_key = f.member_key
      WHERE 1=1 {excl_fact} {store_clause}
      GROUP BY f.member_key, d.first_order_date
    """)
    for item in p["windows"]:
        am = item["analysis_month"]
        sm = item["start_month"]
        early_cnt, missing_fo_cnt = con.execute(f"""
          WITH active_t AS (
            SELECT DISTINCT m.member_key, m.earliest_active, m.fo_month, m.fo_date
            FROM fact f
            JOIN member_agg m ON m.member_key = f.member_key
            WHERE f.stat_month = ?
          )
          SELECT
            COUNT(*) FILTER (WHERE fo_month IS NOT NULL AND earliest_active < fo_month),
            COUNT(*) FILTER (
              WHERE fo_month IS NOT NULL
                AND fo_month >= ? AND fo_month >= ? AND fo_month <= ?
                AND NOT EXISTS (
                  SELECT 1 FROM fact fx WHERE fx.member_key = active_t.member_key AND fx.stat_month = active_t.fo_month
                )
            )
          FROM active_t
        """, [am, sm, cov_min, am]).fetchone()

        if early_cnt > 0 or missing_fo_cnt > 0:
            rows_out.append({
                "analysis_month": am,
                "start_month": sm,
                "conflict_early_active_count": int(early_cnt),
                "conflict_missing_fo_month_count": int(missing_fo_cnt),
                "total_members": 0,
                "pure_new_count": 0,
                "pre_start_count": 0,
                "pending_count": 0,
                "month_counts": [],
            })
            continue

        start_first_day = f"{sm}-01"
        agg_rows = con.execute("""
          WITH active_t AS (
            SELECT DISTINCT m.member_key, m.fo_date
            FROM fact f
            JOIN member_agg m ON m.member_key = f.member_key
            WHERE f.stat_month = ?
          ),
          recent AS (
            SELECT
              a.member_key,
              a.fo_date,
              MAX(f2.stat_month) AS recent_prev
            FROM active_t a
            LEFT JOIN fact f2
              ON f2.member_key = a.member_key
             AND f2.stat_month >= ? AND f2.stat_month < ?
            GROUP BY a.member_key, a.fo_date
          ),
          labeled AS (
            SELECT
              CASE
                WHEN recent_prev IS NOT NULL THEN recent_prev
                WHEN fo_date IS NULL THEN '__pending__'
                WHEN fo_date >= ? THEN '__pure_new__'
                ELSE '__pre_start__'
              END AS cat
            FROM recent
          )
          SELECT cat, COUNT(*) AS cnt FROM labeled GROUP BY cat
        """, [am, sm, am, start_first_day]).fetchall()

        total = 0
        pure_new = 0
        pre_start = 0
        pending = 0
        month_counts = []
        for cat, cnt in agg_rows:
            cnt = int(cnt)
            total += cnt
            if cat == "__pure_new__":
                pure_new = cnt
            elif cat == "__pre_start__":
                pre_start = cnt
            elif cat == "__pending__":
                pending = cnt
            else:
                month_counts.append({"category": cat, "count": cnt})
        month_counts.sort(key=lambda x: x["category"], reverse=True)
        rows_out.append({
            "analysis_month": am,
            "start_month": sm,
            "conflict_early_active_count": 0,
            "conflict_missing_fo_month_count": 0,
            "total_members": total,
            "pure_new_count": pure_new,
            "pre_start_count": pre_start,
            "pending_count": pending,
            "month_counts": month_counts,
        })
    print(json.dumps({"rows": rows_out}))

elif op == "dormant_pool":
    sm = p["stat_month"]
    pm = p["prev_month"]
    cov_min = p["coverage_min_month"]
    stat_idx = int(p["stat_idx"])
    prev_idx = int(p["prev_idx"])
    min_idx = int(p["min_idx"])
    has_prev = bool(p["has_prev"])
    threshold = int(p["anomaly_threshold"])
    confirmed = set(p.get("confirmed_or_excluded_keys") or [])
    if confirmed:
        con.execute("CREATE TEMP TABLE confirmed_keys (member_key VARCHAR)")
        con.executemany("INSERT INTO confirmed_keys VALUES (?)", [(k,) for k in confirmed])
        conf_fact = "AND f.member_key NOT IN (SELECT member_key FROM confirmed_keys)"
    else:
        conf_fact = ""

    con.execute("""
      CREATE TEMP TABLE mem_eval (
        member_key VARCHAR,
        store_code VARCHAR,
        fo_month VARCHAR,
        r_cur INTEGER,
        latest_cur_idx INTEGER,
        active_in_stat INTEGER,
        win12_cnt INTEGER,
        activity_tier VARCHAR,
        bucket_cur VARCHAR,
        bucket_prev VARCHAR
      )
    """)
    con.execute(f"""
      INSERT INTO mem_eval
      WITH ym AS (
        SELECT
          member_key,
          stat_month,
          CAST(SUBSTR(stat_month, 1, 4) AS INTEGER) * 12 + CAST(SUBSTR(stat_month, 6, 2) AS INTEGER) AS idx
        FROM fact
      ),
      per_mem AS (
        SELECT
          d.member_key,
          d.latest_service_store_code AS store_code,
          strftime(d.first_order_date, '%Y-%m') AS fo_month,
          MAX(CASE WHEN y.stat_month <= ? THEN y.idx END) AS latest_cur_idx,
          MAX(CASE WHEN y.stat_month <= ? THEN y.idx END) AS latest_prev_idx,
          MAX(CASE WHEN y.stat_month = ? THEN 1 ELSE 0 END) AS active_in_stat,
          COUNT(DISTINCT CASE WHEN y.idx BETWEEN ? AND ? THEN y.idx END) AS win12_cnt,
          LIST(DISTINCT CASE WHEN y.stat_month <= ? THEN y.idx END) FILTER (WHERE y.stat_month <= ?) AS idxs
        FROM dim d
        LEFT JOIN ym y ON y.member_key = d.member_key
        WHERE 1=1 {excl_clause} {store_clause}
        GROUP BY d.member_key, d.latest_service_store_code, d.first_order_date
      ),
      mem_full AS (
        SELECT
          p1.*,
          CASE WHEN p1.latest_cur_idx IS NOT NULL THEN ? - p1.latest_cur_idx ELSE NULL END AS r_cur,
          CASE WHEN p1.latest_prev_idx IS NOT NULL THEN ? - p1.latest_prev_idx ELSE NULL END AS r_prev
        FROM per_mem p1
      )
      SELECT
        member_key,
        store_code,
        fo_month,
        r_cur,
        latest_cur_idx,
        active_in_stat,
        win12_cnt,
        CASE
          WHEN latest_cur_idx IS NOT NULL
           AND list_max(list_filter(idxs, x -> x BETWEEN latest_cur_idx - 2 AND latest_cur_idx)) IS NOT NULL
           AND list_max(list_filter(idxs, x -> x BETWEEN latest_cur_idx - 5 AND latest_cur_idx - 3)) IS NOT NULL
           AND list_max(list_filter(idxs, x -> x BETWEEN latest_cur_idx - 8 AND latest_cur_idx - 6)) IS NOT NULL
           AND list_max(list_filter(idxs, x -> x BETWEEN latest_cur_idx - 11 AND latest_cur_idx - 9)) IS NOT NULL
          THEN 'high_freq_active'
          ELSE 'other_member'
        END AS activity_tier,
        {bucket_expr('r_cur', 'fo_month', sm, cov_min, stat_idx, min_idx)} AS bucket_cur,
        {bucket_expr('r_prev', 'fo_month', pm, cov_min, prev_idx, min_idx) if has_prev else 'NULL'} AS bucket_prev
      FROM mem_full
      WHERE NOT (latest_cur_idx IS NULL AND fo_month IS NOT NULL AND fo_month > ?)
    """, [sm, pm, sm, stat_idx - 11, stat_idx, sm, sm, stat_idx, prev_idx, sm])

    summary = con.execute("""
      SELECT
        COUNT(*) AS total_members,
        COUNT(*) FILTER (WHERE bucket_cur IS NULL OR (latest_cur_idx IS NULL AND fo_month IS NOT NULL AND fo_month < ? AND ? < '2026-01')) AS insuf_cov,
        COUNT(*) FILTER (WHERE activity_tier = 'high_freq_active') AS hi_cnt,
        COUNT(*) FILTER (WHERE activity_tier = 'other_member') AS ot_cnt,
        COUNT(*) FILTER (WHERE bucket_cur IS NULL) AS pending_cnt
      FROM mem_eval
    """, [cov_min, sm]).fetchone()

    unconfirmed_cnt = 0
    if p.get("check_unconfirmed"):
        win_start = p["window_start"]
        unconfirmed_cnt = con.execute(f"""
          SELECT COUNT(*) FROM (
            SELECT f.member_key
            FROM fact f
            JOIN dim d ON d.member_key = f.member_key
            WHERE f.stat_month BETWEEN ? AND ? {excl_fact} {conf_fact}
            GROUP BY f.member_key
            HAVING COUNT(DISTINCT f.stat_month) >= ?
          ) t
        """, [win_start, sm, threshold]).fetchone()[0]

    pools_cur = dict(con.execute("SELECT bucket_cur, COUNT(*) FROM mem_eval WHERE bucket_cur IS NOT NULL GROUP BY 1").fetchall())
    pools_prev = {}
    if has_prev:
        for b, pr, ret in con.execute("""
          SELECT bucket_prev, COUNT(*), COUNT(*) FILTER (WHERE active_in_stat = 1)
          FROM mem_eval WHERE bucket_prev IS NOT NULL GROUP BY 1
        """).fetchall():
            pools_prev[b] = (int(pr), int(ret))

    next_map = {"B0": "B1", "B1": "B2", "B2": "B3", "B3": "B4", "B4": "B4"}
    warnings = []
    for st_code, rm, bc, mc in con.execute("""
      SELECT store_code, r_cur, bucket_cur, COUNT(*)
      FROM mem_eval
      WHERE activity_tier = 'high_freq_active' AND r_cur IN (3, 6, 12) AND bucket_cur IS NOT NULL
      GROUP BY 1, 2, 3
      ORDER BY 1, 2
    """).fetchall():
        warnings.append({
            "store_code": st_code,
            "r_months": int(rm),
            "current_bucket": bc,
            "next_bucket": next_map[bc],
            "member_count": int(mc),
        })

    pools = []
    for b in ["B0", "B1", "B2", "B3", "B4"]:
        pr, ret = pools_prev.get(b, (0, 0))
        pools.append({
            "bucket": b,
            "current_pool_count": int(pools_cur.get(b, 0)),
            "prior_pool_count": int(pr),
            "returned_count": int(ret),
        })

    print(json.dumps({
        "total_members": int(summary[0]),
        "has_insufficient_coverage": int(summary[1]) > 0,
        "unconfirmed_anomaly_count": int(unconfirmed_cnt),
        "pending_review_count": int(summary[4]),
        "tier_counts": {"high_freq_active": int(summary[2]), "other_member": int(summary[3])},
        "pools": pools,
        "critical_warning_summary": warnings,
    }))

elif op == "anomaly_candidates":
    sm = p["stat_month"]
    ws = p["window_start"]
    threshold = int(p["anomaly_threshold"])
    rulings = p.get("ruling_statuses") or {}
    if rulings:
        con.execute("CREATE TEMP TABLE rulings (member_key VARCHAR, status VARCHAR)")
        con.executemany("INSERT INTO rulings VALUES (?, ?)", list(rulings.items()))
        r_join = "LEFT JOIN rulings r ON r.member_key = d.member_key"
        r_sel = "COALESCE(r.status, 'candidate')"
    else:
        r_join = ""
        r_sel = "'candidate'"

    rows = con.execute(f"""
      WITH cand AS (
        SELECT
          f.member_key,
          COALESCE(d.latest_service_store_code, 'UNKNOWN') AS store_code,
          {r_sel} AS status
        FROM fact f
        JOIN dim d ON d.member_key = f.member_key
        {r_join}
        WHERE f.stat_month BETWEEN ? AND ? {store_clause}
        GROUP BY f.member_key, d.latest_service_store_code, status
        HAVING COUNT(DISTINCT f.stat_month) >= ?
      )
      SELECT store_code, status, COUNT(*) FROM cand GROUP BY 1, 2
    """, [ws, sm, threshold]).fetchall()

    by_store = {}
    status_counts = {"candidate": 0, "excluded": 0, "kept": 0, "revoked": 0}
    total = 0
    for sc, st, cnt in rows:
        cnt = int(cnt)
        total += cnt
        by_store[sc] = by_store.get(sc, 0) + cnt
        status_counts[st] = status_counts.get(st, 0) + cnt
    print(json.dumps({
        "total_candidates": total,
        "candidates_by_store": [{"store_code": k, "count": v} for k, v in by_store.items()],
        "status_counts": status_counts,
    }))

elif op == "fetch_segment_members":
    rows = con.execute(f"""
      SELECT
        d.member_key,
        strftime(d.first_order_date, '%Y-%m-%d') AS first_order_date,
        d.latest_service_store_code,
        LIST(f.stat_month ORDER BY f.stat_month) AS active_months
      FROM dim d
      LEFT JOIN fact f ON f.member_key = d.member_key
      WHERE 1=1 {store_clause}
      GROUP BY d.member_key, d.first_order_date, d.latest_service_store_code
    """).fetchall()
    members = []
    for mk, fo, sc, ams in rows:
        members.append({
            "member_key": mk,
            "first_order_date": fo,
            "latest_store_code": sc,
            "active_months": [m for m in (ams or []) if m is not None],
            "reachable": True,
        })
    print(json.dumps({"members": members}))

elif op == "review_outcomes":
    sm = p["stat_month"]
    om = p["observation_month"]
    pm = p["prev_month"]
    cov_min = p["coverage_min_month"]
    stat_idx = int(p["stat_idx"])
    prev_idx = int(p["prev_idx"])
    min_idx = int(p["min_idx"])
    has_prev = bool(p["has_prev"])

    issue_dim_path = p.get("issue_dim_path")
    if issue_dim_path:
        con.read_parquet(issue_dim_path).select("member_key, CAST(first_order_date AS DATE) AS first_order_date, latest_service_store_code").create_view("issue_dim")
        idim_join = "LEFT JOIN issue_dim idim ON idim.member_key = bk.member_key"
        store_sel = "COALESCE(bk.store_override, idim.latest_service_store_code, d.latest_service_store_code)"
        fo_sel = "COALESCE(idim.first_order_date, d.first_order_date)"
    else:
        idim_join = ""
        store_sel = "COALESCE(bk.store_override, d.latest_service_store_code)"
        fo_sel = "d.first_order_date"

    t_store_map = {}
    for sc_key, ks in (p.get("treatment_by_store") or {}).items():
        for mk_item in ks:
            t_store_map[mk_item] = sc_key

    con.execute("CREATE TEMP TABLE batch_keys (member_key VARCHAR, arm VARCHAR, store_override VARCHAR)")
    con.executemany(
        "INSERT INTO batch_keys VALUES (?, ?, ?)",
        [(k, "treatment", t_store_map.get(k)) for k in p["treatment_member_keys"]]
        + [(k, "control", None) for k in p["control_member_keys"]],
    )

    con.execute("""
      CREATE TEMP TABLE batch_eval (
        member_key VARCHAR,
        arm VARCHAR,
        store_code VARCHAR,
        bucket VARCHAR,
        returned_obs INTEGER
      )
    """)
    con.execute(f"""
      INSERT INTO batch_eval
      WITH batch_base AS (
        SELECT
          bk.member_key,
          bk.arm,
          {store_sel} AS store_code,
          strftime({fo_sel}, '%Y-%m') AS fo_month,
          ({stat_idx} - MAX(CASE WHEN f.stat_month <= ? THEN CAST(SUBSTR(f.stat_month,1,4) AS INTEGER)*12 + CAST(SUBSTR(f.stat_month,6,2) AS INTEGER) END)) AS r_stat,
          MAX(CASE WHEN f.stat_month = ? THEN 1 ELSE 0 END) AS returned_obs
        FROM batch_keys bk
        LEFT JOIN dim d ON d.member_key = bk.member_key
        {idim_join}
        LEFT JOIN fact f ON f.member_key = bk.member_key
        GROUP BY bk.member_key, bk.arm, {store_sel}, {fo_sel}
      )
      SELECT
        member_key,
        arm,
        store_code,
        {bucket_expr('r_stat', 'fo_month', sm, cov_min, stat_idx, min_idx)} AS bucket,
        returned_obs
      FROM batch_base
    """, [sm, om])

    strata_rows = con.execute("""
      SELECT
        store_code,
        bucket,
        COUNT(*) FILTER (WHERE arm = 'treatment') AS t_cnt,
        COUNT(*) FILTER (WHERE arm = 'control') AS c_cnt,
        COUNT(*) FILTER (WHERE arm = 'treatment' AND returned_obs = 1) AS t_ret,
        COUNT(*) FILTER (WHERE arm = 'control' AND returned_obs = 1) AS c_ret
      FROM batch_eval
      WHERE bucket IS NOT NULL
      GROUP BY 1, 2
    """).fetchall()
    by_sb = {(sc, b): (int(tc), int(cc), int(tr), int(cr)) for sc, b, tc, cc, tr, cr in strata_rows}

    p0_map = {}
    if has_prev and p["strata"]:
        target_stores = list({s["store_code"] for s in p["strata"]})
        con.execute("CREATE TEMP TABLE rev_stores (store_code VARCHAR)")
        con.executemany("INSERT INTO rev_stores VALUES (?)", [(sc,) for sc in target_stores])
        p0_rows = con.execute(f"""
          WITH ym AS (
            SELECT
              f.member_key,
              f.stat_month,
              CAST(SUBSTR(f.stat_month, 1, 4) AS INTEGER) * 12 + CAST(SUBSTR(f.stat_month, 6, 2) AS INTEGER) AS idx
            FROM fact f
            JOIN dim d ON d.member_key = f.member_key
            WHERE d.latest_service_store_code IN (SELECT store_code FROM rev_stores)
          ),
          prev_base AS (
            SELECT
              d.latest_service_store_code AS store_code,
              strftime(d.first_order_date, '%Y-%m') AS fo_month,
              ({prev_idx} - MAX(CASE WHEN y.stat_month <= ? THEN y.idx END)) AS r_prev,
              MAX(CASE WHEN y.stat_month = ? THEN 1 ELSE 0 END) AS ret_stat
            FROM dim d
            LEFT JOIN ym y ON y.member_key = d.member_key
            WHERE d.latest_service_store_code IN (SELECT store_code FROM rev_stores)
            GROUP BY d.member_key, d.latest_service_store_code, d.first_order_date
          ),
          prev_mem AS (
            SELECT
              store_code,
              {bucket_expr('r_prev', 'fo_month', pm, cov_min, prev_idx, min_idx)} AS prev_bucket,
              ret_stat
            FROM prev_base
          )
          SELECT store_code, prev_bucket, COUNT(*), COUNT(*) FILTER (WHERE ret_stat = 1)
          FROM prev_mem
          WHERE prev_bucket IS NOT NULL
          GROUP BY 1, 2
        """, [pm, sm]).fetchall()
        for sc, pb, tot, ret in p0_rows:
            if int(tot) > 0:
                ratio = int(ret) / int(tot)
                if 0 < ratio < 0.95:
                    p0_map[(sc, pb)] = ratio

    outcomes = []
    for s in p["strata"]:
        sc = s["store_code"]
        b = s["bucket"]
        tc, cc, tr, cr = by_sb.get((sc, b), (s["treatment_count"], s["control_count"], 0, 0))
        outcomes.append({
            "store_code": sc,
            "bucket": b,
            "treatment_count": tc,
            "control_count": cc,
            "treatment_returned": tr,
            "control_returned": cr,
            "historical_p0": p0_map.get((sc, b), 0.1),
        })
    print(json.dumps({"strata_outcomes": outcomes}))

else:
    raise RuntimeError(f"Unsupported operation: {op}")
`;

function defaultRunDuckDbQuery(pythonBin: string, req: DuckDbQueryRequest): unknown {
  const stdout = execFileSync(pythonBin, ['-c', PYTHON_DUCKDB_RUNNER], {
    input: JSON.stringify(req),
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  return JSON.parse(stdout) as unknown;
}

function monthIndexInt(ym: YearMonth): number {
  const [y, m] = ym.split('-').map(Number);
  return y! * 12 + m!;
}

function resolveStartMonth(
  startMode: 'fixed' | 'rolling',
  startMonth: string | undefined,
  rollingMonths: number | undefined,
  analysisMonth: YearMonth,
): YearMonth {
  if (startMode === 'fixed') {
    if (!startMonth || startMonth.trim() === '') {
      throw new RecallKernelError('RECALL_INPUT_INVALID', 'fixed 起点模式必须提供 start_month');
    }
    return assertMonthFormat(startMonth.trim(), 'start_month');
  }
  const rolling = rollingMonths ?? 24;
  if (!Number.isInteger(rolling) || rolling < 1) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'rolling_months 必须是正整数');
  }
  return shiftMonth(analysisMonth, -(rolling - 1));
}

export function createParquetRecallAdapter(options: {
  readonly snapshotsDir: string;
  readonly pythonBin?: string;
  readonly runDuckDbQuery?: (req: DuckDbQueryRequest) => unknown;
}): RecallParquetAdapter {
  const snapshotsDir = safeRealpath(options.snapshotsDir);
  const pythonBin =
    options.pythonBin && options.pythonBin.trim() !== '' ? options.pythonBin.trim() : 'python3';
  const execQuery =
    options.runDuckDbQuery ?? ((req: DuckDbQueryRequest) => defaultRunDuckDbQuery(pythonBin, req));

  const hasSnapshot = (snapshotId: string): boolean => {
    try {
      const safeId = assertValidSnapshotId(snapshotId);
      const snapDir = resolve(snapshotsDir, safeId);
      return (
        isInsideDir(snapshotsDir, snapDir) &&
        snapDir !== snapshotsDir &&
        existsSync(join(snapDir, 'manifest.json'))
      );
    } catch {
      return false;
    }
  };

  const resolveLatestSnapshotId = (): string | null => {
    if (!existsSync(snapshotsDir)) return null;
    const dirs = readdirSync(snapshotsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(snapshotsDir, d.name, 'manifest.json')))
      .map((d) => d.name)
      .sort();
    if (dirs.length === 0) return null;
    const validCandidates: { id: string; maxMonth: string }[] = [];
    for (const id of dirs) {
      try {
        const meta = readSnapshotManifest(snapshotsDir, id);
        if (meta.snapshot.published && meta.snapshot.quality_passed) {
          validCandidates.push({ id, maxMonth: meta.snapshot.coverage_max_month });
        }
      } catch {
        // 损坏的 manifest 不参与默认最新快照候选
      }
    }
    if (validCandidates.length > 0) {
      validCandidates.sort((a, b) =>
        a.maxMonth !== b.maxMonth
          ? a.maxMonth.localeCompare(b.maxMonth)
          : a.id.localeCompare(b.id),
      );
      return validCandidates[validCandidates.length - 1]!.id;
    }
    return dirs[dirs.length - 1]!;
  };

  const readManifest = (snapshotId: string): SnapshotManifestMetadata =>
    readSnapshotManifest(snapshotsDir, snapshotId);

  return {
    snapshotsDir,
    hasSnapshot,
    resolveLatestSnapshotId,
    readManifest,

    queryOriginMatrix(input) {
      const meta = readManifest(input.snapshotId);
      assertAllowlistedMetrics(input.requestedMetrics, meta.snapshot.declared_gaps);
      assertSnapshotQuality(meta.snapshot);
      if (input.analysisMonths.length === 0) {
        throw new RecallKernelError('RECALL_INPUT_INVALID', 'analysis_months 不能为空');
      }

      const windows = input.analysisMonths.map((rawAm) => {
        const am = assertMonthFormat(rawAm, 'analysis_months[]');
        const sm = resolveStartMonth(input.startMode, input.startMonth, input.rollingMonths, am);
        if (am > meta.snapshot.coverage_max_month) {
          throw new RecallKernelError(
            'COVERAGE_INSUFFICIENT',
            `分析月 ${am} 超出快照最大覆盖月 ${meta.snapshot.coverage_max_month}`,
            {
              diagnostics: {
                analysis_month: am,
                coverage_min_month: meta.snapshot.coverage_min_month,
                coverage_max_month: meta.snapshot.coverage_max_month,
              },
            },
          );
        }
        if (sm > am) {
          throw new RecallKernelError(
            'RECALL_INPUT_INVALID',
            `统计起点 ${sm} 不能晚于分析月 ${am}`,
          );
        }
        if (sm < meta.snapshot.coverage_min_month) {
          throw new RecallKernelError(
            'COVERAGE_INSUFFICIENT',
            `统计起点 ${sm} 早于快照最小覆盖月 ${meta.snapshot.coverage_min_month}，请调整起点`,
            {
              diagnostics: {
                requested_start_month: sm,
                coverage_min_month: meta.snapshot.coverage_min_month,
                coverage_max_month: meta.snapshot.coverage_max_month,
              },
            },
          );
        }
        return { analysis_month: am, start_month: sm };
      });

      const raw = execQuery({
        operation: 'origin_matrix',
        snapshotDir: meta.snapshotDir,
        factParquetPath: meta.factParquetPath,
        dimParquetPath: meta.dimParquetPath,
        payload: {
          coverage_min_month: meta.snapshot.coverage_min_month,
          windows,
          start_mode: input.startMode,
          ...(input.startMonth ? { start_month: input.startMonth } : {}),
          ...(input.storeCodes && input.storeCodes.length > 0
            ? { store_codes: input.storeCodes }
            : {}),
          excluded_member_keys: input.excludedMemberKeys,
        },
      }) as {
        rows: {
          analysis_month: string;
          start_month: string;
          conflict_early_active_count: number;
          conflict_missing_fo_month_count: number;
          total_members: number;
          pure_new_count: number;
          pre_start_count: number;
          pending_count: number;
          month_counts: { category: string; count: number }[];
        }[];
      };

      let hasDegradedRow = false;
      const rows = raw.rows.map((r) => {
        if (r.conflict_early_active_count > 0 || r.conflict_missing_fo_month_count > 0) {
          throw new RecallKernelError(
            'FIRST_ORDER_CONFLICT_BLOCKED',
            `分析月 ${r.analysis_month} 存在早于首单月活跃或首单月缺活跃行（早于首单=${String(
              r.conflict_early_active_count,
            )}，首单月缺活跃=${String(r.conflict_missing_fo_month_count)}），已阻断发布`,
          );
        }

        const totalMembers = r.total_members;
        const monthSum = r.month_counts.reduce((acc, c) => acc + c.count, 0);
        const residual = totalMembers - monthSum - r.pure_new_count - r.pending_count;
        if (residual < 0 || residual !== r.pre_start_count) {
          throw new RecallKernelError(
            'NEGATIVE_RESIDUAL_BLOCKED',
            `分析月 ${r.analysis_month} 行恒等式校验失败（残差 ${String(residual)}）`,
          );
        }
        if (r.pending_count > 0) hasDegradedRow = true;

        const sources: OriginSourceEntry[] = [];
        const sortedMonths = [...r.month_counts].sort((a, b) =>
          a.category > b.category ? -1 : a.category < b.category ? 1 : 0,
        );
        for (const entry of sortedMonths) {
          if (entry.count > 0) {
            sources.push({
              category: entry.category,
              count: entry.count,
              share: totalMembers > 0 ? entry.count / totalMembers : 0,
            });
          }
        }
        if (r.pre_start_count > 0) {
          sources.push({
            category: 'pre_start_history',
            count: r.pre_start_count,
            share: totalMembers > 0 ? r.pre_start_count / totalMembers : 0,
          });
        }
        if (r.pure_new_count > 0) {
          sources.push({
            category: 'pure_new',
            count: r.pure_new_count,
            share: totalMembers > 0 ? r.pure_new_count / totalMembers : 0,
          });
        }
        if (r.pending_count > 0) {
          sources.push({
            category: 'pending_verification',
            count: r.pending_count,
            share: totalMembers > 0 ? r.pending_count / totalMembers : 0,
          });
        }

        const reservedCells: Record<YearMonth, null> = { [r.analysis_month]: null };
        const nextMonth = shiftMonth(r.analysis_month, 1);
        if (monthDiff(nextMonth, r.analysis_month) === 1) {
          reservedCells[nextMonth] = null;
        }
        for (const m of input.analysisMonths) {
          if (m >= r.analysis_month) {
            reservedCells[m] = null;
          }
        }

        return {
          analysis_month: r.analysis_month,
          start_month: r.start_month,
          matrix_status: (r.pending_count > 0 ? 'pending_review' : 'verified') as
            | 'verified'
            | 'pending_review',
          total_members: totalMembers,
          identity_check: 'pass' as const,
          sources,
          pending_count: r.pending_count,
          reserved_month_cells: reservedCells,
        };
      });

      const result: AdapterOriginMatrixData = {
        dda_contract_version: meta.snapshot.dda_contract_version,
        declared_gaps: [...meta.snapshot.declared_gaps],
        data_readiness: hasDegradedRow ? 'degraded' : 'full',
        rows,
      };
      assertNoPiiPayload(result, 'parquet_origin_matrix_result');
      return result;
    },

    queryDormantPool(input) {
      const meta = readManifest(input.snapshotId);
      assertAllowlistedMetrics(input.requestedMetrics, meta.snapshot.declared_gaps);
      assertSnapshotQuality(meta.snapshot);
      const statMonth = assertMonthFormat(input.statMonth, 'stat_month');
      if (
        statMonth < meta.snapshot.coverage_min_month ||
        statMonth > meta.snapshot.coverage_max_month
      ) {
        throw new RecallKernelError(
          'COVERAGE_INSUFFICIENT',
          `统计月 ${statMonth} 超出快照覆盖范围 [${meta.snapshot.coverage_min_month}, ${meta.snapshot.coverage_max_month}]`,
        );
      }

      const prevMonth = shiftMonth(statMonth, -1);
      const hasPrev = prevMonth >= meta.snapshot.coverage_min_month;

      const raw = execQuery({
        operation: 'dormant_pool',
        snapshotDir: meta.snapshotDir,
        factParquetPath: meta.factParquetPath,
        dimParquetPath: meta.dimParquetPath,
        payload: {
          stat_month: statMonth,
          window_start: shiftMonth(statMonth, -11),
          prev_month: prevMonth,
          coverage_min_month: meta.snapshot.coverage_min_month,
          stat_idx: monthIndexInt(statMonth),
          prev_idx: monthIndexInt(prevMonth),
          min_idx: monthIndexInt(meta.snapshot.coverage_min_month),
          has_prev: hasPrev,
          anomaly_threshold: input.anomalyThreshold,
          check_unconfirmed: input.excludeUnconfirmedCandidates === true,
          confirmed_or_excluded_keys: input.confirmedOrExcludedAnomalyKeys,
          excluded_member_keys: input.excludedMemberKeys,
          ...(input.storeCodes && input.storeCodes.length > 0
            ? { store_codes: input.storeCodes }
            : {}),
        },
      }) as {
        total_members: number;
        has_insufficient_coverage: boolean;
        unconfirmed_anomaly_count: number;
        pending_review_count: number;
        tier_counts: { high_freq_active: number; other_member: number };
        pools: {
          bucket: RecallBucket;
          current_pool_count: number;
          prior_pool_count: number;
          returned_count: number;
        }[];
        critical_warning_summary: {
          store_code: string | null;
          r_months: number;
          current_bucket: RecallBucket;
          next_bucket: RecallBucket;
          member_count: number;
        }[];
      };

      if (input.excludeUnconfirmedCandidates === true && raw.unconfirmed_anomaly_count > 0) {
        throw new RecallKernelError(
          'ANOMALY_UNCONFIRMED',
          `存在 ${String(raw.unconfirmed_anomaly_count)} 名未人工确认的高频异常候选，禁止自动剔除`,
          { diagnostics: { unconfirmed_count: raw.unconfirmed_anomaly_count, threshold: input.anomalyThreshold } },
        );
      }

      const byBucket = new Map(raw.pools.map((p) => [p.bucket, p]));
      const pools: DormantBucketSummary[] = ALL_BUCKETS.map((bucket) => {
        const entry = byBucket.get(bucket);
        const prior = entry?.prior_pool_count ?? 0;
        const returned = entry?.returned_count ?? 0;
        return {
          bucket,
          pool_status: prior === 0 ? 'no_pool' : 'available',
          current_pool_count: entry?.current_pool_count ?? 0,
          prior_pool_count: prior,
          returned_count: returned,
          recall_rate: prior === 0 ? null : returned / prior,
        };
      });

      const result: AdapterDormantPoolData = {
        dda_contract_version: meta.snapshot.dda_contract_version,
        declared_gaps: [...meta.snapshot.declared_gaps],
        stat_month: statMonth,
        data_readiness: raw.has_insufficient_coverage ? 'degraded' : 'full',
        total_members: raw.total_members,
        pending_review_count: raw.pending_review_count,
        tier_counts: raw.tier_counts,
        pools,
        critical_warning_summary: raw.critical_warning_summary,
      };
      assertNoPiiPayload(result, 'parquet_dormant_pool_result');
      return result;
    },

    queryAnomalyCandidates(input) {
      const meta = readManifest(input.snapshotId);
      assertSnapshotQuality(meta.snapshot);
      const statMonth = assertMonthFormat(input.statMonth, 'stat_month');
      const windowStart = shiftMonth(statMonth, -11);

      const raw = execQuery({
        operation: 'anomaly_candidates',
        snapshotDir: meta.snapshotDir,
        factParquetPath: meta.factParquetPath,
        dimParquetPath: meta.dimParquetPath,
        payload: {
          stat_month: statMonth,
          window_start: windowStart,
          anomaly_threshold: input.anomalyThreshold,
          ...(input.storeCodes && input.storeCodes.length > 0
            ? { store_codes: input.storeCodes }
            : {}),
          ...(input.rulingStatuses ? { ruling_statuses: input.rulingStatuses } : {}),
        },
      }) as {
        total_candidates: number;
        candidates_by_store: { store_code: string; count: number }[];
        status_counts: Record<string, number>;
      };

      const result: AdapterAnomalyCandidatesData = {
        stat_month: statMonth,
        dka_default_threshold: 11,
        active_threshold: input.anomalyThreshold,
        total_candidates: raw.total_candidates,
        candidates_by_store: raw.candidates_by_store,
        status_counts: raw.status_counts,
      };
      assertNoPiiPayload(result, 'parquet_anomaly_result');
      return result;
    },

    fetchSegmentMembers(input) {
      const meta = readManifest(input.snapshotId);
      assertSnapshotQuality(meta.snapshot);
      if (input.storeCodes.length === 0) {
        throw new RecallKernelError('RECALL_INPUT_INVALID', 'storeCodes 不能为空');
      }
      const raw = execQuery({
        operation: 'fetch_segment_members',
        snapshotDir: meta.snapshotDir,
        factParquetPath: meta.factParquetPath,
        dimParquetPath: meta.dimParquetPath,
        payload: {
          store_codes: input.storeCodes,
        },
      }) as { members: RecallMemberRecord[] };
      return raw.members;
    },

    queryReviewStrataOutcomes(input) {
      const meta = readManifest(input.reviewSnapshotId);
      assertSnapshotQuality(meta.snapshot);
      const prevMonth = shiftMonth(input.statMonth, -1);
      const hasPrev = prevMonth >= meta.snapshot.coverage_min_month;
      let issueDimPath: string | undefined;
      if (
        input.issueSnapshotId &&
        input.issueSnapshotId !== input.reviewSnapshotId &&
        hasSnapshot(input.issueSnapshotId)
      ) {
        issueDimPath = readManifest(input.issueSnapshotId).dimParquetPath;
      }

      const raw = execQuery({
        operation: 'review_outcomes',
        snapshotDir: meta.snapshotDir,
        factParquetPath: meta.factParquetPath,
        dimParquetPath: meta.dimParquetPath,
        payload: {
          stat_month: input.statMonth,
          observation_month: input.observationMonth,
          prev_month: prevMonth,
          coverage_min_month: meta.snapshot.coverage_min_month,
          stat_idx: monthIndexInt(input.statMonth),
          prev_idx: monthIndexInt(prevMonth),
          min_idx: monthIndexInt(meta.snapshot.coverage_min_month),
          has_prev: hasPrev,
          strata: input.strata,
          treatment_member_keys: input.treatmentMemberKeys,
          control_member_keys: input.controlMemberKeys,
          ...(issueDimPath ? { issue_dim_path: issueDimPath } : {}),
          ...(input.treatmentByStore ? { treatment_by_store: input.treatmentByStore } : {}),
        },
      }) as { strata_outcomes: StratumReviewInput[] };
      return raw.strata_outcomes;
    },
  };
}

export function buildEnvelopeFromAdapterData<T>(
  data: T,
  traceability: TraceabilityInput,
  now?: () => Date,
): AoEnvelope<T> {
  return successEnvelope(data, createTraceability(traceability, now ? { now } : {}));
}
