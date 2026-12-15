import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOA_RECALL_CONTRACT_VERSION,
  extractShaclViolationCode,
  parseDoaRecallShapesDocument,
  validateRecallShacl,
} from './doa-recall-shacl.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';

const VALID_ORIGIN_PAYLOAD = {
  doa_contract_version: DOA_RECALL_CONTRACT_VERSION,
  analysis_month: '2026-11',
  start_month: '2026-08',
  matrix_status: 'verified',
  total_members: 2,
  assignments: [
    {
      member_key: 'SYN-M-001',
      origin_type: 'recent_history_month',
      origin_month: '2026-10',
      first_order_date: '2025-05-01',
      data_status: 'ok',
    },
    {
      member_key: 'SYN-M-002',
      origin_type: 'pure_new',
      first_order_date: '2026-09-10',
      data_status: 'ok',
    },
  ],
  sources: [
    { category: '2026-10', count: 1, share: 0.5 },
    { category: 'pure_new', count: 1, share: 0.5 },
  ],
  reserved_month_cells: {
    '2026-11': null,
    '2026-12': null,
  },
};

const VALID_DORMANT_PAYLOAD = {
  doa_contract_version: DOA_RECALL_CONTRACT_VERSION,
  stat_month: '2026-11',
  assignments: [
    { member_key: 'SYN-M-001', r_months: 24, bucket: 'B3', coverage_status: 'sufficient' },
    { member_key: 'SYN-M-002', r_months: 25, bucket: 'B4', coverage_status: 'sufficient' },
  ],
  pools: [
    { bucket: 'B3', pool_status: 'available', prior_pool_count: 4, returned_count: 1, recall_rate: 0.25 },
    { bucket: 'B4', pool_status: 'no_stock', prior_pool_count: 0, returned_count: 0 },
    { bucket: 'B2', pool_status: 'pending_review' },
  ],
};

const VALID_AMOUNT_PAYLOAD = {
  doa_contract_version: DOA_RECALL_CONTRACT_VERSION,
  dda_contract_version: '1.1.0',
  declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
  metrics: [
    { metric_id: 'member_count', value: 120 },
    { metric_id: 'recall_rate', value: 0.15 },
    { metric_id: 'incremental_recall_rate', value: 0.04 },
  ],
};

describe('DOA 4 新 Shape 本地 SHACL JSON-LD / SPARQL 校验', () => {
  it('能解析 SHACL JSON-LD 的 sh:in @list 与 sh:sparql 节点约束', () => {
    const parsed = parseDoaRecallShapesDocument();
    expect(Object.keys(parsed.shapes).sort()).toEqual([
      'AmountMetricBlocked',
      'DormantRecallPool',
      'MemberOriginMatrix',
      'PublicPayloadNoPII',
    ]);
    expect(parsed.shapes['MemberOriginMatrix']?.enumLists['matrix_status']).toEqual([
      'verified',
      'limited',
    ]);
    expect(parsed.shapes['DormantRecallPool']?.enumLists['bucket']).toEqual([
      'B0',
      'B1',
      'B2',
      'B3',
      'B4',
    ]);
    expect(parsed.shapes['AmountMetricBlocked']?.enumLists['metric_id']).toEqual([
      'member_count',
      'recall_rate',
      'incremental_recall_rate',
      'returned_member_count',
      'prior_pool_count',
    ]);
    expect(parsed.shapes['MemberOriginMatrix']?.sparqlCount).toBeGreaterThanOrEqual(20);
  });

  it('MemberOriginMatrix：合法通过；count=0 来源列 / 预留未来月非 null / 起止月倒置全部拦截', () => {
    expect(validateRecallShacl('MemberOriginMatrix', VALID_ORIGIN_PAYLOAD).conforms).toBe(true);

    const zeroColumn = {
      ...VALID_ORIGIN_PAYLOAD,
      sources: [
        ...VALID_ORIGIN_PAYLOAD.sources,
        { category: 'pre_start_history', count: 0, share: 0 },
      ],
    };
    const zeroResult = validateRecallShacl('MemberOriginMatrix', zeroColumn);
    expect(zeroResult.conforms).toBe(false);
    expect(zeroResult.doa_contract_version).toBe('0.2.0-draft');

    const reservedFilled = {
      ...VALID_ORIGIN_PAYLOAD,
      reserved_month_cells: { '2026-11': 0 },
    };
    expect(validateRecallShacl('MemberOriginMatrix', reservedFilled).conforms).toBe(false);

    const badOrder = {
      ...VALID_ORIGIN_PAYLOAD,
      start_month: '2026-12',
    };
    expect(validateRecallShacl('MemberOriginMatrix', badOrder).conforms).toBe(false);
  });

  it('DormantRecallPool：R=24->B3 / R=25->B4 通过；R=24 误入 B4 / 零存量带 recall_rate 拦截', () => {
    expect(validateRecallShacl('DormantRecallPool', VALID_DORMANT_PAYLOAD).conforms).toBe(true);

    const r24AsB4 = {
      ...VALID_DORMANT_PAYLOAD,
      assignments: [{ member_key: 'SYN-M-001', r_months: 24, bucket: 'B4', coverage_status: 'sufficient' }],
    };
    expect(validateRecallShacl('DormantRecallPool', r24AsB4).conforms).toBe(false);

    const zeroStockRate = {
      ...VALID_DORMANT_PAYLOAD,
      pools: [{ bucket: 'B4', pool_status: 'no_stock', prior_pool_count: 0, returned_count: 0, recall_rate: 0 }],
    };
    expect(validateRecallShacl('DormantRecallPool', zeroStockRate).conforms).toBe(false);
  });

  it('AmountMetricBlocked：5 指标 + gaps 完整通过；金额/AOV/全角旁路/label 旁路/缺 dda_contract_version 拦截', () => {
    expect(validateRecallShacl('AmountMetricBlocked', VALID_AMOUNT_PAYLOAD).conforms).toBe(true);

    const fullwidthAov = {
      ...VALID_AMOUNT_PAYLOAD,
      summary: { note: 'ＡＯＶ 199' },
    };
    expect(validateRecallShacl('AmountMetricBlocked', fullwidthAov).conforms).toBe(false);

    const labelBypass = {
      ...VALID_AMOUNT_PAYLOAD,
      metrics: [{ metric_id: 'member_count', value: 10, label: '客单价' }],
    };
    expect(validateRecallShacl('AmountMetricBlocked', labelBypass).conforms).toBe(false);

    const missingDda = {
      ...VALID_AMOUNT_PAYLOAD,
      dda_contract_version: '1.0.1',
    };
    expect(validateRecallShacl('AmountMetricBlocked', missingDda).conforms).toBe(false);
  });

  it('PublicPayloadNoPII：小数比例豁免；11 位手机/小数带手机/mk_<64hex>/salt 字段/telCamel 全部拦截', () => {
    const clean = {
      doa_contract_version: '0.2.0-draft',
      share: 0.12345678901,
      member_key: 'SYN-M-001',
    };
    expect(validateRecallShacl('PublicPayloadNoPII', clean).conforms).toBe(true);

    const phoneDecimal = { doa_contract_version: '0.2.0-draft', score: '13800138000.12' };
    expect(validateRecallShacl('PublicPayloadNoPII', phoneDecimal).conforms).toBe(false);

    const realMk = {
      doa_contract_version: '0.2.0-draft',
      member_key: `mk_${'a'.repeat(64)}`,
    };
    expect(validateRecallShacl('PublicPayloadNoPII', realMk).conforms).toBe(false);

    const telCamel = { doa_contract_version: '0.2.0-draft', memberTel: '123' };
    expect(validateRecallShacl('PublicPayloadNoPII', telCamel).conforms).toBe(false);

    const saltKey = { doa_contract_version: '0.2.0-draft', hash_salt: 'abc' };
    expect(validateRecallShacl('PublicPayloadNoPII', saltKey).conforms).toBe(false);
  });

  it('SyntheticUpstreamProvider.validateShacl 直接支持 4 新 Shape 且旧 3 Shape 不受影响', () => {
    const provider = createSyntheticUpstreamProvider();
    const res = provider.validateShacl({ shape_id: 'DormantRecallPool', payload: VALID_DORMANT_PAYLOAD });
    expect(res.conforms).toBe(true);
    expect(res.doa_contract_version).toBe('0.2.0-draft');

    const legacy = provider.validateShacl({
      shape_id: 'AudiencePLS',
      payload: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        pls_code: 'PLS-01',
        platforms_available: ['tmall'],
      },
    });
    expect(legacy.conforms).toBe(true);
    expect(legacy.doa_contract_version).toBe('1.0.0');
  });

  const doaRoot = process.env['DOA_ROOT'];
  const expectationsPath =
    doaRoot !== undefined
      ? join(doaRoot, 'contracts/examples/member-recall/expectations.json')
      : '';
  const hasRealDoa = doaRoot !== undefined && existsSync(expectationsPath);

  it.skipIf(!hasRealDoa)(
    'DOA_ROOT 真实回归：96 个合成正反例（expectations.json）全量 100% 匹配',
    () => {
      interface ExpectCase {
        readonly shape: 'MemberOriginMatrix' | 'DormantRecallPool' | 'AmountMetricBlocked' | 'PublicPayloadNoPII';
        readonly file: string;
        readonly expected: 'valid' | 'invalid';
        readonly error_code?: string;
        readonly error_codes?: readonly string[];
      }
      const cases = JSON.parse(readFileSync(expectationsPath, 'utf8')) as readonly ExpectCase[];
      expect(cases).toHaveLength(96);

      for (const item of cases) {
        const rawText = readFileSync(join(doaRoot!, item.file), 'utf8');
        const payload = JSON.parse(rawText) as Record<string, unknown>;
        const result = validateRecallShacl(item.shape, payload, { doaRoot: doaRoot! });
        expect(result.doa_contract_version).toBe('0.2.0-draft');
        if (item.expected === 'valid') {
          expect(result.conforms, `合法样例被误拒 ${item.file}: ${JSON.stringify(result.violations)}`).toBe(
            true,
          );
        } else {
          expect(result.conforms, `非法样例漏过 ${item.file}`).toBe(false);
          const expectedCodes = new Set(
            item.error_codes ?? (item.error_code ? [item.error_code] : []),
          );
          const actualCodes = new Set(
            result.violations
              .map((v) => extractShaclViolationCode(v.message))
              .filter((code): code is string => code !== null),
          );
          expect(
            [...actualCodes].sort(),
            `错码集合不匹配 ${item.file}`,
          ).toEqual([...expectedCodes].sort());
        }
      }
    },
  );
});
