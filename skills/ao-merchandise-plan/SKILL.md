---
name: ao-merchandise-plan
description: M3/M4/M7 货渠匹配与分货：当用户做单款人×货 MAP 匹配、20–50 款波段货盘排品体检（门店或直播）、新品预测分货（路径 A），或在售款货渠审计与跨店调拨（路径 B）时使用；负责跑匹配、排品与调拨建议并渲染对应审批卡。不适用于商品建档与 E0 审批、内容脚本与工单签发、口碑聚类与治理提案。
---

# M3 / M4 / M7 货渠匹配与分货（ao-merchandise-plan）

## 何时使用

- 触发：单款问题——「这件货适合这家店/这个号吗」「落哪个象限、能不能推」。
- 触发：波段问题——「按 N 个坑位排品，剔除断码和不建议推的款」「看看这盘货的结构红灯」。
- 触发：分货问题——「新品预测分货」「巡检错配库存给跨店调拨建议」「对比预测与真实买家差异」。
- 不适用：商品属性、卖点、E0 起草与审批——交给 `ao-product-fabe`。
- 不适用：5 渠道脚本与工单签发——交给 `ao-content-workorder`；口碑聚类、V2 升级与治理提案——交给 `ao-reputation-governance`。
- 不适用：让 Agent 以「已经评估过」为由绕过安检直接给匹配结论。

## 工具链

1. `ao_check_audience_and_pls`（ao-runtime-mcp）：先确认实体过检且允许进入 M3，否则直接阻断。
2. `dda_get_product_fabe_and_ops`（upstream-readonly-mcp）：取客观属性、吊牌价、评价与齐码快照，缺失字段如实暴露。
3. `dda_get_store_stock_snapshot`（upstream-readonly-mcp）：取门店×款库存与分店齐码数，供排品与调拨判断。
4. `ao_eval_map_and_push`（ao-runtime-mcp）：M3 单款双向 MAP，输出 `quadrant`、M/A 与推送判定；`push_target` 取 `none` / `M4` / `M5`。
5. `ao_optimize_assortment`（ao-runtime-mcp）：M4 波段排品体检，输出 `selected_items`、`quadrant_mix`、`risk_lights` 并自动踢出补位。
6. `ao_predict_channel_allocation`（ao-runtime-mcp）：M7 路径 A 新品预测分货；外部模型不可用或超时显式报错，不出假画像。
7. `ao_audit_channel_transfer_and_eval`（ao-runtime-mcp）：M7 路径 B 审计、调拨与偏差报告；`action` 取 `audit` / `adopt` / `reject` / `export_deviation`。

## 人工必停审批

**② M3 `Q4` 红区软拦截：≥10 字真实业务理由（本 Skill 承接，必须停顿）**

- 落入 `Q4` 且未给放行原因时，必须渲染 `Q4InterceptCard`，展示 M/A 分值与错配原因，由人类选择取消、换款，或手填 ≥10 字真实业务理由后放行。
- 理由严禁 Agent 代填或套模板（如「系统自动放行」「已与运营确认」）；不足 ≥10 字一律拦截，不得放行。

**③ M7 跨店调拨逐条采纳 / 驳回（本 Skill 承接，必须停顿）**

- 调拨建议只以 `pending` 呈现，必须渲染 `TransferAuditCard`，由货盘运营逐条点 `[采纳]` 或 `[驳回]` 之后才写台账。
- 不得批量采纳、不得把 `pending` 讲成「已确定调拨」，也不得代替运营决定调出或调入。

## Fail-Closed 恢复动作

- `UNSUPPORTED_ENTITY` → 恢复动作 `BLOCK_M3_AND_EXPLAIN_CONFLICT`：告知三平台画像冲突的红灯项，阻断进入 M3，建议先治理数据源或改选过检实体。
- `PROXY_SCORE_DISABLED` → 恢复动作 `SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE`：只呈现单平台原始参考画像，严禁据融合总分下匹配结论，提示补齐其他平台画像包后再评估。
- `Q4_INTERCEPT_REQUIRED` → 恢复动作 `RENDER_Q4_INTERCEPT_CARD_REQUIRE_REASON`：渲染 Q4 软拦截卡，展示 M/A 分值与错配原因，要求人类手填 ≥10 字理由后由人类确认放行。
- `DISCOUNT_BELOW_70` → 恢复动作 `REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70`：拒绝继续推送，说明触碰 7.0 折红线，给出调价或改用赠品等非折价权益方案，调整至不低于 0.70 后重试。
- `INSUFFICIENT_UV_SAMPLE` → 恢复动作 `DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP`：标注样本不足（当前 UV 与 2,000 的差距），禁止输出匹配分与跨店调拨建议，新品引导改走路径 A 预测分货。

## 输出口径

- 前台先用运营白话给结论：这件货该不该在这家店卖、这盘货结构哪里不行、要不要调拨、调多少。
- M/A 分值、象限、`quadrant_mix`、结构红灯项、UV 与样本口径退居折叠明细与轨迹抽屉。
- 双轨偏差在无历史预测快照时为空，如实标注为已知限制，不编造预测值来凑一份对比。

## 边界与禁止

- 不手算、不估算任何分数（M/A、齐码率、健康度、匹配度、偏差率一律以工具返回为准）。
- 不绕过、不静默忽略 Fail-Closed 错误码，也不降级凑分；不以换参数、换折扣或改写结论换取「通过」。
- 不伪造缺失值：缺库存、缺评价、缺画像就如实说缺失，不用 0、固定分或占位文案顶替。
- 不向 DDA / DKA / DOA 任何一方写回数据，不执行上游 DDL，不把调拨结论推回上游台账。
- 不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`；本 Skill 只做编排、解释与渲染。
- 不代填 `Q4` 放行理由，不代替货盘运营采纳调拨，不为凑够坑位把断码或红区款悄悄塞回货盘。