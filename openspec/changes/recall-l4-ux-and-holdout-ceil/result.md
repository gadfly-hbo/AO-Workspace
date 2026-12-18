# OpenSpec Result: Issue #54（L4 复盘体验打磨与对照组 ceil 取整）

- **Issue**: `#54`
- **分支**: `feat/issue-54-recall-l4-ux-and-holdout-ceil`
- **状态**: 工程实现与独立复核均已完成，待用户授权 Git 交付（提交 / PR / 合入 `main` / 三端同步与 MacBook 复测 / 关单）。

## 1. 变更清单（12 个文件 + OpenSpec）

- `@ao/core`
  - `packages/ao-core/src/recall/types.ts`: `StratumReviewResult` 新增 `treatment_returned`、`control_returned`、`p_value`、`statistically_significant`。
  - `packages/ao-core/src/recall/review.ts`: 新增 `computeTwoProportionZTest`（合并标准误双侧双比例 z 检验 + A&S 7.1.26 `erfcApprox` + 零标准误退化），更新四条分枝返回值及 `decision_grade` 事后显著性区分 `disclosure`。
  - `packages/ao-core/src/recall/batch-and-export.ts`: 分段对照组人数改为 `n < 5 ? 0 : Math.min(n - 1, Math.ceil(n * input.holdout_ratio - 1e-12))`。
  - `packages/ao-core/src/recall/dka-c01-c13.test.ts`、`packages/ao-core/src/recall/hard-lock-and-export.test.ts`: 补充并更新 TDD 边界单测。
- `@ao/mcp`
  - `packages/ao-mcp/src/schemas/recall.ts`: `AO_RECALL_REVIEW_BATCH_INPUT_SCHEMA` 新增 `action: 'run' | 'get'`（默认 `'run'`），将 `required` 收敛为 `['batch_id']`。
  - `packages/ao-mcp/src/runtime/recall-tools.ts`: `ao_recall_review_batch` 实现 `action="get"` 只读查询锁定结果与按需补出交付包，严守 `RECALL_REVIEW_LOCKED`、`CAPABILITY_GAP_BLOCKED` 与 DOA SHACL 校验。
  - `packages/ao-mcp/src/runtime/recall-delivery.ts`: 次月复盘交付报告表格补充回流人数、`p 值 / 显著性` 及口径说明，兼顾旧锁定 JSON 缺省降级显示 `'—'`。
  - `packages/ao-mcp/src/runtime/recall-tools.test.ts`: 补充 `run` 锁定、`get` 只读读取/交付包补出/切快照阻断/ROI 拦截/未复盘报错及旧结构兼容单测。
- `@ao/cli`
  - `packages/ao-cli/src/commands.ts`: `recall review` 命令补充 `stringFlag('action', 'action')`，维持与 MCP Schema 1:1 旗标等价。
  - `packages/ao-cli/src/recall-equivalence.test.ts`: 增加 `ao recall review --action get` CLI ≡ MCP 等价测试。
- Skill
  - `skills/ao-member-recall/SKILL.md`: 更新 L4 默认 `include_delivery_pack: true`、`action: "get"` 只读读取、事前样本设计级 vs. 事后统计显著性及无实际触达历史回测 A/A 口径提示。

## 2. 验证结果汇总

| 维度 | 结论 | 证据摘要 |
|---|---|---|
| 工程检查（Mac mini） | `PASS` | `pnpm typecheck`、`pnpm build`、`pnpm test`（92 文件，`2187 passed \| 5 skipped`）、`pnpm check:sdk-boundary`（19 文件 0 违规）、`pnpm smoke`、`verify_repository_boundary.py`（25,850 文件 0 违规）、`compileall`、`.d.ts` 洁净检查全部通过 |
| 独立复核（第 1 轮） | `PASS` | 独立只读 SDD·TDD 复核者确认 `VERDICT: PASS`（0 阻断、0 应修，4 文件专项测试 `26 passed (26)`，全仓 `92 passed (92)`） |
| Git 交付 | `NOT_RUN` | 已实现在特性分支，按流程等待用户授权后执行提交、PR 合入、三端同步、MacBook 编译复测与关单 |
| 产品验收（MacBook 实机） | `NOT_RUN` | 待 Git 交付与三端同步完成后在 MacBook 跑回归并与 WorkBuddy 同步 Skill |
