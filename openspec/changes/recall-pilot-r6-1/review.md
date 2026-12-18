# R6.1（Issue #46）独立复核记录

- **关联规格**：`openspec/changes/recall-pilot-r6-1/spec.md`
- **关联 Issue**：`#46`（`[Recall · R6.1] DOA SHACL 运行时自动门禁闭环与 Skill 工具白名单修复`）
- **分支**：`feat/issue-46-recall-r6-1-doa-runtime-gate`

---

## 一、一轮独立复核（`FAIL` → 已全量修正）

- **复核者**：`SDD·TDD 独立复核者`（只读子代理）
- **总评**：`FAIL`（0 P0，2 P1，2 P2）
- **发现清单与整改**：
  1. **P1-1（`STANDALONE_HEX64_WITH_ALPHA_RE` 缺 `(?<!mk_)` 前瞻保护）**：
     - 问题：`sanitizeDiagnosticText` 未对 `mk_<64hex>` 进行前瞻排除，且 `maskDigestsForShacl` 仅过滤 `value.startsWith('mk_')`，导致非前缀或大写形式（如 `"prefix mk_<64hex>"`、`MK_<64hex>`）可能被脱敏为 `<HEX64>` 而绕过 `PublicPayloadNoPII`。
     - 整改：`packages/ao-mcp/src/runtime/recall-doa-gate.ts` 为 `STANDALONE_HEX64_WITH_ALPHA_RE` 增加 `(?<!mk_)`（`/gi`）并在 `maskDigestsForShacl` 使用 `/^mk_/i`；在 `recall-doa-gate.test.ts` 拆出孤立断言 `3a` 实证非前缀 `mk_<64hex>` 与 `3b` 大写 `MK_<64hex>` 均被 `PublicPayloadNoPII` 拦截且错误文本零明文。
  2. **P1-2（`violations[].path` 未脱敏）**：
     - 问题：`assertShaclConforms` 抛出 `RecallDoaGateError` 时仅对 `v.message` 调用 `sanitizeDiagnosticText`，`violations[].path` 未脱敏。
     - 整改：在 `assertShaclConforms` 中同步对 `v.path` 调用 `sanitizeDiagnosticText(v.path)`，并在 `recall-doa-gate.test.ts` 的 `3a`/`3b` 验证 `err.message` 与全部 `violations[].path`/`message` 均不含明文 PII 且出现脱敏占位符。
  3. **P2-1（带分隔符手机号未脱敏）**：
     - 问题：`PHONE_REDACT_RE` 仅覆盖连续 11 位数字，未覆盖 `138-1234-5678` / `138 1234 5678`。
     - 整改：新增 `PHONE_FORMATTED_REDACT_RE`（`/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g`），并在 `recall-doa-gate.test.ts` 的 `3b` 覆盖横杠与空格分隔手机号。
  4. **P2-2（测试版本区分与 Parquet 路径覆盖）**：
     - 问题：`fakeDoaRoot` 测试版本与默认 `'0.2.0-draft'` 同名，且缺少通过 `recallAdapter` 的专门集成单测。
     - 整改：将 `fakeDoaRoot` 端到端测试版本调整为 `'0.2.1-real'` 显式区分；新增 `Mock RecallParquetAdapter` 集成单测覆盖 L1/L2 自动过 DOA 门禁并返回 `doa_shacl_source: 'real'` 与动态版本号。

---

## 二、二轮独立复核（`PASS`）

- **复核者**：`SDD·TDD 独立复核者（二轮）`（只读子代理）
- **总评**：`VERDICT: PASS`（0 P0，0 P1，0 P2）
- **核验范围与实证**：
  - 禁区核查：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`packages/ao-cli`、`packages/ao-mcp/src/schemas/`、`skills/.ignore` 均零改动。
  - P1-1 / P1-2 / P2-1 / P2-2 四项整改经源码逐行定位与单测断言核对确认全部闭环。
  - 主链路与 Skill：`ao_recall_*` 5 个工具（内存与 `recallAdapter` 路径）、`exportRecallDeliveryPack` 与 `skills/ao-member-recall/SKILL.md`（放行 `doa_validate_shacl` 并严格限定召回 4 Shape、禁用 M1–M7 工具/Shape）全部符合规格。
  - 二轮复核实跑：`@ao/mcp` 全套 Vitest（19 files / 305 passed | 4 skipped，仅真实 `DOA_ROOT` 与本地 DuckDB 联调按条件 skip）、`typecheck`、`recall-skill.test.ts`（6 passed）、`verify_repository_boundary.py`（0 violations）、`compileall` 与 `dist/**/*.d.ts` 洁净度检查全部 `PASS`。
