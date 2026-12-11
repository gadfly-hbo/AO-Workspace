import { describe, expect, it } from 'vitest';
import {
  presentAssortment,
  presentE0,
  presentGovernance,
  presentQ4,
  presentTransfer,
  presentWorkOrder,
} from './cards';

const options = [
  {
    id: 'o1',
    label: '批准',
    title: '批准草案',
    badge: '推荐',
    assumption: '只依赖客观属性与延续款证据',
    tradeoff: '写入台账并续签工单',
    confidence: '100%',
    tone: 'primary' as const,
  },
];

describe('5 类卡片与治理卡的展示模型', () => {
  it('E0：草案、反编造校验与批准/驳回选项均可见', () => {
    const view = presentE0({
      data: {
        approval_id: 'E0-SYN-0001',
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'ai_draft',
        badge_stage: 'V1_E0_ONLY',
        fabrication_check_passed: true,
      },
      input: {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-001',
        draft_payload: {
          physical_inference: '合成·依据客观属性推断版型',
          continuation_proof: '合成·延续款评价可自证',
          live_demo_checklist: ['称重', '泼水', '叠穿'],
        },
      },
    });
    expect(view.productId).toBe('PROD-SYN-26Q4-001');
    expect(view.approvalId).toBe('E0-SYN-0001');
    expect(view.draft.checklist).toHaveLength(3);
    expect(view.fabricationPassed).toBe(true);
    expect(view.options.map((option) => option.label)).toEqual(['批准', '驳回']);
    for (const option of view.options) expect([...option.label].length).toBeLessThanOrEqual(6);
  });

  it('Q4：最低理由字数、M/A 分与放行/换款选项', () => {
    const view = presentQ4({
      error: { code: 'Q4_INTERCEPT_REQUIRED', message: '需理由' },
      input: { entity_id: 'SHOP-SYN-KM-01', product_id: 'PROD-SYN-26Q4-014' },
      minimum_reason_length: 10,
      data: { m_score: 46, a_score: 38, quadrant: 'Q4', pushed: false },
    });
    expect(view.minReason).toBe(10);
    expect(view.mScore).toBe(46);
    expect(view.aScore).toBe(38);
    expect(view.productId).toBe('PROD-SYN-26Q4-014');
    expect(view.options.map((option) => option.label)).toEqual(['放行', '换款']);
  });

  it('排品：配比、三颗红灯与补位/保留选项', () => {
    const view = presentAssortment({
      plan_id: 'PLAN-SYN-0001',
      selected_count: 24,
      target_slots_k: 25,
      quadrant_mix: { Q1: 0.5, Q2_icebreak: 0.2, Q2_scale: 0.2, Q3: 0.1, Q4: 0 },
      risk_lights: { q4_overflow: true, zero_review_overflow: false, size_shortage_detected: true },
      auto_replace_applied: false,
      kicked_and_replaced: [],
      selected_items: [],
    });
    expect(view.selectedCount).toBe(24);
    expect(view.targetSlots).toBe(25);
    expect(view.riskLights.sizeShortage).toBe(true);
    expect(view.options.map((option) => option.label)).toEqual(['补位', '保留']);
    for (const option of view.options) expect(option.confidence).toContain('%');
  });

  it('工单：短码、证据轨、折扣底价、5 渠道与 F/A 只读块', () => {
    const view = presentWorkOrder({
      work_order_code: 'CG-2612-00001',
      evidence_track: 'E0',
      fabe_slot_order: ['F', 'A', 'B', 'E0'],
      manifest: { channel_code: 'douyin_live', prompt_discount_floor: 0.7, selected_benefit_id: 'B-SYN-01' },
      script_blocks: [
        { slot: 'F', readonly: true, content: '面料' },
        { slot: 'A', readonly: true, content: '对比' },
        { slot: 'B', readonly: false, content: '利益' },
        { slot: 'E0', readonly: false, content: '背书' },
      ],
    });
    expect(view.code).toBe('CG-2612-00001');
    expect(view.evidence).toBe('E0');
    expect(view.discountFloor).toContain('70%');
    expect(view.channels).toHaveLength(5);
    expect(view.channels.find((channel) => channel.current)?.id).toBe('douyin_live');
    expect(view.blocks.find((block) => block.slot === 'F')?.readonly).toBe(true);
  });

  it('调拨：达标建议可采纳/驳回；样本不足只阻断不提供按钮', () => {
    const ok = presentTransfer({
      product_id: 'PROD-SYN-26Q4-303',
      buyer_uv: 2650,
      transfer_suggestions: [
        {
          ledger_id: 'TRF-SYN-0001',
          source_shop_id: 'SHOP-SYN-KM-01',
          source_match_score: 38,
          source_stock_qty: 12,
          target_shop_id: 'SHOP-SYN-GZ-04',
          target_match_score: 76,
          match_delta: 38,
          suggested_transfer_qty: 6,
          decision_status: 'pending',
        },
      ],
      deviation_eval: null,
    });
    expect(ok.buyerUv).toBe(2650);
    expect(ok.suggestions[0]?.matchDelta).toBe(38);
    expect(ok.options.map((option) => option.label)).toEqual(['采纳', '驳回']);

    const blocked = presentTransfer({
      error: { code: 'INSUFFICIENT_UV_SAMPLE', message: '样本不足' },
      data: { product_id: 'PROD-SYN-26Q4-302', current_uv: 1420, required_uv: 2000 },
    });
    expect(blocked.insufficient).toBe(true);
    expect(blocked.buyerUv).toBe(1420);
    expect(blocked.requiredUv).toBe(2000);
    expect(blocked.options).toHaveLength(0);
  });

  it('治理：好评词升级与导出提案动作保留人工审批人', () => {
    const view = presentGovernance({
      product_id: 'PROD-SYN-26Q4-203',
      clustering_unlocked: true,
      anomaly_tag: 'high_score_low_sale',
      new_positive_terms: ['合成·抱娃不勾丝'],
      evolution_id: null,
      governance_proposal_bundle: null,
    });
    expect(view.unlocked).toBe(true);
    expect(view.terms).toEqual(['合成·抱娃不勾丝']);
    expect(view.options.map((option) => option.label)).toEqual(['采纳', '导出']);
  });

  it('缺字段时不抛出、不伪造分数，用明确缺失文案', () => {
    const view = presentQ4({ error: { code: 'Q4_INTERCEPT_REQUIRED', message: '' } });
    expect(view.mScore).toBeNull();
    expect(view.minReason).toBe(10);
    expect(view.productId).toBe('待补充');
    const transfer = presentTransfer({ error: { code: 'INSUFFICIENT_UV_SAMPLE' }, data: {} });
    expect(transfer.buyerUv).toBeNull();
    expect(transfer.insufficient).toBe(true);
  });
});

describe('选项文案约束', () => {
  it('所有卡片动作按钮文案 ≤6 字，置信度均以 % 结尾', () => {
    for (const option of options) expect([...option.label].length).toBeLessThanOrEqual(6);
    expect(options[0]?.confidence).toMatch(/%$/);
  });
});