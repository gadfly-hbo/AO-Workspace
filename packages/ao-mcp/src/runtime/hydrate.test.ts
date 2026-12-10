import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AO_RULE_VERSION,
  M7KernelError,
  RUNTIME_DB_PATH_ENV,
  auditChannelTransferAndEval,
  checkAudienceAndPls,
  draftAndApproveE0,
  evalMapAndPush,
  issueContentWorkorder,
  optimizeAssortment,
  predictChannelAllocation,
  reviewE1AndExportProposal,
} from '@ao/core';
import type {
  AoEnvelope,
  M1Assessment,
  M2ApprovalResult,
  M3Evaluation,
  M4Plan,
  M5WorkOrder,
  M6Review,
  M7AllocationPlan,
  M7AuditActionInput,
  M7AuditActionOutput,
  M7ExportDeviationInput,
  M7ExternalPortraitProvider,
  M7InferenceRequest,
  RuntimeStore,
} from '@ao/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSyntheticRuntimeBundleSource } from './bundles.js';
import {
  buildRuntimeTraceability,
  createRuntimeIdGenerators,
  openSharedRuntimeStore,
} from './deps.js';
import {
  RuntimeToolError,
  hydrateM1Input,
  hydrateM2Input,
  hydrateM3Input,
  hydrateM4Input,
  hydrateM5Input,
  hydrateM6Input,
  hydrateM7AuditInput,
  hydrateM7PredictInput,
} from './hydrate.js';

/**
 * 本轮核心正确性证明：以规范合成 ID 经 hydration 组装内核输入，
 * 调用真实 `@ao/core` 内核并复现 MOCK 夹具的 `expected` 结论。
 * 期望值在测试内按夹具原文重写（不导入夹具）。
 */
const NOW = '2026-12-07T08:00:00.000Z';
const fixedNow = (): Date => new Date(NOW);
const MODEL_VERSION = 'ao-external-portrait-SYN-v0.1.0';

const M4_CANDIDATE_IDS = [
  'PROD-SYN-26Q4-101',
  'PROD-SYN-26Q4-102',
  'PROD-SYN-26Q4-103',
  'PROD-SYN-26Q4-104',
  'PROD-SYN-26Q4-105',
  'PROD-SYN-26Q4-106',
  'PROD-SYN-26Q4-107',
  'PROD-SYN-26Q4-108',
  'PROD-SYN-26Q4-109',
  'PROD-SYN-26Q4-110',
  'PROD-SYN-26Q4-111',
  'PROD-SYN-26Q4-112',
  'PROD-SYN-26Q4-113',
  'PROD-SYN-26Q4-114',
  'PROD-SYN-26Q4-115',
  'PROD-SYN-26Q4-116',
  'PROD-SYN-26Q4-117',
  'PROD-SYN-26Q4-118',
  'PROD-SYN-26Q4-119',
  'PROD-SYN-26Q4-120',
  'PROD-SYN-26Q4-121',
  'PROD-SYN-26Q4-122',
  'PROD-SYN-26Q4-123',
  'PROD-SYN-26Q4-124',
] as const;

const source = createSyntheticRuntimeBundleSource();

let root: string;
let store: RuntimeStore;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-b1-hydrate-'));
  store = openSharedRuntimeStore(
    { [RUNTIME_DB_PATH_ENV]: join(root, 'runtime', 'runtime.db') },
    { extraRepoRoots: [], now: fixedNow },
  );
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

function expectRuntimeError(fn: () => unknown, code: RuntimeToolError['code']): RuntimeToolError {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(RuntimeToolError);
  expect((caught as RuntimeToolError).code).toBe(code);
  return caught as RuntimeToolError;
}

function successData<T>(envelope: AoEnvelope<unknown>): T {
  expect(envelope.ok).toBe(true);
  return envelope.data as T;
}

function failureData(envelope: AoEnvelope<unknown>): Readonly<Record<string, unknown>> {
  expect(envelope.ok).toBe(false);
  return (envelope.data ?? {}) as Readonly<Record<string, unknown>>;
}

const CLEAN_DRAFT = {
  physical_inference:
    '合成·依据客观属性 F 推断：短款直筒版型配合高密防风面料，适合通勤叠穿场景；未编造任何质检数值。',
  continuation_proof:
    '合成·延续款 PTN-SYN-25Q4-017 历史评价中的「轻量不压身」被买家反复提及，可作延续款自证。',
  live_demo_checklist: [
    '合成·直播现场称重展示轻量',
    '合成·泼水演示三防效果',
    '合成·内搭大衣演示叠穿',
  ],
} as const;

describe('hydration × 真实内核：M1 人群安检与 PLS（MOCK-01）', () => {
  it('SHOP-SYN-KM-01 → full，四绿灯、进入 M3、输出 PLS 编码与融合分', () => {
    const input = hydrateM1Input(
      {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        view_mode: 'sensitive',
        persist_snapshot: true,
      },
      source,
    );
    const envelope = checkAudienceAndPls(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextAssessmentId: () => 'ASSESS-SYN-0001',
    });
    const assessment = successData<M1Assessment>(envelope);
    expect(assessment.gate_status).toBe('full');
    expect(assessment.allow_enter_m3).toBe(true);
    expect(assessment.platform_lights).toEqual({
      age_light: 'green',
      sex_light: 'green',
      ios_light: 'green',
      province_light: 'green',
    });
    expect(assessment.warning_codes).toEqual([]);
    expect(assessment.cross_platform_scores).not.toBeNull();
    expect(assessment.pls_code).toMatch(/^P\[[^\]]+\]×L\[[^\]]+\]×S\[[^\]]+\]$/);
    expect(store.list('ao_pls_assessment_snapshot')).toHaveLength(1);
  });

  it('ACC-SYN-DY-003 → 失败信封 PROXY_SCORE_DISABLED，cross_platform_scores 严格为 null', () => {
    const input = hydrateM1Input(
      { entity_type: 'channel_account', entity_id: 'ACC-SYN-DY-003' },
      source,
    );
    const envelope = checkAudienceAndPls(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextAssessmentId: () => 'ASSESS-SYN-0002',
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('proxy 必须是失败信封');
    expect(envelope.error.code).toBe('PROXY_SCORE_DISABLED');
    const data = envelope.data as M1Assessment;
    expect(data.gate_status).toBe('proxy');
    expect(data.allow_enter_m3).toBe(true);
    expect(data.cross_platform_scores).toBeNull();
    expect(data.pls_code).toBeNull();
    expect(data.platform_lights).toEqual({
      age_light: 'na',
      sex_light: 'na',
      ios_light: 'na',
      province_light: 'na',
    });
  });

  it('SHOP-SYN-GZ-04 → 失败信封 UNSUPPORTED_ENTITY，阻断进入 M3', () => {
    const input = hydrateM1Input({ entity_type: 'shop', entity_id: 'SHOP-SYN-GZ-04' }, source);
    const envelope = checkAudienceAndPls(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextAssessmentId: () => 'ASSESS-SYN-0003',
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('unsupported 必须是失败信封');
    expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    const data = envelope.data as M1Assessment;
    expect(data.gate_status).toBe('unsupported');
    expect(data.allow_enter_m3).toBe(false);
    expect(data.platform_lights).toEqual({
      age_light: 'red',
      sex_light: 'red',
      ios_light: 'green',
      province_light: 'red',
    });
    expect(data.cross_platform_scores).toBeNull();
  });

  it('SHOP-SYN-SZ-05（只有库存无画像）→ RUNTIME_ENTITY_NOT_FOUND，零落盘', () => {
    expectRuntimeError(
      () => hydrateM1Input({ entity_type: 'shop', entity_id: 'SHOP-SYN-SZ-05' }, source),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
  });

  it('compare_entity_ids 非空时明确拒绝（内核无对比入参，不静默丢弃请求）', () => {
    const error = expectRuntimeError(
      () =>
        hydrateM1Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            compare_entity_ids: ['SHOP-SYN-CD-02'],
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(error.message).toContain('compare_entity_ids');
  });
});

async function seedApprovedE0(): Promise<string> {
  const ids = createRuntimeIdGenerators();
  const draftInput = hydrateM2Input(
    {
      action: 'save_draft',
      product_id: 'PROD-SYN-26Q4-001',
      draft_payload: CLEAN_DRAFT,
    },
    source,
  );
  const drafted = draftAndApproveE0(draftInput, {
    traceability: buildRuntimeTraceability(),
    store,
    now: fixedNow,
    nextApprovalId: ids.nextApprovalId,
  });
  const approvalId = successData<M2ApprovalResult>(drafted).approval_id;
  const approveInput = hydrateM2Input(
    {
      action: 'approve',
      product_id: 'PROD-SYN-26Q4-001',
      approval_id: approvalId,
      reviewer_id: 'SYN-REVIEWER-01',
      review_note: '合成·审核通过',
    },
    source,
  );
  const approved = draftAndApproveE0(approveInput, {
    traceability: buildRuntimeTraceability(),
    store,
    now: fixedNow,
    nextApprovalId: ids.nextApprovalId,
  });
  const result = successData<M2ApprovalResult>(approved);
  expect(result.approval_status).toBe('approved');
  return approvalId;
}

describe('hydration × 真实内核：M2 E0 草稿与人工审批（MOCK-02）', () => {
  it('save_draft → ai_draft + V1_E0_ONLY，反编造校验通过', () => {
    const input = hydrateM2Input(
      { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
      source,
    );
    const envelope = draftAndApproveE0(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextApprovalId: () => 'APPR-SYN-E0-26Q4-000',
    });
    const result = successData<M2ApprovalResult>(envelope);
    expect(result).toMatchObject({
      approval_id: 'APPR-SYN-E0-26Q4-000',
      product_id: 'PROD-SYN-26Q4-001',
      approval_status: 'ai_draft',
      badge_stage: 'V1_E0_ONLY',
      evidence_track: 'E0',
      fabrication_check_passed: true,
      fabrication_violations: [],
    });
    expect(store.list('ao_e0_ai_draft_approval')).toHaveLength(1);
  });

  it('显式 approve + reviewer_id → approved；编造质检数值的草案被反编造校验拦下', () => {
    const ids = createRuntimeIdGenerators();
    const draftInput = hydrateM2Input(
      { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
      source,
    );
    const drafted = successData<M2ApprovalResult>(
      draftAndApproveE0(draftInput, {
        traceability: buildRuntimeTraceability(),
        store,
        now: fixedNow,
        nextApprovalId: ids.nextApprovalId,
      }),
    );
    const approveInput = hydrateM2Input(
      {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: drafted.approval_id,
        reviewer_id: 'SYN-REVIEWER-01',
      },
      source,
    );
    const approved = successData<M2ApprovalResult>(
      draftAndApproveE0(approveInput, {
        traceability: buildRuntimeTraceability(),
        store,
        now: fixedNow,
        nextApprovalId: ids.nextApprovalId,
      }),
    );
    expect(approved.approval_status).toBe('approved');
    expect(approved.approval_id).toBe(drafted.approval_id);

    const fabricated = hydrateM2Input(
      {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-001',
        draft_payload: {
          physical_inference: '合成·第三方检测报告显示静水压 5000 毫米水柱，大牌同源。',
          live_demo_checklist: ['合成·现场演示'],
        },
      },
      source,
    );
    const blocked = draftAndApproveE0(fabricated, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextApprovalId: () => 'APPR-SYN-E0-26Q4-777',
    });
    const blockedData = successData<M2ApprovalResult>(blocked);
    expect(blockedData.fabrication_check_passed).toBe(false);
    expect(blockedData.fabrication_violations.length).toBeGreaterThan(0);
  });

  it('approve / reject 缺少 approval_id 或 reviewer_id → RUNTIME_INPUT_INVALID，零写入', () => {
    expectRuntimeError(
      () =>
        hydrateM2Input(
          { action: 'approve', product_id: 'PROD-SYN-26Q4-001', reviewer_id: 'SYN-REVIEWER-01' },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM2Input(
          {
            action: 'reject',
            product_id: 'PROD-SYN-26Q4-001',
            approval_id: 'APPR-SYN-E0-26Q4-000',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
  });

  it('未知商品 → RUNTIME_ENTITY_NOT_FOUND；SKC 与合成商品不一致 → 同样拒绝', () => {
    expectRuntimeError(
      () =>
        hydrateM2Input(
          { action: 'save_draft', product_id: 'PROD-SYN-26Q4-999', draft_payload: CLEAN_DRAFT },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM2Input(
          {
            action: 'save_draft',
            product_id: 'PROD-SYN-26Q4-001',
            skc_id: 'SKC-SYN-WRONG-000',
            draft_payload: CLEAN_DRAFT,
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
  });
});

describe('hydration × 真实内核：M3 双向 MAP 评估（MOCK-03）', () => {
  it('CASE-SYN-M3-01（KM × 011，券后 0.82 推 M4）→ Q1 / 断码预警 / 成功推送', () => {
    const input = hydrateM3Input(
      {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        proposed_discount: 0.82,
        push_target: 'M4',
      },
      source,
    );
    const envelope = evalMapAndPush(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextOverrideId: () => 'OVR-SYN-0001',
    });
    const evaluation = successData<M3Evaluation>(envelope);
    expect(evaluation).toMatchObject({
      quadrant: 'Q1',
      feature_scope_used: 'post_launch_full',
      discount_floor_applied: 0.7,
      size_warning: true,
      pushed: true,
      override_audit_id: null,
    });
  });

  it('CASE-SYN-M3-02（012 未上市 × 0.65）→ DISCOUNT_BELOW_70，不推送且只读 F', () => {
    const input = hydrateM3Input(
      {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-012',
        proposed_discount: 0.65,
        push_target: 'M4',
      },
      source,
    );
    const envelope = evalMapAndPush(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('低于 7 折必须是失败信封');
    expect(envelope.error.code).toBe('DISCOUNT_BELOW_70');
    const data = failureData(envelope);
    expect(data['feature_scope_used']).toBe('pre_launch_f_only');
    expect(data['pushed']).toBe(false);
    expect(data['discount_floor_applied']).toBe(0.7);
  });

  it('CASE-SYN-M3-05（GZ-04 unsupported × 011）→ UNSUPPORTED_ENTITY，不输出任何分数', () => {
    const input = hydrateM3Input(
      {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-GZ-04',
        product_id: 'PROD-SYN-26Q4-011',
        push_target: 'none',
      },
      source,
    );
    const envelope = evalMapAndPush(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('unsupported 实体必须是失败信封');
    expect(envelope.error.code).toBe('UNSUPPORTED_ENTITY');
    expect(JSON.stringify(envelope.data)).not.toMatch(/m_score|a_score|quadrant|breakdown/);
  });

  it('未知商品 / 未知实体 → RUNTIME_ENTITY_NOT_FOUND；过短 Q4 放行理由 → RUNTIME_INPUT_INVALID', () => {
    expectRuntimeError(
      () =>
        hydrateM3Input(
          {
            direction: 'person_to_product',
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            product_id: 'PROD-SYN-26Q4-099',
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM3Input(
          {
            direction: 'person_to_product',
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-CD-02',
            product_id: 'PROD-SYN-26Q4-011',
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM3Input(
          {
            direction: 'product_to_person',
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            product_id: 'PROD-SYN-26Q4-014',
            push_target: 'M5',
            q4_override_reason: '太短',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });
});

describe('hydration × 真实内核：M4 货盘体检与排品（MOCK-04）', () => {
  it('24 款候选 K=16 自动踢出主推断码与 Q4 并补位，最终三灯全灭', () => {
    const input = hydrateM4Input(
      {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        scene: 'store_normal',
        target_slots_k: 16,
        candidate_product_ids: [...M4_CANDIDATE_IDS],
        auto_replace_risks: true,
      },
      source,
    );
    const envelope = optimizeAssortment(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextPlanId: () => 'PLAN-SYN-0001',
    });
    const plan = successData<M4Plan>(envelope);
    expect(plan.selected_count).toBe(16);
    expect(plan.unfilled_slots).toBe(0);
    expect(plan.kicked_and_replaced.map((item) => item.kicked_product_id)).toEqual([
      'PROD-SYN-26Q4-101',
      'PROD-SYN-26Q4-102',
      'PROD-SYN-26Q4-123',
      'PROD-SYN-26Q4-124',
    ]);
    expect(plan.risk_lights).toEqual({
      q4_overflow: false,
      zero_review_overflow: false,
      size_shortage_detected: false,
    });
    expect(plan.quadrant_mix).toEqual({
      Q1: 0.375,
      Q2_icebreak: 0.3125,
      Q2_scale: 0,
      Q3: 0.3125,
      Q4: 0,
    });
    expect(store.list('ao_assortment_plan')).toHaveLength(1);
  });

  it('请求的候选未覆盖合成初始货盘 → RUNTIME_INPUT_INVALID（不静默改成自动选款）', () => {
    const error = expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            scene: 'store_normal',
            target_slots_k: 16,
            candidate_product_ids: ['PROD-SYN-26Q4-101'],
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(error.message).toContain('selected_product_ids');
  });

  it('未知实体 / 未知候选 / 非法 K 值 → 对应 Fail-Closed，零落盘', () => {
    expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-UNKNOWN',
            scene: 'store_normal',
            target_slots_k: 16,
            candidate_product_ids: ['PROD-SYN-26Q4-101'],
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            scene: 'store_normal',
            target_slots_k: 16,
            candidate_product_ids: ['PROD-SYN-26Q4-101', 'PROD-SYN-26Q4-999'],
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            scene: 'store_normal',
            target_slots_k: 0,
            candidate_product_ids: ['PROD-SYN-26Q4-101'],
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(store.list('ao_assortment_plan')).toEqual([]);
  });
});

describe('hydration × 真实内核：M5 5 渠道工单签发（MOCK-05）', () => {
  it('E1=12 走 E0 轨：已批准记录 + 抖音直播 B→E→F/A→P + CG-YYMM-NNNNN', async () => {
    const approvalId = await seedApprovedE0();
    const input = hydrateM5Input(
      {
        product_id: 'PROD-SYN-26Q4-001',
        target_entity_type: 'channel_account',
        target_entity_id: 'ACC-SYN-DY-003',
        channel_code: 'douyin_live',
        selected_benefit_id: 'DKA-B-SYN-2026-0014',
        selected_benefit_text: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        prompt_discount: 0.78,
      },
      source,
    );
    const envelope = issueContentWorkorder(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
    });
    const order = successData<M5WorkOrder>(envelope);
    expect(order.work_order_code).toBe('CG-2612-00001');
    expect(order.evidence_track).toBe('E0');
    expect(order.fabe_slot_order).toEqual(['B', 'E', 'F/A', 'P']);
    expect(order.high_friction_override_applied).toBe(false);
    expect(order.manifest.evidence_refs).toEqual([approvalId]);
    expect(order.manifest.prompt_discount_floor).toBe(0.7);
    expect(order.manifest.fabe_sequence_contract).toBe(
      'doa-channel-fabe-assembly-sequence#douyin_live@1.0.0',
    );
    expect(store.list('ao_content_work_order')).toHaveLength(1);
  });

  it('无 E0 批准记录 → E0_NOT_APPROVED 失败信封，零签发', () => {
    const input = hydrateM5Input(
      {
        product_id: 'PROD-SYN-26Q4-001',
        target_entity_type: 'channel_account',
        target_entity_id: 'ACC-SYN-DY-003',
        channel_code: 'douyin_live',
        selected_benefit_id: 'DKA-B-SYN-2026-0014',
        selected_benefit_text: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        prompt_discount: 0.78,
      },
      source,
    );
    const envelope = issueContentWorkorder(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('无 E0 批准必须是失败信封');
    expect(envelope.error.code).toBe('E0_NOT_APPROVED');
    expect(store.list('ao_content_work_order')).toEqual([]);
  });

  it('未知商品 / 折扣越界 → Fail-Closed，零签发', () => {
    expectRuntimeError(
      () =>
        hydrateM5Input(
          {
            product_id: 'PROD-SYN-26Q4-999',
            target_entity_type: 'channel_account',
            target_entity_id: 'ACC-SYN-DY-003',
            channel_code: 'douyin_live',
            selected_benefit_id: 'DKA-B-SYN-2026-0014',
            selected_benefit_text: '合成·不勒小腹好打理',
            prompt_discount: 0.78,
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expectRuntimeError(
      () =>
        hydrateM5Input(
          {
            product_id: 'PROD-SYN-26Q4-001',
            target_entity_type: 'channel_account',
            target_entity_id: 'ACC-SYN-DY-003',
            channel_code: 'douyin_live',
            selected_benefit_id: 'DKA-B-SYN-2026-0014',
            selected_benefit_text: '合成·不勒小腹好打理',
            prompt_discount: 0.05,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(store.list('ao_content_work_order')).toEqual([]);
  });
});

describe('hydration × 真实内核：M6 E1 口碑复盘（MOCK-06）', () => {
  it('PROD-SYN-26Q4-203（25 天 / 45 条）→ 解锁聚类 + high_score_low_sale', () => {
    const input = hydrateM6Input(
      { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
      source,
    );
    const envelope = reviewE1AndExportProposal(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextEvolutionId: () => 'EVOL-SYN-0001',
      nextProposalBatchId: () => 'GOV-E1-SYN-0001',
    });
    const review = successData<M6Review>(envelope);
    expect(review.scope).toBe('product_global_only');
    expect(review.clustering_unlocked).toBe(true);
    expect(review.anomaly_tag).toBe('high_score_low_sale');
    expect(review.new_positive_terms).toEqual([
      '合成·抱娃不勾丝',
      '合成·机洗不起球',
      '合成·轻但不塌',
    ]);
    // 负向词集中出现时会生成本款排雷提示（MOCK-06 未钉该字段，这里断言真实派生结果）。
    expect(review.size_warning_to_m5).toContain('合成·拉链略涩');
    // inspect 为只读巡检（R39 同源口径）：不落盘、不写回。
    expect(store.list('ao_e1_benefit_evolution')).toEqual([]);
  });

  it('PROD-SYN-26Q4-201（10 天 / 25 条）→ CLUSTERING_GATE_UNMET，只披露所差天数', () => {
    const input = hydrateM6Input(
      { product_id: 'PROD-SYN-26Q4-201', action: 'inspect' },
      source,
    );
    const envelope = reviewE1AndExportProposal(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextEvolutionId: () => 'EVOL-SYN-0001',
      nextProposalBatchId: () => 'GOV-E1-SYN-0001',
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('10 天 25 条必须锁止');
    expect(envelope.error.code).toBe('CLUSTERING_GATE_UNMET');
    expect(envelope.error.recovery_action).toBe('KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP');
    const data = failureData(envelope);
    expect(data['gap_days']).toBe(4);
    expect(data['gap_reviews']).toBe(0);
    expect(data).not.toHaveProperty('anomaly_tag');
    expect(JSON.stringify(envelope.data)).not.toContain('合成·上身轻');
  });

  it('PROD-SYN-26Q4-202（20 天 / 16 条）→ 差 4 条有效评价', () => {
    const input = hydrateM6Input(
      { product_id: 'PROD-SYN-26Q4-202', action: 'inspect' },
      source,
    );
    const envelope = reviewE1AndExportProposal(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextEvolutionId: () => 'EVOL-SYN-0001',
      nextProposalBatchId: () => 'GOV-E1-SYN-0001',
    });
    expect(envelope.ok).toBe(false);
    const data = failureData(envelope);
    expect(data['gap_days']).toBe(0);
    expect(data['gap_reviews']).toBe(4);
  });

  it('未知商品 → RUNTIME_ENTITY_NOT_FOUND，零落盘', () => {
    expectRuntimeError(
      () => hydrateM6Input({ product_id: 'PROD-SYN-26Q4-999', action: 'inspect' }, source),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(store.list('ao_e1_benefit_evolution')).toEqual([]);
  });
});

describe('hydration × 真实内核：M7 路径 A 新品预测分货（MOCK-07 ①）', () => {
  const scriptedModel = (): M7ExternalPortraitProvider & { calls: number } => {
    const model = {
      calls: 0,
      infer(request: M7InferenceRequest) {
        model.calls += 1;
        return Promise.resolve({
          request_id: request.request_id,
          external_model_version: MODEL_VERSION,
          generated_at: '2026-11-20T02:00:00.000Z',
          predictions: request.products.map((product) => ({
            product_id: product.product_id,
            status: 'ok' as const,
            predicted_pls_code:
              'P[职场通勤·中腰]×L[通勤极简·国货新品]×S[7-9折用券·抖音直播]',
            predicted_pls_vector: {
              age_le30: 0.34,
              age_31_40: 0.45,
              age_ge41: 0.21,
              female_ratio: 0.78,
              s_p3_score: 66,
              s_s1_score: 58,
              s_fric_score: 47,
              top_l_genes: ['L1-通勤极简', 'L2-轻户外', 'L3-国货新品'],
            },
            confidence: 0.82,
          })),
        });
      },
    };
    return model;
  };

  it('脚本化适配器 → 3 条候选推荐、pre_launch_only、外部模型版本透出', async () => {
    const ids = createRuntimeIdGenerators();
    const input = hydrateM7PredictInput(
      {
        product_ids: ['PROD-SYN-26Q4-301'],
        candidate_entity_ids: ['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05'],
      },
      source,
    );
    const envelope = await predictChannelAllocation(input, {
      traceability: buildRuntimeTraceability({ external_model_version: MODEL_VERSION }),
      externalModel: scriptedModel(),
      store,
      now: fixedNow,
      nextRequestId: ids.nextRequestId,
      nextLedgerId: ids.nextLedgerId,
    });
    const plan = successData<M7AllocationPlan>(envelope);
    expect(plan.feature_scope).toBe('pre_launch_only');
    expect(plan.external_model_version).toBe(MODEL_VERSION);
    expect(plan.recommendations).toHaveLength(3);
    expect(new Set(plan.recommendations.map((item) => item.product_id))).toEqual(
      new Set(['PROD-SYN-26Q4-301']),
    );
    expect(
      new Set(plan.recommendations.map((item) => item.target_entity_id)),
    ).toEqual(new Set(['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05']));
    expect(plan.unpredicted_products).toEqual([]);
    expect(store.list('ao_transfer_allocation_ledger')).toHaveLength(3);
  });

  it('未知商品 / 未知候选 → RUNTIME_ENTITY_NOT_FOUND，适配器零调用、零落盘', async () => {
    expectRuntimeError(
      () =>
        hydrateM7PredictInput(
          {
            product_ids: ['PROD-SYN-26Q4-303'],
            candidate_entity_ids: ['SHOP-SYN-KM-01'],
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    const model = scriptedModel();
    expectRuntimeError(
      () =>
        hydrateM7PredictInput(
          {
            product_ids: ['PROD-SYN-26Q4-301'],
            candidate_entity_ids: ['SHOP-SYN-GZ-04'],
          },
          source,
        ),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(model.calls).toBe(0);
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
  });
});

describe('hydration × 真实内核：M7 路径 B 审计、调拨与双轨验真（MOCK-07 ②③）', () => {
  it('PROD-SYN-26Q4-303（UV 2650）audit → KM 38 分 → CD 76 分一条 pending 调拨建议', async () => {
    const ids = createRuntimeIdGenerators();
    const input = hydrateM7AuditInput(
      { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
      source,
    ) as M7AuditActionInput;
    const envelope = auditChannelTransferAndEval(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextLedgerId: ids.nextLedgerId,
      nextReportId: ids.nextReportId,
    });
    const result = successData<M7AuditActionOutput>(envelope);
    expect(result.buyer_uv).toBe(2650);
    expect(result.transfer_suggestions).toHaveLength(1);
    expect(result.transfer_suggestions[0]).toMatchObject({
      product_id: 'PROD-SYN-26Q4-303',
      source_shop_id: 'SHOP-SYN-KM-01',
      source_match_score: 38,
      source_stock_qty: 96,
      target_shop_id: 'SHOP-SYN-CD-02',
      target_match_score: 76,
      match_delta: 38,
      decision_status: 'pending',
    });
    expect(result.deviation_eval).toBeNull();
    expect(store.list('ao_transfer_allocation_ledger')).toHaveLength(1);
  });

  it('PROD-SYN-26Q4-302（UV 1420）audit → INSUFFICIENT_UV_SAMPLE，无任何匹配分/调拨建议', () => {
    const input = hydrateM7AuditInput(
      { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
      source,
    ) as M7AuditActionInput;
    const envelope = auditChannelTransferAndEval(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextLedgerId: () => 'LEDGER-SYN-0001',
      nextReportId: () => 'RPT-SYN-0001',
    });
    expect(envelope.ok).toBe(false);
    if (envelope.ok) throw new Error('UV 1420 必须样本不足');
    expect(envelope.error.code).toBe('INSUFFICIENT_UV_SAMPLE');
    const data = failureData(envelope);
    expect(data['current_uv']).toBe(1420);
    expect(data['required_uv']).toBe(2000);
    expect(JSON.stringify(data)).not.toMatch(/match_score|transfer_suggestions|mae_dim|report_id/);
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('export_deviation：合成集未提供观察画像时不伪造 → RUNTIME_INPUT_INVALID，零落盘', () => {
    expectRuntimeError(
      () =>
        hydrateM7AuditInput(
          { product_id: 'PROD-SYN-26Q4-302', action: 'export_deviation' },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('export_deviation（303，有观察画像但无历史预测）→ M7_PREDICTION_HISTORY_MISSING，零报告', () => {
    const input = hydrateM7AuditInput(
      { product_id: 'PROD-SYN-26Q4-303', action: 'export_deviation' },
      source,
    ) as M7ExportDeviationInput;
    expect(input).toMatchObject({
      action: 'export_deviation',
      product_id: 'PROD-SYN-26Q4-303',
      lifecycle_stage: 'scale',
      distinct_buyer_uv: 2650,
    });
    let rejection: unknown;
    try {
      auditChannelTransferAndEval(input, {
        traceability: buildRuntimeTraceability(),
        store,
        now: fixedNow,
        nextLedgerId: () => 'LEDGER-SYN-0001',
        nextReportId: () => 'RPT-SYN-0001',
      });
    } catch (error) {
      rejection = error;
    }
    expect(rejection).toBeInstanceOf(M7KernelError);
    expect((rejection as M7KernelError).code).toBe('M7_PREDICTION_HISTORY_MISSING');
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('adopt / reject 只需台账 ID，不查输入束（未知商品也不影响 hydration）', () => {
    const adopt = hydrateM7AuditInput(
      {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'adopt',
        ledger_id: 'LEDGER-SYN-2612-0001',
        decided_by: 'SYN-OP-01',
        decision_note: '合成·采纳调拨',
      },
      source,
    );
    expect(adopt).toStrictEqual({
      action: 'adopt',
      product_id: 'PROD-SYN-26Q4-303',
      ledger_id: 'LEDGER-SYN-2612-0001',
      decided_by: 'SYN-OP-01',
      decision_note: '合成·采纳调拨',
    });
    const reject = hydrateM7AuditInput(
      {
        product_id: 'PROD-SYN-26Q4-999',
        action: 'reject',
        ledger_id: 'LEDGER-SYN-2612-0002',
        decided_by: 'SYN-OP-02',
      },
      source,
    );
    expect(reject).toStrictEqual({
      action: 'reject',
      product_id: 'PROD-SYN-26Q4-999',
      ledger_id: 'LEDGER-SYN-2612-0002',
      decided_by: 'SYN-OP-02',
    });
  });

  it('adopt / reject 缺少 ledger_id 或 decided_by → RUNTIME_INPUT_INVALID', () => {
    expectRuntimeError(
      () =>
        hydrateM7AuditInput(
          { product_id: 'PROD-SYN-26Q4-303', action: 'adopt', decided_by: 'SYN-OP-01' },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM7AuditInput(
          {
            product_id: 'PROD-SYN-26Q4-303',
            action: 'reject',
            ledger_id: 'LEDGER-SYN-2612-0002',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('未知商品 audit → RUNTIME_ENTITY_NOT_FOUND，零落盘', () => {
    expectRuntimeError(
      () => hydrateM7AuditInput({ product_id: 'PROD-SYN-26Q4-999', action: 'audit' }, source),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
  });
});

describe('hydration 轻量校验（§2.5 Schema 约束）与只读边界', () => {
  it('M1 compare_entity_ids 超长 / 非数组 / view_mode 非法 / persist_snapshot 非布尔 → RUNTIME_INPUT_INVALID', () => {
    const base = { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' } as const;
    expectRuntimeError(
      () => hydrateM1Input({ ...base, compare_entity_ids: ['a', 'b', 'c'] }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () => hydrateM1Input({ ...base, compare_entity_ids: 'SHOP-SYN-CD-02' }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () => hydrateM1Input({ ...base, view_mode: 'full' }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () => hydrateM1Input({ ...base, persist_snapshot: 'yes' }, source),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('非字符串 / 非对象入参给出可读错误而不崩溃（Symbol / BigInt / 数组）', () => {
    const symbolError = expectRuntimeError(
      () => hydrateM1Input({ entity_type: 'shop', entity_id: Symbol('x') }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expect(symbolError.message).toContain('Symbol(x)');
    expectRuntimeError(
      () => hydrateM1Input({ entity_type: 'shop', entity_id: 10n }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(() => hydrateM1Input([], source), 'RUNTIME_INPUT_INVALID');
  });

  it('M2 草案形态逐项拒绝：非对象 / continuation 非法 / 缺或空清单 / 清单空串 / review_note 非字符串', () => {
    const base = { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001' } as const;
    for (const draftPayload of [
      'x',
      { physical_inference: '合成·推导', continuation_proof: 123, live_demo_checklist: ['合成·演示'] },
      { physical_inference: '合成·推导' },
      { physical_inference: '合成·推导', live_demo_checklist: [] },
      { physical_inference: '合成·推导', live_demo_checklist: [''] },
    ]) {
      expectRuntimeError(
        () => hydrateM2Input({ ...base, draft_payload: draftPayload }, source),
        'RUNTIME_INPUT_INVALID',
      );
    }
    expectRuntimeError(
      () =>
        hydrateM2Input(
          {
            action: 'approve',
            product_id: 'PROD-SYN-26Q4-001',
            approval_id: 'APPR-SYN-E0-26Q4-001',
            reviewer_id: 'SYN-REVIEWER-01',
            review_note: 123,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('M2 skc_id: null 放行 / 非法类型拒绝；reject 不需要草案且拒绝携带 draft_payload', () => {
    const skcNull = hydrateM2Input(
      {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-001',
        skc_id: null,
        draft_payload: CLEAN_DRAFT,
      },
      source,
    );
    expect(skcNull).toMatchObject({ action: 'save_draft' });
    expectRuntimeError(
      () =>
        hydrateM2Input(
          {
            action: 'save_draft',
            product_id: 'PROD-SYN-26Q4-001',
            skc_id: 123,
            draft_payload: CLEAN_DRAFT,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM2Input(
          {
            action: 'reject',
            product_id: 'PROD-SYN-26Q4-001',
            approval_id: 'APPR-SYN-E0-26Q4-001',
            reviewer_id: 'SYN-REVIEWER-01',
            draft_payload: CLEAN_DRAFT,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    const reject = hydrateM2Input(
      {
        action: 'reject',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: 'APPR-SYN-E0-26Q4-001',
        reviewer_id: 'SYN-REVIEWER-01',
        review_note: '合成·驳回理由',
      },
      source,
    );
    expect(reject).toStrictEqual({
      action: 'reject',
      product: source.getM2Bundle('PROD-SYN-26Q4-001')?.product,
      approval_id: 'APPR-SYN-E0-26Q4-001',
      reviewer_id: 'SYN-REVIEWER-01',
      review_note: '合成·驳回理由',
    });
  });

  it('M3 q4_override_reason：null 原样透传；≥10 字理由放行 Q4 并落审计；非字符串拒绝', () => {
    const nullReason = hydrateM3Input(
      {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        q4_override_reason: null,
      },
      source,
    );
    expect(nullReason.q4_override_reason).toBeNull();

    const input = hydrateM3Input(
      {
        direction: 'product_to_person',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-014',
        proposed_discount: 0.8,
        push_target: 'M5',
        q4_override_reason: '合成·清仓联动特批放行',
        operator_id: 'SYN-OP-01',
      },
      source,
    );
    const envelope = evalMapAndPush(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextOverrideId: () => 'OVR-SYN-0001',
    });
    const evaluation = successData<M3Evaluation>(envelope);
    expect(evaluation.quadrant).toBe('Q4');
    expect(evaluation.pushed).toBe(true);
    expect(evaluation.override_audit_id).toBe('OVR-SYN-0001');
    expect(store.list('ao_map_soft_override_audit')).toHaveLength(1);

    expectRuntimeError(
      () =>
        hydrateM3Input(
          {
            direction: 'product_to_person',
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            product_id: 'PROD-SYN-26Q4-014',
            q4_override_reason: 42,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM3Input(
          {
            direction: 'person_to_product',
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            product_id: 'PROD-SYN-26Q4-011',
            operator_id: 7,
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('M4 candidate_product_ids 非数组 / 含非字符串 / persist_plan 非布尔 → 拒绝', () => {
    const base = {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      scene: 'store_normal',
      target_slots_k: 16,
    } as const;
    expectRuntimeError(
      () => hydrateM4Input({ ...base, candidate_product_ids: 'PROD-SYN-26Q4-101' }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () => hydrateM4Input({ ...base, candidate_product_ids: [123] }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            ...base,
            candidate_product_ids: ['PROD-SYN-26Q4-101'],
            persist_plan: 'yes',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('M5 issued_by 原样透传；E0 轨好评词为空数组；skc_id 非法类型拒绝', () => {
    const base = {
      product_id: 'PROD-SYN-26Q4-001',
      target_entity_type: 'channel_account',
      target_entity_id: 'ACC-SYN-DY-003',
      channel_code: 'douyin_live',
      selected_benefit_id: 'DKA-B-SYN-2026-0014',
      selected_benefit_text: '合成·不勒小腹好打理',
      prompt_discount: 0.78,
    } as const;
    const input = hydrateM5Input({ ...base, issued_by: 'SYN-ISSUER-01' }, source);
    expect(input.issued_by).toBe('SYN-ISSUER-01');
    expect(input.e1_positive_terms).toEqual([]);
    expectRuntimeError(
      () => hydrateM5Input({ ...base, skc_id: 42 }, source),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('M6 inspect 拒绝采纳词 / 审批人；export 拒绝采纳词', () => {
    expectRuntimeError(
      () =>
        hydrateM6Input(
          {
            product_id: 'PROD-SYN-26Q4-203',
            action: 'inspect',
            adopted_benefit_terms: ['合成·抱娃不勾丝'],
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM6Input(
          { product_id: 'PROD-SYN-26Q4-203', action: 'inspect', approved_by: 'SYN-REVIEWER-01' },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM6Input(
          {
            product_id: 'PROD-SYN-26Q4-203',
            action: 'export_proposal',
            adopted_benefit_terms: ['合成·抱娃不勾丝'],
            approved_by: 'GOV-SYN-M6-001',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM6Input(
          { product_id: 'PROD-SYN-26Q4-203', action: 'adopt_v2_b', approved_by: 'SYN-REVIEWER-01' },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('M6 adopt_v2_b → 追加采纳并落盘；export_proposal → 治理提案包（真实内核）', () => {
    const ids = createRuntimeIdGenerators();
    const deps = {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextEvolutionId: ids.nextEvolutionId,
      nextProposalBatchId: ids.nextProposalBatchId,
    };
    const adoptInput = hydrateM6Input(
      {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'adopt_v2_b',
        adopted_benefit_terms: ['合成·抱娃不勾丝'],
        approved_by: 'SYN-REVIEWER-01',
      },
      source,
    );
    const adopted = successData<M6Review>(reviewE1AndExportProposal(adoptInput, deps));
    expect(adopted.evolution_id).toBe('EVOL-SYN-0001');
    expect(adopted.adopted_v2_benefit.map((entry) => entry.term)).toEqual(['合成·抱娃不勾丝']);
    expect(store.list('ao_e1_benefit_evolution')).toHaveLength(1);

    const exportInput = hydrateM6Input(
      {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'export_proposal',
        approved_by: 'GOV-SYN-M6-001',
      },
      source,
    );
    const exported = reviewE1AndExportProposal(exportInput, deps);
    expect(exported.ok).toBe(true);
    if (!exported.ok) throw new Error('导出提案应为成功信封');
    const exportedData = exported.data as {
      readonly evolution_id: string;
      readonly governance_proposal_bundle: unknown;
    };
    expect(exportedData.evolution_id).toBe('EVOL-SYN-0001');
    expect(exportedData.governance_proposal_bundle).not.toBeNull();
    const record = store.list<{ readonly governance_export_batch: string | null }>(
      'ao_e1_benefit_evolution',
    )[0];
    expect(record?.data.governance_export_batch).toBe('GOV-E1-SYN-0001');
  });

  it('M7A persist_ledger=false 原样透传（只算不落盘口径由内核执行）', () => {
    const input = hydrateM7PredictInput(
      {
        product_ids: ['PROD-SYN-26Q4-301'],
        candidate_entity_ids: ['SHOP-SYN-KM-01'],
        persist_ledger: false,
      },
      source,
    );
    expect(input.persist_ledger).toBe(false);
    expect(input.products).toHaveLength(1);
    expectRuntimeError(
      () =>
        hydrateM7PredictInput(
          {
            product_ids: ['PROD-SYN-26Q4-301'],
            candidate_entity_ids: ['SHOP-SYN-KM-01'],
            persist_ledger: 'no',
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });
});

describe('hydration 纯函数性：确定、冻结、无副作用', () => {
  it('同一入参两次 hydration 深度相等且返回冻结对象', () => {
    const args = {
      direction: 'person_to_product',
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-011',
    } as const;
    const first = hydrateM3Input(args, source);
    const second = hydrateM3Input(args, source);
    expect(second).toStrictEqual(first);
    expect(Object.isFrozen(first)).toBe(true);

    const m1 = hydrateM1Input({ entity_type: 'shop', entity_id: 'SHOP-SYN-CD-02' }, source);
    expect(Object.isFrozen(m1)).toBe(true);
  });

  it('缺省值按 §2.5 Schema：proposed_discount=1.0 / push_target=none / persist 默认开启', () => {
    const m3 = hydrateM3Input(
      {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
      },
      source,
    );
    expect(m3.proposed_discount).toBe(1.0);
    expect(m3.push_target).toBe('none');

    const m1 = hydrateM1Input(
      { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
      source,
    );
    expect(m1.view_mode).toBeUndefined();
    expect(m1.persist_snapshot).toBeUndefined();

    const m7b = hydrateM7AuditInput(
      { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
      source,
    );
    expect(m7b).toMatchObject({ action: 'audit', distinct_buyer_uv: 2650 });
  });

  it('未知工具入参形态（非对象 / 缺必填 / 非法枚举）→ RUNTIME_INPUT_INVALID', () => {
    expectRuntimeError(() => hydrateM1Input('not-an-object', source), 'RUNTIME_INPUT_INVALID');
    expectRuntimeError(() => hydrateM1Input({}, source), 'RUNTIME_INPUT_INVALID');
    expectRuntimeError(
      () =>
        hydrateM1Input({ entity_type: 'product', entity_id: 'PROD-SYN-26Q4-001' }, source),
      'RUNTIME_INPUT_INVALID',
    );
    expectRuntimeError(
      () =>
        hydrateM4Input(
          {
            entity_type: 'shop',
            entity_id: 'SHOP-SYN-KM-01',
            scene: 'store_normal',
            target_slots_k: 16,
            candidate_product_ids: [],
          },
          source,
        ),
      'RUNTIME_INPUT_INVALID',
    );
  });

  it('RuntimeToolError 携带机器可读 code 与可读消息（B2 据此映射工具错误）', () => {
    const error = expectRuntimeError(
      () => hydrateM2Input({ action: 'save_draft', product_id: 'PROD-SYN-26Q4-999' }, source),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(error.name).toBe('RuntimeToolError');
    expect(error.message).toContain('PROD-SYN-26Q4-999');
    expect(error.message).toContain('合成');
  });

  it('ao_rule_version 由 deps 注入后原样进入内核溯源（可重放）', () => {
    const input = hydrateM1Input(
      { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
      source,
    );
    const envelope = checkAudienceAndPls(input, {
      traceability: buildRuntimeTraceability(),
      store,
      now: fixedNow,
      nextAssessmentId: () => 'ASSESS-SYN-0009',
    });
    expect(envelope.traceability.ao_rule_version).toBe(AO_RULE_VERSION);
    expect(envelope.traceability.dda_contract_version).toBe('1.0.1');
    expect(envelope.traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');
    expect(envelope.traceability.doa_contract_version).toBe('1.0.0');
    expect(envelope.traceability.external_model_version).toBe('N/A');
  });
});