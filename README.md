# AO-Workspace · Audience Operation Workspace

面向**人群运营**方向的数据底座工程仓库：以真实导出样本为依据建设 DuckDB 底表、确定性清洗入库、只读 MCP 与语义资产，再进入匹配与模型阶段。

## 入口

- **工程入口与当前进度**：[AGENTS.md](AGENTS.md)——当前范围与进度、产品原则、硬约束、交付纪律与 Agent 分工
- **开发流程规范**：[docs/engineering-workflow.md](docs/engineering-workflow.md)——开发流程的唯一详细来源
- **产品方向与阶段门禁**：[数据底层建设方案](<docs/Audience Operation Workspace 数据底层建设方案.md>)

当前进度以 AGENTS.md 为唯一来源，本文件不另维护进度状态。

## 目录结构

| 目录 | 职责 |
| --- | --- |
| `docs/` | 方案、设计与数据溯源评估文档 |
| `control/` | 控制面配置（`source_registry.yaml` 为来源值域唯一权威） |
| `data/raw/` | 原始数据只读归档目录（真实数据不入库） |
| `foundation/sql/` | 底表 DDL 迁移（结构的唯一来源，只增不改） |
| `foundation/src/` | 清洗、标准化与入库代码（Python） |
| `foundation/mcp/` | 只读 MCP 服务封装 |
| `foundation/tests/` | 只读核验脚本与数据底层测试 |
| `skills/aow-data-ingestion/` | 入库 Skill |
| `openspec/` | 变更记录（spec / result / 独立复核） |
| `Audience Operation Workspace/app/` | 既有 React 前端产品原型（保留原位，未与真实数据打通） |

## 数据边界

真实原始数据、清洗产物、报表、模型工件、DuckDB 库文件与凭据一律不提交仓库，规则见根目录 `.gitignore` 与[工程规范 §7](docs/engineering-workflow.md#7-数据不出网与副作用)；`.gitignore` 是第一道防线，不替代提交前的内容审查。前端 `node_modules/` 与 `dist/` 不入库。
