# G03-WB-01 / 002 完整召回未激活适配结果

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：工程与纯合成链路 PASS（65/65）/ 四轮非作者全量独立复核最终 PASS（v4：阻断 0 / 应修 0 / 建议 0；v1–v3 发现均已闭环）/ Git 交付 NOT_RUN / 产品切换 NOT_RUN / 真实 B NOT_RUN（原全量 B 已取消）
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`（`codex/g03-wb-01-002-full-recovery`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`，基于 recovery-01 未提交成果复制；原 recovery-01/PERF-01/v7 工作树与发布/证据保留未动）
- 交接核收：`G03-WB-01-002完整召回合成交接/交接清单.sha256` 10 项全部 OK；`核收.py` PASS（20 static references、dual DDA versions、DKA 4 anchors、DOA bindings、zero authority；119 AO baseline inputs、inactive manifest/release digest only）。三份本机分仓代收回执与 `DOA/synthetic-scope.json` 仅支持本轮未激活/纯合成开发，不构成真实许可或生产信任根。
- 新未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-full-recovery-v1`
  - candidate 139 项：`d844d10c998ec5258f35380891f93fe96cb8ff99026f7780375f29e14686a340`
  - release-manifest：`bbc7da10c8b0c6873f8735c8138dd50208319f672b9880468bfeffd5f2a7566b`
  - RELEASE.sha256 文件摘要：`5f5db4f96adce1381807e917fd11bde60189e5f7f9baef29cce74108a002f666`（17,816 项）
  - inactive；未创建/改指 current；未签发有效许可；未真实审批/导出/触达；发布内 `@ao/core` dist 已同步为本次构建，`verify-fingerprints.mjs` PASS。
- 保留：PERF-01 发布/回执/索引、recovery-01 发布/回执/索引、v7 发布、B 中止收尾证据与占用/撤回、原工作树均未修改；未访问正式 18799、已装 Skill、正式配置/launchd/current、正式库/密钥/三仓原件或真实数据。

## 1. 首轮独立复核结论与返修

- 首轮非作者全量档复核：`FAIL`（报告 `<HOME>/.ao/g03-wb-01-002-full-recovery/review/independent-review-full-recovery-v1.md`，SHA-256 `8991cae93a3c8ff82427738c6db3b1a8f9172d2658f134bd1f7545ab902fc6e2`）。
- 阻断与修正：
  1. **Blocker 1 合成证据未真正绑定**：新增 `packages/ao-mcp/src/upstream/synthetic-evidence.ts`，把 `SyntheticRecallBinding` 与实际合成 fixture manifest、回执/快照字段、DDA 1.3.1 契约原字节、DOA 基础/月度扩展与锁文件（含 1.2.2 发布契约摘要和 1.3.1 选用契约摘要）、DKA 四锚点/绑定与排除策略原字节、冻结构建摘要逐项比对；接入适配器 `readSnapshotManifest`、运行端读/写动作与 `bindSnapshot`、上游 meta/rules/store、交付包校验。同一坏画像同时注入两端/适配器并预置相同排除依据后，错回执 manifest、错绑定 fixture manifest、错快照契约摘要、错 DKA 锚点、错构建摘要、错消费契约摘要、错 DOA 扩展摘要、错排除策略摘要、错回执快照契约均在读/上游/交付路径被拒且无库/目录副作用。
  2. **Blocker 2 撤回后仍可批准**：`DecisionServerOptions` 新增仅测试/受控入口注入的 `qualificationProfileLoader`；002 合成批次在 GET/POST 每次决策前重验当前绑定的 active/期限/动作及与批次持久化绑定一致；缺少守卫的 002 合成决策 Fail-Closed。签发后把当前画像改为 revoked/expired 时，批准与驳回均 409 且库无新增批准；恢复后正常批准。终审服务测试新增专项用例（10/10）。
  3. **Blocker 3 交付失败残留数据库状态**：`exportRecallBatch` 增加 `beforeExportCommit` 钩子、`reviewRecallBatch` 增加 `beforeReviewCommit` 钩子；运行端把交付包写盘与 PII/DOA 校验提前到导出凭证/批次状态、复盘锁落库之前；后段失败清理导出文件与交付临时/已写文件，DB 保持批准/凭证 issued/未锁复盘，修复目录后可重试成功。全链新增导出失败后 `batch_status=approved`、`gate_stage=issued` 与修复后成功重试；复盘包写盘失败不锁库、无半成品，修复后可重试。
  4. **Major 2 测试装配失真与 `result.md` 不实**：全链负例改为同一坏画像两端一致、预置同一排除依据，并用库内计数（批次/凭证/审批/复盘/裁定）与目录快照逐项证明无副作用；`permission.missing` 更正为 `member_not_permitted`，另补整份许可依据缺失/撤回/过期拒绝。
  5. **Major 3 动作权限永久回归**：全链新增 10 个动作逐项拒绝矩阵（`read/anomaly_list/batch_preview/batch_issue/batch_export/decision_approve/decision_reject/review_run/review_get/review_delivery_pack`），每项移除动作后调用对应原入口，断言拒绝且无库/目录副作用；mcp 单测增加动作区分/撤回/过期断言；首轮变异 M4（忽略 `allowed_actions`）将不再存活。
  6. **Major 1 RED 证据**：保留首轮 `tests/red-probe.mjs` 与 `evidence/red-core-002-write-guard.log` 作为历史基线记录（不宣称其转绿，原工具名断言未被当作动作级验收）。新增 `tests/red-green-probe.mjs`：对冻结 recovery-01 发布的核心 dist 以“002 合成写路径应成功”预期运行，得 RED（2/5，decision/export/review 失败）；对当前候选得 GREEN（5/5）。证据：`red-green-probe-baseline.json`、`red-green-probe-candidate.json`。

- 第二轮非作者全量复核（候选 139 项 `97b4c075…` / 发布 `db6f6005…`）：报告 `<HOME>/.ao/g03-wb-01-002-full-recovery/review/independent-review-full-recovery-v2.md`，SHA-256 `89742f690dbcbefba9f80fc4a8d52781f57f261aaa8334cdc265f7602ca1b2b1`，结论 FAIL（独立增强探针 59/60）。
  - 首轮 Blocker 1–3、Major 1–3 均在该轮取得独立闭环证据；M1/M2/M3b/M4/M5/M6/M7 变异均被捕获。
  - 第二轮新增阻断：公开导出 API `exportRecallDeliveryPack` 未复核 `monthlyAllowsTool`，空工具权限画像（`static_no_tools`）在直接交付入口写出 report.md/report.html/manifest.json 三文件；正常 MCP/上游均拒绝。
  - 返修：`packages/ao-mcp/src/runtime/recall-delivery.ts` 在合成交付写盘前统一复核对应工具权限（issue 包 `ao_recall_issue_batch`、review 包 `ao_recall_review_batch`）、动作（`batch_export`/`review_delivery_pack`）、`monthlyAllowsSyntheticAction` 与来源证据；全链增加每个坏画像的直调 issue/review 交付负例，并新增 `static_no_tools` 直接 issue/review 交付永久负例，断言拒绝、零文件、零临时文件、库计数不变；全链由 58 增至 60/60 PASS，复核者 v2 独立探针复跑 60/60 PASS。

- 第三轮非作者全量复核（候选 139 项 `ff9f4970…` / 发布 `507ef79a…`）：报告 `<HOME>/.ao/g03-wb-01-002-full-recovery/review/independent-review-full-recovery-v3.md`，SHA-256 `cf7cf541eef91c0300cbcba684539f4e863d2245d5e450dcfc8d8955a44f42e8`，结论 FAIL（增强探针 96/96；发布构建链 60/60）。
  - 第二轮公开交付空权限阻断已闭环（当前实现与发布构建直调 issue/review 均正确复核工具/动作/期限/撤回/证据）；M1–M8、M11 均被捕获。
  - 第三轮新增验收阻断：可编译变异 M9（忽略公开交付 `monthlyAllowsSyntheticAction`）与 M10（review 包动作退化为 `batch_export`）仍被候选永久 60 项链判为 PASS，缺少“工具仍允许、仅移除对应动作”的永久直调负例。
  - 返修：全链新增 11c 公开交付 API 永久动作级/工具错配负例与正向控制——缺 `batch_export` 的 issue 直调、缺 `review_delivery_pack` 的 review 直调、issue/review 工具错配均断言拒绝、递归零文件/零临时文件、完整主库行状态摘要不变；有效画像直调 issue/review 均成功并写 2×3 文件且库不变；全链增至 65/65 PASS，M9/M10 将被上述永久负例捕获。
  - 同时落实第三轮非阻断建议：`monthlyAllowsTool` 对 `synthetic_test_only` 要求回执 `effective_tools` 与独立 `allowedTools` 一致，避免两个授权源被误读；`recall-daily-candidate` 单测新增不一致画像拒绝断言。

- 第四轮非作者全量复核（最终候选 139 项 `d844d10c…` / 发布 `bbc7da10…`）：报告 `<HOME>/.ao/g03-wb-01-002-full-recovery/review/independent-review-full-recovery-v4.md`，SHA-256 `88899e177c9af86d66696dedab62ec0291a943bd23b719ba48adbd2fa01cadba`，结论 **PASS**（阻断 0 / 应修 0 / 建议 0）。
  - 可编译变异 M1–M11 全部被永久测试捕获：M9（忽略公开交付动作检查）使永久链降至 63/65、两个新增缺动作直调负例精确失败且各写 3 文件；M10（review 动作退化为 `batch_export`）使永久链降至 64/65、对应 review 负例精确失败且写 3 文件；M1/M2/M3b/M4/M5/M6/M7/M8/M11 均捕获；还原后构建成功、永久链 65/65、候选 139/139 哈希通过。
  - 候选与发布构建 65/65；v2 探针 60/60、v3 增强探针 96/96、tool-evidence 100/100；全量 vitest 81 files passed/1 skipped、2092 passed/12 skipped；typecheck/build/smoke/边界/compileall/合成契约、RED→GREEN、发布完整性/inactive 全部通过。

## 2. 先失败后通过（RED → GREEN）与合成夹具

- 历史基线探针 `evidence/red-core-002-write-guard.log`：基线 candidate 119 下 002 1.3.1 合成形状 preview/issue 可用，`recordHumanBatchDecision`/`exportRecallBatch`/`reviewRecallBatch` 被 `APPROVAL_FINGERPRINT_MISMATCH` 拒绝；旧工具名权限断言失败。
- 正向 RED→GREEN 探针：`evidence/red-green-probe-baseline.json`（frozen recovery-01 core，2/5，`green=false`）→ `evidence/red-green-probe-candidate.json`（当前 core，5/5，`green=true`）。
- 合成夹具：`tests/make-fixture.py` 生成私有夹具 `<HOME>/.ao/g03-wb-01-002-full-recovery/fixture`，manifest `e9a22a2b9d51000b591d4b3126b86204c5a6a83b499d51a988f33a8df5184bc7`；单店 `SYN002-STORE-01`、2026-10 统计/2026-11 观察、35 月覆盖；10 名 B2 合格者 + 1 名生效剔除 + 1 名无许可 + 1 名未裁定高频异常；冻结分组对照 `Q01/Q04`、实验其余 8 人、次月 4 名实验组成员回流/0 名对照回流；实际批次分组与预期逐项一致。

## 3. 实际实现的最小改动

1. **同一份合成资格动作级授权与两端接线**：
   - `packages/ao-mcp/src/upstream/recall-monthly.ts`：`MonthlyProfile.syntheticTest` 仅测试注入；`monthlyAllowsSyntheticAction` 按 `allowed_actions` 放行 10 种动作；`monthlyAllowsTool` 在 synthetic 绑定存在时校验 active/期限；静态/验收画像保持原拒绝语义。
   - `packages/ao-mcp/src/runtime/recall-tools.ts`：读工具校验 `read`；issue 按 `preview/issue/export`；review 按 `run/get/delivery_pack`；anomaly 仅 `anomaly_list`，均在取库/副作用前校验；`traceFor` 写入合成绑定；`bindSnapshot`/`bindBatch` 校验当前画像、来源证据、排除摘要与批次绑定一致。
   - `packages/ao-mcp/src/upstream/{tools.ts,server.ts}`、`runtime/{tools.ts,server.ts}`：仅代码注入 `recallProfileLoader`；通用 bin 仍 `includeRecall:true` 10/14。
   - `packages/ao-mcp/src/upstream/{recall-tools.ts,dda-store-search.ts}`：上游读取增加合成绑定/来源/动作检查。
2. **002 身份进入业务内核**：
   - `packages/ao-core/src/recall/types.ts`、`synthetic-test.ts`、`traceability.ts`：`SyntheticRecallBinding`（fixture/snapshot 1.2.2/消费 1.3.1/processing/DKA/DOA/构建摘要/排除策略/动作/期限/撤回）；绑定随 traceability 持久化到批次；对外辅助函数命名为 `isRecall002Binding`/`assertRecall002Binding`，未暴露含 synthetic 命名到主入口。
   - `packages/ao-core/src/recall/batch-and-export.ts`、`review.ts`：仅 `SNAP-202611-002` + 1.3.1 + 完整绑定 + 动作获批走限定分支；旧 1.1.0 保留；003 永拒；摘要/排除校验保持；新增导出/复盘提交前钩子与失败清理/状态回退。
3. **导出/交付/复盘一致性**：
   - `packages/ao-mcp/src/runtime/recall-delivery.ts`：合成 002 交付包校验来源证据、批次/快照绑定、动作、版本与摘要；`validateOnly` 预检、临时文件+rename、失败清理。
   - 运行端把交付包写盘放入 `beforeExportCommit`/`beforeReviewCommit`，后段失败不消费凭证/不改批次/不写复盘锁，修复后可重试；导出后段失败清理导出目录与交付文件。
   - `packages/ao-mcp/src/runtime/recall-parquet-adapter.ts`：月度 002 `fetchSegmentMembers` 必须存在测试注入的独立合成许可依据（fixture 摘要、active、有效期、逐会员 permitted/opt_out/do_not_disturb/过期），缺失/失效/撤回/过期整批拒绝；逐会员无效 `reachable:false`；一般统计口径不变。
   - `packages/ao-mcp/src/runtime/recall-doa-gate.ts`、`upstream/doa-recall-shacl.ts`、`recall-model-projection.ts`：仅合成月度路径必要的门禁适配（交付清单根版本证据、嵌套 `declared_gaps` 元数据不触金额词扫描、白名单字段投影）；业务字段 PII/金额拒绝规则未放宽。
   - `packages/ao-recall-decision/src/server.ts`/`types.ts`：新增 `qualificationProfileLoader` 测试/受控注入，002 合成批次 GET/POST 每次复核当前资格与撤回/到期/动作/绑定。
4. **配置模板与回退**：`config/mcp.full-recovery.template.json`、`config/rollback.md` 仅准备未应用；测试 synthetic profile/许可依据只由测试脚本显式注入，不通过环境变量/配置/附件启用。

## 4. 纯合成完整链与反例（`evidence/full-chain.json` 65/65 PASS）

- 上游：`dda_get_member_snapshot_meta`、`dka_get_recall_rules`（四锚点）、`dda_search_stores` 成功且无 PII/路径泄漏。
- 运行端：来源矩阵/诊断报告成功；沉睡池 total=12、B2=11（EXCL 生效排除，NOPERM 保留一般统计）；异常 `list` 仅 1 个未裁定候选，`approve` 拒绝。
- 圈选/派单/终审/导出/交付：10 合格者 → 实验 8/对照 2 与冻结预期逐项一致；未批导出被 `RECALL_APPROVAL_REQUIRED` 拒绝且无文件；经原 `ao-recall-decision` HTTP API（临时回环端口、注入 `synthetic-approver` 与当前资格守卫）批准成功；驳回路径无文件；导出请求仅含 8 个实验组虚构标识；交付包 3 文件实际落盘且报告/清单无会员明细。
- 撤回/过期：签发后当前画像 revoked/expired，批准与驳回均 409，批次保持 draft、无审批记录；恢复后正常批准/驳回。
- 复盘/锁定/补报：实验 4/8=50%、对照 0/2=0%、差值 +50pp、小样本披露；`get` 只读一致；重复 `run` 被 `RECALL_REVIEW_LOCKED` 拒绝；`get` 补出独立 review 交付包不覆盖原批次包。
- 导出后段失败：模拟交付目录只读：预检通过后写交付失败，导出目录被清理，库内批次仍为 approved、凭证仍为 issued，重试不被 `GATE_TOKEN_INVALID` 阻断；修复目录权限后重试成功且只提交一次；复盘包写盘失败时未写复盘锁、无半成品，修复后重试成功。
- 动作权限/负例：静态空工具、旧只读、无绑定、过期、撤回、错回执/绑定 manifest、错快照契约/DKA 锚点/构建摘要/消费契约/DOA 扩展/排除摘要、`SNAP-202611-003` 均拒绝，库计数/目录不变；上游 meta/rules 同步拒绝；公开 `exportRecallDeliveryPack` 直接调用对全部坏画像（含 `static_no_tools` 的 issue/review 包）、缺 `batch_export`/`review_delivery_pack` 的对应直调、issue/review 工具错配均拒绝且零文件/零临时文件/完整 DB 行摘要不变；有效画像直调 issue/review 正向对照各写 3 文件且库不变；许可依据整份缺失/撤回/过期拒绝，逐会员未许可/opt_out/DND/过期不 reachable；10 个动作逐项拒绝且无副作用。
- 未变更路径复用既有证据：PERF-01 合成性能专项、A 阶段 131 项、10/14 工具恢复、报告编号修复、旧 1.1.0 硬锁、003 拒绝、身份断档例外、覆盖不足待核、历史锁等引用既有冻结证据与本次回归；未重跑无关压测/全量业务。

## 5. 工程检查

| 检查 | 结果 | 证据 |
|---|---|---|
| `pnpm typecheck` / `pnpm build` | PASS | 会话日志 |
| 全量 vitest（82 文件） | 2092 passed / 12 skipped；81 files passed / 1 skipped | `evidence/all-vitest-final.log` |
| 定向 vitest core 5 文件 | 69/69 PASS | `evidence/targeted-vitest-final.log` |
| 定向 vitest mcp 10 + decision server | 71 passed / 3 skipped（decision 10/10、daily-candidate 14/14） | 同上 |
| doctor 测试（真实构建 10/14 握手） | 10/10 PASS | 同上 |
| `pnpm smoke` | PASS（10/14 + CLI + decision 回环） | `evidence/smoke-final.log` |
| 仓库边界 / compileall / DDA 契约（合成夹具静态副本） | PASS | `evidence/fixed-checks-final.log` |
| 纯合成完整链 | 65/65 PASS | `evidence/full-chain.json` |
| 正向 RED→GREEN 探针 | baseline RED 2/5；candidate GREEN 5/5 | `evidence/red-green-probe-{baseline,candidate}.json` |
| 发布完整性/指纹/inactive | PASS（candidate 139、verify-fingerprints、release 内 core 新导出核对） | `evidence/freeze-release.json`、`RELEASE.sha256` |

## 6. 未做/未授权与仍缺条件

- 未读取真实 002 包/源库/历史库/会员明细/凭据/原始日志；未访问 18799；未启动 WorkBuddy 真实对话或远程模型；未改正式配置/Skill/launchd/current/正式服务/正式库/密钥/三仓原件；未安装依赖、改第三方 SDK、跨机、外发、提交、推送、切换。
- 原全量 B 已取消：未重开 B、未修旧对账执行器、未签新窗、未重跑性能/业务全量。
- 正式启用仍需 DAPM/用户另行批准：002 正式只读/全写资格、发布锁、真实数据授权、正式审批身份与预览/18799 配置、真实 WorkBuddy 验证与切换；本候选仅证明未激活合成能力。
- 历史真实排除依据、真实经营结果、真实会员触达/效果与真实完整流程仍缺证；合成测试注入口令/测试替身不得进入日常入口。
- 非作者全量独立复核最终 PASS（v4）：确认 M9/M10 已被永久 65 项链捕获、前三轮发现全部闭环、无新增阻断/应修/建议；本候选仅证明未激活纯合成工程验收，不等于正式启用或真实产品验收。

## 7. 证据与停止点

- 私有证据根：`<HOME>/.ao/g03-wb-01-002-full-recovery/evidence/`（red-core-002-write-guard.log、red-green-probe-baseline.json、red-green-probe-candidate.json、full-chain.json、freeze-release.json、all-vitest-final.log、targeted-vitest-final.log、smoke-final.log、fixed-checks-final.log、fixture-summary.json 等）。
- 第一轮：`independent-review-full-recovery-v1.md`；第二轮：`independent-review-full-recovery-v2.md`；第三轮：`independent-review-full-recovery-v3.md`；第四轮最终 PASS：`independent-review-full-recovery-v4.md`（均位于 `<HOME>/.ao/g03-wb-01-002-full-recovery/review/`）；增量回执已冻结（SHA-256 `098a639853ca3ad324e48464e21c84ced870e0ac2cb7c0ead9f7c9692ad49aa3`），证据索引已生成于 `evidence/final-evidence-index-full-recovery-01.json` 交用户转 DAPM。
