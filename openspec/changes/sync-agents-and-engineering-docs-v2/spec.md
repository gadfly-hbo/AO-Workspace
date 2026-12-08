# 同步 AO 仓库 AGENTS.md 与核心工程/架构/协作规范至 v2 基线

- **change-id**：`sync-agents-and-engineering-docs-v2`
- **日期**：2026-12-08
- **状态**：已确认并执行（用户原话：“目前AO仓的agents.md及开发规范文档均落后了，进行更新成最新的”，2026-12-08）

## 1. 目标与可观察结果

将 AO 仓库根目录与 `docs/` 下滞后于 2026-12-05 骨架期的入口和规范文档，一次性对齐至 2026-12-08 已确认并提交（`35dbec0`）的 **AO v2 双模一体架构（TypeScript `ao-core` + Pi SDK + 6 Skills + 2 MCP Servers / 15 Tools + 克制 UI 运营白话化双模工作台）**。

### 验收标识

- `DOC-SYNC-01`：`AGENTS.md` 精炼准确，体现当前真实状态（v1/v2 规格与 v2.3 Demo 已确认冻结、Phase 1–4 工程编码未实施）、三上游只读消费（DDA/DKA/DOA）、自研 Agent 产品四原则、通用 Agent 协同工作方式与精确上下文指针（遵循 `writing-for-agents` 单一事实源与无冗余原则）。
- `DOC-SYNC-02`：`docs/engineering-workflow.md` 升级至 v4.0，去除“仅限 Qoder”的旧环境硬编码，补齐 Agent 产品四原则、三方 SDK 零改造约束、v2.3 克制 UI + 运营白话化前端验收门禁，以及 TypeScript / Python 双阶段检查规范。
- `DOC-SYNC-03`：`docs/product-architecture.md` 升级至 v3.0，对齐 AO v2 双模一体架构（智能助手模式默认 ↔ 传统模式 M1–M7）、TypeScript 优先与 Pi 底座、2 MCP Servers（15 Tools）+ 6 Skills、上游三仓（DDA/DKA/DOA）只读消费与 Phase 1–4 路线图，同时明确区隔“已确认规格/原型”与“未实施正式代码”。
- `DOC-SYNC-04`：`docs/collaboration/dda-collaboration.md` 升级至 v2.0，在完整保留 DDA v1 契约硬约束与 5 个必需资产的前提下，补充 `upstream-readonly-mcp` 只读接入方式及与 DKA/DOA 上游三仓的协同边界。
- `DOC-SYNC-05`：`README.md` 与上述文档完全一致，无断链、无过时状态表述，AO 固定校验全部 `PASS`，并完成独立只读复核。

## 2. 范围与不做事项

- **允许修改路径**：
  - `AGENTS.md`
  - `README.md`
  - `docs/engineering-workflow.md`
  - `docs/product-architecture.md`
  - `docs/collaboration/dda-collaboration.md`
  - `openspec/changes/sync-agents-and-engineering-docs-v2/{spec,review,result}.md`
- **不做事项**：不改动任何代码、契约 JSON、v1/v2 PRD 与 Demo、上游三仓及历史 OpenSpec 目录；不运行未经授权的 `git commit` / `git push`。

## 3. 检查计划

1. 核对所有内部 Markdown 相对路径链接有效；
2. 独立只读复核者审查 5 份文档与 `docs/prd/ao-workbench-v2-agent-spec.md`、`contracts/dda-consumption-v1.json` 及 `writing-for-agents` 原则的一致性；
3. 运行 AO 固定三项检查：`verify_dda_contract.py`、`verify_repository_boundary.py`、`python3 -m compileall -q src tests`。
