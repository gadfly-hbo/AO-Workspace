# 独立只读复核记录：`add-github-issue-driven-workflow`

- 日期：2026-12-08
- 复核主体：`SDD·TDD 独立复核者`（只读子 agent）
- **复核结论：`PASS`**（0 项 P0、0 项 P1；`ISSUE-FLOW-01`、`ISSUE-FLOW-02` 全通过）

## 复核摘要

- `docs/engineering-workflow.md`（v4.1）：§4.1 清晰定义 GitHub Issue 拆解发布时机、单条 Issue 必备要素、多 Agent 领取与防写冲突规则及回链关闭条件，与 §2、§5.1、§8、§9 一致无矛盾。
- `AGENTS.md`：在「工作方式」精炼同步 Issue 拆解与多 Agent 领取原则，细则统一指向 `docs/engineering-workflow.md`，维持单一事实源。
- 后续可选 P2 演进建议：启用批量发单时，可进一步显式约定远端 GitHub 批量创建/关闭 Issue 的用户确认边界及统一的认领评论/标签模板。

## v1.1 范围修订复核（`ISSUE-FLOW-04` · 2026-12-08）：`PASS`

- 0 项 P0、0 项 P1；`docs/engineering-workflow.md`（v4.2）与 `AGENTS.md` 准确固化主会话即 **PM-Agent**、统一发布 GitHub Issues、执行方不得自行关闭 Issue、须提交交付回执由 PM-Agent 核验后统一关闭的闭环规则，全文自洽无冗余。
- 实操备忘（P2）：后续发单模板中可约定 PR / Commit 使用 `Refs #N` 而非 `Closes #N`，防止 GitHub 合并时自动关单绕过 PM-Agent 核验。
