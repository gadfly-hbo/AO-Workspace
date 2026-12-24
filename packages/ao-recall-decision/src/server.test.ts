import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RUNTIME_DB_PATH_ENV,
  RecallKernelError,
  exportRecallBatch,
  issueRecallBatch,
  openRecallStore,
  previewRecallBatch,
} from '@ao/core';
import type { DailyRecallBinding, RecallMemberRecord, RecallSnapshotMeta, StoredBatchRecord, SyntheticRecallBinding } from '@ao/core';
import {
  DECISION_PORT_ENV,
  DECISION_TICKET_TTL_ENV,
  DEFAULT_DECISION_HOST,
  assertDecisionOutputSafe,
  buildDecisionViewModel,
  createRecallDecisionServer,
  redactPiiText,
  renderDecisionPageHtml,
  resolveLocalLoginAccount,
} from './index.js';

const NOW_ISO = '2026-12-15T12:00:00.000Z';
let currentNowMs = Date.parse(NOW_ISO);
const nowFn = () => new Date(currentNowMs);

const SNAPSHOT: RecallSnapshotMeta = {
  snapshot_id: 'SNAP-SYN-RECALL-2026-11',
  published: true,
  quality_passed: true,
  coverage_min_month: '2024-09',
  coverage_max_month: '2026-11',
  dda_contract_version: '1.1.0',
  declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
};

const TRACEABILITY = {
  dda_contract_version: '1.1.0',
  dda_snapshot_id: 'SNAP-SYN-RECALL-2026-11',
  doa_contract_version: '0.2.0-draft',
  ao_rule_version: '1.0.0',
  external_model_version: 'N/A',
};

const MEMBERS: readonly RecallMemberRecord[] = [
  ...Array.from({ length: 10 }, (_, idx) => ({
    member_key: `SYN-R3-KM-${String(idx + 1).padStart(2, '0')}`,
    active_months: ['2026-02'],
    first_order_date: '2024-11-01',
    latest_store_code: 'SHOP-SYN-KM-01',
    reachable: true,
  })),
  ...Array.from({ length: 6 }, (_, idx) => ({
    member_key: `SYN-R3-CD-${String(idx + 1).padStart(2, '0')}`,
    active_months: ['2025-05'],
    first_order_date: '2024-09-01',
    latest_store_code: 'SHOP-SYN-CD-02',
    reachable: true,
  })),
];

let tempRoot: string;
let dbPath: string;
let exportDir: string;
let hmacKeyPath: string;

beforeEach(() => {
  currentNowMs = Date.parse(NOW_ISO);
  tempRoot = mkdtempSync(join(tmpdir(), 'ao-recall-decision-test-'));
  dbPath = join(tempRoot, 'db', 'ao.sqlite');
  exportDir = join(tempRoot, 'exports');
  hmacKeyPath = join(tempRoot, 'secrets', 'recall.hmac');
  mkdirSync(join(tempRoot, 'db'), { recursive: true });
  mkdirSync(join(tempRoot, 'secrets'), { recursive: true });
  writeFileSync(hmacKeyPath, Buffer.alloc(32, 5));
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

function createDraftBatch(seed: string) {
  const store = openRecallStore(dbPath);
  const segments = [
    { store_code: 'SHOP-SYN-KM-01', bucket: 'B2' as const, activity_tier: 'all' as const },
    { store_code: 'SHOP-SYN-CD-02', bucket: 'B3' as const, activity_tier: 'other_member' as const },
  ];
  try {
    const preview = previewRecallBatch(
      {
        snapshot: SNAPSHOT,
        stat_month: '2026-11',
        seed,
        holdout_ratio: 0.2,
        segments,
        members: MEMBERS,
      },
      { traceability: TRACEABILITY, store, now: nowFn },
    );
    if (!preview.ok) throw new Error('preview failed');
    const issue = issueRecallBatch(
      {
        run_id: preview.data.run_id,
        gate_token: preview.data.gate_token,
        snapshot: SNAPSHOT,
        stat_month: '2026-11',
        seed,
        holdout_ratio: 0.2,
        segments,
        members: MEMBERS,
        upstream_ref: { taskCode: 'T-000101', handoffSequence: 1, briefVersion: 1 },
      },
      { traceability: TRACEABILITY, store, now: nowFn },
    );
    if (!issue.ok) throw new Error('issue failed');
    return {
      run_id: preview.data.run_id,
      gate_token: preview.data.gate_token,
      batch_id: issue.data.batch_id,
      approval_ticket: issue.data.approval_ticket,
      decision_url_path: issue.data.decision_url_path,
      summary_digest: issue.data.summary_digest,
    };
  } finally {
    store.close();
  }
}

function tryExport(runId: string, gateToken: string, batchId: string) {
  const store = openRecallStore(dbPath);
  try {
    return exportRecallBatch(
      {
        run_id: runId,
        gate_token: gateToken,
        batch_id: batchId,
        dka_entry_versions: '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1,14-03+v0.2',
        skill_version: '0.1.0',
      },
      {
        traceability: TRACEABILITY,
        store,
        env: {
          AO_RECALL_EXPORT_DIR: exportDir,
          AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
        },
        now: nowFn,
      },
    );
  } finally {
    store.close();
  }
}

describe('@ao/recall-decision 独立极薄终审页（RH-HL-02 / RH-UI-02 / I3 / I5）', () => {
  it('强制仅绑定 127.0.0.1，传入非回环 host 立即 Fail-Closed 拒绝', async () => {
    expect(DEFAULT_DECISION_HOST).toBe('127.0.0.1');
    await expect(
      createRecallDecisionServer({
        env: { [RUNTIME_DB_PATH_ENV]: dbPath },
        host: '0.0.0.0',
      }),
    ).rejects.toThrow(/NON_LOOPBACK_HOST_FORBIDDEN|127\.0\.0\.1/);

    expect(resolveLocalLoginAccount(() => 'local-operator')).toBe('local-operator');
    expect(() => resolveLocalLoginAccount(() => '   ')).toThrow(
      expect.objectContaining({ code: 'APPROVER_ACCOUNT_UNAVAILABLE' }),
    );
  });

  it('RH-HL-02 端到端链路：签核前 export 必拒 -> 终审页批准 -> export 成功；审批后篡改批次必拒', async () => {
    const draft = createDraftBatch('r3-e2e-seed');
    const decisionSrv = await createRecallDecisionServer({
      env: { [RUNTIME_DB_PATH_ENV]: dbPath },
      port: 0,
      now: nowFn,
      resolveApprover: () => 'huangbo-local',
    });

    try {
      // 1. 签核前 export 必被拒
      expect(() => tryExport(draft.run_id, draft.gate_token, draft.batch_id)).toThrow(
        RecallKernelError,
      );
      try {
        tryExport(draft.run_id, draft.gate_token, draft.batch_id);
      } catch (err) {
        expect((err as RecallKernelError).code).toBe('RECALL_APPROVAL_REQUIRED');
      }

      // 2. GET /decisions/<ticket> 与 /api/decisions/<ticket> 返回且严格零 member_key / 手机号（I5）
      const pageResp = await fetch(`${decisionSrv.baseUrl}${draft.decision_url_path}`);
      expect(pageResp.status).toBe(200);
      expect(pageResp.headers.get('content-security-policy')).toContain("default-src 'none'");
      const html = await pageResp.text();
      expect(html).toContain('批次摘要');
      expect(html).toContain('对照组说明');
      expect(html).toContain('各门店 RC 工单');
      expect(html).toContain('降级与缺口');
      expect(html).toContain('批准发单');
      expect(html).toContain('驳回');
      expect(html).not.toMatch(/mk_[0-9a-f]{64}/i);
      expect(html).not.toContain('treatment_member_keys');
      expect(html).not.toContain('control_member_keys');
      expect(html).not.toContain('SYN-R3-');

      const apiResp = await fetch(`${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}`);
      expect(apiResp.status).toBe(200);
      const apiText = await apiResp.text();
      expect(apiText).not.toMatch(/mk_[0-9a-f]{64}/i);
      expect(apiText).not.toContain('member_key');
      const apiJson = JSON.parse(apiText) as { ticket_state: string; approver_hint: string };
      expect(apiJson.ticket_state).toBe('pending');
      expect(apiJson.approver_hint).toBe('huangbo-local');

      // 3. RH-UI-02 负例：传入 approver_id / actor 试图覆盖审批人 -> 400 APPROVER_OVERRIDE_FORBIDDEN
      for (const spoofKey of ['approver_id', 'approver', 'actor', 'user']) {
        const spoofResp = await fetch(
          `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: decisionSrv.baseUrl,
            },
            body: JSON.stringify({
              decision: 'approved',
              [spoofKey]: 'spoofed-agent',
              expected_summary_digest: draft.summary_digest,
            }),
          },
        );
        expect(spoofResp.status).toBe(400);
        expect(((await spoofResp.json()) as { error: { code: string } }).error.code).toBe(
          'APPROVER_OVERRIDE_FORBIDDEN',
        );
      }

      // 4. 跨源 Origin -> 403
      const csrfResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({
            decision: 'approved',
            expected_summary_digest: draft.summary_digest,
          }),
        },
      );
      expect(csrfResp.status).toBe(403);

      // 5. 合法人工签核批准（不传 approver_id，由服务端写本机账户）
      const approveResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: decisionSrv.baseUrl,
          },
          body: JSON.stringify({
            decision: 'approved',
            expected_summary_digest: draft.summary_digest,
          }),
        },
      );
      expect(approveResp.status).toBe(200);
      const approveBody = (await approveResp.json()) as {
        ok: boolean;
        halt_agent: boolean;
        approval: { approver_id: string; summary_digest: string };
      };
      expect(approveBody.ok).toBe(true);
      expect(approveBody.halt_agent).toBe(false);
      expect(approveBody.approval.approver_id).toBe('huangbo-local');

      // 5b. 批准后重访页面展示终态记录与已批准徽章
      const approvedPage = await fetch(`${decisionSrv.baseUrl}/decisions/${draft.approval_ticket}`);
      expect(approvedPage.status).toBe(200);
      const approvedHtml = await approvedPage.text();
      expect(approvedHtml).toContain('已批准发单');
      expect(approvedHtml).toContain('id="decision-record"');
      expect(approveBody.approval.summary_digest).toBe(draft.summary_digest);

      // 6. 单次有效：同一票据二次提交 -> 409 TICKET_ALREADY_USED
      const replayResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'approved',
            expected_summary_digest: draft.summary_digest,
          }),
        },
      );
      expect(replayResp.status).toBe(409);

      // 7. 批准后篡改批次摘要再 export 必拒（I3）
      const store = openRecallStore(dbPath);
      store.unsafeTamperBatchSummaryForTest(draft.batch_id, 'tampered-digest-after-approval');
      try {
        tryExport(draft.run_id, draft.gate_token, draft.batch_id);
        throw new Error('期望因指纹不一致拒绝导出');
      } catch (err) {
        expect((err as RecallKernelError).code).toBe('APPROVAL_FINGERPRINT_MISMATCH');
      }
      store.unsafeTamperBatchSummaryForTest(draft.batch_id, draft.summary_digest);
      store.close();

      // 8. 恢复指纹后 export 成功完成闭环
      const exported = tryExport(draft.run_id, draft.gate_token, draft.batch_id);
      expect(exported.ok).toBe(true);
      if (exported.ok) {
        expect(exported.data.export_files.length).toBe(2);
        expect(existsSync(exported.data.export_files[0]!.path)).toBe(true);
      }
    } finally {
      await decisionSrv.close();
    }
  });

  it('驳回置 rejected 与停顿信号、过期 TTL 票据 410、未知票据 404', async () => {
    const draftReject = createDraftBatch('reject-seed');
    const draftTtl = createDraftBatch('ttl-seed');
    const decisionSrv = await createRecallDecisionServer({
      env: { [RUNTIME_DB_PATH_ENV]: dbPath },
      port: 0,
      now: nowFn,
      ticketTtlSeconds: 600,
      resolveApprover: () => 'huangbo-local',
    });

    try {
      expect((await fetch(`${decisionSrv.baseUrl}/decisions/TKT-MISSING`)).status).toBe(404);

      // 缺驳回原因 -> 400
      const noReason = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draftReject.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'rejected',
            expected_summary_digest: draftReject.summary_digest,
            reject_note: '  ',
          }),
        },
      );
      expect(noReason.status).toBe(400);

      const rejResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draftReject.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'rejected',
            expected_summary_digest: draftReject.summary_digest,
            reject_note: '门店库存活动撞期，暂不发单',
          }),
        },
      );
      expect(rejResp.status).toBe(200);
      const rejBody = (await rejResp.json()) as { halt_agent: boolean; next_step: string };
      expect(rejBody.halt_agent).toBe(true);
      expect(rejBody.next_step).toContain('停顿');

      // 驳回后 export 必拒
      try {
        tryExport(draftReject.run_id, draftReject.gate_token, draftReject.batch_id);
        throw new Error('期望驳回批次禁止导出');
      } catch (err) {
        expect((err as RecallKernelError).code).toBe('RECALL_BATCH_REJECTED');
      }

      // 过期 TTL -> 410
      currentNowMs += 601_000;
      const expiredGet = await fetch(`${decisionSrv.baseUrl}/decisions/${draftTtl.approval_ticket}`);
      expect(expiredGet.status).toBe(410);
      const expiredPost = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draftTtl.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'approved',
            expected_summary_digest: draftTtl.summary_digest,
          }),
        },
      );
      expect(expiredPost.status).toBe(410);

      // 驳回后再次 GET 页面与 API 呈现终态（且含门店空卡片覆盖分支）
      const rejPage = await fetch(`${decisionSrv.baseUrl}/decisions/${draftReject.approval_ticket}`);
      expect(rejPage.status).toBe(200);
      expect(await rejPage.text()).toContain('已驳回 · 请停顿');

      const rejApi = await fetch(`${decisionSrv.baseUrl}/api/decisions/${draftReject.approval_ticket}`);
      expect(rejApi.status).toBe(200);
      const rejView = (await rejApi.json()) as { ticket_state: string };
      expect(rejView.ticket_state).toBe('rejected');

      // 已过期批次再次 GET API 也返回 410
      const expiredApi = await fetch(`${decisionSrv.baseUrl}/api/decisions/${draftTtl.approval_ticket}`);
      expect(expiredApi.status).toBe(410);
    } finally {
      await decisionSrv.close();
    }
  });

  it('校验 I5 出站脱敏防线、配置校验与 API 边界错误分支', async () => {
    const validDigest = 'a'.repeat(64);
    expect(() => assertDecisionOutputSafe(`摘要:${validDigest}`, 'safe_digest')).not.toThrow();
    expect(() =>
      assertDecisionOutputSafe(`泄漏 mk_${'0123456789abcdef'.repeat(4)}`, 'leak_mk'),
    ).toThrow(/PII_LEAK_BLOCKED|会员级/);
    expect(() =>
      assertDecisionOutputSafe('{"treatment_member_keys":[]}', 'leak_field'),
    ).toThrow(/PII_LEAK_BLOCKED|会员级/);
    expect(() =>
      assertDecisionOutputSafe('联系手机 13800138000', 'leak_phone'),
    ).toThrow();

    expect(
      redactPiiText(`错误 mk_${'a1b2c3d4'.repeat(8)} 与 13912345678，保留 ${validDigest}`),
    ).toContain('[REDACTED_KEY]');
    expect(redactPiiText('联系 139-1234-5678')).toContain('[REDACTED_PHONE]');
    expect(redactPiiText(`摘要 ${validDigest}`)).toContain(validDigest);

    expect(() =>
      resolveLocalLoginAccount(() => {
        throw new Error('os failure');
      }),
    ).toThrow(expect.objectContaining({ code: 'APPROVER_ACCOUNT_UNAVAILABLE' }));

    await expect(
      createRecallDecisionServer({ env: { [RUNTIME_DB_PATH_ENV]: dbPath, [DECISION_PORT_ENV]: '99999' } }),
    ).rejects.toThrow(/99999/);
    await expect(
      createRecallDecisionServer({
        env: { [RUNTIME_DB_PATH_ENV]: dbPath, [DECISION_TICKET_TTL_ENV]: '-5' },
        port: 0,
      }),
    ).rejects.toThrow(/-5/);
    await expect(
      createRecallDecisionServer({ env: { [RUNTIME_DB_PATH_ENV]: dbPath }, port: -1 }),
    ).rejects.toThrow(/-1/);
    await expect(
      createRecallDecisionServer({ env: { [RUNTIME_DB_PATH_ENV]: dbPath }, port: 0, ticketTtlSeconds: 0 }),
    ).rejects.toThrow(/正数/);

    const draft = createDraftBatch('r3-edge-seed');
    const decisionSrv = await createRecallDecisionServer({
      env: { [RUNTIME_DB_PATH_ENV]: dbPath },
      port: 0,
      now: nowFn,
      resolveApprover: () => 'huangbo-local',
    });
    try {
      const health = await fetch(`${decisionSrv.baseUrl}/health`);
      expect(health.status).toBe(200);
      const healthBody = (await health.json()) as {
        ok: boolean;
        service: string;
        host: string;
        delivery_dir_configured: boolean;
        reports_enabled: boolean;
      };
      expect(healthBody).toEqual({
        ok: true,
        service: 'ao-recall-decision',
        host: '127.0.0.1',
        delivery_dir_configured: false,
        reports_enabled: false,
      });

      const notFoundApi = await fetch(`${decisionSrv.baseUrl}/unknown-route`);
      expect(notFoundApi.status).toBe(404);

      const missingPost = await fetch(`${decisionSrv.baseUrl}/api/decisions/TKT-NO-SUCH/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
        body: JSON.stringify({ decision: 'approved', expected_summary_digest: validDigest }),
      });
      expect(missingPost.status).toBe(404);

      const badCt = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain', Origin: decisionSrv.baseUrl },
          body: '{}',
        },
      );
      expect(badCt.status).toBe(400);

      const badJson = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: '{broken',
        },
      );
      expect(badJson.status).toBe(400);

      const arrayJson = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: '[]',
        },
      );
      expect(arrayJson.status).toBe(400);

      const badDecision = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({ decision: 'skip', expected_summary_digest: draft.summary_digest }),
        },
      );
      expect(badDecision.status).toBe(400);

      const missingDigest = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({ decision: 'approved' }),
        },
      );
      expect(missingDigest.status).toBe(400);

      const wrongDigest = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({ decision: 'approved', expected_summary_digest: 'b'.repeat(64) }),
        },
      );
      expect(wrongDigest.status).toBe(409);

      // 两次 close() 幂等
      await decisionSrv.close();
      await decisionSrv.close();
    } finally {
      await decisionSrv.close();
    }
  });

  it('覆盖 Round 1 复核加固项：畸形 URI、Host 校验、>16KB 请求体、合规环境变量、OS 默认账户与全分支视图渲染', async () => {
    // 1. OS 默认登录账户（不传 customResolver）
    expect(resolveLocalLoginAccount().length).toBeGreaterThan(0);

    // 2. SYNTHETIC_MEMBER_RE / redactPiiText 扩展而不误伤 SNAP-SYN-RECALL
    expect(() =>
      assertDecisionOutputSafe('快照 SNAP-SYN-RECALL-2026-11 与 门店 SHOP-SYN-KM-01', 'safe_snap'),
    ).not.toThrow();
    expect(() => assertDecisionOutputSafe('泄漏 SYN-R4-001 会员键', 'leak_syn')).toThrow(
      /PII_LEAK_BLOCKED|会员级/,
    );
    expect(redactPiiText('异常 SYN-R3-999 与 "treatment_member_keys":[1]')).toBe(
      '异常 [REDACTED_KEY] 与 "[REDACTED_FIELD]":[1]',
    );

    // 3. 视图模型与渲染全分支（空 store_cards、低样本 no_lift、upstream_ref=null、batch.status 兜底、clientConfigJson 转义）
    const store = openRecallStore(dbPath);
    const draft = createDraftBatch('r3-render-branches');
    const storedDraft = store.getBatch(draft.batch_id) as StoredBatchRecord;
    store.close();

    const lowSampleBatch: StoredBatchRecord = {
      ...storedDraft,
      status: 'approved',
      upstream_ref: null,
      work_orders: [
        {
          code: 'RC-2611-00099',
          store_code: 'SHOP-SYN-KM-01',
          status: 'draft',
          treatment_count: 2,
        },
      ],
      strata: storedDraft.strata.map((s) => ({ ...s, no_lift: true })),
    };
    const approvedFallbackVm = buildDecisionViewModel({
      ticket: `${storedDraft.approval_ticket}&<>`,
      batch: lowSampleBatch,
      approval: null,
      nowMs: currentNowMs,
      ttlSeconds: 900,
      approverHint: 'local-op',
    });
    expect(approvedFallbackVm.ticket_state).toBe('approved');
    expect(approvedFallbackVm.low_sample_strata_count).toBe(storedDraft.strata.length);
    const lowSampleHtml = renderDecisionPageHtml(approvedFallbackVm);
    expect(lowSampleHtml).toContain('独立发单（未关联交接任务）');
    expect(lowSampleHtml).toContain('含低样本分层（不足 5 人）');
    expect(lowSampleHtml).toContain('\\u003c\\u003e');
    expect(lowSampleHtml).toContain('\\u0026');

    const rejectedFallbackVm = buildDecisionViewModel({
      ticket: storedDraft.approval_ticket,
      batch: { ...storedDraft, status: 'rejected', work_orders: [] },
      approval: null,
      nowMs: currentNowMs,
      ttlSeconds: 900,
      approverHint: 'local-op',
    });
    expect(rejectedFallbackVm.ticket_state).toBe('rejected');
    expect(renderDecisionPageHtml(rejectedFallbackVm)).toContain('暂无可展示的门店工单');

    // renderDecisionPageHtml 对缺省可空字段保持零报错渲染
    const nullFieldsHtml = renderDecisionPageHtml({
      ...rejectedFallbackVm,
      ticket_state: 'pending',
      state_reason: null,
      batch_id: null,
      run_id: null,
      snapshot_id: null,
      stat_month: null,
      expires_at: null,
      summary_digest: null,
      params_digest: null,
      dda_contract_version: null,
      doa_contract_version: null,
      ao_rule_version: null,
      approver_hint: null,
    });
    expect(nullFieldsHtml).toContain('发单终审 · 票据不可用');
    expect(
      renderDecisionPageHtml({
        ...rejectedFallbackVm,
        ticket_state: 'invalid',
        state_reason: null,
      }),
    ).toContain('未找到票据对应批次');
    expect(
      renderDecisionPageHtml({
        ...rejectedFallbackVm,
        ticket_state: 'expired',
        state_reason: null,
      }),
    ).toContain('签核结果 · 票据已过期');

    // 4. 合法环境变量端口/TTL + 畸形 URI + 404 JSON + >16KB + 非回环 Host 403
    const decisionSrv = await createRecallDecisionServer({
      env: {
        [RUNTIME_DB_PATH_ENV]: dbPath,
        [DECISION_PORT_ENV]: '0',
        [DECISION_TICKET_TTL_ENV]: '900',
      },
      now: nowFn,
      resolveApprover: () => 'huangbo-local',
    });
    try {
      expect((await fetch(`${decisionSrv.baseUrl}/api/decisions/TKT-MISSING`)).status).toBe(404);
      expect((await fetch(`${decisionSrv.baseUrl}/decisions/%ZZ`)).status).toBe(404);
      expect((await fetch(`${decisionSrv.baseUrl}/api/decisions/%ZZ`)).status).toBe(400);
      expect(
        (
          await fetch(`${decisionSrv.baseUrl}/api/decisions/%E0%A4%A/decide`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
            body: '{}',
          })
        ).status,
      ).toBe(400);

      // >16KB body -> 400 PAYLOAD_TOO_LARGE
      const hugeResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${draft.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({ pad: 'x'.repeat(20_000) }),
        },
      );
      expect(hugeResp.status).toBe(400);
      expect(((await hugeResp.json()) as { error: { code: string } }).error.code).toBe(
        'PAYLOAD_TOO_LARGE',
      );

      // 非法 Host 头 -> 403 FORBIDDEN_HOST（防 DNS Rebinding）
      const badHost = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = httpRequest(
          {
            host: '127.0.0.1',
            port: decisionSrv.port,
            path: `/decisions/${draft.approval_ticket}`,
            method: 'GET',
            headers: { Host: 'evil.example:18799' },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () =>
              resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }),
            );
          },
        );
        req.on('error', reject);
        req.end();
      });
      expect(badHost.status).toBe(403);
      expect(badHost.body).toContain('FORBIDDEN_HOST');
    } finally {
      await decisionSrv.close();
    }
  });

  it('Issue #57：GET /reports/:filename 仅服务隔离交付目录内安全 .html 报告，拦截路径穿越、符号链接越界与 PII', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-decision-reports-'));
    const deliveryDir = join(dir, 'delivery');
    const outsideDir = join(dir, 'outside');
    mkdirSync(deliveryDir, { recursive: true });
    mkdirSync(outsideDir, { recursive: true });

    const safeHtml = '<!DOCTYPE html><html lang="zh-CN"><body><h1>老客召回经营报告</h1></body></html>';
    const piiHtml = '<!DOCTYPE html><html><body>联系 13800138000</body></html>';
    const secretHtml = '<!DOCTYPE html><html><body>outside secret</body></html>';
    writeFileSync(join(deliveryDir, 'RPT-SYN-01-diagnosis-report.html'), safeHtml, 'utf8');
    writeFileSync(join(deliveryDir, 'BAD-PII-report.html'), piiHtml, 'utf8');
    writeFileSync(join(deliveryDir, 'notes.md'), '# markdown', 'utf8');
    writeFileSync(join(outsideDir, 'escape.html'), secretHtml, 'utf8');
    symlinkSync(join(outsideDir, 'escape.html'), join(deliveryDir, 'escape-link.html'));

    const srv = await createRecallDecisionServer({
      env: { [RUNTIME_DB_PATH_ENV]: dbPath, AO_RECALL_DELIVERY_DIR: deliveryDir },
      port: 0,
      now: nowFn,
      resolveApprover: () => 'huangbo-local',
    });

    try {
      const okRes = await fetch(`${srv.baseUrl}/reports/RPT-SYN-01-diagnosis-report.html`);
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('content-type')).toContain('text/html');
      expect(okRes.headers.get('content-security-policy')).toContain("script-src 'none'");
      expect(await okRes.text()).toContain('老客召回经营报告');

      expect((await fetch(`${srv.baseUrl}/reports/MISSING.html`)).status).toBe(404);
      expect((await fetch(`${srv.baseUrl}/reports/notes.md`)).status).toBe(400);
      expect((await fetch(`${srv.baseUrl}/reports/..%2Fescape.html`)).status).toBe(400);
      expect((await fetch(`${srv.baseUrl}/reports/escape-link.html`)).status).toBe(403);
      expect((await fetch(`${srv.baseUrl}/reports/BAD-PII-report.html`)).status).toBe(500);
    } finally {
      await srv.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('C1：GET /health 向后兼容返回 delivery_dir_configured 与 reports_enabled（不暴露路径或 PII）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-decision-health-'));
    const existingDir = join(dir, 'delivery');
    const missingDir = join(dir, 'missing');
    const fileAsDir = join(dir, 'not-a-dir.txt');
    mkdirSync(existingDir, { recursive: true });
    writeFileSync(fileAsDir, 'plain file', 'utf8');

    const cases = [
      { deliveryDir: undefined, configured: false, enabled: false },
      { deliveryDir: '   ', configured: false, enabled: false },
      { deliveryDir: missingDir, configured: true, enabled: false },
      { deliveryDir: fileAsDir, configured: true, enabled: false },
      { deliveryDir: existingDir, configured: true, enabled: true },
    ];

    try {
      for (const item of cases) {
        const srv = await createRecallDecisionServer({
          env: {
            [RUNTIME_DB_PATH_ENV]: dbPath,
            ...(item.deliveryDir === undefined ? {} : { AO_RECALL_DELIVERY_DIR: item.deliveryDir }),
          },
          port: 0,
          now: nowFn,
          resolveApprover: () => 'local-operator',
        });
        try {
          const res = await fetch(`${srv.baseUrl}/health`);
          expect(res.status).toBe(200);
          const raw = await res.text();
          expect(raw).not.toContain(dir);
          expect(JSON.parse(raw)).toEqual({
            ok: true,
            service: 'ao-recall-decision',
            host: '127.0.0.1',
            delivery_dir_configured: item.configured,
            reports_enabled: item.enabled,
          });
        } finally {
          await srv.close();
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('只读报告预览模式：仅健康与报告读取，不挂载签核写路由且不打开/初始化业务库', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-decision-preview-'));
    const deliveryDir = join(dir, 'delivery');
    mkdirSync(deliveryDir, { recursive: true });
    writeFileSync(join(deliveryDir, 'sample-report.html'), '<!doctype html><html><body>preview ok</body></html>', 'utf8');
    const previewDbPath = join(dir, 'preview-db', 'nested', 'should-not-open.sqlite');
    const srv = await createRecallDecisionServer({
      readOnlyPreview: true,
      env: {
        [RUNTIME_DB_PATH_ENV]: previewDbPath,
        AO_RECALL_DELIVERY_DIR: deliveryDir,
      },
      port: 0,
      resolveApprover: () => {
        throw new Error('只读预览模式不得读取签核账户');
      },
    });
    try {
      const health = await fetch(`${srv.baseUrl}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({
        ok: true,
        service: 'ao-recall-decision',
        host: '127.0.0.1',
        read_only_preview: true,
        delivery_dir_configured: true,
        reports_enabled: true,
      });

      const report = await fetch(`${srv.baseUrl}/reports/sample-report.html`);
      expect(report.status).toBe(200);
      expect(report.headers.get('content-security-policy') ?? '').toMatch(/script-src 'none'/);
      expect(await report.text()).toContain('preview ok');

      const missingReport = await fetch(`${srv.baseUrl}/reports/missing-report.html`);
      expect(missingReport.status).toBe(404);

      const requests: readonly (readonly [string, string, string | undefined])[] = [
        ['GET', '/decisions/TKT-OLD-0001', undefined],
        ['GET', '/api/decisions/TKT-OLD-0001', undefined],
        ['POST', '/api/decisions/TKT-OLD-0001/decide', JSON.stringify({ decision: 'approved', expected_summary_digest: 'x', approver_id: 'spoof' })],
        ['POST', '/api/decisions/TKT-OLD-0001/decide', JSON.stringify({ decision: 'rejected', expected_summary_digest: 'x', reject_note: 'old' })],
        ['POST', '/reports/sample-report.html', '{}'],
        ['GET', '/anything-else', undefined],
      ];
      for (const [method, path, body] of requests) {
        const res = await fetch(`${srv.baseUrl}${path}`, {
          method,
          ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json', Origin: srv.baseUrl }, body }),
        });
        expect(res.status, `${method} ${path}`).toBe(404);
      }

      expect(existsSync(join(dir, 'preview-db'))).toBe(false);
      expect(existsSync(previewDbPath)).toBe(false);
      expect(existsSync(`${previewDbPath}-wal`)).toBe(false);
      expect(existsSync(`${previewDbPath}-journal`)).toBe(false);
    } finally {
      await srv.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('CLI 参数解析与只读预览入口：未知参数拒绝、预览须显式端口且不创建业务库', async () => {
    const { parseDecisionServerCliArgs, startRecallDecisionServerFromCli } = await import('./cli-start.js');
    expect(parseDecisionServerCliArgs([])).toEqual({ readOnlyPreview: false });
    expect(parseDecisionServerCliArgs(['--read-only-preview'])).toEqual({ readOnlyPreview: true });
    for (const bad of [['--read-only-preview=true'], ['--unknown'], ['--read-only-preview', '--x']]) {
      expect(() => parseDecisionServerCliArgs(bad), JSON.stringify(bad)).toThrow(/未知参数|DECISION_ARG_INVALID/);
    }
    const dir = mkdtempSync(join(tmpdir(), 'ao-decision-cli-'));
    const delivery = join(dir, 'delivery');
    mkdirSync(delivery, { recursive: true });
    writeFileSync(join(delivery, 'cli-preview.html'), '<!doctype html><html><body>cli preview</body></html>', 'utf8');
    const previewDbPath = join(dir, 'no-db', 'never.sqlite');
    await expect(createRecallDecisionServer({
      readOnlyPreview: true,
      env: { AO_RECALL_DELIVERY_DIR: delivery },
    })).rejects.toThrow(/DECISION_PORT_REQUIRED|显式指定/);
    const handle = await startRecallDecisionServerFromCli(['--read-only-preview'], {
      [RUNTIME_DB_PATH_ENV]: previewDbPath,
      AO_RECALL_DELIVERY_DIR: delivery,
      [DECISION_PORT_ENV]: '0',
    });
    try {
      const health = await fetch(`${handle.baseUrl}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ ok: true, read_only_preview: true, reports_enabled: true });
      const report = await fetch(`${handle.baseUrl}/reports/cli-preview.html`);
      expect(report.status).toBe(200);
      expect(await report.text()).toContain('cli preview');
      expect(existsSync(join(dir, 'no-db'))).toBe(false);
      expect(existsSync(previewDbPath)).toBe(false);
    } finally {
      await handle.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });


  it('002 合成批次决策必须重验当前资格：缺守卫/撤回/过期拒绝且不写库，有效注入批准', async () => {
    const binding: SyntheticRecallBinding = {
      synthetic_only: true,
      synthetic_run_id: 'SYN-UNIT-DECISION',
      fixture_manifest_sha256: 'a'.repeat(64),
      snapshot_id: 'SNAP-202611-002',
      snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: 'b'.repeat(64),
      consumption_contract_version: '1.3.1',
      consumption_contract_sha256: 'c'.repeat(64),
      processing_version: 'member-monthly-snapshot-v2',
      dka_tag: 'member-recall-2026.12.14',
      dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
      dka_anchors: ['12-01-04', '12-01-05', '12-01-06', '14-03'].map((entry_id) => ({
        entry_id, version: 'v0.2', role: 'domain', sha256: 'd'.repeat(64),
      })),
      doa_base_version: '0.2.0-draft',
      doa_monthly_version: '0.3.0-draft',
      doa_extension_sha256: 'e'.repeat(64),
      build_digest: 'f'.repeat(64),
      exclusion_policy_sha256: '1'.repeat(64),
      decisions_digest: '2'.repeat(64),
      allowed_actions: ['read', 'batch_preview', 'batch_issue', 'batch_export', 'decision_approve', 'decision_reject'],
      expires_at: '2027-12-14T00:00:00.000Z',
      revocation_state: 'active',
    };
    const snapshot: RecallSnapshotMeta = {
      snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
      coverage_min_month: '2024-01', coverage_max_month: '2026-11',
      dda_contract_version: '1.3.1', declared_gaps: ['coupon_redemption', 'inventory_availability'],
      synthetic_test_binding: binding,
    };
    const traceability = { ...TRACEABILITY, dda_snapshot_id: 'SNAP-202611-002', dda_contract_version: '1.3.1',
      doa_contract_version: '0.3.0-draft', synthetic_test_binding: binding };
    const members: readonly RecallMemberRecord[] = Array.from({ length: 10 }, (_, i) => ({
      member_key: `mk_${String(i).padStart(64, '0')}`,
      active_months: ['2025-01', '2026-01'],
      first_order_date: '2025-01-05',
      latest_store_code: 'SHOP-SYN-KM-01',
      reachable: true,
    }));
    const segments = [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2' as const, activity_tier: 'all' as const }];
    let currentBinding: SyntheticRecallBinding = binding;
    let draft: { batch_id: string; approval_ticket: string; summary_digest: string };
    const issueStore = openRecallStore(dbPath);
    try {
      const pv = previewRecallBatch({ snapshot, stat_month: '2026-10', seed: 'decision-synthetic', holdout_ratio: 0.2, segments, members }, { traceability, store: issueStore, now: nowFn });
      if (!pv.ok) throw new Error('preview failed');
      const iss = issueRecallBatch({ run_id: pv.data.run_id, gate_token: pv.data.gate_token, snapshot, stat_month: '2026-10', seed: 'decision-synthetic', holdout_ratio: 0.2, segments, members }, { traceability, store: issueStore, now: nowFn });
      if (!iss.ok) throw new Error('issue failed');
      draft = iss.data;
    } finally { issueStore.close(); }

    const env = { [RUNTIME_DB_PATH_ENV]: dbPath };
    const post = (baseUrl: string, outcome: 'approved' | 'rejected') => fetch(`${baseUrl}/api/decisions/${encodeURIComponent(draft.approval_ticket)}/decide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ decision: outcome, expected_summary_digest: draft.summary_digest, ...(outcome === 'rejected' ? { reject_note: 'synthetic reject' } : {}) }),
    });
    const noGuard = await createRecallDecisionServer({ env, port: 0, resolveApprover: () => 'local-operator', now: nowFn });
    try {
      const r = await post(noGuard.baseUrl, 'approved');
      expect(r.status).toBe(409);
      await r.text();
    } finally { await noGuard.close(); }

    const srv = await createRecallDecisionServer({
      env, port: 0, resolveApprover: () => 'local-operator', now: nowFn,
      qualificationProfileLoader: () => ({ syntheticTest: currentBinding }),
    });
    try {
      currentBinding = { ...binding, revocation_state: 'revoked' };
      const revokedGet = await fetch(`${srv.baseUrl}/api/decisions/${encodeURIComponent(draft.approval_ticket)}`);
      expect(revokedGet.status).toBe(409);
      await revokedGet.text();
      const revokedPost = await post(srv.baseUrl, 'approved');
      expect(revokedPost.status).toBe(409);
      await revokedPost.text();
      const revokedReject = await post(srv.baseUrl, 'rejected');
      expect(revokedReject.status).toBe(409);
      await revokedReject.text();
      currentBinding = { ...binding, expires_at: '2026-01-01T00:00:00.000Z' };
      const expiredPost = await post(srv.baseUrl, 'approved');
      expect(expiredPost.status).toBe(409);
      await expiredPost.text();

      const checkStore = openRecallStore(dbPath);
      try {
        expect(checkStore.getBatch(draft.batch_id)?.status).toBe('draft');
        expect(checkStore.getLatestApproval(draft.batch_id)).toBeNull();
      } finally { checkStore.close(); }

      currentBinding = binding;
      const approved = await post(srv.baseUrl, 'approved');
      expect(approved.status).toBe(200);
      const body = (await approved.json()) as { ok: boolean; approval?: { approver_id: string; status: string } };
      expect(body.ok).toBe(true);
      expect(body.approval?.status).toBe('approved');
      expect(body.approval?.approver_id).toBe('local-operator');
    } finally { await srv.close(); }
  });

  it('002 日常批次批准与导出遵守更早实际截止时刻（预览起算 gate_token.expires_at vs created_at + ttl），缺凭证记录 Fail-Closed', async () => {
    const dailyBinding: DailyRecallBinding = {
      binding_kind: 'daily_formal_v1',
      list_purpose: 'operational_candidate_list',
      grant_id: 'UNIT-DAILY-EXPIRY',
      issuer_id: 'dapm-g03-wb-01-002-daily',
      key_id: 'daily-002-e4b1e1edfff30f00',
      authority_ref: 'DAPM-UNIT',
      snapshot_id: 'SNAP-202611-002',
      snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: 'a'.repeat(64),
      consumption_contract_version: '1.3.1',
      consumption_contract_sha256: 'b'.repeat(64),
      processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-11',
      dda_manifest_sha256: 'c'.repeat(64),
      dka_tag: 'member-recall-2026.12.14',
      dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
      dka_anchors: ['12-01-04', '12-01-05', '12-01-06', '14-03'].map((entry_id) => ({
        entry_id, version: 'v0.2', role: 'domain', sha256: 'd'.repeat(64),
      })),
      doa_base_version: '0.2.0-draft',
      doa_monthly_version: '0.3.0-draft',
      doa_base_sha256: 'e'.repeat(64),
      doa_extension_sha256: 'f'.repeat(64),
      doa_shape_sha256: '1'.repeat(64),
      doa_lock_sha256: '2'.repeat(64),
      candidate_manifest_sha256: '3'.repeat(64),
      release_manifest_sha256: '4'.repeat(64),
      release_sha256_file_digest: '5'.repeat(64),
      release_lock_sha256: '6'.repeat(64),
      build_digest: '7'.repeat(64),
      config_sha256: '8'.repeat(64),
      runtime_db_path_sha256: '9'.repeat(64),
      allowed_store_codes: ['SHOP-SYN-KM-01'],
      allowed_actions: ['read', 'batch_preview', 'batch_issue', 'batch_export', 'decision_approve', 'decision_reject'],
      allowed_tools: ['ao_recall_issue_batch'],
      exclusion_source_sha256: 'a'.repeat(64),
      exclusion_decisions_digest: 'b'.repeat(64),
      valid_from: '2026-12-01T00:00:00.000Z',
      expires_exclusive: '2027-12-14T00:00:00.000Z',
      revocation_state: 'active',
    };
    const snapshot: RecallSnapshotMeta = {
      snapshot_id: 'SNAP-202611-002',
      published: true,
      quality_passed: true,
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-11',
      dda_contract_version: '1.3.1',
      declared_gaps: ['coupon_redemption'],
      daily_binding: dailyBinding,
    };
    const traceability = {
      ...TRACEABILITY,
      dda_snapshot_id: 'SNAP-202611-002',
      dda_contract_version: '1.3.1',
      doa_contract_version: '0.3.0-draft',
      daily_binding: dailyBinding,
    };
    const members: readonly RecallMemberRecord[] = Array.from({ length: 10 }, (_, i) => ({
      member_key: `mk_${String(i).padStart(64, '0')}`,
      active_months: ['2025-01', '2026-01'],
      first_order_date: '2025-01-05',
      latest_store_code: 'SHOP-SYN-KM-01',
      reachable: true,
    }));
    const segments = [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2' as const, activity_tier: 'all' as const }];

    const baseMs = Date.parse('2026-12-15T12:00:00.000Z');
    currentNowMs = baseMs; // t=0 preview (gate TTL 900s -> t+15m)
    let draft: { batch_id: string; summary_digest: string; gate_expires_at: string };
    const issueStore = openRecallStore(dbPath);
    try {
      const pv = previewRecallBatch(
        { snapshot, stat_month: '2026-10', seed: 'daily-expiry-seed', holdout_ratio: 0.2, segments, members },
        { traceability, store: issueStore, now: nowFn },
      );
      if (!pv.ok) throw new Error('preview failed');
      currentNowMs = baseMs + 60_000; // t=1m issue (ticket TTL 1800s -> t+31m)
      const iss = issueRecallBatch(
        { run_id: pv.data.run_id, gate_token: pv.data.gate_token, snapshot, stat_month: '2026-10', seed: 'daily-expiry-seed', holdout_ratio: 0.2, segments, members },
        { traceability, store: issueStore, now: nowFn },
      );
      if (!iss.ok) throw new Error('issue failed');
      draft = { batch_id: iss.data.batch_id, summary_digest: iss.data.summary_digest, gate_expires_at: pv.data.expires_at };
    } finally {
      issueStore.close();
    }

    const srv = await createRecallDecisionServer({
      env: { [RUNTIME_DB_PATH_ENV]: dbPath },
      port: 0,
      ticketTtlSeconds: 1800,
      resolveApprover: () => 'local-operator',
      now: nowFn,
      qualificationProfileLoader: () => ({ dailyGrant: dailyBinding }),
    });
    try {
      // t=20m: gate_token 已于 t+15m 过期，但 created_at + 1800s 尚未到 -> 必须拒绝（410）
      currentNowMs = baseMs + 20 * 60_000;
      const pageResp = await fetch(`${srv.baseUrl}/batches/${encodeURIComponent(draft.batch_id)}`);
      expect(pageResp.status).toBe(410);
      const html = await pageResp.text();
      expect(html).not.toContain('id="btn-approve"');
      expect(html).toContain(draft.gate_expires_at);
      expect(html).toContain('已完整保全');
      expect(html).toContain('重新预览无法恢复旧批次');

      const postResp = await fetch(`${srv.baseUrl}/api/batches/${encodeURIComponent(draft.batch_id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: srv.baseUrl },
        body: JSON.stringify({ decision: 'approved', expected_summary_digest: draft.summary_digest }),
      });
      expect(postResp.status).toBe(410);
      const errJson = (await postResp.json()) as { error: { code: string; message: string } };
      expect(errJson.error.code).toBe('TICKET_EXPIRED');
      expect(errJson.error.message).toContain('重新预览无法恢复旧批次');

      // 验证缺 gate_token 记录时即使在有效期内也 Fail-Closed
      const checkStore = openRecallStore(dbPath);
      const stored = checkStore.getBatch(draft.batch_id)!;
      checkStore.close();
      currentNowMs = baseMs + 2 * 60_000;
      const missingVm = buildDecisionViewModel({
        ticket: draft.batch_id,
        batch: stored,
        approval: null,
        nowMs: currentNowMs,
        ttlSeconds: 1800,
        approverHint: 'local-operator',
        gateExpiresAt: null,
      });
      expect(missingVm.ticket_state).toBe('expired');
      expect(missingVm.state_reason).toContain('缺少可核验的预览凭证记录');

      // 验证 ticketTtlSeconds 短于 gate_token TTL 时同样遵守更早截止时刻
      const shorterTicketVm = buildDecisionViewModel({
        ticket: draft.batch_id,
        batch: stored,
        approval: null,
        nowMs: baseMs + 5 * 60_000,
        ttlSeconds: 120,
        approverHint: 'local-operator',
        gateExpiresAt: draft.gate_expires_at,
      });
      expect(shorterTicketVm.ticket_state).toBe('expired');
      expect(shorterTicketVm.expires_at).toBe(new Date(baseMs + 60_000 + 120_000).toISOString());

      // 验证已批准后：有效期内与过期后均不承诺可导出、不建议重新预览恢复旧批次
      currentNowMs = baseMs + 5 * 60_000;
      const approveResp = await fetch(`${srv.baseUrl}/api/batches/${encodeURIComponent(draft.batch_id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: srv.baseUrl },
        body: JSON.stringify({ decision: 'approved', expected_summary_digest: draft.summary_digest }),
      });
      expect(approveResp.status).toBe(200);
      const approveBody = (await approveResp.json()) as { next_step: string };
      expect(approveBody.next_step).not.toContain('可返回对话继续执行受控本机导出');
      expect(approveBody.next_step).toContain('不承诺可交付');
      expect(approveBody.next_step).toContain('重新预览无法恢复旧批次');

      const inWindowHtml = await (await fetch(`${srv.baseUrl}/batches/${encodeURIComponent(draft.batch_id)}`)).text();
      expect(inWindowHtml).not.toContain('可继续执行受控导出');
      expect(inWindowHtml).toContain('不承诺可交付');

      currentNowMs = baseMs + 20 * 60_000;
      const postExpiryHtml = await (await fetch(`${srv.baseUrl}/batches/${encodeURIComponent(draft.batch_id)}`)).text();
      expect(postExpiryHtml).not.toContain('可继续执行受控导出');
      expect(postExpiryHtml).toContain('不承诺可导出交付');
      expect(postExpiryHtml).toContain('重新预览无法恢复旧批次');
    } finally {
      await srv.close();
    }
  });
});
