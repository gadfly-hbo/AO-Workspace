# AO Phase 3 · 6 个标准 Pi Skill 包与 `.pi/mcp.json` 插件分发模板

- 日期：2026-12-11
- 状态：**已确认**（用户 2026-12-11 逐项确认 D1–D4，见第 0 节；需求本体以 Issue #10 为冻结来源）
- 关联 Issue：[#10](https://github.com/gadfly-hbo/AO-Workspace/issues/10)（`Refs #10`，**禁用** `Closes #10` / `Fixes #10`）
- 基线：`fe29a00`（`main`）；工作树 `.qoder/worktrees/issue-10-pi-skills`；分支 `worktree-issue-10-pi-skills`
- 执行角色：**工程 Agent（执行方）**。交付到回执为止；核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。本会话无 Git 写权限（零提交、不推送、不开 PR、不关单）。
- 上游依据：`docs/prd/ao-workbench-v2-agent-spec.md` 第 3 章（§3.1–§3.4）、§4.4 形态 1、§2.3–§2.6；`openspec/changes/ao-cli-dual-mcp/result.md`「下游注意事项（交 #10–#16）」

## 0. 确认原话（用户，2026-12-11）

针对开工前 4 个决策点，用户逐项选择（选项问答）：

- **D1 演练场景集合** = 「按 6 个全做（推荐）」——冻结 Demo 实际有 6 个「一句话闭环」场景，规格书与 Issue 写「5 个」；按 6 个全做，6 ≥ 5，回执如实说明。
- **D2 `.pi/mcp.json` 写法** = 「按实际修正（推荐）」——指向实际构建产物、只保留实际生效的 env，偏差写进 spec/result 并提请 PM 同步 PRD §4.4。
- **D3 AC3 演练验证口径** = 「授权 npx 只读验证（推荐）」——用 npx 固定版本运行官方 `pi mcp list`，只读连接本地两个 stdio server；不全局安装、不改造三方 SDK；同时保留自建 stdio 回放做门禁断言。
- **D4 Skill 校验测试落点** = 「扩 vitest include（推荐）」——授权越出 Issue「允许修改路径」修改根 `vitest.config.ts` 的 `test.include`，使 `pnpm test` 覆盖 `skills/**/*.test.ts`。

用户另于 2026-12-11 确认「领取 Issue #10」并同意在 GitHub 上标注认领（标签 `status:in-progress` + 认领评论）。

## 1. 目标与完整可观察结果

交付形态 1（独立 Pi 插件 / 通用 Skill + MCP 产品包）的核心编排资产，不依赖三仓协同、不改动 `packages/ao-host/`：

1. `skills/ao-copilot/SKILL.md`、`skills/ao-audience-pls/SKILL.md`、`skills/ao-product-fabe/SKILL.md`、`skills/ao-merchandise-plan/SKILL.md`、`skills/ao-content-workorder/SKILL.md`、`skills/ao-reputation-governance/SKILL.md` —— 6 个符合官方 Pi / Agent Skills 规范的 Skill 包，遵循 Progressive Disclosure（frontmatter `name` + 精炼 `description` 承载触发边界与非目标，正文仅在命中意图后加载）。
2. `.pi/mcp.json` —— 项目级双层 MCP Server 注册模板，精确指向实际构建产物与实际生效的环境变量。
3. `skills/README.md` —— 安装说明（Skill 安装位置、`.pi/mcp.json` 生效前提、环境变量、CLI 等价入口）与演练说明。
4. Skill 校验测试（`skills/**/*.test.ts`，纳入 `pnpm test`）—— frontmatter / Progressive Disclosure / 工具名引用完整性 / 4 类人工必停 / 7 类 Fail-Closed 恢复动作 / `.pi/mcp.json` 结构与一致性。
5. 端到端演练（`skills/drill/`）—— 按 `.pi/mcp.json` 真实拉起两个 stdio server，回放 6 个「一句话闭环」场景声明的工具链，断言门禁、停顿与信封；另以官方 `pi mcp list`（npx 固定版本，只读）验证配置可被官方 Pi 解析且 15 个工具暴露。

## 2. 验收条目

| ID | Issue #10 验收标准（原文） | 本变更承接 |
|---|---|---|
| `AO-P3-01` | 6 个 `SKILL.md` 均通过 frontmatter、Progressive Disclosure 与工具名引用完整性校验（全部对应 15 个真实 MCP Tool 名） | 校验测试逐项断言：目录与 frontmatter 合规、6 个固定小节齐备、工具名 token ⊆ 15 真实工具名且 15 个工具全部被覆盖、无 `mcp__` 前缀字面量 |
| `AO-P3-02` | 4 类人工必停审批节点与 7 类 Fail-Closed 恢复动作 100% 覆盖且与 `@ao/core` 错误码完全一致 | 校验测试从 `@ao/core` 导入 `FAIL_CLOSED_ERROR_CODES` / `RECOVERY_ACTIONS` / `FAIL_CLOSED_ERROR_CATALOG` 逐字比对，不硬编码副本；4 类停顿按归属 Skill 断言 + `ao-copilot` 汇总透传断言 |
| `AO-P3-03` | 使用 `.pi/mcp.json` 模板可完成 5 个「一句话闭环」场景端到端演练验证 | 演练按 **6 个**场景（D1）真实回放并逐场景断言；官方 `pi mcp list` 只读验证配置与 15 工具暴露；自然语言 → 工具路由（LLM 意图识别）不在本 Issue 可验证范围，记 `NOT_PROVED` |
| `AO-P3-04` | AO 三项固定检查 `PASS` | `verify_dda_contract.py`（合成契约样本，真实契约需用户当次授权）、`verify_repository_boundary.py`、`python3 -m compileall -q src tests` |

## 3. 范围与不做事项

**做**：

- `skills/ao-*/SKILL.md`（6 个）、`skills/README.md`、`skills/**/*.test.ts`、`skills/drill/**`
- `.pi/mcp.json`
- 根 `vitest.config.ts` 的 `test.include` 增量（**D4 授权越界**，仅此一处、不动 coverage 口径与 alias）
- `openspec/changes/ao-pi-skills-mcp-template/{spec,result,review}.md`

**不做**：

- 不修改 `packages/ao-core/**`、`packages/ao-mcp/**`、`packages/ao-cli/**`、`packages/ao-host/**`（与并行 Issue 隔离）、`contracts/**`、`docs/**`、`tests/consumer/**`、`AGENTS.md`、`.gitignore`、任何 `tsconfig*.json`、根 `package.json`；
- 不把硬算分 / 门禁逻辑写入 Prompt 替代 `@ao/core`；不在 Skill 中手算或估算任何分数；
- 不安装、不升级、不改造任何三方 SDK（含 `@earendil-works/pi-coding-agent`）；`pi mcp list` 仅以 `npx` 固定版本只读运行，不写入全局环境、不修改其 `dist/`；
- 不向 DDA / DKA / DOA 写回任何内容；不引入真实业务数据、`.sql` / `.duckdb` / `.csv` 等数据文件；
- 不执行 `git commit` / `git push` / `amend` / `rebase` / `reset`；不关闭 Issue。

## 4. 允许修改路径

- `skills/ao-*/**`（6 个 Skill 包）
- `skills/README.md`（安装与演练说明；Issue 要求「安装说明」但未指定路径，此处为路径选择，回执披露）
- `skills/**/*.test.ts`（Skill 校验测试）
- `skills/drill/**`（演练声明与运行器）
- `.pi/mcp.json`
- 根 `vitest.config.ts`（**仅** `test.include` 增量，D4 授权）
- `openspec/changes/ao-pi-skills-mcp-template/**`

## 5. 关键边界

### 5.1 官方 Pi 事实（已核对 `@earendil-works/pi-coding-agent@1.9.1` 官方文档，2026-12-11）

来源：[skills.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md)、[mcp.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md)、[configuration.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/configuration.md)、[settings.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/settings.md)

- Skill = 含 `SKILL.md` 的目录；项目级位置 `.pi/skills/`，用户级 `<agent-dir>/skills/`（默认 `~/.pi/agent/skills/`）；亦支持 `.agents/skills/`。含 `SKILL.md` 的目录被递归发现。
- frontmatter 字段：`name`、`description`（**必填**）；可选 `license`、`compatibility`、`metadata`、`allowed-tools`（Pi 解析但忽略）、`disable-model-invocation`。格式错误或缺 `description` 的 Skill **不会被加载**；名称冲突保留先发现者并告警。
- `name`：小写字母、数字、连字符；不得有首尾或连续连字符；≤ 64 字符。`description`：≤ 1024 字符。Pi 不要求 `name` 与父目录同名，但其他 Agent Skills 实现可能强制，故**必须同名**（可移植）。
- 启动时 Pi 只把每个 Skill 的 `name` + `description` + 路径注入系统提示，命中后才读取正文（Progressive Disclosure 的机制来源）。
- `.pi/mcp.json` 为项目级 MCP 配置，**仅在授予 project trust 后读取**；用户级为 `~/.pi/agent/mcp.json`。
- `mcpServers.<name>` 支持 `command`、`args`、`env`、`cwd`、`description`、`timeout`、`exposure`、`toolExposure`、`enabled`、`protocol`、`type`。`command` 是**单个可执行文件**，`args` 是参数数组（不是 shell 命令串）；相对 `cwd` 相对 session 目录解析；`env` / `headers` 的值支持 `${VAR}` 环境变量插值；server 名只允许字母、数字、`_`、`-`；非法条目被报告并跳过。
- 工具在 Pi 侧命名为 `mcp__<server>__<tool>`，非字母数字下划线字符被替换为 `_`（故 `upstream-readonly-mcp` → `mcp__upstream_readonly_mcp__*`）。
- `exposure` 默认 `codemode`（工具**不直接声明给模型**）；`direct` 才会像内置工具一样声明给模型。15 个工具属「小而高频」，本模板取 `exposure: "direct"`（D2 决策的一部分，回执披露）。
- `mcp.json` 建议带 `"$schema": "https://pi.dev/schemas/mcp.schema.json"`（编辑器校验用）。

### 5.2 工具名与 Server 名（单一真源，测试从 `@ao/mcp` 导入比对）

- 上游 7（`upstream-readonly-mcp`）：`dda_list_assets`、`dda_get_audience_portrait`、`dda_get_product_fabe_and_ops`、`dda_get_store_stock_snapshot`、`dka_lookup_benefit_vocab`、`doa_get_channel_fabe_order`、`doa_validate_shacl`
- 运行态 8（`ao-runtime-mcp`）：`ao_check_audience_and_pls`、`ao_draft_and_approve_e0`、`ao_eval_map_and_push`、`ao_optimize_assortment`、`ao_issue_content_workorder`、`ao_review_e1_and_export_proposal`、`ao_predict_channel_allocation`、`ao_audit_channel_transfer_and_eval`
- Skill 正文一律使用**裸工具名**；禁止写入 `mcp__<server>__<tool>` 前缀字面量（避免与 Pi 命名规则漂移），前缀规则只在 `ao-copilot` 用占位形式说明。

### 5.3 7 类 Fail-Closed 与 4 类人工必停（Skill 必须逐字承接，不得改写）

- 7 类错误码与标准恢复动作以 `@ao/core` 的 `FAIL_CLOSED_ERROR_CODES` / `RECOVERY_ACTIONS` / `FAIL_CLOSED_ERROR_CATALOG` 为唯一真源（`UNSUPPORTED_ENTITY`、`PROXY_SCORE_DISABLED`、`E0_NOT_APPROVED`、`Q4_INTERCEPT_REQUIRED`、`DISCOUNT_BELOW_70`、`CLUSTERING_GATE_UNMET`、`INSUFFICIENT_UV_SAMPLE`）。Skill 只能「收到错误码后按标准恢复动作解释或渲染审批卡」，**无权绕过、不得降级凑分、不得静默忽略**。
- 4 类人工必停（规格书 §3.4）：① M2 `E0` 证据人工审批（AI 草稿只能落 `ai_draft`，须人类显式 `approve`）；② M3 `Q4` 红区 ≥10 字真实业务理由（严禁 Agent 代填敷衍理由）；③ M7 跨店调拨逐条 `[采纳]` / `[驳回]`；④ M6 `E1 → V2 实证 B` 升级与三仓治理提案包导出确认（提案包仅导出文件 / JSON，严禁向三仓写入或提 PR）。
- 归属：`ao-product-fabe` 承接 ①；`ao-merchandise-plan` 承接 ②③；`ao-reputation-governance` 承接 ④；`ao-copilot` 必须汇总透传全部 4 类且**绝不代人拍板**。

### 5.4 Skill 正文固定小节（校验测试逐项断言）

每个 `SKILL.md` 正文必须依次包含 6 个小节（标题文案固定，便于机器校验）：

1. `## 何时使用`（触发条件 + **不适用**边界）
2. `## 工具链`（按调用顺序列出裸工具名与所属 server）
3. `## 人工必停审批`（无则写「本 Skill 无人工必停审批」，不得省略小节）
4. `## Fail-Closed 恢复动作`（列出本 Skill 可能收到的错误码 + 与 `@ao/core` 逐字一致的 `recovery_action`）
5. `## 输出口径`（前台运营白话；专业口径 / 公式 / 技术错误码退居折叠明细或轨迹）
6. `## 边界与禁止`（不手算分数、不绕门禁、不伪造缺失值、不写回三仓、不把硬算分逻辑写进 Prompt）

精炼上限：`description` ≤ 1024 字符（Pi 硬限）且 ≥ 20 字符；正文 ≤ 200 行。

### 5.5 `.pi/mcp.json` 约束（D2）

- 两个 server 名必须等于 `@ao/mcp` 导出的 `UPSTREAM_READONLY_MCP_SERVER_NAME` / `AO_RUNTIME_MCP_SERVER_NAME`；
- `command` 恒为 `node`；`args` 指向 `packages/ao-mcp/dist/bin/upstream-readonly-mcp.js` 与 `packages/ao-mcp/dist/bin/ao-runtime-mcp.js`（对应 `src/bin/*.ts` 必须存在）；`cwd` 为 `.`；
- `env` 只保留当前实现真正读取的变量：上游 `DDA_CONTRACT_PATH`、运行态 `AO_RUNTIME_DB_PATH`，值写 `${同名}`（Pi 支持插值）；**不得**保留 `DDA_SNAPSHOT_PATH` / `DKA_ROOT` / `DOA_ROOT` / `AO_EXTERNAL_MODEL_ENDPOINT`（当前实现不读取，保留即误导）；
- 带 `$schema`、`description`、`exposure: "direct"`；无绝对本机路径（`/Users/` 等）。
- 偏差披露：PRD §4.4 模板写的是 `dist/upstream-readonly-server.js` / `dist/ao-runtime-server.js`（实际不存在）且列出 4 个未生效 env；本变更按实际修正，**提请 PM 同步 PRD §4.4**。

### 5.6 数据与依赖边界

- 演练只用 `packages/ao-mcp` 内置合成 Provider / 合成输入束的**黄金 id**（`SHOP-SYN-KM-01`、`SHOP-SYN-CD-02`、`SHOP-SYN-GZ-04`、`ACC-SYN-DY-003`、`PROD-SYN-26Q4-001/002/011/012/013/014/201/202/203/301/302/303`、`PROD-SYN-26Q4-101…124`），零真实业务数据；
- 运行态库路径必须由 `AO_RUNTIME_DB_PATH` 注入到**仓库工作树之外**（`@ao/core` 会 Fail-Closed 拒绝树内路径）；演练使用临时目录并在结束后清理；
- 演练运行器不新增 npm 依赖（用 Node 内置 `child_process` + 原始 JSON-RPC over stdio，不引入 `@modelcontextprotocol/sdk` 到 `skills/`）；
- 不启动常驻进程；演练结束关闭全部子进程。

### 5.7 6 个演练场景（对齐冻结 Demo `SCENARIOS` s1–s6）

| # | 场景（Demo 原文指令） | 主 Skill | 关键断言 |
|---|---|---|---|
| S1 | 「帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异」 | `ao-audience-pls` | `SHOP-SYN-KM-01` → `gate_status=full` 且有 PLS；`ACC-SYN-DY-003` → `PROXY_SCORE_DISABLED`（无融合总分）；`SHOP-SYN-GZ-04` → `UNSUPPORTED_ENTITY`（阻断进入 M3）；上游 `dda_get_audience_portrait` + `doa_validate_shacl(AudiencePLS)` 可用 |
| S2 | 「帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单」 | `ao-product-fabe` → `ao-content-workorder` | 先 `ao_issue_content_workorder` → `E0_NOT_APPROVED`；`ao_draft_and_approve_e0(save_draft)` → `approval_status=ai_draft`；**人工停顿**后 `approve`（带 `reviewer_id`）→ `approved`；重试签发 → `work_order_code` 匹配 `^CG-\d{4}-\d{5}$` |
| S3 | 「把重工机能羽绒服 D08 推给昆明南屏街店做排品」 | `ao-merchandise-plan` | `SHOP-SYN-KM-01 × PROD-SYN-26Q4-014` 推 `M5` 且无理由 → `Q4_INTERCEPT_REQUIRED`；带 ≥10 字理由 → 成功且 `override_audit_id` 非空；`PROD-SYN-26Q4-012 × 0.65` → `DISCOUNT_BELOW_70`；`SHOP-SYN-GZ-04 × 011` → `UNSUPPORTED_ENTITY` 且无任何分数 |
| S4 | 「按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式」 | `ao-merchandise-plan` | `ao_optimize_assortment(SHOP-SYN-KM-01, store_normal, 25, 101…124)` → `ok`；结构不变量（`selected_count ≤ 25`、`quadrant_mix` 和为 1、`selected_items` 数量一致）；`risk_lights.size_shortage_detected=true`（合成束含断码款）；上游 `dda_get_store_stock_snapshot` 可用 |
| S5 | 「巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异」 | `ao-merchandise-plan` | `PROD-SYN-26Q4-303` `audit` → `buyer_uv ≥ 2000` + `transfer_suggestions` 全为 `pending`；**人工停顿**后 `adopt`（`ledger_id` + `decided_by`）→ `adopted`，再次 `adopt` 同一台账被拒（终态）；`PROD-SYN-26Q4-302` → `INSUFFICIENT_UV_SAMPLE` 且无匹配分 / 调拨建议；`export_deviation` 的双轨偏差报告在无历史路径 A 预测快照时为 `null`（记为已知限制，真实外部模型属 #16） |
| S6 | 「复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标」 | `ao-reputation-governance` | `PROD-SYN-26Q4-201`（上架 10 天）→ `CLUSTERING_GATE_UNMET`；`PROD-SYN-26Q4-202`（16 条评价）→ `CLUSTERING_GATE_UNMET`；`PROD-SYN-26Q4-203` → `clustering_unlocked=true`；**人工停顿**后 `adopt_v2_b`（`adopted_benefit_terms` + `approved_by`）与 `export_proposal`（`approved_by`）成功，且提案包仅以数据返回（零写回三仓） |

## 6. 交付物清单

| 路径 | 用途 |
|---|---|
| `skills/ao-copilot/SKILL.md` | 总控路由：跨模块拆解、串联下游 5 个 Skill、汇总透传 4 类停顿 |
| `skills/ao-audience-pls/SKILL.md` | M1 客群画像三平台安检与 PLS 解读 |
| `skills/ao-product-fabe/SKILL.md` | M2 商品 FABE 建档、受控 E0 起草与审批 |
| `skills/ao-merchandise-plan/SKILL.md` | M3 单款 MAP + M4 波段排品 + M7 分货 / 跨店调拨 |
| `skills/ao-content-workorder/SKILL.md` | M5 5 渠道 FABE 脚本与 `CG-xxxx` 工单签发 |
| `skills/ao-reputation-governance/SKILL.md` | M6 口碑复盘、治理提案包与 M7 偏差报告 |
| `.pi/mcp.json` | 双层 MCP 注册模板 |
| `skills/README.md` | 安装说明 + 演练说明 |
| `skills/*.test.ts`（或 `skills/**/*.test.ts`） | Skill / `.pi/mcp.json` 静态校验测试 |
| `skills/drill/**` | 6 场景声明 + stdio 回放运行器 |
| `openspec/changes/ao-pi-skills-mcp-template/{spec,result,review}.md` | 规格、结果、独立复核 |

## 7. 检查计划

1. **真实 RED**：先写校验测试与演练运行器，在 Skill / `.pi/mcp.json` 尚未存在时取得真实行为失败（非导入 / 类型 / 环境错误），日志落 `.local/issue-10/red/`（退出码以 `> log 2>&1; echo $?` 取得，不取管道状态）。
2. **GREEN**：最小实现 6 个 `SKILL.md` + `.pi/mcp.json` + `skills/README.md` + 演练声明 / 运行器，使校验测试与演练全绿。
3. **门禁**：`pnpm typecheck`、`pnpm build`、`pnpm test`（含新增 `skills/**` 用例）、`pnpm test:coverage`（门槛 90，不得因新增文件拉低口径）、`pnpm smoke`、`pnpm check`；AO 三项固定检查（契约检查用合成契约样本，真实契约需用户当次授权）；数据文件扫描 0；`/Users/` 硬编码扫描 0。
4. **演练**：在仓库外临时 `AO_RUNTIME_DB_PATH` 下运行 6 场景回放，逐场景 PASS/FAIL 与断言明细落 `.local/issue-10/logs/`；另以 `npx --yes @earendil-works/pi-coding-agent@1.9.1 mcp list`（只读）验证 `.pi/mcp.json` 可被官方 Pi 解析、两个 server 连接成功、15 个工具暴露。
5. **独立复核**：调用「SDD·TDD 独立复核者」做作者侧预检（首轮全量档，含变异测试或等价破坏性断言）；结论只记为作者侧预检，不替代 PM-Agent 最终复核。

## 8. 未决问题与需 PM 裁定项

1. **PRD §4.4 模板与实现不一致**（§5.5）：建议 PM 同步 PRD §4.4 的 `args` 路径与 env 列表。
2. **`exposure: "direct"` 的选择**：官方默认 `codemode`（工具不直接声明给模型）；本模板取 `direct` 以便 Skill 按工具名直接编排。若 PM 认为应保持默认，需同步调整 Skill 的工具调用表述。
3. **「5 个场景」与冻结 Demo 的 6 个场景不一致**（D1）：本变更按 6 个做，回执如实说明。
4. **自然语言 → 工具路由**（LLM 意图识别、Skill 是否被正确选中）不在本 Issue 可验证范围（需官方 Pi 会话 + 模型凭据，且 `packages/ao-host/` 属并行 Issue）：记 `NOT_PROVED`。
5. **M7 双轨偏差报告**：默认外部模型为 Fail-Closed 桩，无历史路径 A 预测快照时 `deviation_eval` 为 `null`；真实模型属 #16。
