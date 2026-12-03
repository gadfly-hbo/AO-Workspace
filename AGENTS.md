# AO-Workspace 工程入口

人群运营方向的**数据底座**工程仓库（Audience Operation Workspace）。当前阶段：数据底层建设——以真实导出样本为依据建设底表、清洗入库、只读 MCP 与语义资产，再进入匹配与模型阶段。

**开始任何任务、修改规范或准备交付前，先读 [工程规范](docs/engineering-workflow.md)。** 工程规范是开发流程的唯一详细来源，本文件只放入口与指针，不复制完整规则。涉及产品方向、范围与建设阶段时，再读 [数据底层建设方案](<docs/Audience Operation Workspace 数据底层建设方案.md>)。

## 当前范围

产品方向与首版边界见[数据底层建设方案](<docs/Audience Operation Workspace 数据底层建设方案.md>)。开发按 **0-1 → 0-2 → 0-3 → 1 → 2 → 3 → 4** 阶段推进，**未过门禁不进入下一阶段**（门禁条件见[规范 §4.6](docs/engineering-workflow.md#46-阶段门禁)）。

当前进度（2026-12-02）：阶段 0-1 进行中。

- 已完成：商品域 13 张表 DDL（`001`）、渠道域 5 张表 DDL（`002`）、来源值域约束放宽（`003`）、两个只读核验脚本（实测 PASS，全库 18 表 `COUNT(*)=0`）
- 未完成：清洗入库程序、`aow-data-ingestion` Skill、只读 MCP、语义资产

## 四点产品原则

**Host 管环境、Agent 自主执行、优先复用第三方已有能力、减少人的操作。**

本项目语境：Host 管本地进程、文件权限、`data/` 目录位置、端口与凭据、产物持久化，不代业务判断；Agent 自主选方法与工具；优先复用 DuckDB 等成熟能力与用户提供的真实样本；正常使用不应要求用户手工清洗、逐条审批普通读取或维护配置。

**未经用户授权不允许改造第三方资产本体**，只允许随官方版本升级（升级也要用户授权）。

准备或修改规格、底表、开发及验收时，必须按[规范 §5.3](docs/engineering-workflow.md#53-专项最终检查)的专项最终检查核对实际职责、复用依据和最少用户操作路径。

## 四条硬约束

违反任一条即视为缺陷，不得以「先跑起来」放宽。

1. **真实业务数据不出网、不入库**。原始导出、清洗产物、报表与模型工件一律留在本机；仓库只留 DDL、代码、配置、映射、测试与文档。详见[规范 §7](docs/engineering-workflow.md#7-数据不出网与副作用)。
2. **底表结构零漂移**。`foundation/sql/` 是结构的唯一来源；改 DDL 必须同步 `foundation/tests/` 的核验期望值，二者同属一次变更。详见[规范 §9.1](docs/engineering-workflow.md#91-表结构零漂移)。
3. **来源值域单一权威**。`control/source_registry.yaml` 是 `source_kind` 值域的唯一权威文件；元数据表不再有硬编码 CHECK，不在代码或 SQL 里另写枚举。详见[规范 §8.2](docs/engineering-workflow.md#82-来源值域单一权威)。
4. **核验脚本只读**。核验只读元数据与 `COUNT(*)`，不写库、不放宽断言；断言为通过而放松即视为缺陷。复核隔离副本**只复制源码与配置，不复制 `data/`**，用迁移重建空库。详见[规范 §8.3](docs/engineering-workflow.md#83-只读核验脚本)与[§5.1](docs/engineering-workflow.md#51-独立复核)。

## 变更记录

每项非平凡变更在 `openspec/changes/<change-id>/` 维护 `spec.md` 与 `result.md`；目录约定见 [openspec/README.md](openspec/README.md)。简单范围闭合的修复可不另建 spec，但要在适用原记录中留下复现、修正与验证。

开发前按[规范 §4.5](docs/engineering-workflow.md#45-任务目标执行清单与范围管理)列出任务目标执行清单，执行中逐项更新并据此处理新发现的问题。

## 交付纪律

- 日常在已有 Git 授权内按需提交、推送工作分支；完整变更收尾时集中一个 PR、独立复核、适用检查和获授权的 squash 合并
- **最终独立复核不可由作者自评代替**；复核者须未参与候选任何部分
- 工程检查、独立复核、Git 推送、产品验收分别报告，任何一项不自动代替另一项
- 结果状态用 `PASS` / `FAIL` / `NOT_RUN` / `UNKNOWN` / `NOT_PROVED`，禁止把未运行或局部通过表述为整体通过

详见[规范 §5](docs/engineering-workflow.md#5-独立复核与工程完成)与[§6](docs/engineering-workflow.md#6-git-与-ci-的精简节奏)。

## Agent 分工与路由

- **PM Agent（主 agent）**：只做规格起草、任务分解与发单、进度跟踪、组织独立复核与验收；不代为实现，不自我复核。写入范围限于 `AGENTS.md`、`README.md`、`docs/`、`openspec/` 等文档路径，不写实现代码、DDL 与控制面配置
- **执行 Agent＝Qoder 本体**：实现任务直接发单给 Qoder，**不再路由到其 `SDD·TDD 实现者` 子 agent**；Qoder 按规格实施、验证并回执
- **独立复核 Agent＝Qoder 的 `SDD·TDD 独立复核者` 子 agent**：Qoder 完成实施后，调用其对固定候选做独立复核；复核在独立、聚焦的上下文中进行，复核者不得参与候选任何部分的实现，源文件只读、临时文件只写 `.local/`
- 复核不得用内置 general-purpose / Explore 顶替独立复核者；PM 与 Qoder 的自检、接口互查均不替代独立复核
- **派单方式**：PM→Qoder 的所有派单与交流信息一律标准 prompt 成稿、由用户转交，Qoder 回执经用户带回，零散表述不构成派单；prompt 要素与必要性说明见[规范 §2.1 派单方式](docs/engineering-workflow.md#21-派单方式)（单一权威）
- 各 Agent（含 Qoder 本体与复核子代理）开工前先读本文件与工程规范；项目规则优先于子代理内置指令
