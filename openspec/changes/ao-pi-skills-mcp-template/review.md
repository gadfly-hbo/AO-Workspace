# AO Phase 3 · 6 个 Pi Skill 包、`.pi/mcp.json` 模板与 6 场景演练 — 独立复核记录

> **本记录是「作者侧预检（author-side pre-check）」，不是 PM-Agent 组织的最终独立复核。**
> 不替代 PM-Agent 的回执核验、最终复核、用户产品确认或 CI。

## 复核标识

- **轮次 / 档位**：第 1 轮 · **全量档**（含逐项矩阵、全量门禁重跑、变异测试、官方 Pi 只读验证复跑）。
- **复核模式**：**作者侧预检**，由工程 Agent（执行方）会话派发。
- **复核日期**：2026-12-11。
- **复核者**：SDD·TDD 独立复核者子代理（未参与本候选任何实现；除本文件与 `.local/issue-10/review/**` 外全程只读）。
- **工作目录**：`/Users/bendandebaba/DevWorkSpace/Audience-Operation-Workspace/.qoder/worktrees/issue-10-pi-skills`（分支 `worktree-issue-10-pi-skills`，**零提交**，全部候选改动未提交）。
- **候选身份**：基线 `HEAD = fe29a00`（`main`，复核起止各确认一次，未变）；候选 = **1 个已跟踪文件修改**（`vitest.config.ts`，单 hunk 单行）+ **14 个未跟踪文件**（`.pi/mcp.json`、6 个 `skills/ao-*/SKILL.md`、`skills/README.md`、`skills/pi-skills.test.ts`、`skills/drill/{scenarios.json,run-drill.mjs,scenarios.test.ts}`、`openspec/changes/ao-pi-skills-mcp-template/{spec.md,result.md}`）。
  清单冻结于 `.local/issue-10/review/candidate-manifest.sha256`（15 条；清单自身 SHA-256 `2c264a6a4825c4760a695c64e5b8f9562a6663375a9d1e6765969023baa10935`）。**复核开始与结束各 `shasum -a 256 -c` 一次：15/15 OK，候选零漂移。**
  > 派发简报写「15 个未跟踪文件」，实测 `git ls-files --others --exclude-standard` 为 **14** 个（14 未跟踪 + 1 已跟踪修改 = 15 个候选文件）。清单本身无缺漏，仅计数口径差异。
- **环境（实测）**：Node v25.9.0、pnpm 12.6.0、Python 3.14.4、vitest 5.1.2；`@earendil-works/pi-coding-agent@1.9.1`（仅 `npx` 只读运行）。

### 冻结基准

| 基准 | 路径 | 版本 / 锚点 | 复核中如何使用 |
|---|---|---|---|
| 变更规格（已确认） | `openspec/changes/ao-pi-skills-mcp-template/spec.md` | SHA-256 `3945384449d86c8f5d6752c0c4bfbbdd8f94d5ee9d54140d00e4cb175751bb32`；含 §0 用户 D1–D4 确认原话 | 导出预期清单（第三节）+ 逐条矩阵（第四节·基准 1） |
| 上游产品规格 v2 | `docs/prd/ao-workbench-v2-agent-spec.md` | §3.1 目录骨架（行 888–906）、§3.2 6 Skill 矩阵（908–918）、§3.4 四大停顿（956–965）、§4.4 形态 1 模板（1024–1054）、§5.3 卡片契约（1126–1134） | 矩阵基准 2：Skill 目录/工具链顺序/停顿归属/卡片名逐项对照 |
| 冻结 UI Demo | `docs/demo/ao-workbench-v2-dual-mode-demo.html` | `const SCENARIOS`（行 2423 起，键 s1–s6）、`const PI_SKILLS`（行 2376–2383） | 矩阵基准 3：6 个「一句话闭环」指令**逐字**比对 + Skill id/path 比对 |
| Issue #10 验收 | 派发简报逐条转写的 4 条 AC 原文 | 见第三节 | 矩阵基准 4：AC1–AC4 逐条判定 |
| 内核单一真源（只读） | `packages/ao-core/src/fail-closed.ts`、`packages/ao-mcp/src/index.ts` 及 `schemas/*`、`runtime/server.ts:26`、`upstream/server.ts:16`、`upstream/contract.ts:15` | 基线 `fe29a00` 上的既有实现，**候选未改动** | 独立取值比对 7 码 / 7 恢复动作 / 15 工具名 / 2 server 名 / 2 env 名 |

**UI / 浏览器门禁：不适用（N/A）。** 理由：本候选不含任何前端页面、交互原型或 UI 可见行为改动（交付物为 Skill 文本资产、MCP 注册模板、演练声明与运行器、静态校验测试、`vitest.config.ts` 一行 include）。工程规范 §5.2 的克制 UI / 运营白话三视口 Playwright 门禁针对「前端页面与交互原型变更」，此处无适用对象。冻结 Demo 在本轮仅作**文本基准**使用（6 个场景指令原文与 `PI_SKILLS` 的 id/path），已由复核者亲自解析比对（第四节·基准 3），不以浏览器截图代替。
「前台运营白话 + 专业口径退居二线」这条硬约束在本候选的落点是 6 个 `SKILL.md` 的 `## 输出口径` 小节，已由静态测试逐项断言并经复核者变异验证（M05/M10 系列）。

---

## 一、结论摘要（先给判定）

| 项 | 结论 |
|---|---|
| AC1 6 个 `SKILL.md` frontmatter / Progressive Disclosure / 工具名引用完整性 | **PASS** |
| AC2 4 类人工必停 + 7 类 Fail-Closed 与 `@ao/core` 完全一致 | **PASS** |
| AC3 `.pi/mcp.json` 模板完成 ≥5 个「一句话闭环」端到端演练 | **PASS**（做了 6 个，D1；自然语言→工具路由 **NOT_PROVED**） |
| AC4 AO 三项固定检查 | **PASS**（真实 DDA 契约 **NOT_RUN**，用合成契约样本） |
| TDD 真实性 | **真实**（RED 由复核者独立复现，退出码 1） |
| 变异测试 | **26 条：25 KILLED / 1 SURVIVED**；另 2 条破坏性探针（RED 复现、类型门禁探针） |
| 阻断项 | **无** |
| 工程门禁重跑 | **10/10 退出码 0** |
| **代码级结论（作者侧预检口径）** | **PASS**（附 3 条应修 / 5 条建议 / 4 项待 PM 裁定，见第六、七节） |

---

## 二、预期清单（读规格与验收条目后导出，早于逐行读实现）

依据 Issue #10 四条 AC 原文 + spec §5.1–§5.7 / §6 / §7 + PRD §3.1–§3.4，复核前导出的可判定预期：

**P1 结构与规范**
1. `skills/` 下恰好 6 个含 `SKILL.md` 的目录，目录名 = frontmatter `name`，且等于 PRD §3.1 骨架与 Demo `PI_SKILLS[].id` 的 6 个名字。
2. frontmatter 只用官方白名单字段，`name` + `description` 必填；`name` 合小写/数字/连字符规则且 ≤64；`description` 20–1024 字符且含触发条件与不适用边界。
3. 正文依次含 6 个固定小节（`何时使用`/`工具链`/`人工必停审批`/`Fail-Closed 恢复动作`/`输出口径`/`边界与禁止`），标题一字不差、各出现一次、均非空；正文精炼（≤200 行）。
4. 正文只用**裸工具名**，无 `mcp__` 前缀字面量；每个工具所在行标注正确 server；工具名 token 全部 ∈ 15 个真实工具；6 个 Skill 合计覆盖 15，`ao-copilot` 单独覆盖 15。

**P2 门禁与停顿**
5. 7 类错误码与 7 条恢复动作以 `@ao/core` 为唯一真源逐字出现，测试内不得有第二份副本；按 `FAIL_CLOSED_ERROR_CATALOG[c].trigger_tools ∩ 工具链 ≠ ∅` 的机械规则逐 Skill 覆盖；6 个合计 7/7。
6. 4 类人工必停按 PRD §3.4 归属（① `ao-product-fabe`；②③ `ao-merchandise-plan`；④ `ao-reputation-governance`），`ao-copilot` 汇总透传 4 类且明写「绝不代人拍板」；`ao-audience-pls` 明写无停顿；`ao-content-workorder` 不新设停顿且说明 E0 归属 ①。
7. 不得把硬算分 / 门禁判定 / 阈值计算写进 Prompt 替代 `@ao/core`；不得出现「可绕过」「可代填」「可降级凑分」表述。

**P3 `.pi/mcp.json`**
8. 顶层仅 `$schema` + `mcpServers`；恰两个 server，键名 = `@ao/mcp` 导出的两个常量。
9. `command` 恒为 `node`；`args` 单元素且指向**真实存在**的构建产物并与 `packages/ao-mcp/package.json` 的 `bin` 一致；`cwd: "."`；`exposure: "direct"`；`description` 非空。
10. `env` 各恰一个键，值为 `${同名}`；不含 4 个未生效变量；无本机绝对路径。

**P4 演练（AC3）**
11. 场景集合覆盖冻结 Demo 的 6 个 `SCENARIOS`，指令**逐字**等于 Demo `prompt`；主 Skill 归属与 Demo `PI_SKILLS` 一致；场景数 ≥ Issue 要求的 5（D1 披露 6 > 5）。
12. 演练必须由 `.pi/mcp.json` 真实拉起两个 stdio server（用配置的 `command`，不改用 `process.execPath`），逐步骤断言 `isError`、信封（`ok`/`data`/`error`/`traceability`）、R1（失败不带 `structuredContent`）、R2（成功 `structuredContent === data`）、7 类 Fail-Closed 的 `code` + `recovery_action` 逐字。
13. 7 类 Fail-Closed 与 4 类人工必停都在运行态**真实触发**；每类停顿之前必须先有「缺人类输入被拦」的断言。
14. 只用合成 id；运行态库与临时契约落在**仓库工作树之外**并在结束后删除；不残留子进程；不新增 npm 依赖；不引三方 MCP SDK。
15. 官方 Pi 只读验证：`.pi/mcp.json` 可被解析、两个 server `connected`、15 个工具暴露、`exposure` 为 `direct`、scope 为 `project`。

**P5 工程与硬约束**
16. `vitest.config.ts` 只改 `test.include`（D4 授权），不动 alias / coverage `include` / thresholds。
17. 除授权路径外零改动：`packages/**`、`docs/**`、`contracts/**`、`tests/consumer/**`、`AGENTS.md`、`.gitignore`、`tsconfig*.json`、根 `package.json`、`pnpm-lock.yaml` 全部不动。
18. 全量门禁 + AO 三项固定检查退出码 0；覆盖率阈值 90 全项通过且口径未变；数据文件扫描 0；本机路径扫描仅命中测试守卫字面量。
19. 零写回 DDA / DKA / DOA；不改造 / 不升级 / 不全局安装三方 SDK；`.local/` 不入 Git；无 Git 写操作。
20. 未验证项如实标注（真实 DDA 契约、自然语言路由、M7 路径 A 成功预测），不以合成结果冒充真实业务验收。

---

## 三、逐项符合性矩阵

结论用语：**符合** / **偏差（已披露且经独立核实准确）** / **不符**。

### 基准 1 · 变更规格 `spec.md`

| 条目 | 预期 | 实际代码与真实入口 / 证据 | 结论 |
|---|---|---|---|
| §1-1 / §6 六个 Skill 包 | 6 个目录 + `SKILL.md`，Progressive Disclosure | 6 个目录齐备；实测 `name` = 目录名、frontmatter 仅 2 键、`description` 151–184 字符（20–1024 内）、正文非空行 28–52（≤200）、6 小节顺序完全一致 | 符合 |
| §1-2 / §5.5 `.pi/mcp.json` | 双层注册、指向真实产物、只留生效 env | `.pi/mcp.json:1-25`：顶层仅 `$schema`+`mcpServers`；`args` = `packages/ao-mcp/dist/bin/{upstream-readonly-mcp,ao-runtime-mcp}.js`，与 `packages/ao-mcp/package.json` 的 `bin` 逐字一致且文件真实存在；`cwd:"."`、`exposure:"direct"`；env 各恰 1 键且为 `${同名}` | 符合 |
| §1-3 / §4 `skills/README.md` | 安装位置、生效前提、env、CLI 等价入口、演练说明 | `skills/README.md:17-92`：三种安装位置、project trust、先 `pnpm build`、会话目录＝仓库根、两个 env 强制性与 Fail-Closed 语义、CLI 等价入口、演练与官方 Pi 实测结果。**复核者亲自执行 README §4 的 CLI 命令**（`AO_RUNTIME_DB_PATH` 指向仓库外临时库）→ 退出码 0，输出 `{"ok":true,...gate_status":"full"...}`，文档可复现 | 符合 |
| §1-4 / §5.4 Skill 校验测试 | frontmatter / PD / 工具名 / 4 停顿 / 7 Fail-Closed / `.pi/mcp.json` | `skills/pi-skills.test.ts`（620 行，实测 101 用例，与声明一致）；从 `@ao/core` 导入 `FAIL_CLOSED_ERROR_CATALOG`/`FAIL_CLOSED_ERROR_CODES`/`RECOVERY_ACTIONS`/`RUNTIME_DB_PATH_ENV`，从 `@ao/mcp` 导入 2 server 名 / 2 工具名数组 / `DDA_CONTRACT_PATH_ENV`；**测试内无第二份工具名或错误码副本** | 符合 |
| §1-5 / §5.7 端到端演练 | 按 `.pi/mcp.json` 真实拉起、6 场景、逐场景断言 | `skills/drill/{scenarios.json,run-drill.mjs,scenarios.test.ts}`；复核者亲自 `node skills/drill/run-drill.mjs` → **退出码 0，6/6 场景 PASS，36 步骤 / 150 断言**（逐场景 6/24、7/27、4/18、3/17、9/27、7/37，与声明逐字一致） | 符合 |
| §3 / §4 范围与允许路径 | 只动授权路径 | `git status --porcelain` 仅 ` M vitest.config.ts` + `?? .pi/ ?? openspec/changes/ao-pi-skills-mcp-template/ ?? skills/`；`packages/**`、`docs/**`、`contracts/**`、`tests/consumer/**`、`tsconfig*.json`、根 `package.json`、`pnpm-lock.yaml` 零改动 | 符合 |
| §3 不做：硬算分入 Prompt | Skill 只编排 / 解释 / 渲染 | 6 个 `SKILL.md` 的 `## 边界与禁止` 均含「不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`」「不手算、不估算」「不绕过、不静默忽略」「不降级凑分」「不伪造缺失值」「不写回三仓」；无任何计算式、权重或公式 | 符合（阈值数字见 **S-1**） |
| §3 不做：不改造三方 SDK | 不安装 / 不升级 / 不改造 | `package.json` / `pnpm-lock.yaml` 零改动；`skills/` 下无 `@modelcontextprotocol/sdk` 导入（运行器只用 `node:child_process` 等内置模块，`scenarios.test.ts:472` 有永久守卫，变异 M16 证明有效）；`npx` 只读运行未改 `~/.pi` | 符合 |
| §5.1 官方 Pi 事实 | frontmatter 必填、`name` 规则、`.pi/mcp.json` 需 project trust、`exposure` 默认 codemode、`${VAR}` 插值、`mcp__<server>__<tool>` 命名 | 复核者以 `npx @earendil-works/pi-coding-agent@1.9.1 mcp list` **独立复跑**：两个 AO server `connected, 7 tools (direct, project)` / `connected, 8 tools (direct, project)`，`direct` 与 `project` scope 被官方 Pi 如实识别；未导出 env 时两个 server 均 `failed` 并报 `Failed to resolve MCP server "<server>" env "<VAR>" from environment variable: <VAR>`（既非静默降级也非空串启动）→ §5.1 与 §6-9/§6-10 的事实描述准确 | 符合 |
| §5.2 工具名单一真源 | 15 工具名 + server 归属只从 `@ao/mcp` 取 | 复核者直接从 `packages/ao-mcp/dist/index.js` 取值：上游 7 + 运行态 8 = 15，与 `.pi/mcp.json`、6 个 `SKILL.md`、`scenarios.json`、官方 Pi `tools/list` 输出**四方一致**；`ao-copilot/SKILL.md:18-36` 列全 15 并逐条标注 server；`SKILL.md:36` 用占位 `<server>__<tool>` 说明前缀规则，无 `mcp__` 字面量 | 符合 |
| §5.3 7 类 + 4 类 | 逐字承接、不得改写、归属正确 | 复核者从 `packages/ao-core/dist` 取出 7 码 + 7 恢复动作原值，与 6 个 `SKILL.md` 的 `## Fail-Closed 恢复动作` 逐字比对一致；`## 工具链` 与 `FAIL_CLOSED_ERROR_CATALOG[*].trigger_tools` 的机械交集规则成立；4 类停顿归属与 PRD §3.4 一致；`ao-copilot/SKILL.md:40,46` 两处「绝不代人拍板」 | 符合 |
| §5.4 6 个固定小节 | 标题文案与顺序固定 | 6 个文件实测 `sections == ['何时使用','工具链','人工必停审批','Fail-Closed 恢复动作','输出口径','边界与禁止']`，无重复标题，各节非空 | 符合 |
| §5.6 数据与依赖边界 | 只用合成黄金 id；库在仓库外；无新依赖；不留常驻进程 | `scenarios.json` 全文 id 均含 `SYN`（`scenarios.test.ts:196-200,432-442` 永久守卫，变异 M14 证明有效）；复核者实测演练 6 个临时目录全部为 `$TMPDIR/ao-drill-*`（**仓库外**），结束后 `ls` 无残留、`ps` 无残留 `ao-runtime-mcp`/`upstream-readonly-mcp`/`run-drill` 进程 | 符合 |
| §5.7 6 个场景与关键断言 | 逐场景断言门禁 / 停顿 / 信封 | 见基准 3、基准 4；运行日志逐条打印 `failClosed: <CODE> / <RECOVERY_ACTION>` 共 7 类全覆盖 | **偏差 1 处**：S4「`quadrant_mix` 和为 1」与内核语义不符，见 **F-1（规格侧）** |
| §7 检查计划 1–5 | 真 RED / GREEN / 门禁 / 演练 / 独立复核 | RED 已由复核者独立复现（第四节）；门禁 10/10 退出 0（第五节）；演练与官方 Pi 复跑完成；本文件即 §7-5 | 符合 |

### 基准 2 · 上游产品规格 v2（PRD §3.1–§3.4 / §4.4 / §5.3）

| 条目 | 预期 | 实际 / 证据 | 结论 |
|---|---|---|---|
| §3.1 目录骨架 | `skills/ao-{copilot,audience-pls,product-fabe,merchandise-plan,content-workorder,reputation-governance}/SKILL.md` | 6 个路径逐字一致，无多余无缺失 | 符合 |
| §3.2 `ao-copilot` 工具链 | 按需路由全部 15 个工具；透传汇总 4 类停顿；绝不代人拍板 | `SKILL.md:18-36` 列全 15；`:38-46` 汇总 4 类并两处「绝不代人拍板」 | 符合 |
| §3.2 `ao-audience-pls` 工具链 | `dda_get_audience_portrait` → `doa_validate_shacl` → `ao_check_audience_and_pls`；无必停 | `SKILL.md:19-21` 顺序逐字一致；`:25` 明写「本 Skill 无人工必停审批」 | 符合 |
| §3.2 `ao-product-fabe` 工具链 + 停顿 | `dda_get_product_fabe_and_ops` → `dka_lookup_benefit_vocab` → `ao_draft_and_approve_e0`；E0 必停 | `SKILL.md:19-21` 顺序一致；`:25-30` 承接 ①，含 `E0ApprovalCard` / `ai_draft` / `approved` | 符合 |
| §3.2 `ao-merchandise-plan` 工具链 + 停顿 | 7 工具按 PRD 顺序；②③ 必停 | `SKILL.md:19-25` 7 工具顺序逐字一致；`:29-37` 承接 ②（`Q4InterceptCard`/≥10 字）与 ③（`TransferAuditCard`/`[采纳]`/`[驳回]`/`pending`） | 符合 |
| §3.2 `ao-content-workorder` 工具链 | 4 工具按 PRD 顺序；遇 `E0_NOT_APPROVED` 暂停唤起 `E0ApprovalCard` | `SKILL.md:19-22` 顺序一致；`:26-29` 明写「不新设人工必停审批」且 E0 归属 ① | 符合 |
| §3.2 `ao-reputation-governance` 工具链 + 停顿 | 3 工具（含 `export_deviation`）；④ 必停 | `SKILL.md:19-21` 一致；`:25-29` 承接 ④，含 `E1EvolutionCard` + `GovernanceProposalCard` + 「提案包只以文件或 JSON 返回，严禁写入或代提 PR」 | 符合 |
| §3.4 四大停顿红线 | 4 类不可绕过；严禁代填敷衍理由；提案包零写回 | 4 类全部落地且各有归属 Skill + 总控透传；`ao-merchandise-plan/SKILL.md:32` 明禁「系统自动放行」「已与运营确认」套模板；演练运行态 4/4 真实触发 | 符合 |
| §4.4 形态 1 `.pi/mcp.json` 模板 | PRD 写 `dist/upstream-readonly-server.js` / `dist/ao-runtime-server.js` + 6 个 env | 复核者独立核实：PRD 那两个文件**确实不存在**（`ls` 报 No such file），实际产物为 `dist/bin/*-mcp.js`；`DDA_SNAPSHOT_PATH`/`DKA_ROOT`/`DOA_ROOT`/`AO_EXTERNAL_MODEL_ENDPOINT` 在 `packages/*/src` 中**零命中**（只在 README 禁止条款与测试守卫数组里出现）→ 按实际修正（D2）**准确** | **偏差（已披露，独立核实准确）**；PRD §4.4 待 PM 同步 |
| §5.3 5 类高频卡片 | `E0ApprovalCard`/`Q4InterceptCard`/`AssortmentHealthCard`/`WorkOrderCard`/`TransferAuditCard` | 3 类必停卡（`E0ApprovalCard`/`Q4InterceptCard`/`TransferAuditCard`）+ ④ 的 `E1EvolutionCard`/`GovernanceProposalCard` 均已点名；`AssortmentHealthCard`/`WorkOrderCard`（非必停渲染卡）未在 Skill 正文点名 | 符合本变更 spec（spec §5.3/§5.4 未要求）；见 **S-4** |
| `exposure` 取值 | PRD 未规定；官方默认 `codemode` | 取 `direct`，spec §8-2 已列为待 PM 裁定项并说明理由（15 工具小而高频、Skill 需按裸工具名编排） | **偏差（已披露）**，待 PM 裁定 |

### 基准 3 · 冻结 UI Demo（文本基准，复核者亲自解析比对）

复核者用脚本解析 `docs/demo/ao-workbench-v2-dual-mode-demo.html` 的 `const SCENARIOS`（行 2423 起）与 `const PI_SKILLS`（行 2376–2383），不采信作者转述：

| Demo 键 | Demo `prompt` 原文（逐字） | `scenarios.json` 对应 `instruction` | 主 Skill 归属 | 结论 |
|---|---|---|---|---|
| s1 | 帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异 | S1 逐字相同 | `ao-audience-pls`（Demo `PI_SKILLS` s1 一致） | 符合 |
| s2 | 帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单 | S2 逐字相同 | `ao-product-fabe` → `ao-content-workorder`（Demo s2 一致） | 符合 |
| s3 | 把重工机能羽绒服 D08 推给昆明南屏街店做排品 | S3 逐字相同 | `ao-merchandise-plan` | 符合 |
| s4 | 按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式 | S4 逐字相同 | `ao-merchandise-plan`（Demo s4 一致） | 符合 |
| s5 | 巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异 | S5 逐字相同 | `ao-merchandise-plan` | 符合 |
| s6 | 复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标 | S6 逐字相同 | `ao-reputation-governance`（Demo s6 一致） | 符合 |

- Demo `SCENARIOS` 实测**恰为 6 个键（s1–s6）**，无第 7 个 → **D1 披露准确**（Issue 写 5、Demo 有 6，本轮做 6，6 ≥ 5）。
- Demo `PI_SKILLS` 的 6 个 `id` 与 `path`（`skills/ao-*/SKILL.md`）与交付目录**逐字一致** → 交付落点与冻结基准一致。
- 变异 M12 证明该「逐字等于 Demo 原文」的断言真实有效（给 S1 指令加一个「吧」字 → `scenarios.test.ts` 退出码 1）。

### 基准 4 · Issue #10 四条验收（原文判定）

| AC | 原文 | 复核者独立取得的证据 | 判定 |
|---|---|---|---|
| AC1 | 6 个 `SKILL.md` 均通过 frontmatter、Progressive Disclosure 与工具名引用完整性校验（全部对应 15 个真实 MCP Tool 名） | 复核者重跑 `pnpm exec vitest run skills/pi-skills.test.ts` → **101/101 通过，退出码 0**；独立从 `@ao/mcp` dist 取出 15 个真实工具名与 2 个 server 名，与 6 个 `SKILL.md` 的工具链 token 集合逐字比对：`ao-copilot` 单独覆盖 15/15、6 个合计 15/15、无越界 token、无 `mcp__` 字面量；frontmatter 白名单 / `name`=目录名 / `description` 长度与内容 / 6 小节顺序全部实测符合；变异 M05、M09、M26 分别证明「工具覆盖」「无 `mcp__`」「name=目录名」三条断言真实有效 | **PASS** |
| AC2 | 4 类人工必停审批节点与 7 类 Fail-Closed 恢复动作 100% 覆盖且与 `@ao/core` 错误码完全一致 | 静态面：复核者从 `packages/ao-core/dist` 取 7 码 + 7 恢复动作原值，与 6 个 `SKILL.md` 逐字比对一致；4 类停顿归属 + 总控透传实测齐备；变异 M06（改写恢复动作字面量）、M07（放宽 ≥10 字）、M08（改治理提案卡名）、M10（弱化「绝不代人拍板」）全部 KILLED。运行态面：演练日志逐条打印 `failClosed: <CODE> / <RECOVERY_ACTION>`，7/7 覆盖（`UNSUPPORTED_ENTITY` S1+S3、`PROXY_SCORE_DISABLED` S1、`E0_NOT_APPROVED` S2、`Q4_INTERCEPT_REQUIRED` S3、`DISCOUNT_BELOW_70` S3、`CLUSTERING_GATE_UNMET` S6、`INSUFFICIENT_UV_SAMPLE` S5），4/4 停顿覆盖（① S2、② S3、③ S5、④ S6），且每类停顿之前都有「缺人类输入被拦」的真实断言（① `E0_NOT_APPROVED`；② `Q4_INTERCEPT_REQUIRED`；③④ `RUNTIME_INPUT_INVALID`）；变异 M13、M17、M20 证明这些断言真实有效 | **PASS** |
| AC3 | 使用 `.pi/mcp.json` 模板可完成 5 个「一句话闭环」场景端到端演练验证 | 复核者亲自 `node skills/drill/run-drill.mjs` → **退出码 0，6/6 场景 PASS，36 步骤 / 150 断言**（6 ≥ 5，D1 已披露）；运行器**只**读 `.pi/mcp.json` 并按其 `command`/`args`/`cwd`/`env` 原样 `spawn`（`run-drill.mjs:102`，`scenarios.test.ts:473-474` 永久守卫 + 变异 M16 证明有效）；每场景启动前 `initialize` 校验 `serverInfo.name` 与 `tools/list` 与 `@ao/mcp` 导出一致（`run-drill.mjs:613-635`）；复核者独立复跑官方 `pi mcp list` → 两个 server `connected`、7+8=15 工具、`direct, project`。**自然语言 → 工具路由不在本 AC 可验证范围，记 NOT_PROVED** | **PASS**（附 NOT_PROVED 项） |
| AC4 | AO 三项固定检查 `PASS` | 复核者独立重跑：`verify_dda_contract.py --contract .local/issue-10/synthetic-dda-contract.json` → 退出码 0、`result: PASS`、`contract_version 1.0.1`、`available_assets 18`、`rejection_cases 5`；`verify_repository_boundary.py` → 退出码 0、`result: PASS`、`scanned_files 6170`、`violations 0`、`local_data_files []`、`findings []`；`python3 -m compileall -q src tests` → 退出码 0、无输出。**真实 DDA 契约 NOT_RUN**（需用户当次授权，本轮同样只用合成样本） | **PASS**（真实契约 NOT_RUN） |

**矩阵头条：无「不符」项。** 3 处「偏差」中，2 处（PRD §4.4 模板、`exposure: direct`）为 result.md/spec 已披露且经复核者独立核实**准确**；1 处（spec §5.7 S4 `quadrant_mix` 措辞）为**规格自身缺陷**，见 F-1。

---

## 四、TDD 真实性

### verdict：**真实**

- **分段 A RED**（`.local/issue-10/red/skills.red.log`）：末尾 `EXIT:1`；`Test Files 1 failed | 56 passed (57)`、`Tests 101 failed | 1777 passed (1878)`。复核者独立扫描该日志中 `Cannot find module` / `TypeError` / `SyntaxError` / `ENOENT` / `No test suite found` / `Transform failed` / `Failed to load` → **0 命中**，失败全为资产缺失类 `AssertionError`（如 `缺少 skills/README.md`），非环境 / 导入 / 类型错误。基线 1777 与本轮 GREEN 的 1892 差值恰为 101 + 14，计数自洽。
- **分段 B RED**：作者日志 `.local/issue-10/red/drill.red.log`（实现前）与 `drill.red2.log`（作者本轮复跑）均为 `13 failed | 1 passed (14)`，但**两份日志都没有留存退出码行**（作者在 result.md §4.2 对第一份已如实说明，对第二份则写了「退出码 1」）。
  **复核者未采信该文字结论，而是独立复现**：在隔离副本 `.local/issue-10/review/scratch/repo` 内把 `skills/drill/scenarios.json` 与 `skills/drill/run-drill.mjs` 移出后执行 `pnpm exec vitest run skills/drill/scenarios.test.ts` → **退出码 1**、`13 failed | 1 passed (14)`、`断言失败：缺少` 24 处，与作者两份日志逐项一致；移回后 `shasum -a 256` 前后逐字节相同（`.local/issue-10/review/mutations/logs/reviewer-red.{before,after}.sha`，`diff` 为空）。日志：`mutations/logs/reviewer-red.log`（末尾 `REVIEWER_RED_EXIT:1`）。→ 分段 B 的 RED **真实且先于实现**，退出码结论由复核者自证。
- **唯一在 RED 态通过的 1 条**是 `.pi/mcp.json` 唯一启动来源断言（分段 A 已交付该文件），作者已在 result.md §4.2 如实说明，不是掩盖失败。
- **断言未被弱化**：`ASSERTION_KINDS` 白名单（22 项）与 `run-drill.mjs` 的 `case` 分支（22 个）经复核者脚本比对为**完全 1:1**，无「白名单有、运行器未实现」或反向缺口；`scenarios.json` 实际使用 21 种（仅 `notEqual` 未使用）。运行器层的 R1/R2/信封/`serverInfo.name`/`tools/list` 校验写死在 `run-drill.mjs:613-676`，**不受 `scenarios.json` 控制**，因此无法通过改声明文件弱化（变异 M23/M24 从服务端侧破坏 R1/R2 → 演练立刻 FAIL，证明这些结构性校验真实生效）。
- **无跳过 / 独占**：两个新测试文件 grep `.only(` / `.skip(` / `it.todo` / `xit(` / `xdescribe(` → **0 命中**。
- **无「实现后补写冒充先写」迹象**：分段 A/B 的 RED 日志时间戳（10:08 / 10:19 / 10:31）早于对应 GREEN 与门禁日志（10:21 起 / 10:30 起），且 RED 的失败计数与最终用例数一致（101 / 14），说明测试集在 RED 时已成形。
- **单一真源纪律成立**：两个测试文件与运行器均从 `@ao/core` / `@ao/mcp`（测试走 vitest alias 到 `src`，运行器走 `dist`）导入 15 工具名、2 server 名、2 env 名、7 错误码与 7 恢复动作；复核者全文检索确认**没有第二份硬编码副本**（`skills/pi-skills.test.ts:496-515` 的 `SERVER_EXPECTATIONS` 用导入常量拼装；`NON_EFFECTIVE_ENV_NAMES` 是「禁止出现」清单，非真源副本）。

---

## 五、独立门禁重跑（真实退出码，`> log 2>&1` 后读 `EXIT:`，无管道尾命令）

日志目录：`.local/issue-10/review/gates/`；汇总 `gates/summary.log`（`started=2026-12-11T02:36:54Z` / `finished=2026-12-11T02:37:07Z`，`head=fe29a004bffed69c8fb93c49fd199d13afe3d3bf`）。

| 命令 | 退出码 | 复核者实测关键数字 | 与 result.md 是否一致 |
|---|---:|---|---|
| `pnpm typecheck` | 0 | 4 个 tsconfig 全通过 | 一致 |
| `pnpm build` | 0 | 三个包 `tsc -p *.build.json` 全通过 | 一致 |
| `pnpm test` | 0 | `Test Files 58 passed (58)`、`Tests 1892 passed (1892)` | **一致**（58 / 1892） |
| `pnpm test:coverage` | 0 | `All files` Stmts **98.56** / Branch **95.24** / Funcs **100** / Lines **99.2**（阈值 90 全项通过） | **一致**（逐项同值，coverage 口径未变） |
| `pnpm smoke` | 0 | ao-core 导出 26 项；上游 7 + 运行态 8 工具 stdio 往返；CLI 四路退出码 | 一致 |
| `pnpm check` | 0 | typecheck + build + coverage + smoke 串联全绿 | 一致 |
| `verify_dda_contract.py --contract .local/issue-10/synthetic-dda-contract.json` | 0 | `result: PASS`、`contract_version 1.0.1`、`available_assets 18`、`rejection_cases 5` | **一致** |
| `verify_repository_boundary.py` | 0 | `result: PASS`、`scanned_files 6170`、`scanned_dirs 1190`、`violations 0`、`local_data_files []`、`findings []`、自检 7 规则全检出 | **一致**（6170 / 0） |
| `python3 -m compileall -q src tests` | 0 | 无输出 | 一致 |
| `node skills/drill/run-drill.mjs` | 0 | **6/6 场景 PASS，36 步骤 / 150 断言**；逐场景 6/24、7/27、4/18、3/17、9/27、7/37 | **一致** |
| 数据文件扫描（`*.db/*.sqlite*/*.duckdb/*.csv/*.sql/*.parquet/*.xlsx/*.jsonl`，排除 node_modules/.git/.local/dist/__pycache__） | — | `data-scan-hits:0` | 一致 |
| 本机路径 / `mcp__` 扫描（`.pi/`、`skills/`） | — | 12 行命中，**逐行核实全部为守卫本身**：`/Users/`·`/private/`·`/home/` 字面量只出现在 `skills/pi-skills.test.ts:294,593,617` 与 `skills/drill/scenarios.test.ts:438,475` 的守卫数组；`mcp__` 只出现在两个测试文件的 `includes('mcp__')` 守卫、其注释、以及 `skills/README.md:68` 对该守卫的描述文字。**6 个 `SKILL.md`、`.pi/mcp.json`、`scenarios.json`、`run-drill.mjs` 本体 0 处** | **一致**（作者称「2 文件 5 处」指路径字面量，复核者核实准确） |
| 官方 Pi 只读验证（复核者复跑，D3 范围） | `PI_EXIT:1` | `upstream-readonly-mcp: connected, 7 tools (direct, project)`、`ao-runtime-mcp: connected, 8 tools (direct, project)`，15 工具名与 `@ao/mcp` 导出逐字一致；本次运行中**唯一** `failed` 项为本机用户级 `sqlite: failed (codemode, global)`（`AttributeError: 'Server' object has no attribute 'list_resources'`）→ 整体退出码 1 的归因**经复核者独立复现证实**。第二次运行（`env -u` 两个变量）：两个 AO server 均 `failed` 并给出显式配置错误，`PI_EXIT_UNSET:1`。临时契约与运行库建在 `$TMPDIR/ao-review-pi-*`（**仓库工作树之外**），跑完 `temp_removed=yes`，复核者 `ls` 确认无残留 | 一致 |
| 残留检查 | — | `${TMPDIR}/ao-drill-*` 无残留；`ps` 无 `ao-runtime-mcp` / `upstream-readonly-mcp` / `run-drill` 残留进程 | 一致 |

**证据一致性结论：result.md §5 / §9 / §10 的全部数字与复核者独立实测逐项吻合，未发现任何对不上的数字或状态词。** 状态词使用亦合规：AC1–AC4 记 `PASS`，真实 DDA 契约记 `NOT_RUN`，自然语言路由记 `NOT_PROVED`，M7 路径 A 成功预测记 `NOT_RUN`，无「未运行写成 PASS」情形；合成演练结果未被表述为真实业务验收（`scenarios.json:5` `dataPolicy` 与 `result.md §6-3/§7` 均显式声明）。

---

## 六、变异测试与破坏性断言（复核者亲自执行，不采信作者证据）

**隔离副本**：`tar --exclude=./.git --exclude=./.local --exclude=./.qoder` 复制到 `.local/issue-10/review/scratch/repo`（118 MB，含 `node_modules`）。副本内基线先行确认为绿：`skills/pi-skills.test.ts` 101 passed（exit 0）、`skills/drill/scenarios.test.ts` 14 passed（exit 0）、`node skills/drill/run-drill.mjs` 6/6 PASS（exit 0）。
**Harness**：`.local/issue-10/review/mutate.py`、`mutate2.py`；逐变异日志 `mutations/logs/M*.log`；结果 `mutations/results.json`、`results2.json`。
**还原纪律**：每次变异前 `shutil.copy2` 做文件字节备份（`.revbak`），跑完立即还原并比对 SHA-256；**全程未使用任何 git 写命令**（含 `git checkout`）。

| ID | 变异文件 | 改了什么 | 观察到的结果 | 判定 |
|---|---|---|---|---|
| M01 | `.pi/mcp.json` | `exposure: "direct"` → `"codemode"`（2 处） | `AssertionError: expected 'codemode' to be 'direct'`，exit 1 | KILLED |
| M02 | `.pi/mcp.json` | `args` → PRD §4.4 的 `dist/ao-runtime-server.js`（不存在） | `pi-skills.test.ts` exit 1（args 必须等于 `package.json` 的 `bin`） | KILLED |
| M03 | `.pi/mcp.json` | env 加回 `AO_EXTERNAL_MODEL_ENDPOINT` | `AssertionError: 不得包含未生效变量 AO_EXTERNAL_MODEL_ENDPOINT`，exit 1 | KILLED |
| M04 | `.pi/mcp.json` | 上游 `args` → `dist/bin/does-not-exist.js` | 演练启动前预检 `FAIL: .pi/mcp.json 不可用于启动：构建产物不存在`，exit 1 | KILLED |
| M05 | `skills/ao-copilot/SKILL.md` | 工具链删掉 `doa_validate_shacl` 一行（15→14） | exit 1（`ao-copilot` 必须列全 15 + 合计覆盖 15） | KILLED |
| M06 | `skills/ao-audience-pls/SKILL.md` | 恢复动作 `SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE` → 截短 | `Fail-Closed 小节出现未知大写标识`，exit 1 | KILLED |
| M07 | `skills/ao-merchandise-plan/SKILL.md` | `≥10` → `≥5`（4 处，Q4 理由门槛放宽） | exit 1（人工必停 ② 缺 `≥10` token） | KILLED |
| M08 | `skills/ao-reputation-governance/SKILL.md` | `GovernanceProposalCard` → `GovernanceCard` | exit 1（人工必停 ④ token 缺失） | KILLED |
| M09 | `skills/ao-product-fabe/SKILL.md` | 工具名写成 `mcp__ao-runtime-mcp__ao_draft_and_approve_e0` | exit 1（不得出现 `mcp__` 前缀字面量） | KILLED |
| M10 | `skills/ao-copilot/SKILL.md` | 「绝不代人拍板」→「尽量不代人拍板」（2 处） | exit 1（总控必须明写绝不代人拍板） | KILLED |
| M11 | `skills/README.md` | `project trust` → `project believe` | harness 报锚点计数不符（实际 2 处 ≠ 期望 1 处），**自动还原、未产生任何有效变异**；由 M11b 重做 | HARNESS_ERROR（已修正） |
| M11b | `skills/README.md` | `project trust` → `project believe`（2 处） | exit 1（README 必须说明 `.pi/mcp.json` 生效前提） | KILLED |
| M12 | `skills/drill/scenarios.json` | S1 指令末尾加「吧」 | `S1 指令必须逐字等于 Demo 原文`，exit 1 | KILLED |
| M13 | `skills/drill/scenarios.json` | 删掉 S3 `s3-q4-released` 的 `humanStop: "②"` | `humanStops 字段与步骤标记必须一致: expected [] to deeply equal ['②']`，exit 1 | KILLED |
| M14 | `skills/drill/scenarios.json` | `PROD-SYN-26Q4-303` → `PROD-REAL-26Q4-303`（8 处） | `非合成 id：PROD-REAL-26Q4-303`，exit 1 | KILLED |
| M15 | `skills/drill/scenarios.json` | `s3-discount` 的 server 改为 `upstream-readonly-mcp` | `server 归属错误`，exit 1 | KILLED |
| M16 | `skills/drill/run-drill.mjs` | `spawn(entry.command` → `spawn(process.execPath` | `运行器必须原样使用配置里的 command`，exit 1 | KILLED |
| M17 | `skills/drill/scenarios.json` | S5 新增步骤期望码 `M7_EXTERNAL_MODEL_UNAVAILABLE` → `M7_EXTERNAL_MODEL_REQUIRED` | 演练 `S5 FAIL：错误码 M7_EXTERNAL_MODEL_UNAVAILABLE ≠ M7_EXTERNAL_MODEL_REQUIRED`，5/6 PASS，exit 1（**独立复现作者的负控结论**） | KILLED |
| M18 | `skills/drill/scenarios.json` | S5 `data.buyer_uv` 期望 2650 → 2651 | `equal data.buyer_uv: 实际 2650 ≠ 期望 2651`，exit 1 | KILLED |
| M19 | `skills/drill/scenarios.json` | S4 `size_shortage_detected` 期望 true → false | `实际 true ≠ 期望 false`，exit 1 | KILLED |
| M20 | `skills/drill/scenarios.json` | S6 `s6-201` 期望码 `CLUSTERING_GATE_UNMET` → `UNSUPPORTED_ENTITY` | `failClosed: 错误码 CLUSTERING_GATE_UNMET ≠ UNSUPPORTED_ENTITY`，exit 1 | KILLED |
| M21 | `skills/drill/scenarios.json` | S2 工单号正则 `^CG-\d{4}-\d{5}$` → `^CG-\d{4}-\d{4}$` | S2 FAIL，5/6 PASS，exit 1 | KILLED |
| M22 | `skills/drill/scenarios.json` | S4 `sumApprox.tolerance` 0.0005 → 0.5（放宽 1000 倍） | 演练仍 6/6 PASS，exit 0 —— 实际和 0.64 与目标 16/25=0.64 **精确相等**，故放宽容差在当前数据点不被察觉 | **SURVIVED** |
| M23 | `packages/ao-mcp/dist/server.js`（副本） | `toErrorResult` 补 `structuredContent`（等价于服务端破坏 R1） | 演练 3 个场景 FAIL：`失败结果不得携带 structuredContent（R1）`，1/6 PASS，exit 1 | KILLED |
| M24 | `packages/ao-mcp/dist/runtime/tools.js`（副本） | 成功 `structuredContent: envelope.data` → `envelope`（破坏 R2） | 演练多场景 FAIL：`structuredContent 必须等于信封 data（R2）`，0/6 PASS，exit 1 | KILLED |
| M25 | `skills/drill/scenarios.json` | S4 `sumApprox.paths` 删掉 `data.quadrant_mix.Q4` | `sumApprox: 和 0.560000 ≠ 16/25=0.640000（容差 0.0005）`，exit 1 → **证明和断言本身是紧的，M22 存活只反映容差值未被钉住** | KILLED |
| M26 | `skills/ao-content-workorder/SKILL.md` | frontmatter `name` 改为 `ao-content-work-order` | `expected 'ao-content-work-order' to be 'ao-content-workorder'`，exit 1 | KILLED |

**汇总：27 条变异条目 → 26 条有效执行（M11 为 harness 锚点错误，自动还原后由 M11b 重做）；25 KILLED / 1 SURVIVED（M22）/ 0 harness 遗留。全部 26 条 `restored=true`（SHA-256 逐字节一致）。**

**另做 2 条破坏性探针（同样已还原并 SHA 校验）**：

| 探针 | 做法 | 观察 | 用途 |
|---|---|---|---|
| P-RED | 副本内移出 `scenarios.json` + `run-drill.mjs` 后跑 `scenarios.test.ts` | **exit 1**、`13 failed | 1 passed (14)`、24 处「断言失败：缺少」；移回后 SHA 一致 | 独立证实分段 B 的 RED 退出码（补上作者日志缺失的 `EXIT` 行） |
| P-TYPE | 副本内给 `skills/pi-skills.test.ts` 追加 `const reviewerTypeProbe: number = 'not-a-number';` | `pnpm typecheck` **exit 0**、`pnpm exec vitest run skills/pi-skills.test.ts` **exit 0**；还原后 SHA 一致 | 独立证实 result.md §6-4 的披露准确：`skills/**` 不在任何 `tsc` 门禁内（根 `tsconfig.json:6` 仅 `files: ["vitest.config.ts"]`），新增 1,096 行 TS 测试无静态类型门禁 |

**副本终态核验**：`diff -r` 副本 vs 候选工作树的 `skills/`、`.pi/`、`packages/ao-mcp/dist`、`packages/ao-core/dist`、`packages/ao-cli/dist`、`vitest.config.ts` **全部 identical**；副本内无 `*.revbak` / `*.orig` 残留；候选工作树 15/15 文件 SHA-256 与复核开始时一致（**候选从未被变异**）。

---

## 七、发现（分级）

### F-*（阻断项）

**无。** 未发现阻断性缺陷。依据：四条 AC 全部经复核者独立取证成立；三基准矩阵无「不符」；26 条变异 25 KILLED（含从服务端侧破坏 R1/R2 的 M23/M24，证明演练不是空转）；10 项门禁 + AO 三项固定检查退出码全 0；官方 Pi 只读验证由复核者独立复现；硬约束全部成立（第八节）；候选复核前后零漂移、`HEAD` 未变、无残留进程与临时目录。

### 应修（3 条）

- **F-1（应修 · 规格侧，须 PM 裁定）· 冻结 spec §5.7 S4 的验收措辞与内核语义矛盾，且无任何测试钉住该措辞**
  - 位置：`openspec/changes/ao-pi-skills-mcp-template/spec.md:130`（S4 关键断言写「`quadrant_mix` 和为 1」）；内核真源 `packages/ao-core/src/m4/health.ts:121-127`（`quadrantMix` 每项 = `roundRatio(counts.X, targetSlots)`，故和恒为 `selected_count / target_slots_k`）；内核自测 `packages/ao-core/src/m4/optimize.test.ts:256,422,445,1059` 亦按此断言。
  - 影响：**规格缺陷而非实现缺陷**。任何正确实现都不可能让未填满坑位的货盘 `quadrant_mix` 和为 1（本轮实测和 = 0.6400 = 16/25）。作者的处理方式正确：`scenarios.json:447-459` 用 `sumApprox` + `numeratorPath: data.selected_count` / `denominatorPath: data.target_slots_k` + `tolerance: 0.0005` 断言内核真实不变量，**没有**为了让 spec 字面成立而弱化或篡改内核，也未擅自修改已确认的 spec，而是在 result.md §6-8 / §7 / §9.5-3 三处披露并提请 PM 修正。复核者以变异 M25 独立证明该断言真实收紧（少算一个象限 → 0.56 ≠ 0.64 → 演练 FAIL）。
  - 建议：PM-Agent 修正 spec §5.7 S4 措辞为「`quadrant_mix` 各项 ∈ [0,1] 且和 = `selected_count / target_slots_k`（容差 ≤ 0.0005）」，并在修正后回填本变更目录；**不要**反过来要求演练去凑「和为 1」。

- **F-2（应修 · 门禁范围，须 PM 授权后才能修）· `skills/**` 的 1,096 行新增 TypeScript 测试无任何静态类型门禁**
  - 位置：`tsconfig.json:6`（`files: ["vitest.config.ts"]`）、`vitest.config.ts:13`（`include` 新增 `skills/**/*.test.ts`，但 `tsc` 不覆盖）。
  - 影响：复核者以探针 P-TYPE 实测——在 `skills/pi-skills.test.ts` 里塞入 `const x: number = 'not-a-number'` 这种一眼可见的类型错误，`pnpm typecheck` 与 `pnpm test` **都退出 0**。也就是说 D4 授权把 `skills/**` 纳入 `test.include` 之后，这些文件只被 esbuild 剥类型执行、从不被类型检查。今天不构成产品缺陷（101 + 14 用例真实运行、26 条变异中 12 条由这两个文件杀死，断言行为已被证明有效），但后续任何人改这两个测试文件时，类型层面的错误（例如误用 `any`、导入类型不匹配导致断言退化为恒真）不会被任何门禁拦住。
  - 建议：本轮**不由执行方修**（`tsconfig*.json` 明确在 spec §3「不做」清单内，越界修改会破坏授权边界）。请 PM-Agent 裁定：或授权后续 Issue 把 `skills/**/*.ts` 纳入某个 `tsconfig`（并保持 `pnpm typecheck` 串联），或在 result.md / 工程规范中显式登记「`skills/**` 无类型门禁」为已接受限制。作者已在 result.md §6-4 主动披露并提请裁定，处置得当。

- **F-3（应修 · 证据完整性）· 分段 B 的两份 RED 日志都没有留存退出码，result.md 却对第二份写了「退出码 1」**
  - 位置：`.local/issue-10/red/drill.red.log`、`.local/issue-10/red/drill.red2.log`（两份均无 `EXIT:` 行）；`openspec/changes/ao-pi-skills-mcp-template/result.md:63`（「本轮复核 RED…**退出码 1**」）。
  - 影响：spec §7-1 明确要求「退出码以 `> log 2>&1; echo $?` 取得，不取管道状态」。作者对第一份日志如实写了「未留存退出码」，对第二份却给出了退出码结论而未把 `echo "EXIT:$?"` 落进日志——证据与结论之间存在一处未闭合的缝。复核者已用探针 P-RED 独立复现并留下带 `REVIEWER_RED_EXIT:1` 的日志（`mutations/logs/reviewer-red.log`），**结论本身成立**，故不升级为阻断。
  - 建议：在 result.md §4.2 补一句「复核者独立复现日志：`.local/issue-10/review/mutations/logs/reviewer-red.log`（含 `REVIEWER_RED_EXIT:1`）」，或把作者复跑时的退出码补写进 `drill.red2.log`；后续 RED 一律把 `EXIT:$?` 落进同一份日志。

### 建议（5 条，非阻断）

- **S-1（建议）· 6 个 `SKILL.md` 正文里的门禁阈值数字是内核规则常量的第二份副本，且无测试钉住**
  - 位置：`skills/ao-merchandise-plan/SKILL.md:31-32`（≥10 字）、`:44`（7.0 折 / 不低于 0.70）、`:45`（2,000）、`skills/ao-content-workorder/SKILL.md:33-34`（30 条 / 0.70）、`skills/ao-copilot/SKILL.md:55-58`、`skills/ao-product-fabe/SKILL.md:34`（30 条）；内核真源 `packages/ao-core/src/m3/rules.ts:13`（`q4MinReasonChars: 10`）、`packages/ao-core/src/m7/rules.ts:24`（`minBuyerUv: 2000`）、`packages/ao-core/src/m2/rules.ts:2`（`e1ReadyMinReviewCount: 30`）、`packages/ao-core/src/m6/rules.ts:2`（`minDays: 14, minReviews: 20`）。
  - 现状：复核者逐个比对，**今天全部一致**；且这些数字是「解释门禁」而非「计算门禁」，各 Skill 的 `## 边界与禁止` 都明写不手算、不绕过、以工具返回为准，不构成 spec §3 禁止的「把硬算分/门禁逻辑写进 Prompt 替代 `@ao/core`」。
  - 影响：内核阈值一旦调整，Skill 正文会静默漂移，模型可能据此向用户报出过期门槛。`skills/pi-skills.test.ts` 已把 7 个错误码与 7 条恢复动作钉到 `@ao/core`，但没有把这几个数字钉到 `M*_RULES`。
  - 建议：二选一——① 增一条静态断言，从 `@ao/core` 导入 `M3_RULES` / `M7_RULES` / `M2_RULES` 并把阈值数字与 Skill 正文比对；② 或把正文改成「以工具返回的 `min_reason_chars` / `required_uv` / `discount_floor_applied` 为准」，去掉硬数字。
  - 附带一点：`DISCOUNT_BELOW_70` 的正文写「调整至不低于 0.70 后重试」，但内核实际用的是**逐商品**的 `discount_floor_applied`（`packages/ao-core/src/m3/eval-map.ts:134-153`：有货品倍率时为 `null`，此时折率 < 1 走 `M3_MARGIN_FLOOR_UNAVAILABLE` 而不是 `DISCOUNT_BELOW_70`）。0.70 只对「上市前仅 F」轨恒成立，与 Issue #9 复核记录的偏差 4 同源。建议正文补一句「底线以工具返回的 `discount_floor_applied` 为准」。

- **S-2（建议）· `sumApprox` 的 `tolerance` 值本身没有被任何断言钉住（M22 存活的根因）**
  - 位置：`skills/drill/scenarios.json:458`（`"tolerance": 0.0005`）；`skills/drill/scenarios.test.ts:83-106`（白名单只校验 `kind`，对 `tolerance` 无上界断言）。
  - 影响：把容差从 0.0005 放宽到 0.5，演练仍全绿（M22 SURVIVED）。M25 已证明和断言在当前容差下是紧的（少算一个象限立刻 FAIL），所以今天的判别力没问题；风险在于**将来**有人放宽容差不会被发现。
  - 建议：在 `skills/drill/scenarios.test.ts` 增一条断言——凡 `kind === 'sumApprox'` 必须有 `tolerance` 且 `tolerance <= 0.001`；顺带可断言 `ASSERTION_KINDS` 与 `run-drill.mjs` 里 `case '...'` 集合完全相等（见 S-3）。

- **S-3（建议）· 断言种类白名单与运行器实现是「人工保持同步」，缺一条自动 parity 断言**
  - 位置：`skills/drill/scenarios.test.ts:83-106`（注释写「与 `run-drill.mjs` 实现一一对应」）vs `skills/drill/run-drill.mjs:374-606`（22 个 `case`）。
  - 现状：复核者脚本比对结果为**完全 1:1（22 = 22，双向差集为空）**，`scenarios.json` 实用 21 种，仅 `notEqual` 未被任何步骤使用。
  - 影响：低。若将来给运行器加了新 `case` 却忘了进白名单，声明文件就用不上它；若白名单留了运行器没有的种类，演练会 `未实现的断言种类` 直接失败（Fail-Closed，不会静默）。
  - 建议：把这条 parity 变成断言（读 `run-drill.mjs` 源码正则提取 `case '...'` 与白名单比对），并顺手清理或用起来 `notEqual`。

- **S-4（建议）· PRD §3.2 / §5.3 的非必停渲染卡未在 Skill 正文点名**
  - 位置：PRD `docs/prd/ao-workbench-v2-agent-spec.md:913-917`、`:1126-1134` 列出 `AssortmentHealthCard`（M4 红灯）、`WorkOrderCard`（M5 签发成功）、`AudienceGateCard`（M1）、`DualTrackDeviationCard`（M7 偏差）；交付的 `skills/ao-merchandise-plan/SKILL.md`、`skills/ao-content-workorder/SKILL.md`、`skills/ao-audience-pls/SKILL.md` 只点名了 4 类必停卡（`E0ApprovalCard`/`Q4InterceptCard`/`TransferAuditCard`/`E1EvolutionCard`/`GovernanceProposalCard`）。
  - 影响：低。本变更 spec §5.3/§5.4 只要求承接 4 类必停与 6 个固定小节，未要求列全渲染卡；卡片渲染本体属前端壳（后续 Issue），且 `packages/ao-host/` 明确不在本轮范围。
  - 建议：若希望模型在拿到 M4 红灯 / M5 工单结果时更稳定地提示「渲染哪张卡」，可在对应 Skill 的 `## 输出口径` 补一句卡名；否则维持现状并在 PRD 同步时说明「非必停卡由前端壳负责，Skill 不点名」。

- **S-5（建议）· `skills/drill/run-drill.mjs` 与 `packages/ao-mcp/scripts/smoke.mjs` 各自实现了一份最小 stdio JSON-RPC 客户端**
  - 位置：`skills/drill/run-drill.mjs:97-234`（`startClient`/`request`/`stopClient`/行分帧）vs `packages/ao-mcp/scripts/smoke.mjs:34-160`（同构逻辑）。
  - 影响：低，且是**规格要求的必然结果**——spec §5.6 明令演练运行器不新增 npm 依赖、不引 `@modelcontextprotocol/sdk` 到 `skills/`；两者还有一处刻意差异：smoke 用 `process.execPath`，演练必须用 `.pi/mcp.json` 里的 `command`（`scenarios.test.ts:473-474` 永久钉住，变异 M16 有效），否则就验证不到模板本身。
  - 建议：本轮不动。若将来出现第三份 stdio 客户端，再由 PM 授权把共享 harness 提到某个包内（会跨越本轮授权边界，不宜现在做）。

---

## 八、硬约束核对（AGENTS.md 1–8 / 工程规范 §7）

| 约束 | 复核者独立取得的证据 | 结论 |
|---|---|---|
| 1 真实业务数据不出网、不入 Git／CI；AO 不保存原始导出 / DuckDB / 清洗产物 | 数据文件扫描 `data-scan-hits:0`；`verify_repository_boundary.py` → `local_data_files []`、`findings []`、`violations 0`；`scenarios.json` 全文 id 均含 `SYN`（守卫 + 变异 M14 有效）；演练运行库与合成契约全部落 `$TMPDIR/ao-drill-*`（**仓库外**），结束 `rmSync`，复核者实测无残留；演练不出网（只 `spawn` 本地 stdio），唯一出网命令是 D3 授权的 `npx pi mcp list`（只读、未安装全局、未改 `~/.pi`） | 成立 |
| 2 单向只读依赖上游三仓、零写回 | 6 个 `SKILL.md` 的 `## 边界与禁止` 均明禁写回 / 执行上游 DDL / 代提 PR；演练 S6 对治理提案包做 `jsonNotMatches: write_back|writeback|commit_to|push_to_dda|push_to_dka|push_to_doa` 的禁止副作用断言（实测通过）；S6 上游 `dda_list_assets` 断言 `read_only=true`；`packages/ao-mcp` 未被本候选改动 | 成立 |
| 3 不重复建设上游已有能力 | 交付物只做编排 / 解释 / 渲染与本地演练，不重建底表、清洗入库、公共语义或本体；Skill 明令「不手算、不估算」，评分与门禁全部由 `@ao/core` 承担。内部代码层面的重复见 **S-5**（属规格要求的必然结果，非上游能力重复） | 成立 |
| 4 产品资产留在 AO | 4 类停顿、7 类 Fail-Closed、卡片契约、提案包导出全部在 AO 侧定义；Skill 明确「提案包只以文件或 JSON 返回」，不下沉为上游资产 | 成立 |
| 5 代理不污染标准层 | 本轮不产生任何输入代理写回；`PROXY_SCORE_DISABLED` 的恢复动作被逐字承接为「只呈现单平台原始参考画像，严禁输出跨平台融合 PLS 总分」，演练 S1 运行态断言 `cross_platform_scores=null`、`pls_code=null` | 成立 |
| 6 结果可追溯 | 演练 `envelopeOk` 断言强制 `traceability` 七键（`dda_contract_version`/`dda_snapshot_id`/`doa_contract_version`/`ao_rule_version`/`external_model_version`/`ao_code_version`/`executed_at`）全部为字符串（`run-drill.mjs:380-395`）；失败信封同样断言 `traceability` 存在（`:412-415`）；`.pi/mcp.json` 的 `description` 记录了两个 server 的职责与 env 语义 | 成立 |
| 7 自研 Agent 四原则（Host 管环境 / Agent 自主执行 / 复用官方 SDK 且不改造 / 减少人类操作） | Host 管环境：两个数据路径全部经 env 注入，模板用 `${VAR}` 插值，无硬编码路径；复用官方 SDK：`@earendil-works/pi-coding-agent` 仅以 `npx` 固定版本 1.9.1 只读运行，`package.json`/`pnpm-lock.yaml` 零改动，未改其 `dist/`、未改 `~/.pi`、未全局安装；Agent 自主执行 + 减少人类操作：4 类停顿都是「必须由人拍板」的法定红线（PRD §3.4），Skill 明禁代填 / 代批，其余环节全部工具化自动串联 | 成立 |
| 8 前台运营白话 + 克制 UI（专业口径与 7 类错误码退居折叠 / 轨迹） | 6 个 `SKILL.md` 的 `## 输出口径` 全部要求「前台先给运营白话结论，专业口径 / 公式 / 分值 / PLS 编码 / 7 类技术错误码退居折叠明细与轨迹抽屉」（`pi-skills.test.ts:306-311` 永久断言含「白话」与「折叠\|轨迹」）；本候选无 UI 代码，克制 UI 三视口门禁 N/A（见冻结基准节） | 成立 |
| `.local/` 不入 Git | `.gitignore` 含 `.local/`；`git status --porcelain` 复核前后均只有 4 条（1 修改 + 3 未跟踪目录），复核者写入的 `.local/issue-10/review/**`（gates / scratch / mutations / hold / 脚本）全部未出现在 git 视野 | 成立 |
| 无 Git 写操作 / 不关 Issue | 复核者只执行 `git status --porcelain`、`git diff HEAD`、`git rev-parse`、`git ls-files --others`；`HEAD` 复核起止均为 `fe29a00`；未 `commit`/`push`/`amend`/`rebase`/`reset`/`checkout`/`stash`，未建 PR，未关 Issue | 成立 |
| 授权边界（含 D4 唯一越界） | `git diff HEAD` 只有 `vitest.config.ts:13` 单 hunk 单行（`include` 增 `'skills/**/*.test.ts'`）；alias、`coverage.include`、`coverage.exclude`、`thresholds`、`environment` 全部未动；覆盖率数字与 Issue #9 复核记录同值（98.56/95.24/100/99.2）→ **口径确实未变** | 成立 |

---

## 九、风险接受与待 PM 裁定（单独记录，**不计入复核 PASS**）

按工程规范 §9-3「风险接受单独记录，不写成复核 PASS」，以下 4 项不由复核者裁定，均须 PM-Agent（必要时用户）决定：

1. **`exposure: "direct"` vs 官方默认 `codemode`**（spec §8-2、result.md §6-2）。取 `direct` 才能让 15 个工具直接声明给模型、Skill 才能按裸工具名编排；代价是 15 个工具全部进入模型上下文（Token 与误调用面变大）。复核者已实测官方 Pi 如实按 `direct, project` 暴露 15 工具。**若 PM 改判为 `codemode`，6 个 `SKILL.md` 的 `## 工具链` 表述与 `pi-skills.test.ts:571-577` 的断言都要同步改**，属规格变更，不应由执行方默认接受。
2. **PRD §4.4 形态 1 模板与实现不一致**（spec §8-1、result.md §6-1）。复核者独立核实：PRD 的 `dist/upstream-readonly-server.js` / `dist/ao-runtime-server.js` 确实不存在，4 个额外 env 确实无人读取。本轮按实际写是正确选择，但**PRD 尚未同步**，会持续误导后续 Issue 与外部安装者。请 PM 同步 PRD §4.4。
3. **spec §5.7 S4 `quadrant_mix` 措辞**（见 **F-1**）。规格文本与内核语义矛盾，需 PM 修正规格措辞（而非改实现或弱化断言）。
4. **`skills/**` 无 `tsc` 类型门禁**（见 **F-2**）。需 PM 授权改 `tsconfig*.json` 或正式登记为已接受限制。

另有 1 项**范围性说明**（非风险接受，仅澄清 AC1 的证明边界）：6 个 Skill 落在 `skills/ao-*/`，而官方 Pi 的项目级发现路径是 `.pi/skills/`（或 `.agents/skills/` / 用户级 `skills/`）。因此**在本仓库内官方 Pi 不会就地发现这 6 个 Skill**，需按 `skills/README.md:21-23` 的说明软链或复制。该落点与冻结基准一致（PRD §3.1 骨架、Demo `PI_SKILLS[].path` 都写 `skills/ao-*/SKILL.md`），且 spec §4 已把 `skills/README.md` 定为安装说明的落点并披露，故不构成偏差；但 AC1 的「通过 frontmatter 校验」本轮是**由校验测试 + 官方 Pi 的规范事实**证明的，**不是**由官方 Pi 实际加载这 6 个 Skill 证明的（见第十节 NOT_RUN-4）。

---

## 十、未验证项（如实标注，未以合成结果冒充）

| # | 项 | 状态 | 说明 / 复核者是否尝试 |
|---|---|---|---|
| 1 | 真实 DDA 契约兼容 | **NOT_RUN** | 复核者与作者同样只用 `@ao/mcp` 的 `SYNTHETIC_DDA_CONTRACT` 合成样本（18 公开资产 / 5 拒绝路径）。契约检查只证明结构兼容，不证明真实数据质量或业务价值。需用户当次授权真实契约路径 |
| 2 | 自然语言 → 工具路由（Skill 是否被官方 Pi 正确选中、LLM 意图识别） | **NOT_PROVED** | 需官方 Pi 会话 + 模型凭据，且 `packages/ao-host/` 属并行 Issue。D3 只授权 `mcp list`（列 server 与工具，不涉路由），复核者未越权扩展授权。AC3 的 PASS 只覆盖「模板可解析 + 两 server 可连 + 15 工具暴露 + 6 场景工具链回放」 |
| 3 | M7 路径 A 成功预测（真实外部模型接入） | **NOT_RUN** | 当前构建外部模型为 Fail-Closed 桩。复核者实测演练 S5 断言的是 `M7_EXTERNAL_MODEL_UNAVAILABLE`（message 含「不提供假预测画像」）且载荷内无 `recommendations`/`predicted_pls_code`/`predicted_portrait`/`suggested_qty`/`ledger_id`——即「显式报错、不出假画像」，**不是**成功预测。真实模型属 #16 |
| 4 | 官方 Pi 实际加载这 6 个 Skill（`skills/` 非 Pi 发现路径；D3 未授权 `mcp list` 以外的 Pi 命令） | **NOT_RUN** | 复核者只做了静态规范符合性（frontmatter 白名单 / `name` 规则 / `description` 长度与内容 / 6 小节 / 正文行数）与官方 Pi 文档事实核对，未让官方 Pi 真正加载并触发这 6 个 Skill |
| 5 | M7 双轨偏差报告有值路径 | **NOT_RUN** | 无历史路径 A 预测快照，`deviation_eval = null`、`export_deviation` → `M7_PREDICTION_HISTORY_MISSING`（演练如实断言，未编造预测值）。与 #3 同因 |
| 6 | 真实业务数据端到端与生产验收 | **NOT_RUN** | AGENTS.md「当前状态」即记为未完成；本轮全部为合成数据 |
| 7 | 前端克制 UI / 运营白话三视口门禁 | **N/A** | 本候选无前端页面或交互原型改动，门禁无适用对象（理由见「冻结基准」节）；`## 输出口径` 的白话 + 折叠要求已由静态测试与变异 M10 系列覆盖 |
| 8 | Git 交付 / 产品验收 | **NOT_RUN** | 执行方与本复核者均无 Git 写权限；产品验收由用户作出 |

---

## 十一、结论

- **代码级结论：PASS（作者侧预检口径）。**
  依据：Issue #10 四条 AC 逐条经复核者**独立取证**成立（不采信作者自测与文字总结）；三基准 + Demo 逐项矩阵**无「不符」**，3 处「偏差」中 2 处已披露且经独立核实准确、1 处为规格自身缺陷（F-1）；全量门禁 10/10 + AO 三项固定检查退出码 **0**，result.md 的全部数字（58 文件 / 1892 用例、覆盖率 98.56/95.24/100/99.2、边界 `scanned_files 6170` / `violations 0`、演练 36 步骤 / 150 断言、官方 Pi 三次运行与退出码 1 的归因）与复核者实测**逐项吻合**；**变异 26 条 25 KILLED / 1 SURVIVED**（唯一存活项 M22 已定位为「容差值未被钉住」，并由 M25 证明相关断言本身收紧有效）；TDD RED 由复核者独立复现（退出码 1）；硬约束 8 条 + 授权边界 + 无 Git 写操作全部成立；候选 15/15 文件复核前后 SHA-256 零漂移，`HEAD` 仍为 `fe29a00`。
- **不阻断但须在回执前处置的项**：**F-1**（spec §5.7 S4 措辞，须 PM 修正规格）、**F-2**（`skills/**` 无类型门禁，须 PM 授权或登记为已接受限制）、**F-3**（分段 B RED 日志缺退出码，补证据即可）。**S-1 ~ S-5** 为建议，可本轮修也可登记后续。
- **本结论不替代** PM-Agent 组织的最终独立复核、回执核验、用户产品确认或 CI。第九节 4 项风险接受 / 待裁定项与第十节 8 项未验证项**均不计入本 PASS**。
- **状态词分项**：工程检查 **PASS**（复核者独立重跑）；独立复核 **PASS（作者侧预检）**；Git 交付 **NOT_RUN**；产品验收 **NOT_RUN**。

### 复核者操作声明

- **未修改任何源文件 / 测试 / 规格 / 配置**；写入仅限本文件 `openspec/changes/ao-pi-skills-mcp-template/review.md` 与 `.local/issue-10/review/**`（`gates.sh`、`pi-verify.sh`、`mutate.py`、`mutate2.py`、`gates/`、`mutations/`、`scratch/`、`hold/`、`candidate-manifest.sha256`、`candidate-files.txt`）。
- **未执行任何 Git 写操作**：只用 `git status --porcelain` / `git diff HEAD` / `git rev-parse` / `git ls-files --others --exclude-standard`。`HEAD` 复核起止均为 `fe29a00`，`git status --porcelain` 起止均为同样 4 行。未建 PR、未关 Issue。
- **变异测试全部在隔离副本** `.local/issue-10/review/scratch/repo` 内进行，逐变异以文件字节备份还原（**未使用 `git checkout`**，避免连带还原未跟踪候选）；副本终态与候选工作树 `diff -r`（`skills/`、`.pi/`、三个包 `dist/`、`vitest.config.ts`）**全部 identical**，无 `*.revbak` / `*.orig` 残留。
- **官方 Pi 只读验证**严格按 D3 授权范围执行（固定版本 1.9.1、`npx --yes`、只 `mcp list`）：未全局安装、未改 `~/.pi`、未改造 SDK；临时契约与运行库建在 `$TMPDIR/ao-review-pi-*`（仓库工作树之外），跑完删除并实测确认（`temp_removed=yes`）。README §4 的 CLI 等价命令验证同样使用仓库外临时库并已删除。
- **收尾检查**：无 `ao-drill-*` 残留临时目录；无 `ao-runtime-mcp` / `upstream-readonly-mcp` / `run-drill` 残留子进程；候选工作树只含派发清单所列文件。
- **未打印任何密钥 / 凭据**；官方 Pi 日志只摘取 server 状态行与工具名，未复制任何 token。
