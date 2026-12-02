# AO-Workspace · Audience Operation Workspace

面向**人群运营**方向的工程仓库。当前仓库处于**初始化阶段**：已建立目录边界与工程骨架，数据底层（DDL、清洗、入库、MCP、Skill）尚未实现。

## 目录结构

| 目录 | 职责 | 当前状态 |
| --- | --- | --- |
| `docs/` | 方案与设计文档，含《Audience Operation Workspace 数据底层建设方案》 | 已有 1 份方案文档 |
| `control/` | 控制面配置与运行参数（模板） | 目录占位，尚未填写 |
| `data/raw/` | 原始数据落地目录（真实数据不入库） | 目录占位，尚未接入数据 |
| `foundation/sql/` | 数据底层 DDL 与视图定义 | 目录占位，尚未编写 |
| `foundation/src/` | 清洗、标准化与入库代码（Python） | 目录占位，尚未编写 |
| `foundation/mcp/` | MCP 服务封装 | 目录占位，尚未编写 |
| `foundation/tests/` | 数据底层测试 | 目录占位，尚未编写 |
| `skills/aow-data-ingestion/` | 入库 Skill | 目录占位，尚未实现 |
| `Audience Operation Workspace/app/` | 已有 React 前端产品原型（保留原位） | 可运行的既有 Demo |

> 另一个参考原型 `aow-html-frontend/` 已由使用者手动清除，不再纳入本仓库。

## 当前进度说明

- 已完成：仓库初始化、工程目录划分、方案文档归档、Git 远端同步。
- 未完成：数据库建表、数据清洗程序、数据入库流程、MCP 服务、入库 Skill、模型训练。
- 前端 Demo 尚未与真实数据打通，不构成完整业务闭环。

## 说明

- 真实原始数据、凭据与导出结果一律不提交仓库，规则见根目录 `.gitignore`。
- 前端 Demo 的依赖目录（`node_modules/`）与构建产物（`dist/`）不入库。