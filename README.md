# AO · 人群运营 Headless 能力底座（Audience Operation）

人群运营方向的**纯 Headless（MCP + Skill + CLI）数据与决策产品仓库**：单向只读消费上游三仓（DDA 领域数据 / DKA 领域知识 / DOA 领域本体），以 **TypeScript 确定性内核（`ao-core`）+ 双层 MCP（`ao-upstream-readonly` / `ao-runtime`）+ `ao-cli` + 通用 Agent Skills + 本机 `127.0.0.1` 极薄终审与离线 HTML 经营报告** 全面融入 WorkBuddy、千问办公、Codex、Gemini 等通用 Agent 宿主。

> **架构演进说明（2026-12-19，`#68`）**：原独立双模重 UI（`apps/ao-workbench`）、自建 Pi Host（`packages/ao-host`）、`.pi/` 与桌面 `.command` 启动器已全面弃用，并永久归档至 Git 标签 `archive/workbench-and-pi-host-2026-12`，不再出现在活代码树中。

## 当前状态（2026-12-19）

- **纯 Headless 核心底座**：`packages/ao-core`、`packages/ao-mcp`（上游 10 工具 / 运行态 14 工具）、`packages/ao-cli`、`packages/ao-recall-decision`（本机 `127.0.0.1:18799` 带外终审与 HTML 报告只读预览）、`skills/`（含通用 `skills/mcp-template.json`）与 `scripts/headless/`（托管、同步体检、三端只读验机）。
- **已收口试点**：**AO-Headless 老客召回一期**（WorkBuddy + DDA/DKA/DOA 三仓真实联动、L1–L4 闭环、离线 HTML 报告 `#57`）及**运维自动化方向 C（`#60`–`#63`）**。
- **待开启**：待上游 DDA 数据补齐后推进下一个 AO-Headless 模块（含 `#14`–`#16` 解阻）。

## 核心入口

- [AGENTS.md](AGENTS.md)：工程入口、硬约束、上下文指针与固定验证命令
- [老客召回操作说明书](docs/guides/ao-headless-member-recall-manual.md)：部署、运维、HTML 报告预览与一键验机指南
- [Headless 模块开发手册](docs/headless-module-playbook.md)：新模块 / 新宿主 R0–R5 研发与验收规范
- [工程规范](docs/engineering-workflow.md)：开发流程、Agent 产品四原则与门禁
- [产品架构](docs/product-architecture.md)：Pure Headless 拓扑与上游三仓边界
- [与 DDA 及上游三仓的契约与协作](docs/collaboration/dda-collaboration.md)

## 目录结构

| 路径 | 职责 |
|---|---|
| `packages/ao-core/` | TypeScript 确定性业务内核（M1–M7 + 老客召回）、7 类 Fail-Closed 门禁与 SQLite 运行态存储 |
| `packages/ao-mcp/` | 双层 MCP Server：`upstream-readonly-mcp`（10 工具）与 `ao-runtime-mcp`（14 工具） |
| `packages/ao-cli/` | 与 MCP 1:1 契约等价的 `ao` 命令行入口 |
| `packages/ao-recall-decision/` | 本机 `127.0.0.1:18799` 极薄人工终审与离线 HTML 报告只读预览服务 |
| `skills/` | 通用 Agent Skill 包、演练脚本与 `skills/mcp-template.json` 注册模板 |
| `scripts/headless/` | 运维自动化脚本（`decision-service`、`host-sync-doctor`、`verify-fleet`） |
| `contracts/` | AO 对 DDA 的版本化消费方契约 |
| `docs/` | 操作手册、Headless 开发手册、工程规范、历史 PRD/原型静态参考与复盘 |
| `src/ao_workspace/`、`tests/consumer/` | Python 契约兼容与仓库边界治理门禁 |
| `openspec/` | 变更规格、独立复核与验收结果记录 |

## 常用验证与运维命令

```bash
pnpm typecheck && pnpm build && pnpm test && pnpm smoke
pnpm headless:doctor --json
pnpm headless:verify-fleet --with-real-check
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```
