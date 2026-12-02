# 渠道品牌店铺账号底表结构 v1 收尾说明

- 日期：2026-12-02
- 状态：**结构 v1 已完成；数据库 18 张表全部为空；真实数据导入统一后置。**
- 工作分支：`feat/channel-brand-shop-account-schema-v1`
- 关联文档：
  - [渠道品牌店铺账号底表字段级设计](./channel-brand-shop-account-table-design.md)
  - [渠道底表全库 Schema 核验报告](./channel-brand-shop-account-schema-verification.md)
  - [商品域回归核验报告](./product-info-schema-regression.md)
  - [商品信息底表字段级设计](./product-info-table-design.md)
  - [商品 v1 历史核验报告（13 表时期）](./product-info-schema-verification.md)
  - [来源白名单（唯一权威）](../../control/source_registry.yaml)
  - [002 迁移](../../foundation/sql/002_channel_brand_shop_account_schema.sql)
  - [003 迁移](../../foundation/sql/003_relax_source_kind_check.sql)

## 1. 已完成

1. 渠道品牌店铺账号字段级设计经用户逐条确认（S-1～S-9，2026-12-02）。
2. 002 迁移创建 5 张渠道主体新表，并扩展两处 `source_kind` 值域。
3. 003 迁移移除两处 `source_kind` 硬编码 CHECK，来源枚举改由控制面白名单管理。
4. 商品域核验脚本从「全库只能 13 表」的历史脚本改造为**商品域回归核验**。
5. 渠道核验脚本成为**当前全库 18 表权威核验**（字段级＋约束级）。
6. 商品域回归核验与全库核验**双 PASS**，18 张表全部 0 行。

## 2. 当前库表状态（只读核实）

| 项 | 值 |
|---|---|
| 数据库 | `data/aow.duckdb`（DuckDB Python 1.4.4） |
| main 表数量 | **18** |
| 外键总数 | **55** |
| CHECK 总数 | **12**（003 前为 14） |
| 主键总数 | 18 |
| UNIQUE 总数 | 8 |
| 字段总数 | 362 |
| 所有表 `COUNT(*)` | **全部 0** |

18 张表构成：

| 数据域 | 表 |
|---|---|
| 元数据／异常（4，复用） | `meta_ingestion_batch`、`meta_source_file`、`meta_ingestion_source_file`、`meta_ingestion_error` |
| 商品域（9） | `ods_product360_info_kv`、`ods_product360_skc_identity`、`ods_product360_sku_detail`、`ods_product360_attr_kv`、`dim_product`、`dim_product_skc`、`dim_product_sku`、`product_attr_snapshot`、`product_attr_value` |
| 渠道域（5，本批新增） | `ods_channel_shop_account_raw`、`dim_brand`、`dim_shop`、`dim_channel_account`、`rel_shop_account` |

渠道 5 表字段数：ODS 53、`dim_brand` 11、`dim_shop` 27、`dim_channel_account` 10、`rel_shop_account` 7。
本批预计记录数（**仅供后续导入核对，不是当前入库结果**）：ODS 2,503、品牌 1、店铺 2,319、有效账号 176、正式关系 182。

## 3. source_kind 改为控制面白名单

### 3.1 当前状态

- `meta_ingestion_batch.source_kind` = `VARCHAR NOT NULL`，**无 CHECK**。
- `meta_ingestion_source_file.source_kind` = `VARCHAR NOT NULL`，**无 CHECK**。
- 来源值域唯一权威：[`control/source_registry.yaml`](../../control/source_registry.yaml)，`registry_version: v1.0.0`。
- 当前登记且启用的来源：`product360`、`product_wide_lookup`、`channel_shop_account`。
- 全仓库只有这一份来源白名单，不维护重复配置（`duplicate_authority_allowed: false`）。

### 3.2 后续新增来源的做法

1. 在 `control/source_registry.yaml` 增加一条来源登记并升级 `registry_version`。
2. 如需新表，新增对应的一次性迁移脚本。
3. **不再修改元数据表 CHECK，不再因来源枚举变化重建既有表。**
4. 新增普通业务表（画像、经营、模型等）同样不触发元数据表重建。

### 3.3 边界

- 未知 `source_kind` 应由**未来的数据接入程序**阻断；本批只建立配置与只读核验，**未开发正式清洗或入库程序**。
- 控制配置中的来源登记**不属于真实业务数据导入**。
- 配置不虚构 Owner、权威等级或业务定义；用途说明只引用已确认设计文档。
- 数据库层不再阻止未知来源写入，因此接入程序必须实现白名单校验后才可开放导入。这是本次解除硬编码换来的明确责任转移。

## 4. 迁移历史与一次性边界

| 迁移 | 作用 | 前置条件 | 状态 |
|---|---|---|---|
| `001_product_info_schema.sql` | 创建商品域 13 张空表 | 空库 | 已执行（历史） |
| `002_channel_brand_shop_account_schema.sql` | 扩展两处 `source_kind` 值域＋创建渠道 5 张空表 | 恰好 13 张表且全部 0 行 | 已执行（历史） |
| `003_relax_source_kind_check.sql` | 移除两处 `source_kind` 硬编码 CHECK | 恰好 18 张预期表、全部 0 行、两处 CHECK 为预期值、尚未迁移、路径为仓库内 `data/aow.duckdb`、与基线零漂移 | 已执行（历史） |

**001、002、003 都是带特定前置条件的一次性历史迁移，不是可在任意环境重复执行的脚本。**

- 三者都采用「单事务内按依赖顺序 DROP 空表并重建」，因为 DuckDB 1.4.4 未实现 `ALTER TABLE ADD/DROP CONSTRAINT`，`CREATE OR REPLACE TABLE` 与 `DROP TABLE ... CASCADE` 均被外键依赖拒绝。
- **已有业务数据的环境不得直接运行这些空库重建迁移**：它们会 DROP 表，前置守卫要求全部表 `COUNT(*) = 0`，有数据时守卫必须拒绝。
- 003 重跑已实测被守卫拒绝（G4／G5／G6 命中，退出码 2，未 DROP、未写库）。
- 001 文件全程未修改；002 文件在 003 批次中未修改。

## 5. 真实双核验结果

### 5.1 TDD 顺序与实测

| 步骤 | 对象 | 结果 |
|---|---|---|
| 1 迁移前 RED | 真实库，两个脚本 | 均 **FAIL**（exit=1）。失败原因**恰好且仅有**两处 `source_kind` CHECK 尚未移除（各 3 条错误），其余字段级／约束级／白名单检查全部通过 |
| 2 副本库干跑 003 | `tmp/channel_probe/dryrun003.duckdb` | 18 表／55 外键／12 CHECK／全 0 行 |
| 3 干跑后双核验 | 副本库 | 商品域 **PASS**、全库 **PASS** |
| 4 保真比较 | 干跑前后 catalog | 362 字段零漂移；约束移除 2、新增 0，且均为 `source_kind` CHECK |
| 5 前置守卫 | 真实库 | 6 项全部通过后才执行；执行前备份到忽略目录 |
| 6 执行后双核验 | 真实库 | 商品域 **PASS**（exit=0）、全库 **PASS**（exit=0） |
| 7 空库确认 | 真实库 | 18 张表全部 0 行 |
| 8 重跑拒绝 | 真实库 | 守卫拒绝，exit=2，未重复 DROP 或重建 |
| 9 `git diff --check` | 工作区 | 无空白错误，exit=0 |

### 5.2 迁移前后保真比较（真实库）

| 比较项 | 结果 |
|---|---|
| 表集合 | 一致（18 张） |
| 字段（名／顺序／类型／可空性／默认值） | **零漂移**，362 → 362 |
| 主键 | **零漂移**（18） |
| 外键 | **零漂移**（55） |
| UNIQUE | **零漂移**（8） |
| 其他 CHECK | **零漂移** |
| 约束差异 | 移除 2、新增 0；移除项恰为两处 `source_kind` CHECK |
| CHECK 总数 | 14 → 12 |
| 记录数 | 全部 0 → 全部 0 |

### 5.3 核验命令

```bash
# 商品域回归核验（13 张商品域表结构零漂移，允许其他数据域新增表）
python3 foundation/tests/verify_product_info_schema.py

# 当前全库 18 表权威核验（字段级＋约束级＋白名单）
python3 foundation/tests/verify_channel_brand_shop_account_schema.py
```

两个脚本均只读：`read_only=True` 连接，只读元数据与 `SELECT COUNT(*)`，不修改数据库。
报告默认输出：`product-info-schema-regression.md`、`channel-brand-shop-account-schema-verification.md`。

### 5.4 历史证据保留

- `product-info-schema-verification.md`：**13 表时期商品核验 PASS** 的历史快照，内容未篡改，仅在顶部追加历史定位说明。
- 渠道设计文档 §14：**002 后两处 CHECK 扩展并核验 PASS** 的历史记录，保留原文并标注为历史阶段。
- 当前状态以本文档与两份当前核验报告为准。

## 6. 尚未建设与继续后置的事项

- **真实数据清洗、导入、幂等重放与数据验收继续后置**，等全部库表结构建设完成后统一进行。
- **人群画像、经营事实、匹配评分、推荐、决策、模型实验表尚未建设。**
- 终端成交量本期值仅保留 ODS，不进入主体表，不参与汇总、评分或预警；口径未确认。
- 渠道来源的 25 个仅 ODS 列（地理明细、营业面积、商业项目、重装优化形象、关店原因、3 个语义未确认日期、零售分析标记、成交指标）待出现真实产品消费者后再提升。
- 待治理 10 组（文件来源证据、日期语义、占位值口径、面积单位、字典分级、异常登记粒度、品牌与主体治理、源头纠错、成交指标口径、标准层提升）继续后置，不阻塞结构收尾。
- 品牌跨源映射未接入：`dim_brand.brand_code`、`product360_brand_id`、`product360_brand_code` 当前必须 NULL，`brand_mapping_status='unmapped'`。

## 7. 边界确认

- 未导入任何真实数据；18 张表全部 0 行；未执行 INSERT／COPY／CTAS。
- 未修改 `001_product_info_schema.sql`；003 批次未修改 002。
- 未修改前端 Demo（`Audience Operation Workspace/app/`）与历史 Archive。
- 未开发正式清洗或导入程序。
- 数据库、备份、原始 XLSX／CSV／ZIP、WAL、探查脚本均在 `.gitignore` 忽略目录，未进入 Git。
- 后续新增普通表或新增来源，不再需要因 `source_kind` CHECK 重建旧表。
