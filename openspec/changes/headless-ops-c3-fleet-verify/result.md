# Result: Headless Ops C3 — Git / SSH 环境止痛修复与一键三端只读验机脚本

- **Issue**: `#62` (`feat/issue-62-git-ssh-and-fleet-verify`)
- **Spec**: [openspec/changes/headless-ops-automation/spec.md](../headless-ops-automation/spec.md)（`OPS-C3-01` ～ `OPS-C3-05`）

## 本机与对端环境修复（均已先备份）
- **Mac mini `~/.gitconfig`**（备份 `~/.gitconfig.bak-20261219`）：修复 `credential.https://github.com.helper` 与 `credential.https://gist.github.com.helper` 为 `!/opt/homebrew/bin/gh auth git-credential`；实测无 `-c` 覆写直接 `git ls-remote origin HEAD` 退出码 `0`。
- **MacBook `~/.zshenv`**（如原存在已备至 `~/.zshenv.bak-20261219`）：幂等追加 `# >>> ao-headless path >>>` 标记块注入 `$HOME/.local/node/bin:$HOME/.local/bin`；实测 `ssh -o BatchMode=yes macbook 'node -v && pnpm -v'` 直接返回 `v24.21.0` / `12.6.0`。

## 变更文件
- `scripts/headless/verify-fleet.mjs`：纯只读三端验机脚本（解析 `.git/config` `sync.targets`、本机 Git 凭据可执行性校验、`ssh -G` 解析 hostname 后再 `Tailscale ping -c 2` 唤醒与退避重试、远端调用 `host-sync-doctor.mjs doctor --json` 及可选 `--with-real-check` 零业务明细检查）。
- `scripts/headless/verify-fleet.test.mjs`：8 组全 mock 单测（目标解析、凭据检查、Tailscale 唤醒重试、SHA 不一致/dirty/doctor 失败、参数校验）。
- `package.json`：新增 `"headless:verify-fleet": "node scripts/headless/verify-fleet.mjs"`。

## 验证结果
| 检查项 | 命令 | 状态 | 摘要 |
|---|---|---|---|
| RED 阶段 | `pnpm exec vitest run scripts/headless/verify-fleet.test.mjs` | `PASS`（真 RED） | 模块缺失导致套件失败 |
| C3 单测 | `pnpm exec vitest run scripts/headless/verify-fleet.test.mjs` | `PASS` | 8/8 passed |
| 全仓门禁 | `pnpm typecheck && pnpm build && pnpm test && pnpm check:sdk-boundary && pnpm smoke && pnpm --dir apps/ao-workbench test` | `PASS` | 全部退出码 0；Round 1 修复后重跑 `pnpm test` 95/95 文件（2216 passed / 5 skipped） |
| 仓库边界与编译 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py && python3 -m compileall -q src tests` | `PASS` | 0 violations，self_test pass |
| 实机三端验机 | 待 PR 合入拉齐后运行 `pnpm headless:verify-fleet --with-real-check` | `NOT_RUN` | 见收口补录 |
| 独立复核 | `SDD-TDD-Reviewer` | `PASS`（Round 2） | Round 1 HIGH-1 / MEDIUM-1～3 / LOW-1～2 全部闭环，Round 2 轻量档复核 `PASS`（见 [review.md](review.md)） |
