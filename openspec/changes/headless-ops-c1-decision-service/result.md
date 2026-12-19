# Result: Headless Ops C1 — 本机 `127.0.0.1:18799` 终审与报告服务托管（launchd）及健康自检

- **Issue**: `#60` (`feat/issue-60-decision-service-managed`)
- **Spec**: [openspec/changes/headless-ops-automation/spec.md](../headless-ops-automation/spec.md)（`OPS-C1-01` ～ `OPS-C1-05`）

## 变更文件
- `packages/ao-recall-decision/src/server.ts`：新增内部纯函数 `resolveDeliveryDirStatus`，`GET /health` 向后兼容返回 `delivery_dir_configured` 与 `reports_enabled`（不含任何绝对路径或 PII）。
- `packages/ao-recall-decision/src/server.test.ts`：更新既有 `/health` 断言，并新增 5 组边界用例（未配置、空白、不存在目录、普通文件、存在目录 + 不泄露路径）。
- `scripts/headless/decision-service.mjs`：实现 `loadDecisionConfig`、`renderLaunchAgentPlist`、`checkDecisionHealth`、`parseCliArgs` 与 `status` / `check` / `start` / `stop` / `restart` / `install-launchd` / `uninstall-launchd` CLI。
- `scripts/headless/decision-service.test.mjs`：覆盖配置加载、env 覆盖、Fail-Closed（非 `127.0.0.1`、非法端口、缺必填路径、仓库内路径与符号链接逃逸）、XML 转义、健康探测正负例与参数解析。
- `vitest.config.ts`：将 `scripts/headless/**/*.test.mjs` 纳入 `test.include`。
- `package.json`：新增 `"headless:service": "node scripts/headless/decision-service.mjs"`。

## TDD 与验证结果
| 检查项 | 命令 | 状态 | 摘要 |
|---|---|---|---|
| RED 阶段 | `pnpm exec vitest run packages/ao-recall-decision/src/server.test.ts scripts/headless/decision-service.test.mjs` | `PASS`（真 RED） | `decision-service.mjs` 缺失导致套件失败；2 个 `/health` 断言因缺字段失败 |
| Typecheck + Build | `pnpm typecheck && pnpm build` | `PASS` | 退出码 0 |
| 全仓单测 | `vitest run --coverage` | `PASS`（用例全绿） | 93/93 文件，2198 passed / 5 skipped；`ao-recall-decision/src/server.ts` 语句 92.07%、分支 90%、行 93.43%；**既有问题**：全局 branches 覆盖率 85.11% < 90% 阈值（来自本切片未修改的 `ao-mcp`/`ao-host`/`ao-core/src/recall`/`ao-cli` 等既有文件，因此 `pnpm check` 在覆盖率门禁处返回 1） |
| SDK 边界 | `pnpm check:sdk-boundary` | `PASS` | 退出码 0 |
| Smoke | `pnpm smoke` | `PASS` | 退出码 0 |
| Workbench 单测 | `pnpm --dir apps/ao-workbench test` | `PASS` | 16/16 文件，147/147 用例 |
| 仓库边界检查 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | `PASS` | 0 violations，self_test pass |
| Python 字节码编译 | `python3 -m compileall -q src tests` | `PASS` | 退出码 0 |
| MacBook 实机 `launchd` 托管 | 待合入并拉齐 MacBook 后执行 | `NOT_RUN` | 见收口补录 |
| 独立复核 | `SDD-TDD-Reviewer` | `PASS`（Round 2） | Round 1 发现 F-01～F-06 全部修复闭环，Round 2 轻量档复核 `PASS`（见 [review.md](review.md)） |
