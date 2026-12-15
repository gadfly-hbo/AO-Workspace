# Issue #35（R1）：独立只读复核记录

- 规格：[spec.md](spec.md)
- 上游主规格：[openspec/changes/recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)

## 第 1 轮（全量只读复核 · 2026-12-15）

- **结论**：**`FAIL`**（0 P0 / 3 P1 / 6 P2）
- **正面通过**：DKA `C01–C13` 合成对账、DOA 四消费约定核心规则、Python `HMAC-SHA256` 逐字节互验与 `RH-GOV-01` 工程红线均通过；`pnpm --filter @ao/core typecheck`、`vitest`（83 文件 / 2139 用例）、`verify_repository_boundary.py`（`PASS`）、`compileall`（`PASS`）全部通过。
- **P1 发现（需修复并补负例后二轮复核）**：
  1. `[P1-1]` `packages/ao-core/src/recall/batch-and-export.ts`：`params_digest` 未纳入 `members` 摘要，`issueRecallBatch` 可在成员入参被篡改时复用 `preview` 凭证（`I2` 缺口）。
  2. `[P1-2]` `packages/ao-core/src/recall/batch-and-export.ts`：`summary_digest` 与 `exportRecallBatch` 对照组校验未覆盖 `treatment_by_store` 与 `work_orders` 一致性（`I3`/`I4` 缺口）。
  3. `[P1-3]` `packages/ao-core/src/recall/origin-matrix.ts` & `dormant-pool.ts`：缺少 `coverage_max_month`（及 `start_month > analysis_month`、`stat_month < coverage_min_month`）`COVERAGE_INSUFFICIENT` / `RECALL_INPUT_INVALID` Fail-Closed 校验。
- **P2 建议**：`reserved_month_cells` 覆盖多分析月、`reviewRecallBatch` 计数非负/上界校验、`ruleAnomalyCandidate`/`recordHumanBatchDecision` 枚举校验与 `resolveHmacKey` 文件异常包装、数字型 11 位手机号检测、`PreviewBatchData`/`IssueBatchData` 补充 `dda_contract_version` 与 `declared_gaps`。

## 第 2 轮（轻量只读复核 · 2026-12-15）

- **结论**：**`PASS`**（0 P0 / 0 P1，首轮全部 P1 及 P2 建议项已闭环）
- **核验确认**：
  - `P1-1`：`computeAllocation` 将规范化排序后的 `members_digest` 纳入 `params_digest`；篡改 `members` 触发 `GATE_TOKEN_INVALID` 负例实测通过；
  - `P1-2`：`summary_digest` 与 `recomputeStoredSummaryDigest` 纳入 `treatment_by_store`；`exportRecallBatch` 同步校验 `work_orders` 人数、逐门店实验组无对照组混入与门店并集一致性；篡改 SQLite `payload_json.treatment_by_store` 触发 `APPROVAL_FINGERPRINT_MISMATCH` 负例实测通过；
  - `P1-3`：L1 `analysisMonth > coverage_max_month` / `startMonth > analysisMonth` 与 L2 `statMonth < coverage_min_month || statMonth > coverage_max_month` Fail-Closed 校验及越界负例实测通过；
  - P2 收敛项（数字型 11 位手机号拦截、多分析月 `reserved_month_cells` 置 `null`、`reviewRecallBatch` 整数与上界校验、运行期枚举与密钥文件读取异常包装、`PreviewBatchData`/`IssueBatchData` 补充 `dda_contract_version` 与 `declared_gaps`）均已到位并通过实测。
- **复核者只读实测**：`pnpm typecheck`、`pnpm --filter @ao/core test -- packages/ao-core/src/recall`（83 文件 / 2141 用例）、`verify_repository_boundary.py`（0 违规）、`compileall`、`check-sdk-boundary.mjs` 全部 `PASS`，`.git` 与无关源码均未被修改。
