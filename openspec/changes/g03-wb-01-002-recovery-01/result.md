# G03-WB-01 / 恢复完整老客召回 002 · 最小修复结果

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：工程行为检查 PASS / TDD 过程证据 NOT_PROVED（原始 RED 未保留，见 §6）/ 非作者定向复核：第 1 轮 Blocker 1 与 Minor 3/4 已闭环、第 2 轮 Major 2 流程证据披露、第 3 轮轻量档 PASS（Major 2 披露闭环；TDD 过程仍 NOT_PROVED 交 DAPM 裁定） / Git 交付 NOT_RUN / 产品切换 NOT_RUN / 真实 B NOT_RUN
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-recovery-01`（`codex/g03-wb-01-002-recovery-01`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`，基于 PERF-01 已核收未提交成果复制）
- 新未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-recovery-01-v1`
  - candidate 119 项：`653754128a0a13312ebb6b4ae3c1ff22f45b9f8c50c89b1ea6f1bf5af2f48ddb`
  - release-manifest：`05bec008ca1a03f5da983c22350a7d9e96583bea62e6a387b791630f42f677c0`
  - RELEASE.sha256 文件摘要：`c8fd1f994f4f3db975d452c6fca3ee41978c2546b219d8a2db9088c10bd6ed5d`（17,796 项）
  - inactive；未创建/改指 `~/.ao/releases/current`；未签发有效许可；未占用 B。
- 保留：PERF-01 发布 `<HOME>/.ao/releases/g03-wb-01-002-perf-01-v1`、v7 发布、原 B 收尾证据与 perf 回执/索引均未修改；原 acceptance/perf 工作树未改。
- 合成夹具/验证输入：复用 PERF-01 的 `fixtures/default`（manifest `edfcb10396cc101ad8fcb2d08c86d08e255eb2b14f912760fb0b88a12cef8908`）与合成契约副本；未读真实包/原库/历史库/真实名单/原始日志/凭据。
- 回退：`openspec/changes/g03-wb-01-002-recovery-01/config/rollback.md`（仅准备，未执行切换）；配置模板 `config/mcp.recovery.template.json`（未应用）。

## 1. 日常入口受阻点（先查后修）

- 通用入口被改为 `includeRecall:false`（`ao-runtime-mcp`、`upstream-readonly-mcp`），WorkBuddy 原 10/14 召回工具不再注册；专用日常入口 `recall-upstream/runtime` 只注册 3+3 只读，且日常候选静态资格 `effective_tools=[]` 全部拒绝，写/异常/复盘工具隐藏拒绝；因此原完整流程（圈选、签发、终审、导出、复盘）在当前日常入口均无法走通。
- 最小修复：恢复通用入口 `includeRecall:true`（原 10/14 工具链），同步 `smoke.mjs`、`host-sync-doctor.mjs/.test.mjs`、使用说明；取消“先单独上线只读版”的安排。专用 002 只读入口仅保留作核验，不删除其安全测试。
- 未改写入业务代码/三仓资格：`ao_recall_issue_batch`、`ao_recall_review_batch`、`ao-core` 导出/复盘、终审服务完整模式代码保持既有实现；002 快照下这些路径仍被当前只读资格 `monthlyAllowsTool`/`loadMonthlyProfile` 关闭（见 §3 缺口）。

## 2. 已做的最小代码修复

1. **日常报告编号误报**（`packages/ao-mcp/src/runtime/recall-tools.ts`）：
   - `createReportId` 从避开 `1[3-9]\d{9}` 扩展为避开 DOA 任意 11 位数字模式 `(?<!\d)\d{11}(?!\d)`；仍为 `RPT-[0-9a-f]{16}`、默认 `randomBytes(8)` 每次新生成、同参不同链接。
   - 验收专用 `reportManifestForDoaValidation` 作用域未复制到通用入口；DOA 与隐私规则未放宽。
   - 单测：`recall-tools.test.ts` 固定合成误报序列（含 `01234567890aaaaa`、`13000000000aaaaa`）重抽后通过真实 DOA `validateDeliveryManifestWithDoa`；业务字段 `headline_summary` 含手机号仍拒绝；新增 `recall-report-phone.test.ts` 走 `ao_recall_diagnosis_report` handler（mock `randomBytes` 强制误报序列）报告成功且两次同参生成不同编号/链接。
2. **入口恢复**：`packages/ao-mcp/src/bin/{ao-runtime-mcp,upstream-readonly-mcp}.ts` 恢复 `includeRecall:true`；`packages/ao-mcp/scripts/smoke.mjs` 恢复 10/14 断言；`scripts/headless/host-sync-doctor.mjs` 恢复 10/14 期望与 required 名单并同步测试；`docs/guides/ao-headless-member-recall-manual.md` 恢复 10/14 图示/体检/说明（002 只读专用入口仅核验保留）。
3. **执行器 v2（独立副本，仅合成验证）**：
   - `openspec/changes/g03-wb-01-002-recovery-01/executor/run-b-v2.mjs`：直接调用共享 `executor-core.mjs` 的 `collectStoresByPagination` 与 `computeIndependentTimeoutMs`；移除 200 页固定上限；分页按 total/offset/next_offset/truncated/重复/停滞/越界/页数上限（按 total 推导）校验；独立复算超时 = 许可剩余时间 − 30s 预留，超时/异常即停并由原 finally 流程撤回；路径通过环境变量配置，未执行真实窗口。
   - `executor-core.mjs` 与 `test-executor-v2.mjs`：纯合成 9/9 PASS（`executor-v2-synthetic.json`）：205 页/2050 条跨 200 页正常结束；停滞、重复、越界拒绝；超时预算 90s−30s=60s；剩余≤预留拒绝；合成子进程超时停止并留痕（`TIMEOUT`）；断言正式 `run-b-v2.mjs` 导入并调用共享 helper、无固定 200/600000 上限。
   - 版本摘要以 `evidence/executor-v2-hashes.txt` 为准（返修后已更新副本/diff）。
   - 原 B 运行/占用/撤回/失败材料封存未动；未重开 B、未接触真实包。

## 3. 四类能力现状（原 #58 / 原召回 Skill 为参照）

| 能力 | 现状分类 | 证据/说明 |
|---|---|---|
| 查店、规则、客群来源、沉睡池、诊断与异常查看 | **原能力仍在；002 异常 list 因只读权限关闭** | 通用入口恢复 10/14；六项只读兼容与 A/PERF 验证保留；`ao_recall_anomaly_review` 原代码/CLI 仍在，但 002 快照 `monthlyAllowsTool` 仅允许六项只读，异常 list 不在六项核验范围，未扩大六项；历史排除/空库口径未改（引用 A/PERF 已核收证据）。 |
| 圈选和派单（预览、签发、同批身份） | **原能力仍在（通用入口恢复）；002 因只读权限关闭** | `ao_recall_issue_batch` preview/issue/export 代码未改；`recall-tools.test.ts` 全链路合成用例 PASS；通用入口 14 工具恢复；002 快照下 `bindSnapshot`/`monthlyAllowsTool` 拒绝 issue/preview/issue（只读候选无业务写入），未自行扩权。 |
| 本人终审与导出 | **原能力仍在（通用入口恢复）；002 导出因只读权限关闭** | `ao-recall-decision` 完整模式未变（仅保留 A 的可选只读预览/requestGuard）；`server.test.ts` 9/9 PASS；`recall-tools.test.ts` 覆盖签核前 Reject/审批后导出；不使用只读预览替代终审；002 导出需全流程资格授权。 |
| 次月复盘、历史查阅及补报 | **原能力仍在（代码与隔离测试）；002 复盘因只读权限关闭；真实历史流程缺证** | `ao_recall_review_batch`/`recall-history-read` 未改；`recall-history-read.test.ts` 6/6 PASS；`recall-tools.test.ts` 覆盖复盘锁定/交付包；不改旧库、不补造锁、不以新结果覆盖历史；真实历史副本与真实 B 未授权未验。 |

**002 全流程写入所需权限/最小改动（交 DAPM 集中处理，不自行实施）**：当前 `loadMonthlyProfile`/`monthlyAllowsTool` 只支持 `daily_read_only_candidate`（静态 `effective_tools=[]` 或 synthetic_test 六项只读）与 `temporary_acceptance_only`（六项只读），且 `bindSnapshot`/`review_batch` 对 002 快照执行只读门禁；若要在 002 快照上恢复圈选签发/异常 list/复盘/导出，需要 DAPM/用户另行批准新的全流程 002 资格、发布锁、写入权限与数据授权，并最小化扩展 `loadMonthlyProfile`/`monthlyAllowsTool` 及相应门禁测试；本轮未修改这些资格或写入代码。

## 4. 性能口径

- **对账专用**：PERF-01 独立复算批量选店、验收专用查店/报告缓存仅为 B 对账与验收进程；性能数字引用已核收 PERF-01，不再重跑、不推算日常使用速度。
- **日常入口实际受益**：本轮未发现需改的日常性能问题证据；恢复入口后通用流程沿用既有实现；报告编号重抽只修复偶发 PII 误栏，不宣称性能提升；未做新的日常压测/基准。

## 5. 检查与测试（仅增量/受影响）

- `pnpm typecheck`、`pnpm build`：PASS（recovery worktree）。
- `pnpm smoke`：PASS，通用上游 10 工具/运行端 14 工具握手（`evidence/smoke-recovery.log`）。
- 定向 vitest：mcp 9 文件 50 passed / 3 skipped（含 `recall-tools` 10/10、`recall-report-phone` 1/1、`recall-daily-candidate` 13/13、`recall-history-read` 6/6、`recall-anomaly-isolated` 4/1 skipped、`recall-doa-gate` 9/2 skipped、`recall-acceptance` 2/2、`dda-store-search` 5/5、缓存 3/3）；decision `server.test.ts` 9/9；doctor `host-sync-doctor.test.mjs` 10/10（含真实构建 10/14 握手）——`evidence/targeted-vitest-recovery.log`。
- 固定 Python：boundary PASS、compileall PASS、DDA 契约 PASS（contract-file-only，20 rejection cases）——`evidence/fixed-checks-recovery.log`。
- 执行器合成：9/9 PASS——`evidence/executor-v2-synthetic.json`。
- 发布：`RELEASE.sha256` 校验、candidate 校验、`verify-fingerprints.mjs`、inactive 标志 PASS（`evidence/freeze-recovery-release.json`）。
- 未跑（按续单“不重跑已过验收/不追加压测”）：PERF-01 基准/verifier 重跑、全量 2076 单测、recovery-rehearsal、扩展夹具、真实 B/WorkBuddy 真实对话/18799。

## 6. 流程证据披露（TDD / 原始 RED）

- 本轮新增修复（日常报告编号重抽、通用 10/14 入口恢复、执行器 v2）的原始失败测试输出**未在实现前单独保存**；`evidence/posthoc-mutation-executor.log` 为返修后的 post-hoc 变异，不是原始 RED，不得冒充作者 TDD 过程证据。
- 非作者首轮/二轮复核的独立变异已证明回归测试能捕获旧实现/破坏（报告旧正则、正式 runner 固定 200/600000、共享重复守卫等），但**TDD 过程真实性记为 NOT_PROVED**；上述“工程行为检查 PASS”仅指本轮实际运行的工程命令与测试结果，不暗示 TDD 过程已证明。
- 该流程缺口不可由 post-hoc 日志回填；如 DAPM 接受该历史流程风险，须单独记录风险接受与边界，不得改写为独立复核 PASS。
- 非作者定向复核报告：`<HOME>/.ao/g03-wb-01-002-recovery-01/review/independent-review-recovery-01.md`（首轮 FAIL：Blocker 1 已修、Major 2 未闭环、Minor 3/4 已修）与 `.../independent-review-recovery-01-round2.md`（第 2 轮确认 Blocker 1/Minor 3/4 闭环，Major 2 因原始 RED 缺失与 result 未披露仍未闭环）。

## 7. 未决/交 DAPM

1. 002 快照全写流程权限/资格缺口（见 §3）；需 DAPM 授权与最小改动范围确认。
2. 非作者定向复核待派发（新增差异：报告编号重抽、入口恢复、执行器 v2）。
3. 正式配置/WorkBuddy/18799/三仓原件/正式库/密钥未改；产品切换/真实 B/Git 提交推送均未授权未执行。
