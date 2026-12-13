# Issue #20 · PRD §1.4 Manifest schema 允许 `prompt_discount_floor` 为 `null` — 结果记录

- Change ID：`prd-manifest-schema-prompt-floor-null`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/20
- 执行角色：工程 Agent 会话 / 执行方（候选未提交，Git 交付归 PM-Agent）
- 规格：[spec.md](spec.md)｜复核记录：[review.md](review.md)（各轮结论的转录与处置）
- 状态：**工程 Agent 侧已收口**——第 1 轮独立复核 FAIL（应修 2）→ 修单 R1 → 第 2 轮 FAIL（应修 3，均在记录文件）→ 修单 R2 → 第 3 轮全量档 **PASS**（作者侧预检口径，见 §10）。待 PM-Agent 核验与 Git 交付。

## 0. 基线与证据位置

- 基线 `2743a70`，工作树 `.qoder/worktrees/issue-20-prd-manifest-schema`，分支 `worktree-issue-20-prd-manifest-schema`，零提交。
- DDA 契约文件：`.local/issue-20/domain-data-contract-v1.readonly.json`，SHA-256 `a858c2db2708816e7ab937c2d999e5f426515f5265e898523d32dd3364e78018`，契约版本 `1.0.2`（18 项资产）。用户 2026-12-12 选项问答「授权只读取回」，当日经 `macbook` 主机只读 `scp` 取回；未写对端任何文件，文件不入 Git。
- 证据目录（均不入 Git）：第 1 段 RED `.local/issue-20/red/`、日志 `.local/issue-20/logs/`；第 1 轮复核 `.local/issue-20/review/round1/`；修单 R1 `.local/issue-20/fix-r1/`；第 2 轮复核 `.local/issue-20/review/round2/`；第 3 轮复核 `.local/issue-20/review/round3/`；修单 R2 `.local/issue-20/fix-r2/`（含隔离副本 `mut/`，日志自带 `EXIT:` 行）；主会话复跑日志 `.local/issue-20/logs/pm-recheck-*.log`（第 1 段后）与 `pm-recheck2-*.log`（修单 R1 后）。

## 1. 执行方式

1. 工程 Agent 会话起草规格，派发「SDD·TDD 实现者」子代理实现第 1 段，交回后做段间核对（改动范围、逐文件通读 diff、RED 日志逐条核对、亲自复跑门禁）。
2. 派发「SDD·TDD 独立复核者」做第 1 轮全量档复核，结论 FAIL（阻断 0／应修 2／建议 13，25 个变异体杀死 22 个），详见 [review.md](review.md)。
3. 工程 Agent 会话按复核发现派发修单 R1（只给差异）：改 PRD 注记措辞与事实表述、把候选内 4 处 PRD 行号引用改成章节锚点、移植复核者给的补强用例；规格与记录文件由主会话自己更正（`spec.md` §8、本文件 §8）。
4. 主会话对候选文件做过的直接改动，逐处披露：
   - 第 1 段后：`mock-05.test.ts` 文件末尾补换行符。该文件在基线上就以无换行结尾（末字节 `3b`），实现者沿用了这个状态；补换行是主会话顺手对齐仓库多数文件的风格，不是实现者缺陷，不改变任何语句。
   - 修单 R1 后：PRD 注记里一处措辞由主会话改准（原地改一行，行数不变），见 §8 更正 C3。
5. 第 2 轮独立复核（全量档）结论 FAIL（阻断 0／应修 3／建议 4），3 条应修都在记录文件里：2 条是主会话记录里的不实陈述（§8 C5、C6），1 条是主会话重写本文件时弄丢了 agent-spec 核对结论（§8 C7）。修单 R2 没有再派子代理，由主会话直接完成：更正 3 份记录文件，并在 `mock-05.test.ts` 的示例用例里加 1 行断言。
   - 修单 R2（主会话直接改动）：`mock-05.test.ts` 示例用例补 `expect(example['prompt_discount_floor']).toBe(0.7)`，钉住 PRD 合法示例的数字形态（见 §4.4）。

## 2. 交付文件

| 文件 | 改动 | numstat |
|---|---|---|
| `docs/prd/ao-workbench-prd-v2.0.md` | 仅 3 处：① 头部新增 1 行「变更注记」（版本号不变）；② §1.4 的 `prompt_discount_floor` 改为 `"type": ["number", "null"]`、`minimum: 0`、`maximum: 1`、加 `$comment`；③ 代码块后补「契约变更（R36，2026-12-12）」说明 5 条（为什么允许 `null`／语义边界／必填不变／消费方／来源与双边验收）。`required` 清单、合法示例、其余章节未动 | 15 / 1 |
| `packages/ao-core/src/fixtures/mock-05.ts` | `Mock05Manifest.prompt_discount_floor: number \| null`＋字段注释；文件头注释补类型收宽说明；两处 PRD 行号引用改为章节锚点。`manifest_sample` 保持 `0.7` | 10 / 4 |
| `packages/ao-core/src/fixtures/mock-05.test.ts` | 新增用例组「PRD §1.4 Manifest schema 的 `prompt_discount_floor` 契约」共 16 条；两处既有断言在类型收宽后显式收窄；两处 PRD 行号引用改为章节锚点 | 201 / 9 |
| `openspec/changes/prd-manifest-schema-prompt-floor-null/{spec,result,review}.md` | 契约变更规格、结果记录、复核记录 | — |

- `git diff --stat`：`3 files changed, 226 insertions(+), 14 deletions(-)`。
- PRD 行数 952 → 966（净增 14 行），SHA-256：基线 `e0005adcffc277b401c8cfc4bbef05602e90a3883762d271a87203157cac8d3c` → 修订后 `be69e0369a2752269011384540d1e77c74c6ad04ed4e52719c23bffdd0a3a969`。
- PRD 净增行数使仓内硬编码 PRD 行号的代码注释整体下移 14 行。候选内的 4 处已改为章节锚点；范围外 6 处见 §7 第 1 条。

### 2.1 契约用例组的构成（`mock-05.test.ts`，共 16 条）

| 来源 | 用例 | 取得方式 |
|---|---|---|
| 第 1 段 | 契约定义（类型集合、上下界、仍为必填）；`$comment` 含 `null`／`倍率`／`正价`；合法 `0.7`／`0`／`1`／`null`；非法 `-0.1`／`1.4`／`'0.7'`／`true`；`manifest_sample` 的 `0.7` 与 `null` 形态均合法 | 11 条，其中 4 条有真实 RED |
| 修单 R1 | 非法 `NaN`、`Infinity`（2 条）；反向对照（不含 `null` 的旧定义必须拒绝 `null`）；契约定义不得含手写校验器不认识的关键字；PRD §1.4 合法示例与 schema 一致 | 5 条；类型集合断言由 `toContain` 收紧为精确相等；`NaN` 有真实 RED |
| 修单 R2 | 示例用例补 1 行断言：PRD 合法示例的底线保持 `0.70`（不新增用例） | 1 行断言，无 RED（见 §4.4） |

校验规则读自 PRD 里解析出的 schema 定义（`type` / `minimum` / `maximum`），不硬编码、未引入新依赖；JSON 的 number 必须有限（`Number.isFinite`）。

## 3. 验收对照

| AC | 结论 | 依据 |
|---|---|---|
| AC-20-1 规格完整记录理由、兼容策略、受影响下游（#9/#12/#13/#14）与验收条款 | PASS | `spec.md` §1（理由与边界）、§3（兼容策略与四个下游，含「MCP 工具返回校验不受影响」的结论）、§4（验收矩阵）、§6（实施裁定）、§7（后续事项）、§8（更正记录）。第 1 轮复核对 E1 的差异项（F2）已更正并经第 2 轮复核确认闭环；第 2 轮指出的头部基线哈希不实已按 `spec.md` §8 C6 更正，已于第 3 轮全量复核确认闭环 |
| AC-20-2 PRD §1.4 允许 `number`（`[0, 1]`）或 `null` 且语义边界清晰 | PASS | schema 定义见 §2；语义边界同时落在 `$comment` 与正文说明：`null` 仅限「已有货品倍率＋毛利红线未接入＋正价（折率 = 1）签发」，此时折率必须为 1（折率 < 1 时内核 Fail-Closed，不会签发）。第 2 轮复核对 PRD 新增文字逐句做了事实核对，未发现未证实的断言 |
| AC-20-3 `0.7`／`null`（合法）与越界（`<0`／`>1`／字符串等非法）具备契约／夹具校验测试并 PASS | PASS | `mock-05.test.ts`：`22 passed (22)`（文件内既有 6 条＋契约用例组 16 条） |
| AC-20-4 全仓回归与固定检查 PASS | PASS | §5，退出码全 `0` |
| AC-20-5 独立只读复核 PASS | PASS（作者侧预检口径） | 第 1 轮 FAIL（应修 2）→ 第 2 轮 FAIL（应修 3，均在记录文件）→ 第 3 轮全量档 PASS（阻断 0／应修 0／建议 3），结论转录于 `review.md`。复核者自述为作者侧预检，本条是否成立由 PM-Agent 核验时认定 |

## 4. TDD 证据

### 4.1 第 1 段

- **RED（真实断言失败）**：`.local/issue-20/red/red-mock-05-prompt-discount-floor-contract.log` —— 改动 PRD 前 `4 failed | 13 passed (17)`，4 条均为 `AssertionError`：① `expected [ 'number' ] to include 'null'`；② `$comment` 缺失；③ `null` 被旧 schema 判为不合法；④ `manifest_sample` 的 `null` 形态不合法。
- **RED（类型级）**：`.local/issue-20/red/red-mock05-manifest-floor-null-type.log` —— `tsc -p packages/ao-core/tsconfig.json` 报 `mock-05.test.ts(297,60): error TS2322: Type 'null' is not assignable to type 'number'`。
- 第 1 轮复核用候选测试文件对基线重放，失败用例、断言文本、行列号与上述两份日志逐字一致。
- **如实标注「无 RED」**：`0.7`／`0`／`1` 合法与 `-0.1`／`1.4`／`'0.7'`／`true` 非法共 7 条，以及既有 6 条用例，在改动前即通过（RED 日志中为 ✓，合计 `13 passed`）——属「现状正确，钉住漂移」，区分度由变异测试证明。

### 4.2 修单 R1

- **RED（真实断言失败）**：`.local/issue-20/fix-r1/red-s5a-nan.log` —— 只加 `NaN`／`Infinity` 两条非法用例、校验器尚未补 `Number.isFinite` 时 `1 failed | 18 passed (19)`，失败的是「非法取值 NaN（非有限数） 被 PRD §1.4 定义拒绝」（`AssertionError: expected true to be false`）。`Infinity` 一条在修前即通过（`maximum: 1` 已能拒绝 `+Infinity`），所以 RED 只有 `NaN` 一条。
- **GREEN**：`green-s5b-isFinite.log`（19 passed）→ 移植其余用例后 `01-vitest-target-final.log`（`22 passed`）。
- **如实标注「无 RED」**：反向对照、关键字集合、示例一致 3 条在现实现上直接通过；类型集合精确相等 1 条同理。区分度由变异体重放证明（下表）。

### 4.3 变异测试

第 1 轮复核（25 个，22 杀死／3 存活）全表见 [review.md](review.md) §1.6。修单 R1 后在 `.local/issue-20/fix-r1/mut/` 的隔离副本里重放上轮存活与相关变异体（对照组 22 passed）：

| 变异体 | 改了什么 | 第 1 轮 | 修单 R1 后 | 杀死它的用例 |
|---|---|---|---|---|
| M10 | 校验器把 `null` 映射成 `'number'` | 存活 | 杀死（1 failed / 21 passed） | 反向对照：不含 `null` 的旧定义必须拒绝 `null` |
| M18 | PRD 该属性加 `"exclusiveMaximum": 0.5` | 存活 | 杀死 | 契约定义不得含手写校验器不认识的关键字 |
| M12 | PRD `type` 加宽为含 `"string"` | 杀死（1 条路径） | 杀死（2 条路径） | 契约定义（精确集合）＋非法取值 `'0.7'` |
| 示例变异 | PRD §1.4 合法示例的底线改成 `1.4` | 无此用例 | 杀死 | PRD §1.4 合法示例与 schema 一致 |

M20（去掉数组类型映射）是等价变异体，已按复核建议删掉该死分支，不再适用。候选文件上未做任何原地变异。第 2 轮独立复核在新隔离副本里全量重做了 48 个变异体：38 杀死／10 存活，存活的全部是等价变异体或按构造必存活的删改断言类，上轮存活的 M10、M18 已被杀（全表见 [review.md](review.md) §2.5）。

### 4.4 修单 R2

- **改动**：示例用例补 1 行断言，钉住 PRD 合法示例的底线是 `0.70`。第 2 轮复核的等价变异体 X02／X03 指出：把 PRD 示例的底线改成 `null` 或 `0.50` 不会有任何用例变红——示例与夹具 `manifest_sample` 同为「红线已知」的样例（R15／R3），这一事实此前没有钉住。
- **无 RED**：该断言在现实现上直接通过，属钉住用例。
- **区分度靠变异体重放**（`.local/issue-20/fix-r2/`，新建隔离副本，对照组 `22 passed`）：

| 变异体 | 改了什么（副本内） | 结果 | 失败断言 |
|---|---|---|---|
| X02 | PRD §1.4 示例的 `"prompt_discount_floor": 0.70,` 改成 `null` | 杀死（1 failed / 21 passed） | `expected null to be 0.7` |
| X03 | 同上改成 `0.50` | 杀死（1 failed / 21 passed） | `expected 0.5 to be 0.7` |

- **如实说明一次作废的重跑**：第一次重放时在副本里用 `pnpm vitest` 启动，触发了 pnpm 的自动安装检查，因副本的 `node_modules` 是软链而失败，对照组本身就 `EXIT:1`，那一轮的三个结果作废；改为直接调用 `node_modules/.bin/vitest` 后重跑得到上表。作废那次的日志已被重跑覆盖。重放后副本内的 PRD 已还原并与候选逐字节一致，候选文件上未做任何原地变异。

## 5. 检查命令与退出码

| 命令 | 第 1 段实现者 | 修单 R1 实现者 | 主会话（修单 R1 后复跑，`logs/pm-recheck2-*.log`，`EXIT:` 行写在日志内） |
|---|---|---|---|
| `pnpm vitest run packages/ao-core/src/fixtures/mock-05.test.ts` | 0（17 passed） | 0（22 passed） | 0（`1 passed` 文件 / `22 passed (22)`） |
| `pnpm exec tsc -p packages/ao-core/tsconfig.json` | 0 | 0 | 0 |
| `pnpm check` | 0 | 0 | 0：根 `78 passed (78)` 文件 / `2058 passed (2058)`；覆盖率 `96.21 / 92 / 97.8 / 97.61`；sdk-boundary `ok: true`、`violations: []`；`SMOKE_PASS 5 checks`；前端 `15 passed (15)` 文件 / `123 passed (123)` |
| `verify_repository_boundary.py` | 0 | 0 | 0：`pass: true`、`findings: []` |
| `python3 -m compileall -q src tests` | 0 | 0 | 0 |
| `verify_dda_contract.py --contract .local/issue-20/domain-data-contract-v1.readonly.json` | 0 | 0 | 0：`result: PASS`，契约 `1.0.2`／消费声明 `1.0.0`，5 条拒绝路径 |
| `git diff --check` | 0 | 0 | 0 |

**修单 R2 后主会话复跑**（`.local/issue-20/fix-r2/`，`EXIT:` 行写在日志内）：目标用例 `22 passed (22)`、`tsc`、`pnpm check`（根 `78 passed (78)` 文件 / `2058 passed (2058)`，覆盖率 `96.21 / 92 / 97.8 / 97.61`，`SMOKE_PASS 5 checks`，前端 `15 / 123`）、三项固定检查、`git diff --check`，全部 `EXIT:0`。

**关于日志自证退出码的如实说明**（按目录逐份 `grep "^EXIT:"` 数过）：

- 第 1 段实现者名下 9 份日志没有 `EXIT:` 行（边界检查 2、`compileall` 2、契约检查 2、目标用例、类型检查、`pnpm install` 各 1），`red/` 下 2 份 RED 日志也没有；它们的退出码只见于实现者回报。第 1 轮复核者与主会话各自独立实跑均为 0。实现者名下带 `EXIT:` 行的是 `logs/full-check.log`。
- 主会话第 1 段后的复跑日志里，5 份没有把 `EXIT:` 行写进文件（`pm-recheck-mock-05`、`-ao-core-tsc`、`-boundary`、`-compileall`、`-dda-contract`，输出在会话里）；`pm-recheck-pnpm-check.log` 有。
- 修单 R1 目录下的 12 份带 `EXIT:` 行的日志（门禁运行、RED／GREEN 运行与自检输出）与主会话的 7 份 `pm-recheck2-*.log` 都把 `EXIT:` 行写在文件内。例外：`fix-r1/08-line-locations.log` 是诊断性输出，不是门禁运行。
- 修单 R2 的日志在 `fix-r2/`，门禁与重放日志全部带 `EXIT:` 行。

环境准备：本工作树原无 `node_modules`，第 1 段实现者执行了 `pnpm install --frozen-lockfile`（`EXIT:0`，锁文件未变），属环境准备，非交付内容。

**用例数对账**（从日志逐文件读取）：`mock-05.test.ts` 6（基线）→ 17（第 1 段）→ 22（修单 R1）；根运行 2042 → 2053 → 2058。

## 6. 实施裁定执行情况

规格 §6 的 R1–R5 均已执行；主会话追加的裁定如下（原记「待 PM-Agent 核验、用户可否决」）：

**用户确认（2026-12-12 选项问答）**：就「Issue #20 的实施裁定 R1–R11 是否确认」，用户选择「**全部确认 (Recommended)**」，选项说明原文：「R1–R11（含 PRD 头部版本号不变＋变更注记、示例钉 0.70、行号引用改锚点等）均按现裁定；R6 的风险接受一并知悉」。R1–R11 自此视为已确认；仍待 PM-Agent 在回执核验时复查。

| # | 裁定 | 依据与代价 |
|---|---|---|
| R6（修订） | PRD 头部**版本号不改**，但在「文档状态」后新增 1 行「变更注记」指向 §1.4 与本规格 | 原裁定是只在 §1.4 加局部注记。第 1 轮复核指出：头部「已评审定案」与一处只在 §1.4 可见的修订并存，且 `ao-workbench-prd-and-ui-demo` 记录的冻结哈希已不再匹配——采纳其建议，加一行不改版本号的指针。代价：PRD 多增 1 行，硬编码行号的整体漂移量由 13 变 14 |
| R7 | 接受实现者在 R1 之外补的两条机检断言（字段仍必填；`$comment` 含 `null`／`倍率`／`正价`） | 分别是 `spec.md` §2 第 1 条与 R4 的可机检落点；`$comment` 只查三个子词偏弱，作为冒烟钉可接受 |
| R8 | 候选内 4 处 PRD 行号引用改为章节标题锚点「PRD §3.5『5 渠道结构化槽位模板与 1 拍 N 变裂变规则』表」，不写行号 | 第 1 轮复核 F1：本次插入使行号失实。锚点不随行号漂移；范围外 6 处不在授权路径，见 §7 第 1 条 |
| R9 | 采纳复核者给的 5 条补强（反向对照、关键字集合、类型集合精确相等、`NaN`／`Infinity`、PRD 示例一致），并删掉校验器的死分支 | 第 1 轮复核 B1–B6；补强用例中只有 `NaN` 有 RED，其余靠变异体重放证明区分度 |
| R10 | 契约定义里出现手写校验器不认识的关键字时测试变红（而不是静默忽略） | 无法判定的约束往「变红」倒：PRD schema 日后若加 `enum`、`exclusiveMaximum` 等，必须同步校验器或另议，不能让测试照绿 |
| R11 | PRD §1.4 合法示例的底线保持数字形态 `0.70`，由示例用例钉住；`null` 形态只由契约用例里的构造对象覆盖 | 第 2 轮复核 N7：示例改成 `null` 或别的合法数字此前不会有用例变红。示例与夹具 `manifest_sample` 同为「红线已知」的样例（R15／R3），两者应保持一致 |

### 6.1 下游核对结论（规格 §2 第 4 条与 R5 要求记入本文件；修单 R2 恢复）

- **`docs/prd/ao-workbench-v2-agent-spec.md`：无需同步、未改。** 全文件 `prompt_discount_floor` 出现 0 次；Manifest 在 `ao_issue_content_workorder` 的 `outputSchema` 里只是 `"manifest": { "type": "object" }`，无字段约束；文中的「7.0 折红线／`DISCOUNT_BELOW_70`」约束的是 `proposed_discount`／`prompt_discount`，与本字段无关。第 1 轮复核者独立核对属实。
- **前端（#12/#13）：已兼容，无需改动。** `apps/ao-workbench/src/lib/cards.ts` 的 `numberOf()` 对非有限数字返回 `null`，`presentWorkOrder` 对 `null` 显示「折扣底价未提供」。两轮复核者都做了函数级探针；该呈现没有测试钉住，列为转交项（§7 第 5 条）。
- **MCP 工具返回校验（#9）：不受影响。** 依据同第一条。
- **AO 仓内合成 DOA 形状：与修订后 schema 不一致，是已知边界。** 见 §7 第 2 条。

## 7. 范围外发现与转交项（未改动）

1. **代码注释里硬编码的 PRD 行号引用，范围外 6 处因本变更失实**（历史 openspec 记录按原位归档不动）。不在本 Issue 允许路径，交 PM-Agent 决定并入哪个 Issue 或作小改动处理。修单 R1 后的现行位置：

| 文件:行 | 现写法 | 内容现在的位置 |
|---|---|---|
| `packages/ao-core/src/fixtures/mock-07.ts:130` | 「PRD 第 3.7 节行 682」 | 696 行（MAE 公式） |
| `packages/ao-core/src/fixtures/mock-07.test.ts:20` | 「PRD 第 3.7 节（行 682）公式」 | 696 行 |
| `packages/ao-core/src/fixtures/mock-07.test.ts:35` | 「PRD 第 3.7 节（行 682）公式」 | 696 行 |
| `packages/ao-core/src/fixtures/mock-07.test.ts:151` | 用例标题「…且按 PRD 682 行公式复算 MAE 与 TopK=2/3」 | 696 行 |
| `packages/ao-core/src/runtime/ledgers.ts:4` | 「PRD 第 914–928 行 §5.6」 | 标题 928 行、台账表 932–942 行 |
| `packages/ao-core/src/runtime/ledgers.test.ts:11` | 「PRD 第 914–928 行 §5.6」 | 标题 928 行、台账表 932–942 行 |

   **清单来源的更正**：第 1 轮复核与本文件上一版都记成 5 处，漏了 `mock-07.test.ts:151`。主会话当时声明「全仓扫描确认只有这 5 处」并不成立——所用的字节式正则没覆盖「数字＋行」的写法（如「PRD 682 行」）。上表以第 2 轮复核按 7 类写法扫描 371 个文件的结果为准（`.local/issue-20/review/round2/07-scan-prd-line-refs.log`）；第 3 轮复核者独立扫描并逐条打开核对，指向 PRD v2.0 的范围外引用恰为这 6 处。建议 PM-Agent 一并把这 6 处改成章节锚点，避免下次 PRD 改动再漂移。
2. **AO 仓内合成 DOA 形状与修订后 schema 不一致**：`packages/ao-mcp/src/upstream/data/shacl-shapes.ts` 的 `ContentWorkOrder` 把 `prompt_discount_floor` 定为 `number[0,1]`，`doa_validate_shacl(ContentWorkOrder)` 会拒绝 `null` 底线的 Manifest。它是 AO 自有的 synthetic 字面量（文件头自述），不是上游 DOA 的工件。现有 Skill 流程里没有对已签发 Manifest 做这一步校验的环节，目前是潜在偏差而非运行故障。后续路径见 `spec.md` §7，交 PM-Agent 定归属。
3. **上游 DOA 是否已有 `ContentWorkOrder` SHACL 及其类型**：`NOT_PROVED`——本仓没有上游 DOA 的工件可核。
4. **`agent-spec` 的 `ao_eval_map_and_push` outputSchema 中 `discount_floor_applied` 仍为 `"type": "number"`**，而内核 `packages/ao-core/src/m3/types.ts` 已是 `number | null`。Issue #27 正文已把该空档记为「与 #16 协同处理」，此处只做交叉指认。
5. **前端对 `null` 的呈现没有测试钉住**：`apps/ao-workbench/src/lib/cards.ts` 对 `null` 显示「折扣底价未提供」属实（第 1 轮复核者做了函数级探针，3 passed），但 `cards.test.ts` 等只有 `0.7` 用例。不在 #20 允许路径，建议随 #12／#13 的回归或后续 Issue 补钉。
6. **`null` 底线的 Manifest 没有「落盘后读回」的用例**（第 3 轮复核信息项 I3）：`packages/ao-mcp/src/runtime/hydrate.test.ts` 只有 `0.7` 的读回用例。与 §9「贯通链是间接的」同一类，不在 #20 允许路径。
7. **本地 `main` 已前进**：候选基于 `2743a70`；收口时本地 `main`／`origin/main` 已到 `bbc6187`（PR #28，只新增 1 份讨论稿文档），`merge-base` 仍是 `2743a70`，与候选文件无交集。合并由 PM-Agent 处理。

## 8. 更正记录（2026-12-12）

### 8.1 第 1 轮独立复核后（C1–C4）

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C1 | 本文件 §1.7（第 1 版） | 「上游 DOA 侧 `ContentWorkOrder` SHACL 仍为 `number`……属跨仓契约事项」 | 改为 §7 第 2、3 条：AO 仓内合成形状仍为 `number`；上游实际状态 `NOT_PROVED` | 复核 F2：`shacl-shapes.ts` 是 AO 自有的 synthetic 字面量，全仓没有上游 DOA 的工件 |
| C2 | 本文件 §1（第 1 版）执行方式 | 「实现者交付的版本缺 EOF 换行，原文件有」 | 见 §1 第 4 条：基线该文件本就以无换行结尾 | 复核 B7：`git show 2743a70:…/mock-05.test.ts \| tail -c 1` 为 `3b` |
| C3 | PRD 注记「来源与双边验收」 | 「……AO 自有的 synthetic 字面量，对齐源即本节 schema」（主会话给修单的措辞） | 「……文件头自述其对齐源是 PRD 与 MOCK 夹具的对象形态，并非上游 DOA 的工件」 | 主会话自查：那个文件头的自述里有一个 PRD 里查不到的字面说法（「§5.5 Manifest 必填清单」），冻结文档不应转述一个无法确认的指针，只引可逐字核实的那部分 |
| C4 | 本文件 §1.4（第 1 版） | 「退出码一律以 `> 日志 2>&1; echo EXIT:$?` 读取」 | 见 §5 的如实说明 | 复核 B8：第 1 段多份日志未写入 `EXIT:` 行（准确计数见 §5 与下方 C8） |

### 8.2 第 2 轮独立复核后（C5–C9）

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C5 | 本文件 §7 第 1 条；`spec.md` §7 末条；`review.md` §1.12 | 「范围外 5 处」「全仓扫描确认只有这 5 处」 | 6 处，补 `mock-07.test.ts:151`，并写明原扫描漏掉它的原因 | 复核 N1：第 1 轮与本文件上一版都漏了这一处，原扫描正则不覆盖「数字＋行」的写法 |
| C6 | `spec.md` 头部基线行 | 一串在 7 位短哈希后手工续写的「完整哈希」，仓内并不存在 | `git rev-parse` 取得的完整哈希 | 复核 N3。同一串也写进了 Issue #27 的规格头部，在该 Issue 的候选里另行更正 |
| C7 | 本文件 §6.1 | 修单 R1 整篇重写本文件时，把 agent-spec 核对结论弄丢了，且 §1 没有披露 | 恢复为 §6.1「下游核对结论」，§1 第 5 条披露 | 复核 N2：规格 §2 第 4 条要求该结论记入本文件。此后对记录文件只做逐处编辑，不再整篇重写 |
| C8 | 本文件 §5 的日志退出码说明 | 「第 1 段实现者的 13 份日志…」计数与归属不准（其中 5 份其实是主会话自己的） | 按目录逐份 `grep "^EXIT:"` 重数后改写 | 复核 N5 |
| C9 | `spec.md` §7 末条的指针 | 「清单与现行行号见 `result.md` §1.7」（现行本文件没有 §1.7） | 「见 `result.md` §7 第 1 条」 | 复核 N4 |

### 8.3 第 3 轮独立复核后（仅措辞，C10）

| # | 位置 | 更正前 | 更正后 | 依据 |
|---|---|---|---|---|
| C10 | 本文件 §6 的 R8 行；§7 第 1 条；§3 的 AC-20-5 行 | R8 行仍写「范围外 5 处」；「扫描 371 个非 openspec 文件」（371 实为总扫描数）；AC-20-5 写「FAIL → 待复核」（「待复核」不是约定状态词） | 依次改为 6 处、「扫描 371 个文件」、`PASS`（最近一轮）并注明口径 | 第 3 轮复核 Q1 与两处不计入分级的措辞提示 |

## 9. 未验证项与风险

- **独立复核**：第 3 轮全量档 PASS（作者侧预检口径，不替代 PM-Agent 核验）。**第 3 轮之后的改动只有记录类文字**（本文件、`spec.md`、`review.md`），未经独立复核，见 §10。
- **产品验收**：`NOT_PROVED`——本变更是契约与文档对齐，未做任何真实业务数据端到端。
- **`verify_dda_contract.py` 只证结构兼容**，不证上游数据质量；契约文件是取回时刻的只读副本（`1.0.2`）。
- **「内核产出的 Manifest 符合 PRD schema」这条链是间接的**：契约用例只拿构造对象与 PRD 示例对着 PRD schema 校验，内核侧的 `null` 行为由 `issue-workorder.test.ts` 既有用例单独钉住，两者之间没有一条贯通的用例（第 1 轮复核意见 3 的提醒）。可在后续 Issue 的内核测试里补。
- **历史变更记录里的 PRD 哈希与行号未改写**：`openspec/changes/ao-workbench-prd-and-ui-demo` 等记录指向当时的版本，按「历史原位归档」保持不动。
- **PRD 合法示例未改**：示例仍是数字形态 `0.70`；现已纳入 schema 校验，并由示例用例钉住数值（修单 R2）。
- **DDA 契约文件取回过程「只读、未写对端」**：`NOT_PROVED`——没有留存取回命令的日志，只核对了文件哈希与契约检查结果。
- **修单 R2「作废的一次重跑」**：`UNKNOWN`——那次失败的日志已被重跑覆盖，无法直接复核；第 3 轮复核者记 `UNKNOWN`，旁证（真实工作区 `node_modules/.bin/` 下两个垫片的修改时间与副本建立同一秒）与所述相符。
- **基线根用例数 2042**：前两轮是推得的；第 3 轮复核者在副本内以基线文件实跑根 `vitest run`，得 `78 passed (78)` 文件／`2042 passed (2042)`。
- **「成本红线接入后内核不再产出新的 `null`」**：PRD 注记里这一句是对 #14 的前瞻性要求，尚未实现，`NOT_PROVED`。
- **两段选项问答的逐字原文**：`spec.md` 头部已补引；是否逐字属实发生在派发方会话，工作区无法核对，待 PM-Agent 对照会话记录确认。
- **PRD v2.0 的内容与冻结记录不再逐字节对应（请 PM-Agent 与用户过目）**：`ao-workbench-prd-and-ui-demo` 记录的冻结哈希是 `e0005adc…`（952 行），现为 `be69e036…`（966 行），版本号未变。这是「冻结基线文档在版本号不变的前提下原地修订」的处理方式是否被接受的遗留项，属风险接受，不写成复核 PASS。

## 10. 独立复核结论与收口状态（2026-12-12）

| 轮次 | 档位 | 结论 | 明细 |
|---|---|---|---|
| 1 | 全量 | FAIL（阻断 0／应修 2／建议 13） | [review.md](review.md) §1 |
| 2 | 全量 | FAIL（阻断 0／应修 3／建议 4） | [review.md](review.md) §2 |
| 3 | 全量 | **PASS**（阻断 0／应修 0／建议 3） | [review.md](review.md) §3 |

- 三轮复核者都自述为**作者侧预检**（派发方是工程 Agent 会话），不替代 PM-Agent 的回执核验；AC-20-5 是否成立由 PM-Agent 核验时认定。
- **第 3 轮之后的改动只有记录类文字**（本文件、`spec.md`、`review.md`：转录第 3 轮结论、更正措辞、收口），**未经独立复核**，在此披露。
- 第 3 轮 3 条建议的处置：
  - Q1（`result.md` 两处计数措辞残留）——已更正。
  - Q2（夹具类型只钉住「收窄」方向，加宽不会被 vitest 或 tsc 发现）——**未采纳**：候选已通过全量档，不再追加测试改动。复核者给的可直接使用的类型相等断言在 `.local/issue-20/review/round3/suggested-type-pin.mock-05.test.snippet.txt`（复核者已在副本实测能杀对应变异体），留 PM-Agent 决定是否另起小改动。
  - Q3（`$comment` 断言只钉三个子词）——属 R7 已披露的风险接受，是否收紧由 PM 定。
- 复核者另点出、需 PM-Agent 与用户过目的事项（不改用户已确认的 R36 决定）：R6（冻结 PRD 在版本号不变的前提下原地修订，§9 末条）；规格更正方式（§3、§6 R2、§7 原地改写并留痕，是否属「已确认部分」由 PM 认定）；SDD 硬门的确认记录在工作区无法核对。
- 最终候选：清单 `.local/issue-20/review/candidate-files.final.txt`、逐文件哈希 `candidate-manifest.final.sha256`。记录类文件在第 3 轮后有变动，故与第 3 轮清单不同；PRD、`mock-05.ts`、`mock-05.test.ts` 与第 3 轮通过时逐字节相同。

## 11. PM-Agent 回执核验与收口记录（2026-12-13）

- **核验主体**：PM-Agent（Mac mini，用户确认承担本会话 PM-Agent）。
- **工程检查（PM 独立重跑）**：`PASS`——于工作树独立重跑 `mock-05.test.ts`（`22 passed`）、`pnpm check`（根 78 文件 / 2058 用例，覆盖率 96.21 / 92 / 97.8 / 97.61，`SMOKE_PASS 5 checks`，前端 15 文件 / 123 用例）、DDA 契约 1.0.2（`PASS`）、仓库边界（`PASS`，0 violations）、`compileall` 与 `git diff --check`，退出码全 `0`。
- **独立复核认定**：`PASS`（PM 正式认定 AC-20-5 成立）。`docs/prd/ao-workbench-prd-v2.0.md`、`packages/ao-core/src/fixtures/mock-05.ts`、`mock-05.test.ts` 与第 3 轮全量 PASS（`r3` 清单）逐字节一致；核验中发现 `.local/issue-20/review/candidate-manifest.final.sha256` 在 `2026-12-12 21:54` 补录 R1–R11 确认后未刷新（`.local/` 不入 Git，不阻断交付），另已顺手更正 §3 AC-20-1 依据栏滞后的「待第 3 轮复核确认」措辞。
- **用户确认（2026-12-13）**：用户已明确「授权」确认：① 跨会话确认记录（开工口径、DDA 契约只读取回、R1–R11 含 R6 风险接受及 `spec.md` 原位更正留痕）均属实；② Q2/Q3 不退回返工；③ 转交归属：`shacl-shapes.ts` 合成 DOA 形状拒绝 `null` 归入 #15，`discount_floor_applied` 类型空档留 #16，范围外 6 处 PRD 硬编码行号引用与前端/`hydrate` 的 `null` 用例留后续整理单；④ 授权 Git 交付、三端拉齐、工作树/分支清理与统一关单。
- **产品验收**：`NOT_PROVED`（本变更为契约与文档对齐，真实业务数据端到端留待后续联调验收）。

