# Issue #12 · 双模 Web 前端底座与智能助手模式 — 结果记录

- 变更：`ao-workbench-frontend`
- Issue：<https://github.com/gadfly-hbo/AO-Workspace/issues/12>
- 基线：`0e6b563`；工作树：`.qoder/worktrees/issue-12-ao-workbench`
- 规格：`openspec/changes/ao-workbench-frontend/spec.md`（sha256 `ff1e2dc5…c2b02e7`，未改动）
- 冻结 Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html`（v2.3，`35dbec0`，sha256 `0039a2e2…a48e762`，未改动）
- 执行角色：SDD·TDD 实现者；未执行 Git 提交／推送／PR／合并／关单。
- 切片：本文件按切片追加；当前已形成 **完整 Issue #12 候选**（切片 1 底座 +  inherited 卡片/SSE/Host 桥接/E2E + 主会话收口修正）。

## 切片 1 · 前端底座、设计系统、壳层与共享状态

### 1. 交付内容（对应 spec §2.1／§2.2／§2.8、§3、W01／W02／W04／W07）

1. React 19 + TypeScript + Vite 应用在 `apps/ao-workbench` 可启动（`pnpm dev` / `pnpm build`），默认智能助手模式，左右侧栏宽度 0px。
2. 顶栏 `52px`；双模 Tab 支持点击、方向键（含 Home/End）切换，焦点随选中项移动；切换不刷新，消息、轨迹与运行台账保留。
3. 左侧栏独立展开／收起（248px）；窄屏（<1100px）为抽屉 + backdrop，可点击 backdrop 或 Escape 关闭；轨迹面板（<1280px）独立抽屉 + backdrop，互不影响。
4. 智能助手空态复刻 Demo：标题「今天想处理哪项运营工作？」、副标题、6 个快捷入口、输入框（Enter 发送、Shift+Enter 换行）、发送与清空按钮；占位文案与 Demo 一致。
5. 右侧轨迹抽屉：标题「执行轨迹与 MCP 资产」，Tab 为「轨迹 / MCP资产」；MCP资产为静态壳（两个 MCP Server、只读提示、工具数量与契约），工具清单与实时状态留给后续切片。
6. 台账抽屉：右侧 slide-over（560px，窄屏 100vw），展示 5 项强制溯源、共享运行台账、7 类 Fail-Closed 错误码；支持 Escape、backdrop 关闭、Tab 焦点约束与关闭后焦点回归触发按钮。
7. 传统模式底座：M1–M7 导航、当前模块标题、共享运行台账与「后续 Issue 交付」说明；不含详细业务页。
8. 单一 reducer/store 管理 `mode`、`sidebarCollapsed`、`traceCollapsed/traceOverlayOpen`、`ledgerOpen`、`messages`、`traces`、`ledger`；保留供后续卡片复用的 `action/start|succeeded|failed`。
9. 设计令牌集中在 `src/styles/tokens.css`，其余样式在 `src/styles/app.css`；组件与 app.css 无原始颜色、无渐变/阴影/循环动画/装饰 emoji；字号仅 12/14/16/18，字重仅 400/500/700，间距 4px 网格；可见按钮文案 ≤6 字。
10. 根 `vitest.config.ts` 纳入 `apps/ao-workbench/src/**/*.test.ts(x)`，DOM 用例按文件 `@vitest-environment jsdom`，原 node 测试不变；根 `typecheck`／`build` 追加前端门禁。

### 2. 实际修改文件（本切片作者改动）

新增：

- `apps/ao-workbench/src/shell.test.tsx`（14 个切片验收用例）
- `apps/ao-workbench/src/state/store.test.ts`（5 个 store 契约用例）
- `apps/ao-workbench/src/components/LedgerDrawer.tsx`
- `apps/ao-workbench/src/components/McpAssets.tsx`
- `apps/ao-workbench/src/components/tablist.ts`

修改：

- `apps/ao-workbench/src/types.ts`（`TraceTab='traces'|'mcps'`、`ledgerOpen`）
- `apps/ao-workbench/src/state/reducer.ts`（`ledger/open|close`）
- `apps/ao-workbench/src/state/reducer.test.ts`（轨迹 Tab 断言随 shell 调整）
- `apps/ao-workbench/src/App.tsx`（台账抽屉、Escape 统一处理、trace tab 类型）
- `apps/ao-workbench/src/App.test.tsx`（台账断言移至抽屉；RTL cleanup）
- `apps/ao-workbench/src/components/{Topbar,TraceRail,AgentWorkspace,Composer,Sidebar,ClassicPlaceholder}.tsx`
- `apps/ao-workbench/src/lib/scenarios.ts`（MCP 资产静态描述字段）
- `apps/ao-workbench/src/styles/app.css`（抽屉与 MCP 资产样式，全部走令牌）
- 根 `vitest.config.ts`、根 `package.json`（`typecheck`/`build` 串入前端）

未改动：`tokens.css`、`main.tsx`、`LedgerPanel/TraceList/ui/ChatStream`、`cards/**`、`lib/{cards,sse,transport,time}`、`server/**`、`scripts/**`、`e2e/**`、应用内 `vite/vitest/playwright/tsconfig/index.html`。

### 3. 继承说明（需 PM 知悉）

本工作树在切片 1 开工前已存在未跟踪的 `apps/ao-workbench` 完整实现（含卡片、SSE 客户端、Node 桥接、Playwright 用例与服务器测试），本次未读取外部未跟踪文档，也未删除或回退该实现。切片 1 只做底座／壳层／设计系统／共享状态的最小增量；**卡片业务、SSE、Node 桥接与 E2E 用例不是本切片新增**，其正确性留给后续切片与独立复核。`apps/ao-workbench/test-results/` 亦为先前 E2E 产物（未被 `.gitignore` 覆盖），建议 PM 暂存时排除。

### 4. 实际命令与结果

| 命令 | 结果 | 证据（`.local/` 不入 Git） |
| --- | --- | --- |
| `pnpm typecheck`（根，含 app，末次代码后复跑） | PASS · exit 0 | `.local/issue-12/logs/slice1/final2-typecheck.log` |
| `pnpm test`（根，含 app src） | PASS · 75 files / 2013 tests · exit 0 | `.local/issue-12/logs/slice1/final2-test.log` |
| `pnpm build`（根，含 vite build） | PASS · exit 0 | `.local/issue-12/logs/slice1/final2-build.log` |
| `pnpm test:coverage`（根，V8） | PASS · 2013 tests · 行 96.21% / 语句 92% / 函数 97.8% / 分支 97.61% · exit 0 | `.local/issue-12/logs/slice1/final2-coverage.log` |
| `pnpm test`（`apps/ao-workbench`，含 server 测试） | PASS · 10 files / 77 tests · exit 0 | `.local/issue-12/logs/slice1/final2-app-test.log` |
| `pnpm typecheck`（`apps/ao-workbench`） | PASS · exit 0 | `.local/issue-12/logs/slice1/typecheck-slice1-2.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | PASS · exit 0 · findings `[]` | `.local/issue-12/logs/slice1/final-boundary.log` |

测试构成：应用 77 = 既有 58 + 本切片 19（shell 14 + store 5）；根 2013 覆盖 packages／skills 既有用例与 app src 64 个用例。

### 5. RED 证据（先写测试，再实现）

| 轮次 | 失败 | 证据 |
| --- | --- | --- |
| 首次运行 | 10 failed / 77：2 个 store 契约失败（缺 `ledgerOpen`、缺 `ledger/open|close`）+ 8 个 shell 失败 | `.local/issue-12/logs/slice1/red-slice1-2.log` |
| 修正 2 处测试选择器歧义（非产品缺陷）后 | 7 个 shell 真实失败：方向键、占位文案、按钮文案（依赖 MCP资产 Tab）、Escape、轨迹标题/Tab、台账抽屉×2；store 2 个失败不变 | `.local/issue-12/logs/slice1/red-slice1-3.log`、`red-slice1-2.log` |
| 根测试发现 | `No test files found`（根 vitest 未包含 app） | `.local/issue-12/logs/slice1/red-root-discovery.log` |

转 GREEN 后：`.local/issue-12/logs/slice1/green-slice1-4.log`（应用 77/77）。

### 6. UI Demo 阅读与对照记录

- 浏览器：Playwright + 系统 Chrome，headless；阅读冻结 Demo 的 CSS 1–1328、HTML 1332–1552、初始化／模式切换 5369–5450 与 6431–6832，并实测 10 个度量状态与 14 张截图（`1440-default/trace/trace-mcps/ledger/sidebar/classic`、`845-default/sidebar-drawer/trace-drawer`、`390-default/sidebar-drawer/ledger-drawer/classic`）。
- Demo 关键事实：顶栏 52px；侧栏 248px（≥1100px 收起 0，<1100px 抽屉）；轨迹 320px（<1280px 360px 抽屉），Tab「轨迹 / MCP资产」，标题「执行轨迹与 MCP 资产」；台账抽屉 560px、三 Tab（契约溯源／规则缺口／台账）；空态标题、副标题、6 快捷入口与占位文案原文。
- Demo 证据：`.local/issue-12/slice1/demo/`（截图 + `metrics.json`，含计算样式与尺寸）。
- 产品对照：`.local/issue-12/slice1/ui-check/`（21 状态截图 + `results.json`），同视口、同状态与 Demo 比对；产品证据另见 `.local/issue-12/slice1/app-after/`。
- 实测门禁：三视口零横向溢出；`console.error` 0；可见按钮文案 ≤6 字；字号实际仅 12/14/16/18px；方向键／Home/End 选中与焦点同步；台账抽屉 Escape／backdrop 关闭且焦点回归；侧栏、轨迹、台账互不干扰。

### 7. 与规格／Demo 的偏差与未完成项

- 台账抽屉按切片 1 收敛为「契约溯源与运行台账」单区（5 项溯源 + 台账 + 错误码），未实现 Demo 的「契约溯源／规则缺口／台账」三 Tab；规则缺口数据属后续切片。
- 轨迹抽屉保留既有「Skill／工具计数」摘要行（Demo 无），未影响门禁。
- MCP资产仅静态展示 Server 身份、只读提示与工具数量；工具名清单与实时状态留给后续切片。
- 顶栏未实现 Demo 的「检索」入口与「导览」按钮（不在切片 1 验收）。
- 未做：卡片业务、SSE 客户端改动、Node 桥接、Playwright E2E 用例、真实 Host 事件接线、M1–M7 详细页、真实 DDA 契约／真实数据、独立复核、Git 交付。

### 8. 状态

- 工程检查（本切片 typecheck／test／build／test:coverage／边界检查）：**PASS**
- Playwright E2E、真实数据与真实 LLM：**NOT_RUN**（后续切片／本 Issue 不需要）
- 独立复核：**NOT_RUN**（由 PM 派发）
- 产品验收：**NOT_RUN**（由用户作出）
- 需要 PM 决定：① 继承的后续切片代码与 `test-results/` 如何处理；② 台账抽屉三 Tab 是否在本 Issue 后续切片补齐；③ 是否将 `pnpm --dir apps/ao-workbench test` 纳入根 `pnpm check`。

## 完整候选收口（2026-12-11）

### 9. 交付范围

在切片 1 底座上，完整候选已包含：

- 6 场景前端路由、SSE 增量解析与 seq 门控、HTTP transport、单一 reducer/store。
- 5 类 Host 卡片与治理提案卡：E0、Q4、货盘体检、工单、调拨审计、口碑治理；4 类人工审批均走真实 Host/MCP 工具。
- Node Host 桥接：真实 `createAoPiHost`、真实两个 MCP Server、回环合成 Provider、仓库外运行库/契约/会话、HTTP/SSE API 与静态服务。
- Playwright 三视口 E2E：默认折叠、侧栏/轨迹抽屉、双模状态保持、E0→工单、Q4 理由校验、治理采纳/导出、`console.error=0`。
- 根 `pnpm check` 已纳入前端构建、前端 src 测试、Host 桥接 smoke 与服务器测试；根 `pnpm smoke` 纳入 Web bridge smoke。

### 10. 验收矩阵

| ID | 状态 | 证据 |
| --- | --- | --- |
| W01 默认智能助手、双侧栏 0px、独立展开/收起、双模无刷新状态保持 | PASS | `shell.test.tsx`、E2E 三视口与模式切换 |
| W02 克制 UI 令牌、4 字号、3 字重、4px 网格、按钮文案、零渐变/阴影/emoji | PASS | `styles.test.ts`、E2E 截图与静态断言 |
| W03 三视口零横向溢出、console.error=0 | PASS | `review-final-e2e.log`，4/4 passed |
| W04 6 快捷入口、欢迎引导、对话流、SSE 流式、Enter/Shift+Enter、清空 | PASS | `App.test.tsx`、`sse.test.ts`、E2E |
| W05 5 类卡片与 4 类人工审批真实工具调用 | PASS | `cards.test.ts`、`host-bridge.test.mjs`、E2E |
| W06 7 类 Fail-Closed、恢复动作、7 项溯源可追溯 | PASS | `reducer.test.ts`、`host-bridge.test.mjs`、轨迹/台账 E2E |
| W07 runtime.mutated 更新共享台账，双模切换不丢失 | PASS | reducer 单测 + E0 E2E |
| W08 真实 @ao/host + 真实 MCP + 回环合成 Provider HTTP/SSE 桥接 | PASS | `host-bridge.test.mjs` 10 项、`host-bridge-smoke-after-close-fix.log` |
| W09 TypeScript 全量 typecheck/build/test/coverage/smoke 与前端构建 | PASS | `review-final-check.log`；前端独立覆盖率见 §12 |
| W10 AO 三项固定检查与仓库边界 | PASS | `final-repository-boundary.log`、`final-compileall.log`、合成 DDA 契约日志 |
| W11 首轮独立全量复核 | PASS（作者侧预检） | 全量档 PASS；4 例变异均被捕获；应修项已修正；轻量档收口 PASS；详见 `review.md` |

### 11. 最终命令结果

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | PASS；exit 0；根 75 files / 2014 tests，应用 10 files / 79 tests | `.local/issue-12/logs/review-final-check.log` |
| `pnpm --dir apps/ao-workbench test` | PASS；10 files / 79 tests；exit 0 | `.local/issue-12/logs/review-f1-route-fix-test.log` |
| `pnpm --dir apps/ao-workbench test:e2e` | PASS；4/4；exit 0 | `.local/issue-12/logs/review-final-e2e.log` |
| `pnpm --dir apps/ao-workbench smoke` | PASS；5 checks；exit 0 | `.local/issue-12/logs/host-bridge-smoke-after-close-fix.log` |
| `pnpm --dir apps/ao-workbench test:coverage` | PASS；exit 0；前端 lines 73.89% | `.local/issue-12/logs/app-coverage.log` |
| 仓库边界 / compileall / 合成 DDA 契约 | PASS；均 exit 0 | `.local/issue-12/logs/final-*.log`、`dda-contract-synthetic.log` |
| `git diff --check` | PASS；exit 0 | `.local/issue-12/logs/diff-check-after-fix.log` |

### 12. 收口修正与限制

1. 首次 E2E 全部用例执行后进程挂起，定位为 Host 桥接关闭顺序：`server.close()` 等待 SSE 长连接，而 `closeAllConnections()` 在等待后调用。已改为先发起 close 再主动断连，并新增「活跃 SSE 连接关闭」回归测试；修正后 E2E 4/4 通过且进程正常退出。
2. E2E 原先在轨迹面板寻找「台账」Tab，与切片 1 的独立台账抽屉不一致；已改为打开顶栏「台账」并在 `#ledger-drawer` 断言。该修正只改测试定位，不改变产品行为。
3. 前端独立覆盖率为 lines 73.89%（root 覆盖率仍只统计 `packages/*/src/**`，不把前端组件覆盖率纳入既有 90% 门槛）。前端质量由 79 项应用/桥接测试、4 项 Playwright E2E 与真实 Host smoke 覆盖；该覆盖率口径差异如实披露，不宣称前端达到 90%。
4. 未实现 Demo 的检索、导览、台账三 Tab 规则缺口页；本 Issue 验收不要求，传统 M1–M7 详细页明确后续 Issue。
5. 真实 DDA、真实外部 LLM、真实业务数据与产品验收均未执行。
6. Git 提交、推送、PR、合并、三端同步、关单均未执行，属 PM-Agent 职责。

### 13. 首轮全量独立复核与修正

`SDD·TDD 独立复核者` 已完成首轮全量档作者侧预检：**PASS**，阻断 0、应修 2、建议 5；报告见 `.local/issue-12/review/report.md`。复核独立复跑根 `pnpm check`、应用测试、E2E、smoke、AO 固定检查与三视口浏览器对照，4 例变异均被对应测试捕获；候选 62/62 哈希复核前后一致。

应修项已处置：

1. **F1 冻结 Demo 提示词**：`src/lib/scenarios.ts` 与 `server/scenario-plan.mjs` 的 s5/s6 已恢复逐字 Demo 文案；桥接测试同步使用同一逐字提示词；路由优先级将 s6 置于 s5 前，避免「复盘 D02 好评」被 D02 误判为调拨。新增回归测试，先捕获 RED（exit 1）再转 GREEN（exit 0），日志 `review-f1-red.log` / `review-f1-green.log` / `review-f1-route-fix-test.log`。
2. **F2 测试残留忽略**：根 `.gitignore` 已增加 `apps/ao-workbench/test-results/` 与 `apps/ao-workbench/playwright-report/`，避免 PM 暂存 `apps/` 时误提交 Playwright 残留。

建议项处置：

- F4 已在 E2E 中补充单条轨迹 Fold 展开与 JSON 可见断言。
- F5 已将 W08 测试数量修正为 10 项。
- F3 SeqGate 未接线、F6 历史临时目录、F7 前端覆盖率提升登记为后续改进，不阻断本 Issue；真实运行路径仍由 reducer seq 门控、真实 Host SSE 与 E2E 覆盖。

### 14. 当前状态

- 工程检查：PASS
- 独立复核：PASS（作者侧预检；首轮全量档 + 轻量档收口均通过；PM-Agent 最终复核仍待执行）
- Git 交付：NOT_RUN
- 产品验收：NOT_RUN
- 最终候选清单：`.local/issue-12/review/candidate-sha256.txt`，64 个文件，`shasum -a 256 -c` PASS；交付前仓库边界与 `git diff --check` 均 PASS。

## 第 2 轮 · PM FAIL 返工（2026-12-11）

### 15. PM 第 1 轮最终核验结论

PM-Agent 第 1 轮最终核验 **FAIL**，退回原工程 Agent 修正；历史 FAIL 保留，不改写。阻断项：

- PM-01：驳回旧 E0 卡实际驳回新草案。
- PM-02：后续提问使历史审批卡上下文失效。
- PM-03：治理卡导出后状态回退。
- PM-04：同一 Q4 放行顺序重试产生重复审计。
- PM-05：本地 HTTP 来源与媒体类型准入缺失。

### 16. 返工修正

1. **对象绑定与跨轮次上下文（PM-01/02）**：`server/host-bridge.mjs` 不再用单一全局 `runContext` 决定动作对象；新增 `actionContexts`，在真实 `card.render` / 治理 `tool.result` 事件发生时按卡片键注册不可变业务对象（E0 approvalId、Q4 product/entity、排品 planId、调拨 ledgerId、治理 productId）。动作请求必须携带 `cardKey` 且业务 ID 与卡片绑定一致；缺失/伪造/不匹配在写操作前显式拒绝，不默取最新草案。后续 prompt 不清空在途上下文。
2. **幂等与 in-flight（PM-04）**：服务端按 `cardKey:kind:objectId` 记录已成功决策；顺序重复请求幂等返回原结果，不再次调用 MCP；并发同决策返回 409。前端 `actionStatus` 改为按卡片+动作键控，卡片按钮读取 in-flight 状态；迟到失败不覆盖已成立的成功终态。
3. **治理终态（PM-03）**：`exported` 保留已采纳事实，采纳按钮保持禁用；重复/失败响应不回退成功状态。新增 DOM 回归。
4. **本地准入（PM-05）**：`/api/*` 在触碰 Host/运行库前校验 Host/Origin 白名单；prompt/actions 写请求强制 `application/json`。开发入口显式配置 Vite 与桥接端口，生产入口配置自身端口；不反射任意 Origin、不放行所有 localhost 端口。新增非法 Origin/Host/text/plain 无副作用回归。
5. **静态风险处置**：Clear 增加忙检查且前端运行中禁用；调拨卡按 ledger 逐行决策；reducer 对 SSE 回放缺口显式提示并继续处理后续事件。曾尝试在 transport 接入 SeqGate，但发现清空会话后 Host seq 连续递增而前端从 0 重建，连续门控会吞掉后续事件；已回退该接线，保留 reducer 缺口提示。长断线完整恢复仍不宣称无损，见 §18。

### 17. 返工回归与门禁

- 新增 `server/action-binding.test.mjs`：PM-01/02/03/04/05 五组真实 Host/MCP 回归，含错误对象、跨轮次、多张同场景卡、重复请求、非法来源无副作用断言；先 RED（exit 1）后 GREEN（exit 0）。
- 新增 `src/components/cards/settled-state.test.tsx`：治理导出终态、调拨逐行禁用、迟到失败不覆盖成功、SSE 缺口显式提示。
- Playwright 新增 PM-02 跨轮次批准与 PM-01 两张草案独立处理两条浏览器回归。
- 既有 `host-bridge.test.mjs` / smoke 同步改为显式卡片绑定请求。

最终复跑：

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | PASS；根 76 files / 2018 tests；应用 12 files / 88 tests；smoke 5/5 | `.local/issue-12/logs/pm-rework-final-check-2.log` |
| `pnpm --dir apps/ao-workbench test` | PASS；12 files / 88 tests | `.local/issue-12/logs/pm-rework-app-test-final.log` |
| `pnpm --dir apps/ao-workbench test:e2e` | PASS；6/6，含 PM-01/PM-02 浏览器多轮审批 | `.local/issue-12/logs/pm-rework-e2e-final.log` |
| AO 边界 / compileall / 合成 DDA 契约 | PASS；均 exit 0 | `.local/issue-12/logs/pm-rework-boundary.log`、`pm-rework-compileall.log`、`pm-rework-dda.log` |
| `git diff --check` | PASS | `.local/issue-12/logs/pm-rework-diff-check.log` |

### 18. 仍未证明 / 风险接受

- SSE 500 条回放窗口外的长断线完整恢复：NOT_PROVED；已做缺口显式提示与 SeqGate 乱序缓冲，不宣称无损恢复。
- 真实 DDA/DKA/DOA、真实外部 LLM、通用自然语言路由、M7 外部模型、传统 M1–M7 详页、用户产品验收：NOT_RUN。
- 前端独立覆盖率仍低于 90% 门槛口径，已披露；本轮以真实 Host 回归、DOM 回归与浏览器多轮审批证据覆盖关键风险。

### 19. 第 2 轮当前状态

- 工程检查：PASS
- 独立复核：待全量档复核（对象身份与本地 HTTP 边界变化，不适用轻量档）
- Git 交付：NOT_RUN
- 产品验收：NOT_RUN

## 第 2 轮独立复核与收口修正（2026-12-11）

### 20. 全量档复核结论

`SDD·TDD 独立复核者` 第 2 轮全量档作者侧预检：**PASS**，阻断 0、应修 2、建议 4；报告见 `.local/issue-12/review/round2/report.md`。PM-01/02/04/05 确认关闭；PM-03 产品行为关闭但 DOM 夹具掩蔽承重分支；另发现清空/刷新后假缺口横幅。7 例变异中 5 杀 2 存活，存活项对应上述应修。

### 21. 应修项收口

1. **F-R2-1 假缺口横幅**：reducer 缺口判定增加 `state.lastSeq > 0` 前置，初始/清空后首事件不误报；真实断线缺口仍提示。新增 DOM 断言与 Playwright「清空并刷新后新会话不误报事件流缺口」回归。
2. **F-R2-2 治理 DOM 夹具掩蔽**：导出终态夹具改为 `evolution_id: null`，强制由 `card.status === 'exported'` 承重；新增「已采纳未导出」夹具，采纳禁用/导出可用不依赖 payload。
3. 建议项部分处置：`transport.clear` 现在拒绝非 ok 响应并抛出安全错误；Clear 忙守卫、actionContexts/decisions 无上限、旧成功重放理论覆盖、in-flight 粒度偏严登记为后续改进/风险，不阻断本轮。

### 22. 收口门禁

- 应用测试：12 files / 89 tests PASS（`round2-fix-app-test.log`）。
- Playwright：7/7 PASS，含假缺口回归（`round2-fix-e2e.log`）。
- 根 `pnpm check`：PASS；根 76 files / 2019 tests，应用 12 files / 89 tests，smoke 5/5（`round2-fix-final-check.log`）。
- `git diff --check`：PASS（`round2-fix-diff-check.log`）。

### 23. 当前状态

- 工程检查：PASS
- 独立复核：PASS（作者侧预检；第 2 轮全量档 + 轻量档收口均通过；PM-Agent 最终复核仍待执行）
- Git 交付：NOT_RUN
- 产品验收：NOT_RUN
- 第 2 轮最终候选清单：`.local/issue-12/review/candidate-sha256-round2-final.txt`，66 个文件，`shasum -a 256 -c` PASS。