# Spec · G03-WB-01/002-R01 · 一次授权持续使用（未激活候选最小适配）

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- **变更目录**：`openspec/changes/g03-wb-01-002-r01-long-term-authority/`
- **状态**：已获授权直接开工未激活候选（DAPM 工单 `G03-WB-01/002-R01`，2026-12-24）
- **授权原话与边界（完整引用，不截断）**：DAPM 工单 `G03-WB-01/002-R01`（文件 `<HOME>/.codex/visualizations/2026/12/19/01a28ea9-41b9-7b62-8e4b-6b53d02681f5/G03-WB-01-002长期使用/给AO-PMA的002长期使用最小适配执行Prompt.md`，经 `交接清单.sha256` 核验且与用户转交文本逐字一致）：
  - 范围与开工授权：「你负责 MacBook 上未激活候选的最小适配、合成验证及非作者复核。」「基于 <HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery 已核准的工作树成果接续。保留用户在途改动，不能仅按 Git HEAD 新建空白起点。」「旧件只读，另冻候选。无需重验 v11。」「无需等待额外规格确认即可开始上述未激活工作。」
  - 未激活与不触碰边界（同时生效）：「明确放行前不切换。」「本单不发生产资格，不读取生产私钥、真实包、原店清单、运行库、会话或业务报告，不变更当前 WorkBuddy、18921、18799、LaunchAgent、资格文件、账本、Skill 或三仓原件。不安装调度任务，不发业务对话，不做真实建批、审批、导出或触达。不重开 B、C01、C02、003，不提交、推送或跨机。由用户转回 DAPM 联合核收，明确放行前不切换。」
- **治理依据**：《长期使用治理决定》（`G03-WB-01-002长期使用/长期使用治理决定.md`，2026-12-24T15:21:56+08:00）与《DAPM有条件恢复决定》（B1 维持 `NOT_PROVED` 留档、维持已接受宿主限制）。

## 1. 目标与沿用范围

将正式 002 日常资格扩展为显式「持续有效直至撤回」，一次由 DAPM 签发、按需/启动校验，不开发任何续签器、定时任务、定时扫描、续期提醒或续期界面；并完成从现行 v11 资格（`g03-wb-01-002-daily-full-entry-v11`，`build_digest = 64d37fe2e99a23914d94b681410e26813f0bcedfedfdb20540c27fec524e156c`，到期 `2027-01-23T10:03:06+08:00`）到新候选的一次性签名认可接续，使已建历史批次与原资格批次在跨原到期日后仍可按原门店/分组/版本查询与复盘，未过期在途审批导出按原规则完成、过期票据/凭证/失去进程托管凭证仍拒绝、已交付不重复。

- 仅限 `SNAP-202611-002`、2,983 个精确店码（合成测试用合成店码子集；正式集合由 DAPM 签发绑定，本单不读生产店码文件）、9 项工具、11 个动作、现有专库路径、同一三仓与快照来源、覆盖月份仍止于 `2026-11`。无自动扩店、换包、换模型。四端工具互斥、本人逐批终审、单批凭证 TTL（默认 1800s）不变；AO 不触达、不加触达许可门槛。

## 2. 验收标识（AC）

- **R01-AC1 显式长期格式**：`term_type: "until_revoked"` 显式表示长期直至撤回；`term_type` 缺省 = 原有短期语义（必须 `expires_exclusive` ISO 且在 `valid_from <= now < expires_exclusive` 内）；未知 `term_type` 一律拒绝；长期资格/撤回记录/排除依据均**禁止携带 `expires_exclusive` 日期占位**（存在即拒），长期仍校验 `valid_from`/`as_of`/`effective_at` 起点且 `now >= 起点`。固定公钥验签、发布锁与三端 release_root/build_digest 绑定、config/db 路径摘要、来源与快照摘要、三仓文件摘要、撤回记录签验与排除裁定摘要全部保留。C02、合成测试、静态只读候选与短期资格语义不变。
- **R01-AC2 配套 30 天文件与公钥窗口分离**：长期 `revocation.json` 与 `exclusion-basis.json` 使用一致的 `term_type: "until_revoked"` 且无 `expires_exclusive` 过期中断（撤回 `status=active/revoked`、单调 `revocation_seq`/`max_effective_at_ms`、墓碑优先写入、排除状态枚举与当前裁定摘要/DB 排除集合核对保留）。`PINNED_DAILY_TRUSTED_ISSUERS` 的 `valid_from`/`valid_to`（`2027-12-14`）与**存量签名验证**分离：长期资格在**已完成账本登记且状态未推进**（或撤回墓碑落盘）时可跨 `2027-12-14` 继续验签通过；而**新发账本登记（含经 continuation 首次登记）与 active 状态推进**在 `now` 时必须处于公钥有效期内（按真实受控 `now` 判定，不接受 payload 自填旧 `valid_from`/`effective_at` 绕过）；已验签撤回在任意时间优先落墓碑阻断权限（撤回优先于公钥到期）。短期路径保持原有 `resolvePinnedIssuer` 全量 `now` 窗口检查。
- **R01-AC3 一次性签名认可接续与防回退账本**：长期载荷支持可选 `continuation`（`predecessor_grant_id`、`predecessor_qualification_sha256`、`predecessor_binding_sha256`、`predecessor_expires_exclusive`）。带签名 `continuation` 的资格首次加载时：必须存在对应前驱账本条目、`revoked=false`、`qualification_sha256` 与前驱文件摘要一致、`now < predecessor_expires_exclusive`（在 v11 原到期前完成切换），才原子新增**新 `grant_id`** 的独立账本条目（`0600`、fsync+rename），**绝不覆盖/改写前驱条目**；重复加载幂等（同 sha/seq 不重写），新条目自身撤回/序号回退拒绝、撤回后不可恢复。无 `continuation` 资格沿用原严格规则（账本缺本授权记录即拒，绝不自动登记；`initializeDailyRevocationState` 对长期支持受控初始化且拒绝重复初始化）。`computeDailyBindingSha256` 导出供签发侧计算 `predecessor_binding_sha256`。
- **R01-AC4 外部资产 `2027-12-14` 边界与产品长期资格区分**：从 DOA 锁读取 `knowledge.valid_from`/`expires_exclusive`（`YYYY-MM-DD`）作为 `externalKnowledge`/`profile.externalKnowledgeWindow` 返回（不写入 `binding` 存储快照以保持 `daily_binding` 序列化形状与历史绑定一致）。`2027-12-14`（上海日期）起，产品长期资格本身仍有效（`isRecall002DailyBinding` 为 true、账本未撤回），但在线业务知识/数据/批次/复盘/导出动作被阻断并给出明确「外部知识锚点到期」原因（不伪称上游仍有效、不伪称资格被撤回）；离线历史只读 `readHistoricalReviewsReadOnly` 与终审批次查看（`view`）仍可查看既有历史。DKA 四锚点与 DOA 锁原文/哈希绑定照旧严格校验；不改三仓原文。
- **R01-AC5 历史事实与当前动作权限分离（不搬库、不改历史批次）**：核心辅助 `isHistoricalDailyBatchSourceCompatible(prior, current, { batchCreatedAt, now, requiredActions? })` 与 `isValidDailyBindingAtCreation(prior, createdAtIso)`：
  - 当前动作权限：必须由 `current`（当前加载有效资格）通过 `isRecall002DailyBinding(current, { now, requiredActions })`（含当前动作授权）与当前门店范围 `assertDailyStoreScope(current, stores)`、当前排除摘要核对；
  - 同绑定快速路径：当 `prior` 与 `current` 规范 JSON 完全一致且当前有效时直接兼容（短期同绑定仍受当前到期约束）；
  - 跨资格兼容：仅当 `current.continuation` 存在且 `sha256Hex(canonicalJson(prior)) === continuation.predecessor_binding_sha256`、`prior.grant_id` 与结构合法、`prior.revocation_state === 'active'`、`batchCreatedAt` 落在原 `prior` 生效窗口（原批创建时合法）、且快照/契约/DOA 锁与版本/DKA 锚点/config/db 路径摘要等来源字段与 `current` **精确一致**时成立；不要求 `prior.build_digest` 等于新 `build_digest`（允许 v11 批接新构建），也不修改批次存储字段或 `summary_digest`。
  - 接入点：`review.ts`（对 stored 批次绑定校验）、`batch-and-export.ts`（`exportRecallBatch` 用上述辅助 + 当前资格门店范围；`recordHumanBatchDecision` 仅在服务端传入 `currentDailyBinding` 时走兼容分支，未传时保持原短期行为）、`recall-delivery.ts`（`dailyDelivery` 用上述辅助 + 当前资格门店范围，且 `deliveryNow` 支持 `input.now` 受控时钟）、`recall-tools.ts` `bindBatch`（用上述辅助替代整对象全等）、`ao-recall-decision/server.ts` `assertCurrentDecisionAuthority`（当前资格有效 + `requiredActions` + 上述历史兼容；`view` 可跨到期查看；`decision_approve/reject` 检查长期外部知识窗口未失效，并向 `recordHumanBatchDecision` 传 `currentDailyBinding`）。
- **R01-AC6 在途/凭证与不可重发边界**：进程内 `sessionGateCustody`（`run_id`/`gate_token` 托管与 `expires_at_ms`）、gate token `expires_at`、签核票据 TTL 与已使用/已导出状态检查全部保持原逻辑不改；失去原进程托管、过期凭证、已交付/重复建批仍拒绝。`summary_digest` 计算不含 `daily_binding`，接续不改原摘要。切实施计划写明「等在途自然收尾、不强切进程」。
- **R01-AC7 验证范围与隔离**：只用隔离合成夹具副本、测试 Ed25519 钥匙与可控 `now`；先写不依赖新导出符号的行为测试取得真实 RED（修前失败日志留证），再最小实现转 GREEN；只跑受影响 vitest 文件与针对最终冻结发布件的独立差量探针（含跨 30 天、跨原批查询与复盘、未过期审批导出、过期凭证拒绝、重复交付拒绝、撤回/回退/伪造接续/错库错版/范围扩张反例、隔离模拟 `2027-12-14` 公钥与外部知识边界、无损切换与回退到 v11 可用性验证）。
- **R01-AC8 另冻候选与交付**：新候选清单与新未激活发布目录（`<HOME>/.ao/releases/g03-wb-01-002-r01-long-term`，`current` 不创建，`v11` 与所有旧发布目录哈希不变），发布摘要、未签名模板与 DAPM 签发输入说明、一次性无损切换与回退步骤（含在途等待、账本不手改、票据/托管限制、信任哈希因 `args` 路径变化需本人重新原生信任的分析）及最终冻结件非作者独立复核。

## 3. 允许修改/新增路径

**修改既有源码（仅限下列 14 个文件）**：
- `packages/ao-core/src/recall/{types,daily-qualification,batch-and-export,review,index}.ts`
- `packages/ao-core/src/index.ts`
- `packages/ao-mcp/src/upstream/{recall-monthly,recall-daily-formal,recall-tools}.ts`
- `packages/ao-mcp/src/runtime/{recall-tools,recall-delivery}.ts`
- `packages/ao-recall-decision/src/{types,server,cli-start}.ts`

**新增测试与 OpenSpec 文件**：
- `packages/ao-core/src/recall/daily-long-term.test.ts`（新增）
- `packages/ao-mcp/src/runtime/recall-long-term-routing.test.ts`（新增）
- `packages/ao-recall-decision/src/server-long-term.test.ts`（新增）
- `openspec/changes/g03-wb-01-002-r01-long-term-authority/**`（`spec.md`、`result.md`、`review.md`、`config/`、`scripts/`、`tests/`、`evidence/`、`candidate-r01.sha256`）
- 编译产物 `packages/*/dist/` 随 `pnpm build` 本地更新（不提交）；新未激活发布目录 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term/`（不存在时才创建，绝不覆盖既有目录）。
- 独立复核者可在工作树 `.local/r01-review/` 写临时复核脚本/报告（复核结束持久报告存入 `openspec/.../review.md` 或证据目录后清理临时环境），源文件与 `.git` 只读。

## 4. 非目标（明确不做）

- 不开发续签器、cron/launchd 定时任务、定时扫描、续期提醒、续期 UI 或通用授权平台；不做自动扩店/换包/换模型；不加触达许可门槛（AO 不触达）。
- 不修改 v11 或任何既有冻结发布、`current`、WorkBuddy 配置/Skill/审批/策略、`18921/18799`、任何 LaunchAgent、正式资格四件、正式账本、三仓文件；不读生产私钥/真实包/原店清单/运行库/会话正文/业务报告。
- 不提交、不推送、不跨机；不重开 B、C01、C02、003；不做真实建批/审批/导出/触达/对话或 B1 重测。

## 5. 检查计划与未决问题

- 检查：工作树 `pnpm build`；`pnpm vitest run` 指定的新测试与受影响既有测试文件（`daily-qualification`/`recall-daily-formal`、`hard-lock-and-export`、`guards`、`review-lock`、`recall-tools`、`server`、`c02-isolated-preview` 等相关文件子集）；冻结后 `verify-fingerprints.mjs`、`shasum -c candidate.sha256`/`RELEASE.sha256`、独立差量探针 `tests/r01-frozen-probe.mjs`（针对冻结发布 dist 运行）；三项 Python 固定检查；非作者独立复核（首轮全量档针对 R01 差量候选，含变异/破坏性断言或等价负例检验）。如实记录结果，不以工程检查替代产品验收。
- 未决问题（交 DAPM 联合核收拍板，不阻塞未激活候选实现）：新长期 `grant_id` 与 `revocation_seq` 具体编号、`authority_ref` 与签发时点、`valid_from` 沿用原 v11 起点值的签发确认；是否允许在 DAPM 协调上游更新锁前跨越 `2027-12-14` 外部知识窗口（本候选按外部窗口到期阻断在线业务实现）。


## 6. 冻结轮次与确认链补记（2026-12-24 二轮修订；不改变 §1–§4 验收口径）

- 首轮未激活发布 `g03-wb-01-002-r01-long-term`（r1）与 `candidate-r01.sha256` 按「旧件只读」原样保留作历史审计；针对首轮非作者独立复核发现返修后**最终另冻 r2**：
  - 候选清单 `candidate-r01-r2.sha256`（209 项，SHA-256 `17410d51c47baadce501ca7d5abc1e0ab34e7ae9fdbf4a02b0120674019db566`）；
  - 新未激活发布目录 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r2`（`activation_state: inactive`，`build_digest = 0ccabb4e61b9d128d076a8110e10e3d4b2d595b99f8c0bc2bf51c076d60f89ab`）。下文 R01-AC8 与 §3 中的 r1 路径对应最终交付时均指上述 r2。
- S4 确认链如实记录：开工授权来自用户转交的 DAPM 工单《给AO-PMA的002长期使用最小适配执行Prompt.md》（其依据《长期使用治理决定》「以用户最新裁决为准」，且工单明文「无需等待额外规格确认即可开始上述未激活工作」，原文与边界已在顶部完整引用）。`spec.md` 初次落盘时间（15:44:57）晚于首批修前 RED（15:36:21），系先在工单授权下写测试取 RED 再落 `spec.md` 的执行顺序偏差，时间戳未回改、如实披露；未发生产资格、未激活、未切换，仍须 DAPM 联合核收明确放行后方可切换。

## 7. 第三轮冻结记录（r3；2026-12-24 二轮复核返修后）

- 第二轮全量档复核对 r2 判 FAIL（0 阻断 / 应修 N1、N2 / 建议 N3–N6；原文 `evidence/independent-review-r2.md`）。N1/N2 修正（S3 测试时钟与文案断言、票据终审端点补 `currentDailyBinding`、交付包当前门店范围定向测试 AC5d）并补记 N3–N5 文档后，另冻 **r3**（r1、r2 原样保留只读）：
  - `candidate-r01-r3.sha256`（209 项，SHA-256 `3a8a4c77ace86328dae715ad3658b5584055e5a9cf66c7d81c6c23f221a4a1f8`）；
  - 发布 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（`activation_state: inactive`，`build_digest aba62b39b6eb486099a2c5aff5c7fd04eeadfaa87fcb8c70279721982c3eb5ab`）。
- 本文 R01-AC1–AC8 验收口径与授权边界未变，最终交付与复核对象为 r3。
