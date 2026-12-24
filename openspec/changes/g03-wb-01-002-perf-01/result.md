# G03-WB-01 / PERF-01 v2 结果记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 状态：**工程检查 PASS / 独立复核经三轮 PASS（首轮全量 FAIL→第2轮轻量 FAIL→第3轮轻量 PASS；中途 429 中断与主会话非独立复验已记录） / Git 交付 NOT_RUN / 产品验收 NOT_RUN**
- 依据：DAPM《AO-PMA · G03-WB-01 / PERF-01 · 性能专项正式执行单 v2》（用户 2026-12-21 转交；原话与边界见 `spec.md` 状态行）；本单替代上一版执行单及性能验收表，撤销 60 分钟目标和默认全量压测。
- 范围：仅 AO 独立复算、受影响召回共用读数路径及直接相关测试、基准、文档；纯合成材料；未读真实 002 包，未重开 B，未提交/推送/切换。
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-perf-01-v1`
  - candidate 108 项：`b99469f0256ecd31cb6a6a4892ffc600c943c7fddb55c6e0420836846fbd2181`
  - release-manifest：`1f70f3a78bc1f75d761c2ef22d6d4d7814523dd71b93eff8ed86f627c1fdf3b9`
  - RELEASE.sha256 文件摘要：`845e5d8a6560d0f2c85401a53855c3460a080ea6b10bb0382f0ad4b0ff0198c4`（17,794 项）
  - 已验：`shasum -a 256 -c RELEASE.sha256` OK、candidate 校验 OK、`node verify-fingerprints.mjs` OK、`activation_state=inactive`、`current_symlink_created=false`、`valid_permit_issued=false`、`b_occupied=false`。
- 原基线保留：v7 发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v7`（candidate 97 项 `81c45e50896b5080d435921330aa2f2424cd50ef9033323083a51f78852e6461`、manifest `bfbbbf6348f188f28664a33542e4e61434590c2735ef0caaff7f7fd8d0e15533`、RELEASE digest `8e1f5fc86c166a2d00c3f6862dc752b046bce4bd16ee75823f186c89c4d1d486`）；原 acceptance 工作树未改动。
- 合成基准夹具：`<HOME>/.ao/g03-wb-01-002-perf-01/fixtures/default`，manifest `edfcb10396cc101ad8fcb2d08c86d08e255eb2b14f912760fb0b88a12cef8908`（96,000 档案 / 155,300 事实 / 35 月 / 4,761 店）；`make-perf-fixture.py` 用现有静态副本重跑可复现同 manifest 与同三表摘要。

## 1. 实现与改动

1. **独立选店批量 SQL**：`openspec/changes/g03-wb-01-002-acceptance/scripts/independent-recompute.py`
   - 目标月按会员位标记；同批会员在完整 35 月历史取最早活跃；按最新归属店聚合资格；交集取标准店码字节序最小，交集为空才按月回退。
   - 不再逐店执行 `_origin_row`；技术/读取错误直接传播终止；输出别名、私有映射、`candidate_count`、同店判定与 v7 一致。
2. **验收受控查店聚合缓存**：`packages/ao-mcp/src/upstream/dda-store-search.ts`、`upstream/recall-tools.ts`、`acceptance/upstream-server.ts`
   - 仅验收 profile + 显式快照 + 许可/窗口/运行/快照/manifest/契约作用域；只存脱敏门店级排序聚合。
   - 首次聚合/排序；翻页只切片；筛选保持顺序；命中不启动 Python、不全表哈希；错误/守卫停止/关闭清空；通用入口无缓存。
3. **验收受控报告聚合复用**：`packages/ao-mcp/src/runtime/recall-tools.ts`、`acceptance/runtime-server.ts`
   - 同范围同口径复用 origin/dormant `publicData` 与 `doaValidation`；随机 `report_id`/URL/HTML 每次新生成；错误/关闭清空。
   - **F-PERF-REPORT-1 修复**：报告随机字段（`report_id`、`report_html_path`、`report_html_sha256`、`report_url`）不进入验收受控报告的 `validateDeliveryManifestWithDoa` PII 形状扫描；仅在 `reportAggregateCache` 存在的验收作用域生效，通用/日常入口保持原行为。报告编号生成改为重抽，避免随机 16 位十六进制触发信封手机号守卫；该重抽对全部入口生效，但只剔除会被误拦的随机编号，不放宽业务字段 PII 拦截。新增 `createReportId`、`reportManifestForDoaValidation` 与单测。
4. **测试/基准/文档**：
   - 新增 `openspec/changes/g03-wb-01-002-perf-01/{spec.md,result.md}`、`benchmarks/{make-perf-fixture.py,bench-selection.py,bench-store-search.mjs,bench-runtime-report.mjs,run-with-tree.py,acceptance-fault-test.mjs}`、`tests/test-selection-batch.py`、`scripts/freeze-perf-release.mjs`。
   - 新增 `packages/ao-mcp/src/upstream/dda-store-search-cache.test.ts`（3 项：乱序聚合/过滤保序、key 作用域隔离、通用无缓存）；更新 `packages/ao-mcp/src/runtime/recall-tools.test.ts`（+报告随机字段与报告编号重抽回归）。
   - 旧 `openspec/changes/g03-wb-01-002-acceptance/scripts/test-store-selection.py` 保持 verifier 所需 5 项，适配新批量 SQL 语义。

## 2. 基线与候选实测（同夹具、同机、单线程 DuckDB 1.4.4/256MB）

> `derived_hash_calls`、`derived_hash_bytes`、`derived_scanned_rows` 为按调用次数/夹具表大小推导的口径，不是 DuckDB 总线级物理扫描计量；CPU/树峰值为 `run-with-tree.py` 实测；临时盘为基准结束后 `TMPDIR` 条目数。

### 2.1 独立选店（`bench-selection.py`）

| 指标 | v7 基线（n=1） | PERF 候选（3 次中位） |
|---|---:|---:|
| 初始化 | 3.87 ms | 2.83 ms |
| 选店阶段 | 171,260.63 ms | **21.83 ms** |
| 端到端 | 171,264.50 ms | **24.72 ms** |
| 选店 CPU | 170,289.38 ms | **21.83 ms** |
| DuckDB 执行次数 | **19,043** | **1** |
| 峰值 RSS | 136.61 MB | 48.98 MB |
| 进程树峰值（采样） | — | 31.58 MB |
| 结果 | STORE-A `04760`，同店 | STORE-A `04760`，同店 |
| `candidate_count` | 4,761 | 4,761 |

候选 3 次端到端 `24.41/25.03/24.72 ms`，中位 24.72 ms；首调单报 24.41 ms。证据：`evidence/baseline-selection-final.json`、`candidate-selection-run{1,2,3}.json`、对应 `.resource.json/.time.log`。

### 2.2 真实受控 MCP 查店路径（7 次调用：首/相邻/中/末/重复/变更筛选/空匹配；3 次中位）

| 指标 | v7 基线 | PERF 候选 |
|---|---:|---:|
| server 启动 | 1,770.96 ms | 1,647.93 ms |
| 首调 | 1,092.02 ms | 1,033.12 ms |
| 首调后中位 | 632.93 ms | **112.29 ms** |
| 首调后合计 | 3,801.80 ms | **671.62 ms** |
| 累计 CPU（3 次中位） | 6.76 s | **3.37 s** |
| 进程树峰值（采样） | 335.78 MB | 326.98 MB |
| 临时盘条目 | 0 | 0 |
| Python 启动 | 7 | **1** |
| 全表哈希调用（派生） | 7 | **1** |
| 全表哈希字节（派生） | 9,521,519 | **1,360,217** |
| 扫描行（派生） | 705,327 | **100,761** |
| cache sets / gets | 0 / 0 | 1 / 7 |
| 页序、游标、筛选、未匹配、泄漏检查 | 3/3 PASS | 3/3 PASS |

连续翻页新增全表聚合/完整哈希为 0（总 Python=1、总哈希=1）；结果/权限一致。证据：`evidence/{baseline,candidate}-store-search-run{1,2,3}.json` 及 `.resource.json/.time.log`。

### 2.3 验收受控报告（4 范围×2 次；3 次中位）

| 指标 | v7 基线 | PERF 候选 |
|---|---:|---:|
| server 启动 | 1,871.58 ms | 1,770.06 ms |
| 8 次报告合计 | 13,867.82 ms | **7,721.35 ms** |
| 重复调用第二轮（4 范围中位） | 1,259.51 / 1,997.53 / 1,310.21 / 2,048.31 ms | **188.11 / 185.87 / 232.41 / 187.21 ms** |
| 累计 CPU（3 次中位） | 18.94 s | **12.48 s** |
| 进程树峰值（采样） | 596.92 MB | 591.59 MB |
| 临时盘条目 | 0 | 0 |
| Python 执行 | 24 | **12** |
| 全表哈希调用（派生） | 24 | **16** |
| 全表哈希字节（派生） | 32,645,208 | **21,763,472** |
| 报告文件 | 8 | 8 |
| cache sets / gets | 0 / 0 | 4 / 8 |
| 随机编号/链接不同、数值一致 | 3/3 PASS | 3/3 PASS（另 5 次压力全 PASS） |

说明：候选报告命中仍保留 `bindSnapshot` 的快照校验；派生全表哈希调用 16 = 8 次 report 校验 + 8 次首次聚合 miss，较基线 24 下降；未宣称命中后全表哈希为 0。`python_executions=12` 为实测总数，未进一步分解每次报告调用的 Python 来源。报告缓存仅复用聚合，不复用随机编号/链接/HTML/敏感输出。证据：`evidence/{baseline,candidate}-runtime-report-run{1,2,3}.json`、`stress-runtime-report-run{1..5}.json`。

## 3. 独立复核首轮发现与返修（2026-12-22）

独立复核报告：`<HOME>/.ao/g03-wb-01-002-perf-01/review/independent-review-perf-01.md`（首轮全量档，结论 FAIL：1 阻断、4 应修、11 建议）。核心实现经复核者独立验证成立（选店差分 400/400、缓存故障 11/11、A verifier 131/131、性能计数复现）；返修如下：

- **B-1 已修**：在最终冻结身份上重跑 `verify-acceptance.mjs`（131/131，candidate `b99469f0…`）并重生成 `perf-summary.json`（release 块绑定 `b99469f0…/1f70f3a7…/845e5d8a…`），不再引用旧 `9c761456…` 证据。
- **M-1 已修**：查店缓存单测夹具改为乱序原始行（同人数打乱店码），断言过滤结果是全量序子序列；变异 U05/U07 可被捕获。
- **M-2 已修**：新增逐字段画像（permit/window/run/manifest 各自变化，不清缓存）的 key 作用域测试；第 3 轮独立复核确认 U01/U02/U01a/U01b/U01c/U01d 全部捕获。
- **M-3 已修/披露**：报告随机字段排除仅在验收 `reportAggregateCache` 作用域生效，通用/日常入口保持原行为；报告编号生成重抽规避手机号模式，消除信封门同类随机误报；新增 `recall-report-scope.test.ts` 以 mock DOA validator 验证验收作用域只排除随机字段、通用入口保持原行为、业务字段仍扫描（第 3 轮确认 U21/U22/U12 全部捕获）。原失败 JSON 已被覆盖无法恢复，按证据缺失披露，复核者确定性探针 `review-tmp-2/pii-residual-probe.mjs` 可复现。通用/日常入口仍保留既有随机编号 DOA 误报（任 11 位数字，复核者实测约 0.715%/报告，v7 同）；`createReportId` 只消除信封模式 `1[3-9]\d{9}`，是否另立后续项待 PM/DAPM 决定。
- **M-4 已修**：`spec.md` 状态行补用户转交原话节选、日期与边界；工作区无独立转交时间戳，已如实注明。
- 其他建议：选店测试按复核者替代用例补「非目标月活跃」「覆盖前活跃」两例（14→16，分别对 E01/M20 有鉴别力）；结果表补 CPU/树峰值/临时盘与基线 n=1；`perf-summary.json` 恢复 `derived_` 前缀；`spec.md` RED 失败点改为实际 `cache.sets`。返修测试与实现同秒落盘，无独立 RED 日志，以复核者变异击杀与第 3 轮复验为证。未处理的建议项（缓存条目深冻结、部分防御性属性、`except Exception` 鉴别力、上中位口径、合成店码出现在证据、Python 12 未分解）在下方未测/限制中披露。

### 第 2、3 轮独立复核闭环（2026-12-22）

- 第 2 轮轻量复核报告 `review/independent-review-perf-01-round2.md`：**FAIL**（B-2：逐字段 key 变异存活；N-1：验收报告路径无确定性回归；n-1/n-3/n-5 建议）。返修：逐字段 key 画像测试；新增 `recall-report-scope.test.ts`；选店两例改为有鉴别力用例；补通用 DOA 既有误报/无独立 RED 日志披露。
- 第 3 轮轻量复核报告 `review/independent-review-perf-01-round3.md`：**PASS**；B-2、N-1、n-1 均闭环，11/11 变异被捕获（U01/U01a/U01b/U01c/U01d/U02/U22/U21/U12/E01/M20/M20b），完整性/关键回归/3 项候选基准复跑通过，无新增阻断/应修。第 3 轮期间原复核者与替代者曾因 429 额度中断且无报告，主会话非独立接手记录 `review/main-recheck-round3.md`（7/7 变异捕获）与 `evidence/main-recheck-mutations.json`；最终独立结论以第 3 轮报告为准。
- 第 3 轮建议 R3-1（回执草稿刷新与耗时范围）已在最终回执处理：四个第二轮中位数为 `188.11/185.87/232.41/187.21 ms`（范围 185.87–232.41 ms）；最终回执冻结后再生成索引。

## 4. 检查与测试结果（最终身份）

| 检查 | 结果 | 证据 |
|---|---|---|
| `pnpm typecheck` | PASS | 会话日志 |
| `pnpm build` | PASS | 会话日志 |
| 定向 vitest：core `acceptance.test.ts` | 10/10 PASS | `evidence/targeted-vitest-final.log` |
| 定向 vitest：mcp 10 文件 | 85 passed / 2 skipped | 同上 |
| 定向 vitest：recall-decision `server.test.ts` | 9/9 PASS | 同上 |
| `test-selection-batch.py` | 16/16 PASS | `evidence/candidate-selection-batch-tests.json` |
| `test-store-selection.py`（verifier 5 项） | 5/5 PASS | `evidence/candidate-store-selection-five-cases.json` |
| 缓存失效/隔离/中断/清理 | 11/11 PASS | `evidence/candidate-acceptance-fault.json` |
| A 全量合成 verifier | 131/131 PASS（绑定 `b99469f0…`） | `evidence/acceptance-verification.json` |
| 仓库边界 | PASS | `evidence/fixed-checks-final.log` |
| 固定 DDA 契约检查 | PASS（contract-file-only，20 rejection cases） | 同上 |
| `compileall -q src tests` | PASS | 同上 |
| 发布完整性/指纹 | PASS | `RELEASE.sha256`、candidate、`verify-fingerprints.mjs` |
| 第 3 轮独立复核（轻量档） | **PASS**（11/11 变异捕获；最终候选 `b99469f0…`） | `review/independent-review-perf-01-round3.md` |

### 未跑/跳过项及理由

- 未跑全量 2076 单测：DAPM 要求“无关全套不用重跑”；已跑受影响定向套件与 A 全量合成 verifier。
- 未跑 `recovery-rehearsal.mjs`：恢复路径未改，且脚本读取真实静态 DDA/资格路径；纯合成约束下跳过，留待需要时单独授权。
- 未跑 48 万档案/77.65 万事实扩展夹具、千万行全链路、477 次 MCP 逐页调用：DAPM 明确“仅在需判断内存增长、冷热倾斜或两实现取舍时补测”，当前 96k/155.3k 已足以验证本次改动；477 页只抽测 7 页。
- 未做真实 B、WorkBuddy 真实对话、正式切换、Git 提交/推送/跨机：均未授权。
- 独立复核：首轮全量 FAIL→第 2 轮轻量 FAIL→第 3 轮轻量 **PASS**；未复核范围见各轮报告。
- 未处理建议项：报告缓存 key 单元级回归、缓存条目深冻结、部分缓存防御性属性、`except Exception` 鉴别力、上中位口径、合成店码/本机路径出现在私有证据、报告 Python 12 未分解；均不改变核心结论，已披露。

## 5. 证据索引（先回执后索引）

- 本结果文件、`perf-summary.json`、`freeze-release.json`、上述基准/测试/验证 JSON、日志与资源记录均在 `<HOME>/.ao/g03-wb-01-002-perf-01/evidence/`。
- 最终回执：`<HOME>/.ao/g03-wb-01-002-perf-01/evidence/G03-WB-01-002-PERF-01-回执.md`，SHA-256 `3a8e613528cda3b0a687577ed5bacb2e9cfc8068a8c034d98b2e34a74d9c13d4`（先冻结）。
- 最终索引：`<HOME>/.ao/g03-wb-01-002-perf-01/evidence/final-evidence-index-perf-01.json`（记录本结果文件/规格/回执/三轮复核报告/最终证据文件摘要；索引摘要见交付消息与 `.sha256` 文件）。
