# OpenSpec: Pure Headless 仓库瘦身清理（Issue #68）

- **Issue**: `#68` (`chore/issue-68-pure-headless-cleanup`)
- **状态**: `已确认冻结（用户 2026-12-19 确认「现在就做掉」）`
- **归档标签**: `archive/workbench-and-pi-host-2026-12`（指向 `main @ 82cf89a`，永久保留历史双模 UI、`ao-host` 与 `.pi`）
- **决策依据**: 全面放弃独立重 UI 与自建 Pi Agent，全面转向通用 Agent（WorkBuddy / 千问办公 / Codex / Gemini 等）+ 纯 Headless（`ao-core` + 双层 MCP + CLI + Skills + 本机 `127.0.0.1` 极薄终审页与离线 HTML 报告）。

## 验收标识
- `HL-CLEAN-01`：已在 `main @ 82cf89a` 创建并推送永久归档标签 `archive/workbench-and-pi-host-2026-12`。
- `HL-CLEAN-02`：活代码树已移除 `apps/`（含 `apps/ao-workbench/`）、`packages/ao-host/`、`scripts/macos/`、根目录 3 个 `AO-Workbench.command` 与 `.pi/`。
- `HL-CLEAN-03`：`packages/ao-recall-decision` 的 Playwright UI 门禁迁移至自身 `devDependencies`（`@playwright/test: 1.66.0`，不升级版本），不再依赖 `apps/ao-workbench`，且实跑门禁 `PASS`。
- `HL-CLEAN-04`：`.pi/mcp.json` 泛化迁移至 `skills/mcp-template.json`（`$schema: https://agent-plugins.org/schemas/1.0.0/mcp.schema.json`），`skills/` 校验测试、演练运行器与 `skills/README.md` 同步更新并全绿。
- `HL-CLEAN-05`：根 `pnpm-workspace.yaml`、`package.json`、`vitest.config.ts` 与 `pnpm-lock.yaml` 已剔除 `apps/*`、`@ao/host`、`@earendil-works/pi-*`、`react`、`jsdom`、`@testing-library/*`、`allowBuilds.protobufjs` 与 `check:sdk-boundary`；未升级任何保留依赖。
- `HL-CLEAN-06`：`AGENTS.md`、`README.md`、`docs/product-architecture.md` 已同步更新为纯 Headless 定位并标注归档标签；`docs/engineering-workflow.md` 未修改；`docs/prd/`、`docs/demo/`、`openspec/changes/` 保留作静态参考。

## 不做事项
- 不修改 `docs/engineering-workflow.md`。
- 不修改 `packages/ao-core`、`packages/ao-mcp`、`packages/ao-cli`、`packages/ao-recall-decision/src` 的业务逻辑与契约。
- 不升级任何三方依赖版本。
- 不引入任何真实业务数据或个人路径硬编码。

## 验证计划
```bash
pnpm typecheck && pnpm build && pnpm test && pnpm smoke
pnpm test:coverage
node packages/ao-recall-decision/scripts/verify-ui-gate.mjs
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py && python3 -m compileall -q src tests
```
