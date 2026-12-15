# Issue #38（recall-pilot-r4）独立 SDD·TDD 复核记录

## 复核范围与对象

- **目标 Issue**：`#38`（`[Recall Pilot · R4/R4b] WorkBuddy 单宿主认证、毒丸用例集与 Aurora 邮件任务模式（T1/T2）隔离联调`）
- **变更分支**：`feat/issue-38-recall-r4-skill-workbuddy-aurora`
- **复核规格**：[spec.md](./spec.md) · [recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)
- **复核人角色**：`SDD·TDD 独立复核者`（只读 `research` 子 Agent）

---

## 复核结论：**`PASS`**

- **P0（阻断合入）**：无
- **P1（必须修正）**：无
- **P2（建议改进，已当场收口补强）**：
  1. `skills/ao-member-recall/recall-skill.test.ts` 补齐 `RECALL_RECOVERY_ACTIONS` 单一真源逐项断言与 `ao_recall_origin_matrix` `count=0` 列省略实测断言；
  2. `recall-skill.test.ts` 补齐可选 `handoffId` 解析正例；`skills/ao-member-recall/SKILL.md` 补充 T2 次月复盘交付包文件命名（`<batch_id>-review-report.md` / `<batch_id>-review-manifest.json`）并同步至 MacBook `~/.workbuddy/skills/ao-member-recall/SKILL.md`；
  3. 归档 `openspec/changes/recall-pilot-r4/{review.md,result.md}`。

---

## 核心检查核验摘要

1. **Zero-Regression & Skill 隔离（`RH-GOV-01`）**：`skills/.ignore`（`ao-member-recall/`）使 `@earendil-works/pi-coding-agent` `loadSkillsFromDir` 精确加载原有 6 个 M1–M7 Skill，`packages/ao-core`、`packages/ao-mcp`、`packages/ao-cli`、`packages/ao-host`、`packages/ao-recall-decision`、`apps/ao-workbench` 零修改。
2. **`ao-member-recall/SKILL.md` 契约**：完整涵盖 7 个召回工具（禁用 M1–M7）、8 类 Fail-Closed 与恢复动作、禁止 `approve` / `confirm` / `keep` / `revoke` / `set_threshold`、5 项允许指标、`count=0` 约定、含糊范围回显停顿、可选两行 Aurora 交接解析及 `decision_url` 引导。
3. **12 条毒丸与 T1/T2 协议全链路**：`recall-skill.test.ts` 与 MacBook 隔离 Aurora (`c5afcc4`) E2E 脚本均基于真实 `@ao/core`、`@ao/mcp`、`@ao/recall-decision` 与 Aurora HTTP 服务实测通过。
