# G03-WB-01 / 002 完整召回合成定向返修结果（v4）

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：定向探针 PASS（35/35）/ 扩展探针 PASS（29 检查通过，7 观察项）/ 全量回归 PASS / **v4 非作者全量独立复核 PASS（无阻断；1 项应修仅为探针 code_identity 判别力不足，已记录，不影响候选行为）** / Git 交付 NOT_RUN / 产品切换 NOT_RUN / 真实 B NOT_RUN（原全量 B 已取消）
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`（沿用未提交成果，不覆盖旧候选）
- 新未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-directed-fix-v4`
  - candidate 145 项：`9e98a6793154e55d162269a1e38ae03640d90af8f0e8b922e3ae09cecc277b16`
  - release-manifest：`eb6993107e9a540c689abdbaf851caaf7c760acb2b60323e820004663fa20aed`
  - RELEASE.sha256 文件摘要：`5df043537d811925de11ecf01102c18c91586100a419b05c7611409ddbc712ce`（17,816 项）
  - inactive；未创建/改指 current；未签发有效许可；发布构建定向探针 35/35、扩展探针 29/29 通过。
- 旧对象保留未动：directed-fix-v1/v2/v3、full-recovery-v1、recovery-01、PERF-01 及原索引 `412127492ade17917b037167b70430b3c5627262cb8cd65a038ecfbc47cf302d`。
- 新证据：`<HOME>/.ao/g03-wb-01-002-directed-fix-v4/evidence/`；新复核目录：`<HOME>/.ao/g03-wb-01-002-directed-fix-v4/review/`；变更：`openspec/changes/g03-wb-01-002-directed-fix/`。
- 夹具：复用只读合成夹具 `<HOME>/.ao/g03-wb-01-002-full-recovery/fixture`，manifest `e9a22a2b9d51000b591d4b3126b86204c5a6a83b499d51a988f33a8df5184bc7`。

## 1. 先失败后通过（RED → GREEN）

- 基线：`tests/targeted-probes.mjs` 对冻结旧发布 `<HOME>/.ao/releases/g03-wb-01-002-full-recovery-v1` 运行，输出 `evidence/targeted-red.json`：**7/35 PASS、28 项失败**。
  - A：普通上游 meta/store（含小写 ID）在拒绝前读取 manifest；仅批次号导出/复盘先建库；runtime 其余工具对小写 ID 也先读 manifest。
  - B：合成来源错标 `real`、缓存未真实命中；缺省 DKA 不取批次锚点；错 DKA（含无交付包和 core 直调）导出成功并消费凭证；公开交付错 DKA、同版异批/错快照/错锁结果写出文件。
  - C：补报覆盖同名文件、repack URL/清单文件名指向旧基础包、部分锁包未独立命名、rename 失败清理不符预期。
- 修复后：工作树 `evidence/targeted-green.json` **35/35 PASS**；`directed-fix-v4` 发布构建 `evidence/release-targeted-probes.json` **35/35 PASS**；扩展复核探针 `evidence/release-extended-probes.json` **29/29 检查通过**（7 个观察项按观察记录，不当作业务失败）。

## 2. 三组实际修复

### A. AO 自有 MCP 权限顺序与 synthetic 来源

- `upstream/recall-tools.ts`：普通无注入路径在 `resolveLatestSnapshotId/readManifest` 前核 002 资格；目标比较大小写不敏感，未获准不读 manifest/Parquet/DuckDB。
- `upstream/dda-store-search.ts`：普通无注入路径在最新快照解析/清单读取前核 002 查店资格；meta/store/cache 对 `candidate_use=synthetic_test_only` 标 `synthetic`。
- `runtime/recall-tools.ts`：`bindSnapshot` 同步改为大小写不敏感的 002 目标预检；`assertBatchPurposeBeforeStore` 对仅批次号 export/review 在 `getRecallStore()` 前核用途与库权限，未获准不建库/建表/读批次；合法旧版保持原行为。
- 缓存键含完整 binding canonical JSON；未命中时做完整来源证据校验，命中时复用；binding 改动产生新键并重新校验。缓存命中额外要求 `cached.source=synthetic` 及 DDA/DOA/DKA/快照所需文件实际存在（空 DKA_ROOT 也拒绝），避免热缓存掩盖缺失来源。
- 探针实证：上游/运行端大小写拒绝均零快照 IO；cacheGets=2、cacheSets=1、cacheHits=1、第二次快照 IO=0；篡改 binding 与空来源均不复用缓存。

### B. DKA 锚点与公开交付归属

- `runtime/recall-tools.ts`：导出先读已获准批次，002 缺省从 `storedBatch.traceability.synthetic_test_binding.dka_anchors` 组成版本串；显式值与批次锚点冲突立即拒绝，不再自行填硬编码默认版本。合法旧版保留原缺省。
- `ao-core/src/recall/batch-and-export.ts`：合成 002 导出必须从批次 binding.dka_anchors 组成版本串，与请求一致；错版在写盘/消费凭证前拒绝，包含 `include_delivery_pack=false` 的最后一道内核防线。
- `runtime/recall-delivery.ts`：导出/清单/补报使用批次锚点；reviewData 核 batch_id、issue/review snapshot、观察月与已锁内容（库有锁逐字段一致；库无锁保留首次计算写库前生成交付）。
- 永久正例：锚点顺序为 `12-01-05,12-01-04,12-01-06,14-03` 的合法画像，缺省导出也取该顺序并成功；显式传错 DKA 拒绝后可按正确锚点重试。无交付包错 DKA 也拒绝且 DB 不变。
- **core 直调永久反例**：`B.core_wrong_dka_direct_call_rejected_no_side_effect` 绕过 runtime 预检，直接调用 `exportRecallBatch`，验证错版被 `APPROVAL_FINGERPRINT_MISMATCH` 拒绝且批次仍为 approved、凭证仍为 issued、无导出文件；去掉内核 DKA 检查会被该永久用例捕获。
- 公开 issue/review 直调错 DKA、同版异批、错快照、错锁结果均拒绝且零文件/零副作用。

### C. 补报文件保全、URL 与失败清理

- `runtime/recall-delivery.ts`：按最终文件名生成 manifest；完整三件套逐字一致则复用不写盘；部分存在/内容变化使用独立 `-repack-<review内容摘要前12位>[-n]` 名，不覆盖旧文件。
- `report_url` 与 manifest 内 `report_file.filename`、`report_html_file.filename` 均取最终选中文件，服务端按 URL 返回内容与磁盘 SHA 一致；重复请求复用完整件，变体补报独立命名并复用新完整件。
- 临时文件+rename 写出中途失败只清理本次新临时/committed 文件，旧派单/复盘文件与数据库锁不变；第二个 rename 失败有永久反例，随后重试可生成独立完整包。
- 数据库锁与文件保护分别核验：锁后 `get` 只读、重复 `run` 拒绝，文件原件不被替换。

## 3. 正向对照与回归

- 有效 DKA 的派单/交付/首次复盘包正常生成；锁后完整包复用；有效公开 issue/review 直调各写 3 文件且无会员明细；缓存第一次 miss、第二次 hit。
- 既有完整 65 项链：`evidence/full-chain-regression.json` **65/65 PASS**（本文件已存在于 v4 证据目录）。
- 全量 vitest：`evidence/all-vitest-final.log` **2092 passed / 12 skipped；81 files passed / 1 skipped**。
- `pnpm smoke`：10/14 工具、CLI、decision 回环通过（`evidence/smoke-final.log`）。
- 仓库边界 / compileall / DDA 合成契约：PASS（`evidence/fixed-checks-final.log`）。
- 原 v1–v4 独立复核、PERF-01/recovery-01 证据只读复用；未重跑无关业务/性能专项。

## 4. v3 独立复核发现与本轮闭环

- v3 非作者全量复核 FAIL，报告 `<HOME>/.ao/g03-wb-01-002-directed-fix-v3/review/independent-review-directed-fix-v3.md`（SHA-256 `994bb4dc7180dd10349e56a678fa2d226df847f376a2de7916ff8f1f2952389e`；机器摘要 SHA-256 `cc372e81c72e6e340df5f1973f05d0a56f3b8b070f46281148dcd44aa6aa807d`）。
- B-1（内核 DKA 检查被 runtime 预检掩盖）：已增加 core 直调永久反例，验证 `APPROVAL_FINGERPRINT_MISMATCH` 与无副作用；去掉内核 DKA 检查会被永久用例捕获。v2 的 B1（缺省 DKA）与 B3（缓存键/未命中校验）及 S1（runtime 大小写）已闭环。
- S1（结果引用缺失证据）：v4 已生成 `evidence/full-chain-regression.json`。
- S2（默认输出仍指旧目录且缺代码身份）：探针默认输出改为 v4 证据目录，并在结果写入 `root`、`code_identity.core_dist_index`、`code_identity.mcp_dist_index`、`build_digest`。
- S3（README 把复核 FAIL 的 v2 写成「已核收」）：v4 README/冻结脚本已改为「基于 directed-fix-v3 未提交候选成果；历史复核记录保留，不据此认定通过」，不把 FAIL 写成已核收。
- 观察项披露：X9d（仅键序不同的锁定复盘）语义上被 `canonicalJson` 接受为锁一致，但 manifest 按输入键序生成字节不同，因此独立 repack 而不是复用旧文件；该观察不视为业务失败，保留为差异说明。
- 已知信任边界：库无锁时公开直调 `exportRecallDeliveryPack` 的 reviewData 属于调用方提供的首次计算，无法独立辨别伪造内容；正常可信路径是 `reviewRecallBatch.beforeReviewCommit`。库有锁时必须逐字段等于锁。此边界如实保留，不把无锁直调当作已锁结果或正式授权。
- 永久负例已纳入候选内 `tests/targeted-probes.mjs`；关键负例未另行改写为 vitest 套件，未做无关回归/性能专项。

## 5. 发布 manifest 订正

- `directed-fix-v4/release-manifest.json` 以 `directed-fix-v3` 为基线，记录实际 `pnpm typecheck` / `pnpm build`，复制后替换两端 dist 并同步 bundled `@ao/core` dist；不写复制 PERF-01 或 core 不变。
- 两端 dist 指纹（200/32）与 bundled core dist 指纹（各 320）按当前构建计算；`verify-fingerprints.mjs` PASS。
- 测试 `build_digest` 不作正式发布锁；完整 candidate、发布清单和 dist/core 指纹才是冻结依据。directed-fix-v1/v2/v3、full-recovery-v1、recovery-01、PERF-01 与旧索引均保留。

## 6. 未做/未授权与停止点

- 未读真实数据、真实包、源库、历史库、会员明细、凭据、原始业务日志；未真实审批/导出/触达；未访问正式配置、Skill、launchd、18799、current、正式服务或三仓原件；未 WorkBuddy 对话/云端处理。
- 未重开 B、未混入 003、未安装依赖、未改宿主或 SDK、未跨机/外发/提交/推送/切换。用户取消的签发后/导出前逐人复查新增任务未开发、未补测、未列阻断，现有圈选/排除/终审/导出权限控制保留。
- 正式启用仍需 DAPM/用户另行批准；本结果仅证明本机未激活纯合成定向返修能力。v4 独立复核已 PASS，增量回执与证据索引已冻结，交用户转 DAPM 后停止。


## 7. v4 非作者全量独立复核（PASS）

- 报告：`<HOME>/.ao/g03-wb-01-002-directed-fix-v4/review/independent-review-directed-fix-v4.md`（SHA-256 `d3656d9224cb1805bcbf86d01cc8e77ec1e840e602d276e304627f9df6e950a8`）；机器摘要 SHA-256 `5d1f5db6ba526e44c4ce43f81b860ce88b27566e3c8748d42774d8b47e92b202`。
- 结论：**PASS，无阻断；1 项应修 + 建议项**。独立复现候选 145/145、发布 17,816/17,816、指纹、inactive、旧对象未改；隔离副本清空 dist 重建与发布逐字节一致；工作树/发布/隔离重建永久探针均 35/35；RED 在 full-recovery-v1 为 7/35 且与作者证据一致；扩展探针 29/29；65 项链 65/65；typecheck 6/6；vitest 2092 passed/12 skipped；smoke 4/4；边界/compileall/DDA 合成契约通过。
- 变异：26 项可编译变异中 23 项被永久探针捕获，派发单要求的 10 类全部命中；v3 阻断 M3（去掉内核 DKA 检查）使永久探针 34/35，唯一失败为 `B.core_wrong_dka_direct_call_rejected_no_side_effect`，确实错版内核直调导出成功而非被 runtime 预检掩盖，B-1 闭环。存活项为等价/合法不可达或防御半边，不计阻断。
- 应修 S1（不阻断）：永久探针的 `code_identity` 仅哈希两个纯再导出 `dist/index.js`，不具判别力（RED/GREEN/变异下三值相同）；本轮独立结论由复核者用候选哈希和干净重建指纹独立绑定，不受影响。该限制不改变候选行为或本轮 PASS，记录待后续增强证据指纹。
- 建议记录（不阻断）：未把探针接入 vitest/pnpm 固定检查链；`cached.source` 半边仅外部投毒时可达；校验重复两处单点等价；探针到期日写死 2027-12-14；M5b 变异下探针中止；run/out 路径硬编码；发布 package.json file: 依赖元数据指向另一工作树（不影响自包含）；固定检查证据仅记录退出码。
- 观察/信任边界承接：X9d 键序不同独立 repack；库无锁公开直调 reviewData 为调用方首次计算，不能辨别伪造内容，未当作已锁结果或正式授权。


## 8. 证据冻结

- 增量回执：`<HOME>/.ao/g03-wb-01-002-directed-fix-v4/evidence/G03-WB-01-002-完整召回定向返修-回执.md`（SHA-256 `2381c158809d1daa36ab52a38675389d2251732910fb18594eb542b4f1fc5d8e`）；冻结校验文件同名 `.sha256`。
- 证据索引：`<HOME>/.ao/g03-wb-01-002-directed-fix-v4/evidence/final-evidence-index-directed-fix-v4.json` 与同名 `.sha256`；先冻结回执再生成索引。
