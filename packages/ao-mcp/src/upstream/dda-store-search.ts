/**
 * R6.3（Issue #48）：DDA 门店维度只读检索工具 `dda_search_stores`。
 *
 * - 未设 `AO_RECALL_SNAPSHOTS_DIR` 时使用内置冻结合成门店目录（`source: 'synthetic'`、`geo_match_mode: 'standard_geo'`）；
 * - 注入 `AO_RECALL_SNAPSHOTS_DIR` 时按以下分支只读读取快照：
 *   1. 若快照目录存在公开 `dim_shop.parquet`（校验防符号链接越界），经参数化 DuckDB 读取标准省市区/状态并关联会员聚合计数，标注 `geo_match_mode: 'standard_geo'`；
 *   2. 若尚未随包提供 `dim_shop.parquet`，只读聚合 `dim_member_profile.parquet` 门店编码/名称，按名称关键词降级过滤并显式标注 `geo_match_mode: 'name_keyword_fallback'` 与 `manual_review_required: true`；
 * - 严禁返回 `member_key`、手机号或宿主绝对路径；公开类型无任何 Node 平台声明依赖。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { assertDailyStoreScope, assertNoPiiPayload, canonicalJson } from '@ao/core';
import { isInsideDir } from '../runtime/recall-delivery.js';
import {
  AO_DUCKDB_PYTHON_ENV,
  createParquetRecallAdapter,
  resolveSnapshotsDir,
} from '../runtime/recall-parquet-adapter.js';
import { MONTHLY_PACKAGE, analysisBasisDisclosure, monthlyAllowsAction, monthlyAllowsSyntheticAction, monthlyAllowsTool } from './recall-monthly.js';
import { loadRuntimeQualificationProfile } from './recall-daily-formal.js';
import { hasSyntheticSourceFiles, isSyntheticProfileEvidenceValid } from './synthetic-evidence.js';
import type { MonthlyProfile, QualificationProfileLoader } from './recall-monthly.js';
import { deepFreeze } from '../schemas/upstream.js';
import type { DdaContractSummary } from './provider.js';
import { UpstreamReadonlyError } from './security.js';

export type StoreGeoMatchMode = 'standard_geo' | 'name_keyword_fallback';

export const DDA_STORE_SEARCH_DEFAULT_LIMIT = 50;
export const DDA_STORE_SEARCH_MAX_LIMIT = 200;
export const DDA_STORE_SEARCH_MAX_OFFSET = 100000;
export const DDA_STORE_SEARCH_MAX_KEYWORD_LENGTH = 80;
export const DDA_STORE_SEARCH_MAX_GEO_LENGTH = 40;
export const DDA_STORE_SEARCH_MAX_CODES = 200;

export interface RecallStoreEntry {
  readonly store_code: string;
  readonly store_name: string;
  readonly province: string | null;
  readonly city: string | null;
  readonly city_tier: string | null;
  readonly region: string | null;
  readonly store_status: string | null;
  readonly business_status: string | null;
  readonly member_count: number;
}

export interface DdaStoreSearchQuery {
  readonly snapshot_id?: string;
  readonly keyword?: string;
  readonly province?: string;
  readonly city?: string;
  readonly region?: string;
  readonly store_codes?: readonly string[];
  readonly limit?: number;
  readonly offset?: number;
}

export interface DdaStoreSearchOutput {
  readonly contract_id: string;
  readonly dda_contract_version: string;
  readonly read_only: true;
  readonly snapshot_id: string;
  readonly source: 'real' | 'synthetic';
  readonly geo_match_mode: StoreGeoMatchMode;
  readonly dim_shop_present: boolean;
  readonly geo_unmatched_store_count: number;
  readonly manual_review_required: boolean;
  readonly match_notice: string;
  readonly total_matched: number;
  readonly returned_count: number;
  readonly offset: number;
  readonly next_offset: number | null;
  readonly truncated: boolean;
  readonly stores: readonly RecallStoreEntry[];
  readonly snapshot_basis_disclosure?: string;
}

export interface StoreSearchDuckDbRequest {
  readonly dimMemberPath: string;
  readonly dimShopPath: string | null;
}

export interface StoreSearchPreparedAggregate {
  readonly snapshotId: string;
  readonly source: 'real' | 'synthetic';
  readonly ddaContractVersion: string;
  readonly geoMatchMode: StoreGeoMatchMode;
  readonly dimShopPresent: boolean;
  readonly disclosure?: string;
  readonly stores: readonly RecallStoreEntry[];
  readonly geoUnmatchedStoreCount: number;
}

/** 验收受控进程内缓存：只存门店级已排序汇总，不存会员行，不持久化，不跨窗口。 */
export interface StoreSearchCache {
  get(key: string): StoreSearchPreparedAggregate | undefined;
  set(key: string, value: StoreSearchPreparedAggregate): void;
  clear(): void;
}

export function createStoreSearchCache(): StoreSearchCache {
  const store = new Map<string, StoreSearchPreparedAggregate>();
  return {
    get(key) { return store.get(key); },
    set(key, value) { store.set(key, deepFreeze(value)); },
    clear() { store.clear(); },
  };
}

export interface DdaStoreSearchOptions {
  readonly contract: DdaContractSummary;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly query?: DdaStoreSearchQuery;
  readonly runDuckDbQuery?: (req: StoreSearchDuckDbRequest) => readonly RecallStoreEntry[];
  readonly profileLoader?: QualificationProfileLoader;
  readonly storeSearchCache?: StoreSearchCache;
}

const SYNTHETIC_STORES: readonly RecallStoreEntry[] = Object.freeze([
  Object.freeze({
    store_code: 'SHOP-SYN-SH-03',
    store_name: '上海南京西路旗舰店',
    province: '上海市',
    city: '上海市',
    city_tier: '一线',
    region: '静安区',
    store_status: 'open',
    business_status: 'active',
    member_count: 150,
  }),
  Object.freeze({
    store_code: 'SHOP-SYN-KM-01',
    store_name: '昆明顺城概念店',
    province: '云南省',
    city: '昆明市',
    city_tier: '二线',
    region: '五华区',
    store_status: 'open',
    business_status: 'active',
    member_count: 120,
  }),
  Object.freeze({
    store_code: 'SHOP-SYN-CD-02',
    store_name: '成都太古里旗舰店',
    province: '四川省',
    city: '成都市',
    city_tier: '新一线',
    region: '锦江区',
    store_status: 'open',
    business_status: 'active',
    member_count: 95,
  }),
  Object.freeze({
    store_code: 'SHOP-SYN-SH-04',
    store_name: '上海陆家嘴正大店',
    province: '上海市',
    city: '上海市',
    city_tier: '一线',
    region: '浦东新区',
    store_status: 'open',
    business_status: 'active',
    member_count: 80,
  }),
  Object.freeze({
    store_code: 'SHOP-SYN-HZ-05',
    store_name: '杭州西湖银泰店',
    province: '浙江省',
    city: '杭州市',
    city_tier: '新一线',
    region: '上城区',
    store_status: 'open',
    business_status: 'active',
    member_count: 64,
  }),
]);

const PYTHON_STORE_SEARCH_RUNNER = `
import json, os, sys, duckdb

_acceptance_guard_raw = os.environ.get("AO_RECALL_ACCEPTANCE_PY_GUARD")
if _acceptance_guard_raw:
    import threading, time, hashlib
    _guard = json.loads(_acceptance_guard_raw)
    _guard_parent_pid = int(_guard.get("parent_pid", os.getppid()))
    _guard_expires_at_ms = float(_guard["expires_at_ms"])
    _guard_files = dict(_guard["files"])
    def _acceptance_guard_watch():
        while True:
            try:
                if os.getppid() != _guard_parent_pid:
                    os._exit(143)
                if time.time() * 1000 >= _guard_expires_at_ms:
                    os._exit(143)
                for _path, _expected in _guard_files.items():
                    with open(_path, "rb") as _fh:
                        _actual = hashlib.sha256(_fh.read()).hexdigest()
                    if _actual != _expected:
                        os._exit(143)
            except Exception:
                os._exit(143)
            time.sleep(0.05)
    threading.Thread(target=_acceptance_guard_watch, daemon=True).start()

req = json.loads(sys.stdin.read())
dim_member_path = req["dimMemberPath"]
dim_shop_path = req.get("dimShopPath")

con = duckdb.connect()
con.execute("SET enable_progress_bar = false")

def qid(col):
    return '"' + str(col).replace('"', '""') + '"'

if dim_shop_path:
    cols = {
        str(r[0]).lower(): str(r[0])
        for r in con.execute("DESCRIBE SELECT * FROM read_parquet(?)", [dim_shop_path]).fetchall()
    }
    code_col = cols.get("store_code") or cols.get("shop_code")
    name_col = cols.get("store_name") or cols.get("shop_name")
    if not code_col or not name_col:
        raise ValueError("dim_shop.parquet 缺少必需门店编码或名称列")
    prov_expr = f"CAST(s.{qid(cols['province'])} AS VARCHAR)" if "province" in cols else "NULL"
    city_expr = f"CAST(s.{qid(cols['city'])} AS VARCHAR)" if "city" in cols else "NULL"
    tier_expr = f"CAST(s.{qid(cols['city_tier'])} AS VARCHAR)" if "city_tier" in cols else "NULL"
    region_expr = f"CAST(s.{qid(cols['region'])} AS VARCHAR)" if "region" in cols else "NULL"
    status_key = "store_status" if "store_status" in cols else ("status" if "status" in cols else None)
    status_expr = f"CAST(s.{qid(cols[status_key])} AS VARCHAR)" if status_key else "NULL"
    biz_expr = f"CAST(s.{qid(cols['business_status'])} AS VARCHAR)" if "business_status" in cols else "NULL"
    code_q = qid(code_col)
    name_q = qid(name_col)

    sql = f"""
      WITH member_agg AS (
        SELECT
          TRIM(CAST(latest_service_store_code AS VARCHAR)) AS store_code,
          COALESCE(MAX(CAST(latest_service_store_name AS VARCHAR)), '') AS store_name,
          COUNT(DISTINCT member_key) AS member_count
        FROM read_parquet(?)
        WHERE latest_service_store_code IS NOT NULL AND TRIM(CAST(latest_service_store_code AS VARCHAR)) <> ''
        GROUP BY 1
      ),
      shop_dim AS (
        SELECT
          TRIM(CAST(s.{code_q} AS VARCHAR)) AS store_code,
          COALESCE(CAST(s.{name_q} AS VARCHAR), '') AS store_name,
          {prov_expr} AS province,
          {city_expr} AS city,
          {tier_expr} AS city_tier,
          {region_expr} AS region,
          {status_expr} AS store_status,
          {biz_expr} AS business_status
        FROM read_parquet(?) s
        WHERE s.{code_q} IS NOT NULL AND TRIM(CAST(s.{code_q} AS VARCHAR)) <> ''
      )
      SELECT
        COALESCE(sd.store_code, ma.store_code) AS store_code,
        CASE
          WHEN sd.store_name IS NOT NULL AND TRIM(sd.store_name) <> '' THEN sd.store_name
          ELSE COALESCE(ma.store_name, '')
        END AS store_name,
        sd.province,
        sd.city,
        sd.city_tier,
        sd.region,
        sd.store_status,
        sd.business_status,
        COALESCE(ma.member_count, 0) AS member_count
      FROM shop_dim sd
      FULL OUTER JOIN member_agg ma ON ma.store_code = sd.store_code
    """
    rows = con.execute(sql, [dim_member_path, dim_shop_path]).fetchall()
else:
    sql = """
      SELECT
        CAST(latest_service_store_code AS VARCHAR) AS store_code,
        COALESCE(MAX(CAST(latest_service_store_name AS VARCHAR)), '') AS store_name,
        CAST(NULL AS VARCHAR) AS province,
        CAST(NULL AS VARCHAR) AS city,
        CAST(NULL AS VARCHAR) AS city_tier,
        CAST(NULL AS VARCHAR) AS region,
        CAST(NULL AS VARCHAR) AS store_status,
        CAST(NULL AS VARCHAR) AS business_status,
        COUNT(DISTINCT member_key) AS member_count
      FROM read_parquet(?)
      WHERE latest_service_store_code IS NOT NULL AND TRIM(latest_service_store_code) <> ''
      GROUP BY 1
    """
    rows = con.execute(sql, [dim_member_path]).fetchall()

stores = []
for sc, sn, prov, city, tier, reg, st, biz, mc in rows:
    stores.append({
        "store_code": str(sc),
        "store_name": "" if sn is None else str(sn),
        "province": None if prov is None or str(prov).strip() == "" else str(prov).strip(),
        "city": None if city is None or str(city).strip() == "" else str(city).strip(),
        "city_tier": None if tier is None or str(tier).strip() == "" else str(tier).strip(),
        "region": None if reg is None or str(reg).strip() == "" else str(reg).strip(),
        "store_status": None if st is None or str(st).strip() == "" else str(st).strip(),
        "business_status": None if biz is None or str(biz).strip() == "" else str(biz).strip(),
        "member_count": int(mc) if mc is not None else 0,
    })

print(json.dumps({"stores": stores}, ensure_ascii=False))
`;

function sanitizeStoreText(text: string): string {
  return text
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g, '[REDACTED_PHONE]');
}

function mergedStoreChildEnv(
  env: Readonly<Record<string, string | undefined>> | undefined,
): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...process.env };
  if (env !== undefined) {
    for (const [key, value] of Object.entries(env)) {
      if (value !== undefined) merged[key] = value;
    }
  }
  return merged;
}

function defaultRunStoreSearchDuckDb(
  pythonBin: string,
  req: StoreSearchDuckDbRequest,
  env?: Readonly<Record<string, string | undefined>>,
): readonly RecallStoreEntry[] {
  let stdout: string;
  try {
    stdout = execFileSync(pythonBin, ['-c', PYTHON_STORE_SEARCH_RUNNER], {
      input: JSON.stringify(req),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      env: mergedStoreChildEnv(env),
    });
  } catch (err) {
    const e = err as { status?: number; signal?: string | null };
    const detail = [
      typeof e.status === 'number' ? `exit=${String(e.status)}` : '',
      typeof e.signal === 'string' && e.signal !== '' ? `signal=${e.signal}` : '',
    ].filter(Boolean).join(',');
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `读取 DDA 门店 Parquet 失败（子进程异常${detail === '' ? '' : `; ${detail}`}）`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (err) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DDA 门店查询结果解析失败：${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !Array.isArray((parsed as { stores?: unknown }).stores)
  ) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'DDA 门店查询返回结构无效');
  }
  return (parsed as { stores: readonly RecallStoreEntry[] }).stores;
}

function validateOptionalBoundedString(
  raw: unknown,
  field: string,
  maxLength: number,
): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', `${field} 必须是字符串`);
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.length > maxLength) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `${field} 必须是 1–${maxLength} 字符的非空白字符串`,
    );
  }
  return trimmed;
}

interface NormalizedStoreQuery {
  readonly snapshot_id?: string;
  readonly keyword?: string;
  readonly province?: string;
  readonly city?: string;
  readonly region?: string;
  readonly store_codes?: readonly string[];
  readonly limit: number;
  readonly offset: number;
}

function validateStoreSearchQuery(raw: DdaStoreSearchQuery): NormalizedStoreQuery {
  const snapshotId = validateOptionalBoundedString(raw.snapshot_id, 'snapshot_id', 120);
  const keyword = validateOptionalBoundedString(
    raw.keyword,
    'keyword',
    DDA_STORE_SEARCH_MAX_KEYWORD_LENGTH,
  );
  const province = validateOptionalBoundedString(
    raw.province,
    'province',
    DDA_STORE_SEARCH_MAX_GEO_LENGTH,
  );
  const city = validateOptionalBoundedString(raw.city, 'city', DDA_STORE_SEARCH_MAX_GEO_LENGTH);
  const region = validateOptionalBoundedString(
    raw.region,
    'region',
    DDA_STORE_SEARCH_MAX_GEO_LENGTH,
  );

  let storeCodes: readonly string[] | undefined;
  if (raw.store_codes !== undefined) {
    if (!Array.isArray(raw.store_codes)) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'store_codes 必须是字符串数组');
    }
    if (raw.store_codes.length === 0 || raw.store_codes.length > DDA_STORE_SEARCH_MAX_CODES) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `store_codes 长度必须为 1–${DDA_STORE_SEARCH_MAX_CODES}`,
      );
    }
    storeCodes = raw.store_codes.map((item, idx) => {
      if (typeof item !== 'string' || item.trim() === '') {
        throw new UpstreamReadonlyError(
          'UPSTREAM_INPUT_INVALID',
          `store_codes[${idx}] 必须是非空字符串`,
        );
      }
      return item.trim();
    });
  }

  let limit = DDA_STORE_SEARCH_DEFAULT_LIMIT;
  if (raw.limit !== undefined) {
    if (
      typeof raw.limit !== 'number' ||
      !Number.isInteger(raw.limit) ||
      raw.limit < 1 ||
      raw.limit > DDA_STORE_SEARCH_MAX_LIMIT
    ) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `limit 必须是 1–${DDA_STORE_SEARCH_MAX_LIMIT} 之间的整数`,
      );
    }
    limit = raw.limit;
  }

  let offset = 0;
  if (raw.offset !== undefined) {
    if (
      typeof raw.offset !== 'number' ||
      !Number.isInteger(raw.offset) ||
      raw.offset < 0 ||
      raw.offset > DDA_STORE_SEARCH_MAX_OFFSET
    ) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `offset 必须是 0–${DDA_STORE_SEARCH_MAX_OFFSET} 之间的整数`,
      );
    }
    offset = raw.offset;
  }

  return {
    ...(snapshotId !== undefined ? { snapshot_id: snapshotId } : {}),
    ...(keyword !== undefined ? { keyword } : {}),
    ...(province !== undefined ? { province } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(region !== undefined ? { region } : {}),
    ...(storeCodes !== undefined ? { store_codes: storeCodes } : {}),
    limit,
    offset,
  };
}

function stripAdminSuffix(value: string): string {
  const trimmed = value.trim();
  const stripped = trimmed.replace(/(?:特别行政区|自治区|省|市)$/u, '');
  return stripped !== '' ? stripped : trimmed;
}

function matchesNormalizedGeo(target: string | null, queryValue: string): boolean {
  if (target === null) return false;
  const qNorm = stripAdminSuffix(queryValue).toLowerCase();
  const tNorm = stripAdminSuffix(target).toLowerCase();
  return tNorm === qNorm || tNorm.includes(qNorm);
}

function matchesStoreFilters(
  store: RecallStoreEntry,
  query: NormalizedStoreQuery,
  mode: StoreGeoMatchMode,
  codeSet: ReadonlySet<string> | null,
): boolean {
  if (codeSet !== null && !codeSet.has(store.store_code.trim().toUpperCase())) {
    return false;
  }
  const nameLower = store.store_name.toLowerCase();
  const codeLower = store.store_code.toLowerCase();

  if (mode === 'standard_geo') {
    if (query.province !== undefined && !matchesNormalizedGeo(store.province, query.province)) {
      return false;
    }
    if (query.city !== undefined && !matchesNormalizedGeo(store.city, query.city)) {
      return false;
    }
    if (
      query.region !== undefined &&
      (store.region === null || !store.region.toLowerCase().includes(query.region.toLowerCase()))
    ) {
      return false;
    }
    if (query.keyword !== undefined) {
      const k = query.keyword.toLowerCase();
      const hit =
        codeLower.includes(k) ||
        nameLower.includes(k) ||
        (store.province?.toLowerCase().includes(k) ?? false) ||
        (store.city?.toLowerCase().includes(k) ?? false) ||
        (store.region?.toLowerCase().includes(k) ?? false);
      if (!hit) return false;
    }
    return true;
  }

  // name_keyword_fallback：快照缺少 dim_shop 标准地域字段，只能按门店名称/编码关键词降级过滤
  if (query.province !== undefined) {
    const pNorm = stripAdminSuffix(query.province).toLowerCase();
    if (!nameLower.includes(pNorm)) return false;
  }
  if (query.city !== undefined) {
    const cNorm = stripAdminSuffix(query.city).toLowerCase();
    if (!nameLower.includes(cNorm)) return false;
  }
  if (query.region !== undefined) {
    const rNorm = query.region.toLowerCase();
    if (!nameLower.includes(rNorm)) return false;
  }
  if (query.keyword !== undefined) {
    const k = query.keyword.toLowerCase();
    if (!codeLower.includes(k) && !nameLower.includes(k)) return false;
  }
  return true;
}

function buildMatchNotice(
  mode: StoreGeoMatchMode,
  dimShopPresent: boolean,
  geoUnmatchedStoreCount: number,
  hasGeoFilter: boolean,
): string {
  if (mode === 'standard_geo' && dimShopPresent) {
    if (geoUnmatchedStoreCount === 0) {
      return '已命中快照公开 dim_shop 标准省市维表（standard_geo），结果可作为候选门店清单并经参数回显确认后传入 ao_recall_*。';
    }
    if (hasGeoFilter) {
      return `已命中快照公开 dim_shop 标准省市维表（standard_geo），但当前快照尚有 ${geoUnmatchedStoreCount} 家门店未匹配到标准省市（province/city 为空），按地域筛选可能存在漏选，请务必与用户人工核对候选门店编码后再下单。`;
    }
    return `已命中快照公开 dim_shop 标准省市维表（standard_geo），当前快照尚有 ${geoUnmatchedStoreCount} 家门店未匹配标准省市（已保留编码与会员人数供按编码/关键词检索）。`;
  }
  return '当前上游快照未提供公开 dim_shop 标准省市维表（name_keyword_fallback），已按门店名称/编码关键词降级聚合检索；名称匹配可能存在异地同名道路误选或不含城市名门店漏选，请务必先与用户人工复核确认候选门店编码后再下单。';
}

function prepareStoreEntries(rawStores: readonly RecallStoreEntry[]): {
  readonly stores: readonly RecallStoreEntry[];
  readonly geoUnmatchedStoreCount: number;
} {
  const sanitized = rawStores.map((s) => ({
    store_code: sanitizeStoreText(s.store_code.trim()),
    store_name: sanitizeStoreText(s.store_name.trim()),
    province: s.province === null ? null : sanitizeStoreText(s.province),
    city: s.city === null ? null : sanitizeStoreText(s.city),
    city_tier: s.city_tier == null ? null : sanitizeStoreText(s.city_tier),
    region: s.region === null ? null : sanitizeStoreText(s.region),
    store_status: s.store_status === null ? null : sanitizeStoreText(s.store_status),
    business_status: s.business_status == null ? null : sanitizeStoreText(s.business_status),
    member_count: Number.isFinite(s.member_count) ? Math.max(0, Math.trunc(s.member_count)) : 0,
  }));
  const geoUnmatchedStoreCount = sanitized.filter(
    (s) => s.province === null && s.city === null,
  ).length;
  sanitized.sort((a, b) => b.member_count - a.member_count || a.store_code.localeCompare(b.store_code));
  return { stores: sanitized, geoUnmatchedStoreCount };
}

function buildSearchOutput(input: {
  readonly contract: DdaContractSummary;
  readonly snapshotId: string;
  readonly ddaContractVersion: string;
  readonly source: 'real' | 'synthetic';
  readonly geoMatchMode: StoreGeoMatchMode;
  readonly dimShopPresent: boolean;
  readonly rawStores: readonly RecallStoreEntry[];
  readonly query: NormalizedStoreQuery;
  readonly disclosure?: string;
}): DdaStoreSearchOutput {
  const prepared = prepareStoreEntries(input.rawStores);
  return buildSearchOutputFromPrepared({
    contract: input.contract,
    snapshotId: input.snapshotId,
    ddaContractVersion: input.ddaContractVersion,
    source: input.source,
    geoMatchMode: input.geoMatchMode,
    dimShopPresent: input.dimShopPresent,
    preparedStores: prepared.stores,
    geoUnmatchedStoreCount: prepared.geoUnmatchedStoreCount,
    query: input.query,
    ...(input.disclosure === undefined ? {} : { disclosure: input.disclosure }),
  });
}

function buildSearchOutputFromPrepared(input: {
  readonly contract: DdaContractSummary;
  readonly snapshotId: string;
  readonly ddaContractVersion: string;
  readonly source: 'real' | 'synthetic';
  readonly geoMatchMode: StoreGeoMatchMode;
  readonly dimShopPresent: boolean;
  readonly preparedStores: readonly RecallStoreEntry[];
  readonly geoUnmatchedStoreCount: number;
  readonly query: NormalizedStoreQuery;
  readonly disclosure?: string;
}): DdaStoreSearchOutput {
  const codeSet = input.query.store_codes
    ? new Set(input.query.store_codes.map((c) => c.trim().toUpperCase()))
    : null;
  const geoUnmatchedStoreCount = input.geoUnmatchedStoreCount;
  const hasGeoFilter =
    input.query.province !== undefined ||
    input.query.city !== undefined ||
    input.query.region !== undefined;
  const manualReviewRequired =
    input.geoMatchMode !== 'standard_geo' || (hasGeoFilter && geoUnmatchedStoreCount > 0);
  // 过滤保持已排序顺序；不对过滤后的结果二次排序，也不缓存任意搜索组合。
  const matched = input.preparedStores
    .filter((s) => matchesStoreFilters(s, input.query, input.geoMatchMode, codeSet));

  const limited = matched.slice(input.query.offset, input.query.offset + input.query.limit);
  const nextOffset = matched.length > input.query.offset + limited.length
    ? input.query.offset + limited.length
    : null;
  const output: DdaStoreSearchOutput = {
    contract_id: sanitizeStoreText(input.contract.contract_id),
    dda_contract_version: input.ddaContractVersion,
    read_only: true,
    snapshot_id: sanitizeStoreText(input.snapshotId),
    source: input.source,
    geo_match_mode: input.geoMatchMode,
    dim_shop_present: input.dimShopPresent,
    geo_unmatched_store_count: geoUnmatchedStoreCount,
    manual_review_required: manualReviewRequired,
    match_notice: buildMatchNotice(
      input.geoMatchMode,
      input.dimShopPresent,
      geoUnmatchedStoreCount,
      hasGeoFilter,
    ),
    total_matched: matched.length,
    returned_count: limited.length,
    offset: input.query.offset,
    next_offset: nextOffset,
    truncated: nextOffset !== null,
    stores: limited,
    ...(input.disclosure === undefined ? {} : { snapshot_basis_disclosure: input.disclosure }),
  };

  try {
    assertNoPiiPayload(output, 'dda_search_stores');
  } catch (err) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      sanitizeStoreText(err instanceof Error ? err.message : String(err)),
    );
  }
  return deepFreeze(output);
}

function storeSearchCacheKey(
  profile: MonthlyProfile | undefined,
  contract: DdaContractSummary,
  requestedSnapshotId: string | undefined,
): string | null {
  if (requestedSnapshotId === undefined || profile === undefined ||
      requestedSnapshotId !== profile.snapshot.snapshot_id) return null;
  if (profile.receipt.candidate_use === 'synthetic_test_only' && profile.syntheticTest !== undefined) {
    return [
      canonicalJson(profile.syntheticTest),
      profile.snapshot.manifest_sha256,
      contract.contract_id,
      contract.version,
    ].join('|');
  }
  if (profile.dailyGrant !== undefined) {
    return [
      canonicalJson(profile.dailyGrant),
      profile.snapshot.manifest_sha256,
      contract.contract_id,
      contract.version,
    ].join('|');
  }
  if (profile.acceptance === undefined) return null;
  return [
    profile.acceptance.permit_sha256,
    profile.acceptance.window_id,
    profile.acceptance.run_id,
    profile.snapshot.snapshot_id,
    profile.snapshot.manifest_sha256,
    contract.contract_id,
    contract.version,
  ].join('|');
}

/** 只读检索 DDA 快照门店维度与标准省市归属（零 member_key，零直读绕过）。 */
export function searchRecallStores(options: DdaStoreSearchOptions): DdaStoreSearchOutput {
  const env = options.env ?? {};
  const query = validateStoreSearchQuery(options.query ?? {});
  let testedProfile: MonthlyProfile | undefined;
  if (options.profileLoader !== undefined) {
    testedProfile = options.profileLoader(env);
    if (!monthlyAllowsTool(testedProfile, 'dda_search_stores') ||
        (testedProfile.dailyGrant !== undefined && !monthlyAllowsAction(testedProfile, 'read')) ||
        (testedProfile.syntheticTest !== undefined && !monthlyAllowsSyntheticAction(testedProfile, 'read'))) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常候选未获准门店查询');
    }
  }
  const effectiveQuery: NormalizedStoreQuery = testedProfile?.readOnlyLimits === undefined
    ? query
    : { ...query, limit: Math.min(query.limit, testedProfile.readOnlyLimits.store_search_max) };
  const syntheticDisclosure = testedProfile ? analysisBasisDisclosure(testedProfile) : undefined;

  let snapshotsDir: string | null = null;
  try {
    snapshotsDir = resolveSnapshotsDir(env);
  } catch (err) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      sanitizeStoreText(err instanceof Error ? err.message : String(err)),
    );
  }

  if (snapshotsDir === null) {
    const isRealDdaContract =
      options.contract.assets.some((a) => a.asset_id === 'fact_member_monthly_active') &&
      options.contract.assets.some((a) => a.asset_id === 'dim_member_profile');
    if (isRealDdaContract || env['DDA_CONTRACT_PATH'] !== undefined) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '已指定契约，缺少对应的月度快照目录');
    }
    const snapshotId = query.snapshot_id ?? 'SNAP-SYN-RECALL-2026-11';
    const knownSynthetic = new Set([
      'SNAP-SYN-RECALL-2026-11',
      'SNAP-SYN-RECALL-2026-12',
      'SNAP-SYN-RECALL-BAD',
    ]);
    if (
      snapshotId === 'SNAP-SYN-RECALL-UNKNOWN' ||
      !knownSynthetic.has(snapshotId) ||
      sanitizeStoreText(snapshotId) !== snapshotId
    ) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_ENTITY_NOT_FOUND',
        sanitizeStoreText(`未找到快照：${snapshotId}`),
      );
    }
    return buildSearchOutput({
      contract: options.contract,
      snapshotId,
      ddaContractVersion: '1.1.0',
      source: 'synthetic',
      geoMatchMode: 'standard_geo',
      dimShopPresent: true,
      rawStores: SYNTHETIC_STORES,
      query: effectiveQuery,
      ...(syntheticDisclosure === undefined ? {} : { disclosure: syntheticDisclosure }),
    });
  }

  const cacheKey = options.storeSearchCache === undefined
    ? null
    : storeSearchCacheKey(testedProfile, options.contract, query.snapshot_id);
  if (cacheKey !== null) {
    const cached = options.storeSearchCache!.get(cacheKey);
    if (cached !== undefined) {
      if (testedProfile?.receipt.candidate_use === 'synthetic_test_only' &&
          (cached.source !== 'synthetic' || !hasSyntheticSourceFiles(env))) {
        throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 合成缓存来源或来源文件无效');
      }
      return buildSearchOutputFromPrepared({
        contract: options.contract,
        snapshotId: cached.snapshotId,
        ddaContractVersion: cached.ddaContractVersion,
        source: cached.source,
        geoMatchMode: cached.geoMatchMode,
        dimShopPresent: cached.dimShopPresent,
        preparedStores: cached.stores,
        geoUnmatchedStoreCount: cached.geoUnmatchedStoreCount,
        query: effectiveQuery,
        ...(cached.disclosure === undefined ? {} : { disclosure: cached.disclosure }),
      });
    }
  }

  if (testedProfile?.syntheticTest !== undefined && !isSyntheticProfileEvidenceValid(testedProfile, env)) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 合成测试来源证据不一致或已失效');
  }
  if (testedProfile?.dailyGrant !== undefined && query.store_codes !== undefined && query.store_codes.length > 0) {
    try {
      assertDailyStoreScope(testedProfile.dailyGrant, query.store_codes);
    } catch (error) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID',
        error instanceof Error ? error.message : '002 日常正式资格门店范围不符');
    }
  }
  const adapter = createParquetRecallAdapter({
    snapshotsDir,
    env,
    ...(options.profileLoader === undefined ? {} : { profileLoader: options.profileLoader }),
  });
  if (options.profileLoader === undefined) {
    const monthlyTarget = query.snapshot_id?.toUpperCase() === MONTHLY_PACKAGE ||
      (query.snapshot_id === undefined && adapter.hasSnapshot(MONTHLY_PACKAGE));
    if (monthlyTarget) {
      try {
        testedProfile = loadRuntimeQualificationProfile(env);
      } catch {
        throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 月度快照资格未通过');
      }
      if (!monthlyAllowsTool(testedProfile, 'dda_search_stores') ||
          (testedProfile.dailyGrant !== undefined && !monthlyAllowsAction(testedProfile, 'read'))) {
        throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '002 日常候选未获准门店查询');
      }
    }
  }
  const targetId = query.snapshot_id ?? adapter.resolveLatestSnapshotId();
  if (targetId === null || !adapter.hasSnapshot(targetId)) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_ENTITY_NOT_FOUND',
      sanitizeStoreText(`未找到快照目录：${String(targetId ?? '')}`),
    );
  }

  let meta: ReturnType<typeof adapter.readManifest>;
  try {
    meta = adapter.readManifest(targetId);
  } catch (err) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      sanitizeStoreText(err instanceof Error ? err.message : String(err)),
    );
  }

  if ((meta.monthly && !monthlyAllowsTool(meta.monthly, 'dda_search_stores')) || !meta.snapshot.quality_passed) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', '快照尚未获准用于门店查询');
  }
  const activeDailyGrant = meta.monthly?.dailyGrant ?? testedProfile?.dailyGrant;
  if (activeDailyGrant !== undefined && query.store_codes !== undefined && query.store_codes.length > 0) {
    try {
      assertDailyStoreScope(activeDailyGrant, query.store_codes);
    } catch (error) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID',
        error instanceof Error ? error.message : '002 日常正式资格门店范围不符');
    }
  }
  let dimShopPath: string | null = null;
  if (meta.dimShopParquetPath !== undefined && existsSync(meta.dimShopParquetPath)) {
    const realDimShop = realpathSync.native(meta.dimShopParquetPath);
    if (!isInsideDir(meta.snapshotDir, realDimShop)) {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'dim_shop 符号链接越界');
    }
    dimShopPath = realDimShop;
  } else {
    const dimShopCandidate = join(meta.snapshotDir, 'dim_shop.parquet');
    if (existsSync(dimShopCandidate)) {
      const realDimShop = realpathSync.native(dimShopCandidate);
      if (!isInsideDir(meta.snapshotDir, realDimShop)) {
        throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'dim_shop.parquet 符号链接越界');
      }
      dimShopPath = realDimShop;
    }
  }

  const pyBinRaw = env[AO_DUCKDB_PYTHON_ENV];
  const pythonBin = pyBinRaw && pyBinRaw.trim() !== '' ? pyBinRaw.trim() : 'python3';
  const rawStoresAll = options.runDuckDbQuery
    ? options.runDuckDbQuery({ dimMemberPath: meta.dimParquetPath, dimShopPath })
    : defaultRunStoreSearchDuckDb(pythonBin, {
        dimMemberPath: meta.dimParquetPath,
        dimShopPath,
      }, env);
  const allowedStoreSet = activeDailyGrant === undefined ? null : new Set(activeDailyGrant.allowed_store_codes);
  const rawStores = allowedStoreSet === null
    ? rawStoresAll
    : rawStoresAll.filter((s) => allowedStoreSet.has(s.store_code.trim()));

  const geoMatchMode: StoreGeoMatchMode = dimShopPath !== null ? 'standard_geo' : 'name_keyword_fallback';
  const disclosure = analysisBasisDisclosure(meta.monthly);
  const prepared = prepareStoreEntries(rawStores);
  const snapshotSource = meta.monthly?.receipt.candidate_use === 'synthetic_test_only'
    ? 'synthetic' : meta.monthly ? 'real' : 'synthetic';
  if (cacheKey !== null && options.storeSearchCache !== undefined &&
      targetId === testedProfile?.snapshot.snapshot_id) {
    options.storeSearchCache.set(cacheKey, {
      snapshotId: meta.snapshot.snapshot_id,
      source: snapshotSource,
      ddaContractVersion: meta.snapshot.dda_contract_version,
      geoMatchMode,
      dimShopPresent: dimShopPath !== null,
      ...(disclosure === undefined ? {} : { disclosure }),
      stores: prepared.stores,
      geoUnmatchedStoreCount: prepared.geoUnmatchedStoreCount,
    });
  }
  return buildSearchOutputFromPrepared({
    contract: options.contract,
    snapshotId: meta.snapshot.snapshot_id,
    ddaContractVersion: meta.snapshot.dda_contract_version,
    source: snapshotSource,
    geoMatchMode,
    dimShopPresent: dimShopPath !== null,
    preparedStores: prepared.stores,
    geoUnmatchedStoreCount: prepared.geoUnmatchedStoreCount,
    query: effectiveQuery,
    ...(disclosure === undefined ? {} : { disclosure }),
  });
}
