# AO 内核 M6 + M7：E1 口碑复盘与治理提案、双轨货渠分货、跨店调拨与偏差验真

- **change-id**：`ao-core-m6-m7-kernel`
- **日期**：2026-12-10
- **关联 Issue**：gadfly-hbo/AO-Workspace#8（Phase 1 · M6+M7）
- **起草**：工程 Agent 会话（Issue #8 的领取与执行方）。第 5 节的「实施裁定」是工程 Agent 会话依《工程规范》§1「执行依据优先级」，对 Issue 正文与冻结规格未写明之处作出的，**待 PM-Agent 在回执核验时复查，用户可否决**。
- **规格锚点**（均已确认冻结）：v2 双模规格书 `docs/prd/ao-workbench-v2-agent-spec.md` §2.1、§2.2、§2.5（工具 6–8）、§2.6、§3.2、§3.4、第 6 章 Phase 1；v1 PRD `docs/prd/ao-workbench-prd-v2.0.md` §1.5、§3.6、§3.7、第 4 章 `m6.*` / `m7.*`、§5.4、§5.6、§5.7、§5.8；原型 `docs/demo/ao-workbench-v2-dual-mode-demo.html` M6 / M7；工程规范 `docs/engineering-workflow.md` v4.4；#5 规格 `openspec/changes/ao-core-foundation-ts-monorepo/spec.md` R8 / R13 / R23（夹具口径）；#7 规格 `openspec/changes/ao-core-m3-m4-m5-kernel/spec.md` §9（现行生效口径）。
- **基线**：`3acbe52`（`main`，含 #5 交付 `046bb43`、#6 交付 `ccfddc0`、#7 交付 `3acbe52`）。基线实测：`pnpm check` 退出 0，32 files / 999 tests；AO 三项固定检查 `PASS`。

## 0. 确认原话与边界

用户原话（本会话，2026-12-10）：

> 1、读取仓库开发流程规范
> 2、领取并开发Issue #8 https://github.com/gadfly-hbo/AO-Workspace/issues/8

选项问答确认（本会话，2026-12-10）：

- 就「PRD 没给 M7 匹配分权重、S/A/B 分档、分货比例、调拨件数的数值……是否按最小默认口径实现」，用户选择「**按建议口径实现 (Recommended)**」。生效范围＝第 5 节带 ★ 的 8 条派生口径（R1、R3 的锁止部分、R4、R15、R16、R17、R18、R19）。
- 就「是否授权只读取回上游 DDA 契约文件」，用户选择「**授权只读取回 (Recommended)**」。范围仅限当次：经 SSH 只读复制 MacBook 上的 `domain-data-contract-v1.json` 一个文件到本 Issue 工作树的 `.local/issue-8/`，不入 Git，不写对端任何文件。

- **确认边界**：确认的生效范围＝Issue #8 正文的目标范围、不做事项与验收标准（规格锚点为上述已冻结章节）加上述 8 条派生口径。**不含** `git commit` / `git push` / PR / 合并授权，不含其他 Issue。
- **角色**：本会话在 Issue #8 中是**工程 Agent（执行方）**，交付到回执为止（《工程规范》§4.1 第 4 条）；回执核验、Git 交付、合并、三端同步、清理与关单由 PM-Agent 执行。

## 1. 目标与完整可观察结果

在 `packages/ao-core/src/m6/`、`src/m7/` 落地 M6、M7 确定性内核（基于 `MOCK-06` / `MOCK-07` 合成夹具，不接上游三仓与真实外部模型）。完成后可观察到：

1. **M6 E1 口碑复盘**：对单款核验「上架 ≥ 14 天且有效评价 ≥ 20 条」聚类门禁；锁止时以 `CLUSTERING_GATE_UNMET` 失败信封披露所差天数 / 条数与款级经营指标，不输出任何评价词；解锁时给出新增好评词、差评排雷提示、改版反馈、款级经营指标与「高分低销 / 低分爆卖」异常标注，并把人工确认的 V2 实证 `B` 升级落盘 `ao_e1_benefit_evolution`、导出「DKA/DOA 治理提案包」结构（不写文件、不触达三仓）。
2. **M7 路径 A 新品预测分货**：以 `feature_scope="pre_launch_only"` 请求调用外部只读预测适配器（提供确定性合成 Mock Provider），校验响应，算出货渠匹配分、优先级与首发分货比例，推荐结果落盘预测轨道；外部模型不可用、超时或响应不合法时显式报错，不用任何默认值顶替。
3. **M7 路径 B 在售货渠审计**：`distinct_buyer_uv < 2,000` 时以 `INSUFFICIENT_UV_SAMPLE` 失败信封拦截，不出匹配分与调拨建议；达标时按「调出 < 45、调入 ≥ 70、差值 ≥ 20」生成跨店调拨建议并落盘 `ao_transfer_allocation_ledger`（`pending`），支持人工逐条采纳 / 驳回且重复决策被拒；有历史预测快照时物理隔离地并排输出预测画像与真实画像，算出 `MAE_dim` 与 `TopK_Overlap`，报告落盘 `ao_model_deviation_report`。
4. **门禁**：`pnpm typecheck / build / test / test:coverage / smoke` 全 `PASS`，覆盖率四项 ≥90%；AO 三项固定检查 `PASS`；工作树无数据库与数据文件。

## 2. 验收条目

| ID | 验收标准 | 对应 Issue #8 验收 |
|---|---|---|
| `AO-M6-01` | **聚类门禁**：`days_since_launch >= 14` 且 `valid_review_count >= 20` 才解锁；任一不满足返回 `ok=false` + `CLUSTERING_GATE_UNMET`，诊断上下文键序见 §6.1，含 `gap_days = max(0, 14 − 上架天数)`、`gap_reviews = max(0, 20 − 有效评价数)` 与款级经营指标；**不含**任何评价词、新增词、异常标签、排雷 / 改版文案；零写入零广播。边界：恰 14 天 / 20 条解锁，13 天 / 19 条锁止；13 天 25 条 → 差 1 天 0 条；20 天 19 条 → 差 0 天 1 条；13 天 19 条 → 差 1 天 1 条。`inspect` / `adopt_v2_b` / `export_proposal` 三个动作在锁止态都被拦 | 验收 1 |
| `AO-M6-02` | **新增好评词**：`new_positive_terms` = 正向高频词中「去首尾空白后」与任一 V1 企划卖点逐字不同的词，保持输入顺序；与 V1 逐字相同的词不出现；内核不生成、不改写、不重排任何词。空白词、列表内重复、正负向列表互相重复 → `M6_INPUT_INVALID` | 目标范围 · M6 |
| `AO-M6-03` | **异常捞取**：解锁态按 `prior_m_score >= 60` 且 `sell_through_rate < 0.35` → `high_score_low_sale`；`prior_m_score < 60` 且 `sell_through_rate >= 0.70` → `low_score_hit`；其余 `normal`。0.35 / 0.70 直接比较（恰 0.35 不算低销，恰 0.70 算爆卖）。`prior_m_score` 与 `prior_quadrant` 不一致（M ≥ 60 但象限为 Q3 / Q4，或 M < 60 但象限为 Q1 / Q2）→ `M6_INPUT_INVALID`。锁止态不评估、不输出 `anomaly_tag`（R3） | 目标范围 · M6 |
| `AO-M6-04` | **差评双路分流**：解锁且有负向词时 `size_warning_to_m5`、`planning_redesign_note` 为 §6.3 固定模板字符串；无负向词时两者为 `null`。模板只拼装事实 | 目标范围 · M6 |
| `AO-M6-05` | **升级 V2 实证 B**：`adopt_v2_b` 必须带非空白 `approved_by`（缺 → `M6_REVIEWER_REQUIRED`）与非空 `adopted_benefit_terms`，且每项都在 `new_positive_terms` 内（否则 `M6_TERM_NOT_ADOPTABLE`）；以上失败均零写入零广播。成功后 `ao_e1_benefit_evolution` 该款恰一条记录（§6.4 键序）并恰好广播一条 `runtime.mutated`。重复采纳：请求的词全部已采纳 → 零写入零广播；部分已采纳 → 只追加新词 | 目标范围 · M6 |
| `AO-M6-06` | **治理提案包**：`export_proposal` 必须带 `approved_by`；`e1_to_v2_benefit_upgrades` 为该款全部已采纳词（含评价引用计数与采纳时间），`ao_weight_calibration_notes` 在异常标签非 `normal` 时恰一条、为 `normal` 时为空；两者皆空 → `M6_PROPOSAL_EMPTY`，零写入。成功后记录的 `governance_export_batch` 等于 `proposal_batch_id`，恰好一条广播；内核不写任何文件 | 目标范围 · M6 |
| `AO-M6-07` | **黄金样例 MOCK-06**：三款的 `clustering_unlocked`、`error_code`、`gap_days`、`gap_reviews` 与解锁款的 `anomaly_tag`，与夹具 `expected.cases` 逐字段相等；`scope` 恒为 `product_global_only`；锁定两款按 R3 不输出 `anomaly_tag` | 目标范围 · M6 |
| `AO-M6-08` | **落盘与重放**：记录 `data` 键序与 §6.4 一致；关闭重开读取一致；同输入 + 同注入时钟 / 标识两次调用 `JSON.stringify` 相等；返回对象与嵌套结构冻结；`inspect` 不写库不广播 | 目标范围 · M6 |
| `AO-M6-09` | **输入校验**：`input` 键集按动作固定（§6.1），出现其他键、数值越界、缺必填项均抛 `M6_INPUT_INVALID`；`inspect` 携带 `adopted_benefit_terms` 或 `approved_by`、`export_proposal` 携带口碑词均被拒；校验失败零写入零广播 | 目标范围 · M6 |
| `AO-M7-01` | **适配器接口与 Mock Provider**：`M7ExternalPortraitProvider.infer(request)` 返回 `Promise`；请求体键集与 PRD §5.4 `InferenceRequest` 一致（§6.6），`feature_scope` 恒为 `pre_launch_only`，`JSON.stringify(request)` 不含评价、经营、库存、UV 等任何上市后字段；`createMockPortraitProvider` 是确定性合成 Provider，模型版本恒为 `M7_MOCK_MODEL_VERSION`（含 `MOCK`），可模拟「不可用」与「挂起」 | 目标范围 · M7 路径 A |
| `AO-M7-02` | **防泄漏前置**：路径 A 任一商品 `lifecycle_stage !== 'pre_launch'` → `M7_PRODUCT_NOT_PRE_LAUNCH`，**不调用外部模型**，零写入；商品字段不合法 → `M7_INPUT_INVALID` | 目标范围 · M7 路径 A |
| `AO-M7-03` | **外部模型失败**：未提供 Provider → `M7_EXTERNAL_MODEL_REQUIRED`；Provider 抛错、reject 或超过超时（默认 10000 ms，可注入）→ `M7_EXTERNAL_MODEL_UNAVAILABLE`，原始原因保留为 `cause`；三种情形都不产生推荐、不落盘、不广播，且不留未处理拒绝 | 目标范围 · M7 路径 A |
| `AO-M7-04` | **响应校验**：`request_id` 与发出的不一致、缺款 / 重复款 / 多出款、`status` 非法、`confidence` 越界、`ok` 款缺 `predicted_pls_code`、向量 7 维不全 / 越界 / 全零、`top_l_genes` 不足 3 个或有重复、`generated_at` 不可解析、模型版本与调用方提供的溯源值不一致 → `M7_EXTERNAL_RESPONSE_INVALID`，零写入 | 目标范围 · M7 路径 A |
| `AO-M7-05` | **货渠匹配分**：`match_score = Math.round(100 × cos(u_pred, u_entity))`，7 维先归一到 [0, 1]（占比维取原值，评分维 ÷ 100），权重全为 1（§6.6 含手算对照）；候选实体向量为零向量 → `M7_INPUT_INVALID`，预测向量为零向量 → `M7_EXTERNAL_RESPONSE_INVALID` | 目标范围 · M7 路径 A |
| `AO-M7-06` | **优先级与分货比例**：`match_score >= 70` → `S`；`45 <= score < 70` → `A`；`< 45` → `B`（边界 69 / 70、44 / 45）。比例 = 本店分 ÷ 所有 ≥ 45 分候选店分之和，< 45 分记 0；按万分位最大余额法取 4 位小数，合计恰为 1；无 ≥ 45 分候选时全为 0 | 目标范围 · M7 路径 A |
| `AO-M7-07` | **路径 A 输出与落盘**：排序 = 商品输入顺序 → 匹配分降序 → `entity_id` 码点升序；`persist_ledger=true`（默认）时每条推荐写一条 `A_pre_launch` 台账（§6.7 键序），全部在同一事务内完成，提交后每条一次广播；`persist_ledger=false` 时 `ledger_id` 为 `null`、零写入零广播；`rejected_missing_features` 的款只进 `unpredicted_products`；全部款被拒 → `recommendations: []` 的成功信封、零写入 | 目标范围 · M7 路径 A |
| `AO-M7-08` | **黄金样例 MOCK-07 ①**：`feature_scope`、`external_model_version` 与夹具 `expected.pre_launch_verdict` 相等，推荐条数等于候选门店数；响应里的模型版本写入溯源 `external_model_version` | 目标范围 · M7 路径 A |
| `AO-M7-09` | **UV 门禁**：`distinct_buyer_uv < 2000` → `ok=false` + `INSUFFICIENT_UV_SAMPLE`，诊断上下文恰为 `{ product_id, current_uv, required_uv }`，不含匹配分、调拨建议、偏差，零写入零广播；边界 1999 拦、2000 放；`audit` 与 `export_deviation` 都受门禁，即使同时传了门店匹配分也不输出；路径 B 商品为 `pre_launch` → `M7_PRODUCT_PRE_LAUNCH` | 验收 1 |
| `AO-M7-10` | **跨店调拨建议**：调出 = `match_score < 45` 且 `available_stock_qty > 0`，调入 = `match_score >= 70`；每个调出门店至多一条建议，调入取匹配分最高者（并列取 `shop_id` 码点升序）；`match_delta = 调入分 − 调出分`，小于 20 不生成；`suggested_transfer_qty = max(1, floor(库存 × 0.5))`；边界 44.9 / 45、69.9 / 70；无货的错配店、无达标调入店时不出建议；建议顺序 = 调出门店在输入中的顺序 | 验收 1 |
| `AO-M7-11` | **黄金样例 MOCK-07 ②③**：② 返回 `INSUFFICIENT_UV_SAMPLE`，诊断 `current_uv: 1420`、`required_uv: 2000`；③ 生成恰一条建议并与夹具 `expected.transfer_suggestion` 逐键相等（`LEDGER-SYN-2612-0001`，KM-01 → CD-02，差 38），对照对 GZ-04 → SZ-05（差 12）不生成，`buyer_uv: 2650` | 验收 1 |
| `AO-M7-12` | **采纳 / 驳回**：须带 `ledger_id` 与非空白 `decided_by`（缺 → `M7_DECIDER_REQUIRED`）；记录不存在 → `M7_LEDGER_NOT_FOUND`；`product_id` 不符 → `M7_LEDGER_PRODUCT_MISMATCH`；非 `B_post_launch` 记录 → `M7_LEDGER_PATH_MISMATCH`；已 `adopted` 或 `rejected` → `M7_LEDGER_ALREADY_DECIDED`（重复采纳、采纳后驳回、驳回后采纳都拒）；以上失败零写入零广播。成功后在事务内更新，恰好广播一条 `update` 事件；关闭重开状态仍在 | 验收 3 |
| `AO-M7-13` | **双轨偏差**：`mae_dim` 与 `topk_overlap` 按 §6.9 计算，MOCK-07 ③ 手算得 `mae_dim = 1`、`topk_overlap = 2 / 3`；`pred_portrait_snapshot` 与 `obs_portrait_snapshot` 是两个独立对象，`source` 分别恒为 `external_model_prediction` 与 `dda_observed_portrait`，任一方缺失时不产生报告；有历史预测时 `audit` 落盘一条 `ao_model_deviation_report`（`exported_to_external_at: null`）并在 `deviation_eval.report_id` 回显；无历史预测时 `audit` 的 `deviation_eval` 为 `null`，`export_deviation` 报 `M7_PREDICTION_HISTORY_MISSING`；`export_deviation` 新建一条 `exported_to_external_at` 为执行时刻的报告 | 验收 2 |
| `AO-M7-14` | **重放与不可变**：同输入 + 同 Provider 响应 + 同注入时钟 / 标识两次调用 `JSON.stringify` 相等；返回对象与嵌套结构冻结 | 目标范围 |
| `AO-M7-15` | **输入校验**：`input` 键集按动作固定（§6.6、§6.8），门店重复、匹配分越界、库存非非负整数、画像维度缺失或越界、`observed_portrait` 出现键集以外的键等均抛 `M7_INPUT_INVALID`；校验失败零写入零广播 | 目标范围 |
| `AO-CORE-07` | **门禁**：`pnpm typecheck` / `pnpm build` / `pnpm test` / `pnpm test:coverage` / `pnpm smoke` / `pnpm check` 退出码均为 0，覆盖率四项 ≥90%；公开 `.d.ts` 不出现 `node:` 导入、`NodeJS.`、`Buffer`；主入口不导出夹具；AO 三项固定检查 `PASS`；工作树无 `*.db` / `*.sqlite` / `*.duckdb` / `*.wal` / `*.shm` / `*.csv` / `*.sql` | 验收 4 |

`AO-M6-01` ~ `AO-M6-09`、`AO-M7-01` ~ `AO-M7-15` 均须有正向与反向单测（含边界与禁止副作用断言），并留存真实 RED 证据。

## 3. 范围与不做事项

**做**：Issue #8「目标与范围」三项——M6（`ao_review_e1_and_export_proposal` 对应内核）、M7 路径 A（`ao_predict_channel_allocation` 对应内核，含适配器接口与合成 Mock Provider）、M7 路径 B（`ao_audit_channel_transfer_and_eval` 对应内核），以及三者在 `@ao/core` 主入口的导出。

**不做**（沿用 Issue #8，并补充本变更边界）：

- 不训练、不微调、不在 AO 内实现任何模型（NG-04）；不对接真实外部模型服务（#16）、上游三仓与真实快照（#14 / #15）。
- 不修改 M1–M5 模块、夹具 `src/fixtures/**`（含 SHA-256 钉值）、`src/envelope.ts`、`src/fail-closed.ts`、`src/traceability.ts`、`src/runtime/**`、`scripts/smoke.mjs`、`src/ao_workspace/`、`tests/consumer/`、`contracts/`、`docs/`、`AGENTS.md`、`README.md`、`.gitignore`。
- 不实现 `upstream-readonly-mcp`、`ao` CLI、Skill、前端（#9–#13）。
- 不做抖音单账号级销售复盘（NG-03）；M6 恒为款级全域视角。
- 不实现评价分词聚类与语义去重：评价词及引用计数由调用方显式传入，内核只做逐字去重（R1）。
- 不实现 M5 读取排雷提示的自动注入（M5 已冻结；由 #9 / #13 读 `ao_e1_benefit_evolution` 对接）。
- 不实现治理提案包的文件写出或向三仓的任何写入（内核只返回结构并记录批次号，R11）。
- 不实现路径 A 推荐的采纳 / 驳回（v2 规格只定义了跨店调拨的采纳 / 驳回，R27）。
- 不实现 AO Config Plane 的阈值调整、审计与版本化（阈值在本变更为冻结常量）。
- 不引入任何运行时依赖，不 fork 或修改任何三方包。

## 4. 允许修改路径

- `packages/ao-core/src/m6/**`（新建）
- `packages/ao-core/src/m7/**`（新建）
- `packages/ao-core/src/index.ts`（仅追加导出，不删改既有导出）
- `openspec/changes/ao-core-m6-m7-kernel/result.md`（实现者按分段追加；`spec.md`、`review.md` 由工程 Agent 会话维护）
- 本地证据（不入 Git）：`.local/issue-8/**`

约束：

- 生产代码（`m6/`、`m7/` 下非测试文件）不得 `import` 夹具模块（`../fixtures/**`）。夹具类型以结构兼容方式消费。跨模块只经桶文件导入公开面：M6 → `../m3/index.js`（只读象限分界常量，R36）；M7 不依赖 M1–M6。
- 测试支撑数据（合成的评价词计数、商品卡、门店、画像等）只能写在 `*.test.ts` 文件内；不得新增非测试的测试辅助模块。Mock Provider 是交付物而非测试辅助（R37），合成夹具数据不得写进它。
- 测试数据库只写 `os.tmpdir()` 并在用例结束后清理；`.local/issue-8/` 内不得出现数据库或原始数据文件。
- 构建产物、覆盖率报告与缓存只能落在已被忽略的位置（`dist/`、`node_modules/`、`.local/`）。
- `.qoder/` 不纳入版本管理；不执行任何 Git 写命令。

## 5. 实施裁定（工程 Agent 会话作出；待 PM-Agent 核验，用户可否决）

★ = 开工时已获用户确认的派生口径（§0）。

### 5.1 M6

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R1 ★ | 新增好评词的口径 | 内核不做分词聚类与语义匹配。`e1_positive_terms`、`e1_negative_terms` 与引用计数由调用方（上游聚类结果）显式传入；「新增」= 去首尾空白后与任一 V1 企划卖点逐字不同 | PRD §3.6「语义去重比对」无法在确定性内核内完成；逐字比对只会多列（语义相同但字面不同的词仍被列为新增），不会编造出买家没说过的词。与 #7 R1「公式输入由上层显式喂入」同构 |
| R2 | 评价词与引用计数的形状 | 正向、负向词都是非空白字符串数组（可为空数组），去首尾空白后列表内不得重复、正负向之间也不得重复。引用计数是可选的 `review_ref_counts` 映射（词 → 非负整数）；键必须是上述词之一，值不得大于 `valid_review_count`；未提供的词计 `null` | 夹具 MOCK-06 的词是字符串数组；PRD 治理提案包要求「含评价引用计数」。计数缺失如实记 `null`，不补 0 |
| R3 ★ | 异常捞取的依据与门禁 | 只在聚类解锁态评估；高分线取 `M3_RULES.quadrantCutoffs.m`；售罄率线 0.35 / 0.70 取 PRD 第 4 章。锁止态不评估、不输出 `anomaly_tag`。**夹具 MOCK-06 两个锁定用例的 `anomaly_tag: 'normal'` 是为保持行形状统一而填的占位，不作为内核必须复现的结论**（同 #7 R11 先例） | PRD §3.6 状态机把 MAP 交叉矩阵放在 `ClusteringReady → ReviewAndSplit` 之后；「未评估」写成 `normal` 属于「暂无问题」占位，违反 PRD §1.5 零假值铁律 |
| R4 ★ | 排雷提示与改版反馈 | `size_warning_to_m5`、`planning_redesign_note` 用 §6.3 的固定模板拼装事实，仅在解锁且有负向词时生成；退疵率不设门槛；不生成任何建议话术（文案由 Skill 起草） | PRD 的 `recommended_copy_tip` 是话术，属 LLM 职责（v2 §2.1）；PRD 未给退疵率阈值，原型里的 5% 只是徽章配色 |
| R5 | 款级经营指标必填 | `defect_return_rate` 与四项经营指标（售罄率、平均折扣、毛利率、可销周）都是必填有限数，范围见 §6.1；缺失或越界即 `M6_INPUT_INVALID` | 异常捞取依赖售罄率，指标缺失时无法判定，按 Fail-Closed 处理（「门禁无法判定即报错」）；可销周只要求非负 |
| R6 | 动作与写入 | `inspect` 只读不落盘；`adopt_v2_b`、`export_proposal` 落盘。`ao_e1_benefit_evolution` **每款一条记录**：按 `product_id` 查找，存在则更新、不存在则新建。`evolution_id` 默认 `'EVO-E1-' + UUID`，`proposal_batch_id` 默认 `'GOV-E1-' + UUID`，都可注入 | PRD §5.6 该表的字段是每款的累计状态（`adopted_v2_benefit`、`governance_export_batch`），按款一条最自然；默认标识做法与 #6 / #7 一致 |
| R7 | 人工确认 | `adopt_v2_b` 与 `export_proposal` 必须带非空白 `approved_by`，缺失抛 `M6_REVIEWER_REQUIRED`；`inspect` 不得携带 `adopted_benefit_terms` 或 `approved_by`，`export_proposal` 不得携带口碑词与卖点 | v2 §3.4 第 4 条「升级实证利益词与导出提案包必须经治理员 / 企划确认」；入参被静默丢弃会误导留痕（同 #7 R6） |
| R8 | 采纳范围与重复采纳 | 只能采纳当前 `new_positive_terms` 里的词；`adopted_benefit_terms` 非空、去空白后不得重复。已采纳的词再次采纳是幂等的：请求全部已采纳 → 零写入零广播；部分已采纳 → 只追加新词，已采纳词的 `adopted_at` 不变 | 防止 Agent 采纳买家没说过的词；v2 §5.4「绝不重复要求已审批过的操作」 |
| R9 | 提案包的构成与空包 | `e1_to_v2_benefit_upgrades` = 该款全部已采纳词；`ao_weight_calibration_notes` = 异常标签非 `normal` 时恰一条（模板见 §6.3）；两者皆空抛 `M6_PROPOSAL_EMPTY`。提案包按款导出，`traceability` 只含 5 项强制键 | PRD §3.6 Step 3、提案包字段表；空包没有评审价值，导出空包等于伪造「有提案」 |
| R10 | 导出时的记录更新 | `export_proposal` 不重算口碑结论：只刷新记录的 `anomaly_tag`、`governance_export_batch` 与导出审计字段，其余字段保留；记录尚不存在时新建（口碑字段为空值） | 导出的内容来自已落盘的采纳记录与当前经营指标，不依赖当次口碑词 |
| R11 | 提案包不出内核 | 内核只返回提案包结构并记录批次号；写文件、传输与三仓评审由 #9 及人工承接 | v2 §3.4 第 4 条「严禁由 Agent 自动向 DDA / DKA / DOA 仓库写入」；PRD NG-05 零写回 |
| R12 | `deps.store` 必需 | M6 三个动作都要求 `deps.store`（`inspect` 需读既有升级记录以回显 `evolution_id` 与已采纳词）；缺失抛 `M6_STORE_REQUIRED` | 与 #6 / #7 一致：运行库是双模共享状态源 |
| R13 | 锁止态的诊断上下文 | 键序见 §6.1，含款级经营指标（v2 §2.6 要求「及当前款级经营指标」），不含评价词、异常标签、排雷 / 改版文案 | v2 §2.6 `CLUSTERING_GATE_UNMET` 的恢复动作 |

### 5.2 M7 共用口径

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R14 | 画像向量 | 7 个数值维的键名与顺序逐字取自 PRD §5.4：`age_le30`、`age_31_40`、`age_ge41`、`female_ratio`、`s_p3_score`、`s_s1_score`、`s_fric_score`；占比维取 [0, 1]，评分维取 [0, 100]；`top_l_genes` 为至少 3 个非空白且互不重复的字符串，按排名序。年龄三档之和是否为 1 **不校验**（契约未规定，记入 §9） | 外部模型契约与夹具 MOCK-07 的形状 |
| R15 ★ | 货渠匹配分公式 | 见 §6.6：7 维归一到 [0, 1] 后做等权加权余弦，`Math.round(100 × cos)` | PRD §3.7 只写「加权余弦相似度映射至 0–100 分（`100 * cos(v_prod, v_entity)`）」并称输入为「标准化 PLS 画像向量」，未给权重；直接用原始单位时 0–100 的评分维会压倒 0–1 的占比维。等权是不引入额外假设的最小实现，权重冻结在 `M7_RULES` 待校准 |
| R16 ★ | 优先级分档 | `S`：`match_score >= 70`；`A`：`45 <= match_score < 70`；`B`：`match_score < 45` | 复用 PRD 第 4 章 `m7.transfer.match_score_thresholds` 的两条线（调入 ≥ 70、调出 < 45），不新增数字 |
| R17 ★ | 首发分货比例 | 见 §6.6：比例 = 本店匹配分 ÷ 所有 ≥ 45 分候选店的匹配分之和；< 45 分记 0；按万分位最大余额法取 4 位小数，有达标候选时合计恰为 1 | PRD 只列了字段 `suggested_initial_alloc_ratio`；按匹配分占比是连续、单调的最小实现 |
| R18 ★ | 调拨建议的配对与件数 | 每个调出门店至多一条建议，调入取匹配分最高且 ≥ 70 的门店；`suggested_transfer_qty = max(1, floor(调出门店可调拨库存 × 0.5))` | PRD 未给件数口径；留一半给调出门店自身需求是不引入额外假设的最小实现。按门店配对可避免同一批库存被承诺给多个调入店 |
| R19 ★ | 偏差指标 | `mae_dim` 按 PRD 公式用**原始单位**计算后保留 4 位小数；`topk_overlap = |Top3(L_pred) ∩ Top3(L_obs)| / 3`，不取整；逐维绝对误差 `dimension_mae` 各保留 4 位小数 | 夹具 MOCK-07 的手算说明（`(0.10 + 6.90) / 7 = 1.00`）钉住了原始单位；MAE 是浮点累加，取整只为消除浮点噪声，TopK 是小分母有理数无需取整 |
| R20 | 时钟、标识与阈值 | 时钟与各类标识可注入；阈值是冻结常量（PRD 第 4 章默认值 + 本规格派生值），不提供运行时覆盖 | 沿用 #6 R9 / R11、#7 R37：可重放与「结果变了规则版本也变」 |
| R21 | 适配器为异步接口，超时由内核兜底 | `infer(request)` 返回 `Promise`；内核以 `Promise.race` 施加超时，默认 `M7_RULES.externalModelTimeoutMs = 10000`，`deps.timeoutMs` 可覆盖（必须为正的有限数）。Provider 抛错、reject、超时一律 `M7_EXTERNAL_MODEL_UNAVAILABLE`，原始错误作 `cause`；超时后迟到的结果或拒绝一律丢弃，不得产生未处理拒绝 | 外部推理是网络调用，只能异步；Runtime Store 事务要求同步回调，故先取响应再开事务。「超时显式报错」不能只依赖适配器实现 |
| R22 | 请求构造 | 请求体只含 PRD §5.4 的键（§6.6）。`request_id` 由内核生成（默认 `'REQ-PRED-' + UUID`，可注入）；`dda_snapshot_id` 取 `deps.traceability.dda_snapshot_id`；`selling_points` 仅在商品带非空卖点数组时携带 | 「严禁将任何上市后销量、评价或库存字段传入 Request」 |
| R23 | 响应校验的宽严 | 已知键严格校验（清单见 §6.7）；响应对象里的未知键忽略 | 外部服务可演进；只拦会改变结论的问题 |
| R24 | 路径 A 的溯源 | 信封与落盘记录的 `external_model_version` 取**响应**里的版本；调用方在 `deps.traceability.external_model_version` 提供了不同的值 → `M7_EXTERNAL_RESPONSE_INVALID`；`executed_at` 取响应校验通过后的注入时钟时刻 | PRD §1.5「未调用记 N/A，调用则记实际版本」；调用方与响应矛盾时不得静默取其一 |
| R25 | `rejected_missing_features` | 该款不产生推荐、不落盘，列入 `unpredicted_products`；全部款被拒时返回 `recommendations: []` 的成功信封 | 模型明确拒判是合法结果；如实列出而不是报错或补默认值 |
| R26 | 路径 A 台账 | 每条推荐写一条 `A_pre_launch` 记录（§6.8 键序），`decision_status: 'pending'`，不适用字段为 `null`，比例存 `suggested_alloc_ratio`；预测画像快照存入每条记录的 `predicted_portrait_json`（`snapshot_id` = `request_id`，`captured_at` = 溯源 `executed_at`） | PRD §5.6「路径 A 新品分货推荐清单快照」；快照必须留存才能在上市后做偏差验真 |
| R27 | 路径 A 不提供采纳 / 驳回 | `adopt` / `reject` 只作用于 `B_post_launch` 记录；对 A 记录调用抛 `M7_LEDGER_PATH_MISMATCH` | PRD §3.7 状态机只在 `PathB_Audit → TransferLedger` 定义采纳 / 驳回；A 记录没有调出店与件数，套用调拨决策没有可执行的含义 |

### 5.3 M7 路径 B

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R28 | 路径 B 的门店匹配分是入参 | `stores[].match_score` 是 [0, 100] 的有限数（不要求整数），由上游适配器或调用方用同款公式得出；本变更不在路径 B 内由画像重算 | 夹具 MOCK-07 以入参形式给出四家门店的匹配分（#5 R13）；真实已购画像 × 门店画像的取数由 #14 承接 |
| R29 | UV 口径 | `distinct_buyer_uv` 为非负整数；门槛取 `M7_RULES.audit.minBuyerUv`（2000）；失败信封的诊断上下文恰为 `product_id`、`current_uv`、`required_uv` | v2 §2.2 示例 `{ "current_uv": 1420, "required_uv": 2000 }` |
| R30 | 路径 B 的生命周期 | `audit` 与 `export_deviation` 的商品须为 `icebreak` / `scale` / `clearance`；`pre_launch` 抛 `M7_PRODUCT_PRE_LAUNCH` | PRD §1.4「`pre_launch`……M7 仅可走路径 A」；v2 §2.6「如为新品，引导改走路径 A 预测分货」 |
| R31 | 历史预测快照的选取 | 取该款 `A_pre_launch` 记录中 `predicted_at` 最晚者；并列依次取 `request_id`、`ledger_id` 码点最大者 | 上架前可能多次推理，以最后一次为准；选取规则必须确定 |
| R32 | 偏差报告的落盘 | `audit` 在 UV 达标、有历史预测时生成并落盘一条 `ao_model_deviation_report`（`exported_to_external_at: null`），`deviation_eval.report_id` 即其 `report_id`（默认 `'RPT-DEV-' + UUID`，可注入）；`export_deviation` 总是新建一条 `exported_to_external_at` 为执行时刻的报告。每次审计各开一条报告 | PRD §1.5「每一份计算快照……偏差报告必须持久化」；观测画像随时间变化，每次审计是一份新的观测快照 |
| R33 | 采纳 / 驳回 | `decided_by` 必填（缺失抛 `M7_DECIDER_REQUIRED`）；`decision_note` 可选，提供时必须是非空白字符串，采纳与驳回都不强制填原因；只允许 `pending → adopted` 或 `pending → rejected`，终态不可再改 | v2 §3.4 第 3 条「必须由货盘运营逐条确认」；PRD §5.6 `decision_status(pending/adopted/rejected)` |
| R34 | 路径 B 台账 | 调拨建议全部在同一事务内写入；`ledger_id` 默认 `'LEDGER-' + UUID`，可注入（`deps.nextLedgerId`）；每次审计各开新记录，不做去重 | 与 #7 的 M3 审计、M4 方案「每次调用各开一条」一致；重复审计的展示去重交 #12 / #13 |
| R35 | 错误形态 | `CLUSTERING_GATE_UNMET`、`INSUFFICIENT_UV_SAMPLE` 走失败信封；其余以模块错误抛出（`M6KernelError`、`M7KernelError`，码表见 §6.10），不在 7 类码内，由 #9 映射成工具错误 | v2 §2.6 只定义这两类码归 M6 / M7；做法与 #7 R4 / R45 一致 |

### 5.4 跨模块

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R36 | 跨模块依赖方向 | M6 → M3（只读 `M3_RULES.quadrantCutoffs.m`，经 `../m3/index.js`）；M7 不依赖 M1–M6；两者都不反向、不导入夹具 | PRD §2.2「M6 校准 M/A 评分权重」以 M3 的分界为准；同 #7 R39 |
| R37 | Mock Provider 的落位与命名 | 放在 `src/m7/mock-provider.ts` 并随包导出。模型版本恒为常量 `M7_MOCK_MODEL_VERSION = 'ao-external-portrait-MOCK-v0.1.0'`；响应由调用方按款预置；`generated_at` 取注入时钟；可模拟「不可用」（reject）与「挂起」（不结算）。合成夹具数据不得写进该文件 | Issue 正文把「合成 Mock Provider」列为交付物，供 #9–#13 在 #16 接入前跑通全链路；名称含 `MOCK` 是为了不冒充真实模型（AGENTS.md 硬约束 5） |
| R38 | 并发验证范围 | 采纳 / 驳回的「读状态 → 判定 → 更新」在 `deps.store.transaction` 内完成；必测同进程的重复采纳与采纳后驳回。真实多进程并发不在本变更验证，记 `NOT_RUN` | 同 #7 R38：跨进程互斥由 Runtime Store 的 `BEGIN IMMEDIATE` 保证（#5 已测） |

## 6. 计算口径细则

### 6.1 M6 输入与门禁顺序

`reviewE1AndExportProposal(input, deps): AoEnvelope<M6Review>`，`input` 按 `action` 取三种键集之一（出现键集以外的键即 `M6_INPUT_INVALID`）：

| 键 | `inspect` | `adopt_v2_b` | `export_proposal` | 取值 |
|---|---|---|---|---|
| `action` | 必填 | 必填 | 必填 | `inspect` / `adopt_v2_b` / `export_proposal` |
| `product_id` | 必填 | 必填 | 必填 | 非空白字符串，且与 `product.product_id` 一致 |
| `product` | 必填 | 必填 | 必填 | 款级事实快照，见下 |
| `v1_selling_points` | 必填 | 必填 | 不允许 | 字符串数组（可为空），每项非空白 |
| `e1_positive_terms` | 必填 | 必填 | 不允许 | 字符串数组（可为空），每项非空白 |
| `e1_negative_terms` | 必填 | 必填 | 不允许 | 同上 |
| `review_ref_counts` | 可选 | 可选 | 不允许 | 普通对象，词 → 非负整数（R2） |
| `adopted_benefit_terms` | 不允许 | 必填 | 不允许 | 非空字符串数组，去空白后不得重复 |
| `approved_by` | 不允许 | 必填 | 必填 | 非空白字符串 |

`product` 的键集固定为 `product_id`、`days_since_launch`、`prior_m_score`、`prior_quadrant`、`review_stats`、`ops_snapshot`：

- `days_since_launch`：非负整数。
- `prior_m_score`：0–100 的整数；`prior_quadrant`：`Q1`–`Q4`；两者须满足「`prior_m_score >= M3_RULES.quadrantCutoffs.m` 当且仅当 `prior_quadrant` 为 `Q1` 或 `Q2`」。
- `review_stats` 键集固定：`valid_review_count`、`valid_positive_count`（非负整数，且好评数 ≤ 评价数）、`defect_return_rate`（[0, 1]）。
- `ops_snapshot` 键集固定：`sell_through_rate`、`avg_discount`、`gross_margin_rate`（均为 [0, 1]）、`weeks_of_supply`（≥ 0）。

`M6Deps`：`traceability`（上游三项必填，无默认值）、`store`（必需）、`now?`、`nextEvolutionId?`、`nextProposalBatchId?`。

门禁与计算顺序（前一步未通过不进入下一步；任何一步失败都零写入零广播）：

1. **deps**：不合法抛 `M6_STORE_REQUIRED` 或 `M6_INPUT_INVALID`。
2. **入参形状**：按键集、类型与范围校验，不合法抛 `M6_INPUT_INVALID`；`approved_by` 缺失或空白抛 `M6_REVIEWER_REQUIRED`。
3. **溯源**：`deps.traceability` 不合法抛 `M6_INPUT_INVALID`。
4. **聚类门禁**：`days_since_launch < 14` 或 `valid_review_count < 20` → 失败信封 `CLUSTERING_GATE_UNMET`，诊断上下文键序：`product_id`、`scope`、`clustering_unlocked`（`false`）、`days_since_launch`、`valid_review_count`、`required_min_days`、`required_min_reviews`、`gap_days`、`gap_reviews`、`ops_snapshot`。消息模板：`商品 {product_id} 上架 {days} 天、有效评价 {reviews} 条，未满足「上架 ≥ {minDays} 天且有效评价 ≥ {minReviews} 条」的聚类门槛（还差 {gap_days} 天 / {gap_reviews} 条），暂不输出评价聚类。`
5. **口碑结论**：新增好评词（R1）、异常标签（R3）、双路文案（R4）。
6. **动作**：
   - `inspect`：读取该款的升级记录，回显 `evolution_id` 与已采纳词，返回成功信封。
   - `adopt_v2_b`：按 R8 校验采纳范围；全部已采纳 → 直接返回；否则在事务内查找并更新 / 新建记录，返回成功信封。
   - `export_proposal`：读取记录并组包；按 R9 判空包；在事务内更新 / 新建记录（R10），返回成功信封。

### 6.2 M6 口碑结论

- **去空白**：所有词先 `trim()` 再参与比较与输出。
- **新增好评词**：按输入顺序保留「去空白后不等于任何一条去空白后的 V1 卖点」的正向词。
- **异常标签**：`prior_m_score >= M3_RULES.quadrantCutoffs.m && sell_through_rate < 0.35` → `high_score_low_sale`；`prior_m_score < M3_RULES.quadrantCutoffs.m && sell_through_rate >= 0.70` → `low_score_hit`；否则 `normal`。
- **数值格式**（只用于文案）：
  - 退疵率百分比 = `(defect_return_rate × 100).toFixed(1)`，如 `0.12 → 12.0`。
  - 售罄率百分比 = `String(Number((sell_through_rate × 100).toFixed(2)))`，如 `0.28 → 28`、`0.285 → 28.5`。
  - 折扣 = `String(Number((avg_discount × 10).toFixed(2)))`，如 `0.86 → 8.6`、`0.7 → 7`。

### 6.3 M6 固定模板

- `size_warning_to_m5`（有负向词时）：`尺码/版型排雷：买家集中反馈「t1」「t2」；终端退疵率 X.X%。`——词之间直接相连、无分隔符。
- `planning_redesign_note`（有负向词时）：`企划改版反馈：款 {product_id} 终端退疵率 X.X%，负向高频词「t1」「t2」。`
- `ao_weight_calibration_notes[].note`：
  - `high_score_low_sale`：`MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {st}% 低于高分低销线 35%，建议复核 M 分权重与定价折扣（平均折扣 {d} 折）。`
  - `low_score_hit`：`MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {st}% 达到低分爆卖线 70%，建议复核 M 分是否低估。`

模板文字与 35 / 70 两个百分数取自 `M6_RULES`，不散落在代码里。模板是派生默认文案，收口时交用户过目（同 #7「待用户确认：运营可见文案与派生值」）。

### 6.4 M6 输出与落盘

成功信封 `data`（`M6Review`）键序固定：

`product_id`、`action`、`scope`（恒 `product_global_only`）、`clustering_unlocked`（恒 `true`）、`days_since_launch`、`valid_review_count`、`gap_days`（恒 0）、`gap_reviews`（恒 0）、`defect_return_rate`、`ops_snapshot`、`prior_map { m_score, quadrant }`、`new_positive_terms`（字符串数组）、`top_negative_clusters`（负向词，字符串数组）、`term_review_ref_counts`（词 → 计数或 `null`；键为先全部正向词、后全部负向词，均按输入顺序）、`anomaly_tag`、`size_warning_to_m5`、`planning_redesign_note`、`adopted_v2_benefit`（`{ term, review_ref_count, adopted_at }` 数组）、`evolution_id`（无记录时 `null`）、`governance_proposal_bundle`（仅 `export_proposal` 非空）。

`ao_e1_benefit_evolution`（逻辑主键 `evolution_id`）`data` 键序：

`evolution_id`、`product_id`、`days_since_launch`、`valid_review_count`、`defect_return_rate`、`new_positive_terms_json`（`{ term, review_ref_count }` 数组）、`adopted_v2_benefit`（`{ term, review_ref_count, adopted_at }` 数组）、`size_warning_to_m5`、`planning_redesign_note`、`anomaly_tag`、`governance_export_batch`、`approved_by`、`approved_at`、`exported_by`、`exported_at`。

- `approved_by` / `approved_at`：最近一次升级采纳的确认人与时刻（从未采纳为 `null`）。
- `exported_by` / `exported_at`：最近一次导出的确认人与时刻（从未导出为 `null`）。
- 新建记录时口碑字段取当次结论；R10 的导出新建记录中，`new_positive_terms_json` 与 `adopted_v2_benefit` 为空数组、两段文案为 `null`、`approved_by` / `approved_at` 为 `null`。
- `adopted_at`、`approved_at`、`exported_at` 均取溯源 `executed_at`。
- 查找记录：`store.list('ao_e1_benefit_evolution', r => r.data.product_id === product_id)` 取第一条（运行库只经本内核写入该表，每款至多一条）。

治理提案包 `governance_proposal_bundle` 键序：

`proposal_batch_id`、`product_id`、`e1_to_v2_benefit_upgrades`（每项 `{ product_id, term, review_ref_count, adopted_at }`）、`ao_weight_calibration_notes`（每项 `{ product_id, anomaly_tag, prior_m_score, prior_quadrant, sell_through_rate, avg_discount, note }`）、`traceability`（只含 `TRACEABILITY_MANDATORY_KEYS` 的 5 项）。

### 6.5 M6 公开接口与错误码

```ts
// m6/index.ts（并经主入口再导出）
reviewE1AndExportProposal(input: M6Input, deps: M6Deps): AoEnvelope<M6Review>
M6_RULES   // 聚类门槛 14 / 20、售罄率线 0.35 / 0.70、三段固定模板；全部深冻结
M6KernelError
// M6_INPUT_INVALID | M6_STORE_REQUIRED | M6_REVIEWER_REQUIRED
// | M6_TERM_NOT_ADOPTABLE | M6_PROPOSAL_EMPTY
```

### 6.6 M7 路径 A：请求、匹配分、优先级与比例

`predictChannelAllocation(input, deps): Promise<AoEnvelope<M7AllocationPlan>>`（`async`，全部模块错误以 rejected promise 返回）。

`M7PredictInput` 键集固定：`products`（至少 1 项）、`candidate_entities`（至少 1 项）、`persist_ledger?`（布尔，默认 `true`）。

- `products[]`：`product_id`（非空白、不重复）、`lifecycle_stage`（必须为 `pre_launch`，否则 `M7_PRODUCT_NOT_PRE_LAUNCH`）、`tag_price`（> 0）、`product_season`（非空白）、`objective_attrs`（至少一项、键值均非空白字符串）、`selling_points?`（非空白字符串数组）。该类型是 `M2ProductCard` 的结构子集，调用方可直接传商品卡；因此**商品对象不按键集拒绝未知键**（如完整商品卡自带的 `review_stats`、`ops_snapshot`），内核只读取上述上架前特征，防泄漏由请求构造的白名单保证（须有用例：传入带上市后字段的完整商品卡，断言请求体里不出现这些字段）。
- `candidate_entities[]`：`entity_id`（非空白、不重复）、`portrait_vector`（`M7PortraitNumericVector`，R14）。

`M7PredictDeps`：`traceability`、`externalModel`（必需，`infer` 为函数）、`store?`（`persist_ledger=true` 时必需）、`now?`、`timeoutMs?`、`nextRequestId?`、`nextLedgerId?`。

执行顺序（前一步未通过不进入下一步）：deps → 入参形状 → 构造请求 → 调用外部模型（含超时）→ 响应校验 → 计算匹配分 / 优先级 / 比例 → 落盘。deps 校验阶段只检查 `deps.traceability` 的上游三项是非空白字符串（不合法抛 `M7_INPUT_INVALID`），**不读时钟**；溯源元包在响应校验通过后才构造（R24）。deps 或入参不合法时不得调用外部模型。注入的 `nextRequestId` / `nextLedgerId` 返回非字符串或空白字符串时抛 `M7_INPUT_INVALID`。

`selling_points` 的四种字面情形：缺省或空数组 → 请求体里不带该键；非空且每项为非空白字符串 → 携带；出现空白项或非字符串项 → `M7_INPUT_INVALID`。

**请求体**（键序固定）：

```json
{
  "request_id": "…",
  "dda_snapshot_id": "…",
  "feature_scope": "pre_launch_only",
  "products": [
    { "product_id": "…", "product_season": "…", "tag_price": 0, "objective_attrs": {}, "selling_points": ["…"] }
  ]
}
```

**匹配分**：记 7 维归一向量 `u`：`age_le30`、`age_31_40`、`age_ge41`、`female_ratio` 取原值，`s_p3_score`、`s_s1_score`、`s_fric_score` 除以 100。权重 `w_i` 全为 1。

`cos(a, b) = Σ(w_i × a_i × b_i) / (sqrt(Σ(w_i × a_i²)) × sqrt(Σ(w_i × b_i²)))`；`match_score = Math.round(100 × cos)`。任一方 7 维全为 0 时无法计算，按 AO-M7-05 报错。中间量不取整。

手算对照（实现与测试以此为准）：

| 例 | `u_pred` | `u_entity` | 手算 | `match_score` |
|---|---|---|---|---|
| A | `(0.5, 0.3, 0.2, 0.6, 0.8, 0.4, 0.2)` | 同左 | `cos = 1` | 100 |
| B | `(1, 0, 0, 0, 0, 0, 0)` | `(0, 0, 0, 1, 0, 0, 0)` | 点积 0 | 0 |
| C | `(0.5, 0.5, 0, 0, 0, 0, 0)` | `(0.5, 0, 0.5, 0, 0, 0, 0)` | 点积 0.25，模长 `√0.5 × √0.5 = 0.5` | 50 |
| D | `(0.5, 0.5, 0, 0, 0, 0, 0)` | `(0.6, 0.8, 0, 0, 0, 0, 0)` | 点积 0.7，模长 `√0.5 × 1`，`cos = 0.989949…` | 99 |

**优先级**：按 R16 对 `match_score`（整数）判档。

**首发分货比例**（按商品分别计算，R17）：

1. `aligned` = 该款候选中 `match_score >= 45` 者（按输出顺序）；其余比例恒为 0。
2. `aligned` 为空 → 全部为 0。
3. `total = Σ aligned 的 match_score`；对每个 `i`：`raw_i = score_i × 10000 / total`，`base_i = floor(raw_i)`，`frac_i = raw_i − base_i`。
4. `remainder = 10000 − Σ base_i`；把 `aligned` 按 `frac_i` 降序、并列按下标升序排列，前 `remainder` 个各加 1。
5. `suggested_initial_alloc_ratio_i = 最终整数 / 10000`。

手算对照：分数 `[80, 40, 60, 10]` → `aligned = [80, 60]`，`total = 140`；`raw = [5714.2857…, 4285.7142…]`，`base = [5714, 4285]`，`remainder = 1` 给小数部分更大的 60 → 比例 `[0.5714, 0, 0.4286, 0]`。分数 `[100, 100, 100]` → `[0.3334, 0.3333, 0.3333]`（余数 1 给下标最小者）。

### 6.7 M7 路径 A：响应校验、输出与落盘

**响应校验**（不通过抛 `M7_EXTERNAL_RESPONSE_INVALID`，零写入）：

1. 响应是普通对象；`request_id` 等于内核发出的 `request_id`。
2. `external_model_version` 为非空白字符串；`generated_at` 为 `Date.parse` 可解析的非空白字符串。
3. `predictions` 是数组，长度等于请求款数；每项是普通对象；`product_id` 去重后与请求款集合完全相等。
4. 每项 `status` 为 `ok` 或 `rejected_missing_features`；`confidence` 为 [0, 1] 的有限数。
5. `status = ok` 的项：`predicted_pls_code` 为非空白字符串；`predicted_pls_vector` 含 R14 的 7 个数值维且各自在范围内、`top_l_genes` 至少 3 个非空白且互不重复；7 维不全为 0。
6. 调用方提供了 `deps.traceability.external_model_version` 且与响应不一致（R24）。

**输出** `M7AllocationPlan` 键序：

`request_id`、`external_model_version`、`feature_scope`（恒 `pre_launch_only`）、`recommendations`、`unpredicted_products`、`persisted_ledger_count`。

- `recommendations[]` 每项键序：`product_id`、`predicted_pls_code`、`target_entity_id`、`match_score`、`priority_tier`、`suggested_initial_alloc_ratio`、`ledger_id`（不落盘时 `null`）。
- `unpredicted_products[]` 每项键序：`product_id`、`status`。
- 排序：商品输入顺序 → `match_score` 降序 → `entity_id` 码点升序（逐码点比较，不用 `localeCompare`）。

**台账记录** `ao_transfer_allocation_ledger`（逻辑主键 `ledger_id`）`data` 键序——A / B 两条路径共用同一键集，不适用者为 `null`：

`ledger_id`、`path_type`（`A_pre_launch` / `B_post_launch`）、`product_id`、`request_id`、`predicted_at`、`predicted_pls_code`、`prediction_confidence`、`predicted_portrait_json`、`external_model_version`、`feature_scope`、`source_shop_id`、`target_shop_or_account_id`、`buyer_uv_at_eval`、`match_score_source`、`match_score_target`、`match_delta`、`source_stock_qty`、`suggested_qty`、`suggested_alloc_ratio`、`priority_tier`、`decision_status`、`decision_note`、`decided_by`、`decided_at`。

路径 A 记录：`path_type = 'A_pre_launch'`；`request_id` = 请求标识；`predicted_at` = 溯源 `executed_at`；`predicted_portrait_json` = `{ snapshot_id: request_id, source: 'external_model_prediction', captured_at: predicted_at, vector }`（`vector` 含 7 维与 `top_l_genes`，键序同 R14）；`feature_scope = 'pre_launch_only'`；`decision_status = 'pending'`；`source_shop_id`、`buyer_uv_at_eval`、`match_score_source`、`match_delta`、`source_stock_qty`、`suggested_qty`、`decision_note`、`decided_by`、`decided_at` 为 `null`。

`ledger_id` 按输出顺序逐条取自 `deps.nextLedgerId?.()`（须返回非空白字符串），默认 `'LEDGER-' + randomUUID()`。全部推荐在一个 `deps.store.transaction` 内写入；任一条失败整体回滚；提交后每条一次广播。

### 6.8 M7 路径 B：入参、调拨建议与采纳 / 驳回

`auditChannelTransferAndEval(input, deps)`，`input` 按 `action` 取三种键集之一：

| 键 | `audit` | `export_deviation` | `adopt` / `reject` | 取值 |
|---|---|---|---|---|
| `action` | 必填 | 必填 | 必填 | `audit` / `export_deviation` / `adopt` / `reject` |
| `product_id` | 必填 | 必填 | 必填 | 非空白字符串 |
| `lifecycle_stage` | UV 达标时必填 | 必填 | 不允许 | `icebreak` / `scale` / `clearance`（R30） |
| `distinct_buyer_uv` | 必填 | 必填 | 不允许 | 非负整数 |
| `stores` | UV 达标时必填 | 不允许 | 不允许 | 至少 1 项，见下 |
| `observed_portrait` | UV 达标时必填 | 必填 | 不允许 | `{ snapshot_id, captured_at, vector }`，见下 |
| `ledger_id` | 不允许 | 不允许 | 必填 | 非空白字符串 |
| `decided_by` | 不允许 | 不允许 | 必填 | 非空白字符串（缺失抛 `M7_DECIDER_REQUIRED`） |
| `decision_note` | 不允许 | 不允许 | 可选 | 非空白字符串；缺省 `null` |

- `stores[]` 每项键集固定：`shop_id`（非空白、不重复）、`match_score`（[0, 100] 的有限数，R28）、`available_stock_qty`（非负整数）。
- `observed_portrait` 键集固定：`snapshot_id`（非空白）、`captured_at`（`Date.parse` 可解析）、`vector`（R14 的 7 维 + `top_l_genes`）。`source` 不在入参里，由内核恒置 `dda_observed_portrait`。
- `audit` 在 UV 未达标时允许省略 `lifecycle_stage`、`stores`、`observed_portrait`（夹具 MOCK-07 ② 只有标识、生命周期与 UV）。

`M7AuditDeps`：`traceability`、`store`（必需）、`now?`、`nextLedgerId?`、`nextReportId?`。

**`audit` 顺序**（任一步失败零写入零广播）：

1. deps 与入参形状（含动作键集）。
2. 生命周期（入参带 `lifecycle_stage` 且为 `pre_launch` 时抛 `M7_PRODUCT_PRE_LAUNCH`，R30）→ UV 门禁（R29，未达标返回失败信封，诊断上下文只含三键）→ 达标后的必填项校验（`lifecycle_stage`、`stores`、`observed_portrait` 必填且形状合法，`lifecycle_stage` 只接受 `icebreak` / `scale` / `clearance`）。
3. 调拨建议（R18）：
   - 调出候选 = `match_score < 45` 且 `available_stock_qty > 0` 的门店，按输入顺序。
   - 调入候选 = `match_score >= 70` 的门店；对每个调出门店取 `match_score` 最高者，并列取 `shop_id` 码点升序。
   - `delta = 调入分 − 调出分`；`delta < 20 − 1e-9` 时不生成（见 §9：在冻结阈值 45 / 70 下该差值恒大于 25，此判断是为 PRD 允许区间调整预留的前置约束）。
   - `suggested_transfer_qty = max(1, floor(available_stock_qty × 0.5))`；`match_delta` 保留 4 位小数（`Math.round(x × 10⁴) / 10⁴`）。
4. 偏差验真：按 R31 找历史预测；找到且入参带 `observed_portrait` 时按 §6.9 计算，否则 `deviation_eval = null`。
5. 在一个事务内写入：每条建议一条 `B_post_launch` 记录；有偏差结论时一条 `ao_model_deviation_report`。

**`B_post_launch` 记录**：`path_type = 'B_post_launch'`；`source_shop_id`、`target_shop_or_account_id`、`buyer_uv_at_eval`（= `distinct_buyer_uv`）、`match_score_source`、`match_score_target`、`match_delta`、`source_stock_qty`、`suggested_qty` 取建议值；`decision_status = 'pending'`；其余键为 `null`。

**`adopt` / `reject`**（顺序即错误优先级）：deps → 形状（`decided_by` 缺失抛 `M7_DECIDER_REQUIRED`）→ 事务内：`tx.get` 为 `null` 抛 `M7_LEDGER_NOT_FOUND` → `record.data.product_id !== product_id` 抛 `M7_LEDGER_PRODUCT_MISMATCH` → `path_type !== 'B_post_launch'` 抛 `M7_LEDGER_PATH_MISMATCH` → `decision_status !== 'pending'` 抛 `M7_LEDGER_ALREADY_DECIDED` → `tx.update` 写入 `decision_status`、`decision_note`、`decided_by`、`decided_at`（= 溯源 `executed_at`），其余字段保持原值。

**输出**（成功信封 `data`）：

- `audit` 键序：`product_id`、`action`、`lifecycle_stage`、`buyer_uv`、`required_uv`、`store_matches`（`{ shop_id, match_score, available_stock_qty }`，输入顺序）、`transfer_suggestions`、`deviation_eval`、`persisted_ledger_count`。
- `transfer_suggestions[]` 每项键序：`ledger_id`、`product_id`、`source_shop_id`、`source_match_score`、`source_stock_qty`、`target_shop_id`、`target_match_score`、`match_delta`、`suggested_transfer_qty`、`decision_status`（恒 `pending`）。
- `deviation_eval` 键序：`report_id`、`pred_portrait_snapshot`、`obs_portrait_snapshot`、`mae_dim`、`topk_overlap`；无历史预测时为 `null`。
- `adopt` / `reject` 键序：`ledger_id`、`product_id`、`action`、`path_type`、`source_shop_id`、`target_shop_or_account_id`、`suggested_qty`、`decision_status`、`decision_note`、`decided_by`、`decided_at`。

### 6.9 M7 双轨偏差

- 维度顺序 = R14 的 7 个数值维；`diff_d = |v_pred,d − v_obs,d|`。
- `dimension_mae[d] = Math.round(diff_d × 10⁴) / 10⁴`。
- `mae_dim = Math.round((Σ diff_d / 7) × 10⁴) / 10⁴`（用未取整的 `diff_d` 求和）。
- `topk_overlap = |{L_pred 前 3 个} ∩ {L_obs 前 3 个}| / 3`（集合按字符串逐字相等）。
- `pred_portrait_snapshot` 取自历史记录的 `predicted_portrait_json`；`obs_portrait_snapshot = { snapshot_id, source: 'dda_observed_portrait', captured_at, vector }`（取自入参）。两个对象分别构造，互不引用、互不合并，任何路径都不提供用一方覆盖另一方的入口。

MOCK-07 ③ 手算：`diff = [0.03, 0.02, 0.01, 0.04, 3.7, 3.0, 0.2]`，`(0.10 + 6.90) / 7 = 1.00 → mae_dim = 1`；Top3 交集 `{L1-通勤极简, L2-轻户外}` → `topk_overlap = 2 / 3`。

**`ao_model_deviation_report`**（逻辑主键 `report_id`）`data` 键序：

`report_id`、`product_id`、`buyer_uv`、`pred_portrait_snapshot_json`、`obs_portrait_snapshot_json`、`dimension_mae_json`、`mae_dim`、`top_gene_overlap_rate`、`external_model_version`、`exported_to_external_at`、`generated_at`。

- `external_model_version` = 历史预测记录的模型版本；`generated_at` = 溯源 `executed_at`。
- 报告记录的 `traceability` 在信封溯源的基础上把 `external_model_version` 换成该模型版本（`executed_at` 等其余 6 键不变）。
- `report_id` 取自 `deps.nextReportId?.()`，默认 `'RPT-DEV-' + randomUUID()`。

**`export_deviation`**：deps → 形状 → 生命周期 → UV 门禁 → 找历史预测（无 → `M7_PREDICTION_HISTORY_MISSING`）→ 计算 → 事务内新建一条 `exported_to_external_at = executed_at` 的报告。

输出键序：`report_id`、`product_id`、`action`、`lifecycle_stage`、`buyer_uv`、`required_uv`、`pred_portrait_snapshot`、`obs_portrait_snapshot`、`dimension_mae`、`mae_dim`、`topk_overlap`、`exported_to_external_at`。

### 6.10 M7 公开接口与错误码

```ts
// m7/index.ts（并经主入口再导出）
predictChannelAllocation(input: M7PredictInput, deps: M7PredictDeps): Promise<AoEnvelope<M7AllocationPlan>>
auditChannelTransferAndEval(input: M7AuditInput, deps: M7AuditDeps): AoEnvelope<M7AuditResult>
computePortraitMatchScore(product: M7PortraitNumericVector, entity: M7PortraitNumericVector): number
computeDeviationMetrics(pred: M7PortraitVector, obs: M7PortraitVector): M7DeviationMetrics
createMockPortraitProvider(options: M7MockPortraitProviderOptions): M7ExternalPortraitProvider
M7_MOCK_MODEL_VERSION
M7_RULES   // 特征范围、画像维度与权重、分档线、UV 门槛、调拨阈值与库存比例、偏差参数、超时；全部深冻结
M7KernelError
// M7_INPUT_INVALID | M7_STORE_REQUIRED | M7_EXTERNAL_MODEL_REQUIRED | M7_EXTERNAL_MODEL_UNAVAILABLE
// | M7_EXTERNAL_RESPONSE_INVALID | M7_PRODUCT_NOT_PRE_LAUNCH | M7_PRODUCT_PRE_LAUNCH
// | M7_LEDGER_NOT_FOUND | M7_LEDGER_PRODUCT_MISMATCH | M7_LEDGER_PATH_MISMATCH
// | M7_LEDGER_ALREADY_DECIDED | M7_DECIDER_REQUIRED | M7_PREDICTION_HISTORY_MISSING
```

- `computePortraitMatchScore` 与 `computeDeviationMetrics` 是纯函数：内核内部与它们同源，并导出供 #13 前端复用（同 #7 R50 的理由：口径必须同源，不另抄）。`computeDeviationMetrics` 返回 `{ dimension_mae, mae_dim, topk_overlap }`。
- `M7AuditResult` 是三种动作输出的联合类型；`auditChannelTransferAndEval` 用重载按 `action` 收窄返回类型。
- E1 就绪、象限等既有口径不另抄常量：M6 的象限分界取自 `M3_RULES`。

## 7. 关键边界

1. 真实业务数据不出网、不入 Git：测试只用合成数据；测试数据库只写 `os.tmpdir()` 并在用例结束后清理。
2. 聚类锁止态不得输出任何评价词、新增词、异常标签或双路文案；不得用 `normal`、空数组或占位文案冒充已评估。
3. 只能采纳买家真实高频词（`new_positive_terms`）为 V2 实证 `B`；`approved_by` 缺失不得升级或导出。
4. 治理提案包只出内核结构，不写文件、不触达三仓；空包不得导出。
5. 路径 A 请求只含上架前特征；非 `pre_launch` 商品不得进入路径 A，也不得触发外部模型调用。
6. 外部模型失败或响应不合法时不得输出任何推荐、匹配分或比例，不得用全店均值、默认向量或 `0` 分顶替。
7. `UV < 2,000` 时不得输出匹配分、调拨建议或偏差结论，即使入参带了门店数据。
8. 预测画像与真实画像物理隔离：两个独立对象、两个来源标识，任何路径都不互相覆盖或补全。
9. 调拨决策只允许 `pending` 变为 `adopted` / `rejected` 一次；已决策记录不得被再次改写。
10. 生产代码不 `import` 夹具；不写死本机绝对路径；公开 `.d.ts` 不出现 Node 类型；不新增依赖。
11. 不执行任何未经授权的 Git 写操作；不改动授权路径以外的文件。

## 8. 检查计划

```bash
pnpm install --frozen-lockfile --offline
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage
pnpm smoke
pnpm check
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests
find . \( -path ./node_modules -o -path ./.git -o -path ./.local \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' -o -name '*.csv' -o -name '*.sql' \) -print
git status --short
```

- 倒数第二条输出必须为空；最后一条只应出现本变更的文件。
- 本仓库无云端 CI，以上命令在本地执行；`result.md` 记录命令、退出码与输出摘要，退出码用 `> 日志 2>&1; echo EXIT:$?` 读取。
- 上游 DDA 契约 JSON 已于 2026-12-10 经用户授权只读取回到工作树的 `.local/issue-8/`（SHA-256 `1ee06c01d7fc7245ec88312335038068591441af17db8ce1e6acceee49f60a6c`，契约版本 `1.0.1`），不入 Git、不跨 Issue 复用。

## 9. 未决问题与后续事项

- **派生默认值待真实数据校准**（R15–R19）：匹配分的归一方式与权重、S/A/B 分档、分货比例、调拨件数的库存比例。
  - **匹配分区分度不足（第 1 轮独立复核 O-2 实测，比原先估计更严重）**：归一后的 7 维全是非负数，余弦天然接近 1。MOCK-07 ① 三家候选门店全得 100 分；把门店画像换成「年龄 41+ 占 80%、女占比 0.15、三项评分 10–20」的强反差画像也只得 **51 分**；只有把质量全压在单一不同维度上才落到 15–56。结果是 `< 45`（B 档、调出门店）在真实人群画像上几乎不可达，`≥ 70`（S 档、调入门店）几乎恒成立；路径 B 若按 R28「同款公式」出分，将几乎永远不生成调拨建议。**接真实数据前（#14 / #16）必须重新设定度量（如中心化或逐维距离），不能只当微调**；PRD §3.7 的 `100 * cos` 字面公式本身是非负画像上区分度不足的根源，届时可能需要走 PRD 契约变更。
- **运营可见的派生文案**（R4、R9 的模板）收口时交用户过目；后续由 Config Plane 版本化承接。
- **年龄三档之和未校验**（R14）：外部契约未规定，接入真实模型（#16）时评估是否需要完整性约束。
- **路径 A 不校验候选实体是否已过 M1 安检**：PRD 称候选画像是「已过检」的，v2 §2.6 未把 `UNSUPPORTED_ENTITY` 归到 M7；由 #10 的 Skill 编排保证先调 M1（`ao_check_audience_and_pls → … → ao_predict_channel_allocation`）。
- **路径 B 的门店匹配分由入参给出**（R28）：真实已购画像 × 门店画像的取数与同款公式的调用由 #14 承接。
- **`delta >= 20` 判断在冻结阈值下恒成立**（§6.8）：对应的变异体属等价变异；Config Plane 放开阈值区间后才会生效。
- **重复审计各开新记录**（R32、R34）：同一款多次审计会产生多条 `pending` 建议与多条偏差报告；展示层的去重与合并交 #12 / #13。
- **M6 → M5 的排雷提示注入**（R4）：M5 已冻结，不读 `ao_e1_benefit_evolution`；由 #9 / #13 读该表对接。
- **模块错误不在 7 类码内**（R35）：#9 的 MCP 层须映射成工具错误并向用户解释。
- **落盘键名与 PRD §5.6 的出入**：偏差报告用 `top_gene_overlap_rate`（PRD §5.6 的名字），工具输出用 `topk_overlap`（v2 §2.5 的名字）；`ao_transfer_allocation_ledger` 比 §5.6 多若干键，`ao_e1_benefit_evolution` 多 `defect_return_rate`、`exported_by`、`exported_at`。#12 / #13 读台账时以本规格 §6.4、§6.7–§6.9 为准。
- **真实多进程并发**（R38）：留 #9 双入口落地后补端到端测试。
- **夹具 MOCK-06 锁定用例的 `anomaly_tag: 'normal'`（R3）**：是否修订夹具由用户决定；本变更不改夹具。
- `ao_e1_benefit_evolution`、`ao_transfer_allocation_ledger`、`ao_model_deviation_report` 的记录形状是 #9（CLI / MCP）与 #12 / #13（前端）的输入，交付时在 `result.md` 的下游注意事项中写明。

### 9.1 分段 1（M6）核对后的裁定补充（2026-12-10，工程 Agent 会话；本节细化 §6.4、§6.5 与 R4 / R9 / R10，与 §5 / §6 冲突时以本节为准；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R39 | `export_proposal` 的返回不携带口碑结论字段 | 该动作的返回类型是 `M6ExportReview`，键序固定为：`product_id`、`action`、`scope`、`clustering_unlocked`、`days_since_launch`、`valid_review_count`、`gap_days`、`gap_reviews`、`defect_return_rate`、`ops_snapshot`、`prior_map`、`anomaly_tag`、`adopted_v2_benefit`、`evolution_id`、`governance_proposal_bundle`（非空）。**不含** `new_positive_terms`、`top_negative_clusters`、`term_review_ref_counts`、`size_warning_to_m5`、`planning_redesign_note`。`inspect` 与 `adopt_v2_b` 仍返回完整的 `M6Review`；`reviewE1AndExportProposal` 按 `action` 用重载收窄返回类型 | 分段 1 首版让导出动作也返回完整 `M6Review`，其中 `new_positive_terms: []`、`top_negative_clusters: []`、`term_review_ref_counts: {}`、两段文案为 `null`——这些值与「没有新增词、没有负向词」无法区分，而该动作根本没有读入口碑词，属于 PRD §1.5 零假值铁律下的歧义。v2 §2.5 工具 6 的 outputSchema 没把这几个字段列为必填，缺省即合法 |
| R40 | 导出的读取与组包在同一事务内 | `export_proposal` 的「读记录 → 判空包 → 取批次号 → 组包 → 更新 / 新建」全部在同一个 `deps.store.transaction` 内完成；返回里的 `adopted_v2_benefit` 与提案包里的已采纳词都取自事务内读到的记录 | 首版在事务外预读并组包、进事务后再读一次，两份读取在跨进程写入下可能不一致；与 #6 M2「事务内读改写」的做法统一 |
| R41 | 校准说明模板里的售罄率线用占位符 | 两段权重校准模板里的高分低销线 / 低分爆卖线百分数改为占位符，由 `anomalySellThroughCutoffs` 乘 100 取整后填入；模板字符串里不再写死数字。渲染出的文字与 §6.3 逐字相同 | 首版把 35 / 70 写死在模板里：阈值与文案分两处存放，将来调整阈值时文案不会跟着变，逐字断言的用例也发现不了 |

已知限制（R39 的后果，交 #9 / #13）：需要某款的新增好评词与排雷文案时调用 `inspect`，不要从 `export_proposal` 的返回里读。

### 9.2 分段 2 首次派发受阻后的裁定更正（2026-12-10，工程 Agent 会话；本节**取代** §5.4 R37、§4 约束里「Mock Provider 是交付物而非测试辅助」一句、§6.10 公开接口中的 `createMockPortraitProvider` 与 `M7_MOCK_MODEL_VERSION`，以及 §2 `AO-M7-01` 里关于 Mock Provider 的措辞；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R42 | 合成 Mock Provider 的落位 | Mock Provider 是**测试替身**，不是生产代码：由需要外部模型的测试文件各自实现一个脚本化 Provider——实现 `M7ExternalPortraitProvider` 接口、按款预置响应、可模拟「不可用」（reject）与「挂起」（不结算）；不新建 `src/m7/mock-provider.ts`，不从主入口或 `m7/index.ts` 导出，不进入构建产物。测试替身返回的模型版本标识必须含 `MOCK` 或 `SYN`（黄金样例用夹具的 `SYNTHETIC_EXTERNAL_MODEL_VERSION`）。生产面只交付适配器接口与请求 / 响应类型；#9–#13 需要外部模型替身时在各自测试内实现同一接口 | 分段 2 首次派发时实现者发现：主入口一旦导出名称含 `MOCK` 的符号，`src/m3/exports.test.ts`、`src/m5/exports.test.ts`、`src/m6/exports.test.ts` 与 `src/runtime/public-api.test.ts` 四处门禁都会失败——它们断言主入口不得有名称匹配 `/fixture\|golden\|mock\|synthetic/i` 的导出，落实的是 #5 R9「测试支撑代码不从主入口导出、不进入 dist」。Mock Provider 属于测试支撑，原 R37「随包导出」与这条仓库不变量冲突；四处门禁文件都不在本 Issue 允许路径，所以更正裁定而不是改门禁。首次派发因此在取得 RED 之前停止，其骨架已移出工作树，未进入候选 |

配套说明：`AO-M7-01` 中「`createMockPortraitProvider` 是确定性合成 Provider，模型版本恒为 `M7_MOCK_MODEL_VERSION`（含 `MOCK`）」一句按 R42 理解——验收对象是测试文件内的脚本化 Provider；其余断言（接口返回 `Promise`、请求体键集与防泄漏、可模拟「不可用」与「挂起」）不变。

### 9.3 分段 2（M7 路径 A）核对后的裁定补充（2026-12-10，工程 Agent 会话；本节细化 §6.6 的执行顺序与 `AO-M7-05`、`AO-M7-15`；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R43 | 调用外部模型之前可判定的不合法输入一律在调用前拒绝 | ① 候选实体的零向量在**入参校验阶段**即抛 `M7_INPUT_INVALID`，不调用外部模型、零写入；公开纯函数 `computePortraitMatchScore` 自身仍保留零向量守卫（直接调用它时照旧报错）。② deps 校验阶段在原有上游三项之外同时检查：`deps.traceability.ao_rule_version` 只要不是 `undefined` 就必须是非空白字符串，`deps.traceability.external_model_version` 提供时（非 `undefined` / `null`）必须是非空白字符串，不合法抛 `M7_INPUT_INVALID`（措辞按第 1 轮复核 O-3 更正：`createTraceability` 对 `ao_rule_version: null` 同样抛错，`null` 不算「未提供」）。依赖时钟的检查（`deps.now` 返回无效 `Date`）仍在响应校验之后构造溯源时暴露。预测向量的零向量只能依赖响应，仍在调用之后报 `M7_EXTERNAL_RESPONSE_INVALID` | 分段 2 首版把候选实体零向量留到算分阶段才报错，此时外部模型已经被调用；`ao_rule_version` 空白也要到调用之后构造溯源时才暴露。二者都不依赖模型响应，属于 §6.6「deps 或入参不合法时不得调用外部模型」应当覆盖的情形 |

### 9.4 第 1 轮独立复核后的裁定补充（2026-12-10，工程 Agent 会话；见 [review.md](review.md) 第 1 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R44 | 「词 → 引用计数」映射的构造方式 | 内部一律用 `Map` 保存与读取「词 → 引用计数」；对外的 `term_review_ref_counts`、落盘记录与提案包里的计数用**自有属性**构造（`Object.fromEntries`）。词可以是任意非空白字符串，包括 `__proto__`、`constructor` 这类与 `Object.prototype` 成员同名的字面量：提供了计数就如实保留，未提供时为 `null`；不得静默丢弃，也不得把继承属性当成计数。须有用例：`__proto__` 作为正向词并提供计数，经 `inspect` 输出、采纳落盘、关闭重开后计数仍在；`constructor` 一类的词未提供计数时输出为 `null` 且采纳可成功 | 第 1 轮复核 F-3：首版用 `{}` 加下标赋值构造映射，`__proto__` 作为键时赋值被忽略、计数丢失，采纳后落盘 `review_ref_count: {}`，违反 R2 与 §6.4。同一写法还有一处隐患：未提供计数的 `constructor` 词会读到原型上的函数。这类字面量可以经上游 JSON 到达内核，按「缺失不得伪装、不得静默丢失」处理为正确支持，而不是拒绝整场复盘 |
| S-6 对齐 | `export_deviation` 的校验顺序 | 以 §6.9 字面为准：`observed_portrait` 的形状校验先于 `lifecycle_stage` 的判定。两者同时不合法（`pre_launch` 且观察画像畸形）时报 `M7_INPUT_INVALID` | 第 1 轮复核 S-6：首版在形状校验中途就判生命周期，双重不合法时错误码与规格顺序不同 |
| 同源 | 取整助手与 TopK | `match_delta` 与偏差指标共用同一个取整助手；响应校验里 `top_l_genes` 的最少个数取 `M7_RULES.deviation.topK`，不写死数字 | 第 1 轮复核 S-8、S-5：两处各写一份会口径分叉 |

### 9.5 用户确认记录与交付边界（2026-12-10）

- **口径裁定已获用户确认**：就「实施裁定 R1–R44 是否全部按现裁定」这一问，用户选择「**全部按现裁定 (Recommended)**」（2026-12-10，选项问答）。确认范围：§5 与 §9.1–§9.4 的 R1–R44 现行文字（含开工时已确认的 8 条 ★ 派生口径）。文件头、§5 标题与 §9.1–§9.4 标题里的「用户可否决」「待 PM-Agent 核验」表述自此以本条为准，但仍待 PM-Agent 在回执核验时复查。
- **匹配分区分度（第 1 轮复核 O-2）已获用户决定**：就「归一余弦匹配分在人群画像上几乎没有区分度，本 Issue 怎么处理」这一问，用户选择「**保持现公式，接真实数据前重定 (Recommended)**」。R15–R17、R28 不变；记为高风险已知限制（见 `result.md` 风险表）：#14 / #16 接真实数据前必须重新设定度量，可能需要走 PRD §3.7 的契约变更。
- **R42 的范围变更已获用户接受**：就「Issue 正文列出的交付物『合成 Mock Provider』被改为只存在于测试里的替身，是否接受」这一问，用户选择「**接受，测试替身即可 (Recommended)**」。该交付物以测试替身形式交付，生产面只含适配器接口与请求 / 响应类型。
- **派生文案已获用户确认**：就「M6 三段固定模板与 M7 的 UV 门禁消息怎么处理」这一问，用户选择「**按现文案，差异留待校准 (Recommended)**」。§6.3 的三段模板与 `M7_RULES.messages.uvGate` 维持现文字；§6.1 的聚类门禁消息与 PRD §3.6(5) 界面文案的措辞差异（第 1 轮复核 O-9）留待真实数据校准时统一承接。
- **DDA 契约检查**：上游契约 JSON 已于 2026-12-10 经用户授权只读取回到工作树的 `.local/issue-8/`（SHA-256 `1ee06c01d7fc7245ec88312335038068591441af17db8ce1e6acceee49f60a6c`，契约版本 `1.0.1`，不入 Git、不跨 Issue 复用），`verify_dda_contract.py` 实测 `PASS`。
- **交付边界**：本会话在 Issue #8 中是**工程 Agent（执行方）**，交付到回执为止；回执核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行（《工程规范》§4.1 第 4 条、§8.1）。本会话未提交、未推送、未合并、未关单。
- **不在上述确认内、留给 PM 的事项**（已单列在 `result.md` 风险表与回执）：第 1 轮复核 O-5（同一款重复审计会产生多条相同的 `pending` 建议）、O-6（§6.7 响应校验与 PRD §5.4 Schema 三处不一致，#16 前须二选一）、第 2 轮复核 N-1（调入店选取不看目标店库存，PRD 与 Config Plane 的空档）；另有 §9 的「夹具 MOCK-06 锁定用例的 `anomaly_tag` 占位是否修订」一项，不在四项确认内，本变更不改夹具。

## 10. 分段计划

| 分段 | 内容 | 验收条目 |
|---|---|---|
| 分段 1 | M6：E1 口碑复盘、V2 实证 B 升级、治理提案包 | `AO-M6-01` ~ `AO-M6-09`、`AO-CORE-07` 的 TypeScript 相关检查 |
| 分段 2 | M7 路径 A：适配器接口、Mock Provider、匹配分 / 优先级 / 比例、预测轨道落盘 | `AO-M7-01` ~ `AO-M7-08`、`AO-M7-14`、`AO-M7-15` 的路径 A 部分、`AO-CORE-07` |
| 分段 3 | M7 路径 B：UV 门禁、调拨建议、采纳 / 驳回、双轨偏差与报告 | `AO-M7-09` ~ `AO-M7-15`、`AO-CORE-07` |
