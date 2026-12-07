# AO 人群运营工作台产品需求规格书（v2.0）与高保真可交互 UI Demo

- 日期：2026-12-07
- 状态：**已确认（用户 2026-12-07）**，确认原话见第 0 节。
- 变更性质：新增产品需求规格书（PRD v2.0）与可查看的高保真可交互 UI Demo；按《AO 工程规范》第 3 节“涉及前端布局、导航或交互的变更，先出可查看的 Demo，确认后再实施”，本阶段不改写业务源码、不修改 DDA/DOA 契约 JSON。

## 0. 确认原话与权威覆盖说明（用户，2026-12-07）

> 请作为资深零售数据产品经理与交互原型设计师，基于以下已评审定案的产品架构讨论稿，为 **AO 人群运营工作台（Audience-Operation-Workspace）** 产出完整、可直接用于研发评审与业务走查的 **产品需求规格书（Product Spec / PRD）** 与 **高保真可交互 UI Demo**。……请先阅读上述文档，输出 **Product Spec 目录大纲与 UI Demo 页面结构规划**，待我确认后再展开完整编写与原型制作。

> 确认，开工；注意读取agents.md规范及UI设计规范

> 读取全局agents.md 和 项目仓库的agents.md，若项目级的可能有落后的地方，以给到的产品讨论稿2.0为准

**权威优先级说明**：项目级 `AGENTS.md`（2026-12-05）与 `docs/product-architecture.md`（v2.0 · 2026-12-05）中存在 3 处相对《AO人群运营工作台_产品功能架构讨论稿_v2.0.md》（2026-12-07）落后的表述，本次产出严格以讨论稿 v2.0 为准并在 PRD 第 1 章、第 5 章明示演进：
1. 由“AO → DDA 双仓依赖”升级为 **“DDA × DKA × DOA → AO 四层严格解耦”**，三仓严格只读，AO 零写回上游三仓；
2. 取消 `docs/product-architecture.md` 第 3 节旧版“数据集/模型/实验在 AO 建设”的描述，严格遵循讨论稿 v2.0：**AO 不做离线模型训练**，模块 7 仅按契约接入外部预测模型做推理应用与偏差验真；
3. 消费能力从旧版 5  bucket 骨架 / 5 最小资产升级为讨论稿 v2.0 **7 大定案模块 + DDA 18 张公开资产 + 5 项增量迁移 + 2 项源头缺口兜底 + 外部模型契约 + DKA/DOA 待建资产**（本阶段不改动 `contracts/dda-consumption-v1.json`，确保现有 P0 契约检查继续通过，同时在 PRD 第 5 章给出契约演进清单）。

## 1. 目标与完整可观察结果

产出两份可直接用于研发评审与业务走查的交付物：
1. `docs/prd/ao-workbench-prd-v2.0.md`：完整覆盖四层解耦边界、7 大模块逐页功能与状态机、字段与指标口径、AO 可配置规则清单、三仓依赖与缺口/Mock 契约清单、AO 运行库最小写回实体表。
2. `docs/demo/ao-workbench-demo.html`：单文件零外部 CDN/联网依赖的高保真可交互 B 端工作台原型，严格遵循 `~/.agents/ui-design/DESIGN.md`（OptraPulse Editorial-Technical OKLCH 设计体系）与 `fixing-accessibility` 无障碍标准，填充贴近真实服饰零售（2026Q4 羽绒服/外套、森马昆明南屏街一店/广州北京路店/抖音直播间等）的纯合成脱敏数据，完整串联跑通 7 大模块与闭环演示导览。

## 2. 验收条目

| ID | 验收标准 |
|---|---|
| `PRD-01` | 明确四层解耦（DDA/DKA/DOA 只读，AO 零写回三仓，运行库暂存审批/工单/留痕/调拨/偏差报告）；明确不做清单（不加单款投流归因与人工埋点、M5 不做 DAM/混剪、M6 V1 不做抖音单账号销售复盘、M7 不做离线模型训练）；定义跨层自然主键与 `CG-xxxx` 工单短码；确立缺口诚实披露原则 |
| `PRD-02` | 完整给出产品 IA 与四类角色（商品企划、货盘/门店/直播运营、内容编导/主播/导购、数据/知识/算法治理员）端到端操作旅程 |
| `PRD-03` | 逐页说明 7 大模块功能、字段与指标口径、状态机与全部门禁红线：M1 三平台刚性安检（绿/黄/红）+ 四档降级（`full/degraded/proxy/unsupported`，`proxy` 拒出跨平台总分，`unsupported` 阻断进 M3）+ `dim_shop`/`dim_channel_account` 多实体对比；M2 SPU/SKC + `[V1 企划假设 · 仅 E0]` vs `[V2 市场实证 · E1 就位]` + `ai_draft` 审批与反编造红线 + `E1 ≥ 30` 有效好评进度；M3 双向视角 + 新品 $M$ 分仅读 `F` 防泄漏 + 新品 7 折红线 + Q4 软拦截强警示与必填原因留痕；M4 门店/直播双场景 + `产品年季+批次`/手动勾选 + 手动坑位数 + Q1-Q3 配比/价格带×P3叠图/`齐码率 < 60%` 预警；M5 5 渠道结构化脚本工单 + `F/A` 只读 + `B` 2-3 条草案与 1 拍 N 变 + `E0/E1` 切换 + `CG-xxxx` 签发；M6 款级全域视角 + `≥14天且≥20条` 聚类门禁 + `E1→V2 B` 升级 + 差评退疵双路分流 + 治理提案导出；M7 路径 A 外部预测模型推理推荐 + 路径 B `UV ≥ 2,000` 刚性门禁（不足标注“样本不足，暂不评估”）与跨店调拨台账 + 预测与真实观察画像物理隔离并排对比导出偏差报告 |
| `PRD-04` | 集中定义 AO 产品可配置规则清单（7 折红线、E1 30 条、聚类 14 天/20 条、齐码率 60%、Q1–Q3 场景基准、2,000 人门禁等），全部留在 AO 配置面，不下沉 DOA |
| `PRD-05` | 完整列出研发对接依赖：DDA 18 公开资产 + 5 项增量 + 2 项源头缺口兜底 + 外部新品预测模型 JSON 契约 + DKA/DOA 待建项 + AO 运行库最小表结构 + Mock 契约清单 |
| `UI-01` | 视觉规范 100% 对齐 `~/.agents/ui-design/DESIGN.md`（OKLCH 令牌、`248px` `--p-night` 侧栏、`64px` 吸顶顶栏、`1px` 细线与 `2px` 结构锚线无重阴影、`--p-mint` 主 CTA、`--p-yellow` 专职待决策徽章与 `[1]` 可点击内联证据角标、`tabular-nums` 右对齐数值列） |
| `UI-02` | 7 大模块、4 角色视角切换、7 步闭环演示导览、AO 规则与数据缺口抽屉均真实可交互，所有红线门禁与异常态（`proxy`、`unsupported`、`ai_draft`、Q4 软拦截、`<60%` 断码、7 折拦截、`CG-xxxx` 签发、`<14天/20条` 灰态、`<2000 UV` 样本不足、预测 vs 真实隔离对比）在浏览器中真实触发且数据联动 |
| `UI-03` | 符合 `fixing-accessibility` 无障碍与响应式规范（原生语义标签、标签外置、`aria-describedby`/`aria-invalid`、`:focus-visible` 蓝框、`Escape` 关弹窗/抽屉并管理焦点、窄屏折叠侧栏与横向表格滚动且字号 ≥12px） |
| `GOV-01` | 零外部 CDN/出网依赖；上游 DDA/DKA/DOA 零修改；仓库边界检查、DDA 契约检查、`compileall` 全部 `PASS`（exit 0）；经独立复核者子 agent 复核且在浏览器中完成真机验证 |

## 3. 范围与不做事项

- **做**：
  - `docs/prd/ao-workbench-prd-v2.0.md`
  - `docs/demo/ao-workbench-demo.html`
  - `openspec/changes/ao-workbench-prd-and-ui-demo/`（`spec.md`、`review.md`、`result.md`）
- **不做**：
  - 不修改上游 DDA / DKA / DOA 任何文件；
  - 不创建任何 `.sql`、`.csv`、`.xlsx`、`.duckdb`、`.parquet` 文件，不引入真实业务数据；
  - 不修改 `src/`、`tests/`、`contracts/`、`AGENTS.md`、`docs/engineering-workflow.md`；
  - 不执行未授权的 `git commit` 或 `git push`。

## 4. 允许修改路径

- `/Users/huangbo/Dev/Audience-Operation-Workspace/docs/prd/ao-workbench-prd-v2.0.md`
- `/Users/huangbo/Dev/Audience-Operation-Workspace/docs/demo/ao-workbench-demo.html`
- `/Users/huangbo/Dev/Audience-Operation-Workspace/openspec/changes/ao-workbench-prd-and-ui-demo/`

## 5. 关键边界

- UI Demo 为单文件自包含 HTML，禁止引用外部 CDN 脚本（如 `tailwindcss.min.js`）、外部字体或外部遥测请求。
- Demo 中所有店铺、账号、款式、评价、库存与匹配分均为**纯合成脱敏演示数据**，不得导入或拷贝任何真实导出。
- Git 提交与推送未获授权，保持工作区干净可控，保留已有未追踪的 `.qoder/`。

## 6. 适用检查计划

1. AO 三项固定检查：`verify_dda_contract.py`、`verify_repository_boundary.py`、`python3 -m compileall -q src tests`。
2. 浏览器子 agent 实测：桌面端（`1440×900`）与移动端（`390×844`）加载 `ao-workbench-demo.html`，逐一触发 7 步闭环、门禁弹窗、降级/阻断态与无障碍键盘流，核对零 console 报错、零溢出重叠。
3. `SDD·TDD 独立复核者` 子 agent 只读复核 PRD、Demo 与 `spec.md` 一致性。

## 7. 未决问题

无。
