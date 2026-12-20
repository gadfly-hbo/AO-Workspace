# AO 工程入口

AO（Audience Operation，人群运营能力底座）是人群运营方向的**纯 Headless（MCP + Skill + CLI）数据与决策产品仓库**：通过只读消费上游三仓（DDA 领域数据 / DKA 领域知识 / DOA 领域本体），以 **TypeScript 确定性内核（`ao-core`）+ 双层 MCP（`ao-upstream-readonly` / `ao-runtime`）+ `ao-cli` + 通用 Agent Skills + 本机 `127.0.0.1` 极薄终审与离线 HTML 经营报告** 全面融入 WorkBuddy、千问办公、Codex、Gemini 等通用 Agent 宿主。旧独立双模重 UI（`apps/ao-workbench`）与自建 Pi Host（`packages/ao-host`）已永久归档至 Git 标签 `archive/workbench-and-pi-host-2026-12` 并从活代码树移除。

## 必读入口（按场景查阅）

- **开工、改代码、写测试、发版或改规范前**：读 [工程规范](docs/engineering-workflow.md)
- **新开、改造或验收 Headless / 通用 Agent 模块（WorkBuddy 等 MCP + Skill）前**：读 [Headless 模块开发手册](docs/headless-module-playbook.md)（经验依据见 [老客召回试点复盘](docs/retrospectives/2026-12-18-recall-headless-pilot-retrospective.md)）
- **部署、运维或日常使用老客召回（WorkBuddy / 离线 HTML 报告 / 一键验机脚本）时**：读 [老客召回操作说明书](docs/guides/ao-headless-member-recall-manual.md)
- **做模块设计、拆 Phase 1–4、定工具/Skill 或前端界面前**：读 [产品架构](docs/product-architecture.md) 与 [v2 双模规格书](docs/prd/ao-workbench-v2-agent-spec.md)
- **涉及三仓需求、契约确认、变更反馈、上游资产或跨仓接口前**：读 [与 DDA 及上游三仓的契约与协作](docs/collaboration/dda-collaboration.md)
- **修改前端页面或验收交互原型前**：对照最新冻结基线 [v2.3 双模交互原型](docs/demo/ao-workbench-v2-dual-mode-demo.html)

## 当前状态（2026-12-19）

- **已完成**：**纯 Headless 架构收敛（`#68`）**（旧重 UI 与 Pi Host 归档至 `archive/workbench-and-pi-host-2026-12`）；`ao-core`（M1–M7 + 老客召回确定性内核）、`ao-cli`、`ao-mcp`（上游 10 工具 / 运行态 14 工具）、`ao-recall-decision`（本机 `127.0.0.1:18799` 带外终审与 HTML 报告预览）与 `skills/` 通用模板就绪；**AO-Headless 老客召回一期**（WorkBuddy + 三仓真实联动、L1–L4 闭环、离线 HTML 报告 `#57`）及**方向 C 运维自动化（`#60`–`#63`）**已验收收口。
- **后置 / 待开启**：待 DDA 补齐真实数据后解除 `#14`–`#16` 并启动下一个 AO-Headless 模块；`OptraCall-Aurora` 邮件任务联调。

## 工作方式

**`PM-Agent`（跨仓协作语境下亦称 `AO-PMA`）是角色而非固定单一 Agent**：不同场景下可由 `agy agent`、`qoder-cn agent` 等不同 Agent 工具担任。所有承接该角色的 Agent 均须遵守本仓库规范，在行动前以 **GitHub 最新远端（`origin/main`、Issues、PRs）** 为统一真相源了解仓库最新状态，并将关键裁决、回执与交接留痕至 GitHub 或 `openspec/`（严守零真实业务数据入 Git），保持跨 Agent 必要的互通与防冲突。

主会话作为 **PM-Agent** 承接项目管理：起草规格与 UI Demo，经用户确认后拆解为垂直切片任务发布至 GitHub Issues（可由当前会话或其他 Agent 领取推进），领取后由执行方主会话（工程-Agent）直接实现（不设「实现者」子 agent）、再派发 `SDD·TDD 独立复核者` 子 agent 复核；**Issue 开发完成后不得由执行方自行关闭，须返回 PM-Agent 提交回执核验（首轮有问题返回工程 Agent 修正，二轮交回仍有问题由 PM-Agent 直接接手修正），通过后由 PM-Agent 开 PR 合入 `main`、自动拉齐三端、清理该 Issue 临时工作树与已合入分支并统一关闭 Issue**；满足小改动条件时由主会话直做。流程、角色与多 Agent 互通、Issue 领取与收执关单规则、复核分档与前端门禁见 [工程规范](docs/engineering-workflow.md)。

## 硬约束

1. **真实业务数据不出网、不入 Git／CI。** 原始导出、DuckDB、清洗产物、报表与模型工件不进仓库；AO 不保存原始导出。
2. **单向只读依赖上游三仓。** AO 只通过版本化契约、受控快照或 `upstream-readonly-mcp` 只读消费 DDA / DKA / DOA；不导入上游源码，不执行其 DDL，不读写其领域存储。
3. **不重复建设。** 上游已拥有的底表、来源控制面、清洗入库、公共语义与本体定义不在 AO 重建；缺什么走契约变更。
4. **产品资产留在 AO。** 评分、推荐、适用性质量判定、决策、工单、实验和模型门禁不下沉为上游领域资产。
5. **代理不污染标准层。** 产品输入代理独立命名、记录来源与版本，不回写上游标准字段。
6. **结果可追溯。** 产品输出必须记录上游契约与快照，以及 AO 规则／模型、Skill 与代码版本。
7. **自研 Agent 产品四原则。** Host 管环境；Agent 自主执行；优先复用官方三方 SDK（如 Pi SDK / MCP SDK），未经用户授权不得直接改造或 fork，仅随官方版本受控升级（升级亦需授权）；极致减少人类操作。
8. **前台运营白话化 + 克制 UI。** 面向业务人员的主屏使用运营白话并遵循克制 UI 规范；专业口径、公式与 7 类 Fail-Closed 技术错误码退居折叠明细与轨迹抽屉，保持溯源完整。

## 固定验证

```bash
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```

契约路径也可通过 `DDA_CONTRACT_PATH` 传入。契约检查仅证明结构兼容，不证明真实数据质量或业务价值通过；边界检查递归扫描整个工作树，防止上游数据库工程与业务数据回流 AO。Phase 1 引入 TypeScript 工程后，同步执行 `npm/pnpm` 构建、单测与回归门禁。

## 变更与交付

非平凡变更在 `openspec/changes/<change-id>/` 维护 `spec.md`、`result.md`（及 `review.md`）。结果统一使用 `PASS` / `FAIL` / `NOT_RUN` / `UNKNOWN` / `NOT_PROVED`，工程检查、独立复核、Git 交付和产品验收分别报告。每次 Issue 合并 `main` 并推送至 GitHub 远端后，PM-Agent 须按 [工程规范 §8.1–§8.2](docs/engineering-workflow.md) **自动执行三端同步拉齐（GitHub 远端 / MacBook / Mac mini）并清理该 Issue 对应的临时工作树与已合入分支，完成后再关闭 Issue**（`/git-sync` 保留供临时手动拉齐）。
