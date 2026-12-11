# AO → DOA 需求分发单 · 老客复购召回专题

- **发件方**：AO PM-Agent（`Audience-Operation-Workspace`）
- **收件方**：DOA PM-Agent（`Domain-Ontology-Assets`）
- **版本与日期**：v1.0（已获用户确认分发）· 2026-12-11
- **总单来源**：[member-recall-upstream-requirements.md](../member-recall-upstream-requirements.md)

> **协作原则**：本单是 AO 作为**消费方**提出的本体对象、受控词表、SHACL 约束与双锚点映射需求，不替 DOA 决定内部目录细分与实现细节；请 DOA PM-Agent 协同 DDA `v1.1` 与 DKA 新知识卡编号制定 DOA 建设方案并落地，完成后按文末回执模板通知 AO PM-Agent。

---

## 一、AO 真实业务动作与本体消费边界

AO 拟在 v2 主线收口后，新增独立专题「老客召回」。运行期 AO 通过既有的 `doa_validate_shacl` 工具对输出载荷做语义合法性与红线校验，并将 `doa_contract_version` 写入每次输出的溯源五元组。

- **DOA 严格不做什么**：
  - 坚持零重型软件（纯 YAML / JSON / SHACL + 轻量只读校验脚本）；
  - 不抄录 DKA 正文；
  - 商业通用层 `ontology/` 严禁混入任何 DDA 物理表名或私有字段名；
  - SHACL 约束**只表达领域语义合法性，不夹带 AO 产品侧运行阈值**（如高频异常阈值 11 个月、对照组 20% 比例等均归 AO 配置）。

---

## 二、DOA 需求清单（`R-DOA-01` ~ `R-DOA-05`）

**R-DOA-01 商业通用层本体与受控词表（`ontology/core/`）**
- 定义核心领域对象及关系：`MemberProfile`、`MemberMonthlyActivity`、`MemberOriginCohort`、`DormantRecallPool`。
- 定义沉睡周期桶受控词表（5 个枚举值与 AO / DKA 一致）：
  - `B0`（0–3M 活跃）/ `B1`（4–6M 预警）/ `B2`（7–12M 浅沉睡）/ `B3`（13–24M 深沉睡）/ `B4`（24M+ 超长沉默）。
- 通用层不得出现任何客户私有表名、字段名或真实数据（支持 `build_semantica_pack.py` 等商业打包隔离）。

**R-DOA-02 SHACL 约束（`ontology/validation/`，AO 通过 `doa_validate_shacl` 调用）**

| 建议 Shape 名 | 约束内容 |
|---|---|
| `MemberOriginMatrix` | 行恒等式（各月/各桶归属 + 起点前历史 + 纯新客 = 当月消费会员数）、单行占比合计 100%、各列互斥 |
| `DormantRecallPool` | 周期桶枚举合法、桶间互斥、月度召回转化率分母非零（分母为 0 须显式标注无存量而非输出数值） |
| `AmountMetricBlocked` | 当 DDA 契约声明金额/退款/核销能力缺口时，禁止任何金额、客单价、退款冲销、发券 ROI 指标出现在发布载荷中 |
| `PublicPayloadNoPII` | 任何公开载荷中不得出现 11 位手机号正则模式或明文手机号字段名 |

**R-DOA-03 内部双锚点映射层（`bindings/dda/` & `bindings/dka/`）**
- `bindings/dda/` 仅引用 DDA `domain-data-contract` v1.x 公开资产字段（`fact_member_monthly_active`、`dim_member_profile`），严禁引用 `ods_*` 或 `map_member_phone_vault`。
- `bindings/dka/` 仅引用 DKA 正式发布的 `entry_id + version`（对应老客来源全周期、沉睡存量池与高频治理、召回效果评估三张热知识卡）。
- 商业打包时自动排除 `bindings/` 目录。

**R-DOA-04 三类只读核验脚本全通过**
- 结构自检脚本（YAML / JSON / SHACL 语法与一致性）、DDA 绑定核验脚本、DKA 锚点核验脚本全部 `PASS`，能自动拦截断链、非公开表误引或版本漂移。

**R-DOA-05 合成正反例校验载荷**
- 为上述 4 个 SHACL Shape 提供不含真实数据的合成正例与反例 JSON 载荷，供 AO 侧 `doa_validate_shacl` 契约测试与 CI 回归使用。

---

## 三、请 DOA PM-Agent 在建设方案中明确的 2 个问题

1. 上述 4 个新增 Shape 是否完全沿用现有 `doa_validate_shacl` 调用约定（传入 `--shape <ShapeName> --payload-file <path>` 返回结构化校验结果）？
2. `AmountMetricBlocked` 的缺口感知方式建议如何对接：由调用方在载荷中透传 DDA `declared_gaps`，还是由 DOA 读取 DDA 契约状态文件判定？

---

## 四、DOA 建设完成就绪回执模板（请回传 AO PM-Agent）

三仓回执齐备且通过 AO 消费方检查即满足上游闸门 `G-UP`。请 DOA 完成后提供以下回执：

| 回执字段 | 填写内容 |
|---|---|
| 仓库与版本 | `Domain-Ontology-Assets`、发布版本 / tag、commit 哈希 |
| 交付清单 | `R-DOA-01` ~ `R-DOA-05` 逐条勾选（未交付项说明原因） |
| 契约与 Shape 清单 | DOA 契约版本号、新增 Shape 列表与绑定指向的 DDA/DKA 版本 |
| 验证证据 | 三类只读核验脚本（结构 / DDA 绑定 / DKA 锚点）`PASS` 输出 |
| 合成正反例 | 4 个 Shape 的合成正反例载荷路径 |
| 已知缺口 | 未覆盖项、第 3 节问题答复与后续计划 |
