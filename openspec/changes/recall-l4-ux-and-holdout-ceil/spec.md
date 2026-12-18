# OpenSpec: 老客召回 L4 复盘体验打磨与对照组 ceil 取整（Issue #54）

- **Issue**: `#54` (`feat/issue-54-recall-l4-ux-and-holdout-ceil`)
- **模块**: `@ao/core` (`recall/types.ts`, `recall/review.ts`, `recall/batch-and-export.ts`)、`@ao/mcp` (`schemas/recall.ts`, `runtime/recall-tools.ts`, `runtime/recall-delivery.ts`)、`@ao/cli` (`commands.ts`)、`skills/ao-member-recall/SKILL.md`
- **边界约束**: 零真实业务数据 / 零 PII / 零 `member_key` 外泄；保持 L4 不可覆盖锁（`RECALL_REVIEW_LOCKED`）与不低于 20% 对照组硬锁；不改历史冻结快照。

---

## 1. 背景与目标

基于 Issue #52 合入后的端到端合成与受控实机链路验收，在保证一期核心能力全部可用的基础上，统一解决以下 4 项口径体验与边界问题：

1. **L4 透出回流人数整数字段**：直接返回 `treatment_returned` 与 `control_returned`，避免调用方或 Agent 按 `count * rate` 反算取整。
2. **L4 区分“事前样本量达标”与“事后统计显著”**：在 `StratumReviewResult` 新增双侧双比例 z 检验 `p_value` 与 `statistically_significant`，并在 `disclosure` 与 Skill 口径中显式区分事前样本设计级（5pp MDE）与事后统计显著性。
3. **L4 交付包策略与已锁定结果只读查看**：`ao_recall_review_batch` 新增 `action: "run" | "get"`（默认 `"run"`），允许对已锁定批次以 `action: "get"` 只读查询复盘结果及按需补出交付包，绝不重算或修改锁定结论；正式复盘约定默认传入 `include_delivery_pack: true`。
4. **L3 分段对照组取整改为 `ceil`**：由 `Math.floor(n * holdout_ratio)` 改为 `Math.min(n - 1, Math.ceil(n * holdout_ratio - 1e-12))`（`n >= 5` 时），保证任意分段与整批严格满足 `control_count / eligible_count >= holdout_ratio` 且保留实验组非空守卫。

---

## 2. 接口与实现契约

### 2.1 `@ao/core`：`StratumReviewResult` 与 `reviewRecallBatch`

- `packages/ao-core/src/recall/types.ts` 中 `StratumReviewResult` 新增字段：
  ```ts
  readonly treatment_returned: number;
  readonly control_returned: number;
  readonly p_value: number | null;
  readonly statistically_significant: boolean | null;
  ```
- `packages/ao-core/src/recall/review.ts` 新增纯 TS 辅助函数 `computeTwoProportionZTest(treatmentReturned, treatmentCount, controlReturned, controlCount)`：
  - 使用合并比例标准误 `pPooled = (tr + cr) / (n1 + n2)`，`se = Math.sqrt(pPooled * (1 - pPooled) * (1 / n1 + 1 / n2))`；
  - 若 `se === 0`（如两组回流率同为 0% 或同为 100%），返回 `{ p_value: 1, statistically_significant: false }`，避免 `0 / 0 = NaN`；
  - 否则 `z = Math.abs(p1 - p2) / se`，以 Abramowitz & Stegun 7.1.26 逼近计算双侧 `p_value = clamp(erfc(z / Math.SQRT2), 0, 1)`，显著性判定 `statistically_significant = z > Z_975`（`α = 0.05` 双侧）。
- 四条分枝输出约定：
  - `insufficient_sample` (`total < 5`) / `empty_arm` (`treatment_count === 0 || control_count === 0`)：透出 `treatment_returned`、`control_returned`，`p_value = null`、`statistically_significant = null`。
  - `exploratory`（`historical_p0 === null`）：透出 `treatment_returned`、`control_returned`，计算 `p_value` 与 `statistically_significant`。
  - 有 `historical_p0` 分枝：
    - `isDecisionGrade && zTest.statistically_significant` → `'满足事前决策级样本设计要求；事后双比例检验显著（p < 0.05）'`
    - `isDecisionGrade && !zTest.statistically_significant` → `'满足事前决策级样本设计要求，但事后双比例检验未达显著（p >= 0.05，微小波动不作为显著增量结论）'`
    - `!isDecisionGrade` → `'小样本，仅供观察'`

### 2.2 `@ao/core`：`previewRecallBatch` 对照组取整

- `packages/ao-core/src/recall/batch-and-export.ts`：
  ```ts
  const controlCount =
    n < 5 ? 0 : Math.min(n - 1, Math.ceil(n * input.holdout_ratio - 1e-12));
  ```
- 减去 `1e-12` 防止 IEEE-754 浮点误差（如 `25 * 0.28 = 7.000000000000001`）导致整除边界误进位 `+1`；`Math.min(n - 1, ...)` 确保 `treatmentKeys.length >= 1`。

### 2.3 `@ao/mcp`：`ao_recall_review_batch` 与交付报告渲染

- `packages/ao-mcp/src/schemas/recall.ts`：`AO_RECALL_REVIEW_BATCH_INPUT_SCHEMA`
  - `required: ['batch_id']`
  - `action: { type: 'string', enum: ['run', 'get'], default: 'run' }`
  - 保留 `review_snapshot_id`、`requested_metrics`、`include_delivery_pack`、`upstream_ref`。
- `packages/ao-mcp/src/runtime/recall-tools.ts`：
  - `action === 'run'`（默认）：要求 `review_snapshot_id` 非空，按现有逻辑执行复盘并锁定；重复调用仍抛 `RECALL_REVIEW_LOCKED`。
  - `action === 'get'`：
    - 校验 `batch_id` 对应批次与已锁定复盘记录均存在（缺一抛 `notFound` / `RUNTIME_ENTITY_NOT_FOUND`）；
    - 若传 `review_snapshot_id` 且与已锁定 `locked.review_snapshot_id` 不一致，抛 `RECALL_REVIEW_LOCKED` 禁止切快照重算；
    - 若传 `requested_metrics`，执行 `assertAllowlistedMetrics(requestedMetrics, locked.declared_gaps)`；
    - 若 `include_delivery_pack === true`，基于已锁定 `locked` 数据导出 `-review-report.md` 与 `-review-manifest.json`，不修改数据库记录；
    - 通过 DOA SHACL 门禁校验后返回统一信封。
  - 非法 `action` 抛 `RUNTIME_INPUT_INVALID`。
- `packages/ao-mcp/src/runtime/recall-delivery.ts`：`buildReportMarkdown` 的 L4 次月复盘表扩展展示 `实验回流数 / 对照回流数`、`p 值 / 显著性` 及 `说明` 列（对历史库中可能缺少新字段的旧锁定记录做 `'—'` 兼容兜底）。
- `packages/ao-cli/src/commands.ts`：`recall review` 命令同步补充 `stringFlag('action', 'action')`，维持 `ao-cli` 与 `AO_RECALL_REVIEW_BATCH_INPUT_SCHEMA` 的 1:1 旗标契约等价。

### 2.4 `skills/ao-member-recall/SKILL.md`

- 约定正式调用 `ao_recall_review_batch`（`action: "run"`）默认传入 `include_delivery_pack: true`；
- 约定读取已锁定复盘或按需补出交付包使用 `action: "get"`（只读不覆盖）；
- 明确要求区分事前样本设计级（`decision_grade`）与事后统计显著性（`statistically_significant` / `p_value`），并提示无实际触达的历史回测属于 A/A 随机抽样，不得将非显著微小波动解读为有效增量。

---

## 3. TDD 验收标准

1. **单测 RED → GREEN**：
   - `hard-lock-and-export.test.ts`：`eligible=6, holdout_ratio=0.2` 验证 `control=2, treatment=4`；补齐 `eligible=5 / 6 / 25(0.28) / 5(0.9)` `ceil` 边界单测；
   - `dka-c01-c13.test.ts`：覆盖 4 条分枝的 `treatment_returned`、`control_returned`、`p_value`、`statistically_significant`（含零标准误 `0/100 vs 0/25`、显著与不显著两类 `decision_grade` `disclosure`）；
   - `recall-tools.test.ts`：覆盖 `ao_recall_review_batch` 的 `run` 锁定、`get` 只读读取、`get + include_delivery_pack: true` 补出报告与清单、`get` 切快照拦截 `RECALL_REVIEW_LOCKED`、`get` 查未复盘批次报 `RUNTIME_ENTITY_NOT_FOUND`、`get` 传 `["roi"]` 拦截 `CAPABILITY_GAP_BLOCKED`、非法 `action` 报 `RUNTIME_INPUT_INVALID` 及旧锁定记录报告渲染兜底。
   - `recall-equivalence.test.ts`：验证 `ao recall review --action get` 与 MCP `ao_recall_review_batch({ action: "get" })` 输出一致。
2. **全量门禁**：`pnpm typecheck && pnpm build && pnpm test`、`pnpm check:sdk-boundary`、`pnpm smoke`、`verify_repository_boundary.py`、`compileall`、`.d.ts` 洁净检查全部 `PASS`。
