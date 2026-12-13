# Issue #27 · Phase 1–4 收口整理 — 结果记录

- Change ID：`phase1-4-review-cleanup`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/27
- 执行角色：工程 Agent 会话 / 执行方（候选未提交，Git 交付归 PM-Agent）
- 规格：[spec.md](spec.md)｜复核记录：`review.md`（独立复核后转录）
- 状态：**工程 Agent 侧已收口**——第 1 轮 FAIL（应修 3）→ 修单 R1 → 第 2 轮 FAIL（应修 1：F-4）→ 修单 R2 → 第 3 轮 FAIL（应修 1：N-12 记录失实；功能面全部通过）→ 记录补登 → 第 4 轮轻量 PASS → 第 5 轮轻量 **PASS**（作者侧预检口径，档位保留意见见 §10）。待 PM-Agent 核验与 Git 交付。

## 0. 基线与证据位置

- 基线 `2743a70`，工作树 `.qoder/worktrees/issue-27-review-cleanup`，分支 `worktree-issue-27-review-cleanup`，零提交。
- DDA 契约文件：`.local/issue-27/domain-data-contract-v1.readonly.json`，SHA-256 `a858c2db2708816e7ab937c2d999e5f426515f5265e898523d32dd3364e78018`，契约版本 `1.0.2`（18 项资产）。用户 2026-12-12 选项问答「授权只读取回」，当日经 `macbook` 主机只读 `scp` 取回；未写对端任何文件，文件不入 Git。
- 证据目录（均不入 Git）：RED `.local/issue-27/red/`；日志 `.local/issue-27/logs/`（第 1 段无前缀、第 2 段 `seg2-` 前缀、主会话复跑 `pm-recheck-` 前缀）；A1 视觉证据 `.local/issue-27/ui/`；主会话像素比对 `.local/issue-27/pm-scratch/`；复核证据 `.local/issue-27/review/`。

## 1. 执行方式披露

- **分两段派发「SDD·TDD 实现者」子代理**，主会话（工程 Agent 会话）做段间核对：改动范围、逐文件通读 diff、RED 日志逐条核对、亲自复跑全量门禁。
- **第 1 段实现者达到回合上限（150）中断**。其中断前的最后一条文字停在「RED 已取，准备开始实现」，但盘点（`git status` / `git diff` / 日志时间戳）确认它实际已完成 A1–A5、B7、C9 的实现与目标用例 GREEN，停在 A1 收尾验证；A6、C8 与全量门禁未做。主会话未重派第 1 段，而是逐文件通读其产出后，把剩余项作为第 2 段派发。中断未留下残留进程（开发服务器端口 5201 / 8801 已释放）。
- **主会话直接改动 2 处，均为纯格式**（不改变任何语句）：`apps/ao-workbench/server/host-bridge.test.mjs` 末尾补换行；`packages/ao-host/src/host.integration.test.ts` 一处被吞的换行（`it('拒绝非 AO server 与非白名单工具', async () => {` 与下一行 `await expect(` 之间）。
- 第 2 段实现者完成 A6、C8 与全量门禁，未改写第 1 段的任何成果（`shell.test.tsx` 只追加 A6 装配）。
- **TDD 时间线的一处如实标注**（第 1 轮复核 S-9）：6 份 RED 里，A4 桥接侧那一份（`red/red-A4-bridge-receipt-discount.log`）是回执用例**已经通过之后回退补取**的——`logs/green-A4-bridge.log` 19:24:19（通过）→ RED 19:24:28（同一用例失败）→ `host-bridge.mjs` 最后修改 19:24:38。该 RED 本身是真实断言失败（第 1 轮复核者的变异 A4-1 独立复现同一用例变红），不是环境错误；其余 5 份 RED 都先于对应实现的最后修改。第 1 段实现者中断前没有交代这一点，主会话转录时也没查出时间线，特此补记。
- 第 1 轮独立复核（全量档）结论 FAIL（阻断 0／应修 3／建议 10）：九项功能与六项门禁均核实通过，FAIL 全部来自变异测试暴露的测试缺口（均为补用例、不改产品代码）。修单 R1 派发「SDD·TDD 实现者」子代理：移植复核者给的三条补钉用例，并采纳三条只动测试的建议（见 §6 的 R12–R14）；规格与记录文件由主会话更正（`spec.md` §7、本文件 §8）。
- 第 2 轮独立复核 FAIL（应修 1：F-4，非修单引入；原三条应修全部闭环）后，修单 R2 修复 F-4 并并入小补强。第 3 轮独立复核先后因**账号级 5 小时用量限额（429）**中断三次，改派「SDD·TDD 独立复核者（替代）」接替完成（前序门禁、变异族结果、差异比对作为进度交接；接替者独立重跑 F-4 全链路 12 输入＋2 边界并独立复现 F4-a 变异被杀）。第 3 轮结论 FAIL（应修 1：N-12 记录失实；功能面全部通过）。**其后主会话只改记录类文件**（补登 N-12、状态行、措辞指针、F4-b1 登记、用户确认记录），产品代码零改动。
- 修单 R1 已交回并经主会话段间核对（改动范围、逐处通读新测试、变异重放日志、亲自复跑全量门禁）。实现者在修单里披露的三点如实转录：
  1. E2E 折扣断言的最终形态不是「单元格」，而是「台账 `<details>` 块的文本含 `7.5 折`」——`td.ao-num` 在页面里不唯一，按行取又会取到折扣本就为 `—` 的工具轨迹行（即 §7 第 9 条的情形）；前两种写法已作废，最终写法在候选上通过、对变异体变红（均已实跑）。
  2. act 警告守卫只在应用配置（`-c vitest.config.ts`，即 `pnpm --dir apps/ao-workbench test` 所用）下生效：把 `renderApp` 改回同步 render，应用配置下 15 条全红；根配置下 React 不发该警告，守卫恒绿、不会误报。
  3. 真实工作树上的 E2E 又刷新了 spec 里硬编码的证据目录（§7 第 12 条）。

## 2. 逐项交付

| 项 | 改动 | 证据 |
|---|---|---|
| A1 删旧雷达样式 | `apps/ao-workbench/src/styles/classic.css`：删除 L405–L489 的旧绝对定位雷达块 86 行（`.radar-plot`、旧 `.radar-ring` / `.radar-spoke` / `.radar-series`、`.radar-axis` 及 `.is-*`）；文件 842 → 756 行。SVG 定义（`.radar-svg`、`.radar-ring`、`.radar-spoke`、`.radar-series`、`.radar-svg-axis`）保留在 L704 起 | `logs/A1-grep-before.log` / `A1-grep-after.log`：删除前 7 处命中，删除后 0 命中；视觉等价见 §4 |
| A2 驳回禁用态 | `components/classic/M2Fabe.tsx`：`canReject` 补 `e0.approvalId !== null` | `src/classic.test.tsx` 新增用例；RED `red/red-A2-m2-reject-disabled.log` |
| A3 主屏白话 | `src/App.tsx`：`清空未同步到 Host` → `清空未同步到系统` | `src/shell.test.tsx` 新增用例（同时断言主屏 0 处「Host」；口径排除轨迹抽屉与 `<details>` 折叠明细，台账抽屉关闭时不在 DOM 里、打开后其文本会计入）；RED `red/red-A3-clear-toast-vernacular.log` |
| A4 台账折扣列 | `server/host-bridge.mjs`：`classic.m5.issue` 成功回执 `data` 增加 `discount`（校验后的折值数字）；`src/lib/classic-derive.ts`：新增 `foldLabelOf` 统一「X 折」口径，`discountLabelOf` 改为委托它，经典行由 `'—'` 改为 `foldLabelOf(num(data, 'discount'))` | `server/host-bridge.test.mjs`（回执含 `discount: 7.5`）与 `src/classic.test.tsx`（台账含「7.5 折」且不含「—」）；RED `red/red-A4-bridge-receipt-discount.log`、`red/red-A4-m5-ledger-discount.log`。**注**：本行是第 1 段的交付口径（透传校验后的请求折值），回执取值已被修单 R2 修订为「内核实际生效折值」（见 R15 与 §2.2） |
| A5 Map 上限 | `server/host-bridge.mjs`：新增 `BoundedMap`（上限 `MAX_SESSION_MAP_ENTRIES = 500`，按插入序淘汰最旧）与常量导出；`actionContexts` / `decisions` / `classicDecisions` 三处换用。`transferTerminal` 未动（裁定 R3） | `server/host-bridge.test.mjs`：FIFO、重复写入不改序、默认上限 501 → 500、三处接线断言；RED `red/red-A5-map-cap.log`（4 条失败，含 `BoundedMap is not a constructor`） |
| A5 忙守卫 409 | 守卫 L1183 原已存在，本次未改生产代码，只补回归测试：真实发起一次 run，收到首个流事件后调 `/api/session/clear` 断言 409，run 结束后断言 200 | `logs/A5-busy-guard-preexisting.log`。**无 RED（守卫已存在，钉住回归）**——其区分度靠变异（删守卫）由独立复核证明 |
| A6 act 警告 | `src/shell.test.tsx`：`renderApp()` 改为 `async` 并 `await act(async () => { render(...) })`，全部 14 处调用点均为 `await renderApp()`（13 处由同步调用改写，1 处为 A3 新用例），2 个纯同步用例改 `async`。未改生产代码、未屏蔽 stderr、未删或跳过用例、未改断言 | 根因 `logs/seg2-A6-rootcause.log`：`App.tsx:46` 的 `dispatch({ type: 'session/status' })` 发生在 `transport.getStatus()` 的 Promise 回调里，同步用例不 await，回调落在 `act` 之外；隔离探针三变体（正常 resolve 不 await → 告警；永不 resolve → 不告警；async act 内 render 并 await → 不告警）＋ `console.error` 陷阱栈。计数 2 → 0（`seg2-A6-before.log` / `seg2-A6-after.log`） |
| B7 异常脱敏 | `packages/ao-host/src/host.ts`：`await context.executeTool(...)` 包 `try/catch`，`catch` 中 `throw new Error(redactedError(error, toolSecrets))`；不把原始异常挂到 `cause` 上 | `host.integration.test.ts`：用取值器在参数序列化时抛出含测试密钥的异常，断言抛出信息不含密钥、含 `[密钥已隐藏]`、保留原语义，且宿主随后仍可正常调用工具；RED `red/red-B7-tool-error-redaction.log` |
| C8 类型门禁 | 新建 `skills/tsconfig.json`（`extends ../tsconfig.base.json`、`noEmit`、`types: ["node"]`、`paths` 把 `@ao/core` / `@ao/mcp` 指向各自 `src/index.ts`、`include: ["**/*.ts"]`）；根 `package.json` 仅 `typecheck` 末尾追加 `&& tsc -p skills/tsconfig.json` | `logs/seg2-C8-typecheck.log`（`EXIT:0`）；门禁存活 `logs/seg2-C8-gate-live.log`：故意写错类型的临时文件使 `tsc -p skills/tsconfig.json` 与 `pnpm typecheck` 均 `EXIT:1`（TS2322），临时文件已删除。**无 RED（接线类，靠存活证据）** |
| C9 阈值单一真源 | `skills/pi-skills.test.ts`：从 `@ao/core` 导入 `M2_RULES` / `M3_RULES` / `M6_RULES` / `M7_RULES`，新增 15 条用例——映射表逐条钉住 `30 条` / `7.0 折` / `0.70` / `≥10 字` / `2,000` 在对应 SKILL.md 正文的出现；M6 聚类门槛反向断言（Skill 正文不得硬编码天数与条数，须要求如实披露差距）；门禁自检（错误阈值不被接受） | `logs/C9-threshold-consistency.log`。**无 RED（现状一致，钉住漂移）** |

`git diff --stat`（修单 R1 后）：`13 files changed, 547 insertions(+), 120 deletions(-)`（两段实现完成时为 `12 files changed, 384 insertions(+), 119 deletions(-)`），另有未跟踪的 `skills/tsconfig.json` 与本规格目录。

### 2.1 修单 R1 · 补强用例与两处小修（第 1 轮独立复核后）

全部是补强钉住用例，**在候选上没有 RED**（直接通过）；区分度由隔离副本里的变异体重放证明（`.local/issue-27/fix-r1/`，`mutation-summary.json` 与 `mutation-*.log`）。产品代码只动了一行注释。

| 项 | 对应复核发现 | 落点 | 内容 | 区分度证据（重放后均被杀） |
|---|---|---|---|---|
| T1 | 应修 F-1 | `packages/ao-host/src/host.integration.test.ts` | 「原始异常不挂 `cause`，`inspect` 输出不含密钥」1 条 | B7-x2（`throw new Error(redacted, { cause: error })`）：1 failed / 9 |
| T2 | 应修 F-2 | `apps/ao-workbench/src/classic.test.tsx` | 经典行 `7.555 → 7.6 折`；缺 `discount → —`（且款号列不受影响）；轨迹行 `prompt_discount 0.78 → 7.8 折` | A4-4（去 `.toFixed(1)`）：2 failed；A4-5（`discountLabelOf` 不委托）：1 failed；A4-7（回退改空串）：1 failed |
| T3 | 应修 F-3 | `skills/pi-skills.test.ts` | 13 条唯一性用例：同一门槛在该 Skill 正文内的全部数字表述唯一且等于规则值（116 → 129 条） | C9-8（4 处「≥10 字」只改 1 处）：1 failed / 129 |
| T4 | 建议 S-6 | `apps/ao-workbench/src/shell.test.tsx` | `console.error` 透传 spy＋`afterEach` 断言，act 警告出现即用例失败（不增用例条数） | A6-1（改回同步 render）：应用配置下 15 failed |
| T5 | 建议 S-1 的可做部分 | `apps/ao-workbench/src/classic.test.tsx` | 逐个打开传统模式 M1–M7，断言每个模块主屏可见文本不含「Host」（口径同 `shell.test.tsx`） | 在 M5 主屏加一处可见「Host」：1 failed / 19 |
| T6 | 建议 S-3 的可做部分 | `apps/ao-workbench/e2e/classic.spec.ts` | 双模同步用例补 1 条断言：真实链路签发后，台账 `<details>` 块文本含「7.5 折」 | 把经典行折扣固定为 `'—'`，副本内起 E2E：1 failed |
| T7 | 建议 S-8、S-10 | `packages/ao-host/src/host.ts`；`skills/tsconfig.json` | 注释「挂到 error 上」改为「挂到 `cause` 上」；`tsconfig.json` 末尾补换行 | 不适用 |

### 2.2 修单 R2 · F-4 修复与并入的小补强（第 2 轮独立复核后，2026-12-12）

修单 R2 派发「SDD·TDD 实现者」子代理执行，产品行为只改一处（`host-bridge.mjs` 回执的 `discount` 取值来源）；`classic-derive.ts` 与其余产品文件零改动。

| 项 | 对应发现 | 落点 | 内容 | 区分度证据 |
|---|---|---|---|---|
| T1 | 应修 F-4（修法经用户拍板「台账改显生效折扣」） | `server/host-bridge.mjs`；`server/host-bridge.test.mjs`；`src/classic.test.tsx` | 折值单一真源：`promptDiscount = Number((discount / 10).toFixed(2))`（发给内核）→ 回执 `discount: effectiveDiscount = Number((promptDiscount * 10).toFixed(2))`。用例：桥接回执 7.55→`7.6`、7.45→`7.4`，并把真实回执喂给真实 `workOrdersOf` 断言台账「7.6 折/7.4 折」；UI 层两条钉住（回执 7.6/7.4 → 「7.6 折/7.4 折」且不含「7.5 折」） | 真实 RED：`expected 7.55 to be 7.6`（桥接用例）与跨层断言 `expected '7.5 折' to be '7.6 折'`；变异 F-4-a（回执改回请求原值）被杀 |
| T2 | 建议 N-1 | `src/shell.test.tsx` | 守卫加固：`beforeAll` 显式置 `IS_REACT_ACT_ENVIRONMENT`、`afterAll` 还原；`afterEach` 先快照清空再断言 | A6-1 改回同步 render 后**两种配置**都变红（应用 14 failed / 根 14 failed） |
| T3 | 建议 N-3 | `src/lib/safe-error.test.ts`（新） | 「Host→系统」替换的单测 | A3-x6（删替换行）被杀 |
| T4 | 建议 N-4 | `src/classic.test.tsx` | 整数折扣钉「7 折」、不含「7.0 折」（用户批准的补强包里明确维持现行口径） | A4-9（去 `Number()` 归一）被杀 |
| T5 | 建议 N-5 | `packages/ao-host/src/host.integration.test.ts` | 非 `Error` 抛出值（含密钥字符串）同样脱敏的用例 | B7-x7（只对 `Error` 脱敏）被杀，实测变异体把密钥原文外泄 |
| T6 | 建议 N-7 | `e2e/classic.spec.ts` | 断言收紧为行级（按款号锁经典签发行），注释不再写「单元格」 | N-7 变异（经典行折扣固定 `'—'`）在副本内 E2E 被杀；基线 10 passed |
| T7 | 建议 N-9 | `skills/pi-skills.test.ts` | 分节注释编号连续（纯注释） | 不适用 |
| T8 | 建议 N-10 | `src/classic.test.tsx` | M1–M7 扫描改 `it.each`（七条独立、标题写明默认状态） | A3-x2b 类变异仍被杀（此前重放） |

**实现者披露的三点（如实转录）**：
1. T1 的 UI 层两条是钉住用例（该层只做回执→文案的格式化，修复在桥接侧，`classic-derive.ts` 不改则喂 7.6 的用例必然已绿）；真实 RED 取在桥接侧与「真实回执 → 真实 `workOrdersOf`」的跨层断言上（后者确实红过）。主会话接受该写法，记为裁定 R16。
2. F-4-b 变异（`foldLabelOf` 去 `.toFixed(1)`）下，新钉的 7.6/7.4/整数断言不红（一位小数与整数在该变异下等价），只有既有 7.555/7.8 变红；如实登记。
3. 首次 `pnpm check` 曾 `EXIT:1`（`exactOptionalPropertyTypes` 下 `afterAll` 把 `undefined` 赋回 `boolean` 的 TS2412），改为「原值 undefined 则 `delete`」后复跑通过；A6-1 的失败计数由 15 变 14（afterEach 逐用例快照后，不 render 的静态用例不再被级联污染）。


## 3. 验收对照

| AC | 结论 | 依据 |
|---|---|---|
| AC-27-1 A1–A6 全部落实 | PASS | §2 逐项；A1 视觉等价见 §4；修单 R1 后「主屏 0 处 `Host`」另有 M1–M7 全模块扫描用例、act 警告有会失败的自动守卫（§2.1 的 T4、T5）；修单 R2 修复 F-4（台账改显生效折扣，用户拍板）并把 E2E 折扣断言收紧行级；第 3 轮复核实测 12 输入＋2 边界 `mismatch=0` |
| AC-27-2 B7 落实，脱敏回归 PASS | PASS | §2 B7 行；`host.integration.test.ts` 7 → 8 → 9 → 10 条用例（修单 R1 补「原始异常不挂 `cause`」、修单 R2 补非 `Error` 抛出值脱敏） |
| AC-27-3 `pnpm typecheck` 覆盖 `skills/**/*.test.ts` 且 0 诊断；C9 断言 PASS | PASS | §2 C8 / C9 行；修单 R1 后 C9 另有 13 条唯一性用例（`pi-skills.test.ts` 101 → 116 → 129） |
| AC-27-4 全量门禁全部退出码 0 | PASS | §5 |
| AC-27-5 独立只读复核 PASS | PASS（轻量档，作者侧预检口径） | 第 1 轮 FAIL（应修 3）→ 第 2 轮 FAIL（应修 1：F-4）→ 第 3 轮 FAIL（应修 1：N-12 记录失实，功能面全过）→ 记录补登 → 第 4 轮轻量 PASS → 第 5 轮轻量 **PASS**（接替完成），结论转录于 `review.md`。是否计入本条由 PM-Agent 核验时认定（第 4/5 轮的档位保留意见见 §10） |

## 4. A1 视觉等价证据（主会话量化）

- **计算样式与几何**：`ui/product-before-report.json` 与 `product-after-report.json` 除 `stage`、截图路径、动态台账文本外逐行相同——三个视口下 `.radar-svg` 的尺寸位置、3 个 `.radar-ring`、5 条 `.radar-spoke`、3 个 `.radar-series`、5 个 `.radar-svg-axis` 的盒模型与 `position` / `opacity` / `fill` / `stroke` / `strokeWidth` / 字号字重全部一致（主会话取样的 9 个属性）；`deadPlot` / `deadAxis` 两阶段均为 `false`；`errors` 均为空。**取样之外确有两处计算值变了**（第 1 轮复核 S-7，主会话的取样没有覆盖）：5 条辐条的 `transform-origin` 由 `0px 120px` 变为 `0px 0px`，3 个系列的 `background-color` 变为 `rgba(0,0,0,0)`——被删的旧规则里有这两条，保留的 SVG 定义没有重置它们；二者对现有 SVG 节点无渲染效果（辐条是带 `x1/y1/x2/y2`、无 `transform` 属性的 `<line>`，`background` 不绘制 `<polygon>`）。第 1 轮复核者做了全量计算样式比对（每视口 26 节点 × 519 属性）并确认属性差异 0、几何差异 0。
- **像素级行比对**（`pm-scratch/rowranges.log`，逐像素阈值 8，按两图较小高度比较）：

| 截图 | 比较高度（前 / 后） | 差异行段 | 落点 |
|---|---|---|---|
| `1440-m2` | 1409 / 1409 | 无 | 整页逐像素一致 |
| `1440-m5-ledger` | 1991 / 1991 | 1575–1585、1737–1746、1818–1827、1872–1882、1898–1908 | 仅台账表格与底部台账列表里的动态工单号 |
| `1440-m1-radar` | 1784（前 1865 / 后 1784） | 21–31；1447–1456、1529–1538、1610–1619、1665–1675、1691–1701；1727–1783 | 顶栏「轨迹 / 台账」计数；底部共享台账里的审批号与工单号；页尾（前图多一条台账记录） |
| `845-m1-radar` | 2471（前 2552 / 后 2471） | 21–31；2134–2143 … 2378–2388；2414–2470 | 同上 |
| `390-m1-radar` | 3416（前 3574 / 后 3416） | 70–80；2864–2873 … 3313–3323；3375–3415 | 同上 |

  三张雷达页的差异全部落在「顶栏计数」与「底部共享台账」两处动态数据区（每次截图是独立会话，工单号与条数逐次递增），**雷达图所在行段零差异**。主会话另把 1440 图的勾选区放大核对：删除前后勾选态相同（默认三项勾选，`state/reducer.ts` 的 `compareIds` 默认值），未受样式删除影响。
- **E2E**：M1 三视口零溢出断言通过（`logs/pm-recheck-e2e.log`）。

## 5. 检查命令与退出码（两套独立实跑）

| 命令 | 第 2 段实现者 | 主会话复跑 | 实测摘要（主会话日志 `logs/pm-recheck-*.log`） |
|---|---|---|---|
| `pnpm check` | 0 | 0 | 根 `78 passed (78)` 文件 / `2061 passed (2061)`；覆盖率 `96.25 / 92.03 / 98.04 / 97.66`；sdk-boundary `ok: true`、`violations: []`；`SMOKE_PASS 5 checks`；前端 `15 passed (15)` 文件 / `132 passed (132)` |
| `pnpm --dir apps/ao-workbench test:e2e` | 0 | 0 | `10 passed`；两个 spec 均按 1440×900 / 845×900 / 390×844 迭代并断言 `scrollWidth <= innerWidth` |
| `node skills/drill/run-drill.mjs` | 0 | 0 | `6/6 场景 PASS` |
| `verify_dda_contract.py --contract .local/issue-27/domain-data-contract-v1.readonly.json` | 0 | 0 | `result: PASS`，契约 `1.0.2`，`available_assets: 18`，`rejection_cases: 5` |
| `verify_repository_boundary.py` | 0 | 0 | `pass: true`、`findings: []` |
| `python3 -m compileall -q src tests` | 0 | 0 | 无输出 |
| A6 扫描（`shell.test.tsx` stderr） | 0 | 0 | `not wrapped in act(` 计数：0 |
| A1 扫描（`grep "radar-plot\|radar-axis"`） | grep 退出 1 | — | 0 命中（`radar-svg-axis` 不匹配该模式，保留在 L752） |
| `git diff --check` | 0 | 0 | 无空白错误 |

退出码一律以 `> 日志 2>&1; echo EXIT:$?` 读取。

**修单 R2 后主会话复跑**（`logs/pm-recheck3-*.log`，`EXIT:` 行写在日志内）：`pnpm check` 0（根 `79 passed (79)` 文件 / `2090 passed (2090)`；覆盖率 `96.25 / 92.06 / 98.04 / 97.66`；sdk-boundary `violations: []`；`SMOKE_PASS 5 checks`；前端 `16 passed (16)` 文件 / `147 passed (147)`）；E2E 0（`10 passed`，行级断言）；drill 0（`6/6 场景 PASS`）；三项固定检查 0；act 扫描**两种配置**均 0；`git diff --check` 0。逐文件：`host.integration 10`、`classic 28`、`shell 15`、`host-bridge 17`、`pi-skills 129`、`safe-error 1`（新）。修单 R2 实现者的同名门禁日志在 `.local/issue-27/fix-r2/gate-*.log`，退出码与数字相同。

**修单 R1 后主会话复跑**（`logs/pm-recheck2-*.log`，`EXIT:` 行写在日志内）：`pnpm check` 0（根 `78 passed (78)` 文件 / `2079 passed (2079)`；覆盖率 `96.25 / 92.03 / 98.04 / 97.66`；sdk-boundary `ok: true`；`SMOKE_PASS 5 checks`；前端 `15 passed (15)` 文件 / `136 passed (136)`）；E2E 0（`10 passed`）；drill 0（`6/6 场景 PASS`）；三项固定检查 0；act 扫描 0（计数 0，`shell.test.tsx` 15 passed）；`git diff --check` 0。修单 R1 实现者的同名门禁日志在 `.local/issue-27/fix-r1/gate-*.log`，退出码与数字相同。

**用例数对账**（按日志逐文件比对，不手数）：相对基线，根运行 `2042 → 2061 → 2079 → 2090`（根 vitest 配置包含 `apps/ao-workbench/src` 下的前端测试，但不含 `server/` 下的桥接测试），前端那次运行 `123 → 132 → 136 → 147`。逐文件：`host.integration.test.ts` 7 → 8 → 9 → 10；`pi-skills.test.ts` 101 → 116 → 129 → 129；`classic.test.tsx` 13 → 15 → 19 → 28；`shell.test.tsx` 14 → 15 → 15 → 15；`host-bridge.test.mjs` 10 → 16 → 17；`safe-error.test.ts` 0 → 1（修单 R2 新增）。E2E 10 条不变（修单 R2 把既有断言收紧行级）。

## 6. 实施裁定执行情况与追加裁定

规格 §5 的 R1–R8 均按文执行。**主会话追加的实施裁定（待 PM-Agent 核验、用户可否决）**：

**用户确认（2026-12-12 选项问答，一次问全）**：
- 就「Issue #27 的实施裁定 R1–R14 是否确认」，用户选择「**全部确认 (Recommended)**」，选项说明原文：「R1–R14（含 R9 类型门禁借 @types/node、R11 三表独立淘汰为已知限制、R13 主屏扫描口径等）均按现裁定；R6/R11 的风险接受一并知悉」。R1–R14 自此视为已确认。
- F-4 修法拍板「**台账改显生效折扣 (Recommended)**」（见 R15）。
- 小补强并入拍板「**并入小补强 (Recommended)**」（见 R16、R17 与 §2.2 的 T2–T8）。
R15 及之后的实施裁定仍记「待 PM-Agent 核验、用户可否决」。**两段引文的逐字真实性在本工作区无法核对（`NOT_PROVED`）**，请 PM-Agent 对照会话记录确认（第 4 轮复核建议 ①）。

| # | 裁定 | 依据与代价 |
|---|---|---|
| R9 | `skills/tsconfig.json` 通过 `typeRoots: ["../packages/ao-core/node_modules/@types"]` 取 `@types/node`，不新增根 devDependency | `skills/` 下没有 `package.json` / `node_modules`，根 `package.json` 也没有 `@types/node`，只写 `"types": ["node"]` 会报 TS2688；Issue 只允许改根 `package.json` 的 `typecheck` 脚本。**代价**：`skills` 的类型检查与 `packages/ao-core` 是否声明 `@types/node` 形成耦合——ao-core 日后去掉该依赖时，`pnpm typecheck` 会立刻报 TS2688（失败显式，不会静默）。更干净的做法是给根加 `@types/node` devDependency，但超出本 Issue 授权路径，留待 PM-Agent 决定 |
| R10 | A6 的修复面是让 `renderApp()` 统一异步落定（14 处调用点），而不是只补出警告的 2 个用例 | 同类新用例不会再复发；仍属「只改测试装配」，符合 R5 |
| R11 | A5 三张会话表**各自独立淘汰**带来的语义变化予以接受并记录为已知限制（见 §7 第 1 条），不在本 Issue 内加联动淘汰。**依据已更正，见 §8 C4** | Issue 明确要求「为 3 个 Map 增加有界淘汰策略（如上限 500 条 FIFO/LRU）」。原依据「联动淘汰需要改动作键的对应关系」不成立——第 1 轮复核指出把决策挂到上下文条目下不需要改键；不在本 Issue 做的理由只剩「超出整理项范围」 |
| R12 | 采纳第 1 轮复核建议 S-6：在 `shell.test.tsx` 里加 act 警告的自动守卫（`console.error` 透传 spy＋断言），把「0 条 act 警告」从人工 stderr 扫描变成会失败的断言 | 第 1 轮复核 S-6：改回同步 render 后 15 条用例全过，只有 stderr 扫描能发现，`pnpm check` 照样绿 |
| R13 | 采纳第 1 轮复核建议 S-1 的可做部分：新增传统模式 M1–M7 主屏扫描用例（主屏可见文本不含「Host」）；裁定部分（降级路径文案、MCP资产 Tab）不自行扩权，见 §7 第 7 条 | 第 1 轮复核 S-1：A3 用例只覆盖智能助手一个状态，变异 A3-x2 存活；复核者在真实产品 32 个状态上实证主屏可见「Host」为 0 |
| R14 | 采纳第 1 轮复核建议 S-3 的可做部分：E2E 双模同步用例补经典签发行折扣台账断言（最终形态为台账 `<details>` 块文本断言，见 §1 披露；「单元格」是早期措辞，第 2 轮复核 N-7 指出后统一）；回执结构部分超出路径，见 §7 第 9 条 | 第 1 轮复核 S-3：真实链路上没有断言保护 A4 |

| R15（修订 R2） | 回执 `discount` 改取**内核实际生效的折值**（与发给内核的 `prompt_discount` 同一真源），台账从此与工单实际折扣一致；`classic-derive.ts` 不改 | 第 2 轮复核 F-4：两位小数半步输入上台账显示请求值、差 0.1 折。**用户 2026-12-12 选项问答拍板「台账改显生效折扣 (Recommended)」**，选项说明原文：「回执里的 discount 改取内核实际生效的折值（与发给内核的 prompt_discount 同一真源，R2 措辞改为『取内核实际生效的折值』），补用例钉住 7.55→『7.6 折』、7.45→『7.4 折』；台账从此与工单实际折扣一致，代价是回执字段语义从『请求值』变『生效值』」 |
| R16 | 接受 T1 的写法：真实 RED 取在桥接用例与跨层断言，UI 层两条记钉住用例（不在 UI 层造集成测试） | UI 层只做回执→文案格式化，修复在桥接侧；跨层断言（真实回执 → 真实 `workOrdersOf`）补上了「台账与回执同源」的验证，成本远低于 jsdom 内起 Host 的集成测试 |
| R17 | 整数折扣显示维持「7 折」并钉住 | 建议 N-4 需定口径；用户批准的补强包（选项原文含「整数折扣格式钉住（维持现行『7 折』）」）即为确认 |

## 7. 未验证项、风险与已知限制

1. **A5 已知限制——幂等窗口由「整个会话」变为「最近 500 条」**（R11；表述已按第 1 轮复核更正，见 §8 C5）。代理动作路径先查上下文表（缺失即 409），再查决策表做幂等回放。上下文总在决策之前写入、三表同上限，所以随会话增长**先被淘汰的是上下文**；「上下文还在、决策已被淘汰」只在后来对大量旧卡片补做动作时出现，那时重放该动作会重新执行而不是返回缓存结果（重放时入参校验与绑定校验照常执行，不存在越权；E0 审批／驳回在内核是终态，批准失败时先返回，不会二次签发）。**经典动作路径没有上下文表**：`classicDecisions` 淘汰后同一组入参重放会真的再签发一张工单（内核按月度序号递增、无去重）。触发条件是一组入参落后 500 次动作之后仍被重放；调拨另有不受上限约束的 `transferTerminal` 终态表兜底。以上为代码阅读与推演，未做长会话压测。更稳的后续方向：把决策挂到上下文条目下、上下文淘汰时连带淘汰（不需要改键）。另：`/api/session/clear` 不清这三张表（改动前亦然），以前是无界泄漏，现在被 500 封顶。
2. **B7 把异常统一换成 `Error`**：原始错误的类型与自定义字段（如 `code`）不再随异常抛出。主会话核对过唯一的生产调用方——桥接的 `execute` 辅助函数只透传异常、不读这些字段；白名单拒绝（`tool_not_allowed`）在 `executeTool` 之前抛出，不受影响。
3. **C9 只钉住 Issue 点名的五组门槛表述**，不是 Skill 正文全部数字的完整映射；映射表之外的新增数字不受保护。唯一性断言（修单 R1）与正文措辞强耦合的两个方向也是安全失败但语义不贴切（第 2 轮复核 N-11）：正文改写成「至少 10 个字」会报「未找到门槛表述」；正文里匹配同一正则的无关数字（如示例「8.5 折」）会报「同一门槛出现多种表述」。
4. **独立复核**：第 1 轮 FAIL（应修 3）→ 第 2 轮 FAIL（应修 1：F-4）→ 第 3 轮 FAIL（应修 1：N-12 记录失实）→ 记录补登 → 第 4 轮轻量 PASS → 第 5 轮轻量 PASS（接替完成）。
5. **产品验收**：`NOT_PROVED`——全部为离线合成数据验收，未接真实上游与真实外部 LLM。
6. **`verify_dda_contract.py` 只证结构兼容**，不证上游数据质量；契约文件是取回时刻的只读副本（`1.0.2`）。

### 7.1 需 PM-Agent 或用户裁定的事项与转交项（第 1 轮独立复核提出；超出 Issue 字面范围，本变更未自行扩权）

7. **「主屏 0 处 Host 残留」的范围待裁定**（复核 S-1）。真实产品主屏 32 个状态可见「Host」为 0（复核者实证）。但 `apps/ao-workbench/server/synthetic-provider.mjs:203`「…请检查 Host 工具注册。」在缺工具的降级路径会作为助手正文流进聊天主屏；MCP资产 Tab 的「Host 已连接 / 等待 Host 连接」在二线区域（《工程规范》§5.2 允许）。AC-27-1 是否覆盖降级路径文案，请 PM／用户裁定；若是，属允许路径内一行改动。
8. **A2 的「与 `canApprove` 对齐」是否包含终态**（复核 S-2）。E0 已批准后「驳回」仍可点，点击后主屏 toast 显示内核原文（真实产品已复现）。Issue 字面要求的 `approvalId !== null` 已做；是否在已批准／已驳回终态下也禁用，请 PM／用户裁定。
9. **智能助手路径签发的工单在 M5 台账折扣仍为 `—`**（复核 S-3）。回执 `manifest` 只有 `prompt_discount_floor`、没有 `prompt_discount`；修它要动 `@ao/core` / `@ao/mcp` 的回执结构，超出 #27 允许路径。建议与 #16 的回执结构变更一并处理。
10. **A5 Clear 守卫的 `actionInFlight` 分支与三处 Map 接线的保护强度**（复核 S-4、S-5）。前者满足规格「或」的口径，但没有稳定用例（黑盒构造不出窗口，要钉需加测试缝或把守卫抽成纯函数）；后者只靠源码正则保护，更稳的做法是让上限可注入后走 HTTP 观察重放行为。
11. **`skills/drill/run-drill.mjs` 不在类型门禁内**（复核 S-8）。Issue 只点名两个测试文件，合规；`skills/**` 的主体逻辑（806 行 JS）仍在门外，建议登记后续。
12. **E2E spec 把证据路径硬编码在旧 Issue 目录**：`apps/ao-workbench/e2e/*.ts` 的证据目录指向 `.local/issue-12/e2e/` 与 `.local/issue-13/e2e/`，每次运行都会覆盖那两个目录里的截图（第 1 轮复核期间覆盖了 19＋4 个文件；主会话的两次 E2E 复跑同样如此）。属既有行为，不是本变更引入；被覆盖的是旧证据副本，不涉及受跟踪内容。建议后续把证据路径改到当前 Issue 目录或带时间戳。
13. **E2E 托管的开发服务器会在系统临时目录留下 `ao-workbench-*` 目录**（内含合成 `runtime.db`），不自动清理（既有行为）。
14. **发给内核的 `prompt_discount` 本身的浮点舍入伪差（第 2 轮复核 N-12，涉钱，转交；本行是应修 N1 的补登）**：`host-bridge.mjs` 用 `Number((discount / 10).toFixed(2))` 把折值折成比率，浮点 `toFixed` 在「两位小数半步」上同样有伪差——请求 7.45 实际按 0.74 签发（比常规舍入低 0.1 折）、7.25→0.72、8.25→0.82、8.65→0.86、9.75→0.97。该行为基线上就存在，不是本变更引入，是 F-4 的另一半根因；第 3 轮实测台账已如实显示这些生效值（「台账＝生效折扣」不变量成立），但**工单按哪个折扣签发**仍是原行为。建议与 #16 的回执结构变更一并处理（例如把比率改为显式两位小数语义或以分为单位的整数），请 PM 定归属。

### 7.2 修单后仍存活的变异体清单（第 2 轮复核 N-6c 要求登记）

第 2 轮复核 73 个变异体中存活 11 个；经修单 R1／R2 后的现状：

| 变异体 | 现状 | 处置 |
|---|---|---|
| B7-x2、A4-4、A4-5、A4-7、C9-8（第 1 轮应修对应） | 已被杀（修单 R1 补钉） | 闭环 |
| A4-9、A3-x6、B7-x7 | 已被杀（修单 R2 的 T4、T3、T5） | 闭环 |
| A6-1 | 两种配置下都被杀（修单 R2 的 T2 加固） | 闭环 |
| A4-5e | 存活——等价（不委托但内联同一表达式） | 无需处置 |
| A3-x1、A3-x1b | 存活——等价（当前 DOM 下排除清单不承重） | 无需处置 |
| A3-x2（第 1 轮原定义：「Host」在 `<details>` 内） | 存活 | 随 N-2／S-1 口径裁定（`<summary>` 与折叠明细是否算主屏） |
| A3-x2c（`<summary>` 标签加「Host」） | 存活 | 同上（N-2） |
| A3-x3（MCP资产 Tab 文案） | 存活 | 已登记第 7 条（S-1 裁定范围） |
| A5-busy-2、A5-4d | 存活 | 已登记第 10 条（S-4、S-5） |
| T6c（E2E `toFixed(2)`） | 存活——等价 | 无需处置 |
| F-4-b 的等价面（`foldLabelOf` 去 `.toFixed(1)`） | 新钉的 7.6／7.4／整数断言在该变异下不红（一位小数与整数等价），既有 7.555／7.8 变红 | 已披露（§2.2 实现者披露 2） |
| F4-b1（桥接 `effectiveDiscount` 的 `.toFixed(2)→.toFixed(1)`） | 存活——**等价**：`promptDiscount` 至多 2 位小数，×10 至多 1 位小数，1 位与 2 位舍入同值，不存在第 2 位半步边界 | 第 3 轮复核判定为等价变异体，无需处置；第 3 轮复核 N6 要求补登于此 |

## 8. 更正记录（第 1 轮独立复核后，2026-12-12）

由工程 Agent 会话作出，**待 PM-Agent 核验、用户可否决**；只改事实表述与措辞，不改 Issue 正文的九项目标与验收条目。

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C1 | 本文件 §1 | 未披露 A4 桥接侧 RED 是通过后回退补取 | §1 补记时间线并说明该 RED 本身是真实断言失败 | 复核 S-9 |
| C2 | 本文件 §4 | 列举 9 个属性「全部一致」，易被读成被删规则已被完全覆盖 | 写明取样范围，并补两处计算值确实变了、但对 SVG 节点无渲染效果 | 复核 S-7 |
| C3 | 本文件 §2 的 A3 行 | 「台账抽屉不计」 | 台账抽屉关闭时不在 DOM 里，打开后其文本会计入 | 复核 S-10 |
| C4 | 本文件 §6 的 R11 依据 | 「联动淘汰需要改动作键的对应关系，超出整理项范围」 | 该依据不成立（把决策挂到上下文条目下不需要改键）；只保留「超出整理项范围」 | 复核对 R11 的意见与设计评估 |
| C5 | 本文件 §7 第 1 条 | 「上下文缺失即 409，安全方向」只说了一半 | 补「先被淘汰的是上下文」「经典路径会再签发一张工单」与更稳的后续方向 | 复核设计评估（代码阅读与推演，未压测） |
| C6 | `spec.md` 头部基线哈希、§5 R1 依据、头部状态行 | 见 `spec.md` §7 的 C1–C3 | — | 主会话自查与复核 S-7 |
| C7 | 第 2 轮复核后的记录更正 | 本文件 R14 写「折扣单元格断言」、§7 第 3 条只登记了唯一性断言的一个方向、缺「修单后仍存活变异体清单」；`spec.md` §7 更正记录覆盖面不全 | R14 措辞统一为「台账断言」；§7 第 3 条补两个方向；新增 §7.2；`spec.md` §7 补 C4；`review.md` 第 1 轮转录的两处计数（51→45、A3-x2 表述）更正 | 第 2 轮复核 N-6、N-7、N-8、N-11 |

## 10. 独立复核结论与收口状态（2026-12-13）

| 轮次 | 档位 | 结论 | 明细 |
|---|---|---|---|
| 1 | 全量 | FAIL（阻断 0／应修 3／建议 10） | [review.md](review.md) §1 |
| 2 | 全量 | FAIL（阻断 0／应修 1（F-4）／建议 12） | [review.md](review.md) §2 |
| 3 | 全量（接替完成） | FAIL（阻断 0／应修 1（N-12 记录失实）／建议 5；功能面全部通过） | [review.md](review.md) §3 |
| 4 | 轻量（接替完成） | **PASS**（无阻断、无应修；建议 3） | [review.md](review.md) §4 |
| 5 | 轻量（接替完成） | **PASS**（无阻断、无应修；建议 1） | [review.md](review.md) §5 |

- 各轮复核者均自述为**作者侧预检**（派发方是工程 Agent 会话），不替代 PM-Agent 的回执核验；AC-27-5 是否成立由 PM-Agent 核验时认定。第 3 轮的两位接替者先后因账号级用量限额（429）中断，最后一位接替者独立重跑了 F-4 全链路 12 输入＋2 边界（`mismatch=0`）并独立复现 F4-a 变异被杀。
- **第 4、5 轮的档位保留意见（照实呈报，不写成全量 PASS）**：差异含用户确认记录块，按字面应升全量档；升档增量只剩记录类重查（第 4/5 轮已覆盖面），其中「引文逐字对照会话记录」恰为历轮 `NOT_PROVED`、须 PM 完成。是否升档／以 PM 收口核验等效覆盖，请 PM-Agent 裁量。
- **第 5 轮之后的改动只有记录类文字**（状态行同步、第 5 轮转录、本节），**未经独立复核**，在此披露。
- 留给 PM 的两条技术性提醒（第 5 轮 R15 补充）：① 本文件 §6「R15 及之后的实施裁定仍记『待 PM-Agent 核验、用户可否决』」指**写法与执行记录**待核验，R15 修法口径本身是用户拍板的，非未定；② N-12 转交 #16 时**勿只修回执结构**——工单签发折扣本身仍是旧 `toFixed` 行为（7.45 按 0.74 签发）。
- 最终候选：清单 `.local/issue-27/review/candidate-files.final.txt`、逐文件哈希 `candidate-manifest.final.sha256`。与第 5 轮清单相比仅 `result.md`、`review.md` 两个记录文件有变动；其余代码/测试文件与第 3 轮全量档受审状态逐字节相同。

## 11. PM-Agent 回执核验与收口记录（2026-12-13）

- **核验主体**：PM-Agent（Mac mini，用户确认承担本会话 PM-Agent）。
- **工程检查（PM 独立重跑）**：`PASS`——于工作树独立重跑 `pnpm check`（根 79 文件 / 2090 用例，`SMOKE_PASS 5 checks`，前端 16 文件 / 147 用例）、Playwright E2E（`10 passed`）、`node skills/drill/run-drill.mjs`（`6/6 PASS`）、`shell.test.tsx` 根/应用双配置 `act` 警告（均 `0`）、`tsc -p skills/tsconfig.json --listFiles`（覆盖 `pi-skills.test.ts` 与 `drill/scenarios.test.ts`）、DDA 契约 1.0.2（`PASS`）、仓库边界（`PASS`，0 violations）、`compileall` 与 `git diff --check`，退出码全 `0`。
- **独立复核认定**：`PASS`（PM 正式认定 AC-27-5 成立）。18/18 候选文件通过 `candidate-manifest.final.sha256` 校验，15 个非 `openspec` 代码/测试文件与第 3 轮全量档受审状态逐字节一致；PM 裁量第 4、5 轮轻量档与本次独立重跑及用户跨会话确认构成等效覆盖，无需为纯记录差异重跑全量档。
- **用户确认（2026-12-13）**：用户已明确「授权」确认：① 跨会话确认记录（开工口径、DDA 契约只读取回、R1–R14 含 R9/R11 风险接受、R15 F-4 修法、R16–R17）均属实；② 认定 A2（S-2 终态留后续）与 A3（S-1 抽屉/降级文案边界，含未接线的 `sse.ts:174`）达标；③ 转交归属：S-3（智能助手工单行折扣 `—`）与 N-12（`prompt_discount` 两位 `toFixed` 涉钱舍入，勿只修回执结构）归入 #16，其余低优整理项（根 `@types/node`、E2E 证据路径、A5 `actionInFlight` 用例）留后续整理；④ 授权 Git 交付、三端拉齐、工作树/分支清理与统一关单。
- **产品验收**：`NOT_PROVED`（离线合成数据收口整理，真实业务数据端到端留待后续联调验收）。

