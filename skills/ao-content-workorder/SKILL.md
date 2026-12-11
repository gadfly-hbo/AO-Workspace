---
name: ao-content-workorder
description: M5 内容脚本与工单签发：当用户要求生成 5 渠道（抖音短视频、抖音直播、猫京详情页、私域 1v1、线下门店）FABE 脚本、1 拍 N 变多人群裂变，或签发 CG-xxxx 执行工单时使用；负责按渠道顺序组装脚本、锁定只读 F/A 并在门禁通过后签发工单。不适用于商品建档与 E0 审批、波段排品与调拨、口碑聚类与治理提案，也不适用于跳过 E0 审批直接签发。
---

# M5 内容脚本与工单签发（ao-content-workorder）

## 何时使用

- 触发：用户要某个渠道的 FABE 脚本——抖音短视频口播、抖音直播话术、猫京详情页、私域 1v1、线下门店导购。
- 触发：用户要「1 拍 N 变」——同一款货按多个人群裂变多版脚本。
- 触发：脚本已定，用户要求签发 CG-xxxx 执行工单，或要求查工单号与 Manifest。
- 不适用：商品属性缺口、卖点取材、E0 起草与审批——交给 `ao-product-fabe`。
- 不适用：排品、分货与调拨——交给 `ao-merchandise-plan`；口碑聚类与治理提案——交给 `ao-reputation-governance`。
- 不适用：「先出工单、E0 后面补」这类请求——门禁不允许，按下节处理。

## 工具链

1. `dda_get_product_fabe_and_ops`（upstream-readonly-mcp）：取客观属性 F、卖点与评价，F 与 A 槽位在本 Skill 内只读。
2. `dka_lookup_benefit_vocab`（upstream-readonly-mcp）：取人群利益翻译词表，作为 B 卖点取材与人群裂变的模板来源。
3. `doa_get_channel_fabe_order`（upstream-readonly-mcp）：取 5 渠道 FABE 装配顺序；猫京详情页按高摩擦规则把证据前置。
4. `ao_issue_content_workorder`（ao-runtime-mcp）：M5 工单校验与签发，输出 `work_order_code`、`evidence_track`、`fabe_slot_order`、`manifest` 与 `script_blocks`。

## 人工必停审批

本 Skill 不新设人工必停审批：唯一强制停顿是 ① M2 `E0` 证据人工审批（归属 `ao-product-fabe`）。

- 命中 `E0_NOT_APPROVED` 时立即暂停签发，唤起 `E0ApprovalCard` 说明该商品需走 E0 轨，人类批准后重试签发。
- 签发前的脚本预览与「一键确认签发」属交互确认，不构成新的强制停顿；只读 F/A 槽位不可编辑，改槽位必须回到上游取材。

## Fail-Closed 恢复动作

- `E0_NOT_APPROVED` → 恢复动作 `STOP_AND_RENDER_E0_APPROVAL_CARD`：停止签发，说明评价不足 30 条需走 E0 轨，转 M2 起草或展示 E0 草案并渲染审批卡，人类批准后重试签发。
- `DISCOUNT_BELOW_70` → 恢复动作 `REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70`：拒绝签发，说明当前折扣触碰 7.0 折红线，给出调价或改用赠品等非折价权益方案，调整至不低于 0.70 后重试。

## 输出口径

- 前台用运营白话交付可直接用的脚本：渠道、人群、开场钩子、卖点顺序、行动号召，一段一段给。
- 证据轨（`E0` / `E1`）、槽位顺序、工单 Manifest、折扣与门禁判定明细退居折叠明细与轨迹抽屉。
- 每个槽位标明数字来源；缺评价或缺卖点时如实说明取材不足，不使用万能话术填空。

## 边界与禁止

- 不手算、不估算任何分数（齐码率、健康度、匹配度、脚本效果分一律以工具返回为准）。
- 不绕过、不静默忽略 Fail-Closed 错误码，也不降级凑分；不以换渠道、换折扣或改写结论换取「签发成功」。
- 不伪造缺失值：评价、卖点、库存缺失就如实说缺失，不用 0、固定分或占位文案顶替。
- 不向 DDA / DKA / DOA 任何一方写回数据，不执行上游 DDL，不把脚本回写上游词表。
- 不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`；本 Skill 只做编排、解释与渲染。
- 不编造用户评价或达人反馈当证据，不替人类批准 E0，不伪造工单号。