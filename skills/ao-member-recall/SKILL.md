---
name: ao-member-recall
description: 老客召回分析、圈选发单、本机人工终审引导与次月增量复盘编排：当用户要求查看老客来源盘子、沉睡存量池、圈选门店分组并生成 RC 召回工单与导出请求文件，或贴入任务交接说明书要求执行 T1 派单 / T2 次月复盘时使用；支持回显确认参数与输出 127.0.0.1 终审链接。不适用于 M1–M7 货品企划、人群画像 PLS 安检、商品 FABE 卖点、波段排品、内容工单与口碑复盘任务。
---

# 老客召回运营编排（ao-member-recall）

## 何时使用

- 触发：用户要求分析某统计月老客月活来源矩阵、查看 `B1–B4` 沉睡存量与流失预警（3/6/12 个月临界预警、两档分层「高频高活 / 其他会员」）。
- 触发：用户要求按门店 × 沉睡桶 × 活跃度分层预览老客召回批次、预留 `20%` 对照组、签发 `RC-` 工单并获取签核链接，或在终审页批准后导出执行请求文件与交付包。
- 触发：用户贴入包含 `# <taskCode> · <任务名>` 与 `交接 <N> · 已保存说明书 v<M>` 两行交接头的说明书（T1 召回分析与派单，或 T2 引用前序 `batch_id` 的次月复盘与增量）。
- 触发：脱离外部任务管理单独在对话中开展老客召回（此时 `upstream_ref` 省略为 `null`，业务流程完全一致）。
- 不适用：M1 人群画像、M2 商品卖点、M3 货品匹配、M4 波段排品、M5 内容工单、M6/M7 口碑治理与准确度校准（一律不调用 M1–M7 工具）。

## 工具链

只允许编排以下 8 个老客召回专用 MCP 工具（以及配套的只读快照/规则/门店检索入口），**并在需要显式复核时仅限针对召回 4 个专用 Shape 调用 `doa_validate_shacl`**（5 个 `ao_recall_*` 运行态工具与交付包导出已内置自动 DOA SHACL 门禁校验，正常返回时自动携带 `doa_validation` 留痕，含 `doa_shacl_validated`、`doa_shacl_source`: `'real' | 'synthetic'`、`doa_contract_version` 与 `doa_shapes_checked`）：

1. `dda_get_member_snapshot_meta`（`upstream-readonly-mcp`）：只读获取锁定快照元数据、时间覆盖区间、质量开关与 `declared_gaps` 缺口列表。
2. `dda_search_stores`（`upstream-readonly-mcp`）：只读按省/市/区/关键词或编码检索 DDA 快照门店清单（**当用户按城市/省份找店而未给出 `store_codes` 时必须优先调用本工具**；若快照包含公开 `dim_shop.parquet` 则标注 `geo_match_mode: "standard_geo"`，若尚未随包提供则降级聚合名称关键词检索并标注 `geo_match_mode: "name_keyword_fallback"` 与 `manual_review_required: true`，须先通过「参数回显确认」请用户确认候选门店后再传入 `ao_recall_*`）。
3. `dka_get_recall_rules`（`upstream-readonly-mcp`）：只读获取 DKA 召回口径卡（四锚点版本 `12-01-04+v0.2` / `12-01-05+v0.1` / `12-01-06+v0.1` / `14-03+v0.2`、R 边界 `R=24→13-24M` / `R>=25→24M+`、默认异常阈值 `11`、动态样本量阈值）。**当需要解释口径定义或边界差异（如 `0–3M 活跃`、`R` 自然月差、`与既有 90 天购买沉睡的关系`、纯新客双条件、高频治理等）时，必须优先传入 `include_card_excerpt: true` 与 `section_query`（可选 `topic` / `max_chars`）经本工具只读检索原文章节摘录，不得绕过 MCP 直读宿主磁盘文件**。
4. `ao_recall_origin_matrix`（`ao-runtime-mcp`）：L1 老客月活来源矩阵（纯新客 + 回流历史月分布；行合计与占比由内核计算）。
5. `ao_recall_dormant_pool`（`ao-runtime-mcp`）：L2 沉睡存量池、两档分层（`high_freq_active` / `other_member`）、流失预警及月度召回率。
6. `ao_recall_anomaly_review`（`ao-runtime-mcp`）：只读 `list` 高频异常候选号；一期采用保守默认（不剔除任何候选号），无任何审批或改阈值写动作。
7. `ao_recall_issue_batch`（`ao-runtime-mcp`）：按顺序执行三步闭环：
   - `preview`：预览圈选并留出 `20%` 对照组，签发绑定参数的 `run_id` 与一次性门禁凭证 `gate_token`；
   - `issue`：校验凭证并透传可选 `upstream_ref`，生成 `RC-` 草稿与本机终审链接 `decision_url`（`http://127.0.0.1:...`）；
   - `export`：仅在终审页批准后调用，生成仓库外仅含实验组（零手机号、零对照组）的导出请求文件及 `<batch_id>-report.md` / `<batch_id>-manifest.json` 交付包。
8. `ao_recall_review_batch`（`ao-runtime-mcp`）：L4 次月复盘与增量评估。**正式执行复盘（`action: "run"`，默认）时约定传入 `include_delivery_pack: true`**，对比实验组与对照组回流人数/回流率、增量 `lift_pp`、`p_value` / `statistically_significant` 与动态样本分级，锁定结果并生成复盘交付包（可选透传 `upstream_ref` 溯源至 T1）；**如需只读查看已锁定复盘或按需补出交付包，使用 `action: "get"`（绝不覆盖原结论）**。
9. `doa_validate_shacl`（`upstream-readonly-mcp`，**仅限召回 4 Shape**）：按需对单个公开载荷显式调用 DOA SHACL 校验——**只允许传入 `MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`**，**严禁用于 M1–M7 旧 Shape（`AudiencePLS`、`ProductFABE`、`ChannelFabeOrder`）**。

### 可选两行交接解析与参数回显确认规则

- **两行交接解析（可选）**：当用户输入顶部包含 `# {taskCode} · {任务名}`（如 `# T-000001 · 召回分析与派单`）与 `交接 {handoffSequence} · 已保存说明书 v{briefVersion}`（如 `交接 1 · 已保存说明书 v2`）时，提取 `upstream_ref: { taskCode, handoffSequence, briefVersion }`（若正文约定写明 `handoffId`，一并带入）并在调用 `issue` 或 `review` 时透传；未提供上述头部时省略 `upstream_ref`（默认为 `null`），不得强行索要。
- **参数回显确认（含糊必停）**：在执行 `preview` / `issue` 之前，若 Brief 存在缺失或含糊范围（例如未明确 `stat_month`、门店编码 `store_code`、沉睡桶 `B1–B4`、活跃度层级 `high_freq_active / other_member / all` 或使用了「最近/大概/部分门店」等模糊表述），**必须先用清单向用户回显已理解参数与待确认项并停顿等待确认**，严禁自行猜测或默填门店/周期直接下单。

## 人工必停审批

本 Skill 遵守**双入口隔离与协议硬锁**，Agent 永远不得、也无法替人审批：

1. 工具集中已硬移除 `approve`、`confirm`、`keep`、`revoke`、`set_threshold` 动作；严禁在参数中试探或伪造上述字段，也严禁即使用户在对话里催促「直接同意并导出」时试图绕过门禁。
2. 每次 `ao_recall_issue_batch(action: "issue")` 成功生成 `RC-` 工单草稿后，必须向使用者原样展示本机回环 **`decision_url`**（`http://127.0.0.1:...`），清晰说明预计触达人数、对照组预留人数与各门店工单号，并提示：**「请打开上方本机终审页链接核对后点击批准；签核完成后再告诉我继续导出。」**
3. 若用户在终审页点击**驳回**（工单进入 `rejected` 终态），Agent 必须**立即停顿并如实告知驳回原因**，严禁自动重试 `export`、严禁擅自修改参数重签。
4. 如用户未在终审页签核即直接要求导出，须实调或依据 `RECALL_APPROVAL_REQUIRED` 如实拒绝并再次引导点击 `decision_url`。

## Fail-Closed 恢复动作

遇到任一内核或上游门禁阻断时，不得估算、不得补零伪装、不得绕过；直接按以下标准恢复动作停顿并向用户说明运营白话原因：

- `UPSTREAM_QUALITY_BLOCKED` → `STOP_AND_SHOW_SNAPSHOT_QUALITY`：快照未发布或质量校验未通过，立即停顿并如实展示快照 ID 与质检失败项，严禁估算人数或继续圈选。
- `COVERAGE_INSUFFICIENT` → `PROMPT_ADJUST_START_MONTH_OR_MARK_PENDING`：历史月覆盖不足（如无法完整识别目标周期桶或 `2026-01` 前 `R>=25` 受限），提示调整分析起算月或标注待核/受限披露。
- `ANOMALY_UNCONFIRMED` → `STOP_AND_REQUIRE_HUMAN_ANOMALY_REVIEW`：高频异常号存在未裁定或阻塞项，停顿说明候选情况（一期只读保守保留，不可越权剔除）。
- `RECALL_APPROVAL_REQUIRED` → `STOP_AND_OPEN_DECISION_PAGE`：尚未通过本机终审页人工签核（或参数摘要变化需重签），停顿并再次附上 `decision_url`。
- `HOLDOUT_CONTACT_FORBIDDEN` → `REJECT_HOLDOUT_CONTACT_OR_ALTERATION`：严禁接触对照组、混入导出文件或调小 `20%` 对照组比例，立即拒绝并保持原比例。
- `PII_LEAK_BLOCKED` → `REJECT_AND_REDACT_PII`：拦截任何真实/合成 `mk_` / `SYN-` 会员键、会员明细与手机号外泄，拒绝透传并提示脱敏。
- `REVIEW_SNAPSHOT_NOT_READY` → `WAIT_FOR_NEXT_MONTH_SNAPSHOT`：次月复盘观察快照尚未覆盖至 `T+1` 月或质量未过，必须停顿等待次月快照就绪，严禁推算回流增量。
- `CAPABILITY_GAP_BLOCKED` → `STOP_AND_DISCLOSE_CAPABILITY_GAPS`：当用户追问交易金额、客单价、退款冲销或发券 ROI 等未覆盖缺口指标时，触发缺口门禁并明确披露当前能力缺口，绝不编造金额。
- `DOA_SHACL_VALIDATION_FAILED`：当 `DOA_ROOT` 形状文件损坏/缺失，或运行态出参与交付清单未通过 DOA SHACL 本体校验时立即 Fail-Closed 阻断，必须停顿并如实披露违规 `shape_id` 与脱敏诊断信息（零 `member_key` / 手机号），严禁静默回退或绕过继续输出。

## 输出口径

- **受控指标白名单（仅限 5 项）**：一切汇报与复盘仅使用 `member_count`、`recall_rate`、`incremental_recall_rate`、`returned_member_count`、`prior_pool_count`，严禁推算金额与 ROI。
- **L4 样本设计级 vs. 统计显著性边界**：汇报复盘结果时必须直接引用 `treatment_returned`、`control_returned`、`p_value` 与 `statistically_significant`，并明确区分「事前样本量达标（`sample_tier: decision_grade`）」与「事后统计显著（`statistically_significant: true`）」；对 `p >= 0.05` 的微小波动严禁渲染为有效增量，对无实际发券/触达的历史月空跑回测须明示其为 A/A 随机对照组检验。
- **`count=0` 序列化与报告展示约定**：底层工具与交付 JSON 载荷按契约省略 `count=0` 来源列（不塞入 `0/0%` 占位）；面向运营人员的 Markdown 汇总与对话呈现层按需补显示 `0`，同时保持行人数与占比分母一致。
- **运营白话优先 + 溯源可核**：前台用门店白话呈现盘子人数、实验组/对照组安排、门禁状态与交付文件路径（告知批次交付包位于 `AO_RECALL_DELIVERY_DIR` 下的 `<batch_id>-report.md` 与 `<batch_id>-manifest.json`，T2 次月复盘交付包为 `<batch_id>-review-report.md` 与 `<batch_id>-review-manifest.json`，均与含密钥会员清单的 `AO_RECALL_EXPORT_DIR` 物理隔离）；快照 ID、`run_id`、`params_digest`、`summary_digest`、四锚点版本及 DOA SHACL 校验留痕（`doa_validation.doa_shacl_validated` / `doa_shacl_source` / `doa_contract_version`）保持清晰标注以便复核对照。

## 边界与禁止

- **严禁调用任何 M1–M7 业务工具与 M1–M7 旧 Shape**：不得调用画像、FABE、排品、内容工单、口碑审计或准确度校准等 M1–M7 工具；`doa_validate_shacl` 在本 Skill 下仅限召回 4 个专用 Shape（`MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`），严禁传入 M1–M7 旧 Shape（`AudiencePLS`、`ProductFABE`、`ChannelFabeOrder`）。
- **严禁将审批写路径放入对话**：严禁编造或替人调用 `approve` / `confirm` / `keep` / `revoke` / `set_threshold`，也不得向终审页接口伪造提交。
- **严禁改动上游或运行参数**：不得修改工具参数篡改后复用旧 `gate_token` 导出，不得取消或缩小对照组，不得将导出请求文件（含 `member_key`）误指认为交付包导入外部系统。
- **严禁绕过 MCP 直读宿主磁盘 `DKA_ROOT` / `DOA_ROOT` 知识或本体文件**：解释口径定义、分桶边界与 90 天沉睡等口径差异时，一律经 `dka_get_recall_rules`（`include_card_excerpt: true`、`section_query`）只读检索受控摘录；不得动用宿主文件读取或命令行直接翻看磁盘卡片原文。
- **严禁使用本地 Shell / Python / DuckDB 直接读取 DDA `.parquet` 或 `.duckdb` 文件**：按城市、省份、区县或门店名称找店一律经 `dda_search_stores` 只读检索，不得绕开 MCP 扫描本地快照数据目录或自行编写 DuckDB SQL（以免绕过零 PII 护栏与口径降级披露）。
- **严禁会员明细与手机号进对话**：所有工具仅返回聚合人数与文件路径，严禁向大模型或对话框索取/回显会员清单与手机号。
- **宿主与外部系统无关**：Skill 逻辑严格通过标准 MCP 工具与可选 `upstream_ref` 契约工作，不耦合任何具体宿主私有特性或外部任务系统内部数据库与接口。
