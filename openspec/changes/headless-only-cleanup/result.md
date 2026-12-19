# Result: Pure Headless 仓库瘦身清理（Issue #68）

- **Issue**: `#68` (`chore/issue-68-pure-headless-cleanup`)
- **Spec**: [spec.md](spec.md)（`HL-CLEAN-01` ～ `HL-CLEAN-06`）
- **归档标签**: `archive/workbench-and-pi-host-2026-12`（指向 `main @ 82cf89a`，已推送至 `origin`）

## 变更摘要
- **移除目录与文件**：`apps/ao-workbench/`（及 `apps/`）、`packages/ao-host/`、`scripts/macos/`、根目录 3 个 `AO-Workbench.command`、`.pi/`。
- **Playwright 门禁迁移**：`@playwright/test: 1.66.0`（原版本，零升级）移至 `packages/ao-recall-decision/package.json` `devDependencies`，更新 `packages/ao-recall-decision/scripts/verify-ui-gate.mjs` 脱离 `apps/ao-workbench`。
- **MCP 模板泛化迁移**：新建 `skills/mcp-template.json`（`$schema: https://agent-plugins.org/schemas/1.0.0/mcp.schema.json`），更新 `skills/pi-skills.test.ts`、`skills/drill/run-drill.mjs`、`skills/drill/scenarios.test.ts`、`skills/README.md`。
- **根配置与锁文件瘦身**：更新 `pnpm-workspace.yaml`、`package.json`、`vitest.config.ts`，重生成 `pnpm-lock.yaml`（`packages:` 键从 `342 → 221`，`-121` 条；pnpm 安装日志 `+1 -128`；彻底移除 `@earendil-works/pi-*`、`react`、`react-dom`、`@testing-library/*`；零保留包升级；仅 `jsdom@31.2.0` 作为 `vitest` 既有可选 peer 保留在锁文件解析树中）。
- **文档定位更新**：更新 `AGENTS.md`、`README.md`、`docs/product-architecture.md` 为纯 Headless 定位并标注归档标签；未修改 `docs/engineering-workflow.md`；保留 `docs/prd/`、`docs/demo/`、`openspec/changes/`。

## 验证结果
| 检查项 | 命令 | 状态 | 摘要 |
|---|---|---|---|
| 归档标签 | `git push origin archive/workbench-and-pi-host-2026-12` | `PASS` | 指向 `82cf89a` |
| Typecheck + Build | `pnpm typecheck && pnpm build` | `PASS` | 退出码 0 |
| 全仓单测 | `pnpm test` | `PASS` | 73/73 文件，2031 passed / 5 skipped |
| Smoke | `pnpm smoke` | `PASS` | `ao-core` / `ao-mcp` (10 & 14) / `ao-cli` / `ao-recall-decision` 全部 OK |
| 极薄终审页 UI 门禁 | `node packages/ao-recall-decision/scripts/verify-ui-gate.mjs` | `PASS` | 3 视口 + 批准/驳回全链路零错误 |
| 覆盖率观察 | `pnpm test:coverage` | `INFO` | 全局 branches 从 `85.11%` 升至 `86.05%`（仍低于既有 90% 阈值，非本切片引入） |
| 仓库边界与编译 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py && python3 -m compileall -q src tests` | `PASS` | 0 violations，扫描文件数从 `26,389` 降至 **`6,846`**（减少约 74%） |
| 既有演练脚本记录 | `node skills/drill/run-drill.mjs` | `FAIL`（既有问题） | 因 `#36`–`#57` 后 `upstream-readonly-mcp` bin 默认暴露 10 工具而旧演练脚本断言严格等于 7 工具所致；与本次 `#68` 路径迁移无关，未私自弱化断言 |
| 独立复核 | `SDD-TDD-Reviewer` | `PASS` | 首轮全量复核 `PASS`（F-1～F-5 均为非阻塞备注，见 [review.md](review.md)） |
