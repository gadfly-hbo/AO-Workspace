# 商品信息底表字段级设计（字段设计已确认）

- 设计日期：2026-12-02
- 状态：**字段设计已确认**。已按确认清单创建 13 张空表并完成只读 Schema 核验。
- 依据：`product-source-exploration.md`、《Audience Operation Workspace 数据底层建设方案》v2.1、根 `.gitignore`。
- 当前阶段边界：**只创建空表结构**。已执行 DDL 创建 `data/aow.duckdb` 的 13 张空表；未写入 ODS/标准表/元数据记录，未开发正式导入程序，未运行真实数据导入，未提交/推送 Git。
- 确认后阶段边界：字段清单经主 Agent 和用户确认后，只创建经确认的空表结构并做 Schema 核验；所有业务表 `COUNT(*) = 0`。30/150/986、977/9、重放、回滚等数据验收留到后续导入任务。

## 0. 表清单总览

本次计划创建 **13 张表**：4 张元数据/异常表、4 张商品360 ODS 表、5 张标准表。不创建销退宽表 ODS，不创建销售经营事实、匹配、推荐、决策、模型实验、MCP 或最终 Skill 相关表。

| # | 表名 | 中文名称 | 层级 | 每行业务粒度 | 预计记录数（后续导入参考） |
|---:|---|---|---|---|---:|
| 1 | `meta_ingestion_batch` | 导入批次 | 元数据 | 一次确定性导入批次 | 每批 1 行 |
| 2 | `meta_source_file` | 来源文件档案 | 元数据 | 一个原始文件 SHA256 | 31 个不同文件（30 商品360＋1 商品宽表只读 lookup） |
| 3 | `meta_ingestion_source_file` | 批次来源文件关联 | 元数据 | 一个导入批次×一个来源文件 | 每批×参与文件数；参考批 31 |
| 4 | `meta_ingestion_error` | 导入异常 | 元数据/异常 | 一个批次×文件×位置×错误码 | 成功批 0；失败批按异常数 |
| 5 | `ods_product360_info_kv` | 商品360商品信息原始键值 | ODS | 一个批次×一个文件×一个原始字段 | 30×13＝390 |
| 6 | `ods_product360_skc_identity` | 商品360款色身份原始单元格 | ODS | 一个批次×一个文件×销售分析第1行一个款色列 | 150 |
| 7 | `ods_product360_sku_detail` | 商品360 SKU详情原始身份行 | ODS | 一个批次×一个文件×SKU详情一行 | 986 |
| 8 | `ods_product360_attr_kv` | 商品360属性分析原始键值 | ODS | 一个批次×一个文件×属性分析一行 | 30×111＝3,330 |
| 9 | `dim_product` | 商品款身份 | 标准 | 一个完整商品款 | 30 |
| 10 | `dim_product_skc` | 商品款色身份 | 标准 | 一个款色 | 150 |
| 11 | `dim_product_sku` | 商品 SKU 身份 | 标准 | 一个 SKU | 986 |
| 12 | `product_attr_snapshot` | 商品客观属性快照头 | 标准 | 一个款×一次属性快照 | 30 |
| 13 | `product_attr_value` | 商品客观属性长表 | 标准 | 一个快照×一个非空客观属性键 | 约 1,357（61 个长表客观键×30 款非空合计） |

> 预计记录数仅用于字段设计核对，不是本次空表验收指标。本次空表验收所有表均为 0。

## 1. 全局规则

### 1.1 类型与编码

- 所有业务编码、外部 ID、条码、颜色/尺码编码一律 `VARCHAR`，禁止数值化、浮点还原科学计数法、去前导零或自动截断。
- 原始值在 ODS 中按源单元格文本保存；空单元格保存 `NULL`，不保存空字符串占位。
- 时间字段使用 `TIMESTAMP`（源导出本地时间，文档注明 Asia/Shanghai）；月份字段使用 `DATE`，仅在有真实依据时填写。
- 哈希使用 SHA-256 小写十六进制；内部 ID 为确定性前缀＋哈希，不依赖文件导入顺序。

### 1.2 确定性 ID 生成规则

| ID | 生成规则 |
|---|---|
| `ingestion_id` | `ing_` ＋ SHA256(`ingestion|`＋`manifest_hash`＋`|`＋`mapping_version`＋`|`＋`importer_version`) |
| `source_file_id` | `src_` ＋ SHA256(`file_sha256`) |
| `product_id` | `prod_` ＋ SHA256(`product|`＋完整`style_code`) |
| `skc_id` | `skc_` ＋ SHA256(`skc|`＋完整`skc_code`) |
| `sku_id` | `sku_` ＋ SHA256(`sku|`＋完整`sku_code`) |
| `snapshot_id` | `snap_` ＋ SHA256(`snapshot|`＋`product_id`＋`|`＋`source_file_sha256`＋`|`＋`attr_payload_hash`＋`|`＋`mapping_version`) |
| `error_id` | `err_` ＋ SHA256(`ingestion_id|source_file_id|source_sheet_name|source_row_no|source_field_name|error_code`) |

`manifest_hash` 为参与批次文件 SHA256 排序后拼接的 SHA256，排序键为文件哈希而非文件名或目录遍历顺序。

`source_file_id` 只由文件哈希生成，**不拼接批次号、随机数或导入顺序**。文件档案 `meta_source_file` 与批次解耦；同一文件参与不同批次时，复用同一 `source_file_id`，并在 `meta_ingestion_source_file` 中新增 `(ingestion_id, source_file_id)` 关联行。该关联表使用复合主键，不另生成随机 ID。

### 1.3 快照与有效月份

- `snapshot_at`：商品360文件名中的导出时间，例如 `商品360-2026-12-01-14-52-57-...xlsx` 解析为 `2026-12-01 14:52:57`。它表示**文件导出快照时间**。
- `valid_month`：属性业务生效月份。当前两个数据源均无真实依据，**必须为 NULL**。不得用导出时间、文件名月份或 `2026Q4` 产品年季填充。
- `product_season`：来自商品360`产品年季`，本批为 `2026Q4`，是商品季节属性，不是快照生效月份。
- `attr_payload_hash`：对确认映射后的非空客观属性键值按标准键排序、UTF-8 规范化 JSON 后计算 SHA256；原始文本值参与哈希，不做静默语义合并。

### 1.4 来源优先级与失败规则

- 商品360是商品身份和客观属性的主来源。
- 商品宽表（万能工具）只作为颜色编码/名称、尺码编码、SKU 条码的**只读精确匹配 lookup**；不建立销退 ODS，不读取销售指标进入标准表。
- 完整款号以`属性分析.商品款号`为准，并与`商品信息.商品编码`交叉校验；冲突则批次失败。
- 基础款号原样保存`属性分析.版单号/楦号`，不自动截断、不归并后缀版本。
- 款色编码从`销售分析`第1行 C 列起单元格的换行后完整编码提取；ODS 保存原始单元格全文。
- SKU 与尺码名称来自`尺码段分析`下半段`SKU详情`；上半段尺码汇总不混入 SKU 数据集。
- 颜色/尺码/条码 lookup 必须原始值精确匹配；同一键出现多个不同目标值时批次失败，不取首行。
- 9 个未匹配销退源的 SKU 正常保留，`size_code`、`sku_barcode` 为 NULL，不模糊补配。
- 未知工作表结构、未知关键表头、未知属性映射、敏感字段进入客观属性、关键编码为空或重复，均使受影响批次明确失败并回滚。

## 2. 元数据／异常表字段清单

### 2.1 `meta_ingestion_batch`

- 中文名称：导入批次
- 粒度：一次确定性导入批次
- 主键：`ingestion_id`
- 外键：无
- 历史快照：保留批次历史；同一 manifest＋版本重复执行应识别为同一批次，不产生重复事实
- 预计记录数：每批 1 行；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | 见 1.2 确定性规则 |
| `source_kind` | 来源类型 | VARCHAR | 否 | CHECK(`product360`) | 系统生成／技术字段 | 无 | 无 | 本任务固定商品360导入批次 |
| `mapping_version` | 映射配置版本 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 配置文件 | 无 | 来自确认后的映射配置版本号 |
| `importer_version` | 导入程序版本 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 代码版本 | 无 | 来自导入模块版本标识 |
| `manifest_hash` | 输入清单哈希 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 输入文件集合 | 无 | 文件 SHA256 排序后拼接再哈希 |
| `status` | 批次状态 | VARCHAR | 否 | CHECK(`pending`,`running`,`success`,`failed`,`rolled_back`) | 系统生成／技术字段 | 无 | 无 | 运行状态机写入 |
| `started_at` | 开始时间 | TIMESTAMP | 是 | 无 | 系统生成／技术字段 | 无 | 无 | 运行开始时间 |
| `finished_at` | 结束时间 | TIMESTAMP | 是 | 无 | 系统生成／技术字段 | 无 | 无 | 运行结束时间 |
| `error_code` | 失败错误码 | VARCHAR | 是 | 无 | 系统生成／技术字段 | 无 | 无 | 失败时写入稳定错误码 |
| `error_message` | 失败摘要 | VARCHAR | 是 | 无 | 系统生成／技术字段 | 无 | 无 | 失败时写入摘要，不写大段业务数据 |
| `created_at` | 创建时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 首次登记时间 |
| `updated_at` | 更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 状态变更时间 |

### 2.2 `meta_source_file`

- 中文名称：来源文件档案
- 粒度：一个原始文件 SHA256 一行
- 主键：`source_file_id`
- 外键：无
- 历史快照：保留文件级档案；同哈希文件只登记一次，可参与多个导入批次
- 预计记录数：31 个不同文件（30 商品360＋1 商品宽表 lookup）；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | `src_`＋SHA256(file_sha256)；不含批次号 |
| `file_name` | 原始文件名 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 原始文件 | 无 | 原样保存文件名 |
| `file_sha256` | 文件SHA256 | VARCHAR | 否 | UNIQUE, NOT NULL | 系统生成／技术字段 | 原始文件 | 无 | 对原始文件字节计算 |
| `file_size_bytes` | 文件字节数 | BIGINT | 否 | NOT NULL | 系统生成／技术字段 | 原始文件 | 无 | 文件系统大小 |
| `archive_sha256` | 所属ZIP哈希 | VARCHAR | 是 | 无 | 系统生成／技术字段 | 原始 ZIP | 无 | 若来自 ZIP，登记原 ZIP 哈希 |
| `export_at` | 文件导出时间 | TIMESTAMP | 是 | 无 | 商品360／商品宽表（万能工具） | 文件名 | 无 | 仅解析文件名时间；不作为业务生效时间 |
| `created_at` | 登记时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 首次登记时间 |

### 2.3 `meta_ingestion_source_file`

- 中文名称：批次来源文件关联
- 粒度：一个导入批次×一个来源文件
- 主键：`(ingestion_id, source_file_id)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`
- 历史快照：保留批次文件关联；同一文件参与不同批次时新增关联行，不修改文件档案
- 预计记录数：每批×参与文件数；参考批 31；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 原始文件 | 无 | 关联文件档案；同文件跨批次复用 |
| `source_kind` | 批次内文件用途 | VARCHAR | 否 | CHECK(`product360`,`product_wide_lookup`) | 系统生成／技术字段 | 无 | 无 | 商品360主来源或商品宽表只读 lookup |
| `parse_status` | 批次内解析状态 | VARCHAR | 否 | CHECK(`pending`,`success`,`failed`) | 系统生成／技术字段 | 无 | 无 | 该批次对该文件的结构校验结果 |
| `error_message` | 批次内文件级错误 | VARCHAR | 是 | 无 | 系统生成／技术字段 | 无 | 无 | 该批次该文件失败摘要 |
| `created_at` | 关联登记时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 批次文件关联创建时间 |

### 2.4 `meta_ingestion_error`

- 中文名称：导入异常
- 粒度：一个批次×文件×位置×错误码
- 主键：`error_id`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`（`source_file_id` 为空的批次级异常除外）
- 历史快照：保留异常历史；致命错误导致业务事务回滚，异常登记可按运行审计策略独立保留
- 预计记录数：成功批 0；失败批按异常数；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `error_id` | 异常ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | 见 1.2 |
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 是 | FK(复合) | 系统生成／技术字段 | 无 | 无 | 文件级异常可空；非空时与 ingestion_id 共同关联批次文件 |
| `source_sheet_name` | 来源工作表 | VARCHAR | 是 | 无 | 商品360 | 工作表名 | 无 | 原样保存 |
| `source_row_no` | 原始行号 | INTEGER | 是 | 无 | 系统生成／技术字段 | Excel 行号 | 无 | 1-based 原始行号 |
| `source_field_name` | 原始字段名 | VARCHAR | 是 | 无 | 商品360／商品宽表（万能工具） | 表头/属性名 | 无 | 原样保存 |
| `error_code` | 错误码 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 无 | 无 | 稳定错误码 |
| `error_message` | 错误说明 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 无 | 无 | 不包含大段敏感业务明细 |
| `severity` | 严重度 | VARCHAR | 否 | CHECK(`fatal`,`error`,`warning`) | 系统生成／技术字段 | 无 | 无 | fatal 阻断批次 |
| `created_at` | 记录时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 异常登记时间 |

## 3. ODS 表字段清单

ODS 只追加批次、来源文件、原始行/列、入库时间等技术字段；业务字段与来源一一对应。ODS 不做业务清洗、不映射标准键、不补空值。ODS 的 `(ingestion_id, source_file_id)` 必须关联 `meta_ingestion_source_file`，同一文件参与不同批次时按批次追加 ODS 行。

### 3.1 `ods_product360_info_kv`

- 中文名称：商品360商品信息原始键值
- 粒度：一个文件×`商品信息`第3—6行一个原始字段
- 主键：`(ingestion_id, source_file_id, source_field_name)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：按批次追加；同批次同文件同字段唯一
- 预计记录数：30×13＝390；当前空表 0
- 来源范围：只落地款级身份/客观属性相关 13 个键值字段；第2行平台标签和第8—11行经营汇总明确排除。

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联文件 |
| `source_sheet_name` | 来源工作表 | VARCHAR | 否 | CHECK(`商品信息`) | 商品360 | 商品信息 | 无 | 固定工作表名 |
| `source_field_name` | 原始字段名 | VARCHAR | 否 | PK | 商品360 | 商品信息 | 商品编码/产品季/产品线/首次售卖时间/中类/小类/岁段/性别/主题/版型/设计师/批次/款属性 | 原样保存键名 |
| `source_field_value_raw` | 原始字段值 | VARCHAR | 是 | 无 | 商品360 | 商品信息 | 对应键右侧单元格 | 原样保存文本；空为 NULL |
| `source_row_no` | 原始行号 | INTEGER | 否 | NOT NULL | 系统生成／技术字段 | 商品信息 | 无 | 1-based 行号 |
| `source_col_no` | 原始列号 | INTEGER | 否 | NOT NULL | 系统生成／技术字段 | 商品信息 | 无 | 1-based 列号 |
| `created_at` | 入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | ODS 写入时间 |

### 3.2 `ods_product360_skc_identity`

- 中文名称：商品360款色身份原始单元格
- 粒度：一个文件×`销售分析`第1行一个款色列
- 主键：`(ingestion_id, source_file_id, source_col_no)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：按批次追加
- 预计记录数：150；当前空表 0
- 来源范围：只读取第1行 C 列起款色身份单元格；第2—49行销售指标和后续生命周期块不进入本表。

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联文件 |
| `source_sheet_name` | 来源工作表 | VARCHAR | 否 | CHECK(`销售分析`) | 商品360 | 销售分析 | 无 | 固定工作表名 |
| `source_row_no` | 原始行号 | INTEGER | 否 | CHECK(=1) | 系统生成／技术字段 | 销售分析 | 无 | 固定第1行 |
| `source_col_no` | 原始列号 | INTEGER | 否 | PK, CHECK(>=3) | 系统生成／技术字段 | 销售分析 | 无 | C 列起 |
| `source_cell_value_raw` | 款色原始单元格全文 | VARCHAR | 否 | NOT NULL | 商品360 | 销售分析 | 数据域/款色编码（第1行款色列） | 原样保存“商品名称＋换行＋编码”全文；不在 ODS 拆分 |
| `created_at` | 入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | ODS 写入时间 |

### 3.3 `ods_product360_sku_detail`

- 中文名称：商品360 SKU详情原始身份行
- 粒度：一个文件×`尺码段分析`下半段`SKU详情`一行
- 主键：`(ingestion_id, source_file_id, source_row_no)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：按批次追加
- 预计记录数：986；当前空表 0
- 分区识别：必须先找到`SKU详情`标记，再读取其下一行表头；上半段尺码汇总不进入本表。只落地`SKU、尺码段`两个身份列；`图片`及其余库存/经营指标列明确排除。

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联文件 |
| `source_sheet_name` | 来源工作表 | VARCHAR | 否 | CHECK(`尺码段分析`) | 商品360 | 尺码段分析 | 无 | 固定工作表名 |
| `source_row_no` | 原始行号 | INTEGER | 否 | PK | 系统生成／技术字段 | 尺码段分析下半段 | 无 | 1-based 行号 |
| `sku_code_raw` | SKU原始编码 | VARCHAR | 否 | NOT NULL | 商品360 | 尺码段分析下半段 SKU详情 | SKU | 原样文本保存 |
| `size_band_raw` | 尺码段原始文本 | VARCHAR | 否 | NOT NULL | 商品360 | 尺码段分析下半段 SKU详情 | 尺码段 | 原样文本保存 |
| `created_at` | 入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | ODS 写入时间 |

### 3.4 `ods_product360_attr_kv`

- 中文名称：商品360属性分析原始键值
- 粒度：一个文件×`属性分析`第2—112行一行
- 主键：`(ingestion_id, source_file_id, source_row_no)`
- 外键：`ingestion_id` → `meta_ingestion_batch`；`source_file_id` → `meta_source_file`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：按批次追加
- 预计记录数：30×111＝3,330（含`开发属性`分节标记行）；当前空表 0
- 来源范围：原样保存全部属性名/属性值，包括空值和分节标记；敏感字段是否在标准层使用由映射配置决定，ODS 不提前删除证据。

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `ingestion_id` | 导入批次ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联文件 |
| `source_sheet_name` | 来源工作表 | VARCHAR | 否 | CHECK(`属性分析`) | 商品360 | 属性分析 | 无 | 固定工作表名 |
| `source_row_no` | 原始行号 | INTEGER | 否 | PK | 系统生成／技术字段 | 属性分析 | 无 | 1-based 行号 |
| `source_attr_name` | 原始属性名 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 系统属性 | 原样保存 A 列属性名 |
| `source_attr_value_raw` | 原始属性值 | VARCHAR | 是 | 无 | 商品360 | 属性分析 | 系统属性枚举值 | 原样保存 B 列值；空为 NULL |
| `created_at` | 入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | ODS 写入时间 |

## 4. 标准表字段清单

### 4.1 `dim_product`

- 中文名称：商品款身份
- 粒度：一个完整商品款一行
- 主键：`product_id`
- 外键：`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：身份表保留当前稳定身份；属性历史在快照表
- 预计记录数：30；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `product_id` | 商品款内部ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | `prod_`＋SHA256(`product|`＋完整款号) |
| `style_code` | 完整商品款号 | VARCHAR | 否 | UNIQUE, NOT NULL | 商品360 | 属性分析；商品信息交叉校验 | 商品款号；商品编码 | 原样文本；两来源冲突则失败 |
| `base_style_code` | 基础款号 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 版单号/楦号 | 原样保存；不截断、不归并后缀 |
| `brand_id` | 品牌ID | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 品牌ID | 文本保存 |
| `brand_code` | 商品品牌编码 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 商品品牌编码 | 原样文本保存，不数值化；探查报告本批 30/30 非空 |
| `brand_name` | 品牌名称 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 商品品牌名称 | 原样文本 |
| `product_name` | 商品名称 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 商品名称 | 原样文本 |
| `source_file_id` | 主来源文件ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联商品360文件 |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 不是商品创建时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 身份更新审计时间 |

### 4.2 `dim_product_skc`

- 中文名称：商品款色身份
- 粒度：一个款色一行
- 主键：`skc_id`
- 外键：`product_id` → `dim_product`；`source_file_id`、`lookup_source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`；`lookup_source_file_id` 非空时 `(ingestion_id, lookup_source_file_id)` → `meta_ingestion_source_file`
- 历史快照：身份表保留当前稳定身份
- 预计记录数：150；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `skc_id` | 款色内部ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | `skc_`＋SHA256(`skc|`＋款色编码) |
| `product_id` | 所属商品款ID | VARCHAR | 否 | FK, NOT NULL | 系统生成／技术字段 | 商品360 | 商品款号 | 由完整款号确定性生成 |
| `skc_code` | 款色编码 | VARCHAR | 否 | UNIQUE, NOT NULL | 商品360 | 销售分析第1行 | 数据域/款色编码 | 从原始单元格换行后取完整编码；不去前导零 |
| `color_code` | 颜色编码 | VARCHAR | 是 | 无 | 商品宽表（万能工具） | Sheet | 颜色编号 | 仅按 skc 原始精确匹配；多值冲突失败；无匹配 NULL |
| `color_name` | 颜色名称 | VARCHAR | 是 | 无 | 商品宽表（万能工具） | Sheet | 颜色名称 | 仅按 skc 原始精确匹配；多值冲突失败；无匹配 NULL |
| `source_file_id` | 商品360来源文件ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联主来源 |
| `lookup_source_file_id` | 商品宽表lookup文件ID | VARCHAR | 是 | FK | 系统生成／技术字段 | 万能工具 XLSX | 无 | 匹配成功时登记；未匹配 NULL |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |

### 4.3 `dim_product_sku`

- 中文名称：商品 SKU 身份
- 粒度：一个 SKU 一行
- 主键：`sku_id`
- 外键：`skc_id` → `dim_product_skc`；`source_file_id`、`lookup_source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`；`lookup_source_file_id` 非空时 `(ingestion_id, lookup_source_file_id)` → `meta_ingestion_source_file`
- 历史快照：身份表保留当前稳定身份
- 预计记录数：986；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `sku_id` | SKU内部ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | `sku_`＋SHA256(`sku|`＋SKU编码) |
| `skc_id` | 所属款色ID | VARCHAR | 否 | FK, NOT NULL | 系统生成／技术字段 | 商品360 | SKU详情＋销售分析款色 | 由 SKU 唯一归属款色确定性生成；歧义失败 |
| `sku_code` | SKU编码 | VARCHAR | 否 | UNIQUE, NOT NULL | 商品360 | 尺码段分析下半段 SKU详情 | SKU | 原样文本保存 |
| `size_code` | 尺码编码 | VARCHAR | 是 | 无 | 商品宽表（万能工具） | Sheet | 尺码编号 | 仅按 sku 原始精确匹配；9 个未匹配 NULL；不猜后缀 |
| `size_name` | 尺码名称 | VARCHAR | 否 | NOT NULL | 商品360；商品宽表（万能工具）校验 | 尺码段分析下半段 SKU详情；Sheet | 尺码段；尺码名称 | 商品360为主；匹配销退源时冲突失败 |
| `sku_barcode` | SKU条码 | VARCHAR | 是 | 无 | 商品宽表（万能工具） | Sheet | sku条形码 | 仅按 sku 原始精确匹配；9 个未匹配 NULL；不加全局 UNIQUE |
| `source_file_id` | 商品360来源文件ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联主来源 |
| `lookup_source_file_id` | 商品宽表lookup文件ID | VARCHAR | 是 | FK | 系统生成／技术字段 | 万能工具 XLSX | 无 | 匹配成功时登记；未匹配 NULL |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `created_at` | 首次入库时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |
| `updated_at` | 最近更新时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |

### 4.4 `product_attr_snapshot`

- 中文名称：商品客观属性快照头
- 粒度：一个款×一次属性快照一行
- 主键：`snapshot_id`
- 外键：`product_id` → `dim_product`；`source_file_id` → `meta_source_file`；`ingestion_id` → `meta_ingestion_batch`；`(ingestion_id, source_file_id)` → `meta_ingestion_source_file`
- 历史快照：**保留历史快照**；同一款不同文件/内容哈希/映射版本生成不同快照
- 预计记录数：30；当前空表 0

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `snapshot_id` | 属性快照ID | VARCHAR | 否 | PK | 系统生成／技术字段 | 无 | 无 | 见 1.2 |
| `product_id` | 商品款ID | VARCHAR | 否 | FK, NOT NULL | 系统生成／技术字段 | 商品360 | 商品款号 | 确定性关联 |
| `snapshot_at` | 属性导出快照时间 | TIMESTAMP | 否 | NOT NULL | 商品360 | 文件名 | 无 | 解析文件名导出时间；不是 valid_month |
| `valid_month` | 属性生效月份 | DATE | 是 | 无真实依据时必须 NULL | 无真实来源 | 无 | 无 | 当前禁止填充；不得用导出时间或产品年季伪造 |
| `product_season` | 产品年季 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析；商品信息交叉校验 | 产品年季；产品季 | 原样文本；本批 2026Q4；冲突失败 |
| `attr_payload_hash` | 属性内容哈希 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 映射后客观属性集合 | 无 | 标准键排序 JSON 的 SHA256 |
| `mapping_version` | 属性映射版本 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 配置文件 | 无 | 确认后的映射版本 |
| `source_file_id` | 来源文件ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 商品360 XLSX | 无 | 关联文件 |
| `source_file_name` | 来源文件名 | VARCHAR | 否 | NOT NULL | 商品360 | 原始文件 | 无 | 原样保存，便于追溯 |
| `source_file_sha256` | 来源文件哈希 | VARCHAR | 否 | NOT NULL | 系统生成／技术字段 | 原始文件 | 无 | 文件字节 SHA256 |
| `ingestion_id` | 入库批次ID | VARCHAR | 否 | FK | 系统生成／技术字段 | 无 | 无 | 关联批次 |
| `created_at` | 快照登记时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |

唯一性建议：`UNIQUE(product_id, source_file_id, attr_payload_hash, mapping_version)`。

### 4.5 `product_attr_value`

- 中文名称：商品客观属性长表
- 粒度：一个快照×一个非空客观属性键一行
- 主键：`(snapshot_id, attr_key)`
- 外键：`snapshot_id` → `product_attr_snapshot`
- 历史快照：随快照保留历史；不覆盖旧快照
- 预计记录数：约 1,357；当前空表 0
- 空值策略：ODS 保留空属性；标准长表只保存非空客观属性，不补默认值、不写“未知”。
- 敏感策略：`卖点`、评论、门店、销售结果、平台派生人群/结果标签、人工企划字段不得进入本表。

| 字段名 | 中文含义 | 数据类型 | 是否可空 | 键／约束 | 数据来源 | 来源 Sheet／文件 | 原始字段名 | 清洗或生成规则 |
|---|---|---|---|---|---|---|---|---|
| `snapshot_id` | 属性快照ID | VARCHAR | 否 | PK, FK | 系统生成／技术字段 | 无 | 无 | 关联快照头 |
| `attr_key` | 标准属性键 | VARCHAR | 否 | PK | 系统生成／技术字段 | 映射配置 | 无 | 只允许确认配置中的客观属性键；未知键失败 |
| `attr_value_text` | 标准属性值文本 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 系统属性枚举值 | 按配置做确定性类型/枚举映射；面料编码与自由文本不静默合并 |
| `value_type` | 值类型/语义形式 | VARCHAR | 否 | CHECK(`text`,`number`,`date`,`boolean`,`code`,`enum`,`free_text`,`mixed`) | 系统生成／技术字段 | 映射配置 | 无 | 面料等混合来源标 `mixed`；布尔按配置映射是/否 |
| `source_attr_name` | 原始属性名 | VARCHAR | 否 | NOT NULL | 商品360 | 属性分析 | 系统属性 | 原样保存，保留映射证据 |
| `source_row_no` | 原始行号 | INTEGER | 否 | NOT NULL | 系统生成／技术字段 | 属性分析 | 无 | 1-based 行号 |
| `created_at` | 写入时间 | TIMESTAMP | 否 | DEFAULT current_timestamp | 系统生成／技术字段 | 无 | 无 | 审计时间 |

## 5. 特殊字段来源核对

| 核对项 | 来源与规则 |
|---|---|
| 完整商品款号 | 商品360`属性分析.商品款号`为主，`商品信息.商品编码`交叉校验；原样保存，冲突失败 |
| 基础款号 | 商品360`属性分析.版单号/楦号`；原样保存，不自动截断或归并后缀 |
| 商品品牌编码 | 商品360`属性分析.商品品牌编码` → `dim_product.brand_code`；原样文本保存，不数值化；本批 30/30 非空，NOT NULL |
| 文件档案与批次关联 | `meta_source_file` 只按文件 SHA256 建档；`meta_ingestion_source_file` 表达批次×文件；同一文件可参与多个批次 |
| 款色编码 | 商品360`销售分析`第1行 C 列起单元格换行后完整编码；ODS 保存原始全文 |
| 颜色编码 | 商品宽表（万能工具）`Sheet.颜色编号`，按 skc 原始精确匹配；多值冲突失败 |
| 颜色名称 | 商品宽表（万能工具）`Sheet.颜色名称`，按 skc 原始精确匹配；多值冲突失败 |
| SKU | 商品360`尺码段分析`下半段`SKU详情.SKU`；上半段不混入 |
| 尺码编码 | 商品宽表（万能工具）`Sheet.尺码编号`，按 sku 原始精确匹配；9 个未匹配 NULL |
| 尺码名称 | 商品360`尺码段分析`下半段`SKU详情.尺码段`为主；商品宽表`尺码名称`仅校验 |
| 条码 | 商品宽表（万能工具）`Sheet.sku条形码`，按 sku 原始精确匹配；9 个未匹配 NULL |
| 产品年季 | 商品360`属性分析.产品年季`，`商品信息.产品季`交叉校验；写入快照头，不写 valid_month |
| 属性导出时间 | 商品360文件名时间 → `snapshot_at` |
| `snapshot_at` vs `valid_month` | 前者是文件导出快照时间；后者是业务生效月份，当前无来源必须 NULL |
| 属性键 | 映射配置中的标准客观属性键；原始键保留在 `source_attr_name` |
| 属性值 | 商品360`属性分析.系统属性枚举值`；按配置确定性映射，空值不补 |
| 明确排除 | `卖点`；评论分析全部；门店分析全部；销售分析指标；商品信息第2行标签和第8—11行经营汇总；尺码段库存/经营指标；销退`终端成交量本期值`；人工企划/组织/外部链接/占位派生字段见第6节 |

## 6. 商品360 110 个属性处置清单

`开发属性`为分节标记，不计入 110 个候选属性。以下处置覆盖全部 110 个属性；未列入允许映射的键不得进入 `product_attr_value`。

### 6.1 进入款级身份（6，均落 `dim_product`）

```text
商品款号、版单号/楦号、商品名称、品牌ID、商品品牌编码、商品品牌名称
```

其中`商品品牌编码`落点为`dim_product.brand_code`；探查报告本批 30/30 非空，因此 NOT NULL。

### 6.2 客观属性候选（62）

其中`产品年季`进入快照头；其余 61 个在非空时进入属性长表。面料标 `mixed`，编码与自由文本不静默合并。

```text
IP、下单尺码段、主尺码段、产品分组、产品分组编码、产品季节、产品季节编码、
产品年、产品年季、产品线、产品线编码、产品组、产品组编码、
产品链编码（商品大类）、产品链（商品大类）、价格档、单位、厚度、吊牌价、
商品中类、商品中类编码、商品季节码、商品小类、商品小类编码、填充物、
实际上市日期、尺码组范围、平面、年龄段、年龄段代码、廓形、性别、性别编码、
批次、批次号、是否IP、是否延续款(原字段名：是否翻单)、是否是全域款、
是否轻供应链、款属性、款属性名称(sap)、款属性编码(sap)、洗水、温度带、
版型、物料状态、组别、细分品牌、细节、脚口、袖型、计划上市日期、订货属性、
轻供类型、轻供类型{1-代销轻供；2-寄售轻供；0和空，都是普通商品}、
采购模式(大货）、采购模式编码(大货）、采购组、采购组编码、面料、面种、领型
```

### 6.3 外部标识／仅原始区保留（6）

```text
国际码、天猫ID、天猫链接、唯品链接、唯品货品类型、物料编码
```

`国际码`实际指向单个 SKU 条码，不提升为款级主键；`天猫ID`存在多对多；`物料编码`本批为常量，无区分度。

### 6.4 组织/人员字段排除（14）

```text
归属部门、设计师、产品经理A角(一级)、产品经理A角(二级)、产品经理A角(三级)、
产品经理B角(一级)、产品经理B角(二级)、产品经理B角(三级)、
产品经理(一级)、产品经理(二级)、产品经理(三级)、
产品经理编码(一级)、产品经理编码(二级)、产品经理编码(三级)
```

### 6.5 人工企划／结果／敏感字段排除（19）

```text
上市批次、主题、单款策略、卖点、商品定位、商品定位编码、场景、季节重点款、
心智产品、推广群组、故事线、是否心智产品、渠道研发属性、系列、
股份直播款属性、股份直播款属性编码、销售定位、风格线、风格线编码
```

### 6.6 占位／派生／图像字段排除（3）

```text
上新价格、缩略图(款色粒度)、货品倍率
```

`上新价格`本批全为 0.0，疑似占位；`货品倍率`为派生/定价倍率；缩略图不是本次客观属性长表内容。

## 7. 约束与空表验收建议（确认后执行）

- 所有表按本文档字段顺序、类型、可空性、默认值创建。
- 主键、外键、唯一性、CHECK 约束按各表清单创建。
- 不创建任何业务数据初始化、演示数据或自动导入步骤。
- 不执行 `INSERT`、`COPY`、基于真实数据的 `CREATE TABLE AS SELECT`。
- 不为测试约束向正式数据库插入临时数据。
- 核验所有 13 张表存在，字段元数据与本文档一致，所有表 `COUNT(*) = 0`。
- `*.duckdb`、`*.duckdb.wal`、`*.duckdb.tmp` 仍被根 `.gitignore` 忽略；真实数据仍在 `data/raw/_incoming/` 忽略目录。
- 不提交、不推送 Git。

## 8. 字段核对记录

本文档已完成逐表、逐字段设计清单，并经主 Agent 明确确认“字段设计已确认”。核对范围包括：

1. 13 张表是否全部需要，字段名/类型/可空性/约束是否接受。
2. ODS 只落地身份/属性相关原始字段、排除销售/门店/评论/经营指标的边界是否接受。
3. 商品宽表仅作为颜色/尺码/条码只读 lookup、不建销退 ODS 的边界是否接受。
4. 62 个客观属性候选及 48 个排除/身份/原始区字段处置是否接受。
5. `valid_month` 当前必须 NULL、`snapshot_at` 使用文件导出时间的规则是否接受。
6. 确定性 ID、快照哈希、失败回滚和重复批次识别规则是否接受。

**字段设计已确认。空表 DDL 与 Schema 核验已完成；未写入任何业务数据，不继续开发数据导入。**

## 9. 实际 Schema 核验结果

- 核验日期：2026-12-02
- DDL：`foundation/sql/001_product_info_schema.sql`
- 数据库：`data/aow.duckdb`（DuckDB Python 1.4.4）
- 核验脚本：`foundation/tests/verify_product_info_schema.py`
- 核验报告：`docs/data-source-assessment/product-info-schema-verification.md`
- 结果：**PASS**。main schema 恰好 13 张表，无额外业务表；字段名、顺序、类型、可空性、默认值、主键、外键、唯一性、CHECK 均与本文档一致。
- 记录数：13 张表 `COUNT(*)` 全部为 0。
- 专项核对：`dim_product.brand_code` 为 VARCHAR NOT NULL；`meta_source_file` 不含 `ingestion_id`；`meta_ingestion_source_file` 复合主键 `(ingestion_id, source_file_id)`；`product_attr_snapshot.valid_month` 为 DATE 可空；可空复合外键支持批次级异常与 lookup 为空。
- Git 忽略：`data/aow.duckdb`、`*.duckdb.wal`、`*.duckdb.tmp` 均被根 `.gitignore` 忽略。
- 方言差异：未发现 DuckDB 1.4.4 与已确认设计的约束支持差异；未删除或改名任何已确认字段/约束。
- 数据写入：无。未执行 INSERT/COPY/CTAS，未读取真实业务文件用于导入。

> **当前状态补充（2026-12-02，003 之后）**：本节是 v1 时期 13 表的历史核验结果，原文保留。此后 main schema 已扩展为 **18 张表**（新增 5 张渠道主体表），且 `meta_ingestion_batch.source_kind` 与 `meta_ingestion_source_file.source_kind` 的硬编码枚举 CHECK 已由 003 移除，统一为 `VARCHAR NOT NULL`，来源值域改由 [`control/source_registry.yaml`](../../control/source_registry.yaml) 管理。
> 商品域 13 张表的字段、字段顺序、类型、可空性、默认值、主外键、UNIQUE 与其他 CHECK **零漂移**；`verify_product_info_schema.py` 已改造为商品域回归核验（不再限制全库表数量），当前结果 **PASS**，见 [商品域回归核验报告](./product-info-schema-regression.md)。本文档的商品字段设计本身未变更。
