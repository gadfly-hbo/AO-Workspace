/**
 * R6.1（#46）：DOA SHACL 运行时自动门禁闭环 TDD 测试。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { RECALL_EXPORT_DIR_ENV, RUNTIME_DB_PATH_ENV, openRecallStore, recordHumanBatchDecision } from '@ao/core';
import { AO_RECALL_DELIVERY_DIR_ENV } from './recall-delivery.js';
import { createAoRuntimeServer } from './server.js';
import { DOA_ROOT_ENV, parseDoaRecallShapesDocument } from '../upstream/doa-recall-shacl.js';
import {
  DOA_SHACL_GATE_ERROR_CODE,
  RecallDoaGateError,
  resolveDoaShaclContext,
  validateDeliveryManifestWithDoa,
  validateDormantPoolWithDoa,
  validateOriginMatrixWithDoa,
} from './recall-doa-gate.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';

const NOW = () => new Date('2026-12-17T10:00:00.000Z');

async function connect(server: Server): Promise<Client> {
  const [cT, sT] = InMemoryTransport.createLinkedPair();
  const c = new Client({ name: 'ao-r6-1-doa-test', version: '1.0.0' }, { capabilities: {} });
  await Promise.all([server.connect(sT), c.connect(cT)]);
  return c;
}

function parseJson(res: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  const block = (res.content as { type: string; text?: string }[])[0];
  return JSON.parse(block?.text ?? '{}') as Record<string, unknown>;
}

function writeSyntheticDoaRepo(rootDir: string, contractVersion = '0.2.0-draft'): string {
  const shapesDir = join(rootDir, 'ontology', 'validation');
  mkdirSync(shapesDir, { recursive: true });
  const shaclDoc = {
    '@context': {
      sh: 'http://www.w3.org/ns/shacl#',
      doa: 'urn:doa:member-recall:',
      xsd: 'http://www.w3.org/2001/XMLSchema#',
    },
    '@graph': [
      {
        '@id': 'doa:MemberOriginMatrix',
        '@type': 'sh:NodeShape',
        'doa:shapeName': 'MemberOriginMatrix',
        'sh:property': [
          { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': contractVersion },
          { 'sh:path': 'doa:matrix_status', 'sh:in': { '@list': ['verified', 'limited'] } },
          {
            'sh:path': 'doa:origin_type',
            'sh:in': { '@list': ['recent_history_month', 'pre_start_history', 'pure_new', 'pending_review'] },
          },
          {
            'sh:path': 'doa:data_status',
            'sh:in': { '@list': ['ok', 'first_order_missing', 'first_order_conflict', 'coverage_insufficient'] },
          },
        ],
      },
      {
        '@id': 'doa:DormantRecallPool',
        '@type': 'sh:NodeShape',
        'doa:shapeName': 'DormantRecallPool',
        'sh:property': [
          { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': contractVersion },
          { 'sh:path': 'doa:bucket', 'sh:in': { '@list': ['B0', 'B1', 'B2', 'B3', 'B4'] } },
          { 'sh:path': 'doa:coverage_status', 'sh:in': { '@list': ['sufficient', 'insufficient'] } },
          { 'sh:path': 'doa:pool_status', 'sh:in': { '@list': ['available', 'no_stock', 'pending_review'] } },
        ],
      },
      {
        '@id': 'doa:AmountMetricBlocked',
        '@type': 'sh:NodeShape',
        'doa:shapeName': 'AmountMetricBlocked',
        'sh:property': [
          { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': contractVersion },
          {
            'sh:path': 'doa:metric_id',
            'sh:in': {
              '@list': [
                'member_count',
                'recall_rate',
                'incremental_recall_rate',
                'returned_member_count',
                'prior_pool_count',
              ],
            },
          },
        ],
      },
      {
        '@id': 'doa:PublicPayloadNoPII',
        '@type': 'sh:NodeShape',
        'doa:shapeName': 'PublicPayloadNoPII',
        'sh:property': [{ 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': contractVersion }],
      },
    ],
  };
  const filePath = join(shapesDir, 'member-recall-shapes.json');
  writeFileSync(filePath, JSON.stringify(shaclDoc, null, 2), 'utf8');
  return filePath;
}

describe('RecallDoaRuntimeGate（R6.1 / #46：运行时 DOA SHACL 自动门禁）', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'ao-r6-1-doa-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('未注入 DOA_ROOT 时回退内置冻结 Shape 并标注 synthetic；注入坏路径/坏 JSON 即 Fail-Closed', () => {
    const synCtx = resolveDoaShaclContext({});
    expect(synCtx.source).toBe('synthetic');
    expect(synCtx.contractVersion).toBe('0.2.0-draft');
    expect(synCtx.doaRoot).toBeUndefined();

    expect(() => resolveDoaShaclContext({ [DOA_ROOT_ENV]: '   ' })).toThrow(
      new RegExp(DOA_SHACL_GATE_ERROR_CODE),
    );
    expect(() =>
      resolveDoaShaclContext({ [DOA_ROOT_ENV]: join(tmpDir, 'does-not-exist') }),
    ).toThrow(new RegExp(DOA_SHACL_GATE_ERROR_CODE));

    const brokenRoot = join(tmpDir, 'broken-doa');
    mkdirSync(join(brokenRoot, 'ontology', 'validation'), { recursive: true });
    writeFileSync(join(brokenRoot, 'ontology', 'validation', 'member-recall-shapes.json'), '{broken', 'utf8');
    expect(() => resolveDoaShaclContext({ [DOA_ROOT_ENV]: brokenRoot })).toThrow(
      new RegExp(DOA_SHACL_GATE_ERROR_CODE),
    );
  });

  it('门禁函数拦截脏载荷（金额关键字 / 异常 recall_rate / PII 手机与 mk_）且错误信息零 PII', () => {
    const synCtx = resolveDoaShaclContext({});

    // 1. 金额/ROI 关键字阻断
    expect(() =>
      validateOriginMatrixWithDoa(
        {
          dda_contract_version: '1.1.0',
          declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
          data_readiness: 'full',
          rows: [
            {
              analysis_month: '2026-11',
              start_month: '2026-03',
              matrix_status: 'verified',
              total_members: 10,
              identity_check: true,
              sources: [{ category: 'pure_new', count: 10, share: 1 }],
              pending_count: 0,
              reserved_month_cells: {},
              estimated_aov: 299,
            },
          ],
        },
        synCtx,
      ),
    ).toThrow(/DOA_SHACL_VALIDATION_FAILED|金额/);

    // 2. DormantRecallPool 错误 recall_rate / no_stock 携带率阻断
    expect(() =>
      validateDormantPoolWithDoa(
        {
          dda_contract_version: '1.1.0',
          declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
          stat_month: '2026-11',
          data_readiness: 'full',
          total_members: 10,
          tier_counts: { high_freq_active: 2, other_member: 8 },
          pools: [
            {
              bucket: 'B0',
              pool_status: 'available',
              current_pool_count: 10,
              prior_pool_count: 10,
              returned_count: 2,
              recall_rate: 0.99, // 故意篡改：应为 0.2
            },
          ],
          critical_warning_summary: [],
        },
        synCtx,
      ),
    ).toThrow(/DOA_SHACL_VALIDATION_FAILED|recall_rate/);

    // 3a. 孤立校验：非前缀 mk_<64hex> 不被误脱敏，必须被 PublicPayloadNoPII 拦截且错误信息零明文
    const leakedLowerMk = `mk_${'a'.repeat(64)}`;
    let isolatedMkErr: RecallDoaGateError | null = null;
    try {
      validateDeliveryManifestWithDoa(
        {
          batch_id: 'BATCH-202611-0001',
          note: `prefix ${leakedLowerMk}`,
        },
        synCtx,
      );
    } catch (err) {
      isolatedMkErr = err instanceof RecallDoaGateError ? err : null;
    }
    expect(isolatedMkErr).not.toBeNull();
    expect(isolatedMkErr?.code).toBe(DOA_SHACL_GATE_ERROR_CODE);
    expect(isolatedMkErr?.violations?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(isolatedMkErr?.message ?? '').not.toContain(leakedLowerMk);
    for (const v of isolatedMkErr?.violations ?? []) {
      expect(v.path).not.toContain(leakedLowerMk);
      expect(v.message).not.toContain(leakedLowerMk);
    }

    // 3b. 交付清单字段路径与多格式手机号 / 大写 MK_ 脱敏校验：message 与 violations[].path/message 均零明文
    const leakedUpperMk = `MK_${'B'.repeat(64)}`;
    let capturedErr: RecallDoaGateError | null = null;
    try {
      validateDeliveryManifestWithDoa(
        {
          batch_id: 'BATCH-202611-0001',
          [`field_${leakedUpperMk}`]: '138-1234-5678',
          'phone_138-1234-5678': '138 1234 5678',
          leaked_phone: '13812345678',
        },
        synCtx,
      );
    } catch (err) {
      capturedErr = err instanceof RecallDoaGateError ? err : null;
    }
    expect(capturedErr).not.toBeNull();
    const capturedMessage = capturedErr?.message ?? '';
    expect(capturedMessage).toContain(DOA_SHACL_GATE_ERROR_CODE);
    for (const secret of [
      leakedUpperMk,
      '13812345678',
      '138-1234-5678',
      '138 1234 5678',
    ]) {
      expect(capturedMessage).not.toContain(secret);
      for (const v of capturedErr?.violations ?? []) {
        expect(v.path).not.toContain(secret);
        expect(v.message).not.toContain(secret);
      }
    }
    expect(
      (capturedErr?.violations ?? []).some(
        (v) => v.path.includes('[REDACTED_MK]') || v.path.includes('[REDACTED_PHONE]'),
      ),
    ).toBe(true);

    // 4. 系统 RFC-4122 UUID（即使段内含 11 位数字巧合）不得误报 PII
    expect(() =>
      validateDeliveryManifestWithDoa(
        {
          batch_id: 'BATCH-202611-0001abcd',
          run_id: 'RUN-13812345-678a-4000-8000-abcdef123456',
          approval_ticket: 'TKT-13998765-432b-4000-8000-abcdef123456',
        },
        synCtx,
      ),
    ).not.toThrow();
  });

  it('端到端：未设 DOA_ROOT 时 5 个 runtime 工具均自动过 DOA 门禁并回传 synthetic；设真实 DOA_ROOT 时回传 real 与动态版本', async () => {
    const fakeDoaRoot = join(tmpDir, 'fake-doa-real');
    writeSyntheticDoaRepo(fakeDoaRoot, '0.2.1-real');

    for (const mode of ['synthetic', 'real'] as const) {
      const expectedVersion = mode === 'real' ? '0.2.1-real' : '0.2.0-draft';
      const caseDir = join(tmpDir, `case-${mode}`);
      const exportDir = join(caseDir, 'exports');
      const deliveryDir = join(caseDir, 'delivery');
      const dbPath = join(caseDir, 'ao-runtime.sqlite');
      const hmacPath = join(caseDir, 'recall.hmac');
      mkdirSync(exportDir, { recursive: true });
      mkdirSync(deliveryDir, { recursive: true });
      writeFileSync(hmacPath, Buffer.alloc(32, 7), { mode: 0o400 });

      const env: Record<string, string> = {
        [RUNTIME_DB_PATH_ENV]: dbPath,
        [RECALL_EXPORT_DIR_ENV]: exportDir,
        [AO_RECALL_DELIVERY_DIR_ENV]: deliveryDir,
        AO_RECALL_HMAC_KEY_PATH: hmacPath,
        AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18799',
        ...(mode === 'real' ? { [DOA_ROOT_ENV]: fakeDoaRoot } : {}),
      };

      const rtHandle = createAoRuntimeServer({
        env,
        includeRecall: true,
        now: NOW,
      });
      const client = await connect(rtHandle.server);

      // L1
      const l1 = parseJson(
        await client.callTool({
          name: 'ao_recall_origin_matrix',
          arguments: {
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            start_mode: 'fixed',
            start_month: '2026-08',
            analysis_months: ['2026-11'],
          },
        }),
      );
      expect(l1['ok']).toBe(true);
      expect((l1['traceability'] as Record<string, unknown>)['doa_contract_version']).toBe(expectedVersion);
      const l1Data = l1['data'] as Record<string, unknown>;
      expect(l1Data['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
        doa_contract_version: expectedVersion,
      });
      expect((l1Data['doa_validation'] as { doa_shapes_checked: string[] }).doa_shapes_checked).toContain(
        'MemberOriginMatrix',
      );

      // L2
      const l2 = parseJson(
        await client.callTool({
          name: 'ao_recall_dormant_pool',
          arguments: {
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
          },
        }),
      );
      expect(l2['ok']).toBe(true);
      const l2Data = l2['data'] as Record<string, unknown>;
      expect(l2Data['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });
      expect((l2Data['doa_validation'] as { doa_shapes_checked: string[] }).doa_shapes_checked).toContain(
        'DormantRecallPool',
      );

      // 异常候选只读
      const anom = parseJson(
        await client.callTool({
          name: 'ao_recall_anomaly_review',
          arguments: {
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
          },
        }),
      );
      expect(anom['ok']).toBe(true);
      expect((anom['data'] as Record<string, unknown>)['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });

      // L3 preview -> issue -> approve -> export -> delivery
      const segments = [
        { store_code: 'SHOP-SYN-KM-01', bucket: 'B1', activity_tier: 'all' },
        { store_code: 'SHOP-SYN-CD-02', bucket: 'B2', activity_tier: 'all' },
      ];
      const prev = parseJson(
        await client.callTool({
          name: 'ao_recall_issue_batch',
          arguments: {
            action: 'preview',
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
            segments,
          },
        }),
      );
      const prevData = prev['data'] as Record<string, unknown>;
      expect(prevData['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });

      const issued = parseJson(
        await client.callTool({
          name: 'ao_recall_issue_batch',
          arguments: {
            action: 'issue',
            run_id: prevData['run_id'],
            gate_token: prevData['gate_token'],
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
            seed: prevData['seed'],
            segments,
          },
        }),
      );
      const issueData = issued['data'] as Record<string, unknown>;
      expect(issueData['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });

      const store = openRecallStore(dbPath);
      recordHumanBatchDecision(
        {
          approval_ticket: issueData['approval_ticket'] as string,
          decision: 'approved',
          approver_id: 'local-user-01',
          expected_summary_digest: issueData['summary_digest'] as string,
        },
        { store, now: NOW },
      );
      store.close();

      const exp = parseJson(
        await client.callTool({
          name: 'ao_recall_issue_batch',
          arguments: {
            action: 'export',
            run_id: issueData['run_id'],
            gate_token: prevData['gate_token'],
            batch_id: issueData['batch_id'],
          },
        }),
      );
      const expData = exp['data'] as Record<string, unknown>;
      expect(expData['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });

      const manifestPath = (expData['delivery_pack'] as { manifest_path: string }).manifest_path;
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
      expect(manifest['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
        doa_contract_version: expectedVersion,
      });

      // L4 review
      const rev = parseJson(
        await client.callTool({
          name: 'ao_recall_review_batch',
          arguments: {
            batch_id: issueData['batch_id'],
            review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
            include_delivery_pack: true,
          },
        }),
      );
      const revData = rev['data'] as Record<string, unknown>;
      expect(revData['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: mode,
      });

      await rtHandle.close();
    }
  });

  it('注入损坏 DOA_ROOT 时 ao_recall_* 运行时工具 Fail-Closed 返回 DOA_SHACL_VALIDATION_FAILED', async () => {
    const brokenRoot = join(tmpDir, 'bad-runtime-doa');
    mkdirSync(brokenRoot, { recursive: true });
    const rtHandle = createAoRuntimeServer({
      env: {
        [RUNTIME_DB_PATH_ENV]: join(tmpDir, 'ao-bad.sqlite'),
        [DOA_ROOT_ENV]: brokenRoot,
      },
      includeRecall: true,
      now: NOW,
    });
    const client = await connect(rtHandle.server);
    const res = await client.callTool({
      name: 'ao_recall_origin_matrix',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        analysis_months: ['2026-11'],
      },
    });
    expect(res.isError).toBe(true);
    const body = parseJson(res);
    expect((body['error'] as { code: string }).code).toBe(DOA_SHACL_GATE_ERROR_CODE);
    await rtHandle.close();
  });

  it('Parquet 适配器路径：经 recallAdapter 执行 L1/L2 时同样自动过 DOA 门禁并回传 real 校验回执', async () => {
    const fakeDoaRoot = join(tmpDir, 'fake-doa-parquet');
    writeSyntheticDoaRepo(fakeDoaRoot, '0.2.1-real');
    const mockAdapter: RecallParquetAdapter = {
      snapshotsDir: join(tmpDir, 'mock-snapshots'),
      hasSnapshot: (id) => id === 'SNAP-PARQUET-TEST-01',
      resolveLatestSnapshotId: () => 'SNAP-PARQUET-TEST-01',
      readManifest: () => ({
        snapshot: {
          snapshot_id: 'SNAP-PARQUET-TEST-01',
          source: 'real',
          published: true,
          quality_passed: true,
          coverage_min_month: '2026-01',
          coverage_max_month: '2026-11',
          member_count: 100,
          declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
          dda_contract_version: '1.0.3',
        },
        snapshotDir: join(tmpDir, 'mock-snapshots', 'SNAP-PARQUET-TEST-01'),
        factParquetPath: join(tmpDir, 'mock-snapshots', 'SNAP-PARQUET-TEST-01', 'fact.parquet'),
        dimParquetPath: join(tmpDir, 'mock-snapshots', 'SNAP-PARQUET-TEST-01', 'dim.parquet'),
        qualityDetail: {
          first_order_conflict_count: 0,
          phone_anomaly_rate: 0.0002,
          baseline_anomaly_rate: 0.0003,
          pii_exposure_blocked: true,
        },
      }),
      queryOriginMatrix: () => ({
        dda_contract_version: '1.0.3',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        data_readiness: 'full',
        rows: [
          {
            analysis_month: '2026-11',
            start_month: '2026-10',
            matrix_status: 'verified',
            total_members: 10,
            identity_check: 'pass',
            pending_count: 0,
            sources: [
              { category: 'pure_new', count: 4, share: 0.4 },
              { category: 'pre_start_history', count: 2, share: 0.2 },
              { category: '2026-10', count: 4, share: 0.4 },
            ],
            reserved_month_cells: {},
          },
        ],
      }),
      queryDormantPool: () => ({
        dda_contract_version: '1.0.3',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        stat_month: '2026-11',
        data_readiness: 'full',
        total_members: 10,
        pending_review_count: 0,
        tier_counts: { high_freq_active: 2, other_member: 8 },
        pools: [
          {
            bucket: 'B0',
            pool_status: 'available',
            current_pool_count: 10,
            prior_pool_count: 10,
            returned_count: 2,
            recall_rate: 0.2,
          },
        ],
        critical_warning_summary: [],
      }),
      queryAnomalyCandidates: () => ({
        stat_month: '2026-11',
        dka_default_threshold: 11,
        active_threshold: 11,
        total_candidates: 0,
        candidates_by_store: [],
        status_counts: { candidate: 0, excluded: 0, kept: 0, revoked: 0 },
      }),
      fetchSegmentMembers: () => [],
      queryReviewStrataOutcomes: () => [],
    };

    const rtHandle = createAoRuntimeServer({
      env: {
        [RUNTIME_DB_PATH_ENV]: join(tmpDir, 'ao-parquet.sqlite'),
        [DOA_ROOT_ENV]: fakeDoaRoot,
      },
      includeRecall: true,
      recallAdapter: mockAdapter,
      now: NOW,
    });
    const client = await connect(rtHandle.server);
    const l1 = parseJson(
      await client.callTool({
        name: 'ao_recall_origin_matrix',
        arguments: {
          snapshot_id: 'SNAP-PARQUET-TEST-01',
          start_mode: 'fixed',
          start_month: '2026-10',
          analysis_months: ['2026-11'],
        },
      }),
    );
    expect(l1['ok']).toBe(true);
    expect((l1['traceability'] as Record<string, unknown>)['doa_contract_version']).toBe('0.2.1-real');
    expect((l1['data'] as Record<string, unknown>)['doa_validation']).toMatchObject({
      doa_shacl_validated: true,
      doa_shacl_source: 'real',
      doa_contract_version: '0.2.1-real',
      doa_shapes_checked: ['PublicPayloadNoPII', 'AmountMetricBlocked'],
    });
    const l2 = parseJson(
      await client.callTool({
        name: 'ao_recall_dormant_pool',
        arguments: {
          snapshot_id: 'SNAP-PARQUET-TEST-01',
          stat_month: '2026-11',
        },
      }),
    );
    expect(l2['ok']).toBe(true);
    expect((l2['data'] as Record<string, unknown>)['doa_validation']).toMatchObject({
      doa_shacl_validated: true,
      doa_shacl_source: 'real',
      doa_contract_version: '0.2.1-real',
      doa_shapes_checked: ['PublicPayloadNoPII', 'AmountMetricBlocked', 'DormantRecallPool'],
    });
    await rtHandle.close();
  });

  const realDoaRoot = process.env[DOA_ROOT_ENV]?.trim();
  const maybeRealDoaIt =
    realDoaRoot && existsSync(join(realDoaRoot, 'ontology', 'validation', 'member-recall-shapes.json'))
      ? it
      : it.skip;

  maybeRealDoaIt(
    '真 DOA_ROOT 联调：加载真实 ontology/validation/member-recall-shapes.json 并完成全链路门禁校验',
    async () => {
      const parsed = parseDoaRecallShapesDocument({ env: process.env });
      expect(Object.keys(parsed.shapes).length).toBe(4);
      const dbPath = join(tmpDir, 'real-doa.sqlite');
      const rtHandle = createAoRuntimeServer({
        env: {
          [RUNTIME_DB_PATH_ENV]: dbPath,
          [DOA_ROOT_ENV]: realDoaRoot,
        },
        includeRecall: true,
        now: NOW,
      });
      const client = await connect(rtHandle.server);
      const l1 = parseJson(
        await client.callTool({
          name: 'ao_recall_origin_matrix',
          arguments: {
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            start_mode: 'fixed',
            start_month: '2026-08',
            analysis_months: ['2026-11'],
          },
        }),
      );
      expect(l1['ok']).toBe(true);
      expect((l1['data'] as Record<string, unknown>)['doa_validation']).toMatchObject({
        doa_shacl_validated: true,
        doa_shacl_source: 'real',
        doa_contract_version: parsed.contractVersion,
      });
      await rtHandle.close();
    },
  );
});
