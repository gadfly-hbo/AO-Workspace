# OpenSpec: AO-Headless 运维与交付自动化（方向 C：C1–C4）

- **状态**: `已确认冻结（用户 2026-12-19 确认「3点全部授权开工」）`
- **基线锚点**: `main @ 65732dea4eea471f4059f620b41ad38e80a2aee5`
- **依据**: [老客召回试点复盘 §5 摩擦清单](../../docs/retrospectives/2026-12-18-recall-headless-pilot-retrospective.md)、[工程规范 §3 / §5.1 / §5.3 / §8](../../docs/engineering-workflow.md)、[Headless 开发手册](../../docs/headless-module-playbook.md)
- **数据与路径边界**: 严禁在代码、测试、文档、PR 或 Issue 中写入真实业务数据（真实门店编码、会员人数、手机号、`mk_` 键）或个人本机硬编码路径；所有路径统一由环境变量、`.git/config` 或 `~/.workbuddy/mcp.json` 动态解析。

---

## 1. 背景与目标

一期老客召回收口后，开发者在环境运维层仍承担较多手工操作：重启后手工拉起 `127.0.0.1:18799` 终审与报告服务、升级后手工复制 Skill 与排查 MCP 进程是否偏旧、Mac mini `~/.gitconfig` 失效凭据路径需临时覆写、MacBook 非交互 SSH 缺 `PATH` 与休眠超时、操作说明书尚未补齐 `#57` HTML 报告并入仓。

方向 C 按「减少人类操作」原则拆解为 4 个垂直切片（`C1 → C2 → C3 → C4`）逐项交付。

## 2. 切片范围与验收标识

### C1：本机 `127.0.0.1:18799` 终审与报告服务托管及健康自检
- `OPS-C1-01`：`packages/ao-recall-decision` 的 `GET /health` 向后兼容新增 `delivery_dir_configured` 与 `reports_enabled` 两个布尔字段，不泄露绝对路径或 PII；未配置、不存在目录或指向普通文件时 `reports_enabled` 为 `false`，指向存在目录时为 `true`。
- `OPS-C1-02`：新增 `scripts/headless/decision-service.mjs`（含 `pnpm headless:service`），默认从 `~/.workbuddy/mcp.json` 的 `mcpServers["ao-runtime"]` 读取 `command`、`AO_RUNTIME_DB_PATH`、`AO_RECALL_DELIVERY_DIR`、`AO_RECALL_DECISION_BASE_URL` 与可选 `AO_RECALL_TICKET_TTL_SECONDS`，支持 env/参数覆盖。
- `OPS-C1-03`：Fail-Closed 校验：拒绝非 `127.0.0.1` 主机名、非法端口、缺失必填路径、以及位于代码仓库内部的路径（含符号链接逃逸校验）。
- `OPS-C1-04`：支持 `status` / `check` / `start` / `stop` / `restart` / `install-launchd` / `uninstall-launchd`；`renderLaunchAgentPlist` 生成合法 XML（Label `com.ao.recall-decision`，`RunAtLoad=true`，`KeepAlive=true`，日志落盘于运行库同目录，正确转义 XML 特殊字符）；`check` 同时校验 `/health` 与 `/reports/` 正常/非法路径安全行为。
- `OPS-C1-05`：`vitest.config.ts` 纳入 `scripts/headless/**/*.test.mjs`；MacBook 实机安装 `launchd` 托管并验证 `check --json` 通过。

### C2：WorkBuddy Skill 幂等同步与 MCP / 构建版本漂移体检
- `OPS-C2-01`：`syncRecallSkill` 默认 `mode: 'copy'` 原子写入（临时文件 + rename）且幂等（首次 `changed: true`，二次 `changed: false` 且 SHA-256 一致；旧软链覆盖为常规文件）；支持 `--mode symlink`；拒绝源缺失或目标落在仓库内。
- `OPS-C2-02`：`checkBuildFreshness` 校验必需 `dist` 产物存在且不旧于对应源码文件 mtime。
- `OPS-C2-03`：`validateMcpConfig` 校验 `ao-upstream-readonly` 与 `ao-runtime` 存在、`command` 为绝对路径、`args[0]` 指向当前仓库 `dist`、关键 env 齐全、仓外与双目录物理隔离合法、HMAC 密钥存在且 `32` 字节 `0400` 权限；配置 `AO_RECALL_SNAPSHOTS_DIR` 时强制校验 `DDA_CONTRACT_PATH`、`DKA_ROOT`、双服务 `DOA_ROOT` 与 `AO_DUCKDB_PYTHON`。
- `OPS-C2-04`：`probeMcpTools` 实际拉起 stdio MCP 完成 `initialize` + `tools/list`，校验 `10` / `14` 工具数及关键工具（含 `ao_recall_diagnosis_report`、`dda_search_stores`、`dka_get_recall_rules`）；`detectStaleRunningMcpProcesses` 识别早于 `dist` 构建时间的运行中 MCP 进程并告警。
- `OPS-C2-05`：`runHostDoctor` 聚合上述 4 项及 C1 `checkDecisionHealth`（共 5 项），提供 `pnpm headless:sync-skill`、`pnpm headless:doctor`（支持 `--json`）；MacBook 实机验证通过。

### C3：Git / SSH 环境止痛修复与一键三端只读验机脚本
- `OPS-C3-01`：备份后修复 Mac mini `~/.gitconfig` 失效 `gh` 凭据路径为 `/opt/homebrew/bin/gh auth git-credential`，无需 `-c` 覆写即可执行 `git ls-remote origin HEAD`。
- `OPS-C3-02`：备份后以幂等标记块补齐 MacBook `~/.zshenv` 的 `node`/`pnpm` `PATH`，非交互 SSH 可直接执行 `node -v && pnpm -v`。
- `OPS-C3-03`：新增 `scripts/headless/verify-fleet.mjs`（含 `pnpm headless:verify-fleet`），纯只读解析本地 `.git/config` 的 `sync.targets`，检查本机 Git 凭据可执行性，校验 `origin/main` / 本机 / 对端 SHA 一致与 `dirty=0`。
- `OPS-C3-04`：SSH 内置 `Tailscale ping -c 2` 唤醒与退避重试；远端执行 C2 `doctor --json`；支持 `--with-real-check` 只读检查边界脚本与 DuckDB/`DOA_ROOT` 可用性（零业务明细输出）。
- `OPS-C3-05`：Mac mini 实机跑通 `pnpm headless:verify-fleet -- --with-real-check` 且全项通过。

### C4：《AO-Headless 老客召回操作说明书》补齐并归档入仓
- `OPS-C4-01`：归档至 `docs/guides/ao-headless-member-recall-manual.md`，严格脱敏且不硬编码个人用户名/路径。
- `OPS-C4-02`：完整补齐 `#57`（`ao-runtime` 14 工具含 `ao_recall_diagnosis_report`、`ao recall report`、三类 HTML 报告与 `127.0.0.1:18799/reports/:filename` 预览、三段式白话主屏与折叠 `<details>` 溯源）与 `#54`（L4 `action="get"`、`p_value`/显著性、`ceil` 对照组取整）。
- `OPS-C4-03`：融入 C1–C3 一键自动化命令（`headless:service`、`headless:sync-skill`、`headless:doctor`、`headless:verify-fleet`），保留手工排查兜底并覆盖双场景（已有三仓现网 / 全新电脑路线 A & B）。
- `OPS-C4-04`：更新 `AGENTS.md` 必读入口增加手册链接（不改 `docs/engineering-workflow.md`），通过边界检查、引用完整性核验与独立只读复核。

## 3. 不做事项
- 不修改任何三方 SDK。
- 不修改 `docs/engineering-workflow.md`。
- 不触碰真实业务数据或将其写入仓库/测试/日志。
- 不改变已有审批硬锁、双目录物理隔离、`20%` 对照组与 5 项受控指标白名单语义。

## 4. 允许修改路径
- `openspec/changes/headless-ops-automation/`
- `openspec/changes/headless-ops-c{1,2,3,4}-*/`
- `packages/ao-recall-decision/src/{server.ts,server.test.ts}`
- `scripts/headless/**`
- `vitest.config.ts`
- `package.json`
- `docs/guides/ao-headless-member-recall-manual.md`
- `AGENTS.md`
- 本机/对端环境配置（先备份）：Mac mini `~/.gitconfig`、MacBook `~/.zshenv`、MacBook `~/Library/LaunchAgents/com.ao.recall-decision.plist`

## 5. 检查计划
- 工程切片（C1–C3）：`pnpm check` + `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` + `python3 -m compileall -q src tests` + 独立只读 `SDD-TDD-Reviewer` 复核 + MacBook/三端实机验收。
- 文档切片（C4）：`PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` + 引用/脱敏/旧术语扫描 + 独立只读复核。
