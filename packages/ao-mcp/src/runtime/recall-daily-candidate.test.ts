import { describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  DAILY_CANDIDATE_QUALIFICATION_SHA256,
  PROPOSED_READ_ONLY_TOOLS,
  loadMonthlyProfile,
  monthlyAllowsTool,
  monthlyAllowsSyntheticAction,
} from '../upstream/recall-monthly.js';
import type { MonthlyProfile } from '../upstream/recall-monthly.js';
import { createRecallDailyUpstreamServer } from '../upstream/recall-daily-server.js';
import { createRecallDailyRuntimeServer } from './recall-daily-server.js';
import { resolveDecisionLoopbackOrigin } from './recall-delivery.js';
import { searchRecallStores } from '../upstream/dda-store-search.js';
import { createSyntheticUpstreamProvider } from '../upstream/synthetic.js';
import { openRecallStore } from '@ao/core';
import { linkSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sanitizeRecallModelResult, sanitizeRecallModelValue } from './recall-tools.js';
import { createRecallRuntimeTools } from './recall-tools.js';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'daily-candidate-test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function profile(allowed: readonly string[], candidateUse: 'static_validation_only' | 'synthetic_test_only'): MonthlyProfile {
  return {
    receipt: {
      status: 'daily_read_only_candidate', daily_use: false, business_writes: false,
      qualification_version: '0.2.0-draft', qualification_sha256: DAILY_CANDIDATE_QUALIFICATION_SHA256,
      package_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2', snapshot_contract_sha256: 'synthetic',
      processing_version: 'member-monthly-snapshot-v2', manifest_sha256: 'synthetic',
      dda_contract_version: '1.3.1', schema_migration: '011', contract_sha256: 'synthetic',
      declared_gaps: ['coupon_redemption', 'inventory_availability'],
      monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
      doa_contract_version: '0.3.0-draft', base_contract_version: '0.2.0-draft',
      extension_sha256: 'synthetic', shape_sha256: 'synthetic', dka_tag: 'member-recall-2026.12.14', dka_commit: 'synthetic',
      candidate_use: candidateUse, effective_tools: allowed, proposed_read_only: PROPOSED_READ_ONLY_TOOLS,
      activated: false, real_data_access: false, valid_from: '2026-12-20', expires_exclusive: '2027-12-14',
    },
    snapshot: {
      snapshot_id: 'SNAP-202611-002', contract_version: '1.2.2', processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01', coverage_max_month: '2026-11', manifest_sha256: 'synthetic',
    },
    metricIds: ['member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count'],
    identityGap: { id: 'synthetic-test', sha256: 'synthetic', triples: [] },
    allowedTools: allowed,
    proposedTools: PROPOSED_READ_ONLY_TOOLS,
    analysisBasis: {
      scope: 'synthetic_test_only',
      disclosure: '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。',
      inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false, existing_global_exclusions_remain_effective: true, allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 10 },
  };
}

const provider = {
  contract: {
    contract_id: 'domain-data-contract', version: '1.3.1',
    declared_gaps: ['coupon_redemption', 'inventory_availability'],
    assets: [
      { asset_id: 'fact_member_monthly_active', table: 'fact_member_monthly_active', domain: 'audience', kind: 'fact', status: 'available' },
      { asset_id: 'dim_member_profile', table: 'dim_member_profile', domain: 'audience', kind: 'dimension', status: 'available' },
    ],
  },
} as never;

describe('G03-WB-01 日常只读候选资格与专用入口', () => {
  it('新候选摘要固定且候选有效工具为空；旧隔离摘要不可复用', () => {
    expect(DAILY_CANDIDATE_QUALIFICATION_SHA256).toBe('e20a04d57f4f9fb1717b8fbd73fcac4b7148a25f9369fdaffb2bf7c53aa7feaf');
    expect(PROPOSED_READ_ONLY_TOOLS).toHaveLength(6);
    expect(() => loadMonthlyProfile({})).toThrow();
    const staticProfile = profile([], 'static_validation_only');
    for (const tool of PROPOSED_READ_ONLY_TOOLS) expect(monthlyAllowsTool(staticProfile, tool)).toBe(false);
    const forgedStaticProfile = profile(PROPOSED_READ_ONLY_TOOLS, 'static_validation_only');
    for (const tool of PROPOSED_READ_ONLY_TOOLS) expect(monthlyAllowsTool(forgedStaticProfile, tool)).toBe(false);
    const testProfile = profile(PROPOSED_READ_ONLY_TOOLS, 'synthetic_test_only');
    for (const tool of PROPOSED_READ_ONLY_TOOLS) expect(monthlyAllowsTool(testProfile, tool)).toBe(true);
    const activatedProfile = { ...testProfile, receipt: { ...testProfile.receipt, activated: true } } as unknown as MonthlyProfile;
    expect(monthlyAllowsTool(activatedProfile, 'dda_search_stores')).toBe(false);
  });

  it('专用召回上游只暴露 3 项；未激活候选 effective_tools 为空时所有调用先于数据读取拒绝', async () => {
    const staticProfile = profile([], 'static_validation_only');
    const server = createRecallDailyUpstreamServer({ env: {}, provider, profileLoader: () => staticProfile });
    const client = await connect(server);
    try {
      const list = await client.listTools();
      expect(list.tools.map((t) => t.name).sort()).toEqual([
        'dda_get_member_snapshot_meta', 'dda_search_stores', 'dka_get_recall_rules',
      ]);
      const validArgs: Record<string, Record<string, unknown>> = {
        dda_get_member_snapshot_meta: { snapshot_id: 'SNAP-202611-002' },
        dda_search_stores: { limit: 5 },
        dka_get_recall_rules: { topic: 'all' },
      };
      for (const name of list.tools.map((t) => t.name)) {
        const res = await client.callTool({ name, arguments: validArgs[name] ?? {} });
        expect(res.isError).toBe(true);
        expect(((res.content as { type: string; text?: string }[]) ?? [])[0]?.text ?? '').toContain('未获准');
      }
    } finally {
      await client.close();
    }
  });

  it('专用召回运行端只暴露 3 项；异常列表/issue/review 隐藏且直接调用受控拒绝', async () => {
    const staticProfile = profile([], 'static_validation_only');
    const server = await createRecallDailyRuntimeServer({
      env: {}, profileLoader: () => staticProfile, verifyPreview: false,
      getRecallStore: () => { throw new Error('不应访问召回库'); },
    });
    const client = await connect(server.server);
    try {
      const list = await client.listTools();
      expect(list.tools.map((t) => t.name).sort()).toEqual([
        'ao_recall_diagnosis_report', 'ao_recall_dormant_pool', 'ao_recall_origin_matrix',
      ]);
      for (const name of ['ao_recall_anomaly_review', 'ao_recall_issue_batch', 'ao_recall_review_batch']) {
        const res = await client.callTool({ name, arguments: { action: 'get', batch_id: 'SYN' } });
        expect(res.isError).toBe(true);
        expect(((res.content as { type: string; text?: string }[]) ?? [])[0]?.text ?? '').toContain('未授权使用');
      }
      const res = await client.callTool({ name: 'ao_recall_origin_matrix', arguments: { snapshot_id: 'SNAP-202611-002', start_mode: 'fixed', analysis_months: ['2026-10'] } });
      expect(res.isError).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('预览基址拒绝缺省、显式 18799 与非回环；合法日常回环端口通过', () => {
    expect(() => resolveDecisionLoopbackOrigin({}, { requireExplicit: true, forbidFormalPort: true })).toThrow();
    expect(() => resolveDecisionLoopbackOrigin({ AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18799' }, { requireExplicit: true, forbidFormalPort: true })).toThrow(/18799/);
    expect(() => resolveDecisionLoopbackOrigin({ AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1' }, { requireExplicit: true, forbidFormalPort: true })).toThrow();
    for (const bad of ['http://localhost:18911', 'https://127.0.0.1:18911', 'http://0.0.0.0:18911', 'http://127.0.0.1:18911/a']) {
      expect(() => resolveDecisionLoopbackOrigin({ AO_RECALL_DECISION_BASE_URL: bad }, { requireExplicit: true, forbidFormalPort: true })).toThrow();
    }
    expect(resolveDecisionLoopbackOrigin({ AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18911' }, { requireExplicit: true, forbidFormalPort: true })).toBe('http://127.0.0.1:18911');
  });

  it('查店日常画像限制 10 家并带快照口径披露', () => {
    const contract = createSyntheticUpstreamProvider().contract;
    const testProfile = profile(PROPOSED_READ_ONLY_TOOLS, 'synthetic_test_only');
    const out = searchRecallStores({ contract, env: {}, query: { province: '上海', limit: 50 }, profileLoader: () => testProfile });
    expect(out.returned_count).toBeLessThanOrEqual(10);
    expect(out.snapshot_basis_disclosure).toContain('未叠加历史排除名单');
  });

  it('查店按 offset 分页且下一页指针正确', () => {
    const contract = createSyntheticUpstreamProvider().contract;
    const testProfile = profile(PROPOSED_READ_ONLY_TOOLS, 'synthetic_test_only');
    const page1 = searchRecallStores({ contract, env: {}, query: { limit: 2, offset: 0 }, profileLoader: () => testProfile });
    expect(page1.returned_count).toBe(2);
    expect(page1.offset).toBe(0);
    expect(page1.next_offset).toBe(2);
    expect(page1.truncated).toBe(true);
    const page2 = searchRecallStores({ contract, env: {}, query: { limit: 2, offset: 2 }, profileLoader: () => testProfile });
    expect(page2.returned_count).toBe(2);
    expect(page2.offset).toBe(2);
    expect(page2.stores[0]?.store_code).not.toBe(page1.stores[0]?.store_code);
    const beyond = searchRecallStores({ contract, env: {}, query: { limit: 2, offset: 50 }, profileLoader: () => testProfile });
    expect(beyond.returned_count).toBe(0);
    expect(beyond.next_offset).toBeNull();
    expect(beyond.truncated).toBe(false);
  });

  it('日常模型投影剥离路径、凭据、会员明细与未获批小群体细分', () => {
    const projected = sanitizeRecallModelValue({
      report_id: 'RPT-SYN-001',
      report_url: 'http://127.0.0.1:18911/reports/RPT-SYN-001.html',
      report_html_path: '/Users/synthetic/private/report.html',
      report_path: '/tmp/report.html',
      member_key: 'mk_' + 'a'.repeat(64),
      members: [{ id: 1 }],
      phone: '13800000000',
      contact: 'not-allowed',
      access_token: 'secret-token',
      small_groups: [{ label: '敏感细分', count: 1 }],
      segment_breakdown: [{ label: 'x', count: 2 }],
      note: '路径 /Users/synthetic/x 和 file:///tmp/y 以及 mk_' + 'b'.repeat(64) + ' 和 sk-abcdefghij12345',
      aggregates: { total: 12, buckets: [3, 4, 5] },
    }) as Record<string, unknown>;
    expect(projected.report_id).toBe('RPT-SYN-001');
    expect(projected.report_url).toBe('http://127.0.0.1:18911/reports/RPT-SYN-001.html');
    for (const key of ['report_html_path', 'report_path', 'member_key', 'members', 'phone', 'contact', 'access_token', 'small_groups', 'segment_breakdown']) {
      expect(projected).not.toHaveProperty(key);
    }
    const note = String(projected.note);
    expect(note).not.toContain('/Users/');
    expect(note).not.toContain('file://');
    expect(note).not.toContain('mk_' + 'b'.repeat(64));
    expect(note).not.toContain('sk-abcdefghij12345');
    expect(projected.aggregates).toEqual({ total: 12, buckets: [3, 4, 5] });
  });

  it('预览健康响应必须显式只读且服务身份相符', async () => {
    let payload: Record<string, unknown> = { ok: true, service: 'ao-recall-decision', read_only_preview: false };
    const httpServer = createServer((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(payload));
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const staticProfile = profile([], 'static_validation_only');
    try {
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_DECISION_BASE_URL: `http://127.0.0.1:${String(port)}` },
        profileLoader: () => staticProfile,
        getRecallStore: () => { throw new Error('不应打开库'); },
      })).rejects.toThrow(/只读/);
      payload = { ok: true, service: 'other-service', read_only_preview: true };
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_DECISION_BASE_URL: `http://127.0.0.1:${String(port)}` },
        profileLoader: () => staticProfile,
        getRecallStore: () => { throw new Error('不应打开库'); },
      })).rejects.toThrow(/只读/);
      payload = { ok: true, service: 'ao-recall-decision', read_only_preview: true };
      const handle = await createRecallDailyRuntimeServer({
        env: { AO_RECALL_DECISION_BASE_URL: `http://127.0.0.1:${String(port)}` },
        profileLoader: () => staticProfile,
        getRecallStore: () => { throw new Error('不应打开库'); },
      });
      await handle.close();
    } finally {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });

  it('生产入口未注入测试信任根时强制独立召回库与环境校验', async () => {
    await expect(createRecallDailyRuntimeServer({ env: {} })).rejects.toThrow(/AO_RECALL_RUNTIME_DB_PATH/);
    await expect(createRecallDailyRuntimeServer({ env: { AO_RECALL_RUNTIME_DB_PATH: '/tmp/a.sqlite', AO_RUNTIME_DB_PATH: '/tmp/a.sqlite' } })).rejects.toThrow(/同一文件/);
    await expect(createRecallDailyRuntimeServer({ env: { AO_RECALL_RUNTIME_DB_PATH: '/tmp/a.sqlite', AO_RECALL_EXPORT_DIR: '/tmp/exports' } })).rejects.toThrow(/不得注入正式导出目录/);
    await expect(createRecallDailyRuntimeServer({ env: { AO_RECALL_RUNTIME_DB_PATH: '/tmp/a.sqlite', AO_RECALL_HMAC_KEY_PATH: '/tmp/hmac.key' } })).rejects.toThrow(/不得注入正式导出目录或 HMAC 密钥路径/);
    await expect(createRecallDailyRuntimeServer({ env: { AO_RECALL_RUNTIME_DB_PATH: '/tmp/a.sqlite' } })).rejects.toThrow(/DDA_CONTRACT_PATH/);
    expect(() => createRecallDailyUpstreamServer({ env: {} })).toThrow(/DDA_CONTRACT_PATH/);
    expect(() => createRecallDailyUpstreamServer({ env: { DDA_CONTRACT_PATH: '/tmp/contract.json' } })).toThrow(/DOA_ROOT/);
  });

  it('无效预览地址在任何网络请求前拒绝，不回退或试探旧端口', async () => {
    const staticProfile = profile([], 'static_validation_only');
    const calls: unknown[] = [];
    const fetchMock = vi.fn(async (...args: unknown[]) => {
      calls.push(args[0]);
      throw new Error('不应发起网络请求');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (const url of ['', 'http://127.0.0.1:18799', 'http://127.0.0.1', 'http://localhost:18911']) {
        await expect(createRecallDailyRuntimeServer({
          env: { AO_RECALL_DECISION_BASE_URL: url },
          profileLoader: () => staticProfile,
          getRecallStore: () => { throw new Error('不应打开库'); },
        })).rejects.toThrow();
      }
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('历史复盘工具在未获准画像下拒绝先于打开召回库', async () => {
    const staticProfile = profile([], 'static_validation_only');
    const tools = createRecallRuntimeTools({
      runtimeContext: {
        bundleSource: { getSnapshotBundle: () => undefined, getReviewBundle: () => undefined } as never,
        getStore: () => { throw new Error('不应打开通用库'); },
      },
      getRecallStore: () => { throw new Error('不应打开召回库'); },
      profileLoader: () => staticProfile,
      env: {},
    });
    const review = tools.find((t) => t.name === 'ao_recall_review_batch');
    expect(review).toBeDefined();
    const result = await review!.handler({ action: 'get', batch_id: 'SYN' });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result.output)).toContain('未获准');
  });


  it('召回库拒绝同文件、链接与已有裁决非空库，空 schema 可通过空库校验', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-daily-db-guard-'));
    try {
      const genericDb = join(dir, 'generic.sqlite');
      const store = openRecallStore(genericDb);
      store.appendAnomalyRuling({
        member_key: 'SYN-ORDER-001', status: 'excluded', actor: 'synthetic', reason: 'nonempty-marker',
        stat_month: '2026-10', dka_default_threshold: 11, actual_threshold: 11, ruled_at: '2026-10-31T00:00:00+08:00',
      });
      store.close();
      const linked = join(dir, 'linked.sqlite');
      symlinkSync(genericDb, linked);
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_RUNTIME_DB_PATH: linked, AO_RUNTIME_DB_PATH: genericDb },
      })).rejects.toThrow(/同一文件/);
      const hardLinked = join(dir, 'hardlinked.sqlite');
      linkSync(genericDb, hardLinked);
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_RUNTIME_DB_PATH: hardLinked, AO_RUNTIME_DB_PATH: genericDb },
      })).rejects.toThrow(/同一文件/);
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_RUNTIME_DB_PATH: genericDb, AO_RUNTIME_DB_PATH: join(dir, 'other.sqlite') },
      })).rejects.toThrow(/空库/);
      const emptyDb = join(dir, 'empty.sqlite');
      const emptyStore = openRecallStore(emptyDb);
      emptyStore.close();
      await expect(createRecallDailyRuntimeServer({
        env: { AO_RECALL_RUNTIME_DB_PATH: emptyDb, AO_RUNTIME_DB_PATH: genericDb },
      })).rejects.toThrow(/DDA_CONTRACT_PATH/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });


  it('来源矩阵按白名单投影，剥除预留月格、完整资格回执与非必要追溯字段', () => {
    const data = {
      dda_contract_version: '1.3.1', declared_gaps: ['coupon_redemption'], data_readiness: 'full',
      rows: [{ analysis_month: '2026-10', start_month: '2024-01', matrix_status: 'verified', total_members: 3,
        identity_check: 'pass', sources: [{ category: 'pure_new', count: 2, share: 0.66, extra: 'drop' }],
        pending_count: 0, identity_gap: { policy_id: 'syn', policy_sha256: 'sha' }, reserved_month_cells: { '2026-10': null } }],
      snapshot_basis_disclosure: 'disclosure',
      doa_validation: { doa_shacl_validated: true, doa_shacl_source: 'synthetic', doa_contract_version: '0.3.0-draft', monthly: { effective_tools: ['secret'] }, doa_shapes_checked: ['x'], extra: 'drop' },
    };
    const result = sanitizeRecallModelResult({
      ok: true,
      output: { ok: true, data, traceability: { dda_snapshot_id: 'SNAP-202611-002', ao_rule_version: '1.0.0', extra: 'drop' } },
      structuredContent: data,
    }, 'ao_recall_origin_matrix') as { output: { data: Record<string, any>; traceability: Record<string, unknown> } };
    const row = result.output.data.rows[0];
    expect(row).not.toHaveProperty('reserved_month_cells');
    expect(row.sources[0]).not.toHaveProperty('extra');
    expect(result.output.data.doa_validation).not.toHaveProperty('monthly');
    expect(result.output.data.doa_validation).not.toHaveProperty('extra');
    expect(result.output.traceability).not.toHaveProperty('extra');
    expect(result.output.data.snapshot_basis_disclosure).toBe('disclosure');
  });


  it('002 合成动作权限逐动作区分且撤回/过期失效', () => {
    const binding: MonthlyProfile['syntheticTest'] = {
      synthetic_only: true, synthetic_run_id: 'SYN-UNIT-ACTION', fixture_manifest_sha256: 'a'.repeat(64),
      snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2', snapshot_contract_sha256: 'b'.repeat(64),
      consumption_contract_version: '1.3.1', consumption_contract_sha256: 'c'.repeat(64),
      processing_version: 'member-monthly-snapshot-v2', dka_tag: 'member-recall-2026.12.14',
      dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
      dka_anchors: ['12-01-04', '12-01-05', '12-01-06', '14-03'].map((entry_id) => ({ entry_id, version: 'v0.2', role: 'domain', sha256: 'd'.repeat(64) })),
      doa_base_version: '0.2.0-draft', doa_monthly_version: '0.3.0-draft', doa_extension_sha256: 'e'.repeat(64),
      build_digest: 'f'.repeat(64), exclusion_policy_sha256: '1'.repeat(64), decisions_digest: '2'.repeat(64),
      allowed_actions: ['read', 'batch_preview'], expires_at: '2027-12-14T00:00:00.000Z', revocation_state: 'active',
    };
    const base = profile([], 'synthetic_test_only');
    const withBinding = { ...base, syntheticTest: binding } as MonthlyProfile;
    const fixedNow = new Date('2026-12-22T00:00:00.000Z');
    expect(monthlyAllowsSyntheticAction(withBinding, 'read', fixedNow)).toBe(true);
    expect(monthlyAllowsSyntheticAction(withBinding, 'batch_preview', fixedNow)).toBe(true);
    expect(monthlyAllowsSyntheticAction(withBinding, 'batch_issue', fixedNow)).toBe(false);
    expect(monthlyAllowsSyntheticAction(withBinding, 'review_run', fixedNow)).toBe(false);
    const revoked = { ...base, syntheticTest: { ...binding, revocation_state: 'revoked' as const } } as MonthlyProfile;
    expect(monthlyAllowsSyntheticAction(revoked, 'read', fixedNow)).toBe(false);
    const expired = { ...base, syntheticTest: { ...binding, expires_at: '2026-01-01T00:00:00.000Z' } } as MonthlyProfile;
    expect(monthlyAllowsSyntheticAction(expired, 'read', fixedNow)).toBe(false);
    const noBinding = { ...base } as unknown as MonthlyProfile;
    expect(monthlyAllowsSyntheticAction(noBinding, 'read', fixedNow)).toBe(false);
    const readProfile = { ...profile(PROPOSED_READ_ONLY_TOOLS, 'synthetic_test_only'), syntheticTest: binding } as MonthlyProfile;
    expect(monthlyAllowsTool(readProfile, 'dda_search_stores')).toBe(true);
    const mismatchedReceipt = {
      ...readProfile,
      receipt: { ...readProfile.receipt, effective_tools: [] },
    } as MonthlyProfile;
    expect(monthlyAllowsTool(mismatchedReceipt, 'dda_search_stores')).toBe(false);
  });
});
