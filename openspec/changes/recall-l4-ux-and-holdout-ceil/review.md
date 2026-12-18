# 独立 SDD·TDD 复核记录：Issue #54（`feat/issue-54-recall-l4-ux-and-holdout-ceil`）

- **复核轮次**: 第 1 轮（独立只读复核者 `8ec81dee-cf05-41d9-b3c6-6e5263e9d735`）
- **复核结论**: `VERDICT: PASS`（阻断项 0、应修项 0、非阻断建议 2）

## 1. 核验摘要

1. **SDD 规格对齐与脱敏（PASS）**：变更严格收敛在 Issue #54 四项需求 + `ao-cli` `--action` 旗标 1:1 同步（12 个改动文件 + `spec.md`），`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore` 零改动；全量 diff 与规格文档仅使用合成样例，零真实业务数据、零真实门店编码、零真实人数、零 PII。
2. **数值与统计口径（PASS）**：
   - `batch-and-export.ts` 对照组公式 `n < 5 ? 0 : Math.min(n - 1, Math.ceil(n * input.holdout_ratio - 1e-12))` 经 `n=4/5/6/25(0.28)/5(0.9)` 边界核验无误，非空实验组守卫与摘要指纹校验一致；
   - `review.ts` 的 `erfcApprox` 与 `computeTwoProportionZTest` 经 Python `math.erfc` 独立比对误差 `~1e-7`，`p1 === p2`（含 `0/100 vs 0/25`）与 `se === 0` 退化均返回 `{ p_value: 1, statistically_significant: false }`；四条分枝返回值及 `disclosure` 明确区分事前样本设计级与事后统计显著性。
3. **L4 不可覆盖锁、DOA/PII 门禁与 CLI 等价性（PASS）**：
   - `action="run"` 仍严格校验 `review_snapshot_id` 与 `RECALL_REVIEW_LOCKED`；
   - `action="get"` 严格只读（不调用 `saveReview`），切快照拦截 `RECALL_REVIEW_LOCKED`，`["roi"]` 拦截 `CAPABILITY_GAP_BLOCKED`，支持按需补出交付包，全链路经过 DOA SHACL 校验与 I7 PII 扫描；
   - `recall-delivery.ts` 对缺省新字段的旧锁定记录降级渲染 `'—'`；`ao-cli` `recall review --action` 与 MCP 1:1 等价。

## 2. 独立测试实测

- 召回专项 + CLI 等价测试（4 文件）：`26 passed (26)`
- 全仓类型检查 `pnpm typecheck`：8 个 tsconfig 项目全部通过（退出码 `0`）
- 全量单测 `pnpm test`：`Test Files 92 passed (92)`，`2187 passed | 5 skipped (2192)`
- SDK 边界 `pnpm check:sdk-boundary`：`ok: true`, `violations: []`（19 文件）
- 全包 `pnpm smoke`：全部 PASS
- 仓库边界 `verify_repository_boundary.py`：`PASS`（25,850 文件，0 违规）
- `python3 -m compileall -q src tests`：通过；源码目录零 `.d.ts` 污染

## 3. 非阻断建议留存

1. `packages/ao-core/src/recall/hard-lock-and-export.test.ts:421` 注释仍写“设 1 人对照”（断言已同步更新为 `control_count: 2`），可顺手对齐注释。
2. 既有 `packages/ao-mcp/src/upstream/doa-recall-shacl.ts` 中的 `DECIMAL_RE` 未包含科学计数法（仅极小概率出现 11 位尾数小数如 `< 1e-6` 且带 12 位有效数字时可能误触发 `PII_PHONE_VALUE`），记录供后续上游 SHACL 正则演进备查。
