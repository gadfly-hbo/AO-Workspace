# R6.3（Issue #48）新增 DDA 门店维度只读检索工具 `dda_search_stores` 与直读 Parquet 旁路封堵规格

- **关联 Issue**：`#48`（`[Recall · R6.3] 新增 DDA 门店维度只读检索工具 dda_search_stores、封堵直读 Parquet 旁路并协同 DDA 补标准省市字段`）
- **阶段定位**：Phase A（AO 侧先落：标准地域自动识别 + 无 `dim_shop.parquet` 时受控名称降级 + 直读 Parquet/DuckDB 旁路封堵；Phase B `deferred:upstream-sync` 等待 DDA 导出标准省市维表 `dim_shop.parquet` 后自动升级为 `standard_geo`）
- **分支**：`feat/issue-48-recall-r6-3-dda-search-stores`

---

## 1. 契约设计（`dda_search_stores`）

### 1.1 输入 Schema（`DDA_SEARCH_STORES_INPUT_SCHEMA`）

`additionalProperties: false`，全部参数可选：
- `snapshot_id`：`string`（`minLength: 1`），默认解析最新通过质量门禁的已发布快照。
- `keyword`：`string`（`minLength: 1`，`maxLength: 80`），按门店编码、门店名称（以及 `standard_geo` 下的省/市/区县）关键词检索。
- `province`：`string`（`minLength: 1`，`maxLength: 40`）。
- `city`：`string`（`minLength: 1`，`maxLength: 40`）。
- `region`：`string`（`minLength: 1`，`maxLength: 40`）。
- `store_codes`：`string[]`（`minLength: 1`，`maxItems: 200`），按门店编码集合过滤。
- `limit`：`integer`（`minimum: 1`，`maximum: 200`，默认 `50`）。

### 1.2 输出 Schema（`DDA_SEARCH_STORES_OUTPUT_SCHEMA`）

必含字段：
- `contract_id`、`dda_contract_version`、`read_only`（常量 `true`）、`snapshot_id`
- `source`：`'real' | 'synthetic'`
- `geo_match_mode`：`'standard_geo' | 'name_keyword_fallback'`
- `dim_shop_present`：`boolean`
- `geo_unmatched_store_count`：`integer`（当前快照中未匹配到标准 `province`/`city` 的门店数）
- `manual_review_required`：`boolean`
- `match_notice`：`string`（明确提示匹配口径、未匹配省市门店数与是否需要人工复核）
- `total_matched`、`returned_count`（`integer`）、`truncated`（`boolean`）
- `stores`：`{ store_code, store_name, province, city, city_tier, region, store_status, business_status, member_count }[]`

---

## 2. 三种运行模式

1. **内置合成模式（未设 `AO_RECALL_SNAPSHOTS_DIR`）**：
   - `source: 'synthetic'`、`geo_match_mode: 'standard_geo'`、`dim_shop_present: true`、`manual_review_required: false`，基于内置冻结合成门店目录（含昆明、成都、上海等测试门店）过滤返回。
2. **真实快照 + 存在公开只读 `dim_shop.parquet`**：
   - `source: 'real'`、`geo_match_mode: 'standard_geo'`、`dim_shop_present: true`。
   - 校验 `dim_shop.parquet` 的 `realpath` 严禁逃逸出快照目录，兼容 DDA `shop_code`/`shop_name` 与 `store_code`/`store_name`，经参数化 DuckDB 与 `dim_member_profile.parquet` 做 **`FULL OUTER JOIN`**（保留仅出现在会员表而暂未匹配 `dim_shop` 的门店，其 `province/city` 为 `NULL` 并计入 `geo_unmatched_store_count`）。
   - 若按省/市/区县过滤且 `geo_unmatched_store_count > 0`，自动置 `manual_review_required: true` 并在 `match_notice` 中披露未匹配门店数量与漏选风险；当全量门店均已匹配时 `manual_review_required: false`。
3. **真实快照 + 暂无 `dim_shop.parquet`**：
   - `source: 'real'`、`geo_match_mode: 'name_keyword_fallback'`、`dim_shop_present: false`、`manual_review_required: true`。
   - 经参数化 DuckDB 聚合 `dim_member_profile.parquet` 的 `(latest_service_store_code, latest_service_store_name, COUNT(DISTINCT member_key))`，地域参数剥离常见行政后缀（如「省 / 市 / 自治区 / 特别行政区」）后按名称关键词降级筛选，并在 `match_notice` 中明确提醒存在「异地同名道路误选 / 不含城市名门店漏选」风险，须人工确认候选门店清单。

---

## 3. 安全、边界与协同要求

- **零 PII 与零路径泄漏**：只返回门店维度字段与聚合 `member_count`，严禁返回 `member_key`、手机号与宿主绝对路径；对异常门店名称执行 `mk_<64hex>` 与手机号脱敏并经 `assertNoPiiPayload` 守门。
- **Fail-Closed**：写上游意图（`UPSTREAM_WRITE_DENIED`）、未知快照（`UPSTREAM_ENTITY_NOT_FOUND`）、越界/非法类型/多余字段/符号链接越界（`UPSTREAM_INPUT_INVALID`）一律阻断。
- **CLI 对齐**：`packages/ao-cli` 新增 `dda search-stores`（总召回工具数由 7 升级为 8，上游扩展至 3 个，通过 `CLI ≡ MCP` 等价与 `smoke` 检查）。
- **Skill 旁路封堵**：`skills/ao-member-recall/SKILL.md` 新增 `dda_search_stores` 编排规则，并硬禁 Agent 调用本地 Shell / Python / DuckDB 直接读取 DDA `.parquet` 或 `.duckdb` 文件；按地域找店后触发参数回显确认。
- **禁区不动**：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore` 零修改。
