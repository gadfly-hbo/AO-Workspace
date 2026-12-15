# Recall Pilot · R2（Issue #36）独立只读复核记录

- 复核角色：`SDD·TDD 独立复核者`（只读 `research` 子 Agent，未修改仓库任何文件）
- 复核对象：分支 `feat/issue-36-recall-r2-mcp-cli-doa`（对照 `openspec/changes/recall-pilot-r2/spec.md` 与 `openspec/changes/recall-headless-pilot/spec.md`）

## 第一轮复核（FAIL — 2 项 P1 阻断 + 4 项 P2）

1. **[P1-1] `pnpm smoke` 门禁必败**：`packages/ao-mcp/src/bin/{upstream-readonly-mcp,ao-runtime-mcp}.ts` 启用 `includeRecall: true`（暴露 9 与 13 工具），但 `packages/ao-mcp/scripts/smoke.mjs` 仍硬编码 `expectedToolCount: 7 / 8` 导致 `pnpm smoke` 失败。
2. **[P1-2] 64 位 SHA256 摘要触发手机号正则间歇性误杀**：`packages/ao-core/src/recall/guards.ts` 与 `recall-delivery.ts` 的 `/(?<![\d.])1[3-9]\d{9}(?!\d)/` 在随机 SHA256 十六进制串恰好出现 `a13812345678b` 等子串时误判为手机号，导致 `exportRecallBatch` / `exportRecallDeliveryPack` 偶发 `PII_LEAK_BLOCKED` 误杀（首轮 `pnpm test` 于 `recall-tools.test.ts:414` 复现）。
3. **[P2-1] `ao_recall_review_batch` 未消费 `upstream_ref`**：Schema/CLI 已声明，但 handler 未校验及传入复盘交付包。
4. **[P2-2] `resolveRecallDeliveryDir` 仓库根检测与 `~/` 展开**：仅查 `process.cwd()` 且未先展开 `~/`。
5. **[P2-3] 错误消息防 PII 回显**：`snapshot_id` 误传手机号时 `error.message` 可能回显原字符串。
6. **[P2-4] `ao-cli` 布尔旗标不支持 `--flag=false`**：沿用既有 `ao-cli` 旗标解析约定，作为已知设计取舍记录（MCP 侧可通过 `include_delivery_pack: false` 关闭）。

## 修复收口

- **P1-1**：更新 `packages/ao-mcp/scripts/smoke.mjs` 预期工具数为 `9` / `13`，并追加 `dka_get_recall_rules` 真实 stdio 探测。
- **P1-2**：在 `packages/ao-core/src/recall/guards.ts` 与 `packages/ao-mcp/src/runtime/recall-delivery.ts` 屏蔽含至少一个十六进制字母 `a-f` 的独立 64-hex 摘要串后检测手机号（`scanTextForI7Pii` 仍在未脱敏原文先行校验 `mk_<64hex>` 与 `member_keys`）；在 `guards.test.ts` 与 `recall-tools.test.ts` 补入确定性回归断言。
- **P2-1 / P2-2 / P2-3**：`ao_recall_review_batch` 校验并透传 `upstream_ref` 至复盘交付包；`resolveRecallDeliveryDir` 向上遍历 `.git` 并对双侧环境变量展开 `~/`；错误出口对手机号与 `mk_<64hex>` 脱敏不回显原值。

## 第二轮复核（PASS）

- 结论：**`PASS`**（两项 P1 与三项可修 P2 均闭环，无新增回归或禁止路径越界；P2-4 按既有 CLI 约定记录为已知取舍，不阻断）。
- 复核者二轮实测汇总：
  - 禁止改动边界（`packages/ao-core/src/m1`–`m7`、`fail-closed.ts`、`ledgers.ts`、`ao-host`、`ao-workbench`、`package.json`、`pnpm-lock.yaml`）：零修改；`.d.ts` 声明面零 Node 类型泄漏；生产源码零本机绝对路径硬编码；
  - `pnpm typecheck` / `pnpm check:sdk-boundary` / `pnpm smoke` / `pnpm test`（87 files，2160 passed | 2 skipped，跳过的 2 项已在 MacBook 真实三仓环境实测通过）/ `verify_repository_boundary.py` / `compileall`：全部 **PASS**。
