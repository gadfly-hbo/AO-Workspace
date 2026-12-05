# AO 工程入口

AO（Audience Operation Workbench，人群运营工作台）是人群运营方向的**数据产品开发项目仓库**：基于 Domain-Data-Assets（DDA）发布的可信领域资产，建设货渠匹配、运营决策与 ModelEvol 能力。

AO 不建设领域数据库，也不保存原始业务数据。底表、来源控制面、清洗入库、公共语义、基础质量与血缘归 DDA 独立建设与发布；AO 与 DDA 之间只有契约与协作关系。

开始任何任务前先读：

1. [工程规范](docs/engineering-workflow.md)
2. [产品架构](docs/product-architecture.md)
3. [与 DDA 的契约与协作](docs/collaboration/dda-collaboration.md)

## 当前状态

- 本仓库于 2026-12-05 清除旧内容后重新搭建，目前是骨架：只有契约、规范、消费方检查与测试、变更记录。
- 匹配、推荐、决策、ModelEvol、产品运行存储与前端均未实施；真实数据端到端与产品验收未完成。数据产品后续另行启动。
- Git 历史中的旧数据库工程与合成数据原型已清除，不作为现行依据。

## 工作方式

全部工作在 Qoder 内完成。主会话承接项目管理：起草规格，经用户确认后派发 `SDD·TDD 实现者` 子 agent 实现，再派发 `SDD·TDD 独立复核者` 子 agent 复核；小改动由主会话直接完成。细则见[工程规范](docs/engineering-workflow.md)。

## 硬约束

1. **真实业务数据不出网、不入 Git／CI。** 原始导出、DuckDB、清洗产物、报表与模型工件不进仓库；AO 不保存原始导出。
2. **单向依赖。** AO 只通过版本化契约、只读接口或受控快照消费 DDA；不导入 DDA 源码，不执行其 DDL，不读写其领域库。
3. **不重复建设。** DDA 已拥有的底表、来源控制面、清洗入库和公共语义不在 AO 重建；缺什么走契约变更。
4. **产品资产留在 AO。** 评分、推荐、产品适用性质量、决策、实验和模型门禁不下沉为 DDA 领域资产。
5. **代理不污染标准层。** 产品输入代理独立命名、记录来源与版本，不回写 DDA 标准字段。
6. **结果可追溯。** 产品输出必须记录 DDA 契约与快照，以及 AO 规则／模型和代码版本。
7. **产品驱动。** 数据需求从真实业务动作和最小可信闭环提出，不因假想需求要求 DDA 预建资产。

## 验证

```bash
PYTHONPATH=src python tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python tests/consumer/verify_repository_boundary.py
python -m compileall -q src tests
```

契约路径也可通过 `DDA_CONTRACT_PATH` 传入。契约检查只证明结构兼容，不证明真实数据质量、产品端到端或业务价值通过；边界检查递归扫描整个工作树，防止 DDA 数据库工程与业务数据回流 AO。

## 变更与交付

非平凡变更在 `openspec/changes/<change-id>/` 维护规格与结果。涉及 DDA 公共输入需求时，AO 维护消费方契约与适用性验收，DDA 独立维护提供方实现；不得跨仓库静默修改共享语义。

结果使用 `PASS` / `FAIL` / `NOT_RUN` / `UNKNOWN` / `NOT_PROVED`。工程检查、独立复核、Git 交付和产品验收分别报告。
