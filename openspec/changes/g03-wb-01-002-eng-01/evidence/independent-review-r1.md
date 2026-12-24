# 独立复核报告 · G03-WB-01/002-ENG-01 工程收尾候选（首轮全量档）

**结论：FAIL（仅 1 项应修 W1 未闭环，属纯文档；代码/测试/夹具/范围/隔离/干净副本复现全部通过，W1 闭环后可转轻量档复核收口）**

## 0. 复核模式与档位
- 模式：非作者 `SDD·TDD 独立复核者`，对固定候选做全量独立复核（对应 AC-ENG01-4）；由派发主会话组织，不替代 PM 核验、用户确认与 Git 交付。
- 档位：**全量档**（首轮；含变异测试、干净副本全量门禁、逐项核对）。
- 全程只读：未改工作树/常用目录/来源工作树/`.git`/现网；临时产物仅 `<TMP>/eng01-review-*` 与 `<TMP>/ENG01-Review-Clean`，复核结束已删除。

## 1. 候选身份
| 项 | 结果 |
|---|---|
| `candidate.sha256` 自身 sha | `d32d395364aa9b30e915e0079614a1dac3ea8a23e6256aa460bb0d015b7df4e3` ✓ |
| `shasum -c` | **141/141 OK**（工作树与干净副本各跑一次） |
| 工作树 HEAD / 基线 | `b586dba5115e32f493850ddb070a4b6a11d8451a` = `origin/main` ✓ |
| `git status -uall` | 142 行 = 141 候选 + 清单自身；53 ` M` + 89 `??`；无暂存、stash 0 ✓ |
| `.git` | 分支 reflog 仅「Created from origin/main」（22:43:36），无新提交；远端无该分支（未推送）✓ |
| 入库边界 | 忽略目录仅 `node_modules/`、`*/dist/`，均不在清单 ✓ |

## 2. 预期清单（打开实现前从 spec 导出）
AC-ENG01-1：①I6 区分 C02 只读空计数与写入，保留 `recordHumanBatchDecision`/ao-host/workbench 禁止，违规样例仍被抓；②Parquet 修夹具回填、保留 as-of 语义，手算覆盖换店/原组/对照回流/去重/越界，不得 1→0；③C02 去真实日期依赖、验证有效期内/到期瞬间/之后、不改产品源码。
AC-ENG01-2：002 全量入库与 r3 对应、脱敏副本、夹具纯合成。
AC-ENG01-3：干净副本可安装/构建/typecheck/全量测试/三项 Python，不依赖仓库外文件。
AC-ENG01-4：独立复核。AC-ENG01-5：Git 交付（复核后由 PM 执行，本次不评）。

## 3. 逐项核对表
| # | 条目 | 结论 | 实测证据 |
|---|---|---|---|
| 1 | I6 修前 RED | 通过 | 用 r3 版测试在副本复现：`preview-server.ts 不得直插 ao_recall_approval`，断言行 208 与 `red-before-fix.txt` 一致 |
| 2 | I6 修复 | 通过 | `recall-tools.test.ts:200-235`：归一化后 writeRe + 文件白名单；229-234 行 ao-host/workbench/`recordHumanBatchDecision` 禁止原样保留；`preview-server.ts` 与来源工作树/r3 同 hash `6b37c3ee…`（未伪造） |
| 3 | I6 负例/变异 | 通过（带建议） | M1a C02 直接 `UPDATE` → FAIL；M1b 非 C02 只读引用 → FAIL；M1e C02 拼接 `DELETE` → FAIL；M1c `DROP TABLE`、M1d 模板插值、M1f 变量间接 → 未抓（见 S1） |
| 4 | Parquet 修前 RED | 通过 | P0 回退生成器（r3 版测试）→ 失败于 `1043:27`，与证据完全一致 |
| 5 | Parquet 修复 | 通过 | 生成器 `754/771` 行 `month_stores`；原断言 `1043/1052` 仍为 `1`；生产 `recall-parquet-adapter.ts` 与来源工作树逐字节一致（`60a9a326…`） |
| 6 | 手算用例 | 通过 | 按 SQL 手算：SHOP-A/B2 1/1 回流 1/1、SHOP-G/B2 1/0 回流 1/0、SHOP-B/B2 0/0、越界观察月/统计月回流 0，全部一致；重复行经 GROUP BY 去重 |
| 7 | Parquet 变异 | 通过 | P1b 覆盖优先级破坏 → 手算 FAIL；P2b 去 as-of → FAIL；P3 回流置零 → 两用例 FAIL；P4b as-of 截止改观察月 → 两用例 FAIL（原 DuckDB 用例仍通过，新增用例有真实增量覆盖） |
| 8 | C02 修前 RED ×2 | 通过 | C0 去掉 `beforeEach` 假时钟在真实时间（2026-12-24 23:13 CST > 到期 02:00）→ 失败于 `624:27`/`800:70`，与证据对应（列差为新增 `, NOW`）；证据行号 = 修前文件 615/791 + 夹具物化 9 行 |
| 9 | C02 修复 | 通过 | `vi.useFakeTimers({toFake:['Date']})` + `setSystemTime(NOW)` + `useRealTimers()`；新增用例 `952-989`；C1 把 `c02-isolated-preview.ts:543` `>=` 改 `>` → 边界用例失败于 `975:75`，到期校验真实生效；产品源码 `recall-monthly.ts`/`recall-tools.ts`/`recall-parquet-adapter.ts` 与来源工作树及 r3 逐字节一致，资格 `expires_exclusive` 未延长 |
| 10 | 其余 4 测试文件 | 通过 | diff 仅 `FIXTURE_SRC` → 仓内 `tests/fixtures/g03-wb-01-002-fixture` + `materializeFixture()`，无断言改动 |
| 11 | 002 完整性 | 通过 | 93 个非 OpenSpec 文件：86 同 hash，差异恰为 7 个测试文件；来源工作树非 OpenSpec 95 个，仅 `packages/ao-mcp/test-build/` 2 个按单排除 |
| 12 | r3 对应 | 通过 | r3 清单 sha `3a8a4c77…`、209 项；非 OpenSpec 91 项中 89 项全在候选（2 项 test-build 排除）；7 个测试文件 r3 版 = 来源工作树版（修前态即 r3）。`preview-server.ts` 不在 r3 候选清单但在 r3 `RELEASE.sha256`（4 条），ENG-01 取自来源工作树且一致 |
| 13 | 003 未混入 | 通过 | 候选无 `member-order-daily*`/`origin-matrix`；`origin-matrix.ts` 在 ENG-01 为 HEAD 原版未修改；5 个与常用目录同 hash 的文件均已验证 = 002 来源工作树版本 |
| 14 | 敏感扫描 | 通过 | 141 文件：本机用户主目录路径、另一设备用户名、临时目录路径均 0；`/private/` 2 处为说明文字与 `/Users/synthetic/...` 合成路径；无私钥/凭据；手册中 `.ao/` 路径均为 `$HOME`/`/ABSOLUTE/HOME` 占位 |
| 15 | 脱敏副本 | 通过 | 31 个 OpenSpec 文件均含 `<HOME>`/`<TMP>` 与「入库脱敏副本」说明；归一化比对原件残留仅为空行或原件本就是通用 `/tmp`、`/Users/…` 写法 |
| 16 | 夹具纯合成 | 通过 | parquet 解码：1 家「合成002门店」、13 个 `SYN002-*` 会员、40 行事实，manifest `synthetic:true`，SHA256SUMS 一致；DOA shape 与 `doa-recall-shacl.ts` 内置默认文档深度相等；DKA 卡片正文 = `dka-recall-loader.ts` 内置合成语料；DDA 契约为 9 资产结构子集（8.5KB vs 真实 15KB，hash 不同） |
| 17 | 干净副本复现 | 通过 | `<TMP>/ENG01-Review-Clean`（`git clone --depth 1 --branch main file://…`，HEAD `b586dba`，叠加 141+清单）：install/build/typecheck exit 0；vitest **2124 passed / 12 skipped（87 文件通过 + 1 跳过）**；Python 契约（DDA 1.3.1，20 拒绝路径）/边界（`findings: []`）/compileall exit 0 |
| 18 | 12 个跳过项 | 通过 | doa-gate 2、live-regressions 7（整文件 skip）、dka-loader 1、doa-shacl 1、anomaly-isolated 1；`db-path.test.ts` 22 项与 DuckDB 实测用例真跑通过；002 核心测试（c02 5/parquet 11/tools 10/daily-long-term 7/routing 4/server-long-term 2/daily-formal 9）全部真跑 |
| 19 | 运行隔离 | 通过 | 常用目录 `a73bf3a`/`codex/ao-recall-monthly-compatibility`/30 条；来源工作树 `b586dba`/100 条（-uall 295）；ENG-01 `node_modules` 为独立真实目录非软链；18921/18799 仅 `lsof` 被动确认监听（PID 65642/739），未发任何请求；LaunchAgent（12-19、12-24 21:26）、资格（12-23、12-24 21:24）、r3 发布（12-24 17:50）mtime 均早于工作树创建 22:43 |
| 20 | 失败/修复链 | 通过 | `red-before-fix.txt` 四例签名与独立复现逐项吻合；历史 B1 `NOT_PROVED`/风险接受记录在脱敏副本中原样保留，本单未重开 |

## 4. 发现清单
**阻断**：无。
**应修**
- **W1** `openspec/changes/g03-wb-01-002-eng-01/spec.md:3` — 状态行写「已授权执行…用户已批准 A、B，先 A 后 B」并连边界引用，但缺用户确认日期与确认原话（全局 SDD 硬门要求「已确认（用户＋日期）并附确认原话」）。授权记录本身存在且早于实现：Issue #72 创建于 2026-12-24T14:43:36Z（22:43:36 +08），实现最早改动 22:48；边界完整。DAPM 执行单原件按红线未读，其授权来源无法独立验证。影响：确认门形式不完整。闭环路径（二选一）：在 spec.md:3 补「确认日期 2026-12-24 + 用户批准原话/执行单授权句」并重生成 `candidate.sha256`（纯文档）；或由 PM 书面裁定 Issue #72 记录即为确认记录并写入 result.md。
**建议**
- **S1** `packages/ao-mcp/src/runtime/recall-tools.test.ts:205` — I6 对 C02 `preview-server.ts` 用写入关键字 denylist，三类写法静态扫描漏抓（均在副本实证）：`DROP TABLE ao_recall_approval`（M1c）、模板插值 `` `DELETE FROM ao_recall_${'approval'}` ``（M1d）、变量间接 `const tbl='ao_recall_approval'; db.exec('DELETE FROM '+tbl)`（M1f）。满足 AC 字面（写入/拼接被抓），且运行态有 `PRAGMA query_only`（`preview-server.ts:98`）与事后计数校验（`:371`）兜底，故不升级；建议改为白名单或至少补 `drop`/拒绝 `${` 邻接。
- **S2** `packages/ao-mcp/src/upstream/recall-monthly.ts:778` — `monthlyAllowsTool` C02 分支用 `new Date()` 而非传入 `now`（`monthlyAllowsAction:748` 正确用 `now`）。r3 既有产品行为、本单不改；真实时钟更保守无安全影响，但测试中显式 `NOW` 实际被忽略、通过依赖假时钟。建议作为 r3 差异记录，不在本单修。
- **S3** `packages/ao-mcp/src/runtime/recall-parquet-adapter.ts:1127` — 无匹配分层回退为「输入 count + 0 回流」；新增用例「越界统计月」仅断言 `returned===0`（非空数组，不 vacuous），未钉 count 列。既有生产行为，建议后续补断言或注释说明。

## 5. 简报不符项
无实质性不符。核实：93/86+7、r3 89/91、OpenSpec 25+4+2、12 跳过归属、夹具路径均与简报一致。补充两点简报未提：`preview-server.ts` 不在 r3 候选清单（只在 RELEASE.sha256）；S2 的 `now` 参数忽略。

## 6. 未做项与红线确认
- 未做：真实业务/真实对话回放/B1（spec 明确不重跑）；DAPM 执行单原件未读；18921/18799 未发健康请求（仅被动 `lsof`）；Issue #72 仅读 body/时间戳。
- 规则偏差说明：工程规范要求子代理临时文件写 `.local/`，派发明确要求 `<TMP>/eng01-review-*` 且「本单工作树不得修改」，按派发执行。
- 红线：未读业务数据/会员清单/密钥/资格/账本/会话；未调用业务工具；未改 WorkBuddy/信任/配置/LaunchAgent/三仓；无 git 写操作；三处工作树复核前后状态一致（ENG-01 142 行、141 OK，清单 sha 不变）。临时副本与日志已清理。
