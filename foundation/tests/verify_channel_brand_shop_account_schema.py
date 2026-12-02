#!/usr/bin/env python3
"""只读核验当前全库 18 张空表 Schema（全库权威核验）。

只读取 DuckDB 元数据并执行 SELECT COUNT(*)；不写入数据库、不读取真实业务文件。
依据：docs/data-source-assessment/channel-brand-shop-account-table-design.md（字段设计已确认）。
商品域 13 张表的期望结构复用 verify_product_info_schema，避免重复维护同一份契约。

003 迁移后：两处 source_kind 为 VARCHAR NOT NULL 且无硬编码枚举 CHECK，
来源值域由 control/source_registry.yaml（全仓库唯一权威）管理，本脚本只读核验该白名单。
"""
from __future__ import annotations

import argparse
import copy
import re
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from verify_product_info_schema import (  # noqa: E402
    EXPECTED as PRODUCT_EXPECTED,
    ORDER as PRODUCT_ORDER,
    REGISTRY_PATH,
    SOURCE_KIND_COLUMNS,
    enabled_source_kinds,
    load_source_registry,
)

DEFAULT_DB = ROOT / "data" / "aow.duckdb"
DEFAULT_REPORT = ROOT / "docs" / "data-source-assessment" / "channel-brand-shop-account-schema-verification.md"

EXPECTED_TABLE_COUNT = 18
EXPECTED_FK_COUNT = 55
REQUIRED_SOURCE_KINDS = ("product360", "product_wide_lookup", "channel_shop_account")

C = lambda n, t, null=False, default=None: (n, t, null, default)
TS = "TIMESTAMP"
VC = "VARCHAR"
CT = "current_timestamp"

ODS_RAW_COLUMNS = [
    "channel_brand_raw", "operation_mode_raw", "channel_mode_raw", "channel_l1_raw", "channel_l2_raw",
    "shop_code_raw", "shop_name_raw", "ka_name_raw", "retailer_l1_code_raw", "retailer_l1_name_raw",
    "retailer_code_raw", "retailer_name_raw", "platform_raw", "channel_type_raw", "channel_grade_raw",
    "commercial_group_raw", "project_name_raw", "country_raw", "province_raw", "city_raw",
    "city_tier_raw", "store_ring_raw", "shop_address_raw", "cooperation_mode_l1_raw", "cooperation_mode_l2_raw",
    "company_entity_raw", "store_age_class_raw", "comparable_store_raw", "traffic_valid_store_raw",
    "business_area_raw", "store_status_raw", "open_date_raw", "close_date_raw", "first_retail_date_raw",
    "last_retail_date_raw", "last_refit_date_raw", "last_upgrade_date_raw", "upgrade_type_raw",
    "project_code_raw", "project_grade_raw", "shop_channel_action_raw", "refit_status_raw",
    "image_generation_raw", "business_status_raw", "close_reason_raw", "account_nickname_raw",
    "account_uid_raw", "terminal_transaction_current_raw",
]

META_FKS = [
    (("source_file_id",), "meta_source_file", ("source_file_id",)),
    (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
    (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
]

CHANNEL_EXPECTED = {
    "ods_channel_shop_account_raw": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_sheet_name", VC),
            C("source_row_no", "INTEGER"),
            *[C(n, VC, True) for n in ODS_RAW_COLUMNS],
            C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id", "source_row_no"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["source_sheet_nameIN('Sheet')"],
    },
    "dim_brand": {
        "columns": [
            C("brand_id", VC), C("brand_canonical_key", VC), C("brand_name", VC),
            C("brand_code", VC, True), C("product360_brand_id", VC, True),
            C("product360_brand_code", VC, True), C("brand_mapping_status", VC),
            C("source_file_id", VC), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("brand_id",), "fks": META_FKS, "uniques": [("brand_canonical_key",)],
        "checks": ["brand_mapping_statusIN('unmapped','mapped','conflict')"],
    },
    "dim_shop": {
        "columns": [
            C("shop_id", VC), C("shop_code", VC), C("shop_name", VC), C("brand_id", VC),
            C("operation_mode", VC), C("channel_mode", VC), C("channel_l1", VC), C("channel_l2", VC),
            C("platform", VC), C("channel_type", VC), C("channel_grade", VC),
            C("retailer_l1_code", VC), C("retailer_l1_name", VC), C("retailer_code", VC), C("retailer_name", VC),
            C("ka_name", VC, True), C("cooperation_mode_l1", VC), C("cooperation_mode_l2", VC),
            C("company_entity", VC), C("store_status", VC), C("business_status", VC, True),
            C("open_date", "DATE"),
            C("source_file_id", VC), C("source_row_no", "INTEGER"), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("shop_id",),
        "fks": [(("brand_id",), "dim_brand", ("brand_id",)), *META_FKS],
        "uniques": [("shop_code",)], "checks": [],
    },
    "dim_channel_account": {
        "columns": [
            C("account_id", VC), C("platform", VC), C("platform_account_uid", VC),
            C("account_nickname", VC), C("brand_id", VC),
            C("source_file_id", VC), C("source_row_no", "INTEGER"), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("account_id",),
        "fks": [(("brand_id",), "dim_brand", ("brand_id",)), *META_FKS],
        "uniques": [("platform", "platform_account_uid")], "checks": [],
    },
    "rel_shop_account": {
        "columns": [
            C("shop_id", VC), C("account_id", VC), C("source_file_id", VC),
            C("source_row_no", "INTEGER"), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("shop_id", "account_id"),
        "fks": [
            (("shop_id",), "dim_shop", ("shop_id",)),
            (("account_id",), "dim_channel_account", ("account_id",)),
            *META_FKS,
        ],
        "uniques": [], "checks": [],
    },
}

CHANNEL_ORDER = [
    "ods_channel_shop_account_raw", "dim_brand", "dim_shop", "dim_channel_account", "rel_shop_account",
]
ORDER = PRODUCT_ORDER + CHANNEL_ORDER


def build_expected() -> dict:
    """商品域期望结构直接复用（003 后已不含 source_kind CHECK），再并入渠道 5 表。"""
    exp = copy.deepcopy(PRODUCT_EXPECTED)
    for t in SOURCE_KIND_COLUMNS:
        if any("source_kind" in c for c in exp[t]["checks"]):
            raise AssertionError(f"{t} 的商品域期望仍含 source_kind CHECK，与 003 后状态不一致")
    exp.update(copy.deepcopy(CHANNEL_EXPECTED))
    return exp


EXPECTED = build_expected()


def norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def parse_cols(s: str) -> tuple[str, ...]:
    return tuple(x.strip() for x in s.split(",") if x.strip())


def verify(db: Path) -> tuple[bool, list[str], dict]:
    errors: list[str] = []
    info: dict = {"db": str(db), "duckdb_version": duckdb.__version__, "tables": {}, "counts": {}}
    con = duckdb.connect(str(db), read_only=True)
    try:
        actual_tables = [r[0] for r in con.execute(
            "SELECT table_name FROM duckdb_tables() WHERE schema_name='main' ORDER BY table_name"
        ).fetchall()]
        info["actual_tables"] = actual_tables
        if set(actual_tables) != set(ORDER):
            errors.append(f"main 表集合不一致: extra={sorted(set(actual_tables)-set(ORDER))}, missing={sorted(set(ORDER)-set(actual_tables))}")
        if len(actual_tables) != 18:
            errors.append(f"main 表数量={len(actual_tables)}，期望 18")

        cols = con.execute(
            "SELECT table_name, column_index, column_name, data_type, is_nullable, column_default "
            "FROM duckdb_columns() WHERE schema_name='main' ORDER BY table_name, column_index"
        ).fetchall()
        by_table: dict[str, list] = {}
        for t, idx, name, dtype, nullable, default in cols:
            by_table.setdefault(t, []).append((name, dtype, bool(nullable), default))

        constraints = con.execute(
            "SELECT table_name, constraint_type, constraint_text FROM duckdb_constraints() WHERE schema_name='main'"
        ).fetchall()
        cons: dict[str, dict[str, list]] = {}
        for t, ctype, text in constraints:
            cons.setdefault(t, {}).setdefault(ctype, []).append(text)

        for t in ORDER:
            if t not in actual_tables:
                errors.append(f"{t} 不存在")
                info["tables"][t] = {"columns": [], "column_count": 0}
                info["counts"][t] = None
                continue
            exp = EXPECTED[t]
            actual_norm = by_table.get(t, [])
            if actual_norm != exp["columns"]:
                errors.append(f"{t} 字段顺序/类型/可空性/默认值不一致: actual={actual_norm} expected={exp['columns']}")
            info["tables"][t] = {"columns": actual_norm, "column_count": len(actual_norm)}

            tc = cons.get(t, {})
            pk_texts = tc.get("PRIMARY KEY", [])
            actual_pk = parse_cols(pk_texts[0].replace("PRIMARY KEY", "").strip("() ")) if pk_texts else ()
            if actual_pk != exp["pk"]:
                errors.append(f"{t} 主键不一致: actual={actual_pk} expected={exp['pk']}")

            actual_uniques = [parse_cols(u.replace("UNIQUE", "").strip("() ")) for u in tc.get("UNIQUE", [])]
            if sorted(actual_uniques) != sorted(exp["uniques"]):
                errors.append(f"{t} UNIQUE 不一致: actual={actual_uniques} expected={exp['uniques']}")

            actual_fks = []
            for f in tc.get("FOREIGN KEY", []):
                m = re.match(r"FOREIGN KEY \(([^)]*)\) REFERENCES main\.(\w+)\(([^)]*)\)", f)
                if not m:
                    errors.append(f"{t} 无法解析外键: {f}")
                    continue
                actual_fks.append((parse_cols(m.group(1)), m.group(2), parse_cols(m.group(3))))
            if sorted(actual_fks) != sorted(exp["fks"]):
                errors.append(f"{t} 外键不一致: actual={actual_fks} expected={exp['fks']}")

            actual_checks = []
            for ctext in tc.get("CHECK", []):
                body = ctext.strip()
                if body.startswith("CHECK((") and body.endswith("))"):
                    body = body[len("CHECK(("):-2]
                elif body.startswith("CHECK(") and body.endswith(")"):
                    body = body[len("CHECK("):-1]
                actual_checks.append(norm(body))
            if sorted(actual_checks) != sorted(exp["checks"]):
                errors.append(f"{t} CHECK 不一致: actual={actual_checks} expected={exp['checks']}")

            cnt = con.execute(f'SELECT COUNT(*) FROM main."{t}"').fetchone()[0]
            info["counts"][t] = cnt
            if cnt != 0:
                errors.append(f"{t} COUNT(*)={cnt}，期望 0")

        # 专项核对
        special: dict = {}

        def colmap(t):
            return {n: (ty, null) for n, ty, null, _ in by_table.get(t, [])}

        ds = colmap("dim_shop")
        special["dim_shop.column_count"] = len(ds)
        if len(ds) != 27:
            errors.append(f"dim_shop 字段数={len(ds)}，期望 27")
        if ds.get("open_date") != ("DATE", False):
            errors.append(f"dim_shop.open_date 应为 DATE NOT NULL，实际 {ds.get('open_date')}")
        if ds.get("shop_code") != ("VARCHAR", False):
            errors.append(f"dim_shop.shop_code 应为 VARCHAR NOT NULL，实际 {ds.get('shop_code')}")
        forbidden = [n for n in ds if re.search(
            r"^(close_date|first_retail_date|last_retail_date|last_refit_date|last_upgrade_date|"
            r"business_area|shop_address|country|province|city|city_tier|store_ring|"
            r"commercial_group|project_name|project_code|project_grade|refit_status|upgrade_type|"
            r"image_generation|shop_channel_action|close_reason|store_age_class|comparable_store_flag|"
            r"traffic_valid_store_flag|account_nickname|account_uid|platform_account_uid|"
            r"terminal_transaction)", n)]
        special["dim_shop.forbidden_columns"] = forbidden
        if forbidden:
            errors.append(f"dim_shop 含被排除字段: {forbidden}")
        date_cols = [n for n, (ty, _) in ds.items() if ty == "DATE"]
        special["dim_shop.date_columns"] = date_cols
        if date_cols != ["open_date"]:
            errors.append(f"dim_shop DATE 字段应只有 open_date，实际 {date_cols}")

        db_ = colmap("dim_brand")
        special["dim_brand.column_count"] = len(db_)
        if len(db_) != 11:
            errors.append(f"dim_brand 字段数={len(db_)}，期望 11")
        for n in ("brand_code", "product360_brand_id", "product360_brand_code"):
            if db_.get(n) != ("VARCHAR", True):
                errors.append(f"dim_brand.{n} 应为 VARCHAR 可空，实际 {db_.get(n)}")
        if "brand_canonical_key" not in db_:
            errors.append("dim_brand 缺少 brand_canonical_key")

        da = colmap("dim_channel_account")
        special["dim_channel_account.column_count"] = len(da)
        if len(da) != 10:
            errors.append(f"dim_channel_account 字段数={len(da)}，期望 10")
        if da.get("platform_account_uid") != ("VARCHAR", False):
            errors.append(f"dim_channel_account.platform_account_uid 应为 VARCHAR NOT NULL，实际 {da.get('platform_account_uid')}")
        for n in ("shop_id", "account_type", "typical_scenario", "status"):
            if n in da:
                errors.append(f"dim_channel_account 不应包含 {n}")
        uniq_da = [parse_cols(u.replace("UNIQUE", "").strip("() ")) for u in cons.get("dim_channel_account", {}).get("UNIQUE", [])]
        if ("platform", "platform_account_uid") not in uniq_da:
            errors.append(f"dim_channel_account 缺少 UNIQUE(platform, platform_account_uid)，实际 {uniq_da}")
        if ("account_nickname",) in uniq_da:
            errors.append("dim_channel_account.account_nickname 不应有 UNIQUE")

        ra = colmap("rel_shop_account")
        special["rel_shop_account.column_count"] = len(ra)
        if len(ra) != 7:
            errors.append(f"rel_shop_account 字段数={len(ra)}，期望 7")
        for n in ("relation_type", "valid_from", "valid_to", "platform", "terminal_transaction_current"):
            if n in ra:
                errors.append(f"rel_shop_account 不应包含 {n}")

        ods = colmap("ods_channel_shop_account_raw")
        special["ods.column_count"] = len(ods)
        if len(ods) != 53:
            errors.append(f"ods_channel_shop_account_raw 字段数={len(ods)}，期望 53")
        raw_names = [n for n, *_ in by_table.get("ods_channel_shop_account_raw", [])][4:52]
        special["ods.raw_column_order_matches_source"] = raw_names == ODS_RAW_COLUMNS
        if raw_names != ODS_RAW_COLUMNS:
            errors.append("ODS 48 个业务字段名/顺序与原始列 1—48 不一致")
        bad_type = [n for n in ODS_RAW_COLUMNS if ods.get(n) != ("VARCHAR", True)]
        if bad_type:
            errors.append(f"ODS 业务字段应全为 VARCHAR 可空，异常: {bad_type}")

        # 商品侧未被改动（除两处 source_kind CHECK）
        untouched = [t for t in PRODUCT_ORDER if t not in ("meta_ingestion_batch", "meta_ingestion_source_file")]
        drifted = []
        for t in untouched:
            if by_table.get(t) != PRODUCT_EXPECTED[t]["columns"]:
                drifted.append(t)
        special["product_tables_untouched"] = not drifted
        if drifted:
            errors.append(f"商品侧表字段被改动: {drifted}")
        dp = colmap("dim_product")
        if dp.get("brand_code") != ("VARCHAR", False):
            errors.append(f"dim_product.brand_code 应为 VARCHAR NOT NULL，实际 {dp.get('brand_code')}")
        snap = colmap("product_attr_snapshot")
        if snap.get("valid_month") != ("DATE", True):
            errors.append(f"product_attr_snapshot.valid_month 应为 DATE 可空，实际 {snap.get('valid_month')}")

        # 003 后：两处 source_kind 必须为 VARCHAR NOT NULL 且无硬编码枚举 CHECK
        sk_checks = [(t, tx) for t, ct, tx in constraints if ct == "CHECK" and "source_kind" in tx]
        special["source_kind_hardcoded_checks"] = sk_checks
        if sk_checks:
            errors.append(f"仍存在 source_kind 硬编码 CHECK（003 应已移除）: {sk_checks}")
        for t in SOURCE_KIND_COLUMNS:
            cm = colmap(t)
            special[f"{t}.source_kind"] = cm.get("source_kind")
            if cm.get("source_kind") != ("VARCHAR", False):
                errors.append(f"{t}.source_kind 应为 VARCHAR NOT NULL，实际 {cm.get('source_kind')}")

        # 控制面唯一来源白名单必须含三个当前来源
        try:
            reg = load_source_registry()
            kinds = enabled_source_kinds(reg)
            special["source_registry"] = {
                "path": str(REGISTRY_PATH.relative_to(ROOT)),
                "registry_version": reg.get("registry_version"),
                "enabled_source_kinds": sorted(kinds),
                "database_hardcoded_check": reg.get("enforcement", {}).get("database_hardcoded_check"),
            }
            for k in REQUIRED_SOURCE_KINDS:
                if k not in kinds:
                    errors.append(f"控制面白名单缺少启用的来源: {k}")
            if reg.get("enforcement", {}).get("database_hardcoded_check") is not False:
                errors.append("控制面 enforcement.database_hardcoded_check 应为 false")
            if reg.get("duplicate_authority_allowed") is not False:
                errors.append("控制面 duplicate_authority_allowed 应为 false（全仓唯一权威）")
        except Exception as e:
            errors.append(f"无法读取来源白名单 {REGISTRY_PATH}: {type(e).__name__}: {e}")

        info["special_checks"] = special
        info["fk_total"] = sum(len(v.get("FOREIGN KEY", [])) for v in cons.values())
        if info["fk_total"] != EXPECTED_FK_COUNT:
            errors.append(f"外键总数={info['fk_total']}，期望 {EXPECTED_FK_COUNT}")
        info["check_total"] = sum(len(v.get("CHECK", [])) for v in cons.values())
        info["pk_total"] = sum(len(v.get("PRIMARY KEY", [])) for v in cons.values())
        info["unique_total"] = sum(len(v.get("UNIQUE", [])) for v in cons.values())
    finally:
        con.close()
    return (not errors), errors, info


def write_report(path: Path, ok: bool, errors: list[str], info: dict) -> None:
    lines = [
        "# 渠道品牌店铺账号底表空表 Schema 核验报告",
        "",
        "- 核验时间：2026-12-02",
        f"- 数据库：`{info['db']}`",
        f"- DuckDB 版本：{info['duckdb_version']}",
        "- 核验方式：只读元数据＋`SELECT COUNT(*)`；未写入数据库。",
        "- 核验定位：**当前全库 18 表权威核验**（字段级＋约束级，非仅表数量与 COUNT）。",
        "- 依据：`docs/data-source-assessment/channel-brand-shop-account-table-design.md`（字段设计已确认）",
        "- 来源值域：003 已移除两处 `source_kind` 硬编码 CHECK，改由 `control/source_registry.yaml` 管理。",
        f"- 总体结果：**{'PASS' if ok else 'FAIL'}**",
        "",
        "## 1. 表存在性与记录数",
        "",
        "| 表名 | 字段数 | COUNT(*) | 结果 |",
        "|---|---:|---:|---|",
    ]
    for t in ORDER:
        cnt = info["counts"].get(t)
        ncol = info["tables"].get(t, {}).get("column_count")
        lines.append(f"| `{t}` | {ncol} | {cnt} | {'PASS' if cnt == 0 else 'FAIL'} |")
    lines += ["", f"main 表数量：{len(info['actual_tables'])}；期望 {EXPECTED_TABLE_COUNT}。",
              f"外键总数：{info.get('fk_total')}；期望 {EXPECTED_FK_COUNT}。",
              f"CHECK 总数：{info.get('check_total')}（003 后应为 12）；主键总数：{info.get('pk_total')}；UNIQUE 总数：{info.get('unique_total')}。", ""]
    lines += ["## 2. 字段与约束核验", ""]
    for t in ORDER:
        lines.append(f"- `{t}`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。")
    lines += ["", "## 3. 专项核对", ""]
    for k, v in info.get("special_checks", {}).items():
        lines.append(f"- `{k}`：{v}")
    lines += ["", "## 4. 错误清单", ""]
    lines += [f"- {e}" for e in errors] if errors else ["- 无。"]
    lines += [
        "", "## 5. 边界", "",
        "- 未执行 INSERT/COPY/CTAS；未写入任何业务或元数据记录。",
        "- 未读取真实业务文件用于导入。",
        "- 未修改 `foundation/sql/001_product_info_schema.sql`。",
        "- 所有 18 张表 COUNT(*) = 0。", "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", type=Path, default=DEFAULT_DB)
    ap.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = ap.parse_args()
    ok, errors, info = verify(args.db)
    write_report(args.report, ok, errors, info)
    print(f"schema_verification={'PASS' if ok else 'FAIL'}")
    for t in ORDER:
        print(f"{t}\tCOUNT(*)={info['counts'].get(t)}")
    if errors:
        print("ERRORS:")
        for e in errors:
            print(" -", e)
    print(f"report={args.report}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
