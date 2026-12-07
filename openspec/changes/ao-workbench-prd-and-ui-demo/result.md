# AO 人群运营工作台产品需求规格书（v2.0）与高保真可交互 UI Demo — 结果

- 日期：2026-12-07
- 规格：[spec.md](spec.md)（用户 2026-12-07 确认，并明确项目级落后部分以讨论稿 v2.0 为准）
- 复核记录：[review.md](review.md)
- **工程与复核结论：`PASS`**（交付物编写、3 轮独立复核、3 轮浏览器桌面/移动端实测及 AO 三项固定检查均通过；Git 提交/推送与业务产品验收为 `NOT_RUN`）

## 1. 交付物与验收对应

| 交付文件 | 行数 / 字节数 | SHA256 前 8 位 | 对应验收 ID |
|---|---|---|---|
| `docs/prd/ao-workbench-prd-v2.0.md` | `952` 行 / `91,441` 字节 | `e0005adc` | `PRD-01` ~ `PRD-05` |
| `docs/demo/ao-workbench-demo.html` | `4,916` 行 / `260,163` 字节 | `ad85a46a` | `UI-01` ~ `UI-03`, `GOV-01` |
| `openspec/changes/ao-workbench-prd-and-ui-demo/{spec,review,result}.md` | 变更规格、复核与结果记录 | — | `GOV-01` |

## 2. 边界与权威合规声明

1. **三仓只读零修改**：`Domain-Data-Assets`、`Domain-Knowledge-Assets`、`Domain-Ontology-Assets` 均保持零变更，所有审批/留痕/工单/调拨/偏差报告均在 PRD 与 Demo 中严格收口为 AO 自有运行库（`AO Runtime DB`）。
2. **零外部依赖与零真实数据**：Python 正则扫描 `docs/demo/ao-workbench-demo.html` 中 `https?://` 匹配数为 `0`（无任何外部 CDN、字体或遥测请求）；全部演示数据为纯合成 2026Q4 服饰样本，未引入 `.sql`、`.csv`、`.xlsx`、`.duckdb`、`.parquet` 文件。
3. **权威对齐**：已在 `spec.md` 与 `docs/prd/ao-workbench-prd-v2.0.md` 第 1 章明示讨论稿 v2.0（2026-12-07）对早期 2026-12-05 项目文档 3 处滞后描述的覆盖。

## 3. 验证证据汇总

### 3.1 独立复核（`sdd_tdd_reviewer`）
- 轮次 1（全量）：`FAIL`（检出 M5 未阻断 `ai_draft` E0、M3 未禁用 `proxy` 总分等 2 项 P0 及若干 P1）
- 轮次 2（全量）：`PASS`（全部 P0/P1 修复闭环）
- 轮次 3（轻量）：`PASS`（3 项纯视觉排版微调核验通过，无回归）

### 3.2 浏览器真机验证（`browser` 子 agent · 本地临时只读 HTTP `http://127.0.0.1:18432/ao-workbench-demo.html`，验证后已关闭服务）
- 注：`file://` 协议受内置浏览器沙盒 `ERR_DISALLOWED_URL` 阻断，按计划改用本机 `127.0.0.1` 临时静态服务完成真机验证。
- 轮次 2 全量交互验证（桌面 `1440×900` & 移动 `390×844`）：`console.error` / `pageerror` 为 **0**；验证 M1 `proxy`/`unsupported`、M2 `ai_draft` 起草审批、M3 `proxy` 警示与 Q4 软拦截（`<10` 字报错阻断、`≥10` 字写入 `Q4-AUD-002`）、M4 断码 `<60%` 一键踢出补位、M5 门禁联动 M2 `E0` 审批 + 动态 DOM 槽位重排 + 7 折拦截 + `CG-2612-00110` 签发、M6 `SM26Q4-T09` 单边 `AND` 门禁灰态 + `E1→V2 B` 升级 + 治理包导出、M7 路径 A 推理与路径 B `<2,000 UV` 样本不足门禁 + 双轨隔离展示、抽屉 AO Runtime DB 台账。
- 轮次 3 视觉精准复测（在 SHA `79437c8b` 上执行）：`console.error` / `pageerror` 为 **0**；移动端 `390×844` 页面宽度 `390px` 零横向溢出、仅 `.table-scroll` 内部横向滚动；M3 `SH-HD09` Proxy 徽章完整包裹在子卡片内；M3 散点图 `SH-KM01` 与 `SH-HD09` 均实现 **0** 标签包围盒重叠。
- 后续小修（SHA `ad85a46a`）：① 去除 `TOUR_STEPS` `label` 重复序号并调整 7 步导览为 `M1`–`M7` 一一对应且与左侧栏 `switchModule` 双向实时同步；② 新增桌面端侧边栏收起/展开（`64px` 图标导航轨）；③ 将右侧抽屉（`AO规则与三仓缺口` / `Runtime台账`）窄表格重构为 `560px` 宽结构化明细行，并为 M1–M7 全部数据表补全 `<colgroup>` 列宽比例与 `.op-badge-wrap` 换行保护。已在 `127.0.0.1:18434` 完成桌面端（`1440×900`）与移动端（`390×844`）抽屉 3 页签 + M1–M7 全模块排版与联动实测（`console.error = 0`、零挤压溢出），验证后已关闭临时服务。

### 3.3 AO 工程固定检查与脚本校验
- `node --check`（内嵌 JS 语法检查）：exit `0`
- 外部 URL 扫描（`https?://`）：`0` 条
- `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract /Users/huangbo/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json`：`PASS`（18 available assets, 5 required assets, 5 rejection cases）
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：`PASS`（0 violations, self_test pass: true）
- `python3 -m compileall -q src tests`：`PASS`（exit `0`）

## 4. 明确未执行项（`NOT_RUN`）

| 事项 | 状态 | 说明 |
|---|---|---|
| `git commit` | 已执行（用户 2026-12-07 授权） | 仅纳入本变更 5 个文件，保留未追踪的 `.qoder/` |
| `git push` | `NOT_RUN` | 未获远端推送授权，仅本地提交固化第一版 |
| 真实业务数据端到端联调与业务产品验收 | `NOT_RUN` | 当前为研发评审 Spec 与纯合成交互原型第一版，待后续迭代与联调 |
