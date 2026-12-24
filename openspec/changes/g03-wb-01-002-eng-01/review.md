# Review · G03-WB-01/002-ENG-01 非作者独立复核记录

- **Issue**：`#72`（关联本机 DAPM 工单 `G03-WB-01/002-ENG-01`）
- **基线**：`origin/main` = `b586dba5115e32f493850ddb070a4b6a11d8451a`
- **最终固定候选**：`openspec/changes/g03-wb-01-002-eng-01/evidence/candidate.sha256`（141 项，清单文件 SHA-256 `ee0c078ed4a3bb7cb7c1228c5491fe2298e3746a224c8437f24c25277f156dd5`；不含本单 `result.md`/`review.md` 及复核/验证归档文档，避免自引用）。
- **复核者**：非作者 `SDD·TDD 独立复核者`（两轮均为非作者子代理，全程只读工作树/现网/三仓）。

## 第 1 轮（全量档）— 结论：FAIL（仅 1 项应修 W1，属纯文档）

- **对象**：首版固定候选 `candidate.sha256`（141 项，清单 sha `d32d395364aa9b30e915e0079614a1dac3ea8a23e6256aa460bb0d015b7df4e3`）。复核原报告全文（逐字归档）：[evidence/independent-review-r1.md](evidence/independent-review-r1.md)。
- **全量档核对摘要**：21 项核对通过——四例修前 RED 独立复现与 `red-before-fix.txt` 吻合；I6 语义化扫描保留禁止断言且违规样例（`UPDATE`/拼接/非 C02 引用）可抓；Parquet 夹具逐月服务店修复且原断言 `1` 未改、新增手算例与 SQL 手算一致（并做 4 项 SQL 变异均被捕获、原用例不覆盖的增量有效）；C02 假时钟仅冻结 `Date` 并恢复、到期边界有效（`>=` 改 `>` 被边界用例捕获）、未改产品源码；002 完整 93 文件（86 同 hash + 7 仅测试改动）、r3 89 项全在、003 未混入、仅按单排除 `test-build`/OpenSpec 本地产物 103 项；敏感扫描无私有路径/密钥/业务数据、夹具纯合成、脱敏副本 31 文件；干净克隆副本（`b586dba` + 141 文件）install/build/typecheck/vitest（2124 passed / 12 skipped）/Python 三项/边界全 PASS；运行隔离三处工作树与现网未变；历史 B1 `NOT_PROVED` 等保留。
- **唯一应修 W1**：`spec.md:3` 缺 SDD 硬门要求的「已确认（用户＋日期）并附确认原话」。
- **建议（不阻断，保留后续）**：S1 I6 写入 denylist 可进一步改白名单以覆盖 `DROP`/模板插值/变量间接（运行态 `query_only` 与计数校验有兜底）；S2 `monthlyAllowsTool` C02 分支使用 `new Date()` 而非传入 `now`（r3 既有行为，本单不改，记为 r3 差异）；S3 Parquet 无匹配分层回退输入 count 的既有行为可后续补断言/说明。

## W1 返修

- 仅改 `openspec/changes/g03-wb-01-002-eng-01/spec.md:3`：补「**已确认（用户，2026-12-24）**」及确认原话（用户 2026-12-24 转交的 DAPM 执行单授权句：「用户已批准 A、B，先 A 后 B。」「通过后直接执行 B，无需再向用户申请同范围授权。」，按单不贴原文），并明确来源与边界。
- 重生成 `evidence/candidate.sha256`：仍 141 项，新清单 SHA-256 `ee0c078ed4a3bb7cb7c1228c5491fe2298e3746a224c8437f24c25277f156dd5`；其余 140 个候选文件零变化（代码/测试/夹具/其他文档未动）。

## 第 2 轮（轻量档，针对 W1 与零漂移）— 结论：PASS

- **对象**：最终候选 `candidate.sha256`（141 项，清单 sha `ee0c078e…`）。复核原报告全文（逐字归档）：[evidence/independent-review-r2.md](evidence/independent-review-r2.md)。
- **结论**：**PASS（0 阻断 / 0 应修）**。W1 已闭环（确认日期、授权原话、边界、来源说明、确认早于实现、清单重生成均核实）；除 `spec.md` 与清单外 140 个候选文件经 mtime/哈希/行号三重核对未变（唯一修改时间为 23:21:40 仅命中这两文件）；首轮全量结论继续成立；新增建议 S4（可补 A/B 对应 spec 章节）与 S5（补齐 result.md，已在本轮归档落地）；S1–S3 保留为后续建议。
- **候选外归档（不改变候选清单）**：`result.md`、`review.md`、`evidence/independent-review-r1.md`、`evidence/independent-review-r2.md`、`evidence/clean-copy-verify.json`（最终候选 `ee0c078e…` 干净副本复跑证据）。最终候选干净副本复跑结果：候选 141/141 OK；install/build/typecheck exit 0；vitest 87 文件通过/1 跳过，2124 passed / 12 skipped（2136）；`verify_dda_contract`/`verify_repository_boundary`/`compileall` 均 exit 0（boundary PASS 0 violations）。

## 历史边界

- 历史 B1 `NOT_PROVED`、原风险接受与首批随用核对保持；历史 002 各阶段 `FAIL`/`NOT_PROVED` 记录在脱敏副本中原样保留；本单未重开历史验收、未做真实业务/真实对话回放。
