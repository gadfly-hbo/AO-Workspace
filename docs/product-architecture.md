# AO 产品架构 · 纯 Headless 人群运营能力底座

版本 v4.0 · 2026-12-19

## 1. 产品定位

人群运营能力底座（Audience Operation，AO）是面向商品企划与渠道/会员运营的**纯 Headless（MCP + Skill + CLI）数据与决策产品**：不自建通用 Agent 宿主（全面拥抱 WorkBuddy、千问办公、Codex、Gemini 等通用 Agent），不建设独立重 UI 工作台后台（旧 `apps/ao-workbench` 与 `packages/ao-host` 已永久归档至 Git 标签 `archive/workbench-and-pi-host-2026-12`）。

AO 以 **TypeScript 确定性内核（`ao-core`）+ 双层 MCP（`ao-upstream-readonly` / `ao-runtime`）+ `ao-cli` + 通用 Agent Skills + 本机 `127.0.0.1` 极薄终审与离线 HTML 经营报告** 交付能力，并坚持：
- 单向只读消费上游三仓（DDA / DKA / DOA），不保存原始业务数据；
- 业务规则、门禁、整数统计、显著性校验与可溯源指纹均内聚在确定性内核；
- 高风险写操作/导出通过 `127.0.0.1` 带外终审页由本机 OS 账户人工签核。

## 2. 上游三仓与纯 Headless 系统拓扑

```text
上游三仓（只读消费，固定契约与快照版本）
  ├── DDA（Domain-Data-Assets）     ：商品、渠道、会员/门店与人群画像底表与公共数据契约
  ├── DKA（Domain-Knowledge-Assets）：行业零售方法论、口径规则卡与品类卖点知识
  └── DOA（Domain-Ontology-Assets） ：领域本体、SHACL 校验约束与受控词表契约
                ↓ 只读协议封装（upstream-readonly-mcp · 10 Tools）
┌─────────────────────────────────────────────────────────────────────┐
│ AO 确定性内核（TypeScript `ao-core`）+ 仓库外 SQLite 运行态存储      │
│   ├── ao-runtime-mcp（14 Tools）：M1–M7 + 老客召回 L1–L4 + 诊断报告 │
│   ├── ao-cli：与 MCP 1:1 契约等价的命令行入口                        │
│   ├── 通用 Skills（skills/ + skills/mcp-template.json）              │
│   └── 7 类 Fail-Closed 硬门禁 + 协议级审批硬锁                       │
└───────────────────────────────┬─────────────────────────────────────┘
                                ↓
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
  通用 Agent 宿主层                              本机 127.0.0.1 极薄服务
  · WorkBuddy / 千问办公 / Codex / Gemini        · /decisions/:ticket 带外终审签核
  · 运营白话对话 + 工具编排 + 报告导览           · /reports/:filename 只读离线 HTML 报告
```

依赖方向严格单向：**AO → DDA / DKA / DOA**。AO 不导入上游源码，不执行上游 DDL，不读写上游领域库；上游三仓不读取 AO 运行态存储。完整协议与接口定义见 [v2 双模规格书](prd/ao-workbench-v2-agent-spec.md)。

## 3. 工作台能力矩阵（前台运营白话 ↔ 专业口径）

| 模块 | 前台运营名称 | 专业口径 | 回答的业务问题 | 当前状态 |
|---|---|---|---|---|
| Agent | 智能助手（默认） | Pi + 6 Skills + 15 MCP Tools | 一句话发起查画像、选品、排品、发工单与复盘，多方案权衡决策 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M1 | 客群画像 | 跨平台一致性安检 + PLS 3×3 画像 | 门店/账号核心客群是谁，消费力、优惠敏感度、下单犹豫度如何，数据是否可信 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M2 | 商品卖点与背书 | 商品卡 FABE 治理（E0 上市前 / E1 实证） | 商品面料工艺、对比优势、买家利益及背书证据是否齐全并审批生效 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M3 | 货品匹配评估 | 货渠 B=MAP 匹配、Q1–Q4 四象限与 Q4 特批拦截 | 哪款货适合投给哪个店/号，优先主推、补评价券、换卖点还是不建议推（强推需 ≥10 字特批理由） | 规格与 v2.3 原型已确认；工程代码未实施 |
| M4 | 上新试推方案 | 波段货盘体检与排品推演（20–50 款） | 门店/直播 4 场景下货盘 Q1–Q4 结构配比、三红灯（Q4/0评/齐码<60%）检出踢补与直播过品序位 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M5 | 执行待办与工单 | 5 渠道 FABE 内容脚本与 `CG-YYMM-NNNNN` 工单 | 1 拍 N 变生成多渠道内容脚本、锁定只读 F/A、校验 E0 审批与 7.0 折红线并签发执行工单 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M6 | 上线效果复盘 | 款级全域 E1 买家好评回流与治理提案包 | 上线后全渠道真实销量与买家评价回流、驱动 V1→V2 实证升级并生成款级治理提案 | 规格与 v2.3 原型已确认；工程代码未实施 |
| M7 | 匹配准确度校准 | 双轨货渠分货、跨店调拨与偏差验真（`MAE_dim` / `TopK_Overlap`） | 路径 A 调外部只读模型做新品预测分货（严禁 AO 内训练）；路径 B 在 `UV ≥ 2,000` 后做匹配审计、跨店调拨建议与双轨隔离偏差验真 | 规格与 v2.3 原型已确认；工程代码未实施 |

> 规格书与高保真交互原型已获用户确认冻结，但正式工程代码与真实数据端到端尚未实施，不因文档或原型存在而视为生产已交付。

## 4. 上游输入依赖与契约权威

AO 当前最低消费 DDA `domain-data-contract` v1 中的五个核心资产：

- `product_style`（商品款）
- `product_attr_snapshot`（商品属性快照）
- `channel_account`（渠道账号）
- `portrait_context`（画像上下文）
- `audience_portrait_fact`（人群画像事实）

[contracts/dda-consumption-v1.json](../contracts/dda-consumption-v1.json) 是 AO 对 DDA 的消费方权威清单。消费方检查仅读取该清单与 DDA 契约 JSON，不导入 DDA 源码。真实运行态还将通过 `upstream-readonly-mcp` 统一读取 DDA / DKA / DOA 的受控快照与契约版本。职责边界与变更流程见 [与 DDA 及上游三仓的契约与协作](collaboration/dda-collaboration.md)。

## 5. 质量分级、Fail-Closed 与前台表达分工

1. **适用性独立判定**：上游基础质量通过不等于数据可直接用于 AO 选品。AO 独立输出四档状态（前台白话：`数据可信 / 部分缺失 / 单平台参考 / 数据异常`，专业口径：`full / degraded / proxy / unsupported`）并在界面显著披露。
2. **代理不污染标准层**：产品输入代理独立命名、记录来源与退出条件，绝不回写上游标准字段；缺失不得用 0 或默认分伪装完整能力。
3. **7 类 Fail-Closed 门禁**：遇到异常账号、上市前背书未审批、不建议推款强制主推、购买人数不足 2,000 人等高风险条件时，引擎强制阻断并记录原因码；前台以运营白话说明原因与解法，技术错误码与调用链完整保留在右侧「轨迹」抽屉。

## 6. 演进路线（Phase 1–4）

| 阶段 | 核心交付 | 验收门禁 |
|---|---|---|
| **P0（已完成）** | DDA v1 消费方契约与仓库边界门禁；v1/v2 规格书与 v2.3 双模交互原型 | 契约/边界检查 `PASS`；Playwright 三视口与克制 UI 门禁 `PASS`；用户确认冻结 |
| **Phase 1** | TypeScript `ao-core` 确定性引擎、7 类 Fail-Closed 门禁与 TDD（`packages/ao-core/`） | 四档画像样例、确定性重放、7 类门禁回归与纯函数单测 `PASS` |
| **Phase 2** | `ao` CLI（`packages/ao-cli/`）+ 双层 MCP Server（`packages/ao-mcp/`：只读 7 Tools + 运行态 8 Tools）与运行态存储 | CLI 端到端与 15 个 MCP Tools 契约回归 `PASS`；上游严格只读 |
| **Phase 3** | 6 个 Pi Skill 包（`skills/ao-*/SKILL.md`）+ `AoPiHost` 零改造集成（`packages/ao-host/`） | 独立 Pi 宿主与内置 `AoPiHost` 全链路验收 `PASS`；零三方 SDK 改造 |
| **Phase 4** | 双模 Web 前端工作台（`apps/ao-workbench/`）+ 真实 DDA 受控快照联调 | 复刻 v2.3 克制 UI + 运营白话体验；三视口、双模实时同步与真实快照联调 `PASS` |

## 7. 运行与存储边界

AO 运行态存储独立于上游三仓的迁移与写权限，通过稳定 ID、契约版本与快照标识引用上游资产，不建跨库物理外键。需要把 AO 沉淀的预测画像或指标公共化时，提供模型、输入快照与误差证据经 DDA 独立发布门禁承接，不形成上游对 AO 的代码依赖。
