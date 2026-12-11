# 老客复购召回专题：上游需求单、v2 规格增补 A1 与独立专题 Demo

- 日期：2026-12-11
- 状态：**草案 · 待用户确认**（用户已确认 D1–D16 与 P1–P4，见第 0 节；本变更交付物本身尚未冻结）
- 变更性质：纯文档与离线 Demo。本阶段不改 `src/`、`tests/`、`packages/`、`contracts/`，不触碰上游三仓，不读取真实数据。

## 0. 确认原话（用户，2026-12-11）

> 1. 独立专题；更新下统一叫「AO」 2. 等 v2 主线做完再开 3. 按「v2 规格增补版本」走 4. 需要一起纳入 5. 先做上游，上游完成后再启动，上游由三仓各自完成，所以需要先明确三仓如何建设以及方案，三仓建设完成后，统一告知到AO-PM-agent 6. 可以。 7. 可以配置或滚动 8. 五个桶的边界（0–3M / 4–6M / 7–12M / 13–24M / 24M+）；年龄段标签暂时不引入，本次产品先不用 9. 按照最新门店归属 10. 「高频高活」的门槛：每个季度不少于1次购买，1年不少于4次购买 11. 高频异常号：「11–12 个月都有消费」，可调，用户有剔除和撤回权限，全局生效 12. 工单编号：按你建议 13. 对照组：留随机20%作为对照组留存 14. 数据时效：数据按月批量到达。锁定快照。 15. 先单独做一份专题 Demo，确认后再并入。

> 按照你的建议，P1–P4，并按 1 → 2 → 3 的顺序开始

## 1. 交付物

| 顺序 | 文件 | 说明 |
|---|---|---|
| 0 | `docs/discussions/2026-12-11-member-recall-four-repo-discussion.md` | 讨论稿收录 + 第八章决策记录 |
| 1 | `docs/collaboration/member-recall-upstream-requirements.md` | AO 对 DDA / DKA / DOA 需求单与就绪回执格式 |
| 2 | `docs/prd/ao-workbench-v2-addendum-member-recall.md` | v2 规格增补 A1 |
| 3 | `docs/demo/ao-member-recall-topic-demo.html` | 独立专题 Demo（合成数据、离线单文件） |

## 2. 验收条目

| ID | 验收标准 |
|---|---|
| `MR-UP-01` | 需求单按三仓分列，每条带 `R-*` 编号、字段/口径/约束与验收；明确 AO 不要上游做的事 |
| `MR-UP-02` | 定义三仓就绪回执字段与 AO 启动闸门（G-UP + G-V2 + 规格/Demo 冻结） |
| `MR-SPEC-01` ~ `MR-SPEC-06` | 见增补 A1 §11 |
| `MR-DEMO-01` | 独立专题 Demo 含智能助手与传统模式两种视图，覆盖盘子全景 / 流失预警 / 召回派单 / 次月复盘，双模共享同一内存状态 |
| `MR-DEMO-02` | 演示至少 4 类门禁：金额能力缺口、未确认高频号、未审批派单、对照组不可触达；错误码只在折叠明细/轨迹抽屉 |
| `MR-DEMO-03` | 通过工程规范 §5.2 门禁：Playwright 三视口 `1440×900` / `845×900` / `390×844` 无横向溢出、`console.error = 0`、按钮文案 ≤ 6 字、仅 4 种字号 3 种字重、零渐变零投影零 emoji、零外部请求 |
| `MR-DEMO-04` | Demo 中不出现任何 11 位手机号模式数据 |

## 3. 允许修改路径

`docs/discussions/`、`docs/collaboration/member-recall-upstream-requirements.md`、`docs/prd/ao-workbench-v2-addendum-member-recall.md`、`docs/demo/ao-member-recall-topic-demo.html`、`openspec/changes/member-recall-topic-addendum/`；Playwright 临时产物只写 `.local/`。

## 4. 检查计划

- 文档：引用完整性、与 v2 冻结规格及决策记录一致性复核。
- Demo：Playwright 三视口截图与自动断言（溢出、console、外部请求、字号字重、按钮字数、手机号模式）。
- 仓库固定检查：`verify_repository_boundary.py`、`compileall`。

## 5. 未决问题

见增补 A1 §10（Q1–Q5）与需求单 §7。
