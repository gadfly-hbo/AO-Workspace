# G03-WB-01/002 纯合成测试夹具

本目录仅包含合成测试数据（虚构门店/会员、合成快照 parquet 的 base64 副本、最小合成三仓契约与合成 DKA/DOA 文档），不含真实业务数据、上游原件或本机私有路径。

- `snapshots/SNAP-202611-002/*.parquet.b64` 在测试 `beforeAll` 由对应测试的 `materializeFixture()` 解码到临时目录后使用（仓库边界检查禁止入库 `.parquet` 二进制）。
- `sources/doa/ontology/validation/member-recall-shapes.json` 为 AO 内置合成 DOA SHACL 冻结文档（与 `packages/ao-mcp/src/upstream/doa-recall-shacl.ts` 默认文档一致），不是上游原件复制。
- `sources/dka` 卡片正文来自 AO 内置合成卡片语料，带测试夹具 frontmatter 供 DKA 加载器真实路径测试。
