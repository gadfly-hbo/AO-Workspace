# Issue #35（R1）：`ao-core` 召回内核、8 类门禁、`run_id`/凭证硬锁与 DKA 口径对账

- 日期：2026-12-15
- 状态：实施中（已领取 GitHub Issue #35，工作分支 `feat/issue-35-recall-r1-kernel`，基线 `main` `852ef89`）
- 上游主规格：[openspec/changes/recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)（2026-12-15 冻结）
- 参考口径：[ao-workbench-v2-addendum-member-recall.md](../../../docs/prd/ao-workbench-v2-addendum-member-recall.md)（§2–§3、§5）

## 1. 交付范围

1. `packages/ao-core/src/recall/` 纯 TypeScript 召回内核（零外部运行时依赖，仅使用 Node 内置模块）：
   - L1 来源矩阵（固定/滚动起点、`count=0` 来源列在 JSON `sources` 中依 DOA 省略、首单缺失单列 `pending_verification` 与降级行恒等式、首单冲突阻断、`reserved_month_cells` 对角与未来月 `null`）；
   - L2 沉睡存量池与召回率（五桶 `B0–B4`，`R=24 → B3`、`R≥25 → B4`，覆盖不足单列待核，DDA `2026-01` 前 `R≥25` 受限披露，无存量披露 `no_pool` 不输出 `0%`）；
   - 高频高活与流失临界预警（锚定 `L` 的 4 个连续 3 个月滚动段 `[L-2,L]..[L-11,L-9]`；两档分层 `high_freq_active` / `other_member`；临界预警 `R ∈ {3,6,12}`）；
   - 高频异常号治理（`[T-11,T]` 窗口默认阈值 11，`candidate / excluded / kept / revoked` 状态机、阈值变更审计留痕，全局生效且不回改已锁定批次/复盘）；
   - L3 批次圈选、分层 20% 对照组（`sha256(seed + member_key)` 升序取前 `floor(n*0.20)`，可复现，发单后门店迁移不改组）、`RC-YYMM-NNNNN` 工单、协议硬锁（`run_id` + 带 TTL/参数摘要指纹的门禁凭证、`recordHumanBatchDecision` 独立人工签核入口、`APPROVAL_FINGERPRINT_MISMATCH`）；
   - DDA `recall-restore-request/1` 导出请求生成（`HMAC-SHA256` `key_id=recall-hmac-v1`，剔除 `signature` 后按 `sort_keys`、无多余空白 UTF-8 签名；`AO_RECALL_EXPORT_DIR` 仓库外绝对路径 Fail-Closed 校验；禁止含对照组、退订/免打扰与手机号）；
   - L4 次月复盘与动态分层样本量（技术下限 `n<5` / 空组、`12-01-06` 样本量公式向上取整 `nE* / nC*`、探索性与决策级标识、锁定复盘不可被迟到数据回改）；
   - 召回运行态存储（独立表 `ao_recall_config_audit` / `ao_recall_anomaly_ruling` / `ao_recall_gate_token` / `ao_recall_batch` / `ao_recall_approval` / `ao_recall_review` / `ao_recall_sequence`），支持可选 `upstream_ref` 透传；
   - 8 类 Fail-Closed 门禁与 `PII_LEAK_BLOCKED`（11 位与分隔手机号拦截、纯小数 `0.13800138000` 不误报）。
2. `packages/ao-core/src/index.ts` 导出召回模块公开 API。
3. 完整 TDD 测试：门禁与边界（`guards.test.ts`）、DKA `14-03` `C01–C13` 合成对账（`dka-c01-c13.test.ts`）、协议硬锁与 `recall-restore-request/1` Python HMAC 逐字节互验（`hard-lock-and-export.test.ts`）。

## 2. 允许修改路径与不做事项

- 允许修改：`packages/ao-core/src/recall/`、`packages/ao-core/src/index.ts`、`openspec/changes/recall-pilot-r1/`。
- 不做与禁止：`packages/ao-core/src/m1`–`m7`、`packages/ao-core/src/fail-closed.ts`、`packages/ao-core/src/runtime/ledgers.ts`、`packages/ao-host`、`apps/ao-workbench` 零改动；MCP 工具（R2）、终审页 UI（R3）、WorkBuddy/Aurora 联调（R4/R4b）与真实数据（R5）不在本单。
