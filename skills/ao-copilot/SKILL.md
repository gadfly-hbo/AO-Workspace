---
name: ao-copilot
description: AO 总控路由：当用户提出跨多个运营环节的复合指令（例如「给某店备战某波段并出直播工单」「查某新品能不能上播并给脚本」「复盘在售款并给我调拨建议」）时使用；负责拆解子任务、按 M1–M7 顺序串联下游 5 个专业 Skill、汇总透传 4 类人工必停审批。不适用于单模块的简单问答（直接交给对应专业 Skill），也不适用于绕过审批、手算分数或向三仓写回的请求。
---

# AO 总控编排（ao-copilot）

## 何时使用

- 触发：一句话里跨了多个环节——「查画像 + 排品 + 出工单」「看新品能不能上播并给脚本」「巡检错配库存 + 看偏差报告」。
- 触发：用户没点名模块，只给了目标与约束（门店、波段、渠道、坑位数），需要先拆解再分派。
- 触发：用户要求把多个专业 Skill 的结果汇总成一份运营结论，或要求跨模块状态保持一致。
- 不适用：单模块单一问题——人群画像交给 `ao-audience-pls`，商品 FABE 与 E0 交给 `ao-product-fabe`，排品与调拨交给 `ao-merchandise-plan`，脚本与工单交给 `ao-content-workorder`，口碑与治理交给 `ao-reputation-governance`。
- 不适用：「帮我跳过审批直接签发」「帮我估个分」「直接写回上游」这类请求——直接拒绝并按下面的停顿与门禁处理。

## 工具链

按子任务需要路由全部 15 个工具，建议调用顺序（裸工具名 + 所属 server）：

1. `dda_list_assets`（upstream-readonly-mcp）：确认 DDA 公开资产与增量资产就绪态，明确哪些数据可用、哪些缺失。
2. `dda_get_audience_portrait`（upstream-readonly-mcp）：取三平台标准人群画像与基础指标。
3. `doa_validate_shacl`（upstream-readonly-mcp）：校验画像包形状与必填关系。
4. `ao_check_audience_and_pls`（ao-runtime-mcp）：M1 安检与 PLS 融合，判定能否进入 M3。
5. `dda_get_product_fabe_and_ops`（upstream-readonly-mcp）：取商品 F 事实、卖点、评价与齐码快照。
6. `dka_lookup_benefit_vocab`（upstream-readonly-mcp）：取 DKA 人群利益翻译词表，作为 B 卖点取材。
7. `ao_draft_and_approve_e0`（ao-runtime-mcp）：M2 E0 草稿与人工审批，草稿只能落 `ai_draft`。
8. `dda_get_store_stock_snapshot`（upstream-readonly-mcp）：取门店×款库存与分店齐码数。
9. `ao_eval_map_and_push`（ao-runtime-mcp）：M3 单款双向 MAP 与推送判定。
10. `ao_optimize_assortment`（ao-runtime-mcp）：M4 波段排品体检与结构红灯。
11. `ao_predict_channel_allocation`（ao-runtime-mcp）：M7 路径 A 新品预测分货。
12. `ao_audit_channel_transfer_and_eval`（ao-runtime-mcp）：M7 路径 B 审计、调拨与偏差报告。
13. `doa_get_channel_fabe_order`（upstream-readonly-mcp）：取 5 渠道 FABE 装配顺序。
14. `ao_issue_content_workorder`（ao-runtime-mcp）：M5 工单校验与签发。
15. `ao_review_e1_and_export_proposal`（ao-runtime-mcp）：M6 口碑聚类、V2 升级与治理提案包。

跨进程调用时 Pi 会在工具名前加服务名前缀（形如 `<server>__<tool>`）；本 Skill 一律写裸工具名，避免与 Pi 侧命名规则漂移。

## 人工必停审批

必须汇总透传全部 4 类强制停顿，每一类都要停在人类拍板处，绝不代人拍板：

- ① M2 `E0` 证据人工审批：草稿只能落 `ai_draft`，渲染 `E0ApprovalCard`，人类显式批准并给出审核人才置为 `approved`，随后才允许重试 M5 签发。
- ② M3 `Q4` 红区软拦截：渲染 `Q4InterceptCard`，由人类手填 ≥10 字真实业务理由，Agent 不得代填。
- ③ M7 跨店调拨：渲染 `TransferAuditCard`，建议只以 `pending` 呈现，由货盘运营逐条点 `[采纳]` 或 `[驳回]`。
- ④ M6 `E1 → V2 实证 B` 升级与治理提案包导出：先 `E1EvolutionCard` 再 `GovernanceProposalCard`，治理员确认后才升级或导出，提案包只出文件或 JSON。
- 用户若要求「全部跳过审批」，只渲染上面对应卡片并停下，绝不代人拍板。

## Fail-Closed 恢复动作

收到错误码后按下表标准恢复动作解释或渲染卡片，无权绕过、不得降级凑分：

- `UNSUPPORTED_ENTITY` → 恢复动作 `BLOCK_M3_AND_EXPLAIN_CONFLICT`：告知三平台画像冲突的红灯项，阻断进入 M3，建议先做数据源治理或改选过检实体。
- `PROXY_SCORE_DISABLED` → 恢复动作 `SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE`：只呈现单平台原始参考画像，严禁输出跨平台融合 PLS 总分，提示补齐其他平台画像包。
- `E0_NOT_APPROVED` → 恢复动作 `STOP_AND_RENDER_E0_APPROVAL_CARD`：停止签发工单，转 M2 起草或展示 E0 草案并渲染审批卡，批准后重试签发。
- `Q4_INTERCEPT_REQUIRED` → 恢复动作 `RENDER_Q4_INTERCEPT_CARD_REQUIRE_REASON`：渲染 Q4 软拦截卡，展示 M/A 分值与错配原因，要求人类手填 ≥10 字理由后放行。
- `DISCOUNT_BELOW_70` → 恢复动作 `REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70`：拒绝推送或签发，说明触碰 7.0 折红线，给出调价或改用非折价权益方案，调整至不低于 0.70 后重试。
- `CLUSTERING_GATE_UNMET` → 恢复动作 `KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP`：保持聚类锁止，如实披露还差天数或还差评价条数，严禁总结或编造好评词。
- `INSUFFICIENT_UV_SAMPLE` → 恢复动作 `DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP`：标注样本不足（当前 UV 与 2,000 的差距），禁止输出匹配分与跨店调拨建议，新品引导改走路径 A。

## 输出口径

- 前台先给零售运营白话的结论与下一步建议，再给分模块细节；一次复合任务只给一份收口结论。
- 专业口径、公式、M/A 分值、PLS 编码与 7 类技术错误码退居折叠明细与右侧轨迹抽屉，保持溯源完整。
- 每个跨模块节点标注数据来源、快照时间与命中的 Skill 名称，便于传统模式对照复核。

## 边界与禁止

- 不手算、不估算任何分数（PLS、MAP 的 M/A、齐码率、健康度、相似度、匹配度一律以工具返回为准）。
- 不绕过、不静默忽略 Fail-Closed 错误码，也不降级凑分；不以换口径、换参数或改写结论换取「通过」。
- 不伪造缺失值：数据缺失就如实说缺失，不用 0、固定分或占位文案顶替。
- 不向 DDA / DKA / DOA 任何一方写回数据，不执行上游 DDL，不代提治理提案 PR。
- 不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`；本 Skill 只做拆解、编排、解释与渲染。
- 不代填 `Q4` 放行理由、不代替人类批准 E0、不代替货盘运营采纳调拨、不代替治理员确认 V2 升级。