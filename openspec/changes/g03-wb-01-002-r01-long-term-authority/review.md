# Review · G03-WB-01/002-R01 非作者独立复核记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

## 第 1 轮（全量档 · 非作者独立复核）— 结论：FAIL

- **复核对象**：r1 候选 `candidate-r01.sha256`（208 项，SHA-256 `9054f574bea1aa60c83969dda1c940c96eeaf3a8abe62f3f8ebe9dbcded30c71`）与 r1 未激活发布 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term`（`build_digest f27396958d251d8cc22de77c5dd9e6764e954fd157c31cde59607ce3a959875b`）。
- **复核者**：`SDD·TDD 独立复核者`（非作者子代理，全量档含 `/tmp` 副本还原修前代码验证与变异测试）。复核结束自报临时目录 `<TMP>/r01-review.QilpTY` 已删除，工作树、`.git`、v11 与 r1 发布零改动。
- **复核原报告全文（逐字归档，未删改）**：[evidence/independent-review-r1.md](evidence/independent-review-r1.md)。
- **结论摘要**：无阻断级安全缺陷；产品代码经复核者 40+ 条正反例行为正确；因 6 项应修判 FAIL：F1 签发辅助脚本导入 v11 core 必崩且 `--state-path` 漏必填；F2 说明未指明 `document_kind` 且 `release-lock` 模板不可直接落盘；F3 四处反例因错误原因通过（M8/M8b/M8c/M10 逃逸）；F4 active 账本写入先于来源/排除校验；F5 五处守卫无测试（M3a/M3b/M9/M11a/M11b/M16 逃逸）；F6 `result.md` 计数/模板/后补 RED 表述失实。另 S1–S5 建议。复核者独立确认：r1 的 10 个测试在还原 v11 代码后全部修前失败；受影响回归中的 4 个失败在还原前代码同位置失败（既有问题非本单引起）。
- **作者返修**：按第 1 轮报告全部返修（F1–F6、S1–S3 代码/脚本/模板/文档修正，S4 如实披露记录，S5 残留清理确认），另冻 **r2** 候选与发布（r1 原样保留只读）。逐项对照见 `result.md` §8。

## 第 2 轮（全量档 · 非作者独立复核，针对 r2 冻结件）— 结论：FAIL（0 阻断 / 2 应修 / 4 建议）

- **对象**：r2 候选 `candidate-r01-r2.sha256`（209 项，SHA-256 `17410d51c47baadce501ca7d5abc1e0ab34e7ae9fdbf4a02b0120674019db566`）与 r2 发布 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r2`（`build_digest 0ccabb4e61b9d128d076a8110e10e3d4b2d595b99f8c0bc2bf51c076d60f89ab`，`RELEASE.sha256` 文件 SHA-256 `940ec23bb0e483cc8ac609b752acebbae38e415aeb13e782cf586131f59506d0`）。
- **过程**：首次派正式「SDD·TDD 独立复核者」（全量档）于 16:44 启动，运行 11 分钟后于 16:55 因 429 五小时额度上限中断（错误原文：`inference.remoteChat.stream failed (429): 已达到 5 小时的使用上限`），未产出报告；按规则改派「SDD·TDD 独立复核者（替代）」两次接续（第一位 16:57–17:12 实测后暂停、第二位接续至 17:4x 完成）。全部复核工作目录 `<TMP>/r01-r2-review-8RaAjL`，全程只读、无 git 写操作；前任基线快照与中间件已供主会话核对归档。
- **复核原报告全文（逐字归档，未删改）**：[evidence/independent-review-r2.md](evidence/independent-review-r2.md)（389 行）。
- **结论摘要**：**FAIL**（0 阻断 / 2 应修 / 4 建议）。独立确证：F1/F2/F4 闭环（自制 35 项签发走查全 PASS）、S1/S2/S5 闭环、S2 收敛符合工单与 AC3、RED 12/12 真实（独立还原 14 文件至 v11 候选精确 SHA 后 12/12 失败、还原后 12/12 通过）、AC1/AC2/AC3/AC4/AC6/AC7/AC8 PASS、候选 209/209、r2 发布 17,868/17,868、v11 17,865/17,865、三发布目录文件级 mtime+size 零漂移、`current` 不存在；产品行为无越权缺陷。判 FAIL 的两项应修：
  - **N1**：`server-long-term.test.ts:258` S3 反例 `effective_at='2027-02-01'` 晚于测试时钟 `2026-12-24T11:12`，窄店码资格不可加载 → 409 由「撤回状态未生效」而非门店范围守卫满足（首轮 F3+F5 同类复现）；`MS3_server_scope_dropped` Survive；端点级实证：该变异下 `POST /api/decisions/:ticket/decide`（未传 `currentDailyBinding`，无内核兜底）返回 HTTP 200 approved。
  - **N2**：`recall-delivery.ts:588` R01 改动（stored→current 门店范围）无测试，追加变异 `ALT2_M11c_delivery_pack_scope_dropped` Survive；`result.md` §8-F5「导出与交付按当前门店范围」覆盖声明超出实证。
  - 建议 N3–N6：MCP 层冗余范围/外部知识守卫文档说明、`affected-regression` 旧计数注记、切换/回退步骤提醒仅撤回 v11 不阻断已接续长期 grant、清理 `<TMP>/r01-r2-superseded-backup`。
- **作者返修与 r3 另冻**：修正 S3 测试时钟与 409 文案断言、补票据端点同场景断言并在 `server.ts` 票据端点补传 `currentDailyBinding`（N1）；新增 `R01-AC5d` 交付包窄店码拒绝历史批测试（N2）；作者 `/tmp` 副本变异 3/3 Kill（`MS3_server_scope_dropped`、`ALT2_M11c_delivery_pack_scope_dropped`、双层组合，`evidence/author-mutation-check-r3.json`）；补记 N3–N5 文档并清理 `<TMP>/r01-r2-superseded-backup`（N6）。重冻 **r3** 候选 `candidate-r01-r3.sha256`（209 项，`3a8a4c77ace86328dae715ad3658b5584055e5a9cf66c7d81c6c23f221a4a1f8`）与发布 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（`build_digest aba62b39b6eb486099a2c5aff5c7fd04eeadfaa87fcb8c70279721982c3eb5ab`，`RELEASE.sha256` `36fe3ee547408db5af65ed767970e721585327fb6ad1b309c3b1fbc460b32fb1`；r1/r2 保留只读）。作者侧 r3 单测 13/13、探针 P1–P4 与签发文档流 PASS、候选/发布/v11 全量哈希与指纹、Python 三项、typecheck 全 PASS。

## 第 3 轮（全量档 · 非作者独立复核，针对最终 r3 冻结件）— 结论：FAIL（0 阻断 / 1 应修 D1 / 4 建议 S-A～S-D）

- **对象**：r3 候选 `candidate-r01-r3.sha256`（209 项，`3a8a4c77ace86328dae715ad3658b5584055e5a9cf66c7d81c6c23f221a4a1f8`）与 r3 发布 `<HOME>/.ao/releases/g03-wb-01-002-r01-long-term-r3`（`build_digest aba62b39b6eb486099a2c5aff5c7fd04eeadfaa87fcb8c70279721982c3eb5ab`，`RELEASE.sha256` `36fe3ee547408db5af65ed767970e721585327fb6ad1b309c3b1fbc460b32fb1`，`release-manifest.json` `b677a83dc0eba15f9b83c39497cc21f0d2a85d1df2f4eb1d0b8830543dc4a539`）。
- **过程**：17:55 正式复核者启动即 429（0 工具调用）；按规则改派替代者 17:56–18:04 完成主体实测后按用户指示暂停保存（现场 `<TMP>/r01-r3-review-vnkKAEOY`）；20:22 起限额重置后重派正式「SDD·TDD 独立复核者」接续现场，亲自复跑复核并补全 15 节报告（20:44 完成）。
- **复核原报告全文（逐字归档）**：[evidence/independent-review-r3.md](evidence/independent-review-r3.md)（409 行）。
- **结论摘要**：**FAIL（0 阻断 / 1 应修 D1 / 4 建议）**。冻结件全部核实通过：候选 209/209、REL3 17,868/17,868、v11 17,865/17,865、r1 17,867 / r2 17,868 未改、`current` 不存在；r2→r3 差异恰 10 路径（候选）+ 编译产物仅 `ao-recall-decision/dist/server.js` 两行；TDD RED 13/13 真实（14 文件还原 v11 候选精确 SHA 14/14 → 13 失败 → 还原后 13/13 通过）；N1/N2 三组变异（`MS3_server_scope_dropped`、`ALT2_M11c_delivery_pack_scope_dropped`、`MS3_both_layers_dropped`）亲跑全 Kill；变异合计 26 项（前任 23 项 22 Kill/1 Survive + 接替者追加 3 项 1 Kill/2 Survive），4 项 Survive 全定性为冗余防御或非生产路径，无产品行为缺口；AC1–AC8 全部 PASS；首轮 F1–F6/S1–S5 与二轮 N1–N6 全部闭环；六工程 typecheck 亲跑 exit=0、Python 三项 exit=0、探针 P1–P4 与签发文档流 PASS、受影响回归 19 文件 194/4/3 与作者 192/2/3+2/2 吻合。
- **唯一应修 D1**：`result.md:97` §5 前置确认第 1 条仍写 `release-lock.release_root` 为 `…-r01-long-term-r2`，与最终交付 r3 及同包模板/脚本/说明矛盾；该文件不在候选清单，一行文字修正、无需重冻。
- **建议 S-A–S-D**：S-A 内核 helper `:822` current 首检无直接单测（`MCUR` Survive，冗余防御）；S-B `initializeDailyRevocationState:646` 公钥门无测试（`MINIT` Survive，无生产调用点）；S-C/S-D 为前任变异脚本字段与 typecheck 日志缺口，接替者已复测补证。
- **D1 返修**：已将 `result.md:97` 的 r2 改 r3（一行）；`review.md`/`evidence/independent-review-r3.md` 同步归档；候选、r3 发布与源码测试零变化。已派第 4 轮**轻量档**复核确认。

## 第 4 轮（轻量档 · 非作者独立复核，针对 D1 一行文档修正）— 结论：PASS（0 阻断 / 0 应修）

- **复核对象与范围**：第 3 轮 D1 一行文档修正（`result.md:97` r2→r3）与 `review.md`/`evidence/independent-review-r3.md` 归档；轻量档只核对变更与冻结件零变化，不重跑全量门禁与变异测试。
- **复核原报告全文（逐字归档）**：[evidence/independent-review-r4.md](evidence/independent-review-r4.md)。
- **结论摘要**：**PASS（0 阻断 / 0 应修）**。亲测：`result.md:97` 已为 `…-r01-long-term-r3`；`result.md` 无错误 r2 残留（仅 §1 历史保留段与历史语境）；8 个交付文件 13 处路径 grep 全 r3；作者修正范围经与第 3 轮 `wt/` 副本 diff 证实仅 `result.md` 第 97 行 + `review.md`/新增 `evidence/independent-review-r3.md`（与第 3 轮原报告 `cmp` 逐字节相同，409 行），候选、r3 发布、源码/测试/模板/脚本零变化；候选文件 sha `3a8a4c77…` 与 209/209 OK、REL3 17,868/17,868 OK、`RELEASE.sha256 36fe3ee5…`、`release-manifest.json b677a83d…`、`build_digest aba62b39…`、`inactive`、`current` 不存在、v11/r1/r2 摘要不变、工作树 HEAD `b586dba…`/`git status` 100 行且三份文档不在候选清单均核实。新建议 S-E（`result.md:17` §0 速览复核行摘要过期一轮）已随本次 `result.md` §0 回填更新完成（「第 3 轮 FAIL → D1 已修 → 第 4 轮 PASS」），无需另开复核轮；S-A/S-B 建议留档。
- **最终独立复核状态**：**PASS**（历史 FAIL 原样保留，不改写既往记录）。
