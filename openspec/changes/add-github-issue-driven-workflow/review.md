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

## v1.2 范围修订复核（`ISSUE-FLOW-05` · 2026-12-09）：`PASS`

- 0 项 P0、0 项 P1；三端地址/路径与用户要求 100% 精确一致，触发时机（每次 Issue 合并 `main` 并推送至 GitHub 远端后）与 Fail-Closed 安全规则（仅 `merge --ff-only`、不破坏对端脏工作树、`sync.targets` 不入 Git）清晰自洽，`AGENTS.md` 维持单一事实源。
- **v1.2 时序与自动化细化复核（轻量档 · 2026-12-09）**：`PASS`（0 P0 / 0 P1 / 0 P2；§4.1、§5.1、§8.1 与 `AGENTS.md` 全部统一为“合入 `main` 并推送远端 → PM-Agent 自动拉齐三端 → PM-Agent 统一关单”，`/git-sync` 保留供临时手动拉齐）。
