import { describe, expect, it } from 'vitest';
import { safeActionError } from './safe-error';

describe('safeActionError · 动作失败文案的「Host → 系统」替换（N-3）', () => {
  it('失败原因含「Host」时主屏文案显示「系统」，不暴露技术词', () => {
    const text = safeActionError(undefined, '该实体未接入 Host 对象，已拒绝放行');
    expect(text).not.toContain('Host');
    expect(text).toContain('系统');
    expect(text).toContain('已拒绝放行');
  });
});
