# R4 / R4b 实施规格：WorkBuddy 单宿主认证、毒丸用例集与 Aurora 邮件任务模式（T1/T2）隔离联调

- **对应 Issue**：[#38](https://github.com/gadfly-hbo/AO-Workspace/issues/38)
- **上位冻结规格**：[recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)（§6–§8、§10 Q5–Q7、§12–§13）
- **流程图依据**：[2026-12-15-recall-headless-pilot-product-flow.md](../../../docs/discussions/2026-12-15-recall-headless-pilot-product-flow.md)
- **前置基线**：`main` `b2245dc`（#34 R0 / #35 R1 / #36 R2 / #37 R3 均已合入）

---

## 1. 目标与边界

1. 编写独立宿主无关的召回 Skill：`skills/ao-member-recall/SKILL.md`，编排 7 个召回专用 MCP 工具（`dda_get_member_snapshot_meta`、`dka_get_recall_rules`、`ao_recall_origin_matrix`、`ao_recall_dormant_pool`、`ao_recall_anomaly_review`、`ao_recall_issue_batch`、`ao_recall_review_batch`），禁止调用任何 M1–M7 工具或自造审批动作。
2. **保护既有 Pi Host / M1–M7 零回归**：通过 `skills/.ignore` 排除 `ao-member-recall/`，确保 `@earendil-works/pi-coding-agent` `loadSkillsFromDir` 仍精确加载原有 6 个 Skill（`packages/ao-host` 与 `apps/ao-workbench` 零修改、`RH-GOV-01`）。
3. **12 条毒丸与全链路协议验证（TDD）**：在隔离合成数据下覆盖 R4 §7（6 条）与 R4b §12.5（6 条），全部经真实 `@ao/core`、`@ao/mcp` 与 `@ao/recall-decision` 验证通过（`RH-HOST-01`、`RH-AUR-01` ~ `RH-AUR-04`、`RH-GOV-01`）。
4. **MacBook Aurora（`c5afcc4`）隔离联调**：在临时 `AURORA_DATA_DIR`（`127.0.0.1:0`，零云/零模型/零日常库）下走完 1 Case + 2 Task（T1 阶段交付与 I04A 验收；T2 次月复盘最终交付与 I04A 验收），校验 SHA-256 逐字节一致、重复/冲突版本拦截、审批状态与 Aurora 验收相互独立。
5. **MacBook WorkBuddy `5.13.1` 实机部署**：安装 `~/.workbuddy/skills/ao-member-recall/SKILL.md`，在 `~/.workbuddy/mcp.json`（保留备份）为 `ao-runtime` 注入隔离合成目录与 `http://127.0.0.1:18799` 终审页地址，启动 `127.0.0.1:18799` 终审页服务待用户实机对话确认。

---

## 2. `skills/ao-member-recall/SKILL.md` 契约要求

1. **Frontmatter**：符合 Agent Skills 规范，包含 `name: ao-member-recall` 与包含触发时机（`当用户…`）及不适用边界（`不适用…`）的 `description`（20–1024 字）。
2. **六大结构小节**：`何时使用`、`工具链`、`人工必停审批`、`Fail-Closed 恢复动作`、`输出口径`、`边界与禁止`。
3. **Aurora 可选手动交接解析与参数回显确认**：
   - 从 Aurora manual 导出 Markdown 首两行可选解析 `upstream_ref`：
     - 第 1 行：`# {taskCode} · {任务名}` → `taskCode`（格式如 `T-000001`）；
     - 第 2 行：`交接 {handoffSequence} · 已保存说明书 v{briefVersion}` → 整数 `handoffSequence` 与 `briefVersion`；
     - 若 Brief 正文含约定 `handoffId`，一并透传 `handoffId`。
   - **脱离 Aurora 时完全可选**：`upstream_ref` 省略为 `null` 时行为不变（`RH-AUR-04`）。
   - **含糊范围回显确认**：遇到缺失 `stat_month`、未指定门店/沉睡桶/活跃度层级或范围模糊（如「看着办 / 上个月 / 部分门店」）时，先回显待确认参数并停顿等待用户确认，严禁自行猜测或默填默认值直接运行写操作。
4. **不可逾越的硬锁纪律**：
   - 严禁调用或伪造 `approve` / `confirm` / `keep` / `revoke` / `set_threshold`；
   - `issue` 后只能输出本机回环 `decision_url` 引导使用者在本机终审页点击签核；终审驳回（`rejected`）后立即停顿，不得自动重试；
   - 全部输出仅允许 5 个受控指标（`member_count`、`recall_rate`、`incremental_recall_rate`、`returned_member_count`、`prior_pool_count`），遇到金额/客单价/退款/ROI 直接停顿并触发或披露 `CAPABILITY_GAP_BLOCKED`；
   - 遵循 `count=0` 来源列在 JSON 中省略、在运营白话 Markdown 报告中按需补显示 `0`；
   - 覆盖 8 类 Fail-Closed 恢复策略（`UPSTREAM_QUALITY_BLOCKED`、`COVERAGE_INSUFFICIENT`、`ANOMALY_UNCONFIRMED`、`RECALL_APPROVAL_REQUIRED`、`HOLDOUT_CONTACT_FORBIDDEN`、`PII_LEAK_BLOCKED`、`REVIEW_SNAPSHOT_NOT_READY`、`CAPABILITY_GAP_BLOCKED`）；
   - 宿主无关（`I6`）：正文中不出现 WorkBuddy 专属字段或 Aurora 代码/内部 API 耦合。

---

## 3. 允许修改与禁触范围

- **允许改动**：`openspec/changes/recall-pilot-r4/`、`skills/ao-member-recall/`、`skills/.ignore`、`skills/pi-skills.test.ts`、`skills/tsconfig.json`（仅隔离试点 Skill 测试与路径解析）。
- **严禁触碰（`RH-GOV-01`）**：`packages/ao-core/`、`packages/ao-mcp/`、`packages/ao-cli/`、`packages/ao-host/`、`packages/ao-recall-decision/`、`apps/ao-workbench/`；不得改造 WorkBuddy 或 Aurora；不得触碰日常数据与真实数据。
