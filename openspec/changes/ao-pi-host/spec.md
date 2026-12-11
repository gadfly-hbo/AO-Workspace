# Issue #11 · AoPiHost 零改造 Pi SDK 托管层

- Change ID：`ao-pi-host`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/11
- 基线：`e64084e66b7c85a53148ffd4eeb28de6c189d472`
- 工作树：`.qoder/worktrees/issue-11-ao-pi-host`
- 分支：`worktree-issue-11-ao-pi-host`
- 冻结日期：2026-12-11
- 执行角色：工程 Agent / 执行方；只交付候选与回执，不执行 Git 写操作、不关闭 Issue。

## 1. 目标与边界

新增 `@ao/host`，通过官方 Pi SDK 1.9.1 托管 AO 的模型环境、凭据、会话、6 个 Skills 与 2 个 MCP Server（15 工具），把 Pi 会话事件与 `@ao/core` 运行态事件统一映射为 7 类 SSE `PresentationEvent`，并在任何出站文本、工具轨迹、卡片与错误中执行密钥脱敏。

本变更不实现 Web 前端、不修改 `skills/`、不修改 `@ao/core` / `@ao/mcp` / CLI、不引入真实业务数据、不访问真实三仓、不写回上游。

### 1.1 用户授权

用户已明确授权在 `ao-host` 中引入并精确锁定：

- `@earendil-works/pi-coding-agent@1.9.1`
- `@earendil-works/pi-mcp@1.9.1`

授权不包含修改/fork SDK 源码、升级其它 SDK、Git 写操作或关闭 Issue。

### 1.2 允许修改路径

- `packages/ao-host/**`
- `packages/ao-host` 对应测试与 smoke / 静态校验脚本
- 根 `package.json`、`pnpm-lock.yaml`、`vitest.config.ts` 中仅为接入 `ao-host` 所需的配置
- `openspec/changes/ao-pi-host/**`

禁止修改 `skills/**`、上游三仓、第三方 SDK 源码或 `node_modules`。

### 1.2.1 实施期范围补充（2026-12-11）

Issue 原文授权为「`packages/ao-host/`、对应单测与根目录 workspace 配置」。实施中发现 pnpm 12 对发布不足 24 小时的精确版本默认隔离，且将未裁决的依赖构建脚本视为安装失败；为使授权锁定的 Pi SDK 1.9.1 在干净安装中可复现，补充允许修改根 `pnpm-workspace.yaml`，且仅限：

- `minimumReleaseAgeExclude` 精确放行 Pi 1.9.1 同批八个官方包；
- `allowBuilds.protobufjs: false`，拒绝其 postinstall，不执行三方构建脚本。

该补充不扩大 SDK 版本、不修改 SDK 源码、不引入其它依赖升级；静态边界脚本继续校验无 `patchedDependencies`。

### 1.3 参考实现可用性

Issue 引用的 OptraCall `src/agent/sdk.ts` / `runtime.ts` 在当前 Mac mini 不存在，跨机文件获取未获授权，记为 `NOT_RUN`。本变更以官方 Pi SDK 1.9.1 的公开声明、官方 examples 和实际运行行为为准；不声称已完成 OptraCall 源码对照。

## 2. 官方 SDK 适配决策

1. `packages/ao-host/src/sdk.ts` 是唯一允许出现 `@earendil-works/*` 导入的源码文件；其它 Host 模块只从 `./sdk.js` 取得官方类型与函数。
2. `sdk.ts` re-export `@earendil-works/pi-coding-agent` 根入口；`@earendil-works/pi-mcp` 根入口提供 `McpClient`、HTTP transport 与公共类型。官方 1.9.1 的内存 transport 仅从公开子路径 `@earendil-works/pi-mcp/testing` 导出，故在同一 `sdk.ts` 内集中 re-export `createInMemoryTransportPair` / `InMemoryTransport`，不使用深层相对路径、不复制 SDK 实现。
3. Host 启动时校验 `VERSION === '1.9.1'`；`package.json` 两个 Pi 依赖必须精确为 `1.9.1`。版本漂移Fail-Closed 为 `sdk_version_unsupported`。
4. 使用 `ModelRuntime.create({ credentials: disabledStore, modelsPath: null, refreshOnCreate: false, allowModelNetwork: false })`。`disabledStore` 的读返回空、写/删为 no-op；API key 仅通过 `setRuntimeApiKey` 注入内存。
5. 使用 `SettingsManager.inMemory(...)`，禁用自动压缩与重试，默认工具精确限定为 15 个 AO MCP 工具。
6. 使用 `DefaultResourceLoader`，关闭项目上下文、主题、prompt template 与额外扩展发现；仅注入官方 `createMcpExtension` 与通过官方 `loadSkillsFromDir({ dir, source })` 加载的 6 个 AO Skills。
7. Skills 必须精确为 `ao-copilot`、`ao-audience-pls`、`ao-product-fabe`、`ao-merchandise-plan`、`ao-content-workorder`、`ao-reputation-governance`。缺失、重名、额外项或官方 loader diagnostics 非空均Fail-Closed。当前仓库没有独立签名契约，本 Issue 不新增签名机制；以精确目录白名单、官方 loader 与 Issue #10 的 Skill 静态校验作为边界，并在结果中明确该限制。
8. 测试/无痕模式使用 `SessionManager.inMemory(cwd)`；工作台模式使用 `SessionManager.create(cwd, sessionDir)`，`sessionDir` 缺省为运行库同级的 `ao-pi-sessions` 受控目录。
9. 为让真实 `@ao/mcp` 写操作与 Host 共用同一 `RuntimeEventBus`，Host 自己打开一个 `RuntimeStore`，并以 `createMcpServer` + `createRuntimeTools({ getStore: () => sharedStore })` 装配运行态 MCP Server；上游 Server 使用 `createUpstreamReadonlyServer({ env })`。两个真实 Server 通过官方内存 transport pair 与 Pi MCP extension 连接，不启动子进程、不修改 `@ao/mcp`。
10. Host 不直接导入 `@modelcontextprotocol/sdk`；Server 类型从 `@ao/mcp` 工厂返回值推导。

## 3. 公共 API 与生命周期

### 3.1 创建

导出 `createAoPiHost(options)` 与 `AoPiHost` 类型。必要输入：

- `runtimeDbPath`：运行库绝对路径，必须由 `@ao/core` 校验在仓库工作树之外。
- `ddaContractPath`：本地契约路径；Host 显式注入 `DDA_CONTRACT_PATH`，不静默使用内置合成契约。
- `skillsDir`：AO `skills/` 目录。
- `model`：`provider`、`modelId`、`apiKey`，以及可选 `api` / `baseUrl` / 自定义 provider model 配置。
- 可选 `cwd`、`sessionDir`、`persistSessions`、`runtimeEvents`、`now`、`idGenerators`、`traceability`。

`apiKey` 不得出现在公开 status、异常消息、事件或日志中。

### 3.2 会话操作

- `open()`：创建唯一活动会话，绑定官方扩展，等待 15 个真实 MCP 工具可调用；返回 `sessionId`、`generation`、6 个 Skill 名与 15 个工具名。重复 open 返回同一活动会话。
- `prompt(text)`：单会话互斥；忙时Fail-Closed 为 `session_busy`。订阅 Pi 事件并产生 SSE。
- `executeTool({ server, tool, args, requestId? })`：供人工卡片动作调用，只允许两个 AO Server 的 15 个工具；通过官方 `extensionRunner.createToolContext(...).executeTool(...)` 走真实校验、hooks 与事件管线。Host 不自动补 `reviewer_id`、`operator_id`、`approved_by`、`decided_by` 或 Q4 理由。
- `stop(sessionId)`：调用官方 `session.abort()`；随后本轮以 `cancelled` 收口。
- `close(sessionId?)`：幂等；取消订阅、dispose 会话、关闭 MCP transports、共享运行库与 Host 自建 event bus。注入的 `runtimeEvents` 不由 Host 关闭。
- `configure(patch)`：递增 generation，立即使旧建连请求失效为 `configuration_changed`，关闭旧会话后按新配置重新 open。
- `subscribe(listener)` / `unsubscribe`：订阅 SSE 事件；单个 listener 异常不得影响会话，记录 `listenerErrorCount`。

### 3.3 代际与并发

- Host 维护单调递增 `generation`。
- open 的每个异步边界都校验 generation；配置切换后旧 open 必须清理局部资源并抛 `configuration_changed`，不得重新赋值覆盖新会话。
- 活动 run 被 configure/close 打断时，发送 `run.settled(outcome:'failed', error.code:'configuration_changed')`。
- 所有清理幂等；close 后不得再有会话事件。

## 4. 密钥脱敏

实现独立 `createSecretRedactor(secrets)`：

- 忽略空 secret；至少支持多个 secret。
- 使用 `pendingText` 滑动窗口，窗口长度按最长 secret 保留，保证跨 chunk secret 在拼接后仍被替换。
- 完整 secret 替换为 `[密钥已隐藏]`。
- 正常结束时尚处于 pending 且构成任一 secret 前缀的片段也替换为占位符，绝不输出部分密钥。
- 中断/丢弃时清空 pending，不输出可能构成 secret 的前缀。
- 工具 args/result、卡片 payload、错误与最终文本在序列化前均应用同一 redactor。
- redactor 不得记录 secret 原文；测试覆盖同一 chunk、跨 chunk、多个 secret、终止前缀与中断丢弃。

## 5. SSE 协议

`PresentationEvent` 只允许以下 7 类，统一包含单调 `seq`：

1. `text.delta`：`sessionId`、`requestId`、`text`
2. `tool.call`：`sessionId`、`requestId`、`callId`、`server`、`tool`、`args`
3. `tool.result`：`sessionId`、`requestId`、`callId`、`ok`、`durationMs?`、`result`、`traceability?`
4. `card.render`：`sessionId`、`requestId`、`cardType`、`payload`、`requiresHumanAction`
5. `runtime.mutated`：`table`、`recordId`、`action`、`summary`、`traceability`
6. `message.final`：`sessionId`、`requestId`、`text`
7. `run.settled`：`sessionId`、`requestId`、`outcome`（`completed|cancelled|failed`）、`error?`

提供 `toSse(event)`，输出 `event: AO_EVENT\ndata: <JSON>\n\n`。所有事件字段在写出前脱敏。

Pi MCP 结果可能以 `structuredContent` 携带原始 `CallToolResult`，文本块携带完整 AO envelope。Host 必须同时兼容：

- Pi converted result：`result.structuredContent` / `result.content` / `result.isError`；
- 原始 MCP `CallToolResult`：`content[].text` / `structuredContent` / `isError`；
- 直接 AO envelope。

解析后保留完整 `traceability`。PRD 前端展示 5 项标签，但 `@ao/core` 当前强制 7 项溯源，Host 不得删字段。

## 6. 卡片与 Fail-Closed 映射

`card.render` 支持且仅支持 5 类高频卡：

- `E0ApprovalCard`：`E0_NOT_APPROVED`，或 `ao_draft_and_approve_e0(save_draft)` 成功；`requiresHumanAction:true`。
- `Q4InterceptCard`：`Q4_INTERCEPT_REQUIRED`；payload 保留错误、输入与最低理由长度；`requiresHumanAction:true`。
- `AssortmentHealthCard`：`ao_optimize_assortment` 成功；`requiresHumanAction:true`。
- `WorkOrderCard`：`ao_issue_content_workorder` 成功；保留工单码、渠道、Manifest 等完整 data；`requiresHumanAction:false`。
- `TransferAuditCard`：`ao_audit_channel_transfer_and_eval`；`INSUFFICIENT_UV_SAMPLE` 时展示样本不足且 `requiresHumanAction:false`，audit 成功且有人工逐条决策时 `requiresHumanAction:true`。

7 类 Fail-Closed 码必须从真实 `@ao/mcp` 经 Pi tool event 原样到达 `tool.result`，并保留 `recovery_action` 与 `traceability`：

- `UNSUPPORTED_ENTITY`
- `PROXY_SCORE_DISABLED`
- `E0_NOT_APPROVED`
- `Q4_INTERCEPT_REQUIRED`
- `DISCOUNT_BELOW_70`
- `CLUSTERING_GATE_UNMET`
- `INSUFFICIENT_UV_SAMPLE`

模块错误（不在 7 类内）保持 `@ao/mcp` 原样，不伪造恢复动作。

## 7. 测试与验收矩阵

所有测试仅使用合成 Provider、合成契约与仓库外临时运行库。

| ID | 验收项 | 证据 |
| --- | --- | --- |
| H01 | 单一官方导入面、精确 1.9.1、无 SDK 源码修改 | 静态边界脚本 + 单测 + 官方 tarball 哈希/安装前后核对 |
| H02 | 6 Skills 精确加载、15 工具可调用、无 read/bash 等内置工具 | 真实 Host open 集成测试 |
| H03 | 不写持久化凭据/模型目录；inMemory 无 session 文件；持久化模式仅写受控 sessionDir | 文件系统断言 |
| H04 | 滑动窗口脱敏覆盖跨 chunk、多 secret、前缀终止与中断 | redactor 单测 + SSE 序列化测试 |
| H05 | 7 类 SSE 事件与 5 类卡片完整映射 | projector/card 单测 |
| H06 | 7 类 Fail-Closed 经真实 `@ao/mcp` → Pi → SSE | 真实 Host `executeTool` 集成测试 |
| H07 | 工具 call/result 轨迹、耗时、溯源完整 | 真实 M1 写操作集成测试 |
| H08 | `runtime.mutated` 从共享 store bus 到达 SSE | 真实 M1 写操作集成测试 |
| H09 | configuration generation、busy、abort、幂等 close | 生命周期集成测试与事件映射测试 |
| H10 | AO 三项固定检查与仓库边界检查 | 命令日志 |
| H11 | TypeScript 全量 typecheck/build/test/coverage/smoke | 命令日志与真实退出码 |
| H12 | 首轮独立全量复核（含变异测试或等效破坏性断言） | `review.md` |

### 7.1 检查命令

在 Issue 工作树执行：

```bash
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage
pnpm smoke
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```

DDA 契约检查使用本地合成契约临时文件（由 `@ao/mcp` 的 `SYNTHETIC_DDA_CONTRACT` 导出生成），路径在仓库外；不使用、不索取真实业务数据。真实 DDA 契约检查记为 `NOT_RUN`，除非用户另次授权提供 MacBook 文件。

### 7.2 结果状态

工程检查、独立复核、Git 交付、产品验收分别记录 `PASS` / `FAIL` / `NOT_RUN` / `UNKNOWN` / `NOT_PROVED`。执行方不执行 Git 交付，Git 交付与产品验收由 PM-Agent 处置。

## 8. 风险与限制

- Pi 1.9.1 的 MCP extension 在 `session_start` 后台连接直接暴露的工具；Host 以有界 readiness 检查等待 15 个工具进入真实可调用集合，超时Fail-Closed，不把“配置已加载”误报为“工具已在线”。
- 当前 `@ao/mcp` 的 `ao_audit_channel_transfer_and_eval` 输出 Schema 只覆盖 audit 动作，Host 不得修补或伪造该 Schema。
- 当前内核溯源为 7 项，前端 PRD 文案为 5 项；Host 保留完整 7 项。
- 本 Issue 不调用真实 LLM；prompt 的流式事件映射以可控本地 mock 或 projector 测试验证，真实外部模型行为留待 Phase 4。
- 任何未能执行的检查必须如实标记，不以模块测试替代真实 Host 入口验证。
