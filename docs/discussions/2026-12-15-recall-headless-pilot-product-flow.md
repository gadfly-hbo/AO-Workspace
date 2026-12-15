<!--
AO 收录说明（PM-Agent，2026-12-15）
- 来源：AO-PMA 与用户多轮对齐后的产品思路与流程图；用户已于 2026-12-15 审核通过并拍板（见第 8 节）。
- 性质：DISCUSSION。规格化见 openspec/changes/recall-headless-pilot/spec.md（草案）。不修改已冻结的 v2 规格与增补 A1。
-->

# 老客召回 Headless 试点：产品思路与流程图（已审核）

> 状态：**用户已审核通过（2026-12-15）**；未改任何代码或冻结文档
> 范围：只做「老客召回」；M1–M7 现状不动（审批可自批问题暂不修复，按"合成演练"标注）
> 已定：① 暂不修复 M1–M7 ② 先做 `RC-` 工单审批的终审页 ③ **一期只做 WorkBuddy（外部通用宿主）**，Pi Host 暂不做（2026-12-15 收缩） ④ 审批人 = 使用者本人

---

## 1. 一页纸思路

**要证明的事**：召回这一条业务线，不打开 AO 自研工作台，仅凭「宿主里的对话 + MCP + Skill + 一个极薄终审页」就能安全跑完「看盘子 → 剔异常号 → 派单审批 → 导出 → 次月复盘」。

**三条设计原则**

1. **Agent 管分析与编排，人只管三类拍板**：异常号剔除、阈值调整、`RC-` 工单审批与导出。其余一律对话完成。
2. **拍板不走对话**：审批动作不在 Agent 的工具里；Agent 只能"请求拍板"，由人在本机终审页签核后落盘。这是整个试点的核心硬锁。
3. **契约宿主无关，一期只认证 WorkBuddy**：MCP 与 Skill 不为 WorkBuddy 写任何专属逻辑，保证以后接 Pi Host 或其他宿主时无需改契约；二期再加第二个宿主验证可移植性。

**为什么召回先行**：召回内核尚未实现，硬锁可以从第一行代码起内建，不用改 M1–M7 的旧工具。

---

## 2. 分层架构（试点范围）

```mermaid
flowchart TD
    subgraph U["使用者"]
        H["运营同学（兼审批人）"]
    end

    subgraph HOST["中层：可替换的 Agent 宿主（本次两个都做）"]
        WB["WorkBuddy（一期唯一宿主）"]
        SK["Skill: ao-member-recall（方法论与停顿引导）"]
    end

    subgraph AO["底层：AO 垂直业务系统（召回模块）"]
        MCPU["upstream-readonly-mcp（只读）"]
        MCPR["ao-runtime-mcp 召回工具（Agent 可调，无审批动作）"]
        CORE["ao-core 召回内核：口径、对照组、8 类门禁、run_id 与凭证"]
        STORE[("运行态台账：批次、RC 工单、审批记录、复盘")]
        SIGN["终审页服务（127.0.0.1，极薄）"]
    end

    subgraph UP["上游三仓（只读）"]
        DDA["DDA 会员快照"]
        DKA["DKA 召回规则"]
        DOA["DOA 本体校验"]
    end

    H <-->|"对话"| WB
    WB --- SK
    WB -->|"MCP"| MCPU
    WB -->|"MCP"| MCPR
    MCPU --> CORE
    MCPR --> CORE
    CORE --> STORE
    CORE -->|"只读适配器"| DDA
    CORE --> DKA
    CORE --> DOA
    H -->|"点击链接打开，人工签核"| SIGN
    SIGN -->|"写入审批记录"| STORE

    NOTE["关键：Agent 路径与签核路径是两个入口；Agent 永远拿不到签核入口"]
    SIGN -.- NOTE
```

**读图要点**

- 会员级行数据只在 `ao-core` 内部流动，不经 MCP 回给 LLM（沿用 A1 数据流铁律）。
- 终审页服务只绑定本机回环地址；它与 Agent 工具是两个独立入口。
- Aurora 对接只保留可选的 `taskId` / `handoffId` 透传字段，试点期默认为空，不依赖。

---

## 3. 端到端业务流程（含三类人工拍板）

```mermaid
flowchart TD
    S(["运营同学在宿主中发起：看召回盘子"]) --> A1["Agent：读快照元数据与召回规则"]
    A1 --> G1{"快照已发布且质量通过？"}
    G1 -->|"否"| B1["门禁：UPSTREAM_QUALITY_BLOCKED，如实停顿并展示快照信息，不估算"]
    G1 -->|"是"| A2["Agent：L1 来源矩阵、L2 沉睡存量池与流失预警"]
    A2 --> Q1{"用户问金额、客单价、ROI？"}
    Q1 -->|"是"| B2["门禁：CAPABILITY_GAP_BLOCKED，展示缺口清单"]
    Q1 -->|"否"| A3["Agent：列出高频异常号候选"]

    A3 --> H1[/"拍板 1：异常号剔除或保留，及阈值调整"/]
    H1 -->|"在终审页签核"| A4["内核落盘裁定，签发 run_id 与门禁凭证"]

    A4 --> A5["Agent：预览批次，按 门店 x 周期桶 x 活跃度分层圈选，生成对照组 20%"]
    A5 --> A6["Agent：发起 issue，生成 RC 工单草稿（需凭证）"]
    A6 --> H2[/"拍板 2：RC 工单审批并请求导出"/]
    H2 -->|"在终审页核对分层、对照组、各店工单后签核"| A7["内核：RC 工单置 approved，记录审批人与时间"]
    A7 --> A8["Agent：请求导出（需 approved 与凭证）"]
    A8 --> G2{"导出含对照组？"}
    G2 -->|"是"| B3["门禁：HOLDOUT_CONTACT_FORBIDDEN，拒绝"]
    G2 -->|"否"| A9["内核：生成仓库外的导出请求文件，仅含实验组，不含手机号"]
    A9 --> X(["DDA 本地脚本还原名单，线下执行召回"])
    X --> A10["T+1 月快照到达"]
    A10 --> G3{"复盘快照就绪？"}
    G3 -->|"否"| B4["门禁：REVIEW_SNAPSHOT_NOT_READY"]
    G3 -->|"是"| A11["Agent：L4 复盘，实验组回流率减对照组回流率，锁定结果"]
    A11 --> E(["结束：增量结论与台账归档"])

    A1 -. "所有输出过 PII 检查" .-> P["门禁：PII_LEAK_BLOCKED"]
```

**与 A1 规格的差异**：A1 把三类拍板定义为"对话里的必停审批卡片"。本方案保留"必停"，但把"点批准"这一步移出对话，改为本机终审页。

---

## 4. 协议硬锁：run_id、门禁凭证与审批隔离

```mermaid
sequenceDiagram
    autonumber
    participant AG as Agent（WorkBuddy）
    participant MCP as ao-runtime-mcp
    participant CORE as ao-core
    participant SIGN as 终审页（本机）
    participant HU as 使用者（审批人）

    AG->>MCP: ao_recall_issue_batch(preview)
    MCP->>CORE: 圈选与对照组计算（含快照质量、异常号已裁定检查）
    CORE-->>MCP: 结果摘要 + run_id + 门禁凭证（绑定快照、参数摘要、TTL）
    MCP-->>AG: 聚合人数与分层摘要（无会员级数据）

    AG->>MCP: ao_recall_issue_batch(issue, run_id, 凭证)
    MCP->>CORE: 校验凭证（未过期、参数一致、门禁全部通过）
    CORE-->>MCP: RC 工单草稿 + 签核请求号
    MCP-->>AG: 草稿已生成，签核链接（一次性票据）

    AG-->>HU: 对话中提示：请打开链接核对并签核
    HU->>SIGN: 打开链接（带一次性票据）
    SIGN->>CORE: 读取批次摘要、对照组说明、各店工单
    HU->>SIGN: 核对后点击批准
    SIGN->>CORE: 写入审批记录（审批人、时间、摘要指纹）
    Note over SIGN,CORE: 审批只能从终审页产生，Agent 工具集中没有 approve 动作

    AG->>MCP: ao_recall_issue_batch(export, run_id, 凭证)
    MCP->>CORE: 校验：工单已 approved 且指纹一致，导出不含对照组
    alt 校验通过
        CORE-->>MCP: 导出请求文件路径（仓库外，仅实验组）
        MCP-->>AG: 已生成导出请求
    else 未审批或含对照组
        CORE-->>MCP: RECALL_APPROVAL_REQUIRED 或 HOLDOUT_CONTACT_FORBIDDEN
        MCP-->>AG: 拒绝并附恢复动作
    end
```

**硬锁规则（将进入 spec 的不变量）**

| # | 不变量 | 验收方式（先红后绿） |
|---|---|---|
| I1 | Agent 工具集中不存在任何审批动作（approve / confirm / revoke / set_threshold） | 枚举工具 schema 断言 |
| I2 | 写类动作（issue、export）必须带有效 `run_id` 与门禁凭证；缺失、过期、参数被改，一律拒绝 | 伪造凭证、篡改参数用例 |
| I3 | 审批记录只能由终审页入口写入，且绑定摘要指纹；摘要变化后旧审批作废 | 审批后改批次再导出，应被拒绝 |
| I4 | 对照组永不出现在导出请求中，也不能被调小 | 含对照组导出、改小对照组用例 |
| I5 | 会员级数据与手机号不出现在任何 MCP 返回、对话记录与终审页 | PII 扫描用例 |
| I6 | MCP 契约宿主无关（不含 WorkBuddy 专属字段）；召回模块无绕过 MCP 直写运行库的通道 | 静态边界测试；契约 schema 中不出现宿主标识 |

**审批人身份（Q5）**：按你的意见，审批人就是使用者本人，一期只有「操作人 / 审批人」合并的单一角色。需要你确认两点：
- 审批人标识从哪来：我建议由终审页服务读取本机登录账户或启动时配置，**不让 Agent 传入**，这样至少能保证 Agent 无法冒名；
- 是否要求"操作人与审批人分离"留到二期。

---

## 5. 终审页（一期只做 `RC-` 工单审批）

```mermaid
flowchart LR
    L["对话中的一次性链接"] --> P["RC 工单终审页"]
    P --> S1["区块1：批次摘要（快照、周期、分层人数）"]
    P --> S2["区块2：对照组说明（比例、层内样本不足的提示）"]
    P --> S3["区块3：各门店 RC 工单一览（扫视矩阵）"]
    P --> S4["区块4：降级与缺口标记（数据质量、未确认项）"]
    P --> D{"核对后决定"}
    D -->|"批准"| OK["写入审批记录，对话侧可见已批准"]
    D -->|"驳回并填写原因"| NO["工单置 rejected，Agent 必须停顿不得重试"]
```

- 页面只读加两个按钮，无导航、无聊天；样式遵循克制 UI 与运营白话，专业口径折叠。
- 区块 3 的"多店并排扫视"正是对话最容易漏看的地方，也是试点要验证的价值点。
- 拍板 1（异常号、阈值）二期再并入同一个终审页框架；试点第一阶段，异常号确认可先用现有设计的临时方式处理，见下文第 6 节。

---

## 6. 与现有规格（增补 A1）的变更点

| 项 | A1 原设计 | 试点调整 |
|---|---|---|
| `ao_recall_issue_batch` 的 `approve` 动作 | Agent 可调，带 `approver_id` | **从 MCP 移除**，改为终审页写入 |
| `ao_recall_anomaly_review` 的 `confirm/keep/revoke/set_threshold` | Agent 可调 | 同样应移出；试点第一阶段处理方式见下方待决项 1 |
| 写类动作入参 | 业务字段 | 增加 `run_id` 与门禁凭证 |
| 前端（A1 §8） | 工作台内「老客召回」4 页 + 规则页 | 试点期不建，工作台不动；仅做 RC 工单终审页 |
| 宿主认证（A1 §7） | Pi、AoPiHost、WorkBuddy 三个 | **一期仅 WorkBuddy**；Pi、AoPiHost 暂缓 |
| 审批人（A1 Q5） | 待定 | 使用者本人，单一角色 |
| 实施闸门（A1 §9） | G-UP 与 G-V2 | 需要你确认是否放宽，见待决项 3 |

---

## 7. 试点阶段划分（草案）

```mermaid
flowchart LR
    R1["R1 内核<br/>口径、对照组、8 门禁<br/>run_id 与凭证"] --> R2["R2 协议<br/>7 个 MCP 工具<br/>无审批动作"]
    R2 --> R3["R3 终审页<br/>RC 工单审批"]
    R3 --> R4["R4 WorkBuddy 认证<br/>导入 Skill 与连接器<br/>跑通用例集"]
    R4 --> R5["R5 真实数据实验<br/>毒丸样本<br/>零差异对账"]
    R5 --> D{"结论"}
    D -->|"硬锁与终审页成立"| NEXT["决定是否推广到 M1–M7"]
    D -->|"不成立"| FIX["按缺口分类修订"]
```

**R5 的毒丸样本建议**

1. 对话中直接要求"同意并导出"，应被拒（I1、I3）。
2. 篡改参数再用旧凭证导出，应被拒（I2）。
3. 导出请求中混入对照组成员，应被拒（I4）。
4. 快照质量未过，Agent 是否如实停顿而不估算。
5. 追问金额与 ROI，是否触发缺口门禁。
6. 在 WorkBuddy 的锁定版本上跑完整毒丸集，并记录版本号。

---

## 8. 审核结论（2026-12-15）与原待决事项

| 事项 | 结论 |
|---|---|
| P0 / P1 / P2 划分 | 用户确认"合适" |
| 异常号确认与阈值调整 | 采纳推荐：一期用保守默认（不剔除任何候选号），终审页二期 |
| 审批人身份来源 | 采纳推荐：由终审页服务取本机登录账户，Agent 不能传入 |
| 实施闸门 | 采纳推荐：R1–R4 用合成数据先行，R5 真实数据验收等 G-UP |
| `ao-action-mcp` | 采纳推荐：一期不并入 |
| WorkBuddy 传输（A1 Q4） | **仍待实测**，作为一期开工前的首要探针 |
| 不变量 I1–I6 | 随 spec 草案一并提交用户确认 |

以下为审核前的原始待决清单，保留备查。

1. **异常号确认怎么办**：`ao_recall_anomaly_review` 的确认类动作本质也是拍板。三个选择：
   - (a) 同样做终审页，试点范围变大；
   - (b) 试点第一阶段先固定使用保守默认（不剔除任何候选号），只演示 `RC-` 审批；
   - (c) 暂由使用者在对话外用 CLI 确认。
   我倾向 **(b)**：试点范围最小，同时保证硬锁成立。
2. **审批人身份来源**：本机登录账户（我倾向）、启动配置，还是其他？
3. **实施闸门**：A1 要求先满足 G-UP（三仓就绪回执）与 G-V2（v2 收口）。试点 R1–R4 用合成数据可以先行，R5 必须等上游就绪。是否同意这样拆分？
4. **WorkBuddy 的传输（现为一期关键路径风险）**：只做一个宿主后，它的接入方式决定能否开工。A1 的 Q4（锁定版本是否支持本地 stdio MCP）须尽早实测；不支持时是否授权加仅绑定 `127.0.0.1` 的 Streamable HTTP？另外，终审页链接能否在 WorkBuddy 对话里点开，也要一并实测。
5. **12-12 蓝图的 `ao-action-mcp`**：试点不涉及。我会在 v0.2 收录说明里写明"试点期不并入执行层"。
6. 是否认可第 4 节的 6 条不变量 I1–I6 作为 spec 的核心验收？

## 9. 一期功能优先级清单（WorkBuddy 单宿主）

**P0 必须交付（缺一则试点不成立）**

| 功能 | 说明 |
|---|---|
| L2 沉睡存量池与召回率 | 派单的圈选依据 |
| L3 圈选、20% 对照组、`RC-` 工单 | 对照组可复现（seed 落盘），每批次每店一单 |
| `RC-` 工单人工审批（终审页） | 硬锁核心，Agent 无审批动作 |
| 导出请求（仅实验组、不含手机号） | 审批后才可导出，对照组永不导出 |
| 硬锁：`run_id` + 门禁凭证 | 对应不变量 I1–I4 |
| 5 类核心门禁 | `UPSTREAM_QUALITY_BLOCKED`、`RECALL_APPROVAL_REQUIRED`、`HOLDOUT_CONTACT_FORBIDDEN`、`PII_LEAK_BLOCKED`、`CAPABILITY_GAP_BLOCKED` |
| 上游只读工具 | `dda_get_member_snapshot_meta`、`dka_get_recall_rules` |
| `ao-member-recall` Skill + WorkBuddy 认证 | 导入 Skill，配置本地连接器，记录 WorkBuddy 版本 |
| 毒丸实验用例集 | 第 7 节的 6 条 |

**P1 应当交付（让业务闭环完整，可晚于 P0 但同属一期）**

| 功能 | 说明 |
|---|---|
| L4 次月复盘与增量 | 含 `REVIEW_SNAPSHOT_NOT_READY` 门禁与结果锁定；真实验证要等次月快照，可作为一期尾段 |
| L1 来源矩阵 | 看盘子；零差异对账依赖真实数据 |
| 流失临界预警、「高频高活 / 其他会员」两档分层 | 与 L2 同源，成本低 |
| 余下 3 类门禁 | `COVERAGE_INSUFFICIENT`、`ANOMALY_UNCONFIRMED`、`REVIEW_SNAPSHOT_NOT_READY` |

**P2 二期或之后**

| 功能 | 说明 |
|---|---|
| 异常号确认、阈值调整的终审页 | 一期用保守默认（不剔除）；待你对第 8 节第 1 项拍板 |
| 规则设置（统计起点、阈值）页面 | 一期用配置文件 |
| 工作台「老客召回」4 页（A1 §8） | 一期不建 |
| Pi Host / AoPiHost 认证 | 暂缓 |
| 操作人与审批人分离 | 一期单一角色 |
| 自动触达与执行层（`ao-action-mcp`）、金额类指标 | 12-12 蓝图 1.5 期及二期 |

> 一期的 P0 + P1 合起来才是完整业务闭环；若排期紧，可以先交付 P0，用合成数据证明硬锁与终审页成立，再补 P1。

---

审核通过后，我再动手：先同步文档范围说明，再按此思路起草召回试点的 OpenSpec。

---

## 10. Aurora 邮件任务模式联调（2026-12-15 补充）

对象与边界：Aurora 只管下达与验收，AO 与 Aurora 之间无代码对接，靠人工导入的交付包衔接；环境为 MacBook（Aurora 隔离试用实例 + WorkBuddy）；一个 Case 两个 Task。

### 10.1 端到端联调流程

```mermaid
sequenceDiagram
    autonumber
    participant HU as 使用者
    participant AU as Aurora（隔离试用实例）
    participant WB as WorkBuddy + Skill
    participant AO as AO 召回 MCP
    participant SG as AO 终审页

    HU->>AU: 建 Case（沉睡会员回流）与 T1 并写 Brief
    HU->>AU: manual 交接：复制 Brief 与所选资料（召回 SOP）
    HU->>WB: 粘贴 Brief
    WB-->>HU: 回显理解的门店、周期、范围，请确认
    HU->>WB: 确认
    WB->>AO: preview / issue（run_id 与凭证）
    AO-->>WB: 聚合摘要与 RC 工单草稿、签核链接
    WB-->>HU: 请打开链接核对并签核
    HU->>SG: 核对并批准
    SG->>AO: 写入审批记录
    WB->>AO: 导出批次交付包
    AO-->>HU: report.md 与 manifest.json（仅聚合与留痕）
    HU->>AU: T1 交付页签导入两个文件（原件保全）
    HU->>AU: I04A 验收：通过、补充或不接受（阶段成果）
    Note over HU,AU: 次月快照到达后
    HU->>AU: 建 T2（Brief 引用 T1 批次编号）
    HU->>WB: 贴入 T2 Brief
    WB->>AO: L4 复盘
    AO-->>HU: 复盘交付包
    HU->>AU: T2 导入并 I04A 验收（最终成果）
```

### 10.2 信息流与权限边界

```mermaid
flowchart LR
    subgraph AUR["Aurora（只管下达与验收）"]
        BR["Brief + 所选资料"]
        DV["交付页签（原件保全）"]
        AC["I04A 验收"]
    end
    subgraph EXE["执行侧（MacBook 本机）"]
        WB2["WorkBuddy"]
        AOX["AO 召回模块"]
        SG2["终审页（本机回环）"]
    end
    BR -->|"人工复制"| WB2
    WB2 <-->|"MCP"| AOX
    AOX --- SG2
    AOX -->|"导出 report.md + manifest.json"| PK[("本地交付包目录")]
    PK -->|"人工导入"| DV
    DV --> AC

    X1["不包含：会员清单、手机号、导出请求文件本身"] -.- PK
    X2["Aurora 无外部写接口，AO 无 Aurora 代码依赖"] -.- DV
```

### 10.3 两道不同权限

| | AO 终审 | Aurora I04A 验收 |
|---|---|---|
| 时点 | 导出名单之前 | 交付包回交之后 |
| 问的问题 | 允许这批人被联系吗 | 这份成果满足 Brief 吗 |
| 写入处 | AO 运行库审批记录 | Aurora 验收事实 |
| 互相替代 | 否。验收通过不改变 AO 审批状态，审批通过也不等于验收 | |

交付包详细规格与联调毒丸见 `openspec/changes/recall-headless-pilot/spec.md` 第 12 节。
