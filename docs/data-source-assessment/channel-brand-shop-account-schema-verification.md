# 渠道品牌店铺账号底表空表 Schema 核验报告

- 核验时间：2026-12-02
- 数据库：`/Users/huangbo/Dev/Audience-Operation-Workspace/data/aow.duckdb`
- DuckDB 版本：1.4.4
- 核验方式：只读元数据＋`SELECT COUNT(*)`；未写入数据库。
- 核验定位：**当前全库 18 表权威核验**（字段级＋约束级，非仅表数量与 COUNT）。
- 依据：`docs/data-source-assessment/channel-brand-shop-account-table-design.md`（字段设计已确认）
- 来源值域：003 已移除两处 `source_kind` 硬编码 CHECK，改由 `control/source_registry.yaml` 管理。
- 总体结果：**PASS**

## 1. 表存在性与记录数

| 表名 | 字段数 | COUNT(*) | 结果 |
|---|---:|---:|---|
| `meta_ingestion_batch` | 12 | 0 | PASS |
| `meta_source_file` | 7 | 0 | PASS |
| `meta_ingestion_source_file` | 6 | 0 | PASS |
| `meta_ingestion_error` | 10 | 0 | PASS |
| `ods_product360_info_kv` | 8 | 0 | PASS |
| `ods_product360_skc_identity` | 7 | 0 | PASS |
| `ods_product360_sku_detail` | 7 | 0 | PASS |
| `ods_product360_attr_kv` | 7 | 0 | PASS |
| `dim_product` | 11 | 0 | PASS |
| `dim_product_skc` | 10 | 0 | PASS |
| `dim_product_sku` | 11 | 0 | PASS |
| `product_attr_snapshot` | 12 | 0 | PASS |
| `product_attr_value` | 7 | 0 | PASS |
| `ods_channel_shop_account_raw` | 53 | 0 | PASS |
| `dim_brand` | 11 | 0 | PASS |
| `dim_shop` | 27 | 0 | PASS |
| `dim_channel_account` | 10 | 0 | PASS |
| `rel_shop_account` | 7 | 0 | PASS |

main 表数量：18；期望 18。
外键总数：55；期望 55。
CHECK 总数：12（003 后应为 12）；主键总数：18；UNIQUE 总数：8。

## 2. 字段与约束核验

- `meta_ingestion_batch`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `meta_source_file`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `meta_ingestion_source_file`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `meta_ingestion_error`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `ods_product360_info_kv`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `ods_product360_skc_identity`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `ods_product360_sku_detail`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `ods_product360_attr_kv`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_product`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_product_skc`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_product_sku`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `product_attr_snapshot`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `product_attr_value`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `ods_channel_shop_account_raw`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_brand`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_shop`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `dim_channel_account`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。
- `rel_shop_account`：字段顺序/类型/可空性/默认值、PK、FK、UNIQUE、CHECK 已逐项比对。

## 3. 专项核对

- `dim_shop.column_count`：27
- `dim_shop.forbidden_columns`：[]
- `dim_shop.date_columns`：['open_date']
- `dim_brand.column_count`：11
- `dim_channel_account.column_count`：10
- `rel_shop_account.column_count`：7
- `ods.column_count`：53
- `ods.raw_column_order_matches_source`：True
- `product_tables_untouched`：True
- `source_kind_hardcoded_checks`：[]
- `meta_ingestion_batch.source_kind`：('VARCHAR', False)
- `meta_ingestion_source_file.source_kind`：('VARCHAR', False)
- `source_registry`：{'path': 'control/source_registry.yaml', 'registry_version': 'v1.0.0', 'enabled_source_kinds': ['channel_shop_account', 'product360', 'product_wide_lookup'], 'database_hardcoded_check': False}

## 4. 错误清单

- 无。

## 5. 边界

- 未执行 INSERT/COPY/CTAS；未写入任何业务或元数据记录。
- 未读取真实业务文件用于导入。
- 未修改 `foundation/sql/001_product_info_schema.sql`。
- 所有 18 张表 COUNT(*) = 0。
