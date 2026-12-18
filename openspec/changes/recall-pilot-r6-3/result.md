# R6.3（Issue #48 Phase A）实施与验证结果

- **关联规格**：`openspec/changes/recall-pilot-r6-3/spec.md`
- **关联复核**：`openspec/changes/recall-pilot-r6-3/review.md`
- **关联 Issue**：`#48`（`[Recall · R6.3] 新增 DDA 门店维度只读检索工具 dda_search_stores、封堵直读 Parquet 旁路并协同 DDA 补标准省市字段`）
- **分支**：`feat/issue-48-recall-r6-3-dda-search-stores`

---

## 四类结论分列（诚实口径）

| 维度 | 状态 | 说明 |
|---|---|---|
| 工程检查（Mac mini 全量 + MacBook 真 DuckDB / 快照探针） | `PASS` | Mac mini 全量构建、类型检查、单测、`CLI ≡ MCP` 等价、SDK 边界、Smoke、仓储边界、`compileall`、`.d.ts` 洁净度全部 `PASS`；MacBook 真 DuckDB `FULL OUTER JOIN` 测试 `5 passed \| 0 skipped`，真实快照探针确认降级模式、`geo_unmatched_store_count > 0` 与零 PII，零残留（`macbook_dirty=0`） |
| 独立复核（三轮加固） | `PASS` | 一轮 `FAIL` 与三轮方案 A 增量加固均已通过只读 `SDD·TDD 独立复核者` 实证裁决 `VERDICT: PASS` |
| Git 交付（提交 / PR 合入 `main` / 三端拉齐 / `#48` Phase A 处理） | `NOT_RUN` | 等待用户确认并授权；由于 `#48` 含 Phase B `deferred:upstream-sync`（待 DDA `1.2.0` 与 `dim_shop.parquet` 到位），请用户定夺合入后关闭或保持开启待上游 |
| 产品与业务实机验收（WorkBuddy 对话复测） | `NOT_RUN` | 待 Git 合入及 MacBook 重载 `ao-upstream-readonly` / `ao-runtime` MCP 服务后验证 |

---

## 1. 交付产物清单

- 新增：`openspec/changes/recall-pilot-r6-3/spec.md`
- 新增：`openspec/changes/recall-pilot-r6-3/review.md`
- 新增：`openspec/changes/recall-pilot-r6-3/result.md`
- 新增：`packages/ao-mcp/src/upstream/dda-store-search.ts`
- 新增：`packages/ao-mcp/src/upstream/dda-store-search.test.ts`
- 修改：`packages/ao-mcp/src/schemas/recall.ts`
- 修改：`packages/ao-mcp/src/upstream/recall-tools.ts`
- 修改：`packages/ao-mcp/src/index.ts`
- 修改：`packages/ao-mcp/scripts/smoke.mjs`
- 修改：`packages/ao-mcp/src/runtime/recall-tools.test.ts`
- 修改：`packages/ao-cli/src/commands.ts`
- 修改：`packages/ao-cli/src/recall-equivalence.test.ts`
- 修改：`skills/ao-member-recall/SKILL.md`
- 修改：`skills/ao-member-recall/recall-skill.test.ts`

禁区文件/目录保持零改动：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore`。

---

## 2. 工程验证明细

### 2.1 Mac mini 全量验证

- `pnpm typecheck`：`PASS`
- `pnpm build`：`PASS`
- `pnpm test`：`PASS`（92 个测试文件；其中 5 skipped 为 Mac mini 无真实 `DKA_ROOT` / `DOA_ROOT` / 本地 `duckdb` 环境时的条件跳过）
- `pnpm check:sdk-boundary`：`PASS`
- `pnpm smoke`：`PASS`（`upstream-readonly-mcp` 10 工具含 `dda_search_stores`，`ao-runtime-mcp` 13 工具，CLI / Host / Decision / Workbench 全部通过）
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：`PASS`（0 违规，零真实门店编码、名称、人数、`member_key` 或手机号）
- `python3 -m compileall -q src tests`：`PASS`
- `! grep -rnE "node:|NodeJS|Buffer" packages/ao-mcp/dist/*.d.ts packages/ao-mcp/dist/**/*.d.ts`：`PASS`（0 匹配）

### 2.2 MacBook 真 DuckDB 与真实快照只读探针（方案 A 完成后重跑）

- 于 MacBook 临时隔离区重构建 `@ao/core` 与 `@ao/mcp` 并注入 `AO_DUCKDB_PYTHON=/usr/bin/python3` 执行 `src/upstream/dda-store-search.test.ts`：
  - **5 passed | 0 skipped**（覆盖无 `dim_shop` 降级、DDA `1.2.0` 列名部分覆盖 `FULL OUTER JOIN` 保留未入渠店、全量匹配及零 `member_key`）。
- 真实快照只读脱敏探针：确认 `source="real"`、`geo_match_mode="name_keyword_fallback"`、`dim_shop_present=false`、`geo_unmatched_store_count > 0`、`manual_review_required=true`、`zero_pii=true`。
- 清理临时目录后确认 `stage_exists=0`、`macbook_dirty=0`。
