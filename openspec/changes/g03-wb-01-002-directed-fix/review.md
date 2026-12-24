# G03-WB-01 / 002 完整召回合成定向返修独立复核记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 变更：`openspec/changes/g03-wb-01-002-directed-fix/`
- 最终对象：`codex/g03-wb-01-002-full-recovery` 工作树冻结候选 v4，145 项，`candidate-v4.sha256` SHA-256 `9e98a6793154e55d162269a1e38ae03640d90af8f0e8b922e3ae09cecc277b16`
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-directed-fix-v4`
  - manifest `eb6993107e9a540c689abdbaf851caaf7c760acb2b60323e820004663fa20aed`
  - RELEASE.sha256 `5df043537d811925de11ecf01102c18c91586100a419b05c7611409ddbc712ce`（17,816 项）
  - inactive；未创建/改指 current；未切换

## 复核轮次

| 版本 | 对象 | 报告/结论 | 摘要 |
|---|---|---|---|
| v1 | directed-fix-v1 candidate 142 / manifest `80666bab…` | 未形成最终报告（用户暂停）；以扩展探针暴露大小写、缓存命中、repack URL/清单问题，作者返修 v2 | 历史只读保留 |
| v2 | directed-fix-v2 candidate 143 / manifest `3da95089…` | `<HOME>/.ao/g03-wb-01-002-directed-fix-v2/review/independent-review-directed-fix-v2.md` SHA-256 `cc57f5e687ac4fb82ade1b68c2f157c404ee75aa2da431ed4a18fc93e02612b6`，**FAIL** | 阻断：缺省 DKA 仍硬编码、内核 DKA 检查被交付函数掩盖、缓存键/未命中校验变异逃逸；应修 runtime 大小写变体、spec 版本/确认记录 |
| v3 | directed-fix-v3 candidate 144 / manifest `671f5640…` | `<HOME>/.ao/g03-wb-01-002-directed-fix-v3/review/independent-review-directed-fix-v3.md` SHA-256 `994bb4dc7180dd10349e56a678fa2d226df847f376a2de7916ff8f1f2952389e`，**FAIL** | B1/B3/S1 闭环；剩余阻断：去掉内核 DKA 检查时永久探针仍全绿（runtime 预检掩盖），另证据路径/探针身份/README 文案应修 |
| v4 | directed-fix-v4 candidate 145 / manifest `eb699310…` | `<HOME>/.ao/g03-wb-01-002-directed-fix-v4/review/independent-review-directed-fix-v4.md` SHA-256 `d3656d9224cb1805bcbf86d01cc8e77ec1e840e602d276e304627f9df6e950a8`，**PASS** | 无阻断；v3 B-1 闭环；1 项应修（探针 code_identity 仅哈希再导出 index 不具判别力），不影响本轮结论；候选/发布/旧对象完整性与变异测试独立复现 |

## 最终复核确认（v4）

- 完整性：候选 145/145、发布 17,816/17,816、指纹、inactive、current 不存在；旧对象 v1/v2/v3/full-recovery-v1 与原索引未改；隔离副本清空 dist 重建与发布逐字节一致。
- 探针：工作树/发布/隔离重建 35/35；旧 full-recovery-v1 RED 7/35；扩展探针 29/29；65 项链 65/65；typecheck 6/6；vitest 2092 passed / 12 skipped；smoke 4/4；边界/compileall/DDA 合成契约通过。
- 变异：26 项可编译变异中 23 项被永久探针捕获，要求 10 类全部命中；M3 去掉内核 DKA 检查时永久探针 34/35，唯一失败为 `B.core_wrong_dka_direct_call_rejected_no_side_effect`，证实错版内核直调确实写出，并非 runtime 预检掩盖。
- 残余：S1 探针 code_identity 仅哈希再导出 `dist/index.js`，判别力不足；由复核者通过候选哈希与干净重建指纹独立绑定，不影响 PASS；其它建议均不阻断并已记录在 result.md。
- 边界：PASS 仅限本机未激活、纯合成、授权范围内；Git 交付、产品切换、真实 B、真实数据、WorkBuddy 对话、正式 18799、跨机/性能专项均 NOT_RUN。
