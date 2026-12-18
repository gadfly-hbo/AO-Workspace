# R6.2（Issue #47）独立复核记录

- **关联规格**：`openspec/changes/recall-pilot-r6-2/spec.md`
- **关联 Issue**：`#47`（`[Recall · R6.2] DKA 召回规则卡经 MCP 原文检索与口径定义只读暴露`）
- **分支**：`feat/issue-47-recall-r6-2-dka-mcp-excerpt`

---

## 一轮独立复核（`PASS`）

- **复核者**：`SDD·TDD 独立复核者`（只读子代理）
- **总评**：`VERDICT: PASS`（0 P0，0 P1，2 非阻塞 P2 建议）

### 核验结论摘要

1. **范围与禁区**：仅变更 R6.2 规格内文件；`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore` 零改动。
2. **Schema 与向后兼容**：`DKA_GET_RECALL_RULES_INPUT_SCHEMA` 保持 `additionalProperties: false` 且新增字段均为可选；`DKA_GET_RECALL_RULES_OUTPUT_SCHEMA` 保持 `required` 四项不变；不启用摘录检索时不附带 `card_excerpts` 与 `excerpt_meta`。
3. **Loader 与 MCP 边界**：LF/CRLF 与围栏代码块保护、主题过滤、归一化关键词检索与排序、`max_chars` 截断、真实 `DKA_ROOT` 异常 Fail-Closed（绝不静默回退 `synthetic`）、脱敏零 PII / 零宿主绝对路径，以及 34 个 `.d.ts` 文件零 `node:` / `NodeJS` / `Buffer` 全部核验通过。
4. **CLI 与 Skill 对齐**：`dka recall-rules` 旗标 1-to-1 对齐 Schema 并通过 `CLI ≡ MCP` 字节级等价测试；`skills/ao-member-recall/SKILL.md` 已引导优先经由 `dka_get_recall_rules` 检索原文定义并禁止绕开 MCP 直读宿主磁盘文件，保持 I6 宿主无关与零 M1–M7 混入。
5. **非阻塞 P2 后续优化记录**（不构成阻断）：
   - P2-1：各端上游/运行态工具中存在同类 `mk_<64hex>` 与手机号正则脱敏逻辑，后续可抽至共享工具函数收敛；
   - P2-2：后续可在 `dka-recall-loader.test.ts` 补充围栏代码块内含 `## ` / `### ` 不被误切分的显式单测。
