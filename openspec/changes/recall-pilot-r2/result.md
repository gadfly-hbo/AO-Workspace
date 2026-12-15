# Recall Pilot · R2（Issue #36）验收结果单

- 关联 Issue：[#36](https://github.com/gadfly-hbo/AO-Workspace/issues/36)
- 依据规格：`openspec/changes/recall-pilot-r2/spec.md`、`openspec/changes/recall-headless-pilot/spec.md`
- 分支：`feat/issue-36-recall-r2-mcp-cli-doa`（尚未提交 / 未合入，待用户授权）

---

## 1. 核心产出清单

1. **消费方契约 `1.1.0` 与 DDA `1.1.0` 兼容修复**：
   - `contracts/dda-consumption-v1.json` 升至 `1.1.0`（`min_version: 1.1.0`、7 必需资产含 `fact_member_monthly_active` / `dim_member_profile`、`required_declared_gaps`、`forbidden_public_tables`）。
   - `src/ao_workspace/data_contract.py` & `tests/consumer/verify_dda_contract.py`（11 项负例拒绝 + 兼容省略逐资产 `status`）。
   - `packages/ao-mcp/src/upstream/{contract,provider,synthetic}.ts` 修复 R0 实测崩溃：逐资产 `status === undefined` 时默认 `'available'`（显式非法值仍 Fail-Closed 拒绝），并透传 `declared_gaps`。
2. **DOA 四新 Shape 本地 SHACL JSON-LD / `@list` / SPARQL 校验**：
   - `packages/ao-mcp/src/upstream/doa-recall-shacl.ts`（零新增依赖）支持从 `DOA_ROOT` 解析 JSON-LD `@graph` / `sh:in { @list }` / `sh:sparql` 并校验 `MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`，已接入 `doa_validate_shacl`。
3. **7 个召回 MCP 工具（无审批动作）+ Aurora 交付包 + 7 等价 CLI 命令**：
   - `upstream-readonly-mcp`（+2，stdio 共 9 工具）：`dda_get_member_snapshot_meta`（`ao dda member-meta`）、`dka_get_recall_rules`（`ao dka recall-rules`，支持 `DKA_ROOT` 真实取卡与合成回退）。
   - `ao-runtime-mcp`（+5，stdio 共 13 工具）：`ao_recall_origin_matrix`（`ao recall origin`）、`ao_recall_dormant_pool`（`ao recall pool`）、`ao_recall_anomaly_review`（`ao recall anomaly`，I1 仅 `list`）、`ao_recall_issue_batch`（`ao recall batch`，I1 移除 `approve`，`issue`/`export` 强制 `run_id` + `gate_token`）、`ao_recall_review_batch`（`ao recall review`）。
   - `packages/ao-mcp/src/runtime/recall-delivery.ts`：导出 `<batch_id>-report.md` + `<batch_id>-manifest.json` 至独立 `AO_RECALL_DELIVERY_DIR`（与 `AO_RECALL_EXPORT_DIR` 物理隔离，强检 I7 PII / `mk_<64hex>` / `member_keys` 与 I8 审批与指纹一致；Markdown 按需补显示 `count=0` 来源列，JSON 省略 `count=0` 列）。
   - 对 `ao-host` 与 M1–M7 零影响：默认 `includeRecall: false` 保持 7 + 8 工具；仅 stdio MCP bin 与 CLI 启用召回扩展。

---

## 2. 分栏验证结论

### 2.1 工程检查

| 检查项 | 环境 | 状态 | 实测摘要 |
|---|---|---|---|
| `pnpm typecheck` | Mac mini | **`PASS`** | 全仓 7 个 `tsconfig` 零错误 |
| `pnpm build` | Mac mini | **`PASS`** | `ao-core` / `ao-mcp` / `ao-cli` / `ao-host` / `ao-workbench` 构建通过，`.d.ts` 零 `Buffer`/`NodeJS`/`node:` 泄漏 |
| `pnpm test` | Mac mini | **`PASS`** | 87 文件、2160 通过 \| 2 跳过（仅因 Mac mini 无真实 `DKA_ROOT`/`DOA_ROOT` 条件跳过，下文 MacBook 实测已全补跑） |
| `pnpm check:sdk-boundary` | Mac mini | **`PASS`** | 19 个 `ao-host` 文件 0 违规 |
| `pnpm smoke` | Mac mini | **`PASS`** | 全部 5 包构建产物实测通过（`upstream-readonly-mcp` 9 工具含 `dka_get_recall_rules`、`ao-runtime-mcp` 13 工具、`ao` CLI、`ao-host` 6 Skills/15 工具、`ao-workbench` 5 checks） |
| `verify_repository_boundary.py` & `compileall` | Mac mini | **`PASS`** | 25,943 文件 0 违规，`compileall` 通过 |
| 禁止改动路径 `git diff --name-only` | Mac mini | **`PASS`** | `m1`–`m7`、`fail-closed.ts`、`ledgers.ts`、`packages/ao-host`、`apps/ao-workbench` 零修改 |
| DDA `1.1.0` 消费方契约检查 | MacBook（真实 DDA） | **`PASS`** | `--contract .../domain-data-contract-v1.json`：`20` 资产、`11` 项负例拒绝全部通过 |
| `upstream-readonly-mcp` 真实 DDA+DKA stdio 实测 | MacBook（真实 DDA/DKA） | **`PASS`** | `9` 工具，`dda_list_assets` 返回 `1.1.0 / 20` 资产（R0 崩溃已修复），`dda_get_member_snapshot_meta` 与 `dka_get_recall_rules` 均为 `source: "real"` |
| `dka-recall-loader.test.ts`（`DKA_ROOT` 实仓） | MacBook（真实 DKA） | **`PASS`** | `4/4 passed`（`0 skipped`），四锚点 `12-01-04+v0.2` / `12-01-05+v0.1` / `12-01-06+v0.1` / `14-03+v0.2` 验证通过 |
| `doa-recall-shacl.test.ts`（`DOA_ROOT` 96 例回归） | MacBook（真实 DOA） | **`PASS`** | `7/7 passed`（`0 skipped`），`expectations.json` 全量 **96/96** 正反例（含 `conforms` 与错误码集合）100% 匹配 |

### 2.2 独立复核

| 轮次 | 状态 | 摘要 |
|---|---|---|
| 第一轮 | `FAIL` | 发现 2 项 P1（`smoke.mjs` 工具数未更新、64-hex 指纹触发手机号误杀）与 4 项 P2 |
| 第二轮 | **`PASS`** | 2 项 P1 与 3 项可修 P2 全部闭环验证；P2-4（CLI 布尔无 `--flag=false`）按既有 CLI 约定记录，不阻断 |

### 2.3 Git 交付

- 状态：**`PASS`（经用户授权提交并开 PR 合入 `main`）**
- 关联：`Refs #36`（合入后同步拉齐 GitHub / Mac mini / MacBook 三端并关闭 #36、解锁 #37）。

### 2.4 产品验收

- 状态：**`NOT_RUN`**（R2 为合成协议与三仓静态/回归层交付；端到端人工审批、WorkBuddy 毒丸、Aurora 联调及真实数据验收将分别在 #37 R3、#38 R4/R4b、#39 R5 执行）。
