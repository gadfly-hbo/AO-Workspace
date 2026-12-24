# G03-WB-01 · 002 未激活日常只读候选非作者独立复核记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

## 第一轮（全量档）

- 结论：**FAIL**（不建议按当时候选 `27cc244b…` 通过）。复核者证据目录：`<HOME>/.ao/g03-wb-01-daily-candidate/review-f877703e/review-summary.json`。
- 阻断 B1：固定 Python 边界门禁失败；B2：上游三项无模型投影；B3：6 项变异逃逸（摘要钉、拒绝先于读数、通用库隔离、生产库守卫、预览地址、报告链接、备份属性检查）。
- 应修：陈旧一期跳过测试、初始 RED 未记录、发布差异缺新文件、静态拒绝/库隔离缺直接测试。
- 一般：review 先开库后过资格、smoke 注释、辅助工具记录、凭据副本、spec 元信息、资格证据 dist 身份、报告编号措辞、空库非空守卫。
- 首轮同时确认：工作树/发布/正式配置未改；dist 与发布指纹、17/17、64/64、20/20 与作者一致；未激活与 18799/current/软链保护通过。

## 返修

- 按 B1–B3/S1–S4 逐项修复并补直接反例、上游投影、生产守卫、无网络调用断言、报告链接严格地址、备份 ACL/mtime 检测、静态拒绝+快照在场测试、通用库路径同时注入隔离测试；补完整 65 段 source patch、固定 Python 三项检查、真实元数据+合成快照环境 gate 测试、凭据清理与规格元信息。
- 新候选：`candidate.sha256` 65 项，SHA-256 `b596752b365dc0e61725bb91e3746f3c1dc0e1a886085015e737a8a03c8f1e64`。
- 新发布：`g03-wb-01-daily-candidate-374ce11624ac`，manifest SHA-256 `8d2259b7c272e2615f5ba5aafc473d0fb09e4ca99052293fa170b07bf0b4ff08`；RELEASE SHA-256 `4bbebdd078e5421271db8744c5717b923340d96b5598ed86d3957166146d0031`；8,087 项；verify-fingerprints OK。

## 第二轮（轻量档）

- 结论：**PASS**（无阻断项，附 2 项应修与若干一般项）。复核证据：`<HOME>/.ao/g03-wb-01-daily-candidate/review-round2-r2a/review-round2-summary.json`。
- 首轮 B1–B3/S1–S4 全部复验通过：B2 上游/运行端错误路径 8/8 无泄漏；M1→资格脚本 17/18、M7b→71→65、M8→71→70、M9→vitest 失败、M10c 捕获 fetch 调用、M10d→71→69、M12a→21→17；S3 65 段补丁可在基线干净应用并逐字节还原 65 项。
- 应修 1：HMAC 守卫缺候选侧测试，已补单元断言；应修 2：证据/冻结顺序与 README 旧摘要，已修正并在最终冻结后重跑资格 18/18、直接 71/71、恢复 21/21，三套证据的 `release_manifest_sha256=8d2259b7…`、`release_sha256_file_digest=4bbebdd0…` 一致。
- 一般项处理：披露 WorkBuddy 窗口使用首轮前构建及第二轮差分重放证据；`recall-doa-gate` 交接根外路径断言不再冒充摘要测试（摘要由资格脚本专项覆盖）；spec 报告编号措辞统一为匿名参数哈希；记录 timings 来源文件与 9/9 gate 实测输出。空召回库非空守卫、宿主辅助工具强制禁用、共享缓存、供应商留存等仍列残留。

## 第三轮（终版摘要级轻量复核）

- 结论：**PASS**。复核证据：`<HOME>/.ao/g03-wb-01-daily-candidate/review-round3-r3b/review-round3-summary.json`。
- HMAC 守卫单测原样 11/11；去掉 HMAC 分支后 1 失败/10 通过，失败点正是新增断言；还原后 11/11。
- 终版冻结后三套证据均重跑且 manifest `8d2259b7…`、RELEASE `4bbebdd0…` 对齐；candidate 65/65、patch 65 段可还原、RELEASE 8087/8087、verify-fingerprints OK、current 不存在。
- 复核建议收口：更新 result 状态行；将 WorkBuddy 重放措辞改为“归一化预览端口与生成时间戳字段后一致”；刷新 Python 固定检查输出；`recall-model-projection.ts` 末尾空白警告为一般项，未改代码。
- 独立复核最终状态：第一轮 FAIL（问题已修复）→ 第二轮 PASS（2 项应修已修复）→ 第三轮 PASS。无新增阻断项。

## 定向返修 r2 · 复核暂停记录（2026-12-21）

- 第一位 r2 复核者仅返回“未完成”（无 tool uses），未形成结论；重派正式复核者后，用户要求暂停，已停止。
- 停止前复核者在 `<HOME>/.ao/g03-wb-01-daily-candidate/review-r2b-d9737866-20261221/` 完成资格 18/18、直接 79/79、恢复 25/25 复跑，并写预期矩阵骨架；变异测试与最终矩阵未完成，最终 verdict **NOT_DECIDED**。
- 宿主 WorkBuddy 窗口因日常主进程 PID 8804 未退出而 `NOT_RUN`，不得据此宣称宿主强制边界通过。
- 宿主补证已于恢复后完成：`wb-boundary-r2` 5 轮与 `wb-compaction-r2` 1 次 `/compact`，使用 r2 固定 dist（a12423f4…）。证据包括无 Skill 注入、沙箱区内允许/区外拒绝、Bash 命令拒绝、随机别名、present_files 回环报告、压缩摘要无禁止字段、共享缓存句柄与正式配置恢复。
- 后续重新派正式独立复核者完成变异与最终矩阵；当前不能由宿主证据直接替代非作者最终 verdict。

## 定向返修 r2 · 独立复核 FAIL 后的恢复与宿主补修

- 独立最终复核结论 FAIL：恢复侧“先删除后复制”与“去掉错误回滚”均未被原测试捕获，故障注入在函数入口；其他实现、宿主、静态与交付项通过。
- 修复：复制失败注入下移至实际 cp 调用；新增 rename 失败回滚与预览退出兜底；补 delete-first RED（目标丢失/预览端口随后释放）。正确实现现为 27/27。
- 宿主补修：`enabledPlugins=false` 与解释器前缀收紧后，MCP 正常，通用 node/curl/cat 均被命令安全拒绝；但内置 weixinpay 仍被 WorkBuddy 恢复启动。工作区/identity 路径仍固定注入，作为真实处理前宿主阻断项保留，不把 Skill-free 误写成全路径已隔离。
- 宿主汇总脚本已纳入候选 scripts/summarize-workbuddy-boundary.py，delete-first RED 存于 evidence/recovery-delete-first-red.log；待终版独立复核。

## 定向返修 r2 · 非作者独立复核结论

- 最终独立复核：**PASS**（实现/合成/恢复通过；宿主真实处理前阻断仍在且如实保留）。首轮独立复核发现恢复测试强度 FAIL → 修复 → 终版全量复核通过。
- 复验：资格 18/18、直接 79/79、恢复 27/27（终版 r2 发布）；delete-first 变异 exit 1 且目标丢失，去 rename 回滚 exit 1 且原目录未还原，带 exit 守卫崩溃后端口释放；实现侧 4 项变异均被对应断言捕获。
- 宿主：随机别名、无 Skill 注入、区内允许/区外拒绝、通用 node/curl/cat 拒绝、present_files 仅回环报告、/compact 摘要无禁字段均有原始 transcript 重算；宿主仍注入 workspace/identity 路径、恢复内置插件并默认开启 claw webhook，`extraAllowWrite` 14 项路径经哨兵实测仍被有序拒绝规则拒绝。真实处理前阻断未解除，替代方案为宿主过滤/禁用策略、无注入 Headless 宿主或用户明确接受元数据风险。
- 收口建议处理：更新 spec/result 报告别名与 r1/r2 版本标识；补候选内压缩/策略汇总脚本；恢复失败标签化；verify-synthetic 支持隔离 run-root；补 extraAllowWrite/claw 与只读标记证据；清理空 workspace 目录。最终候选 73 项（`8541725e…`）、发布 manifest `e6f822a8…`、RELEASE `88b2d7a8…`。

## 定向返修 r2 · 摘要级复核与最后修复

- 摘要级独立复核 FAIL：`summarize-workbuddy-compaction.py` 新增字面量 `Domain-Data-Assets` 触发固定边界门禁；result 旧报告编号定义残留。
- 已修复：压缩汇总脚本改为不含 DDA 目录字面量；result 两处报告编号定义统一随机别名；恢复 rename 失败检查改为带标签 `TARGET_DIR_DELETED/PREVIOUS_RESTORED`；新冻结候选 73 项（`3707ff90cb4d…`）、发布 manifest `afc50a9a22…`、RELEASE `fb76b915f8…`。
- 终版摘要：资格 18/18、直接 79/79、恢复 27/27，三套证据 manifest/RELEASE 摘要对齐；固定 Python 三项 PASS（边界 0 违规）；留待终版全量复核确认。

## 定向返修 r2 · 全量复核 PASS 与收尾修复

- 全量档独立复核：**PASS**（无阻断；6 项应修与建议）。独立复跑 18/18、79/79、27/27、全量 vitest 2069/12、smoke、Python 三项；变异全部捕获；宿主证据重算一致且真实阻断如实保留。
- 收尾修复：恢复脚本默认发布改 r2、退出守卫改真实 listener 断言、verify-synthetic 同文件 check 改用空 generic 并校验期望拒绝原因、policy 汇总脚本去硬编码并支持独立 out-dir、清理隔离插件/二进制缓存约 3.0GB 与临时日志/空工作区；最终冻结候选 73 项（经最终摘要级复核的版本见下一节）。
- 终版证据：资格 18/18、直接 79/79、恢复 27/27，三份 manifest/RELEASE 摘要一致；固定 Python 三项 PASS。

## 定向返修 r2 · 收尾摘要级确认前状态

- 摘要级复核 PASS 后剩 1 项应修：policy 汇总脚本把 JSON 字符串参数当 dict，写探针存在性恒 False。已用 `json.loads` 解析参数，并以实际 `enabledPlugins`/插件进程计算 forced_disable 等字段；重跑 host/extra 摘要确认 write_created=False、denied=True、enabledPlugins 被恢复、forced_disable=False。
- 清理：隔离插件/二进制缓存与临时日志/空工作区共释放约 3.0GB；保留脱敏证据、transcript、配置快照与哨兵。
- 最终冻结：候选 73 项 `78b87e9e765e…`、manifest `a658ec7d10bb…`、RELEASE `a2998b1a6fd8…`；资格 18/18、直接 79/79（一次瞬时失败后重试 79/79、四报告 GET 200）、恢复 27/27，三套证据 manifest/RELEASE 对齐；Python 三项 PASS。最终摘要级独立复核 PASS（review-r2-final3-f877-20261221f/summary.json，候选 78b87e9e…）。
