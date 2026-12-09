# 独立复核记录 · ao-core-foundation-ts-monorepo（Issue #5）

- 日期：2026-12-08（第 1、2 轮）～ 2026-12-09（第 3 轮）
- 复核者：`SDD·TDD 独立复核者` 子 agent（每轮一位，均未参与任何实现；主仓只读、零 git 命令）
- 规格：[spec.md](spec.md)；结果：[result.md](result.md)
- 记录方式：复核者把结论写在回复里，由 PM-Agent（主会话）如实转录于本文件；发现项的 `file:line` 以复核当时的文件为准
- 候选身份：基线 `7b9fbe0`、零提交。候选为未跟踪新文件，逐轮清单与哈希（不入 Git，位于 `.local/issue-5/review/`）：
  - 第 1 轮：52 个文件，清单 `candidate-files.txt`（SHA-256 `28d22fb49fb1c33aeee3d0a8ca8dc1b0bfaea105dad8ca25d357ead9d4621613`），逐文件哈希 `candidate-manifest.sha256`（SHA-256 `bc16891ac876bc2c367152cde144cf6e93f710a7bc34686da12811a43dc2c915`）
  - 第 2 轮：55 个文件，清单 `candidate-files.r2.txt`（SHA-256 `6d6c933a7875dad2ca22e7c96bceddc56333227632d9bf29a7c924d8fd207c55`），逐文件哈希 `candidate-manifest.r2.sha256`（SHA-256 `7fbd4c2332d4f2c71981b55a70ee1a66b90de7e8a8405e0304d0258ad0195478`）
  - 第 3 轮：55 个文件（集合同第 2 轮，改动 10 个），清单 `candidate-files.r3.txt`（SHA-256 同第 2 轮清单），逐文件哈希 `candidate-manifest.r3.sha256`（SHA-256 `c0ba49879bf7e567eb4bd146950eb28b0ec7d7d0cadd69434f163c88451e31ab`）
  - 已跟踪文件：第 1、2 轮期间零改动；第 3 轮复核期间主仓出现另一变更对 5 个已跟踪文件的未提交修改（见第 3 轮 A1），不属于本候选。
- 本地证据（不入 Git）：RED 日志 `.local/issue-5/red/`；复核工作副本与变异日志 `.local/issue-5/review/`

## 第 1 轮 · 全量档 · 结论：`FAIL`

- 阻断 2 / 应修 6 / 建议 6。
- 变异测试：50 个有效变异体，**44 KILLED / 6 SURVIVED**。
- 验收对照：`AO-BASE-01`、`02`、`03`、`04`、`07` 为 `PASS`；`AO-BASE-05`、`06` 为 `FAIL`（对应下面两条阻断）。

### 副本内实跑的检查（复核者独立执行）

| 命令 | 退出码 | 关键数字 |
|---|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | 52 包全部复用本地 store，0 下载 |
| `pnpm typecheck` / `pnpm build` | 0 / 0 | `dist` 12 个模块、无 `fixtures`；`.d.ts` 无 `node:` / `NodeJS.` / `Buffer` |
| `pnpm test` | 0 | 17 files / 200 tests |
| `pnpm test:coverage` | 0 | Stmts 98.82 / Branch 96.32 / Funcs 100 / Lines 99.74 |
| `pnpm smoke` / `pnpm check` | 0 / 0 | 25 项导出 + Runtime Store 真实读写 |
| `verify_dda_contract.py --contract …` | 0 | `PASS`，18 资产 / 5 拒绝路径 |
| `verify_repository_boundary.py`（`node_modules` 已安装） | 0 | `PASS`，`scanned_files 1775`，`violations 0` |
| `python3 -m compileall -q src tests` | 0 | 无输出 |
| `fnm exec --using 22.23.3 -- pnpm test` | 0 | 17 files / 200 tests（stderr 有 `ExperimentalWarning`） |

候选哈希在复核开始与结束两次核对均通过。

### RED 证据核对（16 份）

16 份均为真实 RED（断言不满足或骨架抛「尚未实现」），无模块缺失或收集错误；测试名、失败数量与 `result.md` 基本吻合。`stat` 时间线显示各分段均「先测试 → RED 日志 → 后实现」。

### 阻断

| # | 位置 | 发现 | 影响 |
|---|---|---|---|
| B1 | `packages/ao-core/src/runtime/db-path.ts:92-102` | 大小写变体路径绕过「仓库工作树内即拒绝」：`isContained` 区分大小写，Node 的 JS 版 `fs.realpathSync` 在无软链分量时不还原大小写（`realpathSync.native` 才给出规范大小写）。复核者用临时伪仓库端到端复现：大小写变体路径在仓库内成功建库；对真实仓库的小写变体路径不被拒绝且创建了父目录 | 违反 `AO-BASE-05` 与 spec §6.2；开发机即 macOS 大小写不敏感卷 |
| B2 | `packages/ao-core/src/runtime/event-bus.test.ts:220-233`（对应 `sqlite-store.ts:514-530`） | `AO-BASE-06`「写入失败不广播」只覆盖了前置校验失败；SQL 执行层失败（`AO_RUNTIME_RECORD_EXISTS` / `AO_RUNTIME_RECORD_NOT_FOUND` / `AO_RUNTIME_DB_BUSY` 的单条写入）无用例。变异体 S3d（在 `executeWrite` 的 catch 内广播）全量 200 用例存活 | 实现本身正确（探针证实），但该守卫无测试保护，验收条目缺证据 |

### 应修

| # | 位置 | 发现 |
|---|---|---|
| S1 | `sqlite-store.ts:604-607, 631-642`、`db-path.ts:138-139` | 公开 API 的 `repoRoots` 是替换语义：传 `[]` 可整体关掉仓库守卫；全部测试与 `scripts/smoke.mjs:93` 都这样用，易被后续 Issue 照抄进生产代码 |
| S2 | `result.md:322-330` | §9.3 与日志不符：「19 个文件中 5 个失败」实为 17 个；`store.test.ts`「36/37，1 条空转通过」实为 36/36 全失败，第 37 条与 `public-api.test.ts` 的重写均为 GREEN 之后发生且未披露 |
| S3 | `store.test.ts:261-288`、`envelope.test.ts:132-144` | 用例名「7 键齐全」实际只覆盖 5 个强制键；缺 `ao_code_version` / `executed_at` 单键缺失（存储侧）与 `executed_at` 空白（信封侧）的直接断言；变异体 E4、S24（仅被间接杀死）存活 |
| S4 | `packages/ao-core/package.json:6-8`、`sqlite-store.ts:549` | `engines.node >=22.13.0` 的下界未验证；`rollbackQuietly` 依赖 `DatabaseSync.isTransaction`（该属性在更高的 22.x 补丁版本才加入），低版本下会静默不回滚 |
| S5 | `spec.md:17` | 称 §5 各裁定「已在 Issue #5 认领评论中披露」，实际评论只披露了 R1 / R2 / R3 / R8 四条 |
| S6 | `spec.md:59` | §4 允许路径未列根 `tsconfig.json`（候选已含，Issue 正文「根目录 TS 配置文件」覆盖） |

### 建议

| # | 位置 | 发现 |
|---|---|---|
| G1 | `sqlite-store.ts:223-267` | `transaction()` 接受 async 回调：同步提交前半段并返回 Promise，await 后的写入报事务已关闭且已落库部分不回滚 |
| G2 | `event-bus.ts:85-101` | `publish()` 不校验事件形状，畸形事件原样送达；`createRuntimeMutatedEvent` 未从主入口导出而 `createRuntimeEventBus` 已导出 |
| G3 | `fixtures/mock-06.ts:154` | `new_positive_terms` 钉了哪 2 个词是「新增」，夹具里没有可推导的基线，与 R13 口径不一致且无用例 |
| G4 | `result.md:69,188,364,368` | 记录里出现本机绝对路径；openspec 会入 Git，建议改占位符 |
| G5 | `sqlite-store.ts:610-623`、`traceability.ts:55-60`、`db-path.ts:130` | `new DatabaseSync` 成功而后续 `exec` 失败时句柄未关闭；溯源值通过校验但保留未 trim 的原值；带首尾空白的绝对路径被判为相对路径（报错码误导） |
| G6 | 下游注意事项（#6–#9） | `data` 必须是纯 JSON 对象（类实例 / `Date` / `undefined` 字段一律拒绝）；事件按实例隔离，SSE 层须订阅执行写入的实例或经 `bus` 选项共享；逻辑主键若出现在 `data` 必须等于 `id`；`transaction` 仅同步 |

### 存活的变异体

| 变异体 | 内容 | 判定 |
|---|---|---|
| S3d | 单条写入在 SQL 层失败仍广播 | 真实缺口 → B2 |
| E4 | 信封不复验 `executed_at` | 真实缺口 → S3 |
| V7 | `fixtures/index.ts` 去掉加载期校验 | 等价变异（与 `defineSyntheticFixture` 重复） |
| V9 | 去掉快照 ID 的 SYN 检查 | 等价变异（被通用 `*_id` 扫描兜住） |
| S21 | 回滚后保留待发事件 | 等价变异（下一次事务会重置） |
| S28 | 去掉 WAL pragma | 无用例断言日志模式（非守卫） |

### 复核者未验证项与过程披露

- Git 状态、基线 SHA、零提交依赖 PM-Agent 提供的 `pm-verify-git-state.log`；复核者未执行任何 git 命令。
- 三项 Python 检查只在副本运行；主仓上的结果由 PM-Agent 运行并留日志。
- 安装只做 `--offline`；「安装期仅访问 registry」「`updateNotifier` 关闭生效」未独立复验（后者 PM-Agent 的对照实测见 spec §9.1）。
- Node 22.13.0 下界未实测（本机 fnm 只有 22.23.3 / 24.18.0 / 26.12.0）；跨进程并发写未测。
- `spec.md` 初版写入时间与 `store.test.ts` / `public-api.test.ts` 在 RED 时的版本内容不可恢复（文件被整体重写）；变更目录创建于 22:17:22，早于首个实现文件 22:23:11；Issue 认领评论 22:16:32。被用户确认的是 Issue 正文与开发指令，PM 裁定 R1–R17 未经用户显式确认（见 S5）。
- 过程披露：运行变异体 P1 / P4 时，「真实仓库拒绝」用例按设计把路径算到主仓 `.local/issue-5/`，产生了两个空目录 `db-path-guard-6770/`、`db-path-guard-6808/`，复核者已于 23:38 删除；候选哈希前后一致，全程无数据库文件落入仓库树，`~/.ao-workbench` 复核前后均不存在。

## 第 2 轮 · 全量档（上一轮存在阻断项）· 结论：`PASS`

- 日期：2026-12-09（由另一位复核者执行，同样未参与实现）
- 应修 3 / 建议 12 / 阻断 0。第 1 轮的 B1、B2 确认已真修好；第 1 轮存活的变异体 R-S3d、R-E4、R-S24 重放后均被杀死。
- 七条验收 `AO-BASE-01` ~ `AO-BASE-07` 全部 `PASS`。复核者注明：应修项修完前不算闭环；若走风险接受须单独记录，不得写成复核 `PASS`。
- 候选：第 2 轮清单 55 个文件（清单 SHA-256 `6d6c933a7875dad2ca22e7c96bceddc56333227632d9bf29a7c924d8fd207c55`，逐文件哈希文件 SHA-256 `7fbd4c2332d4f2c71981b55a70ee1a66b90de7e8a8405e0304d0258ad0195478`），复核开始与结束两次核对均通过。`spec.md` 第 1–143 行与第 1 轮逐字节相同，仅追加 §9.3。

### 副本内实跑的检查（全新副本）

| 命令 | 退出码 | 关键数字 |
|---|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | 52 包全部复用，0 下载 |
| `pnpm typecheck` / `pnpm build` | 0 / 0 | `dist` 12 个模块，无 `fixtures` |
| `pnpm test` | 0 | 19 files / 243 tests |
| `pnpm test:coverage` | 0 | Stmts 98.92 / Branch 96.73 / Funcs 100 / Lines 99.76 |
| `pnpm smoke` / `pnpm check` | 0 / 0 | 26 项导出 + Runtime Store 真实读写 |
| `verify_dda_contract.py` / `verify_repository_boundary.py` / `compileall` | 0 / 0 / 0 | 边界检查 `scanned_files 1780`、`violations 0` |
| `fnm exec --using 22.23.3 -- pnpm test` | 0 | 19 files / 243 tests（有 `ExperimentalWarning`） |

### 变异测试

39 个变异体：**30 KILLED / 9 SURVIVED**。本轮修复对应的变异（规范路径、失败关闭、追加语义、`trim`、自持事务状态、thenable 检查、打开失败关句柄、`publish()` 五类校验、事务类型约束、`new_positive_terms` 等）全部被杀死。

| 存活变异体 | 判定 | 处理 |
|---|---|---|
| N6 仓库根只用 JS 版 realpath | 真实缺口 → 应修 Y1 | 修 |
| N14 写入溯源副本不冻结 | 真实缺口 → 应修 Y2 | 修 |
| M2 去 NFC | 等价（本机 `realpath.native` 已返回盘上 NFC 形式） | 可选用注入 fs 钉住 |
| M3b 根解析失败回退词法路径 | 轻微缺口 | 补注入 fs 用例 |
| N2 去词法判断 | 文件实际落在仓库外 | 建议级 |
| N3 前缀不带分隔符 | 误拒方向（失败关闭） | 建议级 |
| M9 `BEGIN` 失败后仍回滚 | 等价（多余 `ROLLBACK` 被吞） | — |
| N8（同第 1 轮 S21） | 等价（下次事务重置） | — |
| R-S28 去 WAL | 非守卫 | — |

### 应修

| # | 位置 | 发现 |
|---|---|---|
| Y1 | `packages/ao-core/src/runtime/db-path.test.ts:143-183` | R18「各仓库根经 `realpathSync.native`」这一半没有回归用例：仓库根以大小写变体给出时，换回 JS 版 realpath 测试不会红 |
| Y2 | `packages/ao-core/src/runtime/store.test.ts:84-107`、`event-bus.test.ts:230-242` | 没有断言写入返回记录与广播事件的 `traceability` 已冻结（spec §6.3）；实现正确，仅缺钉 |
| Y3 | `openspec/changes/ao-core-foundation-ts-monorepo/result.md:448`、`sqlite-store.ts:291` | §12.3 建议用 `bus` 选项共享总线，但 `close()` 无条件关闭总线：一个实例关闭后，另一实例写入成功但事件静默丢失、订阅者数归零（复核者探针实证） |

### 建议（摘要）

- J1 async 回调在首个 `await` 后再碰事务视图，会以未处理的 Promise 拒绝使进程退出（数据安全）。
- J2 `public-api.test.ts` 的判别力用例在仓库内 `.local/issue-5/` 建临时文件，干净克隆跑测试会留下空目录；建议改用 `os.tmpdir()`。
- J3 `result.md` 顶部状态仍是「独立复核 `NOT_RUN`」，应加「最新状态见 §12」。
- J4 同步返回的带 `then()` 方法的对象：类型层放行、运行时按 thenable 拒绝。
- J5 `busyTimeoutMs` 的 NaN / 负数被接受；`close()` 先置关闭标志再关库；`record` 为 `null` 时抛无 `code` 的 `TypeError`；非 BUSY 的 SQLite 错误原样抛出无 `code`。
- J6 注入的第三方总线 `publish` 抛错时，记录已提交但调用方收到异常。
- J7 打开失败时可能留下自动创建的空父目录。
- J8 `publish()` 不校验 `type` 字段。
- J9 `list` 按 rowid 排序，`VACUUM` 后可能重排；需要稳定序时按 `created_at`。
- J10 可选补测（M2 / M3b / N2 / N3 / S28）；J11 PM 裁定 R18–R23 未经用户显式确认，关单前宜请用户过目；J12 `describeValue` 等小工具在 4 个文件各有一份。

### 复核者未验证项与过程披露

- Git 状态与基线依赖派发方日志；主仓上的三项 Python 检查未由复核者运行（采信派发方日志）；Node 22.13.0 精确下界未实测（文档核对：所用 API 自 22.5.0 起存在、22.13.0 去开关、`isTransaction` 自 22.16.0）；仅在 macOS APFS（大小写不敏感）实测；跨进程并发写、崩溃后 WAL 恢复、Phase 4 SSE 端到端未验证；安装仅离线，出网路径未复验。
- 过程披露：复核者曾在主仓根误执行一次 `pnpm install --frozen-lockfile --offline`（shell 工作目录被重置），唯一影响是重写了被 Git 忽略的 `node_modules/.pnpm-workspace-state-v1.json`；候选、锁文件均未变，哈希清单前后校验通过。变异体改坏守卫时用例自带清理，结束后无残留；一个探针进程异常退出遗留的临时目录已手动删除。

## 第 3 轮 · 轻量档 · 结论：`PASS`

- 日期：2026-12-09。档位理由：第 2 轮为全量档且 `PASS`（0 阻断），本轮差异只落在第 2 轮发现清单范围内；复核者确认未触发升档条件。
- **轻量档结论：未做变异测试、未重跑全量门禁与全量矩阵。** 候选 0 阻断；1 条应修属交付流程证据而非候选缺陷；7 条建议。
- 候选：第 3 轮哈希清单在复核开始与结束两次核对均通过。相对第 2 轮改动 10 个文件（记录 3 个、源码 / 测试 7 个），文件集合不变。复核者用只读脚本把声明的改动从当前文件反向撤掉后与第 2 轮哈希比对，7 个源文件全部吻合，确认无越界；`spec.md` 前 160 行、`review.md` 前 83 行与第 2 轮哈希一致（分别只追加了 §9.4 与第 2 轮一节）。

### 逐条对照（第 2 轮发现在本轮的闭环情况）

| 第 2 轮编号 | 判定 | 依据（以复核当时文件为准） |
|---|---|---|
| Y1 | 真修好 | `db-path.test.ts:186-211` 的新用例只给出小写的真实仓库根，词法判断帮不上，只能靠仓库根的规范 realpath 拒绝；变异日志 1 failed / 21 skipped，基线 1 passed / 21 skipped；无自然 RED 已如实披露 |
| Y2 | 真修好 | `store.test.ts:101-105, 149-153`、`event-bus.test.ts:243-248` 的冻结断言；变异日志 2 files / 3 failed / 97 skipped，失败行与当前文件一致 |
| Y3 | 真修好 | `sqlite-store.ts` 的 `ownsBus`（191、198、203、298、674 行）；`event-bus.test.ts:413-442` 钉住注入总线在存储关闭后仍可用、存储写入仍被拒；`result.md` §12.3 的〔修单 R2 更正〕 |
| J1 | 真修好 | `sqlite-store.ts:258-268` 给 thenable 挂空拒绝处理；`store.test.ts:435-467` 监听 `unhandledRejection`。RED 1 / 45，GREEN 46/46 |
| J2 | 真修好 | `public-api.test.ts:112, 142` 改用 `os.tmpdir()` + `mkdtempSync`，`finally` 清理 |
| J3 | 真修好 | `result.md:9` 追加「最新状态见 §12–§13」，原状态行未改 |
| J5(a)(c) | 真修好 | `sqlite-store.ts:633-645`、`errors.ts:10`、`store.test.ts:638-677`（RED 6/49，GREEN 55/55）；`sqlite-store.ts:307-310, 361-364`、`store.test.ts:237-253`（RED 4/61，GREEN 65/65） |
| J8 | 真修好 | `event-bus.ts:55-57`；`event-bus.test.ts:165`（RED 1/34，GREEN 35/35） |
| J4 / J6 / J9 | 说明到位 | `result.md:453-455` |
| J5(b)(d) / J7 / J10 / J12 | 已列为后续事项 | `result.md` §13.3（未写推迟理由，见 B4） |
| PM 更正说明 | 自洽 | `fix-r1-final-test.log` 中 `db-path.test.ts` 21 条、`fix-r2-final-test.log` 22 条；反推证明修单 R2 对该文件只加了 1 条用例和 1 行 import |
| R24–R26 | 与实现一致 | §9.4 写入时间（00:59:24）早于修单 R2 的第一个实现动作（01:02:34） |

### 受影响测试与证据

7 份 RED 日志里的失败用例名都存在于当前测试文件，失败数与 `result.md` §13.1 逐条吻合；每个 RED 都早于对应的实现改动、每个 GREEN 都晚于它；7 个源文件最后修改时间在 01:06–01:14，全量门禁日志（19 files / 266 tests、覆盖率 98.95 / 96.93 / 100 / 99.77、26 项导出、边界检查 `scanned 2016` / `violations 0`、Node 22.23.3 下 266 用例）全部在 09:44 之后，对应的就是当前候选。

复核者亲手在草稿区副本运行：`pnpm install --frozen-lockfile --offline`、`pnpm typecheck`、`pnpm test`（19 files / 266 tests），退出码均为 0；副本内 7 个改动文件的哈希与第 3 轮清单一致。

### 应修（交付流程，非候选缺陷）

| # | 发现 | 处理 |
|---|---|---|
| A1 | PM 的 Git 状态证据（09:58:41）之后，主仓 5 个已跟踪文件在 10:13:02–10:13:40 被修改：`AGENTS.md`、`docs/engineering-workflow.md`、`openspec/changes/add-github-issue-driven-workflow/{result,spec,review}.md`。内容是规范升 v4.3、新增 §8.1「三端同步拉齐」，属于另一个变更，不在 Issue #5 的范围与允许路径内 | PM-Agent 已核实：HEAD 与分支未变、候选 55 个文件未受影响。提交前重取 Git 状态证据，**只暂存候选清单内的文件**；这组改动归其所属变更单独交付 |

### 建议

| # | 位置 | 发现 | 本变更的处理 |
|---|---|---|---|
| B1 | `sqlite-store.ts:678-690` | `openRuntimeStoreFromEnv` 先解析路径（会自动创建父目录）再校验 `busyTimeoutMs`，非法值报错时父目录已创建；直接调 `openRuntimeStore` 则不会 | 未在本变更处理，列为后续事项（见 `result.md` §14） |
| B2 | `sqlite-store.ts:672-674` | `??` 与 `=== undefined` 不一致：传 `bus: null`（类型非法）时存储自建的总线不随 `close()` 关闭 | 同上 |
| B3 | `sqlite-store.ts:458` | `list(table, 非函数 filter)` 在表非空时泄漏原生 `TypeError`，表为空时静默返回 `[]` | 同上 |
| B4 | `result.md` | 第 508 行措辞易被读成修单 R2 整体未改源码；§13.3 未写推迟理由；§13.1 / §13.2 未写到三处细节（用例改名、`assertCallable` 上移、选项校验前移） | PM-Agent 在 `result.md` §14 补记 |
| B5 | `store.test.ts:643, 645`、`db-path.test.ts:191-192` | 用例名把字符串 `'100'` 显示成「非法值 100」（数字 100 实际合法）；一条用例依赖仓库路径含大写字母 | 未在本变更处理，列为后续事项 |
| B6 | `review.md:3-8` | 头部仍写两轮、52 个文件 | 已更正（见本文件头部） |
| B7 | — | R24–R26 与 R18–R23 同为未经用户显式确认的 PM 裁定；R24 改变了可观察语义（注入总线的生命周期） | 由 PM-Agent 在交付回执中请用户确认 |

### 复核者未验证项与过程披露

- 未做变异测试，只核对了实现方 Y1 / Y2 变异日志的数字与失败用例名；覆盖率、冒烟、`pnpm check`、三项 Python 检查、Node 22 运行只核对了日志数字与 §13.4 一致，未亲手重跑。
- Git 状态与基线依赖 PM 日志，且该证据已被 A1 取代；复核者未执行任何 git 命令。
- Node 22.13.0 下界、跨进程并发写、崩溃后 WAL 恢复、Phase 4 SSE 端到端未验证，沿用上轮。
- 确认门：spec §0 有用户确认原话并写明边界；无 UI，无需 Demo；Issue 发布环节的逐条确认仍为 `NOT_PROVED`。
- 是否还需对最终候选再做一次全量档，留给派发方按项目规则判断：最终候选相对第 2 轮全量档的差异只有修单 R2 的 10 个文件，其变异覆盖只有实现方自跑的 Y1 / Y2 两份。
- 过程披露：全程只读主仓，只在 `.local/issue-5/review/round3/` 写了 6 个草稿文件；为取第一手证据在副本里跑过一个临时探针用例，副本连同其 `node_modules` 已删除；未在主仓根运行任何 pnpm 写命令；结束态哈希清单核对通过，工作树内（含 `.local/`）无数据库文件，`~/.ao-workbench` 不存在；复核期间项目规则文件被并行修改（v4.2 → v4.3），复核者看了差异，只涉及 PM 关单顺序。
