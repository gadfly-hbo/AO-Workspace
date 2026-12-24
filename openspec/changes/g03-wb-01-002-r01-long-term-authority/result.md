# Result · G03-WB-01/002-R01 · 一次授权持续使用（未激活候选最小适配）

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- **工单编号**：`G03-WB-01/002-R01`（依据 DAPM 执行单与《长期使用治理决定》，授权直接开工未激活工作；明确放行前不切换）。
- **总体结论**：**最终 r3 未激活候选与发布冻结已完成，非作者独立复核最终 PASS（第 3 轮全量档亲跑确认冻结件全部通过，仅因 `result.md:97` 一行文档仍指旧 r2 的应修 D1 判 FAIL；该行改 r3 后第 4 轮轻量档 PASS，0 阻断 / 0 应修）；首轮 F1–F6、二轮应修 N1–N2 均已修正并重冻，针对性 13/13 测试、r3 冻结件探针 P1–P4 与签发文档流、RED 13/13 真实、变异 Kill/N1+N2 闭环、工程检查 build/typecheck/三项 Python/候选与发布全量哈希/指纹脚本全部 PASS；受影响既有回归存在 4 个与本次无关的既有失败测试用例（如实记 `FAIL` 未修饰）；Git 交付 `NOT_RUN`（未授权且禁止提交）；生产切换与正式签发 `NOT_RUN`（未放行，待用户转回 DAPM 联合核收）**。B1 原 `NOT_PROVED` 与《DAPM有条件恢复决定》的宿主限制原样保留。

## 0. 状态速览表

| 项目 | 结果 | 说明/证据 |
|---|---|---|
| 针对性修前 RED（真实产品行为失败） | PASS（已留存） | `evidence/red-core.txt`（4 失败/4）、`evidence/red-mcp.txt`（3 失败/3）：全部因长期 `expires_exclusive` 缺失/长期接续 409 被现行代码拒绝（`日常资格未生效或已过期` / HTTP 409 vs 200）。首版夹具三处自身问题（`SAFE_ID` 长度、相对目录层级、macOS `/var`→`/private/var` realpath 前后不一致）修正后才录制正式 RED，未削弱断言、未伪造失败 |
| 针对性修后 GREEN（3 个新测试文件） | PASS | `evidence/green-r01-tests.txt`：3 文件 **13/13** 通过（r1 10 + r2 补 AC4b/AC5c 2 + r3 补 AC5d 交付包当前门店范围拒收窄历史批 1；r3 同时修正 N1 的 S3 时钟并补票据端点断言）；`pnpm typecheck` PASS（exit=0）、`pnpm build` PASS |
| 冻结发布指纹与候选/发布清单（r3） | PASS | r3 `verify-fingerprints.mjs` 全 OK（dist/core_dist/dependency 全 OK）；`RELEASE.sha256` 全量 17,868/17,868 OK、`candidate-r01-r3.sha256` 209/209 OK（`evidence/final-check-summary-r3.json`） |
| 冻结发布件定向差量探针（r3） | PASS | `tests/r01-frozen-probe.mjs` 运行 r3 冻结 `dist`：P1–P4 全 PASS（`evidence/r01-frozen-probe-r3.json`）；`tests/r01-signing-doc-flow.mjs` 实测发布内 `tools/` 生成器 + 冻结 `config/` 模板 + 测试钥匙签名 → 一次加载成功且错版首败不写账本（`evidence/r01-signing-doc-flow-r3.json` PASS）。均只用合成夹具、测试钥匙、可控时钟 |
| 受影响既有回归（定向 18 文件 + C02 文件） | FAIL（共 4 个既有失败测试用例，已证非本单引起） | r3 终态重录 `evidence/affected-regression.txt`（16 文件通过 / 2 文件失败；**192 passed, 2 failed, 3 skipped**，+1 为 r3 新增 AC5d）+ `evidence/c02-regression.txt`（2 passed, 2 failed）；二轮复核者已逐项独立归因同一 4 项。根因见 §3.2，未擅改范围外文件修既有问题 |
| Python 三项固定检查 | PASS | `verify_dda_contract.py`（传上游 DDA 契约路径）、`verify_repository_boundary.py`（`findings: []`）、`compileall` 三者 exit=0 |
| v11 冻结发布目录未动 | PASS | r3 冻结与第 3/4 轮复核均复算 v11 `RELEASE.sha256` 全量 17,865 项 `shasum -c` 全部 OK（exit=0，0 非 OK，摘要 `cd2772ed…` 未变）；`v11_unchanged: true`、`current_absent: true` |
| 独立复核 | **最终 PASS** | 第 1 轮全量档 r1 **FAIL**（应修 F1–F6/建议 S1–S5）→ r2；第 2 轮全量档 r2 **FAIL**（0 阻断 / 应修 N1、N2 / 建议 N3–N6）→ r3；第 3 轮全量档 r3 **FAIL**（0 阻断 / **应修 D1：`result.md:97` 一行仍写 r2 发布路径** / 建议 S-A–S-D；冻结件与产品行为全部亲跑通过）→ D1 改 r3 → 第 4 轮轻量档 **PASS**（0 阻断 / 0 应修；建议 S-E 已随本次回填处理）。原文逐字存 `evidence/independent-review-r1.md`、`independent-review-r2.md`、`independent-review-r3.md`、`independent-review-r4.md`；过程见 `review.md` |
| Git 交付 / 正式签发 / 生产切换 / 产品验收 | NOT_RUN | 工单明确不提交、不推送、不发生产资格、不变更现网、明确放行前不切换；产品验收属 DAPM 与用户联合核收 |

## 1. 冻结产物摘要（最终 r3 冻结值；r1/r2 保留只读作历史审计）

- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`，分支 `codex/g03-wb-01-002-full-recovery`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`（在原有全部未提交在途成果上原地接续，未新建分支、未提交）。
- 开工前对照 v11 `candidate.sha256`（197 项）核验：工作树与 v11 的差异在 R01 前为 **0**（无 R01 外漂移）；R01 完成后与 v11 候选清单内文件的变化**恰好只有 14 个授权源码文件**（首轮与第二轮复核者均独立核实「相对 v11 候选恰 14 文件变化」）。
- **最终 r3 候选清单**：`openspec/changes/g03-wb-01-002-r01-long-term-authority/candidate-r01-r3.sha256`，**209** 项，SHA-256 `3a8a4c77ace86328dae715ad3658b5584055e5a9cf66c7d81c6c23f221a4a1f8`（209/209 `shasum -c` OK）。
- **最终 r3 新未激活发布目录**：`<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（`0700`，`activation_state: inactive`，未创建 `current`，未切换任何现网配置）：
  - `release-manifest.json` SHA-256：`b677a83dc0eba15f9b83c39497cc21f0d2a85d1df2f4eb1d0b8830543dc4a539`
  - `RELEASE.sha256` 文件 SHA-256（`release_sha256_file_digest`）：`36fe3ee547408db5af65ed767970e721585327fb6ad1b309c3b1fbc460b32fb1`
  - `RELEASE.sha256` 覆盖文件数：**17,868**（全量 `shasum -c` 17,868/17,868 OK，含发布内 `tools/compute-r01-signing-inputs.mjs`）
  - `build_digest`：`aba62b39b6eb486099a2c5aff5c7fd04eeadfaa87fcb8c70279721982c3eb5ab`（r3 因 `server.ts` 票据终审端点补传 `currentDailyBinding`（N1）而变化；r3 冻结后源码与测试未再改动）
  - 三端点脚本 sha256（见 `evidence/r01-release-summary-r3.json` `endpoints`）；`skill/SKILL.md` 与 v11 完全一致（`4339541b…`）。
- **r1/r2 历史件保留未动**：`<HOME>/.ao/releases/g03-wb-01-002-r01-long-term`（r1，`build_digest f2739695…`，`candidate-r01.sha256` 208 项 `9054f574…`）与 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r2`（r2，`build_digest 0ccabb4e…`，`candidate-r01-r2.sha256` 209 项 `17410d51…`，`RELEASE.sha256` `940ec23b…`）按「旧件只读，另冻候选」原样保留，**不再作为交付候选**；最终交付与复核对象为上述 **r3**。
- **两份回填模板不在候选清单及占位说明（F6 补记）**：`config/r01-qualification.template.json` 与 `config/r01-release-lock.template.json` **不进入候选清单**（沿 v11 惯例避免回填后自引用哈希漂移）。发布内 `config/` 的两份副本中 `release_sha256_file_digest` 为占位符 `<POPULATED_IN_WORKTREE_TEMPLATE_AFTER_RELEASE_SHA256>`，工作树同名两份模板在 `RELEASE.sha256` 写完后回填真实摘要。**正式签发不依赖手工回填**：按 `SIGNING-INPUTS.md` 运行 `--emit-dir` 生成器，产出的 `qualification-fields.json` 与纯 JSON `release-lock.json`/`exclusion-basis.json` 会用精确落盘字节摘要覆盖模板全部摘要字段（含 `release_lock_sha256`、`exclusion_source_sha256`、`dda_manifest_sha256` 等）；`tests/r01-signing-doc-flow.mjs` 与二轮复核者独立 35/35 走查均证实按文档字面即可一次加载成功。

## 2. 最小变化说明（14 个源码文件，零范围外源码改动）

1. `ao-core/src/recall/types.ts`：`DailyRecallBinding` 增加可选 `term_type?: 'until_revoked'`、`continuation?: DailyGrantContinuation`，`expires_exclusive` 改可选（短期形状不变）；新增 `DailyGrantContinuation`、`DailyExternalKnowledgeWindow` 接口。
2. `ao-core/src/recall/daily-qualification.ts`：
   - 载荷期限三分支：`term_type` 缺省走原短期窗口（`expires_exclusive` 必需且 `now < expires_exclusive`）；`'until_revoked'` 要求 `expires_exclusive` 必须省略（存在含 `null`/远期日期即拒）且 `now >= valid_from`；其他值一律拒。`continuation` 严格 4 字段校验且前驱 `grant_id` 不得等于自身。
   - `revocation.json` 期限与资格匹配（长期需 `term_type: 'until_revoked'` 且无 `expires_exclusive`；`status=revoked` 随时优先落墓碑）；`exclusion-basis.json` 同理（长期无 `expires_exclusive`、仍核 `as_of` 起点、`status` 与裁定摘要及库内排除核对）。
   - 公钥窗口分离：长期跳过 `resolvePinnedIssuer` 对 `now` 的全量窗口拒绝；改为**首次新账本登记（含 continuation 首次登记与 `initializeDailyRevocationState`）及 `active` 状态推进**时按受控 `now` 调 `assertIssuerWindowAtNow`（自填旧 `valid_from`/`effective_at` 无法绕过）；已登记不变长期资格跨公钥 `valid_to` 仍可验签；撤回墓碑永不受公钥过期阻挡。短期 `resolvePinnedIssuer` 原 `now` 窗口检查原样保留。
   - 账本一次性接续与**延后提交（F4 修复）**：`prepareRevocationStateCommit` 对 active 记录只读校验后返回延迟提交闭包（`commitActiveRevocation`），`loadDailyQualification` 在随后 **全部** `build_digest`/config/db 路径、`release-lock` 与三端发布 sha、DDA 契约、DOA 锁/契约/Shape/binding、DKA 四锚点、快照 manifest+三表+`SHA256SUMS`、`exclusion-basis` 校验全部通过后才执行该闭包原子写入（`0600`/fsync/rename），**中途错版/错来源/错排除首败绝不写新 `grant_id` 账本项**；`status: "revoked"` 已验签撤回仍在加载最前**立即落墓碑**（撤回优先）。带签名 `continuation` **首次登记**（`prev === undefined`）时校验前驱账本条目存在、`revoked=false`、`qualification_sha256` 与前驱文件摘要一致、`now < predecessor_expires_exclusive` 及公钥窗口，新增**新 `grant_id`** 独立账本项且**不改前驱账本项**；接续成功后**前驱事后被撤回不影响本长期 grant 后续加载**（S2 调整，见 `SIGNING-INPUTS.md` §2），本 grant 自身被撤回立即阻断且不可恢复；无 `continuation` 的新 grant 仍拒自动登记；`initializeDailyRevocationState` 支持长期受控初始化并拒绝重复初始化。既有单调 `max_seq`/`max_effective_at_ms` 拦截不变。
   - 导出 `computeDailyBindingSha256`、`isValidDailyBindingAtCreation`、`isHistoricalDailyBatchSourceCompatible`（当前资格 `requiredActions` + 同绑定快路径 + continuation 精确绑定哈希 + 原批创建时间落在原窗口内 + 来源/契约/DOA/DKA/config/db 摘要精确匹配）、`isDailyExternalKnowledgeWindowActive`；`loadDailyQualification` 返回附加 `externalKnowledge`（DOA 锁 `knowledge.valid_from`/`expires_exclusive` 经 `YYYY-MM-DD` 格式校验后读出，**不写入 `binding` 对象**，保持 `daily_binding` 序列化字段形状）。
3. `ao-core/src/recall/batch-and-export.ts`：`exportRecallBatch` 日常分支改用 `isHistoricalDailyBatchSourceCompatible`（含当前 `batch_export` 动作）并改用**当前** `deps.traceability.daily_binding` 核门店范围；`recordHumanBatchDecision` 增加可选 `deps.currentDailyBinding`（仅传入时走历史接续兼容，未传保持原短期逻辑；传入时对日常批额外按当前 `deps.currentDailyBinding` 核门店范围 `assertDailyStoreScope`——S3 修复），TTL 与摘要/防重审批逻辑未动。
4. `ao-core/src/recall/review.ts`：`reviewRecallBatch` 对 stored 原批改用 `isHistoricalDailyBatchSourceCompatible`（`requiredActions: ['review_run']`），原锁后拒覆盖、`REVIEW_SNAPSHOT_NOT_READY`（覆盖上限 `2026-11`）逻辑未动。
5. `ao-core/src/recall/index.ts` 与 `ao-core/src/index.ts`：导出新辅助函数与两个新类型（无其他改动）。
6. `ao-mcp/src/upstream/recall-monthly.ts`：`MonthlyQualificationReceipt.expires_exclusive` 改可选；`MonthlyProfile` 增加可选 `externalKnowledgeWindow`；`monthlyAllowsAction` 与 `monthlyAllowsTool`（新增可选第 3 参数 `now = new Date()`，默认行为不变）对长期 grant 增加外部知识窗口校验；C02 分支代码未动。
7. `ao-mcp/src/upstream/recall-daily-formal.ts`：`receipt` 在长期时不写 `expires_exclusive` 键，`profile` 附带 `externalKnowledgeWindow`。
8. `ao-mcp/src/upstream/recall-tools.ts`：`dka_get_recall_rules` 门禁传入 `now` 给 `monthlyAllowsTool`/`monthlyAllowsAction` 与 `loadRuntimeQualificationProfile`，`createRecallUpstreamTools` 支持可选 `options.now`（默认 `new Date()` 生产行为不变）。
9. `ao-mcp/src/runtime/recall-tools.ts`：`assertDailyProfileContext` 增加长期外部知识到期特定拒绝原因（中文白话+交 DAPM 协调上游）；各 `monthlyAllowsTool` 调用传 `nowForChecks()`；`profileFor()` 默认走 `loadRuntimeQualificationProfile(env, nowForChecks())`（S1 修复，消除默认 `new Date()` 绕过受控时钟）；`bindBatch` 的日常 `priorDaily/currentDaily` 比较由整对象全等改为 `isHistoricalDailyBatchSourceCompatible`（保留摘要指纹/DOA/快照/合成一致性及 `sessionGateCustody` 全部原逻辑）；4 处交付包调用传 `now: nowForChecks()`。
10. `ao-mcp/src/runtime/recall-delivery.ts`：`ExportDeliveryPackInput` 增加可选 `now`；`deliveryNow` 取 `input.now ?? new Date()`（修掉原硬编码 `new Date()` 不支持受控时钟问题）；`dailyDelivery` 对当前快照/当前 `dailyGrant` 保持有效与一致核验，对历史 `batch.traceability.daily_binding` 改用 `isHistoricalDailyBatchSourceCompatible` 并按当前资格核门店范围。交付导出原有审批/锁复盘/摘要/PII 拦截未动。
11. `ao-recall-decision/src/types.ts`：`DecisionCurrentQualification` 增加可选 `externalKnowledgeWindow`。
12. `ao-recall-decision/src/cli-start.ts`：`qualificationProfileLoader` 返回附加 `externalKnowledgeWindow`（正式终审按需逐请求加载资格，无定时扫描）。
13. `ao-recall-decision/src/server.ts`：`assertCurrentDecisionAuthority` 日常分支要求当前资格 `isRecall002DailyBinding`（含 `requiredActions`）+ `isHistoricalDailyBatchSourceCompatible`（`view` 可跨原到期查看历史；非 `view` 额外校验长期外部知识窗口未失效并按当前资格 `assertDailyStoreScope` 核门店范围——S3 修复）；`/api/batches/:id/decide` 与 `/api/decisions/:ticket/decide` 两个终审决定端点调用 `recordHumanBatchDecision` 时均传入 `currentDailyBinding`（r3/N1 补票据端点第二层兜底）；票据 `410`/`TICKET_ALREADY_USED` 原逻辑未动。

## 3. 测试与检查结果详述

### 3.1 已通过检查（PASS）

- **RED → GREEN**：`red-core.txt`（4 failed/4）与 `red-mcp.txt`（3 failed/3）为正式修前录制（此前 3 处测试夹具问题已修正并说明，未保留非产品报错冒充 RED）。二轮复核者独立还原 14 源文件到 v11 候选精确 SHA（14/14 一致）后 **12/12 测试全部修前失败**（含后补 AC4b/AC5c），还原后 12/12 通过；修后最终 r3 `green-r01-tests.txt`：3 文件 **13/13 PASS**（新增 AC5d），`pnpm build` exit=0；`pnpm typecheck` exit=0（全工作区含新测试 TS 类型）。
- **后补测试 RED 情况如实说明（F6 补记）**：首轮后补的 2 个测试（AC4b 跨外部知识日票据 409、AC5c 窄范围拒批）与二轮针对 F3/F5/S3 强化断言未单独重录修前 RED；非作者首轮复核者已在 `/tmp` 副本用 v11 `source-changes.patch` 还原 14 个源文件独立验证 r1 的 10 个测试**全部修前失败**且签名与 `red-core/red-mcp.txt` 一致。二轮对 F3/F5 对应守卫另做**作者侧定向变异验证**：在 `/tmp` 源码副本（绝不动工作树源码）植入首轮逃逸的 12 处变异（M3a/M3b/M8/M8b/M8c/M9/M10/M11 内核范围/M15/M16/M18/M11 内核+MCP 范围组合），每处均导致 12 测试中恰好 1 个对应用例失败（12/12 **Kill**，明细 `evidence/author-mutation-check.json`）。该 12 项变异验证后 `packages/` 源码未再改动，r2 三次冻结 `build_digest` 恒为 `0ccabb4e…` 可证。
- **覆盖场景（全部合成夹具副本 + 测试 Ed25519 钥匙 + 可控时钟）**：
  - 长期 `term_type` 三态与禁止日期占位；生效起点拒绝未来起点；短期原窗口到期拒绝。
  - 配套撤回/排除长期化；公钥窗口存量 vs 新发/推进分离（自填旧 `valid_from`/`effective_at` 在 `2027-12-14` 后首次登记被拒、active seq 推进被拒；已登记不变长期签名跨公钥窗口通过；撤回墓碑在 `2028` 年仍优先落盘且不可恢复）。
  - 一次性 `continuation` 账本新增（前驱条目 JSON 前后完全一致、账本文件在幂等重载时 SHA 不变）；前驱撤回/前驱哈希错配/超过前驱原到期才首次接续/无 continuation 自动登记/错私钥签名全部拒绝且不写新账本项。
  - 跨原到期与跨构建（模拟原批 `build_digest` 为真实 v11 构建 `64d37fe2…` 与 R01 `f2739695…` 不同）：同进程未过期票据 HTTP 批准与 `exportRecallBatch` 导出成功；重复导出拒绝；过期 gate token `GATE_TOKEN_INVALID`；HTTP 过期票据 `410` 不复活；跨到期原批 `reviewRecallBatch` 锁定与离线 `readHistoricalReviewsReadOnly`（不可变副本 SHA 不变）可查；MCP `review_batch run`（含复盘包）/`get` 跨接续通过、重跑 `RECALL_REVIEW_LOCKED`。
  - 进程内 `sessionGateCustody`：同进程跨切换 `preview→issue` 完成；新工具实例（模拟换进程丢托管）`export` 与重复 `issue` 均 `GATE_TOKEN_INVALID`；超 `expires_at` 凭证拒绝。
  - 范围收窄（当前长期资格店码集合缩到子集时，含额外门店的原批新复盘拒绝、`recordHumanBatchDecision` 签核拒绝、`server.ts` 终审 approve/reject 拒绝（S3））；伪造篡改历史 `priorBinding`（单字段改动使 `predecessor_binding_sha256` 不匹配）拒绝。
  - F4 延后提交反例：错版 `build_digest`/错 `release-lock` 首次加载抛错后账本 `grants` **不含新 `grant_id`**，修正文件后同 `grant_id` 正常首次入账且前驱项不变；前驱事后被撤回时已完成接续的长期 grant 仍可加载（S2）。
  - F1/F2 签发文档流实测（`r01-signing-doc-flow-r3.json` PASS）：真实子进程运行发布内 `tools/compute-r01-signing-inputs.mjs --emit-dir`，原账本条数不变（仍仅前驱 1 条）、生成的 `release-lock.json` `document_kind="daily_release_lock"` 直接被加载器接受；合并冻结模板 payload 并用测试 Ed25519 钥匙签发后，首次错版失败不写账本、修正后一次加载成功且账本同时含前驱与新长期两项。
  - 隔离 `2027-12-14`：产品长期资格与 `isRecall002DailyBinding` 仍为 true，但 `monthlyAllowsTool`/`monthlyAllowsAction` 及 `dka_get_recall_rules` 工具 handler 均阻断；HTTP 终审在票据未过期但已跨外部知识日（`2027-12-13 23:58` 建批 → `2027-12-14 00:02` 签核）时返回 `409 RECALL_INPUT_INVALID`（消息明示外部知识锚点到期），`view` 仍返回 `200`。
  - 冻结发布件探针 `r01-frozen-probe-r3.json`：4 组（P1–P4）全 PASS，含真实 v11 发布根回退模拟（原到期前恢复 v11 四件正常加载、原到期后 v11 拒绝复活）；跨构建模拟使用真实 v11 `build_digest 64d37fe2…` 与最终 r3 `aba62b39…`（测试内不硬编码 r3 值）
- **Python 固定三项**：`verify_dda_contract.py --contract <HOME>/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json` exit=0；`verify_repository_boundary.py` exit=0（`local_data_files: []`、`findings: []`）；`python3 -m compileall -q src tests` exit=0。注：若误传工作树消费配置 `contracts/dda-consumption-v1.json` 会因 `version` 非 semver 报格式错（该文件非 DDA 契约原文，已改传标准 DDA 契约路径通过）。

### 3.2 受影响既有回归：FAIL（共 4 个既有失败测试用例，全部证明非本单引起：I6 静态扫描 1 个 + Parquet SQL 对照 1 个 + C02 时钟过期 2 个）

两次定向记录合并共 19 个既有测试文件运行，除下列 4 个既有失败测试用例外全部通过（r3 终态重录 `affected-regression.txt`：**192 passed / 2 failed / 3 skipped**；`c02-regression.txt`：2 passed / **2 failed**——合计 **4 个失败测试用例**，非 5 个。首轮与二轮复核者均在还原前代码或对照 v11 候选哈希上独立复现确认这 4 个同位置失败为既有问题；旧 r1/r2 录制曾为 189/191 passed，v11 既有实现未变，r3 差值来自新增定向测试）：

1. `recall-tools.test.ts` 的 I6 静态边界（`packages/ao-mcp/src/runtime/recall-tools.test.ts`）：测试 `walk` 扫描目录所有非测试 `.ts` 文件并要求不含 `ao_recall_approval` 子串，命中 `packages/ao-mcp/src/c02/preview-server.ts`（第 103 行含该字符串用于核对审批表空计数）。`preview-server.ts` mtime `2026-12-23 22:14`（R01 前一日既有文件，不在本单 14 个修改文件内）；本单未新增任何非测试 `.ts` 文件，目录扫描集合与修前完全相同。属工作树既有的静态扫描失败。
2. `recall-parquet-adapter.test.ts:1043` DuckDB `queryReviewStrataOutcomes` 对照：直接测 `adapter.queryReviewStrataOutcomes` 纯 SQL 查询（`recall-parquet-adapter.ts:1741–1778`），适配器 mtime `2026-12-24 00:12`（未动），不调用本单改的 `reviewRecallBatch` 函数；结果 `control_returned: 0` vs 期望 `1` 为适配器 SQL/测试夹具既有偏差。
3–4. `c02-isolated-preview.test.ts:615` 与 `:791` 两个 C02 测试：测试内硬编码 `expires_exclusive: '2026-12-24T02:00:00+08:00'`（今天凌晨 2 点已过期），而 C02 `monthlyAllowsTool` 无 `now` 参数时使用真实 `new Date()`（运行时刻 15:40+），C02 短期绑定按真实时钟已过期。本单未改 C02 分支一行代码（`monthlyAllowsTool` 的 C02 分支逐字未动，核心 `c02-isolated-preview.ts` 未在修改清单内）。

上述文件均不在 R01 允许修改清单内，按「只改实际阻断、保留历史 FAIL」规则未擅自修改它们。**受影响回归整体结果记 `FAIL`（仅因上述既有失败），本单直接相关测试全部 `PASS`。**

## 4. 2027-12-14 两处边界的分别说明（实际影响与处理）

1. **公开验签条目 `valid_to = 2027-12-14T00:00:00+08:00`**（`PINNED_DAILY_TRUSTED_ISSUERS`）：
   - **修前实际影响**：`resolvePinnedIssuer` 在每次加载时都对 `now` 检查该窗口，一旦过 `2027-12-14` 所有长期/短期资格加载都会报「固定可信签发方公钥未生效或已过期」——哪怕签名本身有效、未被撤回也会全停。
   - **本候选处理（仅长期路径）**：区分「公钥签发期限（约束新发授权账本登记与 active 撤回状态推进）」与「存量签名验证（已登记且未推进的同一签名资格持续验签）」。存量长期资格跨 `2027-12-14` 不受公钥窗口中断；`2027-12-14` 之后新 `grant_id` 首次入账或推进 `active` 序号/生效时间会被拒（payload 自填旧日期无效，因为检查的是受控 `now`）；撤回墓碑随时可落。短期资格保持修前每次 `now` 窗口检查不变。**真实后果**：跨 `2027-12-14` 后仍可持续使用已登记长期资格；但若届时还需新发 grant 或改 active 撤回状态，需 DAPM 协调轮换/新增可信公钥条目并发新候选。另 `initializeDailyRevocationState`（全新初始化）也始终要求公钥窗口内。
2. **DKA/DOA 知识锚点 `2027-12-14`**（DOA `contracts/recall-monthly-locks.json` `knowledge.valid_from: "2026-12-14"`、`expires_exclusive: "2027-12-14"` 与 DKA 四锚点）：
   - **修前实际影响**：正式 `loadDailyQualification` 只校验 DOA 锁文件整体 SHA-256（`doa_lock_sha256`）、`binding_sha256`、tag/commit 和 DKA 四文件 SHA-256，**从不按 `now` 求值 `knowledge.expires_exclusive`**（该日期按日字符串格式存在锁文件里，锁文件任何改动都会改变 `doa_lock_sha256` 而被签名校验拒绝）。结果若不加处理，过了上游声明的知识有效期 `2027-12-14`，在线知识/数据业务会在长期授权下**默默继续跑**（违反治理决定「不得以长期业务授权为由伪造上游仍有效」）。另外非正式静态只读候选 `loadMonthlyProfile` 在 `recall-monthly.ts:478–480` 有 `today < '2027-12-14'` 检查，但正式路径有正式资格根时不走它；本候选未改静态候选/C02/Acceptance 路径（`acceptance.ts:796` 也有 DKA `2027-12-14` 断言，属临时验收路径，本单不动）。
   - **本候选处理（仅长期 `until_revoked`）**：`loadDailyQualification` 读出 `externalKnowledge` 供上层检查；长期业务动作（在线查询、`read`/`dka_get_recall_rules`、诊断、预览/建批/导出、复盘 run、终审 approve/reject）在**上海日期达到 `2027-12-14`** 时被阻断并给出明确「外部 DKA/DOA 知识锚点有效期已到期」原因（不误报为资格被撤回或过期）；`isRecall002DailyBinding` 与产品长期资格本身仍为有效；`view` 历史批查看与离线 `readHistoricalReviewsReadOnly` 保留。
   - **真实后果与上游协调**：这是本候选目前**最明确的外部真实中断日（2027-12-14 00:00 上海时间）**。要跨越它继续在线业务，必须由 DAPM **协调上游 DOA/DKA 更新知识有效期与锁文件并发布新来源摘要**——锁文件/锚点哈希及 `dka_tag/commit` 一变，现有长期资格的 `doa_lock_sha256` 等来源哈希就会不匹配而 Fail-Closed，必须由 DAPM 按新来源重签长期资格（`exclusion` 与四件同步更新，账本加新 `grant_id` 或按 DAPM 选择走受控接续；注意本版 `continuation` 只支持一跳前驱匹配历史批绑定，跨多次换发时更老批次适配需 DAPM 决定是否扩充或单跳指定原始绑定哈希）。**不能靠改三仓原文日期、忽略日期校验或把日期改成远期占位绕过。**

## 5. 一次性无损切换步骤（仅在 DAPM 放行后执行；本单未执行）

前置确认（缺一不可）：
1. DAPM 已完成正式签发：`qualification.json`、`revocation.json`、`release-lock.json`、`exclusion-basis.json` 四件齐全且互相哈希匹配；`release-lock.release_root` 为 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（或 DAPM 核准的新路径，与 `release-lock` 一致）；`build_digest` 与 R01 发布一致。
2. 运行发布 `verify-fingerprints.mjs` 与 `shasum -c RELEASE.sha256` 全 OK；用隔离副本目录预先只读试跑 `loadDailyQualification`（指向新四件副本与隔离账本副本，`now = 当前北京时间`）验证签名/窗口/排除/来源全通过，再正式写入。
3. **在途自然收尾（关键）**：确认当前没有任何 `preview` 未 `issue`、已 `issue` 未审批或未导出的在途批次（**等其自然收尾完成，不强切**）。因为切换 `mcp.json` 后 MCP 进程更换会清空 `sessionGateCustody` 内存托管，丢失托管的未导出批次即使已批准也不会恢复导出（代码已测强制拒绝）。用户若正在对话操作召回，先让用户收尾完手头流程或明确当前无未完成批次。
4. 在 **`2027-01-23T10:03:06+08:00` 之前**执行切换（首次 continuation 登记强制 `now < predecessor_expires_exclusive`）。
5. **长期资格与 v11 的撤回独立性提示（N5）**：接续成功后新长期 `grant_id` 有独立账本生命周期；若意图是「撤回 v11 即停掉全部权限」，只签发 v11 的 `status:"revoked"` 记录**不会**阻断已接续的新长期资格，必须另行对新长期 `grant_id` 签发 `status:"revoked"` 记录放入正式信任根。

切换动作顺序（最小可逆）：
1. **窗口前备份**：私有备份目录 `0700` 保存当前 `~/.workbuddy/mcp.json`、`mcp-tool-policy.json`（不改，仅参考）、`mcp-approvals.json`（仅参考，**回退绝不覆盖本人新信任决定**）、现有 LaunchAgent `com.ao.recall-decision-002-v11.plist` 及正式信任根 4 件（`qualification.json`、`revocation.json`、`release-lock.json`、`exclusion-basis.json`，`0600`）与 `revocation-state.json` 的只读备份摘要（账本文件本体备份仅供取证参考，回退不覆盖账本——本设计账本只增不改旧项，回退不需要覆盖账本！）。记录切换前 `18921` 与 `18799` PID 和 `/health` 200。
2. **替换正式信任根 4 件**：在 DAPM 协调原子性下将签好的 `qualification.json`、`revocation.json`、`release-lock.json`、`exclusion-basis.json` 写入正式信任根 `<HOME>/.ao/qualifications/g03-wb-01/daily-002`（保持 `0700` 目录与 `0600` 普通非软链文件；先写临时文件核对 sha 与签名计算值再原子 rename）。**账本 `revocation-state.json` 绝不手改**，首次加载长期资格时由代码自动原子新增新 `grant_id` 条目。
3. **更新 `ao-002` LaunchAgent plist 脚本路径（仅改 `ProgramArguments` 第二项）**：plist 标签仍为 `com.ao.recall-decision-002-v11`、node 路径与全部 `EnvironmentVariables` 不变（DB、delivery、端口 `18921`、快照根全部不变 → `config_sha256` 与 `runtime_db_path_sha256` 不变）。先备份 plist，`launchctl bootout gui/501/com.ao.recall-decision-002-v11`，原子替换 plist（只把 `decision-server.js` 前缀改为新 R01 发布路径），`launchctl bootstrap gui/501 <plist>`，核对单监听者、PPID=1、`/health` 与 `/` 200、正式模式无 `read_only_preview`、同专库。若 `18921` 在原到期前健康加载未报资格错，说明首次 continuation 已在新进程加载中完成账本登记。
4. **更新 `~/.workbuddy/mcp.json` 仅两个 `ao-002-*` 的 `args` 脚本路径**（原子写入 `0600`，`command` 与全部 `env` 保持逐字节不变，不动其他 5 个服务和原 `ao-*`）。`mcp-tool-policy.json` **不改**（服务名与工具清单未变，SHA 保持 `b5f43299…`）。Skill 软链：若 DAPM 指定继续用 v11 skill（`SKILL.md` 与 R01 完全一致 `4339541b…`），可保持现有指向；若改指 R01 `/skill` 内容等价（`SKILL.md` 字节相同）。
5. **本人原生重新信任两个变更入口**：因 `args` 路径改变，WorkBuddy 信任哈希改变，`ao-002-upstream` 与 `ao-002-runtime` 需用户在原生界面各重新点一次「信任」（**不可脚本代写 `mcp-approvals.json`**）。原 `ao-upstream-readonly`、`ao-runtime` 路径未变，原信任与非召回工具沿用；四端互斥策略原样生效。
6. **切换后核验**：核 `18921` `/health` 200、启动时未因资格错误退出（launchd `runs` 稳定无重启循环）、`mcp.json`/`mcp-tool-policy.json` 摘要核对、`computeDailyConfigDigest` 不变、专库 7 表无异常新增（按 DAPM 允许方式核计数）、本人确认两项新信任落盘、原 `18799` 未动。确认完成前用户不在新会话发首笔/下一笔业务。

## 6. 回退步骤与回退边界

- **可回退窗口**：仅在 `2027-01-23T10:03:06+08:00` **之前**可以无损回退到 v11 运行（v11 原资格本身仍在有效期内）。回退动作：确认无新长期资格下新建/未收尾批次（若有新批次已在新资格下创建，回退后这些新批次的 `daily_binding` 不在 v11 的 continuation 里——v11 原代码不识别 `continuation`，会按全等拒绝新批次后续导出/复盘，故回退前同样要**等在途新批次自然收尾**）→ `launchctl bootout` 停 `com.ao.recall-decision-002-v11` 或先保留 → 原子恢复第 1 步备份的原 v11 四件（`qualification.json` sha 回到切换前实测备份的原 v11 文件 SHA-256——本单未读取生产资格文件，具体 sha 以切换前备份实测为准）→ plist 与 `mcp.json` 两个 `args` 恢复指向 v11 发布路径（恢复备份 plist / `mcp.json`，但 `mcp-approvals.json` 只保留用户当前本人信任决定，若回退后 `args` 回到 v11 路径，原 v11 信任键哈希会重新匹配既有旧信任记录或按宿主提示由本人确认）→ `bootstrap` 重启 `18921` 到 v11 脚本 → 核验 `18921` v11 健康与 `18799` 正常。账本**不回滚覆盖**（已实测前驱 `G_V11` 账本项未被改动，v11 加载精确匹配通过；多出的长期 grant 条目不影响 v11 校验）。
- **超过 `2027-01-23T10:03:06+08:00` 后**：v11 资格自身已到期，**不能回退到 v11**（代码会拒绝过期资格）；若需停止长期授权访问，唯一正确动作是由 DAPM 签发 `status: "revoked"` 的长期撤回记录（必须针对当前生效的新长期 `grant_id`；仅撤回原 v11 不阻断已接续长期资格——N5）放入正式信任根（加载器优先落墓碑并阻断权限，**绝不删除账本或手工把 `revoked` 改回 `false`**），并按回退配置将入口停下或等待 DAPM 下一步处置。
- **回滚不改库**：任何回退都不覆盖专库、不删除业务记录、不恢复 `mcp-approvals.json` 覆盖本人决定；已生成的交付/预览产物按用户/DAPM 决定保留。

## 7. 明确未做事项与未证项

- 未签发任何正式资格、未读取生产私钥/真实包/原店清单/运行库/会话正文/业务报告（`compute-r01-signing-inputs.mjs` 仅写好脚本供 DAPM 日后自行使用，本单未在现网运行）。
- 未变更现网 WorkBuddy/`mcp.json`/`mcp-tool-policy.json`/`mcp-approvals.json`/Skill/18921/18799/LaunchAgent/正式资格四件/正式账本/三仓文件/`current`/v11 冻结件。
- 未安装任何定时任务、定时扫描、续签器或提醒界面；未发业务对话、未真实建批/审批/导出/触达；未重开 B/C01/C02/003 或 B1；未提交、未推送、未跨机。
- **未实测/未证**：跨 `2027-12-14` 上游知识锁更新后的真实签发（需上游协调）；WorkBuddy 重启后 LaunchAgent 自启未在本单测试（沿用续办 01 边界）；B1 24 工具会话内唯一可用仍为 `NOT_PROVED`（按有条件恢复决定保留）；4 个既有回归失败测试用例未修复（范围外既有问题）；多跳 `continuation`（跨两次以上长期换发时最老批次绑定匹配）未实现（本单只要求 v11 原资格到新候选一跳接续）。


## 8. 首轮非作者独立复核发现闭环对照（针对最终 r2；首轮报告原文见 `evidence/independent-review-r1.md`）

首轮全量档独立复核结论为 **FAIL**（无阻断级安全缺陷，F1–F6 应修、S1–S5 建议）。二轮处理与证据如下（最终是否通过以第二轮针对 r2 的非作者独立复核为准）：

| 编号 | 首轮问题摘要 | 二轮处理与验证证据 |
|---|---|---|
| F1 | `compute-r01-signing-inputs.mjs` 从 v11 core 调 `computeDailyBindingSha256` 必抛 `TypeError`；`--state-path` 未列必填 | 改从 `--r01-release`（默认 r3）的 `@ao/core` 导入并调 R01 内核 `computeDailyBindingSha256`；`--state-path` 纳入必填校验；新增 `--emit-dir`（必须不存在）直接产出可直接落盘的纯 JSON `release-lock.json`（`document_kind: "daily_release_lock"`）、长期 `exclusion-basis.json`（带 v11 原 rulings 并自动断言排除裁定摘要与 v11 一致）、`qualification-fields.json`（含 `dda_manifest_sha256`、`valid_from`、`release_lock_sha256`、4 项 `continuation` 等，刻意不含店码）与 `summary.json`；脚本同步放入发布 `tools/` 纳入 `RELEASE.sha256`。`tests/r01-signing-doc-flow.mjs` 用冻结发布内脚本与模板实测通过（`r01-signing-doc-flow-r3.json`）。`--selftest-pinned-key-file` 仅供合成自测注入测试公钥（缺省仍走内核硬编码生产公钥；该脚本只算哈希不签发） |
| F2 | `r01-release-lock.template.json` 的 `document_kind` 为 `non_authorizing_…` 不可直接落盘；说明漏写 | 模板改为纯 JSON 且 `document_kind: "daily_release_lock"`、`schema_version: "ao-recall-daily-release-lock/1"`（删掉多余包装字段）；`SIGNING-INPUTS.md` 重写 v2：明确三处 `term_type`/`expires_exclusive` 省略规则、信封 `canonicalJson({schema_version, payload})` 字节与 `0600`/`0700` 权限、`--emit-dir` 生成器合并顺序、切勿直接用 `r01-exclusion-basis.template.json` 外层包装或占位 rulings、账本绝不手改 |
| F3 | 4 处反例因「账本缺记录」或前驱场景摘要不一致提前抛错（错误原因通过），M8/M8b/M8c/M10 逃逸 | 反例改为先 `initializeDailyRevocationState` 建账（或针对纯校验函数）并断言具体期限/错误文案；「晚于前驱到期」用本场景自己的 `cont` 摘要；4 处对应变异 M8/M8b/M8c/M10 在 `/tmp` 副本重测全部 **Kill**（`author-mutation-check.json`） |
| F4 | active 账本写入先于 build/来源/排除校验，错版首次失败烧掉 `grant_id` | 重构为 `prepareRevocationStateCommit` 返回延迟提交闭包，在全部来源/快照/排除/发布哈希通过后才原子提交；`revoked` 墓碑仍最前立即写。新增 F4 测试与文档流实测均断言首败账本不含新 `grant_id`、修正后可恢复 |
| F5 | 5 处规格守卫无测试覆盖（M3a/M3b/M9/M11/M16 逃逸） | 补齐原批 `created_at` 上下界、来源精确匹配、导出与交付按当前门店范围、长期 `revocation.json` 必带 `term_type` 等定向反例；作者侧 12 处变异（含 M3a/M3b/M9/M16）全部 **Kill**（每个变异恰好被 1 个测试捕获） |
| F6 | `result.md` 误写 5 个失败、未说明回填模板与后补测试 RED | 全文统一更正为 **4 个既有失败测试用例**（3 个文件）；明确两份回填模板不进候选、发布副本占位及生成器覆盖机制；补记后补测试未单独录修前 RED 与还原验证/变异 Kill 证据 |
| S1 | `profileFor()` 与一处 `monthlyAllowsTool` 未传受控时钟 | 均改为受控时钟 `nowForChecks()`（生产未传时默认 `new Date()` 行为不变） |
| S2 | 前驱检查在每次加载重复执行导致前驱事后撤回连带阻断长期 grant | 改为仅在**首次接续登记**（`prev === undefined`）检查前驱存在/未撤回/前驱 sha/前驱到期；成功后日常加载只查本 grant；`SIGNING-INPUTS.md` §2 写明语义。多跳（跨第 2 次长期换发）仍不支持，已如实记录 |
| S3 | `recordHumanBatchDecision` 与终审 `assertCurrentDecisionAuthority` 未核当前门店范围 | 两处均补按当前资格 `assertDailyStoreScope` 核门店范围（内核仅在传入 `currentDailyBinding` 时启用以保兼容），并加拒批测试 |
| S4 | 确认门记录：`spec.md` 落盘晚于首批 RED，用户本人原话未逐字留存 | 未回改时间戳；`spec.md` §6 与本文如实补记授权链（DAPM 工单引用《长期使用治理决定》并明文「无需等待额外规格确认即可开始上述未激活工作」）与执行顺序偏差。仍属未激活候选，最终生产切换须 DAPM 联合核收放行 |
| S5 | 遗留 `tests/r01-probe-part1.tmp` 与 `<TMP>/r01-frozen-probe-cb5uJi` | 两处均已清理（核查时均不存在）；二轮重冻前的两次未交付 r2 尝试副本暂存 `<TMP>/r01-r2-superseded-backup`（仅编译 dist 与公开脚本/合成探针副本，第二轮复核收尾确认后清理） |


## 9. 第二轮非作者独立复核（r2，全量档）结果与 r3 返修闭环

第二轮复核（正式复核者 429 中断后由「独立复核者（替代）」两次接续完成）对 r2 给出 **FAIL（0 阻断 / 2 应修 / 4 建议）**；原文逐字存 `evidence/independent-review-r2.md`，过程记录见 `review.md`。二轮明确确证：F1/F2/F4 闭环（35/35 独立签发走查）、S1/S2/S5 闭环、RED 12/12 真实、AC1/AC2/AC3/AC4/AC6/AC7/AC8 PASS、边界与生产隔离零漂移；产品行为本身无越权缺陷（未变异时两端点均正确 409）。

| 编号 | 二轮发现 | 定性 | r3 处理与验证 |
|---|---|---|---|
| **N1（应修）** | `server-long-term.test.ts` S3 反例 `revOverrides.effective_at='2027-02-01'` 晚于测试时钟 `2026-12-24T11:12`，窄店码资格不可加载 → 409 由「撤回状态未生效」而非门店范围守卫满足；`MS3_server_scope_dropped` Survive；票据端点 `/api/decisions/:ticket/decide` 未传 `currentDailyBinding` 无内核兜底（端点级实证该变异下返回 200 approved） | 首轮 F3+F5 同类缺陷在 S3 返修复现 | ① 测试改 `effective_at='2026-12-24T11:11:00+08:00'`（≤ 时钟），断言 409 且报文匹配 `/所选门店不在 002 日常正式资格获准范围/`；② 新增 `POST /api/decisions/:ticket/decide` 同场景断言；③ `server.ts` 票据端点补传 `currentDailyBinding`（内核第二层兜底；server 先拦 409、内核兜底 catch 映射 400，删 server 层变异会被 409 断言直接杀）；作者侧 `/tmp` 副本变异 `MS3_server_scope_dropped` 与双层组合均 **Kill**（`evidence/author-mutation-check-r3.json`） |
| **N2（应修）** | `recall-delivery.ts:588` R01 实际改动（stored→current 门店范围）无测试，追加变异 `ALT2_M11c_delivery_pack_scope_dropped` Survive；§8-F5 覆盖声明超出实证 | R01 改动无回归保护 + 覆盖声明失实 | 在 `recall-long-term-routing.test.ts` 新增 `R01-AC5d 交付包按当前长期资格门店范围拒绝越权历史批`（窄店码长期资格 + 含原店历史批直调 `exportRecallDeliveryPack`），作者侧变异 `ALT2_M11c_delivery_pack_scope_dropped` **Kill**（`evidence/author-mutation-check-r3.json`） |
| N3（建议） | MCP 层 8 处门店范围守卫与 `assertDailyProfileContext` 外部知识门为冗余防御层（4 项追加变异 Survive 经核实均有内核/上游兜底，多属 v11 既有） | 建议补测或文档说明 | 保留既有防御不改代码；在此记录：`runtime/recall-tools.ts` 的 `:1434`（issue 导出）由内核 `batch-and-export.ts:718` 兜底、`:1602`（review 复盘）由 `review.ts:138` 兜底、`:1043/1082/1125/1173/1305/1788` 为 v11 既有守卫；`assertDailyProfileContext` 外部知识门由 `recall-monthly.ts:758/786` 的 `monthlyAllows*` 兜底（决策等价，仅 MCP 路径拒绝文案退化为通用文案，终审 HTTP 与上游 DKA 路径已有精确文案测试） |
| N4（建议） | `result.md` 速览引旧日志 189 passed 与 r2 终态 191 不一致 | 计数漂移 | 本文（r3 终态）已重录受影响回归日志并统一为 192 passed / 2 failed / 3 skipped（18 文件）+ C02 2 passed / 2 failed = 4 个既有失败用例 |
| N5（建议） | 切换/回退步骤未显式提醒“仅撤回 v11 不阻断已接续长期 grant” | 运维语义提示 | 已在本文 §5 前置确认第 5 条与 §6 超期处置补记 |
| N6（建议） | `<TMP>/r01-r2-superseded-backup`（130M）待清理 | 临时资源 | 已按清理规则删除（r1/r2 官方发布目录与报告归档保留） |


## 10. 第 3/4 轮非作者独立复核（r3 最终冻结件）记录

- **第 3 轮（全量档，正式复核者接续收官；含前任替代者主体实测复核与独立复跑）**：原文 `evidence/independent-review-r3.md`（409 行）。结论 **FAIL（0 阻断 / 1 应修 D1 / 4 建议 S-A–S-D）**：冻结身份/零漂移、RED 13/13（14 文件还原 v11 候选精确 SHA 14/14）、N1/N2 必测变异 3/3 Kill、合计 26 项变异 4 项 Survive 均定性冗余/非生产、AC1–AC8 全 PASS、F1–F6/S1–S5 与 N1–N6 全闭环、typecheck/Python/探针/受影响回归 194/4/3 亲跑通过。唯一应修 D1 为 `result.md:97` §5 前置确认仍写 `…-r01-long-term-r2`（不在候选清单，无需重冻）。建议 S-A（内核 helper `:822` current 首检无直接单测，冗余防御）、S-B（`initializeDailyRevocationState:646` 公钥门无测试，无生产调用点）已留档后续补强，不阻断；S-C/S-D 为前任脚本字段/日志缺口，已复测补证。
- **D1 返修**：`result.md:97` 改为 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（同段 N5 等其余步骤均为 r3）；候选、r3 发布、源码/测试/模板/脚本零变化。
- **第 4 轮（轻量档，正式复核者）**：原文 `evidence/independent-review-r4.md`。结论 **PASS（0 阻断 / 0 应修）**：亲测 D1 已修正、`result.md` 无错误 r2 残留、8 个交付文件 13 处路径全 r3；候选文件 sha `3a8a4c77…` 与 209/209、REL3 17,868/17,868 与两摘要/build_digest、v11/r1/r2/`current` 状态、工作树 HEAD/status 100、候选内文件零变化全部核实一致；唯一新建议 S-E（`result.md:17` §0 速览复核行摘要过期一轮）已随本次 `result.md` §0 与 `review.md` 第 4 轮回填更新完成，无需另开复核轮。
- **最终独立复核状态：PASS**（历史 FAIL 记录原样保留在 `review.md` 与 `evidence/independent-review-r1..r3.md`，未改写）。
