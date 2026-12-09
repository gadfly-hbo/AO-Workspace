# AO TypeScript 工程底座：Monorepo 骨架、统一返回信封、合成黄金夹具与外部化 Runtime Store

- **change-id**：`ao-core-foundation-ts-monorepo`
- **日期**：2026-12-08
- **关联 Issue**：gadfly-hbo/AO-Workspace#5（Phase 1 · 底座）
- **状态**：已确认（用户 2026-12-08），确认原话见第 0 节。
- **规格锚点**（均已确认冻结）：v2 双模规格书 `docs/prd/ao-workbench-v2-agent-spec.md`（`35dbec0`）§1.3–§1.4、§2.1–§2.2、§2.4–§2.6、§4.3、第 6 章 Phase 1；v1 PRD `docs/prd/ao-workbench-prd-v2.0.md` §1.5、§3.1–§3.7、§5.6–§5.8；工程规范 `docs/engineering-workflow.md` v4.2 §3、§5.1、§6–§7。

## 0. 确认原话与边界

用户原话（本会话，2026-12-08）：

> 读取最新仓库agents.md及开发流程规范
> 领取issue并开发 https://github.com/gadfly-hbo/AO-Workspace/issues/5

- **确认边界**：该确认的生效范围＝Issue #5 正文的目标范围、不做事项与验收标准（规格锚点为上述已冻结章节）。**不含** `git commit` / `git push` / PR / 合并授权，不含其他 Issue。
- 第 5 节各条「PM-Agent 裁定」不在确认原话内：它们是 PM-Agent 依《工程规范》§1「执行依据优先级」对 Issue 正文未写明或与冻结规格书括注不一致之处作出的裁定，已在 Issue #5 认领评论中披露，用户可否决。
- Issue 发布环节的用户逐条确认原话在本地会话材料中无法独立核验，如实记 `NOT_PROVED`；本变更的开工依据是上面这段用户原话。

## 1. 目标与完整可观察结果

建立 AO v2 的 TypeScript 工程底座，为后续 M1–M7 内核（#6–#8）、CLI 与双层 MCP（#9）、Skills 与 Host（#10–#11）、双模前端（#12–#13）提供统一的确定性契约与本地运行态存储，不依赖上游三仓协同。完成后可观察到：

1. 仓库根出现 pnpm workspace 骨架，`packages/ao-core/`（`@ao/core`）可独立 `typecheck` / `build` / 单测；运行时零三方依赖。
2. `@ao/core` 导出统一返回信封 `{ ok, data, error, traceability }`、溯源元包与 7 类 Fail-Closed 错误码；成功与 Fail-Closed 两种形态与规格书 §2.2 的两个 JSON 示例一致。
3. `MOCK-01` ~ `MOCK-07` 纯合成黄金样例以 TypeScript 模块形式落地，覆盖 4 档画像状态、审批前后商品、Q1–Q4 组合与 UV 不足场景，并自带「必须是合成数据」的校验器。
4. `AO Runtime Store` 仓储接口与本地实现：数据库文件路径只由 `AO_RUNTIME_DB_PATH` 注入且必须位于仓库工作树之外；写入持久化、事务全成或全回滚，并在提交后经共享事件总线广播 `runtime.mutated`。
5. AO 三项固定检查在 `node_modules/` 已安装的状态下仍为 `PASS` / 0 违规；全部测试跑完后仓库工作树内没有任何数据库产物。

## 2. 验收条目

| ID | 验收标准 | 对应 Issue #5 验收 |
|---|---|---|
| `AO-BASE-01` | **Monorepo 骨架**：根 `package.json`（私有、ESM、`packageManager` 钉定 pnpm、`engines.node`）、`pnpm-workspace.yaml`、`pnpm-lock.yaml`（全部精确版本）、`tsconfig.base.json`（strict ESM / NodeNext）、`vitest.config.ts` 与 `packages/ao-core/` 初始包结构落地；`pnpm install --frozen-lockfile` 可复现安装；运行时依赖为 0，开发依赖仅 TypeScript、Vitest、覆盖率工具与 Node 类型 | 验收 ① |
| `AO-BASE-02` | **统一返回信封与溯源元包**：成功时 `ok=true`、`error=null`；Fail-Closed 时 `ok=false`、`data` 仅为诊断上下文（没有则为 `null`，绝不填充伪造分数或 `0`）、`error={ code, message, recovery_action }`；两种形态都恒带 `traceability`＝5 项强制键（规格书 §2.2 键名）＋ `ao_code_version`、`executed_at`；任一必填键缺失或空白即构造失败；键顺序确定、对象不可变 | 验收 ② |
| `AO-BASE-03` | **7 类 Fail-Closed 错误码**：7 个错误码的联合类型与常量，逐条携带规格书 §2.6 表的触发模块/工具与标准恢复动作；`INSUFFICIENT_UV_SAMPLE` 的 `recovery_action` 恒为 `DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP`；未知码在类型层与运行时都被拒绝；常量不可被改写 | 验收 ② |
| `AO-BASE-04` | **合成黄金夹具**：`MOCK-01` ~ `MOCK-07` 按 PRD §5.7「合成数据集构造要求」落地（纯 TS 模块，无任何数据文件）；每个夹具带 `synthetic: true` 标记、`expected` 预期标签与合成溯源；业务实体 ID 含 `SYN` 段、显示名称含「合成」；校验器拒绝缺合成标记或含非合成 ID 的对象；夹具不可被改写 | 验收 ② |
| `AO-BASE-05` | **外部化 Runtime Store**：路径只来自 `AO_RUNTIME_DB_PATH`——缺失或空白即显式报错；落在仓库工作树内即拒绝且不写任何文件；支持 `~` 展开与父目录自动创建；表名限定为 PRD §5.6 的 9 张逻辑台账；每条写入必须携带合法溯源元包；CRUD、事务（全成或全回滚）、关闭后重开读取一致均通过；数据库文件及其 `-wal` / `-shm` 只出现在注入路径 | 验收 ③ |
| `AO-BASE-06` | **双模共享事件总线**：写入提交后广播 `runtime.mutated`（`table`、`recordId`、`action`、`summary`、`traceability`）；回滚或写入失败不广播；一个订阅者抛错不影响其他订阅者与写入方；退订后不再收到；关闭存储后不再广播 | 验收 ③ |
| `AO-BASE-07` | **门禁**：`pnpm typecheck` / `pnpm build` / `pnpm test` / `pnpm test:coverage` 全 `PASS`，`packages/ao-core/src` 覆盖率阈值 ≥90%；构建产物可被 Node 以 ESM 直接加载；AO 三项固定检查 `PASS`（`verify_repository_boundary.py` 0 违规，且在 `node_modules/` 已安装后运行）；全部测试跑完后仓库工作树内无 `*.db` / `*.sqlite` / `*.duckdb` / `*.wal` / `*.shm` | 验收 ①③④ |

`AO-BASE-02` ~ `AO-BASE-06` 均须有正向与反向单测（含边界与禁止副作用断言），并留存真实 RED 证据。

## 3. 范围与不做事项

**做**：Issue #5「目标与范围」四项——Monorepo 骨架与 `packages/ao-core/` 初始结构；统一返回信封、5 项强制溯源元包、7 类 Fail-Closed 错误码类型与常量；`MOCK-01` ~ `MOCK-07` 合成夹具；基于 `AO_RUNTIME_DB_PATH` 的 Runtime Store 仓储接口、本地实现与双模共享事件总线。

**不做**（沿用 Issue #5，并补充本变更边界）：

- 不实现 M1–M7 业务算分、门禁判定与审批流逻辑（#6–#8 承接）；夹具只提供输入与预期标签，不实现计算。
- 不实现 AO Config Plane 的阈值配置与审计（各模块 Issue 按需承接）。
- 不修改 `src/ao_workspace/`、`tests/consumer/`、`contracts/`、`docs/`、`AGENTS.md`、`README.md`、`.gitignore`。
- 不导入上游三仓源码，不读取真实 DDA / DKA / DOA 数据。
- 不引入任何 Agent / LLM SDK（Pi SDK、MCP SDK 留待 #9–#11），不 fork 或修改任何三方包。
- 不实现 CLI、MCP Server、Skill、前端。

## 4. 允许修改路径

- 仓库根：`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`tsconfig.base.json`、`vitest.config.ts`、`.npmrc`
- `packages/ao-core/**`
- `openspec/changes/ao-core-foundation-ts-monorepo/**`
- 本地证据（不入 Git）：`.local/issue-5/**`

约束：

- 构建产物、覆盖率报告与缓存只能落在已被 `.gitignore` 忽略的位置（`dist/`、`node_modules/`）或 `.local/` 下，不得新增未忽略的产物目录。
- `.local/` 下除 `.local/issue-5/` 外一律不写（`.local/货渠匹配讨论/` 是用户资料）；`.local/` 内不得出现数据库或原始数据文件。
- `.qoder/` 不读不写不纳入版本管理。

## 5. PM-Agent 裁定（用户可否决）

| # | 事项 | 裁定 | 依据与说明 |
|---|---|---|---|
| R1 | 溯源元包键名 | `traceability` 含 7 个键：5 项强制键 `dda_contract_version`、`dda_snapshot_id`、`doa_contract_version`、`ao_rule_version`、`external_model_version`（顺序固定在前），追加 `ao_code_version`、`executed_at` | 5 个强制键名取自冻结规格书 §2.2 与 PRD §1.5 / §5.8；Issue #5 括注的「代码版本、执行时间戳」与 `AGENTS.md` 硬约束 6（须记录代码版本）一致，作为追加键保留，两边都不丢。PRD §3.5 的 Manifest JSON Schema 未设 `additionalProperties: false`，追加键不破坏其兼容 |
| R2 | 信封第 4 字段名 | `traceability` | 冻结规格书 §2.2 的键名；Issue 正文的 `trace` 按简写理解 |
| R3 | Runtime Store 本地实现 | Node 内置 `node:sqlite`（`DatabaseSync`），封装在可替换的仓储接口之后；`engines.node` 为 `>=22.13.0` | 零三方依赖；原生支持事务与跨进程读写，契合规格书 §2.1「事务落盘」与变量名 `AO_RUNTIME_DB_PATH`（示例 `runtime.db`）。PRD §5.6 标题要求「无 DDL 脚本」，建表以代码完成，仓库内不出现 `.sql`。已知事实：Node 22.x 首次使用会打印 `ExperimentalWarning`（非失败），Node 24 无告警 |
| R4 | 台账注册表 | Runtime Store 只接受 PRD §5.6 的 9 张逻辑台账名及其逻辑主键：`ao_pls_assessment_snapshot#assessment_id`、`ao_e0_ai_draft_approval#approval_id`、`ao_map_soft_override_audit#override_id`、`ao_assortment_plan#plan_id`、`ao_content_work_order#work_order_code`、`ao_e1_benefit_evolution#evolution_id`、`ao_transfer_allocation_ledger#ledger_id`、`ao_model_deviation_report#report_id`、`ao_config_rule_audit#config_audit_id` | 防止 #6–#8 各自定义表名造成口径漂移，并阻止写入台账以外的任意表 |
| R5 | `recovery_action` 取值 | `INSUFFICIENT_UV_SAMPLE` 用冻结值 `DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP`；其余 6 个码的 `recovery_action` 为 PM 依 §2.6「标准恢复动作」文字派生的机器码（见 `packages/ao-core` 常量表），属派生命名 | 规格书只对 UV 一例给出机器码；其余需要机器可读的码供 Skills（#10）分派恢复流程。派生码后续 Issue 可调整，调整须同步本表 |
| R6 | 工具链与依赖 | pnpm workspace；开发依赖全部精确版本：`typescript@7.0.2`、`vitest@5.1.2`、`@vitest/coverage-v8@5.1.2`、`@types/node`（主版本与开发运行时对齐）；运行时依赖 0 | 出网核对：仅在安装期访问 `https://registry.npmjs.org/` 拉取包元数据与 tarball；`tsc` 与 Vitest 无遥测；pnpm 的自身更新检查（会联网查询新版本）用 `.npmrc` 的 `update-notifier=false` 关闭。预探针（2026-12-08，仓库外临时目录）显示该依赖集合下仓库边界扫描 0 违规 |
| R7 | 覆盖率阈值 | `packages/ao-core/src`（不含夹具与测试文件）行 / 语句 / 分支 / 函数阈值均 ≥90%，纳入 `pnpm test:coverage` | 规格书第 6 章 Phase 1 退出门槛；本底座先立门，后续 Issue 继承 |
| R8 | 夹具比例字段单位 | `*_ratio` / `*_rate` 一律为 0–1 小数（如 `female_ratio: 0.62`、`size_completeness_rate: 0.45`），PRD 中的 pp 阈值按「差值 × 100」理解；金额为元，人数 / 件数为整数 | 与 PRD §3.1 公式中的 p（0–1）及冻结入参 `proposed_discount=0.70` 一致；契约未规定单位，先固定口径供 #6–#8 遵循 |
| R9 | 夹具落位 | `packages/ao-core/src/fixtures/`，属于测试支撑代码：不从 `@ao/core` 主入口导出、不进入 `dist`，但纳入 typecheck | 合成样例不应随生产构建产物分发；#6–#8 的测试按相对路径引用 |
| R10 | 事件语义 | `action` 取 `insert` / `update` / `delete`；`summary` 由写入方给出，缺省为 `${action} ${table}:${recordId}`；总线为进程内广播 | 载荷字段取自规格书 §4.3；跨进程与双模前端的实时同步由 Phase 4 的 SSE 层负责，不在本变更范围 |
| R11 | 版本常量来源 | `ao_code_version` 取 `@ao/core` 包版本（常量与 `package.json` 版本做漂移断言）；`ao_rule_version` 默认 `ao-rules-v2.0.0`；`external_model_version` 无外部模型时显式为 `"N/A"`；上游三版本（DDA 契约、快照、DOA 契约）**没有默认值**，必须由调用方显式传入 | 默认值只允许出现在 AO 自有项；上游溯源缺失即构造失败，符合「缺失不得用占位伪装」 |

## 6. 关键边界

1. 真实业务数据不出网、不入 Git：夹具与测试只用合成数据；测试产生的数据库文件只写 `os.tmpdir()` 并在用例结束后清理。
2. `AO_RUNTIME_DB_PATH` 未配置时不得回退到任何默认路径；解析后的路径若位于仓库工作树内（以模块所在仓库根与当前工作目录所在仓库根两者判定）必须拒绝。
3. Fail-Closed 信封的 `data` 只承载诊断上下文；`traceability` 与错误码常量不可被运行时改写。
4. 源码不写死本机绝对路径；上游 DDA 契约路径只经 `--contract` / `DDA_CONTRACT_PATH` 注入。
5. 新增依赖后必须重跑 `verify_repository_boundary.py`（该检查递归扫描包括 `node_modules/` 在内的整个工作树）。
6. 不执行任何未经授权的 Git 写操作；不改动授权路径以外的文件。

## 7. 检查计划

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage
pnpm smoke
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <DDA契约JSON路径>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
find . \( -path ./node_modules -o -path ./.git \) -prune -o \( -name '*.db' -o -name '*.sqlite' -o -name '*.duckdb' -o -name '*.wal' -o -name '*.shm' \) -print
git status --short
```

- `pnpm smoke`：以 Node ESM 直接加载 `packages/ao-core/dist/index.js` 并核对公开导出。
- 最后两条：前一条输出必须为空（工作树无数据库产物）；后一条只应出现本变更的文件。
- 本仓库无云端 CI，以上命令在本地执行，`result.md` 记录命令、退出码与输出摘要。

## 8. 未决问题与后续事项

- `AGENTS.md` 与 `docs/engineering-workflow.md` 的「固定验证」尚未列入 TypeScript 门禁命令，且 `.gitignore` 未忽略 `.qoder/`；两者都不在本 Issue 允许路径，合并后另行按小改动处理。
- R5 的 6 个派生 `recovery_action` 码与 R8 的单位口径需在 #6–#10 实施时复核；若用户否决，按范围修订另起版本节。
- `node:sqlite` 在 Node 22.x 打印实验性告警；若后续要求无告警输出，需用户裁定是否更换实现。

## 9. PM-Agent 裁定修订记录（不改写 §5 原表；用户可否决）

### 9.1 R6 修订：pnpm 自有设置的落点（2026-12-08，分段 A 实施后）

- **起因**：分段 A 实施时发现 pnpm 12.6.0 不从 `.npmrc` 读取 pnpm 自有设置，R6 原文「用 `.npmrc` 的 `update-notifier=false` 关闭」在 pnpm 12 下不成立。
- **对照实测**（PM-Agent 于 2026-12-08 在仓库外临时目录用隔离状态目录 `XDG_STATE_HOME` 执行，未改动本机 pnpm 状态文件；探针目录用后已删）：
  - `pnpm add` 且未做任何配置 → 打印「Update available!」并写入 `pnpm-state.json` 的检查时间；
  - 仅在 `.npmrc` 写 `update-notifier=false` → 仍打印提示；
  - 在 `pnpm-workspace.yaml` 写 `updateNotifier: false` → 不打印提示，且未写入检查时间（未发起检查）；
  - `pnpm add -D left-pad`：仅在 `.npmrc` 写 `save-exact=true` → 存为 `^1.3.0`；在 `pnpm-workspace.yaml` 写 `saveExact: true` → 存为 `1.3.0`。
- **修订后的口径**：`saveExact: true` 与 `updateNotifier: false` 统一写在 `pnpm-workspace.yaml`（单一事实源）；删除不生效的 `.npmrc`。§4 允许修改路径中的 `.npmrc` 自此不再使用。
- **出网结论更新**：pnpm 自身更新检查已关闭，由上述正样本对照证明；安装期出网仅剩 `https://registry.npmjs.org/` 的包元数据与 tarball。

### 9.2 补充裁定（2026-12-08，分段 B 主会话逐文件核对后；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R12 | `AO_RUNTIME_DB_PATH` 的相对路径 | 只接受绝对路径或以 `~` 开头的路径；相对路径显式报错，不按当前目录解析 | 相对路径随启动目录漂移，属于歧义输入；按「歧义即报错」处理 |
| R13 | 黄金夹具只钉可推导的结论 | 夹具 `expected` 只保留能由冻结阈值或夹具数据直接推出的结论；依赖尚未实现算法的数值（M4 补位选中清单、M7 路径 A 匹配分 / 优先级 / 分货比例、跨店调拨建议件数）不钉，留给 #7 / #8 定公式后补 | 现在钉死等于用无依据的数绑住后续 Issue 的算法 |
| R14 | M5 槽位顺序的记号 | `fabe_slot_order_by_channel` 统一用规范槽位记号（`B` / `E` / `F/A` / `A` / `F` / `P`）；线下门店同为 `B → F/A → E → P`；PRD 第 3.5 节表格里的展示写法（如「口语 B」「F/A 导览」「现场 E」）另放展示映射，逐字保留 | 机器记号需跨渠道统一，展示文案不应混进顺序数据 |
| R15 | Manifest 的 `prompt_discount_floor` 语义 | 表示折扣红线（默认 `0.70`），不是本次实际折扣 | PRD §1.3 合法示例中该字段为 `0.70`，实际折扣是另一字段 |
| R16 | `unsupported` 的跨平台分标记 | `cross_platform_scores_allowed` 对 `proxy` 与 `unsupported` 均为 `false` | 规格书 §2.5 工具 1 的 `cross_platform_scores` 注明「proxy 与 unsupported 状态下严格为 null」；分段 B 简报写成「仅 proxy 为 false」是主会话笔误 |
| R17 | 构建配置的 Node 类型 | `packages/ao-core/tsconfig.build.json` 的 `types` 由 `[]` 改为 `["node"]`（引入 `node:sqlite` 等内置模块后必需）；公开的 `dist/*.d.ts` 不得出现 `node:` 模块导入、`NodeJS.` 或 `Buffer` | 实测 `types: []` 下 `node:*` 导入报 TS2591；同时保证消费方不装 `@types/node` 也能使用类型 |

### 9.3 第 1 轮独立复核后的修订（2026-12-08；见 [review.md](review.md) 第 1 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R18 | 仓库内路径判定的大小写 | 目标路径的最深存在祖先与各仓库根都先经 `fs.realpathSync.native` 取规范路径、再做 NFC 规范化后比较；回归用例按文件系统是否大小写敏感做探针后条件执行 | 第 1 轮阻断 B1：JS 版 `fs.realpathSync` 不还原大小写，macOS 大小写不敏感卷上小写路径可绕过拒绝（PM-Agent 已亲手复现） |
| R19 | 额外仓库根的语义 | 公开选项改为 `extraRepoRoots`（追加到自动发现的仓库根之后），取消可整体替换的 `repoRoots`；不提供关闭守卫的入口 | 第 1 轮应修 S1：替换语义下传空数组即可关掉守卫，且测试与冒烟都这样用，易被后续 Issue 照抄 |
| R20 | 事务回调必须同步 | `transaction()` 的回调只允许同步返回；返回 Promise / thenable 时运行时回滚并显式报错，类型层尽量直接拒绝 | 第 1 轮建议 G1：async 回调会出现「前半段已提交、后半段报事务已关闭」 |
| R21 | 事件总线入口校验 | `publish()` 校验事件形状（表名在注册表内、`action` 合法、`recordId` / `summary` 非空、溯源 7 键非空），非法即抛带 `code` 的错误；`createRuntimeMutatedEvent` 一并从主入口导出 | 第 1 轮建议 G2：总线是公开导出，Phase 4 SSE 层会转发其事件 |
| R22 | 事务状态自持 | 回滚判断不再依赖 `DatabaseSync.isTransaction`（该属性在更高的 22.x 补丁版本才加入），改用存储自身的事务状态 | 第 1 轮应修 S4：低版本下会静默不回滚。`engines.node` 下界 `>=22.13.0` 保留，依据是 `node:sqlite` 自 22.13.0 起无需开关；本机实测为 22.23.3 与 24.21.0，22.13.0 未实测 |
| R23 | MOCK-06 的 `new_positive_terms` | 从 `expected` 移除，买家高频词只作为输入数据保留 | 第 1 轮建议 G3：夹具里没有可推导「新增」的基线，与 R13 不一致 |

**更正与补充说明**

- §0 称第 5 节各裁定「已在 Issue #5 认领评论中披露」不准确：认领评论当时只披露了 R1 / R2 / R3 / R8。其余裁定由 PM-Agent 于 2026-12-08 在 Issue #5 追加评论披露；所有 PM 裁定至今未经用户显式确认，用户可否决。
- §4 允许修改路径补充根目录 `tsconfig.json`（Issue 正文「根目录 TS/pnpm 配置文件」已覆盖，此处补齐清单）。
- `result.md` 中出现过的本机绝对路径改为占位符（复核建议 G4）；第 1 轮复核指出的记录出入在 `result.md` 的「复核更正」小节显式更正，不悄悄改写。

### 9.4 第 2 轮独立复核后的修订（2026-12-09；见 [review.md](review.md) 第 2 轮；用户可否决）

| # | 事项 | 裁定 | 依据 |
|---|---|---|---|
| R24 | 事件总线的归属 | 存储只在「总线是自己创建的」时才在 `close()` 里关闭它；经 `bus` 选项注入的总线不由存储关闭，由注入方负责生命周期。`AO-BASE-06`「关闭存储后不再广播」仍成立——已关闭的存储不能写入，自然不会广播 | 第 2 轮应修 Y3：注入的共享总线被某个实例关闭后，其它实例写入成功但事件静默丢失 |
| R25 | async 事务回调的善后 | 检测到回调返回 Promise / thenable 时，除回滚并报错外，给该 Promise 挂一个空的拒绝处理，避免其后续以未处理拒绝终止进程 | 第 2 轮建议 J1 |
| R26 | 事件 `type` 字段 | `publish()` 同时校验 `type === 'runtime.mutated'` | 第 2 轮建议 J8：`type` 是事件形状的一部分（R21 的补齐） |

### 9.5 用户确认记录（2026-12-09）

- **口径裁定已获用户确认**：就「实施中定的 26 条口径裁定（见 `spec.md` §5、§9）是否确认」这一问，用户选择「**全部按现裁定 (Recommended)**」（2026-12-09，选项问答）。**确认范围**：§5 的 R1–R11 与 §9.1–§9.4 的 R12–R26 的现行文字；**不包含** `git commit` / `git push` / PR / 合并授权，不包含其它 Issue。§0 与 §9 各处「用户可否决」「未经用户显式确认」的表述自此以本条为准。
- **Git 交付未获授权**：同次问答中，就「Git 交付授权到哪一步」，用户原话：「你自己看下开发流程规范，你有关单的权限吗？你做完后交回issue回执就可以了」。该答复没有给出 `git commit` / `git push` / 合并的明确授权；PM-Agent 据此**不提交、不推送、不合并、不关单**，只交回回执。关单权限与顺序以《工程规范》§4.1 第 4 条、§8、§8.1 为准：由 PM-Agent 在回执核验通过、合入 `main` 并推送、三端同步拉齐之后统一关闭。
