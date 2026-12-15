# Issue #37（recall-pilot-r3）交付与验证结果记录

> 说明：严格区分「工程检查」「UI 门禁」「独立复核」「Git 交付」「产品业务验收」。本次交付已获用户 UI 截图确认并授权执行 Git 提交、PR 合入 `main` 与三端拉齐。

## 分项结论总览

| 维度 | 状态 | 摘要 |
| --- | --- | --- |
| 工程检查 | **`PASS`** | 最终编辑后全量 `pnpm typecheck`、`pnpm build`、`pnpm test`（88 文件 / 2166 通过 \| 2 条件跳过）、`pnpm smoke`、`pnpm check:sdk-boundary`、仓储边界检查与 `compileall` 全部通过；`@ao/recall-decision` 单包覆盖率四项均 ≥ 90% |
| UI Gate（Playwright 三视口） | **`PASS`** | `verify-ui-gate.mjs` 实测 `1440×900` / `845×900` / `390×844` 与批准/驳回交互终态、`/decisions/TKT-NOT-FOUND` 404 页全部通过；零横向溢出、零外连、零 `console.error`/`pageerror`、5 张真实截图已人工目视核查 |
| 独立 SDD·TDD 复核 | **`PASS`** | 一轮 `CONDITIONAL`（0 P0 / 3 P1 / 3 P2）→ 工程整改后二轮独立复核 **`PASS`**（0 P0 / 0 P1），详见 [review.md](./review.md) |
| Git 交付（Commit / PR / 合入 / 关单） | **`PASS`（已授权执行）** | 用户审阅 UI 截图后已明确授权提交 `feat/issue-37-recall-r3-decision-page`、开 PR 合入 `main`、拉齐三端并关闭 Issue #37 |
| 产品业务验收（真实 WorkBuddy / 真实门店数据） | **`NOT_RUN`** | 留待 R4 联调与真实 MacBook / Aurora / WorkBuddy 联机验收 |

---

## 变更清单

- **新增包 `packages/ao-recall-decision/`（`@ao/recall-decision`）**：
  - `package.json`, `tsconfig.json`, `tsconfig.build.json`（仅依赖 `@ao/core` 与 Node 内置模块，无任何三方新增依赖）
  - `src/index.ts`, `src/types.ts`, `src/view-model.ts`, `src/render-html.ts`, `src/server.ts`, `src/bin/decision-server.ts`
  - `src/server.test.ts`
  - `scripts/smoke.mjs`, `scripts/verify-ui-gate.mjs`
- **MCP 运行态集成**：
  - `packages/ao-mcp/src/runtime/recall-tools.ts`：`ao_recall_issue_batch`（`action: "issue"`）新增 `AO_RECALL_DECISION_BASE_URL` 严格 `127.0.0.1` 校验与 `decision_url` 回传
  - `packages/ao-mcp/src/runtime/recall-tools.test.ts`：新增 R3 `decision_url` 与非法 URL 拒止测试用例
- **工程配置**：
  - `package.json`、`vitest.config.ts`、`pnpm-lock.yaml`（仅纳入本地 workspace 包 `@ao/recall-decision`，`pnpm-lock.yaml` 无任何外部包新增）

---

## 最终编辑后实测证据清单

| 验证项 | 结果 | 实测输出摘要 |
| --- | --- | --- |
| `pnpm typecheck` | `PASS` | 全仓 workspace（含 `packages/ao-recall-decision`）零错误（exit 0） |
| `pnpm build` | `PASS` | `ao-core` / `ao-mcp` / `ao-cli` / `ao-host` / `ao-recall-decision` / `apps/ao-workbench` 构建成功 |
| `pnpm test` | `PASS` | `Test Files 88 passed (88)`，`Tests 2166 passed \| 2 skipped (2168)`（仅 `DKA_ROOT` / `DOA_ROOT` 环境未设置时条件跳过 2 项外部实仓测试） |
| `@ao/recall-decision` 单包覆盖率（`vitest --coverage --coverage.include='packages/ao-recall-decision/src/**/*.ts'`） | `PASS` | 5/5 测试通过；**Stmts `93.46%` / Branch `91.02%` / Funcs `90.24%` / Lines `94.57%`**（`render-html.ts` 100/100/100/100） |
| 全仓 `pnpm test:coverage`（一轮期间实测基准观察） | `FAIL`（历史基准拖累） | 全仓 88 文件 2165 通过 \| 2 跳过；因既有 `ao-host/src`（Branch 74.6%）/`ao-mcp/src/upstream`（Branch 77.51%）等历史覆盖率，全仓 Branch 为 `86.24% < 90%`（与主干基线一致，非 R3 新增引入） |
| `node packages/ao-recall-decision/scripts/verify-ui-gate.mjs` | `PASS` | 3 视口（`1440×900` / `845×900` / `390×844`）+ `#reject-box` 展开 + 批准/驳回重访终态 + `/decisions/TKT-NOT-FOUND` 404 全链路零错误，产出 5 张截图 |
| `pnpm check:sdk-boundary` | `PASS` | `ok: true`, `violations: []` |
| `pnpm smoke` | `PASS` | `ao-core` / `ao-mcp` / `ao-cli` / `ao-host` / `ao-recall-decision`（`http://127.0.0.1:*` `/health` 200 & 404） / `apps/ao-workbench` 全部通过 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | `PASS` | 扫描 `25,618` 文件，`violations: 0` |
| `python3 -m compileall -q src tests` | `PASS` | exit 0 |
| `.d.ts` 公开声明洁净度检查 | `PASS` | `packages/ao-recall-decision/dist/*.d.ts` 零 `node:` / `NodeJS` / `Buffer` 出现 |
| 禁触区与硬编码路径核查 | `PASS` | `packages/ao-core/src/m1`–`m7`、`fail-closed.ts`、`runtime/ledgers.ts`、`packages/ao-host`、`apps/ao-workbench` 与 `main` 差异为 `0` 行；源码与脚本零本机用户路径 |

---

## 已知边界与待续

- **待用户 UI 确认**：已产出 5 张本地真实截图（`.local/recall-pilot-r3/screenshots/r3-decision-*.png`），审阅确认克制 UI 与文案后即可授权提交分支 `feat/issue-37-recall-r3-decision-page`、开 PR 合入 `main`、拉齐三端并关闭 Issue #37。
- **下一步（Issue #38 / R4）**：Skill 与 WorkBuddy 对话联调、MacBook 启动守护与 Aurora 端到端闭环（当前 `NOT_RUN`）。
