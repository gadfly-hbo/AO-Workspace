import { describe, expect, it } from 'vitest';
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ACCEPTANCE_TOOLS } from '@ao/core';
import type { AcceptancePermitPayload } from '@ao/core';
import { PROPOSED_READ_ONLY_TOOLS, monthlyAllowsTool } from '../upstream/recall-monthly.js';
import type { MonthlyProfile } from '../upstream/recall-monthly.js';
import { assertAcceptanceRuntimeDbAndPaths } from '../acceptance/runtime-server.js';
import { assertRuntimeDeliveryEnv } from '../acceptance/profile.js';

function acceptanceProfile(overrides: Record<string, unknown> = {}): MonthlyProfile {
  const receipt = {
    status: 'temporary_acceptance_only',
    daily_use: false,
    business_writes: false,
    qualification_version: 'acceptance-temporary-v1',
    qualification_sha256: 'a'.repeat(64),
    package_id: 'SNAP-202611-002',
    snapshot_contract_version: '1.2.2',
    snapshot_contract_sha256: 'b'.repeat(64),
    processing_version: 'member-monthly-snapshot-v2',
    manifest_sha256: 'c'.repeat(64),
    dda_contract_version: '1.3.1',
    schema_migration: '011',
    contract_sha256: 'd'.repeat(64),
    declared_gaps: ['coupon_redemption', 'inventory_availability'],
    monthly_unsupported: ['transaction_amount', 'refund', 'coupon_redemption', 'roi'],
    doa_contract_version: '0.3.0-draft',
    base_contract_version: '0.2.0-draft',
    extension_sha256: 'e'.repeat(64),
    shape_sha256: 'f'.repeat(64),
    dka_tag: 'member-recall-2026.12.14',
    dka_commit: 'test',
    candidate_use: 'temporary_acceptance_only',
    effective_tools: [...ACCEPTANCE_TOOLS],
    proposed_read_only: [...ACCEPTANCE_TOOLS],
    activated: false,
    real_data_access: false,
    valid_from: '2026-12-21T00:00:00Z',
    expires_exclusive: '2026-12-21T02:00:00Z',
    ...overrides,
  };
  return {
    receipt,
    acceptance: {
      permit_sha256: 'a'.repeat(64),
      window_id: 'WIN-TEST',
      run_id: 'RUN-TEST',
      purpose: 'G03-WB-01-002-read-only-differential-acceptance',
      authority_id: 'DAPM',
      evidence_root: '/tmp/evidence',
      valid_from: '2026-12-21T00:00:00Z',
      valid_to: '2026-12-21T02:00:00Z',
    },
    snapshot: {
      snapshot_id: 'SNAP-202611-002', contract_version: '1.2.2',
      processing_version: 'member-monthly-snapshot-v2', coverage_min_month: '2024-01',
      coverage_max_month: '2026-11', manifest_sha256: 'c'.repeat(64),
    },
    metricIds: ['member_count'],
    identityGap: { id: 'test', sha256: 'test', triples: [] },
    allowedTools: [...ACCEPTANCE_TOOLS],
    proposedTools: PROPOSED_READ_ONLY_TOOLS,
    analysisBasis: {
      scope: 'test',
      disclosure: '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。',
      inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
      alter_existing_rulings: false, existing_global_exclusions_remain_effective: true,
      allow_execution_reuse: false,
    },
    readOnlyLimits: { store_search_max: 10 },
  } as unknown as MonthlyProfile;
}

describe('G03-WB-01·002 临时验收画像与数据库隔离', () => {
  it('仅完整六项临时验收画像放行；缺绑定、扩项或激活态一律拒绝', () => {
    const p = acceptanceProfile();
    for (const tool of ACCEPTANCE_TOOLS) expect(monthlyAllowsTool(p, tool)).toBe(true);
    expect(monthlyAllowsTool(p, 'ao_recall_issue_batch')).toBe(false);
    const noAcceptance = { ...p, acceptance: undefined } as unknown as MonthlyProfile;
    expect(monthlyAllowsTool(noAcceptance, 'dda_search_stores')).toBe(false);
    const extra = acceptanceProfile({ effective_tools: [...ACCEPTANCE_TOOLS, 'ao_recall_issue_batch'] });
    expect(monthlyAllowsTool(extra, 'dda_search_stores')).toBe(false);
    const activated = acceptanceProfile({ activated: true });
    expect(monthlyAllowsTool(activated, 'dda_search_stores')).toBe(false);
    const wrongMode = acceptanceProfile({ candidate_use: 'synthetic_test_only' });
    expect(monthlyAllowsTool(wrongMode, 'dda_search_stores')).toBe(false);
    const wrongPermit = acceptanceProfile();
    (wrongPermit.acceptance as { permit_sha256: string }).permit_sha256 = 'b'.repeat(64);
    expect(monthlyAllowsTool(wrongPermit, 'dda_search_stores')).toBe(false);
  });

  it('同路径/软硬链接/已有状态库拒绝，空 schema 放行，导出/HMAC 路径拒绝', () => {
    const root = mkdtempSync(join(tmpdir(), 'ao-acceptance-runtime-'));
    try {
      const evidence = join(root, 'evidence');
      const runtimeDir = join(evidence, 'runtime');
      const reports = join(evidence, 'reports');
      const ddaDir = join(root, 'dda');
      const doaDir = join(root, 'doa');
      const dkaDir = join(root, 'dka');
      const snapDir = join(root, 'snapshots');
      for (const d of [evidence, runtimeDir, reports, ddaDir, doaDir, dkaDir, snapDir]) {
        mkdirSync(d, { recursive: true, mode: 0o700 });
        chmodSync(d, 0o700);
      }
      const ddaContract = join(ddaDir, 'contract.json');
      writeFileSync(ddaContract, '{}\n');
      const permit = {
        evidence_root: evidence,
        preview: { port: 18911 },
        snapshot: { snapshots_dir: snapDir },
        sources: {
          dda: { contract_path: ddaContract },
          doa: { root: doaDir },
          dka: { root: dkaDir },
        },
      } as unknown as AcceptancePermitPayload;
      const generic = join(root, 'generic.sqlite');
      writeFileSync(generic, '');
      const baseEnv = {
        DDA_CONTRACT_PATH: ddaContract,
        DOA_ROOT: doaDir,
        DKA_ROOT: dkaDir,
        AO_RECALL_SNAPSHOTS_DIR: snapDir,
        AO_RUNTIME_DB_PATH: generic,
        AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18911',
        AO_RECALL_DELIVERY_DIR: reports,
        AO_RECALL_RUNTIME_DB_PATH: join(runtimeDir, 'recall.sqlite'),
      };
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, baseEnv)).not.toThrow();
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RUNTIME_DB_PATH: baseEnv.AO_RECALL_RUNTIME_DB_PATH })).toThrow(/同一文件/);
      const linked = join(runtimeDir, 'linked.sqlite');
      symlinkSync(generic, linked);
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: linked })).toThrow(/同一文件/);
      const hard = join(runtimeDir, 'hard.sqlite');
      linkSync(generic, hard);
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: hard })).toThrow(/同一文件/);
      const ruled = join(runtimeDir, 'ruled.sqlite');
      const db = new DatabaseSync(ruled);
      db.exec('CREATE TABLE ao_recall_anomaly_ruling (id TEXT)');
      db.prepare('INSERT INTO ao_recall_anomaly_ruling VALUES (?)').run('R1');
      db.close();
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: ruled })).toThrow(/空库|已有裁决/);
      const empty = join(runtimeDir, 'empty.sqlite');
      const db2 = new DatabaseSync(empty);
      db2.exec('CREATE TABLE empty_schema (id TEXT)');
      db2.close();
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: empty })).not.toThrow();
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_EXPORT_DIR: '/tmp/export' })).toThrow(/导出目录|HMAC/);
      const outsideReports = join(root, 'outside-reports');
      mkdirSync(outsideReports, { mode: 0o700 });
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_DELIVERY_DIR: outsideReports })).toThrow(/证据根/);
      expect(() => assertRuntimeDeliveryEnv(permit, { ...baseEnv, AO_RECALL_DELIVERY_DIR: outsideReports })).toThrow(/证据根/);
      const outsideRecall = join(root, 'outside-recall.sqlite');
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: outsideRecall })).toThrow(/证据根/);
      const hardEmpty = join(runtimeDir, 'hard-empty.sqlite');
      const hardExtra = join(runtimeDir, 'hard-empty-extra.sqlite');
      writeFileSync(hardEmpty, '');
      linkSync(hardEmpty, hardExtra);
      expect(() => assertAcceptanceRuntimeDbAndPaths(permit, { ...baseEnv, AO_RECALL_RUNTIME_DB_PATH: hardEmpty })).toThrow(/硬链接/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
