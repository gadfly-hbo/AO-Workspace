# 人群运营工作台：清除旧内容并重建项目仓库骨架 — 结果

- 日期：2026-12-05
- 规格：[spec.md](spec.md)（v1 用户 2026-12-05 确认「先清除再重建」；v2 同日追加确认「清除干净，以免agent误读」）
- **结论：已完成。** 工作树内只有 `.git` 和新骨架（16 个文件），仓库内没有旧文档、旧代码、本地归档或清理工具；三项固定检查全部 `PASS`。
- 交付边界：这是骨架仓库。产品能力、真实数据接入、独立复核与 Git 交付均 `NOT_RUN`。

## 1. 结论速览

| ID | 状态 | 说明 |
|---|---|---|
| RB-01 清除范围 | PASS | 清除后仓库根只剩 `.git` 与新骨架 |
| RB-02 清除前保全 | PASS | v1 清除时 67 个未进 Git 的文件先归档核对哈希再删；业务数据派生库确认 DDA 持有原始来源后才删 |
| RB-03 新定位文档 | PASS | AGENTS、README、产品架构、工程规范重写 |
| RB-04 与 DDA 的契约与协作 | PASS | 消费方契约、协作说明、契约检查与 5 条拒绝路径 |
| RB-05 递归边界测试 | PASS | 0 违规；自检通过且样例清理无残留 |
| RB-06 语法检查 | PASS | `compileall` exit 0；工作树内无 `__pycache__` |
| RB-07 `.git` 与 DDA | PASS | HEAD 未变，无 Git 写操作；DDA 未被修改 |
| RB-08 变更记录与证据 | PASS | 见 `evidence/` |
| RB-09 映射契约删除 | PASS | 文件已删，现行文档与测试无残留引用 |
| RB-10 `.local/` 整体删除 | PASS | 264 个文件、36,916,880 B、58 个目录 |
| RB-11 无旧实现指引且检查通过 | PASS | 文档改为「Git 历史中的旧实现不作为现行依据」；三项检查通过 |

证据：[clear-and-restore-record.json](evidence/clear-and-restore-record.json)、[final-tree-manifest.json](evidence/final-tree-manifest.json)

## 2. 清除

清除分两步，均在仓库工作树内进行，`.git` 不动。

**第一步（v1）**：删除 79 个文件、19,050,958 B，移除 43 个空目录。

| 类别 | 文件数 | 处理 |
|---|---:|---|
| 与 Git HEAD 逐字节相同的已跟踪文件 | 8 | 直接删除 |
| 未进入 Git HEAD 的内容 | 67 | 先复制到 `.local/legacy/pre-rebuild-20261205/` 并逐文件核对哈希，再删除 |
| Finder 生成的 `.DS_Store` | 3 | 直接删除 |
| 真实业务数据派生库 | 1 | 见下 |

- **业务数据派生库 `tmp/channel_mock/aow_mock.duckdb`**（14,168,064 B）未归档。删除前核对它的原始来源 `品牌渠道店铺账号等信息表.xlsx` 在 DDA 仍为同哈希：DDA 第三轮接收清单、AO 上一轮的复核证据、DDA 现场文件三方一致。
- 另清掉 `.local/` 中上一轮遗留的 4 个悬空目录符号链接及其空目录链。
- 在此之前，上一轮清理已删除 29,150 个文件。

**第二步（v2，用户追加「清除干净」）**：

- 删除 `docs/contracts/product-input-mapping-v1.md`（27,496 B，SHA256 `d61ef8e8…`）。它在 v1 中曾被原样恢复并保留，用户随后要求清除；数据产品后续重新启动。
- 整体删除 `.local/`：264 个文件、36,916,880 B、58 个目录，其中合成数据原型归档 83 个、迁移 Prompt 归档 5 个、清除前归档 68 个、两轮清理的工具与快照日志 107 个、`.DS_Store` 1 个。
- 联动清理：入口文档、产品架构、协作说明中对映射契约的引用，以及只在该契约中定义的字段名；「需要时从 Git 历史取回旧原型」的指引改为「Git 历史中的旧实现不作为现行依据」；边界测试的必需文件清单同步调整。

**可恢复性**：Git HEAD 跟踪过的旧文件仍留在 Git 历史中（提交 `c900923`），不作为现行依据。未进入 Git 的旧内容已不可恢复，包括上一轮清理的逐文件清单与证据、候选阶段的回执、inbox 回执、`tmp/` 旧脚本、映射契约的候选版本，以及合成数据原型的本地归档副本。

## 3. 重建

新骨架共 16 个文件（含本变更记录与 2 份证据）：

| 路径 | 内容 |
|---|---|
| `AGENTS.md`、`README.md`、`.gitignore` | 人群运营工作台·数据产品开发仓库的入口、状态与边界 |
| `docs/product-architecture.md` | 定位、依赖方向、能力区与 AO 资产（均标注未建设）、DDA 输入依赖、阶段门禁 |
| `docs/engineering-workflow.md` | 范围、角色、变更记录、测试要求、固定检查、数据与 DDA 边界、Git 节奏、完成定义 |
| `docs/collaboration/dda-collaboration.md` | 与 DDA 的职责边界、契约、依赖规则、契约变更流程、运行协作 |
| `contracts/dda-consumption-v1.json` | AO 对 DDA 的消费方契约 |
| `src/ao_workspace/` | DDA 契约消费检查（标准库，不导入 DDA 源码） |
| `tests/consumer/` | 契约兼容与 5 条拒绝路径；递归仓库边界检查（含嵌套违规样例自检） |
| `openspec/README.md` 与本变更目录 | 变更目录约定、规格、结果与证据 |

边界测试相对上一轮的调整：必需文件清单换为新骨架；去掉两条只为清理完成服务的规则（禁 `app/` 目录名、禁旧 nested 目录）；DDA 数据库工程、业务数据、DDA 源码耦合等规则不变。文档写入前运行报 7 个 `REQUIRED_FILE_MISSING`、其余无违规；写入后 `PASS`。

## 4. 固定检查

| 命令 | exit | 结果 |
|---|---:|---|
| `verify_dda_contract.py --contract <DDA 契约>` | 0 | `PASS`；`domain-data-contract` 1.0.0，消费方 1.0.0；18 个公共资产；5 条拒绝路径；`contract-file-only` |
| `verify_repository_boundary.py` | 0 | `PASS`；0 违规；嵌套违规样例 7 类规则全部检出，样例已清理；`.local/` 不存在 |
| `python -m compileall -q src tests` | 0 | 4 个 `.py` 编译通过 |

说明：`python` 不在本机 PATH，三条命令均以 `/usr/bin/python3`（3.9.6）执行；该解释器的字节码缓存写在系统缓存目录，工作树内没有 `__pycache__`。运行契约检查只读取 DDA 的契约 JSON，未向 DDA 写入任何文件。

## 5. Git

`HEAD=c900923`、分支 `main`、未执行任何 Git 写操作。工作树相对 HEAD：116 个已跟踪文件被删除、5 个被改写、6 项未跟踪新增，均未提交，等待用户决定提交方式。

## 6. 明确未执行

| 事项 | 状态 |
|---|---|
| 货渠匹配、推荐与人工决策、执行与结果回收、ModelEvol、产品运行存储、前端 | `NOT_RUN` |
| 真实数据接入与产品端到端验收 | `NOT_RUN` |
| MCP 服务 | `NOT_RUN` |
| 独立复核 | `NOT_RUN` |
| Git 提交、推送、合并 | `NOT_RUN` |
