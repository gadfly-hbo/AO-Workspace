# Spec · G03-WB-01/002-ENG-01 · r3 正式成果入库重建与四个既有测试失败修复

- **状态**：**已确认（用户，2026-12-24）**。确认原话（用户 2026-12-24 转交的 DAPM 正式执行单 `G03-WB-01/002-ENG-01` 授权句，按执行单「不将本执行单原文上传」只摘录授权结论）：**「用户已批准 A、B，先 A 后 B。」**；**「通过后直接执行 B，无需再向用户申请同范围授权。」** 用户于 2026-12-24 转交该执行单作为开工指令；关联 GitHub Issue `#72`；工程范围与先 A 后 B 顺序按执行单边界执行。
- **关联**：GitHub Issue `#72`（`[Recall · ENG-01] 002 老客召回正式成果（r3）入库重建与四个既有测试失败修复`）；本机 DAPM 工单 `G03-WB-01/002-ENG-01`；历史 002 记录保持原位，不重开历史验收或 B/C01/C02/003。

## 1. 目标与交付范围

1. 将 AO 的 002 老客召回正式成果（长期资格 r3，2026-12-24 已接续上线）从最新 `origin/main` 基线（`b586dba`）可重建：汇集 002 完整召回至 r3 的必要源码、契约消费适配、测试、Skill、文档及可入库的脱敏规格和复核记录。
2. 复现并最小修复 4 个既有测试失败，保留/加强断言与永久回归，不改业务口径、权限、上游契约，不部署、不改现网。
3. 只在 AO 仓完成工程交付：提交、推送分支、PR（`Refs #72`）、按仓规合入 `main`、三端同步（GitHub / MacBook / Mac mini，安全条件下）、清理本单临时资源；由用户转回 DAPM 核收。

### 1.1 交付汇集原则与排除项

- 来源：本机 002 来源工作树（`codex/g03-wb-01-002-full-recovery`，HEAD `b586dba…`）未提交成果；核对 r3 候选（209 项，文件 SHA-256 `3a8a4c77…`）与发布 `RELEASE.sha256`（17,868 项，`36fe3ee5…`）追溯来源；冻结清单只用于核对来源，不作为 Git 文件白名单。
- 纳入：全部 002 实现源码、测试、Skill、操作说明文档、契约消费适配、`scripts/headless` 对应修改、OpenSpec 历史 `spec.md/result.md/review.md`（脱敏副本）与 S5 测试引用的 4 个未激活模板（脱敏）；新增纯合成测试夹具（不含真实上游原件）。
- 排除：003 新功能与无关历史分支、临时验收与签发产物（candidate 清单、release 脚本/摘要、evidence 日志、探针/执行器脚本、旧模板草稿）、`packages/ao-mcp/test-build`、`dist`、运行配置、私有路径、真实业务数据/日志/名单/真实密钥/资格与账本。

## 2. 验收标识（AC）

- **AC-ENG01-1 四个既有失败修复（只修测试/夹具）**：
  - `I6 静态边界`（`recall-tools.test.ts`）：区分 C02 `preview-server.ts` 对审批表只读空计数与越权审批写入；保留禁止 `recordHumanBatchDecision` 与禁依赖 ao-host/ao-workbench 断言；违规样例（写入/拼接字符串）仍被抓住，不做整目录豁免或拼接字符串规避。
  - `Parquet 对照`（`recall-parquet-adapter.test.ts`）：修复测试生成器把新店回填历史月份的问题，保留统计月 as-of 历史服务店语义；独立手算例覆盖换店、原组覆盖、对照回流、去重与越界月份；不得简单把期望 1 改 0，不扩大 002 实际覆盖表述。
  - `C02 时钟 2 项`（`c02-isolated-preview.test.ts`）：去掉测试对真实当前日期的依赖（假时钟仅冻结 `Date`，测试后恢复）；验证有效期内允许、到期瞬间及之后拒绝；不延长真实资格、不移除到期校验、不重开 C02；不改产品源码即可达成（若确认为产品缺陷须记录与 r3 差异且不部署）。
- **AC-ENG01-2 002 完整入库与 r3 对应**：002 全部实现/测试/Skill/文档/契约适配齐全（防只交测试漏主体实现）；历史规格与复核记录以脱敏副本入库；不引入真实上游原件复制（测试夹具为纯合成，DKA/DOA 合成文档来自 AO 内置合成语料/默认文档，DDA 合成契约仅含校验必需字段与固定口径语义对象）。
- **AC-ENG01-3 隔离可复现**：仅含可交付文件与 `origin/main` 基线的干净副本可安装、构建、typecheck、全量测试、三项 Python 固定检查及仓界检查；不依赖仓库外未跟踪文件、私有夹具或线上私有文件；不共享运行目录依赖/构建目录。
- **AC-ENG01-4 独立复核**：非作者 `SDD·TDD 独立复核者` 对固定候选（文件清单与内容摘要绑定）独立核对四例修复与拒绝反例、002 与 r3 对应、敏感内容/私有路径、范围、干净副本复现性与运行隔离，结论 PASS 且发现闭环。
- **AC-ENG01-5 Git 交付与三端同步**：按规范提交并推送分支、`Refs #72` 开 PR、合入 `main`；核验 GitHub 最新 `origin/main`、MacBook 常用目录、Mac mini（`ssh mac-mini` 失败再 `ssh myhost`）安全同步条件；仅安全可快进时同步，不安全则安全跳过并报告；清理本单临时工作树/分支/临时目录，给出去 DAPM 的脱敏回执。

## 3. 允许修改路径与边界

- 新独立工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-eng-01`（分支 `codex/g03-wb-01-002-eng-01`，基于 `origin/main` `b586dba`，独立 `node_modules` 与构建输出）。
- 允许路径：`packages/ao-core`、`packages/ao-mcp`、`packages/ao-cli`、`packages/ao-recall-decision`（002 召回相关源码/测试）、`contracts/dda-consumption-v1.json`、`skills/ao-member-recall/`、`docs/guides/ao-headless-member-recall-manual.md`、`scripts/headless/`、`src/ao_workspace/data_contract.py`、`tests/consumer/verify_dda_contract.py`、`tests/fixtures/g03-wb-01-002-fixture/`（新增纯合成夹具）、`openspec/changes/`（新增 `g03-wb-01-002-eng-01/` 与既有 002 记录脱敏副本及 4 个模板）。
- 不改：现网 WorkBuddy/MCP 配置与信任/模型/LaunchAgent/18921/18799/r3 发布/旧入口依赖/资格与账本/生产库/三仓原件；不读取真实业务数据、会话正文、密钥；不重启/卸载/切换服务；不提交执行单原文；不强制同步/覆盖各端脏或非 main 工作树。

## 4. 检查计划与未决项

- 修前先真实复现 4 例并留存日志（脱敏）；修后仅重跑受影响检查与全量回归（不重做真实业务、真实对话回放或 B1）。
- 必跑：`pnpm install --frozen-lockfile`、`pnpm build`、`pnpm typecheck`、`pnpm vitest run`；`verify_dda_contract.py`（传 DDA 契约路径）、`verify_repository_boundary.py`、`compileall -q src tests`；清理副本二次验证（仅交付文件+基线）；脱敏/私有路径与真实性核对。
- 未决项：无（B 通过后由用户转回 DAPM 核收；MacBook 常用目录若因脏/非 main/运行占用不满足同步条件则按规范跳过并回报）。
