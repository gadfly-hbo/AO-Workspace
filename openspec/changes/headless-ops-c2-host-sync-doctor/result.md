# Result: Headless Ops C2 — WorkBuddy Skill 幂等同步与 MCP / 构建版本漂移体检

- **Issue**: `#61` (`feat/issue-61-host-sync-doctor`)
- **Spec**: [openspec/changes/headless-ops-automation/spec.md](../headless-ops-automation/spec.md)（`OPS-C2-01` ～ `OPS-C2-05`）

## 变更文件
- `scripts/headless/host-sync-doctor.mjs`：实现 `syncRecallSkill`（原子复制/软链、幂等 SHA-256、仓内路径防误拦）、`checkBuildFreshness`、`validateMcpConfig`（绝对路径/存在性、仓外隔离、双目录物理隔离、HMAC `32B`/`0400`、路线 B 全量校验）、`probeMcpTools`（真实 stdio JSON-RPC `initialize` + `tools/list` 断言 `10` / `14` 工具）、`detectStaleRunningMcpProcesses`、`runHostDoctor`（5 项聚合）与 `parseCliArgs`。
- `scripts/headless/host-sync-doctor.test.mjs`：9 组测试覆盖正/反/边界及真实已构建 stdio MCP 握手。
- `package.json`：新增 `"headless:sync-skill"` 与 `"headless:doctor"`。

## TDD 与验证结果
| 检查项 | 命令 | 状态 | 摘要 |
|---|---|---|---|
| RED 阶段 | `pnpm exec vitest run scripts/headless/host-sync-doctor.test.mjs` | `PASS`（真 RED） | 模块缺失导致套件失败 |
| 全仓门禁 | `pnpm typecheck && pnpm build && pnpm test && pnpm check:sdk-boundary && pnpm smoke && pnpm --dir apps/ao-workbench test` | `PASS` | 退出码 0；root vitest 94/94 文件（2207 passed / 5 skipped）；含真实 `upstream-readonly-mcp` (10) 与 `ao-runtime-mcp` (14) 握手；workbench 16/16（147 passed） |
| 仓库边界与编译 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py && python3 -m compileall -q src tests` | `PASS` | 0 violations，self_test pass |
| MacBook 实机验收 | 待合入拉齐后运行 `sync-skill` 与 `doctor --json` | `NOT_RUN` | 见收口补录 |
| 独立复核 | `SDD-TDD-Reviewer` | `PASS`（Round 2） | Round 1 M1–M4 与 L1–L4 全部闭环，Round 2 轻量档复核 `PASS`（见 [review.md](review.md)） |
