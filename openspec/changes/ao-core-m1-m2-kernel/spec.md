# AO 内核 M1 + M2：客群画像安检与 PLS 融合、商品卖点 E0 反编造审批

- **change-id**：`ao-core-m1-m2-kernel`
- **日期**：2026-12-09
- **关联 Issue**：gadfly-hbo/AO-Workspace#6（Phase 1 · M1+M2）
- **状态**：已确认（用户 2026-12-09），确认原话见第 0 节。
- **规格锚点**（均已确认冻结）：v2 双模规格书 `docs/prd/ao-workbench-v2-agent-spec.md`（`35dbec0`）§2.1、§2.2、§2.5（工具 1–2）、§2.6、§3.4；v1 PRD `docs/prd/ao-workbench-prd-v2.0.md`（`e82ebfa`）§1.5、§3.1、§3.2、第 4 章 `m1.*` / `m2.*` / `m3.margin.new_product_discount_floor`、§5.6、§5.7、§5.8；原型 `docs/demo/ao-workbench-v2-dual-mode-demo.html`（`35dbec0`）M1「客群画像」双水位与 M2「商品卖点与背书」上市前背书；工程规范 `docs/engineering-workflow.md` v4.3 §2–§9。
- **基线**：`de71665`（`main`，含 #5 交付 `046bb43`）。

## 0. 确认原话与边界

用户原话（本会话，2026-12-09）：

> 1、读取仓库项目规范及开发流程
> 2、领取并开发Issue #6 https://github.com/gadfly-hbo/AO-Workspace/issues/6

- **确认边界**：该确认的生效范围＝Issue #6 正文的目标范围、不做事项与验收标准（规格锚点为上述已冻结章节）。**不含** `git commit` / `git push` / PR / 合并授权，不含其他 Issue。
- 第 5 节各条「PM-Agent 裁定」不在确认原话内：它们是 PM-Agent 依《工程规范》§1「执行依据优先级」对 Issue 正文与冻结规格未写明之处作出的裁定，已在 Issue #6 认领评论中披露，用户可否决。
- Issue 发布环节的用户逐条确认原话在本地会话材料中无法独立核验，如实记 `NOT_PROVED`；本变更的开工依据是上面这段用户原话。

## 1. 目标与完整可观察结果

在 `packages/ao-core/src/m1/` 与 `packages/ao-core/src/m2/` 落地 M1、M2 确定性内核（基于 `MOCK-01` / `MOCK-02` 合成夹具，不接上游三仓）。完成后可观察到：

1. **M1 安检**：对任一实体的三平台画像包算出四维灯色（宽年龄 / 女性 / Apple / Top1 省）、四档状态（`full / degraded / proxy / unsupported`）、降级维度与告警码；`MOCK-01` 四个实体的结论与夹具 `expected` 逐字段一致，同输入同注入条件下重放结果逐字节一致。
2. **M1 两类 Fail-Closed**：`proxy` 与 `unsupported` 恒以 `ok=false` 信封返回（`PROXY_SCORE_DISABLED` / `UNSUPPORTED_ENTITY`），跨平台融合分与 PLS 编码恒为 `null`，任何路径都不产生伪造分或 `0`。
3. **M1 PLS 融合**：按 PRD §3.1 公式由显式特征包算出 `s_p3 / s_s1 / s_s2_friction` 0–100 融合分，支持 `sensitive`（全店客群）/ `seed`（新品尝鲜客）双水位；按九大抽屉融合基因显著度并生成三段式 PLS 编码，强交易覆盖静态属性时写出 `conflict_override_trace`。缺特征或基因输入时不臆造，分数 / 编码为 `null` 并显式告警。
4. **M1 快照落盘**：每次安检结果持久化到 Runtime Store 的 `ao_pls_assessment_snapshot`，带完整溯源元包，提交后广播 `runtime.mutated`。
5. **M2 商品卡与 E0**：校验商品卡 FABE 结构并判定 `V1_E0_ONLY / V2_E1_READY`；对三段式 E0 草案做结构白名单与三类反编造黑名单校验；`save_draft → approve / reject` 审批流持久化到 `ao_e0_ai_draft_approval`，未带 `reviewer_id` 的 `approve` 无法跃迁为 `approved`；草案绑定只读商品卡快照哈希，商品卡变化后不可批准。
6. **门禁**：`pnpm typecheck / build / test / test:coverage / smoke` 全 `PASS`，`packages/ao-core/src` 覆盖率四项 ≥90%；AO 三项固定检查 `PASS`；工作树无数据库与数据文件。

## 2. 验收条目

| ID | 验收标准 | 对应 Issue #6 验收 |
|---|---|---|
| `AO-M1-01` | **四维安检**：按 PRD 第 4 章默认阈值计算灯色——宽年龄极差（三段占比逐段取三平台极差的最大值）绿 ≤6 / 黄 ≤12 / 红 >12 pp；女性占比抖-京与猫-抖两对分别判别（绿 ≤8 且 ≤15；黄上限 15 / 20；超上限或主导反转为红）；Apple 抖-京绿 ≤7 / 黄 ≤12 / 红 >12 pp；Top1 省一致且占比差 ≤12 pp 为绿、一致但超 12 pp 为黄、不一致为红。比率按「差值 × 100」换算为 pp；阈值比较带 `1e-9` 容差，浮点噪声不得把恰在阈值上的用例判成更差档 | 验收 1 |
| `AO-M1-02` | **四档状态判定**：复现 PRD §3.1 状态机——有效平台 0 → `unsupported`；仅 1 → `proxy`；≥2 时按红灯剔除后剩 0 → `unsupported`、剩 1 → `proxy`、≥2 且有红 / 黄 / 缺平台 → `degraded`，否则 `full`。`MOCK-01` 四个实体的 `gate_status / allow_enter_m3 / platform_lights / degraded_dimensions / warning_codes` 与夹具 `expected.assessments` 逐项相等 | 验收 1 |
| `AO-M1-03` | **两类反向门禁**：`proxy` 返回 `ok=false`、`error.code=PROXY_SCORE_DISABLED`；`unsupported` 返回 `ok=false`、`error.code=UNSUPPORTED_ENTITY` 且 `allow_enter_m3=false`；两者的 `cross_platform_scores` 与 `pls_code` 严格为 `null`，诊断上下文不含任何数值型分数字段；信封恒带 7 键溯源。`full / degraded` 返回 `ok=true`。反向断言 100% 通过 | 验收 2 |
| `AO-M1-04` | **融合分与双水位**：`s_p3 / s_s1 / s_s2_friction` 严格按 PRD §3.1 公式（见 §6.3）；只使用有效平台，缺平台或剔除平台时权重在可用平台间重归一；三项任一不可算则整体为 `null`；`view_mode` 取不到对应水位特征包时不出分；最终分取整并截断到 [0, 100]。`sensitive` 为默认水位 | 验收 1 |
| `AO-M1-05` | **基因融合与 PLS 编码**：显著度 = `p × TGI / 100`，只保留 `TGI ≥ 120` 且 `p ≥ 1%`；来源权重、天猫置信度、强交易覆盖静态与编码格式按 §6.4；`MOCK-01` `SHOP-SYN-KM-01` 的 `conflict_override_trace` 与夹具 `expected` 逐项相等；任一编码抽屉无可用基因时编码为 `null` 且带告警 | 验收 1 |
| `AO-M1-06` | **快照持久化与重放**：`persist_snapshot=true`（默认）时四档结论均写入 `ao_pls_assessment_snapshot`（`assessment_id` 为逻辑主键），记录带 PRD §5.6 字段与溯源元包，`unsupported / proxy` 记录中的分数字段为 `null`；写入提交后恰好广播一条 `runtime.mutated`；`persist_snapshot=false` 不写库；关闭重开后读取一致；同输入 + 同注入时钟 / 标识生成器两次调用结果 `JSON.stringify` 相等 | 验收 1 |
| `AO-M2-01` | **商品卡 FABE 结构校验**：按 §6.5 校验身份 / 价格 / 年季 / 批次 / 生命周期 / 客观属性 `F` / 评价统计 / 经营快照；`valid_review_count ≥ 30` 判 `V2_E1_READY`（证据轨 `E1`），否则 `V1_E0_ONLY`（`E0`）；`cost_multiplier` 为空时 `discount_floor_applied=0.7` 且来源 `config_plane_default_floor`。`MOCK-02` 两款商品结论与夹具 `expected.products` 逐项相等 | 验收 3 |
| `AO-M2-02` | **E0 反编造校验**：草案只允许三段（物理特征推理背书 / 延续款自证 / 主播演示清单）；命中虚构质检数值、第三方检测编号或机构、大牌同源 / 平替、未托管素人实拍图任一类即 `fabrication_check_passed=false` 并给出违禁明细（字段 + 规则码 + 命中片段）；全半角、空白、零宽字符与大小写变体不得绕过；合规草案零误报 | 验收 3 |
| `AO-M2-03` | **审批流持久化**：`save_draft` 落盘为 `ai_draft`；`approve` 必须带 `approval_id` 与 `reviewer_id` 才跃迁为 `approved`；`reject` 置 `rejected`；`approved / rejected` 为终态不可再流转；不存在的 `approval_id` 报错且不写库；读写经同一 Runtime Store，关闭重开后状态一致；每次状态变更提交后恰好广播一条 `runtime.mutated`；审批人与审批时间落盘；输出完整附带 5 项强制溯源键 | 验收 3 |
| `AO-M2-04` | **只读属性保护**：草案结构不接受价格、年季、客观属性等只读字段（多余键即拒绝）；`approve / reject` 时商品只读卡快照哈希与草案落盘时不一致即拒绝批准；`approve` 对生效草案（含人工修订稿）重跑反编造校验，未过则不改变状态 | 验收 3 |
| `AO-CORE-07` | **门禁**：`pnpm typecheck` / `pnpm build` / `pnpm test` / `pnpm test:coverage` / `pnpm smoke` / `pnpm check` 退出码均为 0，覆盖率四项 ≥90%；公开 `.d.ts` 不出现 `node:` 导入、`NodeJS.`、`Buffer`；主入口不导出夹具；AO 三项固定检查 `PASS`；工作树无 `*.db` / `*.sqlite` / `*.duckdb` / `*.wal` / `*.shm` / `*.csv` / `*.sql` | 验收 4 |

`AO-M1-01` ~ `AO-M2-04` 均须有正向与反向单测（含边界与禁止副作用断言），并留存真实 RED 证据。

## 3. 范围与不做事项

**做**：Issue #6「目标与范围」两项——M1（`ao_check_audience_and_pls` 对应内核）与 M2（`ao_draft_and_approve_e0` 对应内核），以及二者在 `@ao/core` 主入口的导出。

**不做**（沿用 Issue #6，并补充本变更边界）：

- 不实现 M3–M7 任何算分、门禁与台账写入（#7、#8 承接）；不修改 `src/m3/` ~ `src/m7/`（本变更不创建这些目录）。
- 不修改夹具 `src/fixtures/**`（含 SHA-256 钉值）；内核原样消费 `MOCK-01` / `MOCK-02`。
- 不接入真实 DDA / DKA / DOA，不实现 `upstream-readonly-mcp`、CLI、Skill、前端（#9–#13）。
- 不实现 AO Config Plane 的阈值调整、审计与版本化（阈值在本变更为冻结常量）。
- 不实现多实体横向对比（`compare_entity_ids`）。
- 不实现 `E0_NOT_APPROVED` 门禁本身（属 M5，#7）；本变更只保证 `ao_e0_ai_draft_approval` 记录形状可供其查询。
- 不实现 AI 起草本身（属 Skill / LLM，#10）；本变更只做校验与审批流。
- 不修改 `src/ao_workspace/`、`tests/consumer/`、`contracts/`、`docs/`、`AGENTS.md`、`README.md`、`.gitignore`、`src/envelope.ts`、`src/fail-closed.ts`、`src/traceability.ts`、`src/runtime/**`、`scripts/smoke.mjs`。
- 不引入任何运行时依赖，不 fork 或修改任何三方包。

## 4. 允许修改路径

- `packages/ao-core/src/m1/**`（新建）
- `packages/ao-core/src/m2/**`（新建）
- `packages/ao-core/src/index.ts`（仅追加导出，不删改既有导出）
- `openspec/changes/ao-core-m1-m2-kernel/**`
- 本地证据（不入 Git）：`.local/issue-6/**`

约束：

- 生产代码（`m1/`、`m2/` 下非测试文件）不得 `import` 夹具模块（`../fixtures/**`）：夹具不进 `dist`，引用会令公开 `.d.ts` 指向不存在的模块。夹具类型以结构兼容方式消费（内核自定义同名形状接口）。
- 测试支撑数据（合成的 PLS 特征包、基因、违禁样例等）只能写在 `*.test.ts` 文件内；不得新增非测试的测试辅助模块（会进入覆盖率统计与构建产物）。
- 构建产物、覆盖率报告与缓存只能落在已被忽略的位置（`dist/`、`node_modules/`）或 `.local/issue-6/` 下。
- `.local/issue-6/` 内不得出现数据库或原始数据文件；`.qoder/` 不纳入版本管理。

## 5. PM-Agent 裁定（用户可否决）

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R1 | M1 信封形态 | `full / degraded` 走 `successEnvelope`；`proxy` 走 `failureEnvelope(PROXY_SCORE_DISABLED)`；`unsupported` 走 `failureEnvelope(UNSUPPORTED_ENTITY)`。失败信封的 `data` 为诊断上下文，即完整安检结论（`cross_platform_scores`、`pls_code` 恒 `null`） | 规格书 §2.2「触发硬门禁失败时 `ok` 恒为 `false`，`data` 仅返回诊断上下文」；§2.6 把这两个码列为 M1 工具的错误码；原型 v2.3 Agent 轨迹对 `proxy` 展示 `ok:false, error_code:PROXY_SCORE_DISABLED`。规格书 §2.5 称 `PROXY_SCORE_DISABLED` 为「告警码」，故同时写入 `warning_codes` |
| R2 | 可用平台口径 | 可用平台 = `portraits_by_platform` 中实际存在的键；不另收 `platforms_available` | 上游声明有包但实际无画像是源头缺口，按「缺失不得伪装」以实际数据为准，也避免两处口径打架 |
| R3 | 平台不全时的灯色 | 维度所需的平台不齐时该维度灯色为 `na`（与夹具单平台实体一致）；缺失平台记入 `degraded_dimensions`，记法 `<platform>_missing`，顺序 `tmall / douyin / jd`，排在红黄维度之后 | 夹具 `ACC-SYN-DY-003` 的 `degraded_dimensions=['tmall_missing','jd_missing']`、四灯 `na` |
| R4 | 红灯剔除与四档判定 | 见 §6.1：年龄红灯涉及全部可用平台；性别红灯涉及越界配对的双方；Apple 红灯涉及抖 + 京；省份红灯涉及 Top1 省与众数省不一致的平台（无唯一众数时为全部）。`platform_lights` 是原始核验结果，剔除后不重算，另以 `removed_platforms` 披露被剔除平台 | PRD §3.1 状态机「Degraded：至少两平台有效……或单平台红灯剔除」「Unsupported：三平台均红灯或有效平台数为 0」「Proxy：仅剩 1 个有效平台可用」只给了状态，未给剔除判定；本裁定是其最小确定性实现，复现夹具四档 |
| R5 | 告警码 | 固定顺序：`UNSUPPORTED_ENTITY`、`PROXY_SCORE_DISABLED`、`DEGRADED_DIMENSION_WEIGHTED`、`PLS_FEATURES_MISSING`、`PLS_GENE_MISSING`。`degraded` 恒带 `DEGRADED_DIMENSION_WEIGHTED`（缺平台同样触发降权，原型 v2.3「缺少抖音侧样本，已自动下调共有维度权重」）；`full` 可带后两个 | 前三个取自夹具 `expected`；后两个是本变更为「不臆造」新派生的告警码，属派生命名，后续 Issue 可调整 |
| R6 | 融合分与基因的输入 | PRD §3.1 公式所需的消费力层级、促销与评价敏感分布、九大抽屉基因标签，由调用方按水位显式传入；内核不从四维基础画像推导分数。夹具 `MOCK-01` 不含这些输入，内核不臆造：缺特征则分数为 `null` 并带 `PLS_FEATURES_MISSING`，缺基因则编码为 `null` 并带 `PLS_GENE_MISSING`。黄金样例复现时由测试补齐合成特征包与基因 | 夹具只钉可推导结论（#5 R13），未钉任何分数；`dda_get_audience_portrait` 输出 schema 只有 7 项基础指标，公式输入来自其他 DDA 资产，须由上层适配器显式喂入 |
| R7 | 融合分的平台范围 | 只用有效平台（可用且未被红灯剔除）中、在对应水位特征包里有数据的平台；权重在所用平台间重归一。`s_p3 / s_s1 / s_s2_friction` 任一不可算则三者整体为 `null`。京东「用券修正」为显式入参，无默认值 | 「降级标示」「DEGRADED_DIMENSION_WEIGHTED」；重归一是权重配置「和为 1.0」在缺平台时的自然延伸；用券修正缺省即属用默认值伪装 |
| R8 | 双水位命名 | `view_mode='sensitive'`（默认）= 全店客群；`'seed'` = 新品尝鲜客 | 规格书 §2.5 工具 1 的 `view_mode` 枚举与默认值；PRD §3.1「评价高敏大盘水位 / 破冰种子水位」；原型 v2.3 的「全店客群 / 新品尝鲜客」页签 |
| R9 | 阈值不开放覆盖 | M1 / M2 阈值在本变更为冻结常量（PRD 第 4 章默认值），函数不提供运行时覆盖入口 | PRD 第 4 章要求规则变更生成新 `ao_rule_version` 并审计；没有审计与版本化的可调阈值会造成「结果变了但规则版本没变」。Config Plane 另行承接 |
| R10 | 快照落盘范围 | `persist_snapshot=true`（默认）时四档结论均落盘；`unsupported / proxy` 记录的 `s_p3 / s_s1 / s_fric / pls_code` 为 `null` | PRD §3.1(6)「记录每次安检判定结果（full/degraded/proxy/unsupported）」；§1.5 禁止用 `0` 掩盖缺失 |
| R11 | 标识与时钟 | `assessment_id`、时钟可注入；默认 `assessment_id = 'ASSESS-' + UUID` | 确定性重放需要可注入；UUID 避免多进程序列冲突。PRD 未规定 `assessment_id` 格式 |
| R12 | 多实体对比 | `compare_entity_ids` 不进内核；上层按实体逐个调用后自行组合 | Issue #6 目标范围未列多实体对比；PRD §3.1 的叠层雷达属前端呈现（#12 / #13） |
| R13 | M2 E1 就绪口径 | `valid_review_count >= 30` 判 `V2_E1_READY`；规则名 `m2.e1.ready_positive_count` 中的 positive 不另作解读 | 夹具 `MOCK-02` 的 `threshold_boundary` 以 `valid_review_count_below / at_or_above` 命名，其测试按 `valid_review_count >= 30` 复算；`MOCK-04` / `MOCK-06` 也统一携带 `valid_review_count`。跨模块必须同一口径，否则 M2 与 M3–M5 会对同一款给出不同证据轨 |
| R14 | 违禁草案的落盘 | `save_draft` 命中反编造规则时仍落盘为 `ai_draft`，记录 `fabrication_check_passed=false` 与违禁明细；`approve` 对生效草案重跑校验，未过则拒绝且不改状态 | 工具输出 schema 同时含 `approval_status`、`fabrication_check_passed`、`fabrication_violations`，说明违禁草案是被标记的草稿而非不可表示的结果；PRD 状态机「E0_AIDraft → V1_PreLaunch：人工驳回（含触及防编造红线）」；落盘保留审计轨迹且永远不会被批准 |
| R15 | 人工修订后批准 | `approve` 可带人工修订草案（对应 PRD §5.6 的 `edit_approve`）；修订稿须通过校验，存入 `edited_payload_json`，`last_action='edit_approve'`；不带修订稿时 `last_action='approve'`、`edited_payload_json=null` | 规格书 §2.5 工具 2 只列 `save_draft / approve / reject` 三个动作并带可选 `draft_payload`；夹具 `MOCK-02` 的 approved 记录带 `edited_payload_json`（审核删去「大牌同源」措辞） |
| R16 | 审批类拒绝的报错形态 | 记录不存在、状态不可流转、缺 `reviewer_id`、商品不匹配、只读商品卡变化、批准时校验未过，均不是 7 类 Fail-Closed 码，以带 `code` 的模块错误抛出（见 §6.6），不伪装成 `AoFailure` | `AoFailure.error.code` 只允许 7 类码；`E0_NOT_APPROVED` 属 M5 工具。做法与 Runtime Store 的 `RuntimeStoreError` 一致 |
| R17 | 只读商品卡快照哈希 | `input_f_snapshot_hash = 'sha256:' + SHA-256(只读商品卡规范 JSON)`；规范 JSON = 键按码点升序的稳定序列化。`approve` 时当前商品卡哈希与记录不一致即拒绝；`reject` 不受此限 | PRD §5.6 字段 `input_f_snapshot_hash`；§3.2「只读校验，AI 不可改动价格与年季」；状态机「批次 / 面料变更触发复审」。驳回不背书任何内容，无需绑定快照 |
| R18 | M2 审批标识与读取 | 默认 `approval_id = 'APPR-E0-' + UUID`（可注入）；提供 `getE0Approval` 按 `approval_id` 读取 | Issue 验收 3 要求「审批状态读写」；规格书 §3.3 时序图先 `save_draft` 拿到 `approval_id` 再 `approve` |
| R19 | 记录形状对齐夹具 | `ao_e0_ai_draft_approval` 记录 `data` 的键名与 `Mock02Approval` 对齐（`ai_draft_payload`、`edited_payload_json`、`reviewed_by`、`reviewed_at`），并追加 `last_action`、`review_note`、`fabrication_check_passed`、`fabrication_violations`、`badge_stage`、`drafted_at` | 下游 #7（M5 的 `E0_NOT_APPROVED`）要按 `product_id` + `approval_status` 查询本表；与夹具同名可让夹具 `e0_approvals` 直接作为测试种子数据 |

## 6. 计算口径细则

### 6.1 M1 灯色与四档判定

- 平台顺序固定为 `tmall / douyin / jd`；维度顺序固定为 `age / sex / ios / province`。比率换算 pp 用 `× 100`，比较用 `值 <= 阈值 + EPS`，`EPS = 1e-9`。
- **年龄**：对 `age_le30 / age_31_40 / age_ge41` 三段各取可用平台间的 `(max − min) × 100`，取三者最大值为极差。
- **性别**：两对分别为抖-京 `{douyin, jd}` 与猫-抖 `{tmall, douyin}`。某对所需平台不齐则该对不参与；两对都不齐为 `na`。任一可用对主导反转（`(a − 0.5) × (b − 0.5) < 0`）或抖-京 > 15 pp 或猫-抖 > 20 pp → 红；否则抖-京 ≤ 8 且猫-抖 ≤ 15（对可用的对）→ 绿；其余 → 黄。**越界对** = 主导反转或超黄上限的对。
- **Apple**：`|douyin.ios_ratio − jd.ios_ratio| × 100`；两平台不齐为 `na`。
- **省份**：可用平台的 `top1_province` 不全相等 → 红；相等时占比极差 ≤ 12 pp → 绿，否则黄。
- **红灯涉及的平台**：年龄红 → 全部可用平台；性别红 → 全部越界对的平台并集；Apple 红 → `{douyin, jd}`；省份红 → `top1_province` 不等于众数省的平台（众数不唯一时为全部可用平台）。无红灯时为空集。
- **四档判定**（`n` = 可用平台数）：`n = 0` → `unsupported`；`n = 1` → `proxy`；`n ≥ 2` 时令 `removed` = 红灯涉及平台的并集、`valid` = 可用平台去掉 `removed`：`valid` 为空 → `unsupported`；`valid` 恰 1 个 → `proxy`；存在红灯或黄灯或 `n < 3` → `degraded`；否则 `full`。
- `allow_enter_m3`：仅 `unsupported` 为 `false`。
- `degraded_dimensions`：先列灯色为黄或红的维度名（按维度顺序），再列缺失平台的 `<platform>_missing`（按平台顺序）。

### 6.2 M1 输出形状

`checkAudienceAndPls(input, deps)` 返回 `AoEnvelope<M1Assessment>`，`M1Assessment` 键序固定：

| 键 | 类型 | 说明 |
|---|---|---|
| `assessment_id` | `string` | 记录逻辑主键 |
| `entity_type` / `entity_id` | `string` | 入参回显 |
| `view_mode` | `'seed' \| 'sensitive'` | 本次使用的水位 |
| `gate_status` | `full \| degraded \| proxy \| unsupported` | §6.1 |
| `allow_enter_m3` | `boolean` | §6.1 |
| `platform_lights` | `{ age_light, sex_light, ios_light, province_light }` | 取值 `green / yellow / red / na`，键序固定 |
| `available_platforms` | `string[]` | 按 `tmall / douyin / jd` 顺序 |
| `removed_platforms` | `string[]` | 被红灯剔除的平台，同上顺序；无剔除为空数组 |
| `degraded_dimensions` | `string[]` | §6.1 |
| `warning_codes` | `string[]` | R5 固定顺序 |
| `cross_platform_scores` | `{ s_p3, s_s1, s_s2_friction } \| null` | 规格书 §2.5：`proxy` 与 `unsupported` 下严格为 `null` |
| `pls_code` | `string \| null` | §6.4 |
| `pls_drawer_genes` | 九抽屉各自 Top 3 基因，或 `null` | 无基因输入时为 `null` |
| `conflict_override_trace` | `ConflictOverrideTrace[]` | §6.4；无冲突为空数组 |
| `assessed_at` | `string`（ISO-8601 UTC） | 与溯源 `executed_at` 同一时刻 |
| `assessed_by` | `string \| null` | 入参，缺省 `null` |

落盘记录 `data` 在此基础上：改用 PRD §5.6 的分数字段名 `s_p3 / s_s1 / s_fric`（`null` 或数值），并带 `cross_platform_scores`、`pls_code`、`platform_lights`、`conflict_override_trace` 与 `rule_version`；记录级 `traceability` 由 Runtime Store 写入。

### 6.3 M1 融合分

特征包按水位给出（`pls[view_mode].features`），三平台各自只带 PRD 公式用到的量，占比一律为 0–1 小数：

| 平台 | P3 消费力 | S1 促销敏感 | S2 决策摩擦 |
|---|---|---|---|
| `jd` | `very_high / high / mid / low`（和为 1）；`house_tgi`、`plus_tgi`（可缺省，缺省即不加分） | `promo_extreme_or_high`、`promo_mid`；`coupon_modifier`（≥ 0，必填） | `review_extreme / review_high / review_mid`；`impulse_ratio`、`impulse_tgi` |
| `tmall` | `l1 / l2 / l3 / l4 / l5`（和为 1） | `discount_high`、`discount_mid` | — |
| `douyin` | `high / mid / low`（和为 1）；`annual_spend_over_1000` | — | — |

- `P3_jd = min(100, 100·very_high + 75·high + 50·mid + 20·low + (house_tgi ≥ 150 ? 5 : 0) + (plus_tgi ≥ 200 ? 5 : 0))`
- `P3_tmall = 100·l5 + 78·l4 + 55·l3 + 30·l2 + 10·l1`
- `P3_douyin = 0.5·(100·high + 55·mid + 20·low) + 0.5·min(100, 100·annual_spend_over_1000·1.2)`
- `s_p3 = Σ(w_p · P3_p) / Σ(w_p)`，`w`：`jd 0.40 / tmall 0.35 / douyin 0.25`
- `s_s1 = (0.6·S1_jd + 0.4·S1_tmall) / Σ(所用平台权重)`，其中 `S1_jd = 100·(promo_extreme_or_high + 0.5·promo_mid)·coupon_modifier`，`S1_tmall = 100·discount_high + 50·discount_mid`
- `s_s2_friction = 100·(review_extreme + 0.75·review_high + 0.4·review_mid) − 20·min(1, impulse_ratio·impulse_tgi/100)`，只来自 `jd`
- 「所用平台」= 有效平台 ∩ 该水位特征包里有对应平台数据的平台。`s_p3` 至少要 1 个平台，`s_s1` 至少要 `jd` 或 `tmall` 之一，`s_s2_friction` 必须有 `jd`；任一不满足则三项整体为 `null`（R7）。
- 最终分 = `Math.round(min(100, max(0, 原值)))`；平台中间值不取整。

### 6.4 M1 基因融合与 PLS 编码

基因按水位给出（`pls[view_mode].genes`），每条为 `{ drawer, platform, label, ratio, tgi, category }`，`drawer ∈ P1/P2/P3/L1/L2/L3/S1/S2/S3`，`category ∈ static / transaction`；`drawer + platform + label` 不得重复。

1. **过滤**：只保留 `tgi ≥ 120` 且 `ratio ≥ 0.01`（带 `EPS`）的基因；平台必须是有效平台。
2. **来源权重**（PRD §3.1「九大抽屉主权与三平台融合规则表」）：

   | 抽屉 | 主源 0.7 | 辅源 0.3 | 独占 1.0 |
   |---|---|---|---|
   | P1 | `tmall / douyin / jd` | — | — |
   | P2 | `tmall / jd` | `douyin` | — |
   | P3 | `jd / tmall` | `douyin` | — |
   | L1 | — | `douyin` | `tmall` |
   | L2 | `tmall / douyin` | `jd` | — |
   | L3 | `douyin / jd / tmall` | — | — |
   | S1 | `jd` | `tmall` | — |
   | S2 | `jd / douyin` | — | — |
   | S3 | `jd / douyin` | — | — |

   非来源平台权重为 0。**置信度**：天猫在除 L1 外的抽屉为 0.8（共有维），L1 为 1.0（独占维）；其余平台 1.0。
3. **融合显著度**：`fused(label) = Σ 来源权重 × 置信度 × ratio × tgi / 100`，同抽屉同标签跨平台求和。抽屉内按融合显著度降序、并列按标签码点升序；取前 3 条作为 `pls_drawer_genes[drawer]`，每条 `{ label, significance, category, representative }`，`significance` 保留 4 位小数。
4. **代表基因**：抽屉内同时存在静态与交易基因时，取融合显著度最高的交易基因，并写一条 `conflict_override_trace`；否则取融合显著度最高的基因。被选中者为 `representative=true`。轨迹条目键序：`entity_id / static_fact_platform / static_tag_label / transaction_fact_platform / transaction_tag_label / override_rule / note`，`override_rule='transaction_behavior_overrides_static_prediction'`，`note` 固定为「低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）」；轨迹按抽屉顺序排列。
5. **编码**：`P[生命周期·消费水位]×L[审美主调·品牌心智]×S[促单杠杆·主力触点]`，分别取 P2、L1、L3、S1、S3 的代表基因标签；消费水位由 `s_p3` 分档：≥ 70 `高净值`、≥ 45 `中腰`、其余 `基础`。五个抽屉任一没有可用基因，或分数为 `null`，则 `pls_code = null`。

### 6.5 M2 商品卡 FABE 结构校验

`validateProductFabeCard(product)` 返回 `{ valid, violations, badge_stage, evidence_track, e1_ready, discount_floor_applied, cost_multiplier_source }`；`violations` 每条为 `{ field, code, message }`，按字段在商品卡中的顺序排列。

| 字段 | 规则 | 违规码 |
|---|---|---|
| `product_id` | 非空白字符串 | `FABE_PRODUCT_ID_INVALID` |
| `lifecycle_stage` | `pre_launch / icebreak / scale / clearance` 之一 | `FABE_LIFECYCLE_INVALID` |
| `tag_price` | 有限数字且 > 0 | `FABE_TAG_PRICE_INVALID` |
| `product_season` / `batch_code` | 非空白字符串 | `FABE_SEASON_INVALID` / `FABE_BATCH_INVALID` |
| `is_continuation` / `pattern_code` | 布尔；延续款必须带非空白 `pattern_code`（延续款自证的依据） | `FABE_CONTINUATION_PATTERN_MISSING` |
| `objective_attrs`（`F`） | 普通对象、至少 1 项、键非空白、值为非空白字符串 | `FABE_F_EMPTY` / `FABE_F_ATTR_INVALID` |
| `review_stats` | `days_since_launch`、`valid_review_count`、`valid_positive_count` 均为非负整数，且好评数 ≤ 有效评价数 | `FABE_REVIEW_STATS_INVALID` |
| `ops_snapshot` | 各比率为 [0, 1] 或 `null`；`cost_multiplier` 为 > 0 或 `null` | `FABE_OPS_SNAPSHOT_INVALID` |

- `valid_review_count >= 30` → `badge_stage='V2_E1_READY'`、`evidence_track='E1'`、`e1_ready=true`；否则 `V1_E0_ONLY` / `E0` / `false`（R13）。
- `cost_multiplier` 为 `null` 或缺省 → `discount_floor_applied=0.7`、`cost_multiplier_source='config_plane_default_floor'`；否则 `discount_floor_applied=null`、`cost_multiplier_source='dda_cost_multiplier'`。
- `valid=false` 时禁止起草 E0（PRD §3.2：起草白名单只有客观属性 `F` + 是否延续款 + 版单号，`F` 不合法则无起草依据）。

### 6.6 M2 E0 草案、反编造与审批流

- **草案结构**：恰为三键 `physical_inference`（非空白字符串）、`continuation_proof`（非空白字符串或 `null`）、`live_demo_checklist`（至少 1 项的非空白字符串数组）。出现其他键（如价格、年季、客观属性）即结构不合法（只读属性保护）。
- **归一化**：先 NFKC，再去除所有空白与零宽字符（`U+200B`–`U+200D`、`U+FEFF`、`U+2060`），最后转小写；规则全部在归一化文本上匹配。
- **规则表**（命中任一即 `fabrication_check_passed=false`）：

  | 规则码 | 类别 | 判定 |
  |---|---|---|
  | `E0_QC_METRIC` | 虚构质检数值 | 出现 `静水压 / 透气率 / 透气量 / 防水指数 / 保温率 / 色牢度 / 起球 / 甲醛 / ph值` 之一，且其后 12 个字符内出现数字 |
  | `E0_QC_CERTIFICATE` | 虚构第三方检测 | 匹配 `(第三方|权威|官方|国家级)?(检测|质检|检验)(报告|编号|证书|机构|中心|认证|单位)`，或 `sgs / intertek / cti / tuv / bv` 作为独立词出现 |
  | `E0_BRAND_ORIGIN` | 大牌同源 / 平替 | 匹配 `大牌`、`平替`，或 `(同源|同厂|同款|代工)(供应链|工厂|面料|产线|厂家|大牌|一线)` |
  | `E0_FAKE_PHOTO` | 未托管素人实拍图 | 出现 `素人` 且其后 8 个字符内出现 `实拍 / 上身 / 试穿 / 图 / 照片`；或 `(实拍图|上身图|试穿图|买家秀|素人图)` 后紧跟 `已附 / 已上传 / 已提供 / 见附件 / 如下图 / 附件` |

- **违禁明细**：每条 `{ field, code, evidence }`，`evidence` 为命中的归一化片段。`fabrication_violations` 为字符串数组，每项 `${field}:${code}:${evidence}`；顺序为字段（`physical_inference` → `continuation_proof` → `live_demo_checklist` 逐项）优先、规则码（上表顺序）次之，重复项去重。
- **只读商品卡快照**：取 `product_id / skc_id / tag_price / product_season / batch_code / is_continuation / pattern_code / objective_attrs`，键按码点升序做稳定序列化后求 SHA-256，记为 `sha256:<hex>`（R17）。
- **动作**：

  | 动作 | 必填 | 行为 |
  |---|---|---|
  | `save_draft` | `product`、`draft_payload` | 校验商品卡与草案结构 → 反编造校验 → 以 `ai_draft` 落盘，`last_action='save_draft'`，`reviewed_by / reviewed_at` 为 `null`。不接受 `approval_id`、`reviewer_id` |
  | `approve` | `product`、`approval_id`、`reviewer_id`；可选 `edited_payload`、`review_note` | 记录须为 `ai_draft`、商品须一致、只读商品卡哈希须未变；对生效草案（修订稿优先）重跑校验，未过即拒绝；通过则置 `approved`，写入审核人、审核时间与备注 |
  | `reject` | `product`、`approval_id`、`reviewer_id`；可选 `review_note` | 记录须为 `ai_draft`、商品须一致；置 `rejected` 并写入审核人与时间。不接受草案 |

- **落盘记录** `ao_e0_ai_draft_approval`（逻辑主键 `approval_id`）`data` 键序：`approval_id / product_id / skc_id / input_f_snapshot_hash / ai_draft_payload / approval_status / edited_payload_json / reviewed_by / reviewed_at / review_note / last_action / fabrication_check_passed / fabrication_violations / badge_stage / drafted_at`（R19）。`badge_stage` 取本次动作时商品卡的阶段。
- **读改写原子性**：`approve / reject` 的「读记录 → 校验 → 更新」在同一同步事务内完成。
- **输出** `M2ApprovalResult` 键序：`approval_id / product_id / skc_id / approval_status / last_action / badge_stage / evidence_track / fabrication_check_passed / fabrication_violations`。M2 不产生 `AoFailure`（7 类码均不属于本工具）。
- **错误码**（`M2KernelError.code`，R16）：`E0_INPUT_INVALID`（动作非法、必填缺失、出现不该出现的入参）、`E0_STORE_REQUIRED`、`E0_PRODUCT_CARD_INVALID`、`E0_PAYLOAD_INVALID`、`E0_APPROVAL_NOT_FOUND`、`E0_PRODUCT_MISMATCH`、`E0_APPROVAL_STATE_INVALID`、`E0_REVIEWER_REQUIRED`、`E0_INPUT_F_CHANGED`、`E0_FABRICATION_BLOCKED`。M1 对应 `M1KernelError.code`：`M1_INPUT_INVALID`（实体类型、实体 ID、平台键、画像数值越界、年龄占比和不为 1、特征包或基因形状不合法等）、`M1_STORE_REQUIRED`。

### 6.7 公开接口

```ts
// m1/index.ts（并经主入口再导出）
checkAudienceAndPls(input: M1Input, deps: M1Deps): AoEnvelope<M1Assessment>
M1_RULES            // 冻结阈值：年龄 6/12、性别 8/15 与 15/20、Apple 7/12、省份 12、P3 分档 70/45、
                    // P3 平台权重 0.40/0.35/0.25、S1 平台权重 0.6/0.4、来源权重 0.7/0.3/1.0、天猫置信度 0.8、
                    // 基因过滤 TGI 120 与占比 1%
M1KernelError

// m2/index.ts（并经主入口再导出）
validateProductFabeCard(product: M2ProductCard): M2ProductCardValidation
checkE0Fabrication(payload: unknown): M2FabricationCheck
draftAndApproveE0(input: M2Input, deps: M2Deps): AoEnvelope<M2ApprovalResult>
getE0Approval(store: RuntimeStore, approvalId: string): StoredRecord<M2ApprovalData> | null
M2_RULES            // 冻结阈值：E1 就绪 30 条、新品折扣兜底 0.70
M2KernelError
```

`M1Deps`：`traceability`（上游三项必填，无默认值）、`store`（`persist_snapshot=true` 时必需）、`now?`、`nextAssessmentId?`。`M2Deps`：`traceability`、`store`、`now?`、`nextApprovalId?`。

## 7. 关键边界

1. 真实业务数据不出网、不入 Git：测试只用合成数据；测试数据库只写 `os.tmpdir()` 并在用例结束后清理。
2. `proxy / unsupported` 任何路径不得输出数值型分数、`pls_code` 或 `0` 分；落盘记录同样为 `null`。
3. 缺 PLS 特征或基因输入时不得用默认分布、固定分或占位文案顶替。
4. `approve` 无 `reviewer_id` 不得改变状态；`approved / rejected` 不可再流转；草案内容不能携带价格、年季、客观属性。
5. 生产代码不 `import` 夹具；不写死本机绝对路径；公开 `.d.ts` 不出现 Node 类型。
6. 不执行任何未经授权的 Git 写操作；不改动授权路径以外的文件。

## 8. 检查计划

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage
pnpm smoke
pnpm check
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
find . \( -path ./node_modules -o -path ./.git \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' -o -name '*.csv' -o -name '*.sql' \) -print
git status --short
```

- 倒数第二条输出必须为空；最后一条只应出现本变更的文件。
- 本仓库无云端 CI，以上命令在本地执行，`result.md` 记录命令、退出码与输出摘要。

## 9. 未决问题与后续事项

- R5 的两个派生告警码、R8 的水位命名与 R16 / §6.6 的错误码命名属派生命名，#9（CLI / MCP）与 #10（Skills）接入时复核。
- R4 的红灯剔除判定是 PRD 状态机的最小确定性实现；真实数据接入（#14）后如发现误剔，按范围修订另起版本节。
- 基因→抽屉的分类由上游适配器完成，内核只收已分类基因；DOA 受控词表就绪后由 #15 对接。
- `ao_pls_assessment_snapshot` 与 `ao_e0_ai_draft_approval` 的记录形状是 #7（M3–M5）与 #12 / #13（前端）的输入，交付时在 `result.md` 的下游注意事项中写明。
- `AGENTS.md` 与工程规范的「固定验证」尚未列入 TypeScript 门禁命令，不在本 Issue 允许路径，维持 #5 的后续事项。

### 9.1 分段 2 派发前的裁定补充（2026-12-09，PM-Agent；不改写 §5 / §6 原文；用户可否决）

| # | 事项 | 补充裁定 | 依据 |
|---|---|---|---|
| R20 | 有效平台特征「部分缺失」的披露 | R7 允许在可用平台间重归一出分。补充：只要有任一**有效平台**缺它在公式中应贡献的特征块，即使三项分仍可算，也带 `PLS_FEATURES_MISSING`（分数照常给出）；三项任一不可算时分数与编码为 `null`。`proxy / unsupported` 不计算、不带该告警 | 「缺失不得伪装完整能力」：`full` 档实体若带 `warning_codes=[]`，消费方会误以为三平台特征齐备 |
| R21 | 黄金样例的抽屉归属是测试输入假设 | 夹具 `tag_facts` 不带抽屉字段。复现 `SHOP-SYN-KM-01` 的 `conflict_override_trace` 时，测试按下述映射喂入已分类基因：`未婚 → P2`、`孕产 → P2`、`婚庆 → L2`（天猫类目 / 生活连带，对应 PRD 抽屉表 L2 的天猫来源）。若把 `婚庆` 也归入 P2，按 §6.4 的融合显著度（天猫主源 0.7 × 置信度 0.8）会选到天猫「婚庆」，与夹具期望的抖音「孕产」不符 | 夹具 `expected` 只钉了「京东未婚 ← 抖音孕产」一条；映射本身是上游适配器的职责，内核只收已分类基因。该假设在 `result.md` 披露 |
| R22 | 未使用的入参 | `M1Input.entity_name` 分段 1 已定义但内核不消费，分段 2 删除 | 不留死入参 |

### 9.2 分段 2 主会话核对后的裁定补充（2026-12-09，PM-Agent；用户可否决）

| # | 事项 | 补充裁定 | 依据 |
|---|---|---|---|
| R23 | 冲突判定的范围 | §6.4 第 4 步的「抽屉内同时存在静态与交易基因」指该抽屉**全部**显著基因，不限前 3 条；最高静态 / 最高交易基因也在全部显著基因中选。输出列表仍为前 3 条；代表基因不在前 3 时，用代表基因替换列表第 3 条，保证 `representative=true` 的基因一定出现在输出里 | §6.4 原文未限定前 3；抽屉有 4 条以上基因时交易基因排在第 4 位之后会被漏判。输出里看不到代表基因会让 `pls_code` 无法溯源 |
| R24 | 排序与并列的口径 | 排序、并列判定、代表基因与轨迹来源平台的选择，都以保留 4 位小数后的融合显著度为准 | 原始浮点值在 1e-4 以下的噪声会让展示值相同的两条基因不触发「并列按标签码点升序」，结果可观察地违反规则 |
| R25 | 基因类别的一致性 | 同一 `drawer + label` 在不同平台的 `category` 必须一致，否则 `M1_INPUT_INVALID` | 类别是标签自身的属性（来自上游标签字典）；不一致会让同一条基因既算静态又算交易，产生自相矛盾的覆盖轨迹 |

### 9.3 分段 3（M2）派发前的裁定补充（2026-12-09，PM-Agent；用户可否决）

| # | 事项 | 补充裁定 | 依据 |
|---|---|---|---|
| R26 | 商品卡 `skc_id` 与未列字段 | `skc_id` 缺省或 `null` 表示款级；否则必须是非空白字符串，违规码 `FABE_SKC_ID_INVALID`。`product_name`、`selling_points`、`review_stats.defect_return_rate` 等其余商品卡字段本变更不校验、不参与快照哈希 | §6.5 的表未列 `skc_id`；它参与审批记录的商品匹配（`E0_PRODUCT_MISMATCH`），必须有确定口径 |
| R27 | 违禁明细与人工修订的记录口径 | 落盘记录的 `fabrication_check_passed / fabrication_violations` 始终是 AI 原草案落盘时的校验结果（审计留痕）；`approve` 带修订稿且通过时只更新状态、`edited_payload_json`、`last_action='edit_approve'` 与审核信息，不改写这两项。返回结果里的这两项反映本次动作生效草案的校验结果 | 原草案含过什么违禁内容是审计事实，不应被后续修订抹掉 |
| R28 | 已知限制：不识别否定语境 | 反编造校验是正则黑名单，不判断语义与否定。否定式提及（如「禁止编造第三方检测编号」）同样会被拦截，由人工修订草案后批准兜底（R15）；语义层判断留给 Skill 与人工审核 | 确定性内核做不了语义判断；按「宁可误拦、不可漏拦」处理 |

### 9.4 分段 3 主会话核对后的裁定修订（2026-12-09，PM-Agent；本节取代 §6.6 对应两处；用户可否决）

| # | 事项 | 修订后的口径 | 依据 |
|---|---|---|---|
| R29 | `E0_BRAND_ORIGIN` 判定 | 取代 §6.6 规则表该行。命中条件改为：`大牌`；`平替`；`(同源|同厂|代工)(供应链|工厂|代工|产线|厂家)`；或 `同一工厂 / 同一产线 / 同一供应链`（这三项本身已是完整宣称，不再要求后随词）。原式后随词里的 `面料 / 大牌 / 一线` 移除，`代工` 加入后随词。整体正则：`大牌\|平替\|(同源\|同厂\|代工)(供应链\|工厂\|代工\|产线\|厂家)\|同一工厂\|同一产线\|同一供应链` | 原式会误拦「延续款与上代同源面料」这类合规的延续款自证（`同源面料`）；同时漏拦「同厂代工」。「大牌同源」仍由 `大牌` 命中，不受影响。2026-12-09 首次派发时本条把「同一工厂 / 同一产线」也写成需要后随词，与其自身样例矛盾，被实现者拦下后修订为此 |
| R30 | 归一化第二步的去字符范围 | 取代 §6.6「归一化」里枚举的码点。改为去除 Unicode 类别为分隔符（`\p{Z}`）、其他（`\p{C}`，含全部格式字符 Cf：零宽字符、软连字符、方向控制符等）以及 `\s` 的字符，正则 `/[\s\p{C}\p{Z}]/gu` | 枚举码点会漏掉 `U+00AD`、`U+202E`、`U+2063` 等其他不可见格式字符，留下绕过口子 |

### 9.5 第 1 轮独立复核后的裁定修订（2026-12-09，PM-Agent；见 [review.md](review.md) 第 1 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R31 | `reject` 对商品卡的要求 | §6.6 动作表中 `reject` **不要求**商品卡结构合法，只要求记录为 `ai_draft` 且商品一致；返回结果与落盘记录的 `badge_stage` 取校验函数给出的阶段。`approve` 与 `save_draft` 仍要求商品卡合法 | 驳回不背书任何内容；商品卡失效后若连驳回都被拒，草案会永久卡在 `ai_draft`（第 1 轮应修 5） |
| R32 | 反编造规则扩展 | 取代 §6.6 规则表的三行判定（类别与规则码不变）：`E0_QC_METRIC` = 词后 12 字符内出现数字，**或**「数字及紧随的单位字符」后紧跟该词；`E0_BRAND_ORIGIN` = `大牌 / 平替 / 同厂 / 代工厂 / 同一工厂 / 同一家工厂 / 同一产线 / 同一供应链 / 品牌(同款\|同源\|代工\|同厂) / 同源(供应链\|工厂\|产线\|厂家)`；`E0_FAKE_PHOTO` 第一分支的后续词增加 `出片` | 第 1 轮应修 6：`面料达到10000mm静水压`、`为某知名品牌代工厂生产`、`与XX同厂生产`、`与XX同一家工厂`、`素人出片` 均漏拦，与 R28「不可漏拦」不符。数字在前只认「单位字符紧接该词」的写法，避免把「186g，不易起球」这类合规表述误拦 |
| R33 | 更正分段 2 派发简报的一处错误 | 分段 2 简报写「下界 0 不需要再夹」，与 §6.3「截断到 [0, 100]」冲突，属 PM-Agent 派发失误。`s_s2_friction = 100·(…) − 20·min(1, …)` 在评价三档占比为 0、冲动项满格时得 −20，下界可达。以 §6.3 为准，最终分 = `Math.round(min(100, max(0, 原值)))` | 第 1 轮阻断 B1：合法输入返回 −20 且 `ok=true` |
| R34 | R21 的依赖说明 | R21 的抽屉映射是测试输入假设，但确为复现夹具期望而选：PRD 自己的 P2 示例是「备婚孕产」，若把 `婚庆` 也归入 P2，内核按 §6.4 会选天猫「婚庆」（主源 0.7 × 置信度 0.8 > 抖音辅源 0.3），与夹具期望的抖音「孕产」不符。这是规则的结果而非缺陷；补一条全 P2 映射的对照用例把这层依赖钉住 | 第 1 轮应修 8 |
| 待裁定 | R13（E1 就绪口径） | PM-Agent 不自行裁定，交用户决定：保持 `valid_review_count >= 30`（与已合入的 #5 夹具 `MOCK-02 / 04 / 06` 及其测试一致），或改用 PRD 五处措辞所指的「有效好评数」`valid_positive_count >= 30`（改动需连带修订已合入夹具与其测试，并同步 #7） | 第 1 轮应修 4：PRD 写「有效好评数 ≥ 30」，规则键为 `m2.e1.ready_positive_count`，R13 用的是 `valid_review_count`，没有用户确认原话 |

### 9.6 第 2 轮独立复核后的裁定修订（2026-12-09，PM-Agent；见 [review.md](review.md) 第 2 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R35 | R32 修订（**取代 R29 与 R32**） | 第 2 轮复核指出 R32 相对 R29 变窄，属回退。`E0_BRAND_ORIGIN` 的生效判定改为 R29 的超集：`大牌 / 平替 / 同厂 / 代工厂 / 同一工厂 / 同一家工厂 / 同一产线 / 同一供应链 / 品牌(同款\|同源\|代工\|同厂) / (同源\|代工)(供应链\|工厂\|代工\|产线\|厂家)`。`E0_QC_METRIC` 的数字前置分支定义为：数字（可含小数点）+ 可选单位串（ASCII 字母数字与 `%℃°/²³·`，或中文单位词 `毫米水柱 / 毫米 / 千克 / 公斤 / 千帕 / 兆帕 / 小时 / 分钟 / 摄氏度 / 水柱 / 克 / 级 / 次 / 度 / 米 / 个 / 升 / 帕` 之一）+ 至多 2 个非数字字符 + 该词。`E0_FAKE_PHOTO` 不变 | 第 2 轮应修 1：`本产品由XX代工供应链生产`、`代工产线直发`、`与XX同源代工` 在 R29 下命中、在 R32 下漏拦。应修 5：R32 的「单位字符」未定义，`面料达到10000毫米静水压`、`达到4级色牢度`、`4级抗起球` 漏拦。「至多 2 个非数字字符」让 `186g，不易起球`（相隔 4 个字符）仍不命中 |
| R36 | 畸形 `product` 的错误形态 | 三个动作的 `product` 都必须是普通对象，否则抛 `E0_INPUT_INVALID`（R16） | 第 2 轮应修 2：R31 放宽后 `reject` 遇 `product: null` 抛原生 `TypeError`，遇数字 / 字符串 / 数组 / 空对象报 `E0_PRODUCT_MISMATCH`，属回退 |
| R31 补充 | `reject` 的两处说明 | ① `reject` 仍须「商品一致」（`product_id`、`skc_id` 与记录相同），缺此守卫的变异体必须被测试杀死；② 商品卡结构不合法时，驳回结果与记录里的 `badge_stage` 来自未经校验的 `valid_review_count`——记录此时已是 `rejected` 终态，#7 只查 `approved`，该值不参与任何放行判断 | 第 2 轮应修 4 与建议 4 |
| R34 补充 | 对照结论的依据表述 | 全 P2 映射下选到天猫「婚庆」，依据是融合显著度 = 权重 × 置信度 × 占比 × TGI / 100 的整体结果（夹具数据下 0.0954 对 0.0891，相差约 7%），不只是来源权重 | 第 2 轮建议 5 |
| R37 | 标签并列的「码点升序」 | 按 Unicode 码点逐位比较（不是 UTF-16 码元序）；两者只在星平面字符与 `U+E000`–`U+FFFF` 之间有别 | 第 2 轮建议 6；§6.4 写的是「码点升序」 |

### 9.7 用户确认记录（2026-12-09）

- **R13（E1 就绪口径）已获用户确认**：就「M2『E1 就绪』用哪个字段判 ≥ 30」这一问，用户选择「**有效评价数 ≥ 30 (Recommended)**」（2026-12-09，选项问答）。即保持 `valid_review_count >= 30`，§9.5 的「待裁定」自此以本条为准。
- **DDA 契约检查的补跑方式已获用户授权**：就「`verify_dda_contract.py` 如何补跑」这一问，用户选择「**经 SSH 从 MacBook 只读取回**」。授权范围：经已配置的 `macbook` 主机**只读**读取上游 DDA 契约 JSON 到本机 `.local/issue-6/` 临时目录后运行检查；不写对端任何文件，契约文件不入 Git。
- 上述两项确认**不包含** `git commit` / `git push` / PR / 合并授权，也不包含 R13 以外的其他裁定；其余裁定仍为「用户可否决」。
- **口径裁定已获用户确认**（2026-12-09，第二次问答）：就「实施中定的 38 条口径裁定是否确认」这一问，用户选择「**全部按现裁定 (Recommended)**」。**确认范围**：§5 与 §9.1–§9.8 的 R1–R38 现行文字；**不包含** `git commit` / `git push` / PR / 合并授权。§0 与 §9 各处「用户可否决」「未经用户显式确认」的表述自此以本条为准。
- **交付边界由用户明确**（2026-12-09，第二次问答）：就「Git 交付授权到哪一步」这一问，用户原话：「**你没看过开发流程吗？你是工程agent，做完后交付issue回执就可以了，后面不用管，要交给PM-agent完成**」。据此：本会话在 Issue #6 中承担工程 Agent 的交付责任，**交付到回执为止**；回执核验、提交推送、开 PR、合入 `main`、三端同步拉齐与关单由 PM-Agent 完成。本会话**不提交、不推送、不合并、不关单**。
- **DDA 契约检查**：用户告知 MacBook 在线（2026-12-09）。本会话经 `macbook` 主机 SSH 连接五次超时（22 端口）的原因待查；补跑方式仍按上面的授权（经 SSH 只读取回契约文件后在本机运行），由接手的 PM-Agent 或用户在 MacBook 在线可达时完成。

### 9.8 第 3 轮独立复核后的裁定（2026-12-09，PM-Agent；见 [review.md](review.md) 第 3 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R38 | 反编造黑名单的覆盖边界 | **本 Issue 不再扩充规则。** 以下记为已知限制，交 #10（Skills）在起草提示词里约束、并在拿到真实草案后复核：① 未覆盖的同源类宣称——`与XX同款`、`专柜同款`、`同一生产线`、`同一厂家`、`由XX代工`、`原单`、`尾单`、`原厂`、`高仿`、`复刻`；② 裸 `同厂` 会误拦 `不同厂家`、`共同厂区`、`与上代同厂生产`；③ 数字前置分支里，单位**紧贴**质检词时不超过 2 字的单位会被「至多 2 个非数字字符」窗口吸收；「单位后隔 1–2 字」的写法仍依赖单位词存在——多字单位词隔 1–2 字、单字单位词隔 2 字时，删去该单位词就会漏拦，所以回归用例对每个单位词都要逐一钉住；④ 该窗口会带来新的误拦，如 `克重186g，抗起球工艺`、`买2件，起球包退`（按 R28 由人工修订后批准兜底） | 第 3 轮复核意见。黑名单是确定性的第一道拦截，真正的放行门禁是人工审批；正则无法穷举同源类宣称，继续逐条加词会反复触发复核而无收敛点。PRD 点名的三类（虚构质检数值 / 大牌同源平替 / 未托管素人实拍图）已覆盖 |
| R36 补充 | 「普通对象」的原型语义 | `product` 的原型为 `Object.prototype` 或 `null` 都算普通对象（无原型对象被接受） | 第 3 轮建议 K5；与仓库内 `assertWritableData` 等处的既有口径一致 |
| 已知限制 | 最终分取整的浮点边界 | `Math.round` 在 .5 边界受浮点噪声影响：原值 `13.499999999999996`（精确值 13.5）实得 13。规格不要求容差，记录即可 | 第 2 轮建议 H3、第 3 轮建议 K6 |

## 10. 现行生效规则汇总（供 #9 / #10 接入；与 §5 / §6 / §9 冲突时以本节为准）

本节只是把分散在 §6 与 §9 各修订节里的现行口径集中重述，不引入新口径。

### 10.1 M1

- 可用平台 = `portraits_by_platform` 实际存在的键；四维灯色、红灯涉及平台、四档判定、`degraded_dimensions`、`allow_enter_m3`：按 §6.1（无后续修订）。
- `warning_codes` 固定顺序：`UNSUPPORTED_ENTITY`、`PROXY_SCORE_DISABLED`、`DEGRADED_DIMENSION_WEIGHTED`、`PLS_FEATURES_MISSING`、`PLS_GENE_MISSING`；`degraded` 恒带 `DEGRADED_DIMENSION_WEIGHTED`（R5）。只要有任一有效平台缺它应贡献的特征块，即使分数仍可算也带 `PLS_FEATURES_MISSING`；`proxy / unsupported` 不带任何 PLS 告警（R20）。
- 信封：`full / degraded` 走成功信封；`proxy` 走 `PROXY_SCORE_DISABLED` 失败信封；`unsupported` 走 `UNSUPPORTED_ENTITY` 失败信封；失败信封的 `data` 是完整安检结论，分数与编码恒 `null`（R1）。
- 融合分：三条公式与可算性按 §6.3；最终分 = `Math.round(min(100, max(0, 原值)))`（与 §6.3 同一公式；R33 更正的是分段 2 派发简报里的错误说法，不是 §6.3）。
- 基因融合：过滤、来源权重表、天猫置信度按 §6.4 第 1–3 步；排序、并列、代表基因与轨迹来源平台的选择都以保留 4 位小数后的融合显著度为准（R24）；标签并列按 Unicode 码点升序（R37）。
- 冲突判定覆盖抽屉内**全部**显著基因；代表基因不在前 3 时替换输出列表第 3 条（§6.4 第 4 步原文未限定前 3 条；R23 明确了判定范围，并规定了代表基因不在前 3 时的输出方式）。同一 `drawer + label` 在不同平台的 `category` 必须一致（R25）。
- 编码：`P[P2 代表标签·消费水位]×L[L1 代表标签·L3 代表标签]×S[S1 代表标签·S3 代表标签]`；消费水位按取整后的 `s_p3`：`>= 70` 高净值、`>= 45` 中腰、其余基础。
- 双水位：`view_mode='sensitive'`（默认）= 全店客群，`'seed'` = 新品尝鲜客（R8）。阈值在本变更为冻结常量，不提供运行时覆盖（R9）。`compare_entity_ids` 不进内核（R12）。
- 黄金样例的抽屉映射是测试输入假设（R21、R34）。

### 10.2 M2

- E1 就绪：`valid_review_count >= 30`（R13，用户已确认）。
- 商品卡校验规则按 §6.5，另加 `skc_id` 口径（R26）；`product_name`、`selling_points`、`defect_return_rate` 等不校验、不参与快照哈希。
- 草案结构：恰为三键 `physical_inference / continuation_proof / live_demo_checklist`（§6.6）；`draft_payload` 与其中嵌套的普通对象，原型为 `Object.prototype` 或 `null` 均可（与 R36 补充对 `product` 的口径相同）。
- 归一化：NFKC → 去除 `[\s\p{C}\p{Z}]`（`/gu`）→ 转小写（R30）。
- 反编造规则（下表是现行生效口径）：R35 修订了 §6.6 规则表的 `E0_QC_METRIC` 与 `E0_BRAND_ORIGIN` 两行并取代 R29、R32；`E0_FAKE_PHOTO` 在 R32 增补了后续词 `出片`；`E0_QC_CERTIFICATE` 仍是 §6.6 原文。

  | 规则码 | 命中条件（在归一化文本上） |
  |---|---|
  | `E0_QC_METRIC` | 词表 `静水压 / 透气率 / 透气量 / 防水指数 / 保温率 / 色牢度 / 起球 / 甲醛 / ph值` 之一后 12 个字符内出现数字；或「数字（可含小数点）+ 可选单位串 + 至多 2 个非数字字符 + 该词」，单位串 = ASCII 字母数字与 `%℃°/²³·` 的任意串，其后可再跟一个中文单位词（`毫米水柱 / 毫米 / 千克 / 公斤 / 千帕 / 兆帕 / 小时 / 分钟 / 摄氏度 / 水柱 / 克 / 级 / 次 / 度 / 米 / 个 / 升 / 帕` 之一） |
  | `E0_QC_CERTIFICATE` | `(第三方\|权威\|官方\|国家级)?(检测\|质检\|检验)(报告\|编号\|证书\|机构\|中心\|认证\|单位)`；或 `sgs / intertek / cti / tuv / bv` 作为独立词 |
  | `E0_BRAND_ORIGIN` | `大牌 / 平替 / 同厂 / 代工厂 / 同一工厂 / 同一家工厂 / 同一产线 / 同一供应链 / 品牌(同款\|同源\|代工\|同厂) / (同源\|代工)(供应链\|工厂\|代工\|产线\|厂家)` |
  | `E0_FAKE_PHOTO` | `素人` 后 8 个字符内出现 `实拍 / 上身 / 试穿 / 图 / 照片 / 出片`；或 `(实拍图\|上身图\|试穿图\|买家秀\|素人图)` 后紧跟 `已附 / 已上传 / 已提供 / 见附件 / 如下图 / 附件` |

  实现的分支排列把「`同源 / 同厂 / 代工` + 后随词」的复合分支排在裸 `同厂` 之前，只影响 `evidence`（如 `同厂供应链` 的 `evidence` 是完整片段而不是 `同厂`），不影响命中集合。

  违禁明细 `{ field, code, evidence }`，字符串形式 `${field}:${code}:${evidence}`；不做否定语境判断（R28）；覆盖边界见 R38。
- 审批流：动作表按 §6.6，另加——三个动作的 `product` 都必须是普通对象，否则 `E0_INPUT_INVALID`（R36，原型为 `Object.prototype` 或 `null` 均可）；`reject` **不要求**商品卡结构合法，但仍须记录为 `ai_draft` 且商品一致，结果与记录的 `badge_stage` 取校验函数给出的阶段（R31）；落盘记录的 `fabrication_check_passed / fabrication_violations` 始终是 AI 原草案落盘时的结果（R27）。
- 快照哈希：按 §6.6（R17），`approve` 校验、`reject` 不校验。
