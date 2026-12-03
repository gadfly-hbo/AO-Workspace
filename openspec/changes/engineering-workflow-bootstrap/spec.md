# spec · engineering-workflow-bootstrap（追溯补录）

版本 v0.1（追溯） · 原交付：2026-12-03 00:28（commit `bce2fff`） · 补录：2026-12-03，PM Agent

## 补录依据

- 2026-12-03 09:47，用户原话：「给 bce2fff（规范首次建立）补 openspec 记录，让新规矩从第一批交付自洽」。
- 原交付时的用户授权来自 Qoder 在 pm-qoder-collaboration 复核反馈中的转述：「你先补一套」「直接提交」「推送」。该授权未经本对话直接核验，**按转述来源如实标注**，不记为直接证据。
- 本目录为**追溯归档**：记录当时实际交付与验证事实，不追认独立复核或工程完成结论，不改写历史。

## 当时目标

建立仓库级开发流程规范，替代此前仅靠全局约定约束的做法：`AGENTS.md` 作仓库入口，`docs/engineering-workflow.md` 作开发流程唯一详细来源，`openspec/README.md` 约定变更记录写法，`.gitignore` 忽略 `.local/`（规范指定的证据与复核隔离目录）。

## 当时范围

- `AGENTS.md`（新增，55 行）：当前范围与进度、四点产品原则、四条硬约束、变更记录落位、交付纪律与子代理路由
- `docs/engineering-workflow.md`（新增，358 行）：12 章开发流程规范
- `openspec/README.md`（新增，63 行）：`openspec/changes/<change-id>/` 的 spec／result 写法与建目录判据
- `.gitignore`（+2 行）：忽略 `.local/`

不含实现、数据导入或 CI 变更；不触碰 `data/`。

## 当时验收（追溯）

1. 三份文档与 `.gitignore` 修改合入 `main` 并推送远端
2. 规范内容按仓库事实写死：两个只读核验脚本为结构回归锚点；复核隔离副本不复制 `data/`；阶段门禁对齐建设方案 §11
3. 无真实业务数据入库
