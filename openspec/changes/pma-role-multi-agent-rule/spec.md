# 变更规格：AO-PMA / PM-Agent 角色与多 Agent 协作互通规则

- **change-id**：`pma-role-multi-agent-rule`
- **日期**：2026-12-20
- **状态**：已获用户确认（「OA-PMA是一个角色，并不是固定的一个Agent，现在你是agy agent，作为OA-PMA的agent工具，在其他场景下其他agent也可以作为OA-PMA的工具，比如qoder-cn agent。但你们双方工作均以仓库的规范进行，通过github最新远端了解最新仓库情况，并保持必要的互通。」「理解正确，将其写入仓库开发规则中，并三端同步。」，2026-12-20；含本次规范变更的提交、合入 `main` 与三端同步授权）
- **基线**：`1dfe5430dc53cf79500511eff7528f62fe3a467f`

## 1. 目标与可观察结果

将「`AO-PMA` / `PM-Agent` 是角色而非固定单一 Agent 工具，不同 Agent 均须以仓库规范与 GitHub 最新远端为统一真相源并保持互通留痕」固化为仓库开发规则：

- **AC-PMA-01**：[docs/engineering-workflow.md](../../../docs/engineering-workflow.md) 升级至 `v4.6 · 2026-12-20`，在 §2「角色与工作方式」中明确：
  - `PM-Agent`（跨仓协作语境下亦称 `AO-PMA`）是一个**角色**，不绑定单一固定 Agent；在不同场景下可由 `agy agent`、`qoder-cn agent` 等不同 Agent 工具担任。
  - 所有担任该角色的 Agent 必须遵守本仓库规范，在开工、交接与决策前先通过 GitHub 最新远端（`origin/main` 及相关 Issues / PRs）核实仓库最新状态，不得仅依赖某个单一会话的私有上下文。
  - 关键裁决、状态变更、回执与交接必须沉淀到 GitHub Issues / PRs、`openspec/changes/` 或约定文档（严守零真实业务数据入 Git 红线），以维持多 Agent 间必要的互通与防冲突。
- **AC-PMA-02**：[AGENTS.md](../../../AGENTS.md)「工作方式」节同步补齐简洁一致的说明并指向 `docs/engineering-workflow.md` §2，避免入口文档与正文规范脱节。
- **AC-PMA-03**：经独立只读复核者完成文档一致性、引用完整性与范围复核，留存 `review.md` 与 `result.md`；通过仓库边界检查与 Python 编译检查。
- **AC-PMA-04**：经独立分支开 PR 合入 `origin/main`，并完成 GitHub / Mac mini / MacBook 三端同步核验（MacBook 当前停留在其他开发分支且含未提交业务改动，按 §8.1 Fail-Closed 规则仅做 `main` 引用快进核验，不切换分支、不触碰工作区）。

## 2. 范围与不做事项

- **允许修改路径**：
  - `docs/engineering-workflow.md`
  - `AGENTS.md`
  - `openspec/changes/pma-role-multi-agent-rule/{spec,review,result}.md`
- **不做事项**：
  - 不顺带改写 `docs/engineering-workflow.md` 中既有与本次主题无关的历史条款（如双模/纯 Headless 全文修订另案处理）；
  - 不修改任何业务代码、测试、契约、脚本、依赖或三仓协作章程文件；
  - 不触碰 MacBook 上的 `codex/ao-recall-monthly-compatibility` 分支及未提交改动。

## 3. 检查计划

1. 独立只读复核：核对 `docs/engineering-workflow.md` 与 `AGENTS.md` 的一致性、版本号、表述准确性、零业务数据及改动范围未越界。
2. 固定检查：`PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` 与 `python3 -m compileall -q src tests`。
3. 交付与三端核验：PR 合入 `main` 后校验 GitHub `origin/main`、Mac mini `main` 与 MacBook `main` 引用 SHA 一致，且 MacBook 工作区状态哈希变更前/后完全一致。
