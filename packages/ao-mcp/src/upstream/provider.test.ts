import { describe, expect, it } from 'vitest';
import { UPSTREAM_READONLY_METHODS } from './provider.js';
import type {
  AudiencePortraitOutput,
  AudiencePortraitQuery,
  BenefitVocabOutput,
  BenefitVocabQuery,
  ChannelFabeOrderOutput,
  ChannelFabeOrderQuery,
  DdaContractSummary,
  DdaListAssetsOutput,
  ListAssetsQuery,
  ProductFabeAndOpsOutput,
  ProductFabeQuery,
  ShaclValidationOutput,
  ShaclValidationQuery,
  StoreStockOutput,
  StoreStockQuery,
  UpstreamReadonlyProvider,
} from './provider.js';

const WRITE_LIKE_METHOD = /(write|mutat|insert|delete|drop|alter|truncate|upsert|replace|patch|put)/i;

const EMPTY_CONTRACT: DdaContractSummary = Object.freeze({
  contract_id: 'domain-data-contract',
  version: '1.0.1',
  read_only: true as const,
  assets: Object.freeze([]),
  incremental_gaps: Object.freeze([]),
  non_public_tables: Object.freeze([]),
});

/** 一个纯只读实现：若能编译通过，即证明接口没有强制任何写能力。 */
const FAKE_PROVIDER: UpstreamReadonlyProvider = {
  contract: EMPTY_CONTRACT,
  listAssets: (_query: ListAssetsQuery): DdaListAssetsOutput =>
    Object.freeze({
      contract_id: EMPTY_CONTRACT.contract_id,
      version: EMPTY_CONTRACT.version,
      read_only: true,
      assets: Object.freeze([]),
      incremental_gaps: Object.freeze([]),
    }),
  getAudiencePortrait: (query: AudiencePortraitQuery): AudiencePortraitOutput =>
    Object.freeze({
      entity_type: query.entity_type,
      entity_id: query.entity_id,
      entity_name: 'synthetic',
      platforms_available: Object.freeze([]),
      portraits_by_platform: Object.freeze({}),
    }),
  getProductFabeAndOps: (query: ProductFabeQuery): ProductFabeAndOpsOutput =>
    Object.freeze({
      product_id: query.product_id,
      lifecycle_stage: 'pre_launch',
      tag_price: 0,
      objective_attrs: Object.freeze({}),
      ops_snapshot: Object.freeze({}),
      source_gaps: Object.freeze([]),
    }),
  getStoreStockSnapshot: (query: StoreStockQuery): StoreStockOutput =>
    Object.freeze({
      product_id: query.product_id,
      snapshot_date: '2026-12-07',
      store_stocks: Object.freeze([]),
    }),
  lookupBenefitVocab: (query: BenefitVocabQuery): BenefitVocabOutput =>
    Object.freeze({
      dka_version: `dka-${query.pls_p2_role}`,
      entries: Object.freeze([]),
    }),
  getChannelFabeOrder: (query: ChannelFabeOrderQuery): ChannelFabeOrderOutput =>
    Object.freeze({
      contract_id: 'doa-channel-fabe-assembly-sequence',
      schema_version: '1.0.0',
      channel_code: query.channel_code,
      slot_order: Object.freeze([]),
      evidence_priority: Object.freeze([]),
    }),
  validateShacl: (_query: ShaclValidationQuery): ShaclValidationOutput =>
    Object.freeze({
      conforms: true,
      doa_contract_version: '1.0.0',
      violations: Object.freeze([]),
    }),
};

describe('UpstreamReadonlyProvider 只读接口（spec §5.2 / §5.4）', () => {
  it('只暴露 7 个只读查询方法，且无写语义方法名', () => {
    expect(UPSTREAM_READONLY_METHODS).toEqual([
      'listAssets',
      'getAudiencePortrait',
      'getProductFabeAndOps',
      'getStoreStockSnapshot',
      'lookupBenefitVocab',
      'getChannelFabeOrder',
      'validateShacl',
    ]);
    for (const method of UPSTREAM_READONLY_METHODS) {
      expect(WRITE_LIKE_METHOD.test(method), `方法名含写语义：${method}`).toBe(false);
    }
  });

  it('接口可由纯只读实现满足，契约摘要随 Provider 暴露', () => {
    const providerMethods = Object.keys(FAKE_PROVIDER).filter((key) => key !== 'contract');
    expect([...providerMethods].sort()).toEqual([...UPSTREAM_READONLY_METHODS].sort());
    expect(FAKE_PROVIDER.contract).toBe(EMPTY_CONTRACT);
    expect(FAKE_PROVIDER.contract.read_only).toBe(true);
    expect(FAKE_PROVIDER.getStoreStockSnapshot({ product_id: 'SYN-P-001' })).toMatchObject({
      product_id: 'SYN-P-001',
      snapshot_date: '2026-12-07',
      store_stocks: [],
    });
  });
});