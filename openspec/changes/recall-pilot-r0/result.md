# Issue #34（R0 · WorkBuddy `5.13.1` 本地 `stdio` MCP 与 `127.0.0.1` 深链实测）— 探针结果

- 日期：2026-12-15
- 关联 Issue：#34（分支 `docs/issue-34-r0-workbuddy-probe`，基线 `main` `6d13181`）
- 依据规格：[openspec/changes/recall-headless-pilot/spec.md](../recall-headless-pilot/spec.md)（§6、§7、§10 Q7）
- 宿主环境：MacBook（`huangbodeMacBook-Pro.local`，macOS `26.5.2`，用户 `huangbo`），**WorkBuddy `5.13.1`**（Electron `37.10.3` / Chrome `138.0.7204.251`）

## 四类结论（分开报告）

| 维度 | 结论 | 说明 |
|---|---|---|
| R0 探针实测 | **`PASS`** | WorkBuddy `5.13.1` 原生连接本地 `stdio` 双层 MCP、成功调用 `dda_list_assets`，并在内置右侧浏览器面板直接打开 `http://127.0.0.1:18799/decisions/r0-probe` |
| Git 交付 | **`PASS`（已授权）** | 已获用户 2026-12-15 授权提交推送分支 `docs/issue-34-r0-workbuddy-probe`、开 PR（`Refs #34`）合入 `main`、执行三端拉齐并统一关闭 #34 |
| 工程与代码 | **零源码改动** | 未改造 WorkBuddy；`packages/ao-core/src/m1`–`m7`、`packages/ao-host`、`apps/ao-workbench` 均未修改 |
| 产品验收 | **`NOT_RUN`** | 属于 R4 / R4b（#38）与 R5（#39） |

## 1. 实测项与证据

### 1.1 本地 `stdio` MCP 连接器接入与调用
- **配置路径**：`/Users/huangbo/.workbuddy/mcp.json`（保留既有 `brand-persona-mcp`、`audience-persona-mcp`，追加 `ao-upstream-readonly` 与 `ao-runtime`，均设为 `type: "stdio"`，命令 `/Users/huangbo/.local/bin/node` 启动 `packages/ao-mcp/dist/bin/{upstream-readonly-mcp,ao-runtime-mcp}.js`；用户已确认直接保留在配置中供后续 R4 联调复用）。
- **实测表现**：
  - WorkBuddy 连接器界面显示 `ao-upstream-readonly` 绿灯（**7/7 个工具已启用**）与 `ao-runtime` 绿灯（**8/8 个工具已启用**）；
  - 在 WorkBuddy 对话中发起指令调用 `dda_list_assets`，33s 内成功完成调用并返回 `domain-data-contract v1.0.1` 资产清单表格。
- **结论**：无需为 WorkBuddy 新增 Streamable HTTP 传输；R4 可直接沿用 AO 既有 `StdioServerTransport` 双层 MCP。

### 1.2 `127.0.0.1` 终审页深链打开实测
- **探针端点**：本机回环临时 HTTP 服务 `http://127.0.0.1:18799/decisions/r0-probe`（测完已停机并清理）。
- **实测表现**：
  - 点击对话中输出的 `http://127.0.0.1:18799/decisions/r0-probe` 后，**WorkBuddy `5.13.1` 直接在内置右侧浏览器预览面板（内嵌 Chromium `138.0.7204.251` / Electron `37.10.3`）中打开页面**，正常展示「AO R0 深链拉起成功」，无需额外外部浏览器跳转（右上角亦提供外部打开/放大入口）。
- **服务端日志证据**（`/tmp/ao-r0-probe.log`）：
  ```json
  {"ts":"2026-12-15T14:09:13.039Z","method":"GET","url":"/decisions/r0-probe","ua":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) WorkBuddy/5.13.1 Chrome/138.0.7204.251 Electron/37.10.3 Safari/537.36"}
  ```

## 2. 探针发现的阻塞与工程注意事项（已同步 #36 / #37）

1. **【R2 / #36 必改】真实 DDA `1.1.0` 契约缺少逐资产 `status` 字段导致 `upstream-readonly-mcp` 启动报错**：
   - 使用 `/Users/huangbo/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json`（`1.1.0`）注入 `DDA_CONTRACT_PATH` 启动 `upstream-readonly-mcp.js` 时报错退出：
     `UpstreamReadonlyError: 资产 product_style 的 status 非法：undefined；允许值 available / incremental_pending / source_gap`。
   - 原因：真实 DDA `1.1.0` 仅在根层声明 `status: "active"`，单个 `assets[]` 项无 `status` 字段，而现有 `packages/ao-mcp/src/upstream/contract.ts` 按合成夹具强校验逐资产 `status`。已在 #36 记录并纳入 R2 兼容修复（本次 R0 探针阶段 `ao-upstream-readonly` 使用默认合成回退完成连通性实测）。
2. **【R3 / #37 必看】WorkBuddy 内置右侧窄面板渲染形态**：
   - WorkBuddy 点击 `127.0.0.1` 链接时默认在对话右侧分栏内置浏览器面板打开（视口偏窄，近似 `845px` / `390px` 窄屏），同时用户也可切换外部浏览器。R3 终审页需重点保障窄屏分栏下的扫视可读性与 `127.0.0.1` `Host` / `Origin` 同源策略兼容。
3. **【MacBook 构建环境注意】`pnpm` 路径**：
   - MacBook `pnpm 12.6.0` 位于 `/Users/huangbo/.local/node/bin/pnpm`（`node v24.21.0` 位于 `/Users/huangbo/.local/bin/node`），非登录 shell 默认 `PATH` 中不含 `pnpm` 目录，后续在 MacBook 执行脚本/构建时需显式加入 `/Users/huangbo/.local/node/bin` 到 `PATH`。
