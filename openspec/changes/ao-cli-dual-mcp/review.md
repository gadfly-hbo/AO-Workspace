# AO Phase 2 · `ao` CLI 与双层 MCP Server 独立复核记录

## 复核标识

- **轮次 / 档位**：第 1 轮 · **全量档**（含变异测试、全量门禁重跑、逐项矩阵）。
- **复核模式**：**作者侧预检（author-side pre-check）**，由工程 Agent（执行方）会话派发。**不替代 PM-Agent 组织的最终独立复核、回执核验、用户确认或 CI。**
- **复核日期**：2026-12-11。
- **复核者**：SDD·TDD 独立复核者子代理（未参与本候选任何实现；全程源文件只读）。
- **工作目录**：`/Users/bendandebaba/DevWorkSpace/Audience-Operation-Workspace/.qoder/worktrees/issue-9-cli-dual-mcp`（分支 `worktree-issue-9-cli-dual-mcp`，基线 `f45df6a`，**零提交**，全部改动未提交）。
- **候选身份**：59 文件清单冻结于 `.local/issue-9/review/candidate-manifest.sha256`（文件自身 SHA-256 `81dc996429d90f60c118fbd20f6e4c9983e44b277dcf5435ad50d14cc7b90ba2`）。复核开始与结束各 `shasum -a 256 -c` 一次：**59/59 OK，候选源码零漂移**。
- **环境（实测）**：Node v25.9.0、pnpm 12.6.0、Python 3.14.4、TypeScript 7.0.2、`@modelcontextprotocol/sdk` 1.32.2。

### 三个冻结基准

| 基准 | 路径 | 版本 / 锚点 |
|---|---|---|
| 变更规格 | `openspec/changes/ao-cli-dual-mcp/spec.md` | SHA-256 `b13a64755a92a27b3a9975bfd83f3c08aeb9c833c33a4404e7758f7d317869c8`（含 §16 R1–R3、§15 D1–D5 用户确认）——**复核开始时校验一致** |
| 上游产品规格 | `docs/prd/ao-workbench-v2-agent-spec.md` | SHA-256 `5bf6448e2d9cedb0565a6b82399613a795a4345582e45abb61ff084b63432ce3`；§2.2 信封（行 133–171）、§2.3 15 工具矩阵（173–194）、§2.4 上游 7 Schema（197–487）、§2.5 运行态 8 Schema（489–868）、§2.6 7 类 Fail-Closed（870–883） |
| Issue #9 验收 | GitHub Issue #9 四条验收框 + 内核下游注意 | `openspec/changes/ao-core-m6-m7-kernel/result.md`「下游注意事项（汇总）」（行 561–578，SHA-256 `5dfdb02280cfe688df8f683d92a75801d40c77db611160a4a3d01d572c66fbfb`） |

UI / Demo：**不适用**（本变更仅 CLI 与 MCP，无前端；result.md 已记 N/A）。无浏览器核对项。

---

## 一、逐项符合性矩阵

结论用语：**符合** / **偏差**（已披露且经独立核实准确）/ **不符**。

### 基准 1 · 变更规格 `spec.md`

| 条目 | 预期 | 实际代码 / 证据 | 结论 |
|---|---|---|---|
| §1 目标 1–6 / AO-P2-01..04 | 两 stdio Server（7+8）、`ao` 15 命令 `--json`、Schema 逐字、只读安全、env 注入、三固定检查 | 全部落地；门禁重跑 9/9 退出 0（见第四节） | 符合 |
| §3 单一真源 + 共享 Provider | CLI 与 MCP 同一 handler；Schema 单一真源 | `server.ts` 统一 `ToolInvocationResult`；`commands.ts`/`tools.ts` 复用 `createUpstreamTools`/`createRuntimeTools`；Schema 按引用服务（`toWireTool` 不复制） | 符合 |
| §4 / D1 低层 Server + 纯 JSON Schema | 免 zod；InMemory Client 往返 + ≥1 真实 stdio 子进程冒烟 | `server.ts:104` 低层 `Server`；`upstream/server.test.ts`、`runtime/server.test.ts` 用官方 `Client`+`InMemoryTransport`；`scripts/smoke.mjs` 用 `spawn`/`spawnSync` 真实子进程 | 符合 |
| §5.1 上游 7 Schema 逐字 | 与 §2.4 逐字一致 | **独立提取 PRD §2.4 JSON 块深比较 dist Schema：7×2 全部 verbatim**（`.local/issue-9/review/schema-verbatim-check.log`） | 符合 |
| §5.2 Provider 可插拔 | 接口只读、可替换 | `provider.ts` 接口；`createSyntheticUpstreamProvider` 默认；`createUpstreamReadonlyProviderFromEnv` 支持注入 | 符合 |
| §5.3 合成 Provider + 契约校验 | TS 字面量、无数据文件；10 条拒绝路径 | `contract.ts` 规则 1–10（`contract.test.ts:130–251` 逐条）；`SYNTHETIC_DDA_CONTRACT` 18 公开/10 非公开 | 符合 |
| §5.4 只读安全 AO-P2-02 | ods_/meta_ 拒绝（大小写/空白）、写意图拒绝、non_public 不外泄 | `security.ts` 规范化前缀 + 写守卫；`synthetic.test.ts:365` 序列化输出不含任何非公开表；变异 M01–M06 全 KILLED | 符合 |
| §6.1 运行态 8 Schema 逐字 | 与 §2.5 逐字一致 | **独立提取 PRD §2.5 深比较：8×2 全部 verbatim** | 符合 |
| §6.2 / D2 hydration | 合成输入束、未知 id Fail-Closed、不编造 | `hydrate.ts` 8 hydration；未知 id→`RUNTIME_ENTITY_NOT_FOUND`；`compare_entity_ids` 非空→`RUNTIME_INPUT_INVALID`；变异 M07/M08 KILLED | 符合 |
| §6.3 / D3 deps 注入 | 共享库、traceability、now、id、M7 Fail-Closed 桩 | `deps.ts`；`openSharedRuntimeStore` 透传内核 Fail-Closed；`createFailClosedExternalModel` 被调即拒；变异 M13/M14 KILLED | 符合 |
| §6.4 信封 + 模块错误映射 | 失败信封不 augment；18 模块码区分于 7 类 | `runtime/tools.ts:174` `envelopeResult` 按 ok 分支；`kernelErrorOf` 映射 18 码附「无标准恢复动作」；`server.test.ts:646` 钉 O-11；变异 M09/M12 KILLED | 符合 |
| §7 CLI 15 命令 | §2.3 对等命令、`--json`、退出码 0/1/2 | `commands.ts` 15 命令（建表即断言旗标↔Schema 一一对应）；`cli.ts` parseArgs strict；退出码 0/1/2；变异 M15–M17 KILLED | 符合 |
| §8 env 注入 + 无硬编码 AO-P2-03 | 两 env 生效、缺库 Fail-Closed、静态扫描两包 src | 注入测试齐备；缺库→`AO_RUNTIME_DB_PATH_MISSING`；**独立 grep 两包 src+smoke 0 命中**；但永久静态扫描测试仅覆盖 `ao-mcp/src`（`contract.test.ts:343`），未含 `ao-cli/src` | 符合（扫描测试范围见 **S-1**） |
| §9 测试与门禁 | 契约/等价/安全/env/行为/往返/三固定/工程门禁 | 56 文件 1774 测试全过；等价成功 15/15、错误等价覆盖 7 工具（见 **S-2**）；覆盖率排除含 `bin/**`（见 **S-3**） | 符合（范围缺口 S-2/S-3） |
| §10 允许修改路径 | 仅新包 + 根 scripts/vitest/lock + openspec | 清单 59 文件恰在授权范围；`ao-core`/`docs`/`contracts`/`tests/consumer` 零改动 | 符合 |
| §16 R1 | 错误结果省略 structuredContent；list→error 无 -32602 | `server.ts:76` `toErrorResult` 无该键；两 Server R1 回归（官方 Client 先 list 再 error）；变异 M10 KILLED | 符合 |
| §16 R2 | 成功 structuredContent=envelope.data、content[0].text=完整信封 | `runtime/tools.ts:176`；`tools.test.ts:171` `toBe(data)`；变异 M11 KILLED | 符合 |
| §16 R3 | CLI stdout 字节级 = MCP content[0].text（成功+失败） | `equivalence.test.ts:305` `stdout.trim()===text`；真实 argv + 真实 JSON-RPC 往返 | 符合 |
| §15 D1–D5 | 用户确认采纳 | D1 低层 Server、D2 输入束、D3 桩、D4 覆盖率、D5 合成契约均落地 | 符合 |

### 基准 2 · 上游产品规格 v2 §2.2–§2.6

| 条目 | 预期 | 实际 / 证据 | 结论 |
|---|---|---|---|
| §2.3 15 工具矩阵 + CLI 对等命令 | 工具名/所属 Server/CLI 命令一致 | `UPSTREAM_TOOL_NAMES`+`RUNTIME_TOOL_NAMES` 顺序一致；`CLI_COMMANDS` 15 条短名对齐（`--pls-role`/`--view`/`--q4-reason` 等） | 符合 |
| §2.4 上游 7 Schema（逐字） | type/enum/const/required/additionalProperties/default/min/max/format/items 全一致 | 独立提取深比较 7×2 verbatim（含 `read_only const:true`、`snapshot_date format:date`、`status` 三枚举、摩擦度 0–100） | 符合 |
| §2.5 运行态 8 Schema（逐字） | 同上 | 独立提取深比较 8×2 verbatim（含 `maxItems:2`、`minLength:10`、`pattern:^CG-\d{4}-\d{5}$`、`buyer_uv minimum:2000`、`feature_scope const`） | 符合 |
| §2.5 工具 8 MCP 声明 | outputSchema 描述 audit 动作 | 单一真源逐字保留；**MCP 声明省略 outputSchema**（`runtime/tools.ts:119` `TOOLS_WITHOUT_OUTPUT_SCHEMA`）；audit 输出经结构校验器零违规、adopt 输出显式产生违规（`tools.test.ts:531–575`） | **偏差**（披露 3，独立核实**准确**） |
| §2.2 统一信封 | ok/data/error/traceability | 运行态 content[0].text 与 CLI 承载完整信封（R2）；`tools.test.ts:161` 键集钉死 | 符合 |
| §2.6 7 类 Fail-Closed + recovery_action | 原样透出、不降级 | `server.test.ts:600–659` 逐码钉 recovery_action；失败 data 无伪造分/评价词 | 符合 |
| §2.5 `discount_floor_applied` | 声明 `number` | 内核 `m3/types.ts:94` 为 `number \| null`；今日合成束 cost_multiplier=null→floor 0.7 符合 | **偏差**（披露 4，独立核实**准确**，潜在） |

### 基准 3 · Issue #9 四条验收

| 验收框 | 预期 | 实际 / 证据 | 结论 |
|---|---|---|---|
| (a) 15 Schema 契约 + CLI `--json` 等价 100% PASS | 逐字契约 + 字节等价 | 30 Schema 独立 verbatim；等价成功 15/15、错误 8 场景全过；门禁 test 退出 0 | 符合（错误等价逐工具覆盖见 **S-2**） |
| (b) 只读安全拒绝 ods_/meta_ 与写上游 | 反向测试证明 | security/synthetic/contract 反向测试 + 变异 M01–M06 全 KILLED；non_public 序列化不外泄 | 符合 |
| (c) env 注入 + 无硬编码路径 | 注入生效、缺库 Fail-Closed、源码清洁 | cli/server 注入测试；独立 grep 0 命中 | 符合（永久扫描范围见 **S-1**） |
| (d) AO 三固定检查 PASS | 契约/边界/compileall | 重跑退出 0/0/0；契约 18 资产 5 拒绝、边界 findings[] | 符合 |

**矩阵头条：无「不符」项。** 两处「偏差」均为 result.md 已披露、经独立核实准确的规格↔内核/SDK 空档（工具 8 outputSchema、discount_floor_applied），非隐藏缺陷。

---

## 二、发现（分级）

### F-*（阻断项）

**无。** 未发现阻断性缺陷：15 工具 Schema 逐字、CLI≡MCP 由构造保证且经真实往返钉住、只读安全/ env Fail-Closed / 信封不 augment / 模块错误区分均经变异测试验证有效；全量门禁与三固定检查重跑退出 0；硬约束全部成立。

### S-*（应修 / 建议，非阻断）

- **S-1（应修）· 无硬编码路径永久静态扫描仅覆盖 `ao-mcp/src`，未含 `ao-cli/src`**
  - 位置：`packages/ao-mcp/src/upstream/contract.test.ts:343`（`SRC_DIR = upstream/..`，仅遍历 ao-mcp/src）。
  - 影响：spec §8 明文要求静态扫描断言 **`packages/ao-mcp/src` 与 `packages/ao-cli/src`** 两目录；当前永久回归只钉住其一。`ao-cli/src` 实际清洁（复核独立 grep `/Users/`、`/home/` 0 命中），故非产品缺陷，但回归范围少于规格。
  - 修复：将该扫描测试扩展为同时遍历 `packages/ao-cli/src`（或新增一条等价断言），使两包都被永久钉住。

- **S-2（应修）· CLI≡MCP 错误路径字节等价未逐工具覆盖全 15 工具**
  - 位置：`packages/ao-cli/src/equivalence.test.ts:636–729`（`ERROR_CASES`）。
  - 影响：成功路径等价 **15/15** 齐备；错误路径字节等价覆盖 **7 个不同工具**（dda_get_audience_portrait、M1×2、M3、M5、M6、M7A、M7B）+ 缺库（M1）+ 契约注入（dda_list_assets 成功）。其余 8 工具（6 上游 + M2 + M4）仅有成功路径等价。spec §9.2 措辞「对每个工具……覆盖成功与 Fail-Closed 两路」按逐工具解读未完全满足。错误映射为集中式共享逻辑（`server.ts toErrorResult` / `cli.ts report` / `runtime/tools.ts envelopeResult·mapError`），已被变异 M09/M10/M12/M15/M17 覆盖，残余风险低；Issue 框 (a)「等价回归 100% PASS」就现有用例而言成立。
  - 修复：为其余 8 工具各补一条错误路径 CLI≡MCP 字节等价用例；或由 PM 裁定 §9.2 采「套件级两路覆盖 + 逐工具成功」口径并记录。

- **S-3（建议）· 覆盖率排除 `packages/*/src/bin/**` 略超 D4「只排数据、不排逻辑」措辞，且未在 result.md 覆盖率注记中明示**
  - 位置：`vitest.config.ts` coverage.exclude（`packages/*/src/bin/**`）；result.md 覆盖率注记仅提合成数据模块排除。
  - 影响：bin 为薄壳（装配+connect），其行为由真实 stdio/子进程冒烟覆盖；聚合覆盖率 98.56/95.24/100/99.2 仍 ≥90。属披露完整性问题，非门禁失效。
  - 修复：在 result.md 覆盖率注记补明 bin 排除口径，或请 PM 认可；如需严格 D4，可将 bin 纳入统计。

- **S-4（建议）· MCP 层不强制 `inputSchema.additionalProperties:false` / 全量入参 Schema 校验（D1 低层 Server 后果）**
  - 位置：`packages/ao-mcp/src/upstream/tools.ts:12–13`（已披露「低层 Server 不按 inputSchema 校验入参」）；`runtime/hydrate.ts` 轻量校验 required/enum/ranges/数组长度，但忽略未知额外键。
  - 影响：MCP 客户端发送多余未知属性时服务端静默忽略而非拒绝；CLI 侧 `parseArgs strict:true` 拒绝未知旗标（退出 2），两侧对「多余键」行为不对称。所有语义非法入参（未知 id、越界枚举/区间、写意图）仍 Fail-Closed，无门禁绕过、无编造。属用户已确认 D1 的设计后果。
  - 修复：如需闭世界一致，可在 hydrate/Provider 守卫增加未知键拒绝；或记录为 D1 已接受限制。

> 上述 S-1/S-2 为规格措辞层面的测试范围缺口，建议 PM-Agent 在回执核验前裁定「补齐」或「认可口径」；S-3/S-4 为披露/设计后果。均不改变代码级正确性结论。

---

## 三、TDD 真实性与变异测试

### TDD 真实性 verdict：**真实**

- 7 段 RED 日志（`.local/issue-9/red/segment{A1,A2,A3,A3-fix,B1,B2,C}.red.log`）退出码**全部 1**（同名 `.exit.log`）。
- RED 主因为**真实行为失败**（骨架抛「尚未实现」/ 断言期望行为不符），非导入/类型/配置错误：A1 契约骨架抛 `尚未实现契约校验/加载`；A2 `合成上游只读 Provider 尚未实现`（45 例）；A3 `createMcpServer/createUpstreamTools/createUpstreamReadonlyServer 尚未实现`；**A3-fix 命中 R1 `-32602`**（11 处，官方 Client 对错误 structuredContent 复验失败）；B1 输入束/deps 骨架；B2 运行态装配骨架；C `runCli` 桩返回 1、命令表为空。无 `Failed to load / Cannot find module / Transform failed` 类环境错误。
- 失败/通过计数与 result.md 一致：A1 42/11(53)、A2 46/53(99)、A3 35/100(135)、A3-fix 15/123(138)、B1 71/139(210)、B2 52/221(273)、C 39/285(324)。
- 新测试文件 grep `.only(` / `.skip(` / `it.todo` / `xit(` / `xdescribe(`：**0 真实命中**（仅 `process.exit(0)` 误匹配 `xit(`）。契约测试期望值**独立转写**（`upstream.test.ts:22–24` 明示不复用实现对象），非自证。
- 最终候选测试数 **56 文件 / 1774 测试**，与 result.md 声明一致（复核重跑实测）。

### 变异测试（全量档核心）

隔离副本：`rsync` 排除 `.local/.git/node_modules/dist` → `.local/issue-9/review/scratch/`，`pnpm install --frozen-lockfile --offline` 退出 0；基线 GREEN 先行确认。逐个施加变异→跑靶向 vitest→**文件备份还原**（禁 git checkout）。 harness：`.local/issue-9/review/mutate.mjs`，日志 `mutations/logs/M*.log`，结果 `mutations/results.json`。

| 变异 | 位置 | 改动 | 杀死测试（节选） | 结果 |
|---|---|---|---|---|
| M01 | upstream/security.ts:91 | `startsWith`→`endsWith` | security「规范化前缀判定」+ contract 规则9 | KILLED |
| M02 | upstream/security.ts:90 | 去掉 trim+toLowerCase 规范化 | security「大小写与首尾空白」 | KILLED |
| M03 | upstream/security.ts:143 | `assertReadOnly` 置为 no-op | security「write/mutate 标志」「mode/operation」 | KILLED |
| M04 | upstream/contract.ts:388 | 允许 `read_only:false` | contract 规则4 | KILLED |
| M05 | upstream/contract.ts:406 | 跳过必需资产检查 | contract 规则8 | KILLED |
| M06 | upstream/contract.ts:413 | 跳过公共资产 ods/meta 检查 | contract 规则9 | KILLED |
| M07 | runtime/hydrate.ts:360 | M3 未知 id 返回编造束而非抛错 | hydrate M3「未知商品→NOT_FOUND」+ equivalence 错误路径 | KILLED |
| M08 | runtime/hydrate.ts:253 | 删除 compare_entity_ids 拒绝 | hydrate M1「compare_entity_ids 非空拒绝」 | KILLED |
| M09 | runtime/tools.ts:178 | 失败信封补 `anomaly_tag:'normal'` | tools M6 O-11 + server Fail-Closed | KILLED |
| M10 | server.ts:76 | 错误结果携带 structuredContent（R1） | server R1 + upstream/runtime R1 回归 | KILLED |
| M11 | runtime/tools.ts:176 | 成功 structuredContent=完整信封 | equivalence 成功 + tools R2 `toBe(data)` | KILLED |
| M12 | runtime/tools.ts:147 | 模块错误映射成 7 类码 UNSUPPORTED_ENTITY | server M7A「模块错误非 7 类信封」 | KILLED |
| M13 | runtime/deps.ts:64 | 缺 AO_RUNTIME_DB_PATH 时默认路径 | cli「缺库 Fail-Closed」+ equivalence | KILLED |
| M14 | runtime/deps.ts:120 | M7 桩返回假预测而非抛错 | deps「Fail-Closed 桩拒出假预测」 | KILLED |
| M15 | cli.ts:236 | `--json` 打印包裹对象 | cli 成功路径 + equivalence | KILLED |
| M16 | commands.ts:267 | M5 benefit-id/text 旗标互换 | commands §2.3 短名 + equivalence M5 | KILLED |
| M17 | cli.ts:243 | 退出码恒 0 | cli Fail-Closed 退出码 + equivalence | KILLED |
| M18 | schemas/upstream.ts:93 | status 枚举删 `source_gap` | upstream「逐字一致」 | KILLED |
| M19 | schemas/runtime.ts:152 | q4 minLength 10→5 | runtime「逐字一致」 | KILLED |

**汇总：19/19 KILLED，0 SURVIVED，0  harness 错误。** 每个变异还原后 `restored=true`；终态 `diff -r` scratch vs 候选 `packages/ao-mcp/src` + `packages/ao-cli/src` **为空**（候选源码从未被变异）。

---

## 四、独立门禁重跑（真实退出码，`> log 2>&1; echo $?`，无管道）

日志：`.local/issue-9/review/gates/`。

| 命令 | 退出码 | 关键数字 / 输出 |
|---|---:|---|
| `pnpm typecheck` | 0 | 根 + 3 包严格类型检查无诊断 |
| `pnpm build` | 0 | 3 包 dist 构建成功 |
| `pnpm test` | 0 | **56 files / 1774 tests passed** |
| `pnpm test:coverage` | 0 | **All files 98.56 stmts / 95.24 branch / 100 funcs / 99.2 lines**（门槛 90）；cli.ts 分支 81.7%（4 处不可达防御分支，已披露） |
| `pnpm smoke` | 0 | ao-core dist ESM；两 Server 真实 stdio 子进程 initialize/tools-list/tools-call（7+8）；CLI 四路退出码 + `--json` |
| `pnpm check` | 0 | typecheck→build→coverage→smoke 串行通过 |
| `verify_dda_contract.py --contract .local/issue-9/synthetic-dda-contract-v1.json` | 0 | PASS；available_assets 18、rejection_cases 5（合成样本，D5） |
| `verify_repository_boundary.py` | 0 | PASS；`findings: []`、`local_data_files: []` |
| `compileall -q src tests`（PYTHONPYCACHEPREFIX=.local） | 0 | 无输出 |

数字与 result.md 收口门禁声明**逐项一致**。

---

## 五、硬约束核对

| 约束 | 证据 | 结论 |
|---|---|---|
| `packages/ao-core/**` 与基线字节一致 | `git diff f45df6a -- packages/ao-core` **空**（含 index.ts 既有导出未动，NG-6） | 成立 |
| 根 `dependencies` undefined / `devDependencies` 精确三件套 | 实测 deps=undefined；devDeps={`@vitest/coverage-v8:5.1.2`,`typescript:7.0.2`,`vitest:5.1.2`}；`repo-conventions.test.ts` 门禁随全量通过 | 成立 |
| 工作树无数据文件 | `find`（排除 node_modules/.git/.local）`*.db/.sqlite/.duckdb/.wal/.shm/.csv/.sql` **0**；repo-conventions 从仓库根递归扫描通过 | 成立 |
| 无真实业务数据 / 合成明确标注 | `synthetic-data.ts`/`upstream/data/**` 标注 synthetic、MOCK 对齐、`SYN` 命名；契约样本 `synthetic:true` | 成立 |
| `@modelcontextprotocol/sdk` 未私改 | 无 `patchedDependencies`/`overrides`；SDK 仅在 node_modules/lockfile（1.32.2）；候选清单不含任何 SDK 源码 | 成立 |
| 公开 `dist/**/*.d.ts` 无 Node 类型泄漏 | grep `from 'node:`/`NodeJS.`/`Buffer` **0 命中**；`dist/bin/*.d.ts` = shebang + `export {}` | 成立 |
| 源码无硬编码本机绝对路径 | grep `/Users/`、`/home/` 于两包 src + smoke **0 命中**（永久扫描范围缺口见 S-1） | 成立 |
| R1 SDK 缺陷规避依据真实 | 独立读 SDK `client/index.js:489–496`：`if (!result.structuredContent && !result.isError)` 守卫正确，但 `if (result.structuredContent)` 复验**未判 isError**（注释称「not when there's an error」与代码不符）→ R1 裁定依据准确 | 成立 |

---

## 六、两处披露偏差的独立核实与 PM 建议

- **偏差 3（工具 8 `ao_audit_channel_transfer_and_eval` MCP 声明省略 outputSchema）——准确，非隐藏缺陷。**
  独立核实：内核 `m7/types.ts:248/263` `M7DeviationExportOutput`/`M7DecisionOutput` 均不含 §2.5 outputSchema 的必填键 `buyer_uv/transfer_suggestions/deviation_eval`；`tools.test.ts:567–575` 显式断言 adopt 输出缺这些键且按 §2.5 Schema 校验**产生违规**，audit 输出**零违规**；单一真源 `RUNTIME_TOOL_SCHEMAS` 仍逐字保留 §2.5（独立 verbatim 通过）。处置（仅该工具不声明 outputSchema + audit 动作钉 Schema）合理，避免对合法 adopt/reject/export 成功结果抛 -32602。
  **PM 建议**：这是冻结 §2.5「单动作 Schema」与「四动作工具」的真实空档，**须 PM/用户裁定**——改 §2.5 为分动作/oneOf outputSchema，或正式认可「inputSchema-only 声明 + audit 钉 Schema」现状。属规格变更，不应由执行方默认接受。

- **偏差 4（`discount_floor_applied` number vs number|null）——准确，潜在不一致。**
  独立核实：§2.5 声明 `number`，内核 `m3/types.ts:94` 为 `number | null`（cost_multiplier 存在时为 null）。当前合成束 cost_multiplier 均 null→floor 0.7（number），今日符合；接真实数据后可能为 null 致标准客户端成功结果 -32602。Schema 与内核均未改，仅记录。
  **PM 建议**：在 #16 接真实数据前裁定——放宽 §2.5 为 `['number','null']` 或收紧内核口径。今日非阻断。

---

## 七、结论

- **代码级结论：PASS（作者侧预检口径）。**
  依据：三基准逐项矩阵**无「不符」**；两处「偏差」均已披露且独立核实准确；全量门禁 + AO 三固定检查重跑 **9/9 退出 0**（56 文件/1774 测试，覆盖率 98.56/95.24/100/99.2）；**变异 19/19 KILLED**；硬约束全部成立；TDD RED 真实；候选清单 59/59 复核前后零漂移。
- **档位保留意见**：S-1（静态扫描未含 ao-cli/src）、S-2（错误路径等价未逐工具覆盖全 15）为规格措辞层面的**测试范围缺口（应修）**，建议 PM-Agent 回执核验前裁定补齐或认可口径；S-3/S-4 为披露/设计后果（建议）。两处披露偏差（工具 8 outputSchema、discount_floor_applied）**须 PM 裁定**，非执行方可默认接受。
- **本结论不替代** PM-Agent 组织的最终独立复核、回执核验、用户产品确认或 CI。Git 交付 / 产品验收：**NOT_RUN**（执行方无 Git 权限；产品验收由用户作出）。真实 DDA 契约 / 真实上游数据端到端 / 真实外部模型 / 多进程并发：**NOT_RUN**（D5/NG-2、#16、#8 R38，已披露）。

### 复核者操作声明

- **未修改任何源文件 / 测试 / 规格**；临时文件仅写 `.local/issue-9/review/`（gates / scratch / mutations / schema-verbatim-check）与本 `review.md`。
- **未执行任何 Git 写操作**（HEAD 仍 `f45df6a3005a3588bff9bf16ff1d3ac12a284905`，工作树状态与复核开始一致）。
- 变异测试仅在隔离 scratch 副本进行，逐变异文件备份还原；终态 scratch 与候选两包 src `diff -r` 为空。
- **候选清单复核后重校验：59/59 OK，零漂移。**