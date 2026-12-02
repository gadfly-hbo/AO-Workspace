# 渠道品牌店铺账号底表字段级设计 v3（字段设计已确认·空表已建）

- 设计日期：2026-12-02
- 版本：**v3**（S-1～S-9 已确认；S-4 保留 `dim_shop.open_date`，字段数同步调整为 27）
- 状态：**字段设计已确认（用户＋2026-12-02）**。002／003 迁移已执行，18 张空表已建，商品域回归核验与全库核验**双 PASS**。当前来源值域由控制面白名单管理，见 §16。
- 真实来源：《品牌渠道店铺账号等信息表.xlsx》（1 个可见工作表 `Sheet`，48 列，2,503 行数据）
- 依据：
  - [数据底层建设方案 v2.1](../Audience%20Operation%20Workspace%20数据底层建设方案.md)
  - [商品信息底表字段级设计](./product-info-table-design.md)
  - [商品信息底表结构设计 v1 收尾说明](./product-info-schema-closeout.md)
  - [产品输入映射契约 v1](../contracts/product-input-mapping-v1.md)
  - [13 张空表 DDL（001，未修改）](../../foundation/sql/001_product_info_schema.sql)
  - [渠道底表空表 DDL（002）](../../foundation/sql/002_channel_brand_shop_account_schema.sql)
  - [渠道底表全库 Schema 核验报告](./channel-brand-shop-account-schema-verification.md)
  - [003 迁移（解除 source_kind 硬编码 CHECK）](../../foundation/sql/003_relax_source_kind_check.sql)
  - [来源白名单（唯一权威）](../../control/source_registry.yaml)
  - [渠道底表结构 v1 收尾说明](./channel-brand-shop-account-schema-closeout.md)
  - [商品域回归核验报告](./product-info-schema-regression.md)
  - 根 `.gitignore`、`README.md`（仓库根目录无项目级 AGENTS.md，适用用户级工程规则）
- 本阶段边界：字段设计已确认；实施范围＝002（扩展两处 `source_kind` 值域＋创建 5 张空表）与 003（移除两处硬编码 CHECK，来源改由控制面白名单管理）＋商品域回归核验与全库核验。**未修改 001 文件、未改动商品表字段、未导入任何真实数据、未写入任何业务或元数据记录、未开发清洗/导入程序、未修改前端 Demo 与历史 Archive。**
- 原始文件归档：`data/raw/_incoming/channel/品牌渠道店铺账号等信息表.xlsx`（被 `.gitignore:106 data/raw/*` 忽略，已用 `git check-ignore` 核实）。原始文件未修改，副本与原件 SHA256 一致：`a9a10fbdab3f9c5ce28827086007d6f935836fe5164d871d31bd3439169373ca`，708,939 字节。

---

## 修订记录与用户确认

### v1 → v2 变更（依据用户 2026-12-02 复核意见）

| # | 变更 | v1 | v2 |
|---:|---|---|---|
| R1 | 品牌规范键去掉来源前缀 | `brand_canonical_key = channel:森马` | **`brand_canonical_key = brand:森马`**；`dim_brand` 是公共品牌主体，不把渠道来源写进永久规范键 |
| R2 | `dim_shop` 字段范围收敛 | 承载 44 个来源属性＋7 技术字段＝51 字段 | **承载 19 个来源字段＋7 技术字段＝26 字段**；25 个店铺级属性改为仅 ODS |
| R3 | 48 列处置比例 | 47 列进标准层／1 列仅 ODS | **22 列进标准层／26 列仅 ODS** |
| R4 | 日期字段落点 | 6 个日期列在 `dim_shop` 建 DATE 字段 | **6 个日期列全部仅 ODS**，标准层不建 DATE 字段；解析规则后置到清洗阶段 |
| R5 | 待核对清单分层 | 57 条混排，全部待拍板 | 拆成**本轮需确认 9 条**（6 条字段范围＋3 条技术口径）＋**待治理登记 10 组**（后置，不阻塞空表建设） |
| R6 | 自查修正计数错误 | 「44 个店铺属性跨行零冲突」 | 实测排除账号昵称/账号uid/终端成交量后为 **45 个店铺级列（含渠道品牌）**，跨行零冲突 |
| R7 | 字段总数 | 132 | 107（53＋11＋26＋10＋7） |
| R8 | S-4 保留开店时间 | `开店时间` 仅 ODS，`dim_shop` 26 字段 | **`dim_shop.open_date DATE NOT NULL`**；`dim_shop` **27 字段**（20 来源＋7 技术）；48 列处置改为 **23 进标准层／25 仅 ODS**；字段总数 **108** |
| R9 | 值域扩展实现方式 | 计划「扩展两处 CHECK」 | DuckDB 1.4.4 无法 ALTER CHECK；经用户确认采用**单事务全量重建**，13 张既有表定义逐字复用 001，仅两处 `source_kind` CHECK 扩展 |
| R10 | 003 解除硬编码 CHECK | 两处 `source_kind` 带枚举 CHECK（002 状态） | **两处统一为 `VARCHAR NOT NULL`、无 CHECK**；来源值域移交 `control/source_registry.yaml`；18 表定义其余部分零漂移，55 外键保留，CHECK 由 14 降为 12。见 §16 |

### 用户已确认项（原话引用，含边界）

确认日期：2026-12-02。以下为复核意见原话，**连同限定条件一起引用**：

1. 表拆分：「5 张新表的拆分合理」——`ods_channel_shop_account_raw`、`dim_brand`、`dim_shop`、`dim_channel_account`、`rel_shop_account`。
2. 账号与关系口径：「176 个有效账号。」「182 条正式店铺账号关系。」「半角 - 的 2 行只保留 ODS 并登记异常。」「店铺与账号按多对多设计，不在账号表固定 shop_id。」
3. 主档范围：「主档保留全部平台」「包括 2,257 家实体店及非抖音平台。」「抖音过滤放在产品查询层。」「抖音与TIKTOK不合并。」
4. 成交指标：「成交指标只保留 ODS」「本阶段不进入主体表。」「不创建经营事实表。」「不参与汇总、评分或预警。」
5. 元数据迁移：「元数据迁移有必要」「**后续**通过新的 002 迁移脚本扩展 source_kind。」「新增候选值 channel_shop_account。」「不修改已经确认的 001 商品表字段。」
   → 边界：授权的是**后续**新增 002 迁移，不是本阶段执行；本阶段仍不碰 DDL。
6. 品牌键：「dim_brand 是公共品牌主体，不应把渠道来源写进永久规范键。」「建议当前采用：`brand_canonical_key = brand:森马`、`brand_id = 内部确定性 ID`、`brand_code = NULL`、`product360_brand_id = NULL`、`product360_brand_code = NULL`、`brand_mapping_status = unmapped`」「其中 brand:森马 是内部规范键，不是来源编码，也不冒充商品360品牌编码。后续真实商品数据接入时，再通过明确映射补齐商品360身份，**不反向修改历史渠道数据**。」
7. `dim_shop` 收敛：「dim_shop 不建议承载全部 44 个属性」「会形成较宽的店铺属性表，超出当前两款产品的直接需求。」进标准层的四类：「店铺身份：店铺编码、名称、品牌。」「渠道分类：运营模式、渠道模式、一级／二级渠道、平台、渠道类型、渠道等级。」「组织归属：零售商、公司主体、合作模式。」「当前产品需要的状态字段。」「必要的来源与审计字段。」仅 ODS 的六类：「店铺地址及地理明细。」「营业面积。」「商业项目、重装、优化、门店形象。」「关店原因。」「首次／末次零售时间及其他语义未确认的日期。」「终端成交量。」「后续出现真实产品消费者时，再通过新版本增加标准字段或店铺属性快照。」
8. 后置范围：「以下事项记录为『待治理』，不需要现在逐条拍板」「这些会影响后续清洗与业务解释，但**不妨碍先确定主体、键和关系表结构**。」
9. 下一步边界：「下一步应让工程 Agent 按以上意见修订字段设计，重点收敛品牌键和 dim_shop 字段范围，**然后再提交字段核对，不直接执行 DDL**。」

### S-1～S-9 正式确认（用户 2026-12-02，原话引用含边界）

- **S-1**：「接受，但最终字段数改为 27」「dim_shop＝20 个来源字段＋7 个技术字段。」「其他表结构范围不变。」
- **S-2**：「ka名称进入标准层」「归入组织归属／零售商信息。」「字段可空。」「Na等值的清洗规则留到后续，不在空表阶段处理。」
- **S-3**：「接受仅保留 ODS」「新老店、可比店、客流有效门店当前不进入 dim_shop。」「后续有真实产品消费者时再提升。」
- **S-4**：「保留 open_date」「dim_shop.open_date DATE NOT NULL。」「来源为“开店时间”。」「后续严格按 yyyyMMdd 解析并校验真实日历日。」「ODS 仍保留原始文本，不覆盖来源证据。」
- **S-5**：「店铺渠道动作仅保留 ODS」「它是经营／渠道动作记录，不作为店铺稳定身份。」「即使包含“新店”，本批也不提升到标准层。」
- **S-6**：「接受两个状态字段」「门店状态。」「业务状态。」「不再增加其他状态字段，不根据日期或名称推导状态。」
- **S-7**：「接受品牌 ID 规则」「brand_canonical_key = brand:森马。」「brand_id = brand_ + SHA256(brand_canonical_key)。」「不二次拼接 brand|。」「后续映射补齐不得改变规范键和 brand_id。」
- **S-8**：「接受冲突分级，并按 open_date 调整范围」「20 个标准层店铺来源字段＋渠道品牌，跨行不一致为 fatal。」「其余 24 个仅 ODS 的店铺级字段不一致为 warning。」「终端成交量本期值不参与店铺属性一致性判断。」「本批 45 个店铺级字段零冲突的探查结论保留。」
- **S-9**：「接受映射版本」「mapping_version = channel_shop_account_mapping_v1。」

最终口径（用户原话）：「dim_shop：27 字段。」「23 列进入标准层：dim_shop 20＋dim_brand 1＋账号 2。」「25 列仅保留 ODS。」「5 张新表预计记录数不变：ODS 2,503。品牌 1。店铺 2,319。有效账号 176。正式关系 182。」「文件来源、日期语义、占位值、成交指标等待治理事项继续后置，不阻塞空表建设。」

实施授权与边界（用户原话）：「确认后可以更新设计文档状态，并编写 foundation/sql/002_channel_brand_shop_account_schema.sql：扩展两处 source_kind 值域、创建 5 张空表、执行只读 Schema 核验。**不修改 001，不导入真实数据；完成后数据库应为 18 张表且全部 0 行。**」

**重建方式追加确认（2026-12-02）**：因 DuckDB 1.4.4 无法非破坏性扩展 CHECK，主 Agent 报告障碍并给出三个选项，用户选择「**事务内全量重建（推荐）**」——单事务内 DROP 13 张空表 → 按 001 原始定义逐字重建（仅两处 CHECK 扩展）→ 建 5 张新表。该授权范围**仅限本次 002 迁移**，不含导入数据、不含修改 001 文件、不含提交或推送 Git。

---

## 0. 表清单总览

**5 张新表**（1 ODS＋4 标准层）＋**复用现有 4 张元数据/异常表**。不创建人群画像、经营事实、匹配评分、推荐、决策、模型、MCP 相关表，不创建店铺属性快照表。

| # | 表名 | 中文名称 | 层级 | 每行业务粒度 | 本批预计记录数 |
|---:|---|---|---|---|---:|
| 1 | `ods_channel_shop_account_raw` | 渠道店铺账号原始行 | ODS | 原始文件一行（48 列原样） | 2,503 |
| 2 | `dim_brand` | 品牌身份 | 标准 | 一个品牌 | 1 |
| 3 | `dim_shop` | 店铺身份与渠道归属 | 标准 | 一个店铺编码 | 2,319 |
| 4 | `dim_channel_account` | 平台账号身份 | 标准 | 一个平台×一个平台账号 UID | 176 |
| 5 | `rel_shop_account` | 店铺账号关系 | 标准 | 一个店铺×一个平台账号 | 182 |

复用的现有表（本阶段不改结构、不写入）：

| 表名 | 用途 | 本批预计增量 |
|---|---|---:|
| `meta_ingestion_batch` | 一次确定性导入批次 | 每批 1 行 |
| `meta_source_file` | 一个原始文件 SHA256 档案 | 1 |
| `meta_ingestion_source_file` | 批次×来源文件关联 | 每批 1 行 |
| `meta_ingestion_error` | 批次×文件×位置×错误码异常 | 按 §10.5 |

> 预计记录数**只用于字段设计核对**，不是实际入库结果，也不是空表验收指标。002 执行后 `data/aow.duckdb` 恰好 **18 张表、全部 `COUNT(*) = 0`**（已只读核验，见 §15）。

字段数量汇总：

| 表名 | 字段数 | 来源业务字段 | 编码／跨源映射治理字段 | 技术／血缘／审计字段 |
|---|---:|---:|---:|---:|
| `ods_channel_shop_account_raw` | 53 | 48 | 0 | 5 |
| `dim_brand` | 11 | 1 | 4 | 6 |
| `dim_shop` | **27** | **20** | 0 | 7 |
| `dim_channel_account` | 10 | 4 | 0 | 6 |
| `rel_shop_account` | 7 | 0 | 0 | 7 |
| 合计 | **108** | 73 | 4 | 31 |

`dim_brand` 的 4 个治理字段为 `brand_code`、`product360_brand_id`、`product360_brand_code`、`brand_mapping_status`；`dim_shop` 的 7 个技术字段含由 `渠道品牌` 派生的外键 `brand_id`。

48 列处置比例：**进标准层 23 列**（`dim_shop` 20＋`dim_brand` 1＋`dim_channel_account` 2）、**仅 ODS 25 列**。

---

## 1. 数据源与只读探查结论

### 1.1 探查方式

- 工具：Python 3 `/usr/bin/python3`＋`openpyxl 3.1.5`（`data_only=False`，逐单元格读取 `value` 与 `data_type`）＋`zipfile` 读取 OOXML 包结构。
- 全程只读：未写回 XLSX；对 DuckDB 仅以 `read_only=True` 读取表清单与 `COUNT(*)`，未执行任何写操作或 DDL。
- 探查脚本与中间结果落在仓库忽略目录 `tmp/channel_probe/`（`.gitignore:116 tmp/`），不纳入 Git，不属于正式清洗/导入程序。
- 本文档不写入真实店铺编码、账号 UID、账号昵称、零售商编码、公司主体名称、店铺地址等业务明细；只记录计数、值域形态、原始行号与规则。行号为 1-based Excel 行号（表头＝第 1 行，数据＝第 2—2504 行）。

### 1.2 结构探查结果

| 探查项 | 结果 |
|---|---|
| 工作表数量与可见性 | 1 个，名称 `Sheet`，`sheet_state=visible`；无隐藏工作表 |
| 使用范围 | `A1:AV2504`，`max_row=2504`，`max_col=48` |
| 表头 | 第 1 行 48 个列名，无空列名、无重复列名 |
| 数据行数 | 2,503（第 2—2504 行） |
| 公式 | 0 个 |
| 宏/VBA | 无（ZIP 9 个条目，无 `vbaProject.bin`、无任何 `.bin`） |
| 外部链接 | 无 |
| 隐藏行/列 | 0 / 0 |
| 合并单元格 | 0 |
| 冻结窗格/自动筛选 | 无 / 无 |
| 完全重复数据行 | 0 组（按「类型＋值」逐列比对）；字符串归一化比对同样 0 组 |
| 单元格类型分布 | 字符串 112,807（`s` 99,425＋`inlineStr` 13,382）、数值 7,385 |
| 数值单元格所在列 | 仅 `终端成交量本期值`（2,503 个，全部 int）；其余列的 `n` 类型均为空单元格 |
| 前后空白异常 | `店铺` 1 个单元格（行 1450，前导空格）；`店铺地址` 9 个单元格（全部实体店）；`店铺编码` 0 个 |
| 全角数字/字母 | 0 个 |
| 文件内部元数据 | `docProps/core.xml`：`creator=openpyxl`，`created=2026-12-02T11:48:09Z`，`modified=2026-12-02T11:48:10Z`；`docProps/app.xml`：`Application=Microsoft Excel`，`AppVersion=3.1`；无 `sharedStrings.xml` |

**文件来源证据存疑**：包内 `creator` 为 `openpyxl`，且无 `sharedStrings.xml`，说明该 XLSX 曾被程序重新写出，不是业务系统原件的直接字节。文件名不含任何导出时间。因此：

- `meta_source_file.export_at` **必须为 NULL**，不得用文件名、文件系统修改时间或 `docProps` 时间伪造业务导出/快照时间。
- `docProps` 时间只能作为「该副本被程序写出的技术时间」留在探查记录，不进入任何业务时间字段。
- 按用户复核意见，该项**记为待治理、不阻塞空表建设**（§13.2 G-1）；来源权威等级标记待确认。

### 1.3 与主 Agent 初步结论逐条独立核对

| # | 主 Agent 初步结论 | 独立核对结果 | 判定 |
|---:|---|---|---|
| 1 | 1 个可见 Sheet、48 列、2,503 行数据 | 1 个可见工作表 `Sheet`、48 列、2,503 数据行 | **一致** |
| 2 | 无公式、宏、隐藏行列、合并单元格；无完全重复数据行 | 公式 0、无 VBA、隐藏行 0、隐藏列 0、合并 0、完全重复行 0 组 | **一致** |
| 3 | 2,319 行无账号店铺基础记录＋184 行带账号关系记录 | 无账号行 2,319、有账号行 184；`账号uid` 与 `账号昵称` 的非空行集合**完全相同** | **一致，需补充粒度表述**：每个店铺编码恰好 1 行无账号基础行；6 个带账号店铺**同时也有**基础行。两类行不是互斥主体，见 §2 |
| 4 | 2,319 个唯一店铺编码；只有 6 个店铺带账号关系 | 唯一 `店铺编码` 2,319；带账号店铺 6、不带账号店铺 2,313 | **一致** |
| 5 | 原始 UID 177 个不同值，其中「－」为占位符；排除后 176 个 | 原始 distinct 177；排除占位后 distinct 176 | **计数一致，字符需修正**：实际是 **ASCII 半角 `-`（U+002D）**，不是全角 `－`（U+FF0D）。用户复核已确认「半角 -」口径 |
| 6 | 184 个店铺账号组合均不重复 | 184 个 `(店铺编码, 账号uid)` 组合，distinct 184 | **一致** |
| 7 | 7 个原始 UID 关联多个店铺，5 个店铺关联多个账号 | 含占位符 `-` 时 7 个原始 UID 关联多店铺；**排除占位符后 6 个有效 UID**（各挂 2 店）；5 个店铺关联多个有效账号 | **一致，必须带边界**：正式多对多口径是「6 个 UID × 5 个店铺」 |
| 8 | 账号记录平台分布：抖音 162、视频号小店 13、快手 9 | 账号行（184 行）平台分布完全一致 | **一致**（账号行口径，非全表口径） |
| 9 | 「－／未知主播」2 行，跨快手和视频号小店 | 2 行：行 2238（快手）、行 2356（视频号小店），UID 均 `-`，昵称均 `未知主播` | **一致**（字符修正同第 5 条） |
| 10 | 2,503 行「终端成交量本期值」均非空，但不是身份字段 | 2,503/2,503 非空，全部整数，最小 1、最大 16,185，无 0/无负数，合计 93,107 | **一致，并补充反证**：同店基础行与账号行取值不同且不可加（§11） |
| 11 | 渠道品牌只有「森马」，没有品牌编码 | 2,503/2,503 均为 `森马`，distinct 1；48 列无任何品牌编码/ID 列 | **一致** |
| 12 | 开店/关店用 yyyyMMdd；首次/末次零售主要用 yyyy-MM-dd | 开店 2,503/2,503、关店 2,503/2,503 全为 yyyyMMdd；首次/末次零售各 2,500/2,500 非空值全为 yyyy-MM-dd（各 3 行 NULL） | **一致，表述收紧**：非空值 **100% 单一格式，无混合**。另重装日期 673、优化日期 165 也全为 yyyy-MM-dd |
| 13 | 20990101、2099-01-01、Na、空、0 等占位须分字段处理 | 20990101：关店 2,455；2099-01-01：末次零售 2,482；`Na`：ka名称 11、门店环数 258、业务状态 244；`空`：城市 164；`0`：营业面积 218、店铺地址 1、商业项目编号 1 | **一致，清单需补全**：另有 `1`（城市 54、营业面积 13）、`*`（地址 1）、`-`（UID 2）、`其他`/`未评级`/`EC`/`非KA零售商`，见 §10.2 |

结论：13 条方向全部成立；第 5／9 条字符、第 7 条口径、第 3 条粒度表述、第 12 条措辞已修正，第 13 条清单已补全。

### 1.4 独立探查新增事实（主 Agent 未列出）

| # | 新发现 | 证据 | 对设计的影响 |
|---:|---|---|---|
| N1 | 全表 `平台` 17 个值，实体店占绝对多数 | 行数：实体店 2,257、抖音 167、淘宝 18、拼多多 15、视频号小店 14、快手 10、天猫 4、京东 4、得物 3、唯品会 2、驿氪 2、Shopee 2、速卖通 1、OZON 1、TIKTOK 1、微信小程序 1、小红书 1 | 主档保留全部 17 值；`抖音` 与 `TIKTOK` **不合并**（用户已确认） |
| N2 | 按店铺去重后的平台分布 | 实体店 2,257、淘宝 18、拼多多 15、抖音 5、天猫 4、京东 4、得物 3、唯品会 2、驿氪 2、Shopee 2、视频号小店 1、快手 1、速卖通 1、OZON 1、TIKTOK 1、微信小程序 1、小红书 1，合计 2,319 | 抖音仅 5 家店铺，其中 4 家带账号；带账号 6 家分属抖音(4)、视频号小店(1)、快手(1) |
| N3 | `店铺编码` 与 `店铺` 严格 1:1 | 各 2,319 distinct；编码→名称多值 0，名称→编码多值 0 | `shop_code` 作来源自然键；`shop_name` 不建唯一约束 |
| N4 | 同一店铺编码多行之间，**45 个店铺级列零冲突** | 排除 `账号昵称`/`账号uid`/`终端成交量本期值` 后的 45 列（含 `渠道品牌`），逐列比对 6 个多行店铺（行数 2/9/10/10/14/145），全部一致 | `dim_shop` 可确定性取自无账号基础行；冲突规则仍须写成「不一致即失败」，分级见 §10.4 |
| N5 | `运营模式` 与 `渠道模式` 逐行完全相同 | 2,503/2,503 相等，值域均为 电商/直营/加盟/海外业务 | 疑似同义重复列；两列都属用户确认的「渠道分类」，标准层保留两字段、不静默合并 |
| N6 | `平台` 与 `渠道类型` 只在电商行相等 | 246 行相等（全部非实体店行）；实体店行 `平台=实体店`、`渠道类型` 为业态 | 两列语义不同，都保留 |
| N7 | 账号 UID 格式在同一平台内也不统一 | 抖音 162 行全为纯数字（长度 11/12/13/14/15/16/19）；快手 8 个有效值纯数字（长度 9/10）；视频号小店 12 个有效值中 11 个 `sph` 前缀、1 个 `wx` 前缀（行 1529） | UID 一律 VARCHAR；禁止数值化、禁止按长度/前缀推断平台或账号类型 |
| N8 | 账号昵称跨平台重名 | 175 个有效昵称对应 176 个有效 UID；1 个昵称同时对应抖音（行 157）与视频号小店（行 478）；无 UID 对应多昵称 | 昵称不是唯一键，不得跨平台按昵称合并 |
| N9 | `首次零售时间` 疑似左截断地板值 | 1,045/2,500 行恰为 `2021-01-01`；1,307/2,500 行为月初日；年份 2021:1205、2022:130、2023:200、2024:353、2025:321、2026:291；范围 2021-01-01—2026-11-30 | 该列**仅 ODS**；语义待治理 |
| N10 | `关店时间` 含未来与远未来日期 | 48 个非占位值中 30 个晚于 2026-12-02（含 `20491231`），18 个不晚于该日；仅 1 行同时 `门店状态=非活动`＋`业务状态=已关店` | 该列**仅 ODS**；实际/计划语义待治理 |
| N11 | 地理字段跨字段不一致与占位 | `城市` 含 `空` 164、`1` 54；`国家` NULL 246 行而 `省份` NULL 244 行，2 行（179、2347，平台=驿氪）国家空但省份有值；31 行海外数据 `省份` 填国家级值；`城市=直辖县级` 7 行跨 4 省 | 地理明细**全部仅 ODS**；待治理 |
| N12 | `营业面积` 的 `0` 与 `1` 分布不同 | `0` 218 行全为非实体店；`1` 13 行（11 实体店＋2 驿氪）；NULL 39 行（13 实体店＋26 线上）；2,437 整数字符串＋27 小数字符串 | 该列**仅 ODS**；单位与异常值待治理 |
| N13 | 零售商编码→名称同码多名 | 一级编码 267 distinct／名称 264；零售商编码 724／名称 721；编码→名称多值 0，名称→编码多值 2；3 行（76、93、191）两级编码相同但名称不同（简称 vs 全称） | 以编码为键；店铺层原样保存本店名称，不跨店归并 |
| N14 | 零售商层级与常量编码 | `零售商编码`→`一级零售商编码` 多父 0；695 行两级编码不同；`EC` 编码 217 行对应名称 `电商`；编码前缀：无 2,259、`EC` 217、`K` 27 | 两级零售商都进 `dim_shop`（组织归属）；`EC` 是否占位待治理 |
| N15 | 其他字典层级一致 | `二级渠道`→`一级渠道`、`渠道类型`→`平台`、`合作模式中类`→`合作模式大类`、`店铺编码`→`公司主体`/`渠道品牌`/`运营模式` 多父均为 0 | 本批不建独立渠道/公司/零售商维表；层级关系作校验规则 |
| N16 | `优化类型` 与 `最后优化日期` 交叉缺失 | 12 行有类型无日期（79/123/184/200/529/626/828/906/948/977/1373/2411）；2 行有日期无类型（646/1490） | 两列**仅 ODS**；待治理，不互相回填 |
| N17 | 单行格式异常 | `几代形象` 1 行值为 `6`（行 337）；`店铺地址` 1 行 `0`（行 1054）、1 行 `*`（行 2491）；`商业项目编号` 1 行 `0`（行 1459）；`城市级别=电商` 3 行落在 `渠道类型=仓库` 的实体店（行 18/486/1019） | 全部**仅 ODS**，原值保留；待治理 |
| N18 | `重装状态` NULL 不只在线上 | NULL 412 行含实体店 166 行；`已重装` 673 行与重装日期非空 673 行完全对应，`未重装` 1,418 行日期全空 | 仅 ODS；待治理 |
| N19 | 多值逗号列表字段 | `优化类型` 34 值中多个为逗号组合；`关店原因` 仅 4 行非空（396/1429/1825/2487），3 值均为逗号组合 | 仅 ODS 整串保存；拆子表需求待治理 |
| N20 | 账号昵称含 emoji 与标点 | 长度 2—16，存在 emoji 与纯标点昵称 | UTF-8 原样保存，不归一化、不去表情 |
| N21 | `商业项目编号` 混合格式 | 972 distinct，纯数字形态与 `PP`＋日期＋序号形态并存 | 仅 ODS，VARCHAR，不数值化 |
| N22 | `终端成交量本期值` 在店铺内部不一致 | 6 个带账号店铺基础行值与账号行值不同；例：某抖音旗舰店基础行 2,359／144 个账号行合计 6,429；另一抖音旗舰店基础行 176／8 个账号行合计 16 | 既非可加店铺总量，也非账号量汇总；仅 ODS（用户已确认） |
| N23 | `新老店=关店` 与关店时间/业务状态矛盾 | 5 行 `新老店=关店`，其中行 2346 关店时间为 `20990101` 且业务状态 `已开业` | `新老店` 仅 ODS；矛盾记待治理 |

---

## 2. 原始文件混合粒度说明

同一张宽表里叠了两种行，**不是两类互斥主体**：

```text
行类型 A：店铺基础行（账号uid 与 账号昵称 均为空）
  数量 2,319，恰好覆盖 2,319 个唯一店铺编码，每店 1 行
  粒度 = 店铺
  承载 45 个店铺级列（含渠道品牌）+ 1 个行级成交指标

行类型 B：店铺×账号行（账号uid 与 账号昵称 均非空）
  数量 184，落在 6 个店铺上（这 6 个店铺同时也各有 1 行类型 A）
  粒度 = 店铺 × 平台账号
  45 个店铺级列与所属店铺的类型 A 行完全一致（零冲突，已逐列核对）
  账号昵称/账号uid 为账号身份；终端成交量本期值为行级指标
```

行数核对：2,313 个店铺各 1 行；6 个店铺分别有 2、9、10、10、14、145 行。
`2,313 + (2+9+10+10+14+145) = 2,503`；`184 = (2-1)+(9-1)+(10-1)+(10-1)+(14-1)+(145-1)`。

取数规则：

1. **ODS 不按行类型分流**：2,503 行全部原样落地，保留原始行号，A/B 都保留全部 48 列，**包括 26 个仅 ODS 列**。
2. **`dim_shop` 只取类型 A 行**：每个店铺编码取其唯一的无账号基础行作为身份证据行。若某店铺编码没有类型 A 行 → **批次失败**（`SHOP_BASE_ROW_MISSING`），不拿账号行代替。
3. **`dim_channel_account` 与 `rel_shop_account` 只取类型 B 行**，先剔除无效 UID（§8）。
4. **店铺级列一致性校验**：同一店铺编码的所有行（A＋B）在 45 个店铺级列上比对；**20 个进 `dim_shop` 的列＋`渠道品牌` 不一致 → fatal**；**24 个仅 ODS 的店铺级列不一致 → warning**（不影响标准层取值）。`终端成交量本期值` **不参与**店铺属性一致性判断。本批实测 45 列 0 冲突。
5. **行级指标不下沉主体**：`终端成交量本期值` 同店多行取值不同且不可加（N22），只留 ODS。
6. **收敛不丢证据**：25 个仅 ODS 列在 ODS 中一列不少、一行不丢；后续出现真实产品消费者时，通过新版本增加标准字段或店铺属性快照表，**不需要重新采集原始文件**。

---

## 3. 全局规则

### 3.1 类型与编码

- 所有业务编码、外部 ID、UID、编号一律 `VARCHAR`；禁止数值化、禁止浮点还原科学计数法、禁止去前导零、禁止自动截断、禁止大小写归一。
- ODS 全部 48 个业务字段一律 `VARCHAR` 可空。空单元格 → `NULL`，不保存空字符串占位。
- 数值单元格（本批仅 `终端成交量本期值`，2,503 个整数）在 ODS 按**无损十进制文本**保存：整数不带小数点，小数保留源精度，禁止科学计数法与浮点舍入。
- 字符串按 UTF-8 原样保存，含 emoji、全角标点、前后空白；ODS **不 trim、不做 Unicode 归一化**。
- 标准层日期字段：本批 `dim_shop` **只建 `open_date DATE NOT NULL` 一个 DATE 字段**（来源 `开店时间`，严格 yyyyMMdd 解析＋真实日历日校验）；其余 **5 个日期列仅 ODS**。ODS 保留原始文本，不覆盖来源证据。技术审计时间用 `TIMESTAMP`（本地时间，Asia/Shanghai）。
- 哈希统一 SHA-256 小写十六进制；内部 ID 为确定性前缀＋哈希，不依赖导入顺序、不拼批次号或随机数。

### 3.2 确定性 ID 生成规则

| ID | 生成规则 |
|---|---|
| `ingestion_id` | 复用现有：`ing_`＋SHA256(`ingestion|`＋`manifest_hash`＋`|`＋`mapping_version`＋`|`＋`importer_version`) |
| `source_file_id` | 复用现有：`src_`＋SHA256(`file_sha256`)；只由文件哈希生成，同文件跨批次复用 |
| `error_id` | 复用现有：`err_`＋SHA256(`ingestion_id|source_file_id|source_sheet_name|source_row_no|source_field_name|error_code`) |
| `shop_id` | `shop_`＋SHA256(`shop|`＋**完整原始店铺编码**) |
| `account_id` | `acct_`＋SHA256(`account|`＋**原始平台文本**＋`|`＋**原始平台账号 UID**) |
| `brand_id` | **`brand_`＋SHA256(`brand_canonical_key`)**；本批规范键为 `brand:森马`，命名空间已含在键内，不再二次拼 `brand|` 前缀 |
| `rel_shop_account` | **不生成代理键**，主键 `(shop_id, account_id)`，与现有 `meta_ingestion_source_file`、`product_attr_value` 风格一致 |

哈希输入边界：

- `shop_id` 输入是 ODS 原始 `店铺编码` 全文，不 trim、不改大小写（本批 2,503 行全为大写字母＋数字、无前后空白）。
- `account_id` 输入的平台是**原始平台文本**（`抖音`/`视频号小店`/`快手`），不是归一化编码。`抖音` 与 `TIKTOK` 生成不同 `account_id`，**不跨平台合并**。
- UID 输入是原始字符串全文，`sph…`/`wx…`/纯数字一律按文本参与。
- `brand_id` 输入是**内部规范键** `brand:森马`，不是来源编码、不是商品360品牌编码。规范键一经确认即稳定，**后续跨源映射补齐不得改动规范键**，因此 `brand_id` 不变、`dim_shop`/`dim_channel_account` 的品牌外键保持有效（§9.3）。

### 3.3 标准层收敛原则（v2 新增）

1. **主体表只承载身份、分类、归属与当前产品需要的状态**；地址、地理明细、面积、商业项目、装修/优化/形象、关店原因、语义未确认日期、成交指标一律仅 ODS。
2. **仅 ODS ≠ 丢弃**：原始值、行号、列名全部可追溯，随时可按新版本提升到标准层。
3. **不为假想消费者预建字段**：无真实来源的字段（账号类型、典型场景、关系类型、生效/失效时间）不建；无当前消费者的属性不建。
4. **提升路径**：后续出现真实产品消费者时，通过新映射版本增加标准字段或新建店铺属性快照表，**不回写历史 ODS、不反向修改历史渠道数据**。

### 3.4 来源血缘

- 每张新表带 `source_file_id`、`ingestion_id`，并建 `(ingestion_id, source_file_id)` → `meta_ingestion_source_file` 复合外键。
- `dim_shop`、`dim_channel_account`、`rel_shop_account` 额外带 `source_row_no`（1-based 原始行号）。
- ODS 带 `source_sheet_name`（固定 `Sheet`）与 `source_row_no`；48 个业务字段顺序与原始列 1—48 严格一致，字段名即列身份，不另设 `source_col_no`。
- 标准层不覆盖 ODS 原始证据；清洗是「ODS 原值 → 标准层新值＋异常登记」，不回写 ODS。

### 3.5 时间语义

- `created_at`／`updated_at` **只表示技术审计时间**，不是开店、关店、账号创建或业务快照时间。
- 本文件**无可靠业务导出时间** → `meta_source_file.export_at = NULL`。
- 不设计 `snapshot_at`／`valid_month`／业务快照月份字段。源内日期上限（如末次零售真实值最大 2026-11-30）**不得**反推为业务快照时间。

### 3.6 失败与异常规则

- **fatal（阻断并回滚）**：关键编码空/重复、店铺基础行缺失、20 个标准层店铺列＋渠道品牌跨行冲突、`open_date` 解析失败、同账号昵称/品牌冲突、关系重复、字典层级多父、未知 `source_kind`（003 后由控制面白名单校验，须由未来接入程序实现阻断）。
- **error（登记但不生成正式主体）**：无效账号 UID 占位行（2 行）。
- **warning（保留原值或按确认规则置 NULL，登记待治理）**：仅 ODS 列的占位/格式/跨字段异常、店铺名称与地址前后空白、25 个仅 ODS 店铺级列跨行不一致。
- **未知字典值**：字典确认前保留原值＋warning，不静默丢弃、不猜测归一；分级升级属待治理（§13.2 G-5）。
- 所有异常可追溯 `source_file_id`、`source_sheet_name`、`source_row_no`、`source_field_name`（原始中文列名）、`error_code`、`mapping_version`。

---

## 4. 元数据表复用与来源值域治理（002 → 003）

复用现有 4 张元数据表，**不重复创建**。

### 4.1 DuckDB 1.4.4 的硬限制与重建方案

现有 CHECK 值域只覆盖商品来源，渠道批次无法登记。实测四种非破坏性路径全部不可用：

| 尝试 | 结果 |
|---|---|
| `ALTER TABLE ... ADD CONSTRAINT ... CHECK` | `NotImplementedException: No support for that ALTER TABLE option yet!` |
| `ALTER TABLE ... DROP CONSTRAINT ...` | 同上，未实现 |
| `CREATE OR REPLACE TABLE main.meta_ingestion_batch (...)` | `DependencyException: Cannot drop entry ... because there are entries that depend on it` |
| `DROP TABLE main.meta_ingestion_batch CASCADE` | `CatalogException: Could not drop the table because this table is main key table of the table "meta_ingestion_source_file"` |

`meta_ingestion_batch` 被 11 张表引用、`meta_ingestion_source_file` 被 10 张表引用，因此扩展这两处 CHECK **只能重建依赖链**。用户 2026-12-02 确认采用**单事务全量重建**：

1. 前置守卫：main 恰好 13 张表且全部 `COUNT(*) = 0`；已处于 18 表状态则不得重复执行。
2. 执行前把数据库文件备份到忽略目录 `tmp/channel_probe/aow_before_002.duckdb`。
3. `BEGIN TRANSACTION` → 按反向依赖顺序 `DROP` 13 张空表 → 用 **001 的原始定义逐字重建**（唯一差异是两处 `source_kind` CHECK 增加 `'channel_shop_account'`）→ 创建 5 张渠道新表 → `COMMIT`。
4. 失败自动回滚到执行前的 13 表状态；无数据损失（重建前后均 0 行）。

### 4.2 值域扩展结果（002 阶段历史，已被 003 取代）

| 表 | 001 原值域 | 002 扩展后 |
|---|---|---|
| `meta_ingestion_batch.source_kind` | `('product360')` | `('product360','channel_shop_account')` |
| `meta_ingestion_source_file.source_kind` | `('product360','product_wide_lookup')` | `('product360','product_wide_lookup','channel_shop_account')` |

> **当前状态（003 之后）**：上表是 002 阶段的历史结果。003 已移除这两处硬编码 CHECK，两列统一为 `source_kind VARCHAR NOT NULL`，来源值域改由 [`control/source_registry.yaml`](../../control/source_registry.yaml) 管理。详见 §16。

其余 11 张商品侧表的字段、类型、可空性、默认值、主键、外键、唯一性与 CHECK **逐项比对零漂移**；`meta_source_file`、`meta_ingestion_error` 定义与 001 完全一致。

### 4.3 边界

- **001 文件未修改**。002 与 003 均为**一次性历史迁移**，各自带特定前置条件，不可在任意环境重复执行；**已有业务数据的环境不得运行这些空库重建迁移**。
- 002 只含 DDL：去注释后无 `INSERT`/`COPY`/`UPDATE`/`DELETE`/`CTAS`/`ATTACH`/`EXPORT`。
- `meta_source_file.export_at` 对本文件必须 NULL；`archive_sha256` NULL。
- 未写入任何批次、文件、异常或业务记录；元数据复用能力已就绪，登记留到导入任务。

## 5. 每张表完整字段级设计

### 5.1 `ods_channel_shop_account_raw`（53 字段）

- 中文名称：渠道店铺账号原始行
- 粒度：一个批次×一个来源文件×原始文件一行
- 主键：`(ingestion_id, source_file_id, source_row_no)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：按批次追加，同批次同文件同行唯一；重放不产生重复行
- 本批预计记录数：2,503
- 来源范围：**全部 48 列原样落地，一列不丢**，含 26 个仅 ODS 列、账号列与成交指标列；不做业务清洗、不映射标准键、不补空值、不剔占位值
- 字段顺序：4 个技术字段 → 48 个业务字段（严格按原始列 1—48）→ `created_at`

| 字段名 | 中文含义 | 数据类型 | 可空 | 键／约束 | 来源原始列名 | 保存规则 |
|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 无 | 复用现有确定性规则 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 无 | `src_`＋SHA256(file_sha256) |
| `source_sheet_name` | 来源工作表 | VARCHAR | 否 | CHECK(`Sheet`) | 工作表名 | 固定 `Sheet` |
| `source_row_no` | 原始行号 | INTEGER | 否 | PK, NOT NULL | 无 | 1-based Excel 行号，数据行 2—2504 |
| `channel_brand_raw` | 渠道品牌原值 | VARCHAR | 是 | 无 | 渠道品牌 | 原样文本 |
| `operation_mode_raw` | 运营模式原值 | VARCHAR | 是 | 无 | 运营模式 | 原样文本 |
| `channel_mode_raw` | 渠道模式原值 | VARCHAR | 是 | 无 | 渠道模式 | 原样文本；不与运营模式合并 |
| `channel_l1_raw` | 一级渠道原值 | VARCHAR | 是 | 无 | 一级渠道 | 原样文本 |
| `channel_l2_raw` | 二级渠道原值 | VARCHAR | 是 | 无 | 二级渠道 | 原样文本 |
| `shop_code_raw` | 店铺编码原值 | VARCHAR | 是 | 无 | 店铺编码 | 原样文本；不 trim、不改大小写 |
| `shop_name_raw` | 店铺名称原值 | VARCHAR | 是 | 无 | 店铺 | 原样文本；**保留前后空白** |
| `ka_name_raw` | KA名称原值 | VARCHAR | 是 | 无 | ka名称 | 原样文本；`Na` 原样保留 |
| `retailer_l1_code_raw` | 一级零售商编码原值 | VARCHAR | 是 | 无 | 一级零售商编码 | 原样文本；`EC` 原样保留 |
| `retailer_l1_name_raw` | 一级零售商原值 | VARCHAR | 是 | 无 | 一级零售商 | 原样文本 |
| `retailer_code_raw` | 零售商编码原值 | VARCHAR | 是 | 无 | 零售商编码 | 原样文本 |
| `retailer_name_raw` | 零售商原值 | VARCHAR | 是 | 无 | 零售商 | 原样文本 |
| `platform_raw` | 平台原值 | VARCHAR | 是 | 无 | 平台 | 原样文本；`抖音`/`TIKTOK` 不合并 |
| `channel_type_raw` | 渠道类型原值 | VARCHAR | 是 | 无 | 渠道类型 | 原样文本 |
| `channel_grade_raw` | 渠道等级原值 | VARCHAR | 是 | 无 | 渠道等级 | 原样文本 |
| `commercial_group_raw` | 所属商业原值 | VARCHAR | 是 | 无 | 所属商业 | 原样文本；`其他` 原样保留 |
| `project_name_raw` | 项目名称原值 | VARCHAR | 是 | 无 | 项目名称 | 原样文本 |
| `country_raw` | 国家原值 | VARCHAR | 是 | 无 | 国家 | 原样文本 |
| `province_raw` | 省份原值 | VARCHAR | 是 | 无 | 省份 | 原样文本；国家级值也原样保留 |
| `city_raw` | 城市原值 | VARCHAR | 是 | 无 | 城市 | 原样文本；`空`/`1` 原样保留 |
| `city_tier_raw` | 城市级别原值 | VARCHAR | 是 | 无 | 城市级别 | 原样文本 |
| `store_ring_raw` | 门店环数原值 | VARCHAR | 是 | 无 | 门店环数 | 原样文本；`Na` 原样保留 |
| `shop_address_raw` | 店铺地址原值 | VARCHAR | 是 | 无 | 店铺地址 | 原样文本；保留前后空白与 `Na`/`0`/`*` |
| `cooperation_mode_l1_raw` | 合作模式大类原值 | VARCHAR | 是 | 无 | 合作模式大类 | 原样文本 |
| `cooperation_mode_l2_raw` | 合作模式中类原值 | VARCHAR | 是 | 无 | 合作模式中类 | 原样文本 |
| `company_entity_raw` | 公司主体原值 | VARCHAR | 是 | 无 | 公司主体 | 原样文本 |
| `store_age_class_raw` | 新老店原值 | VARCHAR | 是 | 无 | 新老店 | 原样文本 |
| `comparable_store_raw` | 可比店原值 | VARCHAR | 是 | 无 | 可比店 | 原样 `是`/`否`，不转布尔 |
| `traffic_valid_store_raw` | 客流有效门店原值 | VARCHAR | 是 | 无 | 客流有效门店 | 原样 `是`/`否` |
| `business_area_raw` | 营业面积原值 | VARCHAR | 是 | 无 | 营业面积 | 原样文本；`0`/`1`/小数按文本保留 |
| `store_status_raw` | 门店状态原值 | VARCHAR | 是 | 无 | 门店状态 | 原样文本 |
| `open_date_raw` | 开店时间原值 | VARCHAR | 是 | 无 | 开店时间 | 原样 yyyyMMdd 文本，不转日期 |
| `close_date_raw` | 关店时间原值 | VARCHAR | 是 | 无 | 关店时间 | 原样文本；`20990101` 原样保留 |
| `first_retail_date_raw` | 首次零售时间原值 | VARCHAR | 是 | 无 | 首次零售时间 | 原样 yyyy-MM-dd 文本 |
| `last_retail_date_raw` | 末次零售时间原值 | VARCHAR | 是 | 无 | 末次零售时间 | 原样文本；`2099-01-01` 原样保留 |
| `last_refit_date_raw` | 最后一次重装日期原值 | VARCHAR | 是 | 无 | 最后一次重装日期 | 原样 yyyy-MM-dd 文本 |
| `last_upgrade_date_raw` | 最后优化日期原值 | VARCHAR | 是 | 无 | 最后优化日期 | 原样 yyyy-MM-dd 文本 |
| `upgrade_type_raw` | 优化类型原值 | VARCHAR | 是 | 无 | 优化类型 | 原样整串文本；逗号多值不拆 |
| `project_code_raw` | 商业项目编号原值 | VARCHAR | 是 | 无 | 商业项目编号 | 原样文本；数字形态不数值化 |
| `project_grade_raw` | 商业项目评级原值 | VARCHAR | 是 | 无 | 商业项目评级 | 原样文本 |
| `shop_channel_action_raw` | 店铺渠道动作原值 | VARCHAR | 是 | 无 | 店铺渠道动作 | 原样文本 |
| `refit_status_raw` | 重装状态原值 | VARCHAR | 是 | 无 | 重装状态 | 原样文本 |
| `image_generation_raw` | 几代形象原值 | VARCHAR | 是 | 无 | 几代形象 | 原样文本；异常值 `6` 原样保留 |
| `business_status_raw` | 业务状态原值 | VARCHAR | 是 | 无 | 业务状态 | 原样文本；`Na` 原样保留 |
| `close_reason_raw` | 关店原因原值 | VARCHAR | 是 | 无 | 关店原因 | 原样整串文本；逗号多值不拆 |
| `account_nickname_raw` | 账号昵称原值 | VARCHAR | 是 | 无 | 账号昵称 | 原样 UTF-8，含 emoji；不去表情、不归一化 |
| `account_uid_raw` | 账号UID原值 | VARCHAR | 是 | 无 | 账号uid | 原样文本；`-` 原样保留；禁止数值化 |
| `terminal_transaction_current_raw` | 终端成交量本期值原值 | VARCHAR | 是 | 无 | 终端成交量本期值 | 数值单元格按无损十进制文本保存；字段名不预设单位 |
| `created_at` | 入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 无 | ODS 写入时间，技术审计 |

### 5.2 `dim_brand`（11 字段）

- 中文名称：品牌身份（**公共品牌主体，不带来源前缀**）
- 粒度：一个品牌一行
- 主键：`brand_id`
- 外键：`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 唯一性：`UNIQUE(brand_canonical_key)`
- 历史快照：身份表保留当前稳定身份；跨源映射补齐只写映射字段＋`updated_at`＋新批次，**不改规范键、不改 `brand_id`、不反向修改历史渠道数据**
- 本批预计记录数：1（`森马`）
- **核心约束**：渠道源只有品牌名称，无编码/ID。`brand:森马` 是**内部规范键**，不是来源编码，也不冒充商品360品牌编码。

| 字段名 | 中文含义 | 数据类型 | 可空 | 键／约束 | 数据来源 | 来源 Sheet | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `brand_id` | 品牌内部ID | VARCHAR | 否 | PK | 系统生成 | 无 | 无 | **`brand_`＋SHA256(`brand_canonical_key`)**；本批输入 `brand:森马` |
| `brand_canonical_key` | 品牌内部规范键 | VARCHAR | 否 | UNIQUE, NOT NULL | 用户已确认 | 无 | 无 | **`brand:森马`**（`brand:` 命名空间＋原始品牌名称文本）。不含渠道来源前缀；不是来源编码；跨源同品牌异名需显式映射确认，不按名称相似度自动合并 |
| `brand_name` | 品牌名称 | VARCHAR | 否 | NOT NULL | 渠道店铺账号表 | Sheet | 渠道品牌 | 原样文本 `森马`；不改名、不翻译、不补全 |
| `brand_code` | 品牌编码（渠道源） | VARCHAR | 是 | 无真实来源时必须 NULL | 无 | 无 | 无 | 渠道源无品牌编码列 → **NULL**；不得用名称、规范键或哈希填充 |
| `product360_brand_id` | 商品360品牌ID映射 | VARCHAR | 是 | 映射未确认时必须 NULL | 商品360（跨源，未接入） | 无 | 无 | 当前 **NULL**；后续真实商品数据接入并经明确映射后填 `属性分析.品牌ID` 原值 |
| `product360_brand_code` | 商品360品牌编码映射 | VARCHAR | 是 | 映射未确认时必须 NULL | 商品360（跨源，未接入） | 无 | 无 | 当前 **NULL**；后续经明确映射后填 `属性分析.商品品牌编码` 原值 |
| `brand_mapping_status` | 跨源映射状态 | VARCHAR | 否 | CHECK(`unmapped`,`mapped`,`conflict`) | 系统生成／治理字段 | 无 | 无 | 本批固定 **`unmapped`**；映射确认后 `mapped`；跨源不一致 `conflict` 并阻断 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联渠道文件档案 |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计，不是品牌创建时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计；映射补齐时更新 |

### 5.3 `dim_shop`（27 字段，S-1／S-4 确认后）

- 中文名称：店铺身份与渠道归属
- 粒度：一个店铺编码一行
- 主键：`shop_id`
- 外键：`brand_id` → `dim_brand`；`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 唯一性：`UNIQUE(shop_code)`
- 证据行：`source_row_no` = 该店铺编码唯一的**无账号基础行**行号（类型 A）
- 历史快照：身份表保留当前稳定身份；本批**不建店铺属性快照表**
- 本批预计记录数：2,319（含 2,257 家实体店与全部 16 个非实体店平台值）
- 承载范围（按用户确认的分类＋血缘审计）：
  - **店铺身份**：店铺编码、店铺名称（2 个来源列）＋派生外键 `brand_id`
  - **渠道分类**：运营模式、渠道模式、一级渠道、二级渠道、平台、渠道类型、渠道等级（7）
  - **组织归属**：一级零售商编码/名称、零售商编码/名称、ka名称、合作模式大类/中类、公司主体（8）
  - **当前产品需要的状态**：门店状态、业务状态（2）；不增加其他状态字段，不由日期或名称推导状态
  - **日期**：开店时间 → `open_date`（1，S-4 确认保留）
  - 合计来源字段 **20**；技术/血缘/审计 **7**（含 `brand_id`）
- **明确排除（仅 ODS，24 个店铺级列）**：店铺地址与地理明细（国家/省份/城市/城市级别/门店环数/店铺地址）、营业面积、商业项目（所属商业/项目名称/商业项目编号/商业项目评级）、重装与优化与形象（重装状态/最后一次重装日期/优化类型/最后优化日期/几代形象/店铺渠道动作）、关店原因、其余 3 个日期列（关店/首次零售/末次零售）、零售分析标记（新老店/可比店/客流有效门店）
- **另明确排除**：`账号uid`、`账号昵称`、`终端成交量本期值`
- **明确保留**：不因首版聚焦抖音而删除其他平台或实体店；抖音过滤在产品查询层
- 字典字段（平台/渠道类型/渠道等级等）**本批不加 CHECK 枚举约束**：值域未确认，硬编码会把未确认语义写进结构

| 字段名 | 中文含义 | 数据类型 | 可空 | 键／约束 | 原始字段名 | 转换与空值规则 |
|---|---|---|---|---|---|---|
| `shop_id` | 店铺内部ID | VARCHAR | 否 | PK | 无 | `shop_`＋SHA256(`shop|`＋完整店铺编码) |
| `shop_code` | 店铺编码 | VARCHAR | 否 | UNIQUE, NOT NULL | 店铺编码 | 原样文本，来源自然键；不 trim、不改大小写、不去前导零；空或重复 → fatal |
| `shop_name` | 店铺名称 | VARCHAR | 否 | NOT NULL，不加 UNIQUE | 店铺 | `TRIM(原值)`；前后空白差异登记 warning（本批 1 行，行 1450）；ODS 保留未 trim 原值 |
| `brand_id` | 所属品牌ID | VARCHAR | 否 | FK, NOT NULL | 渠道品牌 | 经 `dim_brand.brand_canonical_key` 确定性关联；同店多行品牌不一致 → fatal |
| `operation_mode` | 运营模式 | VARCHAR | 否 | NOT NULL | 运营模式 | 原样文本；4 值：电商/直营/加盟/海外业务 |
| `channel_mode` | 渠道模式 | VARCHAR | 否 | NOT NULL | 渠道模式 | 原样文本；与运营模式本批 2,503/2,503 相同，**不静默合并**；未来分歧登记 warning（待治理） |
| `channel_l1` | 一级渠道 | VARCHAR | 否 | NOT NULL | 一级渠道 | 原样文本；13 值（搜索渠道/内容渠道/海外电商/海外直营/海外加盟＋8 个含品牌前缀的国内区域与职能组织值） |
| `channel_l2` | 二级渠道 | VARCHAR | 否 | NOT NULL | 二级渠道 | 原样文本；36 值；`二级渠道→一级渠道` 多父 → fatal（本批 0） |
| `platform` | 平台 | VARCHAR | 否 | NOT NULL | 平台 | 原样文本；17 值全保留含 `实体店`；`抖音`≠`TIKTOK`；同店多行平台不一致 → fatal（本批 0） |
| `channel_type` | 渠道类型／业态 | VARCHAR | 否 | NOT NULL | 渠道类型 | 原样文本；26 值（电商行与平台同名；实体店行为 街边店/购物中心/百货/特卖/奥特莱斯/超市/快闪/仓库/临时渠道-长期特卖/临时渠道-临时特卖）；`渠道类型→平台` 多父 → fatal（本批 0） |
| `channel_grade` | 渠道等级 | VARCHAR | 否 | NOT NULL | 渠道等级 | 原样文本；23 值（旗舰店/城市旗舰店/核心店/形象店/标准店/简标店/专卖店/折扣店/普通店/企业店/个人店/电商/核心奥莱店/标准奥莱店/清仓奥莱店/工厂奥莱店/形象快闪/核心快闪/标准快闪/临时特卖/Lab/Studio/S-） |
| `retailer_l1_code` | 一级零售商编码 | VARCHAR | 否 | NOT NULL | 一级零售商编码 | 原样文本；267 distinct；`EC`（217 行）原样保留（待治理） |
| `retailer_l1_name` | 一级零售商名称 | VARCHAR | 否 | NOT NULL | 一级零售商 | 原样取本店基础行值；264 distinct；同码跨店多名 → warning（本批 3 行），不做全局归并 |
| `retailer_code` | 零售商编码 | VARCHAR | 否 | NOT NULL | 零售商编码 | 原样文本；724 distinct；前缀 无 2,259／`EC` 217／`K` 27；`零售商编码→一级零售商编码` 多父 → fatal（本批 0） |
| `retailer_name` | 零售商名称 | VARCHAR | 否 | NOT NULL | 零售商 | 原样取本店基础行值；721 distinct；同码多名规则同上 |
| `ka_name` | KA零售商名称 | VARCHAR | 是 | 无 | ka名称 | `Na`（11 行）→ NULL＋warning；`非KA零售商`（812 行）按分类值原样保留；其余 21 个零售商名原样保留。**归类判断：属组织归属/零售商，见 §13.1 S-2** |
| `cooperation_mode_l1` | 合作模式大类 | VARCHAR | 否 | NOT NULL | 合作模式大类 | 原样文本；2 值：直营/加盟 |
| `cooperation_mode_l2` | 合作模式中类 | VARCHAR | 否 | NOT NULL | 合作模式中类 | 原样文本；4 值：直属直营/传统加盟/商场联营/分销；多父 → fatal（本批 0） |
| `company_entity` | 公司主体 | VARCHAR | 否 | NOT NULL | 公司主体 | 原样文本；148 distinct，含海外主体外文名；不建独立公司维表 |
| `store_status` | 门店状态 | VARCHAR | 否 | NOT NULL | 门店状态 | 原样文本；2 值：活动（2,502 行）/非活动（1 行，行 2487） |
| `business_status` | 业务状态 | VARCHAR | 是 | 无 | 业务状态 | `Na`（244 行）→ NULL＋warning；其余 7 值原样：已开业/待进场/设计中/立项中/关店中/已关店/活动 |
| `open_date` | 开店日期 | DATE | 否 | NOT NULL | 开店时间 | 严格 `yyyyMMdd` 解析＋真实日历日校验（2,503/2,503 命中，范围 19961218—20261130，无占位值）；解析失败或非法日历日 → fatal；ODS 保留原始文本，不覆盖来源证据 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | FK | 无 | 关联渠道文件档案 |
| `source_row_no` | 店铺基础行原始行号 | INTEGER | 否 | NOT NULL | 无 | 该店铺唯一无账号基础行的 1-based 行号；缺失 → fatal |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 无 | 技术审计，不是开店时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 无 | 技术审计 |

### 5.4 `dim_channel_account`（10 字段）

- 中文名称：平台账号身份
- 粒度：一个平台×一个平台账号 UID 一行
- 主键：`account_id`
- 外键：`brand_id` → `dim_brand`；`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 唯一性：`UNIQUE(platform, platform_account_uid)`
- 证据行：`source_row_no` = 该 `(platform, uid)` 全部原始行中的**最小行号**（确定性，不依赖遍历顺序）
- 本批预计记录数：176（抖音 156、视频号小店 12、快手 8）
- **明确排除**：不含 `shop_id`（多对多，关系在 `rel_shop_account`）；不含 `account_type`、`typical_scenario`、`status`、主力客单上下限等**无真实来源**字段；不含 `终端成交量本期值`
- **明确禁止**：不根据昵称推断账号类型、品牌或渠道场景；不按昵称跨平台合并；UID 不数值化、不科学计数法还原、不截断

| 字段名 | 中文含义 | 数据类型 | 可空 | 键／约束 | 数据来源 | 来源 Sheet | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `account_id` | 账号内部ID | VARCHAR | 否 | PK | 系统生成 | 无 | 无 | `acct_`＋SHA256(`account|`＋原始平台文本＋`|`＋原始UID) |
| `platform` | 平台 | VARCHAR | 否 | UNIQUE(复合), NOT NULL | 渠道店铺账号表 | Sheet | 平台 | 原样文本；账号行只出现 抖音/视频号小店/快手；不建归一映射，`抖音`≠`TIKTOK` |
| `platform_account_uid` | 平台账号UID | VARCHAR | 否 | UNIQUE(复合), NOT NULL | 渠道店铺账号表 | Sheet | 账号uid | 原样文本；纯数字（抖音 11—19 位、快手 9—10 位）、`sph…`、`wx…` 一律按文本；精确等于 `-` 的行不进入本表 |
| `account_nickname` | 账号昵称 | VARCHAR | 否 | NOT NULL，**不加 UNIQUE** | 渠道店铺账号表 | Sheet | 账号昵称 | 原样 UTF-8，含 emoji 与标点；不 trim 内部字符、不去表情；同 `(platform,uid)` 多昵称 → fatal（本批 0）；跨平台重名不合并（1 昵称对应 2 UID） |
| `brand_id` | 所属品牌ID | VARCHAR | 否 | FK, NOT NULL | 渠道店铺账号表 | Sheet | 渠道品牌 | 由账号行 `渠道品牌` 经 `dim_brand` 确定性关联，**不是从昵称推断**；同 `(platform,uid)` 品牌不一致 → fatal（本批 0） |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联渠道文件档案 |
| `source_row_no` | 首次出现行号 | INTEGER | 否 | NOT NULL | 系统生成 | Sheet | 无 | 该 `(platform,uid)` 全部原始行的最小 1-based 行号 |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计，不是账号创建时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计 |

### 5.5 `rel_shop_account`（7 字段）

- 中文名称：店铺账号关系
- 粒度：一个店铺×一个平台账号一行
- 主键：`(shop_id, account_id)` 复合主键，**不生成代理键**
- 外键：`shop_id` → `dim_shop`；`account_id` → `dim_channel_account`；`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 证据行：`source_row_no` = 该关系对应的原始账号行（类型 B）行号
- 历史快照：当前关系表，不建拉链；重放同批次不产生重复关系
- 本批预计记录数：182（184 条原始关系剔除 2 条无效 UID）
- **明确排除**：不虚构 `relation_type`、`valid_from`、`valid_to`、`is_primary`、关系权重；不含 `终端成交量本期值`；不含平台冗余列（平台由 `account_id` 单一来源表达）
- 冲突规则：同批次同 `(shop_id, account_id)` 多行 → **fatal**，不静默去重、不取首行（本批 182 对唯一）

| 字段名 | 中文含义 | 数据类型 | 可空 | 键／约束 | 数据来源 | 来源 Sheet | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `shop_id` | 店铺ID | VARCHAR | 否 | PK, FK | 系统生成 | Sheet | 店铺编码 | 由账号行原始店铺编码确定性生成；店铺无基础行 → fatal |
| `account_id` | 账号ID | VARCHAR | 否 | PK, FK | 系统生成 | Sheet | 平台＋账号uid | 由账号行原始平台＋UID 确定性生成；UID 为 `-` 的行不进入本表 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联渠道文件档案 |
| `source_row_no` | 关系证据行号 | INTEGER | 否 | NOT NULL | 系统生成 | Sheet | 无 | 该店铺×账号原始行的 1-based 行号 |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计，不是关系生效时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成 | 无 | 无 | 技术审计，不是关系失效时间 |

---

## 6. 全部 48 个原始字段处置清单

覆盖全部 48 列，**每列有且仅有一个明确处置**，无遗漏、无重复。

统一约定（不再逐行重复）：

- **来源 Sheet**：全部 48 列均来自唯一可见工作表 `Sheet`。
- **原始字段名**：与下表「原始列名」逐字一致（含大小写与半角字符，如 `ka名称`、`账号uid`）。
- **ODS 字段类型**：一律 `VARCHAR` 可空；空单元格 → NULL；数值单元格 → 无损十进制文本。
- **ODS 落点**：全部 48 列都进 `ods_channel_shop_account_raw`，顺序与原始列 1—48 一致。
- **粒度**：`店铺` = 类型 A/B 行都描述店铺；`店铺×账号` = 只在类型 B 行有值；`原始行` = 取值随行变化，不可归到单一主体。
- **仅 ODS 列的通用规则**：ODS 原样保存，标准层不解析、不投影、不聚合；跨行不一致 → warning；占位与语义问题记入待治理（§13.2），**不阻塞空表建设**。
- **进标准层列的通用冲突规则**：同店多行不一致 → fatal；同 `(平台,UID)` 昵称/品牌不一致 → fatal。

| # | 原始列名 | 中文含义 | ODS 字段名（VARCHAR） | 进标准表 | 目标表.字段 | 粒度 | 标准层可空性／键 | 转换规则 | 空值与占位语义 | 冲突处理 | 仅 ODS／排除原因 |
|---:|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 渠道品牌 | 品牌名称 | `channel_brand_raw` | 是 | `dim_brand.brand_name`；派生 `dim_brand.brand_canonical_key`/`brand_id`，并经外键落 `dim_shop.brand_id`、`dim_channel_account.brand_id` | 店铺 | NOT NULL | 原样文本；规范键 `brand:森马` | 2,503/2,503 非空，唯一值 `森马` | 同店/同账号多行品牌不一致 → fatal | — |
| 2 | 运营模式 | 运营模式 | `operation_mode_raw` | 是 | `dim_shop.operation_mode` | 店铺 | NOT NULL | 原样文本 | 0 空；4 值 | 跨行不一致 → fatal | — |
| 3 | 渠道模式 | 渠道模式 | `channel_mode_raw` | 是 | `dim_shop.channel_mode` | 店铺 | NOT NULL | 原样文本；与运营模式分列 | 0 空；4 值，与运营模式逐行相同 | 跨行不一致 → fatal；与运营模式分歧 → warning（待治理） | — |
| 4 | 一级渠道 | 一级渠道 | `channel_l1_raw` | 是 | `dim_shop.channel_l1` | 店铺 | NOT NULL | 原样文本 | 0 空；13 值 | 二级渠道多父 → fatal | — |
| 5 | 二级渠道 | 二级渠道 | `channel_l2_raw` | 是 | `dim_shop.channel_l2` | 店铺 | NOT NULL | 原样文本 | 0 空；36 值 | 跨行不一致 → fatal | — |
| 6 | 店铺编码 | 店铺来源自然键 | `shop_code_raw` | 是 | `dim_shop.shop_code`（UNIQUE）；生成 `shop_id`、`rel_shop_account.shop_id` | 店铺 | NOT NULL, UNIQUE | 原样文本，不 trim/不改大小写 | 0 空；2,319 distinct；全大写字母＋数字；长度 10（2,259 行）与 6（244 行） | 空或重复 → fatal | — |
| 7 | 店铺 | 店铺名称 | `shop_name_raw` | 是 | `dim_shop.shop_name` | 店铺 | NOT NULL，不加 UNIQUE | `TRIM(原值)`；空白差异 warning | 0 空；2,319 distinct，与编码 1:1；1 行前导空格（行 1450） | 同码多名 → fatal（本批 0） | — |
| 8 | ka名称 | KA零售商名称 | `ka_name_raw` | 是 | `dim_shop.ka_name` | 店铺 | 可空 | 原样文本；`Na` → NULL | `Na` 11 行（线上）→ NULL＋warning；`非KA零售商` 812 行按分类值保留；0 原始空 | 跨行不一致 → fatal | 归类判断见 §13.1 S-2 |
| 9 | 一级零售商编码 | 一级零售商编码 | `retailer_l1_code_raw` | 是 | `dim_shop.retailer_l1_code` | 店铺 | NOT NULL | 原样文本 | 0 空；267 distinct；`EC` 217 行疑似常量（待治理） | 同码跨店多名 → warning（3 行） | — |
| 10 | 一级零售商 | 一级零售商名称 | `retailer_l1_name_raw` | 是 | `dim_shop.retailer_l1_name` | 店铺 | NOT NULL | 原样取本店基础行值 | 0 空；264 distinct；`电商` 217 行 | 同上；不全局归并 | — |
| 11 | 零售商编码 | 零售商编码 | `retailer_code_raw` | 是 | `dim_shop.retailer_code` | 店铺 | NOT NULL | 原样文本 | 0 空；724 distinct；前缀 无/`EC`/`K` | 多父一级编码 → fatal（本批 0） | — |
| 12 | 零售商 | 零售商名称 | `retailer_name_raw` | 是 | `dim_shop.retailer_name` | 店铺 | NOT NULL | 原样取本店基础行值 | 0 空；721 distinct | 同码多名 → warning | — |
| 13 | 平台 | 平台 | `platform_raw` | 是 | `dim_shop.platform`；`dim_channel_account.platform`（参与唯一键与哈希） | 店铺 | NOT NULL | 原样文本；不建归一映射 | 0 空；17 值；实体店 2,257 行；`抖音`≠`TIKTOK` | 同店多平台 → fatal（本批 0） | — |
| 14 | 渠道类型 | 渠道类型／业态 | `channel_type_raw` | 是 | `dim_shop.channel_type` | 店铺 | NOT NULL | 原样文本 | 0 空；26 值 | 多父平台 → fatal（本批 0） | — |
| 15 | 渠道等级 | 渠道等级 | `channel_grade_raw` | 是 | `dim_shop.channel_grade` | 店铺 | NOT NULL | 原样文本 | 0 空；23 值 | 跨行不一致 → fatal | — |
| 16 | 所属商业 | 商业项目所属集团 | `commercial_group_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | NULL 255 行；`其他` 1,624、`海外` 27；68 distinct | 跨行不一致 → warning | 用户收敛口径「商业项目」；当前两款产品无直接消费者 |
| 17 | 项目名称 | 商业项目名称 | `project_name_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | NULL 841 行（595 家实体店）；`其他` 1,088、`其他（海外专用）` 3；549 distinct | 跨行不一致 → warning | 同上「商业项目」 |
| 18 | 国家 | 国家 | `country_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | NULL 246 行（全部非实体店）；6 值 | 与省份错配 → warning（2 行驿氪） | 用户收敛口径「地理明细」 |
| 19 | 省份 | 省份／一级行政区 | `province_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | NULL 244 行；36 值含 5 个国家级值（海外 31 行） | 同上 | 同上「地理明细」 |
| 20 | 城市 | 城市 | `city_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | NULL 26 行；`空` 164、`1` 54；`直辖县级` 7 行跨 4 省；319 distinct | 城市名非唯一键 → warning | 同上「地理明细」 |
| 21 | 城市级别 | 城市线级 | `city_tier_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | 0 空；6 值；`电商` 247 行（244 线上＋3 家仓库实体店） | 与业态错配 → warning（3 行） | 同上「地理明细」 |
| 22 | 门店环数 | 门店环数等级 | `store_ring_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | `Na` 258 行（246 线上＋12 实体店）；0 原始空；4 个有效值 | 跨行不一致 → warning | 同上「地理明细」（位置环数） |
| 23 | 店铺地址 | 店铺地址 | `shop_address_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存，**不 trim** | `Na` 245（244 线上＋1 实体店）、`0` 1（行 1054）、`*` 1（行 2491）；9 行前后空白；0 原始空；2,245 distinct | 跨行不一致 → warning | 用户收敛口径「店铺地址」 |
| 24 | 合作模式大类 | 合作模式大类 | `cooperation_mode_l1_raw` | 是 | `dim_shop.cooperation_mode_l1` | 店铺 | NOT NULL | 原样文本 | 0 空；2 值：直营/加盟 | 中类多父 → fatal（本批 0） | — |
| 25 | 合作模式中类 | 合作模式中类 | `cooperation_mode_l2_raw` | 是 | `dim_shop.cooperation_mode_l2` | 店铺 | NOT NULL | 原样文本 | 0 空；4 值 | 跨行不一致 → fatal | — |
| 26 | 公司主体 | 公司主体 | `company_entity_raw` | 是 | `dim_shop.company_entity` | 店铺 | NOT NULL | 原样文本 | 0 空；148 distinct，含外文主体名 | 同店多主体 → fatal（本批 0） | — |
| 27 | 新老店 | 新老店分类 | `store_age_class_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样保存 | 0 空；5 值；`其他` 442；`关店` 5 行中 1 行（2346）与关店时间/业务状态矛盾 | 跨字段矛盾 → warning | 零售分析标记，当前两款产品无直接消费者；归类判断见 §13.1 S-3 |
| 28 | 可比店 | 是否可比店 | `comparable_store_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样 `是`/`否`，不转布尔 | 0 空；是 2,023／否 480 | 跨行不一致 → warning | 同上，零售分析标记（§13.1 S-3） |
| 29 | 客流有效门店 | 是否客流有效门店 | `traffic_valid_store_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样 `是`/`否` | NULL 244 行，与 `业务状态=Na` 行集合完全相同；是 946／否 1,313 | 跨行不一致 → warning | 同上，客流分析标记（§13.1 S-3） |
| 30 | 营业面积 | 营业面积 | `business_area_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本，不解析数值 | NULL 39 行；`0` 218（全线上）、`1` 13（11 实体店＋2 驿氪）；2,437 整数＋27 小数；561 distinct | 跨行不一致 → warning | 用户收敛口径「营业面积」；单位与异常值待治理 |
| 31 | 门店状态 | 门店活动状态 | `store_status_raw` | 是 | `dim_shop.store_status` | 店铺 | NOT NULL | 原样文本 | 0 空；活动 2,502／非活动 1（行 2487） | 跨行不一致 → fatal | — |
| 32 | 开店时间 | 开店日期 | `open_date_raw` | 是 | `dim_shop.open_date`（DATE） | 店铺 | NOT NULL | 严格 `yyyyMMdd` → DATE，校验真实日历日；ODS 保留原始文本 | 2,503/2,503 命中格式；无占位；范围 19961218—20261130；1,389 distinct | 跨行不一致 → fatal；解析失败/非法日历日 → fatal | —（S-4 用户确认保留） |
| 33 | 关店时间 | 关店日期（来源登记） | `close_date_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | `20990101` 2,455 行＝占位；48 行非占位中 30 行为未来日期（含 20491231）；28 distinct | 与门店状态/业务状态不一致 → warning | 用户收敛口径「语义未确认的日期」；实际/计划语义待治理 |
| 34 | 首次零售时间 | 首次零售日期 | `first_retail_date_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样 yyyy-MM-dd 文本 | NULL 3 行（103/1822/2350）；`2021-01-01` 1,045 行疑似左截断；1,307 行月初日；758 distinct | 解析形态异常 → warning | 用户明确「首次／末次零售时间」后置；地板值待治理 |
| 35 | 末次零售时间 | 末次零售日期 | `last_retail_date_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | `2099-01-01` 2,482 行＝占位；NULL 3 行（与首次零售同 3 行）；18 行非占位（最大 2026-11-30）；5 distinct | 同上 | 用户明确后置；占位语义待治理 |
| 36 | 最后一次重装日期 | 最后一次重装日期 | `last_refit_date_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样 yyyy-MM-dd 文本 | NULL 1,830 行；673 行有值，与 `重装状态=已重装` 完全对应；466 distinct | 状态与日期矛盾 → warning | 用户收敛口径「重装」 |
| 37 | 最后优化日期 | 最后一次优化日期 | `last_upgrade_date_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样 yyyy-MM-dd 文本 | NULL 2,338 行；165 行有值；2 行有日期无类型（646/1490）；101 distinct | 交叉缺失 → warning | 用户收敛口径「优化」 |
| 38 | 优化类型 | 优化类型（多值） | `upgrade_type_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样整串文本，逗号多值不拆 | NULL 2,328 行；34 distinct；`其他` 10；12 行有类型无日期 | 同上 | 同上「优化」 |
| 39 | 商业项目编号 | 商业项目编号 | `project_code_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本，不数值化 | NULL 533 行；`0` 1 行（行 1459）；972 distinct，数字与 `PP…` 形态并存 | 跨行不一致 → warning | 用户收敛口径「商业项目」 |
| 40 | 商业项目评级 | 商业项目评级 | `project_grade_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | NULL 534 行；7 值；`其他` 984、`未评级` 1 | 跨行不一致 → warning | 同上「商业项目」 |
| 41 | 店铺渠道动作 | 店铺渠道动作 | `shop_channel_action_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | NULL 824 行（578 家实体店）；9 值：新店 1,313、老店-优化 174、老店-原址重装 98 等 | 跨行不一致 → warning | 值域主体为重装/优化/扩缩容动作，归入用户「重装、优化」类。**若认为属渠道分类可移入，见 §13.1 S-5** |
| 42 | 重装状态 | 重装状态 | `refit_status_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | NULL 412 行（含 166 家实体店）；已重装 673／未重装 1,418 | 与重装日期矛盾 → warning | 用户收敛口径「重装」 |
| 43 | 几代形象 | 门店形象代际 | `image_generation_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样文本 | NULL 427 行；21 distinct；异常值 `6`（行 337）；`森马-其他` 16 | 跨行不一致 → warning | 用户收敛口径「门店形象」 |
| 44 | 业务状态 | 业务状态 | `business_status_raw` | 是 | `dim_shop.business_status` | 店铺 | 可空 | 原样文本；`Na` → NULL | `Na` 244 行 → NULL＋warning；0 原始空；7 个有效值 | 跨行不一致 → fatal；与门店状态/关店时间不一致 → warning | — |
| 45 | 关店原因 | 关店原因（多值） | `close_reason_raw` | **否，仅 ODS** | 无 | 店铺 | 不适用 | ODS 原样整串文本，逗号多值不拆 | NULL 2,499 行；仅 4 行非空（396/1429/1825/2487），3 distinct | 跨行不一致 → warning | 用户明确「关店原因」后置 |
| 46 | 账号昵称 | 平台账号昵称 | `account_nickname_raw` | 是 | `dim_channel_account.account_nickname` | 店铺×账号 | NOT NULL，**不加 UNIQUE** | 原样 UTF-8，含 emoji；不 trim 内部字符 | 原始空 2,319 行（类型 A）；184 行非空，176 distinct（含 `未知主播`）；有效昵称 175 distinct | 同 `(平台,UID)` 多昵称 → fatal（本批 0）；跨平台重名不合并 | — |
| 47 | 账号uid | 平台账号UID | `account_uid_raw` | 是 | `dim_channel_account.platform_account_uid`（参与唯一键与哈希）；`rel_shop_account.account_id` | 店铺×账号 | NOT NULL, UNIQUE(platform,uid) | 原样文本；禁止数值化/科学计数法/截断；精确等于 `-` 的行剔除 | 原始空 2,319 行；184 行非空，177 distinct；`-`（U+002D）2 行无效；有效 176 distinct（抖音 156／视频号小店 12／快手 8） | 同 `(平台,UID)` 昵称或品牌不一致 → fatal；同店多 UID 正常 | — |
| 48 | 终端成交量本期值 | 终端成交量本期值 | `terminal_transaction_current_raw` | **否，仅 ODS** | 无 | 原始行 | 不适用 | ODS 无损十进制文本；标准层不解析、不聚合、不投影 | 2,503/2,503 非空，全部整数，最小 1、最大 16,185，无 0/无负数，合计 93,107；`1` 出现 158 行 | 同店基础行与账号行不同且不可加（N22） | **用户已确认：只保留 ODS，不进主体表，不建经营事实表，不参与汇总/评分/预警**；周期、包含项、单位、定义均未确认，见 §11 |

处置计数核对：

- 进 `dim_shop` **20** 列：#2—#15、#24—#26、#31、#32、#44
- 进 `dim_brand` **1** 列：#1
- 进 `dim_channel_account` **2** 列：#46、#47
- 仅 ODS **25** 列：#16—#23、#27—#30、#33—#43、#45、#48
- 合计 `20 + 1 + 2 + 25 = 48`，**每列主处置唯一**。#1、#13、#47 的派生外键/哈希用途已在同一行说明，不构成重复处置。

仅 ODS 的 25 列按用户收敛口径分组：

| 分组 | 列数 | 原始列 |
|---|---:|---|
| 店铺地址及地理明细 | 6 | 国家、省份、城市、城市级别、门店环数、店铺地址 |
| 营业面积 | 1 | 营业面积 |
| 商业项目 | 4 | 所属商业、项目名称、商业项目编号、商业项目评级 |
| 重装／优化／门店形象 | 6 | 重装状态、最后一次重装日期、优化类型、最后优化日期、几代形象、店铺渠道动作 |
| 关店原因 | 1 | 关店原因 |
| 语义未确认的日期 | 3 | 关店时间、首次零售时间、末次零售时间 |
| 零售分析标记（S-3 已确认仅 ODS） | 3 | 新老店、可比店、客流有效门店 |
| 成交指标 | 1 | 终端成交量本期值 |
| 合计 | **25** | — |

---

## 7. 店铺—账号多对多关系说明

### 7.1 实测关系形态

| 观测项 | 数值 |
|---|---:|
| 原始账号行（类型 B） | 184 |
| 原始 `(店铺编码, 账号uid)` 组合 | 184，distinct 184（无重复） |
| 带账号的店铺 | 6 |
| 不带账号的店铺 | 2,313 |
| 关联多个店铺的有效 UID | 6（各挂 2 店，均抖音×抖音） |
| 关联多个有效账号的店铺 | 5 |
| 有效账号总数 | 176 |
| 正式关系总数 | 182 |

含占位符口径：原始 UID `-` 也关联 2 个店铺（分属快手与视频号小店），故「关联多店铺的原始 UID」为 7 个。**正式口径必须排除占位符，为 6 个 UID。**

### 7.2 每店账号数（脱敏标识，不含占位 UID）

| 店铺 | 平台 | 原始账号行 | 有效账号 | 说明 |
|---|---|---:|---:|---|
| 店铺 A | 抖音 | 144 | 144 | 单店账号数最多，占全部有效关系 79% |
| 店铺 B | 视频号小店 | 13 | 12 | 含 1 行 `-`/`未知主播`（行 2356） |
| 店铺 C | 抖音 | 9 | 9 | — |
| 店铺 D | 快手 | 9 | 8 | 含 1 行 `-`/`未知主播`（行 2238） |
| 店铺 E | 抖音 | 8 | 8 | — |
| 店铺 F | 抖音 | 1 | 1 | 唯一只有 1 个账号的带账号店铺 |
| 合计 | — | 184 | 182 | — |

### 7.3 为什么必须分表＋关系表（用户已确认）

1. **一个 UID 可挂多个店铺**（6 个 UID 各挂 2 店）：账号表固定 `shop_id` 会丢关系或迫使账号行重复。
2. **一个店铺可挂多个 UID**（5 店，最多 144 个）：店铺表固定 UID 会丢账号或迫使店铺行重复。
3. **昵称不是键**：175 个有效昵称对应 176 个有效 UID，1 个昵称跨抖音与视频号小店重名（行 157 与 478）。按昵称合并会把两个不同平台账号并成一个。
4. **UID 不能默认全局唯一**：本批无跨平台碰撞，但抖音 11—19 位纯数字、快手 9—10 位纯数字、视频号小店 `sph…`/`wx…` 字符串，值域形态不同且无全局唯一保证。自然键必须是 `(platform, platform_account_uid)`。
5. **关系无来源属性**：文件未给出关系类型、生效/失效时间、主次标识 → 关系表只存两个外键＋来源证据＋技术审计。

### 7.4 关系方向与下游用途

- 支持双向查询：给账号找店铺、给店铺找账号。
- 首版聚焦抖音，但**过滤在产品查询层**（`platform = '抖音'`），主档保留全部 17 个平台值与 2,257 家实体店。
- 商品与店铺/账号在本文件**无任何关联列**（48 列无商品编码/款号/SKU/条码），本批不建商品×账号关系；货渠匹配属下游数据域。

---

## 8. 有效账号与无效 UID 处理（用户已确认）

### 8.1 无效 UID 判定

| 项 | 规则 |
|---|---|
| 无效值 | 原始值**精确等于 ASCII 半角 `-`（U+002D）** |
| 命中行 | 2 行：行 2238（快手）、行 2356（视频号小店） |
| 伴随昵称 | 两行均 `未知主播` |
| 字符核对 | 已逐码点核对 `0x2d`。**不是全角 `－`（U+FF0D）**、不是 `—`（U+2014）、不是空串 |
| 其他候选 | 184 个非空 UID 中除 `-` 外全为纯数字或 `sph`/`wx` 前缀字符串；无空串、无 `0`、无 `Na`、无前后空白、无前导零 |

判定必须**精确原始值匹配**，不得用「非数字即无效」——视频号小店 12 个有效 UID 全部是非数字字符串。

### 8.2 处置

1. **ODS 完整保留**：2 行 48 列原值全部落地，不删行、不改值。
2. **登记异常**：`meta_ingestion_error` 写 2 条，`error_code='ACCOUNT_UID_PLACEHOLDER'`，`severity='error'`，带 `source_row_no`（2238/2356）与 `source_field_name='账号uid'`。
3. **不生成正式 `account_id`**，不进 `dim_channel_account`。
4. **不进正式 `rel_shop_account`**。
5. **不跨平台合并**：快手的 `-` 与视频号小店的 `-` 是两个平台的占位，不得视为同一账号，也不得合成一条「未知主播」账号。
6. **不按昵称兜底**生成账号或关系。
7. **店铺侧不受影响**：这 2 行所属店铺各自的基础行仍在，`dim_shop` 2,319 行不变；两店有效账号数分别为 8 与 12。

### 8.3 数量核对

| 口径 | 数量 |
|---|---:|
| 原始账号行 | 184 |
| 原始 distinct UID（含 `-`） | 177 |
| 无效 UID 行 / distinct 值 | 2 / 1 |
| 有效账号行 | 182 |
| 有效 distinct UID＝`dim_channel_account` 预计行数 | **176** |
| 有效 `(店铺,UID)` 组合＝`rel_shop_account` 预计行数 | **182** |
| 有效账号按平台 | 抖音 156、视频号小店 12、快手 8 |
| 有效昵称 distinct | 175（1 昵称对应 2 UID） |
| 原始昵称 distinct（含 `未知主播`） | 176 |

---

## 9. 品牌跨源映射问题

### 9.1 两个来源的品牌字段现状

| 来源 | 品牌字段 | 现状 |
|---|---|---|
| 商品360（设计已确认、表已建、数据未导入） | `dim_product.brand_id`（← `属性分析.品牌ID`）、`brand_code`（← `属性分析.商品品牌编码`）、`brand_name`（← `属性分析.商品品牌名称`），均 VARCHAR NOT NULL | 有真实品牌 ID 与编码；`brand_code` **不是 UNIQUE 键**（`dim_product` 只有 `style_code` UNIQUE） |
| 渠道店铺账号表（本批） | 仅 `渠道品牌`，2,503/2,503 为 `森马` | **无品牌编码、无品牌 ID** |

### 9.2 不允许的做法

- 不得把 `森马` 名称写进 `brand_code` 或 `product360_brand_code`。
- 不得把名称哈希、渠道自造编码或 `shop_id` 前缀伪装成商品360品牌 ID。
- **不得把渠道来源写进永久规范键**（用户明确否决 `channel:森马`）。
- 不得因「当前只有一个品牌」就把 `dim_product.brand_id` 硬编码为常量并声称已跨源对齐。
- 映射未确认时不得把 `brand_mapping_status` 写成 `mapped`。

### 9.3 已确认方案：内部规范键 `brand:森马`

```text
brand_canonical_key   = brand:森马
brand_id              = brand_ + SHA256("brand:森马")
brand_name            = 森马
brand_code            = NULL
product360_brand_id   = NULL
product360_brand_code = NULL
brand_mapping_status  = unmapped
```

性质与稳定性：

1. `brand:森马` 是**内部规范键**，`brand:` 是命名空间，`森马` 是原始品牌名称文本。它**不是来源编码**，也**不冒充商品360品牌编码**。
2. `dim_brand` 是**公共品牌主体**，规范键不含渠道来源，因此后续商品侧或其他渠道接入同一品牌时**复用同一 `brand_id`**，不需要新建来源限定品牌行。
3. **映射补齐路径**：后续真实商品数据接入时，通过明确映射（品牌字典或程序精确匹配＋用户确认）填 `product360_brand_id`／`product360_brand_code`，并把 `brand_mapping_status` 改为 `mapped`；写入走新批次＋`updated_at`。
4. **不反向修改历史渠道数据**：映射补齐**不改** `brand_canonical_key`、**不改** `brand_id`、**不回写**历史渠道 ODS 行、**不改** `dim_shop`/`dim_channel_account` 已落地的品牌外键。因为 `brand_id` 由规范键派生且规范键稳定，所有下游外键保持有效。
5. **跨源同品牌异名**：若商品侧名称形态不同（如带英文后缀），不得按名称相似度自动合并；必须显式映射确认。未确认前不同原始名称生成不同规范键并登记待治理，避免静默产生重复品牌主体。
6. **跨源冲突**：映射确认后若商品侧品牌与渠道侧不一致 → `brand_mapping_status='conflict'` 并阻断受影响批次。

### 9.4 关联方式与约束限制

- `dim_shop.brand_id`、`dim_channel_account.brand_id` → `dim_brand.brand_id`：**物理外键**，本批可建。
- `dim_brand.product360_brand_code`／`product360_brand_id` → `dim_product.brand_code`／`brand_id`：**只能逻辑关联，不能建物理外键**——两者都不是唯一键（现有 DDL 已核实）。如需强约束须后续在品牌映射表上建唯一键，属另一次设计确认。
- **子品牌**：渠道源只有 `森马` 一个值，但 `几代形象` 出现 `森马Kids集合`/`森马Kids品类`/`森马-studio` 等形态、`公司主体` 有 148 个法人。是否拆子品牌行属**待治理**（§13.2 G-7），本批只 1 行；且这些形象/主体列本轮仅 ODS，不影响品牌主体。

---

## 10. 日期、占位值、空值和冲突规则

### 10.1 日期：仅 `open_date` 进标准层，其余 5 列仅 ODS

按 S-4 确认，`开店时间` → `dim_shop.open_date DATE NOT NULL`；其余 5 个日期列仅 ODS，标准层不建 DATE 字段。

| 原始列 | 源格式 | 非空/格式命中 | 落点 | 解析与占位规则 | 阶段 |
|---|---|---|---|---|---|
| 开店时间 | yyyyMMdd | 2,503/2,503 | **`dim_shop.open_date` DATE NOT NULL** | 严格 8 位数字＋真实日历日校验；范围 19961218—20261130，无占位值；解析失败或非法日历日 → fatal；ODS 保留原始文本 | **本轮实施** |
| 关店时间 | yyyyMMdd | 2,503/2,503 | 仅 ODS | 候选：`20990101`（2,455 行）→ NULL；48 行非占位中 30 行未来日期（含 20491231） | 待治理 |
| 首次零售时间 | yyyy-MM-dd | 2,500/2,500（3 行 NULL） | 仅 ODS | 候选：`2021-01-01`（1,045 行）疑似左截断，保存＋warning | 待治理 |
| 末次零售时间 | yyyy-MM-dd | 2,500/2,500（3 行 NULL） | 仅 ODS | 候选：`2099-01-01`（2,482 行）→ NULL；18 行非占位 | 待治理 |
| 最后一次重装日期 | yyyy-MM-dd | 673/673（1,830 行 NULL） | 仅 ODS | 属「重装」类 | 待治理 |
| 最后优化日期 | yyyy-MM-dd | 165/165（2,338 行 NULL） | 仅 ODS | 属「优化」类；与优化类型交叉缺失 14 行 | 待治理 |

`open_date` 硬规则（本轮生效）：

1. 只接受 8 位纯数字 yyyyMMdd；其他形态 → `DATE_PARSE_FAILED`（fatal），不静默试多格式、不用其他列回填。
2. 必须通过真实日历日校验（如 `20260230` 非法）。
3. 本批无占位值，因此 NOT NULL；未来批次若出现占位或空值 → fatal，不默认补日期。
4. 不用文件时间、不用当前日期补空、不做时区换算。
5. ODS `open_date_raw` 保留原始文本；标准层 DATE 是派生值，可按 ODS 重算。

其余 5 列的解析与占位规则属待治理（§13.2 G-2）。未来实施时同样遵守：两种格式不互相猜测；`20990101`／`2099-01-01` 是占位不是真实日期；未来日期与地板值不自动置 NULL；探查基准日 2026-12-02 只用于本文档计数，不写入数据、不作入库判定基准。

### 10.2 占位值与特殊值清单（分字段，不全局统一替换）

`处置阶段` 列说明该规则是否为本轮空表建设所必需。

| 原始列 | 占位/特殊值 | 行数 | 候选规则 | 处置阶段 |
|---|---|---:|---|---|
| 账号uid | `-`（U+002D） | 2 | 无效 UID：不生成账号/关系，登记 error | **本轮必需（已确认）** |
| 店铺（名称） | 前导空格 | 1 | 标准层 TRIM＋warning，ODS 保留原值 | **本轮必需** |
| 业务状态 | `Na` | 244 | → NULL＋warning | **本轮必需**（该列进 `dim_shop`） |
| ka名称 | `Na` | 11 | → NULL＋warning | **本轮必需**（该列进 `dim_shop`） |
| ka名称 | `非KA零售商` | 812 | 原样保留为分类值 | 本轮原样保留；语义待治理 |
| 一级零售商编码／零售商编码 | `EC` | 各 217 | 原样保留 | 本轮原样保留；是否占位常量待治理 |
| 零售商名称 | 同码多名 | 3 | 原样取本店值＋warning，不全局归并 | **本轮必需**（规则已定） |
| 店铺地址 | 前后空白 | 9 | ODS 不 trim | 仅 ODS，待治理 |
| 店铺地址 | `Na`／`0`／`*` | 245／1／1 | 候选 → NULL＋warning | 仅 ODS，待治理 |
| 城市 | `空`／`1` | 164／54 | 候选 → NULL＋warning | 仅 ODS，待治理 |
| 城市 | `直辖县级` | 7 | 原样保留＋warning（跨 4 省） | 仅 ODS，待治理 |
| 门店环数 | `Na` | 258 | 候选 → NULL＋warning | 仅 ODS，待治理 |
| 营业面积 | `0` | 218 | 候选「线上不适用」→ NULL | 仅 ODS，待治理 |
| 营业面积 | `1` | 13 | 候选「疑似占位」→ NULL（也可能真实） | 仅 ODS，待治理 |
| 商业项目编号 | `0` | 1 | 候选 → NULL＋warning | 仅 ODS，待治理 |
| 关店时间 | `20990101` | 2,455 | 候选 → NULL＋占位登记 | 仅 ODS，待治理 |
| 末次零售时间 | `2099-01-01` | 2,482 | 候选 → NULL＋占位登记 | 仅 ODS，待治理 |
| 首次零售时间 | `2021-01-01` | 1,045 | 候选保存＋warning（疑似地板值） | 仅 ODS，待治理 |
| 所属商业 | `其他`／`海外` | 1,624／27 | 原样保留为分类值 | 仅 ODS，待治理 |
| 项目名称 | `其他`／`其他（海外专用）` | 1,088／3 | 原样保留 | 仅 ODS，待治理 |
| 商业项目评级 | `其他`／`未评级` | 984／1 | 原样保留 | 仅 ODS，待治理 |
| 新老店 | `其他` | 442 | 原样保留 | 仅 ODS，待治理 |
| 优化类型 | `其他` | 10 | 原样保留（多值串元素） | 仅 ODS，待治理 |
| 几代形象 | `6` | 1 | 原样保留＋warning | 仅 ODS，待治理 |
| 城市级别 | `电商` 落在仓库实体店 | 3 | 原样保留＋warning | 仅 ODS，待治理 |
| 省份 | 国家级值（海外） | 31 | 原样保留 | 仅 ODS，待治理 |
| 国家/省份 | 国家空而省份有值 | 2 | 两边原值保留＋warning | 仅 ODS，待治理 |
| 终端成交量本期值 | `1` | 158 | 仅 ODS，不清洗 | 仅 ODS（已确认） |
| 各列 | 原始空单元格 | 见 §6 | → NULL，不写空串/0/「未知」 | **本轮必需** |

**禁止的全局做法**：不得对全表统一执行「`Na`/`空`/`0`/`-`/`1` → NULL」或「占位 → 0」；不得把 `其他` 一律当缺失；不得把 `是`/`否` 一律转布尔；不得把 `EC` 一律当空。每条规则只作用于上表指定列。

### 10.3 空值语义分类

| 类别 | 含义 | 写法 | 示例 | 本轮是否涉及标准层 |
|---|---|---|---|---|
| 无效身份占位 | 不构成有效主体 | 不生成主体，登记 error | `账号uid='-'` | 是 |
| 显式缺失占位 | 源用 `Na` 表示未采集 | NULL＋warning | `业务状态=Na`、`ka名称=Na` | 是（2 列） |
| 真实缺失 | 源就是空 | NULL，不补值 | 仅 ODS 列的大量空值 | 否（仅 ODS 保留 NULL） |
| 结构性不适用 | 该类主体本就不适用 | 候选 NULL＋warning | 线上店铺面积 `0`、地址 `Na` | 否，待治理 |
| 占位日期 | 远未来日期表示「未发生」 | 候选 NULL＋占位登记 | `20990101`、`2099-01-01` | 否，待治理 |
| 疑似地板值 | 左截断/默认填充 | 候选保存＋warning | `首次零售时间=2021-01-01` | 否，待治理 |
| 低信息分类值 | 字典里的「其他/未评级」 | 原样保留，不置 NULL | `非KA零售商`、`EC` | 是（原样保留） |

### 10.4 冲突处理（v2 分级）

| 冲突类型 | 规则 | 本批实测 |
|---|---|---|
| 同店多行，**20 个进 `dim_shop` 的列**任一不一致 | **fatal**，回滚；不取首行、不投票 | 0 |
| 同店多行，**`渠道品牌`** 不一致 | **fatal** | 0 |
| 同店多行，**24 个仅 ODS 的店铺级列**不一致 | **warning**（不影响标准层取值，ODS 逐行保留各自原值） | 0 |
| 店铺编码空或重复 | **fatal** | 0 |
| 店铺无类型 A 基础行 | **fatal**（`SHOP_BASE_ROW_MISSING`） | 0 |
| 同 `(平台,UID)` 多行昵称不一致 | **fatal**，不取首行 | 0 |
| 同 `(平台,UID)` 多行品牌不一致 | **fatal** | 0 |
| 同 `(店铺,账号)` 关系多行 | **fatal**，不静默去重 | 0（182 对唯一） |
| 字典层级多父（二级渠道→一级渠道、渠道类型→平台、合作中类→大类、零售商编码→一级编码） | **fatal** | 0 |
| 城市→省份多父（`直辖县级`） | **warning**（仅 ODS 列，已知形态） | 1 值跨 4 省 |
| 同零售商编码跨店多名 | **warning**；店铺层原样保存本店名称，不全局归并、不建零售商维表 | 3 行（76/93/191） |
| 运营模式 与 渠道模式 分歧 | **warning**＋待治理（本批完全相同） | 0 |
| 仅 ODS 列的跨字段不一致（国家/省份、城市级别/业态、优化类型/日期、重装状态/日期、新老店/关店时间） | **warning**，保留两边原值，不互相回填 | 2＋3＋14＋0＋1 行 |
| 跨源品牌冲突 | 映射未确认前不比较；确认后 `conflict` 并阻断 | 未接入 |

### 10.5 异常错误码清单

`本轮` 列标明空表建设后首次导入时必须实现的码；其余为待治理候选，可后置。

| error_code | severity | 触发条件 | 本批预计条数 | 本轮 |
|---|---|---|---:|---|
| `ACCOUNT_UID_PLACEHOLDER` | error | UID 精确等于 `-` | 2 | **是** |
| `SHOP_NAME_WHITESPACE` | warning | 店铺名称前后空白 | 1 | **是** |
| `BUSINESS_STATUS_NA` | warning | 业务状态 `Na` | 244 | **是** |
| `KA_NAME_NA` | warning | ka名称 `Na` | 11 | **是** |
| `RETAILER_NAME_CONFLICT` | warning | 同零售商编码跨店多名 | 3 | **是** |
| `SHOP_ATTRIBUTE_CONFLICT` | fatal | 19 个标准层店铺列或渠道品牌跨行不一致 | 0 | **是** |
| `SHOP_BASE_ROW_MISSING` | fatal | 店铺无基础行 | 0 | **是** |
| `SHOP_CODE_EMPTY_OR_DUPLICATE` | fatal | 店铺编码空/重复 | 0 | **是** |
| `ACCOUNT_NICKNAME_CONFLICT` | fatal | 同账号多昵称 | 0 | **是** |
| `ACCOUNT_BRAND_CONFLICT` | fatal | 同账号多品牌 | 0 | **是** |
| `RELATION_DUPLICATE` | fatal | 同店铺账号关系多行 | 0 | **是** |
| `HIERARCHY_MULTI_PARENT` | fatal | 字典层级多父 | 0 | **是** |
| `SOURCE_KIND_NOT_ALLOWED` | fatal | `source_kind` 不在控制面白名单内 | 0 | 接入程序实现（003 后数据库不再硬编码拦截） |
| `ODS_ONLY_ATTRIBUTE_CONFLICT` | warning | 24 个仅 ODS 店铺级列跨行不一致 | 0 | 候选 |
| `FILE_PROVENANCE_UNCONFIRMED` | warning | 文件级：creator=openpyxl，非直接导出证据 | 1（文件级） | 待治理 |
| `ADDRESS_PLACEHOLDER` | warning | 店铺地址 `Na`/`0`/`*` | 247 | 待治理 |
| `SHOP_ADDRESS_WHITESPACE` | warning | 店铺地址前后空白 | 9 | 待治理 |
| `CITY_PLACEHOLDER` | warning | 城市 `空`/`1` | 218 | 待治理 |
| `CITY_NAME_NOT_UNIQUE` | warning | 城市 `直辖县级` | 7 | 待治理 |
| `STORE_RING_NA` | warning | 门店环数 `Na` | 258 | 待治理 |
| `AREA_PLACEHOLDER_ZERO` | warning | 营业面积 `0` | 218 | 待治理 |
| `AREA_SUSPECT_ONE` | warning | 营业面积 `1` | 13 | 待治理 |
| `PROJECT_CODE_ZERO` | warning | 商业项目编号 `0` | 1 | 待治理 |
| `CLOSE_DATE_PLACEHOLDER` | warning | 关店时间 `20990101` | 2,455 | 待治理 |
| `LAST_RETAIL_PLACEHOLDER` | warning | 末次零售时间 `2099-01-01` | 2,482 | 待治理 |
| `CLOSE_DATE_FUTURE` | warning | 关店时间晚于探查基准日 | 30 | 待治理 |
| `FIRST_RETAIL_FLOOR_SUSPECT` | warning | 首次零售时间 `2021-01-01` | 1,045 | 待治理 |
| `DATE_PARSE_FAILED` | fatal | `开店时间` 不符合 yyyyMMdd 或非法日历日 | 0 | **是**（`open_date`）；其余 5 个日期列的解析规则待治理 |
| `GEO_COUNTRY_PROVINCE_MISMATCH` | warning | 国家空而省份有值 | 2 | 待治理 |
| `CITY_TIER_PLATFORM_MISMATCH` | warning | 城市级别=电商 但业态=仓库 | 3 | 待治理 |
| `UPGRADE_TYPE_DATE_MISMATCH` | warning | 优化类型/日期交叉缺失 | 14 | 待治理 |
| `IMAGE_GENERATION_FORMAT_ANOMALY` | warning | 几代形象形态异常 | 1 | 待治理 |
| `STORE_AGE_CLOSE_MISMATCH` | warning | 新老店=关店 但关店时间占位且已开业 | 1 | 待治理 |
| `PLATFORM_CODE_FORM_MISMATCH` | warning | 平台=驿氪 但店铺编码为实体店形态 | 2 | 待治理 |

> 本轮必需码合计约 261 条（2 error＋259 warning，fatal 均为 0）。待治理码若全部按「每行每字段一条」启用约 7,000 条，其中三个日期占位/地板值码占 5,982 条。**逐行登记还是汇总登记＋样本行号属待治理**（§13.2 G-6），不影响空表结构。本阶段不写入任何异常记录。

---

## 11. 终端成交量排除边界（用户已确认）

### 11.1 实测事实

| 观测项 | 结果 |
|---|---|
| 非空率 | 2,503/2,503（100%） |
| 类型 | 全部整数（Excel 数值单元格），无文本、无小数 |
| 值域 | 最小 1、最大 16,185；无 0、无负数 |
| 合计 | 93,107 |
| 高频值 | `1` 158 行、`4` 150 行、`6` 145 行、`5` 142 行、`3` 138 行 |
| 实体店行值域 | 1—578 |
| 同店内部一致性 | 6 个带账号店铺基础行值与账号行值不同；账号行求和 ≠ 基础行值（例：某抖音旗舰店基础行 2,359／144 账号行合计 6,429；另一抖音旗舰店基础行 176／8 账号行合计 16） |
| 周期信息 | 列名只说「本期值」，文件内**无统计周期列、无起止列、无单位列、无口径说明** |

### 11.2 排除决定（用户原话确认）

1. **仅保留 ODS**：`terminal_transaction_current_raw`，无损十进制文本保存全部 2,503 个原值。
2. **本阶段不进入主体表**：不进 `dim_shop`、`dim_channel_account`、`rel_shop_account`、`dim_brand`。
3. **不创建经营事实表**：不建 `fct_*`、不建销量/GMV/成交单价表、不建指标注册。
4. **不参与汇总、评分或预警**：不求和、不平均、不排名、不算占比、不当权重、不当匹配分输入、不作为「高销售低匹配」预警的销售输入。
5. **字段名不预设单位**：用 `terminal_transaction_current_raw`，不用 `qty`/`gmv`/`amount`。

### 11.3 待治理问题（后置，不阻塞空表）

统计周期与「本期」起止；单位（件/笔/金额）与是否含退款/取消/未付款；粒度（基础行是店铺总量还是切片，为何账号行求和≠基础行值，含基础行大于账号合计的情况）；是否与商品维度相关（文件无商品列）；是否可用于任何产品动作。

确认前任何下游用途只能读 ODS 原值并显式标注「口径未确认」。

---

## 12. 与现有元数据和商品品牌的关联方式

### 12.1 与现有元数据表

| 关联 | 方式 |
|---|---|
| 文件档案 | 1 条 `meta_source_file`：`file_name='品牌渠道店铺账号等信息表.xlsx'`、`file_sha256=a9a10fbd…73ca`、`file_size_bytes=708939`、`archive_sha256=NULL`、**`export_at=NULL`** |
| 批次 | 1 条 `meta_ingestion_batch`；`source_kind='channel_shop_account'`（003 后由控制面白名单校验，数据库无 CHECK）；`mapping_version = channel_shop_account_mapping_v1`（S-9 已确认） |
| 批次×文件 | 1 条 `meta_ingestion_source_file`，复合主键 |
| 异常 | `meta_ingestion_error`：`source_sheet_name='Sheet'`、`source_field_name` 用原始中文列名、`source_row_no` 用 1-based Excel 行号 |
| 新表血缘 | 5 张新表全部带 `source_file_id`＋`ingestion_id`＋复合外键；3 张主体/关系表额外带 `source_row_no` |
| 幂等 | 同文件＋同映射版本＋同导入程序版本 → 同 `ingestion_id`；重放不产生重复 ODS 行、主体或关系 |

### 12.2 与商品品牌/商品主体

| 关联 | 可行性 |
|---|---|
| `dim_shop.brand_id` → `dim_brand.brand_id` | 物理外键，本批可建 |
| `dim_channel_account.brand_id` → `dim_brand.brand_id` | 物理外键，本批可建 |
| `dim_brand.product360_brand_code` → `dim_product.brand_code` | **只能逻辑关联**：非唯一键，无法建物理外键；当前 NULL |
| `dim_brand.product360_brand_id` → `dim_product.brand_id` | 同上，当前 NULL |
| 店铺/账号 → 商品 | **本批无来源关联**：48 列无商品编码/款号/SKU/条码 |
| 商品360 真实品牌值 | 本阶段未读取商品360真实数据（商品表仍空），无法核实「森马」对应的真实 `brand_id`/`brand_code`；映射需用户提供品牌字典或待商品数据导入后确认 |

### 12.3 与方案 v2.1 逻辑模型的差异

方案 §6.3 的 `dim_channel_account` 逻辑字段含 `account_type`、`shop_id`、`typical_scenario`、`status`。按真实来源与用户复核调整为：

- `shop_id` **移出账号表**，由 `rel_shop_account` 表达（真实数据多对多）。
- `account_type`、`typical_scenario`、`status` **不建字段**：无来源，不编造，不从昵称推断。
- `platform_account_id` 命名 `platform_account_uid`，与原始列 `账号uid` 对齐。
- 新增 `dim_brand`、`dim_shop`、`rel_shop_account`：真实来源是「品牌—店铺—账号」三层，方案逻辑模型未展开店铺层。
- **`dim_shop` 按用户意见收敛为身份＋渠道分类＋组织归属＋状态**，不承载方案未要求的宽属性；地址/地理/面积/商业项目/装修优化/关店原因/日期/成交指标仅 ODS，后续按真实消费者以新版本提升或建店铺属性快照。
- 方案 §6.1 `dim_product` 的 `sku_id` 命名与已确认商品设计的 `product_id`/`sku_id` 分层不同；本批不改商品表，只沿用已确认结构做品牌对齐。

---

## 13. 字段核对清单与待治理登记

### 13.1 本轮结构确认：已全部完成

S-1～S-9 已由用户于 2026-12-02 逐条正式确认，原话与边界见「修订记录与用户确认 → S-1～S-9 正式确认」。落地结果：

| 项 | 确认结果 | 文档落点 |
|---|---|---|
| S-1 | `dim_shop` 27 字段（20 来源＋7 技术），其他表范围不变 | §0、§5.3 |
| S-2 | `ka名称` 进标准层、可空；`Na` 清洗规则后置 | §5.3 `ka_name`、§13.2 G-3 |
| S-3 | `新老店`/`可比店`/`客流有效门店` 仅 ODS | §6 #27—#29 |
| S-4 | `dim_shop.open_date DATE NOT NULL`，严格 yyyyMMdd＋日历日校验，ODS 保留原文 | §5.3、§10.1 |
| S-5 | `店铺渠道动作` 仅 ODS（含「新店」也不提升） | §6 #41 |
| S-6 | 状态字段只取 `门店状态`＋`业务状态`，不由日期或名称推导 | §5.3 |
| S-7 | `brand_canonical_key=brand:森马`；`brand_id=brand_+SHA256(键)`；不二次拼 `brand|`；映射补齐不改键与 ID | §3.2、§5.2、§9.3 |
| S-8 | 20 标准层店铺列＋渠道品牌 → fatal；24 仅 ODS 店铺级列 → warning；成交指标不参与一致性判断 | §2、§10.4 |
| S-9 | `mapping_version = channel_shop_account_mapping_v1` | §12.1 |

**无剩余阻塞项。** 空表结构已按此建成并只读核验通过（§14）。

### 13.2 待治理登记（后置，不阻塞空表建设）

按用户复核意见，以下记录为待治理，**不需要现在逐条拍板**；它们影响后续清洗与业务解释，不妨碍先确定主体、键和关系表结构。v1 的候选规则保留在此作为清洗阶段输入。

| 组 | 待治理事项 | 涉及列/证据 | 候选默认（清洗阶段再确认） |
|---|---|---|---|
| **G-1 文件来源** | 是否经程序重写；来源权威等级标记；能否补交业务系统原件 | `creator=openpyxl`、无 `sharedStrings.xml`、文件名无导出时间 | `export_at=NULL`；权威等级标「待确认」；不用文件时间伪造快照 |
| **G-2 日期语义** | 2099 占位含义（仍在营 vs 未采集）；2021-01-01 是否左截断地板值；未来关店日是计划还是实际；末次零售 18 个真实值能否作活跃证据 | 关店 2,455 占位＋30 未来；末次零售 2,482 占位；首次零售 1,045 地板值 | 占位 → NULL；地板值/未来值保存＋warning；均不得当真实业务日期 |
| **G-3 字段级清洗口径** | `Na`、`空`、`0`、`1`、`*`、`其他`、`未评级`、`EC`、`非KA零售商` 逐列语义 | §10.2 全清单 | 按列分别处理，禁止全局统一替换；`其他` 类按分类值保留 |
| **G-4 营业面积** | 单位是否平方米；`0`（218 全线上）与 `1`（13 含 11 实体店）是占位还是真实 | 2,437 整数＋27 小数 | `0` 候选「不适用」→ NULL；`1` 候选疑似占位→ NULL；两者均待确认 |
| **G-5 字典与分级** | 字典确认前 warning／fatal 分级；未知枚举值策略；17 平台值/26 渠道类型/23 渠道等级等值域是否需字典注册 | 全部字典列 | 确认前保留原值＋warning，确认后升级阻断；本批不加 CHECK 枚举 |
| **G-6 异常登记粒度** | 逐行登记还是汇总登记＋样本行号 | 待治理码全启用约 7,000 条，三个日期码占 5,982 | 候选汇总＋样本，避免异常表被占位噪声淹没 |
| **G-7 品牌与主体治理** | 子品牌是否拆行（Kids/studio 形象、148 法人）；跨源同品牌异名映射；零售商同码多名（3 行）；`EC` 常量编码；运营模式与渠道模式是否同义重复 | 几代形象、公司主体、零售商编码、运营模式/渠道模式 2,503/2,503 相同 | 本批品牌 1 行不拆；名称原样保留不全局归并；重复列保留两字段不合并 |
| **G-8 源头数据纠错** | 驿氪 2 行（179/2347）平台与编码形态/地理错配；优化类型与日期交叉缺失 14 行；新老店=关店 但关店时间占位且已开业（行 2346）；几代形象 `6`（行 337）；城市级别=电商 落在 3 家仓库；城市 `直辖县级` 跨 4 省；海外省份填国家级值 31 行；重装状态 NULL 含 166 家实体店；多值逗号串是否拆子表 | 见 §1.4 N11、N16—N19、N23 | 全部保留 ODS 原值＋warning，不静默修正、不互相回填；是否需源头补数由业务定 |
| **G-9 成交指标口径** | 统计周期、单位、包含/排除项、粒度、是否可用于产品动作 | §11.3 | 仅 ODS；口径确认前不参与任何汇总/评分/预警 |
| **G-10 标准层提升** | 25 个仅 ODS 列何时、按哪个消费者提升为标准字段或店铺属性快照 | §6 分组表 | 出现真实产品消费者时以新映射版本增加，不回写历史 ODS、不反向修改历史渠道数据 |

---

## 14. 002 阶段空表验收结果（历史，已执行）

### 14.1 实施记录

| 项 | 内容 |
|---|---|
| 迁移脚本 | `foundation/sql/002_channel_brand_shop_account_schema.sql` |
| 核验脚本 | `foundation/tests/verify_channel_brand_shop_account_schema.py`（只读，复用商品侧期望结构） |
| 核验报告 | `docs/data-source-assessment/channel-brand-shop-account-schema-verification.md` |
| 数据库 | `data/aow.duckdb`（DuckDB Python 1.4.4） |
| 执行日期 | 2026-12-02 |
| 执行前状态 | 13 张表，全部 `COUNT(*) = 0`（前置守卫已断言） |
| 执行前备份 | `tmp/channel_probe/aow_before_002.duckdb`（忽略目录，536,576 字节） |
| 事务 | 单事务：13 DROP＋13 重建＋5 新建，耗时 0.016s |
| 执行后状态 | **18 张表，55 个外键，全部 `COUNT(*) = 0`** |

### 14.2 TDD 证据（真实 RED → GREEN）

| 阶段 | 对象 | 结果 |
|---|---|---|
| RED（迁移前） | 真实库 | **FAIL**，exit=1，27 项错误：5 张表缺失、表数 13≠18、两处 `source_kind` CHECK 未扩展 |
| 干跑 | 副本库 001 → 002 | **PASS**，18 表／55 外键／全 0 行 |
| GREEN（迁移后） | 真实库 | **PASS**，exit=0，18 表全部 0 行 |

RED 日志：`tmp/channel_probe/red_channel.log`（忽略目录，不入库）。

### 14.3 定义保真核验

- 002 中 13 张既有表的 CREATE 定义与 001 **空白归一后逐字比对**，差异**恰好只有两行**：两处 `source_kind` CHECK 增加 `'channel_shop_account'`。
- 商品侧 11 张未涉及表字段顺序/类型/可空性/默认值**零漂移**；`dim_product.brand_code` 仍 VARCHAR NOT NULL；`product_attr_snapshot.valid_month` 仍 DATE 可空。
- 002 去注释后不含任何 `INSERT`/`COPY`/`UPDATE`/`DELETE`/`CTAS`/`ATTACH`/`EXPORT`。

### 14.4 专项核对（只读）

| 核对项 | 结果 |
|---|---|
| main 表数量 | 18（13 商品侧＋5 渠道） |
| `ods_channel_shop_account_raw` | 53 字段；48 个业务字段全 VARCHAR 可空、名与顺序对应原始列 1—48；`source_sheet_name` CHECK `Sheet` |
| `dim_brand` | 11 字段；`brand_canonical_key` UNIQUE；`brand_code`/`product360_brand_id`/`product360_brand_code` 可空；`brand_mapping_status` CHECK 三值 |
| `dim_shop` | 27 字段；`shop_code` UNIQUE NOT NULL；`open_date` DATE NOT NULL；**DATE 字段只有 `open_date`**；被排除字段命中数 0 |
| `dim_channel_account` | 10 字段；`UNIQUE(platform, platform_account_uid)`；`account_nickname` 无 UNIQUE；不含 `shop_id`/`account_type`/`typical_scenario`/`status` |
| `rel_shop_account` | 7 字段；复合主键 `(shop_id, account_id)`；不含关系类型/生效失效时间/平台冗余列/成交指标 |
| 两处 `source_kind` 值域（002 阶段） | 当时均已含 `channel_shop_account`；**003 后两处 CHECK 已移除**，见 §16 |
| 全部 18 张表 `COUNT(*)` | 0 |

### 14.5 已解决：v1 商品核验脚本改造为商品域回归核验

002 之后 `verify_product_info_schema.py` 曾因「全库只能 13 表」与旧 `source_kind` CHECK 预期而报 FAIL（无商品字段漂移）。该遗留已在 003 批次解决：

- 脚本改为**商品域回归核验**：只断言 13 张商品域表存在且结构零漂移，**不再限制全库表数量**，允许画像／经营／模型等数据域新增表。
- 不再要求 `source_kind` 只含商品来源；改为断言两处**无硬编码枚举 CHECK**且为 `VARCHAR NOT NULL`。
- 新增控制面白名单核验（须含 `product360`、`product_wide_lookup`）。
- 商品域字段、字段顺序、类型、可空性、默认值、主外键、UNIQUE 与其他 CHECK 的严格检查**全部保留，未删除或放宽任何断言**。
- 报告输出改为 `product-info-schema-regression.md`；13 表时期的 `product-info-schema-verification.md` 作为历史证据保留未篡改。

## 15. 后续数据验收与实施边界（后置）

### 15.1 数据验收（导入任务再做，本阶段未做）

- ODS 行数 2,503，与源文件逐行抽样核对 48 列原值（含占位值、前后空白、emoji、`-`、25 个仅 ODS 列）。
- `dim_brand` 1 行、`dim_shop` 2,319 行、`dim_channel_account` 176 行、`rel_shop_account` 182 行。
- `brand_canonical_key='brand:森马'`、`brand_mapping_status='unmapped'`、三个编码/映射字段 NULL。
- 无效 UID 2 行只在 ODS 与异常表，不在账号表/关系表。
- `open_date` 2,319 行全部按 yyyyMMdd 解析成功且为真实日历日。
- 同批次重放不产生重复事实；`shop_id`/`account_id`/`brand_id` 哈希可独立重算复现。
- 20 个标准层店铺列＋渠道品牌跨行一致性校验通过；关系无重复对。
- 后续映射补齐时验证：`brand_id` 与规范键不变、历史渠道 ODS 与标准行未被回写。

### 15.2 仍然有效的边界

- 未导入任何真实数据；18 张表全部 0 行。
- 未修改 `foundation/sql/001_product_info_schema.sql`，未改动商品表字段。
- 未开发清洗/导入程序，未建人群画像、经营事实、匹配评分表。
- 未修改前端 Demo 与历史 Archive。
- 真实数据、XLSX、CSV、ZIP、`*.duckdb`、`*.duckdb.wal` 仍被 `.gitignore` 忽略；**未提交、未推送 Git**。
- 待治理 10 组（§13.2）继续后置，不阻塞已完成的空表建设。

## 16. 003 变更：source_kind 改由控制面白名单管理（当前状态）

### 16.1 变更内容

| 项 | 002 后（历史） | 003 后（当前） |
|---|---|---|
| `meta_ingestion_batch.source_kind` | `VARCHAR NOT NULL CHECK IN ('product360','channel_shop_account')` | **`VARCHAR NOT NULL`，无 CHECK** |
| `meta_ingestion_source_file.source_kind` | `VARCHAR NOT NULL CHECK IN ('product360','product_wide_lookup','channel_shop_account')` | **`VARCHAR NOT NULL`，无 CHECK** |
| 来源值域权威 | 数据库硬编码 CHECK | **`control/source_registry.yaml`（`registry_version: v1.0.0`，全仓唯一）** |
| CHECK 总数 | 14 | **12** |
| 表数／外键／字段／记录数 | 18／55／362／全 0 | **18／55／362／全 0（零漂移）** |

### 16.2 为什么这样做

把来源枚举写进数据库 CHECK，会导致每新增一个数据源就必须重建被引用的元数据表及其整条依赖链（DuckDB 1.4.4 无法 ALTER CHECK）。改为版本化控制面白名单后：

- **新增来源**只改 `control/source_registry.yaml` ＋ 对应新表迁移。
- **新增普通业务表**（画像、经营、匹配、模型）不触发任何既有表重建。
- 元数据表结构稳定，不再随来源枚举变化而变动。

### 16.3 责任转移与边界

- 数据库层不再拦截未知来源，因此**未知 `source_kind` 必须由未来的数据接入程序按白名单阻断**；本批只建立配置与只读核验，未开发入库程序。
- 白名单登记不属于真实业务数据导入；配置不虚构 Owner、权威等级或业务定义。
- 003 同样是**一次性历史迁移**，前置守卫要求恰好 18 张预期表、全部 0 行、两处 CHECK 为预期值、尚未迁移、路径为仓库内 `data/aow.duckdb`、与基线零漂移；重跑已实测被拒绝。**已有业务数据的环境不得运行。**

### 16.4 双核验结果（真实库，003 后）

| 核验 | 命令 | 结果 |
|---|---|---|
| 商品域回归 | `python3 foundation/tests/verify_product_info_schema.py` | **PASS**（exit=0） |
| 全库 18 表权威 | `python3 foundation/tests/verify_channel_brand_shop_account_schema.py` | **PASS**（exit=0） |

迁移前两个脚本均取得预期 RED，失败原因恰好且仅有两处 `source_kind` CHECK 未移除；副本库干跑与真实库执行后均双 PASS。保真比较：362 字段零漂移、主键／外键／UNIQUE／其他 CHECK 零漂移，约束差异为移除 2、新增 0。详见[收尾说明](./channel-brand-shop-account-schema-closeout.md)。

---

字段设计已确认；002／003 已执行，18 张空表建成，商品域回归与全库双核验 PASS；未导入真实数据、未修改 001。
