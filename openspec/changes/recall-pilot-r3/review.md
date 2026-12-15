# Issue #37（recall-pilot-r3）独立 SDD·TDD 复核记录

## 复核档位与对象

- **目标 Issue**：`#37`（`[Recall Pilot · R3] 实现独立极薄 RC 工单终审页与本机账户人工签核通道`）
- **变更分支**：`feat/issue-37-recall-r3-decision-page`
- **复核规格**：[spec.md](./spec.md)
- **复核人角色**：`SDD·TDD 独立复核者`（只读 `research` 子 Agent，两轮）

---

## 一轮复核（结论：`CONDITIONAL`）

- **P0（阻断合入）**：无
- **P1（必须修正）**：
  1. **P1-1**：`@ao/recall-decision/src` 单包分支/函数覆盖率尚未达 90%（78.35% / 89.74%），批准后终端页渲染、空门店卡/低样本/`upstream_ref=null`、`batch.status` 兜底、`os.userInfo()` 默认账户、`PAYLOAD_TOO_LARGE`、`GET /api/decisions/:ticket` 404 及 `AO_RECALL_DECISION_BASE_URL` 非法 URL/协议/路径分支缺测。
  2. **P1-2**：`packages/ao-recall-decision/src/server.ts` 路由 `decodeURIComponent` 未捕获 `URIError`，畸形 URL 编码返回 500。
  3. **P1-3**：`server.ts` 全局 `.catch` 调用 `sendApiError` 经 `assertDecisionOutputSafe` 时，`SYNTHETIC_MEMBER_RE` 范围较窄且 `redactPiiText` 未同步脱敏合成键与敏感字段名，存在二次抛错挂起风险。
- **P2（建议改进）**：
  1. **P2-1**：`<script>` 内嵌 `clientConfigJson` 补充转义 `>`、`&`、`\u2028`、`\u2029`。
  2. **P2-2**：超出 16KB 时 `req.pause()` 并附带 `Connection: close` + `res.once('finish', () => req.destroy())`，并增加 `Host: 127.0.0.1:<port>` 校验防范 DNS Rebinding。
  3. **P2-3**：`verify-ui-gate.mjs` 扩充 `#reject-box` 展开态、重访批准/驳回终态及 `/decisions/TKT-NOT-FOUND` 404 巡检。

---

## 一轮整改摘要

- `packages/ao-recall-decision/src/view-model.ts`：扩展 `SYNTHETIC_MEMBER_RE`（`(?<![A-Za-z0-9-])SYN-R(?:M|[0-9]+)-[A-Z0-9-]+`）并在 `redactPiiText` 同步脱敏合成键与敏感字段名，同时确保不误伤 `SNAP-SYN-RECALL-*` / `SHOP-SYN-*`。
- `packages/ao-recall-decision/src/render-html.ts`：对齐 `.store-kpi > div` 标签与数值纵向排版；对 `clientConfigJson` 补齐 `<`、`>`、`&`、`\u2028`、`\u2029` 转义。
- `packages/ao-recall-decision/src/server.ts`：新增 `safeDecodeTicket`（HTML 404 / API 400）、校验 `Host`（403 `FORBIDDEN_HOST`）、加固 16KB 超限断连，以及全局 `.catch` 二次异常静态安全 JSON 兜底。
- `packages/ao-recall-decision/src/server.test.ts`、`packages/ao-mcp/src/runtime/recall-tools.test.ts`、`packages/ao-recall-decision/scripts/verify-ui-gate.mjs`：补齐全部单测、URL 拒止用例与 UI 门禁巡检。

---

## 二轮复核（结论：`PASS`）

- **P0**：无（0 项）
- **P1**：无（P1-1 / P1-2 / P1-3 全部核验关闭）
- **P2**：无（P2-1 / P2-2 / P2-3 全部核验关闭）
- **二轮实测摘要**：
  - `@ao/recall-decision` 单包覆盖率：**Stmts 93.46% / Branch 91.02% / Funcs 90.24% / Lines 94.57%**（`render-html.ts` 100/100/100/100），5/5 用例全部通过；
  - `packages/ao-mcp/src/runtime/recall-tools.test.ts` 6/6 用例全部通过；
  - `tsc --noEmit` 与 `git status` 禁触区核对全数通过；
  - 仅余 `server.ts:378-388, 395-396` 防御性兜底路径未命中单测（非阻塞，单包四项覆盖率均已 ≥ 90%）。
