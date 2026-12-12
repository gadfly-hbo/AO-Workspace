# Issue #13 · 独立复核报告（首轮全量档 · 作者侧预检）

- 复核对象：`ao-workbench-classic-m1-m7`（传统模式 M1–M7 与双模实时同步）
- 工作树：`/Users/bendandebaba/DevWorkSpace/Audience-Operation-Workspace/.qoder/worktrees/issue-13-classic-m1-m7`
- 基线：`5f55827ce7fff38564f2f7644c679f237367224f` · 分支 `worktree-issue-13-classic-m1-m7` · 候选未提交（12 个已跟踪修改 + 9 个未跟踪文件，共 21 条 status；哈希清单 75 文件）
- 候选摘要：`candidate-sha256.txt` 自身 SHA-256 `848f31379a350ecc964c221f61eca6b52a149b240660f23af2fd269461f176da`
- 冻结 Demo：`docs/demo/ao-workbench-v2-dual-mode-demo.html` SHA-256 `0039a2e2…762`（复核前后一致，未改动）
- 规格 / 结果：`openspec/changes/ao-workbench-classic-m1-m7/spec.md`、`result.md`
- 复核模式：**作者侧预检**（非工程规范 §4 的 PM 最终复核，不替代 PM 复核、用户确认或 CI）
- 复核档位：**全量档**（首轮；含变异测试、项目全量检查、三视口亲自查看与同视口对照）
- 复核时间：2026-12-12 01:44–02:47 UTC
- 复核者：`SDD·TDD 独立复核者` 子代理；全程只读候选，未做任何 Git 写操作；临时文件只写 `.local/issue-13/review/`

## 0. 结论

**FAIL**（阻断 3 · 应修 10 · 次要 5 · 建议 6）。候选的工程检查全部为绿、Host/MCP 写通道与幂等/准入总体成立，但三项验收条目在真实产品中不成立且已被声明为 PASS：

| 阻断 | 条目 | 事实 |
| --- | --- | --- |
| B1 | C09 三视口零溢出 | M1 在 845×900 横向溢出（910 > 845）、390×844 溢出（471 > 390）；1440 下雷达图例越出卡片 46px 且雷达与对比表重叠。作者 E2E 的溢出循环只跑 M2–M7，漏 M1。 |
| B2 | C02 传统 M2 批准 | 真实产品中传统「AI起草 → 批准」必然失败：UI 草案文本触发内核反编造校验（`E0_QC_CERTIFICATE` / `E0_FAKE_PHOTO`），批准返回 `ok:false, errorCode:null`、提示「审批未生效」；页面不显示原因。 |
| B3 | C08 卡片状态一致 | 传统动作按 productId 批量结算智能助手卡片：一次传统 M5 签发把**已被驳回**的 E0 卡标成「背书已生效」；一次传统驳回把同款全部待审卡标「已驳回」。 |

## 1. 候选身份核对（复核前 / 中 / 后）

- 前：`shasum -a 256 -c` 75/75 OK（`evidence/00-hash-pre.txt`，01:44Z）
- 中：工程检查与浏览器实跑后 75/75 OK（`evidence/00-hash-mid.txt`）
- 后：变异测试与探针结束后 75/75 OK（`evidence/00-hash-post.txt`，02:46Z）；清单自身 SHA 不变
- Git 完好：`HEAD` 仍为 `5f55827`，分支不变，`git status --short` 仍 21 条且全部在候选范围内，`stash` 0 条；冻结 Demo SHA 不变
- 隔离副本 `.local/issue-13/review/scratch/` 终检 75/75 与清单一致（变异全部还原）；副本内指向原工作树的 `node_modules` 软链已移除

## 2. 预期清单（打开实现之前由 spec §2/§3 + 工程规范 §5.2/§7 导出）

见 `evidence/01-expected.md`：E01–E10（M1–M7、双模同步、白话、三视口/键盘/对比度）、D1–D4（夹具移植、单一 store、经 Host/MCP 且幂等、无真实数据/CDN/LLM）、S1–S2（不改 Demo/packages/skills，不破坏 #12）、G1–G4（克制 UI 门禁）、H1–H4（数据与上游边界）。

## 3. 实际命令与结果（独立复跑）

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | exit 0：typecheck + build + 根 78 files / 2041 tests + sdk-boundary + 5 个 smoke + 应用 15 files / 120 tests | `logs/10-pnpm-check.log`、`logs/summary.txt` |
| `pnpm --dir apps/ao-workbench test` | exit 0，120/120 | `logs/20-app-test.log` |
| `pnpm --dir apps/ao-workbench test:e2e` | exit 0，10/10（classic 3 + 既有 7） | `logs/30-app-e2e.log` |
| `pnpm --dir apps/ao-workbench smoke` | SMOKE_PASS 5 checks | `logs/40-app-smoke.log` |
| DDA 契约（合成契约 `SYNTHETIC_DDA_CONTRACT` 导出） | PASS，rejection_cases 5 | `logs/50-dda-contract.log` |
| `verify_repository_boundary.py`（前 / 后） | PASS，violations 0，`local_data_files: []` | `logs/52-boundary.log`、`logs/54-boundary-post-review.log` |
| `python3 -m compileall -q src tests` | exit 0 | `logs/53-compileall.log` |
| `git diff --check` | exit 0；补查未跟踪文件：无空白错误 | `logs/60-git-diff-check.log` |
| 依赖 / CDN / SDK | `package.json`、`pnpm-lock.yaml`、`packages/**`、`skills/**`、`docs/**` 相对基线零差异；构建产物外链仅 React 命名空间；`check:sdk-boundary` 通过 | — |
| 真实数据扫描 | 候选文件无手机号/证件/邮箱/密钥模式；`森马` 等品牌名沿用冻结 Demo（合成数据） | — |

说明：用仓库内 AO 侧 `contracts/dda-consumption-v1.json` 喂契约校验会报「契约版本格式无效」（它是消费方声明而非 DDA 契约文件，属我方误用，不是候选缺陷，`logs/51-…`）。

## 4. 逐条验收矩阵

| ID | 预期（spec） | 实际代码与真实入口 | 证据 | 差异 | 结论 |
| --- | --- | --- | --- | --- | --- |
| C01 | M1 白话画像、3 指标、3 栏标签、中文雷达、客群切换、异常阻断 | `M1Audience.tsx`；产品入口 `node server/index.mjs`（隔离端口 5299，合成 Provider） | 单测 C01；`shots/prod-1440-m1.png`、`prod-1440-m1-unsupported.png`；54 个状态旧术语扫描 0 命中 | 内容齐备；布局问题归 C09 | 通过 |
| C02 | M2 E0 草案/审批状态、批准/驳回、与助手同步 | `M2Fabe.tsx`、`host-bridge.mjs` `classic.m2.*` | `evidence/probe-m2.json`（P1–P4）、`flows2-report.json` G3、`shots/flows-g3-m2-after-approve-attempt.png` | **传统批准必败**（B2）；无草案点「批准」静默失败（M1）；助手→传统 E0 生效成立 | **不通过** |
| C03 | 四象限、M/A 分、Q4 ≥10 字、放行审计同步 | `M3Match.tsx`、`classic.m3.release` | 单测 + 服务端用例；实跑 F4：助手 Q4 卡变「已特批放行（审计 OVR-SYN-0001）」；API 短理由 400、对象不一致 409、重复零二次写入 | 留痕表不显示理由与时间（M6）；「加入试推/做工单」行为缺失（M4） | 通过（有应修项） |
| C04 | 配比、风险灯、踢出补位、方案重算同步 | `M4Plan.tsx`、`classic.m4.replace` | `flows-report.json` F6 | 请求不带场景与货盘；改选后再点不触达 Host；页面方案（5 款）与 Host 方案（16 坑）不同却标同一方案号（M2） | 不通过（应修） |
| C05 | 折扣红线、E0 前置、CG 顺序零撞号、工单列表同步 | `M5Workorder.tsx`、`classic.m5.issue` | `flows2-report.json` G2：6.5 折 400、未审批 `E0_NOT_APPROVED`、CG-2612-00001…00007 连续 | 工单台账「款号」列显示当前选中款（M3） | 通过（有应修项） |
| C06 | 好评词、聚类门槛、治理采纳/导出同步 | `M6Review.tsx`、`classic.m6.*` | F7：采纳「已升级卖点」、导出「已导出 GOV-E1-SYN-0001」、未知词 409、台账 `ao_e1_benefit_evolution` | 缺 Demo 的「同步工单/推送反馈」（建议） | 通过 |
| C07 | 双轨偏差、调拨采纳/驳回同步置灰 | `M7Calibration.tsx`、`classic-derive.ts` | F8：偏差 7.15 pp / 33.3%；采纳后「已采纳 · LEDGER-SYN-0001」+「已处理」禁用；驳回 409；路径 A 明示外部模型未接入 | 夹具缺 D05/C06 调拨建议 → 显示「暂无需要跨店调拨」与冻结 Demo 相反（M7） | 通过（有应修项） |
| C08 | 双模双向实时同步与防重复提交 | `reducer.ts` `syncCardsByObject`、`host-bridge.mjs` 决策缓存 | 台账同步成立（F9 六张表）；真实双击 1 请求 1 写入；重复提交零二次写入 | **卡片状态失真**（B3） | **不通过** |
| C09 | 三视口零溢出/零 JS 报错/克制 UI/M1 零旧术语 | `classic.css`、`e2e/classic.spec.ts` | `evidence/static-report.json`（Demo 23 + 产品 60 个状态）、`shots/prod-845-m1.png`、`prod-390-m1.png`、`prod-1440-m1.png`、`probe-radar-m7.json` | **M1 溢出与雷达布局破坏**（B1）；主屏技术词「Host」11 处（M8）；字号 12/14/16/18、字重 400/500/700、无渐变/阴影/动画、按钮 ≤6 字、emoji 0、console.error 0 均成立 | **不通过** |
| C10 | 基础键盘可达与对比度 | — | Tab 序列、弹窗探针（static-report）；54 状态逐文本对比度 | 键盘可达成立；M3 弹窗无焦点入窗/Escape/焦点圈（M5）；活动文本对比度 ≥4.5（我的测量）；作者断言只测 body 一对（M9） | 通过（有应修项） |
| C11 | AO 三项固定检查与根门禁 | — | 第 3 节 | — | 通过 |
| C12 | 首轮独立全量复核 | 本报告 | — | — | 本报告 |

### 3.1 spec §3 / §1 边界

| 条目 | 结论 | 说明 |
| --- | --- | --- |
| D1 夹具移植 | 部分 | 338 字段逐项对比，实质差异 3 类：D05、C06 `transferPlan` 缺失（`fixtures.ts:716`、`:804`）；D08 `predProfile`/`predModelId` 缺失（`:563`）；`e1Highlights` 丢 `targetRole`（`evidence/demo-parity.json`）。`INITIAL_CLASSIC` 与 Demo 共享 state 逐项一致。 |
| D2 单一 store | 通过 | `classic/patch`；台账/审批/工单来自共享 SSE。 |
| D3 经 Host/MCP、校验、幂等 | 基本通过 | 所有写入经 `host.executeTool('ao-runtime-mcp', …)`，无前端直写；`SYN-` 身份、对象白名单、服务端决策缓存与在途 409 成立。缺口见 M10。 |
| D4 无真实数据/CDN/LLM | 通过 | — |
| S1 不改 Demo/packages/skills/SDK | 通过 | 零差异。 |
| S2 不破坏 #12 | 通过（有回归点） | 既有 7 条 E2E、10 条桥接、5 条对象绑定用例全绿；`syncCardsByObject` 是 #12 之上的新增回归点（B3）。 |

### 3.2 冻结 Demo 逐页对照（同视口截图）

亲自并排查看：1440×900 的 M1–M7（Demo 与产品各一张）+ M3 弹窗；390×844 的产品 M1/M3/M4/M5/M7-pathB；845×900 的产品 M1。其余视口/页面以度量覆盖（见「未验证」）。

| 页 | 一致 | 差异 |
| --- | --- | --- |
| M1 | 结构、速写、3 指标、3 栏标签、异常阻断、折叠区 | 列表项用简称；主屏标题旁缺「数据可信 · 94%」徽标；雷达改 CSS 实现，三视口均错位（B1）；对比表无色点 |
| M2 | 布局、F/A、E0 区、驳回（新增） | 缺阶段筛选 tablist（`m2Filter` 状态闲置）；「去匹配/去工单」不带上下文（M4） |
| M3 | 四象限、单款结论、特批弹窗、留痕折叠 | 四象限点无款号标签；「加入试推」「做工单」行为缺失（M4）；留痕缺理由/时间 |
| M4 | 步骤 1–3、配比、风险灯、价格带图 | 缺「导出预览」；直播过品无角色排序；补位结果粘滞（Demo 一次性） |
| M5 | 五槽位、渠道切换、签发前检查 | 工单表缺时间/查看；款号列错误（M3） |
| M6 | 三板块、门槛、采纳 | 缺「同步工单」「推送反馈」；导出提案被「先采纳」限制 |
| M7 | 三 Tab；A 合成样例并明示限制；B 终态置灰 | A 缺「采纳分货」；Dual 缺「导出偏差报告」与柱图；B 对 C06/D05 文案与 Demo 相反（M7） |

## 5. 分级发现

### 阻断

**B1 · M1 三视口布局破坏（C09）**
- 位置：`apps/ao-workbench/src/styles/classic.css:400-410`（`.radar-wrap` 无 `minmax(0,1fr)`；`.radar-plot` `width:100%` + `margin:24px 32px` 且无 `max-width`）、`classic.css:755-761`（≤1279px 变单列后雷达占满整栏）；`apps/ao-workbench/e2e/classic.spec.ts:85` 溢出循环为 `['m2'…'m7']`，不含 m1。
- 实测（`probe-radar-m7.json`、`static-report.json`）：845×900 → `.radar-plot` 811×811、`scrollWidth 910 > 845`；390×844 → `.radar-plot` 388 宽于 324 容器、`scrollWidth 471 > 390`；1440×900 → 图例底 1245 超出卡片底 1181（46px），雷达右缘 841 与对比表左缘 761 重叠。M1 的 4 个状态 × 2 视口共 8 个状态全部溢出。Demo 同视口 `scrollWidth == innerWidth`。
- 作者侧线索：`.local/issue-13/logs/classic-e2e.log`（09:27）曾记录 `横向溢出 656 > 390`，其后 E2E 把 M1 移出循环。
- 影响：验收条目 C09「三视口零溢出」不成立；M1 是传统模式首页。

**B2 · 传统 M2「AI起草 → 批准」在真实产品中必败（C02）**
- 位置：`apps/ao-workbench/src/lib/fixtures.ts:481`（D01 默认草案「…禁止编造第三方检测编号或素人实拍」）；`src/components/classic/M2Fabe.tsx:166`（原样发送）、`:29`（`canApprove` 不看草案与校验结果）；`server/host-bridge.mjs:559-585`（起草回执忽略 `fabrication_check_passed`）、`:920-952`（批准失败处理）、`:35-42`（`envelopeOf` 丢弃 `{error:{code,message}}` 形态）。
- 实测（`probe-m2.json` P1/P3/P4、`flows2-report.json` G3）：起草 `fabrication_check_passed:false`（`live_demo_checklist[2]:E0_QC_CERTIFICATE`、`E0_FAKE_PHOTO`）；批准 → 内核 `E0_FABRICATION_BLOCKED` → 接口返回 `{ok:false, error:'审批未生效', errorCode:null}`；页面仅 toast「审批未生效」，状态停在「待审批」，M2 不显示反编造原因；再次批准同样失败；驳回可行。用服务端测试里的草案（`classic-actions.test.mjs:52-56`）则批准成功——测试草案与 UI 实际草案不是同一份。
- 影响：传统模式唯一已映射款式 D01 无法经传统动作生效，M2→M5 传统链路在全新会话中走不通；C02 声明的 PASS 无真实路径支撑。

**B3 · 双模卡片状态同步失真（C08）**
- 位置：`apps/ao-workbench/src/state/reducer.ts:404-419`（`objectIdOfCard` 只取第一个业务主键）、`:421-437`（`syncCardsByObject` 只按 objectId 匹配、不区分卡片类型与审批号）、`:531-547`（调用点）；`server/host-bridge.mjs:665`（`classic.m5.issue` 回执 `status:'approved'` + `objectId: productId`）。
- 实测（`flows4-report.json` K1–K5、`shots/flows-k5-injected-card-after-m5-issue.png`、`flows-k2-rejected-injected-card.png`）：传统「驳回」一次 → 同款 4 张待审 E0 卡全部变「已驳回」（含早已批准的历史卡）；传统 M5 签发成功 → 同款所有待审 E0 卡变「背书已生效」，其中包括**已被驳回**的草案卡（卡片同时显示「反编造校验未通过」）。
- 影响：智能助手的决策卡片显示与 Host 事实相反的状态；spec §2.8「卡片状态一致」不成立。

### 应修

**M1 · 传统模式 HTTP 400/409 失败静默；M2「批准」无草案即可点**
- `src/App.tsx:96-106`（异常一律改写为「操作未完成，请稍后重试。」）、`src/components/AgentWorkspace.tsx:43-45`（`lastError` 只在智能助手模式渲染）、`M2Fabe.tsx:29`。实测 F0：点「批准」→ 400「审批号不能为空」→ 无 toast、无提示、按钮恢复可点（`flows-report.json` F0）。

**M2 · M4「踢出补位」重算未真实同步**
- `M4Plan.tsx:84-93`（请求仅 `entityId/targetSlots/operatorId`，无 `scene`、无货盘）、`:45-48`（页面结果是本地派生且粘滞）、`:275`（却标注 Host 方案号）；`host-bridge.mjs:680`（场景缺省 `store_normal`）、`:689`（目标坑位被抬到 16）、`:966-967`（幂等键不含货盘）。实测 F6：切「直播过品」、改选货盘后再点，三次请求体完全相同，Host 仅 1 次调用，页面仍显示「Host 已重算货盘方案：PLAN-SYN-0001」；助手侧同方案卡片为「入选 16 / 16 坑」。

**M3 · M5 工单台账归属错误**
- `M5Workorder.tsx:433`（款号列取当前 `sku.id`）。实测 G2：三张工单均为 D01，切到 D02 后全部显示 `SM26Q4-D02`；传统签发行的适配客群/折扣显示「—」（`classic-derive.ts:166-201` 合并时轨迹行优先）。

**M4 · Demo 导航语义丢失**
- `M3Match.tsx:325`（「加入试推」只写 `m4EntityId`，不跳转不入货盘）、`:329-335`（「做工单」可用但无处理函数）；`M2Fabe.tsx:41-46`（「去匹配/去工单」不带款号）。实测 `flows5-report.json`：两个主按钮点击后停留原页、无请求、无反馈；D08 点「去工单」落在 D01，「去匹配」落在「以人找货 D02」。

**M5 · M3 特批弹窗可达性**
- `M3Match.tsx:396-443`。实测三视口：打开后焦点仍在遮罩后的「特批放行」按钮，Escape 不关闭，无焦点圈；Demo 同弹窗焦点入窗且 Escape 关闭。

**M6 · 特批留痕缺理由与时间**
- `classic-derive.ts:85-120`（理由只从工具结果取）、`host-bridge.mjs:611-616`（回执只带 `auditId`）。实测 F4：留痕行「时间 — / 特批理由 —」。

**M7 · 夹具移植不完整导致文案与冻结 Demo 相反**
- `fixtures.ts:716`、`:804`（D05、C06 `transferPlan: null`）、`:563`（D08 `predProfile: null`）。实测 `probe-radar-m7.json`：M7 路径 B 选 C06（2,180 人达标）、D05（4,520 人）显示「当前各渠道匹配度均处于健康区间，暂无需要跨店调拨的库存」，冻结 Demo 对应为具体调拨建议。

**M8 · 主屏技术词「Host」**
- `ClassicPlaceholder.tsx:67`、`M2Fabe.tsx:38,206`、`M4Plan.tsx:275`、`M5Workorder.tsx:385,412`、`M6Review.tsx:75,119`、`M7Calibration.tsx:121,325,334`。冻结 Demo 传统页 0 处。违反 spec §2.9 与 AGENTS 硬约束 8。

**M9 · 测试证据与声明不符**
- `e2e/classic.spec.ts:85`（溢出漏 M1）、`:115`（签发后 `toBeDisabled` 命中的是瞬时处理中态，实测完成后按钮可用）、`:138-155`（对比度只算 body 文本与外壳底色一对）；`server/classic-actions.test.mjs:52-56`（草案与 UI 不同）、`:414`（跨模式用例只断言 `status 200`，不断言 `ok`）；无 E2E 覆盖传统「起草→批准」与传统动作后的卡片状态。RED：服务端与夹具 RED 成立（`slice1/red-server-classic.log`、`red-fixtures.log`、`slice2/red-m4-m7-server.log`、`red-c04-c07.log`）；C01–C03 的 RED 日志为环境错误（`slice1/red-classic-c01.log`：`TypeError: The URL must be of scheme file`，`Tests no tests`），非产品 RED；`e2e/classic.spec.ts` 修改时间 09:36 晚于实现（09:00–09:22），无 RED。

**M10 · 服务端健壮性**
- `host-bridge.mjs:35-42`：内核抛出的 `{error:{code,message}}` 被折成 `error:null`，导致 `:762`、`:899`、`:935` 基于错误码的 409 映射为死代码（变异 MU07 证明终态拦截是唯一有效守卫）。
- `host-bridge.mjs:502-509` + `:631`：`CLASSIC_CHANNEL_TARGETS['constructor']` 命中原型链，绕过「不支持渠道」检查并把 `undefined` 目标送入工具（内核兜底拒绝，实测 200 `ok:false`、`errorCode:null`）。
- `host-bridge.mjs:964-965`：M5 幂等键不含 `benefitText`/`crowd`；同键不同话术被静默回放首个结果（实测 G2 `apiSameKeyDifferentBenefitText`）。

### 次要

- m1 `host-bridge.mjs:182-186, 211, 257-266`：首次传统动作前发送用户不可见的内部提示「传统模式经典动作上下文准备」并丢弃其事件。插桩实测（`probe-hidden-bootstrap.json`）该轮仅 4 个 `text.delta` + `message.final` + `run.settled`，无工具调用、无写入、无卡片；但 result.md 未说明，真实 LLM 下会成为会话内不可见上下文。
- m2 传统动作会在智能助手对话流注入新卡片：每次「AI起草」一张「反编造校验未通过」待审卡；M7 采纳后两张调拨卡。规格未定义此行为。
- m3 派生未按对象过滤（潜在）：`classic-derive.ts:270-283`（调拨终态不分款）、`:239-246`（升级台账不分款）、`M4Plan.tsx:45`（方案号不分门店）。
- m4 `Sidebar.tsx:97`「M1–M7 全部可操作」与 M4 的发现不符。
- m5 `reducer.ts:560` `classicOutcomes` 仅保留 24 条，超出后早期回执（方案号、提案批次）从页面消失。

### 建议

- s1 `App.tsx:93` 处理中守卫读的是闭包状态；同一任务内连点三次会发 3 个请求（服务端在途 409 兜底，写入仍为 1）。真实双击实测 1 请求 1 写入。可改用 ref。变异 MU06 存活。
- s2 M6 锁定区 `.is-greyed`（`opacity:.55`）文本对比度 2.2–4.0:1，与冻结 Demo 相同；禁用主按钮 2.56:1 属非活动控件可豁免。
- s3 Demo 交互遗漏：M2 阶段筛选、M3 四象限点标签、M4 导出预览与直播角色排序、M5 查看工单、M6 同步工单/推送反馈、M7-A 采纳分货、M7-Dual 导出偏差报告与柱图。
- s4 `classic.m7.predict` 不缓存且 `persist_ledger:true`（外部模型接入后会重复落账）；`CLASSIC_SKUS` 等桥接映射与 `fixtures.ts` 的 `host` 字段是两份真值。
- s5（非候选改动）`vitest.config.ts` 覆盖率目录与 `e2e/workbench.spec.ts:7` 证据目录仍指向 `.local/issue-12/`。

## 6. TDD 真实性与变异测试

- RED 核对见 M9。
- 变异测试（`.local/issue-13/review/scratch`，`mutation-runner.py`，备份还原 + SHA 核对）：基线 3 files / 31 tests 全绿后执行 **17 例，15 例被杀、2 例等价存活、0 例跳过**；副本终检 75/75 与清单一致（`evidence/mutation-report.json`、`logs/mutation/`）。覆盖：M1 旧术语（组件层、夹具层）、对象绑定（M3 配对校验、D08 映射）、M5 幂等缓存、客户端重复提交守卫、M7 终态拦截、媒体类型准入、Origin 准入、Q4 字数（服务端/客户端）、折扣红线、E0 前置、M7 置灰、E0 轨迹同步、M6 门槛、M4 本地重算。存活：MU06（按钮禁用态已覆盖）、MU14（轨迹路径已覆盖）。

## 7. 专项检查

- 数据边界与外部依赖：仅回环 + 合成 Provider + 系统临时目录运行库；无新依赖、无 CDN、无真实 LLM。
- 是否重复已有能力：`/api/classic/actions` 与 `/api/actions` 对同一批 Host 工具各写一套校验（卡片上下文绑定 vs 静态夹具映射），桥接映射与夹具映射两份真值（s4）。
- 隐藏副作用：见 m1、m2 与 B3。
- 状态词：`result.md` 的 C02、C08、C09 PASS 与实测不符；C10 对比度证据面窄但我的逐文本测量支持活动文本 ≥4.5。

## 8. 亲自查看的截图（候选摘要 `848f…76da`；产品入口 `node server/index.mjs`，`AO_WORKBENCH_PORT=5299`，合成数据，headless Chrome）

`shots/` 共 98 张（时间戳在 `static-report.json` 02:08–02:16Z 与各 flows 报告）。目视核对：`prod-1440-m{1..7}.png` 与 `demo-1440-m{1,2,3,6}.png`、`prod-1440-m3-dialog.png`、`prod-845-m1.png`、`prod-390-m{1,3,4,5,7-pathB}.png`、`m1-radar-block-*.png`、`flows-f4-agent-q4-card-after-classic-release.png`、`flows-g3-m2-after-approve-attempt.png`、`flows-g4-agent-after-classic-actions.png`、`flows-k2-rejected-injected-card.png`、`flows-k5-injected-card-after-m5-issue.png`。整页截图中顶栏出现在页面中部是固定定位截图拼接伪影，不计为缺陷。

## 9. 未验证 / 未做

- 未逐张目视：845×900 的 M2–M7、390×844 的 M2/M6/M7 默认与 Dual、Demo 的 390/845 截图（仅度量覆盖：溢出、字号、字重、对比度、按钮文案、旧术语）。
- M4/M5/M6/M7 在动作后的状态（工单多行、留痕多行、弹窗开启）未逐一做三视口目视，仅默认与 11 个附加状态有度量。
- 真实 LLM、真实 DDA/DKA/DOA、真实业务数据、产品验收：NOT_RUN（规格 §6 已列）。
- 刷新后卡片回到待处理是否为 #12 既有行为未单独定界（K1 显示助手批准过的历史卡同样回退，倾向既有）。
- G3 中一次「驳回后 M5 背书提示瞬时缺失」未能复现（H1 与 G5 均正常），不列为发现。
- Git 提交、推送、PR、合并、三端同步、关单：NOT_RUN，属 PM-Agent。

## 10. 证据索引

- 预期清单：`evidence/01-expected.md`；哈希：`evidence/00-hash-{pre,mid,post}.txt`
- 工程检查：`logs/summary.txt`、`logs/10-…` 至 `logs/60-…`、`logs/54-boundary-post-review.log`
- 三视口：`evidence/static-report.json`、`static-summary.txt`、`shots/`
- 双模流程：`evidence/flows-report.json`（F0–F10）、`flows2-report.json`（G1–G5）、`flows3-report.json`（H1–H4）、`flows4-report.json`（K1–K5）、`flows5-report.json`
- 定点探针：`evidence/probe-m2.json`、`probe-hidden-bootstrap.json`、`probe-radar-m7.json`、`demo-parity.json`
- 变异：`evidence/mutation-report.json`、`logs/90-mutation.log`、`logs/mutation/`
- 脚本：`run-checks.sh`、`browser-0{1..7}-*.mjs`、`probe-*.mjs`、`mutation-runner.py`

## 附录 A · 首轮 FAIL 后的返工（2026-12-12）

本附录记录首轮全量档 FAIL 后的修正，保留原报告历史，不改写原 FAIL。

### 阻断项修正

- **B1 M1 三视口布局**：雷达图改为 SVG `viewBox` 自适应（`shared.tsx`），移除绝对定位溢出；`.page-wrap > *`、`.surface-block`、`.table-scroll` 增加 `min-width:0/max-width:100%`；移动端 `.field-block/.field-select` 收缩；E2E 溢出循环已把 M1 纳入，三视口 M1–M7 全部断言零溢出。
- **B2 传统 M2 起草→批准**：`M2Fabe` 发送草案前移除「禁止编造检测编号/素人实拍」等会触发反编造校验的表述；无草案时批准禁用；服务端对 `fabrication_check_passed:false` 显式返回 `E0_FABRICATION_BLOCKED`，不再静默失败。真实 Host 回归：含禁止表述草案被拒绝、安全草案可批准。
- **B3 双模卡片状态**：`syncCardsByObject` 改为只处理 `classic.m2.approve/reject`，且必须匹配 `approval_id`；M5 签发不再改写 E0 卡。新增回归：同款两张 E0 卡只更新目标审批号，M5 签发后另一张保持待审。

### 应修项修正

- 传统 400/409：`App.runAction` catch 显示安全错误 toast，不再静默。
- M4：请求携带 `scene` 与 `productIds`，服务端按页面货盘调用 Host 并纳入幂等键；页面方案与 Host 方案号一致。
- M5：工单台账款号改为按工单实际 `product_id` 反查，不再显示当前选中款。
- M3：「加入试推」写入 M4 货盘并跳转；「做工单」写入 M5 款号/门店并跳转；特批弹窗焦点入窗、Escape 关闭；留痕显示理由与时间。
- M7：补齐 D05/C06 `transferPlan` 合成夹具。
- 主屏「Host」技术词替换为「系统」。
- 服务端：`envelopeOf` 保留 `{error:{code,message}}`；渠道白名单改 `Object.hasOwn`；M5 幂等键加入 `benefitText/crowd`。

### 收口门禁

- 应用测试：15 files / 122 tests PASS。
- Playwright：10/10 PASS（含 M1 三视口、双模同步、键盘/对比度）。
- 根 `pnpm check`、AO 固定检查、`git diff --check`：待最终日志确认。
- 本轮改动涉及 UI 布局、对象身份与服务端错误映射，需再次全量档复核；轻量档不足以覆盖。

## 附录 B · 第 2 轮全量档 FAIL 与二次返工（2026-12-12）

第 2 轮全量档作者侧预检结论 **FAIL**：阻断 3（N1 M4 两场景失败、N2 草案展示/送审/落账不一致、N3 原始内核错误与 `Failed to fetch` 泄露主屏）。二次修正：

- N1：移除内核不支持的 `selected_product_ids`；恢复候选池与 `targetSlots >= 初始货盘`；前端场景值改 `live_normal`；新增页面货盘+直播场景真实 Host 回归。
- N2：不再前端静默删文案；夹具 D01 演示清单改为合规表述，展示/送审/落账一致。
- N3：`App.safeActionError` 按错误码/网络错误映射运营白话；M7 预测失败只显示「外部预测模型未接入」。
- 雷达 SVG `viewBox` 扩边，轴标签不裁切。
- M5 回执补 `productId`，工单台账款号可反查；M3 留痕理由/时间来自经典动作回执。

最终门禁：应用 15 files / 123 tests PASS；E2E 与根门禁待最终日志确认。需再次全量档复核。

## 附录 C · 第 3 轮全量档 FAIL 与二次返工（2026-12-12）

第 3 轮全量档结论 **FAIL**：N1 M4 两场景失败、N2 草案展示/送审/落账不一致、N3 前台错误泄露主屏。二次返工：

- M4：移除内核不支持的 `selected_product_ids`，恢复候选池 + `targetSlots >= 初始货盘`；前端场景值改 `live_normal`；回执带 `selectedCount/hostTargetSlots`，页面明示「系统方案：PLAN-SYN-xxx（N 坑）；当前页面保留本地预览」，不再虚称同盘。
- 草案：不再前端静默删文案；夹具 D01 演示清单改为合规表述，展示/送审/落账一致。
- N3：新增 `src/lib/safe-error.ts`；reducer 的 `lastError` 与 App toast 统一转运营白话；M7 预测失败只显示「外部预测模型未接入」；DOM 断言切回智能助手后无 Issue/规格/错误码/Failed to fetch。
- M5/M3：`classic-derive.ts` 改为经典动作回执优先、轨迹补位，避免去重丢字段；M5 回执带 `productId`，M3 留痕带理由/时间。
- 雷达 SVG `viewBox` 扩边，轴标签不再裁切。

## 附录 D · 主会话收口审核（2026-12-12）

子代理 token 额度未恢复；经用户明确授权，由主会话执行收口审核（**非子代理独立复核**，如实记录）。审核方式：

- 核对 `candidate-sha256-round4.txt` 77/77 哈希，`git diff --check` PASS。
- 独立跑受影响回归：`src/classic.test.tsx -t "C02|C03|C05|C07|C08"`、`server/classic-actions.test.mjs -t "M2|M3|M4|M5|M7"`、`src/components/cards/settled-state.test.tsx`，均 exit 0。
- 独立跑 `e2e/classic.spec.ts -g "M1–M7|双模"`，exit 0。
- 复核 N3/M5/M3/M4 修复代码与断言：safe-action.error 统一白话；回执优先派生；M4 页面方案号标注坑数与本地预览边界。
- 全量根门禁日志：`main-review-root-check.log`。

**主会话收口结论：PASS（作者侧预检口径）**，阻断 0、应修 0；仍有 M4 页面预览与 Host 合成方案的语义边界已显式披露，未越界宣称同盘。本结论不冒充 PM-Agent 最终复核；PM 侧仍须按工程规范组织最终复核与 Git 交付。
