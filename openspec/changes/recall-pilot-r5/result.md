# Issue #39（recall-pilot-r5）交付与验证结果记录

> 脱敏声明：依据仓库硬约束 #1 与 `RH-GOV-01`，本文档仅记录结构口径、错误码、通过/拦截比率与脱敏门禁结论，**严禁写入任何真实门店编码、会员数量、`member_key`、手机号、真实批次/票据号或参考表业务数值**。严格区分「工程与本机单测」「MacBook 受控真 DuckDB / 真实快照测试」「独立复核」「WorkBuddy `5.13.1` 实机 GUI 对话」「Git 交付」。

## 分项结论总览

| 维度 | 状态 | 摘要 |
|---|---|---|
| 工程检查与 Mac mini 全仓验证 | **`PASS`** | 最终编辑后 `pnpm typecheck`、`pnpm build`、`pnpm test`（90 文件，2175 通过 \| 3 跳过）、`pnpm check:sdk-boundary`、`pnpm smoke`、`verify_repository_boundary.py`、`compileall` 与 `.d.ts` 洁净扫描全部通过；禁触区 0 改动 |
| MacBook 真 DuckDB 合成 Parquet 对照测试（最终代码） | **`PASS`** | `AO_DUCKDB_PYTHON=/usr/bin/python3` 运行 `recall-parquet-adapter.test.ts` **4 / 4 通过（0 跳过）**：L1/L2/异常候选 1:1 零差异、`FIRST_ORDER_CONFLICT_BLOCKED` / 缺列毒丸、跨店筛选 `ANOMALY_UNCONFIRMED` 及 L4 跨店复购 `review_outcomes` 全通 |
| MacBook 受控真实快照 E2E + L1 对账 + DDA 还原闭环 | **`PASS`** | `SNAP-202611-001` 与参考《会员来源全周期表》（11 月 × 38 列）完成全量 **418 格**只读对账（**416 / 418** 格零差异精确一致）；方案 A 毒丸、`FIRST_ORDER_CONFLICT_BLOCKED`、干净窗口 L1、L2、异常、双门店 127.0.0.1 签核导出及 DDA `recall_restore.py --verify-roundtrip` 全链路通过并已彻底清理临时产物 |
| 独立 SDD·TDD 复核 | **`PASS`** | 一轮 `03e6e553` `FAIL` 后全部 P0/P1/P2 收口，二轮 `057d519c` 核验 **`PASS`**，详见 [review.md](./review.md) |
| WorkBuddy `5.13.1` 实机 GUI 对话测试 | **`PASS`（用户实机验证）** | 用户于 MacBook WorkBuddy `5.13.1` 实机跑通：真实快照元数据 + DKA 规则查询、固定起点 `2024-01` 命中 `FIRST_ORDER_CONFLICT_BLOCKED`、起点 `2026-03` 干净 L1、`B0–B4` 存量池与临界流失预警、高频异常保守默认、`roi` 触发 `CAPABILITY_GAP_BLOCKED`、L3 `preview` → `issue` 双门店工单、未审批导出被 `RECALL_APPROVAL_REQUIRED` 拦截，以及内置侧边浏览器正常打开 `http://127.0.0.1:18799/decisions/...` 终审页并绑定本机签核账户 |
| Git 交付（Commit / PR / 合入 / 三端拉齐 / 关单） | **`PASS`（已授权执行）** | 用户已确认实机验收无误并授权提交 `feat/issue-39-recall-r5-real-snapshot-adapter`、PR 合入 `main`、三端拉齐并将 WorkBuddy `mcp.json` 切回正式仓库构建产物后关闭 #39 |

---

## 变更清单

- `openspec/changes/recall-pilot-r5/{spec.md,review.md,result.md}`：R5 规格、两轮独立复核记录与脱敏结果台账
- `packages/ao-mcp/src/runtime/recall-parquet-adapter.ts`：只读 Parquet 快照适配器（`resolveSnapshotsDir` / `readSnapshotManifest` / `createParquetRecallAdapter`，全参数化 stdin + DuckDB 查询，严格方案 A 阻断）
- `packages/ao-mcp/src/runtime/recall-parquet-adapter.test.ts`：路径安全（含非 Git `cwd=$HOME` / `tmpdir`）、manifest 门禁、Mock 链路、真 DuckDB 合成 Parquet L1/L2/L4/毒丸对照测试
- `packages/ao-mcp/src/runtime/recall-delivery.ts`：对齐多级缺失祖先路径的 `deepestExistingAncestor` 解析与仓库边界共享复用（修复 `cwd=$HOME` 误判）
- `packages/ao-mcp/src/runtime/{recall-tools.ts,server.ts,tools.ts}` & `packages/ao-mcp/src/upstream/recall-tools.ts` & `packages/ao-mcp/src/index.ts`：按 `AO_RECALL_SNAPSHOTS_DIR` 路由真实 Parquet 快照，未配置时保持原有合成链路不变

---

## 实测证据摘要（已脱敏）

### 1. L1 全周期矩阵对账与方案 A 门禁实测（MacBook，只读）

- **上游快照元信息**：`dda_get_member_snapshot_meta` 返回 `source: "real"`、`snapshot_id: "SNAP-202611-001"`、`quality_passed: true`、`coverage_min_month: "2024-01"`、`coverage_max_month: "2026-11"`。
- **418 格口径对账（`2026-01..2026-11` × 38 列）**：
  - **416 / 418 格（99.52%）零差异精确一致**；
  - 仅 2 格差 `-1`：均集中在 `2026-08` 行的「当月纯新客」与「当月合计」列，与 `SNAP-202611-001/manifest.json` 质检明细记录的 `len11_start1_not_strict: 1`（1 例非严格规范手机号被上游 DDA 清洗拦截）完全吻合。
- **方案 A 严格首单护栏实测**：
  - 按 `start_month: "2024-01"` 查询历史首单冲突月（含 `2026-04`、`2026-06..2026-11`）时，命中上游首单月缺活跃行极少量边界记录（单月 1–2 例），适配器严格按冻结 DKA C02 阻断返回 `FIRST_ORDER_CONFLICT_BLOCKED`（零 `member_key` 泄露）；
  - 切换 `start_month: "2026-03"`、`analysis_months: ["2026-11"]` 时零冲突通过，来源行恒等式校验为 `true`。

### 2. 受控全链路闭环与 DDA 加密还原往返校验（MacBook）

- **指标白名单拦截**：`requested_metrics: ["roi"]` 触发 `CAPABILITY_GAP_BLOCKED`。
- **L2 与异常候选审查**：选取 2 个满足无未确认高频异常且人数受控的门店执行 `ao_recall_anomaly_review` 与 `ao_recall_dormant_pool`，5 桶存量池与分档返回正常，零 PII 泄露。
- **L3 签发 → 终审页批准 → 签名导出 → DDA 加密还原**：
  - `preview` → `issue` 生成 2 份门店工单与一次性签核票据 → `127.0.0.1` 终审页读取本机账户签核批准 → `export` 生成 2 份仓库外 `.export-request.json`（由 `/Users/huangbo/.ao/secrets/recall_request_hmac.bin` 签名）及 Aurora 交付包；
  - 校验实验组导出的全部 `member_key` 与运行态库对照组 `control_member_keys` 严格互斥（交集为空）；
  - 调用 `/Users/huangbo/Dev/Domain-Data-Assets/scripts/recall_restore.py restore --verify-roundtrip` 还原两份请求文件均返回 `result: "ACCEPTED"`、`member_key_count === treatment_count`、`roundtrip: "PASS"`；测试用 `/tmp/ao-r5-out`、`/tmp/ao-r5-restore` 与临时脚本均已 `rm -rf` 彻底清理并核验不存在。

### 3. MacBook WorkBuddy `5.13.1` 实机环境与三端同步切换

- **暂态与切换**：验收期间不污染 MacBook Git 主仓，使用 `/Users/huangbo/.ao/r5-pilot/stage` 承载测试 Build；PR 合入 `main` 且 MacBook `git pull --ff-only` + `pnpm build` 后，将 `/Users/huangbo/.workbuddy/mcp.json`（原配置备份于 `.bak-r5`）与 `127.0.0.1:18799` 终审页服务切回正式仓库 `/Users/huangbo/Dev/Audience-Operation-Workspace/packages/*/dist/`，并移除暂态 `/Users/huangbo/.ao/r5-pilot/stage`。
- **MCP 接入**：`ao-upstream-readonly`（9 工具，实测返回 `real:SNAP-202611-001`）与 `ao-runtime`（13 工具）。
- **终审页服务**：`http://127.0.0.1:18799/health` 返回 `{"ok":true,"service":"ao-recall-decision","host":"127.0.0.1"}`（绑定 `/Users/huangbo/.ao/r5-pilot/ao-runtime.sqlite`）。
