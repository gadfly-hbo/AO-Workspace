# R6.3（Issue #48 Phase A）独立复核记录

- **关联规格**：`openspec/changes/recall-pilot-r6-3/spec.md`
- **关联 Issue**：`#48`（`[Recall · R6.3] 新增 DDA 门店维度只读检索工具 dda_search_stores、封堵直读 Parquet 旁路并协同 DDA 补标准省市字段`）
- **分支**：`feat/issue-48-recall-r6-3-dda-search-stores`

---

## 一、一轮独立复核（`FAIL` → 已全量修正）

- **复核者**：`SDD·TDD 独立复核者`（只读子代理）
- **总评**：`FAIL`（0 P0，1 P1，2 P2）
- **发现清单与整改**：
  1. **P1（合成模式未知 `snapshot_id` Fail-Closed 与 PII 收敛）**：已对齐 `recall-tools.ts` 校验 `knownSynthetic` 白名单与 `sanitizeStoreText(snapshotId) !== snapshotId` 统一抛 `UPSTREAM_ENTITY_NOT_FOUND`；在 `buildSearchOutput` 中清洗 `snapshot_id` / `contract_id` 并转换 `assertNoPiiPayload` 异常；真实快照缺失分支同步清洗报错文本。
  2. **P2-1（工具数量注释文案对齐）**：已更新 `smoke.mjs:7`（`10 / 13`）与 `recall-skill.test.ts:146`（`8 个召回工具契约`）。
  3. **P2-2（无 DuckDB 环境条件跳过说明）**：MacBook 真 DuckDB 环境已实跑全通过（5 passed | 0 skipped）。

---

## 二、二轮独立复核（`PASS`）

- **复核者**：`SDD·TDD 独立复核者（二轮）`（只读子代理）
- **总评**：`VERDICT: PASS`（0 P0，0 P1，0 P2）

---

## 三、三轮方案 A 增量加固独立复核（`PASS`）

对照 DDA R-DDA-09 回执（`1.2.0` + `dim_shop` 首版局部覆盖口径），对 `feat/issue-48-recall-r6-3-dda-search-stores` 进行方案 A 增量加固后再次送审：

- **复核者**：`SDD·TDD 独立复核者（三轮加固）`（只读子代理）
- **总评**：`VERDICT: PASS`（0 P0，0 P1，0 P2）
- **核验要点**：
  1. `DDA_SEARCH_STORES_OUTPUT_SCHEMA`（`packages/ao-mcp/src/schemas/recall.ts`）已新增 `geo_unmatched_store_count` 及 `stores[].city_tier` / `business_status`，`INPUT_SCHEMA` 保持不变。
  2. `packages/ao-mcp/src/upstream/dda-store-search.ts` 含 `dim_shop.parquet` 分支已改为 `FULL OUTER JOIN`，兼容 DDA `1.2.0` `shop_code` / `shop_name` / `city_tier` / `business_status` 并完整保留仅在会员表中的门店（`province`/`city` 为 null）；按地域筛查且 `geo_unmatched_store_count > 0` 时自动置 `manual_review_required: true` 并披露漏选风险；零 PII 与零宿主路径泄漏。
  3. `packages/ao-mcp/src/upstream/dda-store-search.test.ts` 已在 Mock 与真 DuckDB 测试中全面覆盖部分覆盖、全量匹配与 `1.2.0` 列名。
  4. 禁区零改动、`.d.ts` 洁净、`typecheck` / `vitest` / `smoke` / `verify_repository_boundary.py` 全部 `PASS`。
