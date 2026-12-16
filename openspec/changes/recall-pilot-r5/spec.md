# R5 实施规格：DDA 真实受控 Parquet 快照只读适配器与 MacBook 闭环验收

- **对应 Issue**：[#39](https://github.com/gadfly-hbo/AO-Workspace/issues/39)
- **上位冻结规格**：[recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)（§4–§11、§13）
- **前置基线**：`main` `2915a36`（#34–#38 均已合入）
- **用户拍板原则**：按 **方案 A** 执行——严守 DKA C02 首单护栏（`FIRST_ORDER_CONFLICT_BLOCKED`），不放宽冻结口径；真实业务数据（含明细人数、真实门店与业务数字）绝不进入 Git / CI。

---

## 1. 环境变量与边界契约

1. `AO_RECALL_SNAPSHOTS_DIR`（可选，与 `db-path.ts` / `recall-delivery.ts` 同口径安全校验）：
   - 必须为仓库外绝对路径；禁止相对路径、`..` 回退或指向仓库目录内部。
   - 当未配置时，`upstream-readonly-mcp` 与 `ao-runtime-mcp` 完全保持现有合成快照（`SNAP-SYN-RECALL-*`）行为，零破坏既有单测与 CI。
2. `AO_DUCKDB_PYTHON`（可选，默认 `python3`）：
   - 指定本机具备只读 `duckdb` Python 包的执行器路径（如 MacBook `/usr/bin/python3` + `duckdb 1.4.4`）。
3. 严禁越权读取：
   - 仅允许只读访问 `<AO_RECALL_SNAPSHOTS_DIR>/<snapshot_id>/` 目录下的公开契约资产：`manifest.json`、`fact_member_monthly_active.parquet`、`dim_member_profile.parquet`。
   - `snapshot_id` 必须匹配严格正则 `/^[A-Za-z0-9._-]+$/`，且解析路径不得逃逸出 `<AO_RECALL_SNAPSHOTS_DIR>`。
   - **绝不**打开或查询 DDA `domain_data_assets.duckdb` 中的 `non_public_tables`（如 `ods_ezr_member_monthly_raw`、`map_member_phone_vault` 等）。

---

## 2. 混合 DuckDB 下推 + `@ao/core` 核查架构

鉴于真实快照规模（千万级活跃行 / 百万级会员档），采用混合职责边界：

1. **上游元数据（`dda_get_member_snapshot_meta`）**：
   - 当 `AO_RECALL_SNAPSHOTS_DIR` 已配置时，解析 `<snapshot_id>/manifest.json`（省略 `snapshot_id` 时取目录内最新合法快照），提取 `coverage_min_month`、`coverage_max_month`、`quality_result.gate.passed`、`reconciliation.status === 'PASS'`、`quality_detail` 并标记 `source: 'real'`；未知或损坏 manifest 一律 Fail-Closed。
2. **L1 / L2 / 异常候选（DuckDB 只读 Parquet 下推聚合）**：
   - 使用 `execFileSync(pythonBin, ...)` 通过 `stdin` 传参 JSON（严禁 shell 拼接、严禁 SQL 字符串插值），在 DuckDB 内存中直接执行只读 `read_parquet(...)`。
   - `queryOriginMatrix`（L1）：严格复刻 `packages/ao-core/src/recall/origin-matrix.ts` 语义——包含 `FIRST_ORDER_CONFLICT_BLOCKED` 两项检查（`earliest_active_month < first_order_month` 与 `first_order_month ∈ [start_month, T]` 但缺少首单月活跃行）、最近历史月互斥归属、行恒等式校验与 DOA §5.2 省略 `count=0` 来源列约定；`assignments` 保持空数组（零 `member_key` 经 MCP 返回 LLM）。
   - `queryDormantPool`（L2）：统计当前与上月末 `B0–B4` 存量池、`prior_pool_count` / `returned_count` / `recall_rate`、临界流失预警聚合及 `ANOMALY_UNCONFIRMED` 拦截；`assignments` 与 `critical_warnings` 仅在内核本地流转，对外响应保持 `assertNoPiiPayload` 洁净。
   - `queryAnomalyCandidates`：返回候选人数统计，严格不向 MCP 返回 `member_key` 或手机号（`I5`）。
3. **L3 圈选 / 签发 / 导出与 L4 次月复盘（DuckDB 取目标门店分层成员 + `@ao/core` 硬锁内核）**：
   - `fetchSegmentMembers` 按指定 `segments`（`store_code`）从 Parquet 读取对应门店会员记录数组（`RecallMemberRecord[]`）传入 `@ao/core` `previewRecallBatch` / `issueRecallBatch`；全部 `run_id` / `gate_token` / 80/20 确定性抽样 / `RC-` 工单 / `127.0.0.1` 人工签核 / `HMAC-SHA256` 受控导出与交付包逻辑 **100% 复用既有 `@ao/core` 与 `@ao/recall-decision`**，无重复建设。
   - `queryReviewStrataOutcomes` 针对 `review_snapshot_id` 按批次门店与桶计算实测回流率与历史基线 `p0`，传入 `@ao/core` `reviewRecallBatch` 完成结果锁定与交付包输出。

---

## 3. 允许修改与禁触范围

- **允许改动**：`openspec/changes/recall-pilot-r5/`、`packages/ao-mcp/src/runtime/recall-parquet-adapter.{ts,test.ts}`、`packages/ao-mcp/src/runtime/recall-delivery.ts`、`packages/ao-mcp/src/runtime/recall-tools.ts`、`packages/ao-mcp/src/runtime/server.ts`、`packages/ao-mcp/src/runtime/tools.ts`、`packages/ao-mcp/src/upstream/recall-tools.ts`、`packages/ao-mcp/src/index.ts`。
- **严禁触碰（`RH-GOV-01`）**：`packages/ao-core/src/m1`–`m7`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`packages/ao-cli`、`packages/ao-mcp/src/schemas/`；**严禁任何真实数据、手机号、`member_key` 或原始统计数字入库**。
