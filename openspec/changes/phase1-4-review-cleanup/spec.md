# Issue #27 · Phase 1–4 收口整理（复核遗留 9 项）— 规格

- Change ID：`phase1-4-review-cleanup`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/27
- 基线：`2743a704bc629713d93bcbf5cf6e7ba6f68ee20a`（短哈希 `2743a70`，#13 合入后 `main`；完整哈希取自 `git rev-parse`，见 §7 C1）
- 工作树：`.qoder/worktrees/issue-27-review-cleanup`
- 分支：`worktree-issue-27-review-cleanup`
- 冻结日期：2026-12-12
- 状态：**已确认**（用户 2026-12-12 开工授权）。
- 执行角色：工程 Agent / 执行方；只交付候选与回执，不执行 Git 写操作、不关闭 Issue。
- 用户确认原话与授权边界：
  - 2026-12-12（开工授权）：「**作为工程agent，领取issue20和27进行开发**」。
  - 2026-12-12（开工口径，选项问答原文）：问「SDD 硬门要求『spec 写完（UI 变更先出 Demo）停下等用户确认后开工』。本次两个 Issue 的规格正文已由 PM-Agent 发布、你今日指示『进行开发』，采用哪种开工口径？」——用户选择「**今日指示即开工授权 (Recommended)**」，该选项说明原文：「Issue 正文即已确认规格，直接实现（#27 的 A2/A3/A4 UI 小改也不单独出 Demo）；新出现的口径裁定记『实施裁定·待收口确认』」。本规格中超出 Issue 正文的实施裁定（§5 的 R1–R8 与 `result.md` §6 追加的 R9 起）均按该选项记为「待 PM-Agent 核验、用户可否决」。

## 1. 目标与边界

PM-Agent 对 #9–#13 历次独立复核登记的「非阻断后续整理建议」逐项源码核实后收口至 Issue #27 的 9 项整理：A1–A6（前端与桥接，源自 #12/#13 复核）、B7（Host 脱敏防御纵深，源自 #11 复核）、C8–C9（Skill/演练测试静态门禁，源自 #10 复核）。逐项内容以 Issue 正文「目标与范围」为准，本规格不复述其边界（引用即全文）。

### 1.1 允许修改路径（Issue 授权）

- `apps/ao-workbench/`（样式、组件、派生、桥接与单测）。
- `packages/ao-host/src/host.ts` 及对应单测。
- `skills/pi-skills.test.ts`、`skills/drill/scenarios.test.ts`、`skills/tsconfig.json`（如新建）。
- 根 `package.json`（仅 `typecheck` 脚本）与 `tsconfig.json`（如扩展）。
- `openspec/changes/phase1-4-review-cleanup/**`。

### 1.2 明确不做事项（Issue 原文）

- **不改动冻结 PRD / Demo**：PRD §4.4 `.pi/mcp.json` 路径同步、PRD §2.5 工具 8 `outputSchema` 及 `discount_floor_applied` 类型空档属契约/文档变更（分别与 #20 / #16 协同处理），不在本 Issue 越权修改 `docs/prd/` 或 `docs/demo/ao-workbench-v2-dual-mode-demo.html`。
- **不升级或私改任何三方 SDK**：`@modelcontextprotocol/sdk@1.32.2` R1 错误路径规避留待后续经用户授权升级 SDK 时复评。
- **不改变既有已确认设计取舍**：#9 MCP 低层 `Server` 未拒多余键（D1 已确认）、`vitest.config.ts` 排除 `packages/*/src/bin/**`（薄壳已由 stdio smoke 覆盖）均保持现状。
- 不接入真实 DDA/DKA/DOA 或真实外部 LLM。

## 2. 可观察结果（逐项）

| 项 | 可观察结果 |
|---|---|
| A1 | `classic.css` 无 `.radar-plot` 等旧绝对定位雷达死样式；SVG 雷达三视口布局与视觉不变 |
| A2 | `M2Fabe` 无草案（`e0.approvalId === null`）时「驳回」按钮禁用（不依赖点击后后端 400 拦截） |
| A3 | 主屏清空失败 toast 为「清空未同步到系统」，主屏 0 处「Host」技术词残留 |
| A4 | 经典路径签发的 M5 工单台账「折扣」列显示「X 折」（与 `discountLabelOf` 同口径），不再显示 `—` |
| A5 | 桥接 `actionContexts` / `decisions` / `classicDecisions` 三 Map 具容量上限与淘汰；`/api/session/clear` 在活动 run 期间返回 `409` 具服务端回归测试 |
| A6 | `shell.test.tsx` 运行输出 0 条 `act(...)` 警告 |
| B7 | `packages/ao-host/src/host.ts` 的 `executeTool()` 异常经 `redactedError` 脱敏后抛出；含敏感密钥的异常脱敏回归测试 `PASS` |
| C8 | `pnpm typecheck` 覆盖 `skills/**/*.test.ts` 且 0 诊断 |
| C9 | `skills/pi-skills.test.ts` 对 `M*_RULES` 阈值一致性断言 `PASS`（Skill 正文门槛数字与内核单一真源对齐） |

## 3. 验收矩阵

| AC-ID | Issue 验收原文（逐条） | 验证方式 |
|---|---|---|
| AC-27-1 | A1–A6 全部落实：无残留 `.radar-plot` 死样式、`M2Fabe` 无草案时「驳回」禁用、主屏 0 处 `Host` 残留、经典路径 M5 工单台账正确显示折扣、桥接 3 个 Map 具容量上限且 Clear 忙守卫有 409 服务端单测、`shell.test.tsx` 0 条 `act(...)` 警告 | 对应单测＋grep＋Playwright 截图/E2E＋stderr 扫描 |
| AC-27-2 | B7 落实：`packages/ao-host/src/host.ts` 的 `executeTool()` 异常走 `redactedError` 脱敏，新增脱敏回归测试 `PASS` | `packages/ao-host` 单测实跑 |
| AC-27-3 | C8–C9 落实：`pnpm typecheck` 覆盖 `skills/**/*.test.ts` 且 0 诊断；`skills/pi-skills.test.ts` 对 `M*_RULES` 阈值一致性断言 `PASS` | `pnpm typecheck` 退出码＋vitest 实跑 |
| AC-27-4 | 全量门禁 `PASS`：根 `pnpm check`、Playwright E2E（`pnpm --dir apps/ao-workbench test:e2e`，10/10 PASS，三视口零溢出）、`node skills/drill/run-drill.mjs`（6/6 PASS）与 AO 三项固定检查（`verify_dda_contract.py` / `verify_repository_boundary.py` / `compileall`）全部退出码 `0` | §4 检查计划，命令与退出码记入 `result.md` |
| AC-27-5 | 经独立只读复核 `PASS` | `SDD·TDD 独立复核者` 子 agent，记录于 `review.md` |

## 4. 检查计划

```bash
pnpm check
pnpm --dir apps/ao-workbench test:e2e        # 10/10 PASS，三视口（1440×900 / 845×900 / 390×844）零溢出
node skills/drill/run-drill.mjs              # 6/6 PASS
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-27/domain-data-contract-v1.readonly.json
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```

- DDA 契约文件已获用户授权（2026-12-12 选项问答「授权只读取回」）并于 2026-12-12 只读取回：`.local/issue-27/domain-data-contract-v1.readonly.json`，SHA-256 `a858c2db2708816e7ab937c2d999e5f426515f5265e898523d32dd3364e78018`，契约版本 `1.0.2`，不入 Git。
- A6 的「0 条 act 警告」以 vitest 运行 `shell.test.tsx` 时 stderr 中 `not wrapped in act(` 出现次数为 0 判定。

## 5. 实施裁定（工程 Agent 会话作出，待 PM-Agent 核验、用户可否决）

| # | 裁定 | 依据 |
|---|---|---|
| R1 | A1 删除范围：`classic.css` 中 L405–L489 的旧绝对定位雷达块（`.radar-plot`、`.radar-ring`、`.radar-spoke`、`.radar-series`、`.radar-axis` 及其 `.is-*` 修饰）整体删除；L790 起的 SVG 定义（`.radar-svg`、`.radar-ring`、`.radar-spoke`、`.radar-series`、`.radar-svg-axis` 等）保留——DOM 实际引用在 `shared.tsx`（SVG 元素）且样式由后者提供。删除后以 grep（`.radar-plot`/`.radar-axis` 0 命中）＋ Playwright 截图/E2E 证明 SVG 雷达不变 | Issue 点名「旧版绝对定位雷达样式（L405–L489）」；新旧两套规则同名，保留的 SVG 定义承担了对渲染有效的属性（措辞更正见 §7 C2），旧块整体删除才是纯瘦身 |
| R2 | A4 口径：`host-bridge.mjs` 的 `classic.m5.issue` 成功回执 `data` 增加 `discount`（**修单 R2 后修订**：取内核实际生效的折值，与发给内核的 `prompt_discount` 同一真源；修订依据见 §7 C5 与 `result.md` R15。原裁定为「取校验后的 `body.discount` 折值数字」）；`classic-derive.ts` 经典行消费该字段，渲染 `${discount} 折`（与 `discountLabelOf` 的「X 折」格式同口径），字段缺失时回退 `—` | Issue「透传 `discount`…同步显示折扣」；同口径避免台账两种折扣格式 |
| R3 | A5 淘汰策略：`actionContexts`、`decisions`、`classicDecisions` 三 Map 各设上限 500 条，超限按 Map 插入序淘汰最旧（FIFO）；`transferTerminal` 不在本 Issue 范围（Issue 与 AC 均只点名 3 个 Map），实现者不得擅扩，如认为也需上限则停下来回报 | Issue 原文只点名 3 个 Map；派发经验 2「裁定穷举字面情形」 |
| R4 | A5 测试落位 `apps/ao-workbench/server/host-bridge.test.mjs`：补「活动 run 期间 `/api/session/clear` 返回 `409`」回归，覆盖 `host.status.busy` 或 `actionInFlight` 守卫路径（L1183 现有守卫，现有测试未覆盖该路径）；不弱化既有断言 | AC-27-1「Clear 忙守卫有 409 服务端单测」；派发经验 7「严禁削弱断言换通过」 |
| R5 | A6 修复方式允许改测试装配（等待异步落定、`act` 包裹、修测试内 transport 时序），不改生产行为；判定以 stderr 扫描 `not wrapped in act(` 计数为 0 为准 | Issue「清理 shell.test.tsx 中触发的 2 处警告，使测试输出洁净」 |
| R6 | B7 形态：`host.ts` 对 `await context.executeTool(...)` 包 `try/catch`，`catch` 中以 `redactedError(error, toolSecrets)` 生成脱敏信息后**重新抛出错误**（保持错误可判定性，不静默吞错）；回归测试构造工具异常携带密钥字面量，断言抛出信息不含密钥且原错误语义保留 | Issue 原文「异常经 `redactedError` 统一脱敏后再抛出」；派发经验 7「失败要显式、不静默」 |
| R7 | C8 落位：新建 `skills/tsconfig.json`（strict，覆盖 `skills/**/*.ts`），串联进根 `package.json` 的 `typecheck`（追加 `tsc -p skills/tsconfig.json`）；不动其他脚本与既有 tsconfig 语义 | Issue「新增 `skills/tsconfig.json`（或扩展根 `tsconfig.json`）并串联至 `pnpm typecheck`」，取改动面更小的前者 |
| R8 | C9 形态：`skills/pi-skills.test.ts` 从 `@ao/core` 导入 `M2_RULES` / `M3_RULES` / `M6_RULES` / `M7_RULES`，阈值数字**从规则对象读取**（不硬编码字面量重抄），断言各 SKILL.md 正文对应门槛表述与规则值一致（Issue 点名：10 字、0.70、2000 UV、30 条评价等）；规则值与 Skill 文案的映射关系在测试内逐条列出 | AC-27-3「单一真源…防止内核阈值变更后 Skill 文案静默漂移」；派发经验 1「别手数键数、从源取值」 |

## 6. 未决问题

- 实现中未发现 Issue 未覆盖的缺口或与既有断言的冲突；第 1 轮独立复核提出的、需要 PM-Agent 或用户裁定的事项（超出 Issue 字面范围，本变更未自行扩权）列在 `result.md` §7。
- 记录类更正见 §7。

## 7. 更正记录（2026-12-12）

由工程 Agent 会话作出，**待 PM-Agent 核验、用户可否决**；只改事实表述与措辞，不改 Issue 正文的九项目标与本规格 §3 的验收条目。

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C1 | 头部基线行 | `2743a70fe5b1b4044f1ba0d18c746c7458f8059b`——这串「完整哈希」是起草时在 7 位短哈希后面手工续写的，仓内并不存在 | `2743a704bc629713d93bcbf5cf6e7ba6f68ee20a`，取自 `git rev-parse 2743a70` | 第 1 轮独立复核期间主会话自查（同一串也出现在 Issue #20 的规格里，由那边的第 2 轮复核 N3 发现）；`git rev-parse --verify` 对原串报 `Needed a single revision` |
| C2 | §5 R1 的依据 | 「新旧两套规则同名但后者覆盖前者」 | 改为「保留的 SVG 定义承担了对渲染有效的属性」 | 第 1 轮复核 S-7：后部规则没有覆盖辐条的 `transform-origin` 与系列的 `background-color`，这两个属性的计算值确实变了（5 条辐条 `0px 120px → 0px 0px`，3 个系列 `→ rgba(0,0,0,0)`），只是对现有 SVG 节点无渲染效果（属性差异 0、几何差异 0、像素差异 0） |
| C3 | 头部 | 无显式状态行；开工口径只记了选项标签 | 补状态行；补引选项问答的问句、选项标签与说明原文 | 与 Issue #20 规格的同一处更正对齐；复核者对「用户确认原话的真实性」记 `NOT_PROVED`，原文是否逐字属实仍需 PM-Agent 对照会话记录确认 |
| C5 | §5 R2（回执 `discount` 口径） | 「取校验后的 `body.discount`（折值数字）」——透传请求原值 | 改为「取内核实际生效的折值」（与发给内核的 `prompt_discount` 同一真源），`classic-derive.ts` 不改 | 第 2 轮独立复核 F-4：两位小数半步输入（7.25、7.45、7.55、8.25、8.65、8.85、9.75）上台账显示请求值、与工单实际生效折扣差 0.1 折。**用户 2026-12-12 选项问答拍板「台账改显生效折扣 (Recommended)」**；新增裁定 R15 记在 `result.md` |
| C4 | §7 更正记录的覆盖面 | C3 块内新增的一句规范性表述（「本规格中超出 Issue 正文的实施裁定……均按该选项记为『待 PM-Agent 核验、用户可否决』」）与 §6 的改写未列入 | 补记于此 | 第 2 轮复核 N-8：两处均非范围变更（§1–§4 相对第 1 轮零改动），只是更正记录不全 |
