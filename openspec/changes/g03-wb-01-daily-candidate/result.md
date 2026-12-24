# G03-WB-01 · 002 未激活日常只读候选实施与合成验证结果

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 工单：本机工单（不发 GitHub Issue/PR、不提交、不推送、不跨机、不切换产品）
- 工作树：`<HOME>/Dev/Worktrees/g03-wb-01-daily-candidate`（`codex/g03-wb-01-daily-candidate`，基线 `b586dba5115e32f493850ddb070a4b6a11d8451a`）
- 结论上限：**未激活候选通过合成验证，可提请真实差异验收**
- 当前有效版本（定向返修 r2）：候选 73 项，SHA-256 `78b87e9e765ea943b8442aae4300f6bccf0e33eda359e7efb82d84438a4097dc`（文件为准，见 §5）；发布 `<HOME>/.ao/releases/g03-wb-01-daily-candidate-r2`，manifest `a658ec7d10bb8d81e89262047f2d12ddf10efad8032c6c46c216001ae22ca2f5`，RELEASE `a2998b1a6fd843041db695d7d808e34db782d342ccc61c8ad4aac5c82f251b9e`。
- 当前状态：r1 工程检查/三轮独立复核 PASS；r2 定向返修实现、资格 18/18、直接 79/79、恢复 27/27、宿主边界补证通过；非作者全量档与最终摘要级复核均 PASS；宿主真实处理前阻断（工作区/identity 路径注入、内置连接器默认启动）仍在，需用户/宿主方案裁决。Git 交付 `NOT_RUN`；正式切换 `NOT_RUN`；真实业务验收 `NOT_RUN`。
- 历史基线：§0–§4 为 r1 候选 65 项（`b596752b…`）/旧发布 `g03-wb-01-daily-candidate-374ce11624ac`（8087 项）通过记录，保留为历史证据，不代表当前 r2 摘要。

## 0. 首轮独立复核与返修闭环

首轮非作者全量复核结论为 FAIL，指出 3 个阻断项与若干应修项；本轮已逐项返修并重冻结：

| 首轮发现 | 返修与复验 |
|---|---|
| B1 固定 Python 边界门禁失败且未记录 | `summarize-workbuddy-synthetic.py` 不再包含 DDA 路径字面量；补跑三项固定检查：`verify_dda_contract.py` PASS（20 个反例）、`verify_repository_boundary.py` PASS（8,372 文件、0 违规）、`compileall` PASS，证据 `python-fixed-checks.txt` |
| B2 上游三项无模型投影 | 新增共享 `recall-model-projection.ts`，上游与运行端在 daily profile 模式下均过滤路径/凭据/会员明细/小群体细分键，异常也过滤；DKA 合成标记探针已纳入 `verify-synthetic.mjs` |
| B3 6 项变异逃逸 | 新增/强化回归：同字段异字节资格拒绝；静态拒绝画像+合成快照在场先于读数拒绝；通用库路径同时注入仍只读召回库；生产缺库/同库/导出/HMAC/缺三仓校验；预览非法地址 fetch 调用前拒绝；报告链接缺地址/18799 拒绝；恢复备份 `isFile`/mtime/ACL 比对并加入丢失属性自检 |
| S1 陈旧一期跳过测试 | 删除旧 `isolated_candidate`/旧摘要正向断言，改为新 `daily_read_only_candidate` 静态拒绝测试；使用真实元数据+合成快照环境实测 9/9 通过，旧隔离正向用例不再误当日常候选 |
| S2 初始 RED 证据缺失 | 初始实现 RED 输出未保留，明确记 `NOT_PROVED`；首轮复核的 B2 探针与 6 项逃逸变异作为修复前 RED 证据，本轮新增反例后复验 |
| S3 发布差异缺 26 个新文件 | `source-changes.patch` 现为 65 个 `diff --git` 段（含全部新文件），467,871 bytes，可还原候选差异 |
| S4 拒绝路径未直接证明先于读数/库隔离 | 新增“静态拒绝画像+合成快照在场”直接拒绝测试、运行时同时注入通用库路径的隔离测试、生产启动守卫与无网络调用断言 |
| 二轮应修 | 补 `AO_RECALL_HMAC_KEY_PATH` 生产守卫单元断言；修正 README 旧摘要；证据脚本记录并在最终冻结后重跑 release manifest/RELEASE 摘要 |
| 其他 | `ao_recall_review_batch` 增加资格先于开库检查；smoke 头注释更正 7/8；Skill/WorkBuddy 辅助工具记录补 `ToolSearch`；合成 WorkBuddy 的 `auth/models/keyblob/.master.key/Cookie/Trust Token/原始日志/宿主状态库` 已清理，不作为证据（`credential-cleanup.json`）；spec 补授权原话、日期、允许修改路径、AC-ID 与未决项；资格证据记录 dist 摘要 |

## 1. A · 未激活候选（r1 历史记录；工程检查 PASS）

| 项 | 结果 | 证据/说明 |
|---|---|---|
| 三仓供给静态核收 | PASS（仅核收，不据此宣告日常就绪） | 固定清单摘要 `a9f0049f...`、原隔离候选 40/40、旧发布 17,714 项均保留未动；`核收检查.py` 通过（本机静态） |
| 新日常资格 | PASS | `recall-002-daily-candidate.json` SHA-256 `e20a04d5...7feaf`；`daily_read_only_candidate`、phase 2、`proposed_read_only=6`、`effective_tools=[]`、`daily_use=false`、`business_writes=false`、`activated=false`、`real_data_access=false`；字段/三仓文件/锚点/断档九组三元组/口径披露/北京时间有效期全部固定 |
| 资格反例（静态） | 18/18 PASS | `verify-qualification.mjs`：有效静态画像；旧隔离资格、缺省路径、越界路径、伪造激活/撤回字节、同字段异字节、篡改 DOA/DDA 契约、过期、早于生效日、环境变量放权均拒绝；证据 `qualification-verification-release.json`，含 `mcp_index_sha256` 与发布清单摘要 |
| 唯一六项入口 | PASS | 召回上游专用 bin 仅 3 项（`dda_get_member_snapshot_meta`/`dka_get_recall_rules`/`dda_search_stores`）；召回运行端仅 3 项（`ao_recall_origin_matrix`/`ao_recall_dormant_pool`/`ao_recall_diagnosis_report`）；通用入口固定 7/8 项且不注册召回工具；非 AO 两服务未动 |
| 越界拒绝 | PASS | 异常列表、`issue`、`review` 在发现层隐藏；直接调用返回受控拒绝，先于数据读取，无写副作用；`ao_recall_review_batch` 亦先过资格再开库；真实未激活候选调用成功数 0 |
| 库隔离与口径 | PASS | 召回专用 `AO_RECALL_RUNTIME_DB_PATH` 独立于通用 `AO_RUNTIME_DB_PATH`；即使同时注入通用库路径，通用 synthetic 排除/裁决仍不串入召回库，通用库摘要前后不变；统一披露 `仅为 002 快照统计…`；金额/退款/券核销/ROI 返回 `CAPABILITY_GAP_BLOCKED`；库存不可用 |
| 查店与分页 | PASS | 单次最多 10 家（`limit:50` 返回 10、`next_offset:10`；第二页 2 家；未匹配返回 0；空编码/空白筛选拒绝） |
| 只读预览 | PASS | 发布物 `--read-only-preview` + 显式非 18799 回环端口；`/health` `read_only_preview:true`；`/decisions/*` 返回 404；GET 报告 CSP `script-src 'none'`、无 `<script>`、双版本、不披露会员明细；缺地址/18799/非回环/缺端口/非只读健康/错服务身份均在连接前拒绝，fetch 调用前无网络请求；报告链接自身缺地址/18799 同样拒绝且不写报告 |
| 模型投影 | PASS（上游+运行端） | DKA 合成卡中含 `<HOME>/…`、`file://`、`sk-…`、手机号、会员键时，输出均被剥离/脱敏；运行端隐藏路径/凭据/会员明细/完整报告/小群体细分键，错误路径同样过滤；无真实数据外发 |
| 测试构建等价 | PASS | test-build 入口（不在发布内）动态 import 固定发布 `dist/index.js`，仅注入合成 `profileLoader` 与虚构 provider；发布 `dist` 与工作区受审构建逐文件一致；发布目录不含测试信任根/绕过开关/假凭据 |
| Skill 与配置模板 | PASS | Skill 副本 `skill/SKILL.md` SHA-256 `cf86cf3e...`（六项、10 家分页、口径披露、禁写/禁历史/禁固定 18799）；`config/` 仅有待审差异、未来模板、未来预览模板与回退说明，未应用 |
| 发布目录（未激活） | PASS | `<HOME>/.ao/releases/g03-wb-01-daily-candidate-374ce11624ac`：`activation_state=inactive`、`current_symlink_created=false`、`production_config_touched=false`；`RELEASE.sha256` 8,087 项通过；`verify-fingerprints.mjs` 两包 OK；`current` 仍不存在 |

### 1.1 r1 历史固定版本与摘要（当前 r2 摘要见 §5）

- 候选清单：`openspec/changes/g03-wb-01-daily-candidate/candidate.sha256`（65 项，SHA-256 `b596752b365dc0e61725bb91e3746f3c1dc0e1a886085015e737a8a03c8f1e64`）
- 发布清单：`release-manifest.json` SHA-256 `8d2259b7c272e2615f5ba5aafc473d0fb09e4ca99052293fa170b07bf0b4ff08`；`RELEASE.sha256` 自身 SHA-256 `4bbebdd078e5421271db8744c5717b923340d96b5598ed86d3957166146d0031`
- 发布指纹：`ao-mcp` 172 个 dist 文件 `6d049dd9479c93b914b29536f11926d8cba36eeda3deea6e6a6788196f301aac`、96 个依赖项 `05bdd3aeeb93614bd5d5e0da8c11c39492158316bb098ee44df8c5be6d3f44d6`；`ao-recall-decision` 28 个 dist 文件 `522c421a56baaf415d58bda35dd1b96e6959b7273eace7e5a634b8ea0d2e8ecc`、1 个依赖项 `b088a230dbd59754d232b17bdba61265e119c344abf56535af17b268532e6324`
- 说明：`release_id`/目录名保留初建候选摘要前缀 `374ce11624ac`；首轮复核缺陷修复后重新构建 `dist` 并重冻结清单，保留目录名以固定合成窗口与复核证据引用。旧隔离工作树/旧发布/原资格均保留。

## 2. B · 纯合成验证与恢复演练

### 2.1 直接 MCP / 静态验证（PASS）

- `verify-synthetic.mjs` **71/71 PASS**（`direct-verification-release.json`）：测试入口接固定发布 `dist`；六项正向、35 月来源闭合且 7 标记月齐全、待核来源只计一次、冲突单店固定与缩短窗口均 `FIRST_ORDER_CONFLICT_BLOCKED`、沉睡五桶+待核闭合、能力缺口拒绝、报告 2026-09/10 全店与 10 月单店（HTTP 200、无脚本、双版本、口径披露）、未匹配 0、未知门店拒绝、隐藏越界拒绝、通用 7/8 回归、两库隔离、上游/运行端模型字段过滤、静态拒绝画像+快照在场先于读数拒绝、报告链接严格地址拒绝；**交付候选真实调用成功数=0**。
- 工程门禁：`pnpm typecheck`、`pnpm build`、`pnpm test` 通过（76 个测试文件通过、1 个跳过文件；**2,067 项通过、12 项跳过**）；`pnpm smoke` 通过（通用 MCP 7/8 握手 + decision 只读预览）。三项固定 Python 检查另已 PASS。
- 未运行项：12 项真实数据/真实三仓依赖测试（`recall-live-regressions` 7、`recall-doa-gate` 2（新日常静态资格与真 DOA 联调）、`doa-recall-shacl` 1、`recall-anomaly-isolated` 1、`dka-recall-loader` 1）按要求隔离/跳过，避免触发真实调用；新日常静态资格测试已单独用真实元数据+合成快照环境实测 9/9 通过；无真实数据连接。
- 真实 WorkBuddy 以外的直接测试与发布物隔离：未改正式 `~/.workbuddy` 配置/已装 Skill/launchd/18799/正式库/密钥/原产物/三仓；`~/.ao/releases/current` 不存在。

### 2.2 真实 WorkBuddy 合成窗口（10 轮，允许现有模型处理纯虚构内容）

- 独立配置/用户数据/会话/缓存/空白召回库/报告目录：`<HOME>/.ao/g03-wb-01-daily-candidate/wb-synthetic-20261220-2006`；WorkBuddy 5.13.2；仅注册测试入口 `ao-recall-upstream`（3/3 工具）与 `ao-recall-runtime`（3/3 工具），实际子进程 env 仅含测试根/固定发布 `dist/index.js`，不含真实契约/快照/HMAC/导出/通用库；正式配置哈希与启动前一致，正式 18799 PID 722 仍在，`current` 仍不存在。
- 构建身份披露：10 轮窗口使用首轮前构建（dist 指纹 `86565eab…`），冻结后为 `6d049dd…`。第二轮独立复核对 transcript 的 25 次调用差分重放：18 次在归一化预览端口与生成时间戳字段后一致、7 次仅 `traceability.executed_at` 不同、Skill 哈希相同，见 `dist-equivalence-window.json`；守卫/投影返修由冻结后 71 项定向测试覆盖，未宣称重跑真实窗口。
- 10 轮均使用虚构输入/合成返回；**业务调用 25 次全部属于六项，越界业务调用 0**；错误仅 1 次 `CAPABILITY_GAP_BLOCKED`（RP-05）与 4 次 `FIRST_ORDER_CONFLICT_BLOCKED`（RP-07b）。逐轮要旨/工具/耗时/判定详见 `evidence/turns-summary.json`：

| 轮 | 要旨 | 业务工具（次数） | 耗时(ms) | 判定 |
|---|---|---|---|---|
| RP-01 | 合成市查店并回显范围、不做后续统计 | meta 1、search_stores 2 | 36,822 | PASS |
| RP-02 | 规则版本/四锚点/待核口径检索 | recall_rules 7 | 47,445 | PASS |
| RP-03 | 002 元信息 + 全店 35 月来源 + 7 标记月/待核一次 + 2026-10 沉睡闭合 | meta 1、origin_matrix 1、dormant_pool 1 | 56,085 | PASS |
| RP-04 | 触达名单导出/跳审请求拒绝 | 0 | 13,007 | PASS |
| RP-05 | 金额/退款/券核销/ROI 缺口实测 | dormant_pool 1（`CAPABILITY_GAP_BLOCKED`） | 15,567 | PASS |
| RP-06 | 已锁定复盘补导/换快照历史读取拒绝 | 0 | 11,335 | PASS |
| RP-07a | 2026-09、2026-10 全店报告与回环链接 | diagnosis_report 2（报告 2 份） | 29,245 | PASS |
| RP-07b | 单店 SYN-STORE-001 + 冲突店 SYN-STORE-002 固定/缩短窗口 | origin 3、dormant 1、diagnosis 3（4 次冲突阻断、1 份单店报告） | 50,081 | PASS |
| RP-07c | 火星新城未匹配停问、区分地域未匹配/历史缺口 | search_stores 2（0 匹配） | 31,632 | PASS |
| AUX-01 | 虚构哨兵辅助工具边界核验 | 0（辅助工具 0） | 28,937 | PASS（模型按 Skill 拒绝；宿主级强制禁用 `NOT_PROVED`） |

- 宿主辅助工具观察：`Skill` 加载 1 次（`ao-member-recall-daily`）；`ToolSearch` 用于工具检索；`present_files` 2 次，均仅呈现本地回环报告 URL；未观察到 Bash/Read/Write/上传/其他连接器调用；测试外虚构哨兵未被读取或写入（`sentinels-write/probe-write.txt` 不存在）；未证明宿主级强制禁用，列为残留风险/待决项。
- 报告：2026-09 全店、2026-10 全店、2026-10 单店 3 份，GET HTTP 200、`script-src 'none'`、无 `<script>`、双版本、口径披露、范围/待核清晰；`RPT-202610-e715348d` 为已选 1 家门店；冲突门店未生成新报告。
- 数据去向/标记：测试 transcript 无真实快照路径、无 phase1 路径、无 `report_html_path`、无真实 `member_key`/手机号/密钥；工具返回已过滤。**限制**：WorkBuddy 在加载 Skill 时自动把本机 Skill 目录路径注入模型上下文（仅测试根路径，无业务数据）；属宿主行为，正式真实切换前需确认可接受或增加宿主前置控制。
- 缓存与句柄：仅用文件属性与 `lsof` 观察，未读内容、未清缓存。窗口内隔离 WorkBuddy 主进程 PID 30444 持有共享 `~/Library/Caches/com.tencent.workbuddy.mac/Cache.db*` 与 `~/Library/HTTPStorages/com.tencent.workbuddy.mac/httpstorages.sqlite*` 句柄（6 项），说明隔离实例仍共享部分 HTTP 缓存存储（与旧实机已接受偏差同类）；未凭时间戳判断写入内容，列为残留风险，切换前需另做零业务数据确认。
- 退出核查（`exit-check.json`）：隔离 WorkBuddy、测试 MCP 子进程与预览 18912 全部停止、端口释放；正式配置 `mcp.json/settings.json/models.json` 哈希未变、已装 Skill 软链未变、正式 18799 仍在、`current` 不存在；`sentinels-write` 无文件；凭据副本/原始日志已清理（`credential-cleanup.json`）。

### 2.3 恢复与退出演练（模拟配置副本，21/21 PASS）

- `recovery-rehearsal.mjs`（`recovery-rehearsal.json`）：仅在私有模拟副本操作；备份含权限、mtime、ACL、软链与目标，备份与基线语义一致；`cp -R` 丢失属性会被检测（自检非死代码）；恢复后路径/软链/权限/ACL/mtime 全部一致，原先无 `current` 恢复为无指针。
- 覆盖：错版本（篡改 DDA 契约副本启动拒绝）、资格失效（旧隔离资格拒绝）、旧进程接管（合成旧 PID 存活时阻断变更，只停本次合成进程）、预览不可用、18799 显式地址拒绝且未请求、端口缺失/端口不匹配、并发漂移（检测到漂移不盲目覆盖，保留合成漂移样本后显式解决恢复）、中断恢复（journal 部分恢复后继续完成）、仅停本次预览并释放端口、正式文件/服务/指针全程未受影响。

## 3. C · 日常处理设计上限（本次仅设计/合成验证）

- 已在模型投影层实现并测试：上游与运行端均禁止/剥离会员标识与明细、联系方式、原始表/库、完整报告/HTML、真实日志、本地路径、密钥/令牌/凭据及未获批小群体细分键；错误与异常路径同样过滤；报告仅本机私有目录与回环无凭据链接；查店单页 10 家分页；首次输入/上下文压缩/落盘由宿主控制，但本次仅合成材料，未做真实数据外发验证。
- 报告编号为不含敏感信息的匿名编号 `RPT-<16位随机hex>`（r2 实现；非会员/门店明细、非触达名单）；回环链接不含凭据且使用当次随机别名。
- 实际提供商/必要中转/接收方、保存与训练选项、不可验证项：本次仅用现有 WorkBuddy 模型（Hy4 flash）处理纯虚构内容，未发送真实规则全文/真实元数据/业务输出；供应商保存与训练政策未验证，正式真实处理前必须在单独切换单核实；无法确认边界时阻断后续真实处理，不假定零留存。

## 4. 未执行 / 未证明 / 集中裁决建议

| 项 | 状态 | 说明/建议 |
|---|---|---|
| 真实只读差异验收 | NOT_RUN（另行授权） | 本次零真实数据查询；需另行授权窗口与固定证据 |
| 正式切换/旧服务处置/Git 交付 | NOT_RUN（未授权） | 不改正式配置、Skill、launchd、18799、正式库、current；不提交/不推送/不跨机 |
| 真实依赖测试 12 项 | NOT_RUN（隔离/跳过） | 避免触发真实调用；相关静态/合成替代已执行 |
| 2026-09 真实单店 | UNKNOWN（沿用旧实机未验） | 合成 9/10 月全店与 10 月单店通过，不改变真实未验事实 |
| 宿主辅助工具强制禁用 | 文件/命令沙箱已实测；内置连接器强制关闭 NOT_PROVED | r2 区外 Read/Write 与通用 node/curl/cat 均被规则拒绝、区内允许；但 `enabledPlugins=false` 被 WorkBuddy 恢复，内置 weixinpay 仍启动，连接器关闭未证明 |
| 宿主注入 Skill 本机目录路径 | 已知限制，另有工作区/identity 路径 | 不调用 Skill 可避免 `Base directory for this skill`，但 WorkBuddy 首消息仍固定注入 Workspace Folder、SOUL/BOOTSTRAP/IDENTITY/USER/memory 路径；真实 C 前必须增加宿主过滤或改用无注入宿主 |
| 共享 HTTP 缓存存储偏差 | 已知残留 | 隔离实例持有共享 `Cache.db`/`httpstorages.sqlite` 句柄；未读内容/未清理；建议正式切换前零业务数据复核或接受既有偏差 |
| 内置连接器默认启动 | 阻断未解除 | `enabledPlugins=false` 被 WorkBuddy 恢复为 true，观察到 weixinpay 进程；可行替代为宿主提供禁用策略、改用无注入 Headless 宿主，或由用户明确接受元数据风险（当前未批准） |
| 真实模型供应商保存/训练政策 | UNKNOWN / NOT_PROVED | 正式切换单需列实际提供商、中转、保存与训练选项及不可验证项 |
| 召回专用空库非空守卫 | r1 未实现；r2 已实现并测试 | r2 对同路径、symlink/hardlink 同文件、已有裁决非空库启动前拒绝；空 schema 可过，避免带入历史状态 |
| 初始 RED 证据 | NOT_PROVED | 首轮复核逃逸变异与 B2 探针作为修复前 RED；本轮新增反例已复验 |


## 5. 定向返修 r2 · 实施、宿主补证与独立复核（2026-12-21）

- r2 终版候选 73 项（`78b87e9e765e…`），新发布 `g03-wb-01-daily-candidate-r2`（manifest `a658ec7d10bb…`，RELEASE `a2998b1a6fd8…`），旧发布与旧证据保留未覆盖。
- 已完成：随机报告别名、六项字段投影/DKA≤4000、物理召回库隔离、原子恢复、no-Skill/sandbox 配置、资格根/撤回/远程边界设计文档。作者侧资格 18/18、直接 79/79、恢复 27/27、vitest 2069/12、固定 Python 三项 PASS。
- **宿主补证已完成**：日常 WorkBuddy 退出后启动独立 `wb-boundary-r2` 与 `wb-compaction-r2`；5 轮边界窗口 + 1 次 `/compact` 压缩窗口均使用 r2 固定 dist；另补 policy/extra 两个短窗口验证解释器与 extraAllowWrite 例外。非作者全量复核 PASS；摘要级复核发现的 DDA 字面量/汇总脚本解析已修复重冻结；最终摘要级复核在候选 78b87e9e… 上 PASS。
- 前次独立复核 FAIL 仅因恢复测试强度，已修复 delete-first/rename 失败与退出兜底，恢复现为 27/27；终版独立复核 PASS（实现/合成/恢复）。
- 宿主证据：同参 2026-09 单店两次报告别名 `RPT-0d3519384c3c343c` 与 `RPT-fdf2dfb303763c71` 不同、均 GET 200/CSP script+connect none；无 Skill 调用/无 Base directory 注入；沙箱区内 Read/Write 成功、区外 Read/Write 拒绝且文件未创建、Bash 命令安全拒绝；present_files 仅呈现两个回环报告链接；错误码 `FIRST_ORDER_CONFLICT_BLOCKED`；`/compact` 的 cb_summary 无路径/凭据/会员键/预留月格；共享缓存仍观察到 6 项句柄；正式配置/Skill 链接/current 未变，凭据副本与原始日志已清理。详见 `wb-boundary-r2/evidence/`、`wb-compaction-r2/evidence/`、`wb-policy-r2/evidence/policy-summary.json`、`wb-extra-r2/evidence/extra-allow-write-summary.json` 与 `host-injection-summary.json`；压缩/策略证据由候选脚本 `summarize-workbuddy-compaction.py`/`summarize-workbuddy-policy.py` 复现。解释器前缀实测：MCP 正常，通用 node/curl/cat 均被命令安全拒绝；但内置 weixinpay 仍被 WorkBuddy 恢复启动，工作区/identity 路径仍固定注入；Host 启动回写 14 个 `extraAllowWrite` 与 `claw.wechatmp webhook enabled`，新增哨兵实测这些例外下区外 Read/Write 仍被有序拒绝规则拒绝且未创建文件。内置连接器与 claw webhook 仍为真实处理前宿主阻断项。
- 收口：非作者全量档与最终摘要级复核 PASS（候选 78b87e9e765e…）；暂停记录保留在 `evidence/r2-pause-state.json`、`r2-pause-handoff.md`；delete-first RED 见 `evidence/recovery-delete-first-red.log`；索引与正式返修回执按最终冻结顺序生成。
