# Issue #13 · 传统模式 M1–M7 与双模实时同步

- Change ID：`ao-workbench-classic-m1-m7`
- Issue：https://github.com/gadfly-hbo/AO-Workspace/issues/13
- 基线：`5f55827ce7fff38564f2f7644c679f237367224f`
- 工作树：`.qoder/worktrees/issue-13-classic-m1-m7`
- 分支：`worktree-issue-13-classic-m1-m7`
- 冻结日期：2026-12-11
- 执行角色：工程 Agent / 执行方；只交付候选与回执，不执行 Git 写操作、不关闭 Issue。
- 用户确认原话：2026-12-11「领取issue13并开发」。

## 1. 目标与边界

在 `apps/ao-workbench/` 补齐传统模式 M1–M7 正式运营白话页面，并与智能助手模式共享同一份运行台账与 Host 事件流，实现双向实时同步。全部离线验收使用合成夹具与本地 Runtime Store，不接入真实 DDA 生产数据。

不修改冻结 Demo、`packages/**`、`skills/**`、上游三仓或三方 SDK；不破坏 Issue #12 已交付的克制 UI、对象绑定、幂等与本地 HTTP 准入。

### 1.1 冻结基线

- UI Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html`（v2.3）。
- 产品规格：`docs/prd/ao-workbench-v2-agent-spec.md` 第 5 章。
- 工程门禁：`docs/engineering-workflow.md` §5.2。
- 前置交付：`openspec/changes/ao-workbench-frontend/result.md`。

### 1.2 允许修改路径

- `apps/ao-workbench/**`（含前端页面、合成夹具、状态、Node 桥接经典动作 API、单测与 Playwright）。
- `openspec/changes/ao-workbench-classic-m1-m7/**`。
- 根配置仅在必要时最小增量（优先不改）。

## 2. 可观察结果

1. M1 客群画像：首屏白话客群速写、消费力/优惠敏感度/下单犹豫度 3 指标卡、3 栏人话标签、中文五维雷达图；全店客群/新品尝鲜客切换；跨平台安检明细退居可信度徽标与折叠区；异常实体顶部红字阻断。
2. M2 商品卖点与背书：商品选择、F/A 客观属性、E0 草案/审批状态、批准/驳回动作与智能助手同步。
3. M3 货品匹配评估：四象限图、M/A 分、Q4 特批理由 ≥10 字、放行审计同步。
4. M4 上新试推方案：坑位配比、风险灯、踢出补位、方案重算同步。
5. M5 执行待办与工单：渠道选择、折扣红线、E0 前置校验、CG 顺序签发零撞号、工单列表同步。
6. M6 上线效果复盘：好评词、聚类门槛、治理采纳/导出同步。
7. M7 匹配准确度校准：路径 A 预测、路径 B 调拨审计、双轨偏差、跨店调拨采纳/驳回同步置灰。
8. 双模同步：智能助手审批/签发/采纳后切传统立即生效；传统动作后切智能助手台账/卡片状态一致；重复提交不产生二次业务写入。
9. 专业口径、公式、7 类 Fail-Closed 技术码退居折叠明细；前台主屏运营白话。
10. 三视口零溢出、零 JS 报错、4 字号 3 字重、按钮 ≤6 字、M1 首屏零旧术语泄露；基础键盘可达与对比度检查。

## 3. 数据与状态

- 合成夹具从冻结 Demo 的 ENTITIES/SKUS/CHANNELS/AO_RULES 等移植为 TypeScript 常量，仅合成数据。
- 传统模式选择态（实体/商品/渠道/Tab）进入单一 store；运行台账、审批结果、工单、调拨决策来自共享 SSE/ledger。
- 经典写操作必须经 Host/MCP，不得前端直写；服务端校验对象身份与人工字段，幂等防重复。
- 不得引入真实业务数据、外部 CDN、真实 LLM。

## 4. 验收矩阵

| ID | 验收项 | 证据 |
| --- | --- | --- |
| C01 | M1 首屏白话画像、3 指标、3 栏标签、中文雷达、客群切换、异常阻断 | DOM 单测 + E2E |
| C02 | M2 E0 草案/审批/驳回与双模同步 | 单测 + E2E |
| C03 | M3 四象限、Q4 ≥10 字特批与审计同步 | 单测 + E2E |
| C04 | M4 配比/风险/补位重算同步 | 单测 + E2E |
| C05 | M5 折扣红线、E0 前置、CG 顺序零撞号 | 单测 + E2E |
| C06 | M6 聚类门槛、治理采纳/导出同步 | 单测 + E2E |
| C07 | M7 双轨偏差、调拨采纳/驳回同步置灰 | 单测 + E2E |
| C08 | 双模双向实时同步与防重复提交 | E2E + 服务端幂等回归 |
| C09 | 三视口零溢出/零 JS 报错/克制 UI/M1 零旧术语 | Playwright + 静态扫描 |
| C10 | 基础键盘可达与对比度 | Playwright/a11y 断言 |
| C11 | AO 三项固定检查与根门禁 | 命令日志 |
| C12 | 首轮独立全量复核 | review.md |

## 5. 检查计划

```bash
pnpm check
pnpm --dir apps/ao-workbench test
pnpm --dir apps/ao-workbench test:e2e
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <合成契约>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests
```

## 6. 未执行与限制

- 真实 DDA/DKA/DOA、真实外部 LLM、真实业务数据、产品验收：NOT_RUN。
- Git 提交、推送、PR、合并、三端同步、关单：NOT_RUN，属 PM-Agent。
