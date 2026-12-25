# 独立复核记录：`align-qoder-review-policy`

- **change-id**：`align-qoder-review-policy`
- **日期**：2026-12-25
- **Issue**：`#74`（`https://github.com/gadfly-hbo/AO-Workspace/issues/74`）
- **复核者**：非作者「SDD·TDD 独立复核者」（首轮正式复核被 504 中断后按报告骨架由正式复核者接续，候选哈希复核前后一致）
- **复核档位**：全量档（首轮；修改工程规范本身，只读复核，未修改源文件/仓库文档/`.git`）
- **候选身份**：基线 `f352051efa850f51362c201d90422547261b80a5`；候选提交 `dfeb40d93c35e028b706e989c5a12b5562fa31d1`（父链 `f352051…` → `6a5f3ec1…` → `dfeb40d…`）；候选文件 SHA-256：`docs/engineering-workflow.md` `ce53a8fe78faaa9486fbad0f1c44e22f00fcf5f61a2546ad41cc59e1a0f7637c`、`spec.md` `39435da6f2178af4afc5b8f061de7aa2b711b95a5c8342db551633d54a6b1e64`、`result.md`（复核前阶段版）`4fa39a9a44bd5d546c49c7eeb5772297e4d941cc65feddd8934b33da519429e4`
- **补丁绑定**：`ao-qoder-review.patch` SHA-256 `1636cf9fdb646dc7311adf08c9c6098db718b8059291e079d1c92fa4a6781a79`（复核重算一致）
- **独立复核报告全文路径**：`/Users/huangbo/.ao/align-qoder-review-policy-20261225/independent-review.md`（SHA-256 `fafb0334412beca7bcf3fc327062f85b2877fd28ab41708d796f3cf63dadca4b`，134 行）
- **总体结论**：**PASS，阻断 0**（AC9 属复核后收口动作，报告按规格标 `NOT_RUN`；建议 3 项非阻塞）。

## 逐条 AC 结论

| AC | 结论 | 核验摘要（行号以候选 `docs/engineering-workflow.md` 为准） |
|---|---|---|
| AC1 两档发现与 PASS/FAIL 结论 | `PASS` | L30 明确发现只分阻断/建议、阻断 0 记 PASS（可带建议）、≥1 阻断记 FAIL、必需验证缺失致无法排除阻断风险列为阻断、建议列回执不阻塞不自动触发修单/复核 |
| AC2 直接引用全局 `review-policy-core` | `PASS` | L29 直接引用全局 `~/.qoder-cn/AGENTS.md`「SDD+TDD 复核派发与收口协议」`review-policy-core` 原文并指明本仓明文加严优先；基线本地复核分档/收口前至少一次全量档已移除，候选 0 命中；三份全局文件核心块（1496 字符）SHA-256 均为 `35615fca3a43cc09526638f5776d9d2da118244448631ba670d7fd42ec0c4998` |
| AC3 文字修订例外与规范修订门槛 | `PASS` | L31 明确仅 `result.md`/文案/格式/注释且不改行为/断言/契约/口径/授权时脚本核对不再派轮；L49 规范本身修订须建档 + 独立只读复核（未变） |
| AC4 确认门对齐 | `PASS` | L47 对齐全局「SDD 确认门」；transcript L4033 用户消息 `2026-12-25T02:29:35.998Z` 原话逐字存在、范围覆盖、早于首次实现编辑（L4088 起）；UI 原型门保留 |
| AC5 独立复核唯一名分与 PM 职责 | `PASS` | L29 明确主会话派出的非作者复核即该候选独立复核、§4.1 PM 回执核验另计；L63–L66 保留回执核验、第 1/2 轮阻断交付问题/必需证据缺口兜底、固定收口顺序与统一关单；L50 历史记录原样保留 |
| AC6 状态词与分报 | `PASS` | L156 区分检查/验收状态五态与复核结论仅 PASS/FAIL；L161 独立复核通过以阻断闭环为准、风险接受不能替代；L165 四类分报（未变） |
| AC7 既有加严与边界保留 | `PASS` | diff 仅 5 处 hunk（版本号、§2 三行、§4、§4.1 两行、§9 两行），未改 §1 历史描述、§3、§5、§6、§7、§8 及 DAPM 窗口/三仓只读/数据安全/UI 门/真实产品验收/Issue 驱动等 |
| AC8 限定范围与适用检查 | `PASS` | 仅 `docs/engineering-workflow.md` + `spec.md` + `result.md`；隔离副本精确应用补丁、候选文档 SHA `ce53a8fe…` 一致；7/7 链接、UTF-8/CRLF、边界检查 490 文件/0 违规/self_test pass、`compileall` rc=0 均复跑通过；DDA 契约作者 `NOT_RUN` 属实（非必需夹具复跑 PASS，未写成必跑） |
| AC9 Git 交付、三端一致与关单 | `NOT_RUN`（复核后收口） | 复核通过后由主会话执行；候选提交信息已用 `Refs #74`、无 `Closes`，Issue #74 保持 OPEN |

## 独立实测要点

- 补丁精确应用在无 `.git` 的隔离副本验证：正向 `git apply --check --whitespace=error` 通过，应用后字节与候选一致；反向 check 通过，`diff -rq` 仅目标文档变化。
- 确认门：transcript L4033 `type=user`/`humanInput` 原话逐字存在，确认前无触及本变更路径的 Edit/Write；Issue #74 创建时间早于首次实现写入。
- 全局核心块三份一致，文件 SHA 与作者记录一致且 mtime 早于实施，未被改动；作者自测证据核对属实；边界检查与 `compileall` 在隔离副本复跑通过。
- 逃逸探针/变异：在隔离副本重引入「收口前至少一次全量档」被冻结哈希、反向 apply、grep 三检测器捕获；旧表述在候选目标文档 0 命中，仅 `AGENTS.md:23` 指针词命中；确认时序全量扫描无逃逸。

## 建议（非阻塞，不触发修单或新复核轮）

1. `spec.md:10` 引号内第二句原话在 transcript 为两行，spec 以空格连接（内容与边界未歪曲，仅空白归一）；可在引号外加编者注或保留换行。
2. 项目 `AGENTS.md:23` 指针词「复核分档与前端门禁」已无对应小节名；该文件不在本变更允许路径（未修改属正确），后续允许修改 `AGENTS.md` 的变更可更新为「独立复核口径」等。
3. `result.md` 的 DDA 契约检查 `NOT_RUN` 理由成立；仓内合成夹具 `tests/fixtures/g03-wb-01-002-fixture/sources/dda/domain-data-contract-v1.json` 可作为可选本地输入（复核者在隔离副本实跑 PASS，非必需）。

## 未覆盖项

- AC9（Git 交付/PR/合并/三端同步/清理/关单）：复核后由主会话执行，最终结果见交付回执。
- Issue #74 领取状态：复核仅核到创建时间与 OPEN，未逐条核评论/标签（项目以 Issue 标注认领状态为准）；主会话已领取并维护标签。

## 复核后交付记录更新说明

- 复核通过后仅新增本 `review.md` 并更新 `result.md` 的复核/状态记录，未改动候选 `docs/engineering-workflow.md`、`spec.md` 的任何字节；按全局协议「纯文字、格式、注释及 result.md 勘误/交付记录不改变行为、断言、契约、规格口径或授权边界时，由主会话脚本核对并记录，不再派复核轮」，已用脚本核对候选文档/规格哈希不变、路径未越界、链接/UTF-8 正常后提交，未再派复核轮。
