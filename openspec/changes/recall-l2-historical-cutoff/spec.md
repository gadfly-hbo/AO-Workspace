# L2 沉睡存量池历史月查询排除未来新客与 `pending_review_count` 显式披露规格

- **关联 Issue**：`#52`（`[Recall · Bugfix] L2 沉睡存量池历史月查询排除未来新客并显式披露 pending_review_count`）
- **分支**：`fix/issue-52-recall-l2-future-member-and-pending`

---

## 1. 问题描述

当快照覆盖至 `coverage_max_month`（例如 `2026-11`），而运营查询较早历史统计月 `stat_month`（例如 `2026-10`）的 L2 沉睡存量池（`ao_recall_dormant_pool`）时：
1. 快照中包含 `first_order_date` 在 `stat_month` 之后（如 `2026-11`）且截至 `stat_month` 无任何消费活跃的**未来新客**；未过滤时这些未来新客会被纳入 `total_members`、`other_member` 与覆盖不足判定，造成 `data_readiness` 误判 `degraded` 且 `sum(B0..B4) < total_members`。
2. 真正因历史覆盖不足或首单缺失而无法分桶的会员（`bucket === null`）此前未暴露显式计数，使 `sum(B0..B4)` 与 `total_members` 之间存在暗差额。

---

## 2. 修正口径（`@ao/core` 与 `@ao/mcp` 严格对齐）

1. **排除仅在未来月入会的会员**：
   - 在 `@ao/core` `buildDormantPool` 与 `@ao/mcp` `recall-parquet-adapter.ts`（`op == "dormant_pool"`）中一致判定：
   - 若会员截至 `stat_month` 无任何消费活跃记录（`latestActive === undefined` / `latest_cur_idx IS NULL`）**且** `first_order_month > stat_month`（即首单发生在统计月之后），则该会员在 `stat_month` 尚不存在，**不计入**当期 `total_members`、`assignments`、`tier_counts`、`pools`、`critical_warnings`、`pending_review_count` 与 `data_readiness`；
   - 若会员在 `<= stat_month` 已有活跃记录但 `first_order_month > stat_month`（首单冲突异常），不得静默跳过。
2. **显式披露 `pending_review_count` 与严格恒等式**：
   - 在 `DormantPoolResult`（`@ao/core`）、`AdapterDormantPoolData`（`@ao/mcp`）与 `ao_recall_dormant_pool` 响应体中新增非负整数 `pending_review_count`，统计通过前置过滤但 `bucket === null` 的待核人数；
   - 恒等式：**`sum(B0..B4.current_pool_count) + pending_review_count === total_members`**（`total_members` 等于 `tier_counts.high_freq_active + tier_counts.other_member`）。
3. **验证与边界**：
   - `@ao/core` `dka-c01-c13.test.ts` 与 `@ao/mcp` `recall-parquet-adapter.test.ts`（真 DuckDB 与内存内核零差异对比）均覆写历史月 `stat_month < coverage_max_month` 用例；
   - MacBook 真实 `SNAP-202611-002`（`stat_month: '2026-10'`）探针验证恒等式成立且零 PII 泄露。
   - 禁区零改动：`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore`。
