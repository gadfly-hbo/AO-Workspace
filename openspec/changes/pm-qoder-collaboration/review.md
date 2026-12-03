# review · pm-qoder-collaboration

独立复核记录 · 复核者：SDD·TDD 独立复核者（未参与候选任何部分）· 全程只读

## 复核范围与档位

- 冻结基准 SHA：`bce2fff`（＝当前 HEAD，`git rev-parse HEAD` 核对为 `bce2fff767e80e3f4506f1e0a00d923e88a4d864`）
- 候选＝HEAD 之上的工作区修改（未提交）：`AGENTS.md`、`README.md`、`docs/engineering-workflow.md` 三份修改，及未跟踪 `openspec/changes/pm-qoder-collaboration/`（spec.md、result.md）
- 复核档位：**首轮全量档**
- 不适用项（如实记录，不记 PASS）：
  - **变异测试：不适用**（纯文档变更，无可变异实现代码，无会因实现被改坏而失败的测试；未临时造测试）
  - **结构核验脚本 `foundation/tests/verify_*.py`：不适用**（无 DDL／数据变更；其默认写入已跟踪 `docs/` 报告，运行会越界，故未运行）
- 适用检查：`git diff` 范围核对、Markdown 相对链接与锚点解析、UTF-8 校验、result.md 每条验证证据独立复现、专项检查（§5.3）、状态词核对
- 证据位置：`.local/pm-qoder-collaboration-review/`（diff-*.txt、check_links.py、link-check-output.txt、evidence-log.md）

## 预期清单（在打开三份文档正文之前，仅从 spec.md 的 AC-1～AC-6 与「完整可观察结果」导出）

| 编号 | 预期（可核对断言） | 来源 |
| --- | --- | --- |
| E-1 | AGENTS.md 存在「Agent 分工与路由」节（由「子代理路由」改名），写明：执行 Agent＝Qoder 本体、不再路由 `SDD·TDD 实现者`；独立复核＝Qoder 的 `SDD·TDD 独立复核者`、Qoder 完成后调用；PM Agent 不代为实现、不自我复核、写入范围限文档路径 | AC-1 / 可观察结果 1 |
| E-2 | 规范 §2 角色表含 PM Agent 行；执行 Agent 默认 Qoder 本体；独立复核 Agent 指定为 `SDD·TDD 独立复核者` | AC-2 |
| E-3 | 规范 §2「用户直连模式」段被替换为 PM 协作模式，含工单载体（openspec spec ＋任务目标执行清单）与 GitHub Issue 定位（可选、非开工前提） | AC-2 / 可观察结果 2 |
| E-4 | 规范 §12 裁剪表「用户直连模式」行改为 PM 协作模式，与 §2 一致，合并授权规则保留；不再出现与 §2 矛盾的「用户直连模式保留」 | AC-3 / 可观察结果 3 |
| E-5 | README 删除过期进度与「目录占位」状态描述；入口链接指向 AGENTS.md、规范、建设方案；声明进度以 AGENTS.md 为唯一来源 | AC-4 / 可观察结果 4 |
| E-6 | 三份文件 Markdown 相对链接与锚点在仓库内可解析；UTF-8 编码无乱码 | AC-5 |
| E-7 | diff 范围受控：规范仅 §2 全节与 §12 表格单行变化；AGENTS.md 仅路由节变化；README 整体重写；三份文件其余内容逐字一致 | AC-6 / 可观察结果 5 |
| E-8 | 改动不越出允许修改路径四条；不触碰 data/、foundation/、control/ | 允许修改路径 / 关键边界 |
| E-9 | 确认门真实性：spec 状态行须记「已确认（用户＋日期）」并附用户确认原话，且确认早于实现；缺确认记录即停 | 全局 SDD 硬门 / spec 任务项 2 / 规范 §5.2-1、§4.5 |
| E-10 | result.md 每条验证证据可独立复现；NOT_RUN 项确实未跑；不适用/未跑项不得写成 PASS | 状态词核对 |

## 实际命令与结果

| 命令 | 结果 |
| --- | --- |
| `git rev-parse HEAD` | `bce2fff767e80e3f4506f1e0a00d923e88a4d864`（基准一致） |
| `git diff --name-only` | 仅 `AGENTS.md`、`README.md`、`docs/engineering-workflow.md` |
| `git diff --cached --stat` | 空（无 staged） |
| `git log --oneline -1` | `bce2fff`（无新提交，Git NOT_RUN 属实） |
| `git status --short \| grep foundation/\|control/\|data/` | NONE（未触碰硬约束路径） |
| `git diff -- AGENTS.md` | 单 hunk `@@ -47,9 +47,10 @@`，仅路由节；末行「子代理开工前先读…」为未改上下文行 |
| `git diff -- docs/engineering-workflow.md` | 两 hunk：`@@ -18,14 +18,15 @@`（§2，§3 标题 line31 为上下文）、`@@ -353,6 +354,6 @@`（§12 单行） |
| `git diff -- README.md` | 单 hunk `@@ -1,30 +1,30 @@` 整体重写 |
| `python3 .local/.../check_links.py` | UTF8-OK ×5；链接锚点 **BAD_COUNT=0**（含新锚点 `#2-角色与分工`、README 三入口、AGENTS.md 既有锚点） |
| `diff -q` 修订稿 vs 仓库（四份） | **四份全 MATCH**；修订稿 openspec 仅含 spec.md（无 result.md） |
| `git check-ignore -v` | `docs/.DS_Store`←`.gitignore:151:!docs/**`；`skills/.DS_Store`←`.gitignore:157:!skills/**`（负向规则重新纳入，未被忽略）；修订稿目录与 openspec spec.md 无匹配（未被忽略） |
| `grep 确认 spec.md/result.md` | spec.md:3「待用户确认」；无「已确认（用户＋日期）」状态行、无确认原话；result.md:7,14 声称已确认但无原话/日期/证据 |

## AC-1～AC-6 逐项结论（内容核对）

| AC | 结论 | 证据 |
| --- | --- | --- |
| AC-1 | **PASS** | AGENTS.md:50「## Agent 分工与路由」；:52 PM Agent 不代为实现/不自我复核/写入限文档路径；:53 执行 Agent＝Qoder 本体、不再路由 `SDD·TDD 实现者`；:54 独立复核＝Qoder 的 `SDD·TDD 独立复核者`、Qoder 完成后调用。E-1 全中 |
| AC-2 | **PASS** | engineering-workflow.md §2 角色表新增 PM Agent 行（:22）；执行 Agent（Qoder）默认 Qoder 本体、不经过 `SDD·TDD 实现者`（:23）；独立复核 Agent＝`SDD·TDD 独立复核者`（:24）；:27「本仓库采用 PM 协作模式」含工单载体＝openspec spec＋任务目标执行清单、GitHub Issue 可选非开工前提。E-2/E-3 全中 |
| AC-3 | **PASS** | engineering-workflow.md:357 §12 单行改为「用户直连改为[第 2 节](#2-角色与分工)的 PM 协作模式…；合并授权规则保留」，与 §2 一致，合并授权规则保留。E-4 全中 |
| AC-4 | **PASS** | README 删除「初始化阶段」过期进度、删除「当前进度说明」节、目录表由三列（含「目录占位」状态）改两列；新增「入口」三条链接（AGENTS.md / 规范 / 建设方案）；:11「当前进度以 AGENTS.md 为唯一来源，本文件不另维护进度状态」。E-5 全中 |
| AC-5 | **PASS** | check_links.py：三文件全部相对链接与锚点可解析，BAD_COUNT=0；新锚点 `#2-角色与分工` 对 §2 标题（line17）一致；UTF8-OK ×5。E-6 全中 |
| AC-6 | **PASS** | git diff：规范仅 §2 全节＋§12 单行（两 hunk，均在声明区域，§3 标题为上下文）；AGENTS.md 仅路由节（单 hunk）；README 整体重写（单 hunk）；无其他跟踪文件改动。E-7 全中 |

补充：E-8（允许修改路径）对**跟踪文件**成立——仅 3 个声明文件被改，未触碰 data/foundation/control。但工作区存在**范围外未跟踪文件**（见应修-1、建议-2）。

AC-7（独立复核机制）：**PASS（机制满足）**——本复核由 `SDD·TDD 独立复核者` 在独立上下文执行，结论记录于本 `review.md`，实际结果记录于 `result.md`，符合 openspec/README.md:29「修改工程规范本身需要独立复核」。注意：AC-7 满足指「复核已做并记录」，不代表变更工程完成；本复核结论为 FAIL（见下）。

## 分级发现

### 阻断（BLOCKER）

- **B-1 确认门未守住：spec 无有效用户确认记录，且实现已先落地**
  - `openspec/changes/pm-qoder-collaboration/spec.md:3` 状态行＝「待用户确认」，全文无「已确认（用户＋日期）」、无用户确认原话。
  - `spec.md:9`「背景（用户已确认的决定）」仅是 2026-12-03 的**方向决定**（PM/Qoder 分工），非对本 spec v0.1 与三份修订稿的确认；`spec.md:76` 任务项 2「用户确认修订稿」未标完成。
  - `result.md:7`「用户确认修订稿后」、`result.md:14`「本变更规格（v0.1，用户已确认）」——无原话、无日期、无证据，且与 spec 状态行**直接矛盾**。
  - 三份修订稿已覆盖落位（result.md:3「已落地」），即**实现先写好、确认记录缺失**。
  - 违反：全局 SDD 硬门第 1 条「spec 状态行必须记『已确认（用户＋日期）』并附确认原话…缺确认记录即停」「实现先写好、确认只挡提交，同样算没守住门」；本 spec 任务项 2；规范 §4.5（engineering-workflow.md:103「随同提交用户确认」）、§5.2 工程完成条件 1（engineering-workflow.md:156「当前规格与已确认验收一致」）。
  - 本变更跨 3 个文件（>2），按全局「小改动不走 SDD+TDD」第 3 条**不享受小改动免确认门**，须走全流程确认门。
  - 影响：变更不满足工程完成条件，不得据此交付/提交。**澄清路径**：取得用户对 spec v0.1＋修订稿的显式确认，在 spec 状态行补「已确认（用户＋日期）」并附确认原话（连边界完整引用），同步纠正 result.md 的失实陈述；确认须早于把实现视为已授权。仅凭 result.md 作者自述不能 clears 此门。

### 应修（SHOULD-FIX）

- **S-1 范围外未跟踪目录须在任何提交前排除或删除**
  - `Audience Operation Workspace/revision-pm-qoder-collaboration/`（4 文件：AGENTS.md、README.md、docs/engineering-workflow.md、openspec/changes/pm-qoder-collaboration/spec.md）不在 spec 允许修改路径四条内，且 `git check-ignore` 无匹配（**未被忽略**），`git add -A` 会将其纳入仓库。
  - `result.md:7` 已自述其为「起草过程产物」。
  - 影响：若被提交即违反 AC-6/E-8 范围受控与「不做事项（范围外）」。当前未跟踪、Git NOT_RUN，尚未进入仓库，故定为应修而非阻断；**提交前必须排除或删除**，否则升级为阻断。

### 建议（SUGGESTION）

- **G-1 AGENTS.md:56「子代理开工前先读本文件与工程规范」措辞**（疑点 4 裁定）
  - 新分工下执行＝Qoder 本体（非子代理），独立复核者仍是子代理。该句对**复核子代理**仍字面成立，但未显式覆盖 Qoder 本体，指代范围偏窄。
  - 非缺陷、不阻断：建议改为「各 Agent（含 Qoder 本体与复核子代理）开工前先读本文件与工程规范」以消除歧义。属可选润色。
- **G-2 macOS 垃圾文件未被有效忽略**
  - `docs/.DS_Store`、`skills/.DS_Store` 因 `.gitignore:151 !docs/**`、`:157 !skills/**` 负向规则被重新纳入，git status 显示为未跟踪。非本变更内容引入，属提交卫生：提交前确保排除（不在允许路径内）。

## 专项检查（规范 §5.3 + 复核指令）

| 检查项 | 结论 | 依据 |
| --- | --- | --- |
| 数据边界与外部依赖 | PASS | 纯文档，无新增依赖、无出网路径；diff 与 spec/result 全文无真实样本/业务数值；未触碰 data/foundation/control |
| 是否重复已有能力 | PASS | 仅重写既有角色定义，未另立重复能力；README 改为指向 AGENTS.md 单源，减少进度重复（AGENTS.md 与 §4.6 进度双写收编属 spec 明示「不做事项」，留后续） |
| 隐藏副作用 | PASS（运行面）| 无代码/无写入/无运行期副作用；唯一隐患为范围外未跟踪文件可能混入提交（见 S-1/G-2） |
| 状态词是否真实 | **FAIL** | result.md 验证证据 1～4 PASS 均可独立复现为真、5 不适用、6/7 NOT_RUN 属实，无虚假 PASS；但「用户已确认」（result.md:7,14）失实且与 spec 矛盾（见 B-1） |
| 确认门真实性 | **FAIL** | spec 状态「待用户确认」、无「已确认（用户＋日期）」＋原话、实现已先落地（见 B-1）。无 UI 变更，Demo 门不适用 |
| 表结构零漂移 / 来源值域单一权威 / 真实数据边界 | 不适用 | 无 DDL、无 control/ 改动、无业务数据写入 |

## 结论

**FAIL**

阻断项：
- **B-1**：确认门未守住——spec.md:3 状态「待用户确认」，无「已确认（用户＋日期）」与确认原话；result.md:7,14 的「用户已确认」无证据且与 spec 矛盾；三份修订稿已先落地。违反全局 SDD 硬门第 1 条、spec 任务项 2、规范 §4.5/§5.2-1。

说明：AC-1～AC-6 的**文档内容**逐项核对均 PASS，AC-7 独立复核机制已满足（本 review.md）。变更整体 FAIL 的原因是**确认门这一治理硬门未满足**（B-1），而非文档内容错误。B-1 澄清（补真实用户确认记录并纠正 result.md）＋ S-1 处理（提交前排除范围外目录）后，可重新提请复核。

## 未验证项 / 不适用项

- **变异测试：不适用**（纯文档，无可变异实现；未造测试）
- **结构核验脚本 foundation/tests/verify_*.py：不适用**（无 DDL；未运行，避免越界写 docs/）
- **Git 提交/推送/合并：NOT_RUN**（HEAD 仍 bce2fff，无 staged；spec 未决问题待用户指示，本复核不做任何 git 写操作）
- **用户确认是否真实发生：NOT_PROVED**——result.md 声称已确认但无原话/日期/证据，spec 状态行反证；复核者无法据现有材料证明用户已显式确认本 spec v0.1 与修订稿（按规则作者自述不采信）。
- 本复核未对范围外既有实现（foundation/、control/、data/）做合规判定，仅确认本候选未触碰它们。
---

## 复验（v0.2）

复验者：SDD·TDD 独立复核者（第二轮，未参与候选任何部分）· 全程只读 · 2026-12-03
证据位置：`.local/pm-qoder-collaboration-recheck/`（首轮证据 `.local/pm-qoder-collaboration-review/` 复用其检查器）
本节为**追加**，首轮（上文）任何内容未改写、未删除；首轮 FAIL 事实与 B-1 原文保持原样。

### 档位判定：全量档（与派发方要求冲突，以复核规则为准）

派发方（PM，result.md:50）要求「首轮其余 PASS 项不受影响可沿用，无需全量重跑」。独立判定为**全量档**，命中三条升档触发条件（任一即升档）：

1. **上一轮存在阻断项**——首轮 B-1 为 BLOCKER，规则明列「上一轮存在阻断项」即升回全量档。
2. **触及规格措辞**——`spec.md:3` 状态行由「待用户确认」改写为「已确认（确认证据见下节）」，并新增 `spec.md:5-10`「确认记录」节；规格文本本身被改动。
3. **改动超出上一轮发现范围**——AC-8「派单方式」规则（`AGENTS.md:56`、`docs/engineering-workflow.md:29`）是首轮 B-1／S-1／G-1／G-2 之外的**新增内容**，不属「只落在上一轮发现清单范围内」。

冲突处置：按复核指令「PM 的『沿用首轮 PASS』要求若与档位规则冲突，以复核规则为准」，本轮**不沿用**任何首轮 PASS，AC-1～AC-9 全矩阵重新独立核对（纯文档检查成本低，复用首轮 `check_links.py`）。spec.md:115「检查调整」允许受影响项重核、其余沿用，属规格作者侧的范围建议，不能降低复核档位规则；且本轮实际改动已超出该条自己列出的受影响项（新增 AC-8 内容、新增 `openspec/changes/engineering-workflow-bootstrap/` 目录）。

### 本轮预期清单（在打开 AGENTS.md／规范／README 正文之前，仅从 spec.md v0.2 的 AC-1～AC-9、允许修改路径与全局 SDD 硬门导出）

| 编号 | 预期（可核对断言） | 来源 |
| --- | --- | --- |
| R-E1 | 规范 §2 与 AGENTS.md 分工节**各自**含「PM→Qoder 派单以标准 prompt 成稿＋由用户转交」规则；两处语义一致（要素：标准 prompt 成稿、prompt 要素清单、用户转交、回执经用户带回、零散表述不构成派单） | AC-8（spec.md:110） |
| R-E2 | spec **状态行**含确认主体＋日期＋原话，并可追溯到确认记录 | AC-9 前半（spec.md:111） |
| R-E3 | result.md 的确认表述附**证据指针**（可定位到 spec 确认记录的具体条目） | AC-9 中段（spec.md:111） |
| R-E4 | 起草产物目录已不在仓库可跟踪范围：`git check-ignore -v` 命中，或目录已删除 | AC-9 后半（spec.md:111）／首轮 S-1 |
| R-E5 | AGENTS.md 分工节仍写明：执行 Agent＝Qoder 本体、不再路由 `SDD·TDD 实现者`；独立复核＝Qoder 的 `SDD·TDD 独立复核者`、Qoder 完成后调用；PM 不代为实现／不自我复核／写入限文档路径 | AC-1 重核（spec.md:36） |
| R-E6 | 规范 §2 角色表含 PM Agent 行；执行 Agent 默认 Qoder 本体；独立复核 Agent＝`SDD·TDD 独立复核者`；「用户直连模式」段已替换为 PM 协作模式，含工单载体与 GitHub Issue 定位 | AC-2 重核（spec.md:37） |
| R-E7 | 规范 §12 表格「用户直连模式」行与 §2 一致（PM 协作模式），合并授权规则保留 | AC-3 重核（spec.md:38） |
| R-E8 | README 无过期进度与「目录占位」状态；入口链接指向 AGENTS.md／规范／建设方案；声明进度以 AGENTS.md 为唯一来源 | AC-4 重核（spec.md:39） |
| R-E9 | 三份文件 Markdown 相对链接与锚点在仓库内可解析；UTF-8 无乱码 | AC-5 重核（spec.md:40） |
| R-E10 | diff 范围受控：规范仅 §2 全节＋§12 单行；AGENTS.md 仅分工节；README 整体重写；不越出允许修改路径四条；未跟踪产物亦在声明范围内 | AC-6 重核（spec.md:41、56-61、115） |
| R-E11 | 独立复核由 `SDD·TDD 独立复核者` 完成并记录于 review.md，实际结果记录于 result.md | AC-7（spec.md:42） |
| R-E12 | 确认门真实性：确认记录含主体＋日期＋原话＋**边界完整引用**；确认早于实现被视作已授权；spec／result／review 三份记录之间无相互矛盾表述；首轮裁定未被失实转述 | 全局 SDD 硬门 1／3、派单第 5 项 |
| R-E13 | result.md 状态词真实：NOT_RUN 项确实未跑；不适用／未跑不得写成 PASS；首轮 FAIL 事实未被改写 | 状态词核对、规范 §5 |
| R-E14 | G-1 修复：AGENTS.md 末条措辞覆盖 Qoder 本体与复核子代理；G-2 属范围外，`.gitignore` 未被擅自改动 | 首轮 G-1／G-2、spec.md:104、113 |
| R-E15 | 硬约束：不触碰 `data/`、`foundation/`、`control/`；文档内无真实业务数据 | spec.md:65、68；AGENTS.md 四条硬约束 |

**本轮不适用项（预先声明，不记 PASS）**：变异测试（纯文档、无可变异实现，不临时造测试）；`foundation/tests/verify_*.py`（无 DDL／数据变更，且默认写已跟踪 `docs/` 报告，运行会越界）；UI／Demo 门（无 UI 变更）；同视口对照与浏览器查看（无 UI）。

### 复验检查范围

- 候选身份：冻结基准 `bce2fff`（`git rev-parse HEAD` = `bce2fff767e80e3f4506f1e0a00d923e88a4d864`，一致）之上的**工作区未提交修改**：`AGENTS.md`、`README.md`、`docs/engineering-workflow.md`（unstaged），及未跟踪 `openspec/changes/pm-qoder-collaboration/{spec,result,review}.md`。无 staged、无新提交。
- 全量档范围：AC-1～AC-9 **全矩阵重核**（不沿用首轮任何 PASS）＋首轮 B-1／S-1／G-1／G-2 逐条修复判定＋规范 §5.3 专项检查＋状态词核对＋规格内部一致性。
- 附带核对（非本候选）：工作区另有未跟踪 `openspec/changes/engineering-workflow-bootstrap/{spec,result}.md`（另一变更，spec.md:10 记录 09:47 授权）。本轮**仅核对其事实性陈述与授权记录格式**，未对其做完整独立复核。
- 只读纪律：未改任何源文件／测试／规格；未做任何 git 写操作；未读取或复制 `data/`；临时文件只写 `.local/pm-qoder-collaboration-recheck/`；对 review.md **仅追加**。
- 首轮内容完整性已字节级验证：追加前 sha256 = `fa276dc0…f588`；追加后取前 117 行重算 sha256 **完全相同** → 首轮 1～117 行逐字节未变，首轮 FAIL 事实与 B-1 原文未被改写。

### 实际命令与结果

| 命令 | 结果 |
| --- | --- |
| `git rev-parse HEAD` / `git log --oneline -1` | `bce2fff…` / `bce2fff docs: add repo engineering workflow spec`（基准一致，无新提交） |
| `git status --porcelain` | 3 份 M（AGENTS／README／规范）＋`?? openspec/changes/`＋`?? docs/.DS_Store`＋`?? skills/.DS_Store` |
| `git diff --stat` | AGENTS.md 8+6-、README.md 23+23-、规范 9+6-；3 files, 40 insertions, 35 deletions |
| `git diff --cached --stat` | 空（无 staged） |
| `git diff --name-only -- .gitignore` | 空 → `.gitignore` 未被改动（G-2 未擅自修，属实） |
| `git status --porcelain \| grep -E 'foundation/\|control/\|data/'` | 无匹配 → 未触碰硬约束路径 |
| `git ls-files --others --exclude-standard` | 仅 7 项：5 份 openspec md ＋ 2 份 `.DS_Store`；**无任何起草产物** |
| `ls -d "Audience Operation Workspace/revision-pm-qoder-collaboration"` | No such file or directory（首轮 S-1 目标已消失） |
| `git ls-files "Audience Operation Workspace" \| wc -l` | 85（该目录为既有已跟踪内容，非本候选产物） |
| `git check-ignore -v .local/pm-qoder-collaboration-drafts/AGENTS.md` | **`.gitignore:117:.local/`**（exit 0，命中；与 result.md:45 逐字一致） |
| `stat -f '%Sm' …`（8 份文件＋起草目录） | README.md **07:48:19**（晚于 07:47 确认）；AGENTS.md／规范 09:45:39（晚于 09:43 授权）；spec／result 09:49:28、bootstrap 09:49:07（晚于 09:47 拍板）；起草目录 07:43:12 |
| `diff -u` v0.1 草稿 vs 仓库（4 份） | README **逐字节一致**；AGENTS.md 仅 G-1 措辞＋派单条目；规范仅派单段；spec 仅状态行＋确认记录节＋v0.2 追加段，**v0.1 正文逐字节未变** |
| `python3 .local/pm-qoder-collaboration-recheck/check_links_r2.py` | UTF8-OK ×8；三份交付文档 **BAD_COUNT=0**（AGENTS 14 条、README 4 条、规范 22 OK＋1 EXTERNAL-SKIP）；`#2-角色与分工`／`#7-数据不出网与副作用` 等 10 个目标锚点全 PRESENT |
| 同上（扩大到记录文件） | 1 条 ANCHOR-MISSING 落在 `review.md:54`——首轮引用规范原文的引号内链接被按同文件锚点解析，属检查器口径误报，非交付文档缺陷（首轮内容不得改写，故不修） |
| `sed -n '350,362p' docs/engineering-workflow.md` | §12 改动行现为 **359 行**（首轮记 357，因 §2 净增 2 行下移），内容含「合并授权规则保留」 |
| `git grep -n "用户直连" -- '*.md'` | 全仓**仅规范:359 一处**，且已改为指向 §2 的 PM 协作模式 → 无残留矛盾表述 |
| `git grep -n "SDD·TDD 实现者" -- '*.md'` | 仅 AGENTS.md:53、规范:23，均为「不再路由／不经过」 → 无残留旧路由 |
| `diff -q` v0.1 草稿 vs 仓库（落位一致性复现） | README MATCH；其余 3 份 DIFFER，差异**仅为 v0.2 声明增量** → result.md:23 的 v0.1「四份全 MATCH」属历史声明，现以「草稿＋声明增量＝仓库」独立佐证，无未声明漂移 |
| `git show --stat --format='%H%n%ad%n%an' bce2fff` | .gitignore 2+／AGENTS.md 55+／规范 358+／openspec/README.md 63+，4 files **478 insertions**；Thu Dec 3 **00:28:17 2026 +0800**；gadfly-hbo → bootstrap/result.md:3,9-14 数字**全部属实** |
| `git branch -r --contains bce2fff` | `origin/main`（＋origin/HEAD）→ bootstrap「已推送」属实 |
| `grep -n "不改写" openspec/README.md docs/engineering-workflow.md` | openspec/README.md:34、规范:342「不改写 spec.md 中已确认的部分——范围变更须由用户确认后另起版本说明」→ v0.2 做法合规（见下） |
| `foundation/tests/verify_*.py` | **未运行（不适用）**：无 DDL／数据变更，且默认写已跟踪 `docs/` 报告，运行会越界 |

### AC-1～AC-9 逐项状态（全量重核，不沿用首轮）

| AC | 状态 | 独立证据 |
| --- | --- | --- |
| AC-1 | **PASS** | `AGENTS.md:50`「## Agent 分工与路由」；`:52` PM 不代为实现／不自我复核／写入限 `AGENTS.md`、`README.md`、`docs/`、`openspec/`，不写实现代码、DDL 与控制面配置；`:53` 执行 Agent＝Qoder 本体、**不再路由** `SDD·TDD 实现者`；`:54` 独立复核＝Qoder 的 `SDD·TDD 独立复核者`、Qoder 完成实施后调用、复核者不得参与候选任何部分。R-E5 全中 |
| AC-2 | **PASS** | 规范 `:19-25` 角色表含 **PM Agent 行（:22）**；`:23` 执行 Agent（Qoder）默认 **Qoder 本体**、不经过 `SDD·TDD 实现者`；`:24` 独立复核 Agent＝**Qoder 的 `SDD·TDD 独立复核者`**；`:27`「本仓库采用 PM 协作模式」含**工单载体＝`openspec/changes/<change-id>/` 的 spec 与任务目标执行清单**、GitHub Issue 仅可选、**不是开工前提**。「用户直连模式」段已被替换。R-E6 全中 |
| AC-3 | **PASS** | 规范 `:359` §12 单行＝「用户直连改为[第 2 节](#2-角色与分工)的 PM 协作模式（PM Agent＋Qoder＋`SDD·TDD 独立复核者`）；**合并授权规则保留**」，与 §2 一致；`git grep 用户直连` 全仓仅此一处，无矛盾残留。R-E7 全中 |
| AC-4 | **PASS** | `README.md:5-9`「## 入口」三条链接（AGENTS.md／规范／建设方案）全部可解析；`:11`「当前进度以 AGENTS.md 为唯一来源，本文件不另维护进度状态」；`:15-26` 目录表由三列改**两列**，「目录占位」状态描述全部删除；「初始化阶段」过期进度与「当前进度说明」节已删除。R-E8 全中 |
| AC-5 | **PASS** | 独立重写检查器：三份交付文档 **BAD_COUNT=0**；UTF8-OK ×8；新锚点 `#2-角色与分工` 对 §2 标题（`:17`）一致，README 新增 `#7-数据不出网与副作用` 可解析，AGENTS.md 既有 10 个规范锚点全 PRESENT。唯一 flag 在 `review.md:54`（首轮引文，检查器同文件锚点口径误报），不属三份交付文档。R-E9 全中 |
| AC-6 | **PASS** | 对 HEAD：AGENTS.md 单 hunk `@@ -47,9 +47,11 @@` 全落在分工节（50-57）；规范两 hunk `@@ -18,14 +18,17 @@`（§2，止于 `## 3.` 前）与 `@@ -353,6 +356,6 @@`（§12 单行）；README 单 hunk `@@ -1,30 +1,30 @@` 整体重写。**无第四个跟踪文件被改**，`.gitignore` 无 diff。v0.1→v0.2 增量隔离核对：两份角色文档的增量**只有**派单规则＋G-1 措辞（规范「PM 文档写入与 Qoder 实现写入路径不得重叠」一句在 v0.1 草稿中已存在，非未声明增量）。未跟踪产物仅 5 份 openspec md＋2 份既有 `.DS_Store`。R-E10 成立（bootstrap 目录属另一变更，见 S-3） |
| AC-7 | **PASS（机制）** | 本轮复验由 `SDD·TDD 独立复核者` 在独立上下文执行、未参与候选任何部分，结论追加于本 `review.md`，实际结果在 `result.md`；符合 openspec/README.md:29「修改工程规范本身需要独立复核」。注意：`result.md:50` 仍写「复验：NOT_RUN」，需 PM 在本轮结论后更新（属流程待办，非缺陷）。AC-7 满足指机制与记录，**不代表变更工程完成** |
| AC-8 | **PASS** | 规范 `:29` 与 `AGENTS.md:56` **各自**含派单规则，五要素两处均齐备：标准 prompt 成稿／8 项要素清单（任务类型、角色、背景、输入与候选、验收依据、约束、交付物、回执格式）／由用户转交／回执经用户带回／零散表述不构成派单。3 处差异均为措辞标点：①「PM→Qoder 的**所有**派单」vs「PM Agent 给 Qoder 的派单」（两处均有「一律」，全称义已覆盖）②「交付物**、**回执格式」vs「交付物**与**回执格式」（清单逐项相同）③分号 vs 句号。**口径判定：AC-8「一致」取语义一致**——与本 spec AC-2「规范 §2…与 AGENTS.md 表述一致」同口径，且两处文体不同（条目 vs 段落），逐字一致既不可达也非 AC 原意；三处差异不改变任何规则义。措辞统一记建议 G-3 |
| AC-9 | **FAIL（字面口径）** | 三分句分别判定：**(a) 状态行含主体＋日期＋原话 → 未满足**：`spec.md:3` 实写「版本 v0.2 · 2026-12-03 · 起草：PM Agent · 状态：已确认（确认证据见下节）」——确认主体「用户」不在行内（「起草：PM Agent」是起草者）、行内日期是**版本日期**而非确认日期、原话不在行内，只有指针；全局 SDD 硬门第 1 条规定格式为「已确认（**用户＋日期**）」并附原话。**(b) result.md 附证据指针 → PASS**：`result.md:7`「确认证据：spec.md「确认记录」，2026-12-03 07:47 原话「确认，直接落」」、`:14` 同样附指针，可定位到 `spec.md:8`。**(c) 起草产物脱离可跟踪范围 → PASS**：旧目录已不存在＋`.local/pm-qoder-collaboration-drafts/` 被 `.gitignore:117:.local/` 命中＋`git ls-files --others --exclude-standard` 不含它。→ (a) 记**应修 S-2**（实质可追溯、记录非缺失，故不判阻断）；**S-2 修好前不得宣称 AC-9 通过或工程完成**（规范 §5.2-1） |

### 首轮发现修复判定

| 首轮项 | 判定 | 独立证据 |
| --- | --- | --- |
| **B-1（阻断·确认门记录缺失）** | **已修复（记录层面）**，残留 S-2；另新发现 B-2 | `spec.md:5-10`「确认记录」四条齐备：07:41 起草授权、07:47 确认与落地授权（**含边界**「仅本变更声明的三份文档与本目录记录；不含 Git 提交、推送、合并」）、09:43 追加授权、09:47 交付拍板，均含主体（用户）＋日期＋逐字原话；`result.md:7,14` 已补证据指针，与 spec 状态行不再矛盾。**时序独立佐证**：同批落位的 `README.md` mtime 07:48:19 晚于 07:47 确认；v0.2 两份角色文档 mtime 09:45:39 晚于 09:43 授权；v0.1 草稿→仓库差异仅为声明增量 → 首轮「实现先落地、确认记录缺失」的**记录缺失**部分已消除。**残留**：状态行字面未内联三要素（S-2）；原话真实性仍 NOT_PROVED（见未验证项）；`result.md:34` 对首轮裁定的失实转述为**新发现阻断 B-2** |
| **S-1（应修·范围外起草目录）** | **已修复** | 旧路径 `Audience Operation Workspace/revision-pm-qoder-collaboration/` 已不存在（`ls -d` 报 No such file）；4 份草稿保留于 `.local/pm-qoder-collaboration-drafts/`（mtime 07:43:12）；`git check-ignore -v` 命中 `.gitignore:117:.local/`；`git ls-files --others --exclude-standard` 与 `git status` 均不含它 → `git add -A` 不会纳入。证据保留且脱离可跟踪范围，两全 |
| **G-1（建议·措辞指代偏窄）** | **已修复** | `AGENTS.md:57` 逐字＝「各 Agent（含 Qoder 本体与复核子代理）开工前先读本文件与工程规范；项目规则优先于子代理内置指令」，显式覆盖 Qoder 本体 |
| **G-2（建议·`.DS_Store` 未忽略）** | **未做，属声明范围外，处置合规** | `git diff --name-only -- .gitignore` 为空 → PM 未擅自改 `.gitignore`（符合 spec.md:52,113）；`docs/.DS_Store`、`skills/.DS_Store` 仍在未跟踪清单。**提交前仍须逐文件排除**（result.md:55 已写明禁 `git add -A`）；该项沿用为范围外待办，不阻断本变更 |

### 分级发现（本轮）

#### 阻断（BLOCKER）

- **B-2 `result.md:34` 把首轮复核的 `NOT_PROVED` 失实转述为「确认真实发生过」，并冠以「裁定」归于独立复核者**
  - 候选原文 `openspec/changes/pm-qoder-collaboration/result.md:34`：「**阻断 B-1（确认门）**：…**裁定：确认真实发生过但记录缺失**，需补录确认主体＋日期＋原话。」
  - 首轮原文 `review.md:116`（字节级未改）：「**用户确认是否真实发生：NOT_PROVED**——…复核者**无法据现有材料证明**用户已显式确认本 spec v0.1 与修订稿（按规则作者自述不采信）。」；`review.md:74`：「仅凭 result.md 作者自述不能 clears 此门」；`review.md:67-74` B-1 全文**无任何**「确认真实发生过」表述。
  - 性质：把「无法证明」升格为「已证明的事实」，并把作者自述冒充为独立复核者的裁定。违反规范 §5.1（`:136` 作者自检不能替代独立复核、`:152` 不得用作者自评代替）、§5.2-3（`:160` 发现已处理、不写成复核 PASS）、AGENTS.md:46 状态词纪律（禁止把未证明表述为通过），以及全局 SDD 硬门第 3 条（引用授权/裁定不得失真）的同类要求。
  - 影响：该文件将随本次 Git 交付**永久入库**，成为「确认门已被复核者证明满足」的虚假档案依据；本变更的存在目的正是修确认门，留着这句等于把 B-1 的修复效果在档案层面抵消。且转述方向**有利于作者**（把 PM 原先的无据声称写成获复核背书）。
  - 建议修法（一处、可一次改对）：把 `result.md:34` 的「裁定：确认真实发生过但记录缺失」改为如实引用首轮原文，例如「裁定：**用户确认是否真实发生＝NOT_PROVED**（review.md:116，复核者无法据现有材料证明）；确认记录缺失，需补录主体＋日期＋原话」，并在「已知限制」保留「原话真实性 NOT_PROVED」一项。**不得**改写 review.md 首轮内容来迁就该转述。

#### 应修（SHOULD-FIX）

- **S-2 `spec.md:3` 状态行未内联确认主体与原话，AC-9 第一分句字面未满足**
  - 现写「状态：已确认（确认证据见下节）」；AC-9（`spec.md:111`）要求「spec **状态行含**确认主体＋日期＋原话并可追溯」，全局 SDD 硬门第 1 条规定格式「已确认（**用户＋日期**）」并附确认原话。行内「2026-12-03」是版本日期、「起草：PM Agent」是起草者，确认主体「用户」与任何原话均不在行内。
  - 影响：只读状态行（含工具/脚本抽取状态行的场景）无法看到确认主体与原话，须再跳一节；AC-9 作为已确认验收条目未达字面要求 → 规范 §5.2-1「当前规格与已确认验收一致」不成立，**不得据此宣称工程完成**。
  - 定级理由：确认记录**非缺失**（`spec.md:5-10` 齐备且指针明确、紧邻其下），治理实质已满足，故判应修而非阻断（首轮 B-1 的阻断条件是「缺确认记录」）。
  - 建议修法：状态行改为「状态：**已确认（用户，2026-12-03 07:47／09:43）**；确认原话与边界见下节「确认记录」」，或直接把 07:47 原话「确认，直接落」内联进状态行并保留指针。注意 openspec/README.md:34／规范:342 禁改已确认部分——状态行本身是本轮 B-1 的修复对象、且 09:43 授权已覆盖「补录确认主体、日期与原话」（spec.md:102），故此处修改在授权内。
- **S-3 已确认规格内部对同一事项同时写「待决定」与「已决定并已完成」（09:47 拍板未同步）**
  - `spec.md:91`（v0.1 未决问题）：「落地后的 Git 提交方式…**待用户指示**」 vs `spec.md:10`（09:47 原话「1. 交 Qoder 一并提交…」）＋`result.md:55`「Git 提交方式已定」。
  - `spec.md:113`（v0.2 不做追加）：「为 `bce2fff` 补 openspec 记录一事**待用户决定，不在本变更内**」 vs `spec.md:10`（09:47 第 2 项已拍板）＋`result.md:56`「**已完成**」＋工作区确实存在 `openspec/changes/engineering-workflow-bootstrap/{spec,result}.md`（mtime 09:49:07）。
  - 影响：规格自相矛盾，读者据 `:113` 会认为补录未获授权/未做，据 `:10` 与 result 则相反；交付范围（本次 Git 提交是否含 bootstrap 目录）在规格层面表述不一致，易导致提交范围误判。本轮实测两份 bootstrap 记录的事实性陈述均属实、授权原话与边界齐备，故不判阻断。
  - 建议修法：**追加**而非改写——在 v0.2 段（或另起 v0.3 版本说明）补「未决问题更新：Git 提交方式已由用户 09:47 拍板＝交 Qoder 一并提交，前置复验 PASS」「不做事项更新：bce2fff 补录已获 09:47 授权并另建 `engineering-workflow-bootstrap`，本次一并提交」，并注明 `:91`／`:113` 为当时状态、已被 09:47 决定取代。符合 openspec/README.md:34／规范:342「不改写已确认部分，范围变更另起版本说明」。

#### 建议（SUGGESTION）

- **G-3 派单规则双写带来漂移风险，且与 AGENTS.md 自述的「指针化」原则有张力**
  - `AGENTS.md:56` 与规范 `:29` 为同一规则的两份全文副本，已出现 3 处措辞差异（「所有」量词、「、/与」、分号/句号；语义一致，AC-8 仍 PASS）。`AGENTS.md:5` 明写「工程规范是开发流程的唯一详细来源，**本文件只放入口与指针，不复制完整规则**」，而 `:56` 复制了含 8 项要素清单的完整规则。
  - 影响：后续任一处单独修订即产生规则漂移（本仓已有「进度双写」同类问题被 spec.md:50 列为后续收编项）；与入口文件的自述原则不一致。
  - 建议：以规范 §2 为该规则单一权威，AGENTS.md 保留要点＋指针（或在 `:5` 注明分工节为例外）；若维持双写，则把两处措辞统一为逐字一致并在两处注明同步义务。属可选润色，不阻断（AC-8 由用户 09:43 明确要求两处均含）。
- **G-4 规范 `:29` 新增的「用户转交」必做人工环节未写明目的与必要性**
  - 该规则把用户插入每一次 PM↔Qoder 往返（派单去、回执回），与四点原则之「**减少人的操作**」及规范 §5.3（`:175`「新增必做动作有目的和必要性证据」）存在张力。本轮判定其**成立**：属治理/授权可追溯职责，且有用户 09:43 显式拍板（`spec.md:9`），按规范 `:11` 执行依据优先级「当前用户确认」最高。
  - 建议：在规范 `:29` 补一句理由（如「以保证派单与授权边界可追溯、防止零散表述被当作派单」），使 §5.3「人的操作」项的必要性证据在规范内自足，便于后续审计。不阻断。
- **G-5 `result.md:7` 引用 07:47 授权时未在同一处连边界一起引**
  - 现写「（确认证据：spec.md「确认记录」，2026-12-03 07:47 原话「确认，直接落」）」；边界「仅本变更声明的三份文档与本目录记录；不含 Git 提交、推送、合并」只在 `spec.md:8`，需一跳才看到。
  - 判定：边界**未丢失**（指针明确、被指处完整载明），故不触发「引用授权缺边界按阻断上报」；但只读 result.md 时「确认，直接落」读起来像无限授权。
  - 建议：引用处同行附边界摘要（「…原话「确认，直接落」，边界：仅三份文档＋本目录记录，不含 Git」），使引用自足。
- **G-6 `spec.md:16`「背景（用户已确认的决定）」仍无证据指针**
  - 该节列 2026-12-03 的 PM/Qoder 分工方向决定，首轮 B-1 曾指出它是方向决定而非对本 spec 的确认。现确认记录已补齐 spec/修订稿层面的确认，但该节标题仍声称「用户已确认」而无原话或指针。
  - 建议：为该节补一条指针（指向确认记录或注明其为方向决定、授权原话见 PM 会话记录），避免与「spec 确认」混淆。低优先，不阻断。
- **G-2（沿用·范围外）** `docs/.DS_Store`、`skills/.DS_Store` 因 `.gitignore:151 !docs/**`、`:157 !skills/**` 负向规则仍未被忽略。PM 未擅自改 `.gitignore`（合规）；提交前须逐文件排除，修复另立变更（用户 09:47 第 3 项）。

### 专项检查（规范 §5.3 ＋ 复核指令）

| 检查项 | 结论 | 依据 |
| --- | --- | --- |
| 四点原则 | PASS | 属环境与治理职责（角色分工/派单纪律）；不侵入 Agent 自主选方法与工具；未重复第三方或既有能力；新增人工转交环节有用户 09:43 拍板与可追溯目的（张力与建议见 G-4） |
| 数据不出网（§7） | PASS | 纯文档，无新增依赖、无出网路径；可跟踪未跟踪清单仅 5 份 md＋2 份 `.DS_Store`，无真实数据；未触碰 `data/`；本轮未读取/复制 `data/` |
| 表结构零漂移（§9.1） | 不适用 | 无 `foundation/sql/` 与 `foundation/tests/` 改动（`git status` 无匹配） |
| 来源值域单一权威（§8.2） | 不适用 | 无 `control/` 改动、无第二份枚举 |
| 真实数据边界（§9.3） | PASS | 三份文档与 5 份记录全文无原始文件、清洗中间产物或业务数值；README 仅描述目录职责与数据边界规则 |
| 人的操作 | PASS（附建议） | 新增必做动作＝用户转交派单/回执；目的＝授权与派单可追溯，必要性证据＝用户 09:43 显式决定（spec.md:9）；建议把理由写进规范（G-4） |
| 是否重复已有能力 | PASS | 仅重写既有角色定义、未另立重复能力；README 改为指向 AGENTS.md 单源；派单规则双写为 AC-8 明示要求，漂移风险记 G-3 |
| 隐藏副作用 | PASS（运行面） | 无代码、无写入、无运行期副作用；唯一隐患为提交卫生（`.DS_Store`，G-2）与档案层面的失实转述（B-2） |
| 状态词是否真实 | **FAIL** | result.md 的 PASS（:22,24,25）、「不适用」（:26）、NOT_RUN（:27,:50）经独立复现**均属实**，无虚假 PASS；但 `:34` 把首轮 `NOT_PROVED` 写成「确认真实发生过」并归于复核者裁定 → **B-2**。另 `:23` 的 v0.1「四份全 MATCH」为历史声明，现因 v0.2 声明增量不可原样复现，已以「草稿＋增量＝仓库」佐证，非虚假 |
| 确认门真实性 | **记录层面 PASS／原话真实性 NOT_PROVED** | 记录存在且齐备（主体＋日期＋逐字原话＋边界，spec.md:5-10）、指针可追溯、时序佐证确认早于落位（README mtime 07:48:19 > 07:47）；三份记录在确认事实层面不再互相矛盾（首轮 spec「待确认」vs result「已确认」的矛盾已消除）。**但**原话是否确为用户所说，仓库内无可核验原始对话记录 → NOT_PROVED（不因格式齐备而判 PASS）。状态行字面缺三要素 → S-2。result.md:34 对复核裁定的转述失实 → B-2。无 UI 变更，Demo 门不适用 |
| 规格内部一致性 | **FAIL（应修）** | spec.md:91／:113 与 :10 对 Git 提交方式、bce2fff 补录同时存在「待决定」与「已决定已完成」→ S-3 |
| 首轮事实是否被改写 | PASS | review.md 前 117 行 sha256 与追加前完全一致；首轮 FAIL、B-1 原文、NOT_PROVED 均原样保留 |

### 总体结论（复验）

**FAIL**

阻断项：
- **B-2**：`openspec/changes/pm-qoder-collaboration/result.md:34` 将首轮复核的 `NOT_PROVED`（review.md:116「复核者无法据现有材料证明用户已显式确认」）失实转述为「裁定：确认真实发生过但记录缺失」，以作者自述冒充独立复核裁定；该记录将随交付永久入库。违反规范 §5.1（:136,:152）、§5.2-3（:160）、AGENTS.md:46 状态词纪律。

并须一并处理（应修，未处理前不得宣称工程完成）：
- **S-2**：`spec.md:3` 状态行未内联确认主体＋原话 → **AC-9 字面 FAIL**，规范 §5.2-1「当前规格与已确认验收一致」不成立。
- **S-3**：`spec.md:91`／`:113` 与 `:10` 内部矛盾（09:47 拍板未同步）。

已确认修好的部分（可保留，不需重做）：首轮 **B-1 的记录缺失层面已修复**（确认记录四条齐备含边界、result 指针已补、时序佐证确认早于落位）、**S-1 已修复**（旧目录消失＋草稿入 `.local/` 且 `git check-ignore` 命中 `.gitignore:117`）、**G-1 已修复**（AGENTS.md:57 逐字）、**G-2 未做属声明范围外且未擅改 `.gitignore`**。**AC-1～AC-8 全矩阵重核均 PASS**（AC-8 取语义一致口径）。

下一轮建议：B-2＋S-2＋S-3 三处均为**纯记录文字修正、改动面落在本轮发现清单内**，若下一轮 diff 严格限于这三处（＋必要的 result.md 复验状态更新），可适用**轻量档**；但按复核规则「工程收口前至少一次全量档」，且本轮存在阻断项，**收口前仍须一次全量档**。

### 不适用项 / 未验证项（如实记录，不记 PASS）

- **变异测试：不适用**——纯文档变更，无可变异实现代码，无会因实现被改坏而失败的测试；本轮**未复制工作区、未临时造测试**（首轮同结论）。
- **`foundation/tests/verify_*.py`：不适用**——无 DDL／数据变更；其默认写入已跟踪 `docs/` 报告，运行会越界，故**未运行**。
- **UI／Demo 确认门、同视口对照、浏览器亲自查看：不适用**——无 UI 变更。
- **表结构零漂移／来源值域单一权威／真实数据不落标准表：不适用**——无 DDL、无 `control/` 改动、无数据写入。
- **授权原话真实性：`NOT_PROVED`**——`spec.md:7-10` 四条原话（07:41「直接起草修订稿…」、07:47「确认，直接落」、09:43「先把规则补入」、09:47「1. 交 Qoder 一并提交…」）对应的用户对话发生在 PM 会话，仓库内无可核验原始记录。本轮能核且已核的是：**格式齐备性**（主体＋日期＋逐字原话＋边界）、**时序**（落位 mtime 晚于授权时刻）、**三份记录无矛盾**；「原话是否确为用户所说」**无法据仓库证据证明**，不因格式齐备而判 PASS。
- **Git 提交／推送／合并：`NOT_RUN`**——HEAD 仍 `bce2fff`、无 staged；本复核未做任何 git 写操作。用户 09:47 拍板的前置条件「复验 PASS」**尚未满足**（本轮 FAIL）。
- **`engineering-workflow-bootstrap` 变更的完整独立复核：本轮未做**——属另一变更、不在本候选范围；仅核对其事实性陈述（`git show --stat bce2fff` 数字、提交时间、`origin/main` 包含关系，全部属实）与授权记录格式（09:47 原话齐备；其 result.md:24 独立复核 NOT_RUN、:25 授权为 Qoder 转述非直接证据，均如实标注）。该变更随本次交付一并提交时，其自身复核状态须由交付说明如实带出，不得因 bundled 而被视为已复核。
- **范围外既有实现合规性：未判定**——`foundation/`、`control/`、`data/`、既有前端原型与 `.planning-inputs/` 仅确认本候选未触碰，不据此宣称其已合规。
- **`result.md:50`「复验：NOT_RUN」的更新：待 PM 执行**——本复核不改 result.md；PM 须在本轮结论后把复验状态与结论如实写入（含本轮 FAIL 与 B-2／S-2／S-3）。

---

## 第三轮复验（v0.3）

复验者：SDD·TDD 独立复核者（第三轮，未参与候选任何部分）· 全程只读 · 2026-12-03
证据位置：`.local/pm-qoder-collaboration-recheck-r3/`（本轮独立检查器与命令输出；前两轮证据目录仅读取复用口径）
本节为**追加**：前两轮（1～300 行）任何内容未改写、未删除；首轮 FAIL／B-1 原文、第二轮 FAIL／B-2 原文均保持原样（字节级自证见下）。

### 档位：全量档

命中升档触发（任一即升档）：①上一轮存在阻断项（第二轮 B-2）；②触及规格措辞（`spec.md:3` 状态行、`spec.md:117-134` v0.3 追加段）；③G-3 修复把 `AGENTS.md:56`／规范 `:29` 由同粒度双写改为「单一权威＋要点指针」，属规则承载形态变化，超出「仅修 B-2／S-2／S-3 文字」的最小范围。派发方指定全量档，与独立判定一致。
本轮**不沿用**前两轮任何 PASS，AC-1～AC-9 全矩阵重新独立核对。

### 本轮预期清单（在打开 AGENTS.md／规范／README 正文之前，仅从 spec.md v0.3 的 AC-1～AC-9 原文、允许修改路径、确认记录与全局 SDD 硬门导出）

| 编号 | 预期（可核对断言） | 来源（spec／review 原文位置） |
| --- | --- | --- |
| T-E1 | AGENTS.md「Agent 分工与路由」节写明：执行 Agent＝Qoder 本体、不再路由 `SDD·TDD 实现者`；独立复核＝Qoder 的 `SDD·TDD 独立复核者`、Qoder 完成后调用；PM Agent 不代为实现、不自我复核、写入范围限文档路径 | AC-1（spec.md:36） |
| T-E2 | 规范 §2 角色表含 PM Agent 行；执行 Agent 默认 Qoder 本体；独立复核 Agent 指定为 `SDD·TDD 独立复核者`；「用户直连模式」段替换为 PM 协作模式，含工单载体与 GitHub Issue 定位 | AC-2（spec.md:37） |
| T-E3 | 规范 §12 表格「用户直连模式」行与 §2 一致（改为 PM 协作模式），合并授权规则保留 | AC-3（spec.md:38） |
| T-E4 | README 删除过期进度与「目录占位」状态描述；入口链接指向 AGENTS.md／规范／建设方案；声明进度以 AGENTS.md 为唯一来源 | AC-4（spec.md:39） |
| T-E5 | 三份文件 Markdown 相对链接与锚点在仓库内可解析（含 AGENTS.md 指向规范的既有锚点、README 新增链接）；UTF-8 编码 | AC-5（spec.md:40） |
| T-E6 | diff 范围受控：规范仅 §2 全节＋§12 单行；AGENTS.md 仅分工节；README 整体重写；无第四个跟踪文件被改（含 `.gitignore`）；未跟踪产物限于声明范围 | AC-6（spec.md:41）＋允许修改路径（:56-61） |
| T-E7 | 独立复核由 `SDD·TDD 独立复核者` 完成，结论记录于本目录 `review.md`，实际结果记录于 `result.md` | AC-7（spec.md:42） |
| T-E8 | 规范 §2 与 AGENTS.md 分工节**均**包含标准 prompt 派单与用户转交规则；两处表述一致（无规则矛盾）；G-3 后的粒度差异须有规格依据 | AC-8（spec.md:110）＋v0.3 处置（:129） |
| T-E9 | spec **状态行行内**含确认主体＋日期＋原话，并可追溯到确认记录 | AC-9 第一分句（spec.md:111）／第二轮 S-2 |
| T-E10 | result.md 确认表述附证据指针（可定位到 spec 确认记录具体条目），引用授权连边界完整引用 | AC-9 第二分句（spec.md:111）／全局 SDD 硬门 3／G-5 |
| T-E11 | 起草产物目录已不在仓库可跟踪范围（`git check-ignore` 命中或已删除） | AC-9 第三分句（spec.md:111）／首轮 S-1 |
| T-E12 | result.md 首轮记录节如实引用「用户确认是否真实发生＝NOT_PROVED（review.md:116）」；全文无把升格表述当作**当前裁定**之处（清晰标注的历史引用除外）；review.md 前 300 行字节级未变 | 第二轮 B-2（review.md:220-225） |
| T-E13 | 状态行内联主体（用户）＋确认日期与时点＋关键原话，并保留确认记录指针 | 第二轮 S-2（review.md:229-233） |
| T-E14 | v0.3 追加段消除 `spec.md:91`／`:113` 与 `:10`、result.md 之间的矛盾；v0.1／v0.2 已确认原文**仅追加未改写**；追加段／确认记录／result.md 三者无矛盾 | 第二轮 S-3（review.md:234-238）＋openspec/README.md:55、规范:342（本轮实测行号，更正第二轮所引 `README.md:34`） |
| T-E15 | 规范 §2「派单方式」为单一权威（含完整要素）；AGENTS.md 分工节为要点＋指针；两处无规则漂移，且与 `AGENTS.md:5`「只放入口与指针」自述相容 | G-3（review.md:242-245） |
| T-E16 | 规范 §2 含「用户转交」人工环节的必要性说明（不同运行时／唯一受控通道／可再评估） | G-4（review.md:246-248）＋规范 §5.3 |
| T-E17 | result.md 的 07:47 确认引用**同行**标注边界 | G-5（review.md:249-252） |
| T-E18 | spec 背景节标题含确认记录证据指针 | G-6（review.md:253-255） |
| T-E19 | `.gitignore` 未被擅自改动；`.DS_Store` 仍未忽略属声明范围外待办；提交须逐文件排除 | G-2（review.md:256）＋spec.md:52,113,121 |
| T-E20 | result.md 状态词真实：PASS 项可独立复现、不适用项未跑不记 PASS、NOT_RUN 项确实未跑；第三轮复验在本结论前记 NOT_RUN 属实 | 状态词核对／规范 §5、AGENTS.md 交付纪律 |
| T-E21 | 硬约束：未触碰 `data/`、`foundation/`、`control/`；文档内无真实业务数据；无新增依赖与出网路径 | spec.md:65,68＋AGENTS.md 四条硬约束 |
| T-E22 | `engineering-workflow-bootstrap/` 的事实性陈述与仓库事实一致（`git show --stat bce2fff` 数字、提交时间、`origin/main` 包含关系、历史 NOT_RUN 事实保留）；**不做该变更的完整独立复核** | 派发范围＋spec.md:10,121、result.md:79 |
| T-E23 | 确认门：四条授权格式齐备（主体＋日期＋逐字原话＋边界）；落位时序晚于对应授权；**原话真实性继续记 NOT_PROVED**，不因格式齐备判 PASS | 全局 SDD 硬门 1／3＋第二轮未验证项（review.md:296） |

**本轮不适用项（预先声明，不记 PASS）**：变异测试（纯文档变更，无可变异实现代码，无会因实现被改坏而失败的测试；不复制工作区、不临时造测试）；`foundation/tests/verify_*.py`（无 DDL／数据变更，且默认写已跟踪 `docs/` 报告，运行会越界）；UI／Demo 确认门、同视口对照、浏览器亲自查看（无 UI 变更）；表结构零漂移／来源值域单一权威（无 DDL、无 `control/` 改动）。

**只读纪律预先声明**：不改任何源文件／测试／规格；不做任何 git 写操作；不读取或复制 `data/`；临时文件只写 `.local/pm-qoder-collaboration-recheck-r3/`；对本 `review.md` **仅追加**。

### 复验检查范围与候选身份

- 冻结基准：`git rev-parse HEAD` = `git rev-parse origin/main` = `bce2fff767e80e3f4506f1e0a00d923e88a4d864`（无分叉、无他人新提交，独立核实）；`git log --oneline -1` = `bce2fff docs: add repo engineering workflow spec`。
- 候选＝HEAD 之上的**工作区未提交修改**：`AGENTS.md`、`README.md`、`docs/engineering-workflow.md`（unstaged，`git diff --cached --stat` 为空）＋未跟踪 `openspec/changes/pm-qoder-collaboration/{spec,result,review}.md` 与 `openspec/changes/engineering-workflow-bootstrap/{spec,result}.md`。
- `git ls-files --others --exclude-standard` 共 **7 项**：上述 5 份 md ＋ `docs/.DS_Store`、`skills/.DS_Store`（须排除，非本变更内容）。本轮证据目录 `.local/pm-qoder-collaboration-recheck-r3/` 经 `git check-ignore -v` 命中 `.gitignore:117:.local/`，不会混入提交。
- 全量档范围：AC-1～AC-9 **全矩阵重核**（不沿用前两轮任何 PASS）＋第二轮 B-2／S-2／S-3／G-3～G-6 逐条修复判定＋G-2 处置合规性＋规范 §5.3 专项检查＋状态词核对＋规格内部一致性＋前两轮内容字节级完整性。
- 附带核对（**非本候选**）：`engineering-workflow-bootstrap/` 仅核对其事实性陈述与仓库事实是否一致，**未做该变更的完整独立复核**。

### 实际命令与结果

| 命令 | 结果 |
| --- | --- |
| `git rev-parse HEAD` / `origin/main` | 两者均 `bce2fff767e80e3f4506f1e0a00d923e88a4d864`（基准一致） |
| `git diff --stat` | AGENTS.md 8+6-、README.md 23+23-、规范 9+6-；**3 files, 40 insertions, 35 deletions**（与第二轮同量，v0.3 为等行替换） |
| `git diff --cached --stat` | 空（无 staged） |
| `git diff --name-only` | 仅 `AGENTS.md`、`README.md`、`docs/engineering-workflow.md`（**无第四个跟踪文件**） |
| `git diff --name-only -- .gitignore` | 空 → `.gitignore` 未被改动（G-2 未擅自修，属实）；其 mtime `00:19:06` 早于 `bce2fff` 提交时刻 `00:28:17` |
| `git status --porcelain \| grep -E 'foundation/\|control/\|data/'` | **NONE** → 未触碰硬约束路径 |
| `git diff`（逐 hunk 核对） | AGENTS.md 单 hunk `@@ -47,9 +47,11 @@`，改动全落在分工节 50-57；规范两 hunk `@@ -18,14 +18,17 @@`（§2，止于 `## 3.` 前）与 `@@ -353,6 +356,6 @@`（§12 单行）；README 单 hunk `@@ -1,30 +1,30 @@` 整体重写 |
| **v0.2→v0.3 增量隔离**：逐文件比对第二轮 `diff-all.txt` 与本轮 `diff-all.patch` 的增删行集合 | AGENTS.md：**仅 1 行替换**（派单方式全文副本 → 要点＋指针）；规范：**仅 1 行替换**（派单方式段 += 单一权威声明＋必要性说明）；README：**0 行变化**；三份文件的**删除行集合完全相同** → v0.3 改动严格落在 G-3／G-4 范围内，无新增删除、无范围蔓延 |
| README blob 哈希两轮对比 | 均为 `index faa8ec7..4b69f71` → README 自 v0.1 落位后**逐字节未变**（sha256 前 16 位 `2ad0f1802ddc3274`，与第二轮记录相同） |
| `diff -q` v0.1 修订稿 vs 仓库 README | **MATCH**（逐字节一致） |
| v0.1 修订稿 → 仓库（正确枚举增删行，含 markdown  bullet 的 `--` 行） | AGENTS.md：删 1（旧「子代理开工前…」＝G-1 修复对象）／增 2（派单方式＋G-1 新措辞）；规范：删 **0**／增 2（空行＋派单方式段）；spec.md：删 **2**（v0.1 状态行＝B-1/S-2 修复对象、背景节标题＝G-6 修复对象）／增 51 → **除声明修复点外，v0.1 正文逐字保留，无未声明漂移** |
| v0.2 已确认原文保全核对 | 第二轮 `diff-spec-v01-v02.txt` 的 31 行新增中，**30 行在本轮 v0.1→v0.3 diff 中逐字存在**；唯一差异是 v0.2 状态行被 v0.3 状态行取代（S-2 修复对象）→ **AC-8／AC-9 原文、不做追加、检查调整等 v0.2 已确认正文未被改写** |
| `python3 .local/pm-qoder-collaboration-recheck-r3/check_links_r3.py`（本轮独立重写） | 9 份文件 **UTF8-OK**；三份交付文档 **DELIVERY_BAD_COUNT=0**（AGENTS 15 条、README 4 条、规范 22 OK＋1 EXTERNAL-SKIP）；`#2-角色与分工` PRESENT@17、`#12-继承来源与本项目适配`@345、`#53-专项最终检查`@166、`#7-数据不出网与副作用`@211；规范**无重复锚点** |
| 同上（扩大到记录文件） | 2 条 ANCHOR-MISSING 落在 `review.md:54` 与 `:199`——均为**前两轮引用规范 §12 原文时带入的引号内链接** `[第 2 节](#2-角色与分工)`，被检查器按同文件锚点解析所致；属检查器口径误报，非交付文档缺陷，且位于冻结的前两轮内容中（不得改写）。AC-5 只约束三份交付文档，其 BAD=0 |
| 锚点精确性核查 | 规范**无任何含「派单方式」的标题**（`派单方式` 为 `:29` 的加粗段落标签，非 heading）→ `AGENTS.md:56` 链接文字「规范 §2 派单方式」实际落到 §2 顶部（`:17`），需下移 12 行到 `:29`。可解析（AC-5 满足），精确性记建议 G-7 |
| `stat -f '%Sm'`（9 份文件） | README **07:48:19**（晚于 07:47 确认）；AGENTS.md／规范 **10:18:16**、spec.md **10:18:41**、result.md **10:19:26**（均晚于 09:43／09:47 授权）；bootstrap spec／result **09:49:07**（晚于 09:47 拍板）；`.gitignore` **00:19:06** → **确认早于落位，时序成立** |
| `git check-ignore -v docs/.DS_Store skills/.DS_Store` | `.gitignore:151:!docs/**`、`.gitignore:157:!skills/**`（负向规则重新纳入，**仍未被忽略**，G-2 既有问题沿用） |
| `git check-ignore -v .local/pm-qoder-collaboration-drafts/AGENTS.md` | **`.gitignore:117:.local/`**（exit 0，命中）→ AC-9 第三分句成立 |
| `ls -d "Audience Operation Workspace/revision-pm-qoder-collaboration"` | No such file or directory（首轮 S-1 目标仍不存在） |
| `git grep -n '用户直连' -- '*.md'` | 全仓**仅规范:359 一处**，已改为指向 §2 的 PM 协作模式 → 无残留矛盾 |
| `git grep -n 'SDD·TDD 实现者' -- '*.md'` | 仅 `AGENTS.md:53`、规范 `:23`，均为「不再路由／不经过」 → 无残留旧路由 |
| `grep -rn '确认真实发生过\|真实发生过' openspec/changes/` | 命中 8 处：`result.md:55`（**唯一**在 result.md 的出现，明确标注为历史引用）、`spec.md:127`（描述删除动作）、`review.md:220,221,222,225,270,280`（第二轮 B-2 冻结原文）→ **result.md 当前裁定处（:34）已无升格表述** |
| `grep -n 'NOT_PROVED' result.md` | `:34`（如实引用首轮裁定＋review.md:116 指针）、`:55`（历史引用）、`:59`（未验证项如实保留）、`:65`（v0.3 修复表） |
| `git show --stat --format='%H%n%ad%n%an' bce2fff` | .gitignore 2+／AGENTS.md 55+／规范 358+／openspec/README.md 63+，**4 files, 478 insertions**；**Thu Dec 3 00:28:17 2026 +0800**；`gadfly-hbo` → bootstrap/result.md:3,9-14 数字**全部属实**（本轮重新核验） |
| `git branch -r --contains bce2fff` | `origin/main`（＋`origin/HEAD -> origin/main`）→ bootstrap「已推送」属实 |
| `grep -n '不改写\|不因后续修正' openspec/README.md`；`sed -n '338,346p' 规范` | 实际行号＝**openspec/README.md:55**（不改写已确认部分）、**:59**（历史 FAIL/UNKNOWN/NOT_PROVED 不因后续修正而改写）；**规范:342**（不改写）、**:343**（历史事实保留）。据此判定 S-3 追加式修复合规 |
| `sed -n '345,361p' 规范` | §12 改动行现为 **359 行**，含「合并授权规则保留」，与 §2 一致 |
| 业务数据／依赖扫描 | 三份交付文档中 `.duckdb`／`data/raw/`／`COUNT(*)` 命中均为**治理规则文本与结构性事实**（18 表 `COUNT(*)=0`），且属未改动的既有行；无原始导出、清洗产物、报表或业务数值；AGENTS.md／README **无** `pip install`／`npm install`／新增 `requirements.txt`／新增外部 URL |
| `foundation/tests/verify_*.py` | **未运行（不适用）**：无 DDL／数据变更；规范 `:203`「纯文档」检查行明列为「差异格式、UTF-8 编码、引用完整性；不安装产品依赖」，未要求结构核验脚本；且其默认写已跟踪 `docs/` 报告，运行会越界 |
| **前两轮内容字节级完整性** | 追加前整文件 sha256 = `ef13a225f69d700a0d6a2a38c23e57367ebd8e7f5dc24d06f07a5a760436ac36`（300 行）；追加后取前 300 行重算 = **完全相同**。另按第二轮证据日志口径（首轮末行无换行）取前 117 行去尾换行重算 = `fa276dc0761996e7140ce50a5af0be23ea84f6ce66f07b0176000fe0da82f588`，与第二轮 `review-round1-sha256.txt` **完全相同** → **首轮 1～117 行、第二轮 118～300 行均逐字节未变，两轮 FAIL 事实与 B-1／B-2 原文未被改写** |

### AC-1～AC-9 全矩阵逐项状态（全量重核，不沿用前两轮）

| AC | 状态 | 独立证据（本轮实测） |
| --- | --- | --- |
| AC-1 | **PASS** | `AGENTS.md:50`「## Agent 分工与路由」；`:52` PM Agent 不代为实现／不自我复核／写入限 `AGENTS.md`、`README.md`、`docs/`、`openspec/`，不写实现代码、DDL 与控制面配置；`:53` 执行 Agent＝**Qoder 本体**、**不再路由到其 `SDD·TDD 实现者` 子 agent**；`:54` 独立复核＝**Qoder 的 `SDD·TDD 独立复核者` 子 agent**、Qoder 完成实施后调用、复核者不得参与候选任何部分、源文件只读＋临时文件只写 `.local/`。T-E1 全中 |
| AC-2 | **PASS** | 规范 `:19-25` 角色表含 **PM Agent 行（`:22`，含写入边界）**；`:23` 执行 Agent（Qoder）**默认由 Qoder 本体承担**、**不经过其 `SDD·TDD 实现者` 子 agent**；`:24` 独立复核 Agent＝**Qoder 的 `SDD·TDD 独立复核者` 子 agent**；`:27`「**本仓库采用 PM 协作模式**」含**工单载体＝`openspec/changes/<change-id>/` 的 spec 与任务目标执行清单**、GitHub Issue 仅可选、**不是开工前提**；「本仓库是用户直连模式」段已被替换（`git grep` 全仓无残留）。T-E2 全中 |
| AC-3 | **PASS** | 规范 `:359` §12 单行＝「用户直连改为[第 2 节](#2-角色与分工)的 PM 协作模式（PM Agent＋Qoder＋`SDD·TDD 独立复核者`）；**合并授权规则保留**」，与 §2 一致；`git grep 用户直连` 全仓仅此一处。T-E3 全中 |
| AC-4 | **PASS** | `README.md:5-9`「## 入口」三条链接（AGENTS.md／规范／建设方案）全部可解析；`:11`「当前进度以 AGENTS.md 为唯一来源，本文件不另维护进度状态」；`:15-26` 目录表由三列改**两列**，「目录占位」状态描述全部删除；「初始化阶段」过期进度、「当前进度说明」节、「说明」节均已删除。本轮 sha256 与第二轮相同、且与 v0.1 修订稿 `diff -q` **MATCH** → v0.3 未再改动。T-E4 全中 |
| AC-5 | **PASS** | 本轮独立重写检查器：三份交付文档 **DELIVERY_BAD_COUNT=0**；9 份文件 **UTF8-OK**；`AGENTS.md:56` 新增锚点 `#2-角色与分工` 对规范 §2 标题（`:17`）**PRESENT**；README 新增 `#7-数据不出网与副作用` PRESENT@211；AGENTS.md 既有 10 个规范锚点全可解析；规范无重复锚点。2 条 flag 均在 `review.md:54/:199` 的**前两轮引文**内（检查器同文件锚点口径误报），不属三份交付文档。T-E5 全中（锚点**精确性**另记建议 G-7，不影响可解析性） |
| AC-6 | **PASS** | 对 HEAD：仅 3 个跟踪文件被改，AGENTS.md 单 hunk 全落在分工节（50-57）、规范两 hunk（§2 全节＋§12 单行，`## 3.` 为上下文）、README 单 hunk 整体重写；`.gitignore` 无 diff。**v0.2→v0.3 增量隔离**：AGENTS.md 与规范各**仅 1 行替换**、README **0 行变化**、三份删除行集合完全相同 → 本轮改动严格限于 G-3／G-4。v0.1 修订稿→仓库差异**仅为声明修复点**（AGENTS 删1增2、规范 删0增2、spec 删2增51）。未跟踪产物仅 5 份 openspec md＋2 份既有 `.DS_Store`。T-E6 全中（`允许修改路径` 列表未含 bootstrap 目录一事记建议 G-9，其授权链完整见下） |
| AC-7 | **PASS（机制）** | 本轮复验由 `SDD·TDD 独立复核者` 在独立上下文执行、未参与候选任何部分，结论追加于本 `review.md`，实际结果在 `result.md`；符合 `openspec/README.md:29`「修改工程规范本身需要独立复核」与规范 `:136`／`:152`。注意：`result.md:3`／`:73` 现记「待第三轮复验」「第三轮复验：NOT_RUN」，**须由 PM 在本结论后如实更新**（属流程待办，非缺陷；本复核不改 result.md）。AC-7 满足指机制与记录，**不代表变更工程完成** |
| AC-8 | **PASS** | 规范 `:29` 与 `AGENTS.md:56` **各自**含派单规则。四处共同断言逐项比对**语义一致、无矛盾**：①一律标准 prompt 成稿（规范「PM Agent 给 Qoder」／AGENTS「PM→Qoder 的所有」，全称义相同）②由用户转交 ③Qoder 回执经用户带回 ④零散表述不构成派单。**8 项 prompt 要素**（任务类型、角色、背景、输入与候选、验收依据、约束、交付物、回执格式）与**必要性说明**现由规范 `:29` 单源承载，`AGENTS.md:56` 以「prompt 要素与必要性说明见…（单一权威）」明确委托，**无信息丢失、无第二份可漂移副本**；规范 `:29` 自身声明「本段为派单规则的单一权威，`AGENTS.md` 只放要点与指针」，与实际形态相符。**口径判定**：AC-8「两处表述一致」取**语义一致／无矛盾**，与 AC-2 同一措辞同口径（第二轮已确立并沿用）；粒度差异是 G-3 的修复目标，且由 **`spec.md:129` v0.3 追加段明文记载**（「规范 §2『派单方式』为单一权威（含完整要素）；AGENTS.md 分工节改为要点＋指针」），并与 `AGENTS.md:5`／规范 `:13`「只放入口与指针，不复制完整规则」相容。T-E8 全中 |
| AC-9 | **PASS** | 三分句分别判定：**(a) 状态行含主体＋日期＋原话并可追溯 → 满足**：`spec.md:3` 实写「状态：**已确认（用户，2026-12-03：07:47「确认，直接落」、09:43「先把规则补入」、09:47 交付拍板；完整原话与边界见「确认记录」）**」——确认主体「**用户**」在行内、**确认日期 2026-12-03 与三个时点**在行内（不再是版本日期）、**两条逐字原话**在行内（含决定落地的 07:47 关键授权）、并保留指向 `:5-10` 的指针；符合全局 SDD 硬门第 1 条「已确认（用户＋日期）」＋附原话的格式。09:47 以「交付拍板」标签呈现而非逐字原话，属**该次授权的原话未在行内**，但 AC-9 字面为「含确认主体＋日期＋原话**并可追溯**」，未要求三次原话全部内联，且完整原话与边界在 `:10` 载明、指针明确 → 字面要求已满足，精确性记建议 G-11。**(b) result.md 附证据指针 → 满足**：`result.md:7`「确认证据：spec.md「确认记录」，2026-12-03 07:47 原话「确认，直接落」；**边界：仅本变更声明的三份文档与本目录记录，不含 Git 提交、推送、合并**」，可定位到 `spec.md:8`，且**边界已同行完整引用**（G-5 修好）。**(c) 起草产物脱离可跟踪范围 → 满足**：旧目录 `ls -d` 报 No such file＋`.local/pm-qoder-collaboration-drafts/` 命中 `.gitignore:117:.local/`＋`git ls-files --others --exclude-standard` 不含它。T-E9／T-E10／T-E11 全中 |

### 第二轮发现修复判定（逐条）

| 第二轮项 | 判定 | 独立证据 |
| --- | --- | --- |
| **B-2（阻断·失实转述复核裁定）** | **已修复** | `result.md:34` 现为「复核裁定原文：**「用户确认是否真实发生＝NOT_PROVED」**（review.md:116，复核者无法据现有材料证明）；修复路径为补录确认主体＋日期＋原话」——与 `review.md:116` 首轮原文**语义与状态词完全一致**，并带行号指针。全文扫描：`result.md` 中旧升格短语**仅在 `:55` 出现一次**，且明确标注「**本文件 v0.2 前的首轮记录曾写**「裁定：确认真实发生过但记录缺失」，将复核者的 NOT_PROVED 升格为已证明事实。**已于 v0.3 修正为如实引用**」→ 属清晰标注的历史引用，与 `:34` 的当前如实引用**不冲突**，读者不会误认为当前裁定（派发方明列此项除外）。`result.md:59` 仍如实保留「四条授权原话真实性＝NOT_PROVED」。`spec.md:127` 的处置描述与实测一致。**review.md 前 300 行 sha256 与追加前完全相同**，未为迁就转述而改写复核原文 |
| **S-2（应修·状态行未内联三要素）** | **已修复** | `spec.md:3` 三要素均在行内：主体＝用户、日期＝2026-12-03（07:47／09:43／09:47）、原话＝07:47「确认，直接落」＋09:43「先把规则补入」，并保留「完整原话与边界见「确认记录」」指针。**AC-9 第一分句由第二轮 FAIL 转为 PASS**（口径与依据见上表 AC-9）。修改对象是状态行本身（B-1/S-2 修复对象），未改写 v0.1／v0.2 已确认正文，符合 `openspec/README.md:55`／规范 `:342` |
| **S-3（应修·规格内部矛盾）** | **已修复（追加式，合规）** | `spec.md:121` v0.3 追加段明文：「v0.1「未决问题」中的 Git 提交方式、v0.2「不做（追加）」中的 `bce2fff` 补录，均已由 2026-12-03 09:47 用户拍板覆盖（见「确认记录」交付拍板条目）：Git 提交交 Qoder 执行（前置：复验 PASS）；`bce2fff` 补录已完成（`openspec/changes/engineering-workflow-bootstrap/`）。**两处原文保留不改，以本段与确认记录为准**。G-2 维持「随下一任务出 spec」」——**点名两处原位置**、给出取代依据与生效口径，正是第二轮建议的「追加而非改写」修法。实测 `spec.md:91`／`:113` 原文逐字未改（v0.1→v0.3 仅删 2 行，均为状态行与背景标题），v0.2 已确认正文 30/31 行逐字保全。三份记录交叉核对**无矛盾**：`:121` ↔ `:10`（09:47 三项原话完整）↔ `result.md:73`（Git 交 Qoder、前置复验 PASS、不含合并 main）↔ `result.md:79`（bootstrap 已完成、历史 NOT_RUN 保留）↔ 工作区确实存在 bootstrap 两份记录（mtime 09:49:07）。残留「顺序阅读无前向指针」记建议 G-8，不影响矛盾已消除的判定 |
| **G-3（建议·派单规则双写漂移）** | **已修复** | 规范 `:29` 保留完整 8 要素并新增「**本段为派单规则的单一权威，`AGENTS.md` 只放要点与指针**」；`AGENTS.md:56` 由全文副本改为**要点（4 条共同断言）＋指针**，并标注「（单一权威）」。双写副本已消除，与 `AGENTS.md:5`「本文件只放入口与指针，不复制完整规则」及规范 `:13` 相容。本轮增量隔离证明两份角色文档**各仅 1 行替换**，无其他改动 |
| **G-4（建议·人工转交必要性）** | **已修复** | 规范 `:29` 新增「**必要性**（规范 §5.3「人的操作」核对依据）：PM 与 Qoder **分属不同运行时**，用户转交是当前两者之间**唯一受控的通信通道**，属不可替代的协作取舍；将来若具备受控直连通道，**应再评估取消该人工环节**」→ 目的、必要性证据与退出条件三者齐备，使规范 `:175`「新增必做动作有目的和必要性证据」在规范内自足，不再仅依赖 spec 的授权指针 |
| **G-5（建议·原话引用连边界）** | **已修复** | `result.md:7` 已在**同一行**完整载出边界：「…07:47 原话「确认，直接落」；**边界：仅本变更声明的三份文档与本目录记录，不含 Git 提交、推送、合并**」，与 `spec.md:8` 边界逐字一致，引用自足，符合全局 SDD 硬门第 3 条 |
| **G-6（建议·背景节证据指针）** | **已修复** | `spec.md:16` 标题现为「## 背景（用户已确认的决定；**确认证据见「确认记录」07:41／07:47 条目**）」，指针可定位到 `:7-8`；该标题是 v0.1→v0.3 唯一被改的另一行，属声明修复点 |
| **G-2（建议·沿用·范围外）** | **未做，处置合规** | `git diff --name-only -- .gitignore` 为空、mtime `00:19:06` 早于 `bce2fff` → PM **未擅自改** `.gitignore`（符合 `spec.md:52,113,121`）；`docs/.DS_Store`、`skills/.DS_Store` 仍因 `.gitignore:151 !docs/**`、`:157 !skills/**` 未被忽略。`spec.md:121` 与 `result.md:80` 均记「随下一任务出 spec」（用户 09:47 第 3 项），`result.md:78` 明写「提交时逐文件添加、排除全部 `.DS_Store`，禁止 `git add -A`」，与规范 `:189`「只纳入本任务文件」一致。**提交前仍须逐文件排除**，该项不阻断本变更 |
| **G-1（首轮建议·第二轮已确认修好）** | **保持已修复** | `AGENTS.md:57` 逐字＝「各 Agent（含 Qoder 本体与复核子代理）开工前先读本文件与工程规范；项目规则优先于子代理内置指令」，v0.3 未改动 |
| **S-1（首轮应修·第二轮已确认修好）** | **保持已修复** | 旧目录不存在；4 份修订稿保留于 `.local/pm-qoder-collaboration-drafts/`（mtime 07:43）；`git check-ignore -v` 命中 `.gitignore:117:.local/`；未跟踪清单不含它 |

### 分级发现（本轮）

#### 阻断（BLOCKER）

**无。** 第二轮阻断项 B-2 已实测修复，本轮未发现新的阻断项。

#### 应修（SHOULD-FIX）

**无。** 第二轮应修项 S-2／S-3 均已按仓库「追加而非改写已确认部分」的规定修好；本轮未发现新的应修项。

#### 建议（SUGGESTION，均不阻断交付）

- **G-7 `AGENTS.md:56` 链接锚点只能落到 §2 顶部，无法精确锚定「派单方式」段**
  - 链接文字为「规范 §2 派单方式」，锚点 `#2-角色与分工` 指向规范 `:17` 的 §2 标题；实测规范**无任何含「派单方式」的标题**（该段是 `:29` 的加粗段落标签），读者需再下移 12 行。
  - 影响：仅导航精度，**AC-5「可解析」已满足**（锚点 PRESENT、BAD=0），不构成缺陷。
  - 建议：若后续愿再动规范 §2（在允许修改路径内），可把 `:29` 升为 `### 派单方式` 小标题并把链接改为 `#派单方式`；本轮**不要求**，因其超出第二轮发现清单范围且会改动已 PASS 的 §2 结构。
- **G-8 `spec.md:91`／`:113` 无前向指针，顺序阅读会先读到已被取代的「待用户指示」「待用户决定」**
  - 覆盖声明只在 `:121`（v0.3 追加段），`:91`／`:113` 处无提示。
  - 影响：读者若只读 v0.1／v0.2 段会误判 Git 提交方式与 bootstrap 补录仍未定；但 `:3` 已标 v0.3、`:117` 标题明示「处置第二轮复验 FAIL」、`:121` 点名两处原位置并声明「以本段与确认记录为准」，且 `openspec/README.md:55`／规范 `:342` **禁止改写已确认部分**，追加式覆盖是仓库规定的唯一合规机制 → **S-3 判定为已修复**，此项仅为可读性优化。
  - 建议：在不改写已确认正文的前提下增加导航（例如在「未决问题」节标题后**新增一行独立说明**「本节为 v0.1 当时状态，最新状态见 v0.3 追加段」，或在 `:3` 状态行附近加版本导航）。属可选润色。
- **G-9 `spec.md:56-61`「允许修改路径」未列 `openspec/changes/engineering-workflow-bootstrap/`**
  - 本次交付将含该目录（2 份 md），而冻结的 v0.1 路径清单只有四条。
  - 判定：**不属越界**——授权链完整且可追溯：`spec.md:10` 完整引用 09:47 原话第 2 项「给 bce2fff（规范首次建立）补 openspec 记录，让新规矩从第一批交付自洽」＋对应决定「另建 `engineering-workflow-bootstrap` 追溯补录」，`:121` 追加段记载已完成，`result.md:79` 记载随本次交付一并提交；符合规范 `:112`「每项额外改动均对应…用户已批准的范围变更」与 `openspec/README.md:55`「范围变更须由用户确认后另起版本说明段」。AC-6 字面只约束三份跟踪文档的 diff 范围，亦已满足。
  - 建议：后续追加段中显式写一句「允许修改路径追加 `openspec/changes/engineering-workflow-bootstrap/`（09:47 授权）」，让范围受控有字面依据，便于审计。
- **G-10 `result.md:65`「升格表述已删除」与 `:55` 保留历史引用之间的措辞张力**
  - `:65` 写「升格表述已删除」，但全文扫描仍能在 `:55` 命中该短语（作为**明确标注的历史引用**，派发方已明列除外）。
  - 影响：极低——`:55` 的「曾写」「已于 v0.3 修正为如实引用」标注清晰，不会误读为当前裁定；仅措辞略过宽。
  - 建议：改为「升格表述已从首轮记录节删除（`:55` 作为历史引用保留并标注）」，使陈述与全文扫描结果字面自洽。
- **G-11 `spec.md:3` 状态行中 09:47 一次以「交付拍板」标签呈现，未内联该次原话**
  - 另两次（07:47／09:43）均为逐字原话，09:47 为四字概括；完整原话与三项决定在 `:10`。
  - 影响：只读状态行者看不到该次授权的原话与边界，需跳一节；**AC-9 字面已满足**（含主体＋日期＋原话＋可追溯指针，未要求三次原话全部内联），故不判应修。
  - 建议：把「09:47 交付拍板」改为「09:47「交 Qoder 一并提交」等三项拍板」或标注「（摘要）」，使行内三项呈现方式一致。
- **G-2（沿用·范围外）** `.DS_Store` 未被忽略，`.gitignore` 修复随下一任务出 spec；**提交前逐文件排除**（见上表）。
- **交付说明须带出的事项（规范 `:161` §5.2-4；非缺陷，属交付纪律提醒）**：本次 Git 交付说明须如实带出 ①`engineering-workflow-bootstrap` 的**独立复核 NOT_RUN**（其 `result.md:24`／`spec.md:8-9` 已如实标注，**不得因 bundled 而被视为已复核**）②**授权原话真实性 NOT_PROVED** ③Git 范围＝工作分支提交、推送、开 PR，**不含合并 main**（合并须另行授权，规范 `:187`）④逐文件 add、排除 2 份 `.DS_Store`、禁 `git add -A`（规范 `:189`）。按本轮实测，应纳入的文件恰为 **8 份**：3 份修改的跟踪文档＋5 份 openspec md。

### 专项检查（规范 §5.3 ＋ 复核指令）

| 检查项 | 结论 | 依据 |
| --- | --- | --- |
| 四点原则 | **PASS** | 属环境与治理职责（角色分工／派单纪律／单一权威），不侵入 Agent 自主选方法与工具；未重复第三方或既有能力；G-4 修复后「用户转交」这一新增必做人工环节在规范 `:29` 内**自足载明目的、必要性证据与退出条件**，符合 `:175`；G-3 修复后规则单源化，减少后续维护性人工同步 |
| 数据不出网（§7） | **PASS** | 纯文档，无新增依赖、无出网路径（AGENTS／README 无新增外部 URL、无安装命令）；可跟踪＋未跟踪清单仅 3 份修改文档＋5 份 md＋2 份 `.DS_Store`，无真实数据；未触碰 `data/`；**本轮未读取或复制 `data/`** |
| 表结构零漂移（§9.1） | **不适用** | 无 `foundation/sql/`、`foundation/tests/` 改动（`git status` 过滤 NONE） |
| 来源值域单一权威（§8.2） | **不适用** | 无 `control/` 改动、无第二份枚举 |
| 真实数据边界（§9.3） | **PASS** | 三份文档与 5 份记录全文无原始文件、清洗中间产物或业务数值；`.duckdb`／`data/raw/`／`COUNT(*)` 命中均为治理规则文本与结构性事实（18 表 `COUNT(*)=0`），且属未改动的既有行 |
| 人的操作 | **PASS** | 新增必做动作＝用户转交派单／回执；必要性证据已由 G-4 写入规范 `:29`（不同运行时、唯一受控通道、可再评估），并有用户 09:43 显式拍板（`spec.md:9`）；README 指针化与 G-3 单源化均**减少**人工维护 |
| 是否重复已有能力 | **PASS** | 仅重写既有角色定义，未另立重复能力；README 指向 AGENTS.md 单源；**派单规则由双写改为规范单源＋AGENTS 指针，重复副本已消除**（G-3 修好）。AGENTS.md 与规范 §4.6 的进度双写属 `spec.md:50` 明示「不做事项」，留后续独立变更 |
| 隐藏副作用 | **PASS** | 无代码、无写入、无运行期副作用；本轮实测唯一提交卫生隐患为 2 份 `.DS_Store`（G-2，范围外，已要求逐文件排除）；档案层面的失实转述隐患（B-2）**已消除** |
| 状态词是否真实 | **PASS** | `result.md` 的 PASS（`:22,23,24,25`）、「不适用」（`:26`）、NOT_RUN（`:27,73`）经本轮独立复现**均属实**：diff 范围、UTF-8、引用完整性可复现；`:23` 的 v0.1「四份全 MATCH」为历史声明，本轮以「v0.1 修订稿＋声明增量＝仓库」独立佐证（README 逐字节 MATCH，其余差异仅为声明修复点），无未声明漂移；`:73`「第三轮复验 NOT_RUN」在本结论作出前属实；`:77` 明写「第三轮复验通过前不满足 §5.2 工程完成条件」，未提前宣称完成。**`:34` 已如实引用 NOT_PROVED，B-2 的失实升格已删除**；`:59` 未验证项如实保留 |
| 确认门真实性 | **记录层面 PASS／原话真实性 NOT_PROVED** | 记录存在且齐备：`spec.md:5-10` 四条授权均含主体（用户）＋日期＋逐字原话＋**边界完整引用**（07:47 条明载「仅本变更声明的三份文档与本目录记录；不含 Git 提交、推送、合并」；09:47 条三项原话完整引用并载明前置条件「复验 PASS」）；状态行三要素已内联（S-2 修好）；`result.md:7` 引用同行连边界（G-5 修好）；**时序独立佐证**：README mtime 07:48:19 > 07:47、v0.3 文档 10:18:16／记录 10:18:41-10:19:26 > 09:43／09:47、bootstrap 09:49:07 > 09:47 → 确认早于落位。三份记录在确认事实层面**无相互矛盾**。**但原话是否确为用户所说，仓库内无可核验原始对话记录 → NOT_PROVED**（不因格式齐备而判 PASS）。无 UI 变更，Demo 门**不适用** |
| 规格内部一致性 | **PASS** | S-3 的追加式覆盖已消除 `:91`／`:113` 与 `:10`、`result.md` 的矛盾；v0.1 正文除 2 处声明修复点外逐字保留、v0.2 已确认正文 30/31 行逐字保全（唯一差异为状态行本身，属 S-2 修复对象）；`:121` ↔ `:10` ↔ `result.md:73,79` ↔ 工作区实物四者一致。残留可读性与路径清单精确性问题记 G-8／G-9，均不构成矛盾 |
| 前两轮事实是否被改写 | **PASS** | 前 300 行 sha256 与追加前完全相同（`ef13a225…6ac36`）；前 117 行按首轮无尾换行口径重算 = `fa276dc0…f588`，与第二轮留存值完全相同 → 首轮 FAIL／B-1／NOT_PROVED 原文、第二轮 FAIL／B-2／S-2／S-3 原文**均逐字节保留** |
| bootstrap 记录事实性（附带核对，非完整复核） | **PASS（事实性）** | `git show --stat bce2fff` 实测 55／358／63／2、4 files **478 insertions**、**Thu Dec 3 00:28:17 2026 +0800**、`gadfly-hbo`，与其 `result.md:3,9-14` 逐项相符；`git branch -r --contains` 命中 `origin/main` → 「已推送」属实；「历史 NOT_RUN 事实保留」**属实**：`result.md:24` 独立复核 NOT_RUN 且「不追认、不改写」、`:25` 确认门当时未落 spec 状态行且授权为 Qoder 转述非直接证据、`:16` 验证事实明标「来源：原提交信息自述，本次补录未复跑」、`spec.md:8-9` 同样如实标注转述来源与不追认结论；两份文件 sha256 与第二轮相同（`8c6ea0e5ae73a5e5`／`99ddcd9b3aca4295`）→ v0.3 未改动。**该变更的完整独立复核本轮未做** |

### 总体结论（第三轮复验）

**PASS**

- **阻断项：无。应修项：无。** 第二轮的阻断 B-2 与应修 S-2／S-3 **均已实测修复**，建议 G-3／G-4／G-5／G-6 **均已落地**，G-2 未做属声明范围外且未擅改 `.gitignore`（处置合规）。
- **AC-1～AC-9 全矩阵重核：9/9 PASS**（AC-7 为机制满足；AC-8 取语义一致／无矛盾口径，粒度差异由 `spec.md:129` 明文记载；AC-9 三分句均满足）。不沿用前两轮任何 PASS，全部本轮独立取证。
- **本轮改动范围严格受控**：v0.2→v0.3 在跟踪文档上仅 AGENTS.md 与规范**各 1 行替换**、README **0 行变化**，删除行集合完全相同；spec 仅状态行＋背景标题＋追加段；result 仅记录修正。无范围蔓延、无未声明漂移。
- **前两轮 FAIL 事实字节级未被改写**（sha256 双重自证）。
- 本轮共 **5 条新建议（G-7～G-11）＋ G-2 沿用**，全部为可读性／措辞精确性／导航类，**不阻断交付**，可留后续处理。
- **本 PASS 的边界（不得扩大解释）**：①它只是**独立复核**结论，不代替工程检查、Git 推送与产品验收（`AGENTS.md:45`、规范 `:164`）②**授权原话真实性仍为 NOT_PROVED**，本 PASS 不证明四条原话确为用户所说③**Git 提交／推送／合并仍为 NOT_RUN**，本复核未做任何 git 写操作④`engineering-workflow-bootstrap` 的**完整独立复核未做**，其自身 NOT_RUN 状态须由交付说明如实带出，不得因 bundled 而被视为已复核⑤本轮**未做变异测试**（纯文档，不适用）。
- **对 Git 交付单的前置门判定**：09:47 授权的前置条件「复验 PASS」**已满足**。交付范围须严格限于 `result.md:73`／`:78` 所载：工作分支提交、推送、开 PR，**不含合并 main**；逐文件 add（应纳入 8 份文件），**排除 `docs/.DS_Store`、`skills/.DS_Store`，禁止 `git add -A`**。交付说明须带出上文「交付说明须带出的事项」四项。
- **PM 待办（流程，非缺陷）**：本复核不改 `result.md`；PM 须在本结论后把 `result.md:3`／`:73` 的「待第三轮复验」「第三轮复验：NOT_RUN」如实更新为第三轮结论（PASS）与本轮证据位置，并保留全部 NOT_PROVED／NOT_RUN 未验证项。

### 不适用项 / 未验证项（如实记录，不记 PASS）

- **变异测试：不适用**——纯文档变更，无可变异实现代码，无会因实现被改坏而失败的测试；本轮**未复制工作区、未临时造测试**（前两轮同结论）。全量档要求的变异测试在此类候选上无可执行对象，如实记不适用而非 PASS。
- **`foundation/tests/verify_*.py`：不适用（未运行）**——无 DDL／数据变更；规范 `:203`「纯文档」检查行只要求差异格式、UTF-8、引用完整性；且其默认写入已跟踪 `docs/` 报告，运行会越界。
- **UI／Demo 确认门、同视口对照、浏览器亲自查看：不适用**——无 UI 变更。
- **表结构零漂移／来源值域单一权威／真实数据不落标准表：不适用**——无 DDL、无 `control/` 改动、无数据写入。
- **授权原话真实性：`NOT_PROVED`**——`spec.md:7-10` 四条原话（07:41「直接起草修订稿…」、07:47「确认，直接落」、09:43「先把规则补入」、09:47「1. 交 Qoder 一并提交　2. 给 bce2fff…补 openspec 记录…　3. 随下一个任务一起出 spec」）对应的用户对话发生在 PM 会话，**仓库内无独立可核验副本**。本轮能核且已核的是：**格式齐备性**（主体＋日期＋逐字原话＋边界）、**时序**（落位 mtime 晚于对应授权时刻）、**三份记录无矛盾**、**状态行三要素内联**；「原话是否确为用户所说」**无法据仓库证据证明**，不因格式齐备而判 PASS。
- **Git 提交／推送／合并：`NOT_RUN`**——HEAD 与 `origin/main` 仍同为 `bce2fff`、无 staged、无新提交；本复核未做任何 git 写操作。
- **`engineering-workflow-bootstrap` 的完整独立复核：本轮未做**——属另一变更、不在本候选范围；仅核对其事实性陈述（`git show --stat` 数字、提交时间、`origin/main` 包含关系、历史 NOT_RUN 保留）**全部属实**。其 `result.md:24` 独立复核 NOT_RUN、`:25` 授权为 Qoder 转述非直接证据，均如实标注，本轮未见升格。
- **范围外既有实现合规性：未判定**——`foundation/`、`control/`、`data/`、既有前端原型仅确认本候选未触碰，不据此宣称其已合规。
- **`result.md:3`／`:73` 的第三轮状态更新：待 PM 执行**——本复核不改 result.md。
- **更正说明（不改动冻结原文）**：第二轮 `review.md:190`／`:233`／`:238` 把「不改写 spec 已确认部分」引为 `openspec/README.md:34`，本轮实测该规则实际在 **`openspec/README.md:55`**（配套的历史事实保留规则在 `:59`）；`规范:342` 的引用**正确**（配套 `:343`）。前两轮内容按追加纪律不得改写，故在此更正行号，本轮判定一律以实测行号为准。

### 只读纪律自证

- **未改任何源文件、测试或规格**：本轮写入仅两处——本 `review.md`（**仅追加**第三轮段，前 300 行 sha256 双重自证未变）与 `.local/pm-qoder-collaboration-recheck-r3/`（检查器、diff、命令输出）。`AGENTS.md`、`README.md`、`docs/engineering-workflow.md`、`spec.md`、`result.md`、bootstrap 两份记录、`.gitignore` 均**未被本轮修改**（README 与 bootstrap 两份的 sha256 与第二轮留存值相同；AGENTS.md／规范 mtime 10:18:16、README 07:48:19、spec.md 10:18:41、result.md 10:19:26，均早于本轮开工，本轮未触碰）。
- **未做任何 git 写操作**：仅执行 `status`／`diff`／`rev-parse`／`log`／`show`／`grep`／`ls-files`／`check-ignore`／`branch -r --contains` 等只读命令；无 add／commit／push／checkout／stash／reset／switch。
- **未读取或复制 `data/`**：本轮所有读取限于三份交付文档、`openspec/`、`.gitignore` 规则查询与前两轮 `.local/` 证据；未构造隔离副本（变异测试不适用）。
- **临时文件只写项目忽略目录**：`git check-ignore -v` 确认 `.local/pm-qoder-collaboration-recheck-r3/` 命中 `.gitignore:117:.local/`，不会进入提交；目录内无业务数据。
- **未用作者自测代替独立验证**：`result.md` 的每条 PASS 均本轮重新取证（diff 范围、UTF-8、链接锚点、落位一致性、bootstrap 数字、ignore 命中、时序），检查器为本轮独立重写，未 import 前两轮脚本。
