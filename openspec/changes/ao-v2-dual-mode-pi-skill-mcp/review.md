# AO 第二版（v2 双模一体架构：TypeScript 内核 + Pi + Skill + MCP）— 独立复核记录

- 日期：2026-12-08（v2.0 首轮/第 2 轮；v2.1 克制 UI 重构第 3 轮）
- 复核对象：
  - `openspec/changes/ao-v2-dual-mode-pi-skill-mcp/spec.md`（SHA256 前 8 位：`0f0e30d4`，含 §8 v2.1 克制 UI 增量）
  - `docs/prd/ao-workbench-v2-agent-spec.md`（SHA256 前 8 位：`5bf6448e`）
  - `docs/demo/ao-workbench-v2-dual-mode-demo.html`（SHA256 前 8 位：`4226df04`）
- 复核角色：`sdd_tdd_reviewer`（严格只读独立复核者子 agent，未参与任何实现与修改）
- **最终结论：`PASS`**（v2.0 经 2 轮全量复核转 `PASS`；v2.1《克制 UI 设计完整规范》重构经第 3 轮独立复核 `PASS`——0 项 P0 阻断项，检出 4 项 P1 建议，其中 Demo 内 3 项已立即修复闭环，PRD §5 视觉令牌待 Phase 4 前端实施前同步）

## 1. 复核轮次记录

| 轮次 | 档位 | 结论 | 关键发现与闭环 |
|---|---|---|---|
| 第 1 轮 | 全量 | `FAIL` | `V2-SPEC-01`~`V2-SPEC-05` 全部通过；检出 Demo 2 项 P0 阻断项（P0-1：Demo MCP 分层为 3 Server / 12 工具且工具名与规格书 2 Server / 15 工具漂移；P0-2：Agent 模式 M7 双轨偏差硬编码 `6.9pp` / `0.78` 与传统模式 `7.15 pp` 冲突且算术错误）及 5 类 P1（A11y 方向键/`aria-live`/`aria-describedby`、M4 共享补位/M7 传统按钮禁重/`padStart(5,"0")`、`--p-line-strong` 与 `--p-yellow` 语义收窄、规格书 4 处 CLI/Schema 命名对齐、补齐 `PROXY_SCORE_DISABLED` 与 `DISCOUNT_BELOW_70` 自由输入路径） |
| 第 2 轮 | 全量 | `PASS` | 第 1 轮全部 2 项 P0 与 5 类 P1 逐行代码与文档核验闭环；`V2-SPEC-01`~`V2-SPEC-05`、`V2-UI-01`~`V2-UI-03` 全部 `PASS`，0 项 P0、0 项 P1 |
| 第 3 轮（v2.1 克制 UI 重构） | 全量 | `PASS` | 逐项核验 `V2-RUI-01`~`V2-RUI-04` 及十六项克制 UI 清单全部 `PASS`（0 项 P0）；检出 4 项 P1 建议，其中 P1-1（M7 方案 B/C 传统端同步禁重）、P1-2（双模式共享 `workOrderSeq` 防撞号）与 P1-3（`--n-500` 调深至 `#666666` 达标 WCAG AA）已由主会话立即修复并经 Playwright 实测验证；P1-4（`ao-workbench-v2-agent-spec.md` §5 视觉令牌同步）留待 Phase 4 实施前对齐 |

## 2. 逐条验收核对

| 验收 ID | 复核结论 | 说明 |
|---|---|---|
| `V2-SPEC-01` | `PASS` | 一核四壳 TS 优先架构、用户四原则、三仓只读零写回、外置 `AO_RUNTIME_DB_PATH` 及 NG-01~NG-05 已砍红线完整 |
| `V2-SPEC-02` | `PASS` | 双层 MCP（`upstream-readonly-mcp` 7 工具 + `ao-runtime-mcp` 8 工具 = 15 工具）JSON Schema、CLI 对等命令与 7 大 Fail-Closed 错误码完全一致 |
| `V2-SPEC-03` | `PASS` | 6 个标准 Pi Skill 包（`ao-copilot`、`ao-audience-pls`、`ao-product-fabe`、`ao-merchandise-plan`、`ao-content-workorder`、`ao-reputation-governance`）与 4 类 Human-in-the-Loop 必停审批节点定义完备 |
| `V2-SPEC-04` | `PASS` | 对齐 `Archive/OptraCall/src/agent/{sdk,runtime}.ts` 官方 `@earendil-works/pi-coding-agent` 零改造接入、密钥滑动窗口脱敏与独立 Pi/CLI + SDK/双模 UI 两种分发形态 |
| `V2-SPEC-05` | `PASS` | 双模切换、默认 Agent 模式三栏布局、5 类内嵌交互卡片、状态互通与 Phase 1–4 工程路线图完备 |
| `V2-UI-01` | `PASS` | 零外部 CDN；OptraPulse OKLCH 令牌完备；浅底 `--p-mint-dark`；`--p-yellow` 专职待决策与 `[1]` 证据角标；`tabular-nums` 与 `fixing-accessibility` 合规 |
| `V2-UI-02` | `PASS` | 默认 Agent 模式、双模 Tab、5+1 场景与自由输入全覆盖 7 大 Fail-Closed 错误码、右侧 2 MCP / 15 工具轨迹完全一致 |
| `V2-UI-03` | `PASS` | E0 审批、Q4 留痕、CG 工单、M4 共享补位、M6 E1 升级、M7 调拨禁重与 `computeDualTrackMetrics` 双模 100% 实时互通 |
| `V2-UI-04` / `V2-GOV-01` | 静态 `PASS`（运行态见 `result.md`） | 动态三视口测试与 AO 三项工程检查由主会话执行并汇总于 `result.md` |
