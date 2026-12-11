# Issue #12 · 双模 Web 前端底座与智能助手模式

- Change ID：`ao-workbench-frontend`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/12
- 基线：`0e6b5634fae541afa6cb23b92e04d3f97696813f`
- 工作树：`.qoder/worktrees/issue-12-ao-workbench`
- 分支：`worktree-issue-12-ao-workbench`
- 冻结日期：2026-12-11
- 执行角色：工程 Agent / 执行方；只交付候选与回执，不执行 Git 写操作、不关闭 Issue。
- 用户确认原话：2026-12-11「确认可以领取，授权进行Issue开发」。

## 1. 目标与边界

在 `apps/ao-workbench/` 建立 React + TypeScript + Vite 双模前端，严格复刻冻结 v2.3 Demo 的克制 UI、运营白话与默认智能助手模式；通过本地 Node Host 桥接真实 `@ao/host` SSE 与 AO Runtime Store，并使用回环合成 Provider 和合成 DDA 契约完成无需真实三仓数据的端到端验证。

本变更不实现传统模式 M1–M7 详细业务页（下一条 Issue），不修改冻结 Demo，不修改 `packages/**`、`skills/**`、上游三仓或三方 SDK 源码，不引入真实业务数据，不调用真实外部 LLM。

### 1.1 冻结基线

- UI Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html`（v2.3，commit `35dbec0`）。
- 产品规格：`docs/prd/ao-workbench-v2-agent-spec.md` 第 5 章。
- 前端门禁：`docs/engineering-workflow.md` §5.2。
- Host 协议：`packages/ao-host/src/events.ts` 的 7 类 `PresentationEvent` 与 `toSse`。
- 前置结果：`openspec/changes/ao-pi-host/result.md`、`openspec/changes/ao-pi-skills-mcp-template/result.md`。

### 1.2 允许修改路径

- `apps/ao-workbench/**`（应用、Node Host 桥接、单测、Playwright E2E、设计令牌与静态资源）。
- `openspec/changes/ao-workbench-frontend/**`。
- 根 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`vitest.config.ts`、`tsconfig.json` 仅为接入前端 workspace、脚本、测试与类型门禁所需的最小增量。

禁止修改冻结 Demo、`packages/**`、`skills/**`、`docs/**`、三方 SDK 源码或真实数据文件。

### 1.3 依赖与出网核对

引入 React、React DOM、Vite、React Vite 插件、Playwright、jsdom、Testing Library 与对应类型包，版本精确锁定。所有运行期服务仅监听 `127.0.0.1`；合成 Provider 仅回环访问；前端零外部 CDN、零联网遥测。依赖安装只访问包 registry，不上传业务数据。

## 2. 可观察结果

1. 默认停留「智能助手」，左右侧栏宽度均为 `0px`；顶栏可独立展开/收起侧栏，并一键切换「传统模式」，切换不刷新、不丢失对话、轨迹与运行台账。
2. 智能助手主画布复刻 Demo：欢迎引导、6 个白话快捷入口、对话流、SSE 流式文本、底部输入框（Enter 发送、Shift+Enter 换行）、清空会话。
3. 5 类内嵌卡片完整可用：
   - `E0ApprovalCard`：批准后调用真实 Host 工具签发工单；
   - `Q4InterceptCard`：≥10 字理由校验与真实放行；
   - `AssortmentHealthCard`：方案选择与真实 M4 重算；
   - `WorkOrderCard`：工单码、证据轨、折扣合规、5 渠道预览与复制；
   - `TransferAuditCard`：样本不足阻断或逐条采纳/驳回。
4. 第 4 类人工审批「治理提案确认」通过口碑复盘入口触发真实 `ao_review_e1_and_export_proposal(adopt_v2_b)`，保留 `approved_by` 人工字段。
5. 右侧「轨迹/台账」抽屉展示真实 Host SSE 的 `tool.call` / `tool.result` / `runtime.mutated`，支持展开入参、出参、耗时、Fail-Closed 原始错误码与完整溯源；前台主屏只显示运营白话。
6. 前端展示 PRD 要求的 5 项溯源标签，折叠明细保留 Host 当前完整 7 项溯源。
7. 本地 Node 桥接使用真实 `createAoPiHost`、真实两个 MCP Server 与回环合成 Provider；运行库与合成契约位于仓库外临时目录。浏览器通过 SSE 消费与 `@ao/host` 相同的 `AO_EVENT` 协议。
8. 传统模式仅交付可切换底座：M1–M7 导航、当前模块标题、共享运行台账与「详细页后续 Issue 交付」说明；不得伪装完整 M1–M7 业务页。

## 3. 设计系统

- 80%+ Neutral 灰白；唯一品牌色 `#6D28D9`；状态色 `#15803D` / `#B91C1C`。
- 字号仅 `12/14/16/18px`，字重仅 `400/500/700`，间距为 4px 基础网格。
- 顶栏 `52px`；零渐变、零阴影、零循环动画、零装饰 emoji。
- 所有样式先定义语义 CSS Token，再进入组件；禁止组件内散落原始颜色与任意间距。
- 全部 `<button>` 可见文案 ≤6 字；专业错误码、公式与完整 JSON 退居折叠区或轨迹抽屉。
- 可见控件具备键盘焦点态；Tab 列表支持方向键；对话框支持 Escape 与焦点约束；对话流 `aria-live="polite"`。

## 4. 架构与数据边界

- 前端：React 19 + TypeScript + Vite；状态由单一 reducer/store 管理，`runtime.mutated` 与卡片动作共享同一台账来源。
- SSE 客户端：解析 `event: AO_EVENT` 与 `data: <JSON>`，按 `seq` 排序去重，断线显式提示，不静默伪造 Host 事件。
- Node 桥接：内置 HTTP 服务，绑定 `127.0.0.1`；提供健康检查、SSE、prompt、tool 调用与重置接口；生产模式同时服务 `dist/` 静态文件。
- 合成 Provider：OpenAI-compatible 回环端点，按 6 个冻结场景确定性路由到真实 MCP 工具；只在收到工具结果后生成运营白话终文。
- 运行库：仓库外临时目录，进程退出清理；不保存凭据、模型目录或原始业务数据。
- 前端不得直接访问文件系统、数据库或三仓；所有写操作必须经 Host / MCP。

## 5. 验收矩阵

| ID | 验收项 | 证据 |
| --- | --- | --- |
| W01 | 默认智能助手、双侧栏 `0px`、独立展开/收起、双模无刷新状态保持 | Vitest + Playwright |
| W02 | 克制 UI 令牌、4 字号、3 字重、4px 网格、按钮文案 ≤6 字、零渐变/阴影/emoji | 静态扫描单测 + 三视口截图 |
| W03 | Playwright `1440×900` / `845×900` / `390×844` 零横向溢出、`console.error=0` | E2E 报告 |
| W04 | 6 个快捷入口、欢迎引导、对话流、SSE 流式渲染、Enter/Shift+Enter、清空 | 单测 + E2E |
| W05 | 5 类卡片完整映射与 4 类人工审批真实工具调用 | 单测 + Host 桥接集成 + E2E |
| W06 | 7 类 Fail-Closed 原始错误码、恢复动作与 7 项溯源在轨迹中可追溯 | SSE 解析单测 + E2E |
| W07 | `runtime.mutated` 更新共享台账，双模切换后状态不丢失 | reducer 单测 + E2E |
| W08 | 真实 `@ao/host` + 真实 MCP + 回环合成 Provider 的 HTTP/SSE 桥接 | Node 集成测试 + smoke |
| W09 | TypeScript 全量 typecheck/build/test/coverage/smoke 与前端构建 | 命令日志 |
| W10 | AO 三项固定检查与仓库边界检查 | 命令日志 |
| W11 | 首轮独立全量复核（含变异测试或等效破坏性断言） | `review.md` |

## 6. 检查计划

```bash
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage
pnpm check
pnpm --dir apps/ao-workbench test:e2e
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <合成契约>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```

Playwright 必须覆盖三视口、默认折叠、双模切换、至少一次完整 E0 审批→工单签发流程、Q4 理由校验、轨迹展开与 `console.error=0`。

## 7. 未执行与限制

- 真实 DDA 契约与真实三仓数据：`NOT_RUN`，本 Issue 明确不需要。
- 真实外部 LLM 与自然语言通用路由：`NOT_RUN`；合成 Provider 只验证冻结 6 场景。
- 传统 M1–M7 详细页：不做，后续 Issue。
- 真实业务角色产品验收：`NOT_RUN`。
- Git 提交、推送、PR、合并、三端同步、关单：`NOT_RUN`，属 PM-Agent 职责。
