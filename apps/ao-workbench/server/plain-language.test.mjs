import { describe, expect, it } from 'vitest';
import { finalText } from './plain-language.mjs';

const FORBIDDEN = /E0_|Q4_|INSUFFICIENT_UV|UNSUPPORTED_ENTITY|PROXY_SCORE_DISABLED|DISCOUNT_BELOW|CLUSTERING_GATE|MCP|JSON/;

describe('运营白话终文', () => {
  it('选品拦截只讲经营含义，不泄露硬门禁错误码', () => {
    const text = finalText('s3', [
      { tool: 'ao_eval_map_and_push', ok: false, data: { m_score: 46, a_score: 38 }, error: { code: 'Q4_INTERCEPT_REQUIRED' } },
    ]);
    expect(text).toContain('46');
    expect(text).toContain('38');
    expect(text).toContain('10 字');
    expect(FORBIDDEN.test(text)).toBe(false);
  });

  it('新品背书说明待审批与反编造校验，不出现技术阶段码', () => {
    const text = finalText('s2', [
      { tool: 'ao_draft_and_approve_e0', ok: true, data: { approval_status: 'ai_draft', fabrication_check_passed: true }, error: null },
    ]);
    expect(text).toContain('待审批');
    expect(text).toContain('反编造校验通过');
    expect(FORBIDDEN.test(text)).toBe(false);
  });

  it('跨店调拨同时说明样本不足与达标建议数量', () => {
    const text = finalText('s5', [
      { tool: 'ao_audit_channel_transfer_and_eval', ok: false, data: { product_id: 'PROD-SYN-26Q4-302', current_uv: 1420 }, error: { code: 'INSUFFICIENT_UV_SAMPLE' } },
      { tool: 'ao_audit_channel_transfer_and_eval', ok: true, data: { product_id: 'PROD-SYN-26Q4-303', buyer_uv: 2650, transfer_suggestions: [{}] }, error: null },
    ]);
    expect(text).toContain('1,420');
    expect(text).toContain('2,650');
    expect(text).toContain('1 条');
    expect(FORBIDDEN.test(text)).toBe(false);
  });

  it('未知意图给出 6 个入口，不伪造执行结果', () => {
    const text = finalText(null, []);
    expect(text).toContain('6 个演练入口');
    expect(text).not.toContain('已批准');
  });
});