# spec · gitignore-dsstore-fix

版本 v0.1 · 2026-12-03 · 起草：PM Agent · 状态：已确认（用户，2026-12-03 13:05，原话：「确认」；边界：按本 spec 声明范围实施，Git 交付沿用既有授权模式——Qoder 提交＋推送＋开 PR，squash 合并须用户另行授权）

## 本轮目标与预期交付

修复 `.gitignore` 负向规则导致 `.DS_Store` 被重新纳入的既有缺陷（G-2），并落实 pm-qoder-collaboration 第三轮复核的四条文档级遗留建议（G-7／G-8／G-9／G-11）。上一变更的合并补记（`pm-qoder-collaboration/spec.md` 11:37 条目、`result.md` 合并节）已在工作区，随本变更一并提交。纯配置与文档变更，不含实现、DDL 或数据操作。

## 背景

- G-2：`.gitignore` 顶部忽略 `.DS_Store`，但末尾负向规则 `!docs/**`（:151）、`!skills/**`（:157）将其重新纳入，`git status` 长期出现两份未跟踪 `.DS_Store`，提交时必须人工排除（pm-qoder-collaboration 的 Git 交付即受此影响）。用户 2026-12-03 09:47 指示随本任务出 spec。
- G-7～G-11 为第三轮复核（PASS）的非阻断建议，复核者明确留待后续；G-10 已落实，不在本变更。
- PM 调研事实（2026-12-03 只读核验）：**无已跟踪的 `.DS_Store`**（`git ls-files` 为空），无需 `git rm --cached`；`data/aow.duckdb`、`.local/`、`node_modules/` 的忽略行为正常。

## 完整可观察结果

1. `git status --short` 不再出现任何 `.DS_Store`；`git check-ignore -v docs/.DS_Store skills/.DS_Store` 命中 `.gitignore` 末尾的新排除规则。
2. 既有忽略与保留行为无回归：`data/`、`.local/`、`node_modules/`、`dist/` 仍被忽略；`docs/`、`control/`、`foundation/`、`skills/` 下的源码与文档仍可正常跟踪。
3. 规范 §2 的派单规则位于可精确锚定的小标题下，AGENTS.md 指针落到该锚点。
4. `pm-qoder-collaboration/spec.md` 中已被取代的「待用户指示／待用户决定」处有近距导航说明；允许修改路径扩展有字面依据；状态行三次确认的呈现一致。
5. 上一变更的合并补记随本变更入库后，`pm-qoder-collaboration` 工作区无残留修改。

## 验收条目

| 标识 | 验收内容 |
| --- | --- |
| AC-1 | `.gitignore` 在末尾「明确保留」负向块**之后**追加系统垃圾文件重排除（至少 `.DS_Store`，可含 `._*`）；`git check-ignore -v docs/.DS_Store skills/.DS_Store` 命中新规则；`git status --short` 无任何 `.DS_Store` |
| AC-2 | 忽略行为回归抽查通过：`data/aow.duckdb`、`data/raw/` 内样例文件、`.local/`、`node_modules/`、`dist/` 均被忽略；`!docs/**` 等负向保留块原样保留，`docs/`、`control/`、`foundation/sql/`、`skills/` 内文件保持可跟踪（`git check-ignore` 反向抽查不命中） |
| AC-3 | G-7：规范 §2 派单方式段调整为 `### 2.1 派单方式` 小标题（置于 §2 末尾，避免吞并「并行与写入归属」段），段内规则文字不变；AGENTS.md 分工节指针锚点更新为 `#21-派单方式` 且可解析 |
| AC-4 | G-8：`pm-qoder-collaboration/spec.md` 的「未决问题」节与 v0.2「不做（追加）」相关处各新增一行导航说明（引用块形式，指向 v0.3 状态更新与确认记录），**不改动任何已确认原文句子**；G-9：v0.3 段追加「允许修改路径扩展至 `openspec/changes/engineering-workflow-bootstrap/`（依据：确认记录 09:47 第 2 项）」；G-11：状态行 09:47 项内联关键原话或标注「（摘要）」，与另两次呈现一致 |
| AC-5 | 上一变更的合并补记（spec 11:37 条目、result.md 合并节）原样随本变更提交，除 AC-4 声明的追加外不对 `pm-qoder-collaboration` 已合并内容做其他改动 |
| AC-6 | diff 范围受控：仅 `.gitignore`、`docs/engineering-workflow.md`（§2 派单段与小标题）、`AGENTS.md`（指针行）、`openspec/changes/pm-qoder-collaboration/spec.md`（AC-4 追加）、`result.md`（合并补记）及本变更目录；UTF-8 无乱码；相关链接锚点可解析 |
| AC-7 | 独立复核由 Qoder 调用 `SDD·TDD 独立复核者` 完成，结论写入本目录 review.md |

## 范围与不做事项

**做**：AC-1～AC-5 声明的改动与本变更记录。

**不做**：

- 不删除任何已跟踪文件；不改 `!docs/**` 等负向保留块本身
- 进度双写收编、`requirements.txt`（仍为独立变更）
- 旧 feat 分支清理（另议）
- 任何代码、DDL、`data/` 操作；`.DS_Store` 之外的忽略规则重构
- Git 提交、推送、合并（按既有授权模式另行执行）

## 允许修改路径

- `.gitignore`（仅末尾追加重排除块）
- `docs/engineering-workflow.md`（仅 §2 派单方式段的位置／小标题，规则文字不变）
- `AGENTS.md`（仅分工节派单条的指针锚点）
- `openspec/changes/pm-qoder-collaboration/spec.md`（仅 AC-4 声明的追加；11:37 补记已在工作区）
- `openspec/changes/pm-qoder-collaboration/result.md`（仅已有的合并补记）
- `openspec/changes/gitignore-dsstore-fix/`（本目录全部文件）

## 关键边界

- 纯配置与文档变更：不触碰 `data/`，不运行写入库操作，不引入依赖。
- `pm-qoder-collaboration/spec.md` 已确认内容只增不改：G-8 导航行为新增引用块，G-9／G-11 为追加与状态行完善，原句保留。
- 独立复核保持只读，临时文件只写 `.local/`；`.gitignore` 修改后须实际验证（不接受仅凭文本推断的 PASS）。

## 适用检查计划

| 检查 | 方式 | 期望 |
| --- | --- | --- |
| 忽略行为 | `git check-ignore -v` 正向（AC-1）与反向（AC-2）抽查；`git status --short` | AC-1／AC-2 全过 |
| diff 范围 | `git diff` 逐文件核对 | AC-6 |
| 链接与锚点 | 解析 AGENTS.md 新锚点与规范小标题 | AC-3 |
| 编码 | UTF-8 校验 | 无乱码 |
| 结构核验脚本 | **不适用**：无 DDL／数据变更，不运行，不记 PASS | — |
| 独立复核 | Qoder 调用 `SDD·TDD 独立复核者`，按 AC-1～AC-6 核对 | review.md 落位 |

## 任务目标执行清单

1. **起草 spec**（PM）——完成条件：本 spec 落位，调研事实核验
2. **用户确认**（用户）——完成条件：明确确认或修改意见
3. **实施**（Qoder）——完成条件：AC-1～AC-5 改动落地，忽略行为实测通过
4. **独立复核**（Qoder 调用 `SDD·TDD 独立复核者`）——完成条件：review.md 落位，发现已处理
5. **Git 交付**（Qoder，用户授权后）——完成条件：工作分支提交（含上一变更合并补记）、推送、PR；squash 合并须用户另行授权
6. **收尾**（PM）——完成条件：result.md 记录实际结果；合并后 main 快进核验

## 未决问题

- Git 交付是否沿用上一变更的授权模式（Qoder 提交＋推送＋开 PR，合并单独授权）——默认沿用，如无异议按此执行。
