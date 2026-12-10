# AO Phase 2 · `ao` CLI 与双层 MCP Server 结果记录

## 总览

- 执行日期：2026-12-10 ～ 2026-12-11
- 关联 Issue：[#9](https://github.com/gadfly-hbo/AO-Workspace/issues/9)（`Refs #9`，未用 `Closes #9`）
- 基线：`f45df6a`；分支：`worktree-issue-9-cli-dual-mcp`；工作树 `.qoder/worktrees/issue-9-cli-dual-mcp`
- 规格：`openspec/changes/ao-cli-dual-mcp/spec.md`，SHA-256 `b13a64755a92a27b3a9975bfd83f3c08aeb9c833c33a4404e7758f7d317869c8`（含 §16 实施期补充裁定 R1–R3）
- 执行角色：**工程 Agent（执行方）**。交付到回执为止；核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。本会话无 Git 写权限，全程零提交、未推送、未开 PR、未合并、未关单。
- 执行方式：主会话（工程 Agent）亲自完成侦察、规格起草、脚手架（两包 package.json/tsconfig、根 scripts、vitest 配置）、用户决策点确认、分段派发与收口门禁；7 个实现分段派发「SDD·TDD 实现者」子 agent 完成（A1/A2/A3/A3-fix/B1/B2/C），每段先写测试取真实 RED 再最小实现转 GREEN。

## 范围与边界

只新增 `packages/ao-mcp/`、`packages/ao-cli/` 两包及其测试与 smoke 脚本；最小必要修改根 `package.json` 的 `typecheck`/`build`/`smoke` 脚本（**未动 dependencies/devDependencies**）、根 `vitest.config.ts`（resolve alias + coverage include/排除）、`pnpm-lock.yaml`（随 `@modelcontextprotocol/sdk` 安装更新）；新增 `openspec/changes/ao-cli-dual-mcp/{spec,result}.md`。未修改 `packages/ao-core/**`、`contracts/**`、`docs/**`、`tests/consumer/**`、`AGENTS.md`、`.gitignore`、任何 `tsconfig.base.json`。未私改任何三方 SDK。

## 交付文件与验收映射

### `packages/ao-mcp/`（`@ao/mcp`，双层 MCP Server）

| 文件 | 用途 / 验收 |
|---|---|
| `src/schemas/upstream.ts` | 上游 7 工具 JSON Schema 单一真源（逐字对齐 §2.4），深冻结（AO-P2-01） |
| `src/schemas/runtime.ts` | 运行态 8 工具 JSON Schema 单一真源（逐字对齐 §2.5），深冻结（AO-P2-01） |
| `src/server.ts` | 共享低层 `Server` 装配（`createMcpServer` + 统一 `ToolInvocationResult` 契约，R1/R2） |
| `src/upstream/provider.ts` | `UpstreamReadonlyProvider` 只读抽象 + 7 输出/查询类型 + `DdaContractSummary` |
| `src/upstream/contract.ts` | DDA 契约加载（`DDA_CONTRACT_PATH` 注入）+ 本地 10 条校验 + `SYNTHETIC_DDA_CONTRACT`（18 公开资产/10 非公开） |
| `src/upstream/security.ts` | 只读安全守卫：`ods_*`/`meta_*` 拒绝、写意图拒绝、`UpstreamReadonlyError`（AO-P2-02） |
| `src/upstream/data/**` | 纯合成数据字面量（MOCK-01~07 对齐，覆盖率排除） |
| `src/upstream/synthetic.ts` | 默认合成只读 Provider 实现（7 工具） |
| `src/upstream/tools.ts` | 上游 7 工具 handler（绑定 Provider） |
| `src/upstream/server.ts` | `createUpstreamReadonlyServer` / `createUpstreamReadonlyProviderFromEnv` |
| `src/runtime/synthetic-data.ts` | 运行态输入束纯字面量（MOCK 对齐，覆盖率排除） |
| `src/runtime/bundles.ts` | `RuntimeBundleSource` + `createSyntheticRuntimeBundleSource`（D2 输入束） |
| `src/runtime/deps.ts` | traceability 构造、共享 `AO_RUNTIME_DB_PATH` store、确定性 id 生成器、M7 Fail-Closed 外部模型桩（AO-P2-03、D3） |
| `src/runtime/hydrate.ts` | 8 个 hydration：瘦入参 + 输入束 → 内核富输入；未知 id → `RUNTIME_ENTITY_NOT_FOUND`（D2） |
| `src/runtime/tools.ts` | 运行态 8 工具 handler（hydrate → 调 `@ao/core` → 信封/模块错误映射，§16.2） |
| `src/runtime/server.ts` | `createAoRuntimeServer`（惰性单一共享 store，`{server, close}`） |
| `src/bin/upstream-readonly-mcp.ts`、`src/bin/ao-runtime-mcp.ts` | 两个 stdio 入口（shebang，无导出） |
| `src/index.ts` | 公开面（上游 + 运行态导出，无 Node 类型泄漏） |
| `scripts/smoke.mjs` | 真实 stdio 子进程冒烟（两 Server initialize/tools-list/tools-call） |

### `packages/ao-cli/`（`@ao/cli`，`ao` 命令行）

| 文件 | 用途 / 验收 |
|---|---|
| `src/commands.ts` | 15 命令表单一真源（命令→工具→旗标映射，建表即断言旗标与 inputSchema 一一对应） |
| `src/cli.ts` | `runCli(argv, io)`：`node:util.parseArgs`（零新依赖）、旗标转换、`--json`/运营白话两路、退出码、共享库惰性打开并关闭 |
| `src/bin/ao.ts` | `ao` 可执行入口（shebang，无导出） |
| `src/index.ts` | 公开面（`runCli`、命令表、类型） |
| `scripts/smoke.mjs` | 真实子进程 CLI 冒烟（上游/运行态/Fail-Closed/参数错误 四路） |

### 验收映射

| Issue #9 验收标准 | 承接证据 | 状态 |
|---|---|---|
| 15 工具 JSON Schema 契约测试 + CLI `--json` 等价性回归 100% PASS | 上游 7 + 运行态 8 Schema 经 MCP `tools/list` 逐字深比较；15/15 工具 CLI≡MCP 字节等价（`stdout === content[0].text`）成功+错误路径 | **PASS** |
| 只读安全：拒绝 `ods_*`/`meta_*` 与任何写上游请求 | `security.ts` 守卫 + 反向测试（表名前缀/大小写、写意图/SQL 关键字、`non_public_tables` 不外泄、契约 10 条拒绝路径） | **PASS** |
| 环境变量注入（`DDA_CONTRACT_PATH`/`AO_RUNTIME_DB_PATH`）PASS，源码无硬编码本机路径 | 注入临时契约/库路径测试；缺库路径 Fail-Closed `AO_RUNTIME_DB_PATH_MISSING`；静态扫描无 `/Users/` 等字面量 | **PASS** |
| AO 三项固定检查 PASS | 见下「收口门禁」 | **PASS** |

## 真实 RED 证据（逐段）

各段先写测试取真实行为 RED（非导入/类型/环境错误），日志在 `.local/issue-9/red/`，退出码在同名 `.exit.log`（以 `> log; echo $?` 取得，不取管道状态）。

| 段 | RED 失败/通过 | RED 主因 | 日志 |
|---|---:|---|---|
| A1 | 42 / 11（53） | 契约校验/安全守卫骨架抛 `尚未实现` | `segmentA1.red.log` |
| A2 | 46 / 53（99） | 合成 Provider 骨架抛 `合成上游只读 Provider 尚未实现` | `segmentA2.red.log` |
| A3 | 35 / 100（135） | `createMcpServer` 等骨架抛 `尚未实现` | `segmentA3.red.log` |
| A3-fix | 15 / 123 | 错误路径仍带 `structuredContent`，R1 回归命中 `-32602` | `segmentA3-fix.red.log` |
| B1 | 71 / 139（210） | 输入束/deps/hydrate 骨架抛 `尚未实现` | `segmentB1.red.log` |
| B2 | 52 / 221（273） | 运行态 Server 装配骨架抛 `尚未实现` | `segmentB2.red.log` |
| C | 39 / 285 | `runCli` 桩返回 1、命令表为空 | `segmentC.red.log` |

RED 后仅修正测试机制/构造错误（如 SDK 客户端键序归一、MOCK-06 未钉字段的断言方向、测试辅助默认参数语义），**未删除、跳过或削弱任何验收断言**；各段披露见对应实现者回报，关键项已并入下方「偏差与披露」。

## GREEN 与收口门禁（最终候选上亲自执行）

环境（实测）：Node v25.9.0、pnpm 12.6.0、Python 3.14.4、TypeScript 7.0.2、`@modelcontextprotocol/sdk` 1.32.2。

| # | 命令 | 退出码 | 输出摘要 | 日志（`.local/issue-9/logs/`） |
|---|---|---:|---|---|
| 1 | `pnpm typecheck`（根 + 3 包） | 0 | 四项目严格类型检查无诊断 | `final-check.log` |
| 2 | `pnpm build`（3 包，依赖序） | 0 | `dist/` 含 `schemas/upstream/runtime/server/bin`，无 `fixtures` | `final-check.log` |
| 3 | `pnpm test`（全量） | 0 | **56 files / 1777 tests passed**（含 S-1/S-2 修单 +3） | `final-check.log` |
| 4 | `pnpm test:coverage` | 0 | **All files 98.56 stmts / 95.24 branch / 100 funcs / 99.2 lines**（门槛 90） | `final-check.log` |
| 5 | `pnpm smoke`（core + mcp + cli） | 0 | ao-core dist ESM；`upstream-readonly-mcp` stdio 7 工具、`ao-runtime-mcp` stdio 8 工具 initialize/tools-list/tools-call 通过；CLI 四路退出码 + `--json` 通过 | `final-check.log` |
| 6 | `pnpm check`（1→2→4→5 串行） | 0 | 组合门禁通过，56 files / 1777 tests | `final-check.log` |
| 7 | `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-9/synthetic-dda-contract-v1.json` | 0 | PASS；`contract_id domain-data-contract`、`version 1.0.1`、`consumption 1.0.0`、`available_assets 18`、`rejection_cases 5`（合成契约样本，D5） | `final-dda-contract.log` |
| 8 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；`findings: []`、`local_data_files: []` | `final-boundary.log` |
| 9 | `PYTHONPYCACHEPREFIX="$PWD/.local/issue-9/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出 | `final-compileall.log` |
| 10 | 公开 `dist/**/*.d.ts` 的 `node:`/`NodeJS.`/`Buffer` 扫描（Grep 工具） | 0 命中 | PASS；`dist/bin/*.d.ts` = shebang + `export {}` | `segment{A3,B1,B2,C}-dts-scan.log` |
| 11 | 数据文件扫描（`*.db/*.sqlite/*.duckdb/*.wal/*.shm/*.csv/*.sql`，排除 node_modules/.git/.local） | 0 | PASS；输出为空 | boundary 日志 |

补充核对：主入口不导出夹具/合成数据；测试数据库只写 `os.tmpdir()` 并在每例后清理；`.local/issue-9/` 无数据库或原始数据文件；新增依赖仅 `@modelcontextprotocol/sdk`（落 `packages/ao-mcp/package.json`，根 deps/devDeps 未动）；未启动常驻进程；未执行任何 Git 写命令。

## 覆盖率（数字读自 `closure-check.log`）

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 98.56% | 95.24% | 100% | 99.20% |
| `packages/ao-mcp/src`（逻辑模块） | ~100% | ~95–100% | 100% | ~100% |
| `packages/ao-cli/src`（逻辑模块） | 96.99% | 83.33%* | 100% | 96.69% |

\* `cli.ts` 分支 81.7%：4 处不可达防御分支（json-file 非字符串守卫、findTool 内部缺工具、非 `Error` 抛出、无结构化错误 fallback）语料面无法触发；全局聚合分支 95.24% 超过 90 门槛。纯合成数据模块（`upstream/data/**`、`runtime/synthetic-data.ts`）按 D4 排除出覆盖率统计。

## 偏差与披露

1. **脚手架 `baseUrl` 缺陷（主会话自查自纠）**：初版两包 `tsconfig.json` 用 `baseUrl + paths`，TypeScript 7.0.2 已移除 `baseUrl`（TS5102）。A1 实现者如实报告未越权修改；主会话随即删除两处 `baseUrl`（`paths` 在 TS7 下无需 `baseUrl`），`pnpm typecheck` 复跑退出 0。
2. **§16 实施期补充裁定（R1–R3，已追加进规格，不改写 §1–§15 已确认部分）**：
   - **R1**：`@modelcontextprotocol/sdk@1.32.2` 的 `Client.callTool`（`client/index.js:487-499`）在工具声明 `outputSchema` 时会再校验 `structuredContent`，源码注释称「not when there's an error」但代码只判 `if (result.structuredContent)`、未判 `isError`；故 `isError:true` 且 `structuredContent` 不合成功 Schema 时，先 `tools/list` 的标准客户端抛 `-32602`。**裁定：错误结果一律省略 `structuredContent`**，错误载荷只置 `content[0].text`。已加 R1 关键回归（先 list 再错误 call 收到干净 isError）。属第三方 SDK 缺陷规避，**SDK 升级须复评**。
   - **R2**：§2.2 要求运行态返回信封、§2.5 的 `outputSchema` 描述成功 `data`。裁定运行态工具声明 `outputSchema` = §2.5 逐字（成功 `data` 形状），成功 `structuredContent` = `envelope.data`、`content[0].text` = 完整信封（= CLI `--json`）；失败省略 `structuredContent`、`content[0].text` = 完整失败信封。
   - **R3**：CLI≡MCP 等价 = CLI `--json` stdout 字节级等于 MCP `content[0].text`（二者同为 `JSON.stringify(handler.output)`），成功与失败两路均成立。
3. **§2.5 工具 8 `ao_audit_channel_transfer_and_eval` 的 outputSchema 省略（B2，需 PM 知悉）**：§2.5 该工具 `outputSchema` 只描述 `audit` 动作输出（`buyer_uv/transfer_suggestions/deviation_eval`），而工具含 4 动作（audit/adopt/reject/export_deviation），`adopt/reject`（`M7DecisionOutput`）与 `export_deviation`（`M7DeviationExportOutput`）输出不含这些键。若声明该 `outputSchema`，SDK 客户端会对这些成功结果抛 `-32602`。**处置**：该工具 MCP 声明只含 `inputSchema`（单一真源 `RUNTIME_TOOL_SCHEMAS` 仍逐字保留 §2.5 outputSchema），并单独钉住 `audit` 动作输出符合 §2.5 Schema（零违规）。**这是 §2.5 单动作 Schema 与四动作工具的真实空档，提请 PM 裁定**（改 §2.5 为 oneOf/分动作 Schema，或维持现状）。
4. **`ao_eval_map_and_push` 的 `discount_floor_applied` 潜在不一致（B2，需 PM 知悉）**：§2.5 声明 `number`，内核类型为 `number | null`（`cost_multiplier` 存在时为 `null`，需 `proposed_discount=1.0`）。当前合成束 `cost_multiplier` 均为 `null`→floor 0.7，故今日符合；接真实数据后可能为 `null` 致客户端校验失败。Schema 与内核均未改，仅记录。
5. **运行态 hydration 裁定（D2）**：瘦 Schema 与富内核输入的矛盾以「合成 Provider 输入束 + 未知 id Fail-Closed `RUNTIME_ENTITY_NOT_FOUND`」化解；hydration 复现全部 8 个 MOCK 黄金结论（M1 门禁态、M3 象限、M4 踢补、M6 聚类门禁、M7A 分档、M7B UV 门禁与调拨建议）。真实/任意 id hydration 属 Phase 4。
6. **`compare_entity_ids` 非空 → `RUNTIME_INPUT_INVALID`（B1）**：内核 M1 无对比安检入参，静默丢弃等于伪造「无对比」结论，故显式拒绝。
7. **CLI≡MCP 等价测试的传输选择（C）**：等价测试 MCP 侧用真实低层 `Server` + 内存回环 transport 发原始 JSON-RPC（initialize/tools-list/tools-call），比较线上原始 `content[0].text`（比客户端归一化文本更严格）；因 `@modelcontextprotocol/sdk` 只链接在 `packages/ao-mcp`，未给 `ao-cli` 加该 devDependency（遵守依赖门禁）。官方 `Client` 往返与 R1 `-32602` 回归由 `packages/ao-mcp` 的 server 测试覆盖。
8. **M7 外部模型（D3/NG-4）**：默认 Fail-Closed 桩，被调用即 `M7_EXTERNAL_MODEL_UNAVAILABLE`、零推荐零台账；成功路径由测试注入脚本化适配器验证（MOCK-07①）。真实模型属 #16。
9. **失败信封未augment**：运行态失败信封原样透出（键集 `ok/data/error/traceability`），M6 失败 data 无 `anomaly_tag`/评价词，M7B 失败 data 无 `match_score/transfer/mae`（遵守 #8 下游注意 O-11）。模块错误（18 码）映射为工具错误并解释，不混入 7 类 Fail-Closed。

## 未验证项与后续事项（NOT_RUN / NOT_PROVED）

- **真实 DDA 契约与真实上游业务数据端到端**：NOT_RUN（D5/NG-2，用合成契约样本与合成数据；真实契约核验须用户当次授权另跑）。结构兼容 ≠ 真实数据可用。
- **真实外部新品预测模型**：NOT_RUN（#16）。
- **真实多进程并发（#8 R38）**：NOT_RUN；双入口（CLI + MCP）已落地，跨进程互斥仍由 `@ao/core` Runtime Store 的 `BEGIN IMMEDIATE` 保证，端到端并发证据待后续。
- **UI / 双模前端 / Demo**：N/A（本变更只有 CLI 与 MCP，无前端）。
- **独立复核**：第 1 轮全量档已完成，**代码级 PASS（作者侧预检）**，0 阻断、19/19 变异 KILLED、S-1/S-2 已闭环（见上「独立复核与修单闭环」与 `review.md`）。**仍待 PM-Agent 组织的最终复核 / 回执核验**——作者侧预检不替代之。
- **产品验收**：NOT_RUN（由用户作出）。

## 下游注意事项（交 #10–#16）

- **公开入口**：`@ao/mcp` 导出 `createUpstreamReadonlyServer`/`createAoRuntimeServer`（均 `{server, close}` 或 Server）、`createUpstreamTools`/`createRuntimeTools`、15 个 Schema 单一真源（`UPSTREAM_TOOL_SCHEMAS`/`RUNTIME_TOOL_SCHEMAS`）、`createSyntheticUpstreamProvider`/`createSyntheticRuntimeBundleSource`、契约校验/`SYNTHETIC_DDA_CONTRACT`、只读安全守卫、`UpstreamReadonlyError`/`RuntimeToolError`。`@ao/cli` 导出 `runCli`/`CLI_COMMANDS`。
- **Provider 可插拔**：真实 DDA/DKA/DOA 只读 MCP 上线后替换 `UpstreamReadonlyProvider` 与 `RuntimeBundleSource` 实现即可，工具/CLI/Schema 零改动（对齐 §2.3 上游演进设计）。
- **R1 SDK 缺陷**：任何经授权的 `@modelcontextprotocol/sdk` 升级后须复评错误路径是否可恢复携带 `structuredContent`。
- **§2.5 工具 8 与 `discount_floor_applied` 两处 Schema↔内核空档**（偏差 3、4）须在 #16 接真实数据/模型前由 PM 裁定。
- **运行态仅对合成黄金 id 可跑通**；真实/任意 id hydration 属 Phase 4 / Provider 替换。
- **共享运行态库**：8 工具与 CLI 共享同一 `AO_RUNTIME_DB_PATH`；缺该变量时 store-backed 工具 Fail-Closed，绝不默认路径。

## 独立复核与修单闭环

第 1 轮全量档独立复核（「SDD·TDD 独立复核者」，作者侧预检口径）结论 **代码级 PASS**：0 个 F-* 阻断、4 个 S-*、变异测试 **19/19 KILLED**、三冻结基准（本变更 spec / v2 §2.3–§2.6 / Issue 4 条验收）逐项矩阵无「不符」、独立提取 PRD §2.4/§2.5 的 15 个 JSON 块与 dist Schema 深比较 **30/30 逐字一致**、门禁独立重跑全 0（56 files / 1774→1777 tests，覆盖率 98.56/95.24/100/99.2）、候选清单复核前后零漂移、`packages/ao-core` 与基线字节一致。详见 `review.md`。

四个 S-* 处置：

- **S-1（应修，已闭环）**：无硬编码本机路径的永久静态扫描原仅覆盖 `ao-mcp/src`，spec §8 要求含 `ao-cli/src`。已把扫描参数化为两条用例覆盖两包（并补 `/private/` marker、加「至少扫描到 1 个生产源文件」防空扫断言）；两包实测 0 命中。**纯测试增强，无生产代码改动。**
- **S-2（应修，已闭环）**：CLI≡MCP 错误路径字节等价原覆盖 7 工具，spec §9.2 逐工具口径要求 15 工具两路。已补齐其余 8 工具（6 上游 + M2 + M4）的错误路径等价用例，并加「15 工具均具成功+错误两路」的完整性回归防回退。**纯测试增强，无生产代码改动。** 修单后全量 56 files / **1777 tests**（+3），`pnpm check` 与 AO 三项固定检查复跑全 0（`final-*.log`）。
- **S-3（建议，已披露）**：覆盖率排除 `bin/**`（两个 stdio 薄壳入口，仅装配 + connect，行为由真实 stdio 子进程 smoke 覆盖）略超 D4「只排数据」措辞。在此明示：`bin/**` 为无逻辑薄壳，排除合理；如 PM 要求纳入，可改为只排 `bin` 内纯装配行或补薄壳单测。
- **S-4（建议，记为已知限制）**：D1 选定的低层 `Server` 不在服务端强制 `inputSchema` 的 `additionalProperties:false`（SDK 低层 `CallTool` 不校验 args），与 CLI `parseArgs` 严格拒绝未知旗标存在行为不对称——MCP 调用方传入多余键会被 handler 忽略而非拒绝。无门禁绕过、无编造，属已确认 D1 的后果。去向：如需 MCP 侧也严格拒多余键，可在 handler 增轻量 args 校验（后续 Issue 评估），或随 SDK 升级复评。

S-1/S-2 修单严格落在复核者本轮发现范围内、且为纯测试增强（生产代码相对第 1 轮复核候选逐字节未变），按《工程规范》§2 复核分档属轻量档闭环；是否另做一轮独立确认由 PM-Agent 裁量。

## 状态（四项分别报告，针对最终候选）

| 项目 | 状态 | 证据 |
|---|---|---|
| 工程检查 | **PASS** | 收口门禁 1–11 全部退出 0（执行方自测 + 复核者独立重跑一致） |
| 独立复核 | **代码级 PASS（作者侧预检，第 1 轮全量档）** | `review.md`：0 个 F-* 阻断、4 个 S-*（S-1/S-2 已闭环、S-3/S-4 见下）、变异测试 19/19 KILLED、三冻结基准逐项矩阵无「不符」、30/30 Schema 逐字、门禁独立重跑全 0、候选清单 59/59 零漂移。**不替代 PM-Agent 最终复核与回执核验** |
| Git 交付 | **NOT_RUN** | 本会话无 Git 权限；零提交、未推送、未开 PR、未合并、未关单 |
| 产品验收 | **NOT_RUN** | 由用户作出 |

## 留给 PM-Agent 的事项

1. **§2.5 工具 8 outputSchema 空档**（偏差 3）：裁定改 §2.5 为分动作/oneOf Schema，或维持「只声明 inputSchema + audit 动作钉 Schema」现状。
2. **`discount_floor_applied` number vs number|null**（偏差 4）：#16 接真实数据前裁定改 §2.5 或放宽/收紧内核。
3. **R1 SDK 缺陷规避**（偏差 2）：记录为已知限制，SDK 升级须授权并复评。
4. **候选位置与收口顺序**：候选在 `.qoder/worktrees/issue-9-cli-dual-mcp`，分支 `worktree-issue-9-cli-dual-mcp`，基线 `f45df6a`，**零提交**；提交时只暂存 `packages/ao-mcp/`、`packages/ao-cli/`、`openspec/changes/ao-cli-dual-mcp/`、根 `package.json`/`vitest.config.ts`/`pnpm-lock.yaml`，**不要带入 `.qoder/`、`.local/`、`node_modules/`、`dist/`**。收口按《工程规范》§4.1 第 4 条、§8.1–§8.2：回执核验 → 提交 → 推送 → 开 PR（`Refs #9`，勿用 `Closes #9`）→ 合入 `main` 推送远端 → 三端同步拉齐 → 清理临时工作树与已合入分支 → 关闭 Issue #9 并解锁下游。
5. **本地证据**：`.local/issue-9/` 含 RED/GREEN/门禁日志与合成契约样本，随工作树清理一并删除；建议保留到关单。

## 工程 Agent 交回回执（2026-12-11）

本会话在 Issue #9 中是**工程 Agent（执行方）**，交付到回执为止。用户已于 2026-12-10 经选项问答确认 D1–D5（spec.md §15）。

- **交付内容**：`packages/ao-mcp/`（`upstream-readonly-mcp` 7 工具 + `ao-runtime-mcp` 8 工具，stdio，低层 Server + 纯 JSON Schema，可插拔只读 Provider + 合成输入束 hydration）、`packages/ao-cli/`（`ao` 15 命令 + `--json`，复用同一 handler 保证 CLI≡MCP 字节等价）、两包 smoke 脚本、`openspec/changes/ao-cli-dual-mcp/{spec,result}.md`、根 `package.json` scripts 与 `vitest.config.ts` 最小必要改动。
- **验收**：Issue #9 四条验收标准与 Phase 2 Exit Criteria 全部 **PASS**（AO-P2-01～04）；15 工具 Schema 逐字契约 + 15/15 CLI≡MCP 等价 + 只读安全 + env 注入 + AO 三项固定检查均通过。
- **收口门禁**：`pnpm check` 退出 0（56 files / **1777 tests**，覆盖率 98.56/95.24/100/99.2），smoke 三包通过（含两 Server 真实 stdio 子进程），AO 三项固定检查退出 0，公开 d.ts 无 Node 类型泄漏，无数据文件、无硬编码本机路径、无真实业务数据。
- **独立复核**：第 1 轮全量档 **代码级 PASS（作者侧预检）**——0 个 F-* 阻断、19/19 变异 KILLED、三基准矩阵无「不符」、30/30 Schema 逐字；S-1/S-2 应修项已以纯测试增强闭环、S-3/S-4 已披露（见 `review.md` 与上「独立复核与修单闭环」）。**不替代 PM-Agent 组织的最终复核与回执核验。**
- **Git 交付 / 产品验收**：NOT_RUN（无 Git 权限；产品验收由用户作出）。
- **需 PM 裁定**：上方「留给 PM-Agent 的事项」1–3（两处 Schema↔内核空档 + R1 SDK 缺陷规避）。
