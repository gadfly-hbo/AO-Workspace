# AO Phase 2 · `ao` CLI 与双层 MCP Server 变更规格

- 变更 ID：`ao-cli-dual-mcp`
- 关联 Issue：[#9](https://github.com/gadfly-hbo/AO-Workspace/issues/9)（`Refs #9`，勿用 `Closes #9`）
- 基线：`f45df6a`（#6 / #7 / #8 已合入 `main` 并关闭）
- 工作分支：`worktree-issue-9-cli-dual-mcp`；工作树 `.qoder/worktrees/issue-9-cli-dual-mcp`
- 执行角色：工程 Agent（执行方）。交付到回执为止；核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。
- 上游规格依据：`docs/prd/ao-workbench-v2-agent-spec.md` §2.2–§2.6、§6 Phase 2；`docs/collaboration/dda-collaboration.md` v2.0 §2–§3；`docs/engineering-workflow.md` v4.4。
- 内核依据：`@ao/core`（`packages/ao-core`，M1–M7 + Runtime Store + 信封 + Fail-Closed + 溯源），及 `openspec/changes/ao-core-m6-m7-kernel/result.md`「下游注意事项（汇总）」。

## 1. 目标与可观察结果

交付 AO 的命令行壳与双层 MCP Server（`stdio` 默认），使外部通用 Agent 或 CLI 可直接调用全部 15 个工具；上游通过**抽象只读 Provider** 对接 DDA v1 契约与 `MOCK-01`~`MOCK-07` 合成数据，**无需等待三仓真实底表**。

完成后可观察：

1. `packages/ao-mcp/` 暴露两个 stdio MCP Server：
   - `upstream-readonly-mcp`：7 个 `dda_*` / `dka_*` / `doa_*` 只读工具；
   - `ao-runtime-mcp`：8 个 `ao_*` 工具，直接调用 `@ao/core`，共享 `AO_RUNTIME_DB_PATH` 运行态存储。
2. `packages/ao-cli/` 提供 `ao` 命令，覆盖 15 个工具的对等子命令，支持 `--json` 机器可读输出。
3. 15 个工具的 JSON Schema 与规格 §2.4 / §2.5 逐字一致（单一真源），CLI `--json` 输出与对应 MCP 工具返回**字节级等价**。
4. 只读安全：`upstream-readonly-mcp` 拒绝暴露 / 访问 `ods_*`、`meta_*` 表，拒绝任何对上游三仓的写请求。
5. 环境变量注入：`DDA_CONTRACT_PATH`（上游契约 JSON 路径）与 `AO_RUNTIME_DB_PATH`（运行态库路径）生效；源码无硬编码本机绝对路径。
6. AO 三项固定检查 PASS。

验收标识：`AO-P2-01`（15 工具 Schema 契约 + CLI 等价）、`AO-P2-02`（只读安全）、`AO-P2-03`（环境变量注入、无硬编码路径）、`AO-P2-04`（AO 三项固定检查）。

## 2. 范围与不做事项

**做：**
- 新增 `packages/ao-mcp/`、`packages/ao-cli/` 两包及其测试。
- 共享只读 Provider 抽象 + 默认合成 Provider（TS 模块，无数据文件）。
- 15 个工具的 JSON Schema 单一真源、MCP stdio Server、CLI 解析与分发。
- 运行态 8 工具的「合成输入束」hydration、deps 注入、信封与模块错误映射。
- 根 workspace 配置的最小必要改动（typecheck / build 脚本纳入新包；新包各自 tsconfig）。

**不做（NG）：**
- NG-1：不私改 / fork `@modelcontextprotocol/sdk` 或任何三方 SDK 源码（四原则 §3）。
- NG-2：不直接连接真实 DDA DuckDB / 上游三仓真实底表；不读取 MacBook 上的真实 `domain-data-contract-v1.json`（取回须用户当次显式授权）。真实 Provider 替换属后置协同 Issue。
- NG-3：不在 AO 重建上游底表、清洗、公共语义或本体；不保存原始导出 / `.duckdb` / `.csv` / 清洗产物。
- NG-4：不实现外部新品预测真实模型（属 #16）；M7 路径 A 的外部模型以**可注入适配器 + 默认 Fail-Closed 桩**承接，绝不产出假预测值。
- NG-5：不实现 Phase 3 的 6 个 Pi Skill、`AoPiHost`、SSE，也不实现 Phase 4 前端与真实快照联调。
- NG-6：不修改 `@ao/core` 既有内核行为、夹具、信封、Fail-Closed、溯源、Runtime Store 与 `packages/ao-core/src/index.ts` 既有导出（如需新增导出，仅追加且单独说明）。
- NG-7：不改写已确认的 v2 规格书与 `docs/engineering-workflow.md`。
- NG-8：不在根 `package.json` 增加任何 `dependencies` / `devDependencies`（受 `repo-conventions.test.ts` 精确门禁约束）；所有新依赖落在新包自己的 `package.json`。

## 3. 架构：单一真源 + 共享 Provider

```
packages/ao-mcp/src/
  schemas/upstream.ts        # 7 个 dda/dka/doa 工具的 JSON Schema（逐字对齐 §2.4）——单一真源
  schemas/runtime.ts         # 8 个 ao_* 工具的 JSON Schema（逐字对齐 §2.5）——单一真源
  upstream/provider.ts       # UpstreamReadonlyProvider 接口 + 上游输出类型
  upstream/contract.ts       # DDA 契约加载与本地校验（DDA_CONTRACT_PATH）
  upstream/security.ts       # ods_*/meta_* 与写请求拒绝守卫（Fail-Closed）
  upstream/synthetic.ts      # 默认合成 Provider：MOCK 对齐数据集 + 输入束
  upstream/tools.ts          # 7 工具 handler（调用 Provider，产出上游输出对象）
  upstream/server.ts         # createUpstreamReadonlyServer()：低层 Server + 7 工具
  runtime/hydrate.ts         # 瘦入参 → @ao/core 富输入（查 Provider 输入束；未知 id Fail-Closed）
  runtime/deps.ts            # traceability / 共享 RuntimeStore(AO_RUNTIME_DB_PATH) / now / id 生成器 / M7 外部模型适配
  runtime/tools.ts           # 8 工具 handler（hydrate → 调内核 → 映射信封 / 模块错误）
  runtime/server.ts          # createAoRuntimeServer()：低层 Server + 8 工具
  server.ts                  # 共享：低层 Server 装配（ListTools/CallTool 单 handler + switch）
  bin/upstream-readonly-mcp.ts  # stdio 入口
  bin/ao-runtime-mcp.ts         # stdio 入口
  index.ts                   # 公开面：两个 createServer、15 个 Schema、Provider 接口与默认合成 Provider、安全守卫

packages/ao-cli/src/
  cli.ts                     # node:util parseArgs 解析；15 子命令分发；--json；退出码
  commands/*.ts              # 每个子命令复用 ao-mcp 的同一 handler（单一真源，保证 CLI≡MCP）
  bin/ao.mjs                 # `ao` 可执行入口（#!/usr/bin/env node，加载 dist）
  index.ts
```

**单一真源原则**：CLI 子命令与 MCP 工具调用**同一个 handler 函数**，handler 返回同一个结果对象（运行态工具为 `AoEnvelope`，上游工具为上游输出对象）。MCP 层把结果包成 `CallToolResult`（`structuredContent` = 结果对象，`content[0].text` = `JSON.stringify(结果)`，`isError` = 运行态 `!ok` 或上游错误）；CLI `--json` 直接打印 `JSON.stringify(结果)`。因此「CLI ≡ MCP」由构造保证，并由等价性回归测试钉住。

## 4. 依赖与 MCP SDK 决策

- 运行依赖：`@modelcontextprotocol/sdk`（精确版本，落 `packages/ao-mcp/package.json` 的 `dependencies`）。`@ao/core` 以 `workspace:*` 引入。`packages/ao-cli` 依赖 `@ao/mcp` + `@ao/core`（`workspace:*`），CLI 解析用**内置 `node:util.parseArgs`，不引入 commander/yargs**。
- **采用低层 `Server`（`@modelcontextprotocol/sdk/server/index.js`）+ `StdioServerTransport` + 纯 JSON Schema 注册**，不编写 zod。理由：验收要求 15 工具 Schema 与 §2.4/§2.5 逐字一致，低层 Server 让我们把规格 Schema 作为唯一真源直接服务；高层 `McpServer.registerTool` 强制 zod，会造成「zod + JSON Schema」双份且易漂移。
- **已知权衡（需用户知悉）**：低层 `Server` 在 SDK `.d.ts` 中标注 `@deprecated`（推荐 `McpServer`），但功能完整，且是**唯一免 zod、可服务纯 JSON Schema** 的官方路径。SDK 会带入约 95 个传递依赖（含 `zod@4`、`ajv`、`express`、`hono`、`jose`、`cors` 等）；经核验 **stdio 路径在运行期不加载 express/hono/jose/cors，无任何网络出网或遥测**（`server/stdio.js` 仅依赖 `node:process` 与 JSON-RPC 序列化）。这些 HTTP/auth 依赖对 stdio 形态为休眠状态。
- 测试用 `InMemoryTransport.createLinkedPair()` + 官方 `Client`（`@modelcontextprotocol/sdk/client/index.js`）做**无子进程**的 client↔server 往返（listTools / callTool）。另保留至少一条**真实 stdio 子进程**冒烟（spawn `bin` 入口，走 stdin/stdout JSON-RPC）证明 stdio 形态可用。
- 出网/遥测核对（§7）：MCP SDK 为本地 JSON-RPC 库，stdio 无出网；引入前已核验，运行期不需上传任何业务数据。

## 5. `upstream-readonly-mcp`（7 工具）

### 5.1 Schema 单一真源
`schemas/upstream.ts` 导出 7 个工具的 `inputSchema` / `outputSchema`，逐字对齐规格 §2.4 的 1–7（`dda_list_assets`、`dda_get_audience_portrait`、`dda_get_product_fabe_and_ops`、`dda_get_store_stock_snapshot`、`dka_lookup_benefit_vocab`、`doa_get_channel_fabe_order`、`doa_validate_shacl`）。契约测试逐工具断言 Schema 与规格钉值一致（含 `additionalProperties:false`、`required`、`enum`、`const`）。

### 5.2 Provider 抽象
```ts
interface UpstreamReadonlyProvider {
  readonly contract: DdaContractSummary;            // contract_id/version/read_only/assets/incremental_gaps
  listAssets(q: ListAssetsQuery): DdaListAssetsOutput;
  getAudiencePortrait(q): AudiencePortraitOutput;
  getProductFabeAndOps(q): ProductFabeAndOpsOutput;
  getStoreStockSnapshot(q): StoreStockOutput;
  lookupBenefitVocab(q): BenefitVocabOutput;
  getChannelFabeOrder(q): ChannelFabeOrderOutput;
  validateShacl(q): ShaclValidationOutput;
  // 运行态 hydration 用的「输入束」查询（见 §6.2）：
  getRuntimeBundle(module, ids): RuntimeInputBundle | null;   // null = 合成集中不存在
}
```
Provider 是**可插拔**的：默认合成 Provider（本变更交付）；真实 DDA/DKA/DOA 只读 MCP 上线后替换实现，上层工具与 CLI 零改动（对齐 §2.3「上游演进设计」）。

### 5.3 默认合成 Provider
- 数据全部为 **TS 模块内的合成字面量**（`synthetic.ts` 及其拆分的 `synthetic/*.ts`），**不落任何 `.json`/`.csv`/`.db` 数据文件**（受 `repo-conventions.test.ts` 工作树数据文件扫描与 `.gitignore` 约束）。
- 数据集与 `MOCK-01`~`MOCK-07` 语义对齐：店铺 / 渠道账号 / 商品画像、商品 FABE 与经营快照、门店库存与齐码、DKA 利益词表、DOA 5 渠道槽位序、SHACL 形状。合成数据明确标注 `synthetic`，不含任何真实业务数据。
- **DDA 契约**：`dda_list_assets` 读取 `DDA_CONTRACT_PATH` 指向的契约 JSON 并做本地校验（`contract.ts`）。本变更**附带一个合成契约样本**（TS 内对象；测试期写入临时目录或直接以对象注入）用于默认与测试，`contract_id="domain-data-contract"`、`version` 与消费方 `supported_major=1` 兼容、`access.read_only=true`、公共资产不含 `ods_*`/`meta_*`、含 `non_public_tables` 清单。**不取回 MacBook 真实契约**（NG-2）。
- 本地契约校验失败（ID 不符 / 主版本不符 / 非 active / 非只读 / 资产重复 / 缺必需资产 / 公共资产含 ODS 或元数据表 / 公共资产与 non_public 交集）→ Fail-Closed 拒绝，绝不降级返回。

### 5.4 只读安全（AO-P2-02）
`security.ts` 提供统一守卫，被 7 个工具与 Provider 共用：
- **表名拒绝**：任何请求 / 返回涉及 `ods_*`、`meta_*`（前缀匹配，大小写与规范化后判定）→ 拒绝，返回明确错误，绝不返回其数据。`dda_list_assets` 的 `assets` 只含公开资产，`non_public_tables` 永不外泄。
- **写请求拒绝**：Provider 接口**只暴露只读方法**；任何写语义（insert/update/delete/DDL/审批回写上游）在接口层不存在，并在守卫层对显式写意图（如传入 `write`/`mutate` 标志、SQL 写关键字）Fail-Closed 拒绝。
- 反向测试：构造试图读取 `ods_*`/`meta_*`、试图写入上游的请求，断言被拒且零上游数据外泄、零副作用。

## 6. `ao-runtime-mcp`（8 工具）

### 6.1 Schema 单一真源
`schemas/runtime.ts` 导出 8 个 `ao_*` 工具的 `inputSchema` / `outputSchema`，逐字对齐规格 §2.5 的 1–8。契约测试逐工具钉住。

### 6.2 Hydration：瘦入参 → 富内核输入（关键裁定）
**矛盾**：§2.5 工具入参为瘦字段（仅 id 等，`additionalProperties:false`），而 `@ao/core` 内核入参为富对象（如 M3 需 `product:M2ProductCard` + `audience` + `motivation.f_match{L1,L2,L3,P2}`；M7 需画像向量 / 候选实体 / 外部模型）。这些富字段（尤其 `f_match` 等匹配派生量）**无任何已定义组件可从 id 推导**，擅自即时计算即属编造。

**裁定（推荐，待用户确认）**：默认合成 Provider 额外提供**完整、MOCK 对齐的「内核输入束」**（`getRuntimeBundle`），按瘦入参的 id 键控。运行态工具流程：
1. 校验瘦入参（按 §2.5 Schema）；
2. 向 Provider 查输入束（商品卡 / 画像 / audience / motivation / 库存 / 候选实体等，取自 MOCK 黄金输入，非即时编造）；
3. 注入 deps（§6.3）；
4. 调用对应 `@ao/core` 内核函数；
5. 映射输出（§6.4）。

**未知 id / 合成集中不存在 → Fail-Closed `not_found` 错误**（明确说明「合成上游无此实体，真实数据接入见 Phase 4 / 后置 Provider 替换」），**绝不返回 0 / 固定分 / 占位伪装完整能力**（对齐硬约束与 #8 下游注意）。真实上游 hydration 与任意 id 支持属 Phase 4 / 后置 Provider 替换，不在本变更。

输入束按模块组织，复用各 MOCK 夹具的输入侧数据语义（在 ao-mcp 内以合成 TS 重新表达，**不导入 ao-core 未导出的 fixtures**）：M1→画像束；M2→商品卡束；M3→商品卡+audience+motivation 束；M4→候选集束；M5→商品卡+pls+benefit 束；M6→商品+评价词束；M7A→商品+候选实体束；M7B→商品+门店库存+观察画像束。

### 6.3 deps 注入
- `traceability`：上游三项（`dda_contract_version`、`dda_snapshot_id`、`doa_contract_version`）取自 Provider 契约 / 合成快照标识；`ao_rule_version` 用 `@ao/core` 默认；`external_model_version` 无外部模型时记 `N/A`（M7A 成功时取适配器返回的模型版本）。
- `store`：经 `openRuntimeStoreFromEnv(process.env)` 打开**共享** `AO_RUNTIME_DB_PATH` 运行态库（8 工具与 CLI 共享同一库路径）。需写库的工具（M2/M5/M6/M7）注入 store；只读工具可不注入。库路径解析、仓库外校验、WAL 等由 `@ao/core` Runtime 负责，ao-mcp 不重复实现。
- `now`：可注入时钟（测试固定时间以获得可重放结果）；默认 `() => new Date()`。
- id 生成器：`nextApprovalId` / `nextPlanId` / `nextEvolutionId` / `nextLedgerId` 等按需注入确定性生成器（测试可固定）。
- **M7 外部模型适配器**（`M7ExternalPortraitProvider`）：默认提供**Fail-Closed 桩**——被调用即返回「外部模型不可用」，使 `ao_predict_channel_allocation` 显式报 `M7_EXTERNAL_MODEL_UNAVAILABLE`，**绝不产出假预测画像**（对齐 #8 R42：本包不提供生产 Mock；真实模型属 #16）。测试可注入脚本化适配器验证成功路径。适配器经 deps/配置注入，不写死。

### 6.4 输出映射（信封 + 模块错误）
- 内核返回 `AoEnvelope`：MCP `structuredContent` = 整个信封；`isError` = `!ok`。**按 `ok` 分支映射，失败信封不补 `anomaly_tag:'normal'` 等伪造字段**（#8 下游注意 O-11）。
- **模块错误**（`M1KernelError`~`M7KernelError`，共 18 码，不在 7 类 Fail-Closed 内）：捕获后映射为工具错误（`isError:true`，`content` 含错误码与可读消息，并向调用方解释无标准恢复动作），不静默吞、不降级（#8 下游注意）。
- 7 类 Fail-Closed 码（`UNSUPPORTED_ENTITY` 等）随失败信封原样透出，`recovery_action` 由 `@ao/core` 决定。
- 两动作校验顺序不对称（M7 `audit` vs `export_deviation`）等内核口径原样透出，不在 MCP 层重排（#8 下游注意 N-4）。

## 7. `ao-cli`（15 命令）

- 解析：内置 `node:util.parseArgs`（零新依赖）。全局 `--json`；各子命令参数对齐 §2.3「对等 CLI 命令」列（如 `ao dda portrait --entity-type <t> --entity-id <id> [--view seed|sensitive] --json`、`ao m3 eval-map --direction ... --entity-id ... --product-id ... [--proposed-discount] [--push-target] [--q4-reason] --json`）。
- 分发：每个子命令调用与对应 MCP 工具**同一个 handler**（§3 单一真源），保证 `--json` 输出与 MCP `structuredContent` 字节级等价。
- 输出：`--json` 时 stdout 打印 `JSON.stringify(result)`（稳定键序，来自冻结对象）；非 `--json` 时打印运营白话摘要（克制、前台白话；专业口径/错误码退居明细）。本变更以 `--json` 等价性为验收核心，人读摘要为附带。
- 退出码：成功 0；Fail-Closed / 工具错误 / 参数错误非 0（明确区分），便于脚本与 Agent 判定。
- `doa validate --payload-file <path>`：从文件读 payload（路径由参数注入，不硬编码）。
- `ao` 经 `packages/ao-cli/package.json` 的 `bin` 暴露；`bin/ao.mjs` 加载 `dist`。

## 8. 环境变量注入与无硬编码路径（AO-P2-03）

- `DDA_CONTRACT_PATH`：上游契约 JSON 路径，注入 `upstream` 契约加载；缺省时合成 Provider 用内置合成契约样本（明确标注），真实场景必须注入。
- `AO_RUNTIME_DB_PATH`：运行态库路径，经 `@ao/core` `openRuntimeStoreFromEnv` 解析（仓库外、绝对路径、`~` 展开等由内核校验）。
- **源码无硬编码本机绝对路径**：静态扫描断言 `packages/ao-mcp/src` 与 `packages/ao-cli/src` 不含形如 `/Users/...` 的本机路径字面量；路径一律来自 env / 参数 / `import.meta` 相对解析。
- 测试：注入临时 `DDA_CONTRACT_PATH` 与临时 `AO_RUNTIME_DB_PATH`（`os.tmpdir()` 下，测试后清理），断言两 Server 与 CLI 正确读取；断言未注入运行态库时需写工具 Fail-Closed（`AO_RUNTIME_DB_PATH_MISSING`），不静默用默认路径。

## 9. 测试与门禁计划

每个分段先写失败测试取**真实 RED**，再最小实现转 GREEN；保留永久回归（正向 / 反向 / 边界 / 失败 / 禁止副作用）。

1. **Schema 契约测试**（AO-P2-01）：15 工具逐个断言 `inputSchema`/`outputSchema` 与 §2.4/§2.5 钉值逐字一致；`tools/list` 经 InMemory Client 返回 15 工具且 Schema 一致。
2. **CLI ≡ MCP 等价性回归**（AO-P2-01）：对每个工具，同一入参下 `ao <cmd> --json` 的 stdout 与 MCP `callTool` 的 `structuredContent`（及 `content[0].text`）字节级相等；覆盖成功与 Fail-Closed 两路。
3. **只读安全测试**（AO-P2-02）：`ods_*`/`meta_*` 拒绝、写请求拒绝、`non_public_tables` 不外泄、契约校验 5+ 拒绝路径、零上游数据外泄与零副作用断言。
4. **环境变量注入测试**（AO-P2-03）：`DDA_CONTRACT_PATH` / `AO_RUNTIME_DB_PATH` 注入生效；缺库路径 Fail-Closed；无硬编码本机路径静态扫描。
5. **运行态 8 工具行为测试**：hydration（含未知 id Fail-Closed）、deps 注入、信封与模块错误映射、M7 外部模型 Fail-Closed 桩与脚本化适配器成功路径、共享库落盘与重开。
6. **MCP 往返测试**：InMemory client↔server（两 Server 各 15/7/8 工具 list+call）；至少一条真实 stdio 子进程冒烟。
7. **AO 三项固定检查**（AO-P2-04）：`verify_dda_contract.py`（契约样本）、`verify_repository_boundary.py`（递归扫描含新包，违规 0）、`compileall`。
8. **工程门禁**：`pnpm typecheck`（纳入新包 tsconfig 项目）、`pnpm build`（构建新包 dist）、`pnpm test`、`pnpm test:coverage`、`pnpm smoke`（扩展为含两 Server stdio 可启动 + CLI `--json` 冒烟）、`pnpm check`。
9. **repo-conventions 兼容**：新依赖只落新包；根 `package.json` 的 `dependencies` 保持 undefined、`devDependencies` 保持精确三件套；工作树无数据文件；新包公开 `dist/**/*.d.ts` 不泄漏 `node:`/`NodeJS.`/`Buffer`（如 CLI bin 需 node 类型，隔离在 bin/内部模块，不进公开声明面）。

**覆盖率门禁范围（需用户裁定）**：根 `vitest.config.ts` 当前 coverage `include` 仅 `packages/ao-core/src/**`。建议**扩展为 `packages/*/src/**`（排除各包 `*.test.ts` 与 `fixtures`/`synthetic` 纯数据模块）**并对新包同样要求 ≥90%，与既有门禁一致；若担心合成数据模块拉低分支覆盖，可将纯字面量数据模块排除出覆盖率统计（仅排除数据，不排除逻辑）。

## 10. 允许修改路径

- 新增：`packages/ao-mcp/**`、`packages/ao-cli/**`。
- 修改（最小必要）：根 `package.json` 的 `scripts`（typecheck/build/smoke 纳入新包；**不动 dependencies/devDependencies**）、根 `vitest.config.ts`（coverage include / 排除，按 §9 裁定）、`pnpm-workspace.yaml`（已含 `packages/*`，无需改）、`pnpm-lock.yaml`（随新包依赖安装更新）、根 `tsconfig.json`（如需以 project references 纳入新包 typecheck）。
- 新增：`openspec/changes/ao-cli-dual-mcp/{spec,result,review}.md`。
- **不得修改**：`packages/ao-core/**`（含其 `package.json`、`src/index.ts` 既有导出）、`contracts/**`、`docs/**`、`tests/consumer/**`、`AGENTS.md`、`.gitignore`（如确需调整须单独说明并授权）、`spec.md` 已确认部分。

## 11. 分段计划（各段 TDD，最终一次性交回执）

- **分段 A**：workspace 脚手架（两包 package.json/tsconfig、根脚本与 vitest 配置最小改动、`pnpm install`）+ 15 Schema 单一真源 + 共享 Provider 抽象 + 默认合成 Provider（上游 7 工具数据 + 契约校验）+ `upstream-readonly-mcp`（7 工具 Server）+ 只读安全测试 + Schema 契约测试（上游 7）。RED→GREEN。
- **分段 B**：`ao-runtime-mcp`（8 工具 Server）+ hydration 输入束 + deps 注入（共享库 / traceability / now / id / M7 桩）+ 信封与模块错误映射 + 运行态行为测试 + env 注入测试 + Schema 契约测试（运行态 8）+ MCP 往返。RED→GREEN。
- **分段 C**：`ao-cli`（15 命令 + `--json` + 退出码 + bin）+ CLI≡MCP 等价性回归 + stdio 子进程冒烟 + smoke 扩展。RED→GREEN。
- **收口**：全量门禁 + AO 三项固定检查 + repo-conventions 兼容核验 + 独立只读复核（首轮全量档，含变异测试）+ `result.md` / 回执。

## 12. 验收映射

| Issue 验收标准 | 本规格承接 | 验收标识 |
|---|---|---|
| 15 工具 JSON Schema 契约测试 + CLI `--json` 等价性回归 100% PASS | §5.1 / §6.1 / §7 / §9.1–9.2 | AO-P2-01 |
| 只读安全：拒绝 `ods_*`/`meta_*` 与任何写上游请求 | §5.4 / §9.3 | AO-P2-02 |
| 环境变量注入（`DDA_CONTRACT_PATH`/`AO_RUNTIME_DB_PATH`）PASS，源码无硬编码本机路径 | §8 / §9.4 | AO-P2-03 |
| AO 三项固定检查 PASS | §9.7 | AO-P2-04 |
| Phase 2 Exit：15 工具 Schema 契约 + CLI 等价 100% PASS；只读安全；外部路径 env 注入 | §1 / §9 | AO-P2-01..04 |

## 13. 未决问题与风险（不写成复核 PASS）

1. **低层 `Server` 为 SDK `@deprecated` API**：功能完整且是唯一免 zod 的纯 JSON Schema 路径；随官方 SDK 升级时须复评（升级须用户授权）。残余风险：未来 SDK 移除低层 Server。去向：记录，升级时复评。
2. **SDK 传递依赖约 95 包（含休眠的 express/hono/jose/cors）**：stdio 运行期不加载、无出网/遥测；但 `node_modules`/lockfile 体积增大。残余风险：供应链面变大。去向：记录；如用户介意，可评估「仅取 stdio 子路径 + 精简」可行性（官方不支持子集安装，倾向接受）。
3. **hydration 裁定（§6.2）**：瘦 Schema 与富内核输入的矛盾以「合成输入束 + 未知 id Fail-Closed」化解，是对规格的解释而非规格明文。残余风险：与 PM/用户对「运行态工具应否内部编排」的预期不一致。去向：**开工前请用户确认本裁定**。
4. **运行态工具仅对合成黄金 id 可跑通**：任意 id / 真实数据 hydration 属 Phase 4 / Provider 替换。残余风险：演示覆盖面受限于合成集。去向：记录，Phase 4 承接。
5. **覆盖率门禁范围（§9）**：是否对新包强制 ≥90% 及纯数据模块排除口径待裁定。
6. **真实 DDA 契约未取回**（NG-2）：`verify_dda_contract.py` 以合成契约样本跑；真实契约核验须用户当次授权后另跑。残余风险：结构兼容不等于真实数据可用。去向：记录。

## 14. 需用户确认的决策点（开工前）

- **D1（§4 / 风险 1）**：采用低层 `Server`（`@deprecated` 但免 zod、纯 JSON Schema 单一真源）+ 接受约 95 包传递依赖（stdio 休眠、无出网）。推荐：是。
- **D2（§6.2 / 风险 3）**：运行态 8 工具以「合成 Provider 输入束 hydration + 未知 id Fail-Closed」承接瘦 Schema 与富内核输入的矛盾；真实/任意 id hydration 留 Phase 4。推荐：是。
- **D3（§6.3 / NG-4）**：M7 路径 A 外部模型默认 Fail-Closed 桩（不产假值），真实模型留 #16；测试注入脚本化适配器。推荐：是。
- **D4（§9 覆盖率）**：新包纳入 ≥90% 覆盖率门禁，纯合成数据模块排除出覆盖率统计。推荐：是。
- **D5（NG-2 / 风险 6）**：本变更不取回 MacBook 真实 DDA 契约，`verify_dda_contract.py` 用合成契约样本。推荐：是。

## 15. 用户确认记录

2026-12-10，用户经选项问答确认（D1–D5 全部采纳推荐项）：

- **D1（MCP SDK 形态）**：采用低层 `Server` + `StdioServerTransport` + 纯 JSON Schema（零编写 zod），接受约 95 包传递依赖（stdio 休眠、无出网/遥测）；知悉低层 `Server` 为 SDK `@deprecated` 但功能完整、是唯一免 zod 路径；SDK 升级须另行授权。
- **D2（运行态 hydration）**：采用「合成 Provider 输入束 hydration + 未知 id Fail-Closed not_found」承接瘦 Schema 与富内核输入的矛盾；真实/任意 id hydration 留 Phase 4 / Provider 替换；绝不返回 0/占位伪装完整能力。
- **D3（M7 外部模型）**：默认 Fail-Closed 桩（被调用即报 `M7_EXTERNAL_MODEL_UNAVAILABLE`，不产假预测值），真实模型留 #16；测试注入脚本化适配器验证成功路径。（依 #8 R42/#16 既定裁定，随 D1–D5 一并确认。）
- **D4（覆盖率门禁）**：新包纳入 ≥90% 覆盖率门禁；纯合成字面量数据模块排除出覆盖率统计（只排数据、不排逻辑）。
- **D5（DDA 契约来源）**：本变更用内置合成契约样本，不取回 MacBook 真实 `domain-data-contract-v1.json`；`verify_dda_contract.py` 以合成样本跑；真实契约核验须用户当次显式授权后另跑。结构兼容≠真实数据可用，记为已知限制。

确认即授权按本规格开工（SDD+TDD，分段 A/B/C，最终一次性交回执给 PM-Agent）。

## 16. 实施期补充裁定（v1.1，2026-12-10；不改写 §1–§15 已确认部分，仅追加）

实施分段 A3 时观察到冻结规格 §2.2 / §2.4 / §2.5 与第三方 SDK `@modelcontextprotocol/sdk@1.32.2` 的**实际行为**之间存在两处必须调和的空档。以下为工程 Agent 在不改变 D1–D5 与范围的前提下作出的实现级调和，记录备查并提请 PM-Agent 知悉；其中 R1 涉及 SDK 缺陷，须在将来经授权的 SDK 升级时复评。

### 16.1 R1 · 错误结果不携带 `structuredContent`（SDK 缺陷规避）

- **观察**：`@modelcontextprotocol/sdk@1.32.2` 的 `Client.callTool`（`dist/esm/client/index.js:487-499`）在工具声明了 `outputSchema` 时会对返回的 `structuredContent` 再次按 `outputSchema` 校验；源码注释写「not when there's an error」，但代码只判 `if (result.structuredContent)`、**未判 `result.isError`**。因此当工具以 `isError:true` 返回且 `structuredContent` 不符合成功 `outputSchema` 时，先调用过 `tools/list` 的标准 MCP 客户端会抛 `McpError -32602 Structured content does not match the tool's output schema`，而非收到干净的 Fail-Closed 错误结果。证据：`.local/issue-9/logs/segmentA3-stdio-probe.log`（真实 stdio 子进程三路对照）。
- **裁定**：凡 `isError:true` 的结果**一律不携带 `structuredContent`**；错误载荷（上游：`{error:{code,message}}`；运行态：完整失败信封）只置于 `content[0].text`（JSON 串）。成功结果才携带 `structuredContent`（且必符合 `outputSchema`）。
- **依据**：① 规避上述 SDK 缺陷，使外部通用 Agent / Pi（Phase 3）在「先 list 再 call」的标准流程下能正常收到 7 类 Fail-Closed 与模块错误并执行恢复动作（§2.6），不被协议错误掩盖；② 符合 MCP 惯例（错误经 `isError` + `content` 传达给模型）；③ 与 SDK 自身守卫自洽——`if (!result.structuredContent && !result.isError)` 仅在「非错误且缺 structuredContent」时报错，错误路径省略 `structuredContent` 合法。
- **影响**：§3 / §6.4 中「`structuredContent` = 结果对象（含错误路径）」的措辞以本条为准收窄为「仅成功路径」。CLI≡MCP 等价性不受影响（见 §16.3，经 `content[0].text` 成立）。

### 16.2 R2 · 运行态工具 `outputSchema` 与信封的调和

- **空档**：§2.2 规定 `ao-runtime-mcp` 与 CLI `--json` 的**所有返回遵循统一信封**（`ok/data/error/traceability`）；而 §2.5 为每个运行态工具给出的 `outputSchema` 描述的是**成功 `data` 的形状**（如 `ao_check_audience_and_pls` 的 `assessment_id/gate_status/...`），并非信封。二者需调和，且须同时满足 SDK 对 `structuredContent` 的 `outputSchema` 校验与 CLI≡MCP 字节等价。
- **裁定（Option Y′）**：
  - 运行态 8 工具声明的 MCP `outputSchema` = §2.5 的 `outputSchema` **逐字**（即成功 `data` 的形状）；契约测试对其做直接深比较，不另造信封包裹 Schema。
  - **成功**：`structuredContent` = 信封的 `data`（经 §2.5 Schema 校验）；`content[0].text` = `JSON.stringify(完整成功信封)`（含 `ok/data/error:null/traceability`，满足 §2.2 与硬约束 6 可追溯）。
  - **失败**（Fail-Closed 或模块错误）：`isError:true`，**省略 `structuredContent`**（R1），`content[0].text` = `JSON.stringify(完整失败信封)`。
  - 上游 7 工具（§2.2 未要求信封）：`outputSchema` = §2.4 逐字；成功 `structuredContent` = 输出对象 = `content[0].text` 之载荷；失败按 R1 省略 `structuredContent`、`content[0].text` = `JSON.stringify({error})`。
- **统一 handler 契约**（`server.ts`，两层共用）：handler 返回 `{ ok:true; output:<结果对象，用于 content[0].text 与 CLI --json>; structuredContent:<符合 outputSchema 的结构化载荷，仅成功> }` 或 `{ ok:false; output:<错误对象，用于 content[0].text 与 CLI --json> }`。`server.ts` 据此装配 `CallToolResult`：成功 `{content:[{type:'text',text:JSON.stringify(output)}], structuredContent, isError:false}`；失败 `{content:[{type:'text',text:JSON.stringify(output)}], isError:true}`（无 `structuredContent`）。
- **依据**：最大限度逐字保留 §2.4 / §2.5 的 `outputSchema`（契约测试为直接深比较），同时满足 §2.2 信封（经 `content[0].text` 与 CLI 承载）、SDK 成功校验（`structuredContent` 逐字符合 §2.5 `data` Schema）、以及 CLI≡MCP 字节等价（§16.3）。

### 16.3 R3 · CLI ≡ MCP 等价性的精确口径

- 等价性定义为：**CLI `--json` 的 stdout 字节级等于对应 MCP 工具 `CallToolResult.content[0].text`**，成功与失败两路均成立（二者都等于 `JSON.stringify(handler.output)`）。
- 上游工具：`output` = §2.4 输出对象（成功）或 `{error:{code,message}}`（失败）。
- 运行态工具：`output` = 完整 `AoEnvelope`（成功 `ok:true`；失败 `ok:false`，含 7 类 Fail-Closed 码或模块错误码与 `recovery_action`/`traceability`）。
- CLI 退出码：成功 0；Fail-Closed / 工具错误 / 参数错误非 0。
- `structuredContent` 为 MCP 侧附带的结构化载荷（仅成功），不参与 CLI≡MCP 字节等价判定（CLI 不消费 `structuredContent`）。

### 16.4 状态

- 上述 R1–R3 为实现级调和，**不改变** §1–§15 的目标、范围、不做事项与 D1–D5；§3 / §6.4 与 R1 冲突的措辞以 §16 为准。
- R1 属第三方 SDK 缺陷规避，**须在任何经授权的 SDK 升级时复评**（升级后若官方修复 `isError` 判定，可恢复错误路径携带 `structuredContent`）。
- 提请 PM-Agent 在回执核验时知悉 R2 对 §2.5 `outputSchema` 的「逐字声明 + 信封经 content/CLI 承载」调和口径。
