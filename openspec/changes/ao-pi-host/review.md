# Issue #11 · AoPiHost 独立复核报告（首轮 · 全量档 · 作者侧预检）

> 本报告由主会话从 `.local/issue-11/review/report.md` 原样落盘，以保留首轮全量档证据。复核完成后工程 Agent 已修正其中 3 个次要发现（空断言、结果记录引用、SDK 完整性证据）；最新候选的收口门禁与轻量档复核另见本文件末尾。

- 复核模式：**作者侧预检（全量档）**。本报告是「SDD·TDD 独立复核者」对固定候选的首轮全量独立复核，**不等同于** PM-Agent 组织的最终工程验收，不替代 CI、用户确认或 Git 交付。
- 复核档位：**全量档**（首轮，含变异测试 3 例）。
- 候选身份：未提交工作树。已跟踪根配置修改（package.json / pnpm-lock.yaml / pnpm-workspace.yaml / vitest.config.ts）+ 未跟踪 `packages/ao-host/`、`openspec/changes/ao-pi-host/`。
- 基线 HEAD：`e64084e66b7c85a53148ffd4eeb28de6c189d472`（已核对一致）。
- 分支：`worktree-issue-11-ao-pi-host`。
- 工作目录：`/Users/bendandebaba/DevWorkSpace/Audience-Operation-Workspace/.qoder/worktrees/issue-11-ao-pi-host`
- 复核者全程只读候选源；临时文件仅写入 `.local/issue-11/review/`；未做任何 Git 写操作；未修改 spec/result/源文件/node_modules。
- 复核时间：2026-12-11（UTC）。

## 1. 候选哈希核对

冻结清单 `.local/issue-11/review/candidate-sha256.txt` 共 30 个文件。

- 复核开始：`shasum -a 256 -c` → 30/30 OK，EXIT 0。
- 复核结束（所有检查与变异测试之后）：再次 `shasum -a 256 -c` → 30/30 OK，EXIT 0（`.local/issue-11/review/logs/candidate-recheck.log`）。
- 文件清单核对：`packages/ao-host`（排除 dist/node_modules）实测 24 个文件 + 4 个根配置 + 2 个 openspec = 30，与冻结清单逐一对应，无额外源文件混入。
- `git status` 复核前后一致（4 改 + 2 未跟踪），复核过程未改变候选。
- 变异测试在 `.local/issue-11/review/mutation/wt`（rsync 源副本 + node_modules 符号链接）进行，与原候选物理隔离；3 个被改文件均从 `.local/.../mutation/backup/*.orig` 备份还原（禁用 git checkout），还原后 `diff` 逐字节一致，副本 ao-host 套件恢复 57/57 GREEN。

**结论：候选完整性 PASS，复核未污染候选。**

## 2. 工程检查命令与真实退出码

全部在工作目录执行，退出码用 `> log 2>&1; code=$?` 取得，未用管道末尾退出码。日志见 `.local/issue-11/review/logs/`。

| # | 命令 | 退出码 | 关键结果 | 日志 |
| --- | --- | --- | --- | --- |
| 1 | `pnpm typecheck` | 0 | 含 ao-host tsconfig，全量通过 | typecheck.log |
| 2 | `pnpm build` | 0 | core/mcp/cli/host 全部构建 | build.log |
| 3 | `pnpm test` | 0 | 67 files / 1949 tests 全通过，0 skip / 0 todo | test.log |
| 4 | `pnpm test:coverage` | 0 | All files 96.21% stmt / 92% branch / 97.8% func / 97.61% lines（门槛均 90）| coverage.log |
| 5 | `pnpm check:sdk-boundary` | 0 | ok:true，violations:[]，checkedFiles 19 | sdk-boundary.log |
| 6 | `pnpm smoke` | 0 | core/mcp/cli/host 四路冒烟全过；host 走 `dist/index.js` 真实入口 | smoke.log |
| 7 | `verify_repository_boundary.py` | 0 | 仓库边界 0 violations | repo-boundary.log |
| 8 | `python3 -m compileall -q src tests` | 0 | 通过 | compileall.log |
| 9 | `verify_dda_contract.py --contract <合成>` | 0 | 用 `packages/ao-mcp/dist/index.js` 的 `SYNTHETIC_DDA_CONTRACT` 在 review/logs 生成临时契约，结构兼容 | dda-contract.log / dda-gen.log |

- 覆盖率复现：ao-host/src 目录 85.11 stmt / 74.21 branch / 85.36 func / **89.79 lines**，与 result.md §8.5「host lines 89.79%」一致；全局聚合过门槛。
- 真实 DDA 契约检查：**NOT_RUN**（spec §7.1 与授权范围内不索取真实业务契约）。

## 3. TDD 真实性核对（RED 证据）

- `.local/issue-11/logs/test-main.log`（首次全量测试，13:30）：**2 failed files / 5 failed tests / 1943 passed (1948)**，含真实断言失败 `host.lifecycle.test.ts:132 AssertionError: expected 'cancelled' to be 'failed'`——对应本次 close-during-run 行为，是产品/测试失败而非环境失败。
- `.local/issue-11/logs/typecheck-host-1.log`：host.ts / sdk.ts 编译 RED（TS6133/TS2412/TS2739/TS2304），EXIT 1。
- `.local/issue-11/logs/typecheck-tests-stub.log`：测试桩类型 RED（host.lifecycle/projector/redactor 测试），EXIT 1。
- 随后 `test-main-2.log`（13:32）为 GREEN（1949 passed）。
- RED→GREEN 链条真实，RED 对应本 Issue 的 host 测试与实现。
- 次要：result.md §3/§4 只引用 GREEN 日志，未显式引用上述 RED 日志路径（RED 证据客观存在且对应，仅文档引用缺口）。

## 4. H01–H12 逐项矩阵

字段：条目 → 预期 → 实际代码/真实入口 → 证据 → 差异 → 结论。

### H01 单一官方导入面、精确 1.9.1、无 SDK 源码修改 → **PASS**
- 预期：仅 `sdk.ts` 导入 `@earendil-works/*`；两依赖精确 1.9.1；无 patchedDependencies；不深层导入 node_modules；不直接导入 `@modelcontextprotocol/sdk`。
- 实际：`sdk.ts` 唯一导入面，使用官方根入口 + 公开子路径 `@earendil-works/pi-mcp/testing`（已核 pi-mcp package.json exports 含 `./testing`，为官方公开导出，非深层路径）。`host.ts` 的 Server 类型由 `ReturnType<typeof createMcpServer>` 推导，未直接导入 MCP SDK。
- 证据：check-sdk-boundary EXIT 0 / violations []；`packages/ao-host/package.json` 两依赖 `1.9.1`；安装态 pi-coding-agent / pi-mcp 均 1.9.1；pnpm-lock 全部 `@earendil-works/*@1.9.1`（无其它版本）；lock integrity sha512 与 result.md §5 逐字一致（pi-coding-agent `IAzHs+...`、pi-mcp `Qn0CeW...`）；lock/workspace/package.json 无 patchedDependencies / onlyBuiltDependencies / ignoredBuiltDependencies。
- 差异：result.md §5 引用的 `.local/issue-11/sdk-integrity/` 证据目录在本工作树不存在，独立 tarball SHA-256 无法从该目录复现；但 lockfile sha512 integrity 可独立核验且与声明一致，完整性仍被证实（次要证据缺口，见 §6）。
- 结论：PASS。

### H02 6 Skills 精确加载、15 工具可调用、无 read/bash → **PASS**
- 预期：精确 6 个 Skill 名；15 个 AO MCP 工具进入可调用集合；不含 read/bash 等内置工具。
- 实际：`skills.ts` 用官方 `loadSkillsFromDir({dir,source})`，缺项/重名/额外项/diagnostics 非空均 Fail-Closed `skills_invalid`；`host.ts` open 有界 readiness 等待 15 工具可调用并校验 `getActiveToolNames()` 精确等于 15。`skills/drill` 无 SKILL.md，正确不被当作 Skill。
- 证据：skills.test 4 项；host.integration.test：`opened.skills` 精确 6 名、`opened.tools` 长 15、模型请求 tools 15 且 `not.toContain('read'/'bash')`、含两个真实 AO 工具名；smoke 断言 6/15。
- 结论：PASS。

### H03 不写持久化凭据/模型目录；inMemory 无 session 文件；持久化仅写受控 sessionDir → **PASS**
- 预期：凭据 store 读空/写删 no-op；modelsPath null；inMemory 不落 session/凭据/模型文件；persist 仅写 sessionDir。
- 实际：`disabledCredentialStore()` read→undefined / list→[] / modify→undefined / delete→no-op；`ModelRuntime.create({modelsPath:null, refreshOnCreate:false, allowModelNetwork:false})`；apiKey 仅经 `setRuntimeApiKey` 注入内存；`providerConfig` 注册前剥离 `apiKey` 字段。
- 证据：integration「无痕模式」断言 fixture.dir 无 auth.json/models.json/*.jsonl、无 ao-pi-sessions/ao-pi-agent、sessionDir 无 mcp.log；lifecycle「持久化模式」断言 sessionDir 出现 *.jsonl、根目录仅允许项、无 ao-pi-agent。
- 结论：PASS。

### H04 滑动窗口脱敏覆盖跨 chunk、多 secret、前缀终止与中断 → **PASS**
- 预期：跨 chunk secret 拼接后替换；多 secret 最长匹配；flush 前缀占位；discard 清空不输出前缀；不破坏协议标识。
- 实际：`redactor.ts` `pendingText` 滑动窗口 + `heldSuffixLength` 保留最长真前缀后缀；`redact()` 完整串只替换完整 secret（代码注释说明：避免把工具名等末尾普通前缀误占位，符合 spec §4 仅对流式 flush 要求前缀占位）。
- 证据：redactor.test 10 项（同 chunk/跨 chunk/多 secret/前缀终止/中断/正则元字符/redactDeep）；projector 跨 chunk 文本脱敏；**integration 真实端到端**：mock 模型在回复正文回声 `TEST_API_KEY`，断言流式与终文 `not.toContain(TEST_API_KEY)`、终文 `toContain('[密钥已隐藏]')`、`JSON.stringify(promptEvents)` 不含 key。
- 变异验证：Mutation 1（破坏 heldSuffixLength 使其永不保留后缀）→ redactor.test + projector.test 共 6 项失败，含 `expected '前缀 sk-live-ABC' not to contain 'sk-live-ABC'`、projector `expected '你好 sk-proj-SECRET-123456 结束' to be '你好 [密钥已隐藏] 结束'`。证明跨 chunk/pending 断言真实有效。
- 结论：PASS。

### H05 7 类 SSE 事件与 5 类卡片完整映射 → **PASS**
- 预期：仅 7 类事件带单调 seq；`toSse` 固定 `event: AO_EVENT\ndata: <JSON>\n\n`；仅 5 类卡片；写出前脱敏。
- 实际：`events.ts` 冻结 7 类型 / 5 卡片 / 3 outcome；`toSse` 输出格式固定并可选 redactor；`result.ts toCardRender` 实现 E0/Q4/Assortment/WorkOrder/TransferAudit 映射与 requiresHumanAction 边界（含 TransferAudit UV 不足 false、有建议 true）。
- 证据：events.test（7 类型/5 卡片精确、SSE 格式与单行 JSON、写出脱敏、seq 单调）；result.test 卡片映射 5 类 + 普通操作不渲染；projector.test 卡片追加。
- 变异验证：Mutation 2（Q4 卡 requiresHumanAction true→false）→ result.test + projector.test 2 项失败（`expected false to be true`、深比较不等）。证明卡片映射断言有效。
- 结论：PASS。

### H06 7 类 Fail-Closed 经真实 @ao/mcp → Pi → SSE → **PASS**
- 预期：7 码原样从真实 @ao/mcp 经 Pi tool event 到 tool.result，保留 recovery_action 与 7 项溯源；模块错误不伪造恢复动作。
- 实际：`executeTool` 经 `session.extensionRunner.createToolContext(...).executeTool(...)` 走真实 Pi 校验/hooks/事件管线；`parseToolResult` 兼容 Pi converted / 原始 CallToolResult / 直接 envelope 三形状；`failClosedCode` 仅对 7 码分类，模块错误保持 null 且不补 recovery_action。
- 证据：host.integration「7 类 Fail-Closed」逐个真实触发 UNSUPPORTED_ENTITY / PROXY_SCORE_DISABLED / Q4_INTERCEPT_REQUIRED / DISCOUNT_BELOW_70 / CLUSTERING_GATE_UNMET / INSUFFICIENT_UV_SAMPLE / E0_NOT_APPROVED，断言 `result.ok=false`、`error.code` 命中、`recovery_action` truthy、`traceability` 7 键；tool.result 事件含全部 7 码且每个 7 键溯源；result.test「模块错误不伪造 recovery_action / failClosedCode null」。
- 结论：PASS。

### H07 工具 call/result 轨迹、耗时、溯源完整 → **PASS**
- 预期：tool.call / tool.result 带 callId、durationMs、完整 7 项溯源。
- 实际：projector `tool_execution_start/end` 投影 callId/server/tool/args 与 ok/durationMs/result/traceability；`readTraceability` 强制 7 个非空字符串字段否则 null（不删字段）。
- 证据：integration「M1 真实写操作」断言 tool.call 与 tool.result callId 一致、`durationMs` 为 number、`result.traceability` 与事件 traceability 均 7 键；projector.test 断言 durationMs=42、7 键溯源。
- 结论：PASS。

### H08 runtime.mutated 从共享 store bus 到达 SSE → **PASS**
- 预期：真实 @ao/mcp 写操作经共享 RuntimeStore/bus 把 runtime.mutated 送入同一 Host SSE 流。
- 实际：`ensureSharedResources` 由 Host 打开共享 `RuntimeStore`（注入或自建 bus），运行态 MCP 用 `createRuntimeTools({getStore:()=>sharedStore})` 装配；bus 订阅 → `projector.handleRuntimeEvent` → dispatch → SSE。非 mock，真实库真实总线。
- 证据：integration「M1 真实写操作」断言 runtime.mutated table=`ao_pls_assessment_snapshot`、recordId=assessment_id、action=insert、summary 非空、traceability 7 键；smoke 断言出现 runtime.mutated；projector.test runtime.mutated 原样投影。
- 结论：PASS。

### H09 configuration generation、busy、abort、幂等 close → **PASS**
- 预期：单调 generation；open 每个异步边界校验 generation；busy Fail-Closed；stop→cancelled 收口；configure 使旧 run/open 失效为 configuration_changed；close 幂等且 close 后无事件；注入 bus 不被 Host 关闭。
- 实际：`doOpen` 多处 `assertGeneration()`；`prompt` busy 守卫 `session_busy`；`configure` generation++ 并 settle 旧 run 为 configuration_changed 后重开；`close` generation++、settle run 为 failed/closed、`closed=true` 后 dispatch 早退、幂等；`ownsBus` 区分自建/注入 bus，仅关闭自建。
- 证据：host.lifecycle 9 项（not_open、tool_context_unavailable、session_busy+stop cancelled、模型失败 run_failed 且脱敏、configure generation=2 且 configuration_changed、close failed/closed + 重复 close 无新事件 + open rejects closed、注入 bus 不 close 且 subscriberCount=0、persist sessionDir、listener 异常隔离计数、stop 目标不匹配 / configure 越权字段 / 空 apiKey / 空 models 均 Fail-Closed）。
- 变异验证：Mutation 3（移除 prompt 的 `run!==null` busy 守卫）→ lifecycle「忙时 session_busy」失败（`expected Error: 已有活动 run，不能重复 startRun to match object { code: 'session_busy' }`）。证明 busy 守卫被真实断言覆盖。
- 结论：PASS。

### H10 AO 三项固定检查与仓库边界检查 → **PASS**（真实 DDA 契约 NOT_RUN，授权范围内）
- 证据：verify_repository_boundary.py EXIT 0；compileall EXIT 0；合成 DDA 契约 verify_dda_contract.py EXIT 0（契约由 ao-mcp dist `SYNTHETIC_DDA_CONTRACT` 在 review/logs 临时生成，路径在仓库外，无真实业务数据）。真实 DDA 契约检查 NOT_RUN（spec §7.1 / 授权）。
- 结论：PASS。

### H11 TypeScript 全量 typecheck/build/test/coverage/smoke → **PASS**
- 证据：见 §2，5 项命令均 EXIT 0；1949 tests 全过、0 skip；覆盖率过门槛；smoke 走 `dist/index.js` 真实构建入口完成 open→prompt→executeTool→close。
- 结论：PASS。

### H12 首轮独立全量复核（含变异测试或等效破坏性断言）→ **PASS（本报告即作者侧预检全量档）**
- 实际：本轮完成候选哈希前后核对、9 项工程检查独立复跑、RED 证据核对、规格逐条对照、3 例真实变异测试（全部被对应测试捕获）。
- 限制：本结论为**作者侧预检**，不写成 PM-Agent 组织的最终独立复核 / 工程验收。
- 结论：PASS（作者侧预检）。

## 5. 变异测试明细（全量档，隔离副本）

副本：`.local/issue-11/review/mutation/wt`（rsync 源副本，排除 node_modules/.git/dist/.local；node_modules 与各 package node_modules 符号链接回原工作树）。基线：未变异时 `vitest run packages/ao-host` → 9 files / 57 tests GREEN（baseline-host.log）。还原：每例从 `mutation/backup/*.orig` 备份 `cp` 还原（未用 git checkout），还原后 `diff` 逐字节一致，套件恢复 57/57 GREEN（restore-host.log）。

| 变异 | 目标文件:符号 | diff | 命令 | 退出码 | 失败断言（节选） |
| --- | --- | --- | --- | --- | --- |
| M1 | redactor.ts `heldSuffixLength` | `if (secrets.some(...startsWith(suffix)))` → `if (false)`（永不保留跨 chunk 后缀） | `vitest run redactor.test.ts projector.test.ts` | 1 | `expected '前缀 sk-live-ABC' not to contain 'sk-live-ABC'`；`expected 'abcdef and xyz' to be '[密钥已隐藏] and [密钥已隐藏]'`；projector `expected '你好 sk-proj-SECRET-123456 结束' to be '你好 [密钥已隐藏] 结束'`（6 项失败）|
| M2 | result.ts `toCardRender`（Q4）| Q4 分支 `requiresHumanAction: true` → `false` | `vitest run result.test.ts projector.test.ts` | 1 | projector `expected false to be true`；result Q4 卡深比较不等（2 项失败）|
| M3 | host.ts `prompt` busy 守卫 | `if (run !== null)` → `if (false)`（移除 session_busy 守卫）| `vitest run host.lifecycle.test.ts` | 1 | `expected Error: 已有活动 run，不能重复 startRun to match object { code: 'session_busy' }`（1 项失败）|

三例覆盖任务要求的 redactor 跨 chunk、projector/卡片映射、host 关键守卫；均被真实测试捕获，断言未被削弱。日志：m1.log / m2.log / m3.log。

## 6. 发现（按严重度）

### 阻断（0 项）
无。

### 主要（0 项）
无。

### 次要（4 项）
1. **空断言** `packages/ao-host/src/host.integration.test.ts:80`：`expect(opened.sessionId.startsWith('')).toBe(true)` 恒真（任意字符串 startsWith ''），对 sessionId 格式无实际校验。影响：该行不提供验证价值；其余 sessionId 断言（`host.status.sessionId === opened.sessionId`、configure 后 sessionId 变化）仍有效。建议：改为对 sessionId 非空/格式的真实断言或删除该行。
2. **RED 日志未在 result.md 引用** `openspec/changes/ao-pi-host/result.md §3/§4`：仅列 GREEN 日志，未引用 `test-main.log`（5 failed）/`typecheck-host-1.log` 等 RED 证据。影响：TDD 真实性证据客观存在且对应本 Issue 测试，仅文档可追溯性缺口。建议：result.md 补引 RED 日志路径。
3. **SDK 完整性证据目录缺失** `openspec/changes/ao-pi-host/result.md §5` 引用 `.local/issue-11/sdk-integrity/`，该目录在本工作树不存在，独立 tarball SHA-256 无法从该目录复现。影响：H01 完整性仍由 pnpm-lock 的 sha512 integrity（与声明逐字一致、可独立核验）+ 安装态版本 1.9.1 + 无 patchedDependencies 充分证实；仅 tarball 级二次证据不可复现。建议：补齐或改引 lockfile integrity 作为完整性证据。
4. **`redact()` 完整串末尾保留 secret 严格前缀（设计取舍）** `packages/ao-host/src/redactor.ts:117-124`：完整字符串脱敏只替换完整 secret，末尾恰为某 secret 严格前缀的普通文本按字面输出（代码注释说明为避免破坏工具名等协议标识）。影响：符合 spec §4（前缀占位仅约束流式 flush 路径），不泄露完整 secret；极端情况下末尾截断前缀按字面输出。属可接受设计，记录备查，非缺陷。

## 7. 安全专项

- API key 不进入 status（status 仅 generation/active/busy/sessionId/listenerErrorCount）；不进入异常 message（assertModelConfig 只用字段名；其余经 `redactedError` 脱敏）；不进入事件/SSE（dispatch 对每个事件 `redactDeep`；projector 流式 push 持留前缀）；不进入工具返回（executeTool 结果 `redactDeep`）。
- `providerConfig` 注册前剥离 `apiKey`（host.ts:550），key 仅经 `setRuntimeApiKey` 注入内存。
- 端到端密钥回声测试（mock 模型正文回声 TEST_API_KEY）证明真实 Pi 流式路径下 key 被脱敏、占位符出现、协议标识未被破坏。
- 无外网：`allowModelNetwork:false`、`refreshOnCreate:false`，mock provider 仅 127.0.0.1；运行库/契约/session 均在系统临时目录（仓库外），测试后清理。
- 完整字符串脱敏未破坏协议标识（redactor.test「不把完整字段末尾的普通 secret 前缀误判」+ 工具名解析测试）。

## 8. 真实装配核对

- 两个 Server 均真实：`createUpstreamReadonlyServer({env:{DDA_CONTRACT_PATH}})` 与 `createMcpServer({name,version,tools:createRuntimeTools({getStore:()=>sharedStore})})`，经官方 `createInMemoryTransportPair` + `adaptTransportForMcpServer` 接入 `createMcpExtension`，不启子进程、不改 @ao/mcp。
- 15 工具精确：`AO_MCP_TOOL_NAMES` 由 @ao/mcp 的 UPSTREAM_TOOL_NAMES(7)+RUNTIME_TOOL_NAMES(8) 构造；open 校验 `getActiveToolNames()` 精确等于 15；模型请求 tools 实测 15 且无 read/bash。
- 共享 store/bus 真实驱动 runtime.mutated（H08）。
- executeTool 走 `extensionRunner.createToolContext(...).executeTool(...)` 真实校验/hooks/事件管线，未绕过 Pi；无 assistant 上下文时 Fail-Closed `tool_context_unavailable`，不伪造对话。
- 结果解析兼容三形状（result.test 覆盖 Pi converted / 原始 CallToolResult / 直接 envelope / 普通上游输出）；保留完整 7 项溯源；模块错误不伪造 recovery_action。

## 9. 依赖与范围核对

- 精确 1.9.1：package.json 两依赖、安装态、lockfile 全部 1.9.1，无其它 earendil 版本。
- 无 patchedDependencies / onlyBuiltDependencies / ignoredBuiltDependencies（lock + workspace + package.json）。
- 无 SDK 源码改动：单一导入面 + 公开子路径 `pi-mcp/testing`（官方 exports 含该子路径）；lockfile integrity 与声明一致（pnpm 内容寻址安装会校验 integrity）。
- pnpm-workspace.yaml 补充最小且必要：`minimumReleaseAgeExclude` 仅放行 Pi 1.9.1 同批 8 个官方包；`allowBuilds.protobufjs:false` 拒绝其 postinstall，不执行三方构建脚本；未放宽其它依赖、未升级版本。符合 spec §1.2.1 授权范围。
- 允许修改路径核对：改动仅落在 `packages/ao-host/**`、根 4 配置（仅为接入 ao-host）、`openspec/changes/ao-pi-host/**`；未触碰 skills/**、@ao/core、@ao/mcp、CLI、上游三仓、SDK 源码、node_modules。

## 10. 未执行项与限制

| 项目 | 状态 | 原因 |
| --- | --- | --- |
| 真实 DDA 契约检查 | NOT_RUN | spec §7.1 / 授权范围内不索取真实业务契约；仅用合成契约 |
| OptraCall `src/agent/sdk.ts`/`runtime.ts` 源码对照 | NOT_RUN | spec §1.3：本机不存在该路径，跨机获取未授权 |
| 真实外部 LLM 调用 | NOT_RUN | 本 Issue 明确不调用真实 LLM，用本地合成 Provider |
| 真实三仓 / 真实业务数据端到端 | NOT_RUN | 本 Issue 范围禁止 |
| 前端产品验收 / 浏览器 Demo 同视口对照 | 不适用（N/A） | spec §1：本变更不实现 Web 前端，无页面/UI 可对照；交付物为后端 Host 库，UI 复核条目有依据地不适用 |
| SDK 独立 tarball SHA-256 二次复现 | NOT_RUN | `.local/issue-11/sdk-integrity/` 目录缺失；改以 lockfile sha512 integrity 独立核验（与声明一致）|
| PM-Agent 组织的最终独立复核 / 工程验收 / CI / Git 交付 / 关单 | NOT_RUN | 属 PM-Agent 职责；本报告为作者侧预检，不替代 |

## 11. 结论

- 工程检查（§2 九项）：全部 EXIT 0，独立复跑复现。
- H01–H11：**PASS**（H10 真实 DDA 契约 NOT_RUN 属授权范围；H12 见下）。
- H12：本报告完成首轮**全量档**独立复核，含 3 例真实变异测试（全部被对应测试捕获）、候选哈希前后核对、RED 证据核对、规格逐条对照、安全/真实装配/依赖范围专项。
- 发现：阻断 0、主要 0、次要 4（均为文档/测试质量/证据可追溯性，不影响功能与安全正确性）。
- 候选完整性：复核前后 30/30 哈希一致，复核未污染候选。

**作者侧预检结论：PASS。**

> 本结论为「SDD·TDD 独立复核者」首轮全量档**作者侧预检**，不构成 PM-Agent 组织的最终独立复核 / 工程验收，不替代 CI、用户确认或 Git 交付。次要发现建议由工程 Agent 在回执前择机修正（非阻断）。`openspec/changes/ao-pi-host/review.md` 未由本复核者创建/修改，留待主会话据本报告落盘。

## 附录 A · 轻量档收口复核（2026-12-11）

- 复核模式：**作者侧预检（轻量档）**，只检查首轮发现修正后的差异，不重跑全量门禁与变异测试。完整记录见 `.local/issue-11/review/light/report.md`。
- 复核候选：31 个文件；复核前后 31/31 SHA-256 一致，`git status` 未变。
- 首轮发现处置：
  1. 空断言已改为 `expect(opened.sessionId).not.toBe('')`，非恒真；收口 `pnpm check` 中 `host.integration.test.ts` 7 项实跑通过。
  2. RED 日志引用已补齐；三份日志分别记录实现前 typecheck RED、测试桩 RED、首次全量 2 failed files / 5 failed tests / 1943 passed，与 `result.md` 一致。
  3. SDK 完整性证据已补齐；两个官方 1.9.1 tarball 的 SHA-256 与 `result.md` 一致，sha512 base64 与 lockfile integrity 完全一致；tarball 内包名、版本与 `./testing` exports 已核对。
  4. `redact()` 保留完整字段末尾严格前缀是设计取舍；流式 `flush()` 与中断 `discard()` 符合 spec §4，不构成密钥泄露缺陷。
- 收口门禁抽查：`pnpm check` exit 0（67 files / 1949 tests，覆盖率 96.21% / 92% / 97.8% / 97.61%，SDK boundary 0 violations，四包 smoke 全通过）；仓库边界、compileall、合成 DDA 契约与 `git diff --check` 均 exit 0。退出码汇总已补至 `.local/issue-11/logs/final-exit-codes.txt`。
- 轻量档结论：**PASS**；阻断 0、主要 0、次要 2、建议 3。两个次要项均为文档问题（本附录补齐前存在悬空引用、收口日志缺少集中退出码记录），已在本附录与退出码汇总中修正。
- 说明：首轮报告正文中的「30 个文件」和 SDK tarball `NOT_RUN` 是首轮当时状态；当前候选为 31 个文件，SDK tarball 复现已补齐。首轮报告保留原样以维护审计轨迹。
- 未执行：变异测试（首轮已完成 3 例）、全量门禁复跑、H01–H12 全量矩阵重建。UI/浏览器同视口对照不适用（后端 Host 库，无 Web 前端）。本结论不是全量档 PASS，也不冒充 PM-Agent 最终复核。
