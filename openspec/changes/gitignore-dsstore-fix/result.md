# result · gitignore-dsstore-fix

2026-12-03 · 执行：Qoder（实施与自验） · 状态：实施完成、自验通过，待独立复核与 Git 交付

## 实际交付

| 文件 | 实际改动 | 对应验收 |
| --- | --- | --- |
| `.gitignore` | 末尾「明确保留」负向块**之后**追加 6 行重排除块（注释 3 行＋`.DS_Store`＋`._*`＋空行）；负向保留块本身一字未动 | AC-1 |
| `docs/engineering-workflow.md` | 派单方式段移至 §2 末尾并升为 `### 2.1 派单方式` 小标题；「并行与写入归属」段保持独立且在前；段内规则文字逐字不变 | AC-3 |
| `AGENTS.md` | 分工节派单条指针由 `#2-角色与分工` 改为 `#21-派单方式`，链接文字同步为「规范 §2.1 派单方式」（仅该行） | AC-3 |
| `openspec/changes/pm-qoder-collaboration/spec.md` | 四处追加：未决问题节导航引用块、v0.2「不做（追加）」导航引用块、v0.3 段「允许修改路径扩展」（G-9）、状态行 09:47 项内联关键原话＋「（摘要）」（G-11） | AC-4 |
| `openspec/changes/pm-qoder-collaboration/result.md` | **未触碰**，上一变更的合并补记原样保留（18 增 15 删） | AC-5 |

## 验证证据（实际命令与结果）

### AC-1 忽略修复：PASS

```
$ git check-ignore -v docs/.DS_Store skills/.DS_Store
.gitignore:164:.DS_Store	docs/.DS_Store
.gitignore:164:.DS_Store	skills/.DS_Store
exit=0

$ git status --short
 M .gitignore
 M AGENTS.md
 M docs/engineering-workflow.md
 M openspec/changes/pm-qoder-collaboration/result.md
 M openspec/changes/pm-qoder-collaboration/spec.md
?? openspec/changes/gitignore-dsstore-fix/
```

两份 `.DS_Store` 均命中**新规则**（`.gitignore:164`，非顶部第 8 行），`git status --short` **无任何 `.DS_Store`**。

### AC-2 忽略行为回归抽查：PASS

应仍被忽略（`git check-ignore -v` 命中）：

| 路径 | 命中规则 |
| --- | --- |
| `data/aow.duckdb` | `.gitignore:92:*.duckdb` |
| `data/raw/_incoming/channel/品牌渠道店铺账号等信息表.xlsx` | `.gitignore:106:data/raw/*` |
| `.local/` | `.gitignore:117:.local/` |
| `node_modules/` | `.gitignore:23:node_modules/` |
| `dist/` | `.gitignore:33:dist/` |

应保持可跟踪（`git check-ignore` **不命中**）：`docs/engineering-workflow.md`、`control/source_registry.yaml`、`foundation/sql/001_product_info_schema.sql`、`foundation/tests/verify_product_info_schema.py`、`skills/aow-data-ingestion/.gitkeep`、`AGENTS.md`、`README.md`、`openspec/README.md` —— 8/8 全部可跟踪。

负向保留块原样：`git diff .gitignore` 为**纯追加 6 行**，`!docs/**` 等 9 条负向规则零改动。

### AC-3 小标题与锚点：PASS

脚本实测（`python3`，逐项断言）：

- 锚点 `21-派单方式` 存在于规范标题集合：**True**
- 派单段规则文字与 `git show HEAD:docs/engineering-workflow.md` 中原文（去掉 `**派单方式**：` 前缀后）**逐字相等：True**
- 顺序「并行与写入归属」段 < `### 2.1 派单方式` < `## 3. 四点产品原则`：**True**（并行段未被吞并）
- 「并行与写入归属」段文字与 HEAD 版本逐字相等：**True**
- `AGENTS.md` 新锚点 `#21-派单方式` 可解析：**True**

### AC-4 只增不改：PASS

对 `pm-qoder-collaboration/spec.md` 做行级比对（HEAD 版本 vs 当前）：原有非空行中**仅 1 行消失**，即状态行（G-11 明确授权修改）；其余全部保留，四处改动均为新增行。两处导航为引用块形式，未改动任何已确认原句。

### AC-5 合并补记原样保留：PASS

`git diff --numstat openspec/changes/pm-qoder-collaboration/result.md` → `18	15`，与实施前完全一致（Qoder 未触碰该文件）。spec.md 的 11:37「合并授权」条目原样保留。

### AC-6 diff 范围与编码：PASS

改动恰为 5 份跟踪文件＋本变更目录，无第六份跟踪文件被触碰：

```
 .gitignore                                        |  6 +++++
 AGENTS.md                                         |  2 +-
 docs/engineering-workflow.md                      |  6 +++--
 openspec/changes/pm-qoder-collaboration/result.md | 33 ++++++++++++-----------
 openspec/changes/pm-qoder-collaboration/spec.md   |  9 ++++++-
 5 files changed, 37 insertions(+), 19 deletions(-)
```

链接／锚点／UTF-8 脚本检查（7 份 md）：**全部通过，0 处不可解析**。

### 其他核对

- 已跟踪 `.DS_Store` 数量：`git ls-files | grep -c '\.DS_Store'` → **0**（无需 `git rm --cached`，与 spec 背景调研一致）
- 两份 `.DS_Store` **仍在磁盘**（8196B／6148B），未删除任何文件
- 未触碰 `data/`、未运行写入库操作、未引入依赖

### 不适用项（不记 PASS）

- **结构核验脚本**：不适用（无 DDL／数据变更），**未运行**
- **变异测试**：不适用（纯配置与文档变更，无可变异实现）

## 独立复核：NOT_RUN

待 Qoder 调用 `SDD·TDD 独立复核者` 按 AC-1～AC-6 逐项核对，结论写入本目录 `review.md`。

## Git 交付：NOT_RUN

复核 PASS 后按既有授权执行：建分支 `fix/gitignore-dsstore-fix`、逐文件 add（禁止 `git add -A`）、提交、推送、开 PR；**不含合并 main**，squash 合并须用户另行授权。

## 未验证项与限制

- 本变更 spec 的用户确认原话真实性：仓库内无独立可核验副本（对话发生在 PM 会话），状态行已载主体＋日期＋原话＋边界
- `.gitignore` 新规则对**未来新增**的系统垃圾文件（如其他目录下的 `.DS_Store`）的覆盖：由 `.DS_Store` 无路径前缀的全局匹配保证，但本轮只实测了 `docs/`、`skills/` 两处既有样本
- 产品验收：由用户对固定候选作出，工程自验与独立复核均不代替

## 已知限制与后续点

- 旧 feat 分支清理、进度双写收编、`requirements.txt` 仍为独立变更（spec「不做事项」）
- G-10 已在上一变更落实，不在本变更范围