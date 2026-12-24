# G03-WB-01 / 002 复盘锁定单项修复（X9e）结果

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：X9e 探针 PASS（修前旧 v4 4/7，修后 v6 工作树/发布 8/8）/ typecheck PASS / 相邻回归 PASS / 非作者差量复核 v1 PASS + Y1/Y2/Y3 闭环，v2 B1/Z1 闭环，v3 PASS + Z2 闭环，v4 PASS + Z3/Z4 闭环，v5 Z3/Z4 已闭环 + B2 修复，v6 最终差量复核 PASS（阻断 0、应修 0）/ Git 交付 NOT_RUN / 产品切换 NOT_RUN / 真实 B NOT_RUN（原全量 B 已取消）
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`（沿用未提交成果，不覆盖旧候选）
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v6`
  - candidate 154 项：`d138960dc9edc10a3635035173ed75ab52e6c924c97b37d8fdb00bf3f9b9f8a2`
  - release-manifest：`cad2188e0b584102f4c06b4563cbbc5b0f8f7f732187b57d1d1467af1fc9c2a0`
  - RELEASE.sha256 文件摘要：`937e30ac8382274d6eab42561a8d00da7ae0cf4de974987b34c66b98991437de`（17,816 项）
  - inactive；未创建/改指 current；未签发有效许可；发布构建 X9e 探针 8/8 PASS。
- 旧 v5 发布保留：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v5`（candidate 153 `c5f35601…`、manifest `13ed0be4…`、RELEASE `37194599…`；差量复核 v5 FAIL B2 记录保留）。
- 旧 v4 发布保留：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v4`（candidate 152 `d11b3a68…`、manifest `2abf6a40…`、RELEASE `ae1cb915…`；差量复核 v4 PASS + Z3/Z4 应修记录保留）。
- 旧 v3 发布保留：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v3`（candidate 151 `2d6d89eb…`、manifest `b33499dc…`、RELEASE `4103be86…`；差量复核 v3 PASS + Z2 应修记录保留）。
- 旧 v2 发布保留：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v2`（candidate 150 `0aec60db…`、manifest `3604a510…`、RELEASE `0806fe58…`；差量复核 v2 FAIL 记录保留）。
- 旧 v1 单项修复发布保留：`<HOME>/.ao/releases/g03-wb-01-002-review-lock-fix-v1`（candidate 148 `4964fa7f…`、manifest `e1fc1e5d…`、RELEASE `616e4f86…`）。
- 旧对象保留：`<HOME>/.ao/releases/g03-wb-01-002-directed-fix-v4`（candidate `9e98a679…`、manifest `eb699310…`、RELEASE `5df04353…`）、v1/v2/v3、full-recovery-v1、recovery-01、PERF-01 及原索引 `ee842156ab38ab92a81a965e0061475f4c9955955d401648419469c61164c644`；review-lock-fix-v1 也保留。
- 新证据：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v6/evidence/`；新复核目录：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v6/review/`；变更：`openspec/changes/g03-wb-01-002-review-lock-fix/`。v1–v5 证据与复核记录保留。
- 夹具：复用只读原合成夹具 `<HOME>/.ao/g03-wb-01-002-full-recovery/fixture`，manifest `e9a22a2b9d51000b591d4b3126b86204c5a6a83b499d51a988f33a8df5184bc7`。

## 1. 先失败后通过（RED → GREEN）

- 修前探针（旧 v4 发布，7 项探针）：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v2/evidence/red-release.json` **4/7 PASS**；失败含 `X9e.public_direct_unlocked_002_review_rejected_no_files`（公开直调未拒绝写出 3 文件）、`trust_fields_and_env`（自报信任字段/环境开关同样写出 6 文件）与 `public_export_surface`（旧版无内部函数），复现 X9e。
- 修后探针：最终 v6 工作树/发布 `green-worktree.json`、`green-release.json` 均 **8/8 PASS**；v3 增公开 wrapper 源码形态/单参数与 package exports 仅根导出断言；v4 增进程环境开关行为断言与共用写出源码无 `process.env` 断言（Z2）；v5/v6 增 `env` 直接键读取白名单精确匹配（含可选链 `env?.X`）断言（Z3）。v1 证据保留原 5 项结果。
- 探针检查项：
  1. `X9e.normal_first_review_delivery_and_lock_ok`：正常首次复盘交付 3 文件并落库锁定成功。
  2. `X9e.public_direct_unlocked_002_review_rejected_no_files`：公开直调无锁 002 复盘被 `RECALL_REVIEW_LOCKED` 拒绝，零文件/零临时文件，库状态不变，未靠自报 locked/环境开关。
  3. `X9e.locked_correct_repack_reused`：已锁正确补报复用、不重写原文件。
  4. `X9e.public_direct_locked_correct_review_pack_ok`：库中已有对应锁且内容一致时公开直调正常写出。
  5. `X9e.public_direct_locked_wrong_review_rejected_no_files`：已锁内容错误时拒绝且零文件、库不变。
- 探针不含任何请求自报锁定参数/环境开关；正常首次计算由内部提交前回调触发。v2 增补：`X9e.public_direct_unlocked_trust_fields_and_env_rejected_no_files`（请求信任字段/环境开关均不能绕过，零文件）与 `X9e.public_export_surface_no_internal_trust_export`（公开 index 不含内部函数，`exportRecallDeliveryPack.length===1`）。v3 增补：`X9e.public_export_wrapper_and_package_exports`（源码精确为单参数 wrapper `writeRecallDeliveryPack(input, false)`、无 `process.env`，package exports 仅根 `.`）；v4 增补：`trust_fields_and_env` 增加调用期间设置进程环境开关变体，并将 `recall-delivery.js` 共用写出源码无 `process.env` 纳入公开面断言；v5/v6 增补：`env` 直接键读取（含 `env?.X`）仅允许 `AO_RECALL_DECISION_BASE_URL_ENV/AO_RECALL_DELIVERY_DIR_ENV/RECALL_EXPORT_DIR_ENV` 三个常量键（白名单精确匹配），vitest 同步断言；v6 修复 noUncheckedIndexedAccess 类型兜底。
- 新增 vitest 回归 `packages/ao-mcp/src/runtime/recall-review-lock.test.ts`：002 无锁公开直调拒绝（含进程环境开关设置）、零文件、库不变，公开导出面无内部函数、wrapper 源码/单参数、无 `process.env`（含 `recall-delivery.ts` 源码）、`env` 直接键读取（含 `env?.X`）白名单精确匹配、package exports 仅根 `.`；`evidence/targeted-vitest.log`（v6）11/11 PASS（含 recall-tools 10）。

## 2. 实际最小改动

1. `packages/ao-mcp/src/runtime/recall-delivery.ts`：
   - 公开 `exportRecallDeliveryPack(input)` 保持原签名、无信任参数；内部拆出 `writeRecallDeliveryPack(input, allowUnlockedInitialReview)`。
   - 公开路径对 002 复盘且 `input.reviewData` 存在、当前库无对应复盘锁时，在任何写盘前抛 `RECALL_REVIEW_LOCKED`，零文件/临时文件、库不变。
   - 新增仅包内模块导出 `exportReviewDeliveryPackForInitialCommit(input)`，调用同一写出逻辑并允许 `beforeReviewCommit` 可信首次计算在落锁前生成交付；不从 `packages/ao-mcp/src/index.ts` 公开导出，不作为请求参数。
   - 有锁时仍要求 `reviewData` 与库锁定结果 canonical 一致；缺省/显式 DKA、归属、快照、失败清理逻辑未改。
2. `packages/ao-mcp/src/runtime/recall-tools.ts`：`ao_recall_review_batch` 的 `action=run` `beforeReviewCommit` 回调改用 `exportReviewDeliveryPackForInitialCommit`；`action=get` 补报和 issue 导出仍走公开 `exportRecallDeliveryPack`。
3. 新增变更文件：`spec.md`、`tests/review-lock-probe.mjs`、`packages/ao-mcp/src/runtime/recall-review-lock.test.ts`、v1–v6 冻结脚本；除上述生产代码外未改无关逻辑。
4. 相邻回滚语义未触及（仍沿用 v4 `beforeReviewCommit` 与写出清理逻辑）；`evidence/full-chain-regression.json` 复跑 65/65 通过，含首次交付失败不落锁、重试与已锁相关路径。

## 3. 工程检查

| 检查 | 结果 | 证据 |
|---|---|---|
| 修前 X9e 探针（旧 v4 发布） | 4/7 PASS（无锁直调/信任字段环境写出 3/6 文件；公开面断言不符） | `red-release.json`（v2 证据目录） |
| 修后 X9e 探针（v6 工作树/新发布） | 8/8 PASS | `green-worktree.json`、`green-release.json`（v6 证据目录） |
| `pnpm typecheck` | 全仓 6 个 tsconfig PASS | `typecheck.log`（v6 证据目录） |
| 既有完整 65 项链 | 65/65 PASS | `full-chain-regression.json`（v6 证据目录） |
| 受影响 vitest（`recall-review-lock.test.ts` + `recall-tools.test.ts`） | 11/11 PASS | `targeted-vitest.log`（v6 证据目录） |
| `pnpm smoke` | 10/14 工具、CLI、decision 回环 PASS | `smoke.log`（v2 证据目录，产品源码未再变） |
| 仓库边界 / compileall / DDA 合成契约 | PASS | `fixed-checks.log`（v2 证据目录，产品源码未再变） |
| 发布候选 154 / 17,816 项 / 指纹 / inactive | PASS | `freeze-release.json`、`candidate-check.log`、`release-check.log`、`fingerprints.log`（v6 证据目录） |

- 未重跑全量验收、性能专项或重开 B；未扩大技术专项。
- 新发布 v6 manifest 以 review-lock-fix-v5 候选为基线，沿用实际 build 后两端 dist 与 bundled `@ao/core` dist（同步替换）；记录完整两端 dist 与 core dist 指纹，测试 `build_digest` 不作正式发布锁。旧 directed-fix-v4 与 review-lock-fix-v1–v5 候选/发布/证据/索引未改。
- 差量独立复核 v1：`<HOME>/.ao/g03-wb-01-002-review-lock-fix/review/independent-review-review-lock-fix-v1.md`，SHA-256 `554a6e4efc1f0e9dfb592f47169dbfab1013ebfdbb8bd8ca749fa083a448df90`，PASS（无阻断；3 项应修 Y1 缺失 freeze-release、Y2 探针信任字段/导出面断言、Y3 002 vitest 回归）均已在 v2 闭环。
- 差量独立复核 v2：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v2/review/independent-review-review-lock-fix-v2.md`，SHA-256 `4ef00e5ffa906c2fad8d81e1cb6a73007b30ab80a9f8c998d74e7f78c4cd8a51`，FAIL：B1 冻结后追加 spec 致候选校验 149/150；Z1 公开 wrapper 默认第二参数/`process.env`/深导入未永久断言。均已在 v3 冻结前闭环。
- 差量独立复核 v3：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v3/review/independent-review-review-lock-fix-v3.md`，SHA-256 `db7264f92fc59e16f28defc64040cec7ebb47e3e7c87eaacfb398a08cca604ce`，PASS（无阻断；应修 Z2 共用写出函数 `process.env` 开关无永久断言，已在 v4 冻结前以行为+源码断言闭环）。
- 差量独立复核 v4：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v4/review/independent-review-review-lock-fix-v4.md`，SHA-256 `66e5cc54d389ff613edf8853d75f568af4da72f89ace0ccf6c45a346df4a1d04`，PASS（无阻断；应修 Z3 共用写出 `env` 键白名单、Z4 发布 README 复验路径误指 v3，均已在 v5 冻结前闭环）。
- 差量独立复核 v5：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v5/review/independent-review-review-lock-fix-v5.md`，SHA-256 `443a62dba56609cee5cacb1f4e2da57904c30308797d12279fc64e1c3cbaea97`，FAIL：阻断 B2（vitest 测试文件 `match[1] ?? match[2]` 在 noUncheckedIndexedAccess 下 TS2532）；Z3/Z4 已闭环。B2 已在 v6 冻结前修复并补 `pnpm typecheck` 全绿证据。
- 差量独立复核 v6（最终）：`<HOME>/.ao/g03-wb-01-002-review-lock-fix-v6/review/independent-review-review-lock-fix-v6.md`，SHA-256 `c2e807d1d6e4104596cd434ec168a0def316be8194ff50bb5067e4c990ac468c`，PASS（阻断 0、应修 0；B2/Z3/Z4 闭环保持；v6→产品源码零变化）。

## 4. 未做/未授权与停止点

- 未读取真实数据、真实包、源库、历史库、会员明细、凭据、原始业务日志；未真实审批/导出/触达；未访问正式配置、Skill、launchd、18799、current、正式服务或三仓原件；未 WorkBuddy 对话/云端处理。
- 未重开 B、未混入 003、主会话未安装依赖（复核者隔离副本操作偏差 D1 见下）、未改宿主或 SDK、未跨机/外发/提交/推送/切换。用户取消的签发后/导出前逐人复查任务不恢复；其他通过结论（权限顺序、DKA、缓存、补报文件保全等）全部保留。
- 正式启用仍需 DAPM/用户另行批准；本结果仅证明本机未激活纯合成 X9e 修复。残余：`env?.["X"]` 与辅助函数传递 `env` 的极端变异未纳入永久回归网（J28/J37 已单列，不改变实际代码与 X9e 行为）。
- 复核者偏差 D1 已处置：v6 复核者在隔离副本运行 pnpm 时触发自动安装，改写了工作树被忽略的 `node_modules/.bin` 9 个垫片（候选/发布/非忽略文件/旧对象未受影响）；已按同级标准垫片恢复并校验目标、版本、typecheck/vitest、候选 154/154 与 git status 摘要一致。共享 pnpm store 中 21 个缓存包未 prune（避免影响其他项目）；`shim-restore*`、`typecheck-exit.log` 留于 v6 证据目录。
- v6 最终差量复核已通过；随后冻结增量回执并生成证据索引，交用户转 DAPM 后停止。
