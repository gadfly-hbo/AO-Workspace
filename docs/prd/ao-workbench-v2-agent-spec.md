# AO 人群运营工作台 v2（双模一体 · TypeScript 内核 + Pi + Skill + MCP）产品与技术架构规格书

- **产品名称**：AO 人群运营工作台 v2（Audience-Operation-Workspace · Dual-Mode Workbench）
- **文档版本**：v2.0（Agent + 传统双模一体架构定案版）
- **发布日期**：2026-12-07
- **文档状态**：已确认立项基线（对应变更规格 `openspec/changes/ao-v2-dual-mode-pi-skill-mcp/spec.md`）
- **权威依据与继承关系**：
  1. 业务需求与 7 大模块红线 100% 沿用《AO 人群运营工作台产品功能架构讨论稿（v2.0 · 评审定案版）》（2026-12-07）及 v1 PRD 基线 [`docs/prd/ao-workbench-prd-v2.0.md`](ao-workbench-prd-v2.0.md)（本文不重复抄录 v1 全量字段公式与界面细则，仅定义 v2 架构升级、双模融合与 Skill + MCP + Pi 工程契约）；
  2. 上游三仓边界与只读红线严格遵守《DDA—DKA—DOA 三仓边界与契约规范（v1.1）》与 `Domain-Data-Assets/mcp/README.md`；
  3. Pi SDK 零改造接入范式对齐 `Archive/OptraCall/src/agent/sdk.ts` 与 `runtime.ts`（官方 `@earendil-works/pi-coding-agent` + `@earendil-works/pi-mcp` + `@modelcontextprotocol/sdk`）；
  4. 双模界面设计令牌严格对齐 `~/.agents/ui-design/DESIGN.md`（OptraPulse OKLCH 设计体系）与 `fixing-accessibility` 无障碍标准。

---

## 第 1 章 演进背景、产品四原则与一核四壳架构

### 1.1 v1 与 v2 的继承与交互范式升级

AO v1（`docs/prd/ao-workbench-prd-v2.0.md`）将 PLS × MAP × FABE 方法论完整收敛为 M1–M7 七大轻薄数据产品模块。但在实际服饰品牌运营高频作业中，运营人员仍需在 7 个模块间反复切换、手动筛选实体与商品、逐项触发体检并核对门禁，人工点选操作链路依然偏长。

AO v2 在**业务需求、计算口径、7 大模块红线与四层解耦边界 100% 保持不变**的前提下，将交互与工程架构升级为 **「Agent 模式（默认落点） + 传统工作台模式（M1–M7）」双模一体**：

| 维度 | AO v1（传统点选式数据产品） | AO v2（双模一体 · TypeScript 内核 + Pi + Skill + MCP） |
| :--- | :--- | :--- |
| **核心业务需求** | M1–M7 七大模块、PLS × MAP × FABE、7 类硬门禁 | **100% 沿用**，零删减、零放宽门禁 |
| **主要交互范式** | 人在 M1→M7 页面间手动点选、筛选与表单提交 | **默认落点为 Agent 模式**：人用一句话描述意图，Pi 自主编排 Skill + MCP 跑完链路，仅在 4 类高风险审批节点停顿让人拍板；同时保留顶栏一键切换至传统 M1–M7 视图 |
| **数据底座消费** | 后台服务直读 DDA/DKA/DOA 契约 | 封装为只读 **`upstream-readonly-mcp`**（未来无缝切换至三仓原生 MCP），AO 自身能力封装为 **`ao-runtime-mcp`** |
| **内核与分发形态** | 单一 Web 应用 | **TypeScript 优先「一核四壳」**：同一套 `ao-core` 同时服务 ① `ao` CLI、② 双层 MCP Server、③ 6 个独立可安装的 Pi Skill 包、④ `@ao/core` SDK + 双模 Web 工作台 |
| **状态一致性** | 单前端页面状态 | 双模共享同一份外部化 `AO Runtime Store` 与事件总线，任一模式的审批/放行/签发/调拨即时同步至另一模式 |

### 1.2 对齐用户自研 Agent 产品通用四原则

AO v2 全栈架构逐条落地用户自研 Agent 产品的四条硬性原则：

1. **Host 管环境（Host Owns Environment）**：所有敏感配置（LLM API Key、模型路由、`AO_RUNTIME_DB_PATH`、`DDA_CONTRACT_PATH`、`DDA_SNAPSHOT_PATH`、`DKA_ROOT`、`DOA_ROOT`、外部预测模型 Endpoint）、目录边界与沙箱隔离全部由 `AoPiHost` 在进程级托管；ModelRuntime 禁用磁盘持久化凭据，响应流与工具日志实施滑动窗口密钥脱敏，Agent 无权越界读取宿主机任意文件或写回三仓。
2. **Agent 自主执行（Agent Executes Autonomously）**：收到自然语言任务（如“帮我给昆明南屏街一店备战 2026Q4 羽绒服波段并出抖音直播口播工单”）后，Pi 依据 Skill 编排自动串行/并行调用 `upstream-readonly-mcp` 与 `ao-runtime-mcp` 完成人群安检、商品状态核验、MAP 评估、货盘体检与脚本组装，无需人类逐步点击 7 个菜单。
3. **优先复用官方三方 SDK，严禁私自改造（Reuse Official SDK Without Forking）**：Agent 推理循环、工具调用、上下文与会话持久化完全复用官方 `@earendil-works/pi-coding-agent`、`@earendil-works/pi-mcp` 与 `@modelcontextprotocol/sdk`。严禁 fork 或修改三方 SDK 源码；SDK 版本号显式锁定，仅随官方版本经用户授权后升级。
4. **极致减少人类的操作（Minimize Human Friction）**：将“查数、对齐口径、跑分、体检、组排品、起草文案、核对红线”全部交给确定性内核与 Pi Skill 自动化完成；人类仅需在**不可替代的业务拍板节点**（E0 审批、Q4 ≥10 字放行原因、M7 调拨采纳/驳回、M6 治理提案回流）通过对话流内嵌交互卡片一键确认。

### 1.3 「一核四壳」TypeScript 优先全景架构

AO v2 采用 **TypeScript（Node.js 22 LTS + Strict ESM）优先**的单一确定性内核架构。所有计算逻辑、门禁校验与运行库读写唯一实现于 `packages/ao-core`，对外衍生四个薄壳，杜绝“CLI 一套逻辑、MCP 一套逻辑、前端又写一套逻辑”的口径漂移：

```mermaid
flowchart TB
    subgraph UP["只读静态领域底座（严禁 AO 写回 · 仅经由契约/环境变量路径注入）"]
        direction LR
        DDA["DDA（Domain-Data-Assets）<br/>18 张公开资产 + 5 项增量<br/>DuckDB 只读快照 + 契约 JSON"]
        DKA["DKA（Domain-Knowledge-Assets）<br/>热/温知识规则卡<br/>含人群 B 利益翻译词表"]
        DOA["DOA（Domain-Ontology-Assets）<br/>SHACL 刚性校验约束<br/>5 渠道 FABE 组装顺序 YAML"]
    end

    EXT["外部离线建模推理服务<br/>（仅 pre_launch_only 只读推理<br/>AO 内严禁训练）"]
    RTDB[("AO Runtime Store<br/>仓库外独立存储<br/>AO_RUNTIME_DB_PATH")]

    subgraph CORE["一核：@ao/core（TypeScript 确定性内核 · 唯一事实源）"]
        direction LR
        ENG["M1–M7 确定性计算引擎<br/>PLS / MAP / 货盘 / 工单 / 聚类 / 货渠匹配"]
        GATE["Fail-Closed 7 类硬门禁校验器<br/>与 5 项强制溯源标签注入"]
        CFG["AO Config Plane<br/>7折 / E1=30 / 14天20条 / 齐码60% / UV=2000"]
        REPO["Runtime Store 仓储与事件总线<br/>(runtime.mutated 实时广播)"]
    end

    subgraph SHELLS["四壳：四种零漂移分发与消费形态"]
        direction LR
        S1["壳 ①：ao CLI<br/>ao <domain> <action> --json<br/>脚本/CI/开发者直调"]
        S2["壳 ②：双层 MCP Server<br/>upstream-readonly-mcp (7 tools)<br/>ao-runtime-mcp (8 tools)<br/>stdio / 127.0.0.1 HTTP"]
        S3["壳 ③：6 个标准 Pi Skill 包<br/>skills/ao-copilot 等 6 个 SKILL.md<br/>独立安装至外部 Pi"]
        S4["壳 ④：AoPiHost SDK + 双模 Web UI<br/>@earendil-works/pi-coding-agent 零改造<br/>Agent 模式(默认) ↔ 传统模式(M1–M7)"]
    end

    DDA -- "只读适配" --> S2
    DKA -- "只读适配" --> S2
    DOA -- "只读适配" --> S2
    EXT -- "JSON 推理契约" --> ENG
    REPO <--> RTDB

    CORE --> S1
    CORE --> S2
    S2 -- "MCP 协议" --> S3
    S2 -- "MCP 协议" --> S4
    S3 -- "ResourceLoader 加载" --> S4
    CORE -- "传统模式直连 & 事件订阅" --> S4
```

#### 一核四壳职责边界表

| 层级 | 包 / 目录落位（规划） | 核心职责 | 严禁事项 |
| :--- | :--- | :--- | :--- |
| **一核 `@ao/core`** | `packages/ao-core/` | 唯一承载 M1–M7 算分公式、7 类 Fail-Closed 硬门禁、AO Config Plane 阈值、5 项强制溯源注入、外部模型推理客户端与 `AO Runtime Store` 读写 | 严禁引入 LLM SDK 或提示词；严禁直接依赖前端 DOM；严禁写死本机绝对路径 |
| **壳 ① `ao` CLI** | `packages/ao-cli/` | 将 `@ao/core` 与上游只读适配器映射为标准命令行（支持 `--json` 确定性输出与退出码），便于 CI 回归、排障与独立开发者调用 | 严禁在 CLI 内重写任何算分或门禁逻辑 |
| **壳 ② 双层 MCP** | `packages/ao-mcp/` | 暴露 `upstream-readonly-mcp`（7 工具）与 `ao-runtime-mcp`（8 工具），默认本地 `stdio` 传输（可选仅绑定 `127.0.0.1` + 启动令牌的 Streamable HTTP） | 严禁暴露任意 SQL 执行、写库、DDL 或绕过门禁的直写工具 |
| **壳 ③ Pi Skill 包** | `skills/ao-*/SKILL.md` | 6 个遵循 Progressive Disclosure 规范的轻量 `SKILL.md` 编排包，负责自然语言意图拆解、MCP 工具串联、话术生成与 Human-in-the-Loop 停顿审批 | 严禁在 Skill 中手算 PLS/MAP 分数或覆盖硬门禁错误码 |
| **壳 ④ SDK + 双模 UI** | `packages/ao-host/` + `apps/ao-workbench/` | `AoPiHost` 零改造封装官方 Pi SDK，驱动 SSE 事件流与双模 Web 前端（默认 Agent 模式 ↔ 传统 M1–M7 模式实时互通） | 严禁 fork/修改 Pi SDK 源码；严禁前端绕过 `@ao/core` 直接落盘 |

### 1.4 四层解耦红线、运行时存储外部化与明确不做清单

1. **三仓只读与零写回铁律**：
   - `DDA`、`DKA`、`DOA` 在 v2 架构中仍为严格只读底座；`upstream-readonly-mcp` 仅执行白名单只读查询（连接 DDA DuckDB 强制 `read_only = true` 且 `max_row_limit = 1000`），严禁访问 DDA `non_public_tables`（`meta_*` / `ods_*`）。
   - 所有审批、放行审计、排品方案、`CG-xxxx` 工单、E1 升级记录、调拨台账与模型偏差报告全部落盘于 AO 自有运行库，涉及三仓演进时仅允许通过 M6 导出**「DKA/DOA 治理提案包」**经人工评审后合入。
2. **运行时路径环境变量注入（零仓库内业务数据）**：
   - AO 仓库内严禁存放 `.sql`、`.csv`、`.xlsx`、`.duckdb`、`.sqlite`、`.parquet` 等数据与数据库文件；
   - 所有外部资产与运行时存储路径统一通过环境变量注入 Host：
     - `AO_RUNTIME_DB_PATH`：AO 自有运行库文件路径（位于仓库外，如 `~/.ao-workbench/runtime.db`）；
     - `DDA_CONTRACT_PATH` / `DDA_SNAPSHOT_PATH`：DDA 契约 JSON 与只读快照路径；
     - `DKA_ROOT` / `DOA_ROOT`：DKA 与 DOA 本地只读发布目录；
     - `AO_EXTERNAL_MODEL_ENDPOINT`：外部新品预测模型只读推理服务地址（可选，未配置时路径 A 显式报错而非退化假值）。
3. **明确不做清单（Explicit Non-Goals）**：

| 编号 | 明确不做的能力 | 边界说明与替代方案 |
| :--- | :--- | :--- |
| **NG-01** | **不做单款投流归因与广告平台 API 对接** | 100% 沿用《讨论稿 v2.0》结论，跨层关联锁定天然主键 `[product_id/skc_id] × [shop_id/account_id] × [lifecycle_stage]` 与工单短码 `CG-YYMM-NNNNN` |
| **NG-02** | **M5 不做视频素材库（DAM）托管与自动混剪** | M5 精准定位为“5 渠道结构化脚本与分镜工单生成器”，只产出结构化脚本与 Manifest |
| **NG-03** | **M6 不做抖音单账号级销售复盘** | 源头缺口未补齐前，M6 诚实锁定为**款级全域经营视角** |
| **NG-04** | **M7 不在 AO 工作台或 Pi Agent 内执行离线模型训练** | 离线建模在 AO 外部独立完成；AO 仅通过 `ao_predict_channel_allocation` 执行只读推理，并在 `UV ≥ 2,000` 后输出双轨偏差报告反哺外部 |
| **NG-05** | **首批仅认证 Pi 宿主，不承诺全宿主零适配兼容** | Skill 与 MCP 虽遵循开放标准，但 v2 首批验收仅认证 `@earendil-works/pi-coding-agent`（独立 Pi 与内置 `AoPiHost` 两种形态），不对未测试的第三方通用 Agent 宿主作兼容承诺 |

---

## 第 2 章 TypeScript `ao-core` 确定性内核、CLI 与双层 MCP 工具契约

### 2.1 铁律：硬算分与硬门禁下沉代码、软编排与语言生成留给 Skill

LLM 擅长自然语言理解、多步任务意图规划与面向特定人群的利益文案翻译，但**绝不能承担确定性数值计算与业务合规裁判**。AO v2 划定不可逾越的职责分水岭：

| 维度 | 归属 TypeScript `ao-core`（确定性代码 · 经由 MCP/CLI 暴露） | 归属 Pi Agent + `SKILL.md`（软编排 · LLM 推理） |
| :--- | :--- | :--- |
| **数值与公式** | 三平台极差计算、四档降级判定、PLS `P3/S1/S2` 0–100 融合分、MAP `M/A` 分与四象限、齐码率、货盘健康度、货渠加权余弦相似度、`MAE_dim` / `TopK_Overlap` | 严禁 LLM 心算或估算任何分数；只负责将工具返回的结构化数值解释为面向角色的经营结论 |
| **硬门禁与防泄漏** | `unsupported` 阻断、`proxy` 拒出总分、`pre_launch_only` 防泄漏字段过滤、7.0 折红线、Q4 ≥10 字理由校验、`E1` 审批态校验、`≥14天 AND ≥20条` 聚类锁、`UV ≥ 2,000` 门禁 | 收到 Fail-Closed 错误码后，按 Skill 约定的标准恢复流程向用户解释原因或弹出审批卡片，**无权绕过或静默忽略** |
| **内容生成与编排** | 校验 `E0` 反编造黑名单（拦截质检数值/大牌同源/虚构实拍）、按 DOA 5 渠道 YAML 校验槽位顺序、签发 `CG-YYMM-NNNNN` | 结合 DKA 词表起草 `B` 利益翻译草案、基于 `F` 与延续款起草 `E0` 文本草案、将跨模块意图编排为多工具调用链 |
| **状态持久化** | `AO Runtime Store` 事务落盘、5 项强制溯源标签注入、广播 `runtime.mutated` 事件 | 仅发起受控工具调用，绝不直接触碰数据库或文件系统 |

### 2.2 统一返回信封与 5 项强制溯源元包

`ao-runtime-mcp` 与 `ao` CLI（`--json` 模式）的所有返回均遵循统一确定性信封，确保每条输出可重放、可审计：

```json
{
  "ok": true,
  "data": {},
  "error": null,
  "traceability": {
    "dda_contract_version": "1.0.0",
    "dda_snapshot_id": "SNAP-SYN-20261207-01",
    "doa_contract_version": "1.0.0",
    "ao_rule_version": "ao-rules-v2.0.0",
    "external_model_version": "N/A"
  }
}
```

当触发硬门禁失败（Fail-Closed）时，`ok` 恒为 `false`，`data` 仅返回诊断上下文（绝不填充伪造分数或 `0`），`error` 包含标准错误码、可读消息与 `recovery_action`：

```json
{
  "ok": false,
  "data": { "current_uv": 1420, "required_uv": 2000 },
  "error": {
    "code": "INSUFFICIENT_UV_SAMPLE",
    "message": "商品累计去重购买人数 UV=1420，未达 2,000 刚性门槛，样本不足，暂不评估货渠匹配与跨店调拨。",
    "recovery_action": "DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP"
  },
  "traceability": {
    "dda_contract_version": "1.0.0",
    "dda_snapshot_id": "SNAP-SYN-20261207-01",
    "doa_contract_version": "1.0.0",
    "ao_rule_version": "ao-rules-v2.0.0",
    "external_model_version": "N/A"
  }
}
```

### 2.3 双层 MCP 与 CLI 工具总览矩阵

> **上游演进设计**：`upstream-readonly-mcp` 当前作为 AO 侧的**只读契约适配器**（读取 DDA `domain-data-contract-v1.json` + 只读快照、DKA 规则卡、DOA YAML/SHACL）；待 `Domain-Data-Assets/mcp/`、`DKA`、`DOA` 各自原生只读 MCP 上线后，仅需在 `.pi/mcp.json` 中替换 Server 端点即可无缝切换，上层 6 个 Pi Skill 零改动。

| 序号 | 所属 MCP Server | Tool 名称 | 对等 CLI 命令 | 服务模块 | 关键门禁 / 错误码 |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | `upstream-readonly-mcp` | `dda_list_assets` | `ao dda list-assets --json` | 全局 | 仅返回公开 18+5 资产，拒绝暴露 `ods_*`/`meta_*` |
| 2 | `upstream-readonly-mcp` | `dda_get_audience_portrait` | `ao dda portrait --entity-type <t> --entity-id <id> --json` | M1, M7 | 强制 `read_only=true`、`max_row_limit≤1000` |
| 3 | `upstream-readonly-mcp` | `dda_get_product_fabe_and_ops` | `ao dda product --product-id <id> --json` | M2–M7 | 显式标注缺口字段（如 `cost_multiplier: null`） |
| 4 | `upstream-readonly-mcp` | `dda_get_store_stock_snapshot` | `ao dda store-stock --product-id <id> --json` | M4, M7 | 仅返回只读分店库存与齐码率原始件数 |
| 5 | `upstream-readonly-mcp` | `dka_lookup_benefit_vocab` | `ao dka benefit-vocab --pls-role <r> --json` | M2, M5, M6 | 返回带 `entry_id` + `version` 锚点的热知识词条 |
| 6 | `upstream-readonly-mcp` | `doa_get_channel_fabe_order` | `ao doa fabe-order --channel <c> --json` | M5 | 返回 5 渠道声明式槽位序与高摩擦覆写规则 |
| 7 | `upstream-readonly-mcp` | `doa_validate_shacl` | `ao doa validate --shape <AudiencePLS\|ProductFABE\|ContentWorkOrder> --payload-file <path> --json` | M1, M5 | 校验本体对象合法性，不夹带产品评分阈值 |
| 8 | `ao-runtime-mcp` | `ao_check_audience_and_pls` | `ao m1 check-pls --entity-id <id> --json` | M1 | `UNSUPPORTED_ENTITY`, `PROXY_SCORE_DISABLED` |
| 9 | `ao-runtime-mcp` | `ao_draft_and_approve_e0` | `ao m2 e0 --action <save_draft\|approve\|reject> --json` | M2 | 反编造校验、强制 `ai_draft -> approved` |
| 10 | `ao-runtime-mcp` | `ao_eval_map_and_push` | `ao m3 eval-map --json` | M3 | 未上市仅读 `F`、`DISCOUNT_BELOW_70`、`Q4_INTERCEPT_REQUIRED`、`UNSUPPORTED_ENTITY` |
| 11 | `ao-runtime-mcp` | `ao_optimize_assortment` | `ao m4 optimize --scene <store\|live> --json` | M4 | `<60%` 断码预警/剔除、Q4/0评红灯、直播 4 段排品 |
| 12 | `ao-runtime-mcp` | `ao_issue_content_workorder` | `ao m5 issue-workorder --json` | M5 | `E0_NOT_APPROVED`, `DISCOUNT_BELOW_70`, 签发 `CG-YYMM-NNNNN` |
| 13 | `ao-runtime-mcp` | `ao_review_e1_and_export_proposal` | `ao m6 review-e1 --json` | M6 | `CLUSTERING_GATE_UNMET` (`≥14天 AND ≥20条`)、E1→V2 B、治理提案包 |
| 14 | `ao-runtime-mcp` | `ao_predict_channel_allocation` | `ao m7 predict-alloc --json` | M7 路径 A | `feature_scope="pre_launch_only"`，外部模型超时拒出假值 |
| 15 | `ao-runtime-mcp` | `ao_audit_channel_transfer_and_eval` | `ao m7 audit-transfer --json` | M7 路径 B | `INSUFFICIENT_UV_SAMPLE` (`UV≥2000`)、双轨物理隔离偏差报告 |

---

### 2.4 `upstream-readonly-mcp` 工具详细 JSON Schema（7 Tools）

#### 1. `dda_list_assets`
- **CLI 对等**：`ao dda list-assets [--domain product|channel|audience] --json`
- **职责**：基于 `DDA_CONTRACT_PATH` 发现公开资产清单及 5 项增量资产就绪态，严禁返回 `non_public_tables`。
```json
{
  "inputSchema": {
    "type": "object",
    "properties": {
      "domain": { "type": "string", "enum": ["product", "channel", "audience", "all"], "default": "all" },
      "include_incremental_status": { "type": "boolean", "default": true }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["contract_id", "version", "read_only", "assets", "incremental_gaps"],
    "properties": {
      "contract_id": { "type": "string" },
      "version": { "type": "string" },
      "read_only": { "type": "boolean", "const": true },
      "assets": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["asset_id", "table", "domain", "kind", "status"],
          "properties": {
            "asset_id": { "type": "string" },
            "table": { "type": "string" },
            "domain": { "type": "string" },
            "kind": { "type": "string" },
            "status": { "type": "string", "enum": ["available", "incremental_pending", "source_gap"] }
          }
        }
      },
      "incremental_gaps": { "type": "array", "items": { "type": "string" } }
    }
  }
}
```

#### 2. `dda_get_audience_portrait`
- **CLI 对等**：`ao dda portrait --entity-type <shop|channel_account|product> --entity-id <id> [--view seed|sensitive] --json`
- **职责**：只读读取店铺、渠道账号或达标商品的三平台标准人群画像与基础指标（当 `entity_type="product"` 时同步返回 `distinct_buyer_uv`）。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["entity_type", "entity_id"],
    "properties": {
      "entity_type": { "type": "string", "enum": ["shop", "channel_account", "product"] },
      "entity_id": { "type": "string" },
      "view_mode": { "type": "string", "enum": ["seed", "sensitive"], "default": "sensitive" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["entity_type", "entity_id", "entity_name", "platforms_available", "portraits_by_platform"],
    "properties": {
      "entity_type": { "type": "string" },
      "entity_id": { "type": "string" },
      "entity_name": { "type": "string" },
      "platforms_available": { "type": "array", "items": { "type": "string", "enum": ["tmall", "douyin", "jd"] } },
      "distinct_buyer_uv": { "type": ["integer", "null"], "description": "仅 entity_type=product 时返回" },
      "portraits_by_platform": {
        "type": "object",
        "additionalProperties": {
          "type": "object",
          "required": ["age_le30", "age_31_40", "age_ge41", "female_ratio", "ios_ratio", "top1_province", "top1_province_ratio"],
          "properties": {
            "age_le30": { "type": "number" },
            "age_31_40": { "type": "number" },
            "age_ge41": { "type": "number" },
            "female_ratio": { "type": "number" },
            "ios_ratio": { "type": "number" },
            "top1_province": { "type": "string" },
            "top1_province_ratio": { "type": "number" },
            "top_tags": { "type": "array", "items": { "type": "string" } }
          }
        }
      }
    }
  }
}
```

#### 3. `dda_get_product_fabe_and_ops`
- **CLI 对等**：`ao dda product --product-id <id> [--skc-id <skc>] --json`
- **职责**：只读拉取商品客观属性 `F`、吊牌价、卖点（增量 #1）、脱敏评价汇总（增量 #2）及款级经营/齐码快照（增量 #3），并诚实暴露源头缺口（如 `cost_multiplier: null`）。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_id"],
    "properties": {
      "product_id": { "type": "string" },
      "skc_id": { "type": ["string", "null"] },
      "include_reviews_sample": { "type": "boolean", "default": false }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["product_id", "lifecycle_stage", "tag_price", "objective_attrs", "ops_snapshot", "source_gaps"],
    "properties": {
      "product_id": { "type": "string" },
      "skc_id": { "type": ["string", "null"] },
      "product_name": { "type": "string" },
      "product_season": { "type": "string" },
      "batch_code": { "type": "string" },
      "lifecycle_stage": { "type": "string", "enum": ["pre_launch", "icebreak", "scale", "clearance"] },
      "tag_price": { "type": "number" },
      "is_continuation": { "type": "boolean" },
      "pattern_code": { "type": ["string", "null"] },
      "objective_attrs": { "type": "object" },
      "selling_points": { "type": "array", "items": { "type": "string" } },
      "review_stats": {
        "type": "object",
        "properties": {
          "days_since_launch": { "type": "integer" },
          "valid_review_count": { "type": "integer" },
          "valid_positive_count": { "type": "integer" },
          "defect_return_rate": { "type": ["number", "null"] }
        }
      },
      "ops_snapshot": {
        "type": "object",
        "properties": {
          "size_completeness_rate": { "type": ["number", "null"] },
          "gross_margin_rate": { "type": ["number", "null"] },
          "sell_through_rate": { "type": ["number", "null"] },
          "avg_discount": { "type": ["number", "null"] },
          "cost_multiplier": { "type": ["number", "null"] }
        }
      },
      "source_gaps": { "type": "array", "items": { "type": "string" } }
    }
  }
}
```

#### 4. `dda_get_store_stock_snapshot`
- **CLI 对等**：`ao dda store-stock --product-id <id> [--shop-ids id1,id2] --json`
- **职责**：读取门店 × 款可用库存分布与分店尺码齐码数（DDA 增量 #5），供 M4 与 M7 路径 B 调拨使用。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_id"],
    "properties": {
      "product_id": { "type": "string" },
      "shop_ids": { "type": "array", "items": { "type": "string" } }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["product_id", "snapshot_date", "store_stocks"],
    "properties": {
      "product_id": { "type": "string" },
      "snapshot_date": { "type": "string", "format": "date" },
      "store_stocks": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["shop_id", "shop_name", "available_stock_qty", "in_stock_sizes", "total_sizes"],
          "properties": {
            "shop_id": { "type": "string" },
            "shop_name": { "type": "string" },
            "available_stock_qty": { "type": "integer" },
            "in_stock_sizes": { "type": "integer" },
            "total_sizes": { "type": "integer" }
          }
        }
      }
    }
  }
}
```

#### 5. `dka_lookup_benefit_vocab`
- **CLI 对等**：`ao dka benefit-vocab --pls-role <role> [--claim-a <pattern>] --json`
- **职责**：查询 DKA 热知识《人群 B 利益翻译词表》，返回带 `entry_id` 与 `version` 双锚点的结构化翻译模板。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["pls_p2_role"],
    "properties": {
      "pls_p2_role": { "type": "string" },
      "pls_l_focus": { "type": "string" },
      "claim_a_pattern": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["dka_version", "entries"],
    "properties": {
      "dka_version": { "type": "string" },
      "entries": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["benefit_rule_id", "entry_id", "pls_p2_role", "translated_b_templates", "provenance_case"],
          "properties": {
            "benefit_rule_id": { "type": "string" },
            "entry_id": { "type": "string" },
            "pls_p2_role": { "type": "string" },
            "translated_b_templates": { "type": "array", "items": { "type": "string" } },
            "provenance_case": { "type": "string" }
          }
        }
      }
    }
  }
}
```

#### 6. `doa_get_channel_fabe_order`
- **CLI 对等**：`ao doa fabe-order --channel <channel_code> [--pls-s2-friction <num>] --json`
- **职责**：读取 DOA `doa-channel-fabe-assembly-sequence` 5 渠道声明式 YAML 契约，自动应用猫京详情页高摩擦（`pls_s2_friction >= 60`）证据前置规则。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["channel_code"],
    "properties": {
      "channel_code": {
        "type": "string",
        "enum": ["douyin_short_video", "douyin_live", "tmall_jd_pdp", "private_domain_1v1", "offline_store"]
      },
      "pls_s2_friction": { "type": "number", "minimum": 0, "maximum": 100 }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["contract_id", "schema_version", "channel_code", "slot_order", "evidence_priority"],
    "properties": {
      "contract_id": { "type": "string" },
      "schema_version": { "type": "string" },
      "channel_code": { "type": "string" },
      "slot_order": { "type": "array", "items": { "type": "string" } },
      "evidence_priority": { "type": "array", "items": { "type": "string" } },
      "high_friction_override_applied": { "type": "boolean" }
    }
  }
}
```

#### 7. `doa_validate_shacl`
- **CLI 对等**：`ao doa validate --shape <AudiencePLS|ProductFABE|ContentWorkOrder> --payload-file <path> --json`
- **职责**：调用 DOA SHACL 约束校验对象结构与必填关系，不承载任何 AO 专用权重或阈值。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["shape_id", "payload"],
    "properties": {
      "shape_id": { "type": "string", "enum": ["AudiencePLS", "ProductFABE", "ContentWorkOrder"] },
      "payload": { "type": "object" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["conforms", "doa_contract_version", "violations"],
    "properties": {
      "conforms": { "type": "boolean" },
      "doa_contract_version": { "type": "string" },
      "violations": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["path", "message", "severity"],
          "properties": {
            "path": { "type": "string" },
            "message": { "type": "string" },
            "severity": { "type": "string", "enum": ["Violation", "Warning"] }
          }
        }
      }
    }
  }
}
```

---

### 2.5 `ao-runtime-mcp` 工具详细 JSON Schema（8 Tools）

#### 1. `ao_check_audience_and_pls`（M1 人群安检与 PLS 融合）
- **CLI 对等**：`ao m1 check-pls --entity-type <shop|channel_account> --entity-id <id> [--view seed|sensitive] [--persist] --json`
- **硬门禁**：单平台返回 `gate_status="proxy"` 且 `cross_platform_scores=null`（触发 `PROXY_SCORE_DISABLED` 告警码）；三平台全红灯返回 `gate_status="unsupported"` 并阻断下游 M3（`UNSUPPORTED_ENTITY`）。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["entity_type", "entity_id"],
    "properties": {
      "entity_type": { "type": "string", "enum": ["shop", "channel_account"] },
      "entity_id": { "type": "string" },
      "compare_entity_ids": { "type": "array", "items": { "type": "string" }, "maxItems": 2 },
      "view_mode": { "type": "string", "enum": ["seed", "sensitive"], "default": "sensitive" },
      "persist_snapshot": { "type": "boolean", "default": true }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["assessment_id", "gate_status", "allow_enter_m3", "platform_lights", "pls_code"],
    "properties": {
      "assessment_id": { "type": "string" },
      "gate_status": { "type": "string", "enum": ["full", "degraded", "proxy", "unsupported"] },
      "allow_enter_m3": { "type": "boolean" },
      "platform_lights": {
        "type": "object",
        "required": ["age_light", "sex_light", "ios_light", "province_light"],
        "properties": {
          "age_light": { "type": "string", "enum": ["green", "yellow", "red", "na"] },
          "sex_light": { "type": "string", "enum": ["green", "yellow", "red", "na"] },
          "ios_light": { "type": "string", "enum": ["green", "yellow", "red", "na"] },
          "province_light": { "type": "string", "enum": ["green", "yellow", "red", "na"] }
        }
      },
      "pls_code": { "type": ["string", "null"] },
      "cross_platform_scores": {
        "type": ["object", "null"],
        "description": "proxy 与 unsupported 状态下严格为 null",
        "properties": {
          "s_p3": { "type": "number" },
          "s_s1": { "type": "number" },
          "s_s2_friction": { "type": "number" }
        }
      },
      "degraded_dimensions": { "type": "array", "items": { "type": "string" } },
      "warning_codes": { "type": "array", "items": { "type": "string" } }
    }
  }
}
```

#### 2. `ao_draft_and_approve_e0`（M2 商品 E0 反编造校验与审批）
- **CLI 对等**：`ao m2 e0 --action <save_draft|approve|reject> --product-id <id> --json`
- **硬门禁**：内置反编造正则/规则校验（拦截虚构第三方质检数值、大牌同源宣称、未托管素人实拍图）；草稿强制落盘为 `ai_draft`，必须由人类显式传入 `action="approve"` + `reviewer_id` 才可跃迁至 `approved`。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["action", "product_id"],
    "properties": {
      "action": { "type": "string", "enum": ["save_draft", "approve", "reject"] },
      "product_id": { "type": "string" },
      "skc_id": { "type": ["string", "null"] },
      "approval_id": { "type": "string", "description": "approve/reject 时必填" },
      "draft_payload": {
        "type": "object",
        "properties": {
          "physical_inference": { "type": "string" },
          "continuation_proof": { "type": ["string", "null"] },
          "live_demo_checklist": { "type": "array", "items": { "type": "string" } }
        }
      },
      "reviewer_id": { "type": "string" },
      "review_note": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["approval_id", "product_id", "approval_status", "badge_stage", "fabrication_check_passed"],
    "properties": {
      "approval_id": { "type": "string" },
      "product_id": { "type": "string" },
      "approval_status": { "type": "string", "enum": ["ai_draft", "approved", "rejected"] },
      "badge_stage": { "type": "string", "enum": ["V1_E0_ONLY", "V2_E1_READY"] },
      "fabrication_check_passed": { "type": "boolean" },
      "fabrication_violations": { "type": "array", "items": { "type": "string" } }
    }
  }
}
```

#### 3. `ao_eval_map_and_push`（M3 单款双向 MAP 评估与软拦截流转）
- **CLI 对等**：`ao m3 eval-map --direction <person_to_product|product_to_person> --entity-id <e> --product-id <p> [--proposed-discount 0.75] [--push-target M4|M5] [--q4-reason "..."] --json`
- **硬门禁**：
  1. 实体 `gate_status="unsupported"` 直接拒绝（`UNSUPPORTED_ENTITY`）；
  2. `lifecycle_stage="pre_launch"` 强制只读客观属性 `F`（剥离卖点与 E1，防泄漏）；
  3. 新品 `proposed_discount < 0.70` 硬阻断（`DISCOUNT_BELOW_70`）；
  4. 落入 `Q4` 红区且试图推送至 M4/M5 时，若未提供 `q4_override_reason` 或有效字数 `< 10`，返回 `Q4_INTERCEPT_REQUIRED`。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["direction", "entity_type", "entity_id", "product_id"],
    "properties": {
      "direction": { "type": "string", "enum": ["person_to_product", "product_to_person"] },
      "entity_type": { "type": "string", "enum": ["shop", "channel_account"] },
      "entity_id": { "type": "string" },
      "product_id": { "type": "string" },
      "proposed_discount": { "type": "number", "minimum": 0.1, "maximum": 1.0, "default": 1.0 },
      "push_target": { "type": "string", "enum": ["none", "M4", "M5"], "default": "none" },
      "q4_override_reason": { "type": ["string", "null"], "minLength": 10 },
      "operator_id": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["m_score", "a_score", "quadrant", "feature_scope_used", "discount_floor_applied", "pushed"],
    "properties": {
      "m_score": { "type": "number" },
      "a_score": { "type": "number" },
      "quadrant": { "type": "string", "enum": ["Q1", "Q2", "Q3", "Q4"] },
      "feature_scope_used": { "type": "string", "enum": ["pre_launch_f_only", "post_launch_full"] },
      "discount_floor_applied": { "type": "number" },
      "size_warning": { "type": "boolean" },
      "recommended_action": { "type": "string" },
      "pushed": { "type": "boolean" },
      "override_audit_id": { "type": ["string", "null"] }
    }
  }
}
```

#### 4. `ao_optimize_assortment`（M4 波段货盘体检与排品推演）
- **CLI 对等**：`ao m4 optimize --entity-id <id> --scene <store_normal|store_promo|live_normal|live_promo> --target-slots <K> --candidates <ids> [--auto-replace-risks] --json`
- **硬门禁**：严格按 `AO Config Plane` 场景基准检出 Q4 超标、0 评价破冰款超标、主推款 `齐码率 < 60%` 三颗结构红灯；支持自动踢出 Q4/断码款并从候选池补位，直播场景按 `福利引流(Q2) → 利润主推(Q1) → 形象新品(Q3) → 返场券收割(Q2)` 4 段序输出。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["entity_type", "entity_id", "scene", "target_slots_k", "candidate_product_ids"],
    "properties": {
      "entity_type": { "type": "string", "enum": ["shop", "channel_account"] },
      "entity_id": { "type": "string" },
      "scene": { "type": "string", "enum": ["store_normal", "store_promo", "live_normal", "live_promo"] },
      "target_slots_k": { "type": "integer", "minimum": 1, "maximum": 200 },
      "candidate_product_ids": { "type": "array", "items": { "type": "string" }, "minItems": 1 },
      "auto_replace_risks": { "type": "boolean", "default": false },
      "persist_plan": { "type": "boolean", "default": true }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["plan_id", "selected_count", "quadrant_mix", "risk_lights", "selected_items"],
    "properties": {
      "plan_id": { "type": "string" },
      "selected_count": { "type": "integer" },
      "quadrant_mix": {
        "type": "object",
        "required": ["Q1", "Q2_icebreak", "Q2_scale", "Q3", "Q4"],
        "properties": {
          "Q1": { "type": "number" },
          "Q2_icebreak": { "type": "number" },
          "Q2_scale": { "type": "number" },
          "Q3": { "type": "number" },
          "Q4": { "type": "number" }
        }
      },
      "risk_lights": {
        "type": "object",
        "required": ["q4_overflow", "zero_review_overflow", "size_shortage_detected"],
        "properties": {
          "q4_overflow": { "type": "boolean" },
          "zero_review_overflow": { "type": "boolean" },
          "size_shortage_detected": { "type": "boolean" }
        }
      },
      "kicked_and_replaced": { "type": "array", "items": { "type": "object" } },
      "selected_items": { "type": "array", "items": { "type": "object" } },
      "live_sequence_4stage": {
        "type": ["array", "null"],
        "description": "仅 live_* 场景返回 4 段过品序位"
      }
    }
  }
}
```

#### 5. `ao_issue_content_workorder`（M5 5 渠道 FABE 工单校验与签发）
- **CLI 对等**：`ao m5 issue-workorder --product-id <p> --entity-id <e> --channel <c> --benefit-id <b> --discount <d> --json`
- **硬门禁**：
  1. `E1 < 30` 条时必须走 `E0` 轨，若该款无 `approval_status="approved"` 的 E0 记录，硬阻断并返回 `E0_NOT_APPROVED`；
  2. 新品 `prompt_discount < 0.70` 硬阻断并返回 `DISCOUNT_BELOW_70`；
  3. 锁定只读 `F/A`，按 DOA 5 渠道 YAML 组装槽位并签发全局唯一 `CG-YYMM-NNNNN` + Manifest 落盘 `ao_content_work_order`。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_id", "target_entity_type", "target_entity_id", "channel_code", "selected_benefit_id", "selected_benefit_text", "prompt_discount"],
    "properties": {
      "product_id": { "type": "string" },
      "skc_id": { "type": ["string", "null"] },
      "target_entity_type": { "type": "string", "enum": ["shop", "channel_account"] },
      "target_entity_id": { "type": "string" },
      "channel_code": {
        "type": "string",
        "enum": ["douyin_short_video", "douyin_live", "tmall_jd_pdp", "private_domain_1v1", "offline_store"]
      },
      "selected_benefit_id": { "type": "string" },
      "selected_benefit_text": { "type": "string" },
      "prompt_discount": { "type": "number", "minimum": 0.1, "maximum": 1.0 },
      "issued_by": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["work_order_code", "evidence_track", "fabe_slot_order", "manifest", "script_blocks"],
    "properties": {
      "work_order_code": { "type": "string", "pattern": "^CG-\\d{4}-\\d{5}$" },
      "evidence_track": { "type": "string", "enum": ["E0", "E1"] },
      "fabe_slot_order": { "type": "array", "items": { "type": "string" } },
      "manifest": { "type": "object" },
      "script_blocks": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["slot", "readonly", "content"],
          "properties": {
            "slot": { "type": "string" },
            "readonly": { "type": "boolean" },
            "content": { "type": "string" }
          }
        }
      }
    }
  }
}
```

#### 6. `ao_review_e1_and_export_proposal`（M6 E1 口碑聚类、V2 B 升级与治理提案导出）
- **CLI 对等**：`ao m6 review-e1 --product-id <p> [--action inspect|adopt_v2_b|export_proposal] --json`
- **硬门禁**：`days_since_launch < 14 OR valid_review_count < 20` 时强制返回 `CLUSTERING_GATE_UNMET` 并披露所差天数/条数，绝不输出伪聚类结果；支持款级全域异常捞取（高分低销/低分爆卖）、升级 V2 实证 B 及导出「DKA/DOA 治理提案包」（不写回三仓）。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_id", "action"],
    "properties": {
      "product_id": { "type": "string" },
      "action": { "type": "string", "enum": ["inspect", "adopt_v2_b", "export_proposal"] },
      "adopted_benefit_terms": { "type": "array", "items": { "type": "string" } },
      "approved_by": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["product_id", "scope", "clustering_unlocked", "anomaly_tag"],
    "properties": {
      "product_id": { "type": "string" },
      "scope": { "type": "string", "const": "product_global_only" },
      "clustering_unlocked": { "type": "boolean" },
      "new_positive_terms": { "type": "array", "items": { "type": "string" } },
      "size_warning_to_m5": { "type": ["string", "null"] },
      "planning_redesign_note": { "type": ["string", "null"] },
      "anomaly_tag": { "type": "string", "enum": ["normal", "high_score_low_sale", "low_score_hit"] },
      "evolution_id": { "type": ["string", "null"] },
      "governance_proposal_bundle": { "type": ["object", "null"] }
    }
  }
}
```

#### 7. `ao_predict_channel_allocation`（M7 路径 A · 外部新品预测分货）
- **CLI 对等**：`ao m7 predict-alloc --product-ids <p1,p2> --candidate-entities <e1,e2> --json`
- **硬门禁**：严格构造 `feature_scope="pre_launch_only"` 请求调用外部模型服务；若外部模型不可用/超时，显式报错且拒绝用全店均值假冒预测画像；预测结果独立落盘于预测轨道。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_ids", "candidate_entity_ids"],
    "properties": {
      "product_ids": { "type": "array", "items": { "type": "string" }, "minItems": 1 },
      "candidate_entity_ids": { "type": "array", "items": { "type": "string" }, "minItems": 1 },
      "persist_ledger": { "type": "boolean", "default": true }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["external_model_version", "feature_scope", "recommendations"],
    "properties": {
      "external_model_version": { "type": "string" },
      "feature_scope": { "type": "string", "const": "pre_launch_only" },
      "recommendations": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["product_id", "predicted_pls_code", "target_entity_id", "match_score", "priority_tier", "suggested_initial_alloc_ratio"],
          "properties": {
            "product_id": { "type": "string" },
            "predicted_pls_code": { "type": "string" },
            "target_entity_id": { "type": "string" },
            "match_score": { "type": "number" },
            "priority_tier": { "type": "string", "enum": ["S", "A", "B"] },
            "suggested_initial_alloc_ratio": { "type": "number" }
          }
        }
      }
    }
  }
}
```

#### 8. `ao_audit_channel_transfer_and_eval`（M7 路径 B · 在售货渠审计、跨店调拨与双轨偏差验真）
- **CLI 对等**：`ao m7 audit-transfer --product-id <p> [--action audit|adopt|reject|export_deviation] [--ledger-id <id>] --json`
- **硬门禁**：
  1. `distinct_buyer_uv < 2000` 强制返回 `INSUFFICIENT_UV_SAMPLE` 并禁止生成任何匹配分或调拨建议；
  2. 仅当调出门店 `match_score < 45`、调入门店 `match_score >= 70` 且 `delta >= 20` 时生成跨店调拨建议；
  3. 偏差验真物理隔离 `pred_portrait_snapshot` 与 `obs_portrait_snapshot`，输出 `MAE_dim` 与 `TopK_Overlap`，互不覆盖。
```json
{
  "inputSchema": {
    "type": "object",
    "required": ["product_id", "action"],
    "properties": {
      "product_id": { "type": "string" },
      "action": { "type": "string", "enum": ["audit", "adopt", "reject", "export_deviation"] },
      "ledger_id": { "type": "string", "description": "adopt/reject 时必填" },
      "decision_note": { "type": "string" },
      "decided_by": { "type": "string" }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["product_id", "buyer_uv", "transfer_suggestions", "deviation_eval"],
    "properties": {
      "product_id": { "type": "string" },
      "buyer_uv": { "type": "integer", "minimum": 2000 },
      "transfer_suggestions": {
        "type": "array",
        "items": {
          "type": "object",
          "required": ["ledger_id", "source_shop_id", "source_match_score", "source_stock_qty", "target_shop_id", "target_match_score", "match_delta", "suggested_transfer_qty", "decision_status"],
          "properties": {
            "ledger_id": { "type": "string" },
            "source_shop_id": { "type": "string" },
            "source_match_score": { "type": "number" },
            "source_stock_qty": { "type": "integer" },
            "target_shop_id": { "type": "string" },
            "target_match_score": { "type": "number" },
            "match_delta": { "type": "number" },
            "suggested_transfer_qty": { "type": "integer" },
            "decision_status": { "type": "string", "enum": ["pending", "adopted", "rejected"] }
          }
        }
      },
      "deviation_eval": {
        "type": ["object", "null"],
        "description": "当存在历史路径 A 预测快照时返回双轨物理隔离偏差报告",
        "properties": {
          "pred_portrait_snapshot": { "type": "object" },
          "obs_portrait_snapshot": { "type": "object" },
          "mae_dim": { "type": "number" },
          "topk_overlap": { "type": "number" },
          "report_id": { "type": "string" }
        }
      }
    }
  }
}
```

---

### 2.6 Fail-Closed 7 类硬门禁错误码总表与 Agent 标准恢复动作

所有硬门禁均在 `@ao/core` 执行 Fail-Closed 校验；Pi Agent 收到下列任一错误码时，**严禁自行降级凑分或绕过**，必须执行对应的标准恢复动作：

| 错误码 | 触发模块与工具 | 触发条件 | Agent 必须执行的标准恢复动作 |
| :--- | :--- | :--- | :--- |
| `UNSUPPORTED_ENTITY` | M1 (`ao_check_audience_and_pls`) / M3 (`ao_eval_map_and_push`) | 实体三平台安检全红灯（`gate_status="unsupported"`），或尝试将该实体送入 M3 | 明确告知用户三平台画像冲突详情（年龄/性别/iOS/Top1 省红灯项），**阻断进入 M3**，建议先做店铺/账号数据源治理或改选其他过检实体 |
| `PROXY_SCORE_DISABLED` | M1 (`ao_check_audience_and_pls`) | 实体仅 1 个平台有有效画像（`gate_status="proxy"`） | 仅呈现单平台原始参考画像，**严禁输出跨平台融合 PLS 总分**，并提示用户补齐其他平台画像包后再做跨平台对比 |
| `E0_NOT_APPROVED` | M5 (`ao_issue_content_workorder`) | 商品 `E1 < 30` 条需走 `E0` 轨，但 `ao_e0_ai_draft_approval` 无 `approved` 记录 | 立刻停止签发工单，自动转调 M2 展示或起草 `E0` 草案并渲染**「E0 审批卡片」**，等待人类点击批准后再重试签发 `CG-xxxx` |
| `Q4_INTERCEPT_REQUIRED` | M3 (`ao_eval_map_and_push`) | 人×货评估落入 `Q4` 红区，且推送 M4/M5 时未提供 `≥10` 字有效放行原因 | 渲染**「Q4 软拦截审批卡片」**（展示 M/A 分数与错配原因），要求人类明确选择“取消/换款”或手动输入 ≥10 字审计理由后由用户确认放行 |
| `DISCOUNT_BELOW_70` | M3 (`ao_eval_map_and_push`) / M5 (`ao_issue_content_workorder`) | 新品上市期（源头缺货品倍率启用 7.0 折兜底）或已上市款突破毛利红线，`proposed_discount < 0.70` | 拒绝继续推送或签发，提示当前折扣触碰 7.0 折新品红线，给出建议调价/改用赠品或非折价权益方案，需调整至 `≥0.70` 后重试 |
| `CLUSTERING_GATE_UNMET` | M6 (`ao_review_e1_and_export_proposal`) | 商品上架天数 `< 14` 天 **OR** 有效评价数 `< 20` 条 | 保持聚类模块锁止态，如实披露“还差 X 天 / 还差 Y 条有效评价”及当前款级经营指标，**严禁总结或编造好评聚类词** |
| `INSUFFICIENT_UV_SAMPLE` | M7 (`ao_audit_channel_transfer_and_eval`) | 路径 B 商品累计去重购买人数 `distinct_buyer_uv < 2,000` | 显式标注“样本不足（当前 UV / 2,000），暂不评估”，**禁止输出匹配分与跨店调拨建议**；如为新品，引导改走路径 A 预测分货 |

---

## 第 3 章 AO Pi Skill 包设计（6 个标准 `SKILL.md`）

### 3.1 目录骨架与 Progressive Disclosure 规范

AO 提供 6 个标准 Pi Skill 包，遵循 Progressive Disclosure（渐进式披露）规范：Session 启动时 `ResourceLoader` 仅将每个 Skill 的 `name` 与精炼 `description`（含触发边界与非目标）注入系统上下文，命中意图后才按需读取对应 `SKILL.md` 正文与参考片段，确保 Token 开销可控：

```text
skills/
├── ao-copilot/
│   └── SKILL.md                  # 总控路由技能：跨模块复杂一句话闭环编排与多 Skill 协同
├── ao-audience-pls/
│   └── SKILL.md                  # M1：人群三平台安检、PLS 3×3 融合解读与多实体对比
├── ao-product-fabe/
│   └── SKILL.md                  # M2：商品 FABE 建档、受控 AI E0 起草（防编造）与 E0 审批流
├── ao-merchandise-plan/
│   └── SKILL.md                  # M3 + M4 + M7：单款 MAP、波段货盘排品与货渠分货/跨店调拨
├── ao-content-workorder/
│   └── SKILL.md                  # M5：5 渠道 FABE 脚本生成、1 拍 N 变与 CG-xxxx 工单签发
└── ao-reputation-governance/
    └── SKILL.md                  # M6 + M7 偏差：E1 口碑进化、款级异常复盘、治理提案包与偏差报告
```

### 3.2 6 个 Pi Skill 包全景定义矩阵

| Skill 名称 | 覆盖模块 | Progressive Disclosure `description`（触发条件） | 编排调用的 MCP 工具链 | Human-in-the-Loop 必停审批节点 | 按需渲染的内嵌卡片类型 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **`ao-copilot`** | M1–M7 跨模块 | 当用户提出跨多个运营环节的复合指令（如“帮某店备战某波段并出直播工单”、“查某新品能不能上播并给脚本”）时触发；负责拆解子任务并串联下游 5 个专业 Skill。 | 按需路由全部 15 个 MCP 工具 | 透传并汇总各子 Skill 的 4 类强制审批节点，绝不代人拍板 | `WorkflowProgressCard` + 下游业务审批卡 |
| **`ao-audience-pls`** | M1 | 当用户询问店铺/渠道账号的人群画像、三平台一致性安检、PLS 编码、`P3/S1/S2` 得分或 2–3 个门店/账号横向对比时触发。 | `dda_get_audience_portrait` → `doa_validate_shacl` → `ao_check_audience_and_pls` | 无（纯只读安检与快照留存；遇 `unsupported` 强制阻断后续推荐） | `AudienceGateCard`（绿/黄/红灯 + PLS 雷达 + 四档降级标） |
| **`ao-product-fabe`** | M2 | 当用户查看商品 SPU/SKC 属性 `F`、卖点、齐码率、E1 评价进度，或要求 AI 起草/审批上架前 `E0` 背书草案时触发。 | `dda_get_product_fabe_and_ops` → `dka_lookup_benefit_vocab` → `ao_draft_and_approve_e0` | **必须停顿**：`E0` AI 草稿落盘为 `ai_draft` 后必须弹出审批卡，经人类审核点击批准才置为 `approved` | `E0ApprovalCard`（只读 F + 草稿编辑 + 批准/驳回按钮） |
| **`ao-merchandise-plan`** | M3, M4, M7 | 当用户进行单款人×货 MAP 匹配、20–50 款波段货盘排品体检（门店/直播）、新品预测分货（路径 A）或在售款货渠审计与跨店调拨（路径 B）时触发。 | `ao_check_audience_and_pls` → `dda_get_product_fabe_and_ops` → `dda_get_store_stock_snapshot` → `ao_eval_map_and_push` / `ao_optimize_assortment` / `ao_predict_channel_allocation` / `ao_audit_channel_transfer_and_eval` | **必须停顿**：① M3 `Q4` 推送需人类手填 `≥10` 字放行原因；② M7 跨店调拨建议需人类逐条点 `[采纳]` 或 `[驳回]` | `Q4InterceptCard`、`AssortmentHealthCard`（一键踢出补位）、`TransferAuditCard`（UV 门禁 + 采纳/驳回） |
| **`ao-content-workorder`** | M5 | 当用户要求生成 5 渠道（抖音短视频/抖音直播/猫京详情页/私域 1v1/线下门店）FABE 脚本、1 拍 N 变多人群裂变或签发 `CG-xxxx` 执行工单时触发。 | `dda_get_product_fabe_and_ops` → `dka_lookup_benefit_vocab` → `doa_get_channel_fabe_order` → `ao_issue_content_workorder` | 若遇 `E0_NOT_APPROVED` 自动暂停并唤起 `E0ApprovalCard`；签发前展示 `F/A` 只读锁、所选 `B` 钩子与折扣红线供一键确认签发 | `WorkOrderCard`（5 渠道槽位预览 + `CG-YYMM-NNNNN` + Manifest 折叠） |
| **`ao-reputation-governance`** | M6, M7 偏差 | 当用户复盘在售商品 `E1` 好评挖金、差评退疵排雷、款级高分低销/低分爆卖异常、升级 V2 实证 B、导出三仓治理提案包或查看新品预测 vs 真实偏差报告时触发。 | `dda_get_product_fabe_and_ops` → `ao_review_e1_and_export_proposal` / `ao_audit_channel_transfer_and_eval(export_deviation)` | **必须停顿**：① `E1 → V2 实证 B` 升级确认；② 导出「DKA/DOA 治理提案包」前的人工复核确认（AO 零写回三仓） | `E1EvolutionCard`、`GovernanceProposalCard`、`DualTrackDeviationCard` |

### 3.3 典型「一句话闭环」端到端编排时序图

以下以高价值复合场景**“给昆明南屏街一店查新品羽绒服 `PROD-SYN-26Q4-001`，若匹配就直接出抖音直播口播工单”**为例，展示 `ao-copilot` 如何在 E0 未审批门禁处停顿、经人类一键批准后自动完成 `CG-xxxx` 签发并同步传统模式：

```mermaid
sequenceDiagram
    actor User as 运营人员
    participant UI as 双模前端 UI (Agent 模式)
    participant Host as AoPiHost (Pi SDK)
    participant MCP_UP as upstream-readonly-mcp
    participant MCP_AO as ao-runtime-mcp (@ao/core)
    participant DB as AO Runtime Store

    User->>UI: "查昆明南屏街一店和新款羽绒服 PROD-SYN-26Q4-001，合适就出抖音直播工单"
    UI->>Host: POST /api/agent/runs (SSE 订阅)
    Host->>MCP_AO: ao_check_audience_and_pls(shop, SHOP-SYN-KM-01)
    MCP_AO->>MCP_UP: dda_get_audience_portrait(...)
    MCP_AO-->>Host: ok=true, gate_status="full", pls_code="P[备婚孕产]..."
    Host->>MCP_AO: ao_eval_map_and_push(SHOP-SYN-KM-01, PROD-SYN-26Q4-001, discount=0.78)
    MCP_AO-->>Host: ok=true, quadrant="Q1", M=82, A=76 (pre_launch_f_only)
    Host->>MCP_UP: dka_lookup_benefit_vocab + doa_get_channel_fabe_order(douyin_live)
    Host->>MCP_AO: ao_issue_content_workorder(..., channel="douyin_live", discount=0.78)
    MCP_AO-->>Host: ok=false, error.code="E0_NOT_APPROVED" (Fail-Closed!)
    Host->>MCP_AO: ao_draft_and_approve_e0(action="save_draft", ...)
    MCP_AO->>DB: 写入 ao_e0_ai_draft_approval (status=ai_draft)
    Host-->>UI: SSE card.render (E0ApprovalCard) + 停顿等待人工审批
    User->>UI: 核对物理推理与主播演示清单，点击 [批准 E0 并继续签发]
    UI->>Host: 提交审批动作 (reviewer_id="ops_01")
    Host->>MCP_AO: ao_draft_and_approve_e0(action="approve", approval_id="...")
    MCP_AO->>DB: 更新 status=approved + 广播 runtime.mutated
    Host->>MCP_AO: 重试 ao_issue_content_workorder(...)
    MCP_AO->>DB: 写入 ao_content_work_order (CG-2612-00143) + 广播 runtime.mutated
    MCP_AO-->>Host: ok=true, work_order_code="CG-2612-00143"
    Host-->>UI: SSE card.render (WorkOrderCard) + run.settled
    Note over UI,DB: 用户一键切换至「传统工作台模式」M2/M5，E0 已批准状态与 CG-2612-00143 实时可见
```

### 3.4 Human-in-the-Loop 四大强制停顿审批红线

无论用户使用多么激进的指令（例如“直接帮我全部跳过审批签发”），6 个 Skill 与 `@ao/core` 均强制执行四类不可绕过的人工拍板停顿：

1. **M2 `E0` 证据人工审批**：AI 起草的 `E0` 仅允许落盘 `ai_draft`；必须由人类审核无编造后显式提交 `approve`，方可解锁 M5 工单签发。
2. **M3 `Q4` 红区软拦截 ≥10 字审计**：Agent 严禁代填敷衍理由（如“系统自动放行”）；必须弹出 `Q4InterceptCard` 由人类手填 ≥10 字真实业务理由后落盘 `ao_map_soft_override_audit`。
3. **M7 跨店调拨采纳/驳回**：Agent 仅可生成并展示调拨建议清单（`pending`），必须由货盘运营逐条确认 `[采纳]` 或 `[驳回]` 写入 `ao_transfer_allocation_ledger`。
4. **M6 `E1 → V2 实证 B` 与三仓治理提案包**：升级实证利益词与导出「DKA/DOA 治理提案包」必须经治理员/企划确认，且提案包仅导出文件/JSON，严禁由 Agent 自动向 DDA/DKA/DOA 仓库写入或提交 PR。

---

## 第 4 章 Pi SDK 零改造接入架构与双形态分发（参考 `Archive/OptraCall`）

### 4.1 单一官方导入面与零改造红线

严格沿用 `Archive/OptraCall/src/agent/sdk.ts` 的成熟工程实践：整个 AO 产品只设立**唯一一个官方 SDK 出口模块**（`packages/ao-host/src/sdk.ts`），集中 re-export 官方包并显式锁定版本，任何其他模块严禁直接从 `node_modules` 深层路径或非官方 fork 导入：

```typescript
// packages/ao-host/src/sdk.ts —— AO 唯一官方 Pi SDK 导入面（零改造原则）
export * from '@earendil-works/pi-coding-agent';
export { McpClient, StreamableHttpTransport } from '@earendil-works/pi-mcp';
export type {
  McpTransport,
  AuthProvider,
  Tool as PiMcpTool,
  CallToolResult as PiMcpCallToolResult,
  McpClientOptions,
  StreamableHttpTransportOptions,
} from '@earendil-works/pi-mcp';
```

- **版本锁定与升级授权**：`@earendil-works/pi-coding-agent`、`@earendil-works/pi-mcp`、`@modelcontextprotocol/sdk` 在 `package.json` 中使用精确版本号锁定；仅随官方发布且经用户显式授权后升级，绝不打本地 patch 或修改 `dist/`。
- **配置加载兼容隔离**：若当前锁定的官方 Pi SDK 版本尚未公开导出 `.pi/mcp.json` 解析器，参照 `OptraCall/src/agent/sdk.ts` 的只读封装模式做显式版本守卫（版本不匹配即 Fail-Closed 抛 `mcp_config_sdk_version_unsupported`），待官方升级暴露公开 API 后直接替换。

### 4.2 `AoPiHost` 环境托管与会话生命周期管理

参照 `Archive/OptraCall/src/agent/runtime.ts`，`AoPiHost` 承担“Host 管环境”的全部职责：

1. **只读模型目录与禁用持久化凭据**：
   - 初始化 `ModelRuntime.create({ credentials: disabledStore, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false })`，禁止 SDK 私自向磁盘写密钥或静默拉取远端模型列表；
   - 通过 `models.registerProvider(...)` + `models.setRuntimeApiKey(providerId, apiKey)` 在内存注入用户配置的推理端点与密钥。
2. **受控 `ResourceLoader` 与原生 Skill 加载**：
   - 使用官方 `createAgentSession({ cwd, agentDir, modelRuntime, model, resourceLoader, sessionManager, settingsManager })` 创建隔离会话；
   - `ResourceLoader.getSkills()` 仅加载 AO 仓库/安装目录下的 6 个已签名 `skills/ao-*/SKILL.md`；
   - `SessionManager` 依据部署模式选择：双模工作台将会话日志持久化至 `AO_RUNTIME_DB_PATH` 同级受控目录，单测与无痕模式使用 `SessionManager.inMemory(cwd)`。
3. **流式 API Key 滑动窗口脱敏**：
   - 完全复刻 `OptraCall` `runtime.ts` 的 `pendingText` 滑动窗口机制：在转发 `text_delta` 给 SSE 前，拦截并替换任何完整或跨 chunk 拼接出现的 API Key 为 `[密钥已隐藏]`，防止提示词注入导致密钥外泄。
4. **并发、代际与安全回收**：
   - 维护单会话互斥锁（`session_busy`）、配置变更代际号（`#generation`，配置切换立即失效旧建连请求 `configuration_changed`）以及 `stop(id)`（调用 `session.abort()`）与 `close(id)`（`unsubscribe()` + `session.dispose()`）。

### 4.3 SSE 事件流协议与前后端交互时序

`AoPiHost` 订阅 `session.subscribe(...)` 与 `ao-core` 的 `RuntimeEventBus`，统一映射为 7 类标准 `PresentationEvent` 经 SSE（`text/event-stream`）推送至双模前端：

| SSE 事件类型 | 载荷核心字段 | 前端消费行为 |
| :--- | :--- | :--- |
| `text.delta` | `sessionId`, `requestId`, `text` | 中栏对话流增量打字机渲染（已经过滑动窗口脱敏） |
| `tool.call` | `sessionId`, `requestId`, `callId`, `server`, `tool`, `args` | 右侧「Pi 执行轨迹轨」新增进行中节点，展开可查看结构化入参 JSON |
| `tool.result` | `sessionId`, `requestId`, `callId`, `ok`, `durationMs`, `result`, `traceability` | 右侧轨迹节点更新为绿/红态，展示出参 JSON、耗时与 5 项三仓溯源标签 |
| `card.render` | `sessionId`, `requestId`, `cardType`, `payload`, `requiresHumanAction` | 中栏对话流内嵌渲染交互卡片（如 `E0ApprovalCard`、`Q4InterceptCard`、`TransferAuditCard`） |
| `runtime.mutated` | `table`, `recordId`, `action`, `summary`, `traceability` | 触发双模状态同步：传统模式 M1–M7 视图与右侧 Runtime 台账即时刷新 |
| `message.final` | `sessionId`, `requestId`, `text` | 定格本轮完整回复文本 |
| `run.settled` | `sessionId`, `requestId`, `outcome` (`completed\|cancelled\|failed`), `error?` | 解锁输入框，结束本轮流式状态 |

### 4.4 双形态分发与精确接入方式

AO v2 通过“同一套 `@ao/core` + 双层 MCP + 6 个 Skill 包”原生支持两种消费形态：

#### 形态 1：独立 Pi 插件 / CLI 形态（直接安装给外部 Pi 使用）

面向已使用官方 Pi Agent 或终端工作流的运营/研发/分析师，零前端部署即可开箱使用：

1. **安装 Skill 包**：将 `skills/ao-*` 链接或通过 `pi install @ao/pi-plugin` 安装至工作区的 `.pi/skills/`；
2. **注册双层 MCP（`.pi/mcp.json`）**：全部采用本地 `stdio` 传输，所有数据与运行库路径通过环境变量注入：
```json
{
  "mcpServers": {
    "upstream-readonly-mcp": {
      "command": "node",
      "args": ["./packages/ao-mcp/dist/upstream-readonly-server.js"],
      "env": {
        "DDA_CONTRACT_PATH": "${DDA_CONTRACT_PATH}",
        "DDA_SNAPSHOT_PATH": "${DDA_SNAPSHOT_PATH}",
        "DKA_ROOT": "${DKA_ROOT}",
        "DOA_ROOT": "${DOA_ROOT}"
      }
    },
    "ao-runtime-mcp": {
      "command": "node",
      "args": ["./packages/ao-mcp/dist/ao-runtime-server.js"],
      "env": {
        "AO_RUNTIME_DB_PATH": "${AO_RUNTIME_DB_PATH}",
        "AO_EXTERNAL_MODEL_ENDPOINT": "${AO_EXTERNAL_MODEL_ENDPOINT}"
      }
    }
  }
}
```
3. **CLI 独立调用**：任意脚本或 CI 可直接执行 `ao m1 check-pls --entity-type shop --entity-id SHOP-SYN-KM-01 --json`，获得与 MCP 完全一致的确定性信封与退出码。

#### 形态 2：自研 Agent SDK / 双模工作台形态（装载 `@ao/core` 与 `@ao/host`）

面向企业自研 Agent 平台或 AO 双模 Web 工作台，直接以 TypeScript SDK 方式装载：

```typescript
import { createAoCore } from '@ao/core';
import { createAoPiHost } from '@ao/host';

const core = createAoCore({
  runtimeDbPath: process.env.AO_RUNTIME_DB_PATH!,
  ddaContractPath: process.env.DDA_CONTRACT_PATH!,
  ddaSnapshotPath: process.env.DDA_SNAPSHOT_PATH!,
  dkaRoot: process.env.DKA_ROOT!,
  doaRoot: process.env.DOA_ROOT!,
  externalModelEndpoint: process.env.AO_EXTERNAL_MODEL_ENDPOINT,
});

const host = createAoPiHost({
  core,
  skillsDir: new URL('./skills', import.meta.url).pathname,
  // 传统模式 API 与 Agent 模式共用同一 core 实例与 RuntimeEventBus
});

// 1) Agent 模式：经由 SSE 推送 Pi 推理流与内嵌卡片
const session = await host.createSession('workspace-default', runtimeConfig);
host.subscribe(session.id, (event) => sseResponse.write(`data: ${JSON.stringify(event)}\n\n`));

// 2) 传统模式：直接调用 core 确定性服务，状态变更自动经 core.events 通知前端
const m1Result = await core.m1.checkAudienceAndPls({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' });
```

---

## 第 5 章 双模一体工作台前端 UI 交互规范

### 5.1 顶栏全局双模切换与默认落点

工作台顶部固定栏（高度 `64px`，`--canvas` 背景 + `1px solid --line` 底边框）集成以下核心区：

1. **品牌与上下文锚点（左）**：`AO Workbench v2` 标识 + 当前实体/波段上下文徽标 + `DDA v1.0.0 / SNAP / ao-rules-v2.0.0` 溯源胶囊；
2. **全局双模切换 Tab（中，Segmented Control，ARIA `role="tablist"`）**：
   - **`✦ Agent 模式 (Pi · Skill + MCP)`** —— **系统默认落点（Default Active Tab）**；
   - **`▦ 传统工作台模式 (M1–M7)`** —— 完整保留 v1 全部 7 大模块与 7 步 1-to-1 闭环导览；
3. **全局治理入口（右）**：`Config Plane 规则面` 抽屉触发按钮 + `Runtime 台账计数` 徽章（每当 Agent 或传统模式落盘新记录时实时递增脉冲提示）。

### 5.2 Agent 模式经典三栏工作区布局

```text
┌───────────────────┬──────────────────────────────────────────────┬─────────────────────────┐
│ 左侧暗色栏 (248px) │ 中间主舞台：Pi 对话流 + 内嵌业务/审批卡片 (1fr)  │ 右侧追踪轨 (340px)       │
│ bg: --night       │ bg: --canvas / cards: --paper (1px --line)   │ bg: --paper             │
├───────────────────┤──────────────────────────────────────────────┼─────────────────────────┤
│ • 6 个 Pi Skill   │ [顶部上下文提示条：当前会话 + 激活 Skill 标]    │ Tab 1: Pi 执行轨迹       │
│   状态与触发说明   │                                              │  - Step 1 tool.call     │
│ • 2 个 MCP Server │ [用户消息气泡]                                │  - 展开入参/出参 JSON    │
│   (7+8 工具在线)  │ [Pi 回复：结论先行 + [1] 证据角标]             │  - 耗时 & 门禁状态灯     │
│ • 5 个预置        │ ┌──────────────────────────────────────────┐ │                         │
│   「一句话闭环」  │ │ 内嵌门禁/审批/体检/调拨交互卡片            │ │ Tab 2: 三仓溯源 & 台账  │
│   快捷场景按钮    │ │ (如 E0审批 / Q4≥10字放行 / M4补位 / M7)   │ │  - 5 项溯源版本号      │
│ • 清空/重置会话   │ └──────────────────────────────────────────┘ │  - 实时 Runtime 写回流   │
│                   │ [底部自然语言输入框 + 发送/停止按钮]           │    (点击可跳传统模式核验) │
└───────────────────┴──────────────────────────────────────────────┴─────────────────────────┘
```

- **左侧暗色栏（`248px`，`--night` `oklch(0.16 0.008 170)`）**：列出 6 个 Pi Skill 包（实时高亮当前激活的 Skill）、2 个 MCP Server 在线状态指示灯，以及 5 个高频「一句话闭环」快捷场景按钮（点击即向 Pi 发送自然语言指令并触发完整工具链演示）。
- **中间主舞台（`1fr`）**：展示用户自然语言指令、Pi 结论先行回复（正文 `15px / 1.85`、证据引用使用荧光黄 `[1]` 角标）以及按需渲染的内嵌业务/审批卡片；底部常驻自然语言输入框，支持自由输入与快捷追问。
- **右侧实时轨迹与溯源轨（`340px`，`--paper`）**：
  - **Pi 执行轨迹**：按时间顺序展示每一次 `tool.call` → `tool.result`，支持点击展开查看完整的 MCP **入参 JSON** 与 **出参 JSON**、执行耗时（`tabular-nums`）及 Fail-Closed 错误码；
  - **三仓溯源 & Runtime 台账**：固定展示当前 5 项强制溯源标签，并实时滚动显示本会话写入 `AO Runtime Store` 的每一条记录（E0 审批、Q4 放行、排品方案、`CG-xxxx` 工单、V2 B 升级、调拨采纳），支持一键跳转至「传统模式」对应模块核验。

### 5.3 内嵌交互卡片契约（5 类高频卡片）

| 卡片组件 | 触发时机 | 必须呈现的信息 | 人类交互动作 |
| :--- | :--- | :--- | :--- |
| **`E0ApprovalCard`** | `E0_NOT_APPROVED` 或用户要求起草 E0 | 只读客观属性 `F`、AI 起草的物理推理/延续款自证/主播演示清单、`ai_draft` 荧光黄待决策徽章 | `[批准 E0 并继续]`（调用 `ao_draft_and_approve_e0(approve)` 并自动续跑下游工单签发） / `[驳回]` |
| **`Q4InterceptCard`** | `Q4_INTERCEPT_REQUIRED` | `M/A` 得分、红区错配原因、强制 `≥10` 字原因输入框与实时字数计数（不足 10 字禁用提交） | 输入 ≥10 字审计理由后点击 `[确认留痕并放行]` / `[放弃并换款]` |
| **`AssortmentHealthCard`** | `ao_optimize_assortment` 返回风险红灯 | Q1/Q2/Q3/Q4 配比条、三大红灯（Q4 超标 / 0 评破冰超标 / 齐码 `<60%`）、直播 4 段排品预览 | `[一键踢出 Q4/断码款并补位]`（重新调用 M4 `auto_replace_risks=true`） / `[推核心款至 M5]` |
| **`WorkOrderCard`** | `ao_issue_content_workorder` 签发成功 | `CG-YYMM-NNNNN` 短码、5 渠道槽位序、`F/A` 只读锁标识、`E0/E1` 轨徽章、折扣红线合规标、折叠 Manifest JSON | `[复制工单脚本]` / `[切换至传统模式 M5 查看]` |
| **`TransferAuditCard`** | `ao_audit_channel_transfer_and_eval` | 若 `UV < 2,000` 显示灰色/红色样本不足阻断条（无操作按钮）；若 `UV ≥ 2,000` 显示调出/调入门店匹配分差值、库存与建议调拨件数 | 逐条点击 `[采纳调拨]` / `[驳回]`（实时写入台账并同步 M7） |

### 5.4 双模实时状态互通规范

Agent 模式与传统工作台模式绝不是两套割裂的前端应用，而是**同一份 `AO Runtime Store` 与状态总线的两种投影视图**：

1. **统一状态源**：前端状态管理器（Demo 阶段为内存 `RuntimeStore`，生产阶段为 `@ao/core` 后端 + SSE `runtime.mutated` 推送）持有全部 9 张逻辑台账（`ao_pls_assessment_snapshot`、`ao_e0_ai_draft_approval`、`ao_map_soft_override_audit`、`ao_assortment_plan`、`ao_content_work_order`、`ao_e1_benefit_evolution`、`ao_transfer_allocation_ledger`、`ao_model_deviation_report`、`ao_config_rule_audit`）。
2. **双向实时同步矩阵**：
   - **Agent → 传统模式**：在 Agent 模式卡片中点击 `[批准 E0]`、`[Q4 放行]`、`[一键踢出补位]`、`[签发 CG-xxxx]` 或 `[采纳跨店调拨]` 后，立即切至「传统工作台模式」对应 M2/M3/M4/M5/M7 页面，状态徽章、列表项、计数与右侧台账 100% 即时生效；
   - **传统模式 → Agent 模式**：在传统模式手动修改 Config Plane 规则阈值、审批 E0 或采纳调拨后，切回「Agent 模式」发起对话，Pi 下一次工具调用立即读取最新运行库状态，绝不重复要求已审批过的操作。

### 5.5 视觉设计体系与无障碍（A11y）刚性要求

严格遵循 `~/.agents/ui-design/DESIGN.md`（OptraPulse OKLCH 设计体系）与 `fixing-accessibility`：

- **OKLCH 核心色板**：
  - 深墨绿黑 `--p-night: oklch(0.16 0.008 170)`（左栏与主按钮深色字）、`--p-night-raised: oklch(0.215 0.009 170)`；
  - 暖石画布 `--p-canvas: oklch(0.958 0.004 120)`、暖白纸面 `--p-paper: oklch(0.992 0.002 120)`、细线边框 `--p-line: oklch(0.875 0.006 120)`；
  - 主强调薄荷绿 `--p-mint: oklch(0.84 0.17 165)`（配 `--p-night` 文字）；**浅色背景上的核验标签与文字链接强制使用 `--p-mint-dark: oklch(0.42 0.095 165)` 配 `--p-mint-soft: oklch(0.945 0.04 165)`**；
  - 荧光黄 `--p-yellow: oklch(0.975 0.12 108)`（配 `--p-yellow-dark: oklch(0.54 0.09 90)` 或 `--p-night`）**专职用于「待决策/待审批」徽章与 `[1]` 内联证据角标**；
  - 警示红 `--p-danger: oklch(0.57 0.19 28)` 仅用于硬门禁阻断与红灯；键盘焦点环 `--p-focus: oklch(0.52 0.19 255)`。
- **克制编辑感与数值对齐**：禁止使用重投影、玻璃拟态或装饰性渐变，卡片统一采用 `1px solid var(--p-line)` 细线框；所有分数、百分比、UV、库存、耗时、工单号强制启用 `font-variant-numeric: tabular-nums`。
- **零外部 CDN 与离线运行**：所有字体栈优先本地系统栈回退（`Space Grotesk, Inter, PingFang SC, Microsoft YaHei, sans-serif`），严禁引入外部 CDN CSS/JS/图标库或联网遥测脚本。
- **无障碍与双端响应式**：
  - 顶栏双模 Tab 实现完整 `role="tablist"` / `role="tab"` / `aria-selected` 与键盘方向键切换；对话流区域声明 `aria-live="polite"`；所有按钮/输入框保证 `:focus-visible` 3px `--p-focus` 焦点环与 ≥4.5:1 对比度；
  - 桌面端（`1440×900`）完整呈现三栏布局；移动端（`390×844`）通过顶部抽屉折叠左侧 Skill 栏与右侧执行轨迹轨，确保零水平溢出、零挤压截断。

---

## 第 6 章 分阶段工程实施与验证路线图（Phase 1 → Phase 4）

当前变更（`ao-v2-dual-mode-pi-skill-mcp`）已完成规格书与离线双模高保真交互 Demo 验收基线；后续工程研发按四个严格门禁阶段推进，**每阶段必须先经 TDD 自动化验证与独立复核 PASS 后方可进入下一阶段**：

| 阶段 | 核心交付物 | 关键验证与验收门禁（Exit Criteria） | 依赖前提 |
| :--- | :--- | :--- | :--- |
| **Phase 1：TS `ao-core` 确定性内核与 TDD** | `packages/ao-core/`（M1–M7 计算引擎、7 类 Fail-Closed 门禁校验器、AO Config Plane、5 项溯源注入、外部化 `AO Runtime Store` 仓储与事件总线） | • 基于 `MOCK-01` ~ `MOCK-07` 纯合成黄金样例的 Vitest 单测覆盖率 ≥90%；<br>• 7 类 Fail-Closed 错误码与防泄漏/物理隔离反向用例 100% PASS；<br>• AO 仓库三项固定检查（`verify_dda_contract.py`、`verify_repository_boundary.py`、`compileall`）PASS | 本规格书与双模 Demo 经用户验收通过 |
| **Phase 2：`ao` CLI 与双层 MCP Server** | `packages/ao-cli/`（`ao` 命令行 `--json`）、`packages/ao-mcp/`（`upstream-readonly-mcp` 7 工具 + `ao-runtime-mcp` 8 工具，`stdio` 默认） | • 15 个 MCP 工具的 JSON Schema 契约测试与 CLI 等价性回归测试 100% PASS；<br>• 只读安全测试证明拒绝访问 DDA `ods_*`/`meta_*` 且拒绝任何写三仓请求；<br>• 外部路径环境变量注入测试 PASS | Phase 1 完成 |
| **Phase 3：6 个 Pi Skill 包与 `AoPiHost` 零改造集成** | `skills/ao-*/SKILL.md`（6 个标准 Skill 包）、`.pi/mcp.json` 模板、`packages/ao-host/`（封装官方 `@earendil-works/pi-coding-agent` + `@earendil-works/pi-mcp`、滑动窗口脱敏、SSE 事件流） | • **形态 1 认证**：外部官方 Pi 加载 `.pi/mcp.json` + 6 个 Skill 包跑通 5 个一句话闭环场景，4 类人工审批停顿 100% 生效；<br>• **形态 2 认证**：`AoPiHost` 密钥脱敏单测、配置代际切换与中断回收测试 PASS，零修改三方 SDK 源码核验 PASS | Phase 2 完成；用户授权锁定 Pi SDK 版本 |
| **Phase 4：双模 Web 前端与真实 DDA 快照联调** | `apps/ao-workbench/`（React/TypeScript 双模一体前端，默认 Agent 模式 ↔ 传统 M1–M7 实时互通）、真实 DDA 受控只读快照与外部模型推理契约对接 | • 桌面端（`1440×900`）与移动端（`390×844`）Playwright E2E（含双模实时状态互通与无障碍检查）PASS，`console.error = 0`；<br>• 真实 DDA 受控快照端到端试运行与四类业务角色走查验收 PASS（区分工程 PASS 与产品业务验收 PASS） | Phase 3 完成；DDA 5 项增量与外部模型契约按批次就绪 |

---

### 附录：本规格书与 `V2-SPEC-01` ~ `V2-SPEC-05` 逐项映射核对

| 验收条目 | 对应章节 | 核对要点 |
| :--- | :--- | :--- |
| `V2-SPEC-01` | 第 1 章（§1.1–§1.4） | 「一核四壳」TypeScript 优先架构图、用户四原则、四层解耦与 `AO_RUNTIME_DB_PATH` 外部化、NG-01~NG-05 明确不做清单 |
| `V2-SPEC-02` | 第 2 章（§2.1–§2.6） | 硬算分下沉代码铁律、7 个 `upstream-readonly-mcp` + 8 个 `ao-runtime-mcp` 完整 JSON Input/Output Schema、CLI 对等命令、7 类 Fail-Closed 错误码与恢复动作 |
| `V2-SPEC-03` | 第 3 章（§3.1–§3.4） | 6 个标准 `SKILL.md` 目录骨架、Progressive Disclosure 触发描述、工具链编排、一句话闭环时序图与 4 类 Human-in-the-Loop 必停审批节点 |
| `V2-SPEC-04` | 第 4 章（§4.1–§4.4） | 参考 `Archive/OptraCall` 的单一官方 Pi SDK 导入面、零改造红线、`AoPiHost` 环境与脱敏托管、SSE 事件流、形态 1（独立 Pi/CLI）与形态 2（SDK/双模 UI）接入方式 |
| `V2-SPEC-05` | 第 5 章 + 第 6 章 | 顶栏双模 Tab（默认 Agent 模式）、三栏工作区与 5 类内嵌卡片、双模实时状态互通、OptraPulse OKLCH + A11y 规范、Phase 1 → Phase 4 工程与验证路线图 |
