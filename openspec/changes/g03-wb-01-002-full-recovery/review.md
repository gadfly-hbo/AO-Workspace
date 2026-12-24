# G03-WB-01 / 002 完整召回未激活适配独立复核记录

> 入库脱敏副本：本机绝对路径已替换为 <HOME>/<TMP> 占位符；本机原件保留于仓库外。

- 对象：`codex/g03-wb-01-002-full-recovery`（HEAD `b586dba5115e32f493850ddb070a4b6a11d8451a`）
- 最终候选：139 项，`candidate.sha256` SHA-256 `d844d10c998ec5258f35380891f93fe96cb8ff99026f7780375f29e14686a340`
- 最终未激活发布：`<HOME>/.ao/releases/g03-wb-01-002-full-recovery-v1`
  - release-manifest SHA-256 `bbc7da10c8b0c6873f8735c8138dd50208319f672b9880468bfeffd5f2a7566b`
  - RELEASE.sha256 文件摘要 `5f5db4f96adce1381807e917fd11bde60189e5f7f9baef29cce74108a002f666`（17,816 项）
  - `activation_state=inactive`、`current_symlink_created=false`、未签有效许可

## 复核轮次

| 轮次 | 结论 | 报告 | 报告 SHA-256 | 摘要 |
|---|---|---|---|---|
| 1 | FAIL | `<HOME>/.ao/g03-wb-01-002-full-recovery/review/independent-review-full-recovery-v1.md` | `8991cae93a3c8ff82427738c6db3b1a8f9172d2658f134bd1f7545ab902fc6e2` | 3 阻断：合成证据未绑定、撤回后仍批准、交付失败污染 DB；Major：RED、负例装配、动作权限变异存活 |
| 2 | FAIL | `review/independent-review-full-recovery-v2.md` | `89742f690dbcbefba9f80fc4a8d52781f57f261aaa8334cdc265f7602ca1b2b1` | 首轮五项发现全部闭环；新增阻断：公开 `exportRecallDeliveryPack` 未复核 `monthlyAllowsTool`，空工具权限写 3 文件 |
| 3 | FAIL | `review/independent-review-full-recovery-v3.md` | `cf7cf541eef91c0300cbcba684539f4e863d2245d5e450dcfc8d8955a44f42e8` | 第二轮功能阻断闭环（96/96 探针、发布链 60/60）；新增验收阻断：M9/M10 变异未被永久链捕获 |
| 4 | **PASS** | `review/independent-review-full-recovery-v4.md` | `88899e177c9af86d66696dedab62ec0291a943bd23b719ba48adbd2fa01cadba` | 阻断 0 / 应修 0 / 建议 0；M1–M11 全部可编译且被永久 65 项链捕获；候选与发布 65/65；增强探针 96/96、tool-evidence 100/100 |

## 最终复核确认

- 公开交付 API：issue 包复核 `ao_recall_issue_batch` + `batch_export`，review 包复核 `ao_recall_review_batch` + `review_delivery_pack`，并复核期限/撤回/来源证据；所有负例拒绝且零成品、零临时文件、完整 DB 行摘要不变；有效画像正向控制各写 3 文件。
- 永久回归：`tests/full-chain.mjs` 65 项包含 10 动作矩阵、九类错证据、同画像同排除依据、撤回/过期终审、导出/复盘失败回滚与重试、公开交付动作/工具错配直调负例；M9 63/65、M10 64/65 被精确捕获。
- 发布一致性：候选 139/139、发布 17,816/17,816、`verify-fingerprints.mjs`、发布内 core/mcp/decision 互操作与发布构建 65/65 均经复核。
- 边界：PASS 仅限未激活、纯合成、已授权范围；真实 B、真实数据、WorkBuddy、正式 18799、产品切换、Git 交付均 NOT_RUN。
