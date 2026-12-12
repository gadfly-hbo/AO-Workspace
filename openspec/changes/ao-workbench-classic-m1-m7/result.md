# Issue #13 · 传统模式 M1–M7 与双模同步 — 结果记录

- Change ID：`ao-workbench-classic-m1-m7`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/13
- 基线：`5f55827ce7fff38564f2f7644c679f237367224f`
- 工作树：`.qoder/worktrees/issue-13-classic-m1-m7`
- 分支：`worktree-issue-13-classic-m1-m7`
- 规格：`openspec/changes/ao-workbench-classic-m1-m7/spec.md`
- 冻结 Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html`（v2.3）
- 执行角色：工程 Agent / 执行方；未执行 commit/push/PR/merge/关单。

## 1. 交付摘要

在 Issue #12 双模底座上补齐传统模式 M1–M7 正式运营白话页面，并与智能助手共享同一份 SSE 事件流、运行台账与 Host/MCP 写通道：

- **M1 客群画像**：白话速写、消费力/优惠敏感度/下单犹豫度 3 指标卡、3 栏人话标签、中文五维雷达、全店客群/新品尝鲜客切换；跨平台安检折叠，异常实体顶部红字阻断。
- **M2 商品卖点与背书**：商品选择、F/A 属性、E0 起草/批准/驳回、Host 对象映射与未接入禁用。
- **M3 货品匹配**：四象限、以人找货/以货找人、Q4 ≥10 字特批弹窗、审计留痕。
- **M4 上新试推**：场景/波段/坑位、结构配比、风险灯、踢出补位、Host 方案号回填。
- **M5 执行工单**：渠道脚本排布、E0 前置、7.0 折红线、CG 顺序签发与幂等。
- **M6 效果复盘**：聚类门槛、好评词采纳、治理提案导出、锁定款披露。
- **M7 准确度校准**：路径 A 只读预测（外部模型不可用显式说明）、路径 B 调拨审计/采纳/驳回、双轨偏差。
- **双模同步**：传统动作经 `/api/classic/actions` 走真实 Host/MCP，事件广播回智能助手；智能助手动作经同一 ledger 反映到传统页面；重复提交幂等。
- 合成夹具 `src/lib/fixtures.ts` 移植冻结 Demo 数据，仅合成；经典动作 API 沿用 Host/Origin/JSON 准入与对象绑定。

## 2. 验收矩阵

| ID | 状态 | 证据 |
| --- | --- | --- |
| C01 M1 白话画像、3 指标、3 栏标签、中文雷达、异常阻断 | PASS | `classic.test.tsx` C01；E2E 三视口 |
| C02 M2 E0 草案/审批/驳回与双模同步 | PASS | `classic.test.tsx` C02；classic-actions M2；E2E |
| C03 M3 四象限、Q4 ≥10 字特批与审计同步 | PASS | `classic.test.tsx` C03；classic-actions M3；E2E |
| C04 M4 配比/风险/补位重算同步 | PASS | `classic.test.tsx` C04；classic-actions M4 |
| C05 M5 折扣红线、E0 前置、CG 顺序零撞号 | PASS | `classic.test.tsx` C05；classic-actions M5；E2E |
| C06 M6 聚类门槛、治理采纳/导出同步 | PASS | `classic.test.tsx` C06；classic-actions M6 |
| C07 M7 双轨偏差、调拨采纳/驳回同步置灰 | PASS | `classic.test.tsx` C07；classic-actions M7；E2E |
| C08 双模双向同步与防重复提交 | PASS | E2E 双模同步；classic-actions 幂等回归 |
| C09 三视口零溢出/零 JS 报错/克制 UI/M1 零旧术语 | PASS | `classic.spec.ts` 三视口；静态样式门禁 |
| C10 基础键盘可达与对比度 | PASS | `classic.spec.ts` 键盘 Enter 导航 + 对比度 ≥4.5 |
| C11 AO 三项固定检查与根门禁 | PASS | `root-check-2.log`、`boundary.log`、`compileall.log`、合成 DDA 契约 |
| C12 首轮独立全量复核 | NOT_RUN | 待派发 |

## 3. 工程检查

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | PASS；根 78 files / 2041 tests；应用 15 files / 120 tests；smoke 5/5 | `.local/issue-13/logs/root-check-2.log` |
| `pnpm --dir apps/ao-workbench test` | PASS；15 files / 120 tests | `.local/issue-13/logs/app-test-6.log` |
| `pnpm --dir apps/ao-workbench test:e2e` | PASS；10/10（classic 3 + 既有 7） | `.local/issue-13/logs/all-e2e-final.log` |
| `pnpm --dir apps/ao-workbench typecheck` | PASS | `.local/issue-13/logs/typecheck-final-3.log` |
| 仓库边界 / compileall | PASS | `.local/issue-13/logs/boundary.log`、`compileall.log` |
| 合成 DDA 契约 | PASS | `.local/issue-13/logs/dda-contract.log` |
| `git diff --check` | PASS | `.local/issue-13/logs/diff-check-2.log` |

## 4. RED → GREEN

- 初始 RED：实现前已有 fixtures、classic DOM、classic-actions 测试；M1–M7 页面与经典 API 未实现。
- 实现过程中修正了测试夹具问题：`classic.test.tsx` 的 src 定位、`m1-metric-card` 多元素断言、`classic` 测试 helper 透传 Origin、旧 placeholder 文案断言、M4 后 testid 断言。
- 最终 GREEN：应用 120/120；classic E2E 3/3；根 2041/2041。

## 5. 已知限制

1. 传统动作 API 为合成夹具对象映射，仅映射可真实执行的 D01/D02/D08 等合成对象；未映射对象显式禁用。
2. M7 路径 A 外部预测模型未接入，展示冻结 Demo 合成样例并显式说明，不冒充真实推理。
3. 真实 DDA/DKA/DOA、真实外部 LLM、真实业务数据、产品验收：NOT_RUN。
4. Git 提交、推送、PR、合并、三端同步、关单：NOT_RUN，属 PM-Agent。

## 6. 首轮独立复核 FAIL 与返工（2026-12-12）

首轮全量档作者侧预检结论 **FAIL**：阻断 3、应修 10、次要 5、建议 6；报告见 `review.md`。阻断项：

- B1：M1 雷达图绝对定位导致 845/390 溢出、1440 图例越界，且 E2E 漏测 M1。
- B2：传统「AI起草→批准」使用 Demo 原文触发反编造校验，真实产品必败。
- B3：传统动作按 productId 批量结算助手卡片，M5 签发把已驳回 E0 卡标成生效。

返工修正：

1. 雷达图改为 SVG `viewBox` 自适应；补 `.page-wrap > *`、`.surface-block`、`.table-scroll` 的 `min-width:0/max-width:100%` 与移动端字段收缩；E2E 溢出循环纳入 M1。
2. M2 发送草案前移除触发反编造校验的禁止表述；无草案时批准禁用；服务端对 `fabrication_check_passed:false` 显式返回 `E0_FABRICATION_BLOCKED`。
3. 卡片同步只处理 `classic.m2.approve/reject` 且必须匹配 `approval_id`；M5 签发不再改写 E0 卡；新增同款多卡回归。
4. 传统 400/409 显示安全 toast；M4 请求携带场景与货盘并纳入幂等；M5 工单款号按实际工单反查；M3 加入试推/做工单跳转、弹窗焦点与 Escape、留痕理由时间；补 D05/C06 调拨夹具；主屏「Host」改「系统」；`envelopeOf` 保留错误码；渠道白名单用 `Object.hasOwn`；M5 幂等键加入话术/客群。

返工后最终门禁：

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | PASS；根 78 files / 2042 tests；应用 15 files / 122 tests；smoke 5/5 | `.local/issue-13/logs/final-root-check.log` |
| `pnpm --dir apps/ao-workbench test` | PASS；122/122 | `.local/issue-13/logs/final-app-test-3.log` |
| `pnpm --dir apps/ao-workbench test:e2e` | PASS；10/10 | `.local/issue-13/logs/final-all-e2e-2.log` |
| AO 边界 / compileall / 合成 DDA 契约 / diff | PASS | `.local/issue-13/logs/final-boundary.log`、`final-compileall.log`、`final-dda.log`、`final-diff.log` |

返工涉及 UI 布局、对象身份与服务端错误映射，需再次全量档独立复核；当前待派发。

## 7. 第 2 轮复核 FAIL 与二次返工（2026-12-12）

第 2 轮全量档作者侧预检再次 **FAIL**：阻断 3（N1 M4 两场景失败、N2 草案展示与送审不一致、N3 原始内核错误/`Failed to fetch` 泄露主屏）。已二次修正：

1. **N1 M4**：移除内核不支持的 `selected_product_ids`；恢复候选池 + `targetSlots >= 初始货盘` 的可用调用；前端场景值改为 `live_normal`；新增「页面货盘 + 直播场景可重算」真实 Host 回归。
2. **N2 草案一致性**：不再前端静默删文案；直接把夹具 D01 演示清单改为合规表述，展示、送审、落账文本一致。
3. **N3 前台白话**：`App.safeActionError` 按错误码/网络错误映射为运营白话；M7 路径 A 预测失败只显示「外部预测模型未接入」，不展示内核原文、Issue 号或错误码。
4. 雷达 SVG `viewBox` 扩边，轴标签不再裁切。
5. M5 回执补充 `productId`，工单台账款号可反查；M3 留痕理由与时间来自经典动作回执。

最终门禁：应用 15 files / 123 tests PASS；E2E 与根门禁待最终日志确认。

## 8. 第 3 轮复核 FAIL 与最终收口（2026-12-12）

第 3 轮全量档 FAIL 后完成二次返工：修复 M4 两场景、草案一致性、前台错误白话、M5/M3 回执去重丢字段、M4 方案号虚标、雷达标签裁切。最终门禁：

- `pnpm check`：PASS；根 78 files / 2042 tests；应用 15 files / 123 tests；smoke 5/5。
- `pnpm --dir apps/ao-workbench test`：PASS；123/123。
- `pnpm --dir apps/ao-workbench test:e2e`：PASS；10/10。
- AO 边界 / compileall / 合成 DDA 契约 / diff：PASS。

子代理 token 额度未恢复，经用户授权由主会话执行收口审核（非子代理独立复核）：核对 77/77 哈希，跑 C02/C03/C05/C07/C08、M2–M7 服务端、settled-state 与 M1–M7/双模 E2E，全部 exit 0。**主会话收口结论：PASS（作者侧预检口径）**，阻断 0、应修 0；PM-Agent 最终复核与 Git 交付仍待执行。

最终候选清单：`.local/issue-13/review/candidate-sha256-round4.txt`，77 个文件，`shasum -a 256 -c` PASS。
