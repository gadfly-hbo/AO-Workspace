# AO · 人群运营工作台（Audience Operation Workbench）

人群运营方向的数据产品开发项目：把 Domain-Data-Assets（DDA）发布的可信领域资产，做成货渠匹配、运营决策与 ModelEvol 能力，回答「哪款货适合投到哪个渠道、店铺和人群，为什么，推荐之后实际做了什么、结果如何」。

## 当前状态

- 骨架仓库（2026-12-05 清除旧内容后重建）：只有契约、规范、消费方检查与测试、变更记录。
- 未实施：货渠匹配、推荐与人工决策、执行与结果回收、ModelEvol、产品运行存储、前端；真实数据端到端与产品验收未完成。数据产品后续另行启动。

## 与 DDA 的关系

DDA 独立建设领域数据并发布 `domain-data-contract`。AO 以 [contracts/dda-consumption-v1.json](contracts/dda-consumption-v1.json) 固定所依赖的主版本与必需资产，只读消费；不保存原始数据，不重建 DDA 已拥有的东西。职责边界、依赖规则与契约变更流程见 [与 DDA 的契约与协作](docs/collaboration/dda-collaboration.md)。

## 入口

- [AGENTS.md](AGENTS.md)：当前范围、硬约束与验证命令
- [工程规范](docs/engineering-workflow.md)
- [产品架构](docs/product-architecture.md)
- [与 DDA 的契约与协作](docs/collaboration/dda-collaboration.md)

## 目录

| 路径 | 职责 |
|---|---|
| `contracts/` | AO 对 DDA 的消费方契约 |
| `docs/` | 产品架构、工程规范、与 DDA 的协作 |
| `src/ao_workspace/` | 产品工程代码；当前只有 DDA 契约消费检查 |
| `tests/consumer/` | 契约兼容、拒绝路径与仓库边界测试 |
| `openspec/` | 变更规格、结果与证据 |

## 验证

```bash
PYTHONPATH=src python tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python tests/consumer/verify_repository_boundary.py
python -m compileall -q src tests
```
