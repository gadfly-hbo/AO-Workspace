# Issue #38（recall-pilot-r4）交付与验证结果记录

> 说明：严格区分「工程检查」「Aurora 隔离联调」「独立复核」「WorkBuddy 实机对话」「Git 交付」「产品业务验收」。当前工程与 Aurora 隔离联调及独立复核均已 `PASS`，用户已授权先行执行 Git 提交、PR 合入 `main` 与三端拉齐；WorkBuddy `5.13.1` 实机 GUI 对话如实记为 **`NOT_RUN`**（实机环境已就绪，留待用户实机跑通或并入 R5 验收）。

## 分项结论总览

| 维度 | 状态 | 摘要 |
|---|---|---|
| 工程检查与 12 条毒丸自动化测试 | **`PASS`** | 最终编辑后 `pnpm typecheck`、`npx vitest run skills/ packages/ao-host/`（12 文件 209 通过）、`pnpm check:sdk-boundary`、`verify_repository_boundary.py`（25,632 文件 0 违规）与 `compileall` 全数通过；禁触区 0 改动 |
| R4b Aurora（`c5afcc4`）隔离联调（MacBook） | **`PASS`** | 临时 `AURORA_DATA_DIR`（`127.0.0.1:0`，零云/零模型/零日常库）实测 1 Case + T1 阶段交付 + T2 最终交付全闭环：SHA-256 逐字节一致、`REVISION_CONFLICT` 409 复重拦截、早于次月触发 `REVIEW_SNAPSHOT_NOT_READY`、T2 溯源回填 T1 `run_id` 与 `summary_digest`、Aurora 两次验收零改动 AO 审批状态 |
| 独立 SDD·TDD 复核 | **`PASS`** | 只读复核结论 **`PASS`**（0 P0 / 0 P1），两项 P2 建议已补强并重跑全验，详见 [review.md](./review.md) |
| WorkBuddy `5.13.1` 实机对话测试 | **`NOT_RUN`（待后续或随 R5 补跑）** | MacBook `~/.workbuddy/skills/ao-member-recall/`、`~/.workbuddy/mcp.json`（含 `~/.ao/r4-pilot/` 环境变量与 `.bak-r4` 备份）已部署；本地检查 `~/.ao/r4-pilot/{delivery,export}` 为空，实机 GUI 对话尚未触发，如实记 `NOT_RUN` |
| Git 交付（Commit / PR / 合入 / 关单） | **`PASS`（已授权执行）** | 用户已授权提交 `feat/issue-38-recall-r4-skill-workbuddy-aurora`、开 PR 合入 `main`、三端拉齐、清理临时后台进程并关闭 #38 |
| 产品业务验收（真实门店快照 R5） | **`NOT_RUN`** | 留待 R5（真实数据本机受控验收） |

---

## 变更清单

- `openspec/changes/recall-pilot-r4/{spec.md,review.md,result.md}`：R4/R4b 规格、独立复核记录与结果台账
- `skills/.ignore`：将 `ao-member-recall/` 从 Pi 6-Skill 扫描路径隔离，保障 `packages/ao-host` 零修改
- `skills/ao-member-recall/SKILL.md`：独立召回运营 Skill（宿主无关，7 工具 / 8 门禁 / 硬锁禁止审批 / 两行交接解析 / 参数回显停顿 / 5 允许指标）
- `skills/ao-member-recall/recall-skill.test.ts`：Skill 静态契约 + 12 条毒丸与 T1/T2 协议全链路测试
- `skills/pi-skills.test.ts`、`skills/tsconfig.json`：仅排除非 Pi 6-Skill 的试点目录与补充测试类型路径映射

---

## 实测证据摘要

### 1. 仓库工程与安全边界（Mac mini，最终编辑后）

- `pnpm typecheck`：PASS（exit 0，含 `skills/tsconfig.json`）
- `npx vitest run skills/ packages/ao-host/`：PASS（12 文件，209 通过：含 `recall-skill.test.ts` 6 例、`pi-skills.test.ts` 129 例、`drill/scenarios.test.ts` 14 例、`ao-host` 60 例）
- 全仓 `pnpm typecheck && pnpm build && pnpm test && pnpm check:sdk-boundary && pnpm smoke`（一轮全仓验证）：PASS（89 文件，2172 passed | 2 skipped，仅跳过需外部真实 `DKA_ROOT`/`DOA_ROOT` 用例）
- `pnpm check:sdk-boundary`：PASS（0 违规）
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：PASS（25,632 文件，0 违规）
- `python3 -m compileall -q src tests`：PASS

### 2. MacBook Aurora `c5afcc4` 隔离联调实测回执（`/tmp/ao-r4b-aurora-e2e.mjs`，已自动清理临时目录）

- **Aurora 实例**：`c5afcc4fbab944007b7f30b889dc08f934c22e37`（`AURORA_DATA_DIR=/tmp/ao-r4b-aurora-data-*`，`127.0.0.1:0`）
- **Case ID**：`2dd96002-9197-443c-a587-1e7a2a92cf76`
- **T1（「召回分析与派单」，stage）**：
  - `upstream_ref`（从 Aurora export Markdown 首两行解析）：`T-000001` / `handoffSequence: 1` / `briefVersion: 1`
  - 生成批次：`BATCH-202611-40c93d1e`，由 `127.0.0.1` 终审页读取本机账户 `huangbo` 签核批准
  - Aurora I04D 上传 `<batch_id>-report.md` 与 `<batch_id>-manifest.json`，逐字节 SHA-256 核对一致（`d068f8b91b2f3dd04f7fda85a49d610398b12b56cf7595b927221780c6b4648a`），I04A `accepted`
  - **毒丸 #6**：另版覆盖 `v2` 成功，再用旧版 `v1` 重导触发 `409 REVISION_CONFLICT`；复核 AO 运行态批准状态保持 `approved` 未变（`RH-AUR-02`）
- **T2（「次月复盘与增量」，final）**：
  - **毒丸 #5**：使用 `SNAP-SYN-RECALL-2026-11` 发起复盘触发 `REVIEW_SNAPSHOT_NOT_READY`
  - 切换 `SNAP-SYN-RECALL-2026-12` 并透传 `T-000002` `upstream_ref` 完成复盘锁定（`review_locked: true`），生成复盘交付包（`manifest_sha256: 3db27a8eba365eab87457d6e319b53fc4876786ec89c8a45d7f70ab9d97cc4c8`）回填 T1 `run_id`（`RUN-a78ea19a-0ce0-48a6-932a-5e48fe3425f0`）与 `summary_digest`
  - 上传 Aurora T2 最终交付并 I04A `accepted` + `completeTask: true`（任务置 `done`），AO 批次审批仍保持 `approved` 未篡改

### 3. MacBook WorkBuddy `5.13.1` 待测环境清单

- Skill 安装路径：`/Users/huangbo/.workbuddy/skills/ao-member-recall/SKILL.md`
- MCP 配置路径：`/Users/huangbo/.workbuddy/mcp.json`（备份 `/Users/huangbo/.workbuddy/mcp.json.bak-r4`），仅对 `ao-runtime` 注入隔离合成目录 `/Users/huangbo/.ao/r4-pilot/{ao-runtime.sqlite,export,delivery,recall-hmac.key}` 与 `AO_RECALL_DECISION_BASE_URL=http://127.0.0.1:18799`
- 终审页后台进程：MacBook `http://127.0.0.1:18799/health` 返回 `{"ok":true,"service":"ao-recall-decision","host":"127.0.0.1"}`（Node `v24.21.0`）
