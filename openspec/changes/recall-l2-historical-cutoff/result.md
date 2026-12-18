# Issue #52（L2 历史月未来新客排除与 `pending_review_count` 显式披露）实施与验证结果

- **关联规格**：`openspec/changes/recall-l2-historical-cutoff/spec.md`
- **关联复核**：`openspec/changes/recall-l2-historical-cutoff/review.md`
- **关联 Issue**：`#52`（`[Recall · Bugfix] L2 沉睡存量池历史月查询排除未来新客并显式披露 pending_review_count`）
- **分支**：`fix/issue-52-recall-l2-future-member-and-pending`

---

## 四类结论分列（诚实口径）

| 维度 | 状态 | 说明 |
|---|---|---|
| 工程检查（Mac mini 全量 + MacBook 真 DuckDB & 真实快照探针） | `PASS` | Mac mini 全量构建、类型检查、单测、SDK 边界、Smoke、仓储边界、`compileall`、`.d.ts` 洁净全部 `PASS`；MacBook 真 DuckDB（含 `SNAP-PARQUET-HIST-MIX` 与真实 `DOA_ROOT`）`10 passed \| 0 skipped`，真实 `SNAP-202611-002`（`2026-10`）探针确认恒等式成立且零残留（`macbook_dirty=0`） |
| 独立复核（二轮） | `PASS` | 一轮 2 项测试覆盖缺口已闭环；二轮只读 `SDD·TDD 独立复核者` 实证裁决 `VERDICT: PASS` |
| Git 交付（提交 / PR 合入 `main` / 三端拉齐 / 关单 `#52`） | `NOT_RUN` | 等待用户确认并授权后执行；三端拉齐后 MacBook 需重载 WorkBuddy `ao-runtime` MCP 以生效 |
| 产品与业务实机验收（WorkBuddy 对话复测） | `NOT_RUN` | 待 Git 合入及 MacBook 重载 `ao-runtime` 后由用户复测 |

---

## 1. 交付产物清单

- 新增：`openspec/changes/recall-l2-historical-cutoff/spec.md`
- 新增：`openspec/changes/recall-l2-historical-cutoff/review.md`
- 新增：`openspec/changes/recall-l2-historical-cutoff/result.md`
- 修改：`packages/ao-core/src/recall/types.ts`
- 修改：`packages/ao-core/src/recall/dormant-pool.ts`
- 修改：`packages/ao-core/src/recall/dka-c01-c13.test.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-parquet-adapter.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-parquet-adapter.test.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-tools.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-doa-gate.test.ts`

禁区文件/目录保持零改动：`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore`。

---

## 2. 工程验证明细

### 2.1 Mac mini 全量验证（最终改动完成后运行）

- `pnpm typecheck`：`PASS`
- `pnpm build`：`PASS`
- `pnpm test`：`PASS`（92 个测试文件；其中 5 skipped 为 Mac mini 无真实 `DKA_ROOT` / `DOA_ROOT` / 本地 `duckdb` 环境时的条件跳过）
- `pnpm check:sdk-boundary`：`PASS`
- `pnpm smoke`：`PASS`（`upstream-readonly-mcp` 10 工具，`ao-runtime-mcp` 13 工具，全链冒烟通过）
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：`PASS`（0 违规，仓库零真实门店编码、名称、人数、`member_key` 或手机号）
- `python3 -m compileall -q src tests`：`PASS`
- `! grep -rnE "node:|NodeJS|Buffer" packages/ao-core/dist/**/*.d.ts packages/ao-mcp/dist/*.d.ts packages/ao-mcp/dist/**/*.d.ts`：`PASS`（0 匹配）

### 2.2 MacBook 真 DuckDB 与真实 `SNAP-202611-002` 验证

- 于 MacBook 临时隔离区重构建 `@ao/core` 与 `@ao/mcp` 并注入 `DOA_ROOT` 与 `AO_DUCKDB_PYTHON=/usr/bin/python3` 执行 `recall-parquet-adapter.test.ts` + `recall-doa-gate.test.ts`：**10 passed | 0 skipped**（覆盖 `SNAP-PARQUET-HIST-MIX` 未来新客排除、首单冲突保留、待核 `pending_review_count=1` 与 `@ao/core` 1:1 零差异）。
- 真实 `SNAP-202611-002`（`stat_month='2026-10'`）只读探针：`identity_holds=true`、`data_readiness="full"`、`pending_review_count_is_zero=true`、`doa_validated=true`、`zero_pii=true`；清理后 `stage_exists=0`、`macbook_dirty=0`。
