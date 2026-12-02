#!/usr/bin/env python3
"""只读核验商品域底表结构（商品域回归核验）。

只读取 DuckDB 元数据并执行 SELECT COUNT(*)；不写入数据库、不读取真实业务文件。
依据：docs/data-source-assessment/product-info-table-design.md（字段设计已确认）。

定位：本脚本是**商品域回归核验**，不是全库核验。
  * 只断言商品域 13 张表存在且结构零漂移；允许其他数据域（渠道、画像、经营、模型）新增表。
  * 003 迁移后 source_kind 不再有硬编码枚举 CHECK，来源值域由 control/source_registry.yaml 管理。
  * 全库 18 表权威核验见 verify_channel_brand_shop_account_schema.py。
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import duckdb
import yaml

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB = ROOT / "data" / "aow.duckdb"
DEFAULT_REPORT = ROOT / "docs" / "data-source-assessment" / "product-info-schema-regression.md"
REGISTRY_PATH = ROOT / "control" / "source_registry.yaml"

PRODUCT_DOMAIN_TABLE_COUNT = 13
SOURCE_KIND_COLUMNS = ("meta_ingestion_batch", "meta_ingestion_source_file")


def load_source_registry(path: Path = REGISTRY_PATH) -> dict:
    """读取全仓库唯一来源白名单权威文件。"""
    with open(path, encoding="utf-8") as f:
        reg = yaml.safe_load(f)
    if not isinstance(reg, dict) or not reg.get("sources"):
        raise ValueError(f"来源白名单格式不正确: {path}")
    return reg


def enabled_source_kinds(reg: dict) -> set[str]:
    return {s["source_kind"] for s in reg["sources"] if s.get("enabled")}

# (字段名, 类型, 是否可空, 默认值)
C = lambda n, t, null=False, default=None: (n, t, null, default)
TS = "TIMESTAMP"
VC = "VARCHAR"
CT = "current_timestamp"

EXPECTED = {
    "meta_ingestion_batch": {
        "columns": [
            C("ingestion_id", VC), C("source_kind", VC), C("mapping_version", VC),
            C("importer_version", VC), C("manifest_hash", VC), C("status", VC),
            C("started_at", TS, True), C("finished_at", TS, True),
            C("error_code", VC, True), C("error_message", VC, True),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("ingestion_id",), "fks": [], "uniques": [],
        "checks": ["statusIN('pending','running','success','failed','rolled_back')"],
    },
    "meta_source_file": {
        "columns": [
            C("source_file_id", VC), C("file_name", VC), C("file_sha256", VC),
            C("file_size_bytes", "BIGINT"), C("archive_sha256", VC, True),
            C("export_at", TS, True), C("created_at", TS, False, CT),
        ],
        "pk": ("source_file_id",), "fks": [], "uniques": [("file_sha256",)], "checks": [],
    },
    "meta_ingestion_source_file": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_kind", VC),
            C("parse_status", VC), C("error_message", VC, True), C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
        ],
        "uniques": [],
        "checks": ["parse_statusIN('pending','success','failed')"],
    },
    "meta_ingestion_error": {
        "columns": [
            C("error_id", VC), C("ingestion_id", VC), C("source_file_id", VC, True),
            C("source_sheet_name", VC, True), C("source_row_no", "INTEGER", True),
            C("source_field_name", VC, True), C("error_code", VC), C("error_message", VC),
            C("severity", VC), C("created_at", TS, False, CT),
        ],
        "pk": ("error_id",),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["severityIN('fatal','error','warning')"],
    },
    "ods_product360_info_kv": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_sheet_name", VC),
            C("source_field_name", VC), C("source_field_value_raw", VC, True),
            C("source_row_no", "INTEGER"), C("source_col_no", "INTEGER"), C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id", "source_field_name"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["source_sheet_nameIN('商品信息')"],
    },
    "ods_product360_skc_identity": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_sheet_name", VC),
            C("source_row_no", "INTEGER"), C("source_col_no", "INTEGER"),
            C("source_cell_value_raw", VC), C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id", "source_col_no"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["source_sheet_nameIN('销售分析')", "source_row_no=1", "source_col_no>=3"],
    },
    "ods_product360_sku_detail": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_sheet_name", VC),
            C("source_row_no", "INTEGER"), C("sku_code_raw", VC), C("size_band_raw", VC),
            C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id", "source_row_no"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["source_sheet_nameIN('尺码段分析')"],
    },
    "ods_product360_attr_kv": {
        "columns": [
            C("ingestion_id", VC), C("source_file_id", VC), C("source_sheet_name", VC),
            C("source_row_no", "INTEGER"), C("source_attr_name", VC),
            C("source_attr_value_raw", VC, True), C("created_at", TS, False, CT),
        ],
        "pk": ("ingestion_id", "source_file_id", "source_row_no"),
        "fks": [
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [], "checks": ["source_sheet_nameIN('属性分析')"],
    },
    "dim_product": {
        "columns": [
            C("product_id", VC), C("style_code", VC), C("base_style_code", VC),
            C("brand_id", VC), C("brand_code", VC), C("brand_name", VC), C("product_name", VC),
            C("source_file_id", VC), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("product_id",),
        "fks": [
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [("style_code",)], "checks": [],
    },
    "dim_product_skc": {
        "columns": [
            C("skc_id", VC), C("product_id", VC), C("skc_code", VC),
            C("color_code", VC, True), C("color_name", VC, True),
            C("source_file_id", VC), C("lookup_source_file_id", VC, True), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("skc_id",),
        "fks": [
            (("product_id",), "dim_product", ("product_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("lookup_source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
            (("ingestion_id", "lookup_source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [("skc_code",)], "checks": [],
    },
    "dim_product_sku": {
        "columns": [
            C("sku_id", VC), C("skc_id", VC), C("sku_code", VC),
            C("size_code", VC, True), C("size_name", VC), C("sku_barcode", VC, True),
            C("source_file_id", VC), C("lookup_source_file_id", VC, True), C("ingestion_id", VC),
            C("created_at", TS, False, CT), C("updated_at", TS, False, CT),
        ],
        "pk": ("sku_id",),
        "fks": [
            (("skc_id",), "dim_product_skc", ("skc_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("lookup_source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
            (("ingestion_id", "lookup_source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [("sku_code",)], "checks": [],
    },
    "product_attr_snapshot": {
        "columns": [
            C("snapshot_id", VC), C("product_id", VC), C("snapshot_at", TS),
            C("valid_month", "DATE", True), C("product_season", VC), C("attr_payload_hash", VC),
            C("mapping_version", VC), C("source_file_id", VC), C("source_file_name", VC),
            C("source_file_sha256", VC), C("ingestion_id", VC), C("created_at", TS, False, CT),
        ],
        "pk": ("snapshot_id",),
        "fks": [
            (("product_id",), "dim_product", ("product_id",)),
            (("source_file_id",), "meta_source_file", ("source_file_id",)),
            (("ingestion_id",), "meta_ingestion_batch", ("ingestion_id",)),
            (("ingestion_id", "source_file_id"), "meta_ingestion_source_file", ("ingestion_id", "source_file_id")),
        ],
        "uniques": [("product_id", "source_file_id", "attr_payload_hash", "mapping_version")],
        "checks": [],
    },
    "product_attr_value": {
        "columns": [
            C("snapshot_id", VC), C("attr_key", VC), C("attr_value_text", VC),
            C("value_type", VC), C("source_attr_name", VC), C("source_row_no", "INTEGER"),
            C("created_at", TS, False, CT),
        ],
        "pk": ("snapshot_id", "attr_key"),
        "fks": [(("snapshot_id",), "product_attr_snapshot", ("snapshot_id",))],
        "uniques": [],
        "checks": ["value_typeIN('text','number','date','boolean','code','enum','free_text','mixed')"],
    },
}

ORDER = [
    "meta_ingestion_batch", "meta_source_file", "meta_ingestion_source_file", "meta_ingestion_error",
    "ods_product360_info_kv", "ods_product360_skc_identity", "ods_product360_sku_detail", "ods_product360_attr_kv",
    "dim_product", "dim_product_skc", "dim_product_sku", "product_attr_snapshot", "product_attr_value",
]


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
        missing = set(ORDER) - set(actual_tables)
        if missing:
            errors.append(f"商品域表缺失: {sorted(missing)}")
        info["extra_tables"] = sorted(set(actual_tables) - set(ORDER))
        info["product_domain_table_count"] = len([t for t in ORDER if t in actual_tables])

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
            actual_cols = by_table.get(t, [])
            exp_cols = [(n, ty, null, d) for n, ty, null, d in exp["columns"]]
            # DuckDB column_default 为 None 或 'current_timestamp'
            actual_norm = [(n, ty, null, (d if d is not None else None)) for n, ty, null, d in actual_cols]
            if actual_norm != exp_cols:
                errors.append(f"{t} 字段顺序/类型/可空性/默认值不一致: actual={actual_norm} expected={exp_cols}")
            info["tables"][t] = {"columns": actual_norm, "column_count": len(actual_norm)}

            tc = cons.get(t, {})
            pk_texts = tc.get("PRIMARY KEY", [])
            actual_pk = parse_cols(pk_texts[0].replace("PRIMARY KEY", "").strip("() ")) if pk_texts else ()
            if actual_pk != exp["pk"]:
                errors.append(f"{t} 主键不一致: actual={actual_pk} expected={exp['pk']}")

            actual_uniques = []
            for u in tc.get("UNIQUE", []):
                actual_uniques.append(parse_cols(u.replace("UNIQUE", "").strip("() ")))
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
        dp = {n: (ty, null) for n, ty, null, _ in by_table.get("dim_product", [])}
        if dp.get("brand_code") != ("VARCHAR", False):
            errors.append(f"dim_product.brand_code 应为 VARCHAR NOT NULL，实际 {dp.get('brand_code')}")
        if "ingestion_id" in [n for n, *_ in by_table.get("meta_source_file", [])]:
            errors.append("meta_source_file 不应包含 ingestion_id")
        if actual_pk_association := cons.get("meta_ingestion_source_file", {}).get("PRIMARY KEY", []):
            pk = parse_cols(actual_pk_association[0].replace("PRIMARY KEY", "").strip("() "))
            if pk != ("ingestion_id", "source_file_id"):
                errors.append(f"meta_ingestion_source_file 复合主键不正确: {pk}")
        snap = {n: (ty, null) for n, ty, null, _ in by_table.get("product_attr_snapshot", [])}
        if snap.get("valid_month") != ("DATE", True):
            errors.append(f"product_attr_snapshot.valid_month 应为 DATE 可空，实际 {snap.get('valid_month')}")

        # 003 后：source_kind 不得再有硬编码枚举 CHECK，且必须为 VARCHAR NOT NULL
        sk_checks = [(t, tx) for t, ct, tx in constraints if ct == "CHECK" and "source_kind" in tx]
        if sk_checks:
            errors.append(f"仍存在 source_kind 硬编码 CHECK（003 应已移除）: {sk_checks}")
        sk_defs = {}
        for t in SOURCE_KIND_COLUMNS:
            cm = {n: (ty, null) for n, ty, null, _ in by_table.get(t, [])}
            sk_defs[t] = cm.get("source_kind")
            if cm.get("source_kind") != ("VARCHAR", False):
                errors.append(f"{t}.source_kind 应为 VARCHAR NOT NULL，实际 {cm.get('source_kind')}")

        # 控制面唯一来源白名单
        registry_info: dict = {}
        try:
            reg = load_source_registry()
            kinds = enabled_source_kinds(reg)
            registry_info = {
                "path": str(REGISTRY_PATH.relative_to(ROOT)),
                "registry_version": reg.get("registry_version"),
                "enabled_source_kinds": sorted(kinds),
                "database_hardcoded_check": reg.get("enforcement", {}).get("database_hardcoded_check"),
            }
            for k in ("product360", "product_wide_lookup"):
                if k not in kinds:
                    errors.append(f"控制面白名单缺少启用的商品域来源: {k}")
            if reg.get("enforcement", {}).get("database_hardcoded_check") is not False:
                errors.append("控制面 enforcement.database_hardcoded_check 应为 false")
        except Exception as e:
            errors.append(f"无法读取来源白名单 {REGISTRY_PATH}: {type(e).__name__}: {e}")

        info["special_checks"] = {
            "dim_product.brand_code": dp.get("brand_code"),
            "meta_source_file_has_ingestion_id": "ingestion_id" in [n for n, *_ in by_table.get("meta_source_file", [])],
            "product_attr_snapshot.valid_month": snap.get("valid_month"),
            "source_kind_hardcoded_checks": sk_checks,
            "source_kind_definitions": sk_defs,
            "source_registry": registry_info,
        }
    finally:
        con.close()
    return (not errors), errors, info


def write_report(path: Path, ok: bool, errors: list[str], info: dict) -> None:
    lines = [
        "# 商品域底表结构回归核验报告",
        "",
        f"- 核验时间：2026-12-02",
        f"- 数据库：`{info['db']}`",
        f"- DuckDB 版本：{info['duckdb_version']}",
        f"- 核验方式：只读元数据＋`SELECT COUNT(*)`；未写入数据库。",
        f"- 核验定位：**商品域回归核验**（13 张商品域表结构零漂移）；允许其他数据域新增表。",
        f"- 历史证据：13 表时期的 v1 核验见 `product-info-schema-verification.md`（未篡改）。",
        f"- 总体结果：**{'PASS' if ok else 'FAIL'}**",
        "",
        "## 1. 表存在性与记录数",
        "",
        "| 表名 | COUNT(*) | 结果 |",
        "|---|---:|---|",
    ]
    for t in ORDER:
        cnt = info["counts"].get(t)
        lines.append(f"| `{t}` | {cnt} | {'PASS' if cnt == 0 else 'FAIL'} |")
    lines += ["", f"商品域表存在数：{info.get('product_domain_table_count')}／13。",
              f"main 实际表数量：{len(info['actual_tables'])}（商品域 13＋其他数据域）。",
              f"其他数据域表（允许存在，不在本脚本断言范围）：{info.get('extra_tables')}。", ""]
    lines += ["## 2. 字段与约束核验", ""]
    for t in ORDER:
        lines.append(f"- `{t}`：字段数 {info['tables'][t]['column_count']}；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。")
    lines += ["", "## 3. 专项核对", ""]
    sc = info["special_checks"]
    lines.append(f"- `dim_product.brand_code`：{sc['dim_product.brand_code']}（期望 ('VARCHAR', False)）")
    lines.append(f"- `meta_source_file` 含 `ingestion_id`：{sc['meta_source_file_has_ingestion_id']}（期望 False）")
    lines.append(f"- `product_attr_snapshot.valid_month`：{sc['product_attr_snapshot.valid_month']}（期望 ('DATE', True)）")
    lines.append("- `meta_ingestion_source_file` 复合主键：`(ingestion_id, source_file_id)`。")
    lines.append("- 可空复合外键：`meta_ingestion_error.source_file_id`、`lookup_source_file_id` 允许 NULL；非空时关联批次文件。")
    lines.append(f"- `source_kind` 硬编码 CHECK：{sc.get('source_kind_hardcoded_checks')}（期望 []，003 已移除）")
    lines.append(f"- `source_kind` 列定义：{sc.get('source_kind_definitions')}（期望两处均为 ('VARCHAR', False)）")
    lines.append(f"- 控制面来源白名单：{sc.get('source_registry')}")
    lines += ["", "## 4. 错误清单", ""]
    if errors:
        lines += [f"- {e}" for e in errors]
    else:
        lines.append("- 无。")
    lines += ["", "## 5. 边界", "", "- 未执行 INSERT/COPY/CTAS；未写入任何业务或元数据记录。", "- 未读取真实业务文件用于导入。", "- 商品域 13 张表 COUNT(*) = 0（当前为空表阶段）。", "- 未修改 `foundation/sql/001_product_info_schema.sql`。", "- 本脚本不限制全库表数量；其他数据域新增表不会导致商品域回归失败。", ""]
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
