/**
 * A2 合成上游数据集的统一出口（synthetic：全部为虚构数据，不含任何真实业务数据）。
 *
 * 这里的模块只存放字面量数据与纯声明式形状，不含业务分支逻辑；
 * 逻辑（过滤、掩码、Fail-Closed 校验）集中在 `../synthetic.ts`，并纳入覆盖率门禁。
 */
export { SHOP_AND_ACCOUNT_PORTRAITS, PRODUCT_PORTRAITS } from './portraits.js';
export type {
  SyntheticPortraitEntity,
  SyntheticProductPortrait,
  SyntheticTaggedPortrait,
} from './portraits.js';
export { PRODUCT_FABE_CATALOG } from './products.js';
export { STORE_STOCK_SNAPSHOTS } from './store-stock.js';
export {
  DKA_BENEFIT_VOCAB_ENTRIES,
  DKA_BENEFIT_VOCAB_VERSION,
} from './benefit-vocab.js';
export type { SyntheticBenefitVocabEntry } from './benefit-vocab.js';
export { DOA_FABE_CONTRACT } from './channel-fabe.js';
export type { SyntheticChannelFabeRule } from './channel-fabe.js';
export { DOA_CONTRACT_VERSION, DOA_SHACL_SHAPES } from './shacl-shapes.js';
export type { ShaclFieldKind, ShaclFieldSpec, ShaclShapeSpec } from './shacl-shapes.js';