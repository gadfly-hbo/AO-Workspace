# 变更结果：`align-qoder-review-policy`

- **change-id**：`align-qoder-review-policy`
- **日期**：2026-12-25
- **Issue**：`#74`（`https://github.com/gadfly-hbo/AO-Workspace/issues/74`）
- **分支**：`docs/align-qoder-review-policy`（独立工作树，基于 `f352051efa850f51362c201d90422547261b80a5`）
- **候选状态**：非作者全量档独立只读复核已完成并 **PASS（阻断 0）**；本文件已按复核后交付记录更新，Git 交付与三端同步完成后结果记最终交付回执（不预写未来 SHA）。

## 0. 状态速览

| 项目 | 状态 | 说明 |
|---|---|---|
| AC1–AC7 规范内容对齐（两档/结论、全局引用、文字修订、确认门、唯一名分、状态词、加严保留） | `PASS` | 独立复核 PASS（阻断 0），逐条定位见 `review.md` |
| AC8 限定改动范围与适用检查 | `PASS` | 仅改允许路径；补丁精确应用；链接/核心块/边界/编译检查通过，实测见 §2 |
| AC9 Git 交付、三端一致与关单 | `NOT_RUN`（复核后收口） | 待提交/推送/PR 合并/三端安全快进同步/清理/关单；最终 PR/合并提交/三端结果见交付回执 |
| 独立复核 | `PASS`（阻断 0，建议 3 项） | 非作者 `SDD·TDD 独立复核者` 全量档，报告与结论见 `review.md` |
| 产品验收 | 不适用（规则变更） | 用户 2026-12-25 已确认修订方案及实施范围；无业务代码/运行态变更 |

## 1. 交付内容

- `docs/engineering-workflow.md`：按 DAPM 补丁（SHA-256 `1636cf9fdb646dc7311adf08c9c6098db718b8059291e079d1c92fa4a6781a79`，基线 `f352051efa850f51362c201d90422547261b80a5`）升级至 `v4.7 · 2026-12-25`：
  - 标题版本日期更新为 v4.7 / 2026-12-25；
  - §2：移除本地「复核分档」删减清单，新增「独立复核」「复核结论」「文字修订」三条，直接引用全局 `~/.qoder-cn/AGENTS.md` `review-policy-core` 原文，明确阻断/建议两档、PASS/FAIL 结论、文字修订例外、规范本身仍须建档+独立只读复核+Issue 流程；
  - §4：`spec.md` 要求对齐 Qoder 全局「SDD 确认门」，明确 transcript 时序、同范围开工指令可早于规格落盘、仅拟方案不含实施、新增口径/扩围/验收变化须另行确认，保留 UI 原型门；
  - §4.1：PM-Agent 第 1/2 轮核验聚焦阻断交付问题及必需证据缺口，保留固定收口顺序与 PM 统一关单；
  - §9：区分检查/验收状态与独立复核结论，风险接受不能替代复核通过，保留结果分报。
- `openspec/changes/align-qoder-review-policy/spec.md`：变更规格（用户确认原话/日期/范围、AC1–AC9、允许路径与不做事项、检查计划）。
- `openspec/changes/align-qoder-review-policy/result.md`：本结果记录。
- `openspec/changes/align-qoder-review-policy/review.md`：独立复核记录（非作者全量档 `PASS`、阻断 0、建议 3 项、未覆盖项）。
- 交付回执（本机 DAPM 协作件）：记录 PR/合并提交/三端同步/清理与关单结果。

## 2. 检查证据

| 检查/命令 | 退出码 | 结果摘要 |
|---|---|---|
| 补丁哈希与基线核对 | 0 | 补丁 SHA-256 `1636cf9f…a79` 与 DAPM 给定一致；工作树基线 `f352051…`，`git apply --check --whitespace=error` 通过；`git apply -R --check` 通过（工作树精确等于补丁内容） |
| `git diff --check` | 0 | 无空白/格式错误；`git diff --stat` 仅 `docs/engineering-workflow.md` 9 增 7 删 |
| 改动范围核对 | 0 | 候选提交仅 `docs/engineering-workflow.md`、`openspec/changes/align-qoder-review-policy/{spec,result}.md`；无越界路径 |
| 全局 `review-policy-core` 核心块比对 | 0 | `~/.qoder-cn/AGENTS.md`、两份 `SDD·TDD 独立复核者*.md` 的 BEGIN/END 标记唯一，核心块均为 1496 字符，SHA-256 均为 `35615fca3a43cc09526638f5776d9d2da118244448631ba670d7fd42ec0c4998`，三者一致 |
| Markdown 本地链接检查 | 0 | `docs/engineering-workflow.md` 7/7 本地链接目标存在；`spec.md` UTF-8、无 CRLF、尾换行正常 |
| 旧矛盾表述检查 | 0 | 目标规范中不再存在 `**复核分档**`、`收口前至少一次全量档`、`结果状态统一使用`、`应修` 等旧表述 |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | 0 | `PASS`；`scanned_files: 490`、`violations: 0`、`self_test.pass: true`、`cleanup_verified: true` |
| `python3 -m compileall -q src tests` | 0 | 无错误输出 |
| DDA 契约检查（`verify_dda_contract.py --contract <DDA契约JSON路径>`） | `NOT_RUN` | 本变更仅改文档，未改契约与 DDA 接口，且无外部 DDA 契约路径输入；不冒写 PASS |

- 候选身份（复核前）：分支 `docs/align-qoder-review-policy`；基线 `f352051efa850f51362c201d90422547261b80a5`；候选提交见交付记录（`Refs #74`）。
- 局部证据：本机 `/Users/huangbo/.ao/align-qoder-review-policy-20261225/local-checks-before-review.txt`（检查时间 `2026-12-25T10:32:52+0800`）。

## 3. 与规格的偏差

无。补丁在未变化的基线上原样应用，未改写与本次主题无关的历史条款；`AGENTS.md`、全局配置/复核者定义、业务代码/测试/契约/脚本/依赖/运行环境均未改动。

## 4. 独立复核、Git 交付与产品验收分报

- **工程检查**：`PASS`（见 §2；候选阶段结果）
- **独立复核**：`PASS`，阻断 0（非作者 `SDD·TDD 独立复核者` 全量档；报告全文 `/Users/huangbo/.ao/align-qoder-review-policy-20261225/independent-review.md`，SHA-256 `fafb0334412beca7bcf3fc327062f85b2877fd28ab41708d796f3cf63dadca4b`；摘要见 `review.md`）
  - 建议 3 项（非阻塞，不触发修单/复核）：① `spec.md:10` 两句原话间换行在规格中以空格归一（内容边界未歪曲）；② `AGENTS.md:23` 指针词「复核分档」已无对应小节名（不在允许路径，未改）；③ `result.md` 可注明仓内夹具可作为 DDA 契约可选本地输入（非必需，本轮复核隔离副本实跑 PASS）。
- **Git 交付与三端同步**：`NOT_RUN`（复核已通过，待提交/推送/PR 合并/三端安全快进同步/清理/关单；结果记最终交付回执，不预写未来 SHA）
- **产品验收**：规则文本变更已获用户 2026-12-25 确认与实施授权；无业务功能/运行态验收项

## 5. 未验证项与风险

- DDA 契约检查 `NOT_RUN`：文档变更不触及契约，未执行（仓内合成夹具可作为可选本地输入，非必需）。
- 当前仓库无云端 CI 工作流；Git 交付时记录 PR 状态检查与本地检查结果。
- AC9（Git 交付/三端同步/清理/关单）尚未执行，待后续流程完成并在最终回执报告。
- 复核后仅新增 `review.md` 并更新 `result.md` 交付记录，未改候选 `docs/engineering-workflow.md` 与 `spec.md`；按全局纯文字/交付记录规则经脚本核对后未再派复核轮。
