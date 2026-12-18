# R6.2（Issue #47）实施与验证结果

- **关联规格**：`openspec/changes/recall-pilot-r6-2/spec.md`
- **关联复核**：`openspec/changes/recall-pilot-r6-2/review.md`
- **关联 Issue**：`#47`（`[Recall · R6.2] DKA 召回规则卡经 MCP 原文检索与口径定义只读暴露`）
- **分支**：`feat/issue-47-recall-r6-2-dka-mcp-excerpt`

---

## 四类结论分列（诚实口径）

| 维度 | 状态 | 说明 |
|---|---|---|
| 工程检查（Mac mini 全量 + MacBook 真 `DKA_ROOT`） | `PASS` | Mac mini 全量构建、类型检查、单测、CLI≡MCP 等价、SDK 边界、Smoke、仓储边界、`compileall`、`.d.ts` 洁净度全部 `PASS`；MacBook 真实 `DKA_ROOT` 联调 `5 passed \| 0 skipped`，零残留（`macbook_dirty=0`） |
| 独立复核 | `PASS` | 只读 `SDD·TDD 独立复核者` 实证裁决 `VERDICT: PASS`（0 P0，0 P1，2 非阻塞 P2 建议） |
| Git 交付（提交 / PR 合入 `main` / 三端拉齐 / 关单 `#47`） | `NOT_RUN` | 等待用户确认并授权后执行；三端拉齐后 MacBook 需重启/重载 WorkBuddy `ao-upstream-readonly` MCP 服务以生效 |
| 产品与业务实机验收（WorkBuddy 真实对话复测） | `NOT_RUN` | 待 Git 合入及 MacBook WorkBuddy 实机生效后由用户验证 |

---

## 1. 交付产物清单

- 新增：`openspec/changes/recall-pilot-r6-2/spec.md`
- 新增：`openspec/changes/recall-pilot-r6-2/review.md`
- 新增：`openspec/changes/recall-pilot-r6-2/result.md`
- 修改：`packages/ao-mcp/src/schemas/recall.ts`
- 修改：`packages/ao-mcp/src/upstream/dka-recall-loader.ts`
- 修改：`packages/ao-mcp/src/upstream/dka-recall-loader.test.ts`
- 修改：`packages/ao-mcp/src/upstream/recall-tools.ts`
- 修改：`packages/ao-mcp/src/index.ts`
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
- `pnpm test`：`PASS`（91 个测试文件，**2181 passed | 4 skipped**；其中 4 skipped 为 Mac mini 无真实 `DKA_ROOT` / `DOA_ROOT` / 本地 DuckDB 快照环境时的条件跳过）
- `pnpm check:sdk-boundary`：`PASS`（19 个文件 0 违规）
- `pnpm smoke`：`PASS`（`@ao/core`、`@ao/mcp`、`@ao/cli`、`@ao/host`、`@ao/recall-decision`、`ao-workbench` 5 checks 全通）
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：`PASS`（0 违规，仓库零真实门店编码、会员数量、`member_key` 或手机号）
- `python3 -m compileall -q src tests`：`PASS`
- `! grep -rnE "node:|NodeJS|Buffer" packages/ao-mcp/dist/*.d.ts packages/ao-mcp/dist/**/*.d.ts`：`PASS`（0 匹配）

### 2.2 MacBook 真实 `DKA_ROOT` 联调

- 于 MacBook 临时隔离区构建 `@ao/core` 与 `@ao/mcp` 并注入真实 `DKA_ROOT` 执行 `src/upstream/dka-recall-loader.test.ts`：
  - **5 passed | 0 skipped**（覆盖默认向后兼容、合成语料、真实四张锚定卡片多主题 `dormant_pool` / `origin_matrix` / `acceptance_cases` 原文检索与零宿主路径泄漏）。
  - 清理临时目录后 `stage_exists=0`、`macbook_dirty=0`。
