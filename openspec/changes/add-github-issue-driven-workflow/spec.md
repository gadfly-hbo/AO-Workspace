# 在开发流程规范中新增 GitHub Issue 驱动推进机制

- **change-id**：`add-github-issue-driven-workflow`
- **日期**：2026-12-08
- **状态**：已确认并执行（用户原话：“在开发流程规范中，增加一条，采用issue模式推进需求，将spec和UI demo方案拆解成issue任务发布在github上，可以由自己或其他agent进行领取”，2026-12-08）

## 1. 目标与可观察结果

在 AO 工程规范（`docs/engineering-workflow.md`）与工程入口（`AGENTS.md`）中正式固化 **GitHub Issue 驱动推进模式**：经用户确认冻结的规格（`spec` / PRD）与 UI Demo 方案，先拆解为可独立领取、垂直切片、可验收的 GitHub Issue 发布到远端仓库，支持当前会话或其他 Agent 领取并按 SDD+TDD 闭环推进。

### 验收标识

- `ISSUE-FLOW-01`：`docs/engineering-workflow.md` 升级至 v4.1，明确 GitHub Issue 驱动推进规则（拆解时机、单条 Issue 必备要素、多 Agent 领取与防冲突机制、与 PR / OpenSpec 关联及关闭条件），并与 §2 角色表、§5.1 工作闭环顺序保持一致。
- `ISSUE-FLOW-02`：`AGENTS.md`「工作方式」精炼同步 GitHub Issue 拆解与多 Agent 领取原则，保持单一事实源无冗余。
- `ISSUE-FLOW-03`：通过独立只读复核与 AO 固定校验（`verify_dda_contract.py`、`verify_repository_boundary.py`、`compileall`）。

## 2. 范围与不做事项

- **允许修改路径**：
  - `docs/engineering-workflow.md`
  - `AGENTS.md`
  - `openspec/changes/add-github-issue-driven-workflow/{spec,review,result}.md`
- **不做事项**：本变更仅更新流程规范，暂不在 GitHub 实际批量创建 Phase 1–4 Issues（待用户明确指令后再拆解发布）；不运行未经授权的 `git commit` / `git push`。
