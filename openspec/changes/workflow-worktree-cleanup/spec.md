# 变更规格：合并 main 后临时工作树与工作分支自动清理规范

- **change-id**：`workflow-worktree-cleanup`
- **日期**：2026-12-09
- **状态**：已获用户确认（「需要清理掉Mac mini 侧的临时工作树 .qoder/worktrees/issue-6-m1-m2-kernel（含 .local/issue-6/ 证据日志）仍原位保留在未跟踪目录 .qoder/ 下；后续作为一套开发流程规范，已合并main后，临时工作树进行清理」，2026-12-09；不含本次规范文档修改的 Git 交付授权）
- **基线**：`ccfddc0`

## 1. 目标与可观察结果

将「Issue 合入 `main` 并完成三端同步后，清理该 Issue 对应的临时工作树与已合入分支」固化为仓库工程规范：

- **AC-WF-01**：[docs/engineering-workflow.md](../../../docs/engineering-workflow.md) 升级至 `v4.4`，在 §4.1 第 4 条（固定收口顺序）、§5.1（开发与测试闭环）和 §8.2（合入后临时工作树与分支清理规范）中写明：合入 `main` 并完成三端同步后、统一关闭 Issue 前，PM-Agent 须清理该 Issue 对应的临时工作树（含其内 `.local/` 临时证据目录）、已合入的本地/远端工作分支，以及变空的临时父目录（如 `.qoder/worktrees/`、`.qoder/`）。
- **AC-WF-02**：写明 Fail-Closed 安全前置条件——仅在确认 PR/提交已合入 `origin/main` 且目标工作树不存在未合入的独立改动时执行清理；若存在未合入改动或不确定归属，须安全跳过并向用户汇报，严禁误删未合入工作。
- **AC-WF-03**：[AGENTS.md](../../../AGENTS.md) 同步更新「工作方式」与「变更与交付」中的收口描述，与 `docs/engineering-workflow.md` 保持一致。
- **AC-WF-04**：经独立只读复核者完成文档一致性、引用完整性与范围复核，并记录 `review.md` 与 `result.md`；通过仓库边界检查与 Python 编译检查。

## 2. 范围与不做事项

- **允许修改路径**：
  - `docs/engineering-workflow.md`
  - `AGENTS.md`
  - `openspec/changes/workflow-worktree-cleanup/{spec,review,result}.md`
- **不做事项**：
  - 不修改任何业务代码、测试、契约、脚本或依赖；
  - 不在未获用户明确授权前对本次规范变更执行 `git commit` / `git push`。

## 3. 检查计划

1. 独立只读复核：核对 `docs/engineering-workflow.md` 与 `AGENTS.md` 的一致性、版本号、锚点与 Fail-Closed 安全约束，以及改动未越界。
2. 固定检查：`PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` 与 `python3 -m compileall -q src tests`。
