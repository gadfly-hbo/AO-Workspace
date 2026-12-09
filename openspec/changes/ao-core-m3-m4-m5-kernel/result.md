# AO 内核 M3 + M4 + M5 结果记录

## 分段 1（Issue #7）：M3 货品 MAP 单款评估与软拦截

- 执行日期：2026-12-09
- 基线：`f97189e`
- 分支：`worktree-issue-7-m3-m4-m5-kernel`
- 本轮边界：只实现 `AO-M3-01`～`AO-M3-07` 及 `AO-CORE-07` 的 TypeScript 相关检查；M4 / M5 留待后续分段。未修改已确认规格、夹具、M1 / M2、Runtime、信封、Fail-Closed、溯源、脚本、依赖或文档规范。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m3/types.ts` | `AO-M3-01`～`AO-M3-07`：M3 输入、输出、18 键评估结论、逐维拆解、审计记录与依赖类型；`M3Audience` 结构兼容 M1 |
| `packages/ao-core/src/m3/rules.ts` | `AO-M3-01`、`AO-M3-05`：深冻结象限分界、A 公式系数、齐码红线、Q4 最小字数与四条固定运营动作 |
| `packages/ao-core/src/m3/errors.ts` | `AO-M3-02`、`AO-M3-03`、`AO-M3-05`：六类 `M3KernelError` 错误码 |
| `packages/ao-core/src/m3/validation.ts` | `AO-M3-02`、`AO-M3-03`：固定键集、折率精度、实体输入、防泄漏、E1 与齐码前置校验 |
| `packages/ao-core/src/m3/scoring.ts` | `AO-M3-01`：M / A 公式、上下界截断、中间量不取整、四象限与逐维拆解 |
| `packages/ao-core/src/m3/eval-map.ts` | `AO-M3-03`～`AO-M3-07`：8 步门禁、三类失败信封、Q4 审计与单次广播、重放及不可变结论 |
| `packages/ao-core/src/m3/index.ts` | §6.7 M3 公开面 |
| `packages/ao-core/src/index.ts` | 仅追加 M3 值与类型导出，既有导出未删改 |
| `packages/ao-core/src/m3/eval-map.test.ts` | 98 条：三例手算、正反门禁、边界、MOCK-03、零副作用、落盘、广播、重放与不可变 |
| `packages/ao-core/src/m3/exports.test.ts` | 13 条：主入口一致性、M1 结构兼容、冻结规则、六类模块错误与禁止夹具导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-7/red/segment-1-m3.red.log` | 98 / 13 | 111 条中 98 条因 `M3 尚未实现` / `M3 算分尚未实现` / `M3 象限判定尚未实现` 失败；13 条公开骨架、常量与类型兼容用例通过。退出码 1，无导入、收集、类型或环境错误 |

RED 前骨架与测试类型检查见 `.local/issue-7/logs/segment-1-m3-skeleton-typecheck.log`（退出码 0）。RED 日志取得后未覆盖或改写；13 条当时通过的用例不计为行为已验证。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-7/logs/segment-1-m3.green.log` | PASS；M3 聚焦 2 文件、111 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-1-test.log` | PASS；全仓 28 文件、744 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-1-check.log` | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，退出码 0 |

首次实现核对保留在 `.local/issue-7/logs/segment-1-m3-first-attempt.log`：101 通过 / 10 失败；修正两处测试构造与两处浮点比较方式后取得最终 GREEN，详见下方披露。原始 RED 与最终 GREEN 之间没有删除或跳过任何验收用例。

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过，日志 `segment-1-typecheck.log` |
| `pnpm build` | 0 | PASS；M3 JS、声明与 source map 产物生成，日志 `segment-1-build.log` |
| `pnpm test` | 0 | PASS；28 文件、744 条通过，日志 `segment-1-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%，日志 `segment-1-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM 加载、信封与 Runtime Store 真实读写通过，日志 `segment-1-smoke.log` |
| `pnpm check` | 0 | PASS；组合门禁通过，日志 `segment-1-check.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-7/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录，日志 `segment-1-python-compile.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 1939 文件，违规 0，自测全部检出并清理，日志 `segment-1-boundary.log` |
| 规定 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为空，日志 `segment-1-no-data-files.log`，退出码 `segment-1-no-data-files.exit.log` |
| 专用 Grep 工具扫描 `packages/ao-core/dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | N/A | PASS；0 命中。未通过 shell 调用 grep，不虚构进程退出码；证据 `segment-1-dts-node-types.log` |
| `ls packages/ao-core/dist` | 0 | PASS；有 `m1 / m2 / m3 / runtime`，无 `fixtures`，日志 `segment-1-dist-list.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <上游契约>` | NOT_RUN | 本机未提供真正的上游 DDA 契约 JSON；未以其他 JSON 顶替 |

补充核对：生产 M3 文件未导入夹具或 M1；M2 仅经 `../m2/index.js` 使用公开面。测试数据库只写 `os.tmpdir()` 并在每例后清理，`.local/issue-7/` 无数据库或原始数据文件。

### 覆盖率

数字直接读取自 `.local/issue-7/logs/segment-1-coverage.log`：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.74% | 94.50% | 100% | 98.81% |
| `packages/ao-core/src/m3` | 96.61% | 94.79% | 100% | 97.54% |

### 与规格 / 简报的偏差及测试修正披露

1. **审计键数按冻结规格执行**：派发简报写“审计 `data` 13 个键”，但已确认规格 §6.3 逐项列出的键为 12 个（`override_id` 至 `operated_at`）。按简报自身“冲突时以规格为准”的约定实现并断言 12 键及规格键序；未修改规格或夹具，交 PM-Agent 复核时注意该文字差异。
2. 首次实现核对的 7 条融合分反向用例因测试误把 audience 对象当作完整 input 后读取 `.audience`，实际传入 `undefined`；已修正测试对象构造，错误码与禁止副作用断言未变。
3. “缺 store”用例最初显式传 `undefined`，触发测试 helper 的默认参数而意外带上 store；改用显式 `null` 表示不传 store，使原断言真正覆盖 `M3_STORE_REQUIRED`。
4. 手算例 B 的 `0.8 + 0.2 × (0.45 / 0.6)` 与例 C 的 `90 × (1 - 0.3)` 在 IEEE-754 下分别得到 `0.9500000000000001`、`62.99999999999999`。两处中间量改以 `toBeCloseTo(..., 12)` 对照数学手算值，未对生产中间量取整；M=70/A=68、M=45/A=50 以及其余逐字段、边界和副作用断言均未改弱或删除。
5. MOCK-03 测试按派发口径构造合成分量与人群分，使内核算出的象限与夹具 `map_scores` 所在象限一致；未额外要求内核分数逐值等于夹具 `map_scores`。夹具五条 `map_scores` 另直接喂给 `resolveMapQuadrant`，均与 `expected.quadrant` 相等。
6. 无其他实质口径偏差；最终 GREEN 后未改弱或删除已 RED 过的验收断言。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：**NOT_RUN**，原因见检查表；因此 `AO-CORE-07` 的 TypeScript 相关部分为 **PASS**，完整条目仍为 **NOT_PROVED**。
- M4 / M5：**NOT_RUN**，属于后续分段；本轮未创建 `src/m4/`、`src/m5/`。
- 真实上游业务数据端到端、UI、独立复核与真实产品验收：**NOT_RUN**，不属于本轮执行范围。
- 下游注意：仅 Q4 有效理由放行写 `ao_map_soft_override_audit`，逻辑主键 `override_id`，`data` 按规格固定 12 键；普通评估、非 Q4 推送及所有拦截路径均不写该台账。

### 状态

- 工程检查：**PASS**（本轮适用的 TypeScript、全仓回归、覆盖率、smoke、组合门禁、仓库边界、Python 编译与数据 / 产物扫描）；上游 DDA 契约检查另记 **NOT_RUN**。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅使用只读 `git status --short` / `git diff`）。
- 产品验收：**NOT_RUN**。

## 分段 2（Issue #7）：M4 波段货盘体检与排品推演

- 执行日期：2026-12-09
- 基线：`f97189e`；分段 1 的未提交候选保持不动
- 分支：`worktree-issue-7-m3-m4-m5-kernel`
- 本轮边界：只实现 `AO-M4-01`～`AO-M4-07` 及 `AO-CORE-07` 的 TypeScript 相关检查；M5 留待后续分段。未修改已确认规格、夹具、M1 / M2 / M3、Runtime、信封、Fail-Closed、溯源、脚本、依赖或文档规范，未创建 `src/m5/`。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m4/types.ts` | `AO-M4-01`～`AO-M4-07`：固定输入、候选、15 键方案、11 键入选项、直播四段与 16 键落盘记录类型 |
| `packages/ao-core/src/m4/rules.ts` | `AO-M4-01`、`AO-M4-02`：深冻结三灯阈值、1e-9 容差、Q2 评价分界、K 上限、四场景基准与价格带边界 |
| `packages/ao-core/src/m4/errors.ts` | `AO-M4-07`：`M4_INPUT_INVALID` / `M4_STORE_REQUIRED` 模块错误 |
| `packages/ao-core/src/m4/validation.ts` | `AO-M4-07`：输入与候选固定键集、显式入选、数值边界、依赖与默认值校验；所有失败发生在写入前 |
| `packages/ao-core/src/m4/health.ts` | `AO-M4-01`～`AO-M4-05`：复用 M3 象限判定，计算配比与红灯，自动入选、踢出补位、价格带、输出排序及直播四段 |
| `packages/ao-core/src/m4/optimize.ts` | `AO-M4-03`、`AO-M4-06`：方案编排、可重放标识 / 时钟、默认落盘、16 键记录与单次广播 |
| `packages/ao-core/src/m4/index.ts` | §6.7 M4 公开面，不导出内部校验 / 体检辅助函数 |
| `packages/ao-core/src/index.ts` | 仅在分段 1 的 M3 导出块之后追加 M4 值与类型导出，既有导出逐字保留 |
| `packages/ao-core/src/m4/optimize.test.ts` | 103 条：三灯分母与边界、配比、显式 / 自动入选、门店 / 直播补位、四段序位、MOCK-04、落盘重放、非法输入与零副作用 |
| `packages/ao-core/src/m4/exports.test.ts` | 8 条：主入口一致性、跨模块类型、冻结规则、两类模块错误与禁止夹具 / 内部辅助导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-7/red/segment-2-m4.red.log` | 103 / 8 | 111 条中 103 条行为用例因 `M4 尚未实现` 失败；8 条公开骨架、常量与错误类用例通过。退出码 1，无导入、收集、类型或环境错误 |

RED 前骨架与测试严格类型检查见 `.local/issue-7/logs/segment-2-m4-skeleton-typecheck-rerun.log`（退出码 0）。RED 日志 SHA-256 为 `843cae1df7e6f69f9858af053f4b15036df0053cc4143bf58cc6405e318af7a0`，取得后未覆盖或改写；当时通过的 8 条不计为行为已验证。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-7/logs/segment-2-m4-first-attempt.log` | 首次实现核对：107 通过 / 4 失败；四处测试输入构造问题按下节披露修正 |
| `.local/issue-7/logs/segment-2-m4.green.log` | PASS；M4 聚焦 2 文件、111 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-2-m4.green-final.log` | PASS；强化门店角色优先级隔离后的 2 文件、111 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-2-test.log` | PASS；全仓 30 文件、855 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-2-check.log` | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，退出码 0 |
| `.local/issue-7/logs/segment-2-m4-dist-smoke.log` | PASS；通过 dist 主入口实际调用 M4，返回固定 `plan_id`、1 款入选及正确直播首段，退出码 0 |

原始 RED 与最终 GREEN 之间没有删除、跳过或改弱验收断言；四处失败均为测试构造修正，另有一处分数调整用于让原排序断言真正隔离角色优先级。

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过，日志 `segment-2-typecheck.log` |
| `pnpm build` | 0 | PASS；M4 JS、声明与 source map 产物生成，日志 `segment-2-build.log` |
| `pnpm test` | 0 | PASS；30 文件、855 条通过，日志 `segment-2-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%，日志 `segment-2-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、信封与 Runtime Store 真实读写通过，日志 `segment-2-smoke.log` |
| `pnpm check` | 0 | PASS；组合门禁通过，日志 `segment-2-check.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-7/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录，日志 `segment-2-python-compile.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 1989 文件，违规 0，自测全部检出并清理，日志 `segment-2-boundary.log` |
| 规定 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为 0 字节，日志 `segment-2-no-data-files.log`，退出码 `segment-2-no-data-files.exit.log` |
| 专用 Grep 工具扫描 `packages/ao-core/dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | N/A | PASS；0 命中。未通过 shell 调用 grep，不虚构进程退出码；证据 `segment-2-dts-node-types.log` |
| `ls packages/ao-core/dist` | 0 | PASS；有 `m1 / m2 / m3 / m4 / runtime`，无 `fixtures`，日志 `segment-2-dist-list.log` |
| dist 主入口 M4 实际调用 | 0 | PASS；合成 1 款直播平销方案、四段首段与固定标识正确，日志 `segment-2-m4-dist-smoke.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <上游契约>` | NOT_RUN | 本机未提供真正的上游 DDA 契约 JSON；未以其他 JSON 顶替 |
| `git status --short` | 0 | 只读核对；仅见本变更规格目录、分段 1 既有 `m3/`、本轮 `m4/` 与主入口修改，日志 `segment-2-git-status.log` |

补充核对：生产 M4 文件未导入夹具或 M1；M3 象限判定只经 `../m3/index.js` 使用公开面。测试数据库只写 `os.tmpdir()` 并在每例后清理，`.local/issue-7/` 无数据库或原始数据文件。

### 覆盖率

数字直接读取自 `.local/issue-7/logs/segment-2-coverage.log`：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.78% | 94.58% | 100% | 98.85% |
| `packages/ao-core/src/m4` | 97.98% | 95.00% | 100% | 99.07% |

### 与规格 / 简报的偏差及测试修正披露

1. **方案键数按冻结规格执行**：派发简报写 `M4Plan` 14 键，但 §6.5 从 `plan_id` 到 `live_sequence_4stage` 逐项列出的是 **15 键**。实现与用例按规格键序断言 15 键，未修改规格；请 PM-Agent 复核简报笔误。
2. **未上市齐码率按 R15 原文执行**：R15 写明未上市款可为 `null` 或任意数值，简报收窄为 `null` 或 [0, 1]。按简报自身“冲突时以规格为准”的约定，当前接受 `null` 或任意有限数值，并有负值 / 大于 1 的正向用例；非未上市仍严格要求 [0, 1]。这是规格与简报的实质文字差异，请 PM-Agent 复核确认，未自行修改规格。
3. RED 前首次类型检查有 3 处恶意输入测试的 TypeScript 双重断言写法错误，仅改为经 `unknown` 构造非法输入；修正后的骨架类型检查退出 0 后才取 RED。
4. 首次实现的 4 条失败均为测试构造问题：一款标作 Q3 的分数实际落入 Q1；自动入选原用例的 Q4 不在前 K，改为可由自动入口选中的断码主推并保留踢补断言；非法 `persist_plan` 被 helper 强制默认值覆盖，改为直接构造非法值；K=1 时误期望自动选 3 款，改为 1 款 / 0 缺口，K=200 仍为 3 款 / 197 缺口。
5. 门店角色优先级用例原分数会让高分掩盖角色键，最终降低 Q1/Q2 合成分数，使“Q1/Q2 优先于高分 Q3、组内分数与 ID”由原断言独立验证；未改弱或删除任何 RED 断言。
6. 除上述规格 / 简报文字差异外无其他口径偏差；MOCK-04 夹具未改，踢出顺序、手推补位 `108 → 109 → 122 → 120`、最终 16 款及三灯终态均逐项复现。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：**NOT_RUN**，原因见检查表；因此 `AO-CORE-07` 的 TypeScript 相关部分为 **PASS**，完整条目仍为 **NOT_PROVED**。
- M5：**NOT_RUN**，属于后续分段；本轮未创建 `src/m5/`。
- 真实上游业务数据端到端、UI、独立复核与真实产品验收：**NOT_RUN**，不属于本轮执行范围。
- 下游注意：`ao_assortment_plan` 以 `plan_id` 为逻辑主键，`data` 按规格固定 16 键；`initial_selected_product_ids` 记录自动或显式的实际初始入选顺序，`selected_items_json` 记录踢补与排序后的最终清单，`exported_at` 恒为 `null`。

### 状态

- 工程检查：**PASS**（本轮适用的 TypeScript、全仓回归、覆盖率、smoke、组合门禁、dist M4 调用、仓库边界、Python 编译与数据 / 产物扫描）；上游 DDA 契约检查另记 **NOT_RUN**。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅使用只读 `git status --short` / `git diff`）。
- 产品验收：**NOT_RUN**。

## 修单 M4-F（Issue #7）：PM-Agent 对 R40 / R41 的细化裁定

- 执行日期：2026-12-09；档位：修单轮，先于分段 3 完成。
- 规格依据：`spec.md` §9.2 的 R40、R41。本轮只修改 `packages/ao-core/src/m4/validation.ts` 与 `optimize.test.ts`，不改 M3、夹具、Runtime、其他 M4 文件或已确认规格。
- 用例变化：R40 正向用例把原先误作合法的 `-3 / 2` 改为 `null / 0 / 1` 三个合法边界，并新增 `-3 / 2 / NaN / Infinity` 四条反向用例；R41 把“显式空数组等同自动选款”的旧断言改为“抛 `M4_INPUT_INVALID` 且零副作用，省略入参才自动选款”。这是 PM-Agent 细化裁定导致的用例改写，**不是改弱断言**。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 | 修复 | 真实 RED | GREEN |
|---|---|---|---|
| F1 / R40：未上市款齐码率旧实现接受 [0, 1] 之外的有限数值 | `normalizeCandidate` 对未上市款统一要求 `null` 或 [0, 1] 内有限数字；断码豁免逻辑不变 | `.local/issue-7/red/fix-m4-f.red.log`：`-3 / 2` 两条因旧实现未抛错而失败；`NaN / Infinity` 两条旧实现已拒绝，作为防回退断言通过 | `.local/issue-7/logs/fix-m4-f.green.log`：四种非法值均抛 `M4_INPUT_INVALID`，零写入零广播；`null / 0 / 1` 合法 |
| F2 / R41：显式空 `selected_product_ids` 被静默折算成自动选款 | `normalizeSelectedIds` 对空数组抛 `M4_INPUT_INVALID`，消息明确“要从候选池自动选款请省略该入参”；省略入参的自动选款路径不变 | 同一 RED 日志：空数组用例因旧实现未抛错而失败 | 同一 GREEN 日志：空数组拒绝且零副作用，省略入参仍自动选择 Q1 |

- RED 汇总：目标文件 107 条中 **3 失败 / 104 通过**，退出码 1；均为断言失败，无导入、收集、类型或环境错误。RED 日志取得后未覆盖或改写。
- GREEN 汇总：目标文件 **107 条全部通过**，退出码 0。全仓回归与完整门禁在分段 3 收口统一重跑并记录。

### 状态

- 工程检查：**PASS**（仅限本修单聚焦测试；全仓门禁见分段 3）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 产品验收：**NOT_RUN**。

## 分段 3（Issue #7）：M5 5 渠道 FABE 工单签发

- 执行日期：2026-12-09。
- 基线：`f97189e`；分段 1、分段 2 与修单 M4-F 的未提交候选保持不动。
- 分支：`worktree-issue-7-m3-m4-m5-kernel`。
- 本轮边界：实现 `AO-M5-01`～`AO-M5-06` 及 `AO-CORE-07` 的本轮 TypeScript 相关检查；不改 M1 / M2 / M3、夹具、Runtime、信封、Fail-Closed、溯源、脚本、依赖、文档规范或已确认规格。除修单 M4-F 指定的两个 M4 文件外，不改其他 M4 内容。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m5/types.ts` | `AO-M5-01`～`AO-M5-06`：固定输入、7 键工单、15 键 Manifest、20 键落盘记录、脚本块与依赖类型；复用 M2 商品卡、生命周期和证据轨 |
| `packages/ao-core/src/m5/rules.ts` | `AO-M5-01`、`AO-M5-03`、`AO-M5-04`：深冻结 5 渠道槽位序、高摩擦阈值 60、覆写槽位序、短码格式、5 位序号、月度上限与折扣容差 |
| `packages/ao-core/src/m5/errors.ts` | `AO-M5-04`、`AO-M5-05`：七类 `M5KernelError` 错误码 |
| `packages/ao-core/src/m5/validation.ts` | `AO-M5-01`～`AO-M5-03`：固定键集、F/A 覆盖拒绝、渠道与摩擦、折率精度、商品一致性、依赖与可空默认值校验 |
| `packages/ao-core/src/m5/evidence.ts` | `AO-M5-02`、`AO-M5-05`：E0 approved 匹配与并列选择、生效草案回退、E1 好评词、签发前防编造 |
| `packages/ao-core/src/m5/slots.ts` | `AO-M5-01`、`AO-M5-06`：5 渠道槽位序、高摩擦覆写、R42 的 F/A/F-A/B/E0/E1/P 逐字内容与只读标记 |
| `packages/ao-core/src/m5/work-order-code.ts` | `AO-M5-04`：UTC YYMM、同月合规短码最大号 +1、5 位补零与 99999 耗尽；只接收事务视图 |
| `packages/ao-core/src/m5/issue-workorder.ts` | `AO-M5-02`～`AO-M5-06`：规定门禁顺序、两类失败信封、同步事务内定号与插入、Manifest / 落盘、单次广播与冻结成功信封 |
| `packages/ao-core/src/m5/index.ts` | §6.7 M5 公开面，不导出内部校验、证据、槽位或短码辅助函数 |
| `packages/ao-core/src/index.ts` | 仅在既有 M4 导出块之后追加 M5 值与类型导出，既有导出未删改 |
| `packages/ao-core/src/m5/issue-workorder.test.ts` | 79 条：5 渠道与逐字模板、E0/E1、折扣、证据与防编造、严格输入、落盘、短码事务边界及 MOCK-05 |
| `packages/ao-core/src/m5/exports.test.ts` | 13 条：主入口一致性、M2 类型复用、冻结规则、七类模块错误与禁止夹具 / 内部辅助导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-7/red/segment-3-m5.red.log` | 79 / 13 | 92 条中 79 条行为用例因骨架统一抛 `M5 尚未实现` 失败；13 条公开骨架、常量与错误类用例通过。退出码 1，无导入、收集、类型或环境错误 |
| `.local/issue-7/red/segment-3-m5-golden-negative-mutation.red.log` | 1 / 0（其余 78 条跳过） | 为后续加强的黄金 N1 精确错误码断言做定向变异：临时把 E0 拦截码改成 `DISCOUNT_BELOW_70`，断言按预期失败；生产代码随即还原，变异未留在候选中 |

RED 前骨架与测试严格类型检查见 `.local/issue-7/logs/segment-3-m5-skeleton-typecheck-rerun.log`（退出码 0）。正式 RED 日志取得后未覆盖或改写；当时通过的 13 条不计为行为已验证。定向变异 RED 只证明新增精确断言的灵敏度，不替代上面的正式骨架 RED。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-7/logs/segment-3-m5-first-attempt.log` | 首次实现核对：89 通过 / 3 失败；三处均为测试基线或包装 Store 脚手架问题，按下节披露修正 |
| `.local/issue-7/logs/segment-3-m5-second-attempt.log` | 修正测试脚手架后，M5 聚焦 2 文件、92 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-3-m5.green.log` | 最终 GREEN；黄金负向精确断言与定向变异还原后，M5 聚焦 2 文件、92 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-3-test.log` | PASS；全仓 32 文件、951 条全部通过，退出码 0 |
| `.local/issue-7/logs/segment-3-check.log` | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，退出码 0 |

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；根与 `ao-core` 严格类型检查通过，日志 `segment-3-typecheck.log` |
| `pnpm build` | 0 | PASS；M5 JS、声明与 source map 产物生成，日志 `segment-3-build.log` |
| `pnpm test` | 0 | PASS；32 文件、951 条通过，日志 `segment-3-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项总覆盖率及 M5 分项均超过 90%，日志 `segment-3-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、既有 26 项公开导出、信封与 Runtime Store 真实读写通过，日志 `segment-3-smoke.log` |
| `pnpm check` | 0 | PASS；组合门禁通过，日志 `segment-3-check.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-7/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录，日志 `segment-3-python-compile.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2054 文件，违规 0，自测全部检出并清理，日志 `segment-3-boundary.log` |
| 规定 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为空，日志 `segment-3-no-data-files.log` |
| 专用 Grep 工具扫描 `packages/ao-core/dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | N/A | PASS；0 命中。未通过 shell 调用 grep，不虚构进程退出码；证据 `segment-3-dts-node-types.log` |
| `ls packages/ao-core/dist` | 0 | PASS；有 `m1 / m2 / m3 / m4 / m5 / runtime`，无 `fixtures`，日志 `segment-3-dist-list.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <上游契约>` | NOT_RUN | 本机未提供真正的上游 DDA 契约 JSON；未以其他 JSON 顶替 |
| `git status --short` | 0 | 只读核对；只见本变更规格目录、既有 `m3/`、含修单的 `m4/`、本轮 `m5/` 与主入口修改，日志 `segment-3-git-status.log` |

补充核对：M5 生产文件未导入夹具，未从 M2 深路径导入；M2 只经 `../m2/index.js` 使用公开面。夹具仅在 `*.test.ts` 内使用。测试数据库只写 `os.tmpdir()` 并在每例后清理，`.local/issue-7/` 无数据库或原始数据文件。

### 覆盖率

数字直接读取自 `.local/issue-7/logs/segment-3-coverage.log`：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.70% | 94.57% | 100% | 98.73% |
| `packages/ao-core/src/m5` | 96.56% | 93.16% | 100% | 97.23% |

### 与规格 / 简报的偏差及测试修正披露

1. 无实质口径偏差；未修改 `spec.md`、夹具或任何禁止路径。R42 的 `F/A` 按“F 各行、空行、A 各行”实现为 `F + '\n\n' + A`。
2. RED 前类型检查修正两处测试类型问题：移除未使用导入，显式 `skc_id` 以 `?? null` 满足 `exactOptionalPropertyTypes`；不改变运行行为或验收断言。首次失败日志 `segment-3-m5-skeleton-typecheck.log` 保留，修正后另存通过日志。
3. 一条反例初版把 `pls_s2_friction=1.5` 误列为非法；规格允许 [0, 100] 内有限小数，因此改为非数字字符串 `'60'`，避免把实现错误收窄为整数。这是测试输入修正，不是放宽断言。
4. 29 / 30 评价边界改用独立商品 ID，避免默认商品的 approved 种子遮蔽 29 条反例；无 SKC 用例同样改用独立商品 ID，并分别补入非 null / null 审批种子。黄金审批种子在重复写入前检查既有 ID，避免夹具兼容种子自身撞主键。
5. 首次实现核对的 3 条失败均在测试侧：29 条反例改为断言“相对前一成功用例零新增”，不再误要求整库为空；包装 Store 的 Proxy target 改为仅含公开属性的普通对象，避免 frozen 事务视图的 Proxy 不变量错误。交错第二次签发仍精确断言 `AO_RUNTIME_TRANSACTION_ACTIVE`，撞号仍精确断言 `AO_RUNTIME_RECORD_EXISTS`，记录与广播数量断言未放宽。
6. 黄金 N1 在首次 GREEN 后补为“实际错误码等于夹具 `expected`”的精确断言，并取得上表定向变异 RED；随后还原生产代码并重跑最终 GREEN。未删除、跳过或改弱任何验收用例。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：**NOT_RUN**，原因见检查表；因此 `AO-CORE-07` 的本轮 TypeScript 与仓库边界相关部分为 **PASS**，完整条目仍为 **NOT_PROVED**。
- 真实多进程并发：**NOT_RUN**（R38）；本轮只覆盖同进程两个 Store 实例交替、关闭重开、回滚、事务内交错、耗尽与撞号，不依赖 `dist` 或新增加载器。
- 真实上游业务数据端到端、UI、独立复核与真实产品验收：**NOT_RUN**，不属于本轮执行范围。
- 下游注意：`ao_content_work_order` 以 `work_order_code` 为逻辑主键，`data` 固定 20 键；`manifest_json / script_body_json` 存对象 / 数组。E0 证据引用是实际选用的审批 ID；E1 为 `[]`。工单号取同月合规 5 位短码最大号 +1，号码分配与插入必须在同一同步事务内完成。

### 状态

- 工程检查：**PASS**（本轮适用的 TypeScript、全仓回归、覆盖率、smoke、组合门禁、仓库边界、Python 编译与数据 / 产物扫描）；上游 DDA 契约检查另记 **NOT_RUN**。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅使用只读 `git status --short`）。
- 产品验收：**NOT_RUN**。

## 修单 M5-F（Issue #7）：PM-Agent 对 R43 的细化裁定

- 执行日期：2026-12-09；档位：修单轮，分段 3 核对后的聚焦修正；按派发要求重跑完整 TypeScript 门禁。
- 规格依据：`spec.md` §9.4 的 R43。本轮只修改 `packages/ao-core/src/m5/slots.ts` 的 `readonly` 判定、`packages/ao-core/src/m5/issue-workorder.test.ts` 的 `readonly` 相关断言，并追加本结果记录；未修改已确认规格、夹具、Runtime、其他 M5 文件、M1 / M2 / M3 / M4、主入口、脚本、依赖或文档规范。
- 用例变化：旧断言直接把夹具的只读类别 `['F', 'A']` 当作规范记号集合，导致合并记号 `F/A` 被预期为可编辑；现按 R43 改为 `{ 'F', 'A', 'F/A' }` 恰为 `readonly=true`，`B / E / P` 恒为 `false`，并显式断言五渠道各自只读记号清单、猫京详情 59 / 60 两种顺序及黄金 `F/A` 块。这是 PM-Agent 细化裁定 R43 导致的用例改写，**不是改弱断言**。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 | 修复 | 真实 RED | GREEN |
|---|---|---|---|
| F1 / R43：`buildM5Script` 只给单独记号 `F`、`A` 置 `readonly=true`，承载相同商品事实的合并记号 `F/A` 被错误放行为可编辑 | `slots.ts` 仅扩展该处判定，使 `F/A` 同样只读；槽位内容、顺序、落盘与其他记号行为不变 | `.local/issue-7/red/fix-m5-f.red.log`：目标文件 79 条中 **4 失败 / 75 通过**，退出码 1；抖音短视频、抖音直播、线下门店的按渠道断言及黄金 `F/A` 断言均因实际值 `false`、期望值 `true` 失败。猫京两种顺序与其他渠道防回退断言通过；无导入、收集、类型或环境错误 | `.local/issue-7/logs/fix-m5-f.green.log`：目标文件 **79 条全部通过**，退出码 0；五渠道只读清单、猫京 59 / 60 两种顺序、`F/A` 与 `B / E / P` 的正反断言全部通过 |

- RED 日志取得后未覆盖或改写；原始 RED 与最终 GREEN 之间没有删除、跳过或改弱任何验收断言。

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；根与 `ao-core` 严格类型检查通过，日志 `.local/issue-7/logs/fix-m5-f-typecheck.log` |
| `pnpm build` | 0 | PASS；构建产物生成成功，日志 `.local/issue-7/logs/fix-m5-f-build.log` |
| `pnpm test` | 0 | PASS；全仓 32 文件、951 条全部通过，日志 `.local/issue-7/logs/fix-m5-f-test.log` |
| `pnpm test:coverage` | 0 | PASS；全仓 32 文件、951 条全部通过，四项总覆盖率及 M5 分项均超过 90%，日志 `.local/issue-7/logs/fix-m5-f-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、26 项公开导出、信封行为与 Runtime Store 真实读写通过，日志 `.local/issue-7/logs/fix-m5-f-smoke.log` |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，日志 `.local/issue-7/logs/fix-m5-f-check.log` |
| 规定 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为空，日志 `.local/issue-7/logs/fix-m5-f-no-data-files.log` |

### 覆盖率

数字直接读取自 `.local/issue-7/logs/fix-m5-f-coverage.log` 的实际输出：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.70% | 94.58% | 100% | 98.73% |
| `packages/ao-core/src/m5` | 96.56% | 93.20% | 100% | 97.23% |

### 偏差与未验证项

- 无实质口径偏差；未修改 `spec.md`、夹具或任何禁止路径。测试总数保持目标文件 79 条、全仓 951 条，本轮加强的是既有用例内的 R43 断言。
- 上游 DDA 契约正向检查：本轮 **NOT_RUN**；未提供真实上游契约 JSON，且本修单不涉及契约。真实上游业务数据端到端、真实多进程并发与 UI 不在本修单范围，沿用分段 3 的未验证状态。

### 状态

- 工程检查：**PASS**（本修单聚焦 RED / GREEN、TypeScript 类型检查、构建、全仓回归、覆盖率、smoke、组合门禁与数据文件扫描）；上游 DDA 契约正向检查另记 **NOT_RUN**。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 产品验收：**NOT_RUN**。

## 修单 R1（Issue #7）：第 1 轮复核发现与 R45–R48 行为裁定

- 执行日期：2026-12-09；档位：修单轮；按派发要求完成测试先行、真实 RED、最小实现与完整 TypeScript 门禁。
- 规格依据：`spec.md` §9.5 的 R45–R48，以及 `review.md` 第 1 轮应修 A1–A9、采纳建议 B2 / B3 / B5。R45–R48 是 **PM-Agent 第 1 轮复核后的行为裁定**；相应旧用例按新裁定改写，不是改弱断言。本轮未修改 `spec.md`、`review.md`。
- 实现范围：`m3/errors.ts`、`m3/eval-map.ts`、`m5/errors.ts`、`m5/issue-workorder.ts`、`m5/slots.ts`、`m5/evidence.ts`；测试范围：`m3/eval-map.test.ts`、`m4/optimize.test.ts`、`m5/issue-workorder.test.ts`。`m3/exports.test.ts` 与 `m5/exports.test.ts` 不断言完整错误码清单，无需同步修改。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

统一 RED 证据：`.local/issue-7/red/fix-r1.red.log`，目标三文件共 **305 条，8 失败 / 297 通过**，退出码 1；没有导入、收集、类型或环境错误。统一最终 GREEN 证据：`.local/issue-7/logs/fix-r1.green.log`，目标三文件 **305 条全部通过**，退出码 0。RED 日志取得后未覆盖或改写。

| 发现 / 裁定 | 修复与用例 | 真实 RED | 最终 GREEN |
|---|---|---|---|
| R45 / M3：底线无法判定时 Fail-Closed | `m3/errors.ts:8` 加 `M3_MARGIN_FLOOR_UNAVAILABLE`；`m3/eval-map.ts:148-153` 在既有折扣信封分支后，对 `discount_floor_applied === null && proposed_discount < 1` 抛出规定错误与消息；折率 1 放行，零副作用由用例钉住 | 折率 0.99、0.1 两条均因旧实现未抛错而失败 | 两条异常、错误消息、零写入零广播及折率 1 放行全部通过 |
| R45 / M5：底线无法判定时 Fail-Closed | `m5/errors.ts:9` 加 `WO_MARGIN_FLOOR_UNAVAILABLE`；`m5/issue-workorder.ts:103-108` 在 E0 审批与既有折扣分支之后实施同一 Fail-Closed 口径 | 折率 0.78、0.1 两条均因旧实现未抛错而失败 | 两条异常、错误消息、零写入零广播及折率 1 放行全部通过 |
| R46：E1 好评词送检 | `m5/issue-workorder.ts:130-137` 仅在 E1 轨把 `e1PositiveTerms` 追加到 P 文案之后的 `live_demo_checklist`；E0 载荷不变 | `['大牌同源供应链']` 用例因旧实现可签发、未抛 `WO_FABRICATION_BLOCKED` 而失败 | 好评词命中 `E0_BRAND_ORIGIN`，错误定位 `live_demo_checklist[1]`，零写入通过 |
| R47：有效字数只计可见码点 | `m3/eval-map.ts:67-70` 改用 `/[\s\p{C}\p{Z}]/gu` 后按码点计数 | 10 个 U+200B 在旧实现被计为 10 并误入后续 `operator_id` 异常；「十个汉字」夹 3 个 U+200B 被计为 7 而非 4，两条均失败 | 两条分别返回 `Q4_INTERCEPT_REQUIRED`，`provided_chars` 为 0 / 4；既有空白、汉字与表情用例保持通过 |
| R48：无折扣 P 文案 | `m5/slots.ts:37-39` 对 `prompt_discount === 1` 输出 `按吊牌价正价销售，暂无优惠券`，其他折率沿用原模板 | 带货品倍率、折率 1 的签发路径实际得到 `限时券后 10.0 折，领券下单`，逐字断言失败 | 正价文案逐字通过；R42 的 7.8 / 7.0 折逐字用例保持通过 |
| B5：审批时间排序不依赖 locale | `m5/evidence.ts:51-57` 改为先按 `reviewed_at` 码点降序，再按 `approval_id` 码点升序；沿用既有多条 approved 与并列用例，未另加非 ISO 的 locale 差异样例 | 既有相关用例在旧实现本就是通过，不冒充 RED | 相关选择用例与全仓回归通过 |

### A1–A9、B2、B3 用例补强

这些补强针对第 1 轮存活变异体或缺失断言；当前实现本就满足它们，因此在上述 RED 运行中均通过。它们的价值是钉住既有正确行为，不作为行为变更的 RED 计数。

| 发现 | 本轮补强 |
|---|---|
| A1 | 「E0 审批→折扣→证据」首句从仅断言 `ok === false` 改为同时断言 `error.code === 'E0_NOT_APPROVED'`。 |
| A2 | 新增三条 M3 顺序用例：`unsupported` 先于非法商品卡；非 Q4 推送的理由用途先于折扣；`proxy + allow_enter_m3=false` 返回 `UNSUPPORTED_ENTITY` 而非 `M3_ENTITY_PROXY`。 |
| A3 | `pre_launch` 评价数用例只传 F 分量，不再带卖点 / E1 分量，并断言错误消息包含 `valid_review_count`，确保命中评价数守卫。 |
| A4 | 新增 `2026-05-31T17:00:00.000Z → CG-2605-00001`；用例内临时设置 `process.env.TZ = 'Asia/Shanghai'`，在 `finally` 恢复原值或删除原不存在的环境变量，因此不依赖机器默认时区即可区分 UTC 与本地取月。 |
| A5 | 新增预置 `CG-2605-99998` 后可签 `99999`、再签才抛 `WO_SEQUENCE_EXHAUSTED`，并核对记录数与广播数。 |
| A6 | 新增四条：门店同价带同象限按 M+A；直播 `e0_approved` 析取项；`live_promo` 的证据就绪优先于同价带；K−1 初始入选有一款被踢时先补被踢坑位再补原缺口。 |
| A7 | 新增 E0 轨 `e1_positive_terms: [1]` 与 `selling_points: ['  ']` 两个 `WO_INPUT_INVALID` 零副作用反例。 |
| A8 | 四象限各评估一例，逐字断言 `recommended_action === M3_RULES.recommendedAction[quadrant]`，并断言四条文案互不相同。 |
| A9 | 钉住 M4 `candidate_count`、踢补落盘前的 `initial_selected_product_ids`、省略 `auto_replace_risks` 时输出与记录均为 `false`、省略 `season_batch_filter` / `created_by` 时记录为 `null`；M5 E1 工单补断言 `manifest.evidence_track === 'E1'`。 |
| B2 | `expectFailure` 统一增加 `Object.keys` 顺序断言，覆盖 `E0_NOT_APPROVED` 与 `DISCOUNT_BELOW_70` 两类诊断键序。 |
| B3 | 上界截断样例由本身会四舍五入为 100 的 `100.01` 改为明显越界的 `140 → 100`，下界与取整样例保留。 |

### 既有用例改写与过程披露

- 按 R45 改写：M3 原「有货品倍率时 0.1 折也不触发」改为折率 1 放行、0.99 / 0.1 抛新错误；M5 原「null 底线不拦截」改为折率 1 放行、0.78 / 0.1 抛新错误。
- 按 R45 补正派发清单未逐条点名但同样依赖旧行为的用例：M3「合法折率 0.1 / 0.29 / 1」不再借货品倍率绕过底线，改在正常 0.7 底线下验证 0.1 / 0.29 的 `DISCOUNT_BELOW_70` 失败信封与折率 1 成功；M5「0.1 / 1 在 null 底线下放行」拆为正常 0.7 底线下的失败 / 成功，null 底线由上述 R45 用例覆盖。入参边界断言未删除。
- A3 与 B3 是按复核发现修正测试区分度，不涉及行为口径变化。
- 首次 GREEN 日志 `.local/issue-7/logs/fix-r1.green-first-attempt.log` 为 **1 失败 / 304 通过**：R46 已正确阻断，但新增用例额外假设错误消息回传完整好评词，实际防编造器只回传命中证据「大牌」。随后把该额外消息断言修正为更贴切的 `live_demo_checklist[1]` 与「大牌」，保留 `WO_FABRICATION_BLOCKED`、规则码与零副作用断言；最终 GREEN 为 305 / 305。这是新增测试自身的错误假设修正，未改变实现口径或删除验收断言。

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；根与 `ao-core` 严格类型检查通过，日志 `.local/issue-7/logs/fix-r1-typecheck.log` |
| `pnpm build` | 0 | PASS；TypeScript 构建成功，日志 `.local/issue-7/logs/fix-r1-build.log` |
| `pnpm test` | 0 | PASS；全仓 **32 文件 / 972 条**全部通过，日志 `.local/issue-7/logs/fix-r1-test.log` |
| `pnpm test:coverage` | 0 | PASS；全仓 32 文件 / 972 条通过，覆盖率门禁通过，日志 `.local/issue-7/logs/fix-r1-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、26 项公开导出、信封行为与 Runtime Store 真实读写通过，日志 `.local/issue-7/logs/fix-r1-smoke.log` |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，日志 `.local/issue-7/logs/fix-r1-check.log` |
| 规定 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；输出为空，日志 `.local/issue-7/logs/fix-r1-no-data-files.log` |
| 只读 `git status --short` | 0 | PASS；只见既有 `packages/ao-core/src/index.ts` 修改及本变更的 openspec / M3 / M4 / M5 路径，无新增范围外条目，日志 `.local/issue-7/logs/fix-r1-git-status.log` |

### 覆盖率

数字直接读取自 `.local/issue-7/logs/fix-r1-coverage.log` 的实际输出；其中 M4 是 M4-F 之后、本轮补强后的当前实测值，补记第 1 轮建议 B7 所指旧数字问题。

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.76% | 94.75% | 100% | 98.80% |
| `packages/ao-core/src/m3` | 96.64% | 94.89% | 100% | 97.57% |
| `packages/ao-core/src/m4` | 98.40% | 95.94% | 100% | 99.54% |
| `packages/ao-core/src/m5` | 97.08% | 94.11% | 100% | 97.82% |

### 偏差与未验证项

- 无实质口径偏差；未改已确认规格、夹具、Runtime、M1 / M2、主入口、脚本、依赖或其他禁止路径，未新增依赖。测试数据库仅写 `os.tmpdir()` 并由既有 `afterEach` 清理。
- `spec.md` §9.5 已列的 R36 待用户决定事项保持不变：有货品倍率且折率 1 时 Manifest 的 `prompt_discount_floor` 为 `null`，与 PRD §1.4 原 `number` schema 的关系仍需用户选择；本轮未自行裁定。
- 上游 DDA 契约正向检查：**NOT_RUN**；未提供真实上游契约 JSON，且本修单不涉及契约。真实上游业务数据端到端、真实多进程并发、UI 与产品验收不在本修单范围。
- 独立复核与 Git 交付未由本实现子代理执行；未执行任何 Git 写操作。

### 状态

- 工程检查：**PASS**（本轮指定的 RED / GREEN、类型检查、构建、全仓回归、覆盖率、smoke、组合门禁、数据文件扫描与只读范围核对）；上游 DDA 契约正向检查另记 **NOT_RUN**。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅只读 `git status --short`）。
- 产品验收：**NOT_RUN**。

## 修单 R2（Issue #7）：第 2 轮复核发现与 R49–R51

- 执行日期：2026-12-09
- 规格依据：`spec.md` §9.6（R49、R50、R51）；发现清单见 [review.md](review.md) 第 2 轮。
- **执行方式披露**：实现者子 agent 在本次修单中途因模型用量配额上限（HTTP 429）失败，失败前只改了 5 个测试文件的部分用例，未动生产代码，未留 RED 日志。为避免候选停在半完成状态，**剩余部分由 PM-Agent（主会话）接手完成**：补齐用例、取得 RED、实现 R49–R51、转 GREEN 并跑门禁。接手部分没有作者侧以外的自评，统一交独立复核者复核。
- 本轮边界：只动 `m3/eval-map.ts`（有效字数函数）、`m3/index.ts`、主入口（追加一个导出名）、`m5/evidence.ts`（新增明细字段名映射）、`m5/issue-workorder.ts`（一处调用）与五个测试文件；未改规格、夹具、M1 / M2、Runtime、信封、脚本、依赖，未新增依赖。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 | 修复 | RED | GREEN |
|---|---|---|---|
| 应修 1：M4「踢出坑位先于原有缺口」用例无区分度 | 重写为入选 `KICK` / `KEEP`、K=3，池内 `SAME-BAND-LOW` 与 `OTHER-BAND-HIGH`；断言被踢坑位补入 `SAME-BAND-LOW`、最终清单为三款、落盘踢补前入选顺序 | 纯补强：当前实现本就满足（自查：对调坑位顺序的变异体下该用例变红） | 通过 |
| 应修 2：M3-V19 非字符串理由未被钉住 | 新增 Q4 推送 + 数字 / 对象 / 布尔理由 → `M3_INPUT_INVALID`，消息点名 `q4_override_reason` | 纯补强（自查：去掉类型校验的变异体下 3 条变红） | 通过 |
| 应修 3：R46 多词只送首词 | 新增 `['合成·轻暖不压身', '大牌同源供应链']` 用例，断言阻断并定位第二项 | 与 R51 一同 RED：旧字段名为 `live_demo_checklist[2]`（自查：只送首词的变异体下变红） | 通过 |
| 应修 4：R45 在 M5 只测 E1 轨 | 新增 E0 轨带货品倍率、折率 0.5：无审批 → `E0_NOT_APPROVED` 信封；有审批 → `WO_MARGIN_FLOOR_UNAVAILABLE` | 纯补强（自查：限定 E1 轨、挪到 E0 审批之前两个变异体下变红） | 通过 |
| 应修 5：R45 在 M3 的先后 | 新增「不推送 + 底线 `null` + 折率 0.5 → 抛错」「底线 `null` + 折率 0.5 + 非 Q4 带理由 → `M3_INPUT_INVALID`」 | 纯补强（自查：挪到不推送返回之后、挪到理由用途之前两个变异体下变红） | 通过 |
| 建议 1：折扣与证据的先后 | 新增两条：已批准但草案不合法 + 折率低于底线 → `DISCOUNT_BELOW_70` 信封；E0 轨底线 `null` + 草案不合法 + 折率 0.5 → `WO_MARGIN_FLOOR_UNAVAILABLE` | 纯补强；第二条是 PM-Agent 自查时发现「底线分支挪到证据解析之后」仍存活后补的，补后该变异体变红 | 通过 |
| 建议 2：R48 邻值 | 新增 0.99 → `限时券后 9.9 折，领券下单`、1.0 → 正价文案 | 纯补强（自查：条件改 `>= 0.99` 的变异体下变红） | 通过 |
| 建议 3：B5 的码点序 | 新增同时刻 `APPR-a` 与 `APPR-B` → 取 `APPR-B` | 纯补强（自查：编号比较回退本地化排序的变异体下变红；时间串回退属等价） | 通过 |
| 建议 4：错误码枚举 | 两个 `exports.test.ts` 的枚举补 `M3_MARGIN_FLOOR_UNAVAILABLE`、`WO_MARGIN_FLOOR_UNAVAILABLE` | 纯补强 | 通过 |
| 建议 5 / R50：导出计数函数 | `countQ4OverrideReasonChars` 经 `m3/index.ts` 与主入口导出 | RED：`m3/exports.test.ts` 1 条（导出为 `undefined`） | 通过 |
| R49：去除范围加组合标记 | 正则改为 `/[\s\p{C}\p{Z}\p{M}]/gu` | RED：4 条（三个组合标记用例被放行到后续门禁、混合用例计数为 7） | 通过 |
| R51：明细字段名映射 | 新增 `labelGeneratedFabricationViolations`，B / P / 好评词按送检位置映射 | RED：3 条（旧字段名 `physical_inference`、`live_demo_checklist[1]`、`live_demo_checklist[2]`） | 通过 |

### RED / GREEN 与自查证据

| 日志 | 结果 |
|---|---|
| `.local/issue-7/red/fix-r2.red.log` | 5 文件 350 条：**10 失败 / 340 通过**，退出码 1。其中 8 条是 R49（4）/ R50（1）/ R51（3）的真实 RED；**另 2 条是测试输入写错**——M5 邻值用例把 0.99 折放在底线为空的商品上（被 R45 正确拦下），M4 用例对输出清单的顺序预期有误（输出按象限分组排序，不是分配顺序）。两处修正测试输入后通过，断言目标未变 |
| `.local/issue-7/logs/fix-r2.green.log` | 5 文件 350 条全部通过（补钉「底线分支先于证据解析」的第二条用例之前） |
| `.local/issue-7/logs/fix-r2-2.green.log` | 最终：5 文件 **351 条**全部通过 |
| `.local/issue-7/fix-r2-check/mutcheck.log`、`mutcheck2.log` | PM-Agent 在隔离副本内的自查：17 个变异体，15 个被杀，1 个等价（同格式 ISO 时间串的本地化比较），1 个构造无效已重做并被杀。自查发现 1 处缺口并已补用例 |

RED 日志取得后未覆盖或改写。失败代理留下的 5 个测试文件改动经 PM-Agent 逐行核对后保留，其中两处输入错误已修正并披露。

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；`fix-r2-typecheck.log` |
| `pnpm build` | 0 | PASS；`fix-r2-build.log` |
| `pnpm test` | 0 | PASS；32 文件 / 992 条；`fix-r2-test.log` |
| `pnpm test:coverage` | 0 | PASS；`fix-r2-coverage.log` |
| `pnpm smoke` | 0 | PASS；`fix-r2-smoke.log` |
| `pnpm check` | 0 | PASS；`fix-r2-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；`findings` 为空；`fix-r2-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-7/pycache python3 -m compileall -q src tests` | 0 | PASS |
| 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | 输出 0 字节 |
| `dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | 0 命中 | `dist` 含 `m1`–`m5`，无 `fixtures` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游契约 |

### 覆盖率

数字直接读取自 `.local/issue-7/logs/fix-r2-coverage.log`：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.77% | 94.64% | 100% | 98.80% |
| `packages/ao-core/src/m3` | 96.64% | 94.89% | 100% | 97.57% |
| `packages/ao-core/src/m4` | 98.40% | 95.94% | 100% | 99.54% |
| `packages/ao-core/src/m5` | 97.15% | 93.18% | 100% | 97.88% |

### 改写过的既有用例

- `m5/issue-workorder.test.ts`「E1 轨好评词进入送检载荷…」的定位断言由 `live_demo_checklist[1]` 改为 `e1_positive_terms[0]`：R51 的字段名映射，属按新裁定改写。
- 两个 `exports.test.ts` 的错误码枚举各加一项（建议 4）。

### 未验证项与状态

- 真实多进程并发（R38）、真实上游数据端到端、UI 与产品验收：**NOT_RUN**。
- 上游 DDA 契约正向检查：**NOT_RUN**；`AO-CORE-07` 的完整条目仍为 **NOT_PROVED**。
- 独立复核：**NOT_RUN**（本修单待第 3 轮独立复核）。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 工程检查：**PASS**。

## 修单 R3（Issue #7）：第 3 轮复核建议 1–5 的用例补强

- 执行日期：2026-12-10
- 依据：第 3 轮全量档复核的建议 1–5（见 [review.md](review.md) 第 3 轮）；无新裁定。
- **执行方式**：实现者子 agent 仍不可用（模型用量配额），由 PM-Agent 直接完成。**只加 / 改测试，生产代码零改动**。
- 本轮边界：`m3/eval-map.test.ts`、`m3/exports.test.ts`、`m4/optimize.test.ts`、`m5/issue-workorder.test.ts` 四个测试文件。

### 发现 ↔ 修复 ↔ 证据对照

| 建议 | 补充或修改的用例 | 区分度证据（PM-Agent 自查 `.local/issue-7/fix-r2-check/mutcheck3.log`；按原始定义的重放见 [review.md](review.md) 第 4 轮） |
|---|---|---|
| 1：R49 的类别邻值 | Q4 理由拦截清单加 `\u20E3`（Me）、`\u0903`（Mc）、`\u0001`（Cc）各 10 个，有效字数应为 0；恰好放行清单加 `1234567890`、`\uFF01`×10，有效字数应为 10；导出计数用例同步 | `R3-Q09`（收窄为 Mn）、`R3-Q10`（收窄为 Cf）、`R3-Q14`（多删标点）、`R3-Q15`（多删数字）四个变异体全部被杀 |
| 2：R51 的 B 命中消息 | 补 `not.toContain('P /')` 与 `not.toContain('continuation_proof')` | `M5-I14`、`M5-I15` 被杀 |
| 3：R51 双位下标 | 11 个好评词、第 11 项命中 → 明细定位 `e1_positive_terms[10]` | `R3-L17`（下标只认一位数字）被杀 |
| 4：M4 改写用例 | 由 `.sort()` 比较改为断言 R20 的确切顺序 `['OTHER-BAND-HIGH', 'KEEP', 'SAME-BAND-LOW']` | 「组内改按 M+A 升序」变异体被 7 条用例杀死 |
| 5：操作人与存储同时缺失 | Q4 有效理由同时缺 `operator_id` 与 `deps.store` → 先抛 `M3_INPUT_INVALID` | `M3-E22` 被杀 |

### 证据

- 纯补强用例在当前实现上直接通过，**没有 RED**（生产代码未改，行为已由第 3 轮复核探针实证正确）。区分度由变异体实证：`.local/issue-7/fix-r2-check/mutcheck3.log`，9 个变异体全部被杀，副本文件逐个还原并与候选逐字节一致。
- **证据说明（第 4 轮复核建议 2）**：自查里的 `M5-I14`、`M5-I15`、`M3-E22` 三行是与原变异体语义对应的**类比构造**（改的是消息拼接与操作人条件，不是第 1 轮的原始定义），`R3-Q15` 一行用的是 `\d` 而非 `\p{N}`。按前三轮**原始定义**的逐个重放由第 4 轮独立复核完成（`.local/issue-7/review/round4/mutation/FINAL-results-r4.txt`）：8 个目标变异体全部 KILLED，每个都死在新增断言所在行，回退 0。
- **已知限制（第 4 轮复核建议 3，低优先，本变更不再加用例）**：R49 仍有 4 个更细的邻值体存活——`\p{C}` 收窄为 Cc+Cf、多删 `\p{Ps}`、多删 `\p{Pd}`、多删 `\p{No}`。实现正确（`\p{C}` 覆盖全部 C 子类，正则不含标点与数字类），缺的只是用例；后续 Issue 视需要各补一行钉住。
- GREEN：`.local/issue-7/logs/fix-r3.green.log`，4 文件 / 344 条全部通过。

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；`fix-r3-typecheck.log` |
| `pnpm build` | 0 | PASS；`fix-r3-build.log` |
| `pnpm test` | 0 | PASS；**32 文件 / 999 条**；`fix-r3-test.log` |
| `pnpm test:coverage` | 0 | PASS；`fix-r3-coverage.log` |
| `pnpm smoke` | 0 | PASS；`fix-r3-smoke.log` |
| `pnpm check` | 0 | PASS；`fix-r3-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；`fix-r3-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-7/pycache python3 -m compileall -q src tests` | 0 | PASS |
| 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | 输出 0 字节 |
| `dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | 0 命中 | `dist` 含 `m1`–`m5`，无 `fixtures` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游契约 |

覆盖率与修单 R2 相同（只加用例）：全部 97.77 / 94.64 / 100 / 98.80；M3 96.64 / 94.89 / 100 / 97.57；M4 98.40 / 95.94 / 100 / 99.54；M5 97.15 / 93.18 / 100 / 97.88。

### 记录更正（第 3 轮复核建议 6）

分段 2「交付文件与验收映射」表中 `m4/types.ts` 一行写的「11 键入选项」是笔误，应为 **10 键**（规格 §6.4；`m4/validation.ts` 的候选键集）。历史段原文保留不改。

### 下游注意事项（#8–#10、#12–#15）

- **现行生效口径看 `spec.md` §9.1–§9.6**（与 §5 / §6 冲突时以 §9 为准），不要只读 §5 / §6。
- **公开入口**：M3 `evalMapAndPush`、`resolveMapQuadrant`、`countQ4OverrideReasonChars`；M4 `optimizeAssortment`；M5 `issueContentWorkorder`。
- **信封**：M3 的三类失败信封是 `UNSUPPORTED_ENTITY` / `DISCOUNT_BELOW_70` / `Q4_INTERCEPT_REQUIRED`，M5 的两类是 `E0_NOT_APPROVED` / `DISCOUNT_BELOW_70`，M4 恒返回成功信封（红灯在 `risk_lights` 里）。`proxy` 实体、融合分为空、折扣底线无法判定（R45）等以模块错误抛出（`M3KernelError` 7 码、`M4KernelError` 2 码、`M5KernelError` 8 码），**不在 7 类 Fail-Closed 码内**：#9 的 MCP 层须映射成工具错误；其中 `*_MARGIN_FLOOR_UNAVAILABLE` 没有标准恢复动作（`spec.md` §9.6「R45 的四点说明」）。
- **M 的语义分量由调用方显式传入**（R1），不得由 Agent 填数；来源与校准见 `spec.md` §9、§9.6。
- **Q4 放行理由**：v2 规格 §2.5 的 `minLength: 10` 是原始长度，比 R49 宽松，#9 不能把它当充分条件；#13 的实时字数计数必须复用 `countQ4OverrideReasonChars`（R50）。
- **落盘字段名与 PRD §5.6 的出入**（第 1 轮复核意见 12）：`ao_content_work_order` 用 `target_entity_type` / `target_entity_id`（与 PRD §1.4 的 Manifest 样例一致），PRD §5.6 表写的是 `entity_type` / `entity_id`；`ao_map_soft_override_audit`（12 键）、`ao_assortment_plan`（16 键）、`ao_content_work_order`（20 键）都比 §5.6 多若干键。#12 / #13 读台账时以 `spec.md` §6.3 / §6.5 / §6.6 为准。
- **R45 是临时口径**：#14 接入成本红线时必须替换 R45 ②，否则接入后所有小于 1 的折率都会被拦。
- **Manifest 的折扣底线可为 `null`**（R36，待用户决定）：只在有货品倍率且折率 = 1 时出现。
- **工单号的已知限制**（R30）：YYMM 取 UTC；号码取台账同月最大号 + 1，台账记录被删除后号码可能复用；每次签发扫描同月记录，量大后需计数器承载。#9 评估。
- **槽位序**（R24）：以 PRD / DOA YAML / 夹具为准；原型 v2.3 在抖音直播、短视频、私域、门店四个渠道上不同，交 #13 / #15 对齐。
- **M4 入参**：`selected_product_ids` 不在 v2 §2.5 工具 4 的 inputSchema 中（R17 / R41），#9 需增加可选参数或只走自动选款。
- **E1 就绪口径**沿用 #6 R13：`valid_review_count >= 30`。

### 状态

- 工程检查：**PASS**。
- 独立复核：第 3 轮全量档的代码级 `PASS` 覆盖本修单之前的生产代码与规格（其后两者逐字节未变）；本修单的用例差异由**第 4 轮轻量档**复核，差异范围内代码级 `PASS`（阻断 0 / 应修 0 / 建议 3，均为可选）。整体结论仍为 `FAIL`，唯一原因是 `AO-CORE-07` 为 `NOT_PROVED`。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 产品验收：**NOT_RUN**。

## 工程 Agent 交回回执（2026-12-10）

本节由本会话撰写。本会话在 Issue #7 中是**工程 Agent（执行方）**，交付到回执为止；角色与交付边界见 [spec.md](spec.md) §9.7。回执核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。

### 用户确认（2026-12-10，选项问答）

- **口径裁定**：R1–R51 全部按现裁定。
- **R36**：保持 `null`，并对 PRD §1.4 的 Manifest schema 走契约变更（不在本 Issue 允许路径，须另起规格）。
- **DDA 契约取回**：已授权经 SSH 从 MacBook 只读取回一个文件。
- **交付边界**：本会话没有 Git 权限，做完 Issue 交回执；核查、Git、合并与关单归 PM-Agent。此前记录与本文件里的「PM-Agent 主会话 / PM-Agent」指本会话在实施期间的组织者工作，不是《工程规范》§2、§4.1 意义上的 PM-Agent。

### DDA 契约检查（`AO-CORE-07` 的最后一项）

- 授权已获，**取回未成功**：2026-12-10 执行只读 `scp` 与一次 SSH 探测，均连接超时。只读诊断：`macbook-pro`（`100.79.77.14`）在 Tailscale 上显示 `offline, last seen 8h ago`，ping 100% 丢包，22 端口超时——MacBook 的 Tailscale 客户端当前没有连上 tailnet，不是 SSH 配置或端口问题。
- 结论：`verify_dda_contract.py` **NOT_RUN**，未用任何其他 JSON 顶替；`AO-CORE-07` 保持 **NOT_PROVED**。**合并前必须补跑**，届时才能由 `NOT_PROVED` 改写。

### 收口门禁（在最终候选上亲自执行，2026-12-10）

| # | 命令 | 退出码 | 输出摘要 | 日志（`.local/issue-7/logs/`） |
|---|---|---:|---|---|
| 1 | `pnpm typecheck` | 0 | 根与包级 tsconfig 无诊断 | `final-typecheck.log` |
| 2 | `pnpm build` | 0 | `dist/` 含 `m1`–`m5`、`runtime` 与根模块，无 `fixtures` 目录 | `final-build.log` |
| 3 | `pnpm test` | 0 | **32 files / 999 tests passed** | `final-test.log` |
| 4 | `pnpm test:coverage` | 0 | **Stmts 97.77 / Branch 94.64 / Funcs 100 / Lines 98.80**；`src/m3` 96.64 / 94.89 / 100 / 97.57，`src/m4` 98.40 / 95.94 / 100 / 99.54，`src/m5` 97.15 / 93.18 / 100 / 97.88 | `final-coverage.log` |
| 5 | `pnpm smoke` | 0 | dist ESM、26 项既有公开导出、信封与 Runtime Store 真实读写通过 | `final-smoke.log` |
| 6 | `pnpm check` | 0 | typecheck → build → coverage → smoke 串行通过 | `final-check.log` |
| 7 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `PASS`，`scanned_files: 2084`，`violations: 0` | `final-boundary.log` |
| 8 | `python3 -m compileall -q src tests`（缓存定向 `.local/issue-7/pycache`） | 0 | 无输出 | `final-compileall.log` |
| 9 | 数据文件扫描（`*.db / *.sqlite / *.duckdb / *.wal / *.shm / *.csv / *.sql`，排除 `node_modules`、`.git`、`.local`） | 0 | 输出为空 | `final-no-data-files.log` |
| 10 | 公开声明扫描（`from 'node:` / `NodeJS.` / `Buffer`） | 0 命中 | `dist/**/*.d.ts` | — |
| 11 | `verify_dda_contract.py --contract <DDA契约JSON路径>` | **NOT_RUN** | 授权已获，MacBook 离线，未能取回契约文件 | — |

环境（实测）：Node v25.9.0、pnpm 12.6.0。系统临时目录无 `ao-*` 残留；未启动任何常驻进程。

### 状态汇总（四项分别报告，针对最终候选）

| 项目 | 状态 | 证据 |
|---|---|---|
| 工程检查 | `PASS`（DDA 契约检查除外） | 上表第 1–10 项 |
| 独立复核 | 代码级 **`PASS`**（第 3 轮全量档 + 第 4 轮轻量档）；整体 **`NOT_PROVED`** | 整体结论卡在 `AO-CORE-07`：`verify_dda_contract.py` 在本机为 `NOT_RUN`。补跑通过前不得写成整体 `PASS` |
| Git 交付 | `NOT_RUN`（本会话无 Git 权限） | 待 PM-Agent 执行；零提交、未推送、未开 PR、未合并 |
| 产品验收 | `NOT_RUN` | 由用户作出 |
| 口径裁定 | **用户已确认** | R1–R51 全部按现裁定；R36 已决定（`spec.md` §9.7） |

### 未在本变更处理的建议与风险接受（单独记录，不写成复核 `PASS`）

| # | 内容 | 不在本变更处理的原因 | 残余风险 | 去向 |
|---|---|---|---|---|
| 第 4 轮建议 3 | R49 仍有 4 个更细的邻值变异体未被用例钉住（`\p{C}` 收窄为 Cc+Cf、多删 `\p{Ps}` / `\p{Pd}` / `\p{No}`） | 实现正确，属低优先的测试灵敏度残留；加用例需再走一轮复核 | 低：未来重构悄悄收窄正则类别时测试不红 | 后续 Issue 视需要各补一行 |
| 第 4 轮 | 21 个存活变异体被判为等价 / 不可达 / 非守卫（见 [review.md](review.md) 第 4 轮） | 去掉后可观察结果不变，或不属守卫项 | 无 | — |
| R45 | 「底线无法判定且折率 < 1 即报错」是临时口径 | PRD 对已上市款的毛利安全线没有数字口径 | **中**：#14 接入成本红线时若忘记替换，接入后所有小于 1 的折率都会被拦 | #14 必须替换 R45 ② |
| R36 | PRD §1.4 的 Manifest schema 不接受 `null`，本实现在有货品倍率且折率 = 1 时写 `null` | 用户已决定保持 `null` 并修订 schema；契约变更不在本 Issue 允许路径 | **中**：契约变更落地前，按原 schema 校验 Manifest 会被拒 | 另起规格修订 PRD §1.4 |
| R38 | 真实多进程并发未测 | 内核 TS 源不能被独立进程直接加载；跨进程互斥由 Runtime Store 的 `BEGIN IMMEDIATE` 保证（#5 已测） | 低到中：双入口落地前没有端到端并发证据 | #9 双入口落地后补 |
| R1 / R2 | M 的分量齐全度不同的款之间不可直接比较；A 的三个系数是派生默认值 | 需要真实数据校准 | **中**：分数的业务含义未经真实数据验证 | #14 接入真实快照后校准 |
| R24 | 槽位序以 PRD / 夹具为准，原型 v2.3 在四个渠道上不同 | DOA 契约是槽位序的唯一来源 | 低：前端若照原型实现会与内核不一致 | #13 / #15 对齐 |
| R11 | 夹具 MOCK-03 `unsupported` 用例的四个占位字段与「禁止算分」不一致 | 本变更不改夹具 | 低：只影响阅读 | 夹具勘误 |
| R30 | 工单号：YYMM 取 UTC；号码取台账同月最大号 + 1（删除记录后可能复用）；每次签发扫描同月记录 | 运行库不提供计数器与工单删除的产品入口 | 低：跨时区月初、记录被删、量大时才有影响 | #9 评估 |

### 记录补充与更正

- **角色落款**：认领评论、前一条交付回执与本变更记录里的「PM-Agent 主会话 / PM-Agent」，是本会话实施期间的组织者落款，已在 `spec.md` §9.7 与本节更正为工程 Agent。
- **执行方式**：实现者子 agent 完成分段 1–3、修单 M4-F / M5-F / R1 的前半；修单 R1 中途因子代理配额上限（HTTP 429）中断，其后半与修单 R2、R3 由本会话接手。接手写的生产代码（R49–R51）经第 3 轮全量档复核，接手补的用例经第 4 轮轻量档复核。
- **派发与规格笔误**：派发简报两处键数写错（`spec.md` §9.1、§9.2）；规格三处措辞歧义（R15 → R40、R17 → R41、R32 → R43）与一处交叉引用错误（§9.4），均由实现者、复核者或段间核对发现后以补充节更正，未回改原文。
- **修单 R2 的 TDD 过程瑕疵**（第 3 轮复核已实证补偿）：RED 日志含 2 条测试输入错误；1 条用例在 GREEN 之后补；2 条用例的 RED 时点内容无法逐字节互证。
- **数字更正**：分段 2「11 键入选项」应为 10 键；第 1 轮「真实缺口 19 个」实列 20 个。

### 候选与交接给 PM-Agent 的要点

1. **候选位置**：主仓下的独立工作树 `.qoder/worktrees/issue-7-m3-m4-m5-kernel`，分支 `worktree-issue-7-m3-m4-m5-kernel`，基线 `f97189e`，**零提交**。候选 33 个文件：1 个已跟踪文件 `packages/ao-core/src/index.ts`（只追加了 M3 / M4 / M5 三个导出块），其余 32 个为新建。清单 `.local/issue-7/review/candidate-files.final.txt`、逐文件哈希 `candidate-manifest.final.sha256`（在工作树的 `.local/` 下，不入 Git）。提交时只暂存清单内的文件，**不要带入 `.qoder/`、`.local/`**。
2. **先补跑 `verify_dda_contract.py`**：MacBook 重新连上 Tailscale 后，按 `spec.md` §9.7 的授权范围只读取回 `domain-data-contract-v1.json` 到工作树的 `.local/issue-7/` 再运行；通过后把 `AO-CORE-07` 由 `NOT_PROVED` 改写，再按《工程规范》§4.1 第 4 条与 §8.1 收口。
3. **第 4 轮轻量档之后的改动**只有记录类文字（`review.md` 第 4 轮转录与汇总、`spec.md` §9.7、本节）；代码与测试未再改动。这部分追加未经独立复核。
4. **另起规格**：R36 的 PRD §1.4 Manifest schema 契约变更。
5. **主仓并行状态**：截至本节撰写，主仓 `main` 仍为 `f97189e`；`.qoder/` 未被忽略，主仓 `git status` 会显示 `?? .qoder/`。
6. **本地证据**：`.local/issue-7/review/round1`–`round4` 各含一份约 100MB 的隔离副本，随工作树清理一并删除即可。

## PM-Agent 回执核验与 `AO-CORE-07` 补跑闭环（2026-12-10）

本节由 **PM-Agent（主会话）** 执行回执独立核验后追加；未改动任何生产代码、测试代码或已确认规格条款。

### 1. 候选完整性与固定门禁复跑

| 检查项 | 退出码 | 结果 / 摘要 |
|---|---:|---|
| 候选清单与哈希校验（`shasum -a 256 -c candidate-manifest.final.sha256`） | 0 | **PASS**；33/33 文件逐一匹配；仅 `packages/ao-core/src/index.ts` 追加 M3/M4/M5 导出，其余 32 个均为授权路径新建 |
| `pnpm check`（typecheck + build + test:coverage + smoke） | 0 | **PASS**；32 files / 999 tests passed；覆盖率 Stmts 97.77% / Branch 94.64% / Funcs 100% / Lines 98.80% |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | **PASS**；扫描 2084 文件，0 违规，自测 7/7 检出并清理，`local_data_files: []` |
| `python3 -m compileall -q src tests` | 0 | **PASS**；无输出 |
| 数据文件与 `dist/**/*.d.ts` 扫描 | 0 | **PASS**；数据文件 0 命中，`dist/**/*.d.ts` 0 命中 Node 类型，`dist/` 无 `fixtures` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-7/domain-data-contract-v1.json` | 0 | **PASS**；经用户授权只读自 `macbook:/Users/huangbo/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json` 取回（SHA-256 `1ee06c01d7fc7245ec88312335038068591441af17db8ce1e6acceee49f60a6c`，不入 Git）；`contract_version: 1.0.1`，`consumption_version: 1.0.0`，`available_assets: 18`，`rejection_cases: 5` |

### 2. 收口核验结论（分别报告）

- **工程检查**：**`PASS`**（含 `AO-CORE-07` 与 AO 三项固定检查全部实测通过）。
- **独立复核**：**`PASS`**（代码级已由第 3 轮全量档 + 第 4 轮轻量档通过，阻断 0 / 应修 0；唯一未证项 `AO-CORE-07` 已由 PM-Agent 补跑实测通过；本节仅追加核验记录，未改动代码与测试）。
- **风险接受**：沿用上文已单独建档的残余风险（R45 临时口径留 #14 替换、R36 另起规格修订 PRD §1.4 Manifest schema、R1/R2 待真实数据校准、R38 真实多进程并发留 #9 补测）。
- **Git 交付**：`NOT_RUN`（待用户明确授权后执行提交、推送、开 PR、合入 `main`、三端同步拉齐、清理工作树与分支及关闭 Issue #7）。
- **产品验收**：`NOT_RUN`（由用户作出）。
