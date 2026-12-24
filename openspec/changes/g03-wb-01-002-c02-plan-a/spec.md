# G03-WB-01/002-C02 方案 A · 专用一次性隔离预览候选规格

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- **工单编号**：`G03-WB-01/002-C02`（方案 A 正式实施单，2026-12-23）
- **状态**：未激活候选（`inactive`）；真实读包次数为 `0`；原停步记录 `~/.ao/g03-wb-01-002-c02/work-order-record.json` 保持未改动。
- **基线**：`g03-wb-01-002-daily-full-entry-v8`（候选 `d448b22f…`，发布 `7d4c36f8…`，RELEASE `c5643f21…`），工作树 `<HOME>/Dev/Worktrees/g03-wb-01-002-full-recovery`（分支 `codex/g03-wb-01-002-full-recovery`）。

## 1. 核心设计

1. **独立用途与验签隔离**：
   - 新增 `@ao/core` `c02-isolated-preview.ts` 与专用 `C02IsolatedPreviewBinding`（`binding_kind: "c02_isolated_preview_v1"`，`daily_use: false`，`reusable: false`）。
   - 仅固化 DAPM 公开验签公钥 `PINNED_C02_TRUSTED_ISSUERS`（`dapm-g03-wb-01-002-c02` / `c02-fa4d9cf72718f3ad`，PEM SHA-256 `fa4d9cf72718f3ad441c126b6fb7405ca8cec513e83fc8171d849f58ab0cdf14`）。
   - `PINNED_DAILY_TRUSTED_ISSUERS` 保持空数组 `[]`；日常、合成与旧 A/B 验收入口均不可加载 C02 资格，C02 入口亦不可加载日常/合成/旧 A/B 资格。
2. **权限上限与不可复用控制**：
   - 专用入口 `recall-c02-preview-mcp.js` 仅注册 `dda_get_member_snapshot_meta`、`dka_get_recall_rules`、`ao_recall_issue_batch`（严格限定 `action="preview"`）；其余工具经 `hiddenDenyTool` 硬隐藏拒绝。
   - 内核层 `issueRecallBatch`、`recordHumanBatchDecision`、`exportRecallBatch`、`reviewRecallBatch` 均显式硬拒任何含 `c02_preview_binding` 的请求或批次。
   - 首次真实读包前经 `claimC02SingleExecution`（`O_CREAT | O_EXCL`, `0600`）原子创建独立消费记录 `c02-consumption-state.json`（不改写原 `work-order-record.json`）；唯一一次 `preview` 前调用 `recordC02PreviewStart` 预占计数；任何退出/异常均调用 `closeC02Execution` 永久关闭权限。
   - 隔离撤回账本 `c02-revocation-state.json` 必须经受控 CLI `recall-c02-init-state.js` 首次初始化；缺失账本、缺失本条记录或曾被撤回一律拒绝且绝不自动补建。
3. **参数锁定与 11 月严格截期**：
   - 严格锁定 `SNAP-202611-002`、`2026-10`、单分段 `bucket="B2"`（`R ∈ [7, 12]`）、`activity_tier="all"`、`holdout_ratio=0.20`（按原分层向上取整）。
   - `fetch_segment_members` 在传入 `max_observation_month="2026-10"` 时仅读取 `stat_month <= '2026-10'` 的月活记录，核验 `(member_key, stat_month)` 与 `dim.member_key` 唯一性，按截至 10 月最近活跃月的唯一非空 `service_store_code` 归店，禁用 `dim.latest_service_store_code` 且禁止提前按未截期档案筛店。
   - 支持 DDA `001` 继承文件名与 `SHA256SUMS` 四项校验。
4. **脱敏输出与零有效剔除依据**：
   - `ao_recall_issue_batch`（`preview`）返回输出剥离 `gate_token`（记 `gate_token_redacted: true`），将 `store_code` 转为 `store_code_sha256`，附隔离库五表行数校验（`ao_recall_gate_token=1`，其余业务表均为 `0`）。
   - 临时空排除依据 `c02-exclusion-basis.json` 强绑定 C01 摘要 `7cc32f5a…`（`2026-12-23T21:42:33+08:00`）、用户确认系统外无须剔除、`effective_exclusion_count=0`、`rulings=[]` 与空数组摘要 `4f53cda1…`。

## 2. 验证与签发准备

- 合成验证：真实 DuckDB + `001` 继承文件名 Parquet + `11 月跨店换店` + B2 边界 `6/7/12/13` + `11 → 8/3` 向上取整 + 全部拒绝负例。
- 未激活签发请求模板：`config/c02-issuance-request.template.json`（未签名、非运行，待 DAPM 核收并绑定原匿名单店私有摘要后签发）。
