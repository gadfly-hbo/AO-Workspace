---
name: ao-product-fabe
description: M2 商品 FABE 与 E0 受控审批：当用户查看商品 SPU/SKC 客观属性、卖点、齐码率、E1 评价进度，或要求 AI 起草、审核上架前 E0 背书草案时使用；负责拉取商品事实、对齐 DKA 利益词表、驱动 E0 从 ai_draft 走到人工批准。不适用于波段排品、内容工单签发与口碑治理，也不适用于替人类批准 E0 或替商品编造卖点。
---

# M2 商品 FABE 与 E0 受控审批（ao-product-fabe）

## 何时使用

- 触发：用户问「这件货的 F 是什么」「能说什么卖点」「齐码率多少」「E1 评价还差多少条」。
- 触发：用户要求 AI 起草上架前 E0 背书草案，或要求审核、展示、驳回一份 E0 草稿。
- 触发：下游 M5 签发因 E0 未批准被拦，需要回到本 Skill 起草并走人工审批。
- 不适用：单款匹配、波段排品、分货与调拨——交给 `ao-merchandise-plan`。
- 不适用：5 渠道脚本与工单签发——交给 `ao-content-workorder`；口碑聚类与治理提案——交给 `ao-reputation-governance`。
- 不适用：让 Agent 自己「认定」证据成立并越过人工审批。

## 工具链

1. `dda_get_product_fabe_and_ops`（upstream-readonly-mcp）：只读拉取客观属性 F、吊牌价、卖点、脱敏评价汇总与款级经营/齐码快照，并诚实暴露源头缺口（如倍率为空）。
2. `dka_lookup_benefit_vocab`（upstream-readonly-mcp）：取 DKA 人群利益翻译词表，返回带 entry_id 与 version 双锚点的模板，作为 E 证据取材边界。
3. `ao_draft_and_approve_e0`（ao-runtime-mcp）：M2 E0 反编造校验与人工审批；`action` 取 `save_draft` / `approve` / `reject`，草稿只能落 `ai_draft`，显式 `approve` 带 `reviewer_id` 才跃迁 `approved`。

## 人工必停审批

**① M2 `E0` 证据人工审批（本 Skill 承接，必须停顿）**

- AI 起草的 E0 只能落盘 `ai_draft`，不得自称已批准，也不得先签发再补批准。
- 必须渲染 `E0ApprovalCard`：逐条展示只读 F 事实、AI 起草的 E 证据、取材的词表 entry_id 与 version，供人类核对有无编造。
- 只有人类显式提交批准（带审核人标识）后才置为 `approved`；驳回则落 `rejected` 并说明原因，不得静默重试。
- 用户要求「直接批准、别问了」时，只渲染审批卡并停下，等待人类亲自拍板。

## Fail-Closed 恢复动作

- `E0_NOT_APPROVED` → 恢复动作 `STOP_AND_RENDER_E0_APPROVAL_CARD`：下游签发返回本码时，说明该商品评价不足 30 条需走 E0 轨，停止签发，在本 Skill 起草或展示 E0 草案并渲染审批卡，人类批准后由下游重试签发。

## 输出口径

- 前台用采购与企划能听懂的白话讲「这件货能说什么、不能说什么、还差什么证据」。
- 卖点来源、词表 entry_id 与 version、评价进度、齐码率、脱敏评价样本等专业口径退居折叠明细与轨迹抽屉。
- 缺失字段如实标注缺失及其影响，不用行业均值或经验值填空。

## 边界与禁止

- 不手算、不估算任何分数（齐码率、评价进度、匹配度、健康度一律以工具返回为准）。
- 不绕过、不静默忽略 Fail-Closed 错误码，也不降级凑分；不以换参数或改写结论换取「通过」。
- 不伪造缺失值：源头缺口就如实说缺失，不用 0、固定分或占位文案顶替。
- 不向 DDA / DKA / DOA 任何一方写回数据，不执行上游 DDL，不把治理意见塞进上游词表。
- 不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`；本 Skill 只做编排、解释与渲染。
- 不代替人类批准 E0，不为凑齐 E 证据而编造用户评价或卖点原文。