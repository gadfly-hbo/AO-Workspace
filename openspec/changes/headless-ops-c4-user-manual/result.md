# Result: Headless Ops C4 — 归档《AO-Headless 老客召回操作说明书》与 `AGENTS.md` 入口

- **Issue**: `#63` (`docs/issue-63-recall-user-manual`)
- **Spec**: [openspec/changes/headless-ops-automation/spec.md](../headless-ops-automation/spec.md)（`OPS-C4-01` ～ `OPS-C4-04`）

## 变更文件
- `docs/guides/ao-headless-member-recall-manual.md`：脱敏归档双场景操作说明书（已有三仓现网 / 全新电脑路线 A & B），补齐 `#57`（`ao-runtime` 14 工具、`ao_recall_diagnosis_report`、`ao recall report`、三类离线 HTML 报告、`127.0.0.1:18799/reports/` 预览、三段式运营白话与折叠溯源）、`#54`（L4 `action="get"`、`p_value`/显著性、`ceil` 对照组取整）与 C1–C3 一键命令（适配 `pnpm` v12 无多余 `--` 写法，含目录软链安全保护与手工兜底），更新附录 `AO_RECALL_DELIVERY_DIR` 归属。
- `AGENTS.md`：在「必读入口（按场景查阅）」增加手册链接（未修改 `docs/engineering-workflow.md`）。

## 验证结果
| 检查项 | 命令 | 状态 | 摘要 |
|---|---|---|---|
| 仓库边界检查 | `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | `PASS` | 0 violations，self_test pass |
| 脱敏 / 过时表述 / 链接扫描 | `grep -En "<本机用户名>|13工具|13 个工具|13/13|mk_...|手机号|-- --..."` | `PASS` | `ZERO_HITS_CLEAN`，目标文件存在 |
| 独立只读复核 | `research` 子 agent | `PASS`（Round 2） | Round 1 发现的合成门店编码已修正为 `SHOP-SYN-KM-01` / `SHOP-SYN-CD-02`，Round 2 `PASS`（见 [review.md](review.md)） |
