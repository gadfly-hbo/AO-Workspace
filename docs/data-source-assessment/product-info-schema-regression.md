# 商品域底表结构回归核验报告

- 核验时间：2026-12-02
- 数据库：`/Users/huangbo/Dev/Audience-Operation-Workspace/data/aow.duckdb`
- DuckDB 版本：1.4.4
- 核验方式：只读元数据＋`SELECT COUNT(*)`；未写入数据库。
- 核验定位：**商品域回归核验**（13 张商品域表结构零漂移）；允许其他数据域新增表。
- 历史证据：13 表时期的 v1 核验见 `product-info-schema-verification.md`（未篡改）。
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

商品域表存在数：13／13。
main 实际表数量：18（商品域 13＋其他数据域）。
其他数据域表（允许存在，不在本脚本断言范围）：['dim_brand', 'dim_channel_account', 'dim_shop', 'ods_channel_shop_account_raw', 'rel_shop_account']。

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
- `source_kind` 硬编码 CHECK：[]（期望 []，003 已移除）
- `source_kind` 列定义：{'meta_ingestion_batch': ('VARCHAR', False), 'meta_ingestion_source_file': ('VARCHAR', False)}（期望两处均为 ('VARCHAR', False)）
- 控制面来源白名单：{'path': 'control/source_registry.yaml', 'registry_version': 'v1.0.0', 'enabled_source_kinds': ['channel_shop_account', 'product360', 'product_wide_lookup'], 'database_hardcoded_check': False}

## 4. 错误清单

- 无。

## 5. 边界

- 未执行 INSERT/COPY/CTAS；未写入任何业务或元数据记录。
- 未读取真实业务文件用于导入。
- 商品域 13 张表 COUNT(*) = 0（当前为空表阶段）。
- 未修改 `foundation/sql/001_product_info_schema.sql`。
- 本脚本不限制全库表数量；其他数据域新增表不会导致商品域回归失败。
