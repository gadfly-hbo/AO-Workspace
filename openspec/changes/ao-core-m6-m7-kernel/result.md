# AO 内核 M6 + M7 结果记录

## 分段 1（Issue #8）：M6 E1 口碑复盘、V2 实证 B 升级与治理提案包

- 执行日期：2026-12-10
- 基线：`3acbe52`；规格 SHA-256 `3a9d87d93a380d53cea549ea8667a734a30a5ad953f0a6b35e1605c670bf899e`
- 分支：`worktree-issue-8-m6-m7-kernel`
- 本轮边界：只实现 `AO-M6-01`～`AO-M6-09` 及 `AO-CORE-07` 的本分段适用检查；M7 留待后续分段。未修改已确认规格、夹具、M1～M5、Runtime、信封、Fail-Closed、溯源、脚本、依赖或文档规范，未创建 `src/m7/`。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m6/types.ts` | `AO-M6-01`～`AO-M6-09`：按动作判别的输入、款级事实、复盘输出、升级记录与治理提案包类型 |
| `packages/ao-core/src/m6/rules.ts` | `AO-M6-01`、`AO-M6-03`、`AO-M6-04`、`AO-M6-06`：深冻结 14 天 / 20 条门槛、0.35 / 0.70 售罄率线与固定模板 |
| `packages/ao-core/src/m6/errors.ts` | `AO-M6-05`、`AO-M6-06`、`AO-M6-09`：五类 `M6KernelError` 错误码 |
| `packages/ao-core/src/m6/validation.ts` | `AO-M6-03`、`AO-M6-09`：deps 前置校验、按动作固定键集、产品 / 词 / 计数 / 数值范围及 M3 象限一致性校验 |
| `packages/ao-core/src/m6/review.ts` | `AO-M6-02`～`AO-M6-04`、`AO-M6-06`：逐字新增词、异常标签、双路文案与校准说明纯函数；高分线只读 `M3_RULES.quadrantCutoffs.m` |
| `packages/ao-core/src/m6/evolution.ts` | `AO-M6-05`、`AO-M6-06`、`AO-M6-08`：每款记录查找、固定键序构造、采纳追加与导出保留字段 |
| `packages/ao-core/src/m6/review-e1.ts` | `AO-M6-01`～`AO-M6-09`：六步门禁、锁止失败信封、只读 inspect、事务内升级 / 导出、单次广播、可重放标识与深冻结输出 |
| `packages/ao-core/src/m6/index.ts` | §6.5 M6 公开面，不导出内部辅助函数 |
| `packages/ao-core/src/index.ts` | 仅在文件末尾追加 M6 值与类型导出，既有导出未删改 |
| `packages/ao-core/src/m6/review-e1.test.ts` | 104 条：门禁正反与边界、词处理、异常、模板、升级幂等、提案包、MOCK-06、落盘重开、重放、深冻结、严格输入与零副作用 |
| `packages/ao-core/src/m6/exports.test.ts` | 11 条：主入口一致性、公开类型、规则逐层冻结、五类模块错误与禁止夹具 / 内部辅助导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-8/red/segment-1-m6.red.log` | 104 / 1010 | 全仓 1114 条中，M6 的 104 条行为用例均因骨架抛出 `M6 尚未实现` 失败；M6 公开骨架等 11 条与既有 999 条通过。退出码 1，无导入、收集、类型或环境错误 |

RED 前骨架与测试严格类型检查见 `.local/issue-8/logs/segment-1-m6-skeleton-typecheck.log`，退出码 0。RED 日志及 `.local/issue-8/red/segment-1-m6.red.exit.log` 取得后未覆盖或改写；当时通过的公开骨架用例不计为行为已验证。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-8/logs/segment-1-m6-first-attempt.log` | PASS；M6 聚焦 2 文件、115 条全部通过，退出码 0 |
| `.local/issue-8/logs/segment-1-test.log` | PASS；全仓 34 文件、1114 条全部通过，退出码 0 |
| `.local/issue-8/logs/segment-1-check.log` | PASS；类型、构建、全仓覆盖率与 smoke 组合门禁通过，退出码 0 |

首次实现后的 M6 聚焦行为测试即 115 条全部通过；没有删除、跳过或削弱任何 RED 验收断言。首次类型检查有一处声明构造类型错误，修正后最终门禁通过，见下方披露。

### 检查命令、退出码与摘要

以下命令均从工作树根目录执行；退出码来自对应 `*.exit.log`，不取管道状态。

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；根工程与 `ao-core` 严格类型检查通过，日志 `segment-1-typecheck.log` |
| `pnpm build` | 0 | PASS；M6 JS、声明与 source map 产物生成，日志 `segment-1-build.log` |
| `pnpm test` | 0 | PASS；34 文件、1114 条通过，日志 `segment-1-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%，日志 `segment-1-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM 加载、26 项公开导出、信封与 Runtime Store 真实读写通过，日志 `segment-1-smoke.log` |
| `pnpm check` | 0 | PASS；组合门禁通过，34 文件 / 1114 条与覆盖率复核一致，日志 `segment-1-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；契约版本 1.0.1、消费版本 1.0.0、18 项可用资产、5 条拒绝路径，日志 `segment-1-dda-contract.log`；契约 SHA-256 与规格钉值一致 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2094 文件，违规 0，自测全部检出并清理，日志 `segment-1-boundary.log` |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出，日志 `segment-1-python-compile.log` |
| 规格 §8 规定的 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为空，日志 `segment-1-no-data-files.log` |
| 专用 Grep 工具扫描 `packages/ao-core/dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | N/A | PASS；0 命中。未通过 shell 调用 grep，不虚构进程退出码；证据 `segment-1-dts-node-types.log` |
| `ls packages/ao-core/dist` | 0 | PASS；有 `m1 / m2 / m3 / m4 / m5 / m6 / runtime`，无 `fixtures`，日志 `segment-1-dist-list.log` |
| M6 导入边界扫描 | N/A | PASS；生产代码无夹具或 M1 / M2 / M4 / M5 导入，M3 仅经 `../m3/index.js`；证据 `segment-1-m6-import-boundary.log` |

补充核对：主入口不导出夹具；测试数据库只写 `os.tmpdir()` 并在每例后清理，`.local/issue-8/` 无数据库或原始数据文件。未新增依赖，未执行任何 Git 写命令。

### 覆盖率

数字直接读取自 `.local/issue-8/logs/segment-1-coverage.log`，并由 `segment-1-check.log` 复跑确认：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.80% | 94.53% | 100% | 98.78% |
| `packages/ao-core/src/m6` | 98.03% | 93.56% | 100% | 98.67% |

### 与规格 / 简报的偏差及测试修正披露

1. 无实质规格或简报偏差。规格 SHA-256 与派发冻结值一致；`spec.md`、夹具及未授权文件均未修改。
2. RED 后仅修正 MOCK-06 测试标题插值：把 Vitest 不支持的 `$0.product_id` 改为显式商品 ID 的 `%s` 参数。三个用例的输入映射、逐字段断言与禁止输出断言均未改变；RED 原始日志保留当时标题，不覆盖。
3. 首次实现类型检查 `segment-1-m6-first-typecheck.log` 退出 1：TypeScript 要求对 `Object.fromEntries` 构造的五项提案溯源先经 `unknown` 再转为 `M6ProposalTraceability`。按编译器提示修正类型断言后最终类型检查为 0；运行行为与验收断言未因此改变。
4. 首次 M6 聚焦行为测试即全部通过，未修正测试输入，未出现以改断言凑绿的情况。

### 未验证项与后续事项

- M7 路径 A / B：**NOT_RUN**，属于后续分段；因此整个 M6+M7 变更的 `AO-CORE-07` 仍为 **NOT_PROVED**，本分段适用检查为 **PASS**。
- 真实上游业务数据端到端、真实外部模型、多进程并发、UI、独立复核与真实产品验收：**NOT_RUN**，不属于本轮执行范围。
- 运营可见派生文案仍按规格 §9 留待收口时交用户过目；本分段未自行改词。
- 下游注意：`ao_e1_benefit_evolution` 每款一条，逻辑主键 `evolution_id`，`data` 键序以规格 §6.4 为准；治理提案包只返回结构并记录批次，不写文件、不触达上游三仓。

### 状态

- 工程检查：**PASS**（本轮 M6 行为测试、全仓回归、严格类型、构建、覆盖率、smoke、组合门禁、AO 三项固定检查、声明 / 导入边界与数据文件扫描）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅使用只读 `git status --short` / `git diff`）。
- 产品验收：**NOT_RUN**。

## 修单 M6-F（Issue #8）：R39–R41 的返回形状、事务内导出与模板占位符

- 执行日期：2026-12-10；只处理 F1～F3，不修改 `spec.md`、其他模块、依赖或配置，不执行 Git 写操作。
- 规格 SHA-256 `92f9fc3a187e0ccd1b93e6adfae59d7efb2fd2af54a45b25ebdd38c8c6c05eac`，与派发冻结值一致；开工前分段 1 候选逐文件哈希全部 OK。
- 改动文件：`packages/ao-core/src/m6/{types,review-e1,review,rules,index}.ts`、两个 M6 测试文件、主入口 `packages/ao-core/src/index.ts` 的 M6 类型导出块，以及本结果记录。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 / 裁定 | 修复 | 真实 RED | GREEN |
|---|---|---|---|
| F1 / R39：导出返回携带无来源的空口碑结论 | 新增并公开 `M6ExportReview`；导出成功数据只含 §9.1 的 15 个键，`action` 收窄为 `export_proposal`，提案包与 `evolution_id` 非空；`inspect` / `adopt_v2_b` 仍返回 `M6Review`，公开函数按动作重载并保留联合输入签名。增加精确键序、五字段缺席、`@ts-expect-error`、导出深冻结与双 Store 重放覆盖 | `导出全部已采纳词与高分低销校准说明…` 的键序断言失败：实际多出五个口碑字段 | 类型检查退出 0；M6 聚焦 2 文件 / 117 条通过；全仓 34 文件 / 1116 条通过。`buildEmptyM6Conclusion` 仍只用于 R10 导出新建记录所要求的空口碑落盘字段，不用于构造导出返回，非死代码 |
| F2 / R40：事务外预读与事务内再读可能不一致 | `exportProposal` 只在一次 `deps.store.transaction` 内依次读记录、判空包、取批次号、组包并更新 / 新建；返回与提案包的已采纳词均来自该次事务内读取。空包仍不取批次号、零写入零广播 | 包装 Store 令事务外 `list` 抛错后，`not.toThrow()` 断言失败，明确命中旧的事务外读取 | 同一包装下导出成功，返回与提案包已采纳词一致；既有空包、零副作用、落盘保留与单次广播用例全部通过 |
| F3 / R41：模板写死 35 / 70 | 两段源模板改用 `{low_sale_cutoff}` / `{hit_cutoff}`，由 `anomalySellThroughCutoffs × 100` 后 `Math.round` 填入 | **无 RED**。按派发要求不伪造；未在 RED 轮改动 R41 生产代码或规则源模板期望 | 既有高分低销 35%、低分爆卖 70% 渲染后逐字断言不变并通过；规则源模板断言锁定占位符，类型 / 构建 / 全仓回归通过 |

RED 前 `pnpm typecheck` 退出 0，日志 `.local/issue-8/logs/fix-m6-f-test-typecheck.log`。原始 RED 为 **2 失败 / 103 通过（105 条）**，两条均为 `AssertionError`，无类型、导入、收集或环境错误；证据 `.local/issue-8/red/fix-m6-f.red.log`。首次保存退出码时误用 zsh 只读变量 `status`，原 RED 日志未覆盖；随后以同一测试命令独立重跑，输出保存为 `.local/issue-8/logs/fix-m6-f-red-exit-check.log`，真实退出码 1 写入 `.local/issue-8/red/fix-m6-f.red.exit.log`。

### 检查命令、退出码与摘要

以下命令均从工作树根执行，日志与退出码分别位于 `.local/issue-8/logs/fix-m6-f-<名称>.log` 和对应 `.exit.log`；后台任务总退出码 0。

| 命令 / 检查 | 退出码 | 状态与输出摘要 |
|---|---:|---|
| `pnpm install --frozen-lockfile --offline` | 0 | PASS；lockfile 最新，离线安装完成，未改依赖 |
| `pnpm typecheck` | 0 | PASS；根工程与 `ao-core` 严格类型检查通过，含导出重载和 `@ts-expect-error` |
| `pnpm build` | 0 | PASS；TypeScript 构建通过 |
| `pnpm test` | 0 | PASS；34 文件 / 1116 条全部通过 |
| `pnpm test:coverage` | 0 | PASS；34 文件 / 1116 条通过，四项覆盖率见下表 |
| `pnpm smoke` | 0 | PASS；dist ESM、26 项公开导出、信封与 Runtime Store 读写通过 |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，34 文件 / 1116 条 |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；契约 1.0.1、消费 1.0.0、18 项资产、5 条拒绝路径 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2103 文件、违规 0，自测全部检出并清理 |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；日志为空 |
| 规格 §8 的 `find` 数据文件扫描 | 0 | PASS；日志 0 字节，无数据文件输出 |
| `git status --short` | 0 | 仅既有 M6 工作树路径：主入口、`packages/ao-core/src/m6/`、`openspec/changes/ao-core-m6-m7-kernel/`；无越权路径 |

### 覆盖率

数字直接读取自 `.local/issue-8/logs/fix-m6-f-coverage.log`，并由 `fix-m6-f-check.log` 复跑确认。

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.80% | 94.53% | 100% | 98.78% |
| `packages/ao-core/src/m6` | 98.03% | 93.56% | 100% | 98.67% |

### 偏差与未验证项

1. **规格无偏差；简报有一处必要的字面偏差**。简报要求除导出返回形状外既有断言一字不动，但既有 `exports.test.ts` 同时逐字锁定 `M6_RULES` 源模板中的 35 / 70，与 R41「模板字符串里不再写死数字」不能同时成立。为执行已确认规格，仅把该规则源模板期望同步为 `{low_sale_cutoff}` / `{hit_cutoff}`；§6.3 渲染后含 35 / 70 的逐字断言及所有其他行为断言未改，未删除、跳过或削弱断言。
2. R41 按要求无 RED；R39 的 RED 来自运行时返回形状断言，静态 `@ts-expect-error` 由最终严格类型检查验证，不伪记为运行时 RED。
3. M7、真实多进程并发、真实上游业务数据端到端、UI、独立复核与真实产品验收均为 **NOT_RUN**；整个 M6+M7 变更的 `AO-CORE-07` 仍为 **NOT_PROVED**，本轮 M6-F 适用工程检查为 **PASS**。
4. 未新增依赖、未修改配置、未执行任何 Git 写命令。R39 的下游限制不变：需要新增好评词或排雷文案时调用 `inspect`，不得从导出返回读取。

### 状态

- 工程检查：**PASS**（真实 RED、M6 聚焦 GREEN、规格 §8 全部命令及固定检查通过）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**。
- 产品验收：**NOT_RUN**。

## 分段 2（Issue #8）：M7 路径 A 外部只读新品预测分货

- 执行日期：2026-12-10
- 基线：`3acbe52`；规格 SHA-256 `74430a6d9d8e4a488e510064d5d96170c4232127534d6808203807a66db493f9`，与本轮派发冻结值一致。
- 分支：`worktree-issue-8-m6-m7-kernel`
- 本轮边界：只实现 `AO-M7-01`～`AO-M7-08`、`AO-M7-14`、`AO-M7-15` 的路径 A 部分及 `AO-CORE-07` 的本分段适用检查。路径 B、UV 门禁、调拨建议、采纳 / 驳回、双轨偏差与其余 7 个模块错误码留待分段 3。本分段是重新派发：首次派发因原 R37 的 Mock Provider 落位与仓库主导出禁止 Mock 符号的门禁冲突，在取得 RED 前停止；规格已以 §9.2 R42 更正，本轮从零实现，未寻找或恢复旧骨架。
- 本轮不新建生产 Mock Provider，不导出 `createMockPortraitProvider` / `M7_MOCK_MODEL_VERSION`；脚本化 Provider 仅存在于测试文件。未修改 `spec.md`、M1～M6、夹具、Runtime、信封、Fail-Closed、溯源、脚本、依赖、配置或文档规范，未执行任何 Git 写命令。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m7/types.ts` | `AO-M7-01`～`AO-M7-08`：预测输入、候选实体、适配器请求 / 响应、输出计划与 A / B 共用完整键集的 `M7LedgerData` 类型；本分段只实现 A 记录取值 |
| `packages/ao-core/src/m7/errors.ts` | `AO-M7-02`～`AO-M7-05`、`AO-M7-15`：路径 A 使用的六个 `M7KernelError` 错误码及外部不可用时的可选 `cause` |
| `packages/ao-core/src/m7/rules.ts` | `AO-M7-01`、`AO-M7-03`、`AO-M7-05`、`AO-M7-06`：深冻结的 `pre_launch_only`、七维顺序、等权权重、S/A 分档线、万分位比例尺与 10000 ms 默认超时 |
| `packages/ao-core/src/m7/validation.ts` | `AO-M7-02`、`AO-M7-15`：deps、固定输入键集、商品上架前特征、候选实体与七维范围的严格校验；商品对象允许完整商品卡的额外键 |
| `packages/ao-core/src/m7/provider.ts` | `AO-M7-01`、`AO-M7-03`、`AO-M7-04`：白名单请求构造、异步调用与超时兜底、迟到拒绝吸收、六项响应校验及模型版本一致性校验 |
| `packages/ao-core/src/m7/portrait.ts` | `AO-M7-05`：公开纯函数 `computePortraitMatchScore`，七维归一、等权余弦与零向量来源错误 |
| `packages/ao-core/src/m7/predict-alloc.ts` | `AO-M7-02`～`AO-M7-08`、`AO-M7-14`：按顺序执行门禁、计算 / 排序 / 最大余额比例、成功信封、单事务落盘、提交后逐条广播、拒判输出与深冻结 |
| `packages/ao-core/src/m7/index.ts` | §6.10 与 §9.2 的本分段公开面；不含路径 B、生产 Mock 或内部校验辅助函数 |
| `packages/ao-core/src/index.ts` | 仅在文件末尾追加 M7 值与类型导出，既有导出未删改 |
| `packages/ao-core/src/m7/portrait.test.ts` | 10 条：§6.6 A～D 手算、评分维归一、零向量及数值来源错误 |
| `packages/ao-core/src/m7/predict-alloc.test.ts` | 105 条：请求防泄漏、脚本化 Provider、同步 / 异步 / 超时失败、响应反例、分档与比例、排序、事务 / 广播 / 回滚、MOCK-07 ①、重开 / 重放 / 冻结及严格输入 |
| `packages/ao-core/src/m7/exports.test.ts` | 15 条：主入口一致性、适配器与公开类型、规则逐层冻结、六类模块错误、R42 禁止 Mock 导出及路径 B 尚未导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-8/red/segment-2-m7a.red.log` | 66 / 1180 | 全仓 37 文件、1246 条中，66 条 M7 行为用例因骨架抛出 `M7 路径 A 尚未实现` 或错误码与验收不符而失败；1180 条通过。退出码 1，无导入、收集、类型或环境错误 |

RED 前测试与最小骨架的严格类型检查见 `.local/issue-8/logs/segment-2-m7a-skeleton-typecheck.log`，退出码 0。原始 RED 退出码见 `.local/issue-8/red/segment-2-m7a.red.exit.log`；RED 日志取得后未覆盖或改写。部分反向用例在骨架阶段已因 `M7_INPUT_INVALID` 通过，不计为对应完整行为已验证，最终以聚焦与全仓 GREEN 为准。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-8/logs/segment-2-m7a-focused-green.log` | PASS；M7 聚焦 3 文件、130 条全部通过，退出码 0 |
| `.local/issue-8/logs/segment-2-test.log` | PASS；全仓 37 文件、1246 条全部通过，退出码 0 |
| `.local/issue-8/logs/segment-2-coverage.log` | PASS；全仓覆盖率四项均超过 90%，退出码 0 |
| `.local/issue-8/logs/segment-2-check.log` | PASS；类型、构建、全仓覆盖率与 smoke 组合门禁通过，退出码 0 |

首次实现日志 `segment-2-m7a-first-attempt.log` 因一处 TypeScript 实例化表达式解析错误未收集测试；修正后 `segment-2-m7a-second-attempt.log` 为 129 通过、1 失败，唯一失败来自测试替身把显式 `undefined` 当作默认 Store 而非“无 Store”。修正该测试辅助参数表示后取得上述 130 条 GREEN；未删除、跳过或削弱任何验收断言，详见偏差披露。

### 检查命令、退出码与摘要

以下命令均从工作树根目录执行；退出码来自对应 `*.exit.log`，不取管道状态。

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm install --frozen-lockfile --offline` | 0 | PASS；lockfile 最新，离线安装完成，未改依赖，日志 `segment-2-install.log` |
| `pnpm typecheck` | 0 | PASS；根工程与 `ao-core` 严格类型检查通过，日志 `segment-2-typecheck.log` |
| `pnpm build` | 0 | PASS；M7 JS、声明与 source map 产物生成，日志 `segment-2-build.log` |
| `pnpm test` | 0 | PASS；37 文件、1246 条通过，日志 `segment-2-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%，日志 `segment-2-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM 加载、公开导出、信封与 Runtime Store 真实读写通过，日志 `segment-2-smoke.log` |
| `pnpm check` | 0 | PASS；组合门禁通过，37 文件 / 1246 条与覆盖率复核一致，日志 `segment-2-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；契约版本 1.0.1、消费版本 1.0.0、18 项可用资产、5 条拒绝路径，日志 `segment-2-dda-contract.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2168 文件，违规 0，自测全部检出并清理，日志 `segment-2-boundary.log` |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出，日志 `segment-2-python-compile.log` |
| 规格 §8 规定的 `find` 数据文件扫描（排除 `node_modules`、`.git`、`.local`） | 0 | PASS；扫描输出为空，日志 `segment-2-no-data-files.log` |
| `.local/issue-8` 数据文件补充扫描 | 0 | PASS；扫描输出为空，日志 `segment-2-local-no-data-files.log` |
| 专用 Grep 扫描 `packages/ao-core/dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` | N/A | PASS；0 命中。未通过 shell 调用 grep，不虚构进程退出码；证据 `segment-2-dts-node-types.log` |
| `ls packages/ao-core/dist` | 0 | PASS；有 `m1 / m2 / m3 / m4 / m5 / m6 / m7 / runtime`，无 `fixtures`，日志 `segment-2-dist-list.log` |
| M7 导入边界扫描 | N/A | PASS；生产代码无夹具或 M1～M6 导入，夹具只在 `predict-alloc.test.ts`；证据 `segment-2-m7-import-boundary.log` |
| R42 Mock 落位扫描 | N/A | PASS；生产代码无 Mock Provider 模块 / 符号，只有测试内脚本化 Provider 与禁止导出断言；证据 `segment-2-mock-placement.log` |
| `git status --short` | 0 | 仅主入口、既有 M6 / 变更目录与本分段 `src/m7/`；日志 `segment-2-status.log` |

补充核对：主入口不导出夹具或名称匹配 `/fixture|golden|mock|synthetic/i` 的符号；测试数据库只写 `os.tmpdir()` 并在每例后清理，`.local/issue-8/` 无数据库或原始数据文件。未新增依赖，未启动常驻进程，未执行任何 Git 写命令。

### 覆盖率

数字直接读取自 `.local/issue-8/logs/segment-2-coverage.log`，并由 `segment-2-check.log` 复跑确认：

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.69% | 94.22% | 100% | 98.60% |
| `packages/ao-core/src/m7` | 96.98% | 91.58% | 100% | 97.28% |

### 与规格 / 简报的偏差及测试修正披露

1. 无实质规格偏差。按 §9.2 R42，AO-M7-01 的确定性合成 Provider 由测试文件实现；未交付生产 Mock 模块或导出 Mock 符号。`M7_RULES` 只含本分段使用的条目，路径 B 的 UV、调拨、偏差与其余错误码未提前实现。
2. 开工旧清单 `.local/issue-8/review/candidate-manifest.seg1f.sha256` 的 13 项中 12 项 OK，唯 `spec.md` FAILED：清单钉住的是 R42 更正前哈希 `059ba509…`，当前规格为派发确认的 `74430a6d…`。该差异在开工即存在，证据为 `segment-2-frozen-manifest-start.log`；未修改旧清单或规格。全部 M6 文件开工与收工哈希均未变。主入口和本结果记录是授权追加项，最终旧清单中会与 `spec.md` 一并显示预期哈希差异，详见 `segment-2-frozen-manifest-final.log`。
3. RED 前只修正测试类型问题：把误读成功数据 `result.ok` 改为信封断言并增加 `request_id` 断言；可选 `external_model_version` 改为条件展开以满足 `exactOptionalPropertyTypes`。随后补齐一个未使用变量造成的类型错误。请求、响应与验收行为预期未削弱。
4. 首次实现的类型 / 解析修正为 `Array<number>.from` → `Array.from`、索引读取的非空断言，以及客观属性值校验后的字符串类型收窄；这些修正不改变验收口径。相关日志为 `segment-2-m7a-first-attempt.log` 与 `segment-2-m7a-first-typecheck.log`。
5. 第二轮聚焦测试唯一失败是测试辅助 `makeDeps` 的默认参数语义：显式传 `undefined` 会重新得到默认 Store，导致“无 Store”用例实际有 Store。改为以 `null` 明确表示无 Store 后，原 `M7_STORE_REQUIRED` 与 `persist_ledger=false 不需要 Store` 断言均按原文通过；未改错误码、输入或禁止副作用断言。
6. 除上述基线与测试辅助修正外，无简报偏差；没有以改断言凑绿，没有修改已确认规格措辞。

### 未验证项与后续事项

- M7 路径 B、UV 门禁、调拨建议、采纳 / 驳回、双轨偏差与报告：**NOT_RUN**，属于分段 3；因此整个 M6+M7 变更的 `AO-CORE-07` 仍为 **NOT_PROVED**，本分段适用检查为 **PASS**。
- 真实外部模型、真实上游业务数据端到端、真实多进程并发、UI、独立复核与真实产品验收：**NOT_RUN**，不属于本轮执行范围。
- 下游注意：生产调用方必须注入实现 `M7ExternalPortraitProvider` 的真实或测试适配器；本包不再提供生产 Mock。`ao_transfer_allocation_ledger` 的 A / B 共用 `data` 键序以规格 §6.7 为准，路径 A 写入 `A_pre_launch`、预测画像快照与响应模型版本；#12 / #13 不得从主入口读取测试替身或夹具。
- MOCK-07 ① 三店在冻结公式下区分度低的问题仍按规格 §9 留待 #14 / #16 校准，本分段未钉分数分布或自行改权重。

### 状态

- 工程检查：**PASS**（真实 RED、M7 聚焦 GREEN、全仓回归、严格类型、构建、覆盖率、smoke、组合门禁、AO 三项固定检查、声明 / 导入边界与数据文件扫描）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作，仅使用只读 `git status --short` / `git diff` / `git log`）。
- 产品验收：**NOT_RUN**。

## 修单 M7A-F（Issue #8）：R43 的调用前拒绝与路径 A 代码清理

- 执行日期：2026-12-10
- 基线：`3acbe52`；规格 SHA-256 `589c47d5ae94838c82bcb65b8714ad28716aed115c9366a980cf016dbc4faa31`（含 §9.3 R43）
- 分支：`worktree-issue-8-m6-m7-kernel`
- **执行方式披露**：本修单原派发给「SDD·TDD 实现者」子 agent，该子 agent 在测试先行阶段（约 80 秒、19 次工具调用）因模型用量配额上限（HTTP 429）中断。中断后经逐文件哈希盘点，只改动了 `packages/ao-core/src/m7/predict-alloc.test.ts`（零向量用例改为「调用模型前」的方向，尚未断言调用次数、未取 RED），生产代码、规格与本记录均未动。其后由**本会话（工程 Agent 会话）直接接手**完成：补全测试、取 RED、实现、转 GREEN。本修单未经实现者子 agent 复核，交独立复核时请与其他部分同等对待。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| # | 位置 | 发现 | 修复 | RED | GREEN |
|---|---|---|---|---|---|
| F1 | `packages/ao-core/src/m7/validation.ts`（`normalizeEntity`）、`portrait.ts`、`predict-alloc.ts` | 候选实体零向量要到算分阶段才抛 `M7_INPUT_INVALID`，此时外部模型已被调用（R43 ①） | 入参校验阶段拒绝零向量候选；`computePortraitMatchScore` 自身守卫保留 | 2 条：零向量单独 / 与合法候选并存，均因 `provider.callCount` 为 1 失败 | 通过 |
| F2 | `packages/ao-core/src/m7/validation.ts`（`validateM7Deps`） | `ao_rule_version` 空白、`external_model_version` 非字符串要到调用之后才暴露（R43 ②） | deps 校验阶段检查这两个字段提供时为非空白字符串 | 4 条：规则版本空白 / 非字符串（原实现调用后才报错，`callCount` 为 1）；模型版本非字符串 / 空白（原实现报 `M7_EXTERNAL_RESPONSE_INVALID`） | 通过 |
| F3 | `packages/ao-core/src/m7/predict-alloc.ts`（`persistRecommendations`）、`provider.ts`（`normalizePrediction`） | 不可达的防御性抛错与两分支相同的冗余三元表达式 | 改为只用 `ok` 预测构造映射；化简表达式 | 无 RED（行为不变，靠既有全量用例） | 通过 |

补强用例（实现已正确，**无 RED**）：R43 ② 的正向两条（自带规则版本且模型版本一致时照常通过并写入溯源；模型版本为 `null` 视为未提供）。

### 真实 RED 与 GREEN

| 日志（相对 `<仓库根>`） | 结果 |
|---|---|
| `.local/issue-8/logs/fix-m7a-f-pre-typecheck.log` | 退出 0；RED 前测试与旧实现通过严格类型检查 |
| `.local/issue-8/red/fix-m7a-f.red.log`（退出码见同目录 `fix-m7a-f.red.exit.log`） | **退出 1；6 失败 / 1247 通过（全仓 1253）**，全部是断言失败 |
| `.local/issue-8/logs/fix-m7a-f-typecheck.log` | 退出 0 |
| `.local/issue-8/logs/fix-m7a-f-focused-green.log` | 退出 0；**37 文件 / 1253 条全部通过**（传入的路径过滤参数未被 Vitest 采用，实际跑的是全仓） |

本修单后未单独执行组合门禁与 AO 三项固定检查，它们在分段 3 完成后的最终状态上一并实跑，见下一节。

### 偏差与未验证项

- `predict-alloc.test.ts` 中由中断的子 agent 留下的零向量用例被本会话改写（补上「未调用模型」断言并新增并存用例）：方向只加强不放松。
- 冻结清单 `candidate-manifest.seg2.sha256` 中 `packages/ao-core/src/index.ts` 与 `src/m7/**` 因本修单与分段 3 变化，属预期；M6 文件与规格文件未变。

### 状态

- 工程检查：**PASS**（最终状态实跑，见分段 3）。
- 独立复核：**NOT_RUN**。Git 交付：**NOT_RUN**。产品验收：**NOT_RUN**。

## 分段 3（Issue #8）：M7 路径 B 在售货渠审计、跨店调拨与双轨偏差验真

- 执行日期：2026-12-10
- 基线：`3acbe52`；规格 SHA-256 `589c47d5ae94838c82bcb65b8714ad28716aed115c9366a980cf016dbc4faa31`
- 分支：`worktree-issue-8-m6-m7-kernel`
- 本轮边界：实现 `AO-M7-09`～`AO-M7-15` 与 `AO-CORE-07`。未修改 `spec.md`、M1～M6、夹具、Runtime、信封、Fail-Closed、溯源、脚本、依赖、配置或文档规范，未执行任何 Git 写命令。
- **执行方式披露**：本分段由**本会话（工程 Agent 会话）直接实现**（子 agent 配额中断后接手，见上一节）。TDD 流程照走：先写测试并对最小骨架取 RED，再实现转 GREEN。实现者与记录者是同一方，这正是需要独立复核的原因。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m7/types.ts` | `AO-M7-09`～`AO-M7-14`：路径 B 三种动作的入参、deps、调拨建议、偏差结论、三种输出与偏差报告记录类型 |
| `packages/ao-core/src/m7/errors.ts` | `AO-M7-09`～`AO-M7-13`：补齐路径 B 的 7 个 `M7KernelError` 错误码 |
| `packages/ao-core/src/m7/rules.ts` | `AO-M7-09`、`AO-M7-10`、`AO-M7-13`：UV 门槛 2000、调拨阈值 45 / 70 / 20 与库存比例 0.5、偏差 TopK 与取整尺、比较容差、UV 门禁消息模板；全部深冻结 |
| `packages/ao-core/src/m7/validation.ts` | `AO-M7-09`、`AO-M7-15`：deps、按动作的入参键集、UV 达标后的必填校验、门店与观察画像校验；另提供画像向量校验、码点比较与台账 / 报告标识解析（路径 A 复用） |
| `packages/ao-core/src/m7/deviation.ts` | `AO-M7-13`：公开纯函数 `computeDeviationMetrics`（逐维误差、`mae_dim`、`topk_overlap`） |
| `packages/ao-core/src/m7/audit-transfer.ts` | `AO-M7-09`～`AO-M7-14`：UV 门禁失败信封、调拨建议、事务内写台账与报告、历史预测选取、偏差报告导出、事务内采纳 / 驳回、按动作的重载 |
| `packages/ao-core/src/m7/index.ts`、`packages/ao-core/src/index.ts` | 追加路径 B 的值与类型导出 |
| `packages/ao-core/src/m7/deviation.test.ts` | 15 条：MOCK-07 ③ 手算、未取整求和、TopK 各情形、入参校验与不可变 |
| `packages/ao-core/src/m7/audit-transfer.test.ts` | 84 条：UV 门禁与边界、调拨建议与边界、MOCK-07 ②③、采纳 / 驳回、双轨偏差与报告、重放与冻结、输入与 deps 校验 |
| `packages/ao-core/src/m7/exports.test.ts` | 25 条：主入口一致性、规则逐项与逐层冻结、13 个错误码、禁止导出 mock 类符号与内部函数 |
| `packages/ao-core/src/m7/predict-alloc.test.ts` | 路径 A 回归，含修单 M7A-F 新增与补强用例 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-8/red/segment-3-m7b.red.log`（退出码见 `segment-3-m7b.red.exit.log`） | 94 / 1265 | 全仓 39 文件、1359 条中，`audit-transfer.test.ts` 80 条与 `deviation.test.ts` 14 条因骨架抛出 `M7 路径 B 尚未实现`（普通 `Error`）或错误码不符而失败；退出码 1，无导入、收集、类型或环境错误 |

RED 前，测试与最小骨架通过严格类型检查（`.local/issue-8/logs/segment-3-test-typecheck.log`，退出 0）。骨架阶段，`exports.test.ts` 中规则与错误码的结构性断言已通过（规则与错误码在骨架阶段即按规格声明），不计为行为已验证。RED 日志取得后未覆盖或改写。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-8/logs/segment-3-m7b-first-attempt.log` | 236 通过 / 7 失败；7 条全部是测试构造错误，见下方披露 |
| `.local/issue-8/logs/segment-3-m7b-second-attempt.log` | 238 通过 / 5 失败；同一测试辅助函数的笔误，见下方披露 |
| `.local/issue-8/logs/segment-3-m7b-focused-green.log` | PASS；M7 聚焦 5 文件、248 条全部通过（含其后补强的 5 条），退出码 0。首次全绿时为 243 条，重跑时同名日志被覆盖 |
| `.local/issue-8/logs/segment-3-check.log` | PASS；补强前 39 文件 / 1359 条 |
| `.local/issue-8/logs/segment-3-final-check.log` | PASS；**39 文件 / 1364 条**，组合门禁退出码 0 |

### 检查命令、退出码与摘要（最终状态）

| 命令 / 检查 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；日志 `segment-3-final-check.log` |
| `pnpm build` | 0 | PASS；`dist/` 含 `m1`～`m7`、`runtime` 与根模块，无 `fixtures` 目录 |
| `pnpm test` | 0 | PASS；39 文件、1364 条通过 |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90% |
| `pnpm smoke` | 0 | PASS；dist ESM 加载、26 项既有公开导出、信封与 Runtime Store 真实读写通过 |
| `pnpm check` | 0 | PASS；日志 `segment-3-final-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；`contract_version: 1.0.1`，日志 `segment-3-final-dda-contract.log`；契约 SHA-256 与规格钉值一致，经用户授权只读取回 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2203 文件，违规 0，日志 `segment-3-final-boundary.log` |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出 |
| 规格 §8 的 `find` 数据文件扫描 | 0 | PASS；输出为空，日志 `segment-3-no-data-files.log`（其后只新增测试文件，`git status` 无数据文件） |
| `dist/**/*.d.ts` 的 `node:` / `NodeJS.` / `Buffer` 扫描 | 0 命中 | PASS（shell `grep -rl`，无退出码含义） |
| 冻结清单 `candidate-manifest.seg2.sha256` 核对 | — | M6 的 10 个文件与 `spec.md` 未变；`src/index.ts` 与 `src/m7/**` 为本修单与分段的预期变化 |

### 覆盖率（数字读自 `segment-3-final-check.log`）

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.92% | 94.21% | 100% | 98.93% |
| `packages/ao-core/src/m6` | 98.03% | 93.56% | 100% | 98.67% |
| `packages/ao-core/src/m7` | 98.40% | 92.65% | 100% | 99.54% |

### 与规格 / 简报的偏差及测试修正披露

1. **无实质规格偏差**。键序、门禁顺序、公式与落盘记录均照规格 §6.7～§6.9。
2. **首次实现的 7 条失败全部是测试构造错误**，未改弱任何断言：① 5 条因同一用例内多次调用各建了一套标识生成器（序号都从 0001 起）导致主键重复——改为复用同一 `deps`；② 1 条把驳回和采纳先后用在同一条终态记录上——改为各用一条 `pending` 记录；③ 1 条对黄金样例建议做了整体相等比较，而夹具按 #5 R13 刻意不钉调拨件数（只有 9 个键）——改为逐键比对，并另行断言完整键序与件数 48。
3. **第二次的 5 条失败**是同一个测试辅助函数的笔误（序号生成器未自增），修正后全绿。
4. **RED 之前的测试修订**：偏差测试里一处用了 Vitest 不支持的断言写法（把函数传给 `toThrowError`），改为显式捕获再断言；「`mae_dim` 用未取整差值求和」的样例初版无法区分对错（两种算法结果相同），重算为能区分的数值（三个 0.000099 加一个 0.000052：未取整得 0，取整后逐维相加会得 0.0001）；另有一处合并了两个断言方向的用例拆成两条。类型层修正：导出清单遗漏 `M7ExportDeviationInput`、按动作映射输出类型、一处非空断言、一个未用导入。
5. **实现阶段的类型检查**前两次失败：约 5 处、4 处错误（把 `adopt` / `reject` 合并成一个联合成员后无法在否定分支收窄——拆成两个成员；未用的导入与类型别名），第三次为 0。三次输出写入了同名日志 `segment-3-typecheck.log`，前两次的输出被末次覆盖，未保留。
6. **补强用例 5 条无 RED**（实现已正确）：路径 A 的 `deps.now` 返回无效 `Date` 时在响应校验后才报错、`store` 缺写入或事务能力时报 `M7_STORE_REQUIRED`；路径 B 的 `deps` 为 null / 数组 / `store` 缺读写能力、`deps.now` 无效、调入店 `shop_id` 互为前缀时的码点序。
7. `delta >= 20` 的判断在冻结阈值（45 / 70）下恒成立，按规格 §9 记为等价变异，未为它造用例。

### 未验证项与后续事项

- 独立复核：**NOT_RUN**——子 agent 模型配额用尽，待配额恢复后派发「SDD·TDD 独立复核者」（首轮全量档，含变异测试）。**在这之前工程检查的 `PASS` 只是执行方自测，不构成复核通过。**
- 真实外部模型、真实上游业务数据端到端、真实多进程并发（R38）、UI：**NOT_RUN**。
- 下游注意：路径 B 的门店匹配分是入参（R28）；`audit` 每次各开新的 `pending` 台账记录与偏差报告（R32、R34），展示层去重交 #12 / #13；偏差报告记录用 `top_gene_overlap_rate`、工具输出用 `topk_overlap`（规格 §9）；`audit` 在没有历史预测时 `deviation_eval` 为 `null`，不返回空报告（与 M6 R39 同一原则：没有的结论不用空对象冒充）。

### 状态

- 工程检查：**PASS**（`AO-CORE-07` 的全部命令与 AO 三项固定检查均已实跑；执行方自测）。
- 独立复核：**NOT_RUN**（待子 agent 配额恢复）。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 产品验收：**NOT_RUN**。

## 修单 R1（Issue #8）：第 1 轮复核发现、R44 与用例补强

### 执行日期、基线与本轮边界

- 执行日期：2026-12-10；基线 `3acbe52`，第 1 轮复核前候选为 39 files / 1364 tests。
- 规格：`openspec/changes/ao-core-m6-m7-kernel/spec.md`（510 行），SHA-256 `d60a0f15b181de50749d2eb790d92bb8e794f99e8ebaff8321a7d2c911d4aa90`；本轮验收原文为 §9.4 的 R44、S-6 对齐与同源，以及它们涉及的 §6.1、§6.4、§6.9 和 §2 的 `AO-M6-02` / `AO-M6-05`。
- 本轮只处理 `review.md` 第 1 轮列明的 F-3、F-4～F-11 与 S-2、S-3、S-5、S-6、S-8、S-9、S-10，发现清单不在此重复抄录。未处理明确列为不处理的 S-1、S-4、S-7，也未扩展到 M1～M5、夹具、Runtime、信封、Fail-Closed、溯源、脚本、配置或主入口导出。
- 第 1 轮 `candidate-manifest.r1.sha256` 的 27 个候选文件哈希一致；唯一不同是 `spec.md` 已从该清单的 501 行版本更新为简报指定的 510 行 §9.4 版本，当前 SHA-256 与简报完全一致。
- 全程未执行 Git 写命令，未修改 `spec.md` / `review.md` / `packages/ao-core/src/index.ts`，未改动 `.local/issue-8/review/**`。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 | 本轮修复或用例补强 | RED | GREEN / 区分度证据 |
|---|---|---|---|
| F-3 / R44 | 归一化入参与 `M6Conclusion` 内部改用 `Map`；采纳与落盘取数改从 `Map.get`；对外 `term_review_ref_counts` 以 `Object.fromEntries` 构造自有属性，键序仍为先正向后负向 | 有：4 条失败，见下方真实 RED | 同一批 195 条全通过；`__proto__` 经 inspect、采纳、落盘、关闭重开均为 5；`constructor` / `toString` / `hasOwnProperty` 缺省均为 `null`；词表外 `__proto__` 仍拒绝 |
| S-6 | `export_deviation` 先完成 `observed_portrait` 形状归一，再判 `lifecycle_stage` | 有：1 条失败，实际为 `M7_PRODUCT_PRE_LAUNCH` | 同一批 195 条全通过；双重不合法时为 `M7_INPUT_INVALID`，零副作用 |
| F-4 / F-5 / F-7 | 移植 K01～K06，钉住历史预测选取、调入店选取与 `match_delta` 四舍五入 | 无（实现原已正确） | 变异体 1～6 全部被这些用例杀死 |
| F-6 | 改写两条因集合外计数键而碰巧通过的既有用例，断言“重复”；另移植 K10、K11 | 无（实现原已正确） | 变异体 7、8 各由改写后的既有用例与 K10 / K11 共同杀死 |
| F-8 / F-9 | 移植 K12～K14、K34，钉住导出返回、计数 0 与计数表整体省略 | 无（实现原已正确） | 最终回归全绿；R44 改造后这些口径仍成立 |
| F-10 / F-11 | 移植并拆分 K15～K33 的规格边界与形状用例；改写 `product_id` 两侧同时空白的既有用例；补混合占比维与评分维手算例 | 无（实现原已正确） | 变异体 9 由改写后的 `product_id` 用例杀死；其余由最终全量回归与第 2 轮全量档复核承接 |
| S-2 / S-3 / S-9 / S-10 | 补 UV 失败信封深冻结、采纳与提案条目键序、正常结算后无悬挂定时器、多商品分别计算比例 | 无（实现原已正确） | 最终回归全绿；S-9 使用 `vi.useFakeTimers()` 并在 `finally` 恢复真实定时器 |
| S-5 / S-8 同源 | `top_l_genes` 最少个数改取 `M7_RULES.deviation.topK`；`match_delta` 与偏差指标共用 `roundToScale`，不从主入口导出 | 无（行为不变） | 最终回归全绿；取整变异在共享助手的新位置被套用并由 K06 杀死 |

F-4～F-11、S-2、S-3、S-9、S-10 均属“实现正确但原用例未钉住规格”，因此不伪造 RED；其中 9 个复核者点名的存活变异以隔离副本重放证明区分度，完整行为仍待第 2 轮全量档独立复核。

### 真实 RED 证据

- 命令：`pnpm exec vitest run packages/ao-core/src/m6/review-e1.test.ts packages/ao-core/src/m7/audit-transfer.test.ts`。
- 退出码：1；日志 `.local/issue-8/red/fix-r1.red.log`，退出码 `.local/issue-8/red/fix-r1.red.exit.log`。取得后未覆盖。
- 数量：**5 failed / 190 passed（195）**，2 个测试文件均因行为断言失败而 RED，不是导入或环境错误。
- R44 四条：`__proto__` 输出没有自有键；`constructor`、`toString`、`hasOwnProperty` 未提供计数时分别读到原型函数而非 `null`。词表外 `__proto__` 的反向用例通过，证明未把 R2 校验放宽当成修复。
- S-6 一条：期望 `M7_INPUT_INVALID`，实际 `M7_PRODUCT_PRE_LAUNCH`。
- 最小修复后同一命令退出码 0，**195 passed**；日志 `.local/issue-8/logs/fix-r1-focused-green.log`。

### 变异体重放

隔离副本位于 `.local/issue-8/fix-r1/scratch/`，以 `rsync` 排除 `.local` / `.git` / `node_modules` / `dist` 后创建，并在副本内 `pnpm install --frozen-lockfile --offline`（退出码 0）。每次只套用一项、跑对应测试、立即还原；候选源文件未被变异。总日志 `.local/issue-8/fix-r1/mutation-replay.log`，逐项原始输出在 `.local/issue-8/fix-r1/mut-results/`。

| # | 变异（原编号） | 失败条数与杀死用例 | 结果 |
|---|---|---|---|
| 1 | 历史时间差 `-` → `+`（M0096） | 2：K01、K03 | KILLED |
| 2 | 历史并列比较 `||` → `&&`（M0107） | 1：K02 | KILLED |
| 3 | 历史选取恒取最后插入者（M0119） | 2：K01、K03 | KILLED |
| 4 | 调入店高分比较 `>` → `>=`（M0036） | 1：K04 | KILLED |
| 5 | 调入店并列分支 `&&` → `||`（M0038） | 2：K04、K05 | KILLED |
| 6 | `match_delta` 的 `Math.round` → `Math.trunc`（M0012） | 1：K06；S-8 后套用在 `m7/deviation.ts` 共享助手 | KILLED |
| 7 | 正向词去重参数 `true` → `false`（M1391） | 2：改写后的既有用例、K10 | KILLED |
| 8 | 删除正负向交叉重复检查（M1394） | 2：改写后的既有用例、K11 | KILLED |
| 9 | 删除 `input.product_id` 非空白守卫（M1225） | 1：改写后的两侧同时空白用例 | KILLED |

汇总：**9/9 KILLED，0 SURVIVED，0 INVALID**。候选与 scratch 的 `m6` / `m7` 递归 diff 退出码 0；还原后 scratch 内两个受影响测试文件 **242 passed**，日志 `mut-results/restore-check.log`。

### GREEN、回归与检查命令

| 命令 / 检查 | 退出码 | 输出摘要与日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；`.local/issue-8/logs/fix-r1-typecheck.log` |
| `pnpm build` | 0 | PASS；`fix-r1-build.log` |
| `pnpm test` | 0 | PASS；39 files / **1437 tests**；`fix-r1-test.log` |
| `pnpm test:coverage` | 0 | PASS；39 files / 1437 tests，四项均 ≥90%；`fix-r1-test-coverage.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、26 项公开导出、信封与 Runtime Store 真实读写；`fix-r1-smoke.log` |
| `pnpm check` | 0 | PASS；39 files / 1437 tests；`fix-r1-check.log` |
| 修单涉及 5 个测试文件聚焦回归 | 0 | PASS；5 files / 411 tests；`fix-r1-regressions.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；契约 1.0.1、消费 1.0.0、18 项资产、5 条拒绝路径；`fix-r1-verify-dda-contract.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2221 文件，违规 0，自测全检出且清理完成；`fix-r1-verify-repository-boundary.log` |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出；`fix-r1-compileall.log` |
| 规格 §8 数据文件 `find` 扫描 | 0 | PASS；输出为空；`fix-r1-data-files.log` |
| `find .local/issue-8/review -newer .local/issue-8/red/fix-r1.red.log -type f` | 0 | PASS；输出为空，本轮 RED 后复核证据未变；`fix-r1-review-unchanged-since-red.log` |

所有真实退出码汇总在 `.local/issue-8/logs/fix-r1-gate-exits.log`。

### 覆盖率（数字直接读自 `fix-r1-check.log`，`test:coverage` 相同）

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 98.40% | 94.94% | 100% | 99.15% |
| `packages/ao-core/src/m6` | 100% | 97.68% | 100% | 100% |
| `packages/ao-core/src/m7` | 99.80% | 94.91% | 100% | 100% |

### 与规格 / 简报的偏差及测试修正披露

1. **无实质规格偏差**。生产改动仅为 R44、S-6 与两项同源；主入口导出未变。新增的归一化类型未从 M6 或主入口公开导出，原始公开输入类型仍接受普通计数对象。
2. **只改写了复核点名的三条既有用例**：两条重复词用例改用一致的空计数表并断言消息含“重复”；`product_id` 用例改为两侧同时空白并断言“非空白”。没有削弱、跳过或删除断言，没有 `.only` / `.skip`。
3. **K 用例移植调整**：全部改用目标文件已有的 `validProduct` / `inspectInput` / `adoptInput` / `historyData` / `seedRecord` / `entityForScore` / `unitPrediction` / `scriptedProvider` 等 helper；K30、K31、K33 按单一边界拆成多条中文用例，K29 使用本地 `vector` 表达同一手算例，K32 保持 `[46,45,45] → [0.3382,0.3309,0.3309]`，K06 保持 `44.9 → 70.123456 = 25.2235`。这些移植在未变异实现上直接通过，没有 RED。
4. **首次实现的类型失败已如实修正**：R44 运行期 195 条转绿后，首次 `typecheck` 有 6 个错误，主因是漏保留公开重载的 `M6InspectInput` 导入、两个下游类型错误及三处测试把可选计数类型写得过宽；修正导入与 `NonNullable`，未改行为断言。移植全部 K 用例后又有一处测试数据需经 `unknown` 转换，修正后类型检查为 0。过程日志为 `fix-r1-typecheck-initial.log`、`fix-r1-typecheck-focused.log`。
5. **复核证据时间基准说明**：简报示例的 `find ... -newer round1/findings.md` 会列出 `suggested-regressions.k-tests.ts.txt`，其时间为 11:56:36，仅晚于 `findings.md` 的 11:56:15，且两者都早于本轮首个 RED 的 12:08:40；不是本轮改动。改用本轮 RED 为时间基准后输出为空。
6. 第 6 个变异的位置随 S-8 同源从 `audit-transfer.ts` 移至 `deviation.ts` 的共享助手，这是本轮要求的有意重构，不是漏套变异。

### 未验证项与后续事项

- 第 2 轮独立复核：**NOT_RUN**；因本轮改动了生产代码，收口前须按全量档复核，不以本轮 9 项定向重放替代全量变异测试。
- 真实外部模型、真实上游业务数据端到端、真实多进程并发（R38）：**NOT_RUN**；UI / Demo 不适用，本变更只有内核与测试。
- 第 1 轮复核已记录的派生默认值校准、真实数据区分度、PRD 响应 Schema 差异及下游事项不因本轮修单而关闭。

### 状态

- 工程检查：**PASS**（执行方自测；上述门禁、固定检查与 9 项定向变异重放均已实跑）。
- 独立复核：**NOT_RUN**（待第 2 轮全量档）。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。
- 产品验收：**NOT_RUN**。

## 修单 R2（Issue #8）：第 2 轮复核发现的用例补强

### 执行日期、基线与本轮边界

- 执行日期：2026-12-10；基线 `3acbe52`；规格 SHA-256 `d60a0f15b181de50749d2eb790d92bb8e794f99e8ebaff8321a7d2c911d4aa90`（510 行）。
- **执行方式披露**：本修单由**工程 Agent 会话直接完成**，未派发实现者子 agent。理由：第 2 轮复核的应修项全部是用例断言（约 6 条），实现本身正确，复核者已用探针验证这些断言能杀死对应变异体；只动测试与记录，**18 个生产文件相对第 2 版候选逐字节未变**（`candidate-manifest.r2.sha256` 中非测试的 `m6` / `m7` 文件 18/18 OK；初稿误写 17，漏数了文件名带数字的 `review-e1.ts`，经第 3 轮复核更正）。本修单照常交独立复核（第 3 轮，轻量档）。
- 本轮只处理 [review.md](review.md) 第 2 轮的 R2-F1～F4 与 R2-S1、S2、S4、S5～S8。未修改 `spec.md`、生产代码、主入口、M1～M5、夹具、Runtime、脚本与配置；未改动 `.local/issue-8/review/**`。

### 发现 ↔ 修复 ↔ 区分度证据

这批用例在当前实现上直接通过，**没有 RED**（实现原已正确，不伪造）；区分度靠在隔离副本里重放对应变异体证明。

| 发现 | 本轮补的断言 | 重放结果 |
|---|---|---|
| R2-F1 更新路径的落盘键序（§6.4、`AO-M6-08`） | 「部分词已采纳…」与「导出只刷新…」两条用例各加 `Object.keys(record.data)` 等于 `RECORD_KEYS` | X1（追加采纳路径 `approved_by` / `approved_at` 互换）、X2（导出更新路径 `exported_by` / `exported_at` 互换）各被 1 条杀死 |
| R2-F2 拒判条目键序（§6.7） | `unpredicted_products` 条目键序为 `product_id`、`status`（两处） | X3 被 2 条杀死 |
| R2-F3 UV 未达标时省略 `lifecycle_stage`（§6.8） | 新增一条：不带 `lifecycle_stage` 的 1420 用例返回 UV 失败信封 | X4（恒走非空白校验）被 1 条杀死 |
| R2-F4 注入标识返回空串（§6.6） | `nextRequestId`、`nextLedgerId` 的参数化用例各加 `''`；路径 B 的台账 / 报告标识用例加 `''` | X5、X6、X7（`??` 改 `\|\|`）各被杀死 |
| R2-S1 Provider 以非 `Error` 值失败 | 新增一条：`infer` 以 `null` reject 或 throw，仍抛 `M7_EXTERNAL_MODEL_UNAVAILABLE`，`cause` 为 `null` | X8（恒取 `cause.message`）被 1 条杀死；第 2 轮点名的 4 体里另 3 体在 `makeTraceability` 的 catch 分支里、不可达，未补 |
| R2-S2 M6 注入标识返回空串 | `nextEvolutionId`、`nextProposalBatchId` 的用例各加 `''`（与非字符串值一并参数化） | X9、X10 各被 1 条杀死 |
| R2-S4 `__proto__` 词进提案包 | 新增一条：`__proto__` 词经采纳后导出的提案包里 `review_ref_count` 为 5，JSON 往返不丢，条目键序固定 | 行为断言（复核者探针 P09 已核对实现正确） |

**变异体重放**：隔离副本 `.local/issue-8/fix-r2/scratch/`（`rsync` 排除 `.local` / `.git` / `node_modules` / `dist`，副本内离线安装退出 0），脚本 `.local/issue-8/fix-r2/replay.py`，日志 `.local/issue-8/fix-r2/mutation-replay.log`。逐个套用 10 个变异、跑对应测试文件、立即还原：**10/10 KILLED，0 SURVIVED**；还原后未变异实现上 M6 + M7 聚焦回归 7 files / 446 tests 全通过。候选源文件未被变异（生产文件 18/18 与第 2 版候选哈希一致）。

### 检查命令、退出码与摘要

| 命令 / 检查 | 退出码 | 输出摘要与日志（`.local/issue-8/logs/`） |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；`fix-r2-typecheck.log` |
| M6 + M7 聚焦回归 | 0 | PASS；7 files / 446 tests；`fix-r2-focused.log` |
| `pnpm check`（typecheck → build → coverage → smoke） | 0 | PASS；**39 files / 1445 tests**；`fix-r2-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描 2224 文件，违规 0；`fix-r2-boundary.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | PASS；契约 1.0.1；`fix-r2-dda-contract.log` |
| `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | PASS；无输出；`fix-r2-python-compile.log` |
| 规格 §8 数据文件 `find` 扫描 | 0 | PASS；输出为空；`fix-r2-no-data-files.log` |
| `.local/` 内数据库文件扫描 | — | 0 个 |

### 覆盖率（数字读自 `fix-r2-check.log`）

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 98.40% | 94.99% | 100% | 99.15% |
| `packages/ao-core/src/m6` | 100% | 97.68% | 100% | 100% |
| `packages/ao-core/src/m7` | 99.80% | 95.19% | 100% | 100% |

### 偏差与未处理项

- 无规格偏差。R2-S3（`SCORE_DIMENSIONS` 在两个文件里各写一份、可并入 `M7_RULES`）**不在本修单处理**：它是生产代码重构，会再触发一轮全量档；两处是各自独立书写的同一组字面量（`m7/portrait.ts` 与 `m7/validation.ts`），修改其一时另一处不会同步，记入下方风险表。
- 第 2 轮复核对我上一轮转录提出的三处记录问题（未闭环条数、死循环变异体计法、等价归并数字）已在 [review.md](review.md) 以「记录更正」追加。

### 状态

- 工程检查：**PASS**（执行方自测；生产代码相对第 2 轮复核候选逐字节未变）。
- 独立复核：**NOT_RUN**（待第 3 轮轻量档，只查本轮测试与记录差异）。
- Git 交付：**NOT_RUN**（未执行任何 Git 写操作）。产品验收：**NOT_RUN**。

### 未在本变更处理的建议与风险接受（单独记录，不写成复核 `PASS`）

| # | 内容 | 不在本变更处理的原因 | 残余风险 | 去向 |
|---|---|---|---|---|
| O-2 / R15–R17、R28（★） | 匹配分区分度不足：归一后的 7 维全是非负数，余弦天然接近 1；`< 45` 在真实人群画像上几乎不可达、`≥ 70` 几乎恒成立 | 派生默认值，PRD §3.7 给的就是 `100 * cos`；没有真实数据无法校准 | **高**：接真实数据后分档失效，路径 B 若按同款公式出分几乎不生成调拨建议 | #14 / #16 接真实数据前必须重定度量（中心化或逐维距离），可能走 PRD 契约变更；用户已于 2026-12-10 决定「保持现公式，接真实数据前重定」（规格 §9.5） |
| R1 / R2 / R4 / R9 的派生默认值与运营可见文案 | M6 模板文案、UV 门禁消息、校准说明模板、M7 分档线 / 分货比例 / 调拨件数 | 待真实数据校准；文案收口时交用户过目 | 中：业务含义未经真实数据验证；复核意见 O-9 指出门禁消息措辞与 PRD §3.6(5) 不同 | 用户已于 2026-12-10 决定「按现文案，差异留待校准」（规格 §9.5）；后续由 Config Plane 版本化承接 |
| O-5 / R32 / R34 | 每次审计各开新的 `pending` 建议与偏差报告 | 与 #7 的 M3 审计、M4 方案「每次调用各开一条」一致 | 中：同一款重复审计会产生多条相同 `pending` 建议，运营可能对同一「调出 → 调入」重复采纳 | 后续 Issue 增加「同一款同一对门店已有 `pending` 时拒绝或替代」的守卫；展示层去重交 #12 / #13 |
| O-6 / §6.7 | 响应校验与 PRD §5.4 Schema 三处不一致（拒判款是否必须带 `predicted_pls_vector`；`predicted_pls_code` 是否必填；`tag_price` 下限 0 还是大于 0） | 内核更严的部分在本变更是有意为之 | 中：接真实模型后「契约合法」的响应可能被内核拒绝 | #16 前二选一：改外部契约 Schema 或放宽内核 |
| N-1 / R18 | 调入店选取不看目标店库存，同一调入店可承接多张建议 | PRD §3.7 称调入方为「高匹配低库存门店」，但 Config Plane 只给了分数阈值，属 PRD 与 Config 的空档 | 低到中：低库存的调入店可能被反复指定 | #14 时由 PM 决定是否加库存条件 |
| S-1 / R2-S9 | `decide()` 对 B 记录的三个字段用 `!` 断言，无运行期守卫 | 候选内不可达：这张表只经本内核写入，B 记录恒带这三个字段 | 低：#9 落地后内核以外的代码可能写该表，届时记录损坏会被标记为 `adopted` | #9 给 `decide()` 加三个字段的运行期形状守卫 |
| R2-S3 | `SCORE_DIMENSIONS` 在 `portrait.ts` 与 `validation.ts` 各写一份（各自独立书写的字面量，并非同源） | 生产代码重构会再触发一轮全量档 | 低：改其一时另一处不同步 | 后续 Issue 并入 `M7_RULES` |
| O-4 / R43 | `deps.now` 返回无效时钟要到响应校验之后才暴露，此时外部模型已被调用一次 | 时钟无法在不读取的前提下校验 | 低：一次浪费的外部调用，零写入 | 可选优化 |
| S-4 | 历史记录 `predicted_at` 不可解析时按并列处理 | 路径 A 写入的记录恒为 ISO 串，不可达 | 无 | — |
| S-7 | 错误消息文本没有用例 | 规格未规定消息文本 | 低：消息不可作断言依据 | — |
| O-1 / R42 | 合成 Mock Provider 从生产面移除，改为测试替身 | 与仓库「主入口不导出 mock 类符号」门禁冲突时改裁定不改门禁 | 低：#9–#13 需要外部模型替身时各自在测试内实现 `M7ExternalPortraitProvider` | 用户已于 2026-12-10 接受该范围变更（规格 §9.5）；仍待 PM-Agent 回执核验 |
| O-13 / MOCK-07 ③ | 「对照对 GZ-04 → SZ-05 不生成」是空成立（两者都不是调出 / 调入门店），`delta >= 20` 在冻结阈值下恒成立 | 本变更不改夹具与阈值 | 低：差值门槛没有真正被检验 | Config Plane 放开阈值区间后补一条能命中差值门槛的用例 |
| R38 | 真实多进程并发未测 | 内核 TS 源不能被独立进程直接加载；跨进程互斥由 Runtime Store 的 `BEGIN IMMEDIATE` 保证（#5 已测） | 低到中：双入口落地前没有端到端并发证据 | #9 双入口落地后补 |
| R14 | 年龄三档之和是否为 1 未校验 | 外部契约未规定 | 低：不完整的年龄分布会进入匹配分 | #16 评估是否需要完整性约束 |
| 路径 A 的候选实体安检 | 内核不校验候选实体是否已过 M1 安检 | v2 §2.6 未把 `UNSUPPORTED_ENTITY` 归到 M7 | 低到中：未过检实体的画像会进入匹配分 | #10 的 Skill 编排保证先调 M1 |

### 下游注意事项（汇总，交 #9–#16；此前各段「下游注意」与本节冲突时以本节为准）

- **现行生效口径看 `spec.md` §9.1–§9.4**（与 §5 / §6 冲突时以 §9 为准），不要只读 §5 / §6。
- **公开入口**：M6 `reviewE1AndExportProposal`（按 `action` 重载；`export_proposal` 返回 `M6ExportReview`，不含口碑字段，R39）；M7 `predictChannelAllocation`（异步）、`auditChannelTransferAndEval`（按 `action` 重载）、`computePortraitMatchScore`、`computeDeviationMetrics`（两个纯函数供 #13 复用，口径同源）。
- **信封**：失败信封只有 `CLUSTERING_GATE_UNMET`（锁止态，诊断上下文不含评价词与 `anomaly_tag`）与 `INSUFFICIENT_UV_SAMPLE`（三键诊断）两个 Fail-Closed 码。**#9 的 MCP 层须按 `ok` 分支映射，不要给失败信封补 `anomaly_tag: 'normal'`**（第 1 轮复核 O-11）。
- **模块错误不在 7 类码内**（`M6KernelError` 5 码、`M7KernelError` 13 码）：#9 须映射成工具错误并向用户解释；18 个模块错误码都不在 v2 §2.6 的 7 类码内，没有标准恢复动作。
- **两个动作的校验顺序不对称**（S-6 对齐后为规格明文）：`audit` 是「形状 → `pre_launch` 判定 → UV 门禁 → 达标后的必填校验」，`export_deviation` 是「形状（含观察画像）→ 生命周期 → UV 门禁」。#9 做错误映射时不要假设两动作同序（第 2 轮复核 N-4）。
- **R44 的输出对象仍带 `Object.prototype`**：`term_review_ref_counts` 以自有属性构造，下游须按自有键迭代（`Object.keys` / `Object.entries` / `Object.hasOwn`），不要用 `obj[term]` 查词表外的词（第 2 轮复核 N-2）。
- **路径 A 输出**不含 `entity_name`，`external_model_version` 在计划层而非逐行；展示名由 #12 / #13 关联 `dim_shop` 取（第 1 轮复核 O-7）。
- **M6 的两段固定模板**不含 `product_season`，也不是话术；Skill 起草 `recommended_copy_tip` 等文案需要年季时另行取数（第 1 轮复核 O-8）。
- **导出时的 `anomaly_tag`** 用当次入参的经营指标判定，而记录里的 `days_since_launch` / `valid_review_count` 保留旧值；下游展示时注意时点（第 1 轮复核 O-14）。
- **路径 B 的门店匹配分是入参**（R28）：内核无法核验分数来源；#14 落盘时请带上公式 / 权重版本（`M7_RULES` 已深冻结，可作版本依据）（第 1 轮复核 O-12）。
- **每次审计各开新的 `pending` 台账记录与偏差报告**（R32、R34）：同一款重复审计会产生多条内容相同的 `pending` 建议，展示层去重交 #12 / #13；去重不能阻止二次落盘采纳（风险表 O-5）。
- **MOCK-07 ③ 的「对照对不生成」是空成立**（GZ-04 与 SZ-05 都不是调出 / 调入门店）；Config Plane 放开阈值区间后须补一条能命中差值门槛的用例（第 1 轮复核 O-13）。
- **§6.7 响应校验与 PRD §5.4 Schema 有三处不一致**，接真实模型（#16）前须二选一（风险表 O-6）。
- **台账记录形状**：`ao_e1_benefit_evolution` 的 `data` 键序见规格 §6.4；`ao_transfer_allocation_ledger` 的 A / B 两条路径共用规格 §6.7 的同一键集，不适用者为 `null`；`ao_model_deviation_report` 见规格 §6.9，记录里用 `top_gene_overlap_rate`、工具输出用 `topk_overlap`。
- **M6 → M5 的排雷提示注入**：M5 不读 `ao_e1_benefit_evolution`，由 #9 / #13 读该表对接。
- **外部模型替身**（R42）：本包不提供生产 Mock；#9–#13 在各自测试里实现 `M7ExternalPortraitProvider`。

## 工程 Agent 交回回执（2026-12-10）

本节由本会话撰写。本会话在 Issue #8 中是**工程 Agent（执行方）**，交付到回执为止；角色与交付边界见 [spec.md](spec.md) §9.5。回执核验、提交推送、开 PR、合入 `main`、三端同步、清理与关单由 PM-Agent 执行。

### 用户确认（2026-12-10，选项问答；详见 spec.md §9.5）

- **口径裁定**：R1–R44 全部按现裁定（含开工时已确认的 8 条 ★ 派生口径）。
- **匹配分公式（第 1 轮复核 O-2）**：保持现公式，接真实数据前重定；记为高风险已知限制，交 #14 / #16。
- **R42 的范围变更**：接受，合成 Mock Provider 以测试替身形式交付。
- **派生文案**：按现文案，与 PRD 的措辞差异留待校准。

### 交付内容

- `packages/ao-core/src/m6/`（10 个文件）：E1 口碑复盘、聚类门禁、新增好评词、异常捞取、双路分流文案、V2 实证 B 升级与治理提案包导出。
- `packages/ao-core/src/m7/`（15 个文件）：路径 A 外部只读预测分货（适配器接口、请求白名单、超时与响应校验、匹配分 / 优先级 / 分货比例、预测轨道落盘）；路径 B UV 门禁、跨店调拨建议、事务内采纳 / 驳回与防重、双轨偏差与报告。
- `packages/ao-core/src/index.ts`：仅追加 M6 / M7 的值与类型导出，既有导出未删改。
- `openspec/changes/ao-core-m6-m7-kernel/{spec,result,review}.md`。
- 验收条目 `AO-M6-01`～`AO-M6-09`、`AO-M7-01`～`AO-M7-15`、`AO-CORE-07` 与 Issue 四条验收标准：行为逐条符合规格，用例经四轮复核闭环（见 [review.md](review.md)）。

### 收口门禁（在最终候选上亲自执行，2026-12-10）

| # | 命令 | 退出码 | 输出摘要 | 日志（`.local/issue-8/logs/`） |
|---|---|---:|---|---|
| 1 | `pnpm typecheck` | 0 | 根与包级 tsconfig 无诊断 | `final-typecheck.log` |
| 2 | `pnpm build` | 0 | `dist/` 含 `m1`～`m7`、`runtime` 与根模块，无 `fixtures` | `final-build.log` |
| 3 | `pnpm test` | 0 | **39 files / 1445 tests passed** | `final-test.log` |
| 4 | `pnpm test:coverage` | 0 | **Stmts 98.40 / Branch 94.99 / Funcs 100 / Lines 99.15**；`src/m6` 100 / 97.68 / 100 / 100，`src/m7` 99.80 / 95.19 / 100 / 100 | `final-coverage.log` |
| 5 | `pnpm smoke` | 0 | dist ESM、26 项既有公开导出、信封与 Runtime Store 真实读写通过 | `final-smoke.log` |
| 6 | `pnpm check` | 0 | typecheck → build → coverage → smoke 串行通过 | `final-check.log`；记录改动后复跑 `final-check-after-records.log`，数字相同 |
| 7 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `PASS`，`scanned_files: 2224`，`violations: 0` | `final-boundary.log` |
| 8 | `PYTHONPYCACHEPREFIX="$PWD/.local/issue-8/pycache" python3 -m compileall -q src tests` | 0 | 无输出 | `final-compileall.log` |
| 9 | 数据文件扫描（`*.db / *.sqlite / *.duckdb / *.wal / *.shm / *.csv / *.sql`，排除 `node_modules`、`.git`、`.local`） | 0 | 输出为空；`.local/` 内亦无数据库文件 | `final-no-data-files.log` |
| 10 | 公开声明扫描（`from 'node:` / `NodeJS.` / `Buffer`） | 0 命中 | `dist/**/*.d.ts` | — |
| 11 | `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-8/domain-data-contract-v1.readonly.json` | 0 | `PASS`；`contract_version: 1.0.1`、`consumption_version: 1.0.0`、`available_assets: 18`、`rejection_cases: 5`；契约经用户授权只读取回，SHA-256 与规格钉值一致 | `final-dda-contract.log` |

环境（实测）：Node v25.9.0、pnpm 12.6.0、Python 3.14.4。系统临时目录无 `ao-*` 残留；未启动任何常驻进程。上述门禁在代码定稿后实跑；其后只有记录文件的文字改动，代码与测试逐字节未变。

### 状态汇总（四项分别报告，针对最终候选）

| 项目 | 状态 | 证据 |
|---|---|---|
| 工程检查 | `PASS` | 上表第 1–11 项 |
| 独立复核 | 代码级 `PASS`（第 2 轮全量档）；第 3 轮轻量档确认第 2 轮应修全部闭环（代码与用例 `PASS`）；第 4 轮轻量档对记录差异 `PASS`。整体 `PASS`（**作者侧预检口径**，不替代 PM-Agent 的回执核验） | [review.md](review.md) 四轮记录。**档位保留意见**：规格 §9.5 的追加按《工程规范》§2 字面属升回全量档条件，第 4 轮只对该 10 行逐条核对（44 条裁定原位未动）；是否另做全量档由 PM-Agent 裁量 |
| Git 交付 | `NOT_RUN`（本会话无 Git 权限） | 待 PM-Agent 执行；零提交、未推送、未开 PR、未合并、未关单 |
| 产品验收 | `NOT_RUN` | 由用户作出；本 Issue 为确定性内核，UI 与真实数据端到端属后续 Issue |
| 口径裁定 | **用户已确认** | R1–R44 全部按现裁定；四项决定见 spec.md §9.5 |

### 留给 PM-Agent 决定的事项（不在用户四项确认内）

1. **O-5（R32 / R34）**：同一款重复审计会产生多条内容相同的 `pending` 建议，运营可能重复采纳；是否在后续 Issue 增加「同一款同一对门店已有 `pending` 时拒绝或替代」的守卫。
2. **O-6（§6.7 与 PRD §5.4 Schema）**：拒判款是否必须带 `predicted_pls_vector`、`predicted_pls_code` 是否必填、`tag_price` 下限 0 还是大于 0——#16 接真实模型前须二选一。
3. **N-1（R18）**：调入店选取不看目标店库存，同一调入店可承接多张建议；PRD 称调入方为「高匹配低库存门店」，Config Plane 只给了分数阈值，#14 时决定是否加库存条件。
4. **夹具 MOCK-06 锁定用例的 `anomaly_tag: 'normal'` 占位**（R3）是否修订：本变更不改夹具。
5. **档位保留意见**：是否为规格 §9.5 的版本变化另做一次全量档。
6. **高风险已知限制 O-2**：匹配分公式在真实画像上区分度不足，用户已决定「保持现公式、接真实数据前重定」；#14 / #16 落地时必须重定度量，可能走 PRD 契约变更。

其余未处理建议与风险接受见本文件「未在本变更处理的建议与风险接受」表（15 行），不写成复核 `PASS`。

### 执行方式披露

- **实现者子代理完成**：分段 1（M6）、修单 M6-F、分段 2（M7 路径 A）、修单 R1。分段 2 首次派发在取得 RED 前停止（规格 R37 与仓库门禁冲突），规格更正为 R42 后重新派发；已在 Issue 评论披露。
- **本会话亲自完成**：修单 M7A-F 与分段 3（M7 路径 B）——实现者子代理因模型配额 429 中断后接手；修单 R2（只动测试与记录）；全部记录更正与回执。实现与用例出自同一方的部分，已在复核简报里点明并要求同等对待。
- **复核者四轮均自述为「作者侧预检」**（派发方是工程 Agent 会话），不替代 PM-Agent 组织的最终复核。
- 子代理中断、测试构造错误、记录笔误与复核者的自我更正，均已在各节如实披露。

### 候选与交接给 PM-Agent 的要点

1. **候选位置**：主仓下的独立工作树 `.qoder/worktrees/issue-8-m6-m7-kernel`，分支 `worktree-issue-8-m6-m7-kernel`，基线 `3acbe52`，**零提交**。候选 29 个文件：1 个已跟踪文件 `packages/ao-core/src/index.ts`（只追加了 M6 / M7 导出块），其余 28 个为新建（`src/m6/**` 10 个、`src/m7/**` 15 个、`openspec/changes/ao-core-m6-m7-kernel/{spec,result,review}.md` 3 个）。清单 `.local/issue-8/review/candidate-files.final.txt`、逐文件哈希 `candidate-manifest.final.sha256`（在工作树的 `.local/` 下，不入 Git）。**提交时只暂存清单内的文件，不要带入 `.qoder/`、`.local/`。**
2. **规格版本**：`spec.md` 520 行，SHA-256 `4b97a46a…`（含 §9.5 用户确认记录，以及第 4 轮建议 R4-S6 / R4-S7 的措辞更正）。第 2、3 轮复核时的规格是 510 行 `d60a0f15…`，第 4 轮复核时是 520 行 `3fdce865…`；差异仅为 §9.5 及其后的三处措辞更正，44 条裁定原位未动。结果记录与复核记录的最终哈希见 `candidate-manifest.final.sha256`。
3. **第 4 轮之后的改动只有记录类文字**：本文件的回执一节、`review.md` 的第 4 轮转录与进展表合并、以及第 4 轮建议 R4-S1～S11 涉及的原位更正（含 `spec.md` §9.5 的三处措辞更正）。这部分追加与更正未经独立复核。
4. **主仓并行状态**：截至本节撰写，主仓 `main` 仍为 `3acbe52`；`.qoder/` 未被忽略，主仓 `git status` 会显示 `?? .qoder/`。
5. **本地证据**：`.local/issue-8/` 共约 1.4 GB，其中 `review/round1`～`round4` 各含隔离副本（402 / 584 / 219 / 85 MB），随工作树清理一并删除即可；DDA 契约副本不跨 Issue 复用。RED 日志、门禁日志、变异日志与复核明细建议保留到关单。
6. **收口顺序**（《工程规范》§4.1 第 4 条、§8.1–§8.2）：回执核验 → 只暂存候选清单内文件提交 → 推送 → 开 PR（`Refs #8`，勿用 `Closes #8`）→ 合入 `main` 并推送远端 → 三端同步拉齐 → 清理该 Issue 的临时工作树与已合入分支 → 关闭 Issue #8 并解锁下游依赖。
