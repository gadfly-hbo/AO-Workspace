# Issue #46（recall-pilot-r6-1）工程规格：DOA SHACL 运行时自动门禁与 Skill 白名单修复

> 归属模块：AO 老客召回专题 R6.1（关联 Issue `#46`）
> 目标：让 DOA SHACL 4 个召回专用 Shape 在 `ao-runtime` 每次关键出参、签发与交付包落盘前**由内核代码自动强制执行实时校验**，并修复 `skills/ao-member-recall/SKILL.md` 对 `doa_validate_shacl` 召回 Shape 的白名单描述。

---

## 1. 背景与当前差距

- R2（`#36`）已在 [doa-recall-shacl.ts](../../../packages/ao-mcp/src/upstream/doa-recall-shacl.ts) 实现基于 `DOA_ROOT` 的 4 个召回 Shape 解析与校验（`MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`），并在 `upstream-readonly-mcp` 的 `doa_validate_shacl` 暴露；
- 但在 WorkBuddy 实机运行中暴露两项断点：
  1. `ao-runtime` 的 5 个 `ao_recall_*` 工具仅在 `traceability` 回填静态默认版本号，未自动调用 DOA SHACL 校验；
  2. `skills/ao-member-recall/SKILL.md` 未列入 `doa_validate_shacl`，导致宿主 Agent 将全部 DOA 工具视作 M1–M7 禁区。

---

## 2. 技术方案与契约

1. **新增运行时 DOA 门禁适配器（`packages/ao-mcp/src/runtime/recall-doa-gate.ts`）**：
   - 从 `env[DOA_ROOT]` 读取真实 `ontology/validation/member-recall-shapes.json` 并解析版本（`source: 'real'`）；未注入 `DOA_ROOT` 时明确标注 `source: 'synthetic'`（使用 `doa-recall-shacl.ts` 内置同构冻结文档）；若 `DOA_ROOT` 为空白、文件缺失或 JSON-LD 非法，直接抛 `RecallKernelError('DOA_SHACL_VALIDATION_FAILED', ...)` **Fail-Closed 阻断**，绝不静默降级。
   - 对 5 个运行态召回工具与交付包产出自动执行对应 Shape 校验：
     - `ao_recall_origin_matrix`：`PublicPayloadNoPII` + `AmountMetricBlocked`；当具备内存全集 `assignments` 时同步执行脱敏匿名化的 `MemberOriginMatrix` 校验；
     - `ao_recall_dormant_pool`：`DormantRecallPool` + `AmountMetricBlocked` + `PublicPayloadNoPII`；
     - `ao_recall_anomaly_review` / `ao_recall_issue_batch` / `ao_recall_review_batch`：`PublicPayloadNoPII` + `AmountMetricBlocked`；
     - `exportRecallDeliveryPack`（交付包 `<batch_id>-manifest.json`）：写盘前执行 `PublicPayloadNoPII` 校验并写入 `doa_validation` 留痕。
   - 所有通过校验的工具返回载荷 `data` 携带统一受控留痕结构 `doa_validation`：
     ```json
     {
       "doa_shacl_validated": true,
       "doa_shacl_source": "real | synthetic",
       "doa_contract_version": "0.2.0-draft",
       "doa_shapes_checked": ["..."]
     }
     ```
   - `traceability.doa_contract_version` 随解析的 DOA 文档版本动态填充，并在脱敏摘要校验中避开摘要十六进制对手机号正误判、绝不回显任何 `member_key` 或真实数据。

2. **Skill 白名单与边界修复（`skills/ao-member-recall/SKILL.md`）**：
   - 在 `## 工具链` 显式纳入 `doa_validate_shacl`（仅限 4 个召回专用 Shape：`MemberOriginMatrix`、`DormantRecallPool`、`AmountMetricBlocked`、`PublicPayloadNoPII`）；
   - 明确说明 5 个 `ao_recall_*` 工具已内置自动 DOA 门禁并回传 `doa_validation`；按需显式复核时可调用 `doa_validate_shacl`；
   - 保持 M1–M7 工具及 M1–M7 旧 Shape（`AudiencePLS`、`ProductFABE`、`ChannelFabeOrder`）严格禁用，并新增 `DOA_SHACL_VALIDATION_FAILED` 恢复动作说明。

---

## 3. 允许修改与禁触范围

- **允许改动**：`openspec/changes/recall-pilot-r6-1/`、`packages/ao-mcp/src/runtime/recall-doa-gate.{ts,test.ts}`、`packages/ao-mcp/src/runtime/recall-tools.ts`、`packages/ao-mcp/src/runtime/recall-delivery.ts`、`packages/ao-mcp/src/index.ts`、`skills/ao-member-recall/{SKILL.md,recall-skill.test.ts}`。
- **严禁触碰（`RH-GOV-01`）**：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`packages/ao-cli`、`packages/ao-mcp/src/schemas/`、`skills/.ignore`；**严禁真实数据、`member_key` 或 `node:` / `NodeJS` / `Buffer` 泄露进 `.d.ts` 公开声明面**。
