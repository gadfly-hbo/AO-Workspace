# 与 DDA 及上游三仓的契约与协作

版本 v2.0 · 2026-12-08

AO（Audience Operation Workbench）与上游三仓——**DDA（Domain-Data-Assets，领域数据）**、**DKA（Domain-Knowledge-Assets，领域知识）**、**DOA（Domain-Ontology-Assets，领域本体）**——是完全独立的仓库。AO 只通过版本化契约、受控快照与只读 MCP 接口消费上游资产，不共享源码，不互相读写存储。

## 1. 职责边界

| 事项 | 归属 |
|---|---|
| 领域底表、DDL、来源控制面、清洗入库、ODS／标准层、公共语义、基础质量、血缘 | DDA |
| 公共数据契约 `domain-data-contract` 及其版本与发布 | DDA |
| 行业零售方法论、品类知识库与运营规则知识资产 | DKA |
| 领域本体定义、SHACL 校验约束与 5 渠道 FABE 组装契约 | DOA |
| 只读聚合封装 `upstream-readonly-mcp`（7 Tools）与运行态 `ao-runtime-mcp`（8 Tools） | AO |
| 产品指标、匹配评分、适用性判定（可信/缺失/单平台/异常）、推荐、人工决策、工单、复盘与模型门禁 | AO |
| 产品输入代理及其版本、适用边界与退出条件 | AO |
| 产品运行态存储（独立于上游的迁移与写权限） | AO |
| 共享字段、标签、指标口径与破坏性变更 | 上游与 AO 双方共同裁决 |
| 将 AO 产品侧资产公共化 | 经 DDA 独立发布门禁；AO 提供模型、输入快照与误差证据 |

## 2. DDA 消费契约（v1 权威清单）

- **DDA 发布**：`domain-data-contract` 契约 JSON，包含 `contract_id`、`version`、`status`、`access`、公共 `assets` 与 `non_public_tables`。
- **AO 消费方契约**：[contracts/dda-consumption-v1.json](../../contracts/dda-consumption-v1.json)，固定 `contract_id`、`supported_major`、`required_access.read_only` 与 `required_assets`。
- **AO 消费检查**只读取契约 JSON，不导入 DDA Python 包。要求：契约 ID 一致、主版本一致、状态为 `active`、只读、资产清单完整无重复、必需资产齐备、不含 ODS／接入元数据表、公共资产与非公开表无交集；任一不满足即拒绝。
- 当前 v1：18 个公共资产（商品 5、渠道 4、人群 9），10 张 ODS／接入元数据表不公开。AO 必需其中 5 个：`product_style`、`product_attr_snapshot`、`channel_account`、`portrait_context`、`audience_portrait_fact`。
- 契约文件路径通过 `--contract` 或 `DDA_CONTRACT_PATH` 注入，源码不写死本机路径。

## 3. 依赖与接入规则

1. **严格单向依赖**：只能是 `AO → DDA / DKA / DOA`。上游三仓不导入 AO 源码，不读取 AO 运行态存储。
2. **只读协议接入**：AO 在运行期通过 `upstream-readonly-mcp` 只读访问 DDA / DKA / DOA 的受控快照或只读接口；任何写入、审批、工单与校准均落在 AO 自有的 `ao-runtime-mcp` 与运行态存储。
3. **不重复建设**：不复制上游 DDL、来源白名单、清洗代码或本体定义；上游已拥有的资产不在 AO 重建。
4. **结构兼容 ≠ 数据可用**：契约检查通过只证明结构兼容；真实运行必须附带数据快照、加工版本、质量结果与血缘，由 AO 独立判定是否允许选品。
5. **独立演进**：调整 AO 评分规则、Skill 编排或前端展示无需上游发版，除非输入契约发生变化。

## 4. 契约变更流程

1. **AO 新增上游需求**：先在 AO 侧更新消费方契约并写清真实业务动作与最小可信闭环，再向上游提出；不因假想需求要求上游预建资产。
2. **上游新增或变更公共资产**：上游提供方测试与 AO 消费方测试分别通过后再升级消费版本。
3. **直接拒绝的情形**：主版本不兼容、必需资产缺失、允许写入、资产重复、公开 ODS／接入元数据表。
4. **破坏性变更**：由双方共同裁决；AO 侧适配经独立复核与产品验收后再切换。
5. 严禁跨仓库静默修改共享语义。

## 5. 运行协作与溯源

- 上游快照至少携带：契约版本、快照标识、加工版本、质量结果与血缘。
- AO 产品输出（含智能助手回复、匹配结论、工单与复盘记录）必须记录所用上游契约与快照，以及 AO 规则／模型、Skill 与代码版本。
- 跨仓库任务协作通过各自的变更记录（OpenSpec）与契约交付物对齐，不要求多仓同机部署或共享代码目录。

## 6. 各自不做的事

- **AO 不做**：不保存原始导出、DuckDB、清洗产物；不建来源登记；不另立领域标准层或本体权威。
- **上游三仓不做**：不读取 AO 运行态存储，不定义匹配分、采纳率等产品指标，不承接 AO 的人工审批与工单流程。
