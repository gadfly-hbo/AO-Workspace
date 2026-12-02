# 商品信息底表结构设计 v1 收尾说明

- 日期：2026-12-02
- 状态：**结构设计 v1 已完成；数据库仍为空；真实数据导入统一后置。**
- 工作分支：`feat/product-info-schema-v1`
- 关联文档：
  - [商品数据源探查报告](./product-source-exploration.md)
  - [商品信息底表字段级设计](./product-info-table-design.md)
  - [Schema 核验报告](./product-info-schema-verification.md)
  - [产品输入映射契约 v1](../contracts/product-input-mapping-v1.md)
  - [13 张空表 DDL](../../foundation/sql/001_product_info_schema.sql)

## 1. 已完成

1. 商品数据源探查报告已完成。
2. 商品信息底表字段级设计已确认。
3. 13 张空表 DDL 已创建并执行。
4. Schema 只读核验已完成。
5. 《产品输入映射契约 v1》已完成。

## 2. 实际只读核验结果

核验日期：2026-12-02。核验方式：`read_only=True` 连接 `data/aow.duckdb`，只读取元数据并执行 `SELECT COUNT(*)`；未执行写操作。

| 表 | COUNT(*) |
|---|---:|
| meta_ingestion_batch | 0 |
| meta_source_file | 0 |
| meta_ingestion_source_file | 0 |
| meta_ingestion_error | 0 |
| ods_product360_info_kv | 0 |
| ods_product360_skc_identity | 0 |
| ods_product360_sku_detail | 0 |
| ods_product360_attr_kv | 0 |
| dim_product | 0 |
| dim_product_skc | 0 |
| dim_product_sku | 0 |
| product_attr_snapshot | 0 |
| product_attr_value | 0 |

- main schema 恰好 13 张表，无额外业务表。
- 字段名、顺序、类型、可空性、默认值、主键、外键、唯一性、CHECK 与已确认设计一致。
- `dim_product.brand_code` 为 VARCHAR NOT NULL。
- `meta_source_file` 不含 `ingestion_id`；`meta_ingestion_source_file` 使用复合主键。
- `product_attr_snapshot.valid_month` 可空，当前无真实依据不填充。
- 契约检查 PASS：match_price 吊牌价代理、LIST_PRICE_PROXY、is_actual_transaction_price=false、廓形代理版型、卖点代理 FAB 24/30、品类中类、性别规则、group_tag 0/30 不替代、product_attribute 款属性。

## 3. 数据与后续边界

- 当前数据库仍为空，未导入真实业务数据。
- 根据用户决定，真实数据清洗、导入、幂等重放和数据验收统一后置，等全部库表结构建设完成后再做。
- 人群画像、经营事实、模型特征视图等属于后续数据域，不阻塞本次结构收尾。
- 面料词典、廓形值域、FAB 预测时点可用性和 group_tag 当前无值不阻塞空表结构收尾，但阻塞后续模型正式验收。
- 未修改历史 Archive 项目，未修改前端 Demo。
- 未提交 DuckDB 数据库、WAL、原始 ZIP、XLSX、CSV 或任何真实业务数据。

## 4. 当前状态补充（2026-12-02，渠道 v1 与 003 之后）

本文档第 1—3 节是**商品域 v1（13 表）时期的历史收尾记录，原文保留未篡改**。此后发生的变化：

- main schema 由 13 张表扩展为 **18 张表**（新增 `ods_channel_shop_account_raw`、`dim_brand`、`dim_shop`、`dim_channel_account`、`rel_shop_account`），全部仍为 0 行。
- 002 曾扩展两处 `source_kind` 值域；**003 已移除这两处硬编码 CHECK**，两列统一为 `VARCHAR NOT NULL`，来源值域改由 [`control/source_registry.yaml`](../../control/source_registry.yaml) 管理。
- `verify_product_info_schema.py` 已从「全库只能 13 表」改造为**商品域回归核验**，允许其他数据域新增表；商品域字段与约束严格检查全部保留，当前 **PASS**。
- 商品域 13 张表结构零漂移；001 文件未修改。
- 真实数据清洗、导入与验收仍然后置；人群画像、经营事实、匹配与模型表尚未建设。

当前权威记录见 [渠道底表结构 v1 收尾说明](./channel-brand-shop-account-schema-closeout.md)。
