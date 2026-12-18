# R6.2（Issue #47）DKA 召回规则卡经 MCP 原文检索与口径定义只读暴露规格

- **关联 Issue**：`#47`（`[Recall · R6.2] DKA 召回规则卡经 MCP 原文检索与口径定义只读暴露`）
- **分支**：`feat/issue-47-recall-r6-2-dka-mcp-excerpt`

---

## 1. 目标与问题

在 `ao-upstream-readonly` MCP 中，`dka_get_recall_rules` 仅返回浓缩 JSON 摘要。当用户追问精确口径定义与边界差异（如「`0–3M 活跃` 定义及与 90 天无有效购买沉睡规则的区别」）时，大模型容易绕过 MCP 直接读取宿主磁盘中的 `DKA_ROOT` Markdown 卡片。

R6.2 在保持 100% 向后兼容的前提下，为 `dka_get_recall_rules` 增加只读章节检索与受控摘录返回能力，并在 CLI 与 `ao-member-recall` Skill 中完成对齐约束。

---

## 2. 契约设计（向后兼容 + Fail-Closed）

### 2.1 输入 Schema（`DKA_GET_RECALL_RULES_INPUT_SCHEMA`）

保留 `additionalProperties: false`，全部新增字段均为可选：
- `topic`（既有）：`'all' | 'origin_matrix' | 'dormant_pool' | 'anomaly_governance' | 'review_eval' | 'acceptance_cases'`，默认 `'all'`。
- `include_card_excerpt`（新增，可选）：`boolean`，默认 `false`。设为 `true` 时返回按 `topic` 与可选 `section_query` 检索到的只读章节摘录。
- `section_query`（新增，可选）：`string`（`minLength: 1`、`maxLength: 120`，不得为空白串）。传入非空关键词时隐式开启摘录检索并按相关性排序返回。
- `max_chars`（新增，可选）：`integer`（`minimum: 200`、`maximum: 16000`，默认 `4000`），控制所有返回 `card_excerpts[].content` 的总字符上限。

### 2.2 输出 Schema（`DKA_GET_RECALL_RULES_OUTPUT_SCHEMA`）

- 当 `include_card_excerpt !== true` 且未传 `section_query` 时：不附带 `card_excerpts` 与 `excerpt_meta`，保持既有返回结构与字节输出 100% 一致。
- 当启用摘录检索（`include_card_excerpt === true` 或提供 `section_query`）时，追加：
  - `card_excerpts`: 章节摘录数组，每项包含：
    - `entry_id`、`version`、`title`、`file`（仅允许 `relative_path`，严禁出现宿主绝对路径）
    - `section_heading`（`## ...` 或 `## ... / ### ...`）
    - `content`（已脱敏的章节正文）
    - `truncated`（布尔值，指示该章节是否因 `max_chars` 被截断）
  - `excerpt_meta`: `{ source, topic, query, matched_section_count, returned_section_count, total_chars, max_chars, truncated }`

### 2.3 Topic → 卡片范围与排序规则

- `all`：`12-01-04`、`12-01-05`、`12-01-06`、`14-03`
- `origin_matrix`：`12-01-04`
- `dormant_pool`：`12-01-05`
- `anomaly_governance`：`12-01-05`（无 `section_query` 时优先展示标题含「高频 / 异常 / 边界 / 护栏」的章节）
- `review_eval`：`12-01-06`
- `acceptance_cases`：`14-03`

章节解析按 `^## ` 与 `^### ` 切分；无 `section_query` 时默认跳过 `溯源` 小节，有 `section_query` 时做词条归一化匹配（大小写、连接符 `–`/`—`/`-` 统一）并按全短语、全词命中与得分排序；未命中任何章节时正常返回 `card_excerpts: []` 与 `matched_section_count: 0`（不抛错）。

### 2.4 Fail-Closed 与安全边界

- 真实 `DKA_ROOT` 缺失、空白、文件不可读、YAML frontmatter 损坏、四锚点 `编号`/`口径版本` 不匹配时一律抛出 `UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', ...)`，绝不静默降级为 `synthetic`。
- 仅当未注入 `DKA_ROOT` 环境变量时返回 `source: 'synthetic'` 的同构冻结规则与合成卡片摘录。
- 非法类型或越界入参（非布尔 `include_card_excerpt`、空白/超长 `section_query`、非整数或越界 `[200, 16000]` 的 `max_chars`）一律 Fail-Closed。
- `card_excerpts` 内容与错误信息严禁包含宿主绝对路径、`mk_<64hex>` 或手机号（统一脱敏）。

---

## 3. CLI 与 Skill 协同要求

- `packages/ao-cli/src/commands.ts` 的 `dka recall-rules` 旗标必须与 `DKA_GET_RECALL_RULES_INPUT_SCHEMA` 字段逐一对齐，并通过 `CLI ≡ MCP` 字节级等价测试。
- `skills/ao-member-recall/SKILL.md` 明确引导：解释口径定义与边界差异时，必须通过 `dka_get_recall_rules(include_card_excerpt: true, section_query: "...")` 只读检索，严禁绕开 MCP 直接读取宿主磁盘中的 `DKA_ROOT` / `DOA_ROOT` 文件。
- 不修改禁区：`packages/ao-core`、`packages/ao-host`、`apps/ao-workbench`、`packages/ao-recall-decision`、`skills/.ignore`。
