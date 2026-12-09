import { describe, expect, it } from 'vitest';
import { MOCK_02 } from './mock-02.js';
import { MOCK_05 } from './mock-05.js';

/** PRD 第 3.5 节 5 渠道结构化槽位模板（行 567–573）：机器侧统一用规范槽位记号（R14）。 */
const EXPECTED_SLOT_ORDERS: Readonly<Record<string, readonly string[]>> = {
  douyin_short_video: ['B', 'E', 'F/A', 'P'],
  douyin_live: ['B', 'E', 'F/A', 'P'],
  tmall_jd_pdp: ['F', 'A', 'B', 'E'],
  private_domain_1v1: ['B', 'A', 'E', 'P'],
  offline_store: ['B', 'F/A', 'E', 'P'],
};

/** PRD 第 567–573 行的展示写法逐字保留（R14：展示文案不进顺序数据）。 */
const EXPECTED_SLOT_DISPLAY: Readonly<Record<string, string>> = {
  douyin_short_video: 'B → E → F/A → P',
  douyin_live: 'B → E → F/A → P',
  tmall_jd_pdp: 'F → A → B → E',
  private_domain_1v1: 'B → A → E → P',
  offline_store: '口语 B → F/A 导览 → 现场 E → P',
};

const MANIFEST_REQUIRED_FIELDS = [
  'work_order_code',
  'product_id',
  'target_entity_type',
  'target_entity_id',
  'lifecycle_stage',
  'channel_code',
  'pls_code',
  'selected_benefit_id',
  'evidence_track',
  'prompt_discount_floor',
  'traceability',
];

const TRACEABILITY_REQUIRED_FIELDS = [
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
];

describe('MOCK-05 · M5 5 渠道工单签发（PRD §5.7）', () => {
  it('5 渠道槽位顺序与 PRD 3.5 表逐字一致，展示写法另放映射', () => {
    expect(MOCK_05.expected.fabe_slot_order_by_channel).toEqual(EXPECTED_SLOT_ORDERS);
    expect(MOCK_05.expected.slot_display_by_channel).toEqual(EXPECTED_SLOT_DISPLAY);
    expect(Object.keys(MOCK_05.expected.fabe_slot_order_by_channel).sort()).toEqual([
      'douyin_live',
      'douyin_short_video',
      'offline_store',
      'private_domain_1v1',
      'tmall_jd_pdp',
    ]);
    expect(Object.keys(MOCK_05.expected.slot_display_by_channel).sort()).toEqual(
      Object.keys(MOCK_05.expected.fabe_slot_order_by_channel).sort(),
    );
    for (const order of Object.values(MOCK_05.expected.fabe_slot_order_by_channel)) {
      for (const token of order) {
        expect(['B', 'E', 'F/A', 'A', 'F', 'P']).toContain(token);
      }
    }
  });

  it('高摩擦覆写：pls_s2_friction >= 60 时猫京详情改为 E → F → A → B', () => {
    const override = MOCK_05.expected.high_friction_override;
    expect(override.condition).toBe('pls_s2_friction >= 60');
    expect(override.slot_order).toEqual(['E', 'F', 'A', 'B']);
    const frictionValues = MOCK_05.data.audiences.map((audience) => audience.pls_s2_friction);
    expect(Math.max(...frictionValues)).toBeGreaterThanOrEqual(60);
    expect(Math.min(...frictionValues)).toBeLessThan(60);
    const highFrictionAudience = MOCK_05.data.audiences.find(
      (audience) => audience.pls_s2_friction >= 60,
    );
    expect(highFrictionAudience?.high_friction_override_applied).toBe(true);
    expect(
      MOCK_05.data.audiences.filter((audience) => audience.pls_s2_friction < 60).every(
        (audience) => audience.high_friction_override_applied === false,
      ),
    ).toBe(true);
  });

  it('F/A 只读、E0 证据轨、prompt 折扣 0.78 且不低于红线 0.70（R15）', () => {
    expect(MOCK_05.expected.f_a_readonly).toBe(true);
    expect(MOCK_05.expected.evidence_track).toBe('E0');
    expect(MOCK_05.data.prompt_discount).toBe(0.78);
    expect(MOCK_05.data.manifest_sample.prompt_discount_floor).toBe(0.7);
    expect(MOCK_05.data.prompt_discount).toBeGreaterThanOrEqual(
      MOCK_05.data.manifest_sample.prompt_discount_floor,
    );
    expect(MOCK_05.data.product.skc_id).toBe('SKC-SYN-26Q4-001-BLK');
    expect(MOCK_05.data.product.lifecycle_stage).toBe('icebreak');
    expect(MOCK_05.expected.readonly_slots).toEqual(['F', 'A']);
  });

  it('1 拍 N 变：两条子工单码符合 CG-YYMM-NNNNN 且共享 parent_batch_id', () => {
    const workOrders = MOCK_05.expected.work_orders;
    expect(workOrders.map((order) => order.work_order_code)).toEqual([
      'CG-2605-00001',
      'CG-2605-00002',
    ]);
    for (const order of workOrders) {
      expect(order.work_order_code).toMatch(/^CG-\d{4}-\d{5}$/);
      expect(order.parent_batch_id).toBe('BATCH-SYN-2605-0001');
    }
    expect(new Set(MOCK_05.data.audiences.map((audience) => audience.pls_code)).size).toBe(2);
  });

  it('Manifest 样例必填字段齐全，traceability 含 5 项强制键', () => {
    const manifest = MOCK_05.data.manifest_sample;
    for (const field of MANIFEST_REQUIRED_FIELDS) {
      expect(manifest, `manifest 缺少 ${field}`).toHaveProperty(field);
    }
    expect(manifest.work_order_code).toBe('CG-2605-00001');
    expect(manifest.work_order_code).toMatch(/^CG-\d{4}-\d{5}$/);
    expect(['douyin_short_video', 'douyin_live', 'tmall_jd_pdp', 'private_domain_1v1', 'offline_store'])
      .toContain(manifest.channel_code);
    expect(['pre_launch', 'icebreak', 'scale', 'clearance']).toContain(manifest.lifecycle_stage);
    expect(manifest.evidence_track).toBe('E0');
    expect(manifest.prompt_discount_floor).toBeGreaterThanOrEqual(0);
    expect(manifest.prompt_discount_floor).toBeLessThanOrEqual(1);
    for (const field of TRACEABILITY_REQUIRED_FIELDS) {
      expect(manifest.traceability, `traceability 缺少 ${field}`).toHaveProperty(field);
    }
    expect(manifest.traceability.dda_snapshot_id).toContain('SYN');
  });

  it('引用的 E0 审批记录与 MOCK-02 一致：approved 可放行、ai_draft 得 E0_NOT_APPROVED', () => {
    const approvedFromMock02 = MOCK_02.data.e0_approvals.find(
      (approval) => approval.approval_status === 'approved',
    );
    const draftFromMock02 = MOCK_02.data.e0_approvals.find(
      (approval) => approval.approval_status === 'ai_draft',
    );
    expect(MOCK_05.data.approved_e0.approval_id).toBe(approvedFromMock02?.approval_id);
    expect(MOCK_05.data.ai_draft_e0.approval_id).toBe(draftFromMock02?.approval_id);
    expect(MOCK_05.expected.negative_cases).toEqual([
      {
        case_id: 'CASE-SYN-M5-N1',
        scenario: 'reference_ai_draft_approval',
        approval_id: draftFromMock02?.approval_id,
        error_code: 'E0_NOT_APPROVED',
      },
      {
        case_id: 'CASE-SYN-M5-N2',
        scenario: 'new_product_discount_below_0_70',
        prompt_discount: 0.65,
        error_code: 'DISCOUNT_BELOW_70',
      },
    ]);
  });
});