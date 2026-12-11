# AO Phase 3 · 6 个 Skill 包、`.pi/mcp.json` 模板与 6 场景端到端演练结果记录（分段 A + 分段 B）

- 执行日期：2026-12-11
- 关联 Issue：[#10](https://github.com/gadfly-hbo/AO-Workspace/issues/10)（`Refs #10`，未用 `Closes #10`）
- 基线：`fe29a00`（`main`）；分支 `worktree-issue-10-pi-skills`；工作树 `.qoder/worktrees/issue-10-pi-skills`
- 规格：`openspec/changes/ao-pi-skills-mcp-template/spec.md`（已确认版，含用户 D1–D4 确认原话；本轮未改动）
- 执行角色：**工程 Agent（执行方）**。交付到回执为止；核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。本会话零提交、不推送、不开 PR、不关单。
- 本轮档位：**分段 A**（静态资产 + 静态校验测试）＋ **分段 B**（6 场景端到端演练 + 官方 Pi 只读验证）。本记录合并两段；分段 B 明细见 §9。

## 1. 范围与边界

**分段 A 做**：6 个 `skills/ao-*/SKILL.md`、`.pi/mcp.json`、`skills/README.md`、`skills/pi-skills.test.ts`；根 `vitest.config.ts` 的 `test.include` 增量（D4 授权越界，仅此一处）。未修改 alias、coverage `include`、thresholds、environment。

**分段 B 做**：`skills/drill/scenarios.json`（6 场景声明）、`skills/drill/run-drill.mjs`（stdio 回放运行器）、`skills/drill/scenarios.test.ts`（14 条静态校验）、`skills/README.md` 演练与官方 Pi 章节修订；官方 `pi mcp list` 只读验证（D3 授权，固定 `@earendil-works/pi-coding-agent@1.9.1`，不安装、不改全局配置、不改造 SDK）。

**两段都不做**：未修改 `packages/**`、`docs/**`、`contracts/**`、`tests/consumer/**`、`AGENTS.md`、`.gitignore`、任何 `tsconfig*.json`、根 `package.json`、`pnpm-lock.yaml`；未新增依赖、未安装/升级/改造三方 SDK；`skills/` 下只用 Node 内置模块 + vitest + 经 alias 的 `@ao/core` / `@ao/mcp`；不向 DDA / DKA / DOA 写回；不把硬算分或门禁判定写进 Prompt。

## 2. 交付文件

| 路径 | 用途 |
|---|---|
| `skills/ao-copilot/SKILL.md` | M1–M7 总控路由；工具链列全 15 个工具；汇总透传 4 类人工必停并含「绝不代人拍板」 |
| `skills/ao-audience-pls/SKILL.md` | M1 三平台安检与 PLS 解读；明示无人工必停 |
| `skills/ao-product-fabe/SKILL.md` | M2 FABE 与 E0 受控起草/审批；承接人工必停 ① |
| `skills/ao-merchandise-plan/SKILL.md` | M3/M4/M7 匹配、排品、分货与调拨；承接 ②③ |
| `skills/ao-content-workorder/SKILL.md` | M5 5 渠道脚本与 CG-xxxx 工单；不新设停顿，E0 停顿归属 ① |
| `skills/ao-reputation-governance/SKILL.md` | M6/M7 口碑、V2 升级、治理提案与偏差报告；承接 ④ |
| `.pi/mcp.json` | 双层 MCP 注册模板（`node` + 单元素 `args` + `cwd: "."` + `exposure: "direct"` + 各 1 个生效 env） |
| `skills/README.md` | 安装位置、`.pi/mcp.json` 生效前提（project trust / 先 `pnpm build` / 会话目录＝仓库根）、两个 env 的强制性与 Fail-Closed 语义、CLI 等价入口、静态校验与演练入口、官方 Pi 只读验证与实测结果 |
| `skills/pi-skills.test.ts` | 静态校验测试（101 用例）：frontmatter / Progressive Disclosure / 固定小节 / 工具名完整性 / 4 类停顿归属 / 7 类 Fail-Closed / `.pi/mcp.json` / README |
| `skills/drill/scenarios.json` | 6 场景声明单一真源（Demo 原话指令、步骤工具与入参、机器可判定断言、`humanStop` 标记、`{{stepId.path}}` 模板引用）；只含合成 id |
| `skills/drill/run-drill.mjs` | stdio 回放运行器：只读仓库根 `.pi/mcp.json`，按模板 `command`/`args`/`cwd`/`env` 原样拉起两个本地 stdio Server；每场景独立子进程对 + 独立临时运行态库（仓库外），结束一律 SIGTERM→SIGKILL 并删临时目录 |
| `skills/drill/scenarios.test.ts` | 演练声明静态校验（14 用例）：6 场景与 Demo 对齐、工具名 ⊆ 15 且 server 归属正确、步骤 id 唯一与模板只引用更早步骤、断言种类白名单、7 类 Fail-Closed 与 4 类人工必停覆盖、合成 id / 无本机路径 / 无 `mcp__`、运行器边界；不 spawn 子进程 |
| `vitest.config.ts` | `test.include` 增加 `'skills/**/*.test.ts'`（D4）；coverage 口径未动 |

## 3. 验收映射

| ID | 承接内容 | 状态 |
|---|---|---|
| `AO-P3-01` | 6 个 `SKILL.md` 的 frontmatter 白名单与必填、目录名 = `name`、`description` 20–1024 且含触发与不适用边界、6 个固定小节顺序与文案、正文非空行 ≤ 200；工具名 token 全部 ∈ 15 个真实工具（`@ao/mcp` 导入），`ao-copilot` 列全 15，6 个合计覆盖 15；无 `mcp__` 前缀字面量、无本机绝对路径；`.pi/mcp.json` 结构与一致性全项断言 | **PASS** |
| `AO-P3-02` | 按机械规则（`FAIL_CLOSED_ERROR_CATALOG[c].trigger_tools ∩ 工具链 ≠ ∅`）逐 Skill 断言错误码与 `RECOVERY_ACTIONS[c]` 逐字出现；Fail-Closed 小节内出现的每个大写标识必须 ∈ 7 码 ∪ 7 恢复动作；6 个 Skill 合计覆盖 7/7；4 类停顿按归属 Skill 断言 + `ao-copilot` 汇总断言 | **PASS** |
| `AO-P3-03` | 6 场景端到端演练（6/6 PASS，36 步骤 / 150 断言；7 类 Fail-Closed 与 4 类人工必停均在运行态真实触发并断言）；官方 `pi mcp list` 只读验证两个 server `connected` 且暴露 15 个工具 | **PASS**（自然语言 → 工具路由仍 **NOT_PROVED**，见 §7） |
| `AO-P3-04` | 契约检查（合成契约样本）、仓库边界检查、`compileall`；`/Users/` 等硬编码与数据文件扫描 | **PASS**（真实 DDA 契约 **NOT_RUN**，见 §6-3 / §7） |

## 4. 真实 RED（实现前）

### 4.1 分段 A（最终测试集 101 用例）

命令（在 Skill / `.pi/mcp.json` / README 移出工作树后执行，执行完立即还原）：

```
pnpm test > .local/issue-10/red/skills.red.log 2>&1; echo "EXIT:$?"
```

- 退出码 **1**；`Test Files 1 failed | 56 passed (57)`；`Tests 101 failed | 1777 passed (1878)`。
- 失败全部为 `AssertionError`（资产缺失类）：`缺少 skills/ao-copilot/SKILL.md` 17、`ao-merchandise-plan` 15、其余 4 个各 14、`缺少 .pi/mcp.json` 6、`缺少 skills/README.md` 2、目录枚举 `expected [] to deeply equal [...]` 1。
- 日志内无 `Cannot find module` / `TypeError` / `SyntaxError` / `ENOENT` / `No test suite found`，**不是**导入、类型或环境错误。
- 日志：`.local/issue-10/red/skills.red.log`（末尾 `EXIT:1`）。

### 4.2 分段 B（`skills/drill/scenarios.test.ts` 14 用例）

- **实现前 RED**（`.local/issue-10/red/drill.red.log`）：`Test Files 1 failed (1)`、`Tests 13 failed | 1 passed (14)`。13 条失败全部为 `AssertionError: 断言失败：缺少 …`（`scenarios.json` / `run-drill.mjs` 资产缺失类）；唯一通过的 1 条是分段 A 已交付的 `.pi/mcp.json` 唯一启动来源断言。该轮由实现子代理执行，日志内未留存退出码。
- **本轮复核 RED**（主会话复跑）：把 `skills/drill/scenarios.json` 与 `skills/drill/run-drill.mjs` 移出工作树后 `pnpm exec vitest run skills/drill/scenarios.test.ts`，`13 failed | 1 passed (14)`——与实现前一致，证明该测试集在资产缺失时确实失败、非空转。移回后 `shasum` 与移出前逐字节一致，随即复跑得到 `14 passed (14)`、退出码 0。
  - 第一遍（`.local/issue-10/red/drill.red2.log` / `.local/issue-10/logs/drill.green2.log`）：退出码只在终端读取（`RED2_EXIT:1` / `GREEN2_EXIT:0`），**未落进日志文件**——独立复核记为 **F-3（证据完整性 · 应修）**。
  - 补证（`.local/issue-10/red/drill.red3.log` / `.local/issue-10/logs/drill.green3.log`）：同一操作重跑，**退出码写进同一份日志**（末行 `EXIT:1` / `EXIT:0`），移回后 `shasum` 再次逐字节一致（`.local/issue-10/logs/drill.red3.before.sha` / `.after.sha`）。**F-3 据此闭环。**
  - 独立复核者另自行复现 RED：`.local/issue-10/review/mutations/logs/reviewer-red.log`（含 `REVIEWER_RED_EXIT:1`）。

## 5. GREEN 与门禁（实测命令、退出码、关键输出）

环境：Node v25.9.0、pnpm 12.6.0、Python 3.14.4、vitest 5.1.2。日志目录 `.local/issue-10/logs/`。下表为**交付物定稿后的第三轮**（`gates-c.summary.log`，含 `scenarios.json` 新增步骤与 README 修订）；最终树（含本记录）复核见 §10。

| 命令 | 退出码 | 关键输出 |
|---|---:|---|
| `pnpm typecheck` | 0 | 4 个 tsconfig 全通过（根 `tsconfig.json` 只列 `vitest.config.ts`，未纳入 `skills/**`，故测试文件不参与 `tsc`） |
| `pnpm build` | 0 | 三个包 `tsc -p *.build.json` 全通过 |
| `pnpm test` | 0 | `Test Files 58 passed (58)`、`Tests 1892 passed (1892)`（基线 56/1777 + 分段 A 101 + 分段 B 14） |
| `pnpm test:coverage` | 0 | 阈值 90 全项通过：`All files` Stmts 98.56 / Branch 95.24 / Funcs 100 / Lines 99.2；`skills/**` 不在 coverage `include`，口径未变 |
| `pnpm smoke` | 0 | ao-core 公开导出 26 项；`upstream-readonly-mcp` 7 工具、`ao-runtime-mcp` 8 工具 stdio 往返；`ao` CLI 四路退出码 |
| `pnpm check` | 0 | typecheck + build + test:coverage + smoke 串联全绿 |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-10/synthetic-dda-contract.json` | 0 | `result: PASS`、`contract_version 1.0.1`、`available_assets 18`、`rejection_cases 5`（样本由 `@ao/mcp` 的 `SYNTHETIC_DDA_CONTRACT` 导出到 `.local/`） |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `result: PASS`、`scanned_files 6170`、`violations 0`、`local_data_files []`、`findings []` |
| `python3 -m compileall -q src tests` | 0 | 无输出 |
| `node skills/drill/run-drill.mjs` | 0 | `6/6 场景 PASS`（36 步骤 / 150 断言），见 §9.3 |
| 数据文件扫描（`*.db/*.sqlite*/*.duckdb/*.csv/*.sql/*.parquet/*.xlsx`，排除 `node_modules/.git/.local`） | — | `data-scan-hits:0` |
| 本机路径扫描（`skills/`、`.pi/`、`vitest.config.ts`） | — | 2 个文件共 5 处，**全部是测试内的守卫字面量数组** `['/Users/', '/private/', '/home/']`（`skills/pi-skills.test.ts:294/593/617`、`skills/drill/scenarios.test.ts:438/475`）；交付物本体（6 个 `SKILL.md`、`.pi/mcp.json`、`README.md`、`scenarios.json`、`run-drill.mjs`）0 处 |

## 6. 偏差与披露

1. **`.pi/mcp.json` 与 PRD §4.4 不一致（spec §5.5 已预置，D2）**：模板按实际产物写 `packages/ao-mcp/dist/bin/upstream-readonly-mcp.js` / `ao-runtime-mcp.js`（PRD 写的是不存在的 `dist/*-server.js`），env 只保留当前实现真正读取的 `DDA_CONTRACT_PATH` / `AO_RUNTIME_DB_PATH`（去掉 4 个未生效变量）。**仍待 PM 同步 PRD §4.4。**
2. **`exposure: "direct"`**：官方默认 `codemode` 不把工具直接声明给模型；本模板取 `direct` 以支持 Skill 按裸工具名编排。属 spec §8 待 PM 确认项。
3. **契约检查用合成样本**：`verify_dda_contract.py` 本轮跑的是 `@ao/mcp` 的 `SYNTHETIC_DDA_CONTRACT`（18 公开资产），只证明结构与拒绝路径兼容，不证明真实 DDA 契约兼容；真实契约需用户当次授权。
4. **`skills/**` 不参与 `tsc`**：根 `tsconfig.json` 仅 `files: ["vitest.config.ts"]`，本轮授权范围不含 `tsconfig*.json`，故测试文件由 vitest（esbuild）转译执行、不做静态类型检查。若后续要求类型门禁，需 PM 另行授权改 tsconfig。
5. **`skills/README.md` 路径选择**：Issue 只要求「安装说明」未指定路径（spec §4 已披露），落在 `skills/README.md`。
6. **测试文件单文件落地**：为避免在授权路径清单外新增共享辅助文件，分段 A 的 101 个用例集中在 `skills/pi-skills.test.ts`、分段 B 的 14 个用例集中在 `skills/drill/scenarios.test.ts`（辅助解析函数各自内联）。
7. **场景数 6 > Issue 的 5（D1）**：冻结 Demo 的「一句话闭环」共 6 个场景，本轮全做；Issue AC 的「5 个」被覆盖（6 ≥ 5）。
8. **spec §5.7 S4 的措辞与内核语义不符**：spec 写「`quadrant_mix` 和为 1」，但内核 `packages/ao-core/src/m4/health.ts` 的 `quadrant_mix` 是各象限占 `target_slots_k` 的配比，**和恒等于 `selected_count / target_slots_k`**（未填满时 < 1；内核自测 `optimize.test.ts` 亦按此断言）。演练断言的是内核真实不变量（S4：`和 0.6400 = 16/25`，容差 0.0005，且每项 ∈ [0,1]），不是 spec 字面的 1。**spec 措辞待 PM 修正**；本轮未改 spec。
9. **运行器与官方 Pi 对未设置 `${VAR}` 的处理不同**：运行器把 `${VAR}` 插值为空串（它总会自行注入两个变量，故不影响演练），官方 Pi 则在启动 server 之前报配置错误并把该 server 标为 `failed`（已在 `@earendil-works/pi-coding-agent@1.9.1` 实测，见 §9.4）。README §5 已如实标注该差异。
10. **两个 env 必须显式导出**：经本模板的 `${VAR}` 插值时，任一变量未导出 → 官方 Pi 拒绝启动该 server；因此「上游 server 在 `DDA_CONTRACT_PATH` 未设置时回退内置合成契约」这条实现行为**经模板不可达**，`AO_RUNTIME_DB_PATH` 缺失时运行态 server 的「只读工具仍可用」同理不可达（Pi 先拒绝启动）。README §3 已按实测改写。
11. **`cwd: "."` 的前提**：官方 Pi 的相对 `cwd` 相对**会话目录**解析，因此必须在仓库根启动 Pi 会话；子目录会话会让两个 server 启动失败。README §2 已补该前提。
12. **`pi mcp list` 整体退出码为 1 与本模板无关**：本机用户级 `sqlite` server 自身启动失败（Python 3.14 下 `AttributeError: 'Server' object has no attribute 'list_resources'`），两个 AO server 均为 `connected`。已在 README §5 与 §9.4 明确记录，避免退出码被误读。
13. **M7 双轨偏差为空是已知限制**：`deviation_eval = null`（无历史路径 A 预测快照），`export_deviation` 显式 `M7_PREDICTION_HISTORY_MISSING`；本轮进一步证实当前构建下外部新品预测模型未接入，路径 A 走 Fail-Closed 桩（`M7_EXTERNAL_MODEL_UNAVAILABLE`），因此偏差导出必然缺历史。演练如实断言，不编造预测值。

## 7. 未验证项与需 PM 裁定

| 项 | 状态 | 说明 |
|---|---|---|
| 6 场景端到端演练（AO-P3-03） | **PASS** | 6/6 场景、36 步骤 / 150 断言；7 类 Fail-Closed 与 4 类人工必停全部在运行态真实触发并断言 |
| 官方 `pi mcp list` 只读验证 | **PASS** | 两个 server `connected`（7 + 8 工具，`direct, project`），15 个工具名与 `@ao/mcp` 导出一致；未设置 env 时两个 server 均 `failed` 并给出显式配置错误 |
| 真实 DDA 契约兼容 | **NOT_RUN** | 需用户当次授权真实契约路径 |
| 自然语言 → 工具路由（Skill 是否被正确选中、LLM 意图识别） | **NOT_PROVED** | 需官方 Pi 会话 + 模型凭据；`packages/ao-host/` 属并行 Issue |
| M7 路径 A 成功路径（真实外部模型接入） | **NOT_RUN** | 当前构建外部模型为 Fail-Closed 桩；演练断言的是「显式报错、不出假画像」，非成功预测 |
| 官方 Pi 实际加载这 6 个 Skill | **NOT_RUN** | `skills/ao-*/` 不是官方 Pi 的项目级发现路径（`.pi/skills/` / `.agents/skills/` / 用户级 `skills/`），本轮按 `skills/README.md` 说明以软链或复制安装；D3 只授权 `mcp list`，未让官方 Pi 真正加载并触发 Skill。AC1 的 frontmatter 合规由静态校验测试 + 官方 Pi 规范事实证明（独立复核补充提出） |
| `exposure` 取值是否采用 `direct` | 待裁定 | spec §8-2 |
| PRD §4.4 模板同步 | 待裁定 | spec §8-1 |
| spec §5.7 S4「`quadrant_mix` 和为 1」措辞修正 | 待裁定 | 见 §6-8（内核语义为 `selected_count / target_slots_k`） |
| `skills/**` 是否纳入 `tsc` 类型门禁 | 待裁定 | 见 §6-4，需授权改 `tsconfig*.json` |

## 8. Git 与交付

未执行任何 Git 写命令（无 `commit` / `push` / `amend` / `rebase` / `reset`、未建 PR、未关 Issue）。`HEAD` 仍为 `fe29a00`。工作树改动限于 `skills/`、`.pi/`、根 `vitest.config.ts`、本变更目录（`spec.md` / `result.md`）。

## 9. 分段 B 详录：6 场景端到端演练与官方 Pi 只读验证

### 9.1 交付物与运行方式

```bash
pnpm build
node skills/drill/run-drill.mjs
```

- 运行器只读取仓库根 `.pi/mcp.json`，按模板的 `command` / `args` / `cwd` / `env` 原样拉起两个本地 stdio Server（`${VAR}` 做环境变量插值），并在每个场景开始前预检「7 / 8 个工具名与 `@ao/mcp` 导出一致」。
- 每个场景使用**独立一对子进程 + 独立临时运行态库**（`mkdtemp` 到系统临时目录，仓库工作树之外）与独立写出的合成 DDA 契约；场景内步骤共享状态，场景间零污染。结束（含失败）一律 SIGTERM → 超时 SIGKILL 关闭子进程并删除临时目录；整体超时 240 s；`failed === 0 ? 0 : 1` 作为退出码。
- 运行器只用 Node 内置模块（不引三方 MCP SDK、不用 `process.execPath`、按配置 `command` 启动），无本机绝对路径、无 `mcp__` 字面量。

### 9.2 RED 证据

见 §4.2：实现前 `13 failed | 1 passed (14)`（`.local/issue-10/red/drill.red.log`），本轮复核 RED **退出码 1**、同样 `13 failed | 1 passed (14)`（`.local/issue-10/red/drill.red2.log`），还原后 sha 逐字节一致并复跑 `14 passed (14)`、退出码 0。

### 9.3 GREEN、门禁与 6 场景结果

静态校验：`skills/drill/scenarios.test.ts` **14/14 通过**（`drill.green.log` / `drill.green2.log`）。门禁：见 §5 全表（第三轮 `gates-c.summary.log` 全项 EXIT 0）。

运行态演练（`gates-c.drill.log`，退出码 0，`6/6 场景 PASS`）：

| 场景 | Demo 原话指令 | 主 Skill | 步骤 / 断言 | 运行态触发的 Fail-Closed | 人工必停 |
|---|---|---|---:|---|---|
| S1 | 帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异 | `ao-audience-pls` | 6 / 24 | `PROXY_SCORE_DISABLED`（抖音号单平台 → `gate_status=proxy`、无 `pls_code` / `cross_platform_scores`）、`UNSUPPORTED_ENTITY`（广州店三平台冲突 → `allow_enter_m3=false`，且无 `m_score`/`a_score`/`quadrant`/`fused_score`） | 无 |
| S2 | 帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单 | `ao-product-fabe` → `ao-content-workorder` | 7 / 27 | `E0_NOT_APPROVED`（未审批先签发被拦） | ①（人类 `reviewer_id` 批准后 `approval_status=approved`、`APPR-SYN-0001`） |
| S3 | 把重工机能羽绒服 D08 推给昆明南屏街店做排品 | `ao-merchandise-plan` | 4 / 18 | `Q4_INTERCEPT_REQUIRED`（缺理由被拦）、`DISCOUNT_BELOW_70`（0.65 < 0.70，`pushed=false`）、`UNSUPPORTED_ENTITY` | ②（人类 ≥10 字理由 + `operator_id` → `OVR-SYN-0001`；理由为固定合成占位，日志标注「非真实业务判断」） |
| S4 | 按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式 | `ao-merchandise-plan` | 3 / 17 | 无 | 无 |
| S5 | 巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异 | `ao-merchandise-plan` | 9 / 27 | `INSUFFICIENT_UV_SAMPLE`（UV 1420 < 2000，`current_uv`/`required_uv` 如实给出，无 `match_score`/`transfer_suggestions`/`mae_dim`/`report_id`） | ③（缺人类输入先被 `RUNTIME_INPUT_INVALID` 拦；人类 `decided_by` 采纳 `LEDGER-SYN-0001` → `adopted`；重复采纳 `M7_LEDGER_ALREADY_DECIDED`） |
| S6 | 复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标 | `ao-reputation-governance` | 7 / 37 | `CLUSTERING_GATE_UNMET`（201 差 4 天、202 差 4 条评价 → 保持锁止并披露差距，不出现「合成·上身轻」等未解锁词） | ④（缺 `approved_by` 先被 `RUNTIME_INPUT_INVALID` 拦；人类审批后 `EVOL-SYN-0001` 升级；导出 `GOV-E1-SYN-0001` 提案包，载荷内无 `write_back`/`push_to_dda|dka|doa` 等写回模式） |

合计 **36 步骤 / 150 断言**；7 类 Fail-Closed 覆盖 7/7（`UNSUPPORTED_ENTITY` S1+S3、`PROXY_SCORE_DISABLED` S1、`E0_NOT_APPROVED` S2、`Q4_INTERCEPT_REQUIRED` S3、`DISCOUNT_BELOW_70` S3、`CLUSTERING_GATE_UNMET` S6、`INSUFFICIENT_UV_SAMPLE` S5）；4 类人工必停覆盖 4/4（① S2、② S3、③ S5、④ S6），且每一类都先断言「缺人类输入被拦」再由标注为人工停顿的步骤放行。

补充断言要点：S2 工单 `CG-2612-00001` 匹配 `^CG-\d{4}-\d{5}$`、`evidence_track=E0`、`manifest.evidence_refs[0]=APPR-SYN-0001`、`selected_benefit_id=DKA-B-SYN-2026-0014`、`fabe_slot_order=["B","E","F/A","P"]`、`script_blocks[2].readonly=true`；S4 `selected_count=16 ≤ 25`、`selected_items` 长度一致、`quadrant_mix` 和 `0.6400 = 16/25`、`size_shortage_detected=true` → 自动补位踢 4 款（`kick_reason ∈ {HERO_SIZE_SHORTAGE, Q4}`，与选中集合无重叠）后 `selected_count=20`、`size_shortage_detected=false`；S5 `deviation_eval=null`（如实标注已知限制）、`export_deviation` → `M7_PREDICTION_HISTORY_MISSING`；S6 上游 `dda_list_assets` 断言 `read_only=true`、18 资产 / 5 增量缺口。

### 9.4 官方 Pi 只读验证（D3 授权，固定 `@earendil-works/pi-coding-agent@1.9.1`，仓库根执行）

| 运行 | 条件 | 结果 | 日志 |
|---|---|---|---|
| 1 | 两个 env 均指向仓库外临时路径 | `upstream-readonly-mcp: connected, 7 tools (direct, project)`；`ao-runtime-mcp: connected, 8 tools (direct, project)`；15 个工具名与 `@ao/mcp` 导出一致 | `.local/issue-10/logs/pi-mcp-list.log` |
| 2 | 两个 env 均**不导出** | 两个 server 均 `failed`：`Failed to resolve MCP server "upstream-readonly-mcp" env "DDA_CONTRACT_PATH" from environment variable: DDA_CONTRACT_PATH`、`Failed to resolve MCP server "ao-runtime-mcp" env "AO_RUNTIME_DB_PATH" from environment variable: AO_RUNTIME_DB_PATH`（既不静默降级，也不用空串启动） | `.local/issue-10/logs/pi-mcp-list-unset-env.log` |
| 3 | 两个 env 均指向仓库外临时路径（补测退出码） | 两个 AO server 同样 `connected`（7 + 8，`direct, project`）；**整体退出码 1**；唯一失败项为本机用户级 `sqlite` server（`AttributeError: 'Server' object has no attribute 'list_resources'`），与本模板无关 | `.local/issue-10/logs/pi-mcp-list-exit.log`（末尾 `PI_EXIT:1`） |

该命令只验证官方 Pi 能解析本模板并连接两个 stdio Server，**不覆盖**「自然语言 → 工具路由」（需模型凭据与会话，记 `NOT_PROVED`）。三次运行均未安装全局包、未改 `~/.pi` 配置、未改造三方 SDK。

### 9.5 演练中的发现与偏差

1. **补强 M7 路径 A 的「不出假画像」断言**：定稿前 S5 只有一个名为 `s5-predict-unavailable` 的步骤，用非路径 A 商品（`PROD-SYN-26Q4-303`）调用 `ao_predict_channel_allocation`，实际断言的是 `RUNTIME_ENTITY_NOT_FOUND`（输入束不存在），**与其名称暗示的「模型不可用」不符**。本轮把它更名为 `s5-predict-non-path-a-product`，并新增 `s5-predict-model-unavailable`：用路径 A 黄金输入（`PROD-SYN-26Q4-301` + `SHOP-SYN-KM-01/CD-02/SZ-05`）调用，断言 `toolError: M7_EXTERNAL_MODEL_UNAVAILABLE`（message 含「不提供假预测画像」）且载荷内不出现 `recommendations` / `predicted_pls_code` / `predicted_portrait` / `suggested_qty` / `ledger_id`。S5 由 8 步骤 / 25 断言变为 **9 步骤 / 27 断言**，总计 36 / 150。
2. **新增断言的负控（非空转证明）**：把该步骤期望码临时改为 `M7_EXTERNAL_MODEL_REQUIRED` 后复跑演练 → **退出码 1**、`S5 FAIL：toolError: 错误码 M7_EXTERNAL_MODEL_UNAVAILABLE ≠ M7_EXTERNAL_MODEL_REQUIRED`（`.local/issue-10/logs/drill.negctl.log`）；随即还原，`scenarios.json` 的 `shasum` 与改动前一致（`.local/issue-10/logs/scenarios.before.sha`），并复跑得到 `6/6 场景 PASS`（`.local/issue-10/logs/drill.run2.log`，退出码 0）。
3. **spec §5.7 S4 措辞与内核语义不符**（详见 §6-8）：演练断言的是内核真实不变量 `quadrant_mix` 和 = `selected_count / target_slots_k`。
4. **运行器 vs 官方 Pi 的 `${VAR}` 语义差异**、**两个 env 必须显式导出**、**`cwd: "."` 要求会话目录＝仓库根**、**`pi mcp list` 退出码 1 的真实原因**：分别见 §6-9、§6-10、§6-11、§6-12，均已写入 `skills/README.md`。
5. **未覆盖项**：真实外部模型接入后的路径 A 成功预测（当前为 Fail-Closed 桩）；自然语言 → 工具路由；真实 DDA 契约。均如实记为 `NOT_RUN` / `NOT_PROVED`，未以合成结果冒充。

## 10. 最终树复核（第四轮）

本记录写完后，对**含本记录的最终工作树**再跑一轮全量门禁（`.local/issue-10/logs/gates-d.summary.log`，`started=2026-12-11T02:33:46Z` / `finished=2026-12-11T02:33:59Z`）：

| 命令 | 退出码 | 关键输出 |
|---|---:|---|
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-10/synthetic-dda-contract.json` | 0 | `result: PASS`、`contract_version 1.0.1`、`available_assets 18`、`rejection_cases 5` |
| `pnpm typecheck` | 0 | 4 个 tsconfig 全通过 |
| `pnpm build` | 0 | 三个包全通过 |
| `pnpm test` | 0 | `Test Files 58 passed (58)`、`Tests 1892 passed (1892)` |
| `pnpm test:coverage` | 0 | `All files` Stmts 98.56 / Branch 95.24 / Funcs 100 / Lines 99.2（阈值 90 全项通过） |
| `pnpm smoke` | 0 | 26 项导出 / 7 + 8 工具 stdio 往返 / CLI 四路退出码 |
| `pnpm check` | 0 | typecheck + build + test:coverage + smoke 串联全绿 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `result: PASS`、`scanned_files 6170`、`violations 0` |
| `python3 -m compileall -q src tests` | 0 | 无输出 |
| `node skills/drill/run-drill.mjs` | 0 | `6/6 场景 PASS`（S1 6/24、S2 7/27、S3 4/18、S4 3/17、S5 9/27、S6 7/37） |
| 数据文件扫描 | — | `data-scan-hits:0` |
| 本机路径扫描 | — | 2 个文件共 5 处，全部为测试内守卫字面量（见 §5） |

说明：本节（§10）是在该轮门禁跑完之后追加到本文件的唯一改动，属记录性文本；代码、测试、配置与演练声明在该轮之后未再变动。

## 11. 独立复核记录摘要（作者侧预检 · 全量档）

- 记录：`openspec/changes/ao-pi-skills-mcp-template/review.md`。复核者为 `SDD·TDD 独立复核者` 子代理，未参与候选实现；除 `review.md` 与 `.local/issue-10/review/**` 外全程只读。
- 档位：第 1 轮 · **全量档**（三基准与冻结 Demo 逐项矩阵、全量门禁重跑、变异测试、官方 Pi 只读验证复跑）。**这是作者侧预检，不是 PM-Agent 组织的最终独立复核。**
- 代码级结论：**PASS（作者侧预检口径）**；阻断项 **无**。
- 复核者独立取证（不采信作者自测）：10 项门禁 + AO 三项固定检查退出码全 0；本记录数字逐项吻合；官方 `pi mcp list` 独立复跑（含未导出 env 的一次），退出码 1 归因于本机用户级 `sqlite` server 已复现证实；冻结 Demo 的 6 个场景指令逐字一致；分段 B 的 RED 独立复现（退出码 1）；硬约束 8 条与授权边界（仅 `vitest.config.ts:13` 一行）全部成立；候选 **15 个文件（1 个已跟踪修改 + 14 个未跟踪文件；派发简报曾误写为 15 个未跟踪文件）** 复核前后 SHA-256 零漂移，`HEAD` 仍为 `fe29a00`，无残留进程与临时目录。
- 变异测试：**26 条，25 KILLED / 1 SURVIVED**（全部在隔离副本 `.local/issue-10/review/scratch/repo` 内进行，逐条字节备份还原 + SHA-256 校验，未用 `git checkout`；副本终态与候选 `diff -r` 全部 identical）。唯一存活 M22（`sumApprox.tolerance` 0.0005→0.5）定位为「容差值本身未被钉住」，M25 证明和断言在当前容差下是紧的，登记为建议 S-2。另有 2 条破坏性探针（RED 复现、类型门禁探针）。
- 应修 3 条处置：**F-3**（分段 B RED 日志缺退出码）已按 §4.2 补证闭环；**F-1**（spec §5.7 S4 `quadrant_mix` 措辞与内核矛盾）归 PM 修正规格；**F-2**（`skills/**` 1,096 行新 TS 无 `tsc` 类型门禁，复核者以类型错误探针实测 `pnpm typecheck` / `pnpm test` 均退出 0）归 PM 授权或登记为已接受限制。
- 建议 5 条（S-1 阈值数字第二份副本未钉住内核 `M*_RULES`、S-2 `sumApprox` 容差未钉住、S-3 断言种类白名单与运行器缺 parity 断言、S-4 PRD 非必停渲染卡未在 Skill 正文点名、S-5 运行器与 `smoke.mjs` 各有一份最小 stdio 客户端）：**本轮不改交付物**（改则候选在复核后漂移、需再走一轮复核），登记为后续 Issue 候选，由 PM 裁定。
- 待 PM 裁定 4 项（不计入复核 PASS）：`exposure: direct` vs 官方默认 `codemode`、PRD §4.4 模板同步、spec §5.7 S4 措辞、`skills/**` 类型门禁。
- 未验证项 8 项（含真实 DDA 契约、自然语言 → 工具路由、M7 路径 A 成功预测、官方 Pi 实际加载 6 个 Skill、M7 偏差有值路径、真实业务数据端到端、UI 门禁 N/A、Git 交付 / 产品验收）。
- 状态词分项：工程检查 **PASS**（复核者独立重跑）；独立复核 **PASS（作者侧预检）**；Git 交付 **NOT_RUN**；产品验收 **NOT_RUN**。
- **复核后本记录的改动**：仅本文件（`result.md`）的 §4.2 补证、§7 新增一行未验证项与本 §11；交付物在复核后未再改动（§12 收尾核验）。

## 12. 复核后收尾核验

- 对复核者冻结的 `.local/issue-10/review/candidate-manifest.sha256`（15 条）执行 `shasum -a 256 -c`：**14 个文件 OK，仅 `result.md` FAILED**。该 FAILED 是本记录按 §11 补写复核结果所致，并非交付物漂移；6 个 `SKILL.md`、`.pi/mcp.json`、`skills/README.md`、两份测试、演练声明与运行器、`vitest.config.ts`、`spec.md` 的 SHA-256 全部与复核冻结值一致。
- `pnpm test`：退出码 **0**，`Test Files 58 passed (58)`、`Tests 1892 passed (1892)`（`.local/issue-10/logs/final-pnpm-test.log`）。
- `verify_repository_boundary.py`：退出码 **0**，`result: PASS`、`violations: 0`（`.local/issue-10/logs/final-ao-boundary.log`）。`scanned_files` 由 6170 变为 **6171**，新增文件是独立复核记录 `review.md`。
- `python3 -m compileall -q src tests`：退出码 **0**；数据文件扫描 **0 命中**；残留进程与演练临时目录检查 **0 命中**；`HEAD` 仍为 `fe29a00`。
- 本节（§11–§12）是在上述收尾核验之后追加到本文件的记录性文本，交付物与配置未再变动。


