# R6.1（Issue #46）实施与验证结果

- **关联规格**：`openspec/changes/recall-pilot-r6-1/spec.md`
- **关联复核**：`openspec/changes/recall-pilot-r6-1/review.md`
- **关联 Issue**：`#46`（`[Recall · R6.1] DOA SHACL 运行时自动门禁闭环与 Skill 工具白名单修复`）
- **分支**：`feat/issue-46-recall-r6-1-doa-runtime-gate`

---

## 四类结论分列（诚实口径）

| 维度 | 状态 | 说明 |
|---|---|---|
| 工程检查（Mac mini 全量 + MacBook 真环境复跑） | `PASS` | Mac mini 全量构建、类型检查、单测、SDK 边界、Smoke、仓储边界、`compileall`、`.d.ts` 洁净度全部 `PASS`；MacBook 真 `DOA_ROOT` + DuckDB 复跑 `10 passed \| 0 skipped`，零残留（`macbook_dirty=0`） |
| 独立复核（二轮） | `PASS` | 一轮 `FAIL`（2 P1 + 2 P2）已全部修正；二轮只读 `SDD·TDD 独立复核者` 实证裁决 `VERDICT: PASS` |
| Git 交付（提交 / PR 合入 `main` / 三端拉齐 / 关单 `#46`） | `NOT_RUN` | 等待用户确认并授权后执行；MacBook `~/.workbuddy/mcp.json`（注入 `DOA_ROOT`）与 `~/.workbuddy/skills/ao-member-recall/SKILL.md` 实机同步一并在三端拉齐后执行 |
| 产品与业务实机验收（WorkBuddy 真实对话复测） | `NOT_RUN` | 待 Git 合入及 MacBook WorkBuddy 配置生效后由用户实机验证 |

---

## 1. 交付产物清单

- 新增：`openspec/changes/recall-pilot-r6-1/spec.md`
- 新增：`openspec/changes/recall-pilot-r6-1/review.md`
- 新增：`openspec/changes/recall-pilot-r6-1/result.md`
- 新增：`packages/ao-mcp/src/runtime/recall-doa-gate.ts`
- 新增：`packages/ao-mcp/src/runtime/recall-doa-gate.test.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-tools.ts`
- 修改：`packages/ao-mcp/src/runtime/recall-delivery.ts`
- 修改：`packages/ao-mcp/src/index.ts`
- 修改：`skills/ao-member-recall/SKILL.md`
- 修改：`skills/ao-member-recall/recall-skill.test.ts`

禁区文件/目录均保持未改动：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`packages/ao-cli`、`packages/ao-mcp/src/schemas/`、`skills/.ignore`。

---

## 2. 工程验证明细

### 2.1 Mac mini 全量验证（最终改动完成后运行）

以下检查在写齐 OpenSpec 文档后于 Mac mini 执行：
- `pnpm typecheck`：`PASS`
- `pnpm build`：`PASS`
- `pnpm test`：`PASS`（含 `@ao/core`、`@ao/mcp`、`skills/ao-member-recall/recall-skill.test.ts`、`pi-skills.test.ts` 等全量测试；其中真实 `DOA_ROOT` 与本地 DuckDB/Parquet 联调项因 Mac mini 无真实数据资产按环境变量条件 skip）
- `pnpm check:sdk-boundary`：`PASS`
- `pnpm smoke`：`PASS`
- `PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py`：`PASS`（0 违规，仓库内零真实门店编码、会员数量、`member_key` 或手机号）
- `python3 -m compileall -q src tests`：`PASS`
- `! grep -rnE "node:|NodeJS|Buffer" packages/ao-mcp/dist/*.d.ts packages/ao-mcp/dist/**/*.d.ts`：`PASS`（0 匹配）

### 2.2 MacBook 真实 `DOA_ROOT` 与 DuckDB 联调

- **一轮整改前（于 MacBook 临时隔离区运行）**：`PASS`
  - 使用真实 `DOA_ROOT` 与真实 DuckDB 执行 `recall-doa-gate.test.ts` + `recall-parquet-adapter.test.ts`，共 9 passed | 0 skipped；真实 `DOA_ROOT` 下 `doa_shacl_source="real"`、`doa_contract_version="0.2.0-draft"` 校验通过，临时目录清理完成，MacBook 仓工作区保持零脏文件。
- **P1/P2 脱敏与测试加固修复后复跑（于 MacBook 临时隔离区运行）**：`PASS`
  - MacBook 在线后于临时隔离区 `/tmp/ao-r6-1-stage` 构建 `@ao/core` 与 `@ao/mcp` 并注入真实 `DOA_ROOT` 与 `AO_DUCKDB_PYTHON=/usr/bin/python3` 重跑 `recall-doa-gate.test.ts`（6 tests）+ `recall-parquet-adapter.test.ts`（4 tests），全部 **10 passed | 0 skipped**；随后删除临时目录，`stage_exists=0` 且 `macbook_dirty=0`。
