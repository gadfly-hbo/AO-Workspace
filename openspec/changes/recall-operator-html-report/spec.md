# OpenSpec: 老客召回运营白话化输出与自包含 HTML 经营报告（Issue #57）

- **Issue**: `#57` (`feat/issue-57-operator-plain-html-report`)
- **状态**: `已确认冻结（用户 2026-12-18 确认「确认」，Q1–Q3 按推荐拍板）`
- **基线依据**: [工程规范 §5.2–§5.3](../../docs/engineering-workflow.md)、[Headless 模块开发手册](../../docs/headless-module-playbook.md)
- **数据边界**: 全文与原型仅使用合成示范数据（如 `华东示范城市`、`SHOP-SYN-01`、`SHOP-SYN-02`、`SNAP-SYN-RECALL-2026-11`），零真实业务人数、零真实门店编码、零 PII。

---

## 1. 目标范围

### A. 对话主屏 100% 运营白话化（`skills/ao-member-recall/SKILL.md`）
1. **三段式固定表达顺序**（运营视角优先）：
   - ① **一句话结论与行动建议**（先讲业务结论、重点门店与下一步可执行动作）；
   - ② **运营白话关键数字与清单**（使用门店运营语言，去除裸英文键名）；
   - ③ **HTML 经营报告链接与下一步提示**（提供可直接点击/打开的报告入口，以及清晰的交互选择）。
2. **中英文术语白话映射表**（禁止在运营主屏裸露英文协议键名）：
   - `pure_new` → 首次消费新客
   - `pre_start_history` → 历史回流老客（或“过往曾消费过的老客”）
   - `B0` / `B1` / `B2` / `B3` / `B4` → 近 3 个月活跃 / 4–6 个月轻度流失预警 / 7–12 个月浅沉睡 / 13–24 个月深沉睡 / 2 年以上超长沉默
   - `holdout_ratio` → 对比观察组比例（默认留出 20% 仅作效果对比，不触达）
   - `treatment` / `control` → 计划触达名单 / 对比观察组
   - `decision_grade` + `statistically_significant === true` → 样本充足且效果明确（可作为扩大投放依据）
   - `decision_grade` + `statistically_significant === false` → 样本充足但差异尚不明显（不建议扩大投入）
   - `exploratory` / `insufficient_sample` / `empty_arm` → 样本偏少，仅供观察参考
   - `manual_review_required` / 地域未匹配风险 → 温和说明“另有部分门店暂未关联到省市标签，如手上有明确门店清单可直接发我核对”
3. **溯源退居二线**：默认不在对话主屏堆砌 `ao_recall_*` 工具名、`standard_geo`、`doa_shacl_validated`、`PublicPayloadNoPII`、`run_id`、`gate_token`、`summary_digest`、`pending_review_count`、`data_readiness` 等工程字段；所有溯源指纹统一沉淀至 HTML 报告底部默认折叠的 `<details>` 技术溯源区。仅当用户明确询问技术审计细节时，再在对话中展开说明。

### B. 确定性自包含 HTML 经营报告（`@ao/mcp` + `@ao/cli`）
1. **新增只读诊断报告工具 `ao_recall_diagnosis_report`**（`packages/ao-mcp`，`ao-cli` 同步 `ao recall report` 保持 1:1 旗标契约等价）：
   - **防幻觉只传查询参数**：仅接收 `snapshot_id`、`stat_month`、`store_codes` 及可选 `start_mode`/`start_month`/`rolling_months`/`scope_label`/`unmatched_geo_store_count`（绝不允许大模型手动传入聚合人数或自定义数字）；
   - 工具内部确定性聚合 L1 来源结构 + L2 沉睡存量与临界流失预警 + 异常观察概览，执行 DOA SHACL 门禁与 I7 零 PII 扫描后，生成 `<report_id>-diagnosis-report.html` 写入仓库外隔离目录 `AO_RECALL_DELIVERY_DIR`，并返回白话摘要、`report_html_path` 与预览 `report_url`。
2. **扩展交付包导出器 `exportRecallDeliveryPack`**（`packages/ao-mcp/src/runtime/recall-delivery.ts`）：
   - L3 批次导出同步生成 `<batch_id>-report.html`；
   - L4 次月复盘（含 `action="run"` 与 `action="get"` + `include_delivery_pack=true`）同步生成 `<batch_id>-review-report.html`（对缺省新字段的历史锁定 JSON 保持 `'—'` 安全降级兼容）；
   - 返回体补充 `report_html_path`、`report_html_sha256` 与可选 `report_url`。
3. **统一视觉与安全规范**（`docs/engineering-workflow.md §5.2`）：
   - 纯单文件自包含 HTML（内联 CSS + 内联 SVG 占比条/对比柱图，零外部 CDN/字体/脚本请求、零渐变/投影/循环动画/装饰 emoji、4 种字号 `12/14/16/18px` + 3 种字重 `400/500/700`、三视口零横向溢出）；
   - 底部统一附 `<details class="tech-details">` 技术溯源与口径声明（默认折叠）。

### C. 复用本机 `127.0.0.1:18799` 只读 HTML 报告预览路由（`packages/ao-recall-decision`）
- 新增 `GET /reports/:filename` 只读路由（绑定 `127.0.0.1`，读取环境变量 `AO_RECALL_DELIVERY_DIR` 目录下的 `.html` 报告文件）：
  - 文件名严格白名单校验 `^[A-Za-z0-9._-]+\.html$`；
  - `safeRealpath` 校验文件必须严格位于已解析 `AO_RECALL_DELIVERY_DIR` 目录内且拒绝符号链接越界；
  - 发送前复跑 `assertDecisionOutputSafe` 零 PII / 零 `member_key` 校验；
  - 设置只读零脚本 CSP：`default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; script-src 'none'; frame-ancestors 'none'`，彻底阻断任何脚本执行与外联请求。

### D. 方法论与文档反哺
- 同步更新 `docs/headless-module-playbook.md`（清单 B/D 增加运营白话化与克制 UI HTML 报告检查）与 `.agents/skills/ao-headless-module-dev/SKILL.md`（Stage 5/6）。

---

## 2. 待用户与原型一并拍板的开放问题

1. **Q1（报告排版与白话结构）**：[交互原型](../../docs/demo/ao-member-recall-report-demo.html) 展示的「一句话结论与建议 → 白话关键指标 + 内联 SVG 图表 → 明细表格 → 默认折叠 `<details>` 技术溯源区」结构及白话用词是否符合预期？
2. **Q2（工具边界与本机预览入口）**：是否同意通过只读 MCP 工具 `ao_recall_diagnosis_report`（仅传查询参数，防止模型写报告传错数）生成 L1+L2 HTML 报告，并复用 `127.0.0.1:18799/reports/<filename>` 提供右侧浏览器一键打开预览？
3. **Q3（对话主屏溯源默认折叠）**：是否同意默认不在 WorkBuddy 对话主屏输出 `run_id`、`summary_digest`、`doa_shacl_validated` 等工程字段，统一收入 HTML 报告底部的折叠区（仅在用户明确追问技术留痕时展开）？

---

## 3. TDD 与门禁验收计划（确认后开工）

1. **前端/报告原型克制 UI 门禁**：Playwright 三视口（`1440×900`、`845×900`、`390×844`）无横向溢出、零外部请求、`<details>` 默认折叠且可展开、按钮文案 `<= 6` 字。
2. **`@ao/mcp` 与 `@ao/cli` 契约与生成测试**：`ao_recall_diagnosis_report` 防伪造入参校验、L1+L2 / L3 / L4 三类 HTML 报告零外部资源与 I7 PII 阻断、legacy 锁定复盘 `'—'` 兼容、CLI `ao recall report` 1:1 等价。
3. **`@ao/recall-decision` `/reports/:filename` 安全单测**：合法报告 200 返回与零脚本 CSP、路径穿越 `..`/非法后缀/非 `.html` 拒绝（400/404）、含 PII 文件拦截阻断。
4. **全仓回归与 MacBook WorkBuddy 真实对话回放（RP-01～RP-06）**。
