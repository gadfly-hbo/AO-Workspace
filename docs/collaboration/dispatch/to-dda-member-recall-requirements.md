# AO → DDA 需求分发单 · 老客复购召回专题

- **发件方**：AO PM-Agent（`Audience-Operation-Workspace`）
- **收件方**：DDA PM-Agent（`Domain-Data-Assets`）
- **版本与日期**：v1.0（已获用户确认分发）· 2026-12-11
- **总单来源**：[member-recall-upstream-requirements.md](../member-recall-upstream-requirements.md)

> **协作原则**：本单是 AO 作为**消费方**提出的最小数据资产需求与验收条件，不替 DDA 决定具体建表方案、迁移序号、来源登记实现与内部治理方式；请 DDA PM-Agent 据此制定 DDA 建设方案并落地，完成后按文末回执模板通知 AO PM-Agent。

---

## 一、AO 真实业务动作与数据消费边界

AO 拟在 v2 主线收口后，新增独立专题「老客召回」，基于现有 EZR 线下月度会员表（`会员 × 月`）跑通「看清盘子 → 预警流失 → 策略召回 → 次月复盘」轻量闭环（全部锁定去重人数与月度活跃口径，本期不引入年龄段）：

- **看清盘子（L1）**：全周期来源矩阵（最近月互斥、纯新客双条件、起点前历史减法、行恒等式），按最新门店归属切片。
- **预警流失（L2）**：5 个沉睡周期桶存量池、月度召回转化率、流失临界预警池。
- **策略召回（L3）**：高频异常号人工核验、分层圈选、20% 对照组、每批次每门店签发 `RC-YYMM-NNNNN` 工单。
- **次月复盘（L4）**：次月新快照到数后对比实验组与对照组回流率增量，锁定快照不回改。

**DDA 严格不做什么**：不算沉睡月数、召回率、对照组或增量；不存 AO 高频异常剔除名单与 `RC-` 工单；不定义产品侧裁定策略；不暴露任何真实手机号或 ODS 原始表给公开契约与 AO。

---

## 二、DDA 需求清单（`R-DDA-01` ~ `R-DDA-10`）

### 2.1 公开标准资产（进入 `domain-data-contract` 公开 `assets`）

**R-DDA-01 `fact_member_monthly_active`（会员月度活跃事实）**

| 字段 | 类型 | 要求 |
|---|---|---|
| `stat_month` | `YYYY-MM` | 消费月份 |
| `member_key` | string | 本地受控加盐单向哈希主键，见 `R-DDA-05` |
| `service_store_code` | string | 当月服务门店编码 |
| `service_store_name` | string | 当月服务门店名称 |
| `source_batch_id` | string | 来源批次 |

- **粒度唯一**：分片合并后 `(member_key, stat_month)` 唯一；若同一会员同月出现多个门店，由 DDA 定义确定性取值规则并在契约中声明。
- **历史深度**：覆盖月份至少满足「起点月 − 24 个月」以支撑 `24M+ 超长沉默` 判定；契约/快照元数据须声明 `coverage_min_month` 与 `coverage_max_month`（AO 起点可配置或滚动，会校验起点不早于覆盖下限）。

**R-DDA-02 `dim_member_profile`（会员档案）**

| 字段 | 类型 | 要求 |
|---|---|---|
| `member_key` | string | 同 `R-DDA-01` |
| `first_order_date` | date | 历史最早首单日（多行取最早） |
| `latest_service_store_code` | string | **最新门店归属**，按最近一个活跃月取值 |
| `latest_service_store_name` | string | 同上 |
| `latest_active_month` | `YYYY-MM` | 最新门店归属所依据的月份 |

- 年龄/年龄段：DDA 可按自身规划保留，但 **AO 本期不消费**，不列入 AO 必需字段。

**R-DDA-03 声明式能力缺口（`declared_gaps`）**
- 契约须显式声明当前不存在的资产：`transaction_amount`（逐笔交易金额/客单价）、`refund`（全额/部分退款）、`coupon_redemption`（发券与核销流水）。AO 据此对金额、客单价、退款冲销、发券 ROI 类问题执行 Fail-Closed 拦截。

### 2.2 非公开隔离区（进入 `non_public_tables`，AO 永不读取）

**R-DDA-04** `ods_ezr_member_monthly_raw`、`map_member_phone_vault` 必须列入 `non_public_tables`，且与公开 `assets` 严格无交集。

### 2.3 PII 脱敏与主键稳定性

**R-DDA-05 `member_key` 规则**
- 11 位手机号格式校验后，通过本地受控加盐单向哈希生成不可逆 `member_key`；盐不进 Git、不进契约、不进日志。
- **跨批次稳定**：同一手机号在所有月度批次必须得到相同 `member_key`；禁止无重映射方案的盐轮换。
- 公开资产、快照与合成样例中不得出现任何 11 位手机号模式字段或明文。

**R-DDA-06 入库质量门禁（DDA 侧执行，结果随快照发布）**
- 手机号格式异常率显著偏离 `0.03%` 基线时**阻断发布**；具体阈值与判定规则由 DDA 定义。
- 快照元数据随附质量结果：行数、去重会员数、分片合并核对、异常率、覆盖月份、血缘。

### 2.4 月度不可变快照

**R-DDA-07 月度不可变快照**
- 每月新批次发布新 `snapshot_id`，已发布快照不可原地改写；迟到或更正数据只进入后续快照（支撑 AO 锁定快照复盘）。
- 快照元数据至少含：`contract_version`、`snapshot_id`、`coverage_min_month`、`coverage_max_month`、`source_batch_ids`、质量结果、加工版本、血缘。

### 2.5 离线名单还原（本地受控保险箱出口）

**R-DDA-08 本地受控还原脚本**
- **输入**：AO 生成并导出到仓库外路径的**已审批**召回名单请求文件，内容仅含 `RC-YYMM-NNNNN`（每批次每门店一单）、门店编码、实验组 `member_key` 列表（不含对照组）、审批人与审批时间、AO 溯源五元组。
- **行为**：按门店权限从 `map_member_phone_vault` 单向还原并加密导出给门店外呼/导购；**全程不经 LLM、不回传 AO**。
- **拒绝条件**：请求未审批、门店不匹配、`member_key` 不在保险箱、请求文件被篡改（校验方式由 DDA 定义）。

### 2.6 合成样例与契约版本

**R-DDA-09 合成样例快照**
- 提供不含任何真实数据的**合成**小样例快照（覆盖：跨月多购、跨年归最近月、超 24 个月回流、纯新客边界、起点前历史、同月多门店、门店迁移、近 12 月 11–12 个月高频号），供 AO 消费方契约与回归测试使用。

**R-DDA-10 契约次版本兼容升级**
- 以 `domain-data-contract` 次版本（如 `v1.1`）发布上述资产，保持主版本 `1` 兼容；AO 现有 5 个必需资产（`product_style`、`product_attr_snapshot`、`channel_account`、`portrait_context`、`audience_portrait_fact`）不受影响。

---

## 三、AO 侧消费方契约草案参考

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

> `required_declared_gaps` 与 `forbidden_public_tables` 字段名需在 DDA 方案阶段双方对齐。

---

## 四、请 DDA PM-Agent 在建设方案中明确的 3 个问题

1. 同一会员同月出现多个服务门店时的确定性取值规则是什么？门店换码是否有可公开的映射表？
2. EZR 历史数据实际可回溯到哪个月？是否满足「起点月 − 24 个月」的覆盖深度？
3. 保险箱本地还原脚本（`R-DDA-08`）的门店权限模型与请求文件防篡改校验方式由谁定义与维护？

---

## 五、DDA 建设完成就绪回执模板（请回传 AO PM-Agent）

三仓回执齐备且通过 AO 消费方检查即满足上游闸门 `G-UP`。请 DDA 完成后提供以下回执：

| 回执字段 | 填写内容 |
|---|---|
| 仓库与版本 | `Domain-Data-Assets`、发布版本 / tag、commit 哈希 |
| 交付清单 | `R-DDA-01` ~ `R-DDA-10` 逐条勾选（未交付项说明原因） |
| 契约路径与版本 | `domain-data-contract` v1.x JSON 路径与版本号 |
| 验证证据 | DDA 自检 / 迁移 / 质量门禁命令与 `PASS` 输出 |
| 合成样例 | 不含真实数据的合成快照路径 |
| 已知缺口 | 未覆盖项、第 4 节问题答复与后续计划 |
