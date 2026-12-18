# Issue #52（L2 历史月未来新客排除与 `pending_review_count` 显式披露）独立复核记录

- **关联规格**：`openspec/changes/recall-l2-historical-cutoff/spec.md`
- **关联 Issue**：`#52`（`[Recall · Bugfix] L2 沉睡存量池历史月查询排除未来新客并显式披露 pending_review_count`）
- **分支**：`fix/issue-52-recall-l2-future-member-and-pending`

---

## 一、一轮独立复核（`FAIL` → 已全量修正）

- **复核者**：`SDD·TDD 独立复核者`（只读子代理）
- **总评**：`FAIL`（生产语义、边界、禁区、`.d.ts` 洁净全部 `PASS`；`recall-parquet-adapter.test.ts` 存在 2 处测试覆盖缺口）
- **缺口与整改**：
  1. `recall-parquet-adapter.test.ts` Mock `dormant_pool` 返回缺少 `pending_review_count: 0` 且未断言 → 已补全字段并在用例中显式断言 `pending_review_count === 0`。
  2. 真 DuckDB 对照用例 `maybeDuckDbIt` 未覆盖「`<= stat_month` 有活跃但 `fo_month > stat_month` 首单冲突保留」与「`first_order_date: null` 且无活跃计入 `pending_review_count > 0`」→ 已新增 `SNAP-PARQUET-HIST-MIX` 混合边界数据集，在真 DuckDB 下完成与 `@ao/core` 的 1:1 零差异和恒等式校验。

---

## 二、二轮独立复核（`PASS`）

- **复核者**：`SDD·TDD 独立复核者（二轮）`（只读子代理）
- **总评**：`VERDICT: PASS`（0 P0，0 P1，0 P2）
- **核验要点**：
  - `@ao/core` 与 `@ao/mcp` DuckDB 三值逻辑、未来新客排除、首单冲突保留、`pending_review_count` 计数与恒等式严格 1:1 对齐；
  - Mock 与 `SNAP-PARQUET-HIST-MIX` 测试覆写均闭环；
  - 禁区（`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore`）零改动；
  - `packages/ao-core/dist/**/*.d.ts` 与 `packages/ao-mcp/dist/**/*.d.ts` 洁净零匹配；
  - Mac mini 只读实跑（Mock + 内核 `PASS`，无 `duckdb` 环境条件跳过）与 MacBook 真 DuckDB 实跑（`10 passed | 0 skipped`）交叉印证通过。
