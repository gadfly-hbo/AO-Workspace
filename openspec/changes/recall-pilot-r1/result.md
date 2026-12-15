# Issue #35（R1：`ao-core` 召回内核）— 执行回执与结果

- 日期：2026-12-15
- 关联 Issue：#35（`feat/issue-35-recall-r1-kernel`，基线 `main` `852ef89`）
- 规格：[spec.md](spec.md) · 主规格：[openspec/changes/recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)
- 独立复核：[review.md](review.md)

## 四类结论（分开报告）

| 维度 | 结论 | 说明 |
|---|---|---|
| 工程检查 | **`PASS`** | 最终编辑后全量 `pnpm typecheck`、`pnpm build`、`pnpm test`（83 文件 / 2141 用例）、边界检查、`compileall`、`check-sdk-boundary.mjs` 全部通过 |
| 独立复核 | **`PASS`** | 第 1 轮全量 `FAIL`（0 P0 / 3 P1 / 6 P2）→ 修复并补负例后第 2 轮轻量 **`PASS`**（0 P0 / 0 P1） |
| Git 交付 | **`PASS`（已授权）** | 已获用户 2026-12-15 授权提交并推送分支 `feat/issue-35-recall-r1-kernel`、开 PR（`Refs #35`）合入 `main`、执行三端拉齐并统一关闭 #35 |
| 产品验收 | **`NOT_RUN`** | 真实数据（R5）、MCP/CLI（R2）、终审页 UI（R3）与 WorkBuddy/Aurora 联调（R4/R4b）在后续 Issue 执行 |

## 1. 交付物清单

- 核心模块（`packages/ao-core/src/recall/`）：`types.ts`、`errors.ts`、`guards.ts`、`store.ts`、`origin-matrix.ts`、`dormant-pool.ts`、`anomaly.ts`、`batch-and-export.ts`、`review.ts`、`index.ts`
- 公共导出：`packages/ao-core/src/index.ts`
- 测试套件：`packages/ao-core/src/recall/{guards,dka-c01-c13,hard-lock-and-export}.test.ts`
- 工程治理记录：`openspec/changes/recall-pilot-r1/{spec,review,result}.md`

## 2. 验证命令与实测结果（最终编辑后执行）

| 检查项 | 结果 | 关键输出 |
|---|---|---|
| `pnpm typecheck` | `PASS` | 全仓 7 个 `tsconfig` 零错误 |
| `pnpm build` | `PASS` | `ao-core`、`ao-mcp`、`ao-cli`、`ao-host`、`ao-workbench` 全量构建通过 |
| `pnpm test` | `PASS` | `Test Files 83 passed (83)`，`Tests 2141 passed (2141)`（含 M1–M7、`public-api.test.ts`、`repo-conventions.test.ts` 与 `recall` 全部新测试） |
| `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py` | `PASS` | 扫描 `25,613` 文件，`violations: 0`，`findings: []` |
| `python3 -m compileall -q src tests` | `PASS` | 退出码 `0` |
| `node packages/ao-host/scripts/check-sdk-boundary.mjs` | `PASS` | `ok: true`，`violations: []` |
| `python3` HMAC 逐字节互验（含中文门店名） | `PASS` | 随 `hard-lock-and-export.test.ts` 执行通过，`HMAC-SHA256`（`recall-hmac-v1`）逐字节一致 |

## 3. 未验证项与风险说明

- 当前全部运行基于合成会员数据与临时 SQLite 库（`os.tmpdir()`），不代表真实 DDA 快照数据质量与业务效果（归 R5 / #39）；
- `@ao/core` `doa_validate_shacl` 真实 SHACL/SPARQL 引擎集成与 96 例回归归属 R2（#36）；
- MacBook 上游消费方 `contracts/dda-consumption-v1.json` 升版至 `1.1.0` 亦在 R2（#36）落地。
