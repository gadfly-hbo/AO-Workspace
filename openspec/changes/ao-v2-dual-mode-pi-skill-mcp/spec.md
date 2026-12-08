# AO 第二版（v2 双模一体架构：TypeScript 内核 + Pi + Skill + MCP）规格书与双模 UI Demo

- 日期：2026-12-07
- 状态：**已确认（用户 2026-12-07）**，确认原话见第 0 节。
- 变更性质：新增 AO v2（双模一体：Pi Agent 模式 + 传统工作台模式）产品与技术架构规格书及高保真双模可交互 UI Demo；保留第一版（commit `e82ebfa`）全部文件作为 v1 基线对照；本阶段不改写 `src/`、`tests/`、`contracts/` 及上游 DDA/DKA/DOA 三仓。

## 0. 确认原话（用户，2026-12-07）

> 第二版需求也是基于产品讨论稿，需求本身没有变，但是我有完全不一样的想法：
> 传统的产品思路是将其做成一个数据产品，可以手动点击操作，我想要另一种思路，就是极致减少人的操作，通过组合成skill包来解决，用户安装skill包后，可以通过与agent的互动来完成所有需要的东西。而DDA、DKA、DOA就是底层数据支撑，可以做成mcp接入agent
> 本质上就是通过skill+mcp来实现，你先评估下这个思路的可行性

> 这个Audience-Operation-Workspace (AO Plugin 产品包)，我是希望有以下几种场景可以使用：
> 1、一个用户可以直接给通用agent，比如：workbuddy，codex，antigravity，pi-agent等安装，安装后就能使用，甚至是cli也可以用
> 2、可以是一个类似sdk，可以给自研的agent装载使用，可以有前端UI界面等

> 1. 内核语言改成TypeScript 优先
> 2. 先只做pi
> 3. 我的想法是会把现在的v1版本的传统数据产品模式与agent模式结合在一起，agent模式也有前端UI，底层是pi-coding-agent，具体可以参考：https://github.com/gadfly-hbo/OptraCall 我已经有成熟的引入pi-coding-agent的代码基础了，可以参考
> 4. 首页加一个tab，可以切换：传统模式与agent模式

> 1. 确认
> 2. 默认停留在 「Agent 模式」

## 1. 目标与完整可观察结果

在不改变《AO人群运营工作台_产品功能架构讨论稿_v2.0.md》任何业务需求、红线与四层解耦边界的前提下，交付第二版（v2 双模一体架构）的设计规格与可查看交互原型：

1. `docs/prd/ao-workbench-v2-agent-spec.md`：完整定义「一核双模（TypeScript `ao-core` 确定性内核 + `ao` CLI + 双层 MCP + 6 个 Pi `SKILL.md` 技能包 + 双模 Web 前端）」，严格对齐用户四原则（Host 管环境 / Agent 自主执行 / 复用官方 Pi SDK 不改造 / 减少人类操作），明确与 `Archive/OptraCall` 相同的官方 `@earendil-works/pi-coding-agent` + `@earendil-works/pi-mcp` + `@modelcontextprotocol/sdk` 接入方式，并覆盖“独立 Pi 插件/CLI”与“内置 Pi 双模工作台”两种运行形态。
2. `docs/demo/ao-workbench-v2-dual-mode-demo.html`：单文件零外部 CDN 离线可运行的高保真双模交互原型，严格遵循 `~/.agents/ui-design/DESIGN.md`（OptraPulse OKLCH 设计体系）与 `fixing-accessibility` 无障碍标准：
   - 首页顶栏提供全局双模切换 Tab：**`✦ Agent 模式 (Pi · Skill + MCP)`**（默认落点）↔ **`▦ 传统工作台模式 (M1–M7)`**；
   - **Agent 模式**采用经典三栏工作区（左侧暗色 Skill/MCP 资产与快捷场景栏 + 中间 Pi 对话流与内嵌门禁/审批/体检/调拨卡片 + 右侧实时 Pi 执行轨迹/MCP Tool JSON/三仓溯源轨），预置 5 个端到端「一句话闭环场景」及自然语言自由输入；
   - **双模共享同一份内存 `AO Runtime DB` 状态**：在 Agent 模式完成的 E0 审批、Q4 软拦截放行、`CG-xxxx` 工单签发、M4 货盘替换、M6 E1 升级、M7 跨店调拨采纳，一键切到传统模式（M1–M7）后实时同步生效，反之亦然。

## 2. 验收条目

| ID | 验收标准 |
|---|---|
| `V2-SPEC-01` | 明确「一核四壳」TypeScript 优先架构（`ao-core` 唯一事实源 → CLI / MCP / Pi Skill 包 / SDK+双模前端），严守四层解耦（DDA/DKA/DOA 只读、AO 零写回三仓、AO 运行库仓库外路径注入）与已砍功能红线（无投流归因、M5 无 DAM 混剪、M6 无抖音单账号复盘、M7 无工作台内训练） |
| `V2-SPEC-02` | 完整定义 `ao-runtime-mcp` 与 `upstream-readonly-mcp` 工具清单、CLI 对等命令、JSON Input/Output Schema 及 Fail-Closed 硬门禁错误码（`UNSUPPORTED_ENTITY`、`PROXY_SCORE_DISABLED`、`E0_NOT_APPROVED`、`Q4_INTERCEPT_REQUIRED`、`DISCOUNT_BELOW_70`、`CLUSTERING_GATE_UNMET`、`INSUFFICIENT_UV_SAMPLE`） |
| `V2-SPEC-03` | 完整定义 6 个标准 Pi Skill 包（`ao-copilot`、`ao-audience-pls`、`ao-product-fabe`、`ao-merchandise-plan`、`ao-content-workorder`、`ao-reputation-governance`）的职责、触发条件、工具编排与 Human-in-the-Loop 审批节点 |
| `V2-SPEC-04` | 完整定义 Pi SDK 零改造接入架构（参考 `Archive/OptraCall`：`@earendil-works/pi-coding-agent` + `@earendil-works/pi-mcp` + `@modelcontextprotocol/sdk`，Host 管环境与密钥脱敏，`createAgentSession` + `ResourceLoader` + `.pi/mcp.json`）及独立安装给外部 Pi 与自研 Agent 装载 SDK 两种形态 |
| `V2-SPEC-05` | 完整定义双模前端交互规范（顶部 Tab 切换、默认落点 Agent 模式、双模状态实时互通、内嵌审批/体检/调拨卡片、右侧 Pi 执行轨迹与三仓溯源轨）与分阶段工程实施路线图 |
| `V2-UI-01` | 严格遵循 `~/.agents/ui-design/DESIGN.md` OKLCH 令牌、无重阴影细线框、浅底 `--p-mint-dark`、`--p-yellow` 专职待决策与 `[1]` 证据角标、`tabular-nums` 及 `fixing-accessibility` 无障碍标准；零外部 CDN/联网请求 |
| `V2-UI-02` | 默认停留在 **「Agent 模式」**，顶栏 Tab 一键切换 **「Agent 模式 ↔ 传统模式 (M1–M7)」**；Agent 模式完整实现 5 个预设「一句话场景」+ 自然语言输入 + 内嵌门禁交互卡片（E0 审批阻断→批准→签发 `CG-xxxx`、Q4 软拦截 ≥10 字理由留痕、M4 25 坑位体检与一键替换、M7 2,000 UV 样本不足拦截与跨店调拨采纳/驳回）+ 右侧实时 Pi Skill/MCP 执行轨迹与入参/出参 JSON 核验 |
| `V2-UI-03` | 双模实时状态互通：在 Agent 模式执行的审批/放行/签发/调拨操作切到传统模式（M1–M7）及右侧 Runtime 台账后实时可见，传统模式全部 M1–M7 能力与 7 步 1-to-1 导览完整可用 |
| `V2-UI-04` | 桌面端（`1440×900`）与移动端（`390×844`）无水平溢出、无挤压截断、控制台 `console.error` / `pageerror` 为 0 |
| `V2-GOV-01` | 第一版文件（`docs/prd/ao-workbench-prd-v2.0.md`、`docs/demo/ao-workbench-demo.html`）与上游三仓零修改；AO 三项固定检查 PASS；经独立只读复核者子 agent 复核 PASS 与浏览器真机验证 PASS |

## 3. 范围与不做事项

- **做**：
  - `openspec/changes/ao-v2-dual-mode-pi-skill-mcp/{spec,review,result}.md`
  - `docs/prd/ao-workbench-v2-agent-spec.md`
  - `docs/demo/ao-workbench-v2-dual-mode-demo.html`
- **不做**：
  - 不修改第一版基线文件 `docs/prd/ao-workbench-prd-v2.0.md` 与 `docs/demo/ao-workbench-demo.html`；
  - 不修改 `src/`、`tests/`、`contracts/`、上游 DDA/DKA/DOA 三仓或 `Archive/OptraCall`；
  - 本阶段不安装 npm 依赖、不生成 TypeScript 工程代码（待本规格与双模 Demo 经用户验收后再启下一变更）；
  - 不执行未授权的 `git commit` / `git push`。

## 4. 允许修改路径

- `/Users/huangbo/Dev/Audience-Operation-Workspace/openspec/changes/ao-v2-dual-mode-pi-skill-mcp/`
- `/Users/huangbo/Dev/Audience-Operation-Workspace/docs/prd/ao-workbench-v2-agent-spec.md`
- `/Users/huangbo/Dev/Audience-Operation-Workspace/docs/demo/ao-workbench-v2-dual-mode-demo.html`

## 5. 关键边界

- 纯合成 2026Q4 森马服饰演示数据，零真实业务数据、零 `.sql/.csv/.xlsx/.duckdb/.parquet` 文件；
- Demo HTML 零外部 CDN/字体/脚本请求，离线双击即可运行；
- 严格遵循用户四原则，规格中明确声明不得 fork 或直接修改 `@earendil-works/pi-coding-agent` 源码。

## 6. 适用检查计划

1. AO 三项固定检查：`verify_dda_contract.py`、`verify_repository_boundary.py`、`python3 -m compileall -q src tests`；
2. Demo 静态检查：`node --check`（内嵌 JS 语法）、外部 `https?://` 扫描为 0；
3. 浏览器真机实测：桌面端（`1440×900`）与移动端（`390×844`）验证默认 Agent 模式、5 个场景卡片交互、右侧 Pi 执行轨迹、双模 Tab 切换与跨模式状态实时同步；
4. `sdd_tdd_reviewer` 独立只读复核全量交付物。

## 7. 未决问题

无。

---

## 8. v2.1 增量变更说明（用户 2026-12-08 确认：克制 UI 设计规范重构）

- **用户指令（2026-12-08）**：`根据以下这套克制UI设计完整规范，重构下前端UI`（完整采用《克制UI设计完整规范》）。
- **变更范围**：仅重构 `/Users/huangbo/Dev/Audience-Operation-Workspace/docs/demo/ao-workbench-v2-dual-mode-demo.html`（不改 v1 基线 `ao-workbench-demo.html` 与业务红线/双模互通逻辑）。
- **新增视觉与交互验收条目（`V2-RUI-01` ~ `V2-RUI-04`，替代原 `V2-UI-01` 视觉体系）**：
  - `V2-RUI-01`（视觉克制）：80%+ Tailwind Neutral 黑白灰基底 + 仅 1 个主品牌色（紫 `#6D28D9`）+ 2 个状态色（成功绿 `#15803D`、告警红 `#B91C1C`），零额外装饰色；字体优先 `Helvetica Neue` / 系统无衬线；全站严格 ≤ 4 种字号（`12 / 14 / 16 / 18px`）与 3 种字重（`400 / 500 / 700`）；全站 4px 间距网格（`4/8/12/16/24/32px`）；以大留白替代冗余边框与重阴影，零渐变、零循环装饰动画、零装饰性 emoji。
  - `V2-RUI-02`（信息与图表克制）：单页聚焦 1 个核心决策目标；所有 SVG 图表去除网格线、渐变背景与装饰边框，仅保留干净坐标轴与数据标签；不确定性（置信度、样本门槛、缺口兜底）显式作为数据内容呈现。
  - `V2-RUI-03`（Agentic UX 多选项权衡与低摩擦）：Agent 模式决策卡片（排品方案、跨店调拨、利益点选择等）并列展示 2–3 个选项，明确标注各自假设、收益权衡与置信度；动效仅用于状态微反馈。
  - `V2-RUI-04`（克制文案）：去营销化、中立客观、动作导向；按钮文字严格 ≤ 6 字（如「发送」「批准」「放行」「采纳」「驳回」「签发」「导出」「替换」「收起」「展开」「清空」「检索」「诊断」「去审批」「查看」「关闭」「Agent」「传统模式」）；提示文案简短明确（≤ 20 字），错误提示直指问题与解法。

