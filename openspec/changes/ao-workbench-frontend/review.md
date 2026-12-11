# Issue #12 · 独立复核报告（作者侧预检 · 首轮全量档）

> 本报告由主会话从 `.local/issue-12/review/report.md` 落盘，保留首轮全量档证据。首轮应修项 F1/F2 与建议项 F4/F5 已修正；轻量档收口复核结论见文末附录 A。

- 复核模式：**作者侧预检**（SDD·TDD 独立复核者，未参与候选任何实现；不冒充 PM-Agent 最终复核）
- 复核档位：**全量档**（首轮，含变异测试、全量门禁复跑、三视口亲自浏览器对照）
- 候选身份：基线 `0e6b5634fae541afa6cb23b92e04d3f97696813f`，分支 `worktree-issue-12-ao-workbench`，候选未提交（4 个跟踪文件修改 + `apps/`、`openspec/changes/ao-workbench-frontend/` 未跟踪，共 62 文件）
- 冻结规格：`openspec/changes/ao-workbench-frontend/spec.md`（sha256 `ff1e2dc5…c2b02e7`，复核时复验一致）
- 冻结 Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html`（sha256 `0039a2e2…a48e762`，复核时复验一致，docs/ 零改动）
- 候选哈希：复核开始与结束各执行一次 `shasum -a 256 -c .local/issue-12/review/candidate-sha256.txt`，均 **62/62 OK**，候选未被复核污染
- 临时文件：仅写入 `.local/issue-12/review/`；未改源文件/测试/规格；未做任何 Git 写操作
- 运行环境：macOS arm64，Node v24/v25（bash 环境），系统 Chrome headless（channel chrome），产品入口 `node apps/ao-workbench/server/index.mjs`（生产模式，dist 静态 + 真实 Host 桥接，127.0.0.1:8787）

## 1. 预期清单（打开实现前自 spec §2/§5 导出）

| ID | 预期（spec 原文要点） |
| --- | --- |
| W01 | 默认智能助手、左右侧栏 0px、顶栏独立展开/收起、双模切换不刷新不丢对话/轨迹/台账 |
| W02 | 80%+ Neutral + #6D28D9 + #15803D/#B91C1C；字号仅 12/14/16/18；字重仅 400/500/700；4px 网格；零渐变/阴影/循环动画/装饰 emoji；button 文案 ≤6 字 |
| W03 | Playwright 1440×900 / 845×900 / 390×844 零横向溢出、console.error=0 |
| W04 | 6 快捷入口、欢迎引导、对话流、SSE 流式、Enter 发送/Shift+Enter 换行、清空 |
| W05 | 5 类卡片完整映射 + 4 类人工审批真实工具调用 |
| W06 | 7 类 Fail-Closed 原始错误码、恢复动作、7 项溯源在轨迹/台账可追溯 |
| W07 | runtime.mutated 更新共享台账，双模切换不丢失 |
| W08 | 真实 @ao/host + 真实两 MCP Server + 回环合成 Provider 的 HTTP/SSE 桥接 |
| W09 | 全量 typecheck/build/test/coverage/smoke 与前端构建 |
| W10 | AO 三项固定检查与仓库边界 |
| W11 | 首轮独立全量复核（本报告） |

## 2. 逐项矩阵（基准 → 预期 → 实际 → 证据 → 差异 → 结论）

| 基准条目 | 预期 | 实际代码/真实产品状态 | 证据（截图/实跑） | 差异 | 结论 |
| --- | --- | --- | --- | --- | --- |
| W01 默认与双模 | 默认 agent、双侧栏 0px、独立开合、切换不丢状态 | `reducer.ts:26-48` initialState；`App.tsx:141-145` setMode 不清状态；产品实测 sidebar=0/trace=0/topbar=52，展开 248/320 | `ui/prod-1440-default.png`、`prod-1440-sidebar.png`、`prod-1440-classic.png`；metrics sidebarWidth 0→248→0；E2E test1 复跑 PASS | 无 | 通过 |
| W02 克制 UI | 令牌/字号/字重/网格/按钮文案/零装饰 | `tokens.css` 全令牌；`styles.test.ts` 静态门禁（调色板、禁渐变阴影动画 emoji、4px 网格、外网扫描）；浏览器 computed 实测 fontSizes={12,14,16,18}、fontWeights={400,500,700}、按钮文案全部 ≤6 字、nonNeutral 元素占比 6.4%（1440） | `ui-results.json` prod-1440-default-metrics；styles.test 3/3 PASS；变异 M4 证明门禁有效 | 无 | 通过 |
| W03 三视口 | 零横向溢出、console.error=0 | 产品 1440/845/390 实测 scrollWidth==innerWidth（含侧栏抽屉、轨迹抽屉、台账抽屉开启态）；console.error 全程 0 | `ui/prod-{1440,845,390}-*.png`；E2E 4/4（含 afterEach console 断言）复跑 PASS | 无 | 通过 |
| W04 空态与输入 | 6 入口/欢迎/对话流/SSE 流式/Enter/Shift+Enter/清空 | `Composer.tsx` Enter/Shift+Enter；`AgentWorkspace.tsx:56` aria-live；实测 Shift+Enter 得 `"测试换行\n第二行"`、Enter 发送、清空回空态；SSE 流式经 host-bridge 真实事件 | `ui-results.json`（shift+enter newline、enter sends、clear resets）；`prod-1440-after-clear.png` | s5/s6 入口提示词与冻结 Demo 不一致（见发现 F1） | 通过（附 F1） |
| W05 卡片与审批 | 5 类卡片 + 4 类人工审批真实工具 | `cards/*.tsx` + `host-bridge.mjs:250-385` 动作全部 `host.executeTool`；E0 reviewer / Q4 operator+reason / transfer decidedBy / governance approvedBy 服务端 requireText 强制；前端仅可见合成操作人（SYN-WORKBENCH-*，卡片明示「非真实员工」） | E0→工单实测 `prod-1440-e0-pending.png`、`prod-1440-e0-workorder.png`（CG-2612-00001）；Q4 `prod-1440-q4-blocked/ready.png`；host-bridge.test 10/10 复跑 PASS | 无 | 通过 |
| W06 Fail-Closed 与溯源 | 7 码+恢复动作+7 项溯源可追溯 | `reducer.ts:127-150` 提取 code/recovery；`TraceList.tsx` 展示错误码/恢复动作/入参出参/耗时/溯源；`LedgerPanel.tsx` 5 项溯源+7 项明细折叠+7 码参考表；实测台账抽屉 5 项溯源真实值（DDA 1.0.1、SNAP-SYN-…、DOA 1.0.0、ao-rules-v2.0.0、N/A） | `prod-1440-ledger.png`、`prod-1440-trace-expanded.png`；reducer.test 11/11 | E2E 未点击展开单条轨迹 Fold（见 F4） | 通过（附 F4） |
| W07 共享台账 | runtime.mutated 归并、切换不丢 | `reducer.ts:282-296`；传统模式页共享台账实测 3 条；切回智能助手状态保留 | `prod-1440-classic.png`；state kept=true；变异 M3 杀死 6 测试 | 无 | 通过 |
| W08 真实装配 | 真实 Host/MCP/回环 Provider | `host-bridge.mjs:12-13` import 真实 `createAoPiHost`/`SYNTHETIC_DDA_CONTRACT`；health 6 skills/15 tools；smoke 断言 SSE 不泄露合成 key；前端 grep 无 key；运行库在系统临时目录 | smoke 5/5；host-bridge.test 10/10；`grep sk-ao` src/dist 为空 | 无 | 通过 |
| W09 工程门禁 | 全量通过 | 复跑 `pnpm check`（typecheck/build/coverage 2013/sdk-boundary/smoke/app test 78）exit 0；app test 78；e2e 4/4；smoke 5；git diff --check exit 0 | `.local/issue-12/review/logs/full-chain.log` | 无 | 通过 |
| W10 固定检查 | 契约/边界/compileall | 边界 PASS（violations 0，含 .db 模式自检）；compileall exit 0；DDA 契约：用 `@ao/mcp` 导出的 SYNTHETIC_DDA_CONTRACT 重新生成 JSON 后 verify PASS（v1.0.1，5 拒绝路径） | `full-chain.log` [5]-[7]；`review/dda-contract-synthetic.json` | 直接对 `contracts/dda-consumption-v1.json` 跑会失败（该文件是消费声明而非 DDA 契约）；作者日志所用为合成契约，口径一致 | 通过（附说明） |
| W11 独立复核 | 本报告 | — | 本报告 + `review/ui/`、`review/ui-results*.json`、`review/logs/` | — | 通过 |

## 3. 独立复跑命令与结果

| 命令 | 结果 |
| --- | --- |
| `pnpm check`（根） | PASS exit 0（2013 tests；coverage 行 96.21% 仅 packages；含 app 78 tests） |
| `pnpm --dir apps/ao-workbench test` | PASS 10 files / 78 tests |
| `pnpm --dir apps/ao-workbench test:e2e` | PASS 4/4（4.8s） |
| `pnpm --dir apps/ao-workbench smoke` | PASS 5 checks |
| `verify_dda_contract.py --contract <重新生成的合成契约>` | PASS exit 0 |
| `verify_repository_boundary.py` | PASS violations 0 |
| `python3 -m compileall -q src tests` | PASS exit 0 |
| `git diff --check` | PASS exit 0 |
| 亲自浏览器（3 视口 × 产品 + 3 视口 × Demo） | 全部断言通过，console.error=0（`ui-results.json` 41 steps + part2 日志） |
| 忙时 Fail-Closed 并发双 POST ×5 | 5/5 第二请求 409 |
| SSE 断线（SIGTERM 隔离实例） | 横幅「事件流已断开」+「重连」按钮出现；实例优雅退出且临时目录清理 |

## 4. 变异测试（scratch 隔离副本 `.local/issue-12/review/scratch/ao-root/`，备份还原 + SHA-256 核对）

| # | 变异 | 被杀证据 | 还原核对 |
| --- | --- | --- | --- |
| M1 | `reducer.ts:242` seq 门控改 `if (false)` | reducer.test「重复 seq 或旧 seq 事件被忽略」FAIL（1/11） | cc3b0dba… == 候选 |
| M2 | `host-bridge.mjs:313` Q4 `<10` 改 `<1` | host-bridge.test「S3」FAIL：expected 200 to be 400 | 848b67e2… == 候选 |
| M3 | `reducer.ts` runtime.mutated 不写台账 | reducer.test+App.test 6 FAIL（台账/切换保持/抽屉） | cc3b0dba… == 候选 |
| M4 | `app.css` 注入 box-shadow | styles.test「无渐变/阴影/动画」FAIL | fb7c7750… == 候选 |

还原后 scratch 全量 78/78 GREEN；未使用 git checkout/reset。

## 5. 分级发现

**阻断：0**

**应修：**
- F1 `apps/ao-workbench/src/lib/scenarios.ts:44,51`（及 `server/scenario-plan.mjs:92,108`）：s5/s6 快捷入口提示词与冻结 Demo（demo 行 2462/2470）不逐字一致（Demo：「巡检满 2,000 人购买的错配库存…」/「复盘 D02 买家好评并采纳抱娃不勾丝升级卖点…」）。标签一致、路由与工具链不受影响，但 spec §2.2 要求主画布复刻冻结 Demo，result.md 未披露该偏差。影响：Demo 对照时 2/6 入口发送文本不一致。建议恢复逐字提示词或由 PM 记录偏差决定。
- F2 `apps/ao-workbench/test-results/` 未被 .gitignore 覆盖（result.md §3 已提示）。本次 E2E 复跑重新生成 `.last-run.json`（不在 62 文件候选清单内）。影响：PM 暂存 `apps/` 时可能误提交测试残留。建议加入忽略或暂存时显式排除。

**建议：**
- F3 `src/lib/sse.ts:91` SeqGate 仅被单测引用，生产路径靠 reducer `seq <= lastSeq` 丢弃门控，不缓冲乱序事件（仅 replay 缓冲溢出才可能产生空洞，概率低）。建议接线或注释说明。
- F4 `e2e/workbench.spec.ts:118-122` 未点击展开轨迹 Fold（spec §6「轨迹展开」仅覆盖到抽屉级）；亲自实测展开入参/出参 JSON 可用。建议补一条展开断言。
- F5 result.md W08 写「host-bridge.test.mjs 9 项」，实际 10 项；文字口径小偏差。
- F6 系统临时目录现存 17 个 `ao-workbench-*` 残留（时间戳 15:33–16:05，主要来自早期挂起 E2E 被硬杀与我方一次 e2e webServer 拆卸竞态；优雅退出路径已验证清理有效，含本次生产服务器与隔离实例）。建议启动时清扫旧目录或由 PM 清理现存残留；数据均为合成、在仓库外，边界检查 PASS。
- F7 前端独立覆盖率 lines 73.89%（未纳入 90% 门槛，已如实披露）。建议后续 Issue 补组件层测试。

## 6. 未验证项

- 真实 DDA / 真实外部 LLM / 真实业务数据 / 产品验收 / Git 交付：NOT_RUN（spec 明确不在本 Issue 范围）。
- 传统 M1–M7 详细页：未实现（spec 明确后续 Issue），底座与「后续 Issue 交付」说明已实测。
- Demo 检索/导览/台账三 Tab 规则缺口页：未实现（result.md 已披露，spec 验收不要求）。

## 7. 结论

**PASS**（作者侧预检，全量档）。阻断 0、应修 2（F1、F2）、建议 5（F3–F7）。F1/F2 不阻断功能与安全，但建议在 PM 回执前处置或显式记录。本报告不替代 PM-Agent 最终复核、用户产品验收与 CI。

## 附录 A · 轻量档收口复核（2026-12-11）

- 复核模式：作者侧预检 · 轻量档（第 2 轮，改动限于首轮发现范围）；完整记录见 `.local/issue-12/review/light/report.md`。
- 候选哈希：63/63 OK，exit 0；较首轮 62 文件新增 `src/lib/scenarios.test.ts` 回归断言。冻结 spec 与 Demo 哈希未变。
- F1：s5/s6 前端与服务端提示词逐字等于冻结 Demo；桥接测试 PROMPTS 同步；路由 s6 优先于 s5，避免「复盘 D02 好评」被 D02 误判为调拨；逐字断言与 D02 好评路由断言通过，RED/GREEN 证据齐全。
- F2：`.gitignore` 已忽略 `apps/ao-workbench/test-results/` 与 `playwright-report/`。
- F4：E2E 已点击轨迹 Fold 并断言入参/出参 JSON 可见；4/4 通过。
- F5：result.md W08 已修正为 10 项；最终根 2014 项、应用 79 项、smoke 5 项均与日志一致。
- 结论：**PASS（轻量档）**，阻断 0、应修 0、新增建议 0。
- 未做项：变异测试（首轮已做 4 例）、全量门禁复跑、全量逐项矩阵与浏览器全量同视口对照；本轮 UI 可见变化仅快捷入口文案，已逐字核对冻结 Demo 并由测试/E2E 覆盖。
- 本结论不冒充 PM-Agent 最终复核；PM 侧仍须按工程规范组织最终复核与 Git 交付。

## 附录 B · PM 第 1 轮最终核验 FAIL 与返工记录（2026-12-11）

- PM-Agent 第 1 轮最终核验结论：**FAIL**（PM-01/02 为 P1 阻断；PM-03/04/05 为 P2）。原始 PM 判定见主仓 `.local/issue-12-pm/pm-review.md`；本附录保留历史，不改写首轮作者侧预检结论。
- 返工范围：动作对象绑定、跨轮次上下文、决策幂等、治理终态、本地 HTTP 准入、Clear 忙检查、调拨逐行决策、SSE 缺口显式提示。
- 新增永久回归：`server/action-binding.test.mjs`（真实 Host/MCP，错误对象/跨轮次/多卡/重复/非法来源无副作用）、`src/components/cards/settled-state.test.tsx`（治理终态/逐行/迟到失败/缺口）、Playwright PM-01/PM-02 浏览器多轮审批。
- 返工中曾尝试 transport 接入 SeqGate，但清空会话后 Host seq 连续递增导致前端连续门控吞事件；已回退，改为 reducer 缺口显式提示。该过程与限制已写入 result.md。
- 本轮涉及对象身份与本地 HTTP 边界变化，按工程规范需 **全量档独立复核**；轻量档不足以覆盖。当前待最终门禁复跑与全量复核。

## 附录 C · 第 2 轮全量档复核与收口（2026-12-11）

- 复核模式：作者侧预检 · 第 2 轮全量档；完整报告见 `.local/issue-12/review/round2/report.md`。
- 结论：**PASS**，阻断 0、应修 2、建议 4；候选 66/66 哈希前后一致；7 例变异 5 杀 2 存活，存活项对应应修。
- PM 项：PM-01/02/04/05 关闭；PM-03 产品行为关闭，但 DOM 夹具 `evolution_id` 非 null 掩蔽承重分支。
- 应修收口：
  - F-R2-1：reducer 缺口判定增加 `lastSeq > 0`，初始/清空后首事件不误报；新增 DOM 与 Playwright 回归。
  - F-R2-2：治理导出/采纳 DOM 夹具改为 `evolution_id: null`，由卡片状态承重；新增已采纳未导出夹具。
  - `transport.clear` 拒绝非 ok 响应；其余建议登记后续。
- 收口门禁：根 2019 tests、应用 89 tests、Playwright 7/7、smoke 5/5、AO 固定检查、diff --check 均 PASS。
- 本结论不冒充 PM-Agent 最终复核；PM 侧仍须按工程规范组织最终复核与 Git 交付。

## 附录 D · 第 2 轮轻量档收口确认（2026-12-11）

- 复核模式：作者侧预检 · 轻量档（改动限于第 2 轮全量档应修项）；完整报告见 `.local/issue-12/review/round2-light/report.md`。
- 结论：**PASS**，阻断 0、应修 0；候选 66/66 哈希 OK，仅 6 个发现清单内文件变化。
- F-R2-1：初始/清空后首事件不误报缺口，真实缺口仍提示；DOM 与 Playwright 回归通过，截图无假横幅。
- F-R2-2：治理导出/采纳夹具 `evolution_id: null`，卡片状态承重分支被自动化钉住。
- 建议项：`transport.clear` 拒绝非 ok；其余登记后续，不阻断。
- 本结论不冒充 PM-Agent 最终复核；PM 侧仍须按工程规范组织最终复核与 Git 交付。
