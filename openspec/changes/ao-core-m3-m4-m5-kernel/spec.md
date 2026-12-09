# AO 内核 M3 + M4 + M5：货品 MAP 匹配、波段排品推演与 5 渠道 FABE 工单签发

- **change-id**：`ao-core-m3-m4-m5-kernel`
- **日期**：2026-12-09
- **关联 Issue**：gadfly-hbo/AO-Workspace#7（Phase 1 · M3+M4+M5）
- **状态**：已确认（用户 2026-12-09），确认原话见第 0 节。
- **规格锚点**（均已确认冻结）：v2 双模规格书 `docs/prd/ao-workbench-v2-agent-spec.md` §2.1、§2.2、§2.5（工具 3–5）、§2.6、§3.4、第 6 章 Phase 1；v1 PRD `docs/prd/ao-workbench-prd-v2.0.md` §1.4（工单短码与 Manifest）、§1.5、§3.3、§3.4、§3.5、第 4 章 `m2.e1.*` / `m3.*` / `m4.*`、§5.5（DOA 5 渠道 YAML）、§5.6、§5.7、§5.8；原型 `docs/demo/ao-workbench-v2-dual-mode-demo.html` M3 / M4 / M5；工程规范 `docs/engineering-workflow.md` v4.4；#6 规格 `openspec/changes/ao-core-m1-m2-kernel/spec.md` §10（现行生效口径）。
- **基线**：`f97189e`（`main`，含 #5 交付 `046bb43`、#6 交付 `ccfddc0`）。基线 `pnpm test`：26 files / 633 tests 全通过。

## 0. 确认原话与边界

用户原话（本会话，2026-12-09）：

> 1、读取仓库规范及开发流程规则
> 2、https://github.com/gadfly-hbo/AO-Workspace/issues/7   领取Issue #7并开发

- **确认边界**：该确认的生效范围＝Issue #7 正文的目标范围、不做事项与验收标准（规格锚点为上述已冻结章节）。**不含** `git commit` / `git push` / PR / 合并授权，不含其他 Issue。
- 第 5 节各条「PM-Agent 裁定」不在确认原话内：它们是 PM-Agent 依《工程规范》§1「执行依据优先级」对 Issue 正文与冻结规格未写明之处作出的裁定，已在 Issue #7 认领评论中披露，用户可否决。

## 1. 目标与完整可观察结果

在 `packages/ao-core/src/m3/`、`src/m4/`、`src/m5/` 落地 M3、M4、M5 确定性内核（基于 `MOCK-03` / `MOCK-04` / `MOCK-05` 合成夹具，不接上游三仓）。完成后可观察到：

1. **M3 MAP 评估**：对「实体 × 商品」算出动机分 `M`、能力分 `A`（0–100）与 `Q1–Q4` 象限；未上市款只用客观属性 `F`（防泄漏）；实体 `unsupported`、折扣破线、Q4 强推三类情形分别以 `UNSUPPORTED_ENTITY` / `DISCOUNT_BELOW_70` / `Q4_INTERCEPT_REQUIRED` 失败信封返回且不推送；Q4 带有效理由推送时落盘 `ao_map_soft_override_audit`。
2. **M4 货盘体检**：对 4 个场景的候选池给出 `Q1 / Q2-破冰 / Q2-放量 / Q3 / Q4` 配比、三盏结构红灯，支持一键踢出 Q4 与断码主推并按优先级补位，直播场景输出 4 段过品序位；方案落盘 `ao_assortment_plan`。
3. **M5 工单签发**：按 5 渠道槽位序组装脚本（`F` / `A` 只读），强校验 `E0_NOT_APPROVED` 与 `DISCOUNT_BELOW_70`，签发全局同月递增、无撞号的 `CG-YYMM-NNNNN` 并落盘 `ao_content_work_order`。
4. **门禁**：`pnpm typecheck / build / test / test:coverage / smoke` 全 `PASS`，覆盖率四项 ≥90%；AO 三项固定检查 `PASS`；工作树无数据库与数据文件。

## 2. 验收条目

| ID | 验收标准 | 对应 Issue #7 验收 |
|---|---|---|
| `AO-M3-01` | **M / A 算分与象限**：`M`、`A` 严格按 §6.2 公式计算，含手算对照、上下界截断与四象限分界（`M`、`A` 各以 60 为界，恰在 60 归高位侧）；`feature_scope_used` 随生命周期取 `pre_launch_f_only` / `post_launch_full`；输出带逐维拆解（`m_breakdown` / `a_breakdown`） | 验收 1 |
| `AO-M3-02` | **防泄漏与齐码口径**：`pre_launch` 款传入卖点 / E1 分量或评价数非 0 即 `M3_INPUT_INVALID`；E1 未就绪传入 E1 分量即拒绝；`pre_launch` 豁免齐码（惩罚因子 1、`size_warning=false`）；已上市款缺齐码率即 `M3_SIZE_RATE_REQUIRED` | 验收 1 |
| `AO-M3-03` | **实体门禁**：`gate_status='unsupported'`（或 `allow_enter_m3=false`）返回 `ok=false` + `UNSUPPORTED_ENTITY`，诊断上下文不含任何分数字段，`pushed=false`，零写入零广播；`proxy` 抛 `M3_ENTITY_PROXY`；融合分为 `null` 抛 `M3_AUDIENCE_SCORES_UNAVAILABLE` | 验收 1 |
| `AO-M3-04` | **折扣红线**：`proposed_discount` 低于 `discount_floor_applied` 返回 `ok=false` + `DISCOUNT_BELOW_70`、`pushed=false`，诊断上下文带完整评估结论；恰等于底线放行；底线为 `null`（有货品倍率）不触发；缺省折率 1.0 | 验收 1 |
| `AO-M3-05` | **Q4 软拦截**：Q4 推送 M4 / M5 且未给理由或有效字数 < 10 返回 `ok=false` + `Q4_INTERCEPT_REQUIRED`、`pushed=false`、零写入；有效字数 ≥ 10 时 `pushed=true`、落盘一条审计记录并恰好广播一条 `runtime.mutated`、返回 `override_audit_id`；Q4 不推送不拦截；Q1–Q3 推送不落盘；理由用于非 Q4 或不推送时 `M3_INPUT_INVALID` | 验收 1 |
| `AO-M3-06` | **黄金样例 MOCK-03**：5 条用例的 `error_code`、`pushed`，及非 `unsupported` 用例的 `quadrant / feature_scope_used / discount_floor_applied / size_warning` 与夹具 `expected` 逐字段相等；夹具 `map_scores` 经象限判定与 `expected.quadrant` 一致（R11） | 验收 1 |
| `AO-M3-07` | **重放与不可变**：同输入 + 同注入时钟 / 标识生成器两次调用 `JSON.stringify` 相等；返回对象与嵌套结构冻结 | 验收 1 |
| `AO-M4-01` | **三盏红灯**：Q4 占比 > 5%、0 评价款占比 > 25% 亮灯，分母为 K（R13），阈值比较带 `1e-9` 容差；断码红灯只看主推款（`is_hero`）且非未上市、齐码率 < 0.6；非主推断码款、未上市款不亮灯；候选不足 K 时如实报 `unfilled_slots`，不复制充数 | 验收 2 |
| `AO-M4-02` | **结构配比**：`quadrant_mix` 五项 = 各角色款数 / K，保留 4 位小数；Q2 按 `valid_review_count` 以 30 为界拆破冰 / 放量；象限由 M3 的判定函数从 `map_scores` 得出，与夹具标注一致 | 验收 2 |
| `AO-M4-03` | **踢出补位推演**：`auto_replace_risks=true` 时按 §6.4 踢出 Q4 与断码主推（顺序 = 入选顺序）、按场景优先级逐坑位补位至 K，补位候选排除 Q4 与断码款；补位后重算配比与红灯；候选池不足时留空并报告；`auto_replace_risks=false` 不踢不补；显式入选与自动入选（R17）两种入口均有用例 | 验收 2 |
| `AO-M4-04` | **直播 4 段序位**：`live_*` 场景输出「福利引流(Q2-破冰) → 利润主推(Q1) → 形象新品(Q3) → 返场券收割(Q2-放量)」，Q4 款不进序位；`store_*` 场景为 `null` | 验收 2 |
| `AO-M4-05` | **黄金样例 MOCK-04**：体检前三盏灯、踢出清单（含顺序）、最终坑位数 16、三盏灯终态与夹具 `expected` 逐项相等；24 款候选的象限判定与夹具标注一致 | 验收 2 |
| `AO-M4-06` | **落盘与重放**：`persist_plan=true`（默认）写入 `ao_assortment_plan`（`plan_id` 为逻辑主键），恰好广播一条 `runtime.mutated`；`persist_plan=false` 不写库；关闭重开读取一致；同输入 + 同注入条件重放结果相等 | 验收 2 |
| `AO-M4-07` | **输入校验**：候选重复、K 非法、显式入选不在候选池或超过 K、非未上市候选缺齐码率、`map_scores` 越界等均抛 `M4KernelError`，校验失败零写入零广播 | 验收 2 |
| `AO-M5-01` | **槽位序与只读 F/A**：5 渠道槽位序与 §6.5 一致，猫京详情在 `pls_s2_friction >= 60` 时覆写为 `E → F → A → B`（59 / 60 边界）；`script_blocks` 按槽位序排列，恰 `F`、`A` 为 `readonly=true`，内容与商品卡逐字一致；出现任何 F / A 覆盖入参即拒绝 | 验收 3 |
| `AO-M5-02` | **E0_NOT_APPROVED**：E0 轨（`valid_review_count < 30`）无 `approved` 记录（无记录 / 仅 `ai_draft` / 仅 `rejected`）返回 `ok=false` + `E0_NOT_APPROVED`，零写入零广播；有 `approved` 记录放行；E1 轨（≥ 30）不要求 E0 记录（29 / 30 边界） | 验收 3 |
| `AO-M5-03` | **DISCOUNT_BELOW_70**：`prompt_discount` 低于 `discount_floor_applied` 返回 `ok=false` + `DISCOUNT_BELOW_70`；恰等于底线放行；底线为 `null` 不触发 | 验收 3 |
| `AO-M5-04` | **工单号签发**：空库 + 注入时钟得 `CG-YYMM-00001`，其后同月逐次 +1；换月从 00001 起号；关闭重开续号；两个 Store 实例交替签发零撞号；事务回滚不占号；事务内交错的第二次签发被拒而非撞号；序号达 99999 后耗尽报错；撞号时原样抛出存储错误、不写第二条 | 验收 3 |
| `AO-M5-05` | **证据与防编造**：E0 轨取生效草案（R27），草案缺失或不合法报 `WO_EVIDENCE_UNAVAILABLE`；E1 轨未提供 `e1_positive_terms` 报 `WO_E1_TERMS_REQUIRED`；B 槽位文本或生效 E0 草案命中反编造黑名单报 `WO_FABRICATION_BLOCKED`，零写入 | 验收 3 |
| `AO-M5-06` | **黄金样例 MOCK-05**：5 渠道槽位序、高摩擦覆写、只读槽位恰为 `F` / `A`、证据轨 `E0`、两张工单（`CG-2605-00001` 抖音直播 + `CG-2605-00002` 猫京详情，共享 `parent_batch_id`）、首张工单 Manifest 的全部同名业务字段与 `manifest_sample` 逐项相等（`traceability` 的 5 项强制键与 `ao_rule_version` 相等，`executed_at` 取注入时钟——夹具短码在 2605 月而合成溯源时钟在 2026-12）、两条负向用例错误码，均与夹具 `expected` 一致 | 验收 3 |
| `AO-CORE-07` | **门禁**：`pnpm typecheck` / `pnpm build` / `pnpm test` / `pnpm test:coverage` / `pnpm smoke` / `pnpm check` 退出码均为 0，覆盖率四项 ≥90%；公开 `.d.ts` 不出现 `node:` 导入、`NodeJS.`、`Buffer`；主入口不导出夹具；AO 三项固定检查 `PASS`；工作树无 `*.db` / `*.sqlite` / `*.duckdb` / `*.wal` / `*.shm` / `*.csv` / `*.sql` | 验收 4 |

`AO-M3-01` ~ `AO-M5-06` 均须有正向与反向单测（含边界与禁止副作用断言），并留存真实 RED 证据。

## 3. 范围与不做事项

**做**：Issue #7「目标与范围」三项——M3（`ao_eval_map_and_push` 对应内核）、M4（`ao_optimize_assortment` 对应内核）、M5（`ao_issue_content_workorder` 对应内核），以及三者在 `@ao/core` 主入口的导出。

**不做**（沿用 Issue #7，并补充本变更边界）：

- 不修改 M1 / M2 / M6 / M7 模块，不创建 `src/m6/`、`src/m7/`（#8 承接）。
- 不修改夹具 `src/fixtures/**`（含 SHA-256 钉值）；内核原样消费 `MOCK-03` / `MOCK-04` / `MOCK-05`。
- 不接入真实 DDA / DKA / DOA，不实现 `upstream-readonly-mcp`、CLI、Skill、前端（#9–#13）；不做语义匹配模型（M 的分量由调用方传入，R1）。
- 不实现 AO Config Plane 的阈值调整、审计与版本化（阈值在本变更为冻结常量）。
- 不实现 M3 的多商品 / 多实体排名列表、M4 的价格带 × P3 叠图、运营「忽略风险强行导出」与风险豁免记录、M5 的批量原子签发与 1 拍 N 变的 DKA 裂变起草（R34）。
- 不实现已上市款的毛利安全线（PRD 无数字口径，R5）、真实多进程并发测试（R38）。
- 不修改 `src/ao_workspace/`、`tests/consumer/`、`contracts/`、`docs/`、`AGENTS.md`、`README.md`、`.gitignore`、`src/envelope.ts`、`src/fail-closed.ts`、`src/traceability.ts`、`src/runtime/**`、`src/m1/**`、`src/m2/**`、`scripts/smoke.mjs`。
- 不引入任何运行时依赖，不 fork 或修改任何三方包。

## 4. 允许修改路径

- `packages/ao-core/src/m3/**`（新建）
- `packages/ao-core/src/m4/**`（新建）
- `packages/ao-core/src/m5/**`（新建）
- `packages/ao-core/src/index.ts`（仅追加导出，不删改既有导出）
- `openspec/changes/ao-core-m3-m4-m5-kernel/result.md`（实现者按分段追加；`spec.md`、`review.md` 由 PM-Agent 维护）
- 本地证据（不入 Git）：`.local/issue-7/**`

约束：

- 生产代码（`m3/`、`m4/`、`m5/` 下非测试文件）不得 `import` 夹具模块（`../fixtures/**`）。夹具类型以结构兼容方式消费（内核自定义同名形状接口）。跨模块只经桶文件 `../m2/index.js`、`../m3/index.js` 导入公开面（R39）。
- 测试支撑数据（合成的商品卡、人群结论、语义分量、审批种子等）只能写在 `*.test.ts` 文件内；不得新增非测试的测试辅助模块（会进入覆盖率统计与构建产物）。
- 测试数据库只写 `os.tmpdir()` 并在用例结束后清理；`.local/issue-7/` 内不得出现数据库或原始数据文件。
- 构建产物、覆盖率报告与缓存只能落在已被忽略的位置（`dist/`、`node_modules/`、`.local/`）。
- `.qoder/` 不纳入版本管理。

## 5. PM-Agent 裁定（用户可否决）

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R1 | M 的输入与合成 | PRD §3.3 的 M 是「F / 卖点 / E1 正向高频词 与人群 PLS 的语义相似度」，确定性内核不做语义匹配。语义分量（各 0–100）由调用方显式传入：`f_match` 按 `L1 / L2 / L3 / P2` 四个抽屉给分量，内核取等权平均为 `f_match_score`；已上市款在「已提供且允许使用」的分量（`f_match_score`、`selling_point_match`、`e1_positive_match`）间等权平均 | 与 #6 R6「公式输入由上层适配器显式喂入」同构；PRD 未给权重，等权是不引入额外假设的最小实现。分量来源（DOA / DKA 词表匹配或外部模型）见 §9 |
| R2 | A 的三个未定系数 | `PriceFit(吊牌价, S_P3) = 100 × min(1, cap / 吊牌价)`，`cap = 400 + 12 × S_P3`；`α_E1`：E1 就绪（`valid_review_count >= 30`）取 0.3，否则 0；齐码惩罚因子：未上市取 1，齐码率 ≥ 0.6 取 1，否则 `0.8 + 0.2 × (齐码率 / 0.6)` | PRD 只给了 `A = 0.60 × PriceFit + 0.40 × (100 − S_Fric^adj)` 的结构与「叠加齐码率惩罚因子」，未给数值。三个派生默认值是连续、单调的最小实现（无分段跳变），冻结在 `M3_RULES`，待真实数据校准（§9） |
| R3 | M3 入参形态 | 商品事实复用 #6 的 `M2ProductCard`（经 `validateProductFabeCard` 取 `discount_floor_applied`、证据轨与 E1 就绪，不另抄规则）；人群结论结构兼容 `M1Assessment`（取 `gate_status / allow_enter_m3 / cross_platform_scores`） | 跨模块必须同一口径（#6 R13）；`M3` 工具的数据流是「M1 → M3」「M2 → M3」（PRD §2.2） |
| R4 | M3 信封形态 | 三类硬门禁走失败信封：`UNSUPPORTED_ENTITY`、`DISCOUNT_BELOW_70`、`Q4_INTERCEPT_REQUIRED`。`DISCOUNT` / `Q4` 的诊断上下文是完整评估结论（`pushed=false`）；`UNSUPPORTED` 的诊断上下文只含标识与拦截信息，不含分数字段。`proxy` 实体、融合分为 `null`、入参与商品卡问题以 `M3KernelError` 抛出 | 规格书 §2.2「`data` 仅返回诊断上下文」、§2.6；`PROXY_SCORE_DISABLED` 按 §2.6 只归 M1 工具，不在 M3 伪装成该码；模块错误做法与 #6 R16 一致 |
| R5 | 折扣红线适用范围 | `discount_floor_applied` 非空（缺货品倍率、启用 7.0 折兜底）的商品，`proposed_discount < discount_floor_applied` 即阻断，不分生命周期阶段。已上市款「毛利安全线」PRD 无数字口径，本变更不实现 | 底线「已适用」却不拦截会自相矛盾；与 #6 M2 口径（`cost_multiplier` 缺失即 0.7）及夹具 MOCK-03 五条用例全部 `discount_floor_applied=0.7`（含 `scale` 款）一致；Issue 正文「新品/红线折扣 <0.70 阻断」 |
| R6 | Q4 放行审计 | 有效字数 = 去除全部空白后的 Unicode 码点数，≥ 10 为有效。`q4_override_reason` 非 `null` 时必须用于「Q4 + 推送 M4 / M5」，否则 `M3_INPUT_INVALID`。放行必须带 `operator_id` 与 `deps.store`；记录写入 `ao_map_soft_override_audit`；`override_id` 默认 `'OVR-Q4-' + UUID`，可注入 | PRD 第 4 章 `m3.gate.q4_soft_override_audit`「不可关闭拦截、全量记录操作人」；原型 v2.3 以 `trim().length < 10` 拦截；理由被静默丢弃会让操作人误以为已留痕 |
| R7 | 防泄漏与齐码 | `pre_launch` 款：不得传入 `selling_point_match` / `e1_positive_match`，`valid_review_count` 必须为 0；豁免齐码校验（惩罚因子 1、`size_warning=false`），无论 `size_completeness_rate` 是 `null` 还是数值。E1 未就绪（< 30）不得传入 `e1_positive_match`。已上市款 `size_completeness_rate` 为 `null` 报 `M3_SIZE_RATE_REQUIRED` | PRD §3.3「严禁混入卖点或任何上市后评价/销量结果」「未上市新品缺乏齐码率实物库存」；§3.4(5)「待入库新品豁免齐码校验」；缺失不得伪装 |
| R8 | `direction` | 仅回显并写入 Q4 审计记录；单次「实体 × 商品」评估的算分与门禁不随 `direction` 变化 | PRD 的双向差异体现在多商品 / 多实体的排名列表，不在本 Issue 范围 |
| R9 | `recommended_action` | 取 PRD §3.3「Q1–Q4 五维作战指令矩阵」对应行的四段动作，固定为四条常量（§6.3） | 输出 schema 要求字符串；常量可溯源到 PRD，不由内核生成自然语言 |
| R10 | 折扣入参精度 | `proposed_discount` / `prompt_discount` 取 [0.1, 1.0] 且至多 2 位小数；M3 缺省 1.0 | 折率以 0.1 折为最小单位；避免浮点折率在文案与比较上产生歧义 |
| R11 | MOCK-03 的 `unsupported` 用例 | `CASE-SYN-M3-05` 的 `expected.quadrant / feature_scope_used / discount_floor_applied / size_warning` 是夹具为保持行形状统一而填的值，**不作为内核必须复现的结论**；该用例只复现 `error_code` 与 `pushed=false` | PRD §3.3 状态机「Unsupported → BlockedFromM3：禁止算分」；#5 夹具测试对该用例也只断言实体、商品与 `pushed` |
| R12 | M3 落盘范围 | 只在 Q4 放行时写 `ao_map_soft_override_audit`；普通评估不落盘 | PRD §3.3(6) 只列了这一张表 |
| R13 | M4 配比分母 | `Ratio = 款数 / K`，保留 4 位小数；阈值比较用 `值 <= 上限 + 1e-9` 判未超 | PRD §3.4(3) 公式 `Ratio_Qi = 入选池中属于 Q_i 的款数 / K × 100%` |
| R14 | 三盏红灯口径 | ① Q4 占比 > 0.05；② 0 评价款（`valid_review_count === 0`）占比 > 0.25；③ 主推款（`is_hero=true`）且非未上市且齐码率 < 0.6 | PRD 第 4 章 `m4.assortment.*`；PRD §3.4 口径表「Q1/主推款存在齐码率 < 60%」以主推标记为准（#5 夹具测试的参考实现同口径） |
| R15 | 齐码率缺失 | 未上市款豁免齐码校验（`size_completeness_rate` 可为 `null` 或任意数值）；非未上市候选必须带 [0, 1] 的 `size_completeness_rate`，缺失即 `M4_INPUT_INVALID` | 「缺失不得伪装完整能力」：在售款没有齐码率就无法完成断码体检 |
| R16 | 象限与 Q2 拆分 | 候选携带 M3 算分结果 `map_scores`，象限由 M3 的判定函数 `resolveMapQuadrant` 得出（不另抄分界线）；Q2 按 `valid_review_count >= 30` 拆放量 / 破冰 | PRD §3.4(3)「上游：M3 算分结果 + M2 E1 计数」；E1 口径沿用 #6 R13 |
| R17 | 初始入选 | `selected_product_ids` 显式给出时原样使用（去重后逐项校验，长度 ≤ K）；缺省时按「象限 Q1 > Q2 > Q3 > Q4 → M+A 降序 → `product_id` 码点升序」自动取前 `min(K, 候选数)` 款 | PRD §3.3「以人找货：对候选款池按 Q1 > Q2 > Q3 > Q4 及综合行动线分排序」；规格书 §2.5 工具 4 的入参只有候选池与 K，没有初始入选清单，自动选款让该入参形态可用 |
| R18 | 踢出与补位 | 踢出 = 入选款中的 Q4（原因 `Q4`）与断码主推（原因 `HERO_SIZE_SHORTAGE`），顺序 = 入选顺序。补位候选 = 不在保留清单、未被踢出、非 Q4、且（未上市或齐码率 ≥ 0.6）的候选。按踢出顺序逐坑位分配：先取同吊牌价区间（4 段：`<400 / 400–699 / 700–999 / >=1000`，取自原型 v2.3），再按场景优先级；原有缺口（入选数 < K）在踢出坑位之后补，无价格带偏好 | PRD §3.4「一键替换补位优先逻辑」；原型 `optimizeAssortmentForEntity` 对补位候选同样过滤断码款。PRD 把「齐码率 ≥ 60%」列为优先级，本裁定升为资格条件：补入已知断码款与「踢出断码款并补位」的目的相悖 |
| R19 | 四场景基准 | 平销场景（`store_normal` / `live_normal`）用 `Q1 50% / Q2 30% / Q3 20%`，大促场景（`store_promo` / `live_promo`）用 `Q1 40% / Q2 45% / Q3 15%`；Q4 上限四个场景均为 5% | PRD 第 4 章只给了「门店平销」「直播大促」两组默认值，并称四场景独立配置；按「平销 / 大促」归并是不新增数值的最小裁定 |
| R20 | 输出排序 | `selected_items`：门店场景按 Q1 → Q2 → Q3 → Q4 分组；直播场景按 4 段序位、Q4 置后。组内按 M+A 降序、`product_id` 码点升序。`live_sequence_4stage` 只含 4 段角色，Q4 款不进序位（仍在 `selected_items` 并由 `q4_overflow` 标识） | PRD §3.4 导出清单「按 Q1 利润主推 → Q2 → Q3 形象款 分组」「严格按 4 段波浪序位」；原型把 Q4 排在最后且不进过品 |
| R21 | M4 落盘 | `persist_plan=true`（默认）写 `ao_assortment_plan`；`plan_id` 默认 `'PLAN-' + UUID`，可注入；`exported_at` 记 `null`（导出不在本 Issue） | PRD §5.6 字段；规格书 §2.5 工具 4 的 `persist_plan` 默认 `true` |
| R22 | 候选规模与 K | 不强制候选池 20–50 款（规格书入参 `minItems: 1`）；K 取整数 1–200。候选不足 K 时如实报 `unfilled_slots` | PRD 的 20–50 款与 `10 <= K <= 80` 是业务建议区间；规格书 schema 是冻结的入参契约 |
| R23 | M4 的错误形态 | M4 不产生 7 类 Fail-Closed 码，恒返回成功信封（红灯在 `risk_lights` 中）；输入问题以 `M4KernelError` 抛出；不做实体门禁 | 规格书 §2.6 没有 M4 的错误码；PRD 路由表对 M4 的前置条件只有「无实体仅预览」 |
| R24 | 槽位顺序的依据 | 以 PRD §3.5 表、§5.5 DOA YAML 与夹具为准：抖音短视频 / 直播 `B → E → F/A → P`；猫京详情 `F → A → B → E`（高摩擦 `E → F → A → B`）；私域 `B → A → E → P`；线下门店 `B → F/A → E → P` | 原型 v2.3 的抖音直播（`B → E → P → F/A`）、短视频（`B → E → F → A → P`）、私域、门店槽位序与 PRD 表不一致。DOA 契约是槽位序的唯一来源，差异记入 §9 |
| R25 | F / A 的内容来源 | `F` = 商品卡 `objective_attrs` 的值（按插入顺序，换行连接）；`A` = `selling_points`（换行连接）。`selling_points` 缺失或为空即 `WO_INPUT_INVALID` | PRD §3.2「A：绑定参照系与 `dim_product_selling_point`」；A 槽位无只读事实时不得编造 |
| R26 | E0 轨与 `approved` 记录匹配 | 证据轨取自商品卡校验结果（`valid_review_count >= 30` 为 E1 轨，否则 E0 轨）。E0 轨在 `ao_e0_ai_draft_approval` 中找 `product_id` 相同且 `approval_status='approved'` 的记录；工单带 `skc_id` 时记录的 `skc_id` 须相同或为 `null`（款级审批覆盖款色），工单不带 `skc_id` 时记录的 `skc_id` 须为 `null`；多条时取 `reviewed_at` 最晚者（并列取 `approval_id` 码点升序） | 规格书 §2.5 工具 5 硬门禁 1；#6 结果记录「按 `product_id`（必要时加 `skc_id`）找 `approved`」；`rejected` 记录的 `badge_stage` 不可用于放行（#6 R31 补充） |
| R27 | 生效 E0 草案 | 取记录的 `edited_payload_json`；它不是合法三段式草案时（如历史数据只存修订说明）取 `ai_draft_payload`；两者都不合法报 `WO_EVIDENCE_UNAVAILABLE`。生效草案重跑反编造校验，未过报 `WO_FABRICATION_BLOCKED` | 人工修订稿是实际获批内容（#6 R15）；纵深防御：已批准记录理论上都过校验 |
| R28 | 签发前防编造 | 送检载荷 = `{ physical_inference: B 槽位文本, continuation_proof: null, live_demo_checklist: [P 槽位文本] }`，经 M2 的 `checkE0Fabrication` 校验，命中任一规则即 `WO_FABRICATION_BLOCKED` | PRD §3.5(4) 状态机红线「含编造词」、Step 3「签发前执行防编造与 7 折红线校验」；规格书 §2.1「校验 E0 反编造黑名单」归属 `@ao/core` |
| R29 | E1 轨的证据输入 | E1 轨必须提供非空 `e1_positive_terms`（每项非空白），否则 `WO_E1_TERMS_REQUIRED` | E 槽位在 E1 轨是「真实好评高频词」，内核不得编造 |
| R30 | 工单号规则 | `CG-YYMM-NNNNN` 的 YYMM 取注入时钟的 UTC 年月（与溯源 `executed_at` 同一时刻）；NNNNN 是同月跨商品 / 实体 / 渠道 / 调用入口的全局序号 = 台账中同月最大号 + 1；号码分配与写入在同一同步事务内完成；下一号超过 99999 报 `WO_SEQUENCE_EXHAUSTED`。只统计 `id` 形如 `CG-YYMM-NNNNN` 的记录 | PRD §1.4「AO 模块 5 唯一递增签发」；规格书输出 `pattern: ^CG-\d{4}-\d{5}$`。UTC 保证跨机器重放一致；已知限制见 §9 |
| R31 | 高摩擦覆写 | `channel_code='tmall_jd_pdp'` 时 `pls_s2_friction` 必填（[0, 100]），缺失即 `WO_INPUT_INVALID`；`>= 60` 覆写为 `E → F → A → B`，否则 `F → A → B → E`。其他渠道不消费该入参 | PRD §5.5 `high_friction_override.condition: pls_s2_friction >= 60`；夹具同条件 |
| R32 | 槽位内容模板 | `B`：`selected_benefit_text` 原文；`F` / `A`：R25 的换行连接；`F/A`：F 段后接 A 段；`E`（E0 轨）：「物理特征推理背书 / 延续款自证 / 主播演示清单」三行模板（无延续款自证时省略该行）；`E`（E1 轨）：`买家真实高频好评：「词」「词」`；`P`：`限时券后 X.X 折，领券下单`（X.X = 折率 × 10，一位小数）。`readonly` 恰 `F`、`A` 为 `true` | 夹具 `readonly_slots: ['F', 'A']`；原型只对 F / A 标「系统锁定」。模板文字是派生默认值（§9） |
| R33 | M5 落盘记录 | `ao_content_work_order` 记录 `data` 键名对齐 PRD §5.6（`manifest_json`、`script_body_json` 存对象 / 数组）；每次签发恰好广播一条 `runtime.mutated` | 与 #6 R19 同样便于夹具与前端对齐 |
| R34 | 1 拍 N 变 | `parent_batch_id` 可选；多张工单共享同一 `parent_batch_id` 即为一批，各自独立签发短码；不提供批量原子接口 | PRD §3.5「绑定同一 `parent_batch_id` 但各自独立签发」；规格书工具 5 是单张签发 |
| R35 | M5 门禁顺序与信封 | 顺序：入参形状 → 商品卡 → E0 轨审批 → 折扣红线 → 证据与防编造。`E0_NOT_APPROVED`、`DISCOUNT_BELOW_70` 走失败信封；其余以 `M5KernelError` 抛出 | 规格书 §2.5 工具 5 硬门禁的列出顺序 |
| R36 | Manifest 的折扣底线 | `prompt_discount_floor` = `discount_floor_applied`，可为 `null` | PRD §1.4 schema 要求该字段为数字且不接受 `null`；有货品倍率时 AO 暂无底线数值（成本红线待 #14 接入），如实记 `null`，记入 §9 |
| R37 | 时钟、标识与阈值 | 时钟与各类标识可注入；阈值是冻结常量（PRD 第 4 章默认值 + 本规格派生值），不提供运行时覆盖 | 沿用 #6 R9、R11：可重放与「结果变了规则版本也变」 |
| R38 | 并发验证范围 | 必做：同进程两个 Store 实例交替签发、关闭重开续号、事务回滚不占号、事务内交错注入的第二次签发被拒、耗尽与撞号 Fail-Closed。真实多进程并发不在本变更验证，记 `NOT_RUN` | 内核 TS 源不能被独立进程直接加载，需依赖构建产物或新增加载器；跨进程互斥由 Runtime Store 的 `BEGIN IMMEDIATE` 保证（#5 已测 `SQLITE_BUSY`）。#9 双入口落地后补端到端 |
| R39 | 跨模块依赖方向 | M3、M5 → M2（公开面）；M4 → M3（象限判定）；均不反向、不导入夹具 | PRD §2.2 数据流拓扑 |

## 6. 计算口径细则

### 6.1 M3 输入与门禁顺序

`evalMapAndPush(input, deps)`，`input` 键集固定（出现其他键即 `M3_INPUT_INVALID`）：

| 键 | 必填 | 取值 |
|---|---|---|
| `direction` | 是 | `person_to_product` \| `product_to_person` |
| `entity_type` / `entity_id` | 是 | `shop` \| `channel_account`；非空白字符串 |
| `product_id` | 是 | 非空白字符串 |
| `product` | 是 | `M2ProductCard`，结构须合法，`product_id` 与上层入参一致 |
| `audience` | 是 | `{ gate_status, allow_enter_m3, cross_platform_scores }`，结构兼容 `M1Assessment` |
| `motivation` | 是 | `{ f_match: { L1, L2, L3, P2 }, selling_point_match?, e1_positive_match? }`，各分量为 [0, 100] 的有限数字 |
| `proposed_discount` | 否 | [0.1, 1.0]、至多 2 位小数，默认 1.0 |
| `push_target` | 否 | `none` \| `M4` \| `M5`，默认 `none` |
| `q4_override_reason` | 否 | 字符串或 `null`，默认 `null` |
| `operator_id` | 否 | 非空白字符串 |

`M3Deps`：`traceability`（上游三项必填，无默认值）、`store?`（Q4 放行时必需）、`now?`、`nextOverrideId?`。

门禁与计算顺序（前一步未通过不进入下一步；任何一步失败都零写入零广播）：

1. **入参形状**：不合法抛 `M3_INPUT_INVALID`。
2. **实体门禁**：`gate_status='unsupported'` 或 `allow_enter_m3 !== true` → 失败信封 `UNSUPPORTED_ENTITY`，诊断上下文 `{ direction, entity_type, entity_id, product_id, gate_status, allow_enter_m3, pushed: false }`。`gate_status='proxy'` → 抛 `M3_ENTITY_PROXY`。`cross_platform_scores` 为 `null` 或 `s_p3` / `s_s2_friction` 不在 [0, 100] → 抛 `M3_AUDIENCE_SCORES_UNAVAILABLE`。
3. **商品卡**：`validateProductFabeCard` 不通过抛 `M3_PRODUCT_CARD_INVALID`。
4. **防泄漏与齐码**：按 R7 抛 `M3_INPUT_INVALID` / `M3_SIZE_RATE_REQUIRED`。
5. **算分**：按 6.2 得 `m_score`、`a_score`、象限。
6. **理由用途**：`q4_override_reason` 非 `null` 且（象限 ≠ Q4 或 `push_target='none'`）→ 抛 `M3_INPUT_INVALID`。
7. **折扣红线**：`discount_floor_applied !== null` 且 `proposed_discount < discount_floor_applied - 1e-9` → 失败信封 `DISCOUNT_BELOW_70`，诊断上下文 = 6.3 的评估结论（`pushed=false`、`override_audit_id=null`），并附 `discount_floor_applied`。
8. **推送**：
   - `push_target='none'`：`pushed=false`。
   - 象限 ≠ Q4 且推送：`pushed=true`，不落盘。
   - Q4 且推送：理由为 `null` 或有效字数 < 10 → 失败信封 `Q4_INTERCEPT_REQUIRED`，诊断上下文 = 评估结论并附 `min_reason_chars: 10`、`provided_chars`；有效 → 缺 `operator_id` 抛 `M3_INPUT_INVALID`，缺 `deps.store` 抛 `M3_STORE_REQUIRED`，否则写审计记录（6.3），`pushed=true`。

### 6.2 M3 算分

- `f_match_score = (L1 + L2 + L3 + P2) / 4`。
- `M_raw`：未上市 = `f_match_score`；已上市 = 已提供且允许使用的分量的等权平均（`e1_positive_match` 仅在 E1 就绪时允许，R7）。
- `cap = 400 + 12 × s_p3`；`price_fit = 100 × min(1, cap / tag_price)`。
- `α = valid_review_count >= 30 ? 0.3 : 0`；`s_fric_adjusted = s_s2_friction × (1 − α)`。
- `a_raw = 0.60 × price_fit + 0.40 × (100 − s_fric_adjusted)`。
- `size_penalty_factor`：未上市 = 1；`size_completeness_rate >= 0.6` = 1；否则 `0.8 + 0.2 × (size_completeness_rate / 0.6)`。
- `m_score = Math.round(min(100, max(0, M_raw)))`；`a_score = Math.round(min(100, max(0, a_raw × size_penalty_factor)))`。中间量不取整。
- 象限 `resolveMapQuadrant(m, a)`：`m >= 60 && a >= 60` → Q1；`m >= 60` → Q2；`a >= 60` → Q3；否则 Q4。
- `size_warning = 非未上市 && size_completeness_rate < 0.6`。
- `feature_scope_used`：未上市 `pre_launch_f_only`，否则 `post_launch_full`。

手算对照（实现与测试以此为准）：

| 例 | 输入 | 手算 | 结果 |
|---|---|---|---|
| A | 未上市，`s_p3=50`、`s_fric=70`、`tag_price=1099`、`size=null`、`f_match=(80,60,70,50)` | `f_match_score=65`；`cap=1000`，`price_fit=90.9918…`；`a_raw=0.6×90.9918…+0.4×30=66.5950…`；因子 1 | `M=65`、`A=67`、Q1 |
| B | 已上市，`s_p3=50`、`s_fric=70`、`tag_price=899`、`size=0.45`、评价 10 条、`f_match_score=60`、`selling_point_match=80` | `cap=1000`，`price_fit=100`；`a_raw=60+12=72`；因子 `0.8+0.2×0.75=0.95`；`72×0.95=68.4`；`M=(60+80)/2=70` | `M=70`、`A=68`、Q1、`size_warning=true` |
| C | 已上市，`s_p3=30`、`s_fric=90`、`tag_price=1299`、`size=0.68`、评价 45 条、三个分量均 45 | `f_match_score=45`，`M=45`；`cap=760`，`price_fit=58.5065…`；`s_fric_adjusted=63`；`a_raw=0.6×58.5065…+0.4×37=49.9039…`；因子 1 | `M=45`、`A=50`、Q4 |

### 6.3 M3 输出与审计记录

成功信封 `data`（`M3Evaluation`）键序固定：

`m_score`、`a_score`、`quadrant`、`feature_scope_used`、`discount_floor_applied`、`size_warning`、`recommended_action`、`pushed`、`override_audit_id`、`direction`、`entity_type`、`entity_id`、`product_id`、`lifecycle_stage`、`push_target`、`proposed_discount`、`m_breakdown`、`a_breakdown`。

- `m_breakdown`：`f_match { L1, L2, L3, P2 }`、`f_match_score`、`selling_point_match`（未用为 `null`）、`e1_positive_match`（未用为 `null`）。
- `a_breakdown`：`s_p3`、`tag_price`、`price_cap`、`price_fit`、`s_fric`、`e1_ready`、`e1_friction_reduction`、`s_fric_adjusted`、`size_completeness_rate`、`size_penalty_factor`。
- `recommended_action`（PRD §3.3 矩阵逐行）：
  - Q1：`信号型：守住正价与常规会员价，推 L2 连带搭配；齐码率 < 60% 亮断码预警；B 精简前置缩短下单链路；按 S3 活跃时段与脉冲月放量挂车；严禁盲目打折`
  - Q2：`引导型：重兵投入 E（货架 E 前置，直播 B→E）；E1 未达标先推破冰权益包走 E0，达标后配 S1 券且新品守 7.0 折红线；切忌无 E 无券只投曝光`
  - Q3：`火花型：换货或升维（切 L1 高阶 / L3 先锋款）；重写 A→B，点燃场景与审美情绪价值；新品优先购与 VIP 体验权益；严禁发 10 元小券硬推老款`
  - Q4：`策略熔断：从常规货盘池剔除，仅经软拦截审批后特批流转；默认不生成定制 FABE；暂停付费曝光与发券；严禁迷信加频强推`

`ao_map_soft_override_audit`（逻辑主键 `override_id`）`data` 键序：`override_id / product_id / entity_type / entity_id / direction / m_score / a_score / quadrant / override_reason / target_module / operator_id / operated_at`。`quadrant` 恒为 `Q4`，`target_module` 取 `M4` / `M5`，`override_reason` 存原文，`operated_at` = 溯源 `executed_at`。

### 6.4 M4 输入、体检与补位

`optimizeAssortment(input, deps)`，`input` 键集固定：

| 键 | 必填 | 取值 |
|---|---|---|
| `entity_type` / `entity_id` | 是 | 同 M3 |
| `scene` | 是 | `store_normal` \| `store_promo` \| `live_normal` \| `live_promo` |
| `target_slots_k` | 是 | 整数 1–200 |
| `candidates` | 是 | 至少 1 项，`product_id` 唯一；每项见下 |
| `selected_product_ids` | 否 | 初始入选，缺省按 R17 自动选 |
| `season_batch_filter` | 否 | 字符串或 `null`，缺省 `null` |
| `auto_replace_risks` | 否 | 默认 `false` |
| `persist_plan` | 否 | 默认 `true` |
| `created_by` | 否 | 字符串或 `null` |

候选每项：`product_id`（非空白）、`product_name`（字符串或 `null`）、`tag_price`（> 0）、`lifecycle_stage`、`is_hero`（布尔）、`size_completeness_rate`（R15）、`valid_review_count`（非负整数）、`e0_approved`（布尔）、`map_scores { m_score, a_score }`（0–100 整数）。

`M4Deps`：`traceability`、`store?`（`persist_plan=true` 时必需）、`now?`、`nextPlanId?`。

**体检**（对当前入选清单计算）：

- 角色计数：`Q1`、`Q2_icebreak`（Q2 且 `valid_review_count < 30`）、`Q2_scale`（Q2 且 ≥ 30）、`Q3`、`Q4`；`quadrant_mix[role] = round(款数 / K × 10⁴) / 10⁴`。
- 红灯：`q4_overflow = Q4 数 / K > 0.05`；`zero_review_overflow = 0 评价款数 / K > 0.25`；`size_shortage_detected = 存在 is_hero 且非未上市且 size < 0.6 的入选款`（均带 `1e-9` 容差）。

**踢出补位**（仅 `auto_replace_risks=true`）：

1. 踢出清单 = 入选款中「Q4」或「`is_hero` 且非未上市且齐码率 < 0.6」者，按入选顺序；两者皆是时原因记 `Q4`。保留清单 = 入选款去掉踢出款（保持顺序）。
2. 补位候选池 = 候选中不在保留清单、不在踢出清单、象限 ≠ Q4、且（未上市或齐码率 ≥ 0.6）者。
3. 待补坑位 = 踢出坑位（按踢出顺序，各带被踢款的吊牌价区间）接原有缺口（`K − 保留数 − 踢出数 > 0` 时，无价格带偏好）。
4. 逐坑位从池中取排序第一者并移出池。排序键：
   - 门店场景（`store_*`）：同价格带优先 → Q1 / Q2 优先于 Q3 → M+A 降序 → `product_id` 码点升序。
   - 直播场景（`live_*`）：证据就绪优先（`valid_review_count >= 30` 或 `e0_approved`）→ M+A 降序 → `product_id` 码点升序。
5. 最终清单 = 保留清单 + 补位款（分配顺序）；在其上重算配比与红灯。池空则留空，`unfilled_slots = K − 最终款数`。

**价格带**：`tag_price < 400` → `¥0-399`；`< 700` → `¥400-699`；`< 1000` → `¥700-999`；否则 `¥1000+`。

### 6.5 M4 输出与落盘

`M4Plan` 键序：`plan_id`、`entity_type`、`entity_id`、`scene`、`target_slots_k`、`candidate_count`、`selected_count`、`unfilled_slots`、`quadrant_mix { Q1, Q2_icebreak, Q2_scale, Q3, Q4 }`、`scene_benchmark { Q1, Q2, Q3, Q4_max }`、`risk_lights { q4_overflow, zero_review_overflow, size_shortage_detected }`、`auto_replace_applied`、`kicked_and_replaced`、`selected_items`、`live_sequence_4stage`。

- `kicked_and_replaced` 每项：`{ kicked_product_id, kick_reason, replacement_product_id }`，无补位时 `replacement_product_id` 为 `null`。
- `selected_items` 每项：`product_id`、`product_name`、`tag_price`、`price_band`、`lifecycle_stage`、`quadrant`、`m_score`、`a_score`、`is_hero`、`size_completeness_rate`、`valid_review_count`；排序按 R20。
- `live_sequence_4stage`（仅 `live_*`）：四项 `{ stage, name, role, product_ids }`，依次 `1 / 福利引流 / Q2_icebreak`、`2 / 利润主推 / Q1`、`3 / 形象新品 / Q3`、`4 / 返场券收割 / Q2_scale`；段内排序同 R20。

`ao_assortment_plan`（逻辑主键 `plan_id`）`data` 键序：`plan_id / entity_type / entity_id / scene / season_batch_filter / target_slots_k / candidate_product_ids / initial_selected_product_ids / auto_replace_risks / selected_items_json / kicked_replaced_json / quadrant_mix / health_lights_json / live_sequence_json / created_by / exported_at`。`selected_items_json`、`kicked_replaced_json`、`health_lights_json`、`live_sequence_json` 分别存对应数组 / 对象，`exported_at` 为 `null`。

### 6.6 M5 输入、门禁与签发

`issueContentWorkorder(input, deps)`，`input` 键集固定：

| 键 | 必填 | 取值 |
|---|---|---|
| `product_id` / `target_entity_id` | 是 | 非空白字符串 |
| `skc_id` | 否 | 字符串或 `null`，缺省 `null`；须与商品卡的 `skc_id` 一致 |
| `target_entity_type` | 是 | `shop` \| `channel_account` |
| `channel_code` | 是 | 5 渠道枚举 |
| `pls_code` | 是 | 非空白字符串 |
| `pls_s2_friction` | 条件 | [0, 100]；`tmall_jd_pdp` 必填（R31） |
| `selected_benefit_id` / `selected_benefit_text` | 是 | 非空白字符串 |
| `prompt_discount` | 是 | [0.1, 1.0]、至多 2 位小数 |
| `product` | 是 | `M2ProductCard`，结构须合法，`product_id` 一致 |
| `e1_positive_terms` | 条件 | 非空白字符串数组；E1 轨必填（R29） |
| `parent_batch_id` | 否 | 字符串或 `null`，缺省 `null` |
| `issued_by` | 否 | 非空白字符串 |

`M5Deps`：`traceability`、`store`（必需）、`now?`。

门禁顺序（R35），任一步失败零写入零广播：

1. 入参形状 → `WO_INPUT_INVALID`。
2. 商品卡：`validateProductFabeCard` 不通过抛 `WO_PRODUCT_CARD_INVALID`；`selling_points` 为空抛 `WO_INPUT_INVALID`（R25）。
3. E0 轨（`valid_review_count < 30`）按 R26 找不到 `approved` 记录 → 失败信封 `E0_NOT_APPROVED`，诊断上下文 `{ product_id, skc_id, evidence_track: 'E0', required_approval_status: 'approved' }`。
4. `discount_floor_applied !== null` 且 `prompt_discount < discount_floor_applied − 1e-9` → 失败信封 `DISCOUNT_BELOW_70`，诊断上下文 `{ product_id, skc_id, evidence_track, prompt_discount, discount_floor_applied }`。
5. 证据：E0 轨取生效草案（R27），缺失或不合法抛 `WO_EVIDENCE_UNAVAILABLE`；E1 轨缺 `e1_positive_terms` 抛 `WO_E1_TERMS_REQUIRED`。
6. 防编造（R28）：未过抛 `WO_FABRICATION_BLOCKED`，错误消息列出违禁明细。
7. 签发（R30）：在 `deps.store.transaction` 内读同月最大号 → 定号 → `insert`。

**槽位序与覆写**（R24、R31）：

| 渠道 | 槽位序 |
|---|---|
| `douyin_short_video` / `douyin_live` | `B → E → F/A → P` |
| `tmall_jd_pdp` | `F → A → B → E`；`pls_s2_friction >= 60` 时 `E → F → A → B` |
| `private_domain_1v1` | `B → A → E → P` |
| `offline_store` | `B → F/A → E → P` |

**Manifest** 键序：`work_order_code / product_id / skc_id / target_entity_type / target_entity_id / lifecycle_stage / channel_code / pls_code / selected_benefit_id / evidence_track / evidence_refs / prompt_discount_floor / fabe_sequence_contract / high_friction_override_applied / traceability`。`evidence_refs`：E0 轨为所用审批记录的 `[approval_id]`，E1 轨为 `[]`；`fabe_sequence_contract = 'doa-channel-fabe-assembly-sequence#' + channel_code + '@1.0.0'`；`traceability` 为完整 7 键溯源元包。

**成功信封 `data`**（`M5WorkOrder`）键序：`work_order_code`、`evidence_track`、`fabe_slot_order`、`high_friction_override_applied`、`parent_batch_id`、`manifest`、`script_blocks`。

**落盘记录** `ao_content_work_order`（逻辑主键 `work_order_code`）`data` 键序：`work_order_code / product_id / skc_id / target_entity_type / target_entity_id / lifecycle_stage / channel_code / pls_code / selected_benefit_id / evidence_track / evidence_refs / prompt_discount / prompt_discount_floor / parent_batch_id / fabe_slot_order / high_friction_override_applied / manifest_json / script_body_json / issued_by / issued_at`。`issued_at` = 溯源 `executed_at`。

### 6.7 错误码与公开接口

```ts
// m3/index.ts（并经主入口再导出）
evalMapAndPush(input: M3Input, deps: M3Deps): AoEnvelope<M3Evaluation>
resolveMapQuadrant(mScore: number, aScore: number): M3Quadrant
M3_RULES
M3KernelError   // M3_INPUT_INVALID | M3_STORE_REQUIRED | M3_PRODUCT_CARD_INVALID
                 // | M3_ENTITY_PROXY | M3_AUDIENCE_SCORES_UNAVAILABLE | M3_SIZE_RATE_REQUIRED

// m4/index.ts
optimizeAssortment(input: M4Input, deps: M4Deps): AoEnvelope<M4Plan>
M4_RULES
M4KernelError   // M4_INPUT_INVALID | M4_STORE_REQUIRED

// m5/index.ts
issueContentWorkorder(input: M5Input, deps: M5Deps): AoEnvelope<M5WorkOrder>
M5_RULES
M5KernelError   // WO_INPUT_INVALID | WO_STORE_REQUIRED | WO_PRODUCT_CARD_INVALID
                 // | WO_EVIDENCE_UNAVAILABLE | WO_E1_TERMS_REQUIRED | WO_FABRICATION_BLOCKED
                 // | WO_SEQUENCE_EXHAUSTED
```

- 规则常量：`M3_RULES` 含象限分界 60 / 60、齐码红线 0.6、Q4 放行最小字数 10、A 的权重与 R2 的三个派生系数、四条 `recommended_action`；`M4_RULES` 含 Q4 上限 0.05、0 评价上限 0.25、齐码红线 0.6、E1 就绪 30、四场景基准、价格带边界；`M5_RULES` 含 5 渠道槽位序、高摩擦阈值 60、短码格式、工单号位长与月度上限。全部深冻结。
- E1 就绪阈值与折扣底线不另抄常量：取自 `validateProductFabeCard` 的返回值。
- 阈值不提供运行时覆盖（R37）。

## 7. 关键边界

1. 真实业务数据不出网、不入 Git：测试只用合成数据；测试数据库只写 `os.tmpdir()` 并在用例结束后清理。
2. `UNSUPPORTED_ENTITY` 任何路径不得输出数值型分数、象限或 `0` 分。
3. `pre_launch` 款的 M 不得受卖点或 E1 影响；E1 未就绪不得使用 E1 分量。
4. Q4 无有效理由不得 `pushed=true`；放行必留审计；非 Q4 不得落审计记录。
5. M4 校验失败不改入选清单、不写库；补位不得引入 Q4 或断码款；不足 K 不充数。
6. `F` / `A` 内容只能来自商品卡，`readonly` 恰为 `F`、`A`；B / E / P 的生成文本过反编造校验。
7. 工单号分配与写入同事务；任何失败不得占号；撞号不得覆盖或跳号。
8. 生产代码不 `import` 夹具；不写死本机绝对路径；公开 `.d.ts` 不出现 Node 类型。
9. 不执行任何未经授权的 Git 写操作；不改动授权路径以外的文件。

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
find . \( -path ./node_modules -o -path ./.git -o -path ./.local \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' -o -name '*.csv' -o -name '*.sql' \) -print
git status --short
```

- 倒数第二条输出必须为空；最后一条只应出现本变更的文件。
- 本仓库无云端 CI，以上命令在本地执行，`result.md` 记录命令、退出码与输出摘要。
- `verify_dda_contract.py` 需要上游 DDA 契约 JSON；本机没有该文件时如实记 `NOT_RUN`，不以其他 JSON 顶替。

## 9. 未决问题与后续事项

- **M 的语义分量由谁产出**：PRD 要求「语义相似度」，而规格书 §2.1 禁止 LLM 估算分数。分量须来自确定性匹配器（DOA / DKA 受控词表匹配或外部模型）。在 #14 / #15 接入前只有测试合成分量；#9 / #10 接入时需明确来源并在工具入参中暴露，不得由 Agent 填数。
- **派生默认值待校准**（R2 的三个系数、R32 的 P / E 文案、R6 的字数口径）：拿到真实数据后由 Config Plane 版本化承接。
- **槽位序差异**（R24）：原型 v2.3 与 PRD / DOA YAML 在抖音直播、短视频、私域、门店四个渠道不一致，交 #13（前端）与 #15（DOA 接入）对齐；本变更以 PRD 与夹具为准。
- **四场景基准**（R19）：门店大促、直播平销两组基准是归并裁定，待业务给出独立数值。
- **已上市款毛利安全线**（R5）、**Manifest 折扣底线为 `null`**（R36）：成本红线待 #14 接入 DDA 货品倍率后补。
- **工单号的已知限制**（R30）：① YYMM 取 UTC，北京时间每月 0–8 点签发的工单归入 UTC 月份；② 号码取台账同月最大号 + 1，台账记录被删除后其号码可能被复用（运行库不提供工单删除的产品入口）；③ 每次签发扫描同月记录，量大后需计数器承载。三项均交 #9 评估。
- **真实多进程并发**（R38）：留 #9 双入口落地后补端到端测试。
- **MOCK-03 的 `unsupported` 用例**（R11）：夹具 `expected` 的四个占位值与「禁止算分」不一致，是否修订夹具由用户决定；本变更不改夹具。
- **规格书工具 4 的入参**：`selected_product_ids` 不在 v2 §2.5 的 inputSchema 中，#9 接入时需增加可选参数或只走自动选款（R17）。
- **`AGENTS.md` 与工程规范的「固定验证」**尚未列入 TypeScript 门禁命令，不在本 Issue 允许路径，维持 #5、#6 的后续事项。
- `ao_map_soft_override_audit`、`ao_assortment_plan`、`ao_content_work_order` 的记录形状是 #9（CLI / MCP）与 #12 / #13（前端）的输入，交付时在 `result.md` 的下游注意事项中写明。

### 9.1 分段 1（M3）派发简报更正（2026-12-09，PM-Agent；不改写 §5 / §6 原文）

| # | 事项 | 说明 |
|---|---|---|
| — | 审计记录键数 | 分段 1 派发简报把 `ao_map_soft_override_audit.data` 误写为「13 个键」；§6.3 逐项列出的是 **12 个键**（`override_id` 至 `operated_at`）。以 §6.3 为准，实现与用例均按 12 键。属 PM-Agent 派发笔误，实现者按「冲突时以规格为准」处理并在 `result.md` 披露 |

### 9.2 分段 2（M4）核对后的裁定补充（2026-12-09，PM-Agent；本节细化 R15 与 R17，与 §5 / §6 冲突时以本节为准；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R40 | R15 细化：未上市款齐码率的取值 | §5 R15 与派发简报对「未上市款 `size_completeness_rate`」的措辞不一致（规格写「可为 `null` 或任意数值」，简报写「`null` 或 [0, 1] 内数值」），实现者按规格字面接受了 [0, 1] 之外的数值。裁定：**未上市款的 `size_completeness_rate` 必须是 `null` 或 [0, 1] 内的有限数字**；「豁免」只指该数值不参与断码判定，不放宽比率类型本身 | 齐码率按 PRD §3.2 定义是 [0, 1] 的比率；M2 商品卡对同一字段同样只接受 [0, 1] 或 `null`。接受越界数值会把非法数据回显进 `selected_items` 与落盘记录 |
| R41 | R17 细化：显式空入选清单 | §5 R17 未写明显式给出空数组时的行为；派发简报写「允许为空数组（表示从候选池自动排品）」，实现把空数组折算成「缺省」并走自动选款。裁定：**`selected_product_ids` 显式给出时必须含 1 至 K 个 ID；空数组抛 `M4_INPUT_INVALID`**。要从候选池自动选款应省略该入参 | 「显式给出时原样使用」对一个空清单没有可执行的含义；把调用方的空清单静默改写成自动选款方案，会让调用方无法察觉自己传错了（不静默忽略）。自动选款的入口是「省略入参」这一条明确路径 |
| — | 派发简报更正 | 分段 2 派发简报把 `M4Plan` 误写为「14 个键」；§6.5 逐项列出的是 **15 个键**。以 §6.5 为准，实现与用例均按 15 键。属 PM-Agent 派发笔误 | — |

### 9.3 分段 3（M5）派发前的裁定补充（2026-12-09，PM-Agent；本节细化 R32，用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R42 | R32 细化：槽位内容的确切格式 | 以 `\n` 连接各行，逐字如下：<br>• `F`：`objective_attrs` 的值按插入顺序逐行；`A`：`selling_points` 逐行；`F/A`：F 的各行、空行、A 的各行。<br>• `B`：`selected_benefit_text` 原文（不裁剪、不改写）。<br>• `E`（E0 轨）：第一行 `物理特征推理背书：<physical_inference>`；`continuation_proof` 非 `null` 时第二行 `延续款自证：<continuation_proof>`；随后一行 `主播演示清单：`，再按顺序每项一行 `<序号>. <条目>`（序号从 1 起）。<br>• `E`（E1 轨）：`买家真实高频好评：「词」「词」`（各项以 `「」` 包裹、直接相连，无分隔符）。<br>• `P`：`限时券后 X 折，领券下单`，`X = (prompt_discount × 10).toFixed(1)`（如 `0.78 → 7.8`、`0.7 → 7.0`）。 | R32 只写了模板名称，未写确切格式；格式必须唯一才能重放与逐字断言。折率先限两位小数（R10），乘 10 后恰为一位小数，`toFixed(1)` 无损 |

### 9.4 分段 3（M5）核对后的裁定补充（2026-12-09，PM-Agent；本节细化 R32 与 §6.6，与 §5 / §6 冲突时以本节为准；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R43 | R32 细化：合并记号 `F/A` 的只读属性 | `readonly=true` 适用于**每一个承载 F 或 A 事实的槽位块**，即记号 `F`、`A` 与合并记号 `F/A`；其余记号（`B` / `E` / `P`）恒为 `false`。各渠道 `readonly=true` 的记号依次为：`douyin_short_video` 与 `douyin_live` 为 `['F/A']`；`tmall_jd_pdp`（两种顺序）为 `['F', 'A']`；`private_domain_1v1` 为 `['A']`；`offline_store` 为 `['F/A']`。§6.6 与 R32 的「恰 `F`、`A` 为 `true`」自此按本条理解 | §2 `AO-M5-01`、§6.6 与 R32 的「恰 F、A」只列了单独记号，实现照字面把合并记号 `F/A` 判成可编辑，抖音短视频 / 直播与线下门店三个渠道锁定的商品事实因此变成「可编辑」。夹具 `readonly_slots: ['F', 'A']` 列的是只读的槽位**类别**，而 `F/A` 是 #5 R14 规定的规范记号（表示 F 接 A）；PRD §3.5「`F` & `A` 槽位：只读锁定显示（防止编导篡改商品事实）」不分渠道 |
| R44 | E0 轨与 `e1_positive_terms` | E0 轨不消费 `e1_positive_terms`：提供与否、内容如何都不影响结果（提供时仍校验每项为字符串）。E1 轨必须提供且非空（R29） | 证据轨由内核按商品卡判定，调用方在调用前无从得知该传不该传；统一传入是该入参的自然用法。它与 M3 的 Q4 放行理由不同——不进任何记录或审计，被忽略不会误导留痕；「E1 未就绪的好评词不得进入脚本」由结构保证（E0 轨的 E 槽位只取已批准草案） |
| — | 交叉引用更正 | §2 `AO-M5-01` 写「5 渠道槽位序与 §6.5 一致」，槽位序表实际在 **§6.6**（R24 同）。以 §6.6 为准，属 PM-Agent 撰写笔误 | — |

### 9.5 第 1 轮独立复核后的裁定（2026-12-09，PM-Agent；见 [review.md](review.md) 第 1 轮；本节取代所列条款，用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R45 | 底线无法判定时 Fail-Closed（**取代 R5 中「底线为 `null` 不触发」的部分**，并取代 §2 `AO-M3-04`、`AO-M5-03` 里「底线为 `null`（有货品倍率）不触发」的措辞） | ① `discount_floor_applied !== null` 且折率低于底线 → `DISCOUNT_BELOW_70`（不变）。② `discount_floor_applied === null`（商品带货品倍率，7 折兜底不适用）且折率 **< 1**：AO 没有可判定的已上市款毛利红线，Fail-Closed——M3 抛 `M3_MARGIN_FLOOR_UNAVAILABLE`，M5 抛 `WO_MARGIN_FLOOR_UNAVAILABLE`，零写入零广播。③ `discount_floor_applied === null` 且折率 **= 1**（无折扣）：不涉及红线，正常通过。M3 在 §6.1 第 7 步判定，M5 在 §6.6 第 4 步判定；两个新错误码并入 §6.7 的错误码清单 | 第 1 轮复核意见 2：原裁定下「已上市款有货品倍率时任何折率（含 0.1 折）都能推送和签发」，是放行方向的缺口。PRD §3.3 要求已上市款「读取商品毛利率校验是否低于安全线」但未给数字口径；底线为空时静默放行等于「缺失伪装完整能力」。成本红线由 #14 接入后本条让位 |
| R46 | E1 轨好评词送检（**扩展 R28**） | E1 轨的送检载荷改为 `{ physical_inference: <B 槽位文本>, continuation_proof: null, live_demo_checklist: [<P 槽位文本>, ...e1_positive_terms] }`；E0 轨不变（生效草案另检）。命中任一规则同样抛 `WO_FABRICATION_BLOCKED` | 第 1 轮复核意见 3：§7 第 6 条写明「B / E / P 的生成文本过反编造校验」，原载荷漏了 E 槽位的好评词；实跑 `e1_positive_terms: ['大牌同源供应链']` 可签发并印成「买家真实高频好评」 |
| R47 | 有效字数只计可见码点（**细化 R6**） | 有效字数 = 去除所有匹配 `/[\s\p{C}\p{Z}]/gu` 的字符后，按 Unicode 码点计数 | 第 1 轮复核意见 14：10 个零宽字符（U+200B）按 Unicode 定义不算空白，却能让「≥10 字」的放行意图被绕过；与 #6 R30 的归一化口径一致 |
| R48 | 无折扣时的 P 文案（**细化 R42**） | `prompt_discount === 1` 时 P 槽位内容为 `按吊牌价正价销售，暂无优惠券`；其余折率仍为 `限时券后 X 折，领券下单` | 第 1 轮复核意见 14：折率 1.0 按原模板会生成「限时券后 10.0 折」；配合 R45 ③，折率 1.0 是合法且会实际出现的入参 |
| R44 措辞统一 | E0 轨与好评词入参 | R44 的「内容如何都不影响结果」更正为：E0 轨提供 `e1_positive_terms` 时仍校验形状（必须是字符串数组且每项非空白，否则 `WO_INPUT_INVALID`）；形状合法时不消费、不影响结果 | 第 1 轮复核意见 7：与 §6.6「非空白字符串数组」及实现一致 |
| R17 措辞更正 | 显式入选清单 | R17 中「去重后逐项校验」更正为「**不得重复**，遇重复即 `M4_INPUT_INVALID`」 | 第 1 轮复核意见 8：实现更严，措辞应与之一致 |
| §6.4 措辞更正 | 容差范围 | §6.4「均带 `1e-9` 容差」仅指 **Q4 占比与 0 评价占比**两项阈值；齐码率与 0.6 **直接比较**，不加容差（与 M3 同口径） | 第 1 轮建议 B1：实现如此，规格措辞过宽 |
| 已知限制 | M 分量的可比性 | R1 的「已提供分量等权平均」使分量齐全度不同的款之间 M 不可直接比较；M4 用 M+A 排序时会把它们混在一起。校准前，调用方宜对同一候选池提供齐全度一致的分量 | 第 1 轮复核意见 4 |
| 已知限制 | 直播大促的 Q2 上限 | PRD 第 4 章对直播大促注明「Q2 需显式拆分为破冰与放量上限」，而 `scene_benchmark` 只有合并的 `Q2`；拆分上限留给 Config Plane | 第 1 轮复核意见 10 |
| 记录 | 落盘字段名与 PRD §5.6 的出入 | `ao_content_work_order` 记录用 `target_entity_type` / `target_entity_id`（与 PRD §1.4 Manifest 样例一致），PRD §5.6 表写的是 `entity_type` / `entity_id`；三张表的记录都比 §5.6 多若干键。交付时在 `result.md` 下游注意事项写明 | 第 1 轮复核意见 12 |
| 待用户决定 | R36：Manifest 的折扣底线可为 `null` | 第 1 轮复核意见 1：PRD §1.4 的 Manifest schema 把 `prompt_discount_floor` 定为必填 `number`，不接受 `null`；本变更在有货品倍率且折率 = 1 时写 `null`（R45 ③），按该 schema 校验会被拒。**PM-Agent 不自行决定**，交用户选择：保持 `null` 并就 PRD §1.4 schema 走契约变更（推荐——底线确实未知，写任何数字都是伪造），或另行指定口径 | — |

### 9.6 第 2 轮独立复核后的裁定（2026-12-09，PM-Agent；见 [review.md](review.md) 第 2 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R49 | R47 细化：去除范围加组合标记 | 有效字数 = 去除所有匹配 `/[\s\p{C}\p{Z}\p{M}]/gu` 的字符后，按 Unicode 码点计数（在 R47 的基础上加 `\p{M}`） | 第 2 轮复核意见：`\p{M}` 不在去除范围时，10 个组合标记（U+0301、U+FE0F、U+034F）仍能过闸并落审计；组合标记本身不是「字」 |
| R50 | 导出有效字数计数函数 | 公开 `countQ4OverrideReasonChars(reason: string \| null): number`（与 `eval-map.ts` 内部同一个函数），经 `m3/index.ts` 与主入口导出，供 #13 前端的实时字数计数复用，不另抄规则 | 第 2 轮建议 5：计数函数私有、规则不在 `M3_RULES`，前端会重抄一份；口径必须同源 |
| R51 | R46 细化：违禁明细的字段名 | 签发前送检载荷的违禁明细按送检位置映射字段名：`physical_inference` → `B`；`live_demo_checklist[0]` → `P`；`live_demo_checklist[n]`（n ≥ 1，E1 轨）→ `e1_positive_terms[n-1]`。生效 E0 草案的违禁明细保留 M2 的字段名不变 | 第 2 轮复核意见：好评词被报成 `live_demo_checklist[i]` 对定位有误导 |
| 记录 | B8：黄金样例的分量是合成的 | MOCK-03 黄金用例的人群分与语义分量是为落到夹具象限而合成的（实现者已披露）；验证的是门禁与结论字段，不是分数复现。属 R1 / R11 的后果 | 第 1 轮建议 B8（当时漏记） |
| 配套说明 | R45 的四点说明 | ① **形态**：`M3_MARGIN_FLOOR_UNAVAILABLE` / `WO_MARGIN_FLOOR_UNAVAILABLE` 是模块异常，不在 v2 规格 §2.6 的 7 类码内，Agent 没有对应的标准恢复动作——#9 / #10 接入时须把它们映射成工具错误并向用户解释，或经用户决定走 §2.6 契约变更。② **恢复话术**：§2.6 对 `DISCOUNT_BELOW_70` 的恢复话术「调整至 ≥0.70 后重试」不适用于 R45 ②；该情形的出路是改用不打折方案（折率 1.0）或等成本红线接入。③ **临时口径**：PRD 对已上市款是「毛利率对比安全线」，#14 接入成本红线时**必须替换 R45 ②**，否则接入后所有小于 1 的折率都会被拦。④ **更严之处**：R45 ② 对「未上市 + 有货品倍率」同样生效，比 PRD 的新品 7 折线更严 | 第 2 轮复核对 R45 的意见 |
| 待用户确认 | 需要用户过目的运营可见文案与派生值 | R9 / §6.3 的四条 `recommended_action` 是 PRD §3.3 矩阵的压缩改写，不是逐字；R48 的无折扣 P 文案与 R42 的 P / E 模板是派生默认值；R2 的三个系数待校准 | 第 1 轮意见 5、第 2 轮对 R48 的意见 |

### 9.7 用户确认记录与交付边界（2026-12-10）

- **口径裁定已获用户确认**：就「实施中定的 51 条口径裁定是否确认」这一问，用户选择「**全部按现裁定 (Recommended)**」（2026-12-10，选项问答）。确认范围：§5 与 §9.1–§9.6 的 R1–R51 现行文字；R36 按下一条执行。§0 与 §9 各处「用户可否决」「待用户确认」的表述自此以本条为准。
- **R36 已获用户决定**：就「有货品倍率且不打折时 Manifest 的折扣底线写什么」这一问，用户选择「**保持 null 并修订 schema (Recommended)**」：保持 `null`，并对 PRD §1.4 的 Manifest schema 走契约变更（允许 `null`）。该契约变更不在本 Issue 允许路径，须另起规格，列入 §9 的后续事项；在它落地前，PRD §1.4 schema 与本实现不一致是已知偏差。
- **DDA 契约取回已获授权，但未取回**：就「是否授权经 SSH 从 MacBook 只读取回上游契约文件」这一问，用户选择「**授权只读取回 (Recommended)**」。授权范围：经 `macbook` 主机只读读取 `domain-data-contract-v1.json` 一个文件到本机 `.local/`，不写对端任何文件，文件不入 Git。2026-12-10 执行时 MacBook（`macbook-pro`）在 Tailscale 上离线（`offline, last seen 8h ago`，ping 100% 丢包，SSH 22 端口超时），连接均未成功，文件未取回；`verify_dda_contract.py` 仍为 `NOT_RUN`，`AO-CORE-07` 保持 `NOT_PROVED`，待 MacBook 上线后由 PM-Agent 或用户补跑。
- **交付边界由用户明确（角色更正）**：就「是否授权执行 Git 交付」这一问，用户原话：「**我再提醒一遍，请你记入长期记忆，你没有权限做git，你做完issue就交回执，PM-agent来做核查与git，合并以及关闭issue。请你再次阅读开发流程规范**」。据此：本会话在 Issue #7 中承担**工程 Agent（执行方）**的交付责任，**交付到回执为止**；回执核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行（《工程规范》§4.1 第 4 条、§8.1）。本会话未提交、未推送、未合并、未关单，也不再就 Git 交付请求授权。
- **记录落款更正**：此前认领评论、交付回执与本变更各记录里的「PM-Agent 主会话 / PM-Agent」，指本会话在实施期间承担的组织者工作（起草规格、作出实施裁定、派发实现者与复核者、段间核对），**不是**《工程规范》§2、§4.1 意义上的 PM-Agent。这些实施裁定与组织工作已由用户按上条确认，并待 PM-Agent 在回执核验时复查。已发出的评论原文不改动，更正见回执补充评论。
