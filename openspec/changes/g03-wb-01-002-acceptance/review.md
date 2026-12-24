# G03-WB-01 · 002 A 阶段定向返修 v7 — 独立复核 ar1-r2（最新）

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 复核者：`SDD·TDD 独立复核者`，未参与该候选任何实现，全程只读源文件、冻结发布与既有证据
- 复核模式：PM 组织的产品侧定向返修复核，不替代 DAPM 联合验收
- **复核档位：派发轻量档，按 `docs/engineering-workflow.md:29` 升全量档执行**（上一轮有阻断项且本轮触及规格/数据边界/权限）
- 复核时间：2026-12-21 19:08–19:48 (+08:00)，本机 MacBook
- 复核对象：工作树 `<HOME>/Dev/Worktrees/g03-wb-01-002-acceptance`（分支 `codex/g03-wb-01-002-acceptance`，HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`，成果未提交）与未激活发布 `<HOME>/.ao/releases/g03-wb-01-002-acceptance-v7`（候选 97 项 `81c45e50…6461`，manifest `bfbbbf63…5533`，RELEASE `8e1f5fc8…1d486`／17794 项）
- 完整报告：`<HOME>/.ao/g03-wb-01-002-acceptance/review/independent-review-ar1-r2.md`
- 证据副本：`<HOME>/.ao/g03-wb-01-002-acceptance/review/ar1-r2-evidence/`（74 个文件，`manifest.sha256`）

## 结论

**PASS（无阻断项；1 项应修 A 已由 PM 在回执索引生成前闭环，无需重新冻结）**

- 上一轮 ar1 的 2 项阻断与 4 项应修全部闭环：复核者在私有 v7 副本上独立重复变异 A/D/E/F（各跑完整 131 项），分别 FAIL 128/130/129/129，失败项与作者证据逐一相同；`--release-root` 已移除且伪造参数/环境变量覆盖均被拒；EOF 关闭先做末次摘要（成功 exit 0、失败 exit 2）；规格登记、零分母/`recall_rate`、RED 记录及关键建议均由独立复现闭环。
- 复核者独立复跑冻结身份、候选源码重建 dist 指纹、基线合成 131/131、恢复 27/27、全量工程门禁、DAPM 反例 `io stopped`、6 个端到端变异 + 7 个 vitest 变异 + 8 组探针，并确认 v1/v2 与旧证据、正式环境、三仓、18799 与硬边界均守住。
- **应修 A**：`engineering-ar1-v7.log` 契约段曾因传错契约文件为 Traceback、无 PASS 记录；PM 已保留原失败日志并补正确契约检查日志 `evidence-ar1-v7/contract-ar1-v7-corrected.log`（DDA 公开契约 1.3.1、`rejection_cases=20`、exit 0），同步更正 `result.md` §8.4 引用；无需重冻。
- 非阻断建议与残余（详见完整报告 §6/§9）：变异 F 到期用例靠主线程步间检查（余量薄，整体由撤回 762ms 用例击杀）；末次核验失败→exit 2 仅探针；B 步骤标题/死参数 `--verify-package`；规格 AC-A7 原位改写、`§5.1` 悬空引用、§3 历史 v1 路径；`WindowGuard.parent_pid` 启动前父进程退出窄窗；单店 stdout 小群体计数、AO `share=0` 零分母、重签 active 撤回记录语义待 DAPM 裁决。
- 未验项：到期恰好落在末次摘要中途 `NOT_PROVED`；运行端 runner 父进程退出未单独探针；真实 002 包读取 0 为声明＋旁证；`pnpm test:coverage` NOT_RUN。

## ar1 历史（上一轮）

- ar1 全量复核 v2 结论 **FAIL**（2 阻断 + 4 应修）：报告 `<HOME>/.ao/g03-wb-01-002-acceptance/review/independent-review-ar1.md`，证据 `review/ar1-evidence/`。其阻断/应修已在 v7 闭环并由 ar1-r2 复核确认；v2/v3–v6 发布与失败证据保留。

---

# G03-WB-01 · 002 第一阶段 A — 独立复核 r2（替代接替）

- 复核者：`SDD·TDD 独立复核者（替代）`，未参与该候选任何实现，全程只读源文件
- 复核模式：PM 组织的产品侧非作者独立复核（非 DAPM 联合验收）
- **复核档位：全量档**（理由见 §1.3；派发方未指定档位，且本轮改动触及构建/依赖完整性与规格措辞，按 `docs/engineering-workflow.md:29` 必须回全量档）
- 复核时间：2026-12-21 15:55–16:14 (+08:00)，本机 MacBook
- 私有临时目录：`<HOME>/.ao/g03-wb-01-002-acceptance/review-replace-20261221/`（收尾已清理）
- 证据副本：`<HOME>/.ao/g03-wb-01-002-acceptance/review/r2-evidence/`

## 结论

**PASS**（无阻断项；1 项应修 N1 须由 PM-Agent 在收口前闭环，且**不需要重新冻结**）

- 首轮两个阻断项 **Z1（依赖内容漂移未被检出）与 Z2（逐次复核守卫无测试）均已真实修复**，并由本复核者用最终冻结版本独立复现：真实进程探针 + 变异测试 + 108/108 端到端复跑三重证据。
- 首轮 5 项应修 **Y1–Y5 全部闭环**；J1–J8 中 J1/J3/J5/J6/J7/J8 闭环，J2/J4 为**已披露的部分闭环**（残留降级为建议）。
- 冻结身份、工程门禁、合成正反例、模拟恢复、独立复算全部由本复核者独立复跑并与 `result.md` 数值**逐项一致**。
- 硬边界全部守住：未启动 B、未打开/扫描/哈希真实 002 包、未请求或停用 18799、未启动 WorkBuddy、未修改正式环境/current/三仓/既有证据。

---

## 1. 替代接替说明

### 1.1 前序进度来源

前序「SDD·TDD 独立复核者」临时目录 `<HOME>/.ao/g03-wb-01-002-acceptance/review-independent-r2-20261221152802/`（`out/`、`logs/`、`scripts/`）。其 `logs/driver-rerun.log` 显示中断点为 **15:49:56 启动 E5 变异后被 token 限额截断**，`out/e2e-E5_profile_loader_cached_after_first_verify.json` 只留下 `verify-acceptance.mjs` 自己写的 `{status: IN_PROGRESS, conclusion: NOT_PROVED}` 占位，**未写结论文件**。

### 1.2 沿用与重查

| 前序产物 | 处置 | 依据 |
|---|---|---|
| `out/mut-targets-before.sha256`（4 个变异目标源文件摘要） | **沿用为身份锚**，并自行重算比对 | 本复核者 `pristine-src/` 四个文件摘要与之前序记录**逐字节一致**（`b80436b4…`/`29f4a70a…`/`0f07c609…`/`88343a17…`）→ 证明实现源码在 15:39 之后未变，前序变异结论可迁移 |
| `logs/mutation-vitest-r2-summary.log`（M5/M19/M20/M21/M17/M13/M7 KILLED；M22/M18/M6b SURVIVED；M13b ANCHOR-ERROR） | **不沿用，全部重跑** | 该轮跑于 15:39，而 `acceptance.test.ts`/`recall-acceptance.test.ts` 于 **15:51** 被改写（新增直接测试）。前序 SURVIVED 结论对最终版本无效 |
| `out/e2e-E4_per_call_guard_removed*.json`（106/108，2 项 per_call FAIL） | **重跑并复现** | 前序跑于 15:48，针对 `release-mut`；本复核者用最终冻结版重跑，结果一致 |
| `out/verify-acceptance-frozen-copy.json`、`out/recovery-frozen-copy.json`（108/108、27/27） | **不沿用，重跑** | 关键：前序这两份证据的摘要为 `ff33614c…`/`d13c86be…`，**与最终冻结摘要 `582010…`/`f73b5d…` 不符**（其 `release-pristine` 副本制于 15:22，早于 15:51 重冻）。前序的 108/108 与 27/27 **不对应最终版本** |
| `out/e2e-E5_*.json` | **按派发方要求视为无效占位，重新执行** | 见 §3.2 |
| `scripts/*.py`、`scripts/probe-lib.mjs`、`scripts/regen-release-sha.mjs` | 复用为脚本骨架，改写到本复核者私有路径后重跑 | 见 §2 命令清单 |
| `out/env-and-cleanup-check.log`（三仓 HEAD、workbuddy mtime） | **自行重查** | 见 §4 |

### 1.3 档位判定（升全量档，非轻量档）

派发方未指定档位。按 `docs/engineering-workflow.md:29` 与全局规则，本轮**必须**全量档，三条独立触发条件同时命中：

1. 修复触及**构建/依赖完整性与数据边界**（Z1 = `RELEASE.sha256` 逐条内容复核）；
2. 修复触及**规格措辞**（`spec.md` 状态行 Y5、§3.1 范围变更节 Y2）；
3. 上一轮存在**阻断项**（Z1、Z2）。

同时 `result.md:29,48` 把最终复核自述为「轻量档」，与上述规则冲突（见发现 N1）。本复核按全量档执行，含变异测试、全量门禁与全量逐项矩阵。

---

## 2. 复核范围与实际命令

### 2.1 候选身份（与派发简报逐项核对，全部一致）

| 项 | 期望值 | 本复核者实测 | 结论 |
|---|---|---|---|
| 工作树 / 分支 | `<HOME>/Dev/Worktrees/g03-wb-01-002-acceptance` / `codex/g03-wb-01-002-acceptance` | 同 | PASS |
| HEAD | `b586dba5115e32f493850ddb070a4b6a11d8451a` | `b586dba5115e32f493850ddb070a4b6a11d8451a` | PASS |
| `candidate.sha256` 文件摘要 | `f6b80f03…d2b1db` | `f6b80f038e0e068d4597b354f7554d041bd6954a742259cc16686b2478d2b1db` | PASS |
| 候选条目数 | 95 | 95（`wc -l`） | PASS |
| **候选逐条内容** | 95/95 | `shasum -a 256 -c` → **OK_count=95，0 失败** | PASS |
| `release-manifest.json` 摘要 | `582010475b…0901b2` | `582010475b5a3d6588b6d0360ec9a85b28f6b6f450894de07ec17a11930901b2` | PASS |
| `RELEASE.sha256` 文件摘要 | `f73b5d45…ab195864` | `f73b5d45998552539e791bd283f1550d1018c2232d138e1f0e23a98dab195864` | PASS |
| **RELEASE 逐条内容** | 17792/17792 | `shasum -a 256 -c` → **OK_count=17792，FAIL_count=0** | PASS |
| 构建指纹 | ao-mcp dist 196/`a1fbf6e9…`、core 316/`7fbe43b5…`、依赖 96/`3338f4b3…`；decision dist 32/`bc429f10…`、依赖 1/`4b204b1b…`；入口 `1e63c2f2…`/`137b0da2…`/`efd1fc79…` | `node verify-fingerprints.mjs` → `ao-mcp: dist=OK core_dist=OK dependency=OK` / `ao-recall-decision: dist=OK core_dist=OK dependency=OK`；manifest 内三入口摘要与简报逐字一致 | PASS |

证据：`r2-evidence/logs/release-verify.log`、`r2-evidence/logs/candidate-verify.log`、`r2-evidence/logs/driver-final-rerun.log`

### 2.2 执行的命令（全部在私有副本，只读源）

```
# 冻结身份
shasum -a 256 {release-manifest.json,RELEASE.sha256,candidate.sha256}      # 摘要核对
shasum -a 256 -c RELEASE.sha256                                            # 17792/17792 OK
shasum -a 256 -c openspec/.../candidate.sha256                             # 95/95 OK
node verify-fingerprints.mjs                                               # 全 OK

# 私有副本（APFS clonefile，4 秒）
cp -Rc <worktree> $T/ws ; rm -f $T/ws/.git ; git -C $T/ws init             # 副本内 git init，不对真仓做任何 git 写操作
cp -Rc <frozen release> $T/release-final

# 端到端 + 恢复（针对最终冻结摘要的私有副本）
node openspec/.../verify-acceptance.mjs --release=$T/release-final --run-root=$T/run-verify/run --out=$T/out/verify-acceptance-final.json
node openspec/changes/g03-wb-01-daily-candidate/scripts/recovery-rehearsal.mjs --release=$T/release-final --run-root=$T/run-recovery/run --out=$T/out/recovery-final.json

# 工程门禁（副本内）
tsc -p {ao-core,ao-mcp,ao-cli,ao-recall-decision}/tsconfig.build.json --noEmit ; 同上不带 --noEmit
vitest run                                                                 # 全量
node packages/*/scripts/smoke.mjs                                          # 4 个 smoke
PYTHONPATH=src python3 tests/consumer/verify_dda_contract.py --contract <DDA 已发布契约>
PYTHONPATH=src python3 tests/consumer/verify_repository_boundary.py
python3 -m compileall -q src tests

# 变异（16 个，含 3 个本复核者自设）
python3 $T/scripts/rr-run-mutations.py                                     # vitest 定向：acceptance.test.ts + recall-acceptance.test.ts
python3 $T/scripts/rr-run-e2e-mutation.py {E5…,E4…,E22…}                   # 重建 dist → 覆盖私有发布副本 → 重生 RELEASE.sha256 → 跑 108 项
node $T/scripts/rr-probe-z1-release-integrity.mjs $T                       # upstream 角色真实进程探针
node $T/scripts/rr-probe-preview-z1.mjs $T                                 # preview 角色真实进程探针（修正前序脚本缺 --read-only-preview）
```

### 2.3 复跑结果

| 检查 | 本复核者独立结果 | 与 `result.md` 对比 |
|---|---|---|
| `verify-acceptance.mjs`（最终冻结副本） | **108/108 PASS，`status=COMPLETED`**，`summary.conclusion=PASS`，0 失败项；记录摘要 `f6b80f…`/`582010…`/`f73b5d…`、`candidate_item_count=95` | 一致 |
| `recovery-rehearsal.mjs`（最终冻结副本） | **27/27 PASS**，摘要 `582010…`/`f73b5d…` | 一致 |
| 发布副本运行后完整性 | 运行前后 `RELEASE.sha256`/`release-manifest.json` 摘要不变 | — |
| `typecheck` / `build` | 4 包全 OK | 一致 |
| `vitest run`（全量） | **Test Files 78 passed \| 1 skipped (79)；Tests 2080 passed \| 12 skipped (2092)** | **逐项一致** |
| `smoke` ×4 | 全 OK；通用 MCP **7 / 8** 工具；decision 仅绑 127.0.0.1 | 一致 |
| Python 契约 | `result=PASS`，`contract_version=1.3.1`，`consumption_version=1.1.0`，`available_assets=21`，**`rejection_cases=20`** | 一致 |
| Python 边界 | `result=PASS`，**`violations=0`**（副本扫描 8664 文件；作者侧 8437，差异来自副本内新建 `.git`） | 一致 |
| `compileall` | OK | 一致 |
| 12 项跳过分布 | `recall-live-regressions` 7（整文件跳过）+ `recall-doa-gate` 2 + `recall-anomaly-isolated` 1 + `dka-recall-loader` 1 + `doa-recall-shacl` 1 = **12** | 与 `result.md:52-56` 逐行一致 |

证据：`r2-evidence/logs/engineering-rerun.log`、`r2-evidence/logs/python-contract-rerun.log`、`r2-evidence/out/verify-acceptance-final.json`、`r2-evidence/out/recovery-final.json`

> 说明：本复核者首次跑 Python 契约时误把 AO 侧消费描述符 `contracts/dda-consumption-v1.json` 当作 `--contract` 入参，报「契约版本格式无效」。这是**复核者自己的调用错误**，非产品缺陷；改用 DDA 已发布契约 `domain-data-contract-v1.json`（只读）后与作者结果完全一致。

---

## 3. 首轮发现逐项矩阵

### 3.1 Z1（阻断）依赖内容漂移未被入口守卫检出 → **已修复，PASS**

| 维度 | 内容 |
|---|---|
| 基准条目 | 首轮 `review-summary.json` blocking Z1（AC-A2）；`acceptance.ts:243-253,848-885` |
| 预期 | 发布目录内任一文件**内容**漂移（含 `.pnpm` 目录名指纹看不见的依赖内部文件）与任何**额外文件**，必须在**占用之前**被拒，三端一致 |
| 实际代码 | `packages/ao-core/src/acceptance.ts:860-905` 新增 `verifyReleaseEntries()`：解析 `RELEASE.sha256` → 拒绝非法/绝对/`..`/重复条目 → **对比实际文件集合与清单集合**（额外与缺失都拒）→ 逐条 `realpath`  containment + `lstat` 普通文件 + **逐文件 sha256 内容比对**；`acceptance.ts:931` `if (options.fullRelease !== false) verifyReleaseEntries(...)`（**默认即全量**）；`acceptance.ts:1026` 启动路径传 `fullRelease: options.fullRelease !== false`。快路径仅出现在 `acceptance-preview.ts:79` 的**逐请求** `requestGuard` 与 `profile.ts:452` 的**逐次调用** loader 内 |
| 证据 A（单测变异） | 5/5 KILLED：`M19_release_entries_never_verified`、`M20_startup_uses_quick_release_check`、`M21_release_entry_content_hash_not_compared`、`M22_release_file_set_not_compared`（**前序 SURVIVED → 现 KILLED**）、`M24_extra_files_allowed_len_compare`（**本复核者自设**：把 `!==` 改成 `<`，只拒缺失、放过额外文件 → 仍 KILLED，证明测试钉的是「额外文件被拒」而非仅「数量不同」） |
| 证据 B（真实进程探针 · upstream 角色） | 对**最终冻结发布私有副本**篡改 `@modelcontextprotocol/sdk/dist/esm/server/stdio.js`（位于既有 `.pnpm` 条目内，目录名指纹不可见）→ `exit=1`、`rejected=true`（`ACCEPTANCE_BUILD_MISMATCH`）、`occupancyCreated=false`；额外文件 `.pnpm/dep@1/node_modules/rr-extra-probe.js` → `exit=1`、`rejected=true`、`occupancyCreated=false`；对照组与还原后对照均正常启动并暴露 **3 项**上游工具 |
| 证据 C（真实进程探针 · preview 角色） | **修正前序探针脚本缺陷后**新增：带 `--read-only-preview` 启动 → 依赖内容篡改 `exit=1`、`codes=[ACCEPTANCE_BUILD_MISMATCH]`、`started_listening=false`、`occupancyCreated=false`；额外文件同结果；对照/还原后对照均 `listening on http://127.0.0.1:57831`（非 18799）且 `occupancy=true` |
| 证据 D（端到端） | `verify-acceptance-final.json` 中 `package.dependency_content_tamper_rejected=true`（`outcome_kind=EXPECTED_REJECTION`、`reason_matched=true`）、`package.dependency_tamper_no_occupancy=true` |
| 差异 | 无 |
| 结论 | **通过** |

### 3.2 Z2（阻断）逐次复核守卫无测试 → **已修复，PASS**

| 维度 | 内容 |
|---|---|
| 基准条目 | 首轮 blocking Z2（AC-A3）；`runtime-server.ts:256-276`、`upstream-server.ts:71-102` |
| 预期 | 必须有**确定性**测试钉住「每次调用都重新复核」；把逐次复核去掉后测试必须失败 |
| 实际代码 | `upstream-server.ts:71-102`、`runtime-server.ts:257-289`：外层包装在 `tool.handler` **前后各调一次** `profileLoader(...)`，`AcceptanceGuardError → ACCEPTANCE_GUARD_STOPPED`，其它 → `TOOL_INTERNAL_ERROR` |
| 新增测试 | `verify-acceptance.mjs:1159-1200` 假时钟场景：`now: () => fakeNow` 注入两端 → 先调用成功（`per_call.before_clock_advance_ok`）→ `fakeNow += 300s`（`validMs=120s`，已越过 `valid_to`）→ 再调用必须 `ACCEPTANCE_GUARD_STOPPED`。**不依赖 200ms 监视线程**，确定性 |
| 证据 A（最终版正向） | `per_call.before_clock_advance_ok / upstream_rechecks_each_call / runtime_rechecks_each_call` 三项全 PASS；`scenarios.per_call_guard = {before_ok:true, upstream_after:"ACCEPTANCE_GUARD_STOPPED", runtime_after:"ACCEPTANCE_GUARD_STOPPED"}` |
| 证据 B（变异 E4：移除两端外层守卫） | **KILLED**：108 项中 106 PASS / 2 FAIL，失败项正是两条 `per_call.*`（返回 `TOOL_INTERNAL_ERROR` 而非 `ACCEPTANCE_GUARD_STOPPED`）。与前序 15:48 结果一致，本次针对最终版本重跑复现 |
| 证据 C（变异 E5：loader 首次验证后缓存画像 —— 前序未完成项） | **KILLED**：106/108，失败项为两条 `per_call.*`。**这是最强证据**：越过 `valid_to` 后两端返回的是**正常成功载荷**（upstream `{"contract_id":"domain-data-contract",…}`；runtime `{"ok":true,"data":{…}}`），即「验一次就信任」会让过期许可继续出数，而新测试确实抓住了它 |
| 差异 | 无 |
| 结论 | **通过**（前序 `NOT_PROVED` 占位已由本复核者实跑替换） |

### 3.3 Y1 签名反例失真 → **已修复，PASS**

- 实际代码：`acceptance.ts:1002-1006` 强制 `signature.key_id === payload.authority.key_id`，否则 `ACCEPTANCE_SIGNATURE_INVALID`；`verifySignedEnvelope` 验签失败统一 `ACCEPTANCE_SIGNATURE_INVALID`。
- 新测试：`acceptance.test.ts:277-291` 三例——① 受信 `key_id` + 另一把私钥签名 → `ACCEPTANCE_SIGNATURE_INVALID`；② 未知 `key_id` → `ACCEPTANCE_TRUST_INVALID`；③ 篡改正文且撤回记录按篡改后字节合法签名 → 仍 `ACCEPTANCE_SIGNATURE_INVALID`。三例都先写 `active` 撤回记录，**排除首轮指出的「靠撤回绑定不符蒙过」路径**。
- 变异：`M5_signature_verify_bypassed`、`M5b_verify_call_replaced_by_true` 均 **KILLED**。
- RED 真实性：`evidence/red-z1-y1-y4.log`（15:08:36）显示修复前该测试真实失败——`expected … /ACCEPTANCE_SIGNATURE_INVALID/ but got '[ACCEPTANCE_PERMIT_INVALID] Ed25519 签…'`，且引用行号 `acceptance.test.ts:280` 与最终文件对应该断言 → **RED 对应本次测试**。
- 结论：**通过**

### 3.4 Y2 实际改面超出规格 §3 → **已修复，PASS（1 项建议）**

本复核者用「r2 候选 73 项 vs A 候选 95 项」逐条比对**摘要**（非仅文件名），精确界定 A 阶段改面：

- A 新增文件 22 项；A 修改的既有文件 **7 项**：`ao-mcp/package.json`、`ao-mcp/src/index.ts`、`ao-mcp/src/runtime/recall-parquet-adapter.ts`、`ao-mcp/src/runtime/recall-tools.ts`、`ao-mcp/src/upstream/recall-monthly.ts`、`ao-recall-decision/src/server.ts`、`ao-recall-decision/src/types.ts`；r2 的 73 项**无一缺失**。
- `spec.md §3.1` 列出的 4 个共享文件与上述**实质性行为改动**完全对应；其余 3 项（`package.json` bin 入口、`ao-mcp/src/index.ts` 导出、`ao-recall-decision/src/types.ts` 类型）落在 §3 已授权的「各包必要导出/类型/包入口」内。
- 逐文件核对 §3.1 描述与真实 diff（基线 = r2 工作树，已验证 r2 工作树文件摘要与 r2 候选**逐字节一致**）：
  - `recall-parquet-adapter.ts`：Python 守卫线程严格由 `if _acceptance_guard_raw:` 门控，未注入 `AO_RECALL_ACCEPTANCE_PY_GUARD` 时**不启动线程**；`mergedChildEnv(undefined)` 等价于原 `execFileSync` 默认继承 `process.env` → 日常/通用行为不变。**与 §3.1 一致**
  - `recall-tools.ts`（runtime，+5/-2）：新增 `acceptanceTrust` 分支要求 `status==='temporary_acceptance_only' && candidate_use==='temporary_acceptance_only' && acceptance!==undefined`，且**仍继续调用** `monthlyAllowsTool`。**与 §3.1 一致**
  - `recall-monthly.ts`：仅扩展 3 处类型联合 + `monthlyAllowsTool` 新增 acceptance 分支（要求 `permit_sha256===qualification_sha256`、固定 purpose、六项齐全且顺序一致）；日常分支把公共条件上提为提前返回，**语义等价**（`daily_use/business_writes/activated/allowedTools.includes` 逐条对照）。**与 §3.1 一致**
  - `server.ts`（+8）：仅新增可选 `requestGuard`，未传时行为不变。**与 §3.1 一致**
- 全量 2080 测试 + 通用 7/8 smoke 由本复核者独立复跑通过 → §3.1「不改变日常/通用行为」的声称得到实测支撑。
- **差异（建议 J9）**：`ao-recall-decision/src/types.ts` 是 `server.ts` 的 `requestGuard` 钩子的类型半边，属实改动但未在 §3.1 点名。
- 结论：**通过**

### 3.5 Y3 `result.md` 缺失 / 跳过理由 / RED / 硬编码声明 → **实质修复，但引用了不存在的产物（应修 N1）**

已核实修复：`result.md` 存在（10017 字节，摘要 `74ae59f3…2fcf`）；其所有数值与本复核者独立复跑**逐项一致**（108/108、27/27、78+1/2080+12、契约 20、边界 0、指纹全套）；12 项跳过按文件逐项给出理由且与 vitest 输出吻合；`verify-acceptance.mjs:76-88` 的 `claims` 三项现已**自带限定语**——`real_002_package_reads.basis` 明写「本条目为声明＋旁证，**不是内核级读取审计**」，`result.md:11,65` 亦标「声明＋旁证」，符合状态词真实性要求。

未闭环部分见 §5 发现 **N1**（`result.md:29,48` 引用的 `review.md` 不存在；复核档位自述为「轻量档」与规则冲突）与 **J10**（引用的 `green-targeted-unit.log` 为 8 项测试，最终套件为 11 项，属陈旧产物）。

### 3.6 Y4 交付目录越界 / permit_sha 绑定无直接测试 → **已修复，PASS**

| 变异 | 目标 | 前序结果 | 本次结果 | 钉住它的测试 |
|---|---|---|---|---|
| `M13_delivery_dir_outside_evidence_root_accepted` | `profile.ts:472-474` | KILLED | **KILLED** | `recall-acceptance.test.ts:155-156`（同时打 `assertAcceptanceRuntimeDbAndPaths` 与 `assertRuntimeDeliveryEnv` 两个入口） |
| `M13b_recall_db_outside_evidence_root_accepted` | `runtime-server.ts:131-133` | ANCHOR-ERROR / 误记 SURVIVED | **KILLED** | `recall-acceptance.test.ts:157-158` |
| `M6b_recall_db_hardlink_nlink_not_rejected` | `runtime-server.ts:75` | **SURVIVED** | **KILLED** | `recall-acceptance.test.ts:159-163`（对**空文件**建硬链接使 `nlink=2`，排除「靠非空库检查蒙过」） |
| `M7_permit_sha_binding_removed` | `recall-monthly.ts:719` | KILLED | **KILLED** | `recall-acceptance.test.ts:90-92`（`permit_sha256` 改成 `'b'*64` 必须拒） |
| `M18_evidence_root_protected_roots_not_enforced` | `acceptance.ts:753-755` | **SURVIVED** | **KILLED** | `acceptance.test.ts:346-362`（证据根落在 `snapshots_dir` 内 → `ACCEPTANCE_EVIDENCE_ROOT_INVALID`） |
| `M22_release_file_set_not_compared` | `acceptance.ts:880-883` | **SURVIVED** | **KILLED** | `acceptance.test.ts:339-344` |
| `M17_recorded_at_rollback_not_rejected` | `acceptance.ts` 撤回监视 | KILLED | **KILLED** | `acceptance.test.ts:412`（J7） |

基线：定向套件 `acceptance.test.ts` + `recall-acceptance.test.ts` 在**未变异最终源码**上 **11/11 PASS**（9 + 2），与简报「11 tests」一致。
变异后完整性：`POST-RUN-SOURCE-DRIFT: none`，每个变异 `restored=True`（用内存备份还原，全程未用 `git checkout`）。
结论：**通过**

### 3.7 Y5 规格缺确认状态行 → **已修复，PASS**

- `spec.md:3`：`状态：A 阶段规格已确认（用户，2026-12-21；DAPM《A阶段三仓核收与交接》2026-12-21T13:32:47+08:00 记录"用户已批准第一阶段 A 及附条件的 B"，实现文件最早 mtime 13:47 晚于确认）`。
- `spec.md:6-7` 引用用户授权原话，**连带边界一起引**：「A 通过后再执行 B」「暂不提交、推送或切换产品，WorkBuddy 真实对话另行授权」「需要我裁决的事项集中提出」——符合全局规则「引用授权连边界一起引」，未出现拆半句或批量授权当逐项确认。
- **确认门真实性自行核验**：本复核者独立统计 A 阶段实现文件最早 mtime = `recall-monthly.ts` **13:47:19**（其后 `recall-tools.ts` 13:47:22、`recall-parquet-adapter.ts` 13:47:30、`upstream-server.ts` 13:49:08、`server.ts` 13:49:18），**全部晚于** 13:32:47 的确认记录 → 确认早于实现，非「先写好再补确认」。
- 结论：**通过**

### 3.8 J1–J8 建议项

| 编号 | 首轮内容 | 处置 | 本复核者核验 |
|---|---|---|---|
| J1 | 崩溃时旧 PASS 证据不失效 | **闭环** | `verify-acceptance.mjs:38-40` 启动即把 `--out` 覆写为 `{status:IN_PROGRESS, summary.conclusion:NOT_PROVED}`。前序中断留下的 E5 文件正是该占位 → 机制经实证有效 |
| J2 | 运行端包装器错误码 masking | **部分闭环 → 残留 J11** | 验收两端外层包装已区分 `AcceptanceGuardError → ACCEPTANCE_GUARD_STOPPED`（`upstream-server.ts:80-99`、`runtime-server.ts:266-285`）；但共享内层包装仍把**任何**异常压成 `TOOL_INTERNAL_ERROR`（见 J11） |
| J3 | `nlink>1` 与证据根落在受保护来源内未拒 | **闭环** | `M6b`、`M18` 均 KILLED；`runtime-server.ts:75`、`acceptance.ts:753-755` |
| J4 | 运行中同尺寸表替换不可见 | **已披露，未做检测 → 残留 J12** | `config/acceptance-permit-spec.md:44` 明写「不逐次重读 1.3GB 三表，**运行窗口内不得有其他进程改动快照**」；Python 守卫监视集合仅 permit/trust/revocation/claim/attach（`runtime-server.ts:177-183`），不含快照表；逐次快照复核为 `fullTables:false`（仅重钉 manifest 摘要） |
| J5 | 夹具补桶边界会员 | **闭环** | `independent.fixture_boundary_members` PASS；`result.md:28` 列 R3/4、6/7、12/13、24/25 边界合成会员；首轮 P6 探针已覆盖 R=0..27 |
| J6 | 入口命名统一 | **闭环** | `ao-mcp/package.json` bin = `ao-recall-acceptance-upstream-mcp` / `ao-recall-acceptance-runtime-mcp`；`ao-recall-decision/package.json` bin = `ao-recall-acceptance-preview` → 与 `spec.md` AC-A1 逐字一致 |
| J7 | 撤回记录单调性 | **闭环** | `M17` KILLED；`acceptance.test.ts:412` 专测 `recorded_at` 回退的旧 `active` 记录被拒 |
| J8 | 作者私有目录 9 个残留目录清理 | **闭环** | `<HOME>/.ao/g03-wb-01-002-acceptance/` 下仅剩 `evidence/`、`review/`、前序复核临时目录（本次收尾清理）；无 `verify-run-*`/`recovery-*`/`independent-test-*` 残留；工作树 `.local/` 为空 |

---

## 4. 硬边界与专项检查

| 检查 | 方法与结果 | 结论 |
|---|---|---|
| B 未启动 | 私有基目录下无任何 B 窗口目录 / `WIN-*` / `acceptance-permit.json`（`find` 仅命中本复核者自己的日志文件名）；`release-manifest.json`：`activation_state=inactive`、`current_symlink_created=false`、`acceptance.valid_permit_issued=false`、`acceptance.b_occupied=false` | PASS |
| 未打开/扫描/哈希真实 002 包 | `verify-acceptance.mjs` 全文绝对路径清单仅 4 条：私有基目录、本发布、DAPM 交接根、`G03-WB-01-第一阶段/DOA/recall-002-readonly.json`（**只作反例输入**，用于 `auth.old_qualification_only_rejected` / `auth.synthetic_flags_do_not_grant` 两个「必须被拒」用例，见 J13）；无任何真实快照目录/原库路径。本复核者未对真实 002 包做任何读操作 | PASS |
| 18799 仅被动 | 仅 `lsof -nP -iTCP:18799` 与 `ps` 被动查询：占用者为**既有正式** `Audience-Operation-Workspace/packages/ao-recall-decision/dist/bin/decision-server.js`，PID 752，启动 `07:23:23`（早于 A 开工 13:39），复核结束时 `ELAPSED=08:48:32` **未重启**。未发起任何请求、未停用 | PASS |
| 三仓原件未改 | 三仓 HEAD 与前序记录一致（DDA `6e8dfc5d3ddd`、DKA `5b729c8e9aa8`、DOA `22ecb80de6e7`）；脏文件（1/5/13 项）mtime 全为 **12-19 / 12-20**，均早于 A 开工且属其它工单（member-order-daily、recall-monthly-compatibility）；DDA/DOA 仅未跟踪新增，无跟踪文件修改 | PASS |
| 正式环境未改 | `~/.ao/releases/current` **不存在**；`~/.workbuddy/{mcp,settings,models}.json` 与 `skills/ao-member-recall` mtime 与前序 15:47 记录**逐条一致**（07:42:21 / 12-18 / 12-20 / 12-15）；`~/.ao/secrets` mtime 12-14 未动；`release-manifest.json.production_config_touched=false` | PASS |
| 无有效许可 / 私钥 | 对 **95 项候选逐一扫描** `BEGIN PRIVATE KEY` / 非 `REPLACE_WITH` 的 Ed25519 签名块 → **0 命中**；发布 `config/*.json` 三份模板全部为 `REPLACE_WITH_*` 占位（4 / 43 / 5 处）；`grep -rl "privateKey\|private_key_pem"` 于发布 JSON → 0 命中 | PASS |
| 无真实业务数据入发布 | 发布内非 `node_modules` 文件 246 个，扫 `mk_[0-9a-f]{64}` / `member_key` 实值 → **0 命中** | PASS |
| 不重复建设（硬约束 3） | A 未新建上游底表/清洗/本体；`independent-recompute.py` 仅 stdlib + `duckdb`，**不 import 任何 AO 模块**（`grep packages/\|@ao/\|ao-core\|ao-mcp` → 0 命中），满足 AC-A7「不使用 AO 源码/函数」 | PASS |
| 结果可追溯（硬约束 6） | 发布 `release-manifest.json` 记录 branch/baseline_commit/lockfile 摘要/两包 dist 与依赖指纹/三入口摘要/上游静态资格基线摘要；证据 JSON 记录候选与发布三摘要 | PASS（但 `result.md` 自身不在冻结集内，见 J14） |
| 隐藏副作用 | 变异与探针全部在私有副本；结束后 `release-probe` 逐条复核 **17792/17792 OK**、无 `*extra-probe*` 残留、`release-final` 摘要不变、`ws` 四个变异目标与 `pristine-src` **逐字节一致**、无残留 node 进程 | PASS |
| 状态词真实性 | `result.md` 未把跳过/未运行写成 PASS；`claims` 三项自带「声明＋旁证」限定；覆盖率未达阈值一项被明确排除在门禁外并说明（`result.md:60`） | PASS（除 N1 的档位自述与 `review.md` 引用） |

---

## 5. 分级发现

### 阻断（0 项）

无。

### 应修（1 项）

**N1 · `result.md` 引用不存在的 `review.md`，并把最终复核自述为「轻量档」**
- 位置：`openspec/changes/g03-wb-01-002-acceptance/result.md:29`（「最终轻量档复验记录见 `review.md`」）、`:48`（「修复重冻后最终轻量档复核见 `review.md`」，证据列同时列 `review.md`）
- 事实：`openspec/changes/g03-wb-01-002-acceptance/review.md` **不存在**（`ls` 报 No such file），也不在 95 项候选内；本复核者完成的最终复核记录落在 `<HOME>/.ao/g03-wb-01-002-acceptance/review/independent-review-r2.md`。
- 影响：① `docs/engineering-workflow.md:43` 要求「需复核时附 `review.md`」，交付记录指向空文件，最关键的独立复核门在记录层不可追溯；② 档位自述与 `docs/engineering-workflow.md:29` 冲突——本轮修复触及构建/依赖完整性（数据边界）与规格措辞，且上一轮存在阻断项，**必须全量档**，写成「轻量档」会让后续会话误判复核强度。
- 修复代价：**不需要重新冻结**。已核实 `result.md`、`review.md` 均不在 `candidate.sha256`（95 项）内，也不在 `RELEASE.sha256`（17792 项）与 `source-changes.patch` 内（该 patch 仅含 `spec.md`）。
- 建议动作（PM-Agent）：由本报告生成 `openspec/changes/g03-wb-01-002-acceptance/review.md`；把 `result.md:29,48` 的「轻量档」改为「全量档（替代接替）」并把 `review.md` 引用指向实际落盘路径；顺带处理 J10。

### 建议（6 项）

**J9 · §3.1 未点名 `ao-recall-decision/src/types.ts`**
`packages/ao-recall-decision/src/types.ts:66-67` 新增可选 `requestGuard?: () => void | Promise<void>`，是 §3.1 所列 `server.ts` 钩子的类型半边。虽落在 §3「各包必要导出/类型/包入口」授权内，但 §3.1 逐文件清单漏列，DAPM 追认时看到的清单与实际共享文件面差 1 项。建议在 §3.1 补一行。

**J10 · `result.md` 引用的 GREEN 证据已陈旧**
`result.md:47` 引 `green-targeted-unit.log`（15:10:07，**8** 项测试）作为「修复后 GREEN」，而最终冻结套件为 **11** 项（15:51 新增额外文件 / 受保护证据根 / `recorded_at` 回退三测）。该日志对 Z1/Y1 两测仍有效，但不覆盖最终套件。本复核者已在最终源码上取得当前基线 **11/11 PASS**（`r2-evidence/logs/rr-mutations.log` 首行 `BASELINE-PASS`）与全量 **2080 passed**，实质无缺口；建议把当前基线补进证据列。

**J11 · 共享内层包装仍把守卫错误压成 `TOOL_INTERNAL_ERROR`（J2 残留）**
`packages/ao-mcp/src/upstream/recall-tools.ts:302-320` 与 `packages/ao-mcp/src/runtime/recall-tools.ts:1421-1439` 的 `catch` 不区分 `AcceptanceGuardError`，一律输出 `code:'TOOL_INTERNAL_ERROR'`，原错误码只留在 message 文本里。实证：E4 变异（移除外层守卫）后两端返回 `{"code":"TOOL_INTERNAL_ERROR","message":"[ACCEPTANCE_PERMIT_EXPIRED] 许可尚未生效或已过期"}`。
影响：**fail-closed 未被破坏**（调用照样被拒、进程照样停机、事件照样落盘，`per_call.*` 与 `expiry.*`/`revocation.*` 全 PASS）；仅是当守卫在 handler **内部**触发时错误码失真，前台白话层与轨迹抽屉会把它归到「内部错误」而非「验收已停止」。建议内层同样先判 `AcceptanceGuardError` 再兜底。

**J12 · 运行窗口内快照表被同尺寸替换不可检测（J4 残留，已披露）**
Python 守卫监视集合为 permit/trust/revocation/claim/attach 五个文件（`runtime-server.ts:177-183`），不含快照三表；逐次快照复核用 `fullTables:false`，只重钉 `manifest.json` 摘要（`profile.ts:248-265,347-352`）。`config/acceptance-permit-spec.md:44` 已把它写成运行前置条件（「运行窗口内不得有其他进程改动快照」），属**已披露的运营约束**而非隐藏缺陷。A 阶段仅用合成夹具，风险可接受；**进入 B（真实 002 包）前建议重估**——B 的结论价值直接依赖快照字节在窗口内不变，届时宜把三表摘要纳入守卫监视集合或在窗口结束时复算一次并写入回执。

**J13 · 端到端套件读取一个未被冻结钉住的外部文件**
`verify-acceptance.mjs:581,587` 把 `<HOME>/.codex/visualizations/2026-12-19/01a28ea9…/G03-WB-01-第一阶段/DOA/recall-002-readonly.json` 作为 `auth.old_qualification_only_rejected` / `auth.synthetic_flags_do_not_grant` 的**反例输入**。该路径不在 `release-manifest.json` 钉住范围内（manifest 钉的是 `G03-WB-01-日常候选/DOA/recall-002-daily-candidate.json`）。因两个用例断言的是「必须被拒」，文件缺失或变化都不改变结论，故为弱依赖；但它是套件里唯一指向 DAPM 交接根的实读，建议在脚本内注明「仅作反例、不校验内容」或改用一个明确无效的固定字节串，消除对未钉住外部路径的依赖。

**J14 · `result.md` 不在冻结集内，结果记录本身无完整性钉**
95 项候选含 `spec.md` 与 `config/`、`scripts/`，但**不含 `result.md`**（合理：`result.md` 需引用冻结摘要，存在先后顺序矛盾）。后果是交付的结果记录可被无声改动。建议由 `review.md`（或 PM 回执）记录 `result.md` 的 SHA-256 作为版本钉。本报告已记录：`result.md` = `74ae59f330421614e7f6f1484197ccf99d67c93a4afa059ec97ae29398772fcf`，`spec.md` = `1e20e0dcbe81ff0dd63610342666a0d3a808b99b6cea5efabe24435f79c44090`。

---

## 6. 变异测试汇总（本复核者自跑，最终冻结源码）

定向套件基线：**11/11 PASS**（`acceptance.test.ts` 9 + `recall-acceptance.test.ts` 2）

| 变异 | 文件 | 结果 | 对应发现 |
|---|---|---|---|
| `BASELINE_pristine` | — | **BASELINE-PASS** 11/11 | — |
| `M5_signature_verify_bypassed` | `acceptance.ts` | **KILLED** 1F/10P | Y1 |
| `M5b_verify_call_replaced_by_true` | `acceptance.ts` | **KILLED** 1F/10P | Y1 |
| `M19_release_entries_never_verified` | `acceptance.ts` | **KILLED** 2F/9P | Z1 |
| `M20_startup_uses_quick_release_check` | `acceptance.ts` | **KILLED** 2F/9P | Z1 |
| `M21_release_entry_content_hash_not_compared` | `acceptance.ts` | **KILLED** 1F/10P | Z1 |
| `M22_release_file_set_not_compared` | `acceptance.ts` | **KILLED** 1F/10P | Z1（前序 SURVIVED） |
| `M24_extra_files_allowed_len_compare` ★ | `acceptance.ts` | **KILLED** 1F/10P | Z1（自设：只拒缺失、放过额外） |
| `M17_recorded_at_rollback_not_rejected` | `acceptance.ts` | **KILLED** 1F/10P | J7 |
| `M18_evidence_root_protected_roots_not_enforced` | `acceptance.ts` | **KILLED** 1F/10P | J3（前序 SURVIVED） |
| `M6b_recall_db_hardlink_nlink_not_rejected` | `runtime-server.ts` | **KILLED** 1F/10P | J3（前序 SURVIVED） |
| `M13b_recall_db_outside_evidence_root_accepted` | `runtime-server.ts` | **KILLED** 1F/10P | AC-A4（前序 ANCHOR-ERROR） |
| `M13_delivery_dir_outside_evidence_root_accepted` | `profile.ts` | **KILLED** 1F/10P | Y4 |
| `M7_permit_sha_binding_removed` | `recall-monthly.ts` | **KILLED** 1F/10P | Y4 |
| `M23_per_call_occupancy_reassert_removed` ★ | `profile.ts:454` | **SURVIVED** 11/11 | J15 |
| `M25_per_call_snapshot_recheck_removed` ★ | `profile.ts:456` | **SURVIVED** 11/11 | J15 |
| `E5_profile_loader_cached_after_first_verify` | `profile.ts` | **KILLED** 106/108 | Z2（前序 NOT_PROVED） |
| `E4_per_call_guard_removed` | `runtime-server.ts`+`upstream-server.ts` | **KILLED** 106/108 | Z2 |
| `E22_release_file_set_not_compared`（e2e 版） | `acceptance.ts` | **NOT_RUN**：变异后 `actualFiles`/`expectedFiles` 成为未使用局部量，`tsc` 在 `noUnusedLocals` 下直接编译失败，无法构建端到端变异体 | 由 `M22`/`M24` 单测击杀 + 两个角色的真实进程额外文件探针覆盖 |

★ = 本复核者自设变异（非沿用前序清单）

**J15（建议，源于 ★ 变异）**：`M23`（去掉逐次 loader 内的 `assertAcceptanceRoleOccupancy`）与 `M25`（去掉逐次 loader 内的 `verifyAcceptanceSnapshot(…, {fullTables:false})`）在单测与 108 项端到端中**均不失败**。二者是逐次复核的内层步骤，外层许可/撤回/发布摘要复核仍被 `E4`/`E5` 钉住，故不构成规格违背（AC-A3 的「每次调用复核」指权威撤回记录，已由 `loadAcceptanceContext` 覆盖并被钉住）；但这两层纵深防御目前**无回归保护**。位置：`packages/ao-mcp/src/acceptance/profile.ts:454`、`:456`。建议各补一条定向测试；若 B 阶段依赖「运行中占用被外力清除」或「运行中快照被换」的检测，则应升为应修。

还原纪律：全部变异用内存备份还原，`restored=True` ×14，收尾 `POST-RUN-SOURCE-DRIFT: none`；**全程未使用 `git checkout`/`git restore`**（会连带还原未跟踪文件）；未对真实仓库做任何 git 写操作（副本内 `git init` 仅作用于副本）。

---

## 7. 未验证项

| 项 | 状态 | 说明 |
|---|---|---|
| runtime 角色的依赖内容篡改真实进程探针 | 未单独执行 | 三端启动均走同一 `loadAcceptanceContext`（默认 `fullRelease`）：`upstream-server.ts:47-52`、`runtime-server.ts:209-214`、`acceptance-preview.ts:53-58` 三处调用形态一致，已在 upstream（端到端 `package.dependency_content_tamper_rejected`）与 preview（本次探针）两端实证；runtime 端另需先起 preview 健康检查，成本高于收益，按共享代码路径推定 |
| `E22` 端到端变异 | NOT_RUN | 见 §6，变异体无法通过 `tsc`（未使用局部量）；属性已由单测 + 真实进程探针覆盖 |
| `~/.workbuddy` 内容级基线比对 | 未做 | 沿用首轮口径，仅 stat mtime（A 授权范围外，避免读正式配置内容） |
| DDA 工作区未提交改动全量扫描 | 未做 | 仅对三仓做 `status --porcelain` + mtime 只读核对，未递归扫描真实包父目录 |
| 真实 002 包读取次数 = 0 | 声明＋旁证 | 与 `result.md:65` 同口径。旁证：套件内无真实包路径（仅 J13 的资格 JSON 反例）、发布无私钥/签发路径、候选 95 项无私钥、占用与 run-root 均在私有临时目录并已清理。**非内核级读取审计** |
| 跨机 / 推送 | 不适用 | A 未授权；本机无 upstream 推送动作，未执行任何 git 写操作 |
| B 占用全盘扫描 | 授权范围内未见 | 仅扫私有基目录与发布 manifest 标志位 |
| WorkBuddy 真实对话回放 | 不适用（A 阶段） | 按 `docs/engineering-workflow.md:95`，真实对话回放门禁属 B/上线阶段；**A 阶段产品侧结论不等于模块上线就绪**，B 之前该模块的产品验收上限仍为 `NOT_PROVED` |
| `pnpm test:coverage` | 未跑 | 作者已披露 r2 基线即因全局 branch 阈值 90% 未通过（81.83%），A 未纳入门禁（`result.md:60`）；本复核未重跑，不改变其披露状态 |

---

## 8. 待 DAPM 裁决

1. **4 个共享文件范围变更追认**（`spec.md §3.1`：`recall-parquet-adapter.ts`、`recall-tools.ts`、`recall-monthly.ts`、`ao-recall-decision/server.ts`）。本复核者已逐文件核对 diff 与 §3.1 描述一致、门控严格、日常/通用行为经全量 2080 测试与 7/8 smoke 实测无变化；**建议追认**，并一并把 `ao-recall-decision/src/types.ts`（J9）纳入追认清单，使清单与实际共享改面完全对齐。若不追认，按 §3.1 自述「A 不应通过，B 不得启动」。
2. **Z1 回归处置确认**：启动默认逐条复核 `RELEASE.sha256` 全清单（17792 文件内容 + 集合），换来依赖内容漂移的强防护，代价是启动耗时（本复核实测 upstream 端冷启约 1.9–2.6s，端到端全套 108 项约 94–105s）。**建议接受**；逐次调用已走 `fullRelease:false` 快路径，不影响调用延迟。
3. **N1 闭环责任人**：`review.md` 落盘与 `result.md` 档位/引用更正由 PM-Agent 执行（不需重新冻结）。
4. **B 窗口通知**：A 侧已具备放行条件（无阻断项）；B 仍须 DAPM 关联本终版摘要（`f6b80f…`/`582010…`/`f73b5d…`）的唯一窗口通知，本复核未启动 B、未签发任何有效许可。
5. **J12 是否在 B 前加固**：真实 002 包场景下「窗口内快照字节不变」目前只是运营前置条件而非可检测约束，建议 DAPM 决定是否在 B 前把三表摘要纳入守卫监视或窗口结束时复算入回执。

---

## 9. 简报偏离（作者侧简报 vs 实际）

派发简报整体准确，四项冻结摘要、构建指纹、测试数、修复声称均与仓库现状一致。以下为需修正/补充之处：

1. **简报把前序中间证据当作可用结果的风险已被证实**：简报提示「`e2e-E4_per_call_guard_removed.json` 已显示移除外层守卫时该测试 FAIL（106/108）」——该结论正确，但**同目录下的 `verify-acceptance-frozen-copy.json`（108/108）与 `recovery-frozen-copy.json`（27/27）摘要为 `ff33614c…`/`d13c86be…`，不对应最终冻结版**（其发布副本制于 15:22，早于 15:51 重冻）。简报未标注这一时间差；若直接沿用会拿旧版本的 108/108 当最终版证据。本复核者已针对最终摘要重跑，两份结果均为 PASS，实质结论不变。
2. **简报「M22/M18/M6b 存活项也已补直接测试」正确但未说明前序变异跑于测试改写之前**：`acceptance.test.ts` 与 `recall-acceptance.test.ts` 的 mtime 为 **15:51**，前序变异跑于 **15:39**，故其 SURVIVED 结论对最终版无效。本复核者重跑后三项均 KILLED（含前序 ANCHOR-ERROR 的 `M13b`）。
3. **简报未提 `result.md` 引用了不存在的 `review.md`，也未提档位自述与规则冲突**（发现 N1）；简报「Y3：`result.md` 已存在…请核验其数值与最终摘要一致」只要求核数值，未要求核引用完整性。
4. **简报未提 `green-targeted-unit.log` 已陈旧**（8 项 vs 最终 11 项，发现 J10）。
5. **简报「J2 runtime guard/internal 错误区分…已处理」为部分成立**：验收两端外层已区分，共享内层包装仍压码（发现 J11）。
6. **简报「J4 …均已处理」表述偏宽**：实际是**以规格披露代替检测**（`acceptance-permit-spec.md:44`），非技术上可检测（发现 J12）。
7. **前序复核脚本缺陷（本复核者修正）**：`probe-z1-release-integrity.mjs` 的 preview 角色用例用 `spawnExpect(bins.preview, …)` 启动，**未传 `--read-only-preview`**，进程在 `acceptance-preview.ts:48-50` 的标志检查处即被拒（`ACCEPTANCE_SCOPE_INVALID`），根本走不到发布复核——所以它记录的 `rejected:false` 是脚本缺陷造成的假阴性，**不能读成「preview 角色检不出依赖漂移」**。本复核者另写 `rr-probe-preview-z1.mjs` 带标志重跑，确认 preview 端同样以 `ACCEPTANCE_BUILD_MISMATCH` 拒绝且不产生占用。该缺陷不影响前序任何已上报结论（前序未据此下判断）。

---

## 10. 证据索引

`<HOME>/.ao/g03-wb-01-002-acceptance/review/r2-evidence/`

| 路径 | 内容 |
|---|---|
| `logs/candidate-verify.log` | 候选 95/95 逐条内容复核 |
| `logs/release-verify.log` | RELEASE 17792/17792 逐条内容复核 + `verify-fingerprints.mjs` 全 OK |
| `logs/driver-final-rerun.log` | 最终冻结副本运行前后摘要、108/108 与 27/27 的调用记录 |
| `out/verify-acceptance-final.json` | 端到端 108 项完整结果（含 `claims`、`scenarios.per_call_guard`、全部 check 明细） |
| `out/recovery-final.json` | 模拟恢复 27 项完整结果 |
| `logs/engineering-rerun.log` | typecheck / build / vitest 全量 / 4×smoke / 边界 / compileall |
| `logs/python-contract-rerun.log` | DDA 契约消费校验 PASS（20 拒绝路径） |
| `logs/rr-mutations.log`、`out/rr-mutation-results.json` | 16 项 vitest 变异（基线 + 13 KILLED + 2 SURVIVED + 还原核验） |
| `logs/driver-probe-e2e.log`、`out/rr-e2e-E5_*-runner.json`、`out/rr-e2e-E4_*-runner.json` | E5/E4 端到端变异击杀记录、E22 构建失败记录 |
| `logs/e5-kill-detail.txt` | E5 变异下两端在越过 `valid_to` 后返回正常成功载荷的原文 |
| `out/rr-probe-z1-release-integrity.json` | Z1 真实进程探针（upstream 角色 + 对照 + 还原后对照） |
| `out/rr-probe-preview-z1.json` | Z1 真实进程探针（preview 角色，修正 `--read-only-preview` 后） |
| `scripts/` | 本复核者全部脚本（变异、端到端变异、两个探针、两个 driver、probe-lib、RELEASE 重生器），可复现 |
| `prior-r2-salvage/` | 从前序临时目录抢救的 4 份关键中间证据（E4 runner、E5 占位、变异目标摘要锚、前序变异汇总），供追溯中断点 |

首轮全量复核记录（保留不动）：`review/independent-review.md`、`review/evidence/review-summary.json`、`review/evidence/`

---

## 11. 收尾与清理

- 私有临时目录 `<HOME>/.ao/g03-wb-01-002-acceptance/review-replace-20261221/`（含 `ws` 168M、`release-final` 62M、`release-probe`、`release-mut`、run-root）：**已删除**
- 前序复核临时目录 `<HOME>/.ao/g03-wb-01-002-acceptance/review-independent-r2-20261221152802/`：**已删除**（关键中间证据先抢救至 `review/r2-evidence/prior-r2-salvage/`）
- 保留：`review/independent-review.md`（首轮）、`review/independent-review-r2.md`（本报告）、`review/evidence/`、`review/r2-evidence/`、`evidence/`（作者侧，未改动）
- 作者工作树、冻结发布、正式环境、三仓：**零写入**（`release-probe`/`release-mut` 均为私有副本；变异只在副本；`ws` 内 `git init` 只作用于副本）
- 清理后磁盘可用空间：见 `review/r2-evidence/logs/cleanup.log`

## N1 闭环记录（PM-Agent，2026-12-21 收口）

- 本报告已落盘为 `openspec/changes/g03-wb-01-002-acceptance/review.md`。
- `result.md` 已将复核档位更正为“全量档（替代接替）”，并记录最终复核 PASS；同时补充说明 `ao-recall-decision/src/types.ts` 仅追加可选 `requestGuard` 类型声明，建议列入 DAPM 追认清单。
- 本次文档闭环不修改候选清单、发布物、构建或证据冻结摘要。
