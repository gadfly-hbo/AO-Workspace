# 老客复购召回 · AO 对上游三仓需求单（DDA / DKA / DOA）

版本 v1.0（已确认分拆分发）· 2026-12-11 · 起草：AO PM-Agent

> **状态：已确认并分拆分发三仓。** 本文是 AO 作为**消费方**提出的最小需求与验收条件总单，不替三仓做建设方案；具体建设方案、编号分配、迁移序号与实现方式由三仓各自决定并在各自仓库 OpenSpec 中落地。
>
> **三仓独立分发件**（可直接单独发送给对应仓 PM-Agent）：
> - DDA PM-Agent：[to-dda-member-recall-requirements.md](dispatch/to-dda-member-recall-requirements.md)
> - DKA PM-Agent：[to-dka-member-recall-requirements.md](dispatch/to-dka-member-recall-requirements.md)
> - DOA PM-Agent：[to-doa-member-recall-requirements.md](dispatch/to-doa-member-recall-requirements.md)
>
> 依据：[讨论稿与决策记录 D1–D16 / P1–P4](../discussions/2026-12-11-member-recall-four-repo-discussion.md)、[与 DDA 及上游三仓的契约与协作](dda-collaboration.md) §4.1「AO 新增上游需求须先写清真实业务动作与最小可信闭环」。

## 0. 为什么要这些资产：AO 的真实业务动作

| 业务动作（运营白话） | AO 侧计算（产品资产，留在 AO） | 依赖上游 |
|---|---|---|
| 看清盘子：当月成交会员来自历史哪个月 | 全周期来源矩阵（最近月互斥、纯新客、起点前历史、行恒等式） | DDA 会员月度活跃事实 + 首单日；DKA 口径卡；DOA 行恒等式约束 |
| 预警流失：各沉睡池还有多少人、召回效率升降 | 沉睡存量池、月度召回转化率、流失临界预警池 | 同上 + DKA 周期桶与高频高活口径 |
| 策略召回：圈人、派单 | 高频异常号裁定、分层圈选、20% 对照组、`RC-YYMM-NNNNN` 工单 | DDA 门店归属；DDA 保险箱离线还原脚本 |
| 次月复盘：召回是否真的带来回流 | 实验组 vs 对照组回流率与增量，锁定快照 | DDA 次月新批次快照；DKA 效果评估口径 |

**AO 不要上游做的事**：不算沉睡月数、召回率、对照组或增量；不存剔除名单与工单；不定义「高频异常」裁定结果。这些都是 AO 产品资产（[dda-collaboration §1](dda-collaboration.md)）。

---

## 1. DDA（领域数据资产）需求

### 1.1 公开标准资产（进入 `domain-data-contract` 公开 `assets`）

**R-DDA-01 `fact_member_monthly_active`（会员月度活跃事实）**

| 字段 | 类型 | 要求 |
|---|---|---|
| `stat_month` | `YYYY-MM` | 消费月份 |
| `member_key` | string | 加盐单向哈希主键，见 R-DDA-05 |
| `service_store_code` | string | 当月服务门店编码 |
| `service_store_name` | string | 当月服务门店名称 |
| `source_batch_id` | string | 来源批次 |

- **粒度唯一**：分片合并后 `(member_key, stat_month)` 唯一。若同一会员同月出现多个门店，由 DDA 定义确定性取值规则并在契约中声明。
- **历史深度**：覆盖月份至少满足「起点月 − 24 个月」以支撑 `24M+ 超长沉默` 判定；契约中声明 `coverage_min_month` / `coverage_max_month`（D7 起点可配置/滚动，AO 会校验起点不早于覆盖下限）。

**R-DDA-02 `dim_member_profile`（会员档案）**

| 字段 | 类型 | 要求 |
|---|---|---|
| `member_key` | string | 同 R-DDA-01 |
| `first_order_date` | date | 历史最早首单日（多行取最早） |
| `latest_service_store_code` | string | **最新门店归属**（D10），按最近一个活跃月取值 |
| `latest_service_store_name` | string | 同上 |
| `latest_active_month` | `YYYY-MM` | 最新门店归属所依据的月份 |

- 年龄/年龄段：DDA 可按自身规划保留，但 **AO 本期不消费**（D9），不列入 AO 必需字段。

**R-DDA-03 声明式能力缺口（`declared_gaps`）**

契约须显式声明当前**不存在**的资产：逐笔交易金额/客单价、全额/部分退款、发券与核销流水。AO 据此对金额、客单价、退款冲销、发券 ROI 类问题执行 Fail-Closed 拦截，而不是估算。

### 1.2 非公开隔离区（进入 `non_public_tables`，AO 永不读取）

**R-DDA-04** `ods_ezr_member_monthly_raw`、`map_member_phone_vault` 必须列入 `non_public_tables`，且与公开 `assets` 无交集（AO 现有契约检查会拒绝交集）。

### 1.3 PII 与主键稳定性

**R-DDA-05 `member_key` 规则**
- 11 位手机号格式校验后，本地受控加盐单向哈希；盐不进 Git、不进契约、不进日志。
- **跨批次稳定**：同一手机号在所有月度批次得到相同 `member_key`；禁止无重映射方案的盐轮换（否则历史序列断裂，召回与复盘全部失真）。
- 公开资产、快照与样例中不得出现任何 11 位手机号模式字段。

**R-DDA-06 入库质量门禁（DDA 侧执行，结果随快照发布）**
- 手机号格式异常率显著偏离 `0.03%` 基线时**阻断发布**；阈值与「显著」判定由 DDA 定义。
- 快照随附质量结果：行数、去重会员数、分片合并核对、异常率、覆盖月份、血缘。

### 1.4 快照与批次

**R-DDA-07 月度不可变快照**
- 每月新批次发布一个新 `snapshot_id`，已发布快照不可原地改写；迟到/更正数据只进入后续快照（对应 D15「锁定快照」）。
- 快照元数据至少含：`contract_version`、`snapshot_id`、`coverage_min/max_month`、`source_batch_ids`、质量结果、加工版本、血缘（沿用 [dda-collaboration §5](dda-collaboration.md)）。

### 1.5 离线名单还原（保险箱出口）

**R-DDA-08 本地受控还原脚本**
- 输入：AO 导出的**已审批**召回名单请求文件（仓库外路径），内容仅含 `RC-YYMM-NNNNN`、门店编码、`member_key` 列表、审批人与审批时间、AO 溯源五元组。
- 行为：按门店权限从 `map_member_phone_vault` 单向还原并加密导出给门店外呼/导购；**全程不经 LLM、不回传 AO**。
- 拒绝条件：请求未审批、门店不匹配、`member_key` 不在保险箱、请求文件被篡改（DDA 定义校验方式）。
- AO 侧只负责生成请求文件；请求文件 schema 由 AO 在 v2 增补规格中定义，DDA 确认后冻结。

### 1.6 合成样例

**R-DDA-09** 提供不含真实数据的**合成**小样例快照（覆盖：跨月多购、跨年归最近月、纯新客边界、起点前历史、同月多门店、门店迁移、高频 11–12 个月号），供 AO 消费方测试与 CI 使用。

### 1.7 契约版本

**R-DDA-10** 以 `domain-data-contract` 次版本升级（如 `v1.1`）发布上述资产，保持主版本 `1` 兼容；AO 现有 5 个必需资产不受影响。

---

## 2. DKA（领域人类知识）需求

> 编号为建议值，最终以 DKA 分配为准；AO 只按 `entry_id + version` 引用。

**R-DKA-01 老会员来源全周期分段口径（建议 `12-01-04`）**
- 最近月互斥去重；纯新客双条件（自起点无更早消费 **且** `first_order_date ≥ 起点`；首单日不得反推老客年份）；起点前历史用减法推得；行恒等式与分母（当月消费会员数）。
- **起点可配置/滚动**（D7），并写明起点变化对「起点前历史」列的影响。

**R-DKA-02 沉睡存量池与高频治理规则（建议 `12-01-05`）**
- 周期桶（D8）：`0–3M 活跃` / `4–6M 预警` / `7–12M 浅沉睡` / `13–24M 深沉睡` / `24M+ 超长沉默`；写明「距最近消费月数」的计数基准（统计月记为 0 还是 1）。
- 月度召回转化率：`当月某桶回流人数 / 上月末该桶存量`。
- 高频高活（D11 + P3）：以会员**最近一次活跃月 `L` 为锚点的活跃期滚动 12 个月窗口 `[L−11, L]`** 内，每个连续 3 个月季度段至少 1 个活跃月，且活跃月数 ≥ 4（体现该会员进入沉睡前的稳定常客习惯；若锚定统计月 `T`，任何距上次消费 ≥ 3 个月的沉睡/临界会员最新一季恒为 0 次，数学上会退化为空集）。
- 流失临界预警：高频高活会员中，下月将跨越 3 / 6 / 12 个月阈值者（即统计月 `R(m,T) ∈ {3, 6, 12}`）。
- 高频异常号（D12）：统计月窗口 `[T−11, T]` 内默认「11–12 个月均有消费」，**阈值可调**；人工确认前禁止剔除；支持「确认剔除（`excluded`）」「核验保留（`kept`）」与「撤回剔除（`revoked`）」并全程留痕；裁定全局生效。
- **默认值与运行值分工**：DKA 定义语义与默认阈值；运行时调整后的阈值属 AO 产品配置，AO 在溯源中记录「默认值 / 实际值」偏离。

**R-DKA-03 召回效果评估口径（建议新增 `12-01-06`）**
- 每个召回批次随机留存 **20% 对照组**（D14），按 `门店 × 沉睡周期` 分层、以 `member_key` 为单位、种子可复现（P2）。
- 增量口径：实验组回流率 − 对照组回流率；回流窗口（默认次月）；样本过小时的披露规则（最小层样本量由 DKA 建议）。
- 快照锁定（D15）：复盘结果基于发单时与复盘时的锁定快照，迟到数据不回改。

**R-DKA-04 Guardrails**
- 金额/客单价/退款冲销/发券 ROI 类问题：强制拦截并给缺口清单。
- 手机号异常率偏离基线：阻断发布（与 R-DDA-06 呼应）。
- 未审批的高频号：禁止剔除。

**R-DKA-05 正反例（`14-` 系列）**：跨月多购防重、跨年优先归最近月、纯新客边界、同月多门店、门店迁移后归属、对照组不得被触达。

**R-DKA-06** 所有热知识卡通过 DKA `pre-commit` 5 字段与四态完整性校验；不写物理表名、SQL、SHACL。

---

## 3. DOA（领域本体）需求

**R-DOA-01 商业通用层 `ontology/core/`**：`MemberProfile`、`MemberMonthlyActivity`、`MemberOriginCohort`、`DormantRecallPool` 及关系；周期桶作为受控词表（5 个枚举值与 D8 一致）。通用层不出现 DDA 表名。

**R-DOA-02 SHACL 约束 `ontology/validation/`**（AO 通过 `doa_validate_shacl` 调用）

| 建议 shape 名 | 约束内容 |
|---|---|
| `MemberOriginMatrix` | 行恒等式（各月归属 + 起点前历史 + 纯新客 = 当月消费会员数）、单行占比合计 100%、各列互斥 |
| `DormantRecallPool` | 周期桶枚举合法、桶间互斥、召回率分母非零 |
| `AmountMetricBlocked` | DDA 声明金额缺口时，禁止任何金额/客单价/ROI 指标出现在发布载荷中 |
| `PublicPayloadNoPII` | 载荷中不得出现 11 位手机号模式或手机号字段名 |

- 约束只表达语义合法性，**不夹带 AO 产品阈值**（如高频异常阈值、对照组比例）。

**R-DOA-03 内部映射层**：`bindings/dda/` 只引用 DDA `v1.1` 公开字段；`bindings/dka/` 只引用 `entry_id + version`；商业打包时自动排除 bindings。

**R-DOA-04** 三类只读核验脚本（结构自检 / DDA 绑定 / DKA 锚点）PASS，拦截断链与版本漂移。

**R-DOA-05** 提供上述 shape 的合成正反例载荷，供 AO 契约测试。

---

## 4. 三仓就绪回执（统一告知 AO PM-Agent）

三仓各自完成后，向 AO PM-Agent 提交一份回执；**三份回执齐备**即满足「上游就绪闸门 G-UP」。

| 回执字段 | 说明 |
|---|---|
| 仓库与版本 | 仓库名、发布版本 / tag、commit 哈希 |
| 交付清单 | 对应本文 `R-*` 编号逐条勾选，未交付项写明原因 |
| 契约 / 编号 | DDA 契约版本与路径；DKA `entry_id + version` 列表；DOA 契约版本与 shape 列表 |
| 验证证据 | 各仓自检命令与 `PASS` 输出 |
| 合成样例 | 路径（不得含真实数据） |
| 已知缺口 | 未覆盖项与后续计划 |

AO 收到后执行：消费方契约检查（升级 `contracts/dda-consumption-v1.json` 的新版本草案）、合成样例对账、DOA shape 正反例回归；结果以 `PASS / FAIL / NOT_RUN / UNKNOWN / NOT_PROVED` 回复三仓。

## 5. AO 启动闸门

工程实施需同时满足：

1. **G-UP**：三仓就绪回执齐备且 AO 消费方检查 `PASS`；
2. **G-V2**：v2 主线 Phase 1–4 收口（当前剩余 #12、#13；后置上游联调 #14–#16 不计入，按 D2 理解，若有不同请指出）；
3. AO v2 增补规格与专题 Demo 已获用户确认冻结。

## 6. AO 侧消费方契约草案（待 G-UP 后落地，当前不改 `contracts/`）

```json
{
  "consumption_id": "ao-workspace",
  "consumption_version": "1.1.0",
  "contract_id": "domain-data-contract",
  "supported_major": 1,
  "required_access": { "read_only": true },
  "required_assets": [
    "product_style", "product_attr_snapshot", "channel_account",
    "portrait_context", "audience_portrait_fact",
    "fact_member_monthly_active", "dim_member_profile"
  ],
  "required_declared_gaps": ["transaction_amount", "refund", "coupon_redemption"],
  "forbidden_public_tables": ["ods_ezr_member_monthly_raw", "map_member_phone_vault"]
}
```

> 字段名 `required_declared_gaps` / `forbidden_public_tables` 为 AO 新增建议，需与 DDA 契约结构对齐后再定。

## 7. 待三仓回答的问题

1. DDA：同一会员同月多门店的取值规则？门店换码是否有映射表可公开？
2. DDA：历史可回溯到哪个月？是否满足「起点 − 24 个月」？
3. DDA：保险箱还原脚本的门店权限模型由谁维护？
4. DKA：「距最近消费月数」计数基准（统计月记 0 还是 1）？
5. DKA：对照组最小分层样本量建议？
6. DOA：`doa_validate_shacl` 的新 shape 是否沿用现有调用约定（shape 名 + payload 文件）？
