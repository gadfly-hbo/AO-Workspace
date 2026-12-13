# Issue #20 · PRD §1.4 Manifest schema 允许 `prompt_discount_floor` 为 `null`（R36 契约变更）

- Change ID：`prd-manifest-schema-prompt-floor-null`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/20
- 基线：`2743a704bc629713d93bcbf5cf6e7ba6f68ee20a`（短哈希 `2743a70`，#13 合入后 `main`；完整哈希取自 `git rev-parse`，见 §8 C6）
- 工作树：`.qoder/worktrees/issue-20-prd-manifest-schema`
- 分支：`worktree-issue-20-prd-manifest-schema`
- 冻结日期：2026-12-12
- 状态：**已确认**（用户 2026-12-10 R36 裁定；2026-12-12 开工授权；2026-12-12 实施裁定 R1–R11 经用户选项问答「全部确认」，含 R6 风险接受知悉）。
- 执行角色：工程 Agent / 执行方；只交付候选与回执，不执行 Git 写操作、不关闭 Issue。
- 用户确认原话与授权边界：
  - 2026-12-10（#7 R36 裁定，见 `openspec/changes/ao-core-m3-m4-m5-kernel/spec.md` §9.7）：就「有货品倍率且不打折时 Manifest 的折扣底线写什么」用户选择「**保持 null 并修订 schema**」——保持 `null`，并对 PRD §1.4 的 Manifest schema 走契约变更（允许 `null`）。
  - 2026-12-12（开工授权）：「**作为工程agent，领取issue20和27进行开发**」。
  - 2026-12-12（开工口径，选项问答原文）：问「SDD 硬门要求『spec 写完（UI 变更先出 Demo）停下等用户确认后开工』。本次两个 Issue 的规格正文已由 PM-Agent 发布、你今日指示『进行开发』，采用哪种开工口径？」——用户选择「**今日指示即开工授权 (Recommended)**」，该选项说明原文：「Issue 正文即已确认规格，直接实现（#27 的 A2/A3/A4 UI 小改也不单独出 Demo）；新出现的口径裁定记『实施裁定·待收口确认』」。
  - 2026-12-12（DDA 契约文件取回授权，选项问答原文）：问「两个 Issue 的验收都要求跑 verify_dda_contract.py，它需要上游 DDA 契约文件 domain-data-contract-v1.json（只在 MacBook 的 /Users/huangbo/Dev/Domain-Data-Assets/contracts/）。是否授权经 SSH 只读取回？」——用户选择「**授权只读取回 (Recommended)**」，该选项说明原文：「经 SSH 从 MacBook 只读 scp domain-data-contract-v1.json 到两个工作树的 .local/（不写对端、不入 Git），立即执行」。授权范围仅此一个文件、只读、当次有效。

## 1. 目标与边界

R36 落地：当商品已有货品倍率（`discount_floor_applied === null`）且签发折率为 `1.0` 时，内核如实输出 `prompt_discount_floor: null`（R45 ③），而 PRD §1.4 的 Manifest JSON Schema 仍把该字段钉为必填 `number`（不接受 `null`），存在契约不一致。本变更按《工程规范》§4 走正式契约变更：修订 PRD §1.4 schema、同步夹具与契约测试、记录消费方影响与双边验收。

### 1.1 冻结基线与只读核对源

- 决议来源：`openspec/changes/ao-core-m3-m4-m5-kernel/spec.md`（§5 R36、§9.5 待用户决定、§9.7 用户确认记录；R45 ③ 为 `null` 的唯一出现条件）。
- 目标文档：`docs/prd/ao-workbench-prd-v2.0.md` §1.4（Manifest JSON Schema 与合法示例）。
- 只读核对（不修改）：`packages/ao-core/src/m5/types.ts`（`M5Manifest.prompt_discount_floor: number | null`，已是目标形态）、`packages/ao-core/src/m5/issue-workorder.ts`、`packages/ao-core/src/m5/issue-workorder.test.ts`（`null` 行为已有回归）。

### 1.2 允许修改路径（Issue 授权）

- `openspec/changes/prd-manifest-schema-prompt-floor-null/**`。
- `docs/prd/ao-workbench-prd-v2.0.md`（仅 §1.4 Manifest schema 及必要版本/变更注记）。
- `docs/prd/ao-workbench-v2-agent-spec.md`（如存在对应引用需同步）。
- `packages/ao-core/src/fixtures/mock-05.ts` 及 `packages/ao-core/src/fixtures/mock-05.test.ts`（同步类型/契约测试）。

### 1.3 不做事项

- 不修改 `packages/ao-core/src/m5/` 已有业务行为与 Fail-Closed 门禁（R45 保持不变，留待 #14 替换）。
- 不修改 `docs/engineering-workflow.md`、上游 DDA/DKA/DOA 契约或冻结 UI Demo。
- 不修改 `packages/ao-mcp/`（见实施裁定 R2）。

## 2. 可观察结果

1. `docs/prd/ao-workbench-prd-v2.0.md` §1.4 的 `prompt_discount_floor` 定义调整为 `{ "type": ["number", "null"], "minimum": 0, "maximum": 1, ...语义注释 }`：非 `null` 时仍约束 `[0, 1]`；`required` 保持包含该字段（`null` 是显式取值，不是缺失）。
2. 语义边界清晰：`null` **仅**在「商品已有货品倍率、毛利红线未接入（成本红线待 #14）、且正价（折率 = 1）签发」时出现（R36 / R45 ③）；其余情形必须为 `[0, 1]` 数字。
3. `packages/ao-core/src/fixtures/mock-05.ts` 的 `Mock05Manifest` 与 `mock-05.test.ts` 契约断言与修订后 schema 一致：`0.7`（样例）、`null` 合法；`<0`、`>1`、字符串等非法取值被拒。
4. `docs/prd/ao-workbench-v2-agent-spec.md` 核对结论记录于 `result.md`（现状：无 `prompt_discount_floor` 字段级引用，预期「无需同步」；如发现引用则按 §1.2 同步）。

## 3. 兼容策略与消费方影响（双边验收）

- **向后兼容**：`number` 收宽为 `number | null`，所有既有合法实例（数字）继续合法；消费方需显式处理 `null`（字段仍必填，`null` 不等于缺失）。
- **#9（MCP 工具返回校验与 DOA 形状校验）**：① **工具返回校验不受影响**——`ao_issue_content_workorder` 的 outputSchema 对 `manifest` 只是 `{ "type": "object" }`，无字段约束（`packages/ao-mcp/src/schemas/runtime.ts`）。② **已知边界**：AO 仓内的合成 DOA 形状（`packages/ao-mcp/src/upstream/data/shacl-shapes.ts`，AO 自有的 synthetic 字面量，文件头自述其对齐源是 PRD 与 MOCK 夹具的对象形态）把 `prompt_discount_floor` 定为 `number[0,1]`，`doa_validate_shacl(ContentWorkOrder)` 会拒绝 `null` 底线的 Manifest。本变更不改它（实施裁定 R2）；现有 Skill 流程没有对已签发 Manifest 做这一步校验的环节，目前是潜在偏差而非运行故障。**上游 DOA 的实际 SHACL 状态本仓无法核实（`NOT_PROVED`）**，见 §7。
- **#12/#13（前端展示）**：`apps/ao-workbench/src/lib/cards.ts` 的 `numberOf()` 对 `null` 已安全（`null` 显示「折扣底价未提供」），无需改动；核对结论记入 `result.md`。该呈现目前没有测试钉住（#20 允许路径之外），列为转交项。
- **#14（成本红线接入后的演进）**：#14 必须替换 R45 ②；按 R45 ③ 的配套说明，接入成本红线后内核不再产出新的 `null`。schema 的 `null` 分支长期保留，因为已落盘的 Manifest 含 `null`，必须持续合法，「底线未知」也必须始终可表达。
- **双边验收**：AO 侧以本变更的 schema＋夹具＋测试为验收面；下游侧以本仓可核实的两个消费点为准——前端 `null` 呈现（源码核对）与 MCP 工具 outputSchema（无字段约束）。上游 DOA 侧是否另有 `ContentWorkOrder` SHACL 约束，本仓无法核实（`NOT_PROVED`），见 §7。

## 4. 验收矩阵

| AC-ID | Issue 验收原文（逐条） | 验证方式 |
|---|---|---|
| AC-20-1 | `openspec/changes/<change-id>/spec.md` 完整记录契约变更理由、兼容策略、受影响下游（#9/#12/#13/#14）与验收条款 | 本文档 §1–§4 逐项对照 Issue 原文 |
| AC-20-2 | `docs/prd/ao-workbench-prd-v2.0.md` §1.4 Manifest JSON Schema 允许 `prompt_discount_floor` 为 `number`（`[0, 1]`）或 `null`，且语义边界清晰 | 文档 diff ＋ 语义注释核对 |
| AC-20-3 | 针对 `prompt_discount_floor` 为 `0.7`、`null`（合法）及越界值（`<0` / `>1` / 字符串等非法）具备对应契约/夹具校验测试并 `PASS` | `mock-05.test.ts` 新增用例组（见实施裁定 R1）实跑 |
| AC-20-4 | 全仓回归与固定检查 `PASS`：`pnpm check`、`verify_repository_boundary.py`、`python3 -m compileall -q src tests`、`verify_dda_contract.py` | §5 检查计划，命令与退出码记入 `result.md` |
| AC-20-5 | 经独立只读复核 `PASS`（无阻断、无未闭环应修） | `SDD·TDD 独立复核者` 子 agent，记录于 `review.md` |

## 5. 检查计划

```bash
pnpm check                                                     # 全仓 typecheck+build+test:coverage+sdk-boundary+smoke+apps test
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-20/domain-data-contract-v1.readonly.json
```

- DDA 契约文件已获用户授权（2026-12-12 选项问答「授权只读取回」）并于 2026-12-12 只读取回：`.local/issue-20/domain-data-contract-v1.readonly.json`，SHA-256 `a858c2db2708816e7ab937c2d999e5f426515f5265e898523d32dd3364e78018`，契约版本 `1.0.2`，不入 Git。
- 文档变更另做引用完整性、一致性与范围复核（《工程规范》§5.1 文档变更条款），不造占位测试。

## 6. 实施裁定（工程 Agent 会话作出，待 PM-Agent 核验、用户可否决）

| # | 裁定 | 依据 |
|---|---|---|
| R1 | 契约/夹具校验测试落位 `mock-05.test.ts`：新增用例组从 `docs/prd/ao-workbench-prd-v2.0.md` 提取 §1.4 Manifest JSON Schema（定位含 `"title": "AOContentWorkOrderManifest"` 的 ```json 代码块并 `JSON.parse`），对 `prompt_discount_floor` 定义实测：`0.7` / `0` / `1` / `null` 合法，`-0.1` / `1.4` / `'0.7'` / `true` 非法；并断言 `manifest_sample`（`0.7`）与修订后 schema 一致。不引入新依赖（不加 ajv，手写该字段的最小校验器，校验规则取自解析出的 schema 定义而非硬编码） | AC-20-3 要求「对应契约/夹具校验测试」；把**文档 schema 本身**纳入测试可防文档与夹具再度漂移（R36 的教训） |
| R2 | `packages/ao-mcp/` 不在 Issue 允许路径内：`shacl-shapes.ts` 的 `ContentWorkOrder` 形状与 `synthetic.test.ts` 保持原样；其与修订后 schema 的不一致记为**已知边界＋后续事项**（见 §3、§7），由 PM-Agent 决定后续路径 | Issue「允许修改路径」为闭合清单，不越权。（依据更正见 §8 C2：原文写「DOA 形状镜像应随上游演进，AO 不得单方面放水」，把 AO 自有的合成字面量误当成了上游契约） |
| R3 | `mock-05.ts` 的 `Mock05Manifest.prompt_discount_floor` 类型由 `number` 收宽为 `number \| null`，与修订后契约对齐；`manifest_sample` 保持 `0.7`（红线存在时的样例），`null` 形态由测试用例覆盖 | Issue 第 3 条「确保示例与契约断言与修订后的 schema 一致」 |
| R4 | 语义注释双落点：schema 内 `prompt_discount_floor` 属性加 `"$comment"`（JSON Schema 合法字段），代码块后正文补一段白话语义说明＋变更注记（注明 R36、2026-12-10 用户裁定原话、2026-12-12 契约变更） | Issue 第 2 条「补充语义注释说明 null 仅在…时出现」；JSON 本身不支持注释，`$comment`＋正文说明兼顾机器可读与人读 |
| R5 | `docs/prd/ao-workbench-v2-agent-spec.md` 判定「无需同步」需实现者源码复核确认后才写入 `result.md`（主会话 2026-12-12 初查全文件无 `prompt_discount_floor` 字段级引用） | 记录里写「已处理」之前，先确认对应动作真的做完了 |

## 7. 未决问题与后续事项（交 PM-Agent 定归属）

- **AO 仓内合成 DOA 形状与修订后 schema 不一致**：`packages/ao-mcp/src/upstream/data/shacl-shapes.ts` 的 `ContentWorkOrder` 仍为 `number[0,1]`，`doa_validate_shacl(ContentWorkOrder)` 拒绝 `null` 底线的 Manifest。后续路径（互不排斥）：
  1. AO 侧另起 Issue，把合成形状放宽为 `number | null` 并同步 `synthetic.test.ts`；
  2. 维持现状，并在下一次给 DOA 的分发单里带上「`ContentWorkOrder` 的 `prompt_discount_floor` 须允许 `null`」的要求；
  3. 先核实上游 DOA 仓的实际状态，再定 1 或 2。
- **上游 DOA 是否已有 `ContentWorkOrder` SHACL 及其类型**：`NOT_PROVED`——本仓没有上游 DOA 的工件，核实需要对上游仓的只读访问授权。
- **代码注释里的 PRD 行号引用**：本变更在 PRD 插入注记后行号下移 14 行，范围外 6 处行号引用连带失实（`mock-07.ts` 1 处、`mock-07.test.ts` 3 处、`runtime/ledgers.ts` 1 处、`runtime/ledgers.test.ts` 1 处），不在本 Issue 允许路径，逐处清单与现行行号见 `result.md` §7 第 1 条。

## 8. 更正记录（第 1 轮独立复核后，2026-12-12）

第 1 轮独立复核（见 [review.md](review.md)）判应修 2 项，其中 F2 指向本规格自己的事实表述。下列更正由工程 Agent 会话作出，**待 PM-Agent 核验、用户可否决**；只改事实表述与措辞，不改用户已确认的 R36 决定（「保持 null 并修订 schema」）、schema 形状与本规格 §4 的验收条目。

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C1 | §3 的 #9 与「双边验收」两条、§7 | 把 `packages/ao-mcp` 里的形状称作「上游 DOA 侧 `ContentWorkOrder` SHACL」，并写「上游 Domain-Ontology-Assets 拥有 SHACL 刚性约束」「保持 `number` 现状」 | 改为「AO 仓内的合成 DOA 形状仍为 `number`」；上游 DOA 的实际状态记 `NOT_PROVED` | 复核 F2：`shacl-shapes.ts` 文件头自述「合成 DOA SHACL 形状数据（synthetic，声明式字面量）」、对齐源是 PRD；全仓没有上游 DOA 的工件 |
| C2 | §6 R2 的依据 | 「DOA 形状镜像应随上游演进，AO 不得单方面放水」 | 依据只保留「允许修改路径为闭合清单，不越权」；后续路径改为 §7 的三条可执行项 | 同上：R2「不改」的裁定不变，变的是理由 |
| C3 | §3 的 #14 一条 | 「接入后 `null` 的出现条件收窄为『红线仍未接入时的正价签发』」 | 「接入后内核不再产出新的 `null`；分支长期保留，因为已落盘的 Manifest 含 `null`」 | 复核意见 8：接入之后不再有「未接入」，原句逻辑不通 |
| C4 | §3 的 #9 一条 | 未写 Issue 点名的「MCP 工具返回校验」结论 | 补「工具 outputSchema 对 `manifest` 无字段约束，返回校验不受影响」 | 复核 B9 |
| C5 | 头部 | 无显式状态行；开工口径与取文件授权只记了选项标签 | 补状态行；补引两次选项问答的问句、选项标签与说明原文 | 复核 B11，及复核者对「SDD 硬门确认记录」无法核对选项原文的 `NOT_PROVED` |

### 8.1 第 2 轮独立复核后的更正（2026-12-12）

第 2 轮独立复核（全量档）结论 FAIL（阻断 0／应修 3／建议 4）。应修 3 项都在记录文件里，其中与本规格有关的 2 项如下；另 1 项（`result.md` 重写时丢了 agent-spec 核对结论）记在 `result.md` §8。本小节同样不改用户已确认的 R36 决定、schema 形状与 §4 的验收条目。

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C6 | 头部基线行 | `2743a70fe5b1b4044f1ba0d18c746c7458f8059b`——这串「完整哈希」是起草时在 7 位短哈希后面手工续写的，仓内并不存在 | `2743a704bc629713d93bcbf5cf6e7ba6f68ee20a`，取自 `git rev-parse 2743a70` | 复核 N3：`git rev-parse --verify` 对原串报 `Needed a single revision`；工程 Agent 会话复算一致 |
| C7 | §7 最后一条 | 「范围外 5 处」；「清单见 `result.md` §1.7」（指针悬空，现行 `result.md` 没有 §1.7） | 「范围外 6 处」；指针改为 `result.md` §7 第 1 条 | 复核 N1、N4：漏了 `mock-07.test.ts:151`「按 PRD 682 行公式」，起草时的全仓扫描正则没覆盖「数字＋行」的写法 |
