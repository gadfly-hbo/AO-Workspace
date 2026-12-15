# Recall Pilot · R2：召回 7 个 MCP 工具、CLI 等价、消费方契约 1.1.0 与 DOA 四 Shape 真实校验

- Issue：[#36](https://github.com/gadfly-hbo/AO-Workspace/issues/36)
- 上游冻结规格：`openspec/changes/recall-headless-pilot/spec.md`（§2–§4、§7、§8、§12.3、§13）
- 关联上游锚点：
  - DDA：`domain-data-contract 1.1.0` / `schema 007` / `recall-restore-request/1`（commit `1208542`）
  - DKA：`member-recall-2026.12.14`（commit `372164c`，四锚点 `12-01-04+v0.2` / `12-01-05+v0.1` / `12-01-06+v0.1` / `14-03+v0.2`）
  - DOA：`domain-ontology-contract 0.2.0-draft`（commit `78a00cf13700c49cf67d565f7a61d409cc167442`，4 Shape + 96 合成正反例）
- 状态：实施中（`feat/issue-36-recall-r2-mcp-cli-doa`）

## 1. 目标与范围

1. **消费方契约升级至 `1.1.0` 与 DDA `1.1.0` 兼容修复**：
   - 升级 `contracts/dda-consumption-v1.json` 至 `1.1.0`（纳入 `fact_member_monthly_active`、`dim_member_profile`、`required_declared_gaps`、`forbidden_public_tables`），更新 `src/ao_workspace/data_contract.py` 与 `tests/consumer/verify_dda_contract.py`。
   - 修复 R0 发现的 `packages/ao-mcp/src/upstream/contract.ts` 兼容缺陷：真实 DDA `1.1.0` 仅在根层提供 `status: "active"` 而逐资产项省略 `status`；省略时默认按 `"available"` 处理，显式非法值仍 Fail-Closed 拒绝；透传 `declared_gaps`。
2. **DOA 四新 Shape 真实 SHACL JSON-LD / `@list` / SHACL-SPARQL 本地校验**：
   - 在 `packages/ao-mcp/src/upstream/doa-recall-shacl.ts` 实现纯 TypeScript（零新增三方依赖）本地 SHACL 校验器，接入 `doa_validate_shacl` 支持 `MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`；
   - 支持 `DOA_ROOT` 加载真实 `ontology/validation/member-recall-shapes.json` 并在 MacBook 上跑通 DOA 96 个合成正反例回归；载荷根层透传 `dda_contract_version` 与 `declared_gaps`。
3. **新增 7 个召回 MCP 工具（严格无审批动作）与等价 CLI**：
   - `upstream-readonly-mcp`（+2）：`dda_get_member_snapshot_meta`（`ao dda member-meta`）、`dka_get_recall_rules`（`ao dka recall-rules`，支持 `DKA_ROOT` 真实取卡与合成回退）；
   - `ao-runtime-mcp`（+5）：`ao_recall_origin_matrix`（`ao recall origin`）、`ao_recall_dormant_pool`（`ao recall pool`）、`ao_recall_anomaly_review`（`ao recall anomaly`，仅保留 `list`）、`ao_recall_issue_batch`（`ao recall batch`，仅保留 `preview` / `issue` / `export`，无 `approve`；`issue`/`export` 强制 `run_id` + `gate_token`）、`ao_recall_review_batch`（`ao recall review`）。
   - 对 `ao-host` 与既有 15 个 M1–M7 工具保持零影响：通过显式 opt-in `includeRecall` 控制，`ao-host` 仍保持仅见原 15 工具，独立 stdio server / `ao` CLI 启用全量召回工具。
4. **Aurora 交付包导出**：
   - 实现 `<batch_id>-report.md` + `<batch_id>-manifest.json` 导出至 `AO_RECALL_DELIVERY_DIR`（与 `AO_RECALL_EXPORT_DIR` 物理隔离）；
   - 遵循用户拍板：JSON 载荷依 DOA 省略 `count=0` 来源列，Markdown 报告按需补显示 `count=0` 来源列；严格落实 **I7**（零 `member_key` / 手机号 / 导出正文）与 **I8**（须终审通过且指纹可复算）。

## 2. 核心不变量与验收对照

- **I1**：枚举全部召回工具 `inputSchema`，零 `approve` / `confirm` / `keep` / `revoke` / `set_threshold`。
- **I2**：`issue` 与 `export` 强制校验 `run_id` + `gate_token`，伪造/篡改/过期一律拒绝。
- **I4**：对照组永不出现在导出请求与交付包，`holdout_ratio < 0.2` 拒绝。
- **I5**：全部 7 个召回工具返回与失败载荷零 `member_key`、零手机号。
- **I6**：MCP schema 宿主无关（零 `workbuddy` / `aurora` 专属字段）；静态边界确认无绕过 MCP 直写运行库或耦合 `ao-host` 通道。
- **I7 / I8 / RH-AUR-01 / RH-AUR-04**：交付包与 manifest 满足 PII 零泄露、目录物理隔离、指纹复算与台账一致性，`upstream_ref` 可选透传、零 Aurora 代码依赖。
- **RH-GOV-01**：禁止修改 `packages/ao-core/src/m1`–`m7`、`packages/ao-core/src/fail-closed.ts`、`packages/ao-core/src/runtime/ledgers.ts`、`packages/ao-host`、`apps/ao-workbench`；禁止新增第三方 npm 依赖；固定验证与边界检查全部 PASS。
