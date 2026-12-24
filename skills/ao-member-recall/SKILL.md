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

只允许编排以下老客召回专用 MCP 工具（以及配套的只读快照/规则/门店检索入口），**并在需要显式复核时仅限针对召回 4 个专用 Shape 调用 `doa_validate_shacl`**（6 个 `ao_recall_*` 运行态工具与交付包导出已内置自动 DOA SHACL 门禁校验，默认由工具自动留痕于 HTML 报告折叠区）：

1. `dda_get_member_snapshot_meta`（`upstream-readonly-mcp`）：只读获取锁定快照元数据、时间覆盖区间、质量开关与 `declared_gaps` 缺口列表。
2. `dda_search_stores`（`upstream-readonly-mcp`）：只读按省/市/区/关键词或编码检索 DDA 快照门店清单（**当用户按城市/省份找店而未给出 `store_codes` 时必须优先调用本工具**；若快照包含公开 `dim_shop.parquet` 工具会标注 `geo_match_mode: "standard_geo"`，若尚未提供则降级名称检索并标注 `geo_match_mode: "name_keyword_fallback"` 与 `manual_review_required: true`；**向运营展示时须将这些状态翻译为白话确认，不可直接抛给运营英文标记**）。
3. `dka_get_recall_rules`（`upstream-readonly-mcp`）：只读获取 DKA 召回口径卡（四锚点版本、D4 边界 `R=24→13-24M` / `R>=25→24M+`、默认异常阈值 `11`、动态样本量阈值）。**当需要解释口径定义或边界差异（如「近 3 个月活跃」与「90 天无购买沉睡」差异等）时，必须优先传入 `include_card_excerpt: true` 与 `section_query` 只读检索原文章节摘录，再用通俗白话转述，不得绕过 MCP 直读宿主磁盘文件**。
4. `ao_recall_origin_matrix`（`ao-runtime-mcp`）：L1 老客月活来源矩阵（新老客构成及历史回流月分布）。
5. `ao_recall_dormant_pool`（`ao-runtime-mcp`）：L2 沉睡存量池、两档分层、临界流失预警及月度自然回流率。
6. `ao_recall_diagnosis_report`（`ao-runtime-mcp`）：**生成 L1+L2 门店经营诊断自包含 HTML 报告（当用户查询门店某月会员诊断或需要可读经营报告时优先调用）**；仅接收查询参数，内部确定性计算新老客、沉睡结构与重点门店预警，返回白话结论与本机预览链接 `report_url`（以及隔离交付路径 `report_html_path`）。
7. `ao_recall_anomaly_review`（`ao-runtime-mcp`）：只读 `list` 高频异常候选号；一期采用保守默认（不剔除任何候选号），无任何审批或改阈值写动作。
8. `ao_recall_issue_batch`（`ao-runtime-mcp`）：按顺序执行三步闭环：
   - `preview`：预览圈选并留出 `>= 20%` 对比观察组；
   - `issue`：签发 `RC-` 草稿工单。**002 日常运营名单流程**仅返回无票据本机终审导航链接 `decision_nav_url`（`http://127.0.0.1:<port>/batches/<batch_id>`），预览凭证与随机分组 `seed` 均由 AO 本机进程生成与托管（`credential_custody: "local_process_session"`），**严禁展示旧含票链接（如 `/decisions/TKT-...`），严禁要求模型或用户传入/转述 `gate_token` 或 `seed`**；其他既有非 002 兼容入口仍兼容沿用 `decision_url`（`http://127.0.0.1:...`）；
   - `export`：仅在终审页批准后且原 AO 本机会话有效期限内调用，生成仓库外仅含计划触达/实验组名单的导出请求文件及隔离交付包（含 `-report.html`、`-report.md`、`-manifest.json` 与 `report_url`）。002 日常模式严禁模型传入 `gate_token`；已批准仅代表审批结果，不承诺过期或进程丢失后可交付。
9. `ao_recall_review_batch`（`ao-runtime-mcp`）：L4 次月复盘与增量评估。**正式执行复盘（`action: "run"`，默认）时约定传入 `include_delivery_pack: true`**，生成 `-review-report.html` 经营报告与 `report_url`，并锁定结论；**如需只读查看已锁定复盘或按需补出交付包，使用 `action: "get"`（绝不覆盖原结论）**。
10. `doa_validate_shacl`（`upstream-readonly-mcp`，**仅限召回 4 Shape**）：按需显式复核时仅限传入 `MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`，**严禁用于 M1–M7 旧 Shape（`AudiencePLS`、`ProductFABE`、`ChannelFabeOrder`）**；5/6 个运行态工具会自动校验并携带 `doa_shacl_validated` / `doa_shacl_source` 内部留痕。

### 可选两行交接解析与参数回显确认规则

- **两行交接解析（可选）**：当用户输入顶部包含 `# {taskCode} · {任务名}` 与 `交接 {handoffSequence} · 已保存说明书 v{briefVersion}` 时，提取 `upstream_ref` 并在调用 `issue` 或 `review` 时透传；未提供上述头部时省略，不得强行索要。
- **参数回显确认（白话清晰）**：在执行 `preview` / `issue` 之前，或查店发现闭店/未匹配省市风险时，**先用简短运营白话向用户确认业务参数**（门店范围、统计月份、目标沉睡档位、对比观察组比例），不在默认确认表里堆砌技术参数名。

## 人工必停审批

本 Skill 遵守**双入口隔离与协议硬锁**，Agent 永远不得、也无法替人审批：

1. 工具集中已硬移除 `approve`、`confirm`、`keep`、`revoke`、`set_threshold` 动作；严禁在参数中试探或伪造上述字段，也严禁即使用户在对话里催促「直接同意并导出」时试图绕过门禁。
2. 每次 `ao_recall_issue_batch(action: "issue")` 成功生成 `RC-` 工单草稿后：
   - **002 日常运营名单流程**：必须向使用者原样展示实际返回的无票据本机回环导航链接 **`decision_nav_url`**（`http://127.0.0.1:<port>/batches/<batch_id>`），清晰说明实验组人数、对照组预留人数与各门店工单号，并提示：**「请打开上方本机终审页链接核对并决定批准或驳回；批准仅完成审批记录，实际导出须在原会话有效期限内实时校验。」** 严禁展示旧含票链接，严禁要求模型或用户传入或转述 `gate_token` 或 `seed`。
   - **其他既有非 002 兼容入口**：兼容原样展示 `decision_url`（`http://127.0.0.1:...`）。
3. 若用户在终审页点击**驳回**（工单进入 `rejected` 终态），Agent 必须**立即停顿并如实告知驳回原因**，严禁自动重试 `export`、严禁擅自修改参数重签。
4. 如用户未在终审页签核即直接要求导出，须实调或依据 `RECALL_APPROVAL_REQUIRED` 如实拒绝并再次引导打开本机终审链接（002 日常用 `decision_nav_url`，非 002 兼容入口用 `decision_url`）。
5. **凭证过期或进程重启停核**：002 日常批次以从预览起算的实际有效截止时刻为准；若已超过截止时刻或因进程重启导致本机进程托管凭证丢失，已建批次将完整保全，Agent 必须**停核提示**，严禁自动重建批次、重复交付，**严禁声称“重新预览可以恢复旧批次”**。

## Fail-Closed 恢复动作

遇到任一内核或上游门禁阻断时，不得估算、不得补零伪装、不得绕过；直接按以下标准恢复动作停顿并向用户说明运营白话原因：

- `UPSTREAM_QUALITY_BLOCKED` → `STOP_AND_SHOW_SNAPSHOT_QUALITY`：快照未发布或质量校验未通过，立即停顿并如实展示快照 ID 与质检失败项，严禁估算人数或继续圈选。
- `COVERAGE_INSUFFICIENT` → `PROMPT_ADJUST_START_MONTH_OR_MARK_PENDING`：历史月覆盖不足（如无法完整识别目标周期桶或 `2026-01` 前 `R>=25` 受限），提示调整分析起算月或标注待核/受限披露。
- `ANOMALY_UNCONFIRMED` → `STOP_AND_REQUIRE_HUMAN_ANOMALY_REVIEW`：高频异常号存在未裁定或阻塞项，停顿说明候选情况（一期只读保守保留，不可越权剔除）。
- `RECALL_APPROVAL_REQUIRED` → `STOP_AND_OPEN_DECISION_PAGE`：尚未通过本机终审页人工签核（或参数摘要变化需重签），停顿并再次附上本机终审链接（002 日常用 `decision_nav_url`；其他既有非 002 兼容入口用 `decision_url`）。
- `HOLDOUT_CONTACT_FORBIDDEN` → `REJECT_HOLDOUT_CONTACT_OR_ALTERATION`：严禁接触对照组、混入导出文件或调小 `20%` 对照组比例，立即拒绝并保持原比例。
- `PII_LEAK_BLOCKED` → `REJECT_AND_REDACT_PII`：拦截任何真实/合成 `mk_` / `SYN-` 会员键、会员明细与手机号外泄，拒绝透传并提示脱敏。
- `REVIEW_SNAPSHOT_NOT_READY` → `WAIT_FOR_NEXT_MONTH_SNAPSHOT`：次月复盘观察快照尚未覆盖至 `T+1` 月或质量未过，必须停顿等待次月快照就绪，严禁推算回流增量。
- `CAPABILITY_GAP_BLOCKED` → `STOP_AND_DISCLOSE_CAPABILITY_GAPS`：当用户追问交易金额、客单价、退款冲销或发券 ROI 等未覆盖缺口指标时，触发缺口门禁并明确披露当前能力缺口，绝不编造金额。
- `DOA_SHACL_VALIDATION_FAILED`：当 `DOA_ROOT` 形状文件损坏/缺失，或运行态出参与交付清单未通过 DOA SHACL 本体校验时立即 Fail-Closed 阻断，必须停顿并如实披露违规 `shape_id` 与脱敏诊断信息（零 `member_key` / 手机号），严禁静默回退或绕过继续输出。

## 输出口径

1. **固定三段式回复结构（主对话禁止堆砌英文技术黑话）**：
   - **第一段 · 一句话结论与行动建议**：用门店运营人话直接给出核心发现、重点门店与下一步可执行选择；
   - **第二段 · 运营白话关键数字/清单**：全部使用中文业务术语展示（严格执行下表映射），省略英文协议键名；
   - **第三段 · 经营报告预览入口**：当工具返回了 `report_url` / `report_html_path` 时，原样附上本机可点击预览链接（如 `http://127.0.0.1:18799/reports/...`）与简短引导（「可点击链接在右侧查看完整可视化经营报告，全部技术口径留痕已折叠收在报告底部」）。
2. **中英文术语白话映射表（运营主屏强制遵循）**：
   - `pure_new` → **首次消费新客**；`pre_start_history` → **历史回流老客**；
   - `B0` / `B1` / `B2` / `B3` / `B4` → **近 3 个月活跃** / **4–6 个月预警** / **7–12 个月浅沉睡** / **13–24 个月深沉睡** / **2 年以上超长沉默**；
   - `treatment` / `control` / `holdout_ratio` → **计划触达名单** / **对比观察组** / **观察组预留比例**；
   - `high_freq_active` / `other_member` → **高频核心客** / **普通会员**；
   - `decision_grade` + `statistically_significant === true` → **样本充足且效果明确**；
   - `decision_grade` + `statistically_significant === false` → **样本充足但差异尚不明显，建议暂不扩大投入**；
   - `exploratory` / `insufficient_sample` → **样本偏少，仅供试跑观察**；
   - `manual_review_required` → 温和提示「另有部分历史门店暂未关联到省市标签，如有明确门店清单可发我核对」。
3. **技术溯源默认退居二线**：
   - 默认回复**不主动输出** `ao_recall_*` 工具名、`standard_geo`、`doa_shacl_validated`、`PublicPayloadNoPII`、`run_id`、`gate_token`、`summary_digest`、`params_digest`、`pending_review_count`、`data_readiness`、`decision_grade`、`lift_pp` 等技术字段——这些字段统一留在 HTML 报告底部默认折叠的 `<details>` 技术溯源区。
   - 仅当用户**明确追问**“查看技术细节 / 溯源指纹 / 校验状态 / 口径原文”时，再在对话中展开相应技术留痕。
4. **受控指标白名单与零值展示约定（内部约束，展示需转白话）**：
   - 工具调用与统计仅限使用 5 项受控白名单指标：`member_count`、`recall_rate`、`incremental_recall_rate`、`returned_member_count`、`prior_pool_count`（向运营汇报时按上表转译为中文白话人数与回流率，严禁推算金额与 ROI）；
   - JSON 载荷省略 `count=0` 来源列，报告与汇总呈现按需补显示 `0` 并保持分母一致；对无实际发券/触达的历史月空跑回测须用通俗语言说明其仅作试算验证、随机波动不代表真实投放效果。

## 边界与禁止

- **严禁调用任何 M1–M7 业务工具与 M1–M7 旧 Shape**：不得调用画像、FABE、排品、内容工单、口碑审计或准确度校准等 M1–M7 工具；`doa_validate_shacl` 在本 Skill 下仅限召回 4 个专用 Shape（`MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`），严禁传入 M1–M7 旧 Shape（`AudiencePLS`、`ProductFABE`、`ChannelFabeOrder`）。
- **严禁将审批写路径放入对话**：严禁编造或替人调用 `approve` / `confirm` / `keep` / `revoke` / `set_threshold`，也不得向终审页接口伪造提交。
- **严禁改动上游或运行参数**：不得修改工具参数篡改后复用旧 `gate_token` 导出，不得取消或缩小对照组，不得将导出请求文件（含 `member_key`）误指认为交付包导入外部系统。
- **严禁绕过 MCP 直读宿主磁盘 `DKA_ROOT` / `DOA_ROOT` 知识或本体文件**：解释口径定义、分桶边界与 90 天沉睡等口径差异时，一律经 `dka_get_recall_rules`（`include_card_excerpt: true`、`section_query`）只读检索受控摘录；不得动用宿主文件读取或命令行直接翻看磁盘卡片原文。
- **严禁使用本地 Shell / Python / DuckDB 直接读取 DDA `.parquet` 或 `.duckdb` 文件**：按城市、省份、区县或门店名称找店一律经 `dda_search_stores` 只读检索，不得绕开 MCP 扫描本地快照数据目录或自行编写 DuckDB SQL（以免绕过零 PII 护栏与口径降级披露）。
- **严禁会员明细与手机号进对话**：所有工具仅返回聚合人数与文件路径，严禁向大模型或对话框索取/回显会员清单与手机号。
- **宿主与外部系统无关**：Skill 逻辑严格通过标准 MCP 工具与可选 `upstream_ref` 契约工作，不耦合任何具体宿主私有特性或外部任务系统内部数据库与接口。
