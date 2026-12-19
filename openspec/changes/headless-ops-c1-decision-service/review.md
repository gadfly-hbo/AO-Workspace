# Review: Headless Ops C1（Issue #60）

- **Round 1（全量档）**: `FAIL`（发现 F-01 ～ F-06：悬空 symlink 绕过仓内校验、`parseCliArgs` 缺值静默吞错、`install-launchd`/`stopDetached` 边界缺陷、`reports_probe` 弱断言、URL/数值校验边界、单测边界补充）
- **Round 2（轻量档）**: `PASS`（F-01 ～ F-07 全部闭环）
- **独立验证命令**:
  - `pnpm exec vitest run packages/ao-recall-decision/src/server.test.ts scripts/headless/decision-service.test.mjs` → 退出码 `0`（2/2 文件，15/15 PASS）
  - `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` → 退出码 `0`（`PASS`，0 violations）
  - `renderLaunchAgentPlist` → `plutil -lint -` → `OK`
  - 边界实测：相对/多层/循环悬空 symlink、macOS `/var`、默认 `parseCliArgs`、无端口 URL 全部符合预期。
- **非阻塞提示**: 极深软链链路上 `depth` 会重复计入 `/var -> private/var`（上限 40 足以安全拦截循环）；`bootstrap` 失败时 plist 已回滚但旧服务需人工重拉。
- **注**: `OPS-C1-05` 中 MacBook 实机 `launchd` 安装与 `check --json` 在 PR 合入拉齐后立即执行并回填至 GitHub Issue `#60` 回执。
