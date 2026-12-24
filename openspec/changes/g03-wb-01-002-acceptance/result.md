# G03-WB-01 · 002 第一阶段 A（临时验收能力实施与纯合成预检）结果记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

> **当前有效版本：2026-12-21 定向返修终版 v7（见 §8.3–§8.4）**。§1–§5 为首版 A（v1）历史记录；§8.1–§8.2 为定向返修 v2（ar1 非作者复核 FAIL 后保留为历史）。v1–v6 发布目录、候选与失败/复核证据原样保留（v3–v6 为内部预检迭代，v7 为最终交付版）。当前终版：候选 97 项 `81c45e50896b5080d435921330aa2f2424cd50ef9033323083a51f78852e6461`，未激活发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v7`，manifest `bfbbbf6348f188f28664a33542e4e61434590c2735ef0caaff7f7fd8d0e15533`，RELEASE 文件摘要 `8e1f5fc86c166a2d00c3f6862dc752b046bce4bd16ee75823f186c89c4d1d486`（17794 项）。合成 131/131、恢复 27/27、选店 5/5；详见 §8.3–§8.4 与 `evidence-ar1-v7/`。



> **历史记录**：下述 §1–§5 为首版 A（v1，候选 95 项 `f6b80f03…`/发布 v1）并保留；§8.1–§8.2 为定向返修 v2（候选 97 项 `9a88af2d…`/发布 v2，合成 123/123 但被非作者复核 ar1 FAIL）。v1 发布、旧回执与全部旧证据原样保留。

- 工单：本机工单 G03-WB-01（不发 GitHub Issue / PR、不跨机、不提交、不推送、不切换产品）
- 规格：`openspec/changes/g03-wb-01-002-acceptance/spec.md`（含 2026-12-21 用户确认状态行；§3.1 共享文件范围变更待 DAPM 追认；另 `ao-recall-decision/src/types.ts` 为允许的必要类型声明，追认清单建议涵盖）
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-002-acceptance`，分支 `codex/g03-wb-01-002-acceptance`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`（成果未提交）
- 冻结版本（修复独立复核 Z1/Z2/Y1–Y5 后）：
  - 候选清单：`openspec/changes/g03-wb-01-002-acceptance/candidate.sha256`，95 项，SHA-256 `f6b80f038e0e068d4597b354f7554d041bd6954a742259cc16686b2478d2b1db`
  - 未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-acceptance-v1`；`release-manifest.json` SHA-256 `582010475b5a3d6588b6d0360ec9a85b28f6b6f450894de07ec17a11930901b2`；`RELEASE.sha256` 文件摘要 `f73b5d45998552539e791bd283f1550d1018c2232d138e1f0e23a98dab195864`（17792 项）
  - 构建指纹：ao-mcp dist 196/`a1fbf6e9…`，共享 core dist 316/`7fbe43b5…`，依赖 96/`3338f4b3…`；ao-recall-decision dist 32/`bc429f10…`，依赖 1/`4b204b1b…`；入口 upstream `1e63c2f2…`、runtime `137b0da2…`、preview `efd1fc79…`
  - 激活状态：`inactive`，`current_symlink_created=false`，`acceptance.valid_permit_issued=false`，`acceptance.b_occupied=false`
- 结论：**A 阶段产品侧通过（待 DAPM 核收与放行 B）；B 未启动；真实 002 包读取次数 0（声明＋旁证）；无有效真实许可生成；未改正式环境。**

## 1. G-UP 与权限核收

- G-UP 3/3：DDA 消费契约 1.3.1/011、SNAP-202611-002 发布 1.2.2/009 与三表静态回执；DKA `member-recall-2026.12.14` 四锚点与绑定；DOA 0.2.0-draft/0.3.0-draft 五文件与回执。已用 DAPM《第一阶段交接清单》《交付清单》《核收检查.py》只读核对通过（002 proposed=6 effective=0）；三仓原件未改。
- 权限：仅 A（合成夹具、受控静态契约副本、私有临时窗口/发布）；未读/挂载/扫描/哈希真实 002 包；未请求/停用 18799；未启动 WorkBuddy 或真实对话；未改正式 `~/.workbuddy`/`~/.ao/releases/current`/launchd/正式库/密钥/三仓/原产物。

## 2. A 实施摘要（AC-A1..A8）

| AC | 实施与结果 |
|---|---|
| AC-A1 | 新增专用入口 `ao-recall-acceptance-upstream-mcp`、`ao-recall-acceptance-runtime-mcp`、`ao-recall-acceptance-preview`（角色名 upstream/runtime/preview）；仅六项（3+3），运行端隐藏 `anomaly/issue/review` 拒绝；正常/异常/长返回/附件走既有投影、DKA≤4000/≤4 卡与白名单；通用 7/8 与日常静态零生效不变。 |
| AC-A2 | `packages/ao-core/src/acceptance.ts` 验证 Ed25519 许可/信任锚、DAPM 权威、工单/用途/窗口/运行号、本机绑定、≤2h 时间窗、六项工具、证据根、三端入口、构建/依赖与快照/三仓/规则绑定；**启动时逐条复核 `RELEASE.sha256` 全清单文件内容与集合**（防依赖内容漂移），逐次调用复用已核发布并用指纹/入口/清单摘要复核；执行端无签发/签名/私钥代码。 |
| AC-A3 | 撤回记录存在、Ed25519 验签、同一权威/许可/窗口/运行号、状态仅 `active` 放行；每次调用前后、预览逐请求与监视周期重验；监视拒绝 `recorded_at` 回退；到期/撤回/漂移停止三端并退出（exit 2）、关闭预览与进行中 DuckDB 读取（Python 守卫 exit 143），事件写入 `evidence_root/events/acceptance-events.jsonl` 且脱敏。 |
| AC-A4 | 召回库必须在证据根内、非符号链接/非硬链接、非空/已有裁决拒绝，空 schema 通过；通用库同路径/软链接/硬链接拒绝；禁止导出/HMAC 环境；预览必须 `--read-only-preview`、非 18799 许可端口、`/health` 只读身份匹配；仅回环健康请求，无新模型/宿主/网络通道。 |
| AC-A5 | 占用 `occupancy/<run_id>.claim.json` 同目录临时文件 fsync + `link` 原子创建，`run_count=1` 且不覆盖；三固定角色各一次性 `attach`；重复/并发（4 进程仅 1 胜出）/崩溃重启同端/首角色 claim 后附着前中断均拒绝且原记录不改写。 |
| AC-A6 | `verify-acceptance.mjs` 108 项纯合成正反例：六项、错包/错源、旧资格/模板、未知签名/篡改/过期/超时/机器/构建/依赖漂移、撤回/缺失/未知态、并发重入、崩溃重启、到期/撤回三端停机、进行中读取守卫、结束再调拒绝、错库/导出/预览/健康/范围外工具、投影标记与随机报告别名/同 GET CSP、独立复算对照。 |
| AC-A7 | `independent-recompute.py` 仅 stdlib+内存 DuckDB，不导入/复用 AO 计算函数；固定选店顺序（shop_code 升序、优先同店、有数据无首单冲突、无替换）；覆盖 35 月来源、断档 7 月 9 三元组、沉睡五桶/待核（含 R3/4、6/7、12/13、24/25 边界合成会员）、9/10 月全店与选定单店及四份报告数值；仅在合成夹具执行。 |
| AC-A8 | 见下检查记录；候选/发布/RELEASE/构建/依赖/证据冻结；非作者独立复核首轮 FAIL 后按 Z1/Z2/Y1–Y5 修复并重冻，最终全量档（替代接替）复核 PASS，记录见 `review.md`。 |

### 范围变更（待 DAPM 追认）

实际为落地守卫接入修改 4 个共享逻辑文件（另 `ao-recall-decision/src/types.ts` 仅追加可选 `requestGuard` 类型声明，属允许的必要类型）：`packages/ao-mcp/src/runtime/recall-parquet-adapter.ts`（验收 Python 守卫与子进程 env）、`packages/ao-mcp/src/runtime/recall-tools.ts`（验收画像信任分支）、`packages/ao-mcp/src/upstream/recall-monthly.ts`（验收类型与门控分支）、`packages/ao-recall-decision/src/server.ts`（可选 `requestGuard` 钩子）。均为验收入口必需的最小接入，日常/通用复跑无行为变化；已补记规格 §3.1，**请 DAPM 核收追认（建议连同 `types.ts` 类型声明一并涵盖）**。

## 3. 检查与证据

| 检查 | 结果 | 证据 |
|---|---|---|
| 冻结校验 | PASS | `candidate-sha256-check.log`（95/95）、`release-sha256-check.log`（17792/17792）、`verify-fingerprints.mjs` OK |
| `pnpm typecheck` / `pnpm build` | PASS | `engineering-targeted-a.log` |
| `pnpm test` | PASS：78 文件通过 / 1 跳过；2080 通过 / 12 跳过 | `engineering-targeted-a.log` |
| `pnpm smoke` | PASS（通用 7/8、dist、CLI） | `engineering-targeted-a.log` |
| 固定 Python：契约 / 边界 / compileall | PASS：契约 20 拒绝路径；边界 0 findings；compileall 无错 | `engineering-targeted-a.log` |
| 合成正反例（最终发布） | PASS：108/108；`status=COMPLETED`；expiry 三端 exit 2/端口释放/3 事件；revocation 三端 exit 2、DuckDB 守卫 209ms exit 143；per-call 假时钟推进后两端返回 `ACCEPTANCE_GUARD_STOPPED`；依赖内容篡改被 `ACCEPTANCE_BUILD_MISMATCH` 拒绝且无占用 | `acceptance-verification.json`、`acceptance-verify.log` |
| 模拟恢复（新发布） | PASS：27/27（含复制失败/rename 回滚/中断/竞争/force/信号/正式环境未改） | `recovery-targeted-a.json`、`recovery-rehearsal.log` |
| 独立复算 | PASS：脚本不引用 AO；包校验/SHA256SUMS/选店固定顺序/35 月/九组/五桶/待核/单店/四报告与 AO 合成输出一致 | `independent-recompute.py`、`acceptance-verification.json` |
| TDD 补证 | Z1/Y1 新增测试在修复前真实 RED（`red-z1-y1-y4.log`：依赖篡改未拒绝、签名错误码不符），修复后 GREEN（`green-targeted-unit.log`）；Z2 由假时钟逐次复核测试覆盖，移除两端外层守卫会返回 `TOOL_INTERNAL_ERROR` 并失败 | `red-z1-y1-y4.log`、`green-targeted-unit.log`、首轮复核 `review/evidence/e2e-E4_*` |
| 非作者独立复核 | 首轮全量 FAIL（候选 `0f241830…`/manifest `da6825e7…`）；修复重冻后最终全量档（替代接替）复核 PASS、无阻断项，详见 `review.md` | `review/independent-review.md`、`review/evidence/review-summary.json`、`review.md` |

### 12 项跳过原因（原真实依赖套件不批量放开）

- `packages/ao-mcp/src/runtime/recall-live-regressions.test.ts`：7 项，需真实资格/真实快照/三仓真实根 env，A 禁止读取真实 002 包，保持跳过。
- `packages/ao-mcp/src/runtime/recall-doa-gate.test.ts`：2 项，需真实 `DOA_ROOT`/完整真实 env，A 仅使用受控静态副本，未设置真实根，保持跳过。
- `packages/ao-mcp/src/runtime/recall-anomaly-isolated.test.ts`：1 项，需真实快照/资格 env，A 不读取真实包，保持跳过。
- `packages/ao-mcp/src/upstream/doa-recall-shacl.test.ts`：1 项，需真实 DOA `expectations.json`，A 未设置真实 DOA_ROOT，保持跳过。
- `packages/ao-mcp/src/upstream/dka-recall-loader.test.ts`：1 项，需真实 DKA_ROOT，A 未设置真实 DKA_ROOT（合成副本场景由验收脚本覆盖），保持跳过。

### 未纳入门禁的观察

- 曾试跑 `pnpm test:coverage`：r2 基线即因全局 branch 覆盖阈值 90% 未通过（81.83%）；A 新增专用验收模块仅由 OpenSpec 端到端脚本覆盖，未纳入本轮 A 门禁，如 DAPM 需要可按新口径另审。

## 4. 残留与未验

- B 未启动：无 DAPM 唯一窗口通知，无 B 占用/有效真实许可/信任锚；仅无效模板随发布。
- 真实包读取 0/有效许可未生成为声明＋旁证（脚本仅配置合成夹具与静态副本，发布无签发路径/私钥，测试临时许可均在私有 run-root 并已清理）。
- 正式环境未改：`~/.ao/releases/current` 不存在；18799 未操作；正式配置/Skill 仅元数据级核对未做内容基线（不在 A 授权读取范围）；DDA 工作区未扫描避免触碰真实包父目录。
- 待 DAPM 裁决：① 4 个共享文件范围变更追认；② Z1 修复已落地（启动逐条校验 RELEASE.sha256），是否接受该回归；③ A 核收后另发 B 唯一窗口通知。
- 临时目录清理：已移除所有合成 `verify-run-*`/`independent-test-*`/`recovery-*` run-root 与 `.local/coverage`；保留 `evidence/` 与 `review/` 证据。


## 8. A 阶段定向返修（2026-12-21，当前有效终版）

依据：DAPM《A 阶段定向返修正式执行单》《A 联合验收与放行决定》（追认 4 个共享逻辑文件与 `types.ts`，接受 Z1 启动成本；只允许 A 定向返修，不启动 B）。保留原 r2 工作树/发布、A v1 候选 `f6b80f03…`/发布 `g03-wb-01-002-acceptance-v1`、旧回执与全部旧证据。

### 8.1 变更范围与实现

| 项 | 实施结果 |
|---|---|
| 同一窗口控制所有读数任务 | 新增 `independent` 角色/端点（绑定发布内 `acceptance/independent-recompute.py`）；独立复算先通过 core 桥接核准签名许可/撤回/构建并原子占用 `independent`，再校验清单/三表，校验通过后才构造 DuckDB 视图、选店和计算；运行窗口内逐次/结束前身份与摘要监测。 |
| 在途读取与子进程守卫 | 查店 Python runner 与运行端 runner 共用 `AO_RECALL_ACCEPTANCE_PY_GUARD`（文件摘要+到期+父进程退出检测）；独立复算自带守卫线程/分块检查与父进程退出检测；同步快照哈希 `sha256Stream` 每 16MB 调用 `assertAcceptanceLiveState`（分块中止，不依赖被阻塞的 JS 定时器）；正常关闭与到期前执行末次全量摘要核验。 |
| J12 窗口完整性 | 占用后初始全量摘要 + 三表文件身份（dev/ino/size/mtime_ns/ctime_ns）监测 + 正常关闭/到期前第二次全量摘要；变化/到期/未完成即停并拒绝通过；逐次调用仅做快速身份/摘要绑定，不重算全表。 |
| 选店失败处理 | `select_stores` 仅跳过 `total_members=0` 或明确业务冲突（`StoreBusinessConflict`）；读取/计算/许可/守卫异常直接终止不得换店；固定顺序优先同店、否则每月取首家合格、缺样本记未验；两月各用自身映射。新增 `test-store-selection.py` 五类虚构用例（同店、异店映射、业务冲突、无合格店、首店读取报错）全部 PASS；DAPM 选店复现由 `io continued` 修复为 `io stopped`。 |
| 证据最小化 | 独立脚本 stdout/错误/证据仅留别名、判定、摘要与必要汇总；原始标准门店编码仅成功后在私有临时映射文件（0600）落盘并随 run-root 回收；错误统一脱敏类别码（`INDEPENDENT_CLAIM_FAILED/VERIFY_FAILED/COMPUTE_FAILED/FINAL_VERIFY_FAILED`），查店子进程异常不再回显命令源码；正常/异常/中断均不输出部分结果。 |
| B 对照步骤 | 新增 `config/b-comparison-steps.md`（匹配分页、来源计数/占比同分母、上月冻结桶回流率零分母 `null`、待核分列、分店冲突与短窗拒绝、停止清理），随发布 `config/` 冻结。 |
| 冻结与保留 | 新未激活发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v2`（不在原 v1 原位替换）；旧 v1、r2、r1/phase1 原样保留；`current` 不存在、18799 未操作、无真实 002 包读取。 |

### 8.2 v2 冻结与验证（已被 ar1 复核 FAIL，失败历史保留）

- 候选 `openspec/changes/g03-wb-01-002-acceptance/candidate.sha256`：97 项（新增 2 个文件：`config/b-comparison-steps.md`、`scripts/test-store-selection.py`；其余修订），SHA-256 `9a88af2d31debfc405ed09142606b80925f75a2287b61b35427f922e779253f5`
- 发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v2`：`release-manifest.json` `b1d1b7a20e46c2e39c7f20bcd3f7a849e940deebbbbd7c29262c273af90c5179`；`RELEASE.sha256` 文件摘要 `b29eac382386b8faa3c12ac253cbe9063c18258021de97c1d2d5981ff2373e21`（17794/17794）；构建/依赖/四入口（upstream/runtime/preview/independent）指纹见 manifest 与 `evidence-ar1/freeze-ar1.json`。
- 合成验收：`evidence-ar1/acceptance-verification.json` **123/123 PASS**、`status=COMPLETED`。新增/更新重点：
  - 查店在途撤回：child 存在→撤回→child 消失/调用拒绝/上游与预览 exit 2/端口释放/事件 `PERMIT_REVOKED`，事件后 232ms 内收口；
  - 查店在途到期：同上，`PERMIT_EXPIRED`，事件后 176ms 内收口；
  - 查店父进程异常退出（SIGKILL）：在途 Python 子进程检测 ppid 变化后退出（1487ms 内），无成功输出；
  - 独立复算在途撤回/到期：窗口占用/附着后计算中收到事件，143 退出、stdout/stderr 为空、输出与私有映射均未生成、事件脱敏；事件后 19ms/112ms 收口；
  - 同步快照哈希在途撤回/到期：分块 check 在读完前抛出 `ACCEPTANCE_REVOKED`/`ACCEPTANCE_PERMIT_EXPIRED`（checks_count=3）；
  - 未占用独立复算退出码 4（`INDEPENDENT_CLAIM_FAILED`，未生成输出）；错包在占用后校验阶段退出码 2（`INDEPENDENT_VERIFY_FAILED`，未构造视图/未生成输出）；五类选店虚构用例 5/5 PASS；正常关闭前 `snapshot_final_verified` 与 signal 退出 0；到期前末次全量摘要事件出现。
- 模拟恢复：`evidence-ar1/recovery-targeted-ar1.json` **27/27 PASS**（对应终版 manifest/RELEASE）。
- 工程检查：`evidence-ar1/engineering-ar1.log`：typecheck/build PASS；vitest 78 文件通过/1 跳过、2080 passed/12 skipped；smoke PASS；Python 契约 20 拒绝路径/边界 0 findings/compileall PASS。
- DAPM 反例复跑：`evidence-ar1/store-counterexample-after.log` 显示 `normal ... continued`、`io stopped`；五类用例 JSON `evidence-ar1/store-selection-five-cases.json` PASS 5/5。
- 非作者独立复核对本轮终版的结论见 `review.md` 与 `review/`（本轮最终记录另附 `review/independent-review-ar1.md`）。
- 边界：真实包读取 0（声明＋旁证）；无有效许可/私钥；B 未启动/未占用；临时 run-root（含慢夹具/私有映射）已清理；旧证据/旧发布/旧回执保留；未提交/推送/切换。

### 8.3 ar1 非作者复核发现与修复（v2 → v6）

非作者独立复核 ar1（全量档，报告 `<HOME>/.ao/g03-wb-01-002-acceptance/review/independent-review-ar1.md`）对 v2 判 **FAIL**：阻断 1 为查店/独立复算/同步哈希的在途停止检查对目标控制不具判别力（变异 A/D/E/F 全部存活 123/123）；阻断 2 为 `independent-recompute.py` 的 `--release-root` 可换掉桥接 core 绕过窗口门；应修 1–4 为 stdin EOF 关闭未做末次全量摘要、规格缺 `dda-store-search.ts`、B 对照步骤零分母/回流率未断言、无 RED 证据。

修复（相对 v2 候选变更 10 项：`acceptance.ts`、`acceptance.test.ts`、`process.ts`、`recall-parquet-adapter.ts`、`dda-store-search.ts`、`independent-recompute.py`、`verify-acceptance.mjs`、`freeze-release.mjs`、`spec.md`、`b-comparison-steps.md`）：

| 复核项 | 修复与验证 |
|---|---|
| 阻断 1（在途停止检查判别力） | 查店用例直接跟踪在途 Python 子进程 PID（避免孤儿漏检），先测同查询自然时长并设停止上限（自跑变异 A 时发现 control/2 与 450ms 阈值余量不足，v6 收紧为 `max(200, min(300, control/4))`、事件后总收口 ≤600ms，v7 进一步把父进程异常收口上限收紧到 150ms（守卫实测 41–42ms），并把慢夹具提至 60M 维表行/900k 计算行以增大自然时长余量）；撤回/到期/父进程异常退出要求子进程在远小于自然剩余时长内结束且调用被拒/无成功输出；同步哈希触发点移至第 10 次分块检查并断言中止发生在读完前；独立复算在途测试要求事件后 500ms 内 143 退出、stdout/stderr/输出/私有映射为空。修复期自测还发现并修复：查店 Python 子进程若在父进程死后才初始化守卫，会把已重挂的 ppid 当初始值——改为 guard JSON 携带 `parent_pid` 并让 Python 守卫比对。变异 A/D/E/F 在私有副本上的结果见 §8.4。 |
| 阻断 2（`--release-root` 绕过） | 删除该参数，桥接 core 与发布根固定取 `Path(__file__).resolve().parents[1]`；增加伪造/越权参数拒绝反例（`independent.release_root_override_rejected` 等）；release core 端点校验含 `independent`。 |
| 应修 1（EOF 关闭） | `process.ts` 增加 stdin `end`/`close` 的客户端关闭收口，与 `server.onclose` 共用末次全量摘要校验：成功写 `snapshot_final_verified` 后 exit 0，失败 `guard_stop` + exit 2；新增 EOF 反例。 |
| 应修 2（共享文件范围） | `spec.md` §3/§3.1 登记 DAPM 执行单点名的第 5 个共享逻辑文件 `packages/ao-mcp/src/upstream/dda-store-search.ts`（仅验收 guard env 存在时启动 Python 守卫并透传，错误不再回显命令源码）。 |
| 应修 3（B 对照步骤） | `verify-acceptance.mjs` 五桶比较纳入 `recall_rate` 与零分母 `null` 断言；`config/b-comparison-steps.md` 步骤 4 注明 AO `share=0` 且 `total_members=0` 时按未定义处理、不得写 0%，步骤 5 标明合成套件已含零分母桶与 `recall_rate` 对照断言。 |
| 应修 4（RED 证据） | 对 A/D/E/F 四个变异在私有发布副本上自跑红/绿记录，见 §8.4 与 `evidence-ar1-v7/mutations/`；同时补 `independent` 端点结构/摘要/可执行身份单测（`acceptance.test.ts` 10 项）。 |
| 复核建议（部分已关闭） | `validateReleaseBinding` 校验 `endpoints.independent`；新增 J12 表身份变化 e2e（同尺寸原位改字节 → `DRIFT` exit 2）；私有映射 0600/父目录 0700 与 `--release-root` 反例已落入脚本。 |

### 8.4 最终冻结与验证（v7）

- 候选 `openspec/changes/g03-wb-01-002-acceptance/candidate.sha256`：97 项，SHA-256 `81c45e50896b5080d435921330aa2f2424cd50ef9033323083a51f78852e6461`
- 发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v7`：`release-manifest.json` `bfbbbf6348f188f28664a33542e4e61434590c2735ef0caaff7f7fd8d0e15533`；`RELEASE.sha256` 文件摘要 `8e1f5fc86c166a2d00c3f6862dc752b046bce4bd16ee75823f186c89c4d1d486`（17794/17794）；四入口 upstream `ceae0d76…`、runtime `9b3f7540…`、preview `efd1fc79…`、independent `9d5b0387…`；构建/依赖指纹见 `evidence-ar1-v7/freeze-ar1-v7.json` 与 `verify-fingerprints.log`。
- 中间版本保留：v1（首版 A）、v2（ar1 FAIL）、v3–v6（内部预检迭代：阈值/夹具逐步收紧）发布与证据均在原目录，不覆盖不删除。
- 合成验收：`evidence-ar1-v7/acceptance-verification.json` **131/131 PASS**、`status=COMPLETED`；查店自然控制 2691ms/停止上限 300ms/事件后总收口上限 600ms/父进程异常上限 150ms，撤回子进程 31ms（总 208ms）、到期 70ms（总 207ms）、父进程异常 42ms；独立复算撤回/到期 66ms/52ms 内 143 退出且无输出/私有映射；同步哈希 `checks_count=10` 中途抛出 `ACCEPTANCE_REVOKED`/`ACCEPTANCE_PERMIT_EXPIRED`；J12 表身份变化 213ms `DRIFT` exit 2；EOF/SIGTERM 均写 `snapshot_final_verified` 后 exit 0；零分母/`recall_rate` 与伪造 `--release-root` 拒绝通过；五类选店用例 5/5。
- 模拟恢复：`evidence-ar1-v7/recovery-rehearsal.json` **27/27 PASS**；独立选店五用例 `store-selection-five-cases.json` 5/5 PASS；DAPM 反例 `store-counterexample-after.log` 为 `normal continued`、`io stopped`。
- 工程检查：`evidence-ar1-v7/engineering-ar1-v7.log`：typecheck/build PASS；vitest 78 文件通过/1 跳过、2081 passed/12 skipped；smoke、Python 边界 0 findings/compileall PASS。原日志第 117–129 行契约段是一次传错契约文件的 Traceback，已原样保留为失败证据；正确契约检查（DDA 公开契约 1.3.1）重跑 exit 0、`rejection_cases=20`，见 `evidence-ar1-v7/contract-ar1-v7-corrected.log`；ar1-r2 复核者亦独立重跑 PASS。
- 变异验证（v7 私有发布副本，每个变异均重冻后跑完整 131 项；`evidence-ar1-v7/mutations/summary.json`、各 `*.json`/日志）：
  | 变异 | 结果（131 项） | 关键失败与余量 |
  |---|---|---|
  | A 删除查店 Python 守卫线程 | **FAIL** 128/131（failed 3，击杀） | 查店在途撤回子进程 312ms > 300ms/总 2523ms > 600ms；到期 324ms > 300ms/总 2001ms > 600ms；父进程异常 161ms > 150ms |
  | D 删除父进程 ppid 检测 | **FAIL** 130/131（failed 1，击杀） | 父进程异常：150ms 上限到点时子进程仍存活（`child_alive_after=true`，实测自然查询 >150ms；守卫正常 42ms） |
  | E 删除 `sha256Stream` 分块 check | **FAIL** 129/131（failed 2，击杀） | 同步哈希撤回/到期均只到 `checks_count=6 < 10` 且未触发中止错误码 |
  | F 独立复算守卫线程不启动 | **FAIL** 130/131（failed 1，击杀） | 撤回在途 762ms > 500ms；到期由主线程步间检查 382ms 捕获仍计入对照（该变异已被撤回用例击杀） |
- 非作者独立复核（ar1-r2，`SDD·TDD 独立复核者`，派发轻量档、复核者按规则升全量档执行）：**PASS（无阻断项；应修 A 已由 PM 在回执前闭环，不需要重新冻结）**。报告 `review/independent-review-ar1-r2.md`，证据 `review/ar1-r2-evidence/`（74 文件 + `manifest.sha256`）；`review.md` 已更新。复核者独立复跑基线 131/131、恢复 27/27、工程门禁、DAPM 反例 `io stopped`，独立重复变异 A/D/E/F 分别 128/130/129/129 全部击杀，并独立核实冻结身份、候选源码重建 dist 指纹、硬边界与 v1/v2 旧证据未改。应修 A 的闭环保留原始失败日志 `engineering-ar1-v7.log` 并新增 `contract-ar1-v7-corrected.log`（契约 1.3.1、20 拒绝路径、exit 0）。
- 复核者非阻断建议与残余：变异 F 的过期用例由主线程步间检查 382ms 捕获（距 500ms 上限余量薄，整体已被撤回用例 762ms 击杀）；末次核验失败→exit 2 目前是探针证据；B 步骤标题/死参数 `--verify-package`、规格 AC-A7 原位改写/`§5.1` 悬空/§3 历史路径等仅作文档建议；`WindowGuard.parent_pid` 启动前父进程已退出的窄窗未覆盖；`result.md`/`receipt` 均如实披露。
- 边界：真实 002 包读取 0（声明＋旁证）；无有效许可/私钥；B 未启动/未占用；`~/.ao/releases/current` 不存在；18799 未操作；临时 run-root 与变异副本收尾清理；v1–v6 发布与失败证据保留；未提交/推送/切换。
