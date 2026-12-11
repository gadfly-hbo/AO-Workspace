# AO v2 规格增补 A1 · 老客复购召回专题

版本 v0.1（草案）· 2026-12-11 · 起草：AO PM-Agent

> **状态：草案 · 待用户确认冻结。** 本文是 [v2 双模规格书](ao-workbench-v2-agent-spec.md) 的增补版本（D3），**不改写 v2 已冻结内容**，只做追加；冲突时以本增补对本专题的约定为准。上游三仓部分只写 AO 侧消费契约与接口（D6），上游需求见 [AO 对上游三仓需求单](../collaboration/member-recall-upstream-requirements.md)。
>
> 决策依据：[讨论稿 · 第八章 D1–D16 / P1–P4](../discussions/2026-12-11-member-recall-four-repo-discussion.md)。

## 1. 定位、范围与不做

### 1.1 定位

- **独立专题**「老客召回」（D1）：不占用 M 编号，与 M1–M7 并列；复用 `ao-core`、双层 MCP、`AoPiHost`、Runtime Store、双模同步与克制 UI。
- **双形态**：形态 A 工作台专题（智能助手 ↔ 传统模式实时同步）；形态 B 独立 Skill `ao-member-recall` + 双层 MCP，**Pi 与 WorkBuddy 同时验收认证**（D4）。
- **一期闭环**：看清盘子（L1）→ 预警流失（L2）→ 策略召回（L3）→ 次月复盘（L4），全部基于**去重人数与月度活跃**口径。

### 1.2 对 v2 冻结条款的增补

| v2 条款 | 增补内容 |
|---|---|
| NG-05「首批仅认证 Pi」 | 对本专题增补 WorkBuddy 认证（§7）；v2 其余 6 个 Skill 的宿主范围不变 |
| §2.3「15 个工具」 | 追加 7 个工具（§4），总计 22 个 |
| §2.6「7 类硬门禁」 | 追加本专题 8 类门禁（§3），原 7 类不变 |
| §3.2「6 个 Skill」 | 追加第 7 个 Skill `ao-member-recall`；`ao-copilot` 增加召回意图路由 |
| §2.2 溯源元包 | 追加可选字段 `dka_entry_versions`、`skill_version`、`review_snapshot_id`（向后兼容） |
| §5.4 9 张逻辑台账 | 追加 4 张召回台账（§5） |

### 1.3 明确不做（NG-R）

| 编号 | 不做 | 说明 |
|---|---|---|
| NG-R1 | 金额、客单价、退款冲销、发券 ROI | 上游无数据；一律 Fail-Closed（`CAPABILITY_GAP_BLOCKED`），二期接入交易数据后解锁 |
| NG-R2 | 年龄段切片与圈选 | D9 本期不引入 |
| NG-R3 | AO 内出现真实手机号 | 只流通 `member_key`；名单还原由 DDA 保险箱本地脚本完成，不经 LLM |
| NG-R4 | 自动外呼、短信、企微群发 | AO 只签发工单与导出请求，触达由门店线下执行 |
| NG-R5 | 与 M1–M7 联动（PLS 叠加、货品匹配、CG 内容工单） | 二期路线（讨论稿第七章） |
| NG-R6 | 在 AO 内训练流失预测模型 | 一期为确定性规则 |

---

## 2. 确定性口径（`ao-core` 实现，LLM 不得心算）

记号：`S` = 统计起点月；`T` = 分析月；`active(m, t)` = 会员 `m` 在月 `t` 有活跃记录；已确认剔除的高频异常号在所有计算中隔离（§2.6）。

### 2.1 起点配置（D7）

- `start_mode = "fixed"`：`S` 为固定月份（如 `2024-01`）；
- `start_mode = "rolling"`：`S = T − (rolling_months − 1)`，`rolling_months` 默认 24；
- `S` 早于 DDA 快照 `coverage_min_month` 时 Fail-Closed（`COVERAGE_INSUFFICIENT`）。

### 2.2 L1 全周期来源矩阵（继承 `ezr-member-source-analysis` 零差异口径）

对 `T` 月每个活跃会员 `m`：

1. `prev = max{ t | S ≤ t < T, active(m, t) }` 存在 → 归入 `prev` 列（**最近月互斥**）；
2. 否则若 `first_order_date ≥ S 月首日` → **纯新客**；
3. 其余进入**起点前历史**，按减法得出：

$$
\text{起点前历史}_T = C_T - \sum_{t=S}^{T-1}\text{归属}_{T,t} - \text{纯新客}_T
$$

- 行恒等式：`各月归属 + 起点前历史 + 纯新客 = C_T`；占比分母一律为 `C_T`（单行合计 100%）。
- 支持按**最新门店归属**（D10）切片，以及按 §2.3 周期桶折叠列。
- 每次输出调用 DOA shape `MemberOriginMatrix` 自校验，失败即阻断。

### 2.3 L2 沉睡周期与存量池

- **距最近消费月数** `R(m, T) = 月差(T, L)`，`L = max{ t ≤ T | active(m, t) }`；`T` 月活跃记 `R = 0`。（计数基准待 DKA 确认，见 §10-Q2）
- **周期桶**（D8）：

| 桶 | `R` 区间 | 前台白话 |
|---|---|---|
| `B0` | 0–3 | 活跃 |
| `B1` | 4–6 | 预警 |
| `B2` | 7–12 | 浅沉睡 |
| `B3` | 13–24 | 深沉睡 |
| `B4` | > 24 | 超长沉默 |

- **存量池** `Pool_b(T)`：`T` 月末处于桶 `b` 的会员数（按最新门店归属分布）。
- **月度召回转化率**（`b ∈ B1..B4`）：

$$
\text{召回率}_b(T) = \frac{|\{m \in Pool_b(T-1) : active(m,T)\}|}{|Pool_b(T-1)|}
$$

  分母为 0 时该格输出「无存量」，不输出 0%。

### 2.4 高频高活与流失临界预警（D11）

- **高频高活（沉睡前常客习惯）**：记会员截至分析月 `T` 的最近一次活跃月为 `L = max{ t ≤ T | active(m, t) }`。在**以 `L` 为末月的 12 个月活跃期窗口 `[L−11, L]`**（切分为 4 个连续 3 个月季度段：`[L−11, L−9]`、`[L−8, L−6]`、`[L−5, L−3]`、`[L−2, L]`）内，**每个季度段至少 1 个活跃月，且总活跃月数 ≥ 4**。
  - *数学自洽性说明*：对任何处于临界（`R ≥ 3`）或沉睡池（`B1..B4`）的会员，`[T−2, T]` 段内必无消费；因此衡量其“是否为值得优先挽留的高频高活常客”必须锚定其最近活跃月 `L` 的 `[L−11, L]` 窗口，而非 `[T−11, T]`。（关于自然季度 vs 连续 3 个月段见 §10-Q1 待确认。）
- **流失临界预警池**：满足上述高频高活条件，且下月若仍不活跃将跨入下一沉睡桶的会员，即 `R(m,T) ∈ {3, 6, 12}`。

### 2.5 活跃度分层（圈选维度）

以同一活跃期窗口 `[L−11, L]` 对会员做三档历史活跃度分层（草案默认值，见 §10-Q3）：

| 分层 | 判定（窗口 `[L−11, L]`） |
|---|---|
| 高活（常客） | 满足 §2.4 高频高活（4 个连续季度段各 ≥ 1 次且累计 ≥ 4 个活跃月） |
| 一般 | 窗口 `[L−11, L]` 内活跃月数 ≥ 2 且不满足高活条件 |
| 偶发 | 窗口 `[L−11, L]` 内活跃月数 = 1 |

### 2.6 高频异常号治理（D12）

- **候选**：统计月窗口 `[T−11, T]` 内活跃月数 ≥ `anomaly_threshold`（默认 11，可调）。
- **状态机**：
  - `candidate → excluded`（用户确认剔除，从计算与圈选中隔离）；
  - `candidate → kept`（用户初筛核验确认为正常高频常客，保留参与计算）；
  - `excluded → revoked`（用户撤回剔除，恢复参与计算）；
  - `kept / revoked` 均可再次变更为 `excluded`，每次状态变更均留痕（操作人、时间、理由、阈值版本）。
- **全局生效**：`excluded` 会员从所有门店、所有新计算中隔离；**已锁定的批次与复盘结果不回改**（D15），在明细中标注「锁定后有裁定变更」。
- 未经确认不得剔除（`ANOMALY_UNCONFIRMED`）。

### 2.7 L3 召回批次、对照组与工单

- **圈选**：`门店 × 周期桶 × 活跃度分层` 组合，可多选。
- **对照组**（D14 + P2）：按 `门店 × 周期桶` 分层；层内按 `sha256(seed ‖ member_key)` 升序排序，取前 `floor(n × 0.20)` 人为对照组；`seed` 随批次落盘。层内 `n < 5` 时该层不设对照，并标注「该层不出增量」。
- **工单**（P1）：每批次每门店一张 `RC-YYMM-NNNNN`，编号由统一工单编号服务分配（与 `CG-` 独立流水）；工单只含门店、分层人数、实验组 `member_key` 引用与批次快照，不含手机号。
- **工单状态**：`draft → approved → export_requested → reviewed`；`draft → approved` 必须人工审批。
- **导出请求**：审批后生成仓库外的请求文件（只含实验组，对照组永不导出），由 DDA 本地脚本还原名单（R-DDA-08）。

### 2.8 L4 次月复盘（D15 锁定快照）

- 前置：存在覆盖 `T+1` 的新快照，否则 `REVIEW_SNAPSHOT_NOT_READY`。
- 实验组回流率 `r_t`、对照组回流率 `r_c`（`T+1` 月活跃占比）；**增量** `lift = r_t − r_c`（百分点）。
- 输出同时记录发单快照与复盘快照 ID；复盘结果一经生成即锁定，迟到数据不回改。
- 对照层样本不足时只披露实验组回流率，不输出增量。

---

## 3. 召回专题 Fail-Closed 门禁（8 类）

| 错误码 | 触发条件 | Agent 标准恢复动作 | 前台白话 |
|---|---|---|---|
| `CAPABILITY_GAP_BLOCKED` | 询问或计算金额、客单价、退款、发券 ROI | 停止估算，展示缺口清单与二期路线 | 「现在只有月度到店人数，算不了金额」 |
| `UPSTREAM_QUALITY_BLOCKED` | 快照质量未通过（如手机号异常率偏离基线）或快照未发布 | 停止计算，展示质量结果与快照 ID | 「本月数据未通过检查，先不出数」 |
| `COVERAGE_INSUFFICIENT` | 起点或 `B4` 判定需要的历史超出快照覆盖 | 提示可用起点范围 | 「历史数据不够早，请调整起点」 |
| `ANOMALY_UNCONFIRMED` | 试图剔除未确认的高频候选 | 渲染 `AnomalyReviewCard` 等待人工确认 | 「这些号需要你先确认」 |
| `RECALL_APPROVAL_REQUIRED` | 未审批工单请求导出 | 渲染 `RecallBatchCard` 审批 | 「派单前需要你审批」 |
| `HOLDOUT_CONTACT_FORBIDDEN` | 导出含对照组成员，或试图取消/改小对照组 | 拒绝并说明对照组用途 | 「对照组不能联系，否则看不出效果」 |
| `REVIEW_SNAPSHOT_NOT_READY` | 次月快照未到即复盘 | 提示预计到数时间 | 「下月数据还没到」 |
| `PII_LEAK_BLOCKED` | 任一输入/输出载荷出现手机号模式 | 拒绝并记录，不回显内容 | 「检测到敏感信息，已拦截」 |

错误码仅出现在折叠明细与「轨迹」抽屉；前台只显示白话。

---

## 4. MCP 工具增补（7 个）

**数据流铁律**：会员级行数据只在 `ao-core` 内部经上游只读适配器读取，**不经 MCP 返回给 LLM**；所有工具对 LLM 只返回聚合人数、比例、批次与工单编号（遵守 v2 `max_row_limit ≤ 1000`）。

### 4.1 `upstream-readonly-mcp` 追加 2 个

| # | Tool | CLI | 返回要点 |
|---|---|---|---|
| 16 | `dda_get_member_snapshot_meta` | `ao dda member-meta --json` | `snapshot_id`、`coverage_min/max_month`、质量结果、`declared_gaps`、批次列表 |
| 17 | `dka_get_recall_rules` | `ao dka recall-rules --json` | 召回相关热知识卡 `entry_id + version`、默认阈值、Guardrails |

DOA 校验复用既有 `doa_validate_shacl`，新增 shape：`MemberOriginMatrix` / `DormantRecallPool` / `AmountMetricBlocked` / `PublicPayloadNoPII`。

### 4.2 `ao-runtime-mcp` 追加 5 个

| # | Tool | CLI | 职责 | 门禁 |
|---|---|---|---|---|
| 18 | `ao_recall_origin_matrix` | `ao recall origin --json` | L1 来源矩阵 | `COVERAGE_INSUFFICIENT`、`UPSTREAM_QUALITY_BLOCKED` |
| 19 | `ao_recall_dormant_pool` | `ao recall pool --json` | L2 存量池、召回率、临界预警 | 同上 |
| 20 | `ao_recall_anomaly_review` | `ao recall anomaly --action <list\|confirm\|keep\|revoke\|set_threshold> --json` | 高频异常候选与裁定 | `ANOMALY_UNCONFIRMED` |
| 21 | `ao_recall_issue_batch` | `ao recall batch --action <preview\|issue\|approve\|export> --json` | 圈选、对照组、`RC-` 工单、导出请求 | `RECALL_APPROVAL_REQUIRED`、`HOLDOUT_CONTACT_FORBIDDEN` |
| 22 | `ao_recall_review_batch` | `ao recall review --batch-id <id> --json` | L4 复盘与增量 | `REVIEW_SNAPSHOT_NOT_READY` |

所有工具附带 `CAPABILITY_GAP_BLOCKED` 与 `PII_LEAK_BLOCKED` 通用检查；返回统一信封，`data` 内附 `data_readiness`（`full / degraded / proxy / unsupported`）与 `guardrail_status`。

### 4.3 关键 Schema（摘要）

```json
{
  "ao_recall_origin_matrix": {
    "input": {
      "start_mode": "fixed | rolling",
      "start_month": "YYYY-MM (fixed)",
      "rolling_months": "integer, default 24 (rolling)",
      "analysis_months": ["YYYY-MM"],
      "store_codes": ["string"],
      "fold_by_bucket": "boolean, default false"
    },
    "output": {
      "rows": [{
        "analysis_month": "YYYY-MM",
        "active_members": "integer",
        "columns": [{ "key": "YYYY-MM | pre_start | pure_new | B0..B4", "members": "integer", "share": "number" }],
        "identity_check": "pass"
      }]
    }
  },
  "ao_recall_issue_batch": {
    "input": {
      "action": "preview | issue | approve | export",
      "stat_month": "YYYY-MM",
      "segments": [{ "store_code": "string", "bucket": "B1|B2|B3|B4", "activity_tier": "high|normal|occasional" }],
      "batch_id": "string (approve/export)",
      "approver_id": "string (approve)"
    },
    "output": {
      "batch_id": "string",
      "seed": "string",
      "strata": [{ "store_code": "string", "bucket": "string", "treatment": "integer", "control": "integer", "no_lift": "boolean" }],
      "work_orders": [{ "code": "^RC-\\d{4}-\\d{5}$", "store_code": "string", "status": "draft|approved|export_requested|reviewed" }],
      "export_request_path": "string | null (仓库外路径，仅 export 后返回)"
    }
  },
  "ao_recall_review_batch": {
    "output": {
      "batch_id": "string",
      "issue_snapshot_id": "string",
      "review_snapshot_id": "string",
      "strata": [{ "store_code": "string", "bucket": "string", "treatment_rate": "number", "control_rate": "number | null", "lift_pp": "number | null" }],
      "locked": true
    }
  }
}
```

完整 JSON Schema 在工程拆解阶段随契约测试一并冻结。

---

## 5. 运行态台账增补（4 张）

| 台账 | 内容 |
|---|---|
| `ao_recall_config_audit` | 起点模式、异常阈值等运行值；记录 DKA 默认值、实际值、操作人与时间 |
| `ao_recall_anomaly_ruling` | `member_key`、状态（`candidate/excluded/kept/revoked`）、阈值版本、操作留痕 |
| `ao_recall_batch` | 批次、圈选条件、`seed`、分层人数、`RC-` 工单与状态、发单快照 |
| `ao_recall_review` | 复盘快照、分层回流率与增量、锁定标记 |

全部写入经 `runtime.mutated` 广播，双模同步（v2 §5.4）。

---

## 6. Skill `ao-member-recall`

| 项 | 内容 |
|---|---|
| 触发描述 | 用户询问老客回流来源、沉睡会员、召回率、流失预警、高频异常号、召回派单或召回效果复盘时触发；**不处理**金额、客单价、退款、发券 ROI（转门禁说明） |
| 工具链 | `dda_get_member_snapshot_meta` → `dka_get_recall_rules` → `ao_recall_origin_matrix` / `ao_recall_dormant_pool` → `ao_recall_anomaly_review` → `ao_recall_issue_batch` → `ao_recall_review_batch` |
| 必停审批（HITL） | ① 高频异常号剔除/撤回；② 异常阈值调整；③ `RC-` 工单审批与导出请求 |
| 内嵌卡片 | `RecallOverviewCard`（盘子全景）、`DormantPoolCard`（存量池 + 预警）、`AnomalyReviewCard`、`RecallBatchCard`（分层 + 对照组 + 工单审批）、`RecallReviewCard`（实验 vs 对照） |
| 路由 | `ao-copilot` 识别召回意图后路由至本 Skill；本 Skill 不调用 M1–M7 工具（NG-R5） |

---

## 7. 宿主认证（D4）

| 宿主 | 接入方式 | 验收 |
|---|---|---|
| 独立 Pi | `.pi/skills/ao-member-recall` + `.pi/mcp.json`（stdio） | 4 个召回场景跑通；3 类 HITL 停顿生效；会话记录无手机号 |
| 内置 `AoPiHost` | 工作台形态 A | 同上 + 双模同步 |
| WorkBuddy | 导入 `SKILL.md`；「自定义连接器」配置两个本地 MCP Server | 同上；版本锁定并记录 WorkBuddy 版本 |

- WorkBuddy 只通过其官方 Skill 与连接器机制接入，不改造 WorkBuddy。
- 若 WorkBuddy 锁定版本不支持本地 stdio MCP，需要为双层 MCP 增加官方 MCP SDK 的 Streamable HTTP 传输（仅绑定 `127.0.0.1`），工具语义不变（§10-Q4）。

---

## 8. 前端（形态 A）与专题 Demo（D16）

- 工作台导航新增独立入口「老客召回」，内含 4 个核心业务页面（**盘子全景 / 流失预警 / 召回派单 / 次月复盘**）及 1 个轻量**规则设置**页（配置统计起点与高频异常阈值）。
- 智能助手模式提供 4 个业务快捷场景（查盘子、看预警、派召回、看效果）及 1 个边界门禁演示入口（问金额）；卡片见 §6。
- 先交付独立专题 Demo `docs/demo/ao-member-recall-topic-demo.html`（合成数据、零外部依赖），遵循[工程规范 §5.2](../engineering-workflow.md) 克制 UI 与运营白话门禁；确认后再并入 v2.3 双模原型。

---

## 9. 实施闸门与阶段（按 D2 / D5 / P4）

开工前须同时满足：**G-UP**（三仓就绪回执 + AO 消费方检查 PASS）、**G-V2**（v2 主线 Phase 1–4 收口）、本增补与专题 Demo 冻结。

| 阶段 | 交付 | 验收 |
|---|---|---|
| R1 内核 | `ao-core` 召回模块（§2）+ 8 类门禁 + 合成黄金样例 | 确定性重放、门禁正反例、行恒等式、对照组可复现 |
| R2 协议 | 7 个工具 + CLI 等价 + 消费方契约 `1.1.0` | Schema 契约测试、只读与 PII 测试 |
| R3 Skill 与宿主 | `ao-member-recall` + Pi / AoPiHost / WorkBuddy 认证 | §7 验收 |
| R4 前端 | 「老客召回」专题并入双模工作台 | 三视口 Playwright、双模同步、克制 UI 门禁 |
| R5 本地真实数据验收 | 在本机受控环境对真实快照运行 | L1 与既有《会员来源全周期表》**零差异对账**；数据不出网、不入 Git |

---

## 10. 待确认问题

1. **Q1 季度切分**：在活跃期 12 个月窗口 `[L−11, L]` 下，「每季度 ≥1 次」按 (A) 以最近活跃月 `L` 为末月的 4 个连续 3 个月段（推荐，月度粒度下无残缺季度），还是 (B) `L` 之前最近 4 个完整自然季度？
2. **Q2 计数基准**：`T` 月活跃记 `R = 0`（草案）与 DKA 最终口径是否一致（依赖 R-DKA-02）。
3. **Q3 活跃度分层**：「高活 / 一般 / 偶发」三档及边界是否认可？
4. **Q4 WorkBuddy 传输**：需在锁定版本上实测 stdio 支持；如不支持，是否授权增加本地 Streamable HTTP 传输？
5. **Q5 审批角色**：`RC-` 工单由谁审批（门店店长 / 区域运营 / 总部会员运营）？一期是否只区分「操作人 / 审批人」两个角色？

## 11. 验收标识

| ID | 内容 |
|---|---|
| `MR-SPEC-01` | 定位、对 v2 冻结条款的增补表与 NG-R1–R6 |
| `MR-SPEC-02` | §2 确定性口径（L1–L4、起点、周期桶、高频高活、异常治理、对照组、锁定快照） |
| `MR-SPEC-03` | §3 8 类门禁及白话恢复动作 |
| `MR-SPEC-04` | §4 7 个工具、数据流铁律与关键 Schema；§5 4 张台账 |
| `MR-SPEC-05` | §6 Skill 与 HITL；§7 Pi + WorkBuddy 认证 |
| `MR-SPEC-06` | §8 前端结构与独立专题 Demo；§9 闸门与阶段 |
