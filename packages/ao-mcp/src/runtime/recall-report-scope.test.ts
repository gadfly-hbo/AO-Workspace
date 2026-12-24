import { describe, expect, it, vi } from 'vitest';
import { ACCEPTANCE_TOOLS } from '@ao/core';
import type { MonthlyProfile } from '../upstream/recall-monthly.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';
import { createRecallRuntimeTools, createReportAggregateCache } from './recall-tools.js';

const mocks = vi.hoisted(() => ({
  manifests: [] as Record<string, unknown>[],
}));

const receipt = (source: string) => ({
  doa_shacl_validated: true,
  doa_shacl_source: 'synthetic',
  doa_contract_version: '0.3.0-draft',
  dda_contract_version: '1.3.1',
  doa_shapes_checked: [source],
});

vi.mock('./recall-doa-gate.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./recall-doa-gate.js')>();
  return {
    ...actual,
    validateOriginMatrixWithDoa: vi.fn(() => receipt('origin')),
    validateDormantPoolWithDoa: vi.fn(() => receipt('dormant')),
    validateDeliveryManifestWithDoa: vi.fn((manifest: Record<string, unknown>) => {
      mocks.manifests.push(manifest);
      return receipt('manifest');
    }),
  };
});

vi.mock('./recall-delivery.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./recall-delivery.js')>();
  return {
    ...actual,
    prepareRecallDiagnosisHtmlReport: vi.fn((input: { report_id: string }) => ({
      result: {
        report_id: input.report_id,
        delivery_dir: '/tmp/ao-report-scope-test',
        report_html_path: `/tmp/ao-report-scope-test/${input.report_id}.html`,
        report_html_sha256: 'a'.repeat(64),
        report_url: `http://127.0.0.1:18911/reports/${input.report_id}.html`,
      },
      save: () => undefined,
    })),
  };
});

const SNAPSHOT_ID = 'SNAP-202611-002';
const GAPS = ['coupon_redemption', 'inventory_availability'] as const;

function profile(): MonthlyProfile {
  return {
    receipt: {
      status: 'temporary_acceptance_only', daily_use: false, business_writes: false,
      qualification_version: 'acceptance-temporary-v1', qualification_sha256: 'a'.repeat(64),
      package_id: SNAPSHOT_ID, snapshot_contract_version: '1.2.2', snapshot_contract_sha256: 'b'.repeat(64),
      processing_version: 'member-monthly-snapshot-v2', manifest_sha256: 'c'.repeat(64),
      dda_contract_version: '1.3.1', schema_migration: '011', contract_sha256: 'd'.repeat(64),
      declared_gaps: [...GAPS], monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
      doa_contract_version: '0.3.0-draft', base_contract_version: '0.2.0-draft',
      extension_sha256: 'e'.repeat(64), shape_sha256: 'f'.repeat(64),
      dka_tag: 'member-recall-2026.12.14', dka_commit: 'test',
      candidate_use: 'temporary_acceptance_only', effective_tools: [...ACCEPTANCE_TOOLS],
      proposed_read_only: [...ACCEPTANCE_TOOLS], activated: false, real_data_access: false,
      valid_from: '2026-12-21T00:00:00Z', expires_exclusive: '2027-12-14',
    },
    acceptance: {
      permit_sha256: 'a'.repeat(64), window_id: 'WIN-SCOPE-TEST', run_id: 'RUN-SCOPE-TEST',
      purpose: 'G03-WB-01-002-read-only-differential-acceptance', authority_id: 'DAPM',
      evidence_root: '/tmp/ao-report-scope-evidence', valid_from: '2026-12-21T00:00:00Z', valid_to: '2026-12-21T02:00:00Z',
    },
    snapshot: {
      snapshot_id: SNAPSHOT_ID, contract_version: '1.2.2', processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01', coverage_max_month: '2026-11', manifest_sha256: 'c'.repeat(64),
    },
    metricIds: ['member_count'],
    identityGap: { id: 'test', sha256: 'test', triples: [] },
    allowedTools: [...ACCEPTANCE_TOOLS],
    proposedTools: [...ACCEPTANCE_TOOLS],
    analysisBasis: {
      scope: 'test', disclosure: '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。',
      inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false, existing_global_exclusions_remain_effective: true, allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 10 },
  } as unknown as MonthlyProfile;
}

function adapter(monthly: MonthlyProfile): RecallParquetAdapter {
  const snapshot = {
    snapshot_id: SNAPSHOT_ID, dda_contract_version: '1.3.1', declared_gaps: [...GAPS],
    coverage_min_month: '2024-01', coverage_max_month: '2026-11', published: true, quality_passed: true,
  };
  const originRow = {
    analysis_month: '2026-10', start_month: '2026-10', matrix_status: 'ok', total_members: 1,
    identity_check: 'ok', sources: [{ category: 'pure_new', count: 1, share: 1 }],
    assignments: [], pending_count: 0, reserved_month_cells: {},
  };
  const dormant = {
    dda_contract_version: '1.3.1', declared_gaps: [...GAPS], stat_month: '2026-10', data_readiness: 'full',
    total_members: 1, pending_review_count: 0, tier_counts: { high_freq_active: 0, other_member: 1 },
    pools: [{ bucket: 'B1', pool_status: 'active', current_pool_count: 1, prior_pool_count: 1, returned_count: 0, recall_rate: null }],
    critical_warning_summary: [],
  };
  const unused = () => { throw new Error('unused adapter method'); };
  return {
    snapshotsDir: '/tmp/ao-report-scope-test', hasSnapshot: () => true, resolveLatestSnapshotId: () => SNAPSHOT_ID,
    readManifest: () => ({ snapshot, monthly, unmatchedGeoStoreCount: 0 }),
    queryOriginMatrix: () => ({ rows: [originRow] }),
    queryDormantPool: () => dormant,
    queryAnomalyCandidates: unused, queryAnomalyCandidatesVerificationOnly: unused,
    fetchSegmentMembers: unused, queryReviewStrataOutcomes: unused,
  } as unknown as RecallParquetAdapter;
}

async function runReport(withCache: boolean): Promise<Record<string, unknown>> {
  mocks.manifests.length = 0;
  const monthly = profile();
  const store = {
    getExcludedMemberKeys: () => [],
    getEffectiveAnomalyStatusMap: () => new Map<string, string>(),
    getAnomalyThreshold: () => 0.1,
  };
  const tools = createRecallRuntimeTools({
    runtimeContext: { now: () => new Date('2026-12-22T00:00:00.000Z') } as never,
    getRecallStore: () => store as never,
    recallAdapter: adapter(monthly),
    profileLoader: () => monthly,
    env: {},
    ...(withCache ? { reportAggregateCache: createReportAggregateCache() } : {}),
  });
  const report = tools.find((tool) => tool.name === 'ao_recall_diagnosis_report')!;
  const result = await report.handler({ snapshot_id: SNAPSHOT_ID, stat_month: '2026-10' });
  expect(result.ok, JSON.stringify(result.output)).toBe(true);
  expect(mocks.manifests).toHaveLength(1);
  return mocks.manifests[0]!;
}

describe('报告 DOA 随机字段排除的验收作用域接线', () => {
  it('验收缓存作用域只排除随机报告字段，业务字段仍进入 DOA 扫描', async () => {
    const payload = await runReport(true);
    expect(payload).not.toHaveProperty('report_id');
    expect(payload).not.toHaveProperty('report_html_path');
    expect(payload).not.toHaveProperty('report_html_sha256');
    expect(payload).not.toHaveProperty('report_url');
    expect(payload).toMatchObject({
      active_total_members: 1,
      pool_total_members: 1,
      headline_summary: expect.any(String),
      action_suggestions: expect.any(Array),
    });
  });

  it('未注入验收缓存时保持原行为：随机报告字段仍进入 DOA 扫描', async () => {
    const payload = await runReport(false);
    expect(payload).toHaveProperty('report_id');
    expect(payload).toHaveProperty('report_html_path');
    expect(payload).toHaveProperty('report_html_sha256');
    expect(payload).toHaveProperty('report_url');
    expect(payload).toMatchObject({ active_total_members: 1, pool_total_members: 1 });
  });
});
