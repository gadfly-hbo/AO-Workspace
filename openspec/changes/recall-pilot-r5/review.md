# Issue #39（recall-pilot-r5）独立 SDD·TDD 复核记录

## 复核范围与对象

- **目标 Issue**：`#39`（`[Recall Pilot · R5] MacBook 受控环境真实快照闭环验收与 L1 零差异对账`）
- **变更分支**：`feat/issue-39-recall-r5-real-snapshot-adapter`
- **复核规格**：[spec.md](./spec.md)
- **复核人角色**：`SDD·TDD 独立复核者`（只读 `research` 子 Agent：一轮 `03e6e553` + 二轮 `057d519c`）

---

## 复核过程与最终结论：**`PASS`**

### 第一轮复核（`03e6e553` → `FAIL`）

首轮复核检出以下问题并退回工程方闭环：

1. **P0（阻断）`review_outcomes` 参数绑定数量错位**：`bucket_expr` 在 SQL 模板中将 `{r_col}` 展开 5 次，第 703 行与第 743 行传入了带 `?` 占位符的表达式，造成 6 个 `?` 对 2 个参数，真实 DuckDB 执行 L4 会触发 `Values were not provided` 异常；且真 DuckDB 单测尚缺 `queryReviewStrataOutcomes` 实测。
2. **P1-1 `review_outcomes` 观察月跨店复购漂移**：`batch_eval` 仅读取复盘快照 `dim.latest_service_store_code`，若批次会员在观察月跨店复购会导致分层人数与回流归属发生漂移。
3. **P1-2 `dormant_pool` 按门店过滤时 `ANOMALY_UNCONFIRMED` 范围偏差**：带 `store_codes` 筛选时在 `mem_eval` 局部统计未确认高频异常，而 `@ao/core/src/recall/dormant-pool.ts` 先对全局去重集合判阻断。
4. **P2 改进项（5 项）**：
   - `recall-delivery.ts` `safeRealpath` 对多级不存在子目录仅回溯 1 层父目录；
   - `readSnapshotManifest` `reconciliation.status` 缺失默认放行；
   - `origin_matrix` `active_t` CTE 建议显式 `SELECT DISTINCT` 对齐 C04 同月多行去重；
   - `openspec/changes/recall-pilot-r5/spec.md` 允许改动清单补齐实际涉及的 `recall-delivery.ts` / `server.ts` / `tools.ts`；
   - `recall-parquet-adapter.test.ts` 测试夹具审批人标识改用纯合成值。

### 第二轮复核（`057d519c` → **`PASS`**）

全部 P0 / P1 / P2 发现经工程修改并在 MacBook 真 DuckDB 1.4.4 实测闭环后，二轮只读复核确认 **`PASS`**（0 P0 / 0 P1 / 0 新缺陷）：

1. **P0 修复核验**：`packages/ao-mcp/src/runtime/recall-parquet-adapter.ts` `review_outcomes` 内层 CTE（`batch_base` / `prev_base`）仅以单次 `?` 计算标量 `r_stat` / `r_prev`，外层传入列名至 `bucket_expr`，占位符与传参 `2:2` 严格 1:1 匹配；`recall-parquet-adapter.test.ts` 已补齐真 DuckDB `queryReviewStrataOutcomes` 实测（并在 MacBook `duckdb 1.4.4` 实测 `4 passed | 0 skipped`）。
2. **P1-1 修复核验**：`packages/ao-mcp/src/runtime/recall-tools.ts` 透传 `issueSnapshotId: batch.snapshot_id` 与 `treatmentByStore: batch.treatment_by_store`；`recall-parquet-adapter.ts` 联合 `batch_keys.store_override` 与 `issue_dim` 锁定原签发门店与首单日，真 DuckDB 跨店复购夹具测试验证实验组与对照组均精确归回原门店分层。
3. **P1-2 修复核验**：`dormant_pool` `unconfirmed_cnt` 改为全局 `fact JOIN dim`（不含 `store_clause`），并在 `recall-parquet-adapter.test.ts` 覆盖“按他店过滤时仍触发 `ANOMALY_UNCONFIRMED`”用例。
4. **P2 全部 5 项核验**：`deepestExistingAncestor` 递归解析、`reconciliation['status'] === 'PASS'` 强制校验、`origin_matrix` `active_t` `SELECT DISTINCT`、`spec.md` 清单对齐、`'local-user-01'` 脱敏夹具均已落地。
5. **禁区、方案 A、零 PII 与 `.d.ts` 洁净**：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`packages/ao-cli`、`packages/ao-mcp/src/schemas/` 全数 0 改动；保留 DKA C02 `FIRST_ORDER_CONFLICT_BLOCKED` 严格阻断；工作区 0 真实数据/PII；`packages/ao-mcp/dist/**/*.d.ts` 0 命中 `node:` / `NodeJS` / `Buffer`。
