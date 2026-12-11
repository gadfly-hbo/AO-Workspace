---
name: ao-audience-pls
description: M1 人群画像与 PLS 安检：当用户询问店铺或渠道账号的人群画像、三平台数据一致性安检、PLS 编码与 P3/S1/S2 口径，或要求 2–3 个门店/账号横向对比时使用；负责读取三平台画像、跑安检、把结论讲成运营白话。不适用于商品属性与卖点、波段排品、内容工单签发、口碑复盘等 M2–M7 任务，也不适用于需要跨模块编排的复合长指令（交给 ao-copilot）。
---

# M1 人群画像与 PLS 安检（ao-audience-pls）

## 何时使用

- 触发：用户问「这家店/这个号的人群长什么样」「画像数据可信吗」「PLS 是什么码」「为什么两家店人群差这么多」。
- 触发：用户要求 2–3 个门店或账号做人群横向对比，或在推进匹配/排品前先做三平台安检。
- 触发：上游画像包刚更新，需要确认 `gate_status` 与 `allow_enter_m3` 是否放行。
- 不适用：商品属性、卖点、齐码率、E1 评价进度——交给 `ao-product-fabe`。
- 不适用：单款匹配、波段排品、分货与跨店调拨——交给 `ao-merchandise-plan`；内容脚本与工单签发——交给 `ao-content-workorder`。
- 不适用：口碑聚类、V2 升级与治理提案——交给 `ao-reputation-governance`。

## 工具链

1. `dda_get_audience_portrait`（upstream-readonly-mcp）：只读取店铺、渠道账号或达标商品的三平台标准人群画像与基础指标；商品实体额外返回去重购买人数。
2. `doa_validate_shacl`（upstream-readonly-mcp）：以 SHACL 形状校验画像包结构与必填关系，只验形状，不承载任何 AO 权重或阈值。
3. `ao_check_audience_and_pls`（ao-runtime-mcp）：产出安检结论 `gate_status`、四盏灯、`allow_enter_m3` 与 PLS 编码。

## 人工必停审批

本 Skill 无人工必停审批：安检是只读快照，`unsupported` 与 `proxy` 属 Fail-Closed 阻断，不向用户索取「批准继续」之类的放行。

## Fail-Closed 恢复动作

- `UNSUPPORTED_ENTITY` → 恢复动作 `BLOCK_M3_AND_EXPLAIN_CONFLICT`：说明三平台画像冲突的红灯项（年龄 / 性别 / iOS / Top1 省），阻断进入 M3，建议先做数据源治理或改选过检实体。
- `PROXY_SCORE_DISABLED` → 恢复动作 `SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE`：只呈现单平台原始参考画像，严禁输出跨平台融合 PLS 总分，并提示补齐其他平台画像包后再做跨平台对比。

## 输出口径

- 前台先给运营白话结论：这家店的人群像谁、跨平台是否一致、能不能直接拿去排品。
- PLS 编码、四盏灯、P3/S1/S2 分值与安检明细退居折叠明细与轨迹抽屉，保留溯源不丢。
- 结论必须标注数据来源与快照时间；降级档要如实说明降级原因，不把降级讲成满档。

## 边界与禁止

- 不手算、不估算任何分数（PLS、P3/S1/S2、相似度、匹配度一律以工具返回为准）。
- 不绕过、不静默忽略 Fail-Closed 错误码，也不降级凑分；不以换口径或改写结论换取「通过」。
- 不伪造缺失值：画像字段缺失就如实说缺失，不用 0、固定分或占位文案顶替。
- 不向 DDA / DKA / DOA 任何一方写回数据，不执行上游 DDL，不读写其领域存储。
- 不把硬算分、门禁判定或阈值逻辑写进 Prompt 替代 `@ao/core`；本 Skill 只做编排、解释与渲染。
- 不把单平台参考画像包装成「跨平台融合结论」，也不给 `unsupported` 实体任何推荐或评级。