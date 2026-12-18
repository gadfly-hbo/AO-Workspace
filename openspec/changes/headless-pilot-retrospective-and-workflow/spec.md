# OpenSpec: AO-Headless 老客召回试点复盘与通用 Agent 模块开发标准沉淀

- **变更 ID**: `headless-pilot-retrospective-and-workflow`
- **分支**: `docs/headless-pilot-retrospective-and-playbook`
- **用户确认（2026-12-18）**:
  - “1. 4项均做 / 2. 主要给你自己和后续 Agent 看（偏工程、可执行），单独一页摘要也需要 / 3. 无补充”
- **变更类型**: 工程复盘文档 + 开发手册 + 工程规范（v4.5 §5.3）+ 仓内工程 Agent Skill（非产品业务运行时变更，须经独立只读复核）

---

## 1. 范围与允许修改路径

### 允许新增/修改路径
1. `docs/retrospectives/2026-12-18-recall-headless-pilot-retrospective.md`（交付物 1：含独立一页摘要的工程复盘档案）
2. `docs/headless-module-playbook.md`（交付物 2：Headless 模块开发手册与四张强制检查清单）
3. `docs/engineering-workflow.md`（交付物 3：升级至 `v4.5 · 2026-12-18`，刷新当前状态并新增 `### 5.3 Headless 模块与通用 Agent 集成门禁`）
4. `AGENTS.md`（工程入口刷新 `当前状态（2026-12-18）` 并补充 Headless 手册/复盘上下文指针）
5. `.agents/skills/ao-headless-module-dev/SKILL.md`（交付物 4：仓内工程 Agent 可复用 Skill，遵循 `writing-for-agents`，不修改 `skills/` 产品目录与 `packages/ao-host` 6-Skill 加载器）
6. `openspec/changes/headless-pilot-retrospective-and-workflow/{spec,review,result}.md`

### 不做事项与硬边界
- 不修改任何 TypeScript 源码（`packages/**`、`apps/**`）或产品 Skill（`skills/**`）；
- **100% 脱敏**：全部文件严禁出现任何真实业务数字（真实客户数量、真实池人数、真实命中门店数等）、真实门店编码、手机号或真实 `member_key`；仅记录工程元数据（日期、Issue/PR 编号、commit SHA、工具名、错误码、协议常量、DKA 锚点编号与契约版本）。

---

## 2. 验收标准

- **AC-RETRO-01（复盘与独立一页摘要）**：`docs/retrospectives/2026-12-18-recall-headless-pilot-retrospective.md` 顶部提供自洽的 1 页执行摘要，正文覆盖 6 天时间线（2026-12-13 ～ 2026-12-18，Issue `#31`～`#55`）、5 项关键决策、4 条“合成绿但真实对话暴露”的根因链、6 条可复用工程铁律与 5 项“减少人类操作”改进积压项。
- **AC-RETRO-02（开发手册与四张清单）**：`docs/headless-module-playbook.md` 给出标准四层参考架构（含 Mermaid 架构图）、`R0 → G-UP → R1 → R2 → R3 → R4 → R5/Replay` 七阶段准出流水线、四张可执行检查清单（防绕路三层、工具算结论模型只转述、带外审批与双目录物理隔离、真实对话回放 6 类标准压测模板）及三端运维清单。
- **AC-RETRO-03（工程规范 v4.5 与入口刷新）**：`docs/engineering-workflow.md` 保持既有 `§1`–`§9` 顶级章节编号不变，升级为 `v4.5 · 2026-12-18`，在 `§5.2` 后新增 `### 5.3 Headless 模块与通用 Agent 集成门禁`，明确真实对话回放前产品验收最高仅标 `NOT_PROVED`；`AGENTS.md` 刷新当前状态并指向新文档。
- **AC-RETRO-04（仓内可复用 Skill）**：`.agents/skills/ao-headless-module-dev/SKILL.md` 遵守 `writing-for-agents`（清晰的 model-invoked `description` 分支指针、有序阶段工作流、每步二进制完成判据、渐进披露外指手册与复盘），且不破坏 `ao-host` 6-Skill 精确加载。
- **AC-RETRO-05（脱敏与全仓门禁 + 独立复核）**：脱敏正则零命中；`pnpm typecheck && pnpm build && pnpm test`、`pnpm check:sdk-boundary`、`pnpm smoke`、`verify_repository_boundary.py`、`compileall` 全部 `PASS`；独立只读复核结论 `VERDICT: PASS`。
