# Result · G03-WB-01/002-ENG-01 · r3 正式成果入库重建与四个既有测试失败修复

- **Issue**：`#72`（`Refs #72`，不提前关闭；关联本机 DAPM 正式执行单 `G03-WB-01/002-ENG-01`）
- **基线**：`origin/main` = `b586dba5115e32f493850ddb070a4b6a11d8451a`（独立工作树基于该基线）
- **固定候选清单**：`openspec/changes/g03-wb-01-002-eng-01/evidence/candidate.sha256`（141 项，清单文件 SHA-256 `ee0c078ed4a3bb7cb7c1228c5491fe2298e3746a224c8437f24c25277f156dd5`；不含本单 `result.md`/`review.md` 及复核/验证归档文档）
- **总体结论（A 工程收尾与独立复核）**：**PASS**（四例既有失败已复现并最小修复、002 完整召回至 r3 已汇集、干净副本全门禁通过、首轮独立复核仅 1 项纯文档应修 W1 已修并由第 2 轮轻量档复核 PASS；未改产品源码，现网全程未动）。B Git 交付与三端同步结果见 §7。

## 0. 状态速览

| 项目 | 结果 | 说明 |
|---|---|---|
| AC-ENG01-1 四例既有失败修复 | **PASS** | 修前真实 RED 已留存（`evidence/red-before-fix.txt`）；仅修测试/夹具：I6 语义扫描、Parquet 夹具历史服务店+独立手算例、C02 假时钟与到期边界/恢复时钟；未改产品源码 |
| AC-ENG01-2 002 完整入库与 r3 对应 | **PASS** | 来源工作树 93 个非 OpenSpec 文件全部纳入（86 个逐字节一致 + 7 个测试按单改造）；r3 89 个非 OpenSpec 候选文件全在；仅按单排除 `test-build` 2 项与 103 项 OpenSpec 本地签发/验收产物；003 未混入 |
| AC-ENG01-3 隔离干净副本复现 | **PASS** | 克隆基线 `b586dba` + 仅候选 141 文件：install/build/typecheck/vitest（2124 passed / 12 skipped）/Python 三项/边界全 PASS（`evidence/clean-copy-verify.json`） |
| AC-ENG01-4 非作者独立复核 | **PASS** | 首轮全量档 FAIL（仅 W1 纯文档）→ 补 `spec.md` 确认记录并重生成候选 → 第 2 轮轻量档 PASS（0 阻断/0 应修）；原报告归档见 `review.md` 与 `evidence/independent-review-r{1,2}.md` |
| AC-ENG01-5 Git 交付与三端同步 | **PENDING → 见 §7** | 待提交/PR/合入/三端同步回填（MacBook 常用目录因脏/非 main/运行依赖预计安全跳过，标为部分交付） |
| 现网与历史边界 | 保持原样 | 未改 WorkBuddy/信任/配置/LaunchAgent/18921/18799/r3 发布/资格/账本/三仓；历史 B1 `NOT_PROVED`、风险接受、首批随用核对与既有验收保持；未重开历史验收/真实业务/真实对话回放 |

## 1. 授权、候选与范围

- **授权与确认**：用户 2026-12-24 转交 DAPM 正式执行单 `G03-WB-01/002-ENG-01` 作为开工指令（授权句：「用户已批准 A、B，先 A 后 B。」「通过后直接执行 B，无需再向用户申请同范围授权。」）；按执行单不将原文上传；Issue `#72` 创建于 `2026-12-24T14:43:36Z`（22:43:36 +08），早于实现。
- **独立干净工作树**：基于 `origin/main`（`b586dba`）新建分支 `codex/g03-wb-01-002-eng-01`，独立安装 `node_modules` 与构建输出，不共享运行目录。
- **来源追溯（只读）**：002 来源工作树 `codex/g03-wb-01-002-full-recovery`（HEAD `b586dba`，100 条状态）与 r3 候选清单（209 项，文件 SHA `3a8a4c77…`）/r3 `RELEASE.sha256`（17,868 项，`36fe3ee5…`）仅用于核对来源，未把冻结清单当白名单。
- **纳入**：
  - 53 个已跟踪改动 + 38 个未跟踪源码/测试路径（合计 91 个非 OpenSpec 文件 + 2 个路径即 `packages/ao-mcp/test-build` 被按单排除 → 93 个非 OpenSpec 文件纳入；其中 `packages/ao-mcp/src/c02/preview-server.ts` 虽不在 r3 候选清单但在 r3 `RELEASE.sha256` 4 条中，亦按来源工作树纳入）。
  - 新增仓内纯合成夹具 `tests/fixtures/g03-wb-01-002-fixture/`（17 文件，无真实上游原件）。
  - OpenSpec：10 个 002 变更的 `spec.md/result.md/review.md` 脱敏副本（25 文件，`/Users/<name>`→`<HOME>`、`/tmp`→`<TMP>` 并加「入库脱敏副本」说明）；S5 测试引用的 4 个未激活模板（`daily-full-{mcp,decision-http,trust-root,qualification}.template.json`，脱敏）；本单 `g03-wb-01-002-eng-01/`（`spec.md`、`result.md`、`review.md`、`evidence/`）。
- **排除（逐项）**：003 新功能与常用目录未提交改动（`member-order-daily*`、`recall-monthly.ts` 003 版本、`origin-matrix.ts`、`recall-monthly-compatibility`）；来源 `packages/ao-mcp/test-build/`（2 文件）；r3 候选内 103 个 OpenSpec 本地验收/签发产物（candidate/release 清单、freeze 脚本、配置模板草稿/正式模板、探针/执行器/evidence 日志等）；`dist`、运行配置、私有路径、真实业务数据/日志/名单/真实密钥/资格与账本。

## 2. 四个既有失败：修前 RED → 最小修复 → 验证（仅测试/夹具，未改产品源码）

| 失败项 | 修前 RED（真实复现） | 根因与最小修复 | 修后验证 |
|---|---|---|---|
| I6 静态边界（`recall-tools.test.ts`） | `I6 静态边界…` FAIL：断言 `<repo>/packages/ao-mcp/src/c02/preview-server.ts 不得直插 ao_recall_approval`（命中其只读空计数实现的表名） | 改为语义化 `approvalBypassViolation`：归一化去空白/引号/`+` 后，任何写入/DDL（`insert/update/delete/replace/create/alter`）指向 `ao_recall_approval` 即违规；仅 C02 `preview-server.ts` 允许只读空计数引用，其余生产源码任何引用违规；保留禁 `recordHumanBatchDecision` 与禁 ao-host/ao-workbench 断言；内置违规样例自测（INSERT、`'ao_recall_'+'approval'` 拼接、C02 `UPDATE`）均被抓、C02 只读计数放行；未改 `preview-server.ts`、未整目录豁免/未拼接规避 | `recall-tools.test.ts` 10/10 PASS；复核者在副本实证写入/拼接/非 C02 引用均 FAIL（S1 记为后续增强建议） |
| Parquet 对照（`recall-parquet-adapter.test.ts`） | `真 DuckDB 引擎合成 Parquet 对照…` FAIL：`outcomes[1]` 期望 `control_returned: 1`，实际 `0`（`SHOP-PQ-01/B1`） | 根因是测试生成器 `write_snap` 把 `latest_store_code=SHOP-PQ-99` 回填到 review 快照全部历史月份，导致控制组 `mk_5` 历史服务店被新店污染；SQL 按统计月 as-of 历史服务店正确（未改生产 SQL/断言期望 1 未改）。修生成器支持逐月 `month_stores`：review 中 `mk_4/mk_5` 仅观察月 `2026-12` 写 `SHOP-PQ-99`，历史月保持 `SHOP-PQ-01`。新增独立手算用例：`review_outcomes 独立手算对照：换店归历史服务店、原组覆盖、对照回流、去重与越界月份`（SHOP-A/B2 1/1 回流 1/1；SHOP-G/B2 1/0 回流 1/0；SHOP-B/B2 0/0；越界观察月、越界统计月回流 0；重复观察月行去重计数 1） | `recall-parquet-adapter.test.ts` 11/11 PASS；复核者独立手算一致并做 4 项 SQL 变异（均被捕获，原用例不能完全覆盖） |
| C02 时钟 1（`c02-isolated-preview.test.ts` 正向链） | `正向链…` FAIL：合法预览返回错误（实为 C02 分支/适配器在真实 `new Date()` 下判定过期；修前日志为 `okRes.isError` true） | 仅测试修复：测试 `beforeEach` 用 `vi.useFakeTimers({ toFake: ['Date'] })` 冻结日期为测试时钟 `NOW`（`2026-12-23T22:15+08:00`），`afterEach` 恢复真实时钟；原资格 `valid_from/expires_exclusive` 未延长、到期校验保留、产品代码零改动 | `c02-isolated-preview.test.ts` 5/5 PASS；未改 `recall-monthly.ts`/`recall-tools.ts`/`recall-parquet-adapter.ts`/`c02-isolated-preview.ts`（与来源工作树及 r3 逐字节一致） |
| C02 时钟 2（`c02-isolated-preview.test.ts` 跨通道隔离） | `拒绝撤回与旧状态回放、缺账本不自建、非空库拒绝、跨通道隔离` FAIL：`monthlyAllowsTool(profile, 'ao_recall_issue_batch')` 期望 true 实际 false（真实时钟已过固定到期） | 同上假时钟冻结；测试显式向 `monthlyAllowsTool/Action` 传 `NOW`；新增 `C02 时钟边界：有效期内允许，到期瞬间及之后拒绝，默认时钟受控并可恢复`：有效期内允许、`2026-12-24T02:00:00+08:00` 到期瞬间及之后拒绝、默认时钟受控、finally 恢复真实时钟并验证 loader 到期拒绝；未延长资格/未移除校验/未重开 C02 | `c02-isolated-preview.test.ts` 5/5 PASS（含新增时钟边界用例）；复核者将边界判断 `>=` 改 `>` 变异后被新用例捕获 |

- **RED 证据**：`evidence/red-before-fix.txt`（脱敏，保留四例真实失败签名与输出；复核者已在副本独立复现吻合）。
- **产品源码零改动**：与 002 来源工作树对比，仅 7 个测试文件有差异（上述 3 个修复测试 + 4 个仅夹具路径/materialize 改造：`daily-long-term.test.ts`、`recall-long-term-routing.test.ts`、`server-long-term.test.ts`、`recall-daily-formal.test.ts`）；93 个非 OpenSpec 文件中其余 86 个逐字节一致。与线上 r3 差异仅为测试/夹具层（无部署）；既有 r3 行为 S2（`monthlyAllowsTool` C02 分支忽略传入 `now`、使用 `new Date()`）本单不改，仅在 result 留痕为后续建议（真实时钟更保守，无安全影响；测试通过假时钟覆盖）。

## 3. 002 完整入库、r3 对应与纯合成夹具

- 来源工作树 93 个非 OpenSpec 文件与 r3 候选非 OpenSpec 89 项对应完整（r3 另 2 项 `test-build` 按单排除，另 `package.json`/spec/模板等非源项见上）；未只提交四个测试漏主体实现。
- 夹具（`tests/fixtures/g03-wb-01-002-fixture/`）纯合成且自包含：
  - `snapshots/SNAP-202611-002/`：合成 manifest（`synthetic:true`，SHA256SUMS 一致）、`*.parquet.b64`（合成 1 店「合成002门店」/13 个 `SYN002-*`/40 行事实；测试期 `materializeFixture()` 解码到临时目录，仓库边界检查禁止 `.parquet` 入库）；
  - `sources/dka`：AO 内置 `SYNTHETIC_CARD_BODIES` 合成正文 + 夹具 frontmatter（非上游原件）；`sources/doa`：AO `doa-recall-shacl.ts` 内置默认 SHACL 文档（4 shape，非上游原件）、最小合成 monthly shape、合成契约/锁；
  - `sources/dda/domain-data-contract-v1.json`：最小合成契约（校验必需字段 + 版本 1.3.1 固定口径对象 `member_order_semantics`，无真实业务数据/上游原文件）；`fixture-summary.json` 无本机路径（相对路径）。
- 其他 4 个原 FIXTURE 测试（`daily-long-term`、`recall-long-term-routing`、`server-long-term`、`recall-daily-formal`）改为仓内夹具路径并 `materializeFixture()`，断言未改。

## 4. 固定验证与干净副本复现

- 工作树（`codex/g03-wb-01-002-eng-01`）：`pnpm install --frozen-lockfile` exit 0；`pnpm build` exit 0；`pnpm typecheck` exit 0；`pnpm vitest run`：**Test Files 87 passed | 1 skipped (88)，Tests 2124 passed | 12 skipped (2136)**，exit 0；`verify_dda_contract.py --contract <DDA 契约>` exit 0；`verify_repository_boundary.py` **PASS**（0 violations，scanned 8509，findings []）；`compileall -q src tests` exit 0。
- **干净副本（仅基线 `b586dba` + 候选 141 文件，`/tmp` 克隆仓库）**：`shasum -c` 141/141 OK；install/build/typecheck 均 exit 0；vitest 87 passed | 1 skipped (88)，2124 passed | 12 skipped (2136)；三项 Python 与边界 PASS（`evidence/clean-copy-verify.json`）。不依赖仓库外私有夹具/线上私有文件。
- **12 个跳过项及原因**（均为真实环境未配置，不得用真实数据补测）：`recall-doa-gate.test.ts` 2 个（`realEnv` 真实资格/握手/DOA 未设）；`recall-live-regressions.test.ts` 整个文件 7 个（`realEnv` 真实资格/快照/握手/DuckDB 未设）；`dka-recall-loader.test.ts` 1 个（`hasRealDka` 未设真实 `DKA_ROOT`）；`doa-recall-shacl.test.ts` 1 个（`hasRealDoa` 未设真实 DOA）；`recall-anomaly-isolated.test.ts` 1 个（`realEnv` 未设）。002 核心测试全部真跑：c02 5、parquet 11、tools 10、daily-long-term 7、routing 4、server-long-term 2、daily-formal 9；DuckDB 实测与 `db-path` 22 项真跑通过。

## 5. 独立复核结论

- **候选绑定**：`candidate.sha256`（141 项，`ee0c078e…`）；复核原文归档 `evidence/independent-review-r1.md`（首轮全量档 FAIL）、`evidence/independent-review-r2.md`（第 2 轮轻量档 PASS），摘要见 `review.md`。
- 首轮全量档（非作者）：21 项核对通过（含 I6/Parquet/C02 修前 RED 独立复现、4 项 SQL 变异与 C02 边界变异、004 Fixture 纯合成核对、干净克隆副本全门禁、运行隔离零漂移），**仅 W1 应修**（`spec.md` 缺确认日期与原话，纯文档）；建议 S1–S3。
- W1 修复：`spec.md` 补「**已确认（用户，2026-12-24）**」与授权句原文及来源说明；重生成候选清单 `ee0c078e…`；仅 `spec.md` 变更。
- 第 2 轮轻量档（非作者）：**PASS**（W1 闭环；仅 `spec.md` 与清单更新，其余 140 候选文件 mtime/哈希/行号三重核对零变化；隔离未变）；新增建议 S4/S5（S5 已由本 result/review 归档落地；S1–S4 保留后续）。
- 未改产品源码、未部署、未重开真实业务/真实对话回放/B1。

## 6. 运行环境前后核对与未执行项

- 前后只读核对：常用目录仍 `codex/ao-recall-monthly-compatibility` / `a73bf3a` / 30 条未变（未作为来源、未修改）；来源工作树 `b586dba` / 100 条未变；18921/18799 健康保持 200；WorkBuddy/MCP 配置与信任/模型/LaunchAgent/资格/账本/三仓均未改动；本单只用隔离合成夹具/测试密钥/可控时钟或假时钟，无真实数据读取、无业务工具调用。
- `NOT_PROVED`（保留）：历史 B1 会话级最终工具清单/业务路由；真实业务与真实对话回放未做（本单不重开）；上游真实数据质量/业务价值；DAPM 执行单原件未读（仅用户转交授权句，来源无法由仓库独立验证）。

## 7. B Git 交付与三端同步

- **Issue / PR**：Issue `#72`（保持 OPEN；按 B 规则不提前关闭）；PR `#73`（`https://github.com/gadfly-hbo/AO-Workspace/pull/73`，`Refs #72`）。
- **分支**：`codex/g03-wb-01-002-eng-01`（基于 `origin/main` `b586dba`）。
- **提交**：
  - `39fbfc2ca212a03e8c738794d92de3e97aa725e5`：候选 141 文件 + `candidate.sha256` + `result.md`/`review.md` + 复核与验证归档（147 文件）。
  - 本回填提交（仅更新 `result.md` B 节；不改候选文件/代码/测试/夹具/规格）。
- **合入与三端同步**：PR `#73` 合入 `main` 后的 merge commit 与 GitHub/MacBook/Mac mini 实测结果，按执行单在交付回执与 Issue `#72` 记录；MacBook 常用目录因工作树脏（30 条含 003）、非 `main` 分支且旧 AO 运行入口引用其 dist，按 §8.1 安全跳过并标为部分交付（保留 Issue/分支/证据，最小解决办法见回执）；Mac mini 在满足干净 `main` 且可快进时同步并记录实测。

## 8. 证据路径与摘要

- `evidence/candidate.sha256`（141 项，sha `ee0c078ed4a3bb7cb7c1228c5491fe2298e3746a224c8437f24c25277f156dd5`）
- `evidence/red-before-fix.txt`（四例修前 RED 脱敏摘录）
- `evidence/independent-review-r1.md`（首轮全量档 FAIL/W1，`<TMP>/eng01-review-r1-report.md` 逐字归档）
- `evidence/independent-review-r2.md`（第 2 轮轻量档 PASS）
- `evidence/clean-copy-verify.json`（最终候选干净克隆副本复跑结果）
- `openspec/changes/g03-wb-01-002-eng-01/spec.md`、`review.md`、`result.md`（本单记录）；历史 002 脱敏记录见 `openspec/changes/g03-wb-01-002-*`、`g03-wb-01-daily-candidate`。
- 回执（由用户转回 DAPM）另附本次 A 四例前后、门禁、独立复核、交付范围与 r3 差异、Issue/PR/提交/三端实测、清理与运行环境核对、未执行项；历史证据引用原 002 验收记录（`g03-wb-01-002-r01-long-term-authority/evidence/*` 与 `review.md`），本单不覆盖历史 FAIL/`NOT_PROVED`。
