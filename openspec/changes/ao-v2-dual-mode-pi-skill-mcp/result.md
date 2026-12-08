# AO 第二版（v2 双模一体架构：TypeScript 内核 + Pi + Skill + MCP）— 结果

- 日期：2026-12-08
- 规格：[spec.md](spec.md)（用户 2026-12-07 确认 v2.0；2026-12-08 确认 §8 v2.1 克制 UI 重构）
- 复核记录：[review.md](review.md)
- **工程与复核结论：`PASS`**（v2 规格书、v2.1 克制 UI 重构版双模交互 Demo、3 轮独立只读复核、三视口 Playwright 克制 UI 实测及 AO 三项固定检查均通过；Git 提交/推送与 TS 工程编码为 `NOT_RUN`）

## 1. 交付物与验收对应

| 交付文件 | 行数 / 字节数 | SHA256 前 8 位 | 对应验收 ID |
|---|---|---|---|
| `docs/prd/ao-workbench-v2-agent-spec.md` | `1,184` 行 / `78,290` 字节 | `5bf6448e` | `V2-SPEC-01` ~ `V2-SPEC-05` |
| `docs/demo/ao-workbench-v2-dual-mode-demo.html` | `6,836` 行 | `0039a2e2` | `V2-RUI-01` ~ `V2-RUI-04`, `V2-UI-02` ~ `V2-UI-04`, `V2-GOV-01` |
| `openspec/changes/ao-v2-dual-mode-pi-skill-mcp/{spec,review,result}.md` | 变更规格、复核与结果记录 | — | `V2-GOV-01` |

## 2. 基线保护与四层边界核验

1. **v1 基线文件零改动**：第一版已固化文件 `docs/prd/ao-workbench-prd-v2.0.md`、`docs/demo/ao-workbench-demo.html`、`openspec/changes/ao-workbench-prd-and-ui-demo/` 未作任何修改。
2. **上游三仓与 `Archive/OptraCall` 零改动**：`Domain-Data-Assets`、`Domain-Knowledge-Assets`、`Domain-Ontology-Assets` 及 `Archive/OptraCall` 全程严格只读。
3. **零外部依赖与零真实数据**：`docs/demo/ao-workbench-v2-dual-mode-demo.html` 外部 `https?://` URL 扫描为 `0`；未引入任何 `.sql/.csv/.xlsx/.duckdb/.parquet` 文件。

## 3. 验证证据汇总

### 3.1 独立只读复核（`sdd_tdd_reviewer`）
- 第 1 轮（全量）：`FAIL`（检出 Demo P0-1 MCP 分层/工具名漂移、P0-2 M7 双轨 `MAE_dim` 口径错误及 5 类 P1）
- 第 2 轮（全量）：`PASS`（全部 2 项 P0 与 5 类 P1 闭环，`V2-SPEC-01`~`V2-SPEC-05`、`V2-UI-01`~`V2-UI-03` 全通过）
- 第 3 轮（v2.1 克制 UI 重构全量）：`PASS`（`V2-RUI-01`~`V2-RUI-04` 及十六项克制 UI 检查清单全部通过，0 项 P0；Demo 侧 3 项 P1 优化已修复闭环）

### 3.2 浏览器真机验证（首轮 `browser` 子 agent + 修复后本机 Chrome + Playwright 无头三视口实测）
- **v2.0 交互与三视口实测**：验证默认停留 Agent 模式、6 场景/自由输入、7 大错误码与双模实时状态互通，并修复移动端/中屏顶栏与发送按钮排版。
- **v2.1 克制 UI 重构后三视口与 P1 修复验证（本机 Google Chrome + Playwright · `1440×900` / `845×900` / `390×844`，验证后已关闭 `127.0.0.1:18436` 服务）**：
  - **排版与字数核验**：Agent 模式（初始/多选项）与 Classic 模式（M1/M3）及中屏/移动端全部 8 个视图实测 `sizes` 仅含 `["12px","14px","16px","18px"]`、`weights` 仅含 `["400","500","700"]`、`longActionBtns: []`（动作按钮全 ≤ 6 字）；
  - **克制视觉与多选项权衡**：80%+ Tailwind Neutral + 单品牌紫 `#6D28D9` + 双状态绿/红，零渐变/阴影/循环动画/装饰 emoji，5 处 SVG 图表去网格去背景色块，M4/M7/M5 B 卡片并列展示 3 选项及「假设/权衡/置信度 %」；
  - **双模闭环与 P1 修复验证**：`hasE0Blocked: true`、`hasIssuedCG: true`、`has715: true` & `tradHas715: true`（双模 `MAE_dim = 7.15 pp` 统一）、`hasAll7CodesCheck: true`、`optBSyncedDisabled: true`（采纳 M7 方案 B 后传统模式 M7 同步置灰防重）、`classicIssued110NoCollision: true`（Agent `CG-2612-00109` 与传统 `CG-2612-00110` 顺序签发零撞号）；
  - **三视口零溢出**：`1440×900`、`845×900`、`390×844` 全视图 `scrollOverflow: false`，零 JS/页面报错。
- **v2.2 双侧栏 0px 收起与信息降密实测（SHA `dc2cfe70`，Playwright Chrome · `1440×900` / `845×900` / `390×844`，验证后已关闭 `127.0.0.1:18437` 服务）**：
  - 默认进入 Agent 模式：`sidebarWidth = 0`、`traceWidth = 0`、`topbarHeight = 52`、`hasSubbar = false`、`hasQuickStrip = false`、`hasScenarioGrid = false`；
  - 左右侧栏切换实测：`leftExpandedW = 248 → leftCollapsedW = 0`、`rightExpandedW = 320 → rightCollapsedW = 0`；切至传统模式左栏自动展开 `248px`、顶部 7 步导览默认收起（`tourHiddenDefault = true`）；
  - 渐进式披露与双模互通：`foldCountAgent = 4`（`<details class="ao-fold">`）、`classicM7Synced = true`、`m5NoCollision = true`（`CG-2612-00109`/`00110`）、`tradHas715 = true`、`hasProxyAndDisc = true`；
  - 克制 UI 守恒与三视口零溢出：`sizes` 仅 `12/14/16/18px`、`weights` 仅 `400/500/700`、`longBtns = []`，`1440×900` / `845×900` / `390×844` 全部 `overflow = false`、零 JS 报错。
- **v2.3 M1 画像主次倒置与全站运营白话化实测（SHA `0039a2e2`，Playwright Chrome · `1440×900` / `845×900` / `390×844`，验证后已关闭本地 HTTP 服务）**：
  - **M1 主次倒置核验**：标题改为「客群画像」，首屏优先展示一句话人群速写 + 消费力/优惠敏感度/下单犹豫度 3 指标卡 + 3 栏人话标签 + 中文五维雷达图；原“三平台刚性安检卡”退居底部 `<details class="ao-fold">` 折叠区（`foldCount = 1, anyFoldOpen = false`），首屏零术语泄露（`leakedJargon = []`）；
  - **动态状态联动**：`全店客群 / 新品尝鲜客` 切换联动（`seedSwitched = true`），`CA-DY99` 异常实体顶部红字拦截提示生效（`dy99Banner = true`）；
  - **全站白话与克制 UI 守恒**：智能助手模式（默认 `leftW = 0, rightW = 0`）与传统模式 M1–M7 前台均已白话化，专业口径与 7 类 Fail-Closed 错误码保留在折叠明细与轨迹抽屉；三视口 `1440×900` / `845×900` / `390×844` 全部 `overflow = false`、`sizes` 仅 `12/14/16/18px`、`weights` 仅 `400/500/700`、`longBtns = []`（全文件 113 个按钮均 ≤ 6 字）、零 JS 报错。

### 3.3 AO 工程固定检查与脚本校验（最终编辑后实跑）
- `node --check`（内嵌 JS 语法）：exit `0`；外部 `https?://` URL：`0` 处；
- `verify_dda_contract.py`：`PASS`（18 公开资产 / 5 必需资产 / 5 拒绝路径）；
- `verify_repository_boundary.py`：`PASS`（0 违规，自检通过）；
- `python3 -m compileall -q src tests`：exit `0`。

## 4. 明确未执行项（`NOT_RUN`）

| 事项 | 状态 | 说明 |
|---|---|---|
| `git commit` / `git push` | `NOT_RUN` | 未获第二版提交/推送授权，保留工作区供审阅 |
| TypeScript `ao-core` / MCP / Pi Skill 正式代码实现 | `NOT_RUN` | 本阶段为第二版双模规格书与高保真交互原型，待您走查确认后再启动 Phase 1 工程编码 |
