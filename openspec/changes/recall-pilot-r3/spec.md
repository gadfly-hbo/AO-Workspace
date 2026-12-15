# Recall Pilot · R3：独立极薄 RC 工单终审页与本机账户人工签核通道

- Issue：[#37](https://github.com/gadfly-hbo/AO-Workspace/issues/37)
- 上游冻结规格：`openspec/changes/recall-headless-pilot/spec.md`（§4、§5、§7、§8）
- 状态：实施中（`feat/issue-37-recall-r3-decision-page`）

## 1. 目标与范围

1. **独立极薄小包 `packages/ao-recall-decision`（`@ao/recall-decision`）**：
   - 仅依赖 `@ao/core` 与 Node 内置模块（零新增第三方依赖），完全解耦 `apps/ao-workbench` 构建链。
   - 严格只绑定 `127.0.0.1`（任何非回环 host 配置立即 Fail-Closed 拒绝），支持 `AO_RECALL_DECISION_PORT`（默认 `18799`）与 `AO_RECALL_TICKET_TTL_SECONDS`（默认 `1800`）。
   - 单次有效 + 带 TTL + 绑定批次的票据路由 `/decisions/<ticket>`：
     - `GET /health`
     - `GET /decisions/<ticket>`：自包含、零外部请求的克制 UI HTML（仅 `127.0.0.1` 同源 `fetch`）。
     - `GET /api/decisions/<ticket>`：脱敏聚合视图 JSON。
     - `POST /api/decisions/<ticket>/decide`：同源 `Origin` 校验，严格拒绝任何传入 `approver_id` / `approver` / `actor` / `user` 的覆写尝试，由服务端读取本机登录账户（`os.userInfo().username`）写入 `@ao/core` 的 `recordHumanBatchDecision`。
2. **克制 UI 与 4 区块 + 2 动作（`docs/engineering-workflow.md` §5.2 & Issue #37）**：
   - 4 个只读区块：批次摘要、对照组说明、各门店 `RC-` 工单并排扫视矩阵（兼顾 WorkBuddy 右侧窄分栏与移动端窄屏）、降级与缺口标记；专业口径、指纹与技术错误码收纳于默认折叠的 `<details>`。
   - 2 个动作（「批准发单」「驳回（须填原因）」）；无导航、无聊天；全部 `<button>` 文案 ≤ 6 字；零渐变、零投影、零循环动画、零 emoji；仅 Neutral 基底 + `#6D28D9` 主品牌色 + `#15803D` / `#B91C1C` 状态色；4 种字号（`12 / 14 / 16 / 18px`）、3 种字重（`400 / 500 / 700`）。
   - 驳回后置 `rejected` 并明确提示「请停顿，勿自动重试」；批准/驳回后单次票据即消费为只读留痕态。
3. **串联 R2 MCP 完整签核链接**：
   - `ao_recall_issue_batch`（`action: "issue"`）在返回 `decision_url_path` 的同时附带受控回环 `decision_url`（默认 `http://127.0.0.1:18799/decisions/<ticket>`，可由 `AO_RECALL_DECISION_BASE_URL` 注入，非回环地址拒绝），打通 `preview → issue → 终审页签核 → export` 端到端链路。

## 2. 验收条目与禁止边界

- **`RH-HL-02`**：`preview → issue → 终审页签核 → export` 端到端通过；签核前 `export` 必拒；批准后篡改摘要再 `export` 必拒；驳回后 `export` 必拒。
- **`RH-UI-01`**：Playwright 三视口（`1440×900` / `845×900` / `390×844`）无横向溢出、`console.error = 0`、`pageerror = 0`、零外部请求、仅回环地址，满足全部克制 UI 门禁并留真实截图供用户验收。
- **`RH-UI-02`**：审批人身份严格取自本机登录账户，传入 `approver_id` 等覆写参数一律拒绝（负例实测）。
- **`I3 / I5`**：审批只由终审页写入并绑定摘要指纹；页面与 API 严禁泄露任何 `member_key` 或手机号。
- **`RH-GOV-01`**：严禁修改 `packages/ao-core/src/m1`–`m7`、`fail-closed.ts`、`runtime/ledgers.ts`、`packages/ao-host`、`apps/ao-workbench`；严禁在 `packages/ao-mcp` / `packages/ao-cli` 暴露审批通道。
