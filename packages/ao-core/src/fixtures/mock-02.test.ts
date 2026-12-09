import { describe, expect, it } from 'vitest';
import { MOCK_02 } from './mock-02.js';

describe('MOCK-02 · M2 E0/E1 与防编造（PRD §5.7）', () => {
  const productsOf = () => MOCK_02.data.products;

  it('2 款新品都缺失货品倍率，且按 30 条阈值分档', () => {
    const products = productsOf();
    expect(products).toHaveLength(2);
    for (const product of products) {
      expect(product.ops_snapshot.cost_multiplier).toBeNull();
      expect(product.source_gaps).toContain('cost_multiplier_missing');
    }
    const reviewCounts = products.map((product) => product.review_stats.valid_review_count).sort();
    expect(reviewCounts).toEqual([12, 38]);
  });

  it('E1=12 款为仅 E0 态，E1=38 款为 E1 就位态，两档证据轨与徽章一致', () => {
    const products = productsOf();
    const threshold = 30; // PRD 第 4 章 m2.e1.ready_positive_count
    for (const product of products) {
      const expected = MOCK_02.expected.products.find(
        (entry) => entry.product_id === product.product_id,
      );
      expect(expected, product.product_id).toBeDefined();
      const ready = product.review_stats.valid_review_count >= threshold;
      expect(expected?.badge_stage).toBe(ready ? 'V2_E1_READY' : 'V1_E0_ONLY');
      expect(expected?.evidence_track).toBe(ready ? 'E1' : 'E0');
      expect(expected?.discount_floor_applied).toBe(0.7);
    }
    expect(
      products.find((product) => product.review_stats.valid_review_count === 12)?.product_id,
    ).toBe('PROD-SYN-26Q4-001');
    expect(
      products.find((product) => product.review_stats.valid_review_count === 38)?.product_id,
    ).toBe('PROD-SYN-26Q4-002');
  });

  it('审批前记录为 ai_draft 且含三段式草案，审批后记录为 approved 且带审核人', () => {
    const approvals = MOCK_02.data.e0_approvals;
    expect(approvals).toHaveLength(2);

    const draft = approvals.find((approval) => approval.approval_status === 'ai_draft');
    expect(draft).toBeDefined();
    expect(draft?.reviewed_by).toBeNull();
    expect(draft?.reviewed_at).toBeNull();
    expect(draft?.ai_draft_payload.physical_inference.length).toBeGreaterThan(0);
    expect(draft?.ai_draft_payload.continuation_proof?.length ?? 0).toBeGreaterThan(0);
    expect(draft?.ai_draft_payload.live_demo_checklist.length).toBeGreaterThanOrEqual(2);

    const approved = approvals.find((approval) => approval.approval_status === 'approved');
    expect(approved).toBeDefined();
    expect(approved?.approval_id).toBe('APPR-SYN-E0-26Q4-001');
    expect(approved?.reviewed_by).toBe('SYN-REVIEWER-01');
    expect(approved?.reviewed_at).toBe('2026-12-07T09:30:00.000Z');
    expect(approved?.edited_payload_json).not.toBeNull();
  });

  it('拿 ai_draft 签发应得 E0_NOT_APPROVED，拿 approved 可放行', () => {
    expect(MOCK_02.expected.e0_signing_check).toEqual({
      with_ai_draft: 'E0_NOT_APPROVED',
      with_approved: 'ALLOWED',
      threshold_boundary: { valid_review_count_below: 12, valid_review_count_at_or_above: 38 },
    });
    const approvedIds = MOCK_02.data.e0_approvals
      .filter((approval) => approval.approval_status === 'approved')
      .map((approval) => approval.approval_id);
    expect(approvedIds).toEqual(['APPR-SYN-E0-26Q4-001']);
  });

  it('商品档案字段与 dda_get_product_fabe_and_ops 输出结构对齐', () => {
    for (const product of productsOf()) {
      expect(typeof product.product_id).toBe('string');
      expect(['pre_launch', 'icebreak', 'scale', 'clearance']).toContain(product.lifecycle_stage);
      expect(product.tag_price).toBeGreaterThan(0);
      expect(typeof product.is_continuation).toBe('boolean');
      expect(typeof product.objective_attrs).toBe('object');
      expect(Array.isArray(product.selling_points)).toBe(true);
      expect(product.selling_points.length).toBeGreaterThan(0);
      expect(product.review_stats.valid_positive_count).toBeLessThanOrEqual(
        product.review_stats.valid_review_count,
      );
      expect(product.ops_snapshot.gross_margin_rate).toBeGreaterThanOrEqual(0);
      expect(product.ops_snapshot.gross_margin_rate).toBeLessThanOrEqual(1);
    }
  });
});