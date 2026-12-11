# Issue #11 · AoPiHost 实施结果

- Change ID：`ao-pi-host`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/11
- 基线：`e64084e66b7c85a53148ffd4eeb28de6c189d472`
- 工作树：`.qoder/worktrees/issue-11-ao-pi-host`
- 分支：`worktree-issue-11-ao-pi-host`
- 执行角色：工程 Agent / 执行方
- 更新日期：2026-12-11
- Git 交付：`NOT_RUN`（执行方无 Git 写权限；未 commit / push / amend / rebase / reset / PR / merge / close Issue）

## 1. 交付摘要

新增 `@ao/host`，通过官方 Pi SDK 1.9.1 托管 AO 模型环境、内存凭据、会话、6 个 Skills 与 2 个真实 MCP Server（15 工具），实现：

- 单一官方 SDK 导入面 `packages/ao-host/src/sdk.ts`，精确锁定 1.9.1，无 SDK 源码私改；
- `createAoPiHost` 公开 API、单活动会话、忙时 Fail-Closed、配置代际切换、stop / close 中断与幂等清理；
- 共享 `RuntimeStore` / `RuntimeEventBus`，运行态 MCP 写操作可把 `runtime.mutated` 送入同一 Host 事件流；
- 滑动窗口密钥脱敏，覆盖跨 chunk、多 secret、终止前缀与中断丢弃；事件、SSE、工具返回与异常消息统一脱敏；
- 7 类 `PresentationEvent` 与 `toSse`；
- 5 类高频卡片映射；
- 7 类 Fail-Closed 从真实 `@ao/mcp` 经 Pi tool event 原样到达 `tool.result`，保留 `recovery_action` 与完整 7 项溯源；
- 真实 Host 构建产物 smoke：本地合成 Provider 下完成 open → prompt → executeTool → close。

## 2. 范围与授权

- 用户明确授权：在 `ao-host` 中引入并精确锁定 `@earendil-works/pi-coding-agent@1.9.1` 与 `@earendil-works/pi-mcp@1.9.1`。
- Issue 原文允许修改：`packages/ao-host/`、对应单测与根目录 workspace 配置。
- 实施期范围补充见 `spec.md` §1.2.1：根 `pnpm-workspace.yaml` 仅增加 Pi 1.9.1 同批包的 `minimumReleaseAgeExclude` 与 `allowBuilds.protobufjs: false`，保障干净安装可复现且不执行三方构建脚本。
- 未修改 `skills/**`、`@ao/core`、`@ao/mcp`、CLI、上游三仓或第三方 SDK 源码。

## 3. 工程检查

所有命令均在 Issue 工作树执行，退出码通过 `> log 2>&1; code=$?; echo "EXIT:$code"` 获取，未使用管道退出码推断。

| 检查 | 状态 | 实测结果 | 证据 |
| --- | --- | --- | --- |
| Host 类型 RED（实现前） | `PASS`（RED 已捕获） | exit 1；host.ts / sdk.ts 编译失败，属于本 Issue 产品/测试 RED | `.local/issue-11/logs/typecheck-host-1.log` |
| 测试桩类型 RED（实现前） | `PASS`（RED 已捕获） | exit 1；lifecycle / projector / redactor 测试类型失败 | `.local/issue-11/logs/typecheck-tests-stub.log` |
| 首次全量测试 RED（实现前） | `PASS`（RED 已捕获） | 2 failed files / 5 failed tests / 1943 passed；失败为本 Issue 行为断言 | `.local/issue-11/logs/test-main.log` |
| `pnpm typecheck` | `PASS` | exit 0 | `.local/issue-11/logs/typecheck-main-2.log` |
| `pnpm build` | `PASS` | exit 0；core / mcp / cli / host 全部构建 | `.local/issue-11/logs/build-main.log` |
| `pnpm test` | `PASS` | 67 files / 1949 tests 全通过 | `.local/issue-11/logs/test-main-2.log` |
| `pnpm test:coverage` | `PASS` | exit 0；总计 statements 96.21% / branches 92% / functions 97.8% / lines 97.61% | `.local/issue-11/logs/coverage-main.log` |
| `pnpm check:sdk-boundary` | `PASS` | exit 0；0 violations；仅 `sdk.ts` 导入官方 Pi SDK | `.local/issue-11/logs/sdk-boundary-main.log` |
| `pnpm smoke` | `PASS` | exit 0；core / mcp / cli / host 全通过 | `.local/issue-11/logs/smoke-main.log` |
| Host 单独 smoke | `PASS` | exit 0；真实构建入口完成 open / prompt / executeTool / close | `.local/issue-11/logs/host-smoke-main.log` |
| 收口 `pnpm check` | `PASS` | exit 0；67 files / 1949 tests；覆盖率 96.21% / 92% / 97.8% / 97.61%；SDK 边界 0 violations；四包 smoke 全通过 | `.local/issue-11/logs/final-check.log` |
| `verify_repository_boundary.py` | `PASS` | exit 0；22102 files、0 violations、self-test 通过 | `.local/issue-11/logs/repository-boundary-main.log` |
| `python3 -m compileall -q src tests` | `PASS` | exit 0 | `.local/issue-11/logs/compileall-main.log` |
| `verify_dda_contract.py --contract <合成契约>` | `PASS` | exit 0；合成契约结构兼容 | `.local/issue-11/logs/dda-contract-synthetic-main.log` |
| 收口仓库边界 / compileall / 合成 DDA 契约 | `PASS` | 三项均 exit 0；`git diff --check` 亦 exit 0；退出码汇总见 `final-exit-codes.txt` | `.local/issue-11/logs/final-repository-boundary.log`、`final-compileall.log`、`final-dda-contract-synthetic.log`、`final-diff-check.log`、`final-exit-codes.txt` |

## 4. 验收矩阵

| ID | 验收项 | 状态 | 证据 / 说明 |
| --- | --- | --- | --- |
| H01 | 单一官方导入面、精确 1.9.1、无 SDK 源码修改 | `PASS` | 静态边界脚本、`sdk.test.ts`、官方 registry integrity 与独立 tarball SHA-256 核对 |
| H02 | 6 Skills 精确加载、15 工具可调用、无 read/bash 等内置工具 | `PASS` | `host.integration.test.ts` 真实 Host open + 模型请求 tools 断言 |
| H03 | 不写持久化凭据/模型目录；无痕模式无 session 文件；持久化模式仅写受控 sessionDir | `PASS` | `host.integration.test.ts` / `host.lifecycle.test.ts` 文件系统断言 |
| H04 | 滑动窗口脱敏覆盖跨 chunk、多 secret、前缀终止与中断 | `PASS` | `redactor.test.ts` 10 项；SSE 与真实 Host 事件脱敏断言 |
| H05 | 7 类 SSE 事件与 5 类卡片完整映射 | `PASS` | `events.test.ts` / `projector.test.ts` / `result.test.ts` |
| H06 | 7 类 Fail-Closed 经真实 `@ao/mcp` → Pi → SSE | `PASS` | `host.integration.test.ts` 逐个触发 7 码并断言 recovery_action 与 7 项溯源 |
| H07 | 工具 call/result 轨迹、耗时、溯源完整 | `PASS` | `host.integration.test.ts` 真实 M1 写操作 |
| H08 | `runtime.mutated` 从共享 store bus 到达 SSE | `PASS` | `host.integration.test.ts` 真实 M1 写操作 + Host smoke |
| H09 | configuration generation、busy、abort、幂等 close | `PASS` | `host.lifecycle.test.ts` 9 项 |
| H10 | AO 三项固定检查与仓库边界检查 | `PASS` | 合成 DDA 契约检查、仓库边界检查、compileall 均 exit 0 |
| H11 | TypeScript 全量 typecheck/build/test/coverage/smoke | `PASS` | 见 §3 |
| H12 | 首轮独立全量复核（含变异测试或等效破坏性断言） | `PASS`（作者侧预检） | `SDD·TDD 独立复核者` 全量档；3 例变异均被测试捕获；阻断 0、主要 0；后续轻量档收口复核亦 `PASS`；详见 `review.md` |

## 5. SDK 完整性证据

官方 registry metadata：

- `@earendil-works/pi-coding-agent@1.9.1`
  - integrity：`sha512-IAzHs+gTRro5W8vYKXeiP2MX6XgfjcTdTO/bflQQRRdlYz5j3cQHAS1wpJne1/kBCOyTxnGMxqmk5DpQHZkmLw==`
  - shasum：`c6fd37caed21aeeba7b13591f0f56ccfe6f5ec93`
- `@earendil-works/pi-mcp@1.9.1`
  - integrity：`sha512-Qn0CeWLMIGk6OZwZMiQQ7VOdZH81NkMvqVrHCmSVhmmZERbBTgc8xbSKQI/5Kb2/zbkjvRbn+yNReKP7Sr9/Kw==`
  - shasum：`1b40d4d073f49ddc35225bd7de4ee3ec6a3dc62a`

独立下载 tarball SHA-256：

- `pi-coding-agent-1.9.1.tgz`：`35f8dcc9b9b33cdde3411fa2ce8068a9914217a3445a5fbb33d825e68e4f3aa4`
- `pi-mcp-1.9.1.tgz`：`e75e2ab691da7c96ffc1ccb1946c4ea5e55989fd0f20ca4181ee5d70f30d0c72`

证据目录：`.local/issue-11/sdk-integrity/`。

## 6. 分层证据

### 6.1 静态与依赖边界

- `check-sdk-boundary.mjs`：精确版本、唯一导入面、无 `patchedDependencies`、无深层 `node_modules` 导入、无直接 `@modelcontextprotocol/sdk` 导入。
- `pnpm-workspace.yaml` 的安装策略补充已记录在 `spec.md` §1.2.1；未放宽其它包。

### 6.2 单元与真实集成

- 单元：redactor、events、projector、result、skills、sdk、static-boundary。
- 真实 Host：真实 Pi SDK + 真实 `@ao/mcp` Server + 官方内存 transport；合成 Provider 仅监听 `127.0.0.1`。
- 真实工具：7 类 Fail-Closed、M1 写操作、5 类卡片、共享运行态事件均经真实入口验证。

### 6.3 实际行为

- 构建产物 smoke 使用 `packages/ao-host/dist/index.js`，不以源码模块测试替代产品入口。
- prompt 的流式文本、终文与 run 收口、工具 call/result、runtime.mutated、SSE 编码与 seq 均在实际入口观察到。

## 7. 未执行 / 未证明

| 项目 | 状态 | 原因 |
| --- | --- | --- |
| OptraCall `src/agent/sdk.ts` / `runtime.ts` 源码对照 | `NOT_RUN` | 当前 Mac mini 不存在该路径；跨机获取未获授权 |
| MacBook 真实 DDA 契约检查 | `NOT_RUN` | 未索取、未读取真实业务契约；仅使用仓库合成契约 |
| 真实外部 LLM 调用 | `NOT_RUN` | 本 Issue 明确不调用真实 LLM；使用本地合成 Provider |
| 真实三仓 / 真实业务数据端到端 | `NOT_RUN` | 本 Issue 范围禁止 |
| 前端产品验收 | `NOT_RUN` | 本 Issue 不实现 Web 前端 |
| Git 提交、推送、PR、合并、三端同步、关单 | `NOT_RUN` | 属于 PM-Agent 职责，执行方不执行 |
| 独立全量复核 | `PASS`（作者侧预检） | `SDD·TDD 独立复核者` 已完成首轮全量档；3 例变异测试全部被对应测试捕获 |

## 8. 已知限制

1. 当前仓库没有独立 Skill 签名契约；本 Issue 以精确目录白名单、官方 loader 与 Issue #10 的 Skill 静态校验作为边界，不新增签名机制。
2. Pi 1.9.1 的嵌套工具管线要求会话已有 assistant 消息；Host 对无上下文的 `executeTool` Fail-Closed 为 `tool_context_unavailable`，不伪造对话。真实卡片动作在 prompt 产生 assistant 上下文后调用。
3. 当前 `@ao/mcp` 的 `ao_audit_channel_transfer_and_eval` 输出 Schema 只覆盖 audit 动作，Host 未修补或伪造该 Schema。
4. 当前内核溯源为 7 项，前端 PRD 文案为 5 项；Host 保留完整 7 项。
5. `@ao/host` 的局部覆盖率低于仓库总门槛（host lines 89.79%），但仓库 `pnpm test:coverage` 总门槛已通过；未为凑覆盖率削弱断言或排除逻辑模块。

## 9. 回执状态

- 工程检查：`PASS`
- 独立复核：`PASS`（作者侧预检；首轮全量档 + 轻量档收口均通过；PM-Agent 最终复核仍待执行）
- Git 交付：`NOT_RUN`
- 产品验收：`NOT_RUN`

执行方交付到本回执为止，等待 PM-Agent 核验、组织独立复核与 Git 交付。
