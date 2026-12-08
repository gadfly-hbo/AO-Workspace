# AO · 人群运营工作台（Audience Operation Workbench）

人群运营方向的**双模一体数据与 Agent 产品仓库**：只读消费上游三仓（DDA 领域数据 / DKA 领域知识 / DOA 领域本体），基于 **TypeScript 优先内核（`ao-core`）+ Pi SDK + 6 Skills + 2 MCP Servers（15 Tools）** 提供货渠匹配、运营决策、执行工单与效果校准能力，支持「智能助手模式（默认）↔ 传统模式（M1–M7）」实时同步切换。

## 当前状态（2026-12-08）

- **已确认冻结**：v1 传统模式 PRD 与原型（`e82ebfa`）；v2 双模规格书与 v2.3 克制 UI 运营白话化双模交互原型（`35dbec0`）；DDA v1 消费方契约与仓库边界检查。
- **尚未实施**：Phase 1–4 正式工程代码（TypeScript `ao-core`、CLI、`upstream-readonly-mcp`、`ao-runtime-mcp`、6 个 Pi Skills、产品运行存储、正式双模前端）；真实数据端到端与生产验收未完成。

## 与上游三仓的关系

DDA、DKA、DOA 独立建设领域数据、知识与本体资产。AO 以 [contracts/dda-consumption-v1.json](contracts/dda-consumption-v1.json) 固定对 DDA 的主版本与必需资产依赖，运行期经由只读 MCP 消费上游受控快照，不保存原始业务数据，不重建上游已有资产。详情见 [与 DDA 及上游三仓的契约与协作](docs/collaboration/dda-collaboration.md)。

## 入口

- [AGENTS.md](AGENTS.md)：工程入口、硬约束、上下文指针与固定验证命令
- [工程规范](docs/engineering-workflow.md)：开发流程、Agent 产品四原则、克制 UI 与运营白话门禁
- [产品架构](docs/product-architecture.md)：双模拓扑、M1–M7 能力矩阵与 Phase 1–4 路线图
- [v2 双模规格书](docs/prd/ao-workbench-v2-agent-spec.md)：TypeScript 内核、15 MCP Tools、6 Skills 与 7 类 Fail-Closed 门禁详设
- [v2.3 双模交互原型](docs/demo/ao-workbench-v2-dual-mode-demo.html)：已确认的离线高保真交互 Demo
- [与 DDA 及上游三仓的契约与协作](docs/collaboration/dda-collaboration.md)

## 目录

| 路径 | 职责 |
|---|---|
| `contracts/` | AO 对 DDA 的消费方契约 |
| `docs/prd/` | v1 传统模式 PRD 与 v2 双模规格书 |
| `docs/demo/` | v1 与 v2.3 离线可运行高保真交互原型 |
| `docs/` | 工程规范、产品架构、上游三仓协作规范 |
| `src/ao_workspace/` | 现有 Python 消费方契约检查代码（Phase 1 起新增 TypeScript 工程） |
| `tests/consumer/` | 契约兼容、拒绝路径与仓库边界测试 |
| `openspec/` | 变更规格、独立复核与验收结果记录 |

## 验证

```bash
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```
