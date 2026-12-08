# 独立只读复核记录：`add-github-issue-driven-workflow`

- 日期：2026-12-08
- 复核主体：`SDD·TDD 独立复核者`（只读子 agent）
- **复核结论：`PASS`**（0 项 P0、0 项 P1；`ISSUE-FLOW-01`、`ISSUE-FLOW-02` 全通过）

## 复核摘要

- `docs/engineering-workflow.md`（v4.1）：§4.1 清晰定义 GitHub Issue 拆解发布时机、单条 Issue 必备要素、多 Agent 领取与防写冲突规则及回链关闭条件，与 §2、§5.1、§8、§9 一致无矛盾。
- `AGENTS.md`：在「工作方式」精炼同步 Issue 拆解与多 Agent 领取原则，细则统一指向 `docs/engineering-workflow.md`，维持单一事实源。
- 后续可选 P2 演进建议：启用批量发单时，可进一步显式约定远端 GitHub 批量创建/关闭 Issue 的用户确认边界及统一的认领评论/标签模板。
