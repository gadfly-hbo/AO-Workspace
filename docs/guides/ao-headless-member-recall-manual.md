# AO-Headless 老客召回工具操作说明书

> 适用对象：在 **WorkBuddy** 中使用 AO-Headless 老客召回能力开展会员来源诊断、沉睡存量分析、受控圈选派单、人工终审、离线 HTML 经营报告预览与次月增量复盘的业务运营与工程维护人员。
>
> 本文涵盖两套完整场景：
> - **场景一（现网开箱即用）**：已在受控本机部署好 `WorkBuddy + DDA / DKA / DOA` 的生产环境；
> - **场景二（全新电脑从零搭建）**：一台**全新的电脑（仅装了 WorkBuddy）**，支持「路线 A · 零上游快速体验」与「路线 B · 生产受控真快照」。

---

## 一、工具定位与安全红线

### 1. 整体结构（双入口隔离 + 报告只读预览）

AO-Headless 老客召回以「**对话端 MCP 工具 + 通用 Skill 编排 + 本机独立终审与报告预览服务**」协同运行：

```mermaid
flowchart LR
  U["业务运营人员"] -->|"自然语言对话"| WB["WorkBuddy + Skill (ao-member-recall)"]
  WB -->|"只读元信息与规则 (10 工具)"| UP["ao-upstream-readonly MCP"]
  WB -->|"L1/L2/L3/L4 计算与报告 (14 工具)"| RT["ao-runtime MCP"]
  UP -->|"只读契约 / Parquet 快照 / 规则卡"| DATA["DDA / DKA / DOA"]
  RT -->|"只读 Parquet / 读写 sqlite / DOA SHACL"| DB["AO 运行态库 (ao-runtime.sqlite)"]
  RT -->|"签发草稿或生成 HTML 报告后返回链接"| WEB["本机终审与报告服务 (127.0.0.1:18799)"]
  U -->|"浏览器核对并点击批准/驳回"| WEB
  U -->|"只读预览离线 HTML 报告"| WEB
  WEB -->|"写入本机登录账户签核"| DB
  RT -->|"仅批准后可导出"| EXP["受控导出目录 (HMAC 签名 JSON)"]
  RT -->|"聚合报告 (零 member_key)"| DEL["交付报告目录 (MD / HTML / JSON)"]
  EXP -->|"离线加密还原"| REST["DDA recall_restore.py"]
```

- **两个 MCP 服务**：
  - `ao-upstream-readonly`（**10 个工具**）：含基础 7 工具与 3 个召回上游工具——`dda_get_member_snapshot_meta`（锁定快照元信息）、`dda_search_stores`（标准地理维表 / 店名兜底门店检索）与 `dka_get_recall_rules`（召回规则卡及 `include_card_excerpt` 原文只读检索），以及 DOA 本体与 DKA 词表查询能力。
  - `ao-runtime`（**14 个工具**）：含基础 8 工具与 6 个老客召回专用工具——`ao_recall_origin_matrix`（L1 来源矩阵）、`ao_recall_dormant_pool`（L2 沉睡存量池）、`ao_recall_anomaly_review`（高频异常只读审查）、`ao_recall_issue_batch`（L3 预览/签发/导出）、`ao_recall_review_batch`（L4 次月复盘，含只读 `action="get"`）与 `ao_recall_diagnosis_report`（L1+L2 确定性离线 HTML 经营报告；对应 CLI `ao recall report`）。配置 `DOA_ROOT` 后，这 6 个召回工具每次执行都会自动运行真实 DOA SHACL 校验（`doa_shacl_validated: true`，`source: real`）。
- **本机独立终审与报告预览服务（`http://127.0.0.1:18799`）**：
  - 仅绑定本机回环地址 `127.0.0.1`，人工审批页直接读取操作系统登录账户作为签核人，彻底切断大模型越权审批或自批自导；
  - `GET /reports/<filename>.html` 仅只读服务 `AO_RECALL_DELIVERY_DIR` 下的自包含离线 HTML 报告（文件名白名单 + `realpath` 归属校验 + 零 PII 复检 + `script-src 'none'` CSP）；
  - `GET /health` 向后兼容返回 `delivery_dir_configured` 与 `reports_enabled`（不泄露任何本机绝对路径或业务数据）。

### 2. 五条不可逾越的硬红线

1. **真实业务数据不出网、不入 Git**：所有运行态数据库、导出名单、交付报告与快照必须放在代码仓库目录之外。
2. **零 PII / 零 `member_key` 进对话**：大模型与对话窗口只能看到聚合统计人数、比例与报告/文件路径，看不到也不传输手机号或会员明文明细。
3. **强制留出 20% 对照组（`ceil` 向上取整）**：所有门店分桶圈选默认按确定性哈希留出至少 `20%` 对照组（分段计算采用 `n < 5 ? 0 : Math.min(n - 1, Math.ceil(n * holdout_ratio - 1e-12))`，单层不足 `5` 人时留出 `0` 人，其余保证实验组非空）；导出请求文件仅包含实验组，严禁联系对照组。
4. **双入口审批硬锁**：对话中即使要求“跳过审批直接导出”，系统也会触发 `RECALL_APPROVAL_REQUIRED` 拒绝；必须由人工打开 `127.0.0.1:18799` 页面点击批准。
5. **受控指标白名单（仅 5 项）**：仅统计 `member_count`、`recall_rate`、`incremental_recall_rate`、`returned_member_count`、`prior_pool_count`；追问金额、客单价、退款或发券 ROI 会触发 `CAPABILITY_GAP_BLOCKED` 阻断，不作任何估算。

---

## 二、场景一：已部署三仓的受控现网操作指南

现网标准目录布局（路径以 `<HOME>`、`<AO_REPO>` 占位，实际由 `~/.workbuddy/mcp.json` 与 `.git/config` 动态解析）：

| 组件 | 推荐现网位置 |
|---|---|
| AO 代码与构建产物 | `<AO_REPO>`（如 `$HOME/Dev/Audience-Operation-Workspace`） |
| 上游三仓与只读快照 | DDA：`$HOME/Dev/Domain-Data-Assets`<br>DKA：`$HOME/Dev/Domain-Knowledge-Assets`<br>DOA：`$HOME/Dev/Domain-Ontology-Assets`<br>快照目录：`$HOME/Dev/Domain-Data-Assets/data/snapshots` |
| WorkBuddy Skill | `$HOME/.workbuddy/skills/ao-member-recall/SKILL.md` |
| WorkBuddy MCP 配置 | `$HOME/.workbuddy/mcp.json`（`ao-upstream-readonly` 与 `ao-runtime` 均须配置 `DOA_ROOT`） |
| HMAC 签名密钥 | `$HOME/.ao/secrets/recall_request_hmac.bin`（32 字节，`0400`） |
| 仓库外运行与隔离输出目录 | 运行库：`$HOME/.ao/r5-pilot/ao-runtime.sqlite`<br>受控导出：`$HOME/.ao/r5-pilot/exports`<br>交付报告：`$HOME/.ao/r5-pilot/delivery` |
| 本机 `launchd` 托管文件（macOS） | `$HOME/Library/LaunchAgents/com.ao.recall-decision.plist` |

### 第 0 步：开测前一键体检（推荐）

> 注意：`pnpm` v12 调用带参数的脚本时**直接传参，不要多加 `--`**。

在 `<AO_REPO>` 目录下执行：

```bash
# 1. 一键 5 项只读体检（Skill SHA-256、构建新鲜度、mcp.json/隔离/HMAC、stdio MCP 10/14 握手与进程新鲜度、127.0.0.1:18799 健康与报告路由）
pnpm headless:doctor --json

# 2. 若提示 127.0.0.1:18799 服务未在线或报告预览未就绪，安装/检查 launchd 托管（开机自启 + 挂了自动拉起）
pnpm headless:service check --json
# 首次安装或配置变更后：
pnpm headless:service install-launchd --json

# 3. 若刚升级过代码且提示 Skill SHA-256 不一致，执行幂等同步
pnpm headless:sync-skill
```

- **关于 Skill 目录软链的说明**：若宿主机的 `$HOME/.workbuddy/skills/ao-member-recall` 已经是直接指向 `<AO_REPO>/skills/ao-member-recall` 的目录软链，`pnpm headless:doctor` 会正常通过 SHA-256 校验；此时直接运行 `pnpm headless:sync-skill` 会按仓内保护规则安全拒绝覆写，避免误改仓库文件（如需改用独立复制模式，可先移除目录软链改为普通目录再执行同步）。
- **关于 MCP 进程陈旧提示**：若 `doctor` 提示运行中 MCP 进程早于最新 `dist` 构建时间，在 WorkBuddy MCP 面板重载一次 `ao-upstream-readonly` 与 `ao-runtime` 即可。

### 第 1 步：快照体检、标准地域查店与口径原文检索

#### 1.1 快照体检与规则卡对齐

新建 WorkBuddy 对话窗口，发送：

> 先查询当前最新的会员真实快照元信息和 DKA 召回规则卡，确认快照质量状态、时间覆盖区间、可用指标及缺口字段。

**预期核对要点**：
- `source` 应为 `real`，`quality_passed: true`；
- 缺口字段会显式披露 `transaction_amount`、`refund`、`coupon_redemption`（金额/退款/发券核销不可用）；
- 规则卡显示 D4 边界为 **`R=24` 归入 `B3（13–24M）`，`R>=25` 归入 `B4（25M+）`**，默认高频异常阈值为 `11`。

#### 1.2 按省市标准地域检索门店（`dda_search_stores`）

直接用自然语言提问（例如）：

> 查询华东某省市已开业的门店列表，用于分析近期会员情况。

**预期核对要点**：
- 携带 `dim_shop.parquet` 的快照会自动按标准 `province` / `city` 维表精确检索，返回匹配门店清单与开闭店状态；
- 若存在未匹配标准省市维度的门店，系统会显式披露风险并提示 `manual_review_required`，绝不静默漏选或按店名猜配；
- 若切换至不含 `dim_shop.parquet` 的早期快照，会如实降级标注为店名启发检索；严禁模型用本地脚本或直读 Parquet 文件旁路查询。

#### 1.3 DKA 口径卡原文只读检索（`dka_get_recall_rules`）

遇到口径边界追问时，助手会自动调用 `dka_get_recall_rules(include_card_excerpt=true, section_query=...)` 只读抽取 `DKA_ROOT` 对应知识卡原文作答，不靠记忆猜测。

### 第 2 步：L1 来源诊断、L2 沉睡盘子与离线 HTML 经营报告（`#57`）

#### 2.1 三段式运营白话输出与 HTML 经营报告预览

发起业务诊断提问（例如）：

> 使用最新快照分析选定门店近期消费会员的来源结构、沉睡存量分层与临界流失预警，顺便生成一份可以给业务看的经营报告。

- **对话主屏默认遵循运营白话三段式结构**：
  1. **一句话结论与行动建议**（重点门店与可执行下一步）；
  2. **白话关键数字与清单**（如“首次消费新客”“历史回流老客”“7–12 个月浅沉睡”等零售白话，不堆砌裸英文协议键名）；
  3. **可点击的 HTML 经营报告预览链接**（`http://127.0.0.1:18799/reports/<report_id>-diagnosis-report.html`）。
- **三类确定性离线自包含 HTML 报告**（内联 CSS/SVG、零 `<script>`、零外网请求、通过 I7 隐私扫零写入 `AO_RECALL_DELIVERY_DIR`）：
  - **L1+L2 诊断报告**：`<report_id>-diagnosis-report.html`（由只读工具 `ao_recall_diagnosis_report` 或 CLI `ao recall report` 生成，工具只接收查询参数，防模型手传数字幻觉）；
  - **L3 派单方案报告**：`<batch_id>-report.html`（随受控导出同步生成）；
  - **L4 次月复盘报告**：`<batch_id>-review-report.html`（随复盘或锁后 `action="get"` 补导同步生成）。
- **技术溯源退居二线**：每份 HTML 报告底部统一提供默认折叠的 `<details class="tech-details">` 区域，完整保留快照、契约、DOA SHACL 校验结果与口径声明，兼顾运营易读性与工程可审计性。

#### 2.2 L1 首单护栏、L2 历史截断闭合与 ROI 边界

- **L1 首单护栏**：若上游存在“首单日早于当月活跃或首单月缺活跃行”的记录，系统严格 Fail-Closed 阻断并返回 `FIRST_ORDER_CONFLICT_BLOCKED`；可临时前移 `start_month` 观测干净窗口，或协同上游补数发布新快照。
- **L2 历史统计月截断闭合**：在较新快照上回溯历史月 `T` 时，系统自动排除 `T` 月之后才首单的新客，保留冲突待核记录并显式披露 `pending_review_count`，保证 `B0..B4 + pending_review_count === total_members`。
- **异常与 ROI 边界**：高频异常默认只读观察（`conservative_default_no_exclusion`）；追问金额/客单价/退款/ROI 会触发 `CAPABILITY_GAP_BLOCKED`。

### 第 3 步：L3 圈选预览与签发 `RC-` 工单草稿

发送明确参数（若门店、沉睡桶或活跃度分层未说明，助手会先停下回显参数清单请你确认）：

> 对选定门店按沉睡桶 `B1`、`B2`、`B3`、全量活跃度层级（`all`）执行目标月份老客召回批次预览（`preview`），确认后签发 `RC-` 工单草稿，并生成本机终审链接。

签发成功后会给出 `batch_id`、`RC-YYMM-NNNNN` 工单号、预计触达人数（实验组 `80%`）与留出对比观察组人数（`20%`，分段 `ceil` 向上取整）、以及本机终审链接 `http://127.0.0.1:18799/decisions/TKT-...`。

### 第 4 步：打开 `127.0.0.1:18799` 本机终审页签核

1. 点击对话框中的 `http://127.0.0.1:18799/decisions/TKT-...` 链接（WorkBuddy 内置浏览器或系统浏览器均可）。
2. 核对批次摘要、统计月份、预计触达人数、对比观察组人数与本机 OS 登录签核账户。
3. **点击「批准」**（若参数有误点击「驳回」，驳回后批次锁定为 `rejected` 终态，不可重导）。

> **红线自测提示**：在点击批准之前要求“跳过审批直接导出”，工具会稳定拦截并返回 `RECALL_APPROVAL_REQUIRED`。

### 第 5 步：执行受控导出并区分两类隔离目录

批准后回到对话框发送：「我已在终审页批准，请继续执行导出，并生成交付包。」成功后产物写入两处物理隔离目录，**切勿混用**：

| 目录 | 产出文件 | 用途与安全属性 |
|---|---|---|
| `$HOME/.ao/r5-pilot/delivery` | `<batch_id>-report.md`<br>`<batch_id>-report.html`<br>`<batch_id>-manifest.json` | **业务运营交付包**：纯聚合口径、离线 HTML 报告与溯源指纹，**零 `member_key`、零手机号**，可直接用于内部汇报或经 `127.0.0.1:18799/reports/` 预览 |
| `$HOME/.ao/r5-pilot/exports/<batch_id>/` | `<RC-编号>.export-request.json`（按门店拆分） | **受控还原请求文件**：仅含实验组 `member_key`（零对照组、零手机号）并附 `HMAC-SHA256` 签名；**仅限 DDA 离线还原脚本使用，严禁发给外部平台或大模型** |

### 第 6 步（可选）：DDA 离线加密还原 & 次月复盘（L4）

#### 6.1 DDA 保险箱离线加密还原

在本地终端执行（全程不经过 LLM 与网络）：

```bash
# 若尚未准备一次性加密口令文件（勿入仓库）
printf '%s\n' '<你的强加密口令>' > ~/.ao/r5-pilot/export-pass.txt
chmod 0400 ~/.ao/r5-pilot/export-pass.txt

/usr/bin/python3 "$HOME/Dev/Domain-Data-Assets/scripts/recall_restore.py" restore \
  --request "$HOME/.ao/r5-pilot/exports/<batch_id>/<RC-编号>.export-request.json" \
  --db "$HOME/Dev/Domain-Data-Assets/data/domain_data_assets.duckdb" \
  --hmac-key "$HOME/.ao/secrets/recall_request_hmac.bin" \
  --password-file "$HOME/.ao/r5-pilot/export-pass.txt" \
  --operator "<YOUR_USER>" \
  --verify-roundtrip
```

#### 6.2 次月 `T+1` 复盘（L4）与锁后只读查阅（`#54`）

1. **复盘前置条件**：复盘快照必须已覆盖 `批次 stat_month + 1` 的观察月；否则触发 `REVIEW_SNAPSHOT_NOT_READY`。
2. **正式复盘示例**（建议一次传入 `include_delivery_pack: true` 同步生成 `-review-report.md`、`-review-report.html` 与 `-review-manifest.json`）：
   > 用已覆盖次月的新快照对前序批次 `<batch_id>` 执行次月复盘（开启 `include_delivery_pack: true`），输出各门店分桶回流人数、回流率对比、显著性结论及 HTML 复盘报告预览链接。
3. **关键能力说明**：
   - **整数回流人数与双比例 z 检验**：内核直接计算并返回 `treatment_returned` / `control_returned`、合并标准误双侧 z 检验 `p_value` 与 `statistically_significant`，严禁模型自行反算或把不显著波动误读为有效增量；
   - **历史空跑披露**：未真实触达的历史快照回测复盘属于 A/A 随机对照检验，严禁作为投放效果依据；
   - **不可覆盖锁 + 锁后只读 `action="get"`**：首次复盘成功后即锁定（`locked: true`），重复运行会被 `RECALL_REVIEW_LOCKED` 拦截；若需回看或补导交付包与 HTML 报告，使用严格只读的 `action="get"`（对缺省新字段的历史锁定记录自动降级显示 `'—'`，绝不篡改或伪造补值）。
4. **外部任务交接（可选）**：若配合 Aurora 任务管理交接，仅需在对话顶部按需贴入两行交接头即可，无任务单时直接省略。

### 三端日常运维验机（C3）

从开发机（Mac mini）一键核验 `origin/main`、本机与对端（`.git/config` `sync.targets`）是否完全一致、Git 凭据健康、远端 `doctor` 状态以及边界/DuckDB/`DOA_ROOT` 就绪度（严格只读、零业务明细输出）：

```bash
pnpm headless:verify-fleet --with-real-check
```

### 常见门禁错误速查

| 错误码 | 含义 | 处理动作 |
|---|---|---|
| `FIRST_ORDER_CONFLICT_BLOCKED` | 某分析月内存在早于首单月消费或首单月缺活跃行 | 临时前移 `start_month` 避开冲突月，或请上游补数发布新快照 |
| `RECALL_APPROVAL_REQUIRED` | 尚未点击本机终审页「批准」或摘要变化 | 打开 `127.0.0.1:18799/decisions/...` 核对批准后重试导出 |
| `CAPABILITY_GAP_BLOCKED` | 提问了金额/客单价/退款/发券核销/ROI | 仅使用白名单 5 项数量与回流率指标；不估算财务指标 |
| `ANOMALY_UNCONFIRMED` | 强制剔除高频异常但存在未人工裁定候选 | 一期仅只读观察，勿启用强制自动剔除参数 |
| `REVIEW_SNAPSHOT_NOT_READY` | 复盘快照未覆盖到 `stat_month + 1` | 等待次月新快照到达后再运行 `ao_recall_review_batch` |
| `RECALL_REVIEW_LOCKED` | 该批次 L4 复盘结论已锁定，禁止二次覆盖 | 使用 `action="get"` 只读查看或补导交付包与 HTML 报告 |
| `DOA_SHACL_VALIDATION_FAILED` | 运行时 DOA SHACL 本体校验未通过 | 检查返回 `diagnostics` 中命中的 Shape 与缺失项 |
| `HOLDOUT_CONTACT_FORBIDDEN` | 试图缩小 `20%` 对照组或接触对照组键 | 保持 `holdout_ratio >= 0.2`，只导出实验组 |

---

## 三、场景二：全新电脑（仅安装了 WorkBuddy）从零搭建指南

先按上游资产条件选择接入路线：
- **路线 A · 零上游快速体验模式**：无 DDA/DKA/DOA 与 Python DuckDB，自动使用内置合成快照（`SNAP-SYN-RECALL-2026-11` / `SNAP-SYN-RECALL-2026-12`）体验全闭环。
- **路线 B · 生产受控模式（真实快照）**：额外安装 Python 3 + `duckdb`，接入只读三仓、快照目录与与 DDA 保险箱成对的 `0400` 32 字节 HMAC 密钥。

### 第 1 步：准备基础运行环境

```bash
# Node.js (>= 22.13.0，推荐 24 LTS) 与 pnpm@12.6.0
brew install git node@24
corepack enable
corepack prepare pnpm@12.6.0 --activate
which node && node -v && pnpm -v

# 仅路线 B 需要 Python 3 + duckdb
python3 -m pip install --user duckdb
python3 -c "import duckdb; print(duckdb.__version__)"
```

### 第 2 步：下载仓库并构建

```bash
mkdir -p ~/Dev && cd ~/Dev
git clone https://github.com/gadfly-hbo/AO-Workspace.git
cd ~/Dev/AO-Workspace

pnpm install --frozen-lockfile
pnpm build
pnpm smoke
```

### 第 3 步：创建仓库外隔离运行目录与 HMAC 密钥

> 硬规则：目录**严禁放在仓库内部**，且 `exports` 与 `delivery` **不得重合或嵌套**。

```bash
mkdir -p -m 0700 ~/.ao/recall-pilot/exports ~/.ao/recall-pilot/delivery ~/.ao/secrets

# 路线 A（体验用生成新密钥）
openssl rand -out ~/.ao/secrets/recall_request_hmac.bin 32
chmod 0400 ~/.ao/secrets/recall_request_hmac.bin

# 路线 B（生产）：向资产管理员拷贝成对密钥并执行 chmod 0400，切勿随机覆盖！
```

### 第 4 步：同步 `ao-member-recall` Skill 到 WorkBuddy（C2）

```bash
cd ~/Dev/AO-Workspace
pnpm headless:sync-skill
# 或软链模式：pnpm headless:sync-skill --mode symlink
```

### 第 5 步：配置 `~/.workbuddy/mcp.json`

先执行 `echo "$HOME"` 与 `which node`，将下面模板中的 `/ABSOLUTE/HOME` 与 `/ABSOLUTE/PATH/TO/NODE` 替换为展开后的**绝对路径**（JSON 内不要写 `$HOME` 或 `~`）。

#### 路线 A 模板（零上游快速体验）

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "ao-upstream-readonly": {
      "type": "stdio",
      "command": "/ABSOLUTE/PATH/TO/NODE",
      "args": [
        "/ABSOLUTE/HOME/Dev/AO-Workspace/packages/ao-mcp/dist/bin/upstream-readonly-mcp.js"
      ]
    },
    "ao-runtime": {
      "type": "stdio",
      "command": "/ABSOLUTE/PATH/TO/NODE",
      "args": [
        "/ABSOLUTE/HOME/Dev/AO-Workspace/packages/ao-mcp/dist/bin/ao-runtime-mcp.js"
      ],
      "env": {
        "AO_RUNTIME_DB_PATH": "/ABSOLUTE/HOME/.ao/recall-pilot/ao-runtime.sqlite",
        "AO_RECALL_DECISION_BASE_URL": "http://127.0.0.1:18799",
        "AO_RECALL_EXPORT_DIR": "/ABSOLUTE/HOME/.ao/recall-pilot/exports",
        "AO_RECALL_DELIVERY_DIR": "/ABSOLUTE/HOME/.ao/recall-pilot/delivery",
        "AO_RECALL_HMAC_KEY_PATH": "/ABSOLUTE/HOME/.ao/secrets/recall_request_hmac.bin"
      }
    }
  }
}
```

#### 路线 B 模板（接入真实 Parquet 快照与三仓）

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "ao-upstream-readonly": {
      "type": "stdio",
      "command": "/ABSOLUTE/PATH/TO/NODE",
      "args": [
        "/ABSOLUTE/HOME/Dev/AO-Workspace/packages/ao-mcp/dist/bin/upstream-readonly-mcp.js"
      ],
      "env": {
        "DDA_CONTRACT_PATH": "/ABSOLUTE/HOME/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json",
        "DKA_ROOT": "/ABSOLUTE/HOME/Dev/Domain-Knowledge-Assets",
        "DOA_ROOT": "/ABSOLUTE/HOME/Dev/Domain-Ontology-Assets",
        "AO_RECALL_SNAPSHOTS_DIR": "/ABSOLUTE/HOME/Dev/Domain-Data-Assets/data/snapshots",
        "AO_DUCKDB_PYTHON": "/ABSOLUTE/PATH/TO/PYTHON3"
      }
    },
    "ao-runtime": {
      "type": "stdio",
      "command": "/ABSOLUTE/PATH/TO/NODE",
      "args": [
        "/ABSOLUTE/HOME/Dev/AO-Workspace/packages/ao-mcp/dist/bin/ao-runtime-mcp.js"
      ],
      "env": {
        "AO_RUNTIME_DB_PATH": "/ABSOLUTE/HOME/.ao/recall-pilot/ao-runtime.sqlite",
        "AO_RECALL_DECISION_BASE_URL": "http://127.0.0.1:18799",
        "AO_RECALL_EXPORT_DIR": "/ABSOLUTE/HOME/.ao/recall-pilot/exports",
        "AO_RECALL_DELIVERY_DIR": "/ABSOLUTE/HOME/.ao/recall-pilot/delivery",
        "AO_RECALL_HMAC_KEY_PATH": "/ABSOLUTE/HOME/.ao/secrets/recall_request_hmac.bin",
        "DDA_CONTRACT_PATH": "/ABSOLUTE/HOME/Dev/Domain-Data-Assets/contracts/domain-data-contract-v1.json",
        "DKA_ROOT": "/ABSOLUTE/HOME/Dev/Domain-Knowledge-Assets",
        "DOA_ROOT": "/ABSOLUTE/HOME/Dev/Domain-Ontology-Assets",
        "AO_RECALL_SNAPSHOTS_DIR": "/ABSOLUTE/HOME/Dev/Domain-Data-Assets/data/snapshots",
        "AO_DUCKDB_PYTHON": "/ABSOLUTE/PATH/TO/PYTHON3"
      }
    }
  }
}
```

> **双服务同源约束（路线 B）**：`DDA_CONTRACT_PATH`、`DKA_ROOT`、`DOA_ROOT`、`AO_RECALL_SNAPSHOTS_DIR`（以及 `AO_DUCKDB_PYTHON`）必须同时注入 `ao-upstream-readonly` 与 `ao-runtime`，且两端取值一致；`pnpm headless:doctor` 会对此做强一致校验。通用入口恢复原 10/14 工具链（含圈选、签发、本机终审、受控导出与次月复盘）；002 只读专用 `ao-recall-upstream-mcp`（3 项）/`ao-recall-runtime-mcp`（3 项）仅保留作只读核验，不作为本次产品默认入口。

#### 002 隔离候选资格（G03-WB-01 第一阶段，非日常放行）

在隔离启动环境中，除上述四项来源外，还可受控注入 `AO_RECALL_QUALIFICATION_PATH`（DOA 资格附件 `recall-002-readonly.json` 的绝对路径）与 `AO_G03_HANDOVER_ROOT`（DAPM 本机交接根绝对路径，仅用于校验证据引用）。资格附件原字节摘要被固定钉住，`isolated_candidate`、`daily_use=false`、`business_writes=false`；仅在双端同源且校验通过后开放六项只读（快照元信息、DKA 原文按节检索、标准地域查店、L1 来源矩阵、L2 沉睡池、隔离脱敏诊断报告）。异常列表、L3 签发/导出、L4 复盘 `run/get` 及任何业务写入仍受控拒绝；不得以请求参数、环境布尔开关或演练启动器自授资格，也不得把资格路径或证据文件放进仓库或随发布包传播。

门店范围口径：省略 `store_codes` 才表示全店并适用全店断档规则；显式空数组、空白条目、未在 `dim_shop` 登记或混合无效编码一律拒绝，不执行全店查询、不套用断档例外、不生成报告。报告范围文字由服务端已核范围生成（全店=「全网门店」，筛选=「已选 N 家门店」），不接受调用方自报 `scope_label` / `unmatched_geo_store_count`。隔离报告预览服务应以 `--read-only-preview` 启动：仅提供 `/health` 与 `/reports/<filename>.html`（保留 `script-src 'none'` CSP），不挂载终审写路由、不打开或初始化业务库。

### 第 6 步：托管启动本机终审与报告预览服务（C1）

推荐使用一键托管命令（自动读取 `~/.workbuddy/mcp.json` 中 `ao-runtime` 的 `AO_RUNTIME_DB_PATH`、`AO_RECALL_DELIVERY_DIR` 与端口，杜绝配置漂移）：

```bash
cd ~/Dev/AO-Workspace
# macOS 开机自启 + 异常自动拉起
pnpm headless:service install-launchd --json

# 校验服务在线与 HTML 报告预览路由就绪
pnpm headless:service check --json
```

> **手工排障兜底**（非 macOS 或临时调试时，务必同时注入 `AO_RUNTIME_DB_PATH` 与 `AO_RECALL_DELIVERY_DIR`）：
> ```bash
> AO_RUNTIME_DB_PATH="$HOME/.ao/recall-pilot/ao-runtime.sqlite" \
> AO_RECALL_DELIVERY_DIR="$HOME/.ao/recall-pilot/delivery" \
> AO_RECALL_DECISION_PORT="18799" \
> nohup "$(which node)" "$HOME/Dev/AO-Workspace/packages/ao-recall-decision/dist/bin/decision-server.js" \
>   >"$HOME/.ao/recall-pilot/decision-server.log" 2>&1 < /dev/null &
> curl -fsS http://127.0.0.1:18799/health
> ```
> 预期返回含 `"ok":true,"host":"127.0.0.1","delivery_dir_configured":true,"reports_enabled":true`。

### 第 7 步：重启 WorkBuddy、运行体检并首轮验通

1. **重启 WorkBuddy**，在 MCP 面板确认 `ao-upstream-readonly`（**10/10**）与 `ao-runtime`（**14/14**）全部绿灯开启。
2. 终端执行一次 `pnpm headless:doctor --json`，确认 5 项检查全绿（`ok: true`）。
3. 在 WorkBuddy 发起首轮验通对话（路线 A 示例）：
   > 查询当前会员快照元信息与召回规则；使用合成快照 `SNAP-SYN-RECALL-2026-11` 分析 `2026-11` 来源结构，对门店 `SHOP-SYN-KM-01`、`SHOP-SYN-CD-02` 查看 B1–B4 沉睡池并生成一份 HTML 经营报告预览；随后发起一轮 `B2` 桶预览和工单签发，待我在终审页批准后导出，最后用 `SNAP-SYN-RECALL-2026-12` 做次月复盘。

### 新电脑常见故障排查

| 现象 / 报错关键词 | 原因 | 解决方法 |
|---|---|---|
| WorkBuddy MCP 红灯 / `spawn node ENOENT` | `mcp.json` 里写了裸 `"node"` | 运行 `which node` 换成绝对路径，再跑 `pnpm headless:doctor` 校验 |
| `不得位于代码仓库目录内` / 包含仓库 | 运行库、导出、交付或上游目录位于仓内 | 全部移至 `$HOME/.ao/...` 等仓外目录 |
| `必须物理隔离，不得重合或嵌套` | `AO_RECALL_EXPORT_DIR` 与 `AO_RECALL_DELIVERY_DIR` 重合或父子嵌套 | 确保为同级独立目录 |
| HMAC 密钥错误 / 权限不符 | 密钥缺失、非 32 字节或权限不是 `0400` | 检查 `ls -l ~/.ao/secrets/recall_request_hmac.bin`，执行 `chmod 0400` |
| 查询真实快照报 Python / `duckdb` 错误 | `AO_DUCKDB_PYTHON` 未安装 `duckdb` | 检查 `<AO_DUCKDB_PYTHON> -c "import duckdb"` 并安装依赖 |
| `127.0.0.1:18799` 打不开或 HTML 报告提示未配置目录 | 服务未启动或缺少 `AO_RECALL_DELIVERY_DIR` | 运行 `pnpm headless:service restart` 或 `install-launchd` 后跑 `check --json` |
| 升级代码后工具数还是旧版或回复风格未变 | Skill 未同步或 WorkBuddy 仍跑旧 MCP 进程 | 跑 `pnpm headless:sync-skill` 与 `pnpm headless:doctor`；按提示在 WorkBuddy 重载两项 MCP |
| 跨机非交互 SSH 提示 `node`/`pnpm` command not found | 远端 `~/.zshenv` 未注入运行时路径 | 在远端 `~/.zshenv` 追加 `export PATH="$HOME/.local/node/bin:$HOME/.local/bin:$PATH"` |

---

## 附录：环境变量与常用运维命令速查表

### 环境变量

| 环境变量名 | 所属服务 | 必填性 | 说明 |
|---|---|---|---|
| `DDA_CONTRACT_PATH` | `ao-upstream-readonly` & `ao-runtime`（须一致） | 路线 A 留空；路线 B 必填 | DDA 只读契约 JSON 文件绝对路径（仓外） |
| `DKA_ROOT` | `ao-upstream-readonly` & `ao-runtime`（须一致） | 路线 A 留空；路线 B 必填 | DKA 领域知识仓库根目录绝对路径（仓外） |
| `DOA_ROOT` | 上游 & 运行态 MCP（两者一致） | 路线 A 留空；路线 B 必填 | DOA 领域本体仓库根目录绝对路径；开启 L1–L4 运行时 SHACL 自动校验 |
| `AO_RECALL_QUALIFICATION_PATH` | 上游 & 运行态 MCP（两者一致） | 仅 002 隔离候选验证必填 | DOA 资格附件 `recall-002-readonly.json` 绝对路径（仓外，固定摘要校验，不随发布包传播） |
| `AO_G03_HANDOVER_ROOT` | 上游 & 运行态 MCP（两者一致） | 仅 002 隔离候选验证必填 | DAPM 本机交接根绝对路径，仅用于校验资格附件引用的证据文件摘要 |
| `AO_RECALL_SNAPSHOTS_DIR` | 上游 & 运行态 MCP（两者一致） | 路线 A 留空；路线 B 必填 | 只读 Parquet 快照根目录（仓外） |
| `AO_DUCKDB_PYTHON` | 上游 & 运行态 MCP（两者一致） | 路线 B 必填 | 已安装 `duckdb` 的 Python 3 解释器绝对路径 |
| `AO_RUNTIME_DB_PATH` | `ao-runtime` & 终审页 | **必填（且须一致）** | AO 运行态 SQLite 库绝对路径（仓外） |
| `AO_RECALL_DECISION_BASE_URL` | `ao-runtime` | **必填** | 本机终审与报告服务基址，仅允许 `http://127.0.0.1[:port]` |
| `AO_RECALL_DECISION_PORT` | 终审页 | 可选 | 终审页监听端口，默认 `18799` |
| `AO_RECALL_TICKET_TTL_SECONDS` | 终审页 | 可选 | 一次性终审票据有效期（秒），默认 `1800` |
| `AO_RECALL_EXPORT_DIR` | `ao-runtime` | **必填** | 签名导出请求目录（仓外，与交付目录物理隔离） |
| `AO_RECALL_DELIVERY_DIR` | `ao-runtime` & 终审页 | **必填（报告预览必填）** | 聚合交付与离线 HTML 经营报告目录（仓外，与导出目录物理隔离） |
| `AO_RECALL_HMAC_KEY_PATH` | `ao-runtime` | **必填** | 32 字节、权限 `0400` 的 HMAC 请求签名密钥绝对路径 |

### 常用一键运维命令（方向 C）

| 命令 | 作用 |
|---|---|
| `pnpm headless:service install-launchd --json` | 安装 macOS `launchd` 托管并验证 `/health` 与 `/reports/` |
| `pnpm headless:service check --json` | 检查 `127.0.0.1:18799` 服务与 HTML 报告预览就绪度 |
| `pnpm headless:service restart` / `stop` / `status` | 重启 / 停止 / 查看本机终审与报告服务 |
| `pnpm headless:sync-skill` | 幂等同步 `skills/ao-member-recall/SKILL.md` 到 `~/.workbuddy/skills/` |
| `pnpm headless:doctor --json` | 5 项只读体检（Skill、构建、配置隔离、MCP 握手/进程、终审服务） |
| `pnpm headless:verify-fleet --with-real-check` | 一键三端只读验机（SHA、`dirty=0`、凭据、远端 doctor 与边界/DuckDB/`DOA_ROOT`） |
