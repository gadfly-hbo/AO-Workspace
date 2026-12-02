# 商品信息底表空表 Schema 核验报告

> **历史快照定位（2026-12-02 追加说明，原始核验内容未篡改）**：本报告记录的是 **v1 时期、main schema 恰好 13 张表** 的商品域核验结果，当时两处 `source_kind` 仍为商品来源硬编码 CHECK。
> 此后 002 新增 5 张渠道表并扩展两处值域，003 又移除两处硬编码 CHECK、改由 `control/source_registry.yaml` 管理。
> **当前状态**请见 [商品域回归核验报告](./product-info-schema-regression.md)、[全库 18 表核验报告](./channel-brand-shop-account-schema-verification.md) 与 [渠道底表结构 v1 收尾说明](./channel-brand-shop-account-schema-closeout.md)。

- 核验时间：2026-12-02
- 数据库：`/Users/huangbo/Dev/Audience-Operation-Workspace/data/aow.duckdb`
- DuckDB 版本：1.4.4
- 核验方式：只读元数据＋`SELECT COUNT(*)`；未写入数据库。
- 总体结果：**PASS**

## 1. 表存在性与记录数

| 表名 | COUNT(*) | 结果 |
|---|---:|---|
| `meta_ingestion_batch` | 0 | PASS |
| `meta_source_file` | 0 | PASS |
| `meta_ingestion_source_file` | 0 | PASS |
| `meta_ingestion_error` | 0 | PASS |
| `ods_product360_info_kv` | 0 | PASS |
| `ods_product360_skc_identity` | 0 | PASS |
| `ods_product360_sku_detail` | 0 | PASS |
| `ods_product360_attr_kv` | 0 | PASS |
| `dim_product` | 0 | PASS |
| `dim_product_skc` | 0 | PASS |
| `dim_product_sku` | 0 | PASS |
| `product_attr_snapshot` | 0 | PASS |
| `product_attr_value` | 0 | PASS |

main 表数量：13；期望 13。

## 2. 字段与约束核验

- `meta_ingestion_batch`：字段数 12；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `meta_source_file`：字段数 7；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `meta_ingestion_source_file`：字段数 6；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `meta_ingestion_error`：字段数 10；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `ods_product360_info_kv`：字段数 8；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `ods_product360_skc_identity`：字段数 7；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `ods_product360_sku_detail`：字段数 7；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `ods_product360_attr_kv`：字段数 7；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `dim_product`：字段数 11；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `dim_product_skc`：字段数 10；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `dim_product_sku`：字段数 11；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `product_attr_snapshot`：字段数 12；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。
- `product_attr_value`：字段数 7；字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已比对。

## 3. 专项核对

- `dim_product.brand_code`：('VARCHAR', False)（期望 ('VARCHAR', False)）
- `meta_source_file` 含 `ingestion_id`：False（期望 False）
- `product_attr_snapshot.valid_month`：('DATE', True)（期望 ('DATE', True)）
- `meta_ingestion_source_file` 复合主键：`(ingestion_id, source_file_id)`。
- 可空复合外键：`meta_ingestion_error.source_file_id`、`lookup_source_file_id` 允许 NULL；非空时关联批次文件。

## 4. 错误清单

- 无。

## 5. 边界

- 未执行 INSERT/COPY/CTAS；未写入任何业务或元数据记录。
- 未读取真实业务文件用于导入。
- 所有 13 张表 COUNT(*) = 0。

## 6. Git 忽略与交付物

- `data/aow.duckdb` 被 `.gitignore` 的 `*.duckdb` 规则忽略。
- `data/aow.duckdb.wal` 被 `*.duckdb.wal` 规则忽略。
- `data/aow.duckdb.tmp` 被 `*.duckdb.tmp` / `*.tmp` 规则忽略。
- DDL：`foundation/sql/001_product_info_schema.sql`
- 核验脚本：`foundation/tests/verify_product_info_schema.py`
- 设计文档：`docs/data-source-assessment/product-info-table-design.md`（状态已更新为字段设计已确认）
- 未提交、未推送 Git。
