# ao-host 边界审计：对照 Headless 讨论稿 v0.2 的「无特权后门 / 协议硬锁」

> **日期**：2026-12-14 · **作者**：AO-PMA · **性质**：只读审计，未改动任何代码或冻结规格
> **对照文档**：[Headless 讨论稿 v0.2](2026-12-13-ao-headless-form-and-general-agent-hosting-v0.2.md) 第 4.2 节（双轨宿主、严禁特权后门）与第 6 节（MCP 协议硬锁）
> **范围**：`packages/ao-host`，及其调用方 `apps/ao-workbench/server/host-bridge.mjs`；辅以 `ao-mcp` / `ao-core` 的审批入口与 `skills/`

结果口径：`PASS` / `FAIL` / `NOT_PROVED`。本审计为静态读码，未运行测试，也未做动态渗透。

## 1. 结论

| # | 审计问题 | 结果 |
|---|---|---|
| A1 | Host 的 Agent 路径是否只经 MCP 契约消费 AO 内核 | **PASS** |
| A2 | Agent 可见工具面是否被收紧到 15 个 AO MCP 工具 | **PASS** |
| A3 | Pi SDK 是否零改造、依赖锁版本 | **PASS** |
| A4 | Host 是否存在绕过门禁的直写运行库通道 | **FAIL（有旁路）**：Host 与 UI 经 `executeTool` 直调同一批 MCP 工具，并与 MCP 共享同一 `RuntimeStore` |
| A5 | 审批是否与 Agent 物理隔离（硬锁 2） | **FAIL** |
| A6 | 下游写操作是否强制校验上游 `run_id` / 门禁凭证（硬锁 1） | **FAIL**（未发现实现） |
| A7 | 审批人身份是否经认证 | **FAIL**：`reviewer_id` 为自由文本 |

**一句话**：Agent 与宿主层的接线是干净的（A1–A3），不存在"自家专属 Agent 的特权后门"。但 MCP 契约本身没有硬锁，所以"所有宿主走同一契约"目前保证不了安全，而是**所有宿主都能走到同一个可自批的审批工具**（A4–A7）。这就是 v0.2 把硬锁列为"已确认"事项的原因，但硬锁在代码里还没有。

## 2. 证据

### 2.1 通过项（A1–A3）

- Agent 路径：[host.ts](../../packages/ao-host/src/host.ts) 在进程内用 `createMcpServer` 起两个真实 MCP Server（`upstream-readonly-mcp`、`ao-runtime-mcp`），通过官方内存 transport pair 接入 Pi 的 MCP extension，没有"绕过 MCP 直接调 `@ao/core`"的 Agent 分支。
- 工具面收紧：`createAgentSession({ tools: [...AO_MCP_TOOL_NAMES] })`，开会话后还强制校验"活动工具必须精确等于 15 个 AO MCP 工具"（`host.ts` 约 L607–L614），Pi 自带的 bash/read/edit 等不会暴露给模型。
- SDK 零改造：`scripts/check-sdk-boundary.mjs` 校验 Pi 依赖精确锁 `1.9.1`、无 `patchedDependencies`、只有 `sdk.ts` 能 import `@earendil-works/*`；配有 `static-boundary.test.ts`。符合四原则第 3 条。

### 2.2 旁路与缺口（A4–A7）

1. **`executeTool` 是 Host 的另一扇门**（`host.ts` 约 L794–L840）：它有 15 工具白名单，但不区分调用者是 Agent 还是人，工具参数由调用方任意拼装。`host-bridge.mjs` 的 `e0.approve`、`classic.m2.approve` 等动作经它调用 `ao_draft_and_approve_e0`，参数为 `action: 'approve'` 加 `reviewer_id`（L386–L400）。
   - 白名单与"必须有人在场"是两回事：现在没有任何机制证明这次 approve 是人点的。
2. **共享运行库**：Host 打开一个 `sharedStore`，同时注入给 MCP runtime 工具与 Host 自身（`getStore: () => sharedStore`）。当前只有 MCP 工具在写它，所以不算后门，但这条路径**没有被代码约束**，后续新增 Host 逻辑可以直接写库。
3. **审批人身份不可信**：[e0-approval.ts](../../packages/ao-core/src/m2/e0-approval.ts) L72–L75 只校验 `reviewer_id` 为非空白字符串。UI 一侧同样是 `requireText(body.reviewerId, '合成审批人')`，是演练身份而非认证身份。
4. **Agent 可自批**：`ao_draft_and_approve_e0` 在 Agent 工具清单内，`approve` 动作对模型可见。Skill（`ao-copilot` / `ao-product-fabe`）用自然语言要求"只有人类显式提交批准才置 approved"，但这只是软约束，也就是文章里说的"善意估算、话术润滑"风险。
5. **没有 `run_id` / 门禁凭证串联**：下游写工具（审批、工单、调拨）的校验输入是业务字段，没有"上游确定性算分工具签发的凭证"。`ao_issue_content_workorder` 之类能否被喂入伪造的上游结论，需动态验证（见 §4）。
6. **其他治理类审批同形**：`approved_by` 在 M5/M7 治理审批（`host-bridge.mjs` L479–L497、L782–L843）同样是自由文本。

### 2.3 做得好的边界（供后续复用）

- 浏览器只经 `127.0.0.1` HTTP/SSE，校验 `Origin` 与 allowedHosts（`host-bridge.mjs` L1080、L1238–L1248）。这是**本机访问边界**，不是**身份边界**：本机任何进程都能调这些 HTTP 动作。
- 动作与卡片绑定校验（`requireMatch` 审批号、商品号一致）可以在做 Deep Link 终审页时直接复用。
- Host 对密钥做了 `redactDeep` 与错误脱敏，可作为外部宿主接入时的参考。

## 3. 对 v0.2 的含义

1. **"双轨宿主无特权后门"在 Agent 侧已成立，在契约侧未成立。** 要让这句话为真，必须先做契约硬锁。外部宿主和 Pi Host 现在面对的是同一个可自批工具，风险相同，不是更小。
2. **Host 的 `executeTool` 与 Agent 路径要拆成两个主体。** 人工签核通道不能与 Agent 工具共用同一入口，否则"审批物理隔离"无从落地。
3. **UI 降级为"参考客户端"不改变这个结论**：UI 目前就是审批的唯一"人"通道，而它没有身份认证。终审页做出来之前，演练审批只能标注为合成。

## 4. 建议动作（均需用户确认后另行起 Issue / OpenSpec，本次未执行）

| 优先级 | 动作 | 说明 |
|---|---|---|
| P0 | OpenSpec `ao-mcp-protocol-hardlock` | 1) 算分工具签发 `run_id` 与带 TTL 的门禁凭证，写工具强制校验；2) 将 approve/reject 从 Agent 可见工具中拆出，改为人工签核通道（Deep Link + 一次性确认码），落盘 `reviewer` 为认证身份 |
| P0 | 动态验证 A5/A6 | 写一组"Agent 自批"与"伪造上游结论调写工具"的失败用例，作为硬锁的验收测试，先红后绿 |
| P1 | 拆分 `executeTool` | Host 内区分 `agentChannel` 与 `humanChannel`，后者不暴露给模型 |
| P1 | 身份来源 | 先明确 `reviewer_id` 来自哪里（企业 SSO、本机账户或宿主注入），否则签核只能留"合成"标识 |
| P2 | Host 内禁止直写 `sharedStore` | 以静态边界测试固化（类似 `static-boundary.test.ts`） |

## 5. 未覆盖项（NOT_PROVED）

- 已运行 `check-sdk-boundary.mjs`（`ok: true`，无违规）与仓库边界检查（无 findings）；未运行 Host 测试套件。
- 未验证 `ao_issue_content_workorder`、`ao_audit_channel_transfer_and_eval` 等对伪造入参的实际行为。
- 未审计 `ao-cli` 直接调用 `@ao/core` 的路径是否也能绕过门禁（CLI 属于人工/脚本入口，需单独界定其权限）。
- 未检查合成数据 `createSyntheticRuntimeBundleSource()` 在真实数据接入后是否会被替换，以及替换后门禁行为。
