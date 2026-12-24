# G03-WB-01 / 002 日常完整入口（未激活）与复盘回滚修复结果

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：回滚修复 PASS（v6 修前 0/1，v5 修后 1/1）/ 正式日常资格接线 PASS（v6 修前行为 RED 与缺模块 RED，v5 合成探针 45/45）/ 工程检查 PASS / v2 B1/Y1/Y2/Y3、v3 B1-R/Y1-R 与 v4 Y4-R/Y5-R 均已闭环，v5 最终非作者差量复核 **PASS（阻断 0、应修 0）** / Git 交付 NOT_RUN / 产品切换 NOT_RUN / 真实 B NOT_RUN / 真实数据 NOT_RUN / 产品真实验收 NOT_PROVED。
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`（分支 `codex/g03-wb-01-002-full-recovery`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`）。
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-daily-full-entry-v5`
  - candidate 172 项：`52f56182fc223d8fcfcc5d3c52f7c5dd0da6e109bf2e927e4cc3033ca3bf22d3`
  - release-manifest：`6e19d8f047f82f14b546c112647dedef0ea92d2791190dfce632094361507d95`
  - RELEASE.sha256 文件摘要：`3398ca854b78a8099c5d13b8f5b41b23bda70e6bafd9316a8265db3cf6b4492d`（17,842 项）
  - 构建指纹：ao-mcp dist 204 文件 `3dd03f5a4f02b713a050f15ea8910385a624f5185a0212981b20cc0ec32f6fa9`；ao-recall-decision dist 32 文件 `afccf0969f43c6aab7c41ec324f2d49ea7884878a35d495882ae68a7ebdb1da6`；两端 bundled `@ao/core` dist 324 文件 `24dbe8ccb392ad315ffa9e331e97afeaa1e8d3cfab74ac73de3b9bf9de4a8ed9`
  - inactive；未创建/改指 `current`；未签发有效许可；未改正式配置/Skill/launchd/18799/正式库/密钥。
- 历史对象保留：`g03-wb-01-002-daily-full-entry-v4`（candidate 171 `03333e98…`、manifest `b22cbf61…`、RELEASE `6f1be1a0…`）、`v3`（170 `9d0e69aa…`）、`v2`（167 `ef1125e0…`）、`v1`（中间跨 bundle 版本保留）、`g03-wb-01-002-review-lock-fix-v6`（candidate `d138960d…`、manifest `cad2188e…`、RELEASE `937e30ac…`、旧索引 `77d076f5…`）、review-lock-fix-v1–v5、directed-fix-v4、原索引 `ee842156…`、夹具只读 `<HOME>/.ao/g03-wb-01-002-full-recovery/fixture`（manifest `e9a22a2b…`）。
- 变更：`openspec/changes/g03-wb-01-002-daily-full-entry/`（`spec.md`、`config/` 未生效模板与版本锁草案、`config/source-gaps.md`、`tests/` 两个探针、冻结脚本）；证据 `<HOME>/.ao/g03-wb-01-002-daily-full-entry/evidence/`；复核 `<HOME>/.ao/g03-wb-01-002-daily-full-entry/review/`。

## 1. 三仓核收

- 静态交接目录 `<HOME>/.codex/visualizations/2026/12/19/01a28ea9-41b9-7b62-8e4b-6b53d02681f5/G03-WB-01-002日常完整入口未激活交接`：`交接清单.sha256` 10/10 OK；`python3 -B 核收.py` **PASS**（26 static references, dual DDA, 4 DKA anchors, DOA binding and projection, zero authority, 10 rejection checks, v6 list digests only, no runtime approval）。
- DDA 核证：SNAP-202611-002 发布 1.2.2/009、消费 1.3.1/011、member-monthly-snapshot-v2；真实圈选许可未找到可供给来源、已生效排除来源未证实。
- DKA 核证：member-recall-2026.12.14，四锚点固定；统计/圈选分开、有效排除、异常仅 list、对照保护、本人终审、同版复盘口径。
- DOA 核证：基础 0.2.0-draft、月度 0.3.0-draft，原锁 `verification_only` 仅参考；`inactive-scope.json` 明确 `activated=false`、`daily_use=false`、`effective_tools=[]`、零权限。

## 2. 修回滚（独立验证）

1. `packages/ao-mcp/src/runtime/recall-delivery.ts`：新增内部 `exportReviewDeliveryPackForInitialCommitDetailed` 只返回本次实际提交的 `created_paths`；复用既有三件或 `validateOnly` 时返回空数组。公开 `exportRecallDeliveryPack` 与内部旧的 `exportReviewDeliveryPackForInitialCommit` 保持原签名/源码形态，X9e 公开无锁拒写保持。
2. `packages/ao-mcp/src/runtime/recall-tools.ts`：首次复盘 `beforeReviewCommit` 改用内部 detailed 通道，落库失败只清理 `created_paths`，不再删除复用的既有文件。
3. 修前证据：`evidence/red-rollback-v6.json`（v6 发布 0/1 FAIL：`originals_preserved=false`、三件被删）；修后证据：`evidence/green-rollback-release.json`、`green-rollback-worktree.json` **1/1 PASS**（新建失败清理、复用失败三件 inode/摘要/mtime 保持且库不变、解除故障重试一锁/一套三件）。

## 3. 正式日常资格与动作接线（未激活）

1. 新增 `packages/ao-core/src/recall/daily-qualification.ts`：`DailyRecallBinding` / `DailySelectionBasis` 及 `loadDailyQualification`。隔离信任根内 Ed25519 签名、可信签发根有效期、版本锁/候选/发布清单/实际加载构建/配置摘要/运行库路径摘要、DDA/DOA/DKA/002 快照原件与表摘要、四锚点、有效期、独立签名撤回记录（active）、获准门店/动作/工具、触达资格来源与有效排除来源及其裁定摘要全部一致校验；任一不符、缺失、过期、撤回、错版/错库、模板或旧合成绑定均 Fail-Closed。不默认全员可达、不默认零排除。
2. 新增 `packages/ao-mcp/src/upstream/recall-daily-formal.ts`：正式资格映射为既有 `MonthlyProfile` 的 `dailyGrant`/`dailySelection`，普通入口默认固定稳定根 `<HOME>/.ao/qualifications/g03-wb-01/daily-002`（当前不存在，缺正式授权仍拒绝）；无环境开关/请求字段/模板放行。必要时旧静态候选仅保持拒绝语义。
3. 复用原上游、运行端、终审服务与内核：
   - `recall-delivery.ts` / `recall-tools.ts` / `recall-parquet-adapter.ts` / `recall-monthly.ts` / `upstream/recall-tools.ts` / `upstream/dda-store-search.ts` / `runtime/deps.ts` / bins：动作级判定（`read`、`diagnosis_report`、`anomaly_list`、`batch_preview`、`batch_issue`、`batch_export`、`decision_approve`、`decision_reject`、`review_run`、`review_get`、`review_delivery_pack`），工具/门店范围一致校验；预览只写 previewed token、不等于签发；MCP 仍未注册审批动作。
   - `packages/ao-core/src/recall/batch-and-export.ts`、`review.ts`、`traceability.ts`、`types.ts`：002 新批次 traceability 记录 `daily_binding`（与 `synthetic_test_binding` 互斥）；预览/签发/导出/复盘/人工决定均要求当前正式绑定与批次一致；实验组/对照组计算与历史锁逻辑未改。
   - `packages/ao-recall-decision/src/server.ts` / `cli-start.ts` / `types.ts`：终审服务对日常正式绑定校验动作/撤回/过期/批次一致；跨 bundled core 错误实例做安全错误码识别（500→409 修复）；CLI 默认正式资格加载器只读稳定根，无根拒绝。
   - 保留旧 syntheticTest/Acceptance/静态路径语义，不修改原算法、分组、对照保护、版本与历史锁。
4. 未生效模板与版本锁草案：`config/daily-full-qualification.template.json`、`daily-full-release-lock.draft.json`、`daily-full-trust-root.template.json`、`daily-full-revocation.template.json`、`daily-full-mcp.template.json`（均标明 `activated:false`/占位/非授权）；未生成可用许可、正式密钥或激活指针。
5. 来源缺口：`config/source-gaps.md` 分别列出圈选触达资格（无已登记真实来源）与有效排除历史（002 三表/公开契约无来源；AO 裁定候选库身份/覆盖未证）的可用来源、责任方与缺口；无来源保持关闭，不造来源/不新增业务口径。

## 4. 合成成功链与权限边界

- 成功链（`openspec/changes/g03-wb-01-002-daily-full-entry/tests/daily-full-probe.mjs`，纯虚构店 `SYN002-STORE-01`、2026-10 圈选、2026-11 观察，隔离信任根临时 Ed25519 与虚构来源，加载构建为最终 v5 发布 dist）：`evidence/green-daily-full-release.json` **45/45 PASS**、`green-daily-full-worktree.json` **45/45 PASS**。覆盖：正式资格加载（记录 grant_id/build_digest/qualification path）、两端同源只读/知识卡/门店、诊断报告文件、异常 list、预览 8/2 仅 previewed token、MCP approve 拒绝、签发 draft、批次 daily_binding 落 traceability、未批导出拒绝、错误摘要/伪造审批人拒绝、模拟本人批准、私有导出/交付、同版复盘 50/0 小样本锁定、只读查阅、重复复盘拒绝、补报复用不覆盖。
- 权限反例（同一探针）：
  - 缺终审 approve/reject 动作、撤回后终审拒绝且无写库；
  - 未批导出、缺批/导出动作、错摘要、审批人覆写拒绝且无副作用；
  - 缺少 `read` / `diagnosis_report` / `anomaly_list` 动作分别拒绝且零产物；
  - 过期、撤回、错构建/错 DDA 契约/错候选、错库路径、错门店、缺触达资格来源、缺有效排除来源、缺许可/撤回记录、模板/旧 syntheticTest 冒充正式资格均由 loader 或动作门禁拒绝且 DB/目录无不应副作用；
  - 普通入口在无稳定正式资格根（即使注入环境开关/提供虚构采集环境）仍拒绝，不能靠请求/环境/模板/测试附件自启。
- 修前证据：`evidence/red-daily-full-v6.json`（v6 发布缺正式日常资格模块 FAIL）、`evidence/red-daily-v6-behavior.json`（v6 普通入口在合法合成来源下行为拒绝预期的正式入口，无批次/文件副作用，`PRE_CHANGE_EXPECTED_SUCCESS_FAILED`；注：仅证明 v6 缺正式入口，不替代新路径正向 GREEN）；`evidence/red-rollback-v6.json`。
- 相邻回归：`evidence/full-chain-regression.json` **65/65 PASS**；`evidence/x9e-review-lock-probe.json` **8/8 PASS**；`evidence/targeted-vitest.log` 13 文件 99 passed / 3 skipped（含新增 `recall-daily-formal.test.ts` 3 项与 `recall-review-lock.test.ts` 回滚归属/失败清理 3 项）；`evidence/mcp-smoke.log` PASS；`evidence/typecheck.log` 6 个 tsconfig PASS；`evidence/boundary.log`、`compileall.log`、`dda-contract.log`、`handoff-static-check.log` PASS。

## 5. 未做/未激活与停止点

- 仅 MacBook 本机未激活隔离合成；未读取真实包、真实业务数据、历史库、源库、真实凭据、原始业务日志；未真实审批/真实名单交付/触达/外发；未 WorkBuddy 对话/云端处理；未访问正式配置、已装 Skill、launchd、18799、current、正式服务或三仓原件；未改第三方宿主/SDK；未联网安装、未清理共享缓存、未跨机、未提交、未推送、未切换；B 保持取消、不涉 003、不恢复导出前逐人复查。
- 最终候选/发布以 v5 manifest/RELEASE 与证据索引为准；v5 最终非作者差量复核已 PASS（报告 `<HOME>/.ao/g03-wb-01-002-daily-full-entry/review/independent-review-daily-full-entry-v5.md`，SHA-256 `b200915ebb73d38844c734a7a9634a249235cdb4ebf39355ad02ba96ef8b95cb`；JSON `25a495fc946532a5d3ed12ef27bd2cabfc7cf36f7f1cf3d47c4264a5948ad890`）；正式启用仍需 DAPM/用户另行批准。

## 6. v2 复核问题闭环（v3）

- **B1（阻断）全 dist 构建摘要**：`computeRecallBuildDigestFromPackageRoots` 现覆盖 ao-mcp 与 ao-recall-decision 各自 `package.json` + 完整 `dist` 文件树（含门禁/处理器文件）；MCP loader、终审 CLI 与探针共用同一算法；新增 vitest 单测验证修改 `dist/runtime/recall-tools.js` 或 decision `dist/server.js` 会改变摘要。v3 发布已重冻并复验。
- **Y1 回归网**：新增 `packages/ao-mcp/src/upstream/recall-daily-formal.test.ts`（有效隔离信任根加载、动作/工具矩阵、过期/撤回/错构建/错契约/缺触达来源/缺排除来源/模板拒绝、构建摘要覆盖全 dist 与 decision）；扩展 `recall-review-lock.test.ts` 验证首次交付归属（新建返回 3 条本次创建路径、复用返回空路径且保留原三件）。受影响 vitest 13 文件 98 passed / 3 skipped。
- **Y2 摘要订正**：result.md 已更新为 v3 实际 manifest/RELEASE/两端 dist/core 指纹；v2 旧值仅作历史，不覆盖旧发布。
- **Y3 修前行为 RED**：新增 `tests/red-daily-v6-behavior.mjs` 在 v6 发布上以真实原处理器调用普通入口，证明合法合成来源下预览仍被拒绝且无批次/文件副作用（`PRE_CHANGE_EXPECTED_SUCCESS_FAILED`）；保留缺模块 RED；并如实记录旧实现已存在，无法补造时间上的首次 RED。
- **S1 稳定根**：默认信任根改用系统账户目录（`userInfo().homedir`），不再随 `HOME` 环境变量漂移；正式公钥钉扎与撤回防回放仍需激活前 DAPM/用户另行授权裁决，不在本单伪造。
- **S3 旧探针**：旧探针复跑未改历史文件，但两次目录修改时间变化已知；v3 证据另存新目录。
- 未激活、未读真实数据/包/库/凭据、未生成可用许可/正式密钥/激活指针、未提交/推送/切换、B 取消、不涉 003；正式启用仍需 DAPM/用户另行批准。

## 7. v3 复核问题闭环（v4）

- **B1-R（阻断）bundled core dist 与运行目录**：`packageBuildDigest` 现同时覆盖两包 `node_modules/@ao/core` 的 `package.json` + 完整 core dist；`loadDailyQualification` 校验 `runtimeRoot` 必须等于版本锁 `release_root`；MCP loader、终审 CLI 与探针使用同一构建摘要；新增单测验证修改 mcp/decision dist、bundled core dist 会改变摘要、错误运行目录拒绝。
- **Y1-R（应修）回归网**：补充触达资格/有效排除来源摘要被改写（非仅缺失）拒绝断言；新增 `recall-review-lock.test.ts` 通过真实 runtime 工具 + SQLite 触发器验证首次复盘落库失败只清理本次新建交付文件且不落锁。
- **Y3 行为 RED**：`red-daily-v6-behavior.mjs` 仅作 v6 修前行为记录；明确其不能替代新路径正向 GREEN，当前 v4 release/worktree 探针 45/45 为正向验收。
- 未改变原算法/分组/对照/历史锁；未生成可用许可/正式密钥/激活指针；v4 旧对象保留，未激活、未读真实数据、未提交/推送/切换。

## 8. v4 复核问题闭环（v5，仅测试增量）

- **Y4-R（应修）**：构建摘要单测补齐 decision 侧 bundled core dist 变异断言（修改 `decisionRoot/node_modules/@ao/core/dist/index.js` 必须改变摘要）；实现字节与 v4 相同，v5 重冻绑定测试增量。
- **Y5-R（应修）**：`recall-review-lock.test.ts` 的 runtime 工具 + SQLite 触发器用例扩展为两步：首次新建失败清理新文件；回放完全相同三件模拟复用后再次保存失败，断言原三件文件名/摘要/inode/mtime 全保持且库无新增锁（回滚探针覆盖库状态不变），可杀死“无条件删除三路径”变异。
- v5 最终复核 PASS（阻断 0、应修 0；报告 `independent-review-daily-full-entry-v5.md` SHA-256 `b200915ebb73d38844c734a7a9634a249235cdb4ebf39355ad02ba96ef8b95cb`，JSON `25a495fc946532a5d3ed12ef27bd2cabfc7cf36f7f1cf3d47c4264a5948ad890`）；Y4-R/Y5-R 变异均被 v5 vitest 杀死，旧对象/索引/夹具未改。

## 9. v2 执行单增量（v6：B 运营名单流程 + A 系统授权 + C 历史排除 + S5 模板）

- 依据：用户转交《AO-PMA 正式执行 Prompt v2｜G03-WB-01 · 002 老客召回》（替代《002来源校验与终审模板修订单》）。
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-daily-full-entry-v6`（`inactive`，未创建/改指 `current`，无正式密钥/可用许可，未切换产品）。
  - candidate-v6（176 项）：`e6d19d5ca61e996da7e2a2378b0ff5769b92d62d735b35a0d12468e453c1d3cb`
  - release-manifest：`b8f80c8b67bf7a42a6b1153aaf464ad6feb03584c7a79277fb80bfedd1f27b1a`
  - RELEASE.sha256（17,843 项）：`14c3f3fe686d37fe188a861c73ade304938187e45e4a1e2972cf1d732ece73e1`
  - 构建指纹：ao-mcp dist 204 文件 `662a7f93dcc50d9c4ef1df4c7559eb31b929dd182788046332a2e1c8d5ee5b6e`；ao-recall-decision dist 32 文件 `8d50b3135cf5ae2c4b46365bffad9cbc94abd3178dde9bfbf0b8ac980cf8d987`；两端 bundled `@ao/core` dist 324 文件 `940c63706579ad2961aa40e74cf98d5a9f83dd0e2725474aabefb359ef8c4bb5`；依赖指纹不变（96 / 1）。
- 核心改动：
  - **B · 运营名单流程**：移除 `contact-eligibility.json`、`DailySelectionBasis` 与 `contact_eligibility_source_sha256` 必要输入；`DailyRecallBinding` 新增 `list_purpose: 'operational_candidate_list'` 并拒绝旧 `contact_eligibility_source_sha256` 载荷；002 日常路径不以 `reachable === true` 过滤且显式剥离 `reachable`（不虚标 `reachable=true`），旧批次与 `syntheticTest` 不变；交付 Markdown/HTML 与终审页区分「业务入选候选 / 实验组运营名单」与「可触达」，注明未核验会员触达许可、导出人数不等同于实际触达人数。
  - **A · 系统授权**：`PINNED_DAILY_TRUSTED_ISSUERS` 代码级固定公钥表默认为空数组，运行时不信任待验证目录 `trusted-issuer.json`；`revocation.json` 须由同一固定公钥 Ed25519 验签并包含 `revocation_seq` 与 `expires_exclusive`；撤回状态经原子持久化墓碑防回退账本保护，撤回后旧 `active` 状态在同进程及重启新子进程中均拒绝。
  - **C · 历史排除**：`store.ts`（`appendAnomalyRuling` / `getEffectiveAnomalyStatusMap`）与 `daily-qualification.ts` 严格校验 `status` 为字符串枚举 `excluded` / `kept` / `revoked`，拒绝 `["excluded"]` 等错型；按生效顺序取最新有效裁定（`excluded → revoked` 不永久剔除）；`source-gaps.md` 补齐未来真实历史库只读核实最少汇总项（零 `member_key` 明文）。
  - **S5 · 配置模板**：`config/daily-full-mcp.template.json` 仅保留 `ao-upstream-readonly` 与 `ao-runtime`；本人终审独立列于 `config/daily-full-decision-http.template.json`（`is_mcp_server: false`、`127.0.0.1`、显式非 18799 端口占位、同版同库）；`daily-full-trust-root.template.json` 内层状态改为占位值（收口 S20）；冻结脚本收口 S10 拒覆写已有 `RELEASE.sha256` 或历史目录。
- 验证（新证据目录 `<HOME>/.ao/g03-wb-01-002-daily-full-entry/evidence-v6/`）：
  - 修前 RED（针对冻结 v5）：`red-v5-baseline.json` 6 项事实全部 `reproduced: true`。
  - 修后 GREEN：工作树与 v6 发布探针 `daily-full-probe.mjs` 均 **16/16 PASS**（无触达许可文件，B2 业务入选 11 人 = 8 实验 + 3 对照；剔除 `SYN002-EXCL`、撤销恢复 `SYN002-Q10`、保留 `SYN002-Q09`、未裁定异常 `SYN002-ANOM` 留在 B0、无许可 `SYN002-NOPERM` 入选；`any_reachable_true=false`、`control_leak=false`；A/A1/A2/C/S5 反例全部拒绝且无不应副作用）。
  - 工程检查：7 个 tsconfig typecheck + 3 构建 `typecheck_rc=0`；定向 vitest **6 文件 / 45 passed / 0 failed**；`candidate-v6.sha256` 176/176 OK；`RELEASE.sha256` 17,843/17,843 OK；`verify-fingerprints.mjs` 两包全 OK；DDA 契约/仓库边界/compileall 全 PASS。
  - 非作者只读差量复核 v6：`review/independent-review-daily-full-entry-v6.md`（SHA-256 `ec6d39503131dfd37f9c38feea144b6dfa787ac785ae0c418a12b2ec78bb2971`，JSON `006bec76e6c88f0e083a10207df0bec1443640df04e53fd9e8bb6dd3f69fd5d2`）**PASS（阻断 0、应修 0、建议 5）**。
- 边界与保留：v5 四大基线摘要未变动；`~/.ao/releases/current`、`~/.ao/current`、`~/.ao/qualifications`、`~/.ao/state/g03-wb-01` 均不存在；真实核证、真实审批/导出/触达、WorkBuddy 实机对话、正式密钥签发、Git 交付、产品切换均为 `NOT_RUN`；旧 B 保持取消、不涉 003。

## 10. v6 最小修正续单（v7 中间冻结 + v8 最终未激活候选）

- 依据：用户转交《致 AO-PMA｜G03-WB-01 · 002 运营名单 v6 最小修正续单》与 DAPM `v6联合核收与三仓口径衔接.md`。
- 说明：`v7` 首次冻结后发现两处测试夹具漏初始化/快照，按 S10 原样保留未覆写（`candidate-v7.sha256` `01cb5135…`、`release-manifest.json` `d17cd386…`、`RELEASE.sha256` `4d5ff6e6…`）；补齐测试夹具后冻结最终未激活候选 `v8`（实现字节与 `v7` 完全相同）。
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-daily-full-entry-v8`（`inactive`，未创建/改指 `current`，无正式密钥/可用许可，未切换产品）。
  - candidate-v8（178 项）：`d448b22fcb7bd52e5178675bc88321893427fd9d2d0f517ae2cd9b222eb158b0`
  - release-manifest：`7d4c36f815b2b3d6af451dccb2743173c791d8235825e0d969394c5c1ef103b5`
  - RELEASE.sha256（17,843 项）：`c5643f210c10916eb743e520e4f68161283a3d3f5622d8ddc4d635e94209cb8a`
  - 构建指纹：ao-mcp dist（204）`f83335b18d7e5d6f97a5d960fbe9305cfe0e0268925ceb4489008853ac112eb0`；ao-recall-decision dist（32）`8d50b3135cf5ae2c4b46365bffad9cbc94abd3178dde9bfbf0b8ac980cf8d987`；双端 bundled `@ao/core` dist（324）`cc550ef794976defdf0aed96fd8662dc45c56ed40e8b2a2650596da08a9b723e`；依赖指纹不变（96 / 1）。
- 核心改动：
  - **ADV-2 撤回状态缺失拒绝**：`daily-qualification.ts` 收紧 `readRevocationState`（默认 `allowMissing=false`，账本缺失、符号链接、非 `0600` 或损坏一律拒绝）；`verifyAndRecordRevocation` 对 `active` 在账本缺失、本条 `grant_id` 缺失、`prev.revoked === true`、`qualification_sha256` 不符、过期、序号/时间回退时拒绝且不自建/不补登；对 `revoked` 账本缺失时不新建文件并直接拒绝。新增显式受控首次初始化入口 `initializeDailyRevocationState`（拒绝重复初始化/覆写已有记录、拒绝已撤回或过期初始化），严禁日常加载路径调用（本轮仅在隔离测试夹具中调用）。
  - **ADV-1 002 运营名单 HTML 报告措辞**：`recall-report-html.ts` 仅在 `isDailyOperationalList` 分支修改 `renderBatchPlanReportHtml` 与 `renderReviewOutcomeReportHtml`，以「实验组与对照组次月回流率差异」描述锁定分组已知事实；缺少实际触达记录时不再写成「有触达 vs 无触达」，不归因为触达效果，不据此建议停投。保留原分母、计算、锁定与旧 `1.1.0` 批次文案。
- 验证（`<HOME>/.ao/g03-wb-01-002-daily-full-entry/evidence-v7/`）：
  - 修前 RED（冻结 v6）：`red-v6-baseline.json` 3 项事实全复现（账本丢失自动重建放行、本条记录缺失自动补登放行、HTML 报告残留触达归因与停投文案）。
  - 修后 GREEN：工作树与 `v8` 发布探针均 **19/19 PASS**；定向 vitest **3 文件 / 19 passed / 0 failed**（含 `recall-daily-formal.test.ts` 7/7）；7 tsconfig typecheck + 3 build `typecheck_rc=0`；`candidate-v8.sha256` 178/178 OK、`RELEASE.sha256` 17,843/17,843 OK、`verify-fingerprints.mjs` 两包全 OK；DDA 契约/仓库边界/compileall 全 PASS。
  - 非作者只读差量复核（`v6 → v8`）：`review/independent-review-daily-full-entry-v8.md`（SHA-256 `e6a8d373a5a813c653815d8f5bcb27c56f90e969b5bd1b4445e0a754034e2e8f`，JSON `495af409607d822135a46d03036301dd9b93a93e83bd3e8e863dc7c6654edfca`）**PASS（阻断 0、应修 0、建议 5）**。
- 保全与边界：`v6` 四大基线摘要（`e6d19d5c…`、`b8f80c8b…`、`14c3f3fe…`、`18954497…`）原样未变动；4 个禁区路径均不存在；真实核证、正式密钥与启用、Git 交付、产品切换均为 `NOT_RUN`；旧 B 保持取消、不涉 003。
