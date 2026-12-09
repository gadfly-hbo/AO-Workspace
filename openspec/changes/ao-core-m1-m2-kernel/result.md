# AO 内核 M1 + M2 结果记录

## 分段 1（Issue #6）：M1 客群画像安检内核

- 执行日期：2026-12-09
- 基线：`de71665`
- 分支：`worktree-issue-6-m1-m2-kernel`
- 本轮边界：只实现四维安检、四档状态、两类 Fail-Closed、M1 快照与重放；PLS 融合分 / 基因编码及 M2 留待后续分段。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m1/rules.ts` | `AO-M1-01`：冻结阈值、容差、平台与维度顺序 |
| `packages/ao-core/src/m1/gate.ts` | `AO-M1-01`、`AO-M1-02`：四维灯色、红灯剔除、四档状态 |
| `packages/ao-core/src/m1/types.ts` | `AO-M1-02`、`AO-M1-03`、`AO-M1-06`：结构兼容的输入、结论与快照类型 |
| `packages/ao-core/src/m1/errors.ts` | 输入与存储依赖的模块错误 |
| `packages/ao-core/src/m1/validation.ts` | 输入校验；校验失败零写入、零广播 |
| `packages/ao-core/src/m1/snapshot.ts` | `AO-M1-03`、`AO-M1-06`：冻结结论、完整快照与写入摘要 |
| `packages/ao-core/src/m1/index.ts` | `AO-M1-03`、`AO-M1-06`：公开入口、信封、注入时钟与标识 |
| `packages/ao-core/src/index.ts` | 仅追加 M1 公开导出 |
| `packages/ao-core/src/m1/gate.test.ts` | 灯色阈值、浮点容差、主导反转、缺平台与红灯剔除 |
| `packages/ao-core/src/m1/check-audience-and-pls.test.ts` | 黄金样例、反向门禁、落盘、广播、重开、重放、不可变、输入校验与导出 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-6/red/segment-1-gate.red.log` | 37 / 0 | 37 条均因 `M1 安检尚未实现` 失败；不是导入或收集错误 |
| `.local/issue-6/red/segment-1-public-api.red.log` | 30 / 2 | 30 条因 `M1 公开安检入口尚未实现` 失败；2 条仅验证骨架导出而通过 |

RED 日志取得后未覆盖或改写。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-6/logs/segment-1-gate.green.log` | 1 文件、37 条全部通过 |
| `.local/issue-6/logs/segment-1-public-api.green.log` | 1 文件、32 条全部通过 |
| `.local/issue-6/logs/segment-1-test.log` | 全仓 21 文件、335 条全部通过 |

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过 |
| `pnpm test` | 0 | PASS；21 文件、335 条通过 |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90% |
| `pnpm build && ls packages/ao-core/dist/m1` | 0 | PASS；M1 JS、声明与 source map 产物生成 |
| `pnpm smoke` | 0 | PASS；dist ESM 加载、信封与 Runtime Store 真实读写通过 |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；扫描无违规，自测 9 类规则全部检出并清理 |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-6/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录 |
| 数据文件扫描（排除 `node_modules`、`.git`） | 0 | PASS；输出为空，日志为 `.local/issue-6/logs/segment-1-no-data-files.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract contracts/dda-consumption-v1.json` | 1 | FAIL（附加调用路径误用）；该 JSON 是 AO 消费声明，不是检查器所需的上游 DDA 契约，报“契约版本格式无效”；不计为 M1 产品 RED |

构建后补充核对：`packages/ao-core/dist/` 无 `fixtures` 目录；`packages/ao-core/dist/m1/*.d.ts` 不含 `node:`、`NodeJS.`、`Buffer`；生产文件未导入夹具。

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `packages/ao-core/src` 全部纳管文件 | 98.36% | 96.03% | 100% | 99.18% |
| `packages/ao-core/src/m1` | 96.85% | 94.11% | 100% | 97.74% |

详细输出：`.local/issue-6/logs/segment-1-coverage.log`；组合门禁复验：`.local/issue-6/logs/segment-1-check.log`。

### 与规格 / 简报的偏差

无实质口径偏差。测试过程的修正披露如下：

1. 初版性别阈值用例有 6 条失败，其中部分输入意外跨过女性占比 0.5，按规格本应触发主导反转红灯；修正输入使相应平台对保持同一主导侧，阈值与预期灯色未削弱。修正后 37 条全部通过。
2. 年龄占比和容差用例由二进制浮点下恰贴界的 `0.300001` 改为明确落在容差内的 `0.3000009`；非法用例仍以 `0.30001` 验证超过 `1e-6` 必拒绝。
3. 首轮公开导出骨架在 RED 前已建立，因此 2 条导出用例在 RED 时通过；未将其计为失败用例。
4. 各切片最终 GREEN 后未再新增或加强断言；纯安检 GREEN 后新增的公开入口用例均在其实现前取得独立 RED。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：`NOT_RUN`。工作树未提供真正的上游 DDA 契约 JSON；`contracts/dda-consumption-v1.json` 仅是 AO 消费声明，不以合成契约替代真实检查。
- PLS 融合分、九大抽屉基因、PLS 编码与冲突覆盖轨迹：`NOT_RUN`，属后续分段；本轮相应输出与快照分数字段恒为 `null`，冲突轨迹为空数组。
- M2、真实上游业务数据端到端、UI 与真实产品验收：`NOT_RUN`，不属于本轮。
- 下游注意：`ao_pls_assessment_snapshot.data` 固定包含 17 个结论字段，并追加 `s_p3 / s_s1 / s_fric / rule_version`；记录逻辑主键为 `assessment_id`，记录级 7 键溯源由 Runtime Store 保存。

### 状态

- 工程检查：**PASS**（本轮规定命令、`pnpm check`、仓库边界与 Python 编译；上游 DDA 契约正向检查另记 `NOT_RUN`）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（本轮未执行任何 Git 命令）。
- 产品验收：**NOT_RUN**。

## 分段 2（Issue #6）：M1 PLS 融合分、双水位与 PLS 编码

- 执行日期：2026-12-09
- 基线：`de71665`，接续分段 1 已核对的 M1 安检实现
- 本轮边界：只实现 `AO-M1-04`、`AO-M1-05` 及关联的 PLS 输入校验、快照分数字段和不可变性；不实现 M2，不修改夹具、门禁判定、Runtime 或既有信封。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m1/pls.ts` | `AO-M1-04`、`AO-M1-05`：三平台公式、有效平台重归一、双水位分数、基因过滤与融合、冲突覆盖及 PLS 编码 |
| `packages/ao-core/src/m1/types.ts` | 显式 PLS 特征包与基因输入、九抽屉完整输出；按 R22 删除未使用的 `entity_name` 入参 |
| `packages/ao-core/src/m1/rules.ts` | 深冻结的 P3 / S1 权重、消费水位分档、基因阈值、来源权重与天猫置信度 |
| `packages/ao-core/src/m1/validation.ts` | 水位包、特征块、占比和、TGI、用券修正、基因枚举与重复键校验；失败零写入、零广播 |
| `packages/ao-core/src/m1/snapshot.ts` | PLS 告警固定顺序、深冻结结论及 `s_p3 / s_s1 / s_fric` 落盘接线 |
| `packages/ao-core/src/m1/index.ts`、`packages/ao-core/src/index.ts` | M1 新增公开类型导出；主入口仅追加导出 |
| `packages/ao-core/src/m1/pls.test.ts` | 手算分数、封顶、重归一、R20、双水位、反向门禁、基因、编码、校验与不可变性 |
| `packages/ao-core/src/m1/check-audience-and-pls.test.ts` | MOCK-01 合成 PLS 接续、黄金冲突轨迹、快照分数与校验失败禁止副作用 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-6/red/segment-2-scores-final.red.log` | 8 / 2 | 10 条融合分用例中 8 条因分数仍为 `null` 或特征缺失告警未实现而失败；两条反向门禁按原行为通过 |
| `.local/issue-6/red/segment-2-genes-validation-final.red.log` | 34 / 41 | 75 条基因、编码、校验与集成用例中 34 条因九抽屉、编码、轨迹、校验和冻结行为未实现而失败；均为断言失败，无导入、收集或环境错误 |

初步 RED `segment-2-scores.red.log` 与 `segment-2-genes-validation.red.log` 亦保留未覆盖；最终证据采用修正合成输入和显式非空断言后的两份 `*-final.red.log`。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-6/logs/segment-2-scores.green.log` | 融合分切片 1 文件、10 条全部通过 |
| `.local/issue-6/logs/segment-2-genes-validation-final.green.log` | 基因、校验与集成切片 2 文件、75 条全部通过 |
| `.local/issue-6/logs/segment-2-test.log` | 全仓 22 文件、378 条全部通过；分段 1 的 69 条 M1 用例保持通过 |

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 输出摘要 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过，日志 `segment-2-typecheck.log` |
| `pnpm test` | 0 | PASS；22 文件、378 条通过，日志 `segment-2-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%，日志 `segment-2-coverage.log` |
| `pnpm build && ls packages/ao-core/dist/m1` | 0 | PASS；包含 `pls.js / pls.d.ts` 等 M1 产物，日志 `segment-2-build.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、信封与 Runtime Store 真实读写通过，日志 `segment-2-smoke.log` |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过，日志 `segment-2-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；无违规，边界自测全部检出并清理，日志 `segment-2-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-6/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录，日志 `segment-2-compileall.log` |
| 禁止数据文件扫描（不进入 `.git`，排除 `node_modules`） | 0 | PASS；输出为空，日志 `segment-2-no-data-files.log` |

构建后补充核对：`dist/m1/*.d.ts` 未检出 `node:`、`NodeJS.`、`Buffer`；`dist/` 无 `fixtures` 目录；M1 生产文件未导入夹具。

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `packages/ao-core/src` 全部纳管文件 | 98.07% | 95.02% | 100% | 99.12% |
| `packages/ao-core/src/m1` | 97.02% | 93.27% | 100% | 98.35% |

### 与规格 / 简报的偏差及测试修正披露

1. 黄金样例抽屉归属按 R21：`未婚 → P2`、`孕产 → P2`、`婚庆 → L2`；CD-02 使用 `性价比 → S1`、`居家育儿 → L2`。这些分类是测试输入假设，夹具本身不携带抽屉字段。
2. 按 R22 删除 `M1Input.entity_name` 及两处测试传参；未改动夹具中的 `entity_name` 数据。
3. 按本轮派发 §4.3 的明确执行要点，最终分采用 `Math.round(min(100, 原值))`，未写下界夹取；这与 §6.3 原文的 `max(0, 原值)` 存在字面差异，以本轮最新派发口径为准。
4. 非来源平台反例按 §6.4 来源表选用 `L1.jd` 与 `S1.douyin`。简报括号中的“京东 S1 为非来源”举例与同表 `S1.jd=0.7` 冲突，未采纳该举例。
5. 分段 1 的安检字段与告警断言均未削弱、删除或跳过。full / degraded 原有的空分数断言按本轮验收替换为整数范围、编码格式和轨迹断言；proxy / unsupported 的空分数与无 PLS 告警断言保持。
6. 融合分 GREEN 后的基因切片先取得独立 RED 再实现。接续中给天猫剔除用例补入同标签的抖音 L1 基因，以隔离重归一断言；seed 整包缺失的告警预期加强为 `PLS_FEATURES_MISSING`、`PLS_GENE_MISSING` 两项固定顺序。黄金编码断言先显式断言非空再匹配格式，未放宽预期。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：**NOT_RUN**；工作树未提供检查器所需的真实上游 DDA 契约 JSON，不以 AO 消费声明或合成契约替代。
- 独立复核与变异测试：**NOT_RUN**，留待独立复核者按首轮全量档执行。
- M2、真实上游业务数据端到端、UI、Git 交付与产品验收：**NOT_RUN**，不属于本轮实现范围。
- 下游注意：`ao_pls_assessment_snapshot.data.s_p3 / s_s1 / s_fric` 现在与实际融合分一致；未出分时仍为 `null`，不得以 `0` 代替缺失。

### 状态

- 工程检查：**PASS**（本轮规定命令、组合门禁、仓库边界、Python 编译与禁止数据文件扫描；上游 DDA 契约正向检查另记 `NOT_RUN`）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（本轮未执行任何 Git 命令）。
- 产品验收：**NOT_RUN**。

## 修单 M1-F（Issue #6）：主会话核对分段 2 的三处发现

- 执行日期：2026-12-09
- 本轮边界：只修复 R23、R24、R25 对应的 M1 PLS 融合与输入校验；不修改规格、夹具、门禁、M2、Runtime 或公开入口。
- 新增用例：4 条；最终 RED 为 3 条断言失败、1 条反向用例通过，无导入、收集或环境错误。

### 发现、修复与 RED / GREEN 对照

| 发现 | 修复 | 真实 RED | GREEN |
|---|---|---|---|
| F1 / R23：冲突与最高静态、交易基因只在前 3 条中选择 | 过滤与聚合后的全部显著基因参与冲突和代表选择；代表不在前 3 时替换输出第 3 条，列表仍至多 3 条 | 第四名交易基因用例失败：旧实现仍选最高静态基因且未写轨迹；去掉交易基因的反向用例通过 | 输出为前 2 条静态加交易代表，恰 1 条轨迹且编码使用交易标签；反向行为保持 |
| F2 / R24：排序、并列与来源选择使用原始浮点值 | 聚合显著度先保留 4 位小数再排序与选代表；来源贡献比较同样先取 4 位小数，平台顺序作为并列决胜规则 | 浮点噪声用例失败：原始值略高的 `B` 排在 `A` 前并成为代表，尽管两者展示值均为 `0.24` | 四位小数相同后按标签码点输出 `A / B`，仅 `A` 为代表，两条显著度均为 `0.24` |
| F3 / R25：同抽屉同标签跨平台类别可不一致 | `validatePlsGenes` 新增 `drawer + label` 类别一致性校验，错误消息点名水位基因路径与标签 | 用例表现为未抛错：`expected undefined to be an instance of M1KernelError` | 经 `checkAudienceAndPls` 抛 `M1_INPUT_INVALID`，存储探针无任何方法调用，零写入、零广播 |

- 最终 RED：`.local/issue-6/red/fix-m1-pls-final.red.log`，单文件 47 条中 3 失败、44 通过。
- GREEN：`.local/issue-6/logs/fix-m1-pls-green.log`，单文件 47 条全部通过。

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 输出摘要与日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过；`.local/issue-6/logs/fix-m1-pls-typecheck.log` |
| `pnpm test` | 0 | PASS；22 文件、382 条全部通过；`.local/issue-6/logs/fix-m1-pls-test.log` |
| `pnpm test:coverage` | 0 | PASS；22 文件、382 条全部通过，四项覆盖率均超过 90%；`.local/issue-6/logs/fix-m1-pls-coverage.log` |
| `pnpm build` | 0 | PASS；TypeScript 构建通过；`.local/issue-6/logs/fix-m1-pls-build.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、26 项公开导出、信封与 Runtime Store 真实读写通过；`.local/issue-6/logs/fix-m1-pls-smoke.log` |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `packages/ao-core/src` 全部纳管文件 | 98.10% | 95.07% | 100% | 99.14% |

### 偏差与测试修正披露

1. 派发举例的 `0.3 × 120` 与 `0.2 × 180` 在当前 JavaScript 浮点运算中原始值相等，不能判别浮点噪声；实际改用同抽屉同平台的 `0.2 × 120` 与 `0.200001 × 120`，先断言原始值不等且四位小数相等。样例落在 `L1.tmall`，来源权重与置信度均为 1，避免权重干扰。
2. 初步 RED `.local/issue-6/red/fix-m1-pls.red.log` 保留未覆盖；其中并列样例曾误用 `P1.jd` 的 0.7 来源权重。修正样例后另存最终 RED，未以环境错误充当 RED，未改弱任何既有断言。
3. 除上述合成测试样例修正外，实现与 R23、R24、R25 无已知偏差。

### 未验证项与状态

- 工程检查：**PASS**（仅限本表五条命令与所列日志，不表示独立验收通过）。
- 独立复核、变异测试：**NOT_RUN**，留待复核或收口轮。
- 首轮的组合门禁、仓库边界、Python 编译与禁止数据文件扫描：本轮 **NOT_RUN**；本修单只改 M1 TypeScript 融合与校验，留收口轮按项目门禁重验。
- 上游真实业务数据端到端、UI、Git 交付与产品验收：**NOT_RUN**，不属于本轮范围；未执行任何 Git 命令。

## 分段 3（Issue #6）：M2 商品卡 FABE 校验、E0 反编造与审批流

- 执行日期：2026-12-09
- 基线：`de71665`，接续分段 1、2 已核对的 M1 实现
- 本轮边界：只实现 `AO-M2-01`、`AO-M2-02`、`AO-M2-03`、`AO-M2-04`，包括 R13–R19 与 R26–R28；不修改 M1、夹具、Runtime、信封、Fail-Closed、既有溯源、脚本、文档或已确认规格，不执行 Git 命令。

### 交付文件与验收映射

| 文件（相对 `<仓库根>`） | 对应验收 / 用途 |
|---|---|
| `packages/ao-core/src/m2/rules.ts` | 冻结 E1 就绪阈值 30 与新品折扣兜底 0.70 |
| `packages/ao-core/src/m2/types.ts` | 结构兼容 `MOCK-02` 的商品卡、三段草案、审批输入 / 记录 / 结果与公开类型 |
| `packages/ao-core/src/m2/errors.ts` | M2 模块错误与 10 个规定错误码 |
| `packages/ao-core/src/m2/product-card.ts` | `AO-M2-01`：FABE 结构、R26、E0 / E1 证据轨与折扣兜底 |
| `packages/ao-core/src/m2/fabrication.ts` | `AO-M2-02`、`AO-M2-04`：三键白名单、归一化、四类黑名单、明细排序去重与 R28 |
| `packages/ao-core/src/m2/e0-approval.ts` | `AO-M2-03`、`AO-M2-04`：稳定快照哈希、同步事务、终态、人工修订、持久化、读取、广播与成功信封 |
| `packages/ao-core/src/m2/index.ts`、`packages/ao-core/src/index.ts` | M2 公开函数、常量、错误类与全部 `M2*` 类型；主入口仅追加导出 |
| `packages/ao-core/src/m2/product-card.test.ts` | 黄金样例、全部违规码、E1 边界、成本倍率与字段顺序 |
| `packages/ao-core/src/m2/fabrication.test.ts` | 合规零误报、四类违禁、全半角 / 空白 / 零宽 / 大小写变体、明细与结构拒绝 |
| `packages/ao-core/src/m2/e0-approval.test.ts` | 落盘、广播、审批 / 驳回、终态、商品匹配、快照保护、修订稿、重开、重放、溯源、不可变与夹具形状兼容 |
| `packages/ao-core/src/m2/exports.test.ts` | 主入口引用一致、冻结规则与夹具零泄漏 |

### 真实 RED 证据

| 日志（相对 `<仓库根>`） | 失败 / 通过 | 失败主因 |
|---|---:|---|
| `.local/issue-6/red/segment-3-m2.red.log` | 94 / 28 | 4 文件共 122 条；94 条因商品卡、反编造、审批或读取骨架尚未实现及对应断言不满足而失败，28 条结构拒绝或导出骨架用例通过；无模块解析、收集、导入或环境错误 |

RED 日志取得后未覆盖或改写。

### GREEN 与回归结果

| 日志 | 结果 |
|---|---|
| `.local/issue-6/logs/segment-3-m2-final.green.log` | M2 聚焦 4 文件、122 条全部通过 |
| `.local/issue-6/logs/segment-3-test.log` | 全仓 26 文件、504 条全部通过；分段 1、2 的 382 条 M1 / 基础用例保持通过 |
| `.local/issue-6/logs/segment-3-check.log` | 类型、构建、覆盖率与 smoke 组合门禁通过；覆盖率为全仓 26 文件、504 条全部通过 |

初次聚焦 GREEN 日志 `segment-3-m2.green.log` 保留 1 条合成商品卡输入问题；修正测试输入后取得上述最终 GREEN，未改写 RED。

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 输出摘要与日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | PASS；严格类型检查通过；`.local/issue-6/logs/segment-3-typecheck-pass.log` |
| `pnpm test` | 0 | PASS；26 文件、504 条通过；`.local/issue-6/logs/segment-3-test.log` |
| `pnpm test:coverage` | 0 | PASS；四项覆盖率均超过 90%；`.local/issue-6/logs/segment-3-coverage.log` |
| `pnpm build && ls packages/ao-core/dist/m2` | 0 | PASS；M2 JS、声明与 source map 产物生成；`.local/issue-6/logs/segment-3-build.log` |
| `pnpm smoke` | 0 | PASS；dist ESM、公开导出、信封与 Runtime Store 真实读写通过；`.local/issue-6/logs/segment-3-smoke.log` |
| `pnpm check` | 0 | PASS；类型、构建、覆盖率与 smoke 组合门禁通过；`.local/issue-6/logs/segment-3-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | PASS；无违规，自测规则全部检出并清理；`.local/issue-6/logs/segment-3-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-6/pycache python3 -m compileall -q src tests` | 0 | PASS；缓存定向到本地证据目录；`.local/issue-6/logs/segment-3-compileall.log` |
| 禁止数据文件扫描（不进入 `.git`，排除 `node_modules`） | 0 | PASS；输出为空；`.local/issue-6/logs/segment-3-no-data-files.log` |

构建后补充核对：全量 `dist/**/*.d.ts` 未检出 `node:`、`NodeJS.`、`Buffer`；M2 生产文件未导入 M1 或夹具，夹具只出现在测试文件。

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `packages/ao-core/src` 全部纳管文件 | 97.73% | 93.87% | 100% | 98.91% |
| `packages/ao-core/src/m2` | 96.17% | 90.41% | 100% | 97.97% |

### 与规格 / 简报的偏差及测试修正披露

1. 无实质口径偏差。简报中的「同厂代工」举例与 §6.6 已冻结正则不完全一致，测试改用同规则明确覆盖的「同厂供应链」；实现未自行扩写黑名单。
2. 多处违规用例初版的 `ops_snapshot` 只保留非法 `cost_multiplier`，导致四个缺失比率也按规格违规；修正为保留其余合法比率，原字段顺序与违规断言未削弱。
3. 类型检查阶段仅修正测试动态对象的只读改写、显式联合类型标注，以及商品卡公开类型的结构兼容表达；未改变运行行为或验收断言。
4. 最终 GREEN 后未新增或加强断言；初步失败日志与类型检查失败日志均保留，最终通过日志单列。

### 未验证项与后续事项

- 上游 DDA 契约正向检查：**NOT_RUN**；工作树未提供检查器所需的真实上游 DDA 契约 JSON，不以 AO 消费声明或合成契约替代。
- 独立复核与变异测试：**NOT_RUN**，留待独立复核者按首轮全量档执行。
- 真实上游业务数据端到端、UI、Git 交付与产品验收：**NOT_RUN**，不属于本轮范围；未执行任何 Git 命令。
- 下游注意：`ao_e0_ai_draft_approval.data` 固定为 15 键，逻辑主键为 `approval_id`；`product_id + approval_status` 是 #7 查询 `E0_NOT_APPROVED` 的输入。记录中的 `fabrication_check_passed / fabrication_violations` 始终保留 AI 原草案审计结果，人工修订后的本次生效校验结果只反映在返回结果中。

### 状态

- 工程检查：**PASS**（本轮五条规定命令、组合门禁、仓库边界、Python 编译与禁止数据文件扫描；上游 DDA 契约正向检查另记 `NOT_RUN`）。
- 独立复核：**NOT_RUN**。
- Git 交付：**NOT_RUN**（本轮未执行任何 Git 命令）。
- 产品验收：**NOT_RUN**。

## 修单 M2-F（Issue #6）：主会话核对分段 3 的两处发现

- 执行日期：2026-12-09
- 规格依据：`spec.md` §9.4 的 R29、R30。
- 本轮边界：只调整 `E0_BRAND_ORIGIN` 与归一化去字符范围，并在 `fabrication.test.ts` 增加回归用例；不修改已确认规格、夹具、M1、Runtime、公开导出或其他 M2 生产文件，不执行 Git 命令。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 发现 | 修复 | RED 证据 | GREEN 证据 |
|---|---|---|---|
| F1 / R29：旧后随词误拦「同源面料」，且漏拦「同厂代工」「同一工厂」「同一产线」 | `E0_BRAND_ORIGIN` 按 R29 整体替换；保留 `大牌`、`平替`，加入规定后随词与三项独立「同一」宣称 | `.local/issue-6/red/fix-m2-fabrication.red.log`：延续款合规自证、同厂代工、同一工厂、同一产线共 4 条断言失败 | `.local/issue-6/logs/fix-m2-fabrication-green.log`：上述用例及「大牌同源面料」由 `大牌` 命中的用例全部通过 |
| F2 / R30：枚举码点无法覆盖其他不可见格式字符 | 去字符正则改为 `/[\s\p{C}\p{Z}]/gu`，NFKC 与转小写顺序不变 | 同一 RED 日志：软连字符、方向控制符、不可见分隔符共 3 条断言失败 | 同一 GREEN 日志：三类绕过均被拦截，命中 `evidence` 为去除不可见字符后的规定片段 |

本轮新增 9 条用例；首次 RED 为目标文件 44 条中的 7 条失败、37 条通过，失败均为断言不满足，无收集、导入或环境错误。RED 日志取得后未覆盖或改写；最终 GREEN 为目标文件 44 条全部通过。

### 检查命令、退出码与摘要

| 命令 | 退出码 | 状态 / 输出摘要与日志 |
|---|---:|---|
| `pnpm typecheck` | 0 | **PASS**；严格类型检查通过；`.local/issue-6/logs/fix-m2-fabrication-typecheck.log` |
| `pnpm test` | 0 | **PASS**；全仓 26 文件、513 条全部通过；`.local/issue-6/logs/fix-m2-fabrication-test.log` |
| `pnpm test:coverage` | 0 | **PASS**；全仓 26 文件、513 条全部通过，四项覆盖率均不低于 90%；`.local/issue-6/logs/fix-m2-fabrication-coverage.log` |
| `pnpm build` | 0 | **PASS**；TypeScript 构建通过；`.local/issue-6/logs/fix-m2-fabrication-build.log` |
| `pnpm smoke` | 0 | **PASS**；dist ESM、26 项公开导出、信封行为与 Runtime Store 真实读写核对通过；`.local/issue-6/logs/fix-m2-fabrication-smoke.log` |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `packages/ao-core/src` 全部纳管文件 | 97.73% | 93.87% | 100% | 98.91% |

### 与规格 / 简报的偏差及测试修正披露

1. 无实质口径偏差，两条生产正则均按 §9.4 原文修改。
2. 既有违禁样例「同源面料」依赖旧正则，按 R29 改为仍属违禁的「同源工厂」，同步调整用例名与 `evidence`；未删除该用例，并新增「延续款与上代同源面料，版型一脉相承」零违禁断言，未弱化既有验收。
3. 未修改 `e0-approval.test.ts`；全量 513 条用例通过，未发现需要调整的既有审批用例。

### 未验证项与状态

- 独立复核、变异测试：**NOT_RUN**，留待独立复核者执行。
- 上游 DDA 契约正向检查、仓库边界、Python 编译与禁止数据文件扫描：**NOT_RUN**（本轮按修单检查集只重跑上述五条命令，不沿用为本次新证据）。
- 真实上游业务数据端到端、Git 交付与产品验收：**NOT_RUN**，不属于本轮范围；未执行任何 Git 命令。
- 本轮工程检查：**PASS**；不自我宣称独立复核或产品验收通过。

## 修单 R1（第 1 轮独立复核发现）

- 执行日期：2026-12-09；档位：修单轮，逐项 RED / GREEN 后执行收口全量门禁。
- 规格依据：`spec.md` §6.3、§6.4、§9.5 的 R31–R34，以及第 1 轮复核的 S1–S3、S5、S6、S8、G4、G7–G9。R13 保持原实现，**待用户裁定**。
- 最终代码与测试改动文件：`packages/ao-core/src/m1/pls.ts`、`rules.ts`、`pls.test.ts`、`check-audience-and-pls.test.ts`；`packages/ao-core/src/m2/e0-approval.ts`、`e0-approval.test.ts`、`fabrication.ts`、`fabrication.test.ts`、`product-card.test.ts`。本轮净增 40 条用例，全仓由 513 条增至 553 条。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 条目 / 发现 | 修复与新增用例 | RED 证据 | GREEN 证据 |
|---|---|---|---|
| A / B1 / R33 | `pls.ts` 最终分补 `max(0, …)` 下界截断；`pls.test.ts` 新增 1 条负摩擦分边界 | `.local/issue-6/red/fix-r1-A.red.log`：1 条失败，实际返回 −20、期望 0 | `.local/issue-6/logs/fix-r1-A.green.log`：1 条通过 |
| B / S1 | `e0-approval.test.ts` 新增 approve / reject 2 条；记录型 Store 替身区分公开实例与事务视图，断言事务恰 1 次、读写均在回调内、同步返回后才广播 | `.local/issue-6/red/fix-r1-B.red.log`：临时移除事务的变异体下 2 条失败，事务调用数均为 0 | `.local/issue-6/logs/fix-r1-B.green.log`：恢复事务实现后 2 条通过；生产事务逻辑无需最终改动 |
| C / S2 | `pls.test.ts` 新增 7 条：plus / house 阈值与加分、京东平台内封顶、抖音年消平台内封顶、S2 冲动项封顶 | `.local/issue-6/red/fix-r1-C.red.log`：组合公式变异体下 6 条失败、无加分基线 1 条通过 | `.local/issue-6/logs/fix-r1-C.green.log`：恢复公式后 7 条通过 |
| D / S3 | `pls.test.ts` 新增 11 条：九抽屉 × 三平台逐格表驱动断言、0.7 / 0.3 / 1.0 权重值集合、静态与交易来源平台四位小数并列决胜 | `.local/issue-6/red/fix-r1-D.red.log`：P3 权重与原始值决胜变异体下 3 条失败 | `.local/issue-6/logs/fix-r1-D.green.log`：恢复后 11 条通过 |
| E / S5 / R31 | `e0-approval.ts` 仅对 reject 改用不抛结构错误的商品卡校验，仍校验 `ai_draft` 与商品一致；返回及落盘 `badge_stage` 取校验结果。`e0-approval.test.ts` 新增 1 条，证明失效卡可驳回、approve 仍抛 `E0_PRODUCT_CARD_INVALID` | `.local/issue-6/red/fix-r1-E.red.log`：1 条失败，reject 抛 `E0_PRODUCT_CARD_INVALID` | `.local/issue-6/logs/fix-r1-E.green.log`：1 条通过 |
| F / S6 / R32 | `fabrication.ts` 扩展 QC 数字前置、品牌 / 同厂来源、素人出片规则；`fabrication.test.ts` 新增 5 条命中与 2 条不误拦用例，既有用例全部保留 | `.local/issue-6/red/fix-r1-F.red.log`：5 条漏拦失败，2 条合规反向用例通过 | `.local/issue-6/logs/fix-r1-F.green.log`：目标文件当时 51 条全部通过 |
| G / S8 / R34 | `check-audience-and-pls.test.ts` 新增 1 条全 P2 对照：明确这是规则结果，输出 `jd.未婚 ← tmall.婚庆`，代表基因为婚庆；原婚庆 → L2 黄金用例不动 | `.local/issue-6/red/fix-r1-G.red.log`：P2 天猫主源权重变异体下 1 条失败，轨迹变为抖音孕产 | `.local/issue-6/logs/fix-r1-G.green.log`：恢复后目标文件当时 33 条全部通过 |
| H / G4 | 全仓确认无引用后，`rules.ts` 删除 `primaryWeight / secondaryWeight / exclusiveWeight`；`check-audience-and-pls.test.ts` 新增 1 条公开配置键断言 | `.local/issue-6/red/fix-r1-H.red.log`：1 条失败，实际多出上述三键 | `.local/issue-6/logs/fix-r1-H.green.log`：1 条通过 |
| I / G7 | `pls.test.ts` 新增 1 条 S1 京东 0.6 权重高区分度用例；`fabrication.test.ts` 新增 QC 12 / 13 字符、素人 8 / 9 字符窗口共 4 条 | `.local/issue-6/red/fix-r1-I.red.log`：权重与两个窗口变异体下 3 条失败，两个超窗反向用例通过 | `.local/issue-6/logs/fix-r1-I.green.log`：恢复后 5 条通过 |
| J / G8 | `pls.test.ts` 新增抖音 high / mid / low 之和不为 1 的 `M1_INPUT_INVALID` 用例；`product-card.test.ts` 新增经营比率为负的 `FABE_OPS_SNAPSHOT_INVALID` 用例 | `.local/issue-6/red/fix-r1-J.red.log`：两个校验分支变异体下 2 条失败，分别表现为未抛错与误判合法 | `.local/issue-6/logs/fix-r1-J.green.log`：恢复校验后 2 条通过；两个生产校验文件无需最终改动 |
| K / G9 | `pls.test.ts` 新增 2 条取整后分档边界，先断言原值 69.5 / 69.2，再断言取整 70 / 69 及高净值 / 中腰编码 | `.local/issue-6/red/fix-r1-K.red.log`：向下取整变异体下 69.5 用例失败，69.2 用例通过 | `.local/issue-6/logs/fix-r1-K.green.log`：恢复四舍五入后 2 条通过 |

B、C、D、G、I、J、K 所补分支在原实现中行为已正确，因此采用“先写正确断言、临时注入对应复核变异体取 RED、恢复后取 GREEN”的测试灵敏度证据；未把变异体留作最终实现。A、E、F、H 为修前实现直接 RED。所有 RED / GREEN 日志均保留，未覆盖。

C 的首次校准日志 `.local/issue-6/red/fix-r1-C-initial.red.log` 另存：阈值用例一度混入其他平台，使无加分基线期望错误；修正为仅京东特征后另取上表正式 RED，首次失败数不计入本轮正式 RED。

### 修单后的公开行为变化

1. M1 最终分严格 `Math.round(min(100, max(0, 原值)))`，负摩擦原值不再返回负分。
2. `reject` 不再要求商品卡结构合法，只保留 `ai_draft` 与商品一致性门禁；返回结果和落盘记录的 `badge_stage` 仍来自商品卡校验函数。`approve` 与 `save_draft` 继续要求商品卡合法。
3. `E0_QC_METRIC` 增加数字及紧随单位后紧跟质检词的分支；`E0_BRAND_ORIGIN` 按 R32 扩展同厂、代工厂、同一家工厂、品牌与同源组合；`E0_FAKE_PHOTO` 增加素人出片。`186g，不易起球`、延续款同源面料、`同一版单号` 保持零违禁。
4. 删除公开规则对象中无引用的 `M1_RULES.genes.primaryWeight / secondaryWeight / exclusiveWeight` 三个死常量；来源权重表数值不变。
5. 未削弱或删除既有断言。E 未发现既有的“商品卡失效时 reject 抛错”用例，因此修改既有期望为 **0 条**；仅新增 R31 配对用例。

### 收口全量门禁

独立退出码汇总见 `.local/issue-6/logs/fix-r1-final-status.log`。

| 命令 | 退出码 | 状态 / 输出摘要 | 日志 |
|---|---:|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | **PASS**；lockfile 为最新，离线完成 | `.local/issue-6/logs/fix-r1-final-install.log` |
| `pnpm typecheck` | 0 | **PASS**；根与 `ao-core` 严格类型检查通过 | `.local/issue-6/logs/fix-r1-final-typecheck.log` |
| `pnpm build` | 0 | **PASS**；TypeScript 构建通过 | `.local/issue-6/logs/fix-r1-final-build.log` |
| `pnpm test` | 0 | **PASS**；26 文件 / 553 用例全部通过，无失败 | `.local/issue-6/logs/fix-r1-final-test.log` |
| `pnpm test:coverage` | 0 | **PASS**；26 文件 / 553 用例全部通过，四项覆盖率均 ≥ 90% | `.local/issue-6/logs/fix-r1-final-coverage.log` |
| `pnpm smoke` | 0 | **PASS**；dist ESM、26 项公开导出、信封与真实 Runtime Store 读写通过 | `.local/issue-6/logs/fix-r1-final-smoke.log` |
| `pnpm check` | 0 | **PASS**；类型、构建、覆盖率与 smoke 组合门禁通过 | `.local/issue-6/logs/fix-r1-final-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | **PASS**；扫描 1947 文件、399 目录、120 符号链接，违规 0，自测通过 | `.local/issue-6/logs/fix-r1-final-boundary.log` |
| `python3 -m compileall -q src tests` | 0 | **PASS**；输出为空 | `.local/issue-6/logs/fix-r1-final-compileall.log` |
| `find . \( -path ./node_modules -o -path ./.git -o -path ./.local/issue-6/review \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' \) -print` | 0 | **PASS**；输出为空，未发现禁止数据文件 | `.local/issue-6/logs/fix-r1-final-datafiles.log` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游 DDA 契约文件；`AO-CORE-07` 仍为 **NOT_PROVED** | — |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.82% | 94.10% | 100% | 99.01% |

### 记录更正（复核建议 G5）

1. 分段 1 与分段 3 的 RED 均属**骨架抛错型** RED，不应表述成所有失败都已完成行为断言核对。
2. 从 `.local/issue-6/red/segment-3-m2.red.log` 复核：总计 94 失败 / 28 通过，其中“M2 输入与依赖校验”参数表的 **12 条**非法 action / 入参组合因骨架统一抛 `E0_INPUT_INVALID` 而巧合通过；这些通过不能证明对应校验分支当时已实现。
3. 修单 M2-F 新增 9 条中，以下 **2 条没有 RED**，在 `.local/issue-6/red/fix-m2-fabrication.red.log` 中即为通过：「合规草案『可机洗、不易起球，通勤耐穿』零违禁」与「大牌同源面料 命中 `E0_BRAND_ORIGIN`」。其余 7 条为断言失败。
4. 本节仅追加更正，不改写分段 1、分段 3 或修单 M2-F 的既有段落。

### 偏差、未验证项与状态

- 实质口径均按 R31–R34 及复核建议执行，无新增规格偏差；未修改 `spec.md`、`review.md`、夹具、Runtime、公开入口、脚本、文档规范或依赖，未执行 Git 命令。
- R13（E1 就绪口径）：**待用户裁定**，本轮未改。
- 独立复核与完整变异测试：**NOT_RUN**；本轮仅有上表针对性变异 RED，不宣称 44 个存活变异体已全部复测或清除。
- RED 时点历史测试文件版本不可由 Git 恢复的问题仍为 **NOT_PROVED**；本轮以保留日志、逐项对照和本披露互证。
- 真实上游业务数据端到端、Git 交付、独立复核与用户产品验收：**NOT_RUN**；本轮工程检查为 **PASS**，不自我宣称验收通过。

## 修单 R2（第 2 轮独立复核发现）

- 日期：2026-12-09。按第 2 轮复核应修 1–6、建议 H1 / H2 / H6 与 `spec.md` §9.6 的 R35–R37 修单；R13（E1 就绪口径）**待用户裁定**，本轮未改。
- 最终改动仅落在 `packages/ao-core/src/m1/pls.ts`、`pls.test.ts` 与 `packages/ao-core/src/m2/fabrication.ts`、`fabrication.test.ts`、`e0-approval.ts`、`e0-approval.test.ts`。净增 30 条用例，全仓由 553 条增至 583 条；未削弱或删除既有断言。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 条目 / 发现 | 修复、改动文件与新增用例 | RED 证据 | GREEN 证据 |
|---|---|---|---|
| A / 应修 1 / R35、H1 | `fabrication.ts` 将 `E0_BRAND_ORIGIN` 恢复为 R29 超集，覆盖代工供应链、代工产线、同源代工；裸 `同厂` 保留且去掉可选后缀。`fabrication.test.ts` 新增 3 条命中与精确 `evidence` 断言 | `.local/issue-6/red/fix-r2-A.red.log`：修前 3 条全部漏拦失败 | `.local/issue-6/logs/fix-r2-A.green.log`：目标文件 65 条全部通过，既有同厂复合词 `evidence` 与零违禁用例均保持通过 |
| B / 应修 5 / R35、H2 | `fabrication.ts` 的数字前置分支改为数字（可含小数点）+ ASCII 字母数字及 `%℃°/²³·` 单位串 + 可选中文单位词 + 至多 2 个非数字字符 + 质检词；词后分支不变。`fabrication.test.ts` 新增中文单位、裸数字与复合 ASCII 单位共 5 条 | `.local/issue-6/red/fix-r2-B.red.log`：3 条中文单位用例失败；裸数字与复合 ASCII 单位 2 条在原实现已命中，作为防回退断言保留 | `.local/issue-6/logs/fix-r2-B.green.log`：目标文件 70 条全部通过；`186g，不易起球` 仍零违禁 |
| C / 应修 6 / H2 | `fabrication.test.ts` 新增 7 条分支与 `evidence` 断言，分别钉住 `代工厂`、`品牌同款`、`同一供应链`、`同源产线`、`同源厂家`、`品牌代工`、`品牌同厂`；生产逻辑无需最终改动 | `.local/issue-6/red/fix-r2-C.red.log`：定向收窄品牌规则的临时变异体下 7 条全部失败 | `.local/issue-6/logs/fix-r2-C.green.log`：还原后 7 条全部通过 |
| D / 应修 2 / R36 | `e0-approval.ts` 的 `validateInput` 对三个动作统一要求 `input.product` 为普通对象，否则抛中文 `E0_INPUT_INVALID` 并点名路径。`e0-approval.test.ts` 新增 null / 数字 / 字符串 / 数组 × 三动作共 12 条，均断言零写入零广播 | `.local/issue-6/red/fix-r2-D.red.log`：修前 12 条全部失败，错误码为商品卡 invalid / 记录不存在等非预期形态 | `.local/issue-6/logs/fix-r2-D.green.log`：目标文件 70 条全部通过 |
| E / 应修 4 / R31 补充 | `e0-approval.test.ts` 将 product_id / skc_id 不一致用例扩展到 reject，净增 2 条；approve / reject 共 4 条均断言 `E0_PRODUCT_MISMATCH`、状态不变、零新增事件；生产守卫无需最终改动 | `.local/issue-6/red/fix-r2-E.red.log`：仅对 reject 移除商品一致守卫的临时变异体下 2 条失败，approve 2 条通过 | `.local/issue-6/logs/fix-r2-E.green.log`：还原后 4 条全部通过 |
| F / 应修 3 | `pls.test.ts` 将来源平台并列用例的 4 条基因倒序插入，期望仍为天猫静态、抖音交易；用例数不变，生产平台决胜逻辑无需最终改动 | `.local/issue-6/red/fix-r2-F.red.log`：移除平台顺序决胜的临时变异体下 1 条失败，实际变为抖音静态、京东交易 | `.local/issue-6/logs/fix-r2-F.green.log`：还原后 1 条通过 |
| G / H6 / R37 | `pls.ts` 的 `compareLabels` 改为逐 Unicode 码点比较；`pls.test.ts` 新增 `U+FFFF` 与 `U+10000` 同显著度并列用例，期望 `U+FFFF` 在前 | `.local/issue-6/red/fix-r2-G.red.log`：UTF-16 码元序下 1 条失败，实际顺序相反 | `.local/issue-6/logs/fix-r2-G.green.log`：目标文件 71 条全部通过 |

C、E、F 属于测试灵敏度补齐，修前生产行为已经正确，因此采用“先写正确断言、临时注入对应复核变异体取断言型 RED、立即还原取 GREEN”的证据方式；变异体均未留在最终实现。A、B、D、G 为修前实现直接 RED。所有 RED / GREEN 日志均保留且未覆盖。

### 修单后的公开行为变化

1. `E0_BRAND_ORIGIN` 的生效判定为 R29 超集：`大牌 / 平替 / 同厂 / 代工厂 / 同一工厂 / 同一家工厂 / 同一产线 / 同一供应链 / 品牌(同款|同源|代工|同厂) / (同源|代工)(供应链|工厂|代工|产线|厂家)` 均拦截。复合词分支置于裸 `同厂` 前，仅用于保留既有完整命中片段，命中集合与 R35 一致；延续款同源面料、`同一版单号` 等合规表述仍零违禁。
2. `E0_QC_METRIC` 保留词后 12 字符内出现数字的分支，并明确数字前置分支的单位串、中文单位词与至多 2 个非数字字符窗口。`10000毫米静水压`、`4级色牢度`、`4级抗起球`、`10000静水压`、`5000g/m²/24h透气率` 均拦截；与词相隔 4 个字符的 `186g，不易起球` 仍不命中。
3. 三个审批动作的 `product` 为 null、数字、字符串或数组时，统一在读写存储前抛 `M2KernelError('E0_INPUT_INVALID')`，中文消息包含 `input.product` 与“普通对象”，零写入零广播；不再泄漏原生错误或误报其他模块错误码。
4. 融合显著度并列的标签改按 Unicode 码点逐位升序，不再使用 UTF-16 码元序；`U+FFFF` 排在 `U+10000` 前。C、E、F 只增强回归保护，不改变公开行为。

### 收口全量门禁

独立退出码汇总见 `.local/issue-6/logs/fix-r2-final-status.log`。

| 命令 | 退出码 | 状态 / 输出摘要 | 日志 |
|---|---:|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | **PASS**；lockfile 为最新，离线完成 | `.local/issue-6/logs/fix-r2-final-install.log` |
| `pnpm typecheck` | 0 | **PASS**；根与 `ao-core` 严格类型检查通过 | `.local/issue-6/logs/fix-r2-final-typecheck.log` |
| `pnpm build` | 0 | **PASS**；TypeScript 构建通过 | `.local/issue-6/logs/fix-r2-final-build.log` |
| `pnpm test` | 0 | **PASS**；26 文件 / 583 用例全部通过 | `.local/issue-6/logs/fix-r2-final-test.log` |
| `pnpm test:coverage` | 0 | **PASS**；26 文件 / 583 用例全部通过，四项覆盖率均 ≥90% | `.local/issue-6/logs/fix-r2-final-coverage.log` |
| `pnpm smoke` | 0 | **PASS**；dist ESM、26 项公开导出、信封与真实 Runtime Store 读写通过 | `.local/issue-6/logs/fix-r2-final-smoke.log` |
| `pnpm check` | 0 | **PASS**；项目组合检查通过 | `.local/issue-6/logs/fix-r2-final-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | **PASS**；扫描 1961 文件、399 目录、120 符号链接，违规 0，自测通过 | `.local/issue-6/logs/fix-r2-final-boundary.log` |
| `python3 -m compileall -q src tests` | 0 | **PASS**；输出为空 | `.local/issue-6/logs/fix-r2-final-compileall.log` |
| `find . \( -path ./node_modules -o -path ./.git -o -path ./.local/issue-6/review \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' \) -print` | 0 | **PASS**；输出为空，未发现禁止数据文件 | `.local/issue-6/logs/fix-r2-final-datafiles.log` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游 DDA 契约文件；`AO-CORE-07` 仍为 **NOT_PROVED** | — |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.92% | 94.13% | 100% | 99.01% |

### 偏差、披露与未验证项

- 无实质规格偏差。品牌规则的分支排列为保留既有完整 `evidence` 作了等价组织，未扩大或收窄 R35 的命中集合；未修改 `spec.md`、`review.md`、夹具、Runtime、公开入口、脚本、文档规范或依赖，未执行 Git 命令。
- R13（E1 就绪口径）：**待用户裁定**，本轮未改。完整变异测试与独立复核：**NOT_RUN**；本轮仅执行上表针对性定向变异 RED，不宣称第 2 轮其余存活变异体已复测或清除。
- RED 时点测试文件的逐字节历史版本仍为 **NOT_PROVED**；以保留日志、逐项对照和本节披露互证。
- 真实上游业务数据端到端、Git 交付与用户产品验收：**NOT_RUN**。本节只记录实现与工程检查结果，不自我宣称独立复核或验收通过。

## 修单 R3（第 3 轮独立复核发现）

- 日期：2026-12-09；档位：修单轮，仅补测试与结果记录，并执行收口全量门禁。
- 本轮改动仅落在 `packages/ao-core/src/m2/fabrication.test.ts`、`packages/ao-core/src/m1/pls.test.ts`、`packages/ao-core/src/m2/e0-approval.test.ts` 与本结果记录。**未改任何生产代码**；`fabrication.ts`、`pls.ts`、`e0-approval.ts` 及其他生产文件均未修改，变异只存在于 `.local/issue-6/mutation-fix-r3/` 隔离副本。
- 新增 9 条用例：A 6 条、B 1 条、D 2 条；C 修改既有 1 条、净增 0。全仓由 583 条增至 592 条，未削弱或删除既有断言，未执行 Git 命令。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 条目 / 发现 | 修复与用例 | 自然 RED / 修前结果 | 隔离副本变异 RED | GREEN |
|---|---|---|---|---|
| A / 应修 N1 | `fabrication.test.ts` 新增 5 条数字前置命中用例并逐条断言 `code` 与精确 `evidence`，覆盖中文单位、单位后隔 1–2 字及 ASCII 单位；新增单位后隔 3 字零违禁用例。既有 `5000g/m²/24h透气率` 用例保留 | 0 条；修前 6 条全过，`.local/issue-6/logs/fix-r3-A-pre.log` | 删除中文单位词组：4 失败 / 2 通过，`.local/issue-6/red/fix-r3-A.mutation.red.log`；清空 ASCII 单位类：1 失败 / 5 通过，`.local/issue-6/red/fix-r3-A-ascii.mutation.red.log`；窗口 2 → 1：1 失败 / 5 通过，`.local/issue-6/red/fix-r3-A-window.mutation.red.log`。均为断言失败 | 6 条全过，`.local/issue-6/logs/fix-r3-A.green.log` |
| B / 建议 K1 | 新增 `与某品牌同源`，断言 `E0_BRAND_ORIGIN` 与 `evidence='品牌同源'` | 0 条；修前 1 条通过，`.local/issue-6/logs/fix-r3-B-pre.log` | 去掉 `品牌同源` 子分支后 1 条失败，`.local/issue-6/red/fix-r3-B.mutation.red.log` | 1 条通过，`.local/issue-6/logs/fix-r3-B.green.log` |
| C / 建议 K2 | 将来源并列用例改为京东、天猫、抖音三方同标签静态贡献，按京东 → 天猫 → 抖音插入；先断言三者四位小数融合值均为 `0.28`，再由冲突轨迹断言来源为平台顺序最前的天猫 | 0 条；修前 1 条通过，`.local/issue-6/logs/fix-r3-C-pre.log` | 取首个插入者时实际为京东、取最后插入者时实际为抖音，各 1 条失败：`.local/issue-6/red/fix-r3-C-first.mutation.red.log`、`.local/issue-6/red/fix-r3-C.mutation.red.log` | 1 条通过，`.local/issue-6/logs/fix-r3-C.green.log` |
| D / 建议 K3 | 新增 approve / reject 各 1 条：记录带 `skc_id`、入参同 `product_id` 但缺省 `skc_id`，均断言 `E0_PRODUCT_MISMATCH`、完整落盘数据不变、`ai_draft` 状态不变且零新增事件 | 0 条；修前 2 条全过，`.local/issue-6/logs/fix-r3-D-pre.log` | 去掉 `skc_id` 一致比较后 2 条失败；approve 错报 `E0_INPUT_F_CHANGED`，reject 未抛预期错误，`.local/issue-6/red/fix-r3-D.mutation.red.log` | 2 条全过，`.local/issue-6/logs/fix-r3-D.green.log` |
| E / 建议 K6 | 在本节“已知限制”补记最终分 `.5` 边界的浮点噪声，并引用 `spec.md` §9.8 R38 的反编造黑名单覆盖边界 | 不适用，纯记录项 | 不适用，纯记录项 | 记录已追加；无产品行为变化 |

上述变异日志均为真实断言失败，不是导入、收集或环境错误；未把修前已通过误记为自然 RED。变异副本保留在 `.local/`，未回写工作树生产文件。

### 收口全量门禁

| 命令 | 退出码 | 状态 / 输出摘要 | 日志 |
|---|---:|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | **PASS**；lockfile 为最新，离线完成 | `.local/issue-6/logs/fix-r3-final-install.log` |
| `pnpm typecheck` | 0 | **PASS**；根与 `ao-core` 严格类型检查通过 | `.local/issue-6/logs/fix-r3-final-typecheck.log` |
| `pnpm build` | 0 | **PASS**；TypeScript 构建通过 | `.local/issue-6/logs/fix-r3-final-build.log` |
| `pnpm test` | 0 | **PASS**；26 文件 / 592 用例全部通过 | `.local/issue-6/logs/fix-r3-final-test.log` |
| `pnpm test:coverage` | 0 | **PASS**；26 文件 / 592 用例全部通过，四项覆盖率均 ≥90% | `.local/issue-6/logs/fix-r3-final-coverage.log` |
| `pnpm smoke` | 0 | **PASS**；dist ESM、26 项公开导出、信封与真实 Runtime Store 读写通过 | `.local/issue-6/logs/fix-r3-final-smoke.log` |
| `pnpm check` | 0 | **PASS**；类型、构建、覆盖率与 smoke 组合门禁通过 | `.local/issue-6/logs/fix-r3-final-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | **PASS**；扫描 2075 文件、399 目录、120 符号链接，违规 0，自测通过 | `.local/issue-6/logs/fix-r3-final-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-6/pycache python3 -m compileall -q src tests` | 0 | **PASS**；输出为空，缓存定向到本地证据目录 | `.local/issue-6/logs/fix-r3-final-compileall.log` |
| `find . \( -path ./node_modules -o -path ./.git -o -path ./.local/issue-6/review \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' \) -print` | 0 | **PASS**；输出为空，未发现禁止数据文件 | `.local/issue-6/logs/fix-r3-final-datafiles.log` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游 DDA 契约文件，MacBook 当前也不在线；`AO-CORE-07` 仍为 **NOT_PROVED** | — |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.92% | 94.23% | 100% | 99.01% |

### 已知限制与确认口径

1. **最终分 `.5` 边界的浮点噪声**：最终分使用 `Math.round`；原值 `13.499999999999996` 的精确数学值为 13.5，实得 13。`spec.md` §6.3 不要求此处增加容差，本轮只记录，不改实现。
2. **反编造黑名单的覆盖边界**：依 `spec.md` §9.8 R38，本 Issue 不再扩充规则。未覆盖的同源类宣称交 #10 在起草提示词中约束并结合真实草案复核；裸 `同厂` 与数字前置窗口存在已列明的误拦边界，数字前置分支仅覆盖规定单位串及至多 2 个非数字字符窗口，相关误拦由人工修订后批准兜底。
3. **R13 用户已确认保持 `valid_review_count >= 30`**（见 `spec.md` §9.7）；本轮未改变 E1 就绪口径。

### 偏差、未验证项与状态

- 无实质规格偏差；未修改 `spec.md`、`review.md`、夹具、Runtime、公开入口、脚本、文档规范或依赖。Python 编译仅增加缓存目录环境变量，检查语义不变。
- 修单后的独立复核：**NOT_RUN**；完整变异测试：**NOT_RUN**。本轮只执行 A–D 所列定向变异，不宣称第 3 轮其他存活变异体已复测或清除。
- 上游 DDA 契约正向检查：**NOT_RUN**；真实上游业务数据端到端、UI、Git 交付与用户产品验收：**NOT_RUN**。
- 本轮工程检查：**PASS**；不自我宣称独立复核或产品验收通过。

## 修单 R4（第 4 轮独立复核发现）

- 日期：2026-12-09；档位：修单轮接续。改动仅落在 `packages/ao-core/src/m2/fabrication.test.ts`、`packages/ao-core/src/m1/pls.test.ts`、`packages/ao-core/src/m2/e0-approval.test.ts` 与本结果记录。**本轮未改任何生产代码**；变异只存在于 `.local/issue-6/mutation-fix-r4/` 隔离副本，每个副本相对候选恰差 1 个生产文件。27 个生产 TypeScript 文件的结束哈希核对全部 OK，见 `.local/issue-6/logs/fix-r4-production-after.check.log`。
- A 新增 38 条、B 恢复 1 条、C 新增 2 条，共净增 41 条；全仓由 592 条增至 633 条。本轮未削弱或删除既有断言，未执行 Git 命令。

### 发现 ↔ 修复 ↔ RED ↔ GREEN 对照

| 条目 / 发现 | 修复与新增用例 | 自然 RED / 修前结果 | 隔离副本变异 RED | GREEN |
|---|---|---|---|---|
| A / 应修 1、N1 残留、建议 L4 | `fabrication.test.ts` 对 R35 全部 18 个中文单位词分别补「单位后隔 1 字 / 2 字」表驱动命中与证据断言，共 36 条；另补 2 条隔 3 字窗口外零违禁用例 | 0 条；修前 38 条全过，`.local/issue-6/logs/fix-r4-A-pre.log` | 22 个变异体中 21 KILLED / 1 SURVIVED；18 个逐词删除体全部 KILLED，详见下表。汇总日志 `.local/issue-6/red/fix-r4-A.mutation.red.log`，机器可读摘要 `.local/issue-6/logs/fix-r4-mutation-summary.json` | 目标文件 115 条全过，`.local/issue-6/logs/fix-r4-A.green.log` |
| B / 应修 2、K2 回退 | `pls.test.ts` 恢复 r3 版两方来源贡献用例为独立 `R4-B`，恢复四位小数并列与原始值不等共 4 条前置断言，并断言静态来源天猫、交易来源抖音；保留 `R3-C` 三方原始值完全相等、用于区分平台顺序与插入顺序的用例 | 0 条；修前恢复的 1 条通过，`.local/issue-6/logs/fix-r4-B-pre.log` | `P37-source-tie-raw-value` 下 `R4-B` 1 条失败、`R3-C` 三方并列 1 条仍通过，证明两条分别钉住「先取四位小数再比较」与「平台顺序而非插入顺序」；`.local/issue-6/red/fix-r4-B.mutation.red.log` | 目标文件 72 条全过，`.local/issue-6/logs/fix-r4-B.green.log` |
| C / 建议 L1（K5） | `e0-approval.test.ts` 新增 2 条：null 原型商品卡在 `save_draft` 下接受、落盘并广播一次；字段相同的类实例抛 `E0_INPUT_INVALID` 且零写入零广播 | 0 条；修前 2 条全过，`.local/issue-6/logs/fix-r4-C-pre.log` | 不接受 null 原型时接受用例 1 条失败、类实例用例通过；去掉原型检查时类实例用例 1 条失败、null 原型用例通过。`.local/issue-6/red/fix-r4-C.mutation.red.log` | 目标文件 74 条全过，`.local/issue-6/logs/fix-r4-C.green.log` |
| D / 记录更正 | 在本节如实更正修单 R3 的断言丢失与 `P37` 回退；不新增用例、不改生产行为 | 不适用 | 由 B 的 `P37` 变异证据闭环 | 更正已追加；无产品行为变化 |

上述有效变异 RED 均为真实断言失败，不是导入、收集、安装或临时目录错误；修前已通过未误记为自然 RED。

### A：18 个中文单位词逐词删除

每行使用只删除该词的独立副本，运行 `R3-A|R4-A` 共 44 条目标用例（其余 71 条跳过）。至少 1 条断言失败即记为 KILLED；「隔 1 / 2 字」均指该词的 `R4-A` 表驱动用例。18 行原始失败明细均在 `.local/issue-6/red/fix-r4-A.mutation.red.log`。

| 单独删除的单位词 | 失败数 | 变红用例 | 判别 |
|---|---:|---|---|
| 毫米水柱 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 毫米 | 4 | `R3-A`「10000毫米的静水压」「10000毫米的水静水压」；`R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 千克 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 公斤 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 千帕 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 兆帕 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 小时 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 分钟 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 摄氏度 | 3 | `R3-A`「30摄氏度色牢度」；`R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 水柱 | 2 | `R4-A` 该词隔 1 / 2 字用例 | KILLED |
| 克 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 级 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 次 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 度 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 米 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 个 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 升 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |
| 帕 | 1 | `R4-A` 该词隔 2 字用例 | KILLED |

单字单位词的隔 1 字用例在对应删除体下仍通过，因为「至多 2 个非数字字符」窗口可以吸收该单位与 1 个隔字；隔 2 字用例均变红，所以 18 个逐词删除体无一存活。

### A：另外 4 个变异体

| 变异体 | 退出码 | 失败 / 通过 | 判别与说明 |
|---|---:|---:|---|
| `毫米水柱` 与 `毫米` 换序 | 0 | 0 / 44 | **SURVIVED**；正则回溯在短分支无法完成整体匹配时仍可选择长分支，目标用例全部通过。本轮未为追求击杀而改生产代码，存活项如实保留并披露 |
| 窗口 `{0,2}` 改为 `{0,1}` | 1 | 19 / 25 | KILLED；`R3-A`「10000毫米的水静水压」与 18 条 `R4-A` 隔 2 字用例失败 |
| 清空 ASCII 单位类 `[a-z0-9%℃°/²³·]*` | 1 | 1 / 43 | KILLED；`R3-A`「10000mbar静水压」失败 |
| 整组删除中文单位词 | 1 | 32 / 12 | KILLED；4 条 `R3-A` 中文单位用例与 28 条 `R4-A` 用例失败 |

### 记录更正（D）

1. 修单 R3 的 C 把原有两方、原始值不等的来源并列用例改写为三方原始值完全相等的用例时，丢了 r3 版的 4 条前置断言，使四位小数并列不再区分「先取整再比较」与「直接比较原始值」，`P37-source-tie-raw-value` 因而由第 3 轮的 KILLED 变为第 4 轮的 SURVIVED。
2. 因此，修单 R3 所记「未削弱或删除既有断言」在这一处**不成立**；本节为追加更正，不改写既有段落。
3. 本轮以独立 `R4-B` 恢复两方用例及其 4 条前置断言，同时保留 `R3-C` 三方用例。`P37` 下前者变红、后者仍通过，既恢复 R24 的四位小数口径，也保留平台顺序与插入顺序的区分。

### 过程披露

- 本轮前半段因派发简报同时要求测试使用系统临时目录、又禁止写工作目录以外而暂停并回报。PM-Agent 随后裁决：测试套件可照常使用 `os.tmpdir()` 并在结束后清理，不得把 `TMPDIR` 定向到 `.local`；「禁写工作目录以外」仅约束人为创建的 diff、探针与笔记等文件，隔离副本一律放 `.local/issue-6/mutation-fix-r4/`。同时将简报误写的 15 个单位词更正为实现与 R35 实际列出的 18 个。按裁决接续，无自行扩范围。
- C 的首次修前运行曾把 `TMPDIR` 定向到仓库内，触发 Runtime 数据路径守卫，属于环境失败；原日志保留为 `.local/issue-6/logs/fix-r4-C-pre.invalid-env.log`，未计入 RED。随后在系统临时目录重跑，2 条均通过。
- 首轮变异运行器在带 `node_modules` 符号链接的副本中使用 `pnpm exec`，导致其尝试安装而未进入测试；对应 `*.invalid-env.log` / `*.invalid-env.json` 仅作过程证据，未计入 RED。改用主工作树已安装的 Vitest 入口后重新执行全部 25 个变异体，得到有效结果 24 KILLED / 1 SURVIVED。
- 测试数据库均由套件在系统临时目录创建并清理；本轮人工创建的脚本、日志与副本均在 `.local/issue-6/`。未修改 `spec.md`、`review.md`、夹具、Runtime、公开入口、脚本、工程规范或依赖。

### 收口全量门禁

独立退出码见 `.local/issue-6/logs/fix-r4-final-status.json`。

| 命令 | 退出码 | 状态 / 输出摘要 | 日志 |
|---|---:|---|---|
| `pnpm install --frozen-lockfile --offline` | 0 | **PASS**；lockfile 为最新，离线完成 | `.local/issue-6/logs/fix-r4-final-install.log` |
| `pnpm typecheck` | 0 | **PASS**；根与 `ao-core` 严格类型检查通过 | `.local/issue-6/logs/fix-r4-final-typecheck.log` |
| `pnpm build` | 0 | **PASS**；TypeScript 构建通过 | `.local/issue-6/logs/fix-r4-final-build.log` |
| `pnpm test` | 0 | **PASS**；26 文件 / 633 用例全部通过 | `.local/issue-6/logs/fix-r4-final-test.log` |
| `pnpm test:coverage` | 0 | **PASS**；26 文件 / 633 用例全部通过，四项覆盖率均 ≥90% | `.local/issue-6/logs/fix-r4-final-coverage.log` |
| `pnpm smoke` | 0 | **PASS**；dist ESM、26 项公开导出、信封与真实 Runtime Store 读写通过 | `.local/issue-6/logs/fix-r4-final-smoke.log` |
| `pnpm check` | 0 | **PASS**；类型、构建、覆盖率与 smoke 组合门禁通过 | `.local/issue-6/logs/fix-r4-final-check.log` |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | **PASS**；扫描 2485 文件、399 目录、120 符号链接，违规 0，自测通过 | `.local/issue-6/logs/fix-r4-final-boundary.log` |
| `PYTHONPYCACHEPREFIX=<仓库根>/.local/issue-6/pycache python3 -m compileall -q src tests` | 0 | **PASS**；输出为空，缓存定向到本地证据目录，检查语义不变 | `.local/issue-6/logs/fix-r4-final-compileall.log` |
| `find . \( -path ./node_modules -o -path ./.git -o -path ./.local/issue-6/review \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' \) -print` | 0 | **PASS**；输出为空，未发现禁止数据文件 | `.local/issue-6/logs/fix-r4-final-datafiles.log` |
| `verify_dda_contract.py` | NOT_RUN | 本机无上游 DDA 契约文件，MacBook 当前不在线；`AO-CORE-07` 仍为 **NOT_PROVED** | — |

### 覆盖率

| 范围 | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| 全部纳管文件 | 97.92% | 94.45% | 100% | 99.01% |

### 偏差、未验证项与状态

- 无实质规格偏差；未改生产代码。A 的换序变异体为唯一存活项，已如实披露，不宣称本轮 25 个定向变异全部被杀。
- 修单后的独立复核：**NOT_RUN**；历史完整变异测试：**NOT_RUN**。本轮只执行上述 25 个定向变异，第 5 轮全量档由 PM-Agent 另行组织。
- 上游 DDA 契约正向检查：**NOT_RUN**；真实上游业务数据端到端、UI、Git 交付与用户产品验收：**NOT_RUN**。
- 本轮工程检查：**PASS**；不自我宣称独立复核或产品验收通过。

## PM-Agent 核验与收口（主会话，2026-12-09）

本节由 PM-Agent（主会话）撰写，不属于实现者记录。各分段与修单里的「修单后独立复核 NOT_RUN」是当时的状态，最新进展以本节为准。

### 独立复核进展

| 轮次 | 日期 | 档位 | 代码级结论 | 整体结论 | 发现与变异 |
|---|---|---|---|---|---|
| 第 1 轮 | 2026-12-09 | 全量 | `FAIL` | `FAIL` | 1 阻断 / 8 应修 / 9 建议；243 个变异体 199 KILLED / 44 SURVIVED |
| 第 2 轮 | 2026-12-09 | 全量（上一轮存在阻断） | `FAIL`（阻断 0） | `FAIL` | 6 应修 / 6 建议；280 个变异体 262 KILLED / 18 SURVIVED |
| 第 3 轮 | 2026-12-09 | 全量（收口前全量） | `FAIL`（阻断 0、无实现缺陷） | `FAIL` | 1 应修 / 8 建议；345 个变异体 311 KILLED / 34 SURVIVED |
| 第 4 轮 | 2026-12-09 | 轻量 | `FAIL`（阻断 0、无实现缺陷） | `FAIL` | 2 应修 / 6 建议；差异重放 31 个变异体 16 KILLED / 15 SURVIVED；复核者建议升档 |
| 第 5 轮 | 2026-12-09 | 全量（覆盖最终候选） | **`PASS`** | `FAIL`（仅因 `AO-CORE-07` 为 `NOT_PROVED`） | 0 阻断 / 0 应修 / 6 建议；386 个变异体（有效 380）348 KILLED / 32 SURVIVED；**变异回退 0** |

第 1–4 轮的阻断与应修均已由修单 R1–R4 闭环（见 [review.md](review.md)）。第 5 轮代码级 `PASS` 覆盖的是本变更的最终代码与测试：其后 PM-Agent 只追加了记录类文字与 `spec.md` 的三处说明，这部分未经独立复核。

### 状态汇总（四项分别报告，针对最终候选）

| 项目 | 状态 | 证据 |
|---|---|---|
| 工程检查 | `PASS`（DDA 契约检查除外） | 下方「PM-Agent 收口门禁」表：26 files / 633 tests；覆盖率 Stmts 97.92 / Branch 94.45 / Funcs 100 / Lines 99.01；`pnpm check` 退出 0；仓库边界检查 0 违规；工作树无数据文件；`dist` 无 `fixtures` 目录、声明文件无 Node 类型 |
| 独立复核 | 代码级 **`PASS`**（第 5 轮全量档）；整体 **`NOT_PROVED`** | 整体结论卡在 `AO-CORE-07`：`verify_dda_contract.py` 在本机为 `NOT_RUN`（本机无上游 DDA 契约文件）。补跑通过前不得写成整体 `PASS` |
| Git 交付 | `NOT_RUN`（按用户指示不在本会话执行） | 用户 2026-12-09 明确：本会话作为工程 Agent「做完后交付 issue 回执就可以了，后面……要交给 PM-Agent 完成」（`spec.md` §9.7）。本会话未提交、未推送、未开 PR、未合并、未关单。候选是分支 `worktree-issue-6-m1-m2-kernel` 工作树上的 26 个未提交文件（1 个已跟踪文件被修改、25 个未跟踪新文件） |
| 产品验收 | `NOT_RUN` | 由用户作出 |
| 口径裁定 | **用户已确认** | 2026-12-09 两次问答：R13 选择「有效评价数 ≥ 30」；其余裁定选择「全部按现裁定」。确认范围是 R1–R38 的现行文字，不含 Git 授权（`spec.md` §9.7） |

### PM-Agent 收口门禁（在最终候选上亲自执行）

| # | 命令 | 退出码 | 输出摘要 | 日志（`.local/issue-6/logs/`） |
|---|---|---:|---|---|
| 1 | `pnpm install --frozen-lockfile --offline` | 0 | 锁文件未变 | `pm-final-install.log` |
| 2 | `pnpm typecheck` | 0 | 根与包级 tsconfig 无诊断 | `pm-final-typecheck.log` |
| 3 | `pnpm build` | 0 | `dist/` 含 `m1/`、`m2/`、`runtime/` 与根模块，**无 `fixtures` 目录** | `pm-final-build.log` |
| 4 | `pnpm test` | 0 | **26 files / 633 tests passed** | `pm-final-test.log` |
| 5 | `pnpm test:coverage` | 0 | **Stmts 97.92 / Branch 94.45 / Funcs 100 / Lines 99.01**；`src/m1` 97.37 / 93.73 / 100 / 98.68，`src/m2` 96.68 / 92.21 / 100 / 97.98 | `pm-final-coverage.log` |
| 6 | `pnpm smoke` | 0 | dist ESM、26 项公开导出、信封与 Runtime Store 真实读写通过 | `pm-final-smoke.log` |
| 7 | `pnpm check` | 0 | typecheck → build → coverage → smoke 串行通过 | `pm-final-check.log` |
| 8 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `PASS`，`scanned_files: 2485`，`violations: 0` | `pm-final-boundary.log` |
| 9 | `python3 -m compileall -q src tests` | 0 | 无输出 | `pm-final-compileall.log` |
| 10 | 数据文件扫描（`*.db / *.sqlite / *.duckdb / *.wal / *.shm / *.csv / *.sql`，排除 `node_modules` 与 `.git`） | 0 | 输出为空 | `pm-final-datafiles.log` |
| 11 | `verify_dda_contract.py --contract <DDA契约JSON路径>` | **NOT_RUN** | 本机（Mac mini）没有上游 DDA 仓库。用户已授权经 SSH 从 MacBook **只读**取回契约文件（`spec.md` §9.7），但已配置的 `macbook` 主机四次连接均超时（22 端口），未能取回。未用任何其他 JSON 顶替 | — |
| 12 | 公开声明扫描（`from 'node:` / `NodeJS.` / `Buffer`） | 0 | `dist/**/*.d.ts` 0 命中 | — |

### 未在本变更处理的建议与风险接受（单独记录，不写成复核 `PASS`）

| # | 内容 | 不在本变更处理的原因 | 残余风险 | 去向 |
|---|---|---|---|---|
| 第 5 轮 N-A | ASCII 单位类的符号成员（`%`、`°`、`·`）没有被用例逐一钉住 | 实现正确，属很窄的测试灵敏度残留；代码级已全量档 `PASS`，不再为此改动已复核的测试文件 | 低：未来重构可能悄悄删掉这些符号而测试不红（只影响极少见的写法） | 后续 Issue 视需要补 3–4 行表驱动用例 |
| 第 5 轮 N-B | `null` 原型 `product` 的用例只覆盖 `save_draft` | 同上 | 低 | 同上 |
| 第 5 轮 N-C | `draft_payload` 与嵌套普通对象的原型检查没有被测试钉住 | 规格已补口径（`spec.md` §10.2） | 低 | 同上 |
| `spec.md` R38 | 反编造黑名单的覆盖边界：未覆盖的同源类宣称、裸「同厂」的误拦、数字前置窗口带来的误拦 | 正则无法穷举同源类宣称；黑名单是第一道拦截，真正的放行门禁是人工审批（R14、R15） | **中**：个别违禁草案要靠人工审核拦下，而不是被自动拦截 | #10 在起草提示词里约束；拿到真实草案后复核 |
| 第 1 轮 G1 | 红灯剔除判定（`spec.md` R4）偏保守：两平台一致、一个偏离时，年龄红灯判 `unsupported`、性别反转判 `proxy` | PRD 状态机的最小确定性实现 | 低：个别实体被判 `proxy` / `unsupported` | #14 真实数据接入后复核 |
| 第 1 轮 G2 | 同字段同规则只报首个命中 | 命中即拦截，明细只用于定位 | 低 | 维持 |
| 第 1 轮 G3、第 2 轮 H3 | 落盘 `rule_version` 与调用方传入的 `ao_rule_version` 可能不一致；最终分取整在 .5 边界受浮点噪声影响 | 阈值是冻结常量，记录值准确；规格不要求容差 | 低 | 维持 |
| 第 1 轮 G4、第 3 轮 K8 | `isPlainObject` / `nonBlank` 等小工具在多个文件各有一份；一处非空断言 | 重构不属本 Issue 范围 | 无 | 后续重构 Issue |
| 第 1–5 轮其余 | 判为等价或非守卫的存活变异体（见 `review.md` 各轮） | 去掉后可观察结果不变，或不属守卫项 | 无 | — |

### 记录补充与更正（PM-Agent）

- **阻断 B1 出自 PM-Agent 的派发失误**：分段 2 简报写了「下界 0 不需要再夹」，与规格 §6.3「截断到 [0, 100]」冲突；实现者照做后 `s_s2_friction` 可返回 −20。第 1 轮复核发现，修单 R1 修正，`spec.md` R33 留档。
- **修单 R1 引入过两处回退**：R32 把反编造规则写成了 R29 的收窄；R31 放宽 `reject` 后对畸形 `product` 报原生错误。两处都出在裁定文本上，第 2 轮复核发现，修单 R2 修正（`spec.md` R35、R36）。
- **第 3 轮复核期间 PM-Agent 写过一次 `spec.md`**：把用户对 R13 的确认追加进规格后，意识到会破坏冻结候选，随即撤回；最终内容与冻结版本逐字节相同。复核期间不应改动候选文件，此后记录类追加一律安排在复核结束之后。
- **修单 R3 的 C 改写既有用例时丢了 R24 的钉住**：第 4 轮复核发现 `P37` 由 KILLED 变 SURVIVED，修单 R4 恢复了两方并列用例。
- **修单 R4 简报有一处约束冲突**：PM-Agent 把给复核者的「禁写 `/tmp`」照搬进修单，且把单位词数误写为 15（实为 18）。实现者停下回报，PM-Agent 裁决（运行测试套件允许使用系统临时目录；隔离副本放 `.local/issue-6/`）后接续完成。该次冲突运行在 `.local/issue-6/tmp/` 留下 6 个空目录，PM-Agent 已清理。
- **§2 的 `AO-M2-04` 措辞**：该条写「`approve / reject` 时……不一致即拒绝批准」，而 R17 与 §10.2 写明 `reject` 不校验快照哈希。以 §10 为准：只有 `approve` 校验；实现与用例一致。§2 原文保留不改。
- **复核者的越界写入**：第 3 轮复核者自述曾在 `/tmp` 下创建 4 个 diff 临时文件并立即删除，超出「唯一可写位置」的约定；不影响候选。
- **主仓并行状态**：截至本节撰写，主仓 `main` 仍为 `de71665`；#7、#8 无人认领，没有并行冲突。本工作树位于主仓的 `.qoder/worktrees/` 下，`.qoder/` 在主仓是未跟踪目录，不纳入提交。
- **候选清单**：26 个文件，见 `.local/issue-6/review/candidate-files.r5.txt`。提交时只暂存清单内的文件，**不要带入 `.qoder/`、`.local/`**；提交前重取 Git 状态证据。

### 下游注意事项（#7 / #9 / #10 / #12–#13）

- **现行生效口径看 `spec.md` §10**（§6 与 §9 各修订节的集中重述），不要只读 §6。
- **M1 入口**：`checkAudienceAndPls(input, deps)`。`full / degraded` 返回 `ok=true`；`proxy` 返回 `ok=false` + `PROXY_SCORE_DISABLED`；`unsupported` 返回 `ok=false` + `UNSUPPORTED_ENTITY`，失败信封的 `data` 仍是完整安检结论（分数与编码恒为 `null`）。#7 的 M3 对 `unsupported` 实体直接拒绝、对 `proxy` 实体禁用跨平台总分。
- **M1 的 PLS 输入**：PRD §3.1 公式所需的特征包与九大抽屉基因**不由内核推导**，由上层适配器按水位（`sensitive` / `seed`）显式喂入；基因到抽屉的分类是上游适配器的职责。缺输入时内核不出分、不编码，并带 `PLS_FEATURES_MISSING` / `PLS_GENE_MISSING`。
- **M1 落盘记录**：`ao_pls_assessment_snapshot`，逻辑主键 `assessment_id`；分数字段用 PRD §5.6 的名字 `s_p3 / s_s1 / s_fric`（工具输出里对应 `cross_platform_scores.s_p3 / s_s1 / s_s2_friction`）；四档都会落盘，`proxy / unsupported` 的分数字段为 `null`。
- **M2 入口**：`validateProductFabeCard`、`checkE0Fabrication`、`draftAndApproveE0`、`getE0Approval`。E1 就绪口径是 `valid_review_count >= 30`（R13，用户已确认），#7 的 M3–M5 请沿用同一字段。
- **#7 查 `E0_NOT_APPROVED`**：`ao_e0_ai_draft_approval` 记录 `data` 的 15 个键见 `spec.md` §6.6；按 `product_id`（必要时加 `skc_id`）找 `approval_status === 'approved'` 的记录即可。`rejected` 记录里的 `badge_stage` 可能来自未经校验的商品卡（R31 补充），不要拿它做放行判断。
- **审批类拒绝不是 7 类 Fail-Closed 码**：以 `M2KernelError` 抛出，#9 的 MCP 层需要把这些 `code` 映射成工具错误；M1 的输入校验同理（`M1KernelError`）。
- **事务必须同步**：`approve / reject` 在同步事务里完成读改写（沿用 #5 的 Runtime Store 约束）。
- **测试支撑数据只能放在 `*.test.ts`**：非测试的辅助模块会进入覆盖率统计与构建产物。

### 交付后的收口顺序

按《工程规范》§4.1 第 4 条与 §8.1，由接手的 PM-Agent 执行：**先补跑 `verify_dda_contract.py` 并把结果记入本文件**（`AO-CORE-07` 由 `NOT_PROVED` 改写）→ 提交推送 → 开 PR（`Refs #6`，不用 `Closes #6`）→ 合入 `main` 并推送 → 三端同步拉齐 → 关闭 Issue #6。按用户 2026-12-09 的指示，这些步骤不在本会话执行（`spec.md` §9.7）。

### 回执交回

- 回执已以评论形式交回 Issue #6（`https://github.com/gadfly-hbo/AO-Workspace/issues/6`），标签保持 `status:review`；见下方「回执记录」。
- 口径裁定：R13 与其余裁定均已获用户确认（`spec.md` §9.7）。
- Git 交付 `NOT_RUN`：按用户指示，核验、提交推送、开 PR、合并、三端同步与关单由 PM-Agent 完成；本会话到回执为止。

### 回执记录

- 2026-12-09：回执评论 `https://github.com/gadfly-hbo/AO-Workspace/issues/6#issuecomment-7548611647`；标签由 `status:in-progress` 切为 `status:review`。
- 交回执前第五次尝试经 SSH 连接 MacBook 仍超时（22 端口），`verify_dda_contract.py` 仍为 `NOT_RUN`；上表第 11 行的「四次」是撰写该表时的次数。
- **连接失败的原因已查明（2026-12-09，只读诊断）**：本机（Mac mini）Tailscale 正常（`100.106.28.2`），到 `100.79.77.14` 的路由走 Tailscale 接口，但 `tailscale status` 显示对端 `macbook-pro`（`100.79.77.14`）为 **offline，最后一次在线是 1 天前**，ping 100% 丢包。即 MacBook 的 Tailscale 客户端当前没有连上 tailnet，不是 SSH 配置或端口问题。
- **用户答复后的更新（2026-12-09，第二次问答）**：
  - 口径裁定：用户选择「全部按现裁定」，R1–R38 全部确认（`spec.md` §9.7）。
  - 交付边界：用户明确本会话作为工程 Agent「交付 issue 回执就可以了，后面……要交给 PM-agent 完成」。本会话到此为止；核验、提交推送、开 PR、合并、三端同步与关单由 PM-Agent 执行。
  - 用户告知 MacBook 在线；按上面的诊断，需要 MacBook 重新连上 Tailscale，或由用户直接在 MacBook 上补跑 `verify_dda_contract.py`。
- **交接给 PM-Agent 的要点**：
  1. 候选 26 个文件在分支 `worktree-issue-6-m1-m2-kernel` 的工作树里（路径见 Issue 评论），未提交；提交时只暂存 `.local/issue-6/review/candidate-files.final.txt` 清单内的文件，不要带入 `.qoder/`、`.local/`。
  2. 先补跑 `verify_dda_contract.py`，把 `AO-CORE-07` 由 `NOT_PROVED` 改写后，再按《工程规范》§4.1 第 4 条与 §8.1 收口。
  3. 第 5 轮全量档代码级 `PASS` 之后，本会话只追加了记录类文字（`result.md` 收口小节、`review.md` 第 5 轮转录、`spec.md` §9.7–§9.8、§10），代码与测试未再改动；这部分追加未经独立复核。

## PM-Agent 最终核验与收口补录（2026-12-09）

- **复跑环境**：独立工作树 `.qoder/worktrees/issue-6-m1-m2-kernel`（分支 `worktree-issue-6-m1-m2-kernel`，基线 `de71665`）。
- **PM-Agent 亲测门禁复跑**：
  - `pnpm check`（`typecheck` → `build` → `test:coverage` → `smoke`）：退出码 `0`，**PASS**（26 files / 633 tests passed；Stmts `97.92%` / Branch `94.45%` / Funcs `100%` / Lines `99.01%`；`dist/` 无 `fixtures/`、`dist/**/*.d.ts` 0 命中 Node 类型；`pnpm smoke` 26 项公开导出与 Runtime Store 读写通过）。
  - `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：退出码 `0`，**PASS**（`scanned_files: 2485`，`violations: 0`，自测 7 类规则全部检出并清理）。
  - `PYTHONPYCACHEPREFIX=.local/issue-6/pycache python3 -m compileall -q src tests`：退出码 `0`，**PASS**。
- **补跑上游 DDA 契约校验（`AO-CORE-07` 闭环）**：
  - 2026-12-09 MacBook（`macbook-pro` / `100.79.77.14`）恢复 Tailscale 在线后，经用户授权通过只读 `scp` 取回 `macbook:/Users/huangbo/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json` 至 `.local/issue-6/domain-data-contract-v1.readonly.json`（不入 Git）。
  - 执行 `PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract .local/issue-6/domain-data-contract-v1.readonly.json`（日志 `.local/issue-6/logs/pm-final-dda-contract.log`）：退出码 `0`，**PASS**（`contract_id: "domain-data-contract"`，`contract_version: "1.0.0"`，`consumption_version: "1.0.0"`，`required_assets: 5`，`available_assets: 18`，`rejection_cases: 5`）。
  - **`AO-CORE-07` 由 `NOT_PROVED` 转为 `PASS`**；本变更三项 AO 固定检查与全部工程门禁均为 **`PASS`**。
- **Git 交付授权**：用户于 2026-12-09 明确授权（「已连上；Git 交付：授权」），由 PM-Agent 按《工程规范》§4.1 第 4 条与 §8.1 执行：仅暂存 26 个候选文件提交 → 推送 → 开 PR（`Refs #6`）→ 合入 `main` → 自动执行三端同步拉齐 → 统一关闭 Issue #6。
- **最终四项状态**：
  - 工程检查：**PASS**（含 `verify_dda_contract.py` 在内全部门禁通过）
  - 独立复核：代码级 **PASS**（第 5 轮全量档；此后仅追加记录类文字，代码与测试未变动）；`AO-CORE-07` 已由 PM-Agent 补跑验证 **PASS**
  - Git 交付：按用户授权执行中（见对应 PR 与 `main` 合并提交）
  - 产品验收：**NOT_RUN**（口径裁定 R1–R38 已确认，最终产品验收由用户作出）
