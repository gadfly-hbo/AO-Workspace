# AO Skills 与 `skills/mcp-template.json` 安装说明

本目录是 AO **纯 Headless（通用 Agent Skill + MCP）** 的编排资产：遵循开放 Agent Skills 规范，配套通用双层 MCP 注册模板 `skills/mcp-template.json`（面向 WorkBuddy、千问办公、Codex、Gemini 等通用 Agent 宿主）。Skill 只负责编排、解释与引导；所有硬算分与门禁判定都在 `@ao/core` 内核里执行，Skill 不重算、不降级。

## 目录

| 路径 | 覆盖模块 | 用途 |
|---|---|---|
| `skills/ao-copilot/SKILL.md` | M1–M7 | 总控路由：拆解复合指令、串联下游 5 个 Skill、汇总透传 4 类人工必停 |
| `skills/ao-audience-pls/SKILL.md` | M1 | 人群三平台安检与 PLS 解读 |
| `skills/ao-product-fabe/SKILL.md` | M2 | 商品 FABE 建档与 E0 受控起草 / 审批 |
| `skills/ao-merchandise-plan/SKILL.md` | M3 / M4 / M7 | 单款 MAP、波段排品、分货与跨店调拨 |
| `skills/ao-content-workorder/SKILL.md` | M5 | 5 渠道 FABE 脚本与 CG-xxxx 工单签发 |
| `skills/ao-reputation-governance/SKILL.md` | M6 / M7 | 口碑复盘、V2 升级、治理提案包与偏差报告 |
| `skills/mcp-template.json` | — | 通用双层 MCP 注册模板（上游只读 + 运行态） |

## 1. 安装 Skill

Skill 是「含 `SKILL.md` 的目录」，Pi 会递归发现。三种安装位置任选其一：

- 项目级（推荐，随工作区走）：把 6 个 `skills/ao-*` 目录软链或复制到工作区 `.pi/skills/`（也兼容 `.agents/skills/`）。
- 用户级：复制到 Pi 用户目录下的 `skills/`（默认 `~/.pi/agent/skills/`），对全部会话生效。
- 只在本仓库内试跑：Pi 支持在仓库根发现 `.pi/skills/`，不必改动全局目录。

注意两点：

1. **`name` 必须与目录名一致**。Pi 自身不强制，但其他 Agent Skills 实现会强制，因此 6 个包的 directory name 与 frontmatter `name` 保持一致。
2. **frontmatter 只写白名单字段**：`name`、`description` 必填，可选 `license`、`compatibility`、`metadata`、`allowed-tools`、`disable-model-invocation`。启动时 Pi 只注入各 Skill 的 `name` + `description` + 路径，命中意图后才加载正文（Progressive Disclosure）。

## 2. 注册双层 MCP（`skills/mcp-template.json`）

仓库内的 `skills/mcp-template.json` 是面向通用 Agent 宿主的双层 MCP 注册模板，具体宿主配置文件位置按宿主约定导入（例如 WorkBuddy 使用 `~/.workbuddy/mcp.json`）。生效前提与步骤：

1. 先构建产物：`pnpm build`。模板指向 `packages/ao-mcp/dist/bin/upstream-readonly-mcp.js` 与 `packages/ao-mcp/dist/bin/ao-runtime-mcp.js`（源入口在 `packages/ao-mcp/src/bin/`）；未构建时子进程会启动失败。
2. 两个 server 均为本地 `stdio`，`command` 固定 `node`，`args` 指向上面的构建产物，`cwd` 为 `.`（相对会话目录解析）。因此**必须在仓库根启动 Pi 会话**：若会话目录在子目录，`cwd: "."` 与相对 `args` 会解析到错误位置，两个 server 将启动失败。
3. `exposure` 取 `direct`：15 个工具直接声明给模型，Skill 才能按裸工具名编排。官方默认值 `codemode` 不会把工具直接声明给模型。
4. `env` 只保留当前实现真正读取的两个变量，值用 Pi 支持的 `${VAR}` 插值从宿主环境注入（见下节）。
5. 工具在 Pi 侧的真实名称会带服务名前缀（形如服务名 + 双下划线 + 工具名，非字母数字字符替换为下划线）；Skill 正文一律写裸工具名，避免与 Pi 命名规则漂移。

## 3. 环境变量

| 变量 | 生效 server | 说明 |
|---|---|---|
| `DDA_CONTRACT_PATH` | `upstream-readonly-mcp` | 版本化 DDA 消费方契约 JSON 路径；上游 7 个工具据此发现公开资产。 |
| `AO_RUNTIME_DB_PATH` | `ao-runtime-mcp` | AO Runtime 库路径。必须注入到**仓库工作树之外**（`@ao/core` 会 Fail-Closed 拒绝树内路径），例如 `~/.ao-workbench/runtime.db`。 |

- **两个变量都必须显式导出**。任一未设置时，官方 Pi 在启动 server 之前就报告配置错误并把该 server 标为 `failed`（`Failed to resolve MCP server "<server>" env "<VAR>" from environment variable: <VAR>`），既不静默降级，也不会用空串启动（已在 `@earendil-works/pi-coding-agent@1.9.1` 实测）。
- `DDA_CONTRACT_PATH` 指向的契约必须通过 AO 消费方校验；设为空串 / 空白或指向不可读文件时，上游 server 自身 Fail-Closed（`DDA_CONTRACT_PATH_BLANK` / `DDA_CONTRACT_FILE_UNREADABLE`）。上游 server 在该变量**未设置**时会回退内置合成契约，但经由本模板的 `${VAR}` 插值时 Pi 会先拒绝启动，因此实际使用必须显式导出。
- `AO_RUNTIME_DB_PATH` 缺失时运行态 server 仍可启动、只读工具可用，需要写库的工具在首次调用时 Fail-Closed（`AO_RUNTIME_DB_PATH_MISSING`），绝不回落默认路径。
- 不要往模板里加 `DDA_SNAPSHOT_PATH`、`DKA_ROOT`、`DOA_ROOT`、`AO_EXTERNAL_MODEL_ENDPOINT`：当前实现不读取这些变量，保留只会误导。
- 不要在仓库里保存真实业务数据或运行库文件；运行库放在仓库外并在演练结束后清理。

## 4. CLI 等价入口

不起 MCP 也能拿到同一套确定性结果（同一 `@ao/core`、同一信封）：

```bash
pnpm build
node packages/ao-cli/dist/bin/ao.js m1 check-pls --entity-type shop --entity-id SHOP-SYN-KM-01 --json
```

`ao` 子命令与 15 个 MCP 工具一一对应，`--json` 输出与 MCP `tools/call` 的内容完全一致；去掉 `--json` 得到运营白话输出。

## 5. 校验与演练

- **静态校验（`skills/**/*.test.ts`，已纳入根 `pnpm test`）**：
  - `skills/pi-skills.test.ts`（101 用例）：frontmatter、Progressive Disclosure、6 个固定小节、工具名引用完整性、4 类人工必停归属、7 类 Fail-Closed 恢复动作与 `@ao/core` 逐字一致，以及 `skills/mcp-template.json` 结构。
  - `skills/drill/scenarios.test.ts`（14 用例）：6 个场景声明的 Demo 原话与主 Skill、步骤工具名 ⊆ 15 个真实工具、server 归属、模板只引用更早步骤、7 类 Fail-Closed 与 4 类人工必停覆盖、合成 id / 无本机路径 / 无 `mcp__` 字面量、运行器边界。该测试只读文件，不 spawn 子进程。
- **端到端演练（`skills/drill/`）**：

  ```bash
  pnpm build
  node skills/drill/run-drill.mjs
  ```

  运行器只读取 `skills/mcp-template.json`，按模板的 `command` / `args` / `cwd` / `env` 原样拉起两个本地 stdio Server（`${VAR}` 做环境变量插值）。每个场景使用**独立一对子进程 + 独立临时运行态库**（仓库工作树之外），并写出合成 DDA 契约；场景内步骤共享状态，场景间零污染。结束（含失败）一律 SIGTERM → 超时 SIGKILL 关闭子进程并删除临时目录。

  演练覆盖冻结 Demo 的 **6 个**「一句话闭环」场景（D1：6 ≥ Issue 的 5）：S1 人群画像、S2 E0 背书与抖音直播工单、S3 单款 MAP 与 Q4 软拦截、S4 25 坑位波段排品、S5 跨店调拨与双轨偏差、S6 口碑复盘与 V2 升级 / 治理提案包。逐步骤断言 `isError`、运行态信封（`ok` / `data` / `error` / `traceability`）、`structuredContent = data`、7 类 Fail-Closed 的 `error.code` 与 `@ao/core` 的 `RECOVERY_ACTIONS` 逐字一致，以及「proxy / unsupported 无融合总分」「UV 不足无匹配分 / 调拨建议」等不伪造语义。7 类 Fail-Closed 与 4 类人工必停均由至少一个场景在运行态真实触发并断言；4 类停顿先断言「缺人类输入被拦」，再由标注为人工停顿的步骤提供 `reviewer_id` / `q4_override_reason` / `decided_by` / `approved_by` 后放行。Q4 理由为固定合成占位，日志会标注「非真实业务判断」，运行器不代人类编造业务理由。

  当前实测结果与逐场景断言明细见 `openspec/changes/ao-pi-skills-mcp-template/result.md` 第 9 节。

  注意：运行器对未设置变量的处理与官方 Pi 不同——运行器把 `${VAR}` 插值为空串（它总会自行注入两个变量，故不影响演练），官方 Pi 则直接拒绝启动该 server。
- **官方 Pi 只读验证**（不安装、不改全局配置）：

  ```bash
  DDA_CONTRACT_PATH=<合成契约路径> AO_RUNTIME_DB_PATH=<仓库外临时库路径> \
    npx --yes @earendil-works/pi-coding-agent@1.9.1 mcp list
  ```

  `.pi/mcp.json` 只在授予 **project trust** 后才会被 Pi 读取；该命令只验证官方 Pi 能否解析本模板并连接两个 stdio Server，不覆盖「自然语言 → 工具路由」（后者需模型凭据与会话，记 `NOT_PROVED`）。

  实测（2026-12-11，`@earendil-works/pi-coding-agent@1.9.1`，仓库根执行，两个变量均指向仓库外临时路径）：`upstream-readonly-mcp: connected, 7 tools (direct, project)`、`ao-runtime-mcp: connected, 8 tools (direct, project)`，15 个工具名与 `@ao/mcp` 导出一致。该次 `pi mcp list` 整体退出码为 1，原因是本机用户级 `sqlite` server 自身启动失败（`AttributeError: 'Server' object has no attribute 'list_resources'`），与本模板无关。两个变量未导出时，两个 server 均被 Pi 标为 `failed` 并给出上面的配置错误。