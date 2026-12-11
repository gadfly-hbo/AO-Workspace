import { describe, expect, it } from 'vitest';
import {
  SECRET_PLACEHOLDER,
  createSecretRedactor,
  redactDeep,
} from './redactor.js';

const SECRET = 'sk-live-ABCDEF1234567890';

function stream(redactor: ReturnType<typeof createSecretRedactor>, chunks: readonly string[]): {
  visible: string;
  tail: string;
} {
  let visible = '';
  for (const chunk of chunks) visible += redactor.push(chunk);
  return { visible, tail: redactor.flush() };
}

describe('createSecretRedactor（H04）', () => {
  it('同一 chunk 内的完整 secret 立即替换为占位符', () => {
    const redactor = createSecretRedactor([SECRET]);
    expect(redactor.push(`key=${SECRET};end`)).toBe(`key=${SECRET_PLACEHOLDER};end`);
    expect(redactor.flush()).toBe('');
  });

  it('跨 chunk 的 secret 在拼接后被替换，且不泄露部分明文', () => {
    const redactor = createSecretRedactor([SECRET]);
    const first = redactor.push(`前缀 sk-live-ABC`);
    expect(first).not.toContain('sk-live-ABC');
    const second = redactor.push(`DEF1234567890 后缀`);
    expect(second).not.toContain('DEF1234567890');
    const tail = redactor.flush();
    expect(first + second + tail).toBe(`前缀 ${SECRET_PLACEHOLDER} 后缀`);
  });

  it('支持多个 secret，且按最长匹配处理重叠', () => {
    const redactor = createSecretRedactor(['abcd', 'abcdef', 'xyz']);
    const { visible, tail } = stream(redactor, ['ab', 'cdef', ' and ', 'xy', 'z']);
    expect(visible + tail).toBe(`${SECRET_PLACEHOLDER} and ${SECRET_PLACEHOLDER}`);
    expect(visible + tail).not.toContain('abcdef');
    expect(visible + tail).not.toContain('xyz');
  });

  it('正常结束时尚构成 secret 前缀的 pending 也替换为占位符', () => {
    const redactor = createSecretRedactor([SECRET]);
    const visible = redactor.push('尾部残留 sk-live-ABCD');
    expect(visible).toBe('尾部残留 ');
    expect(redactor.flush()).toBe(SECRET_PLACEHOLDER);
  });

  it('中断/丢弃时清空 pending，不输出可能构成 secret 的前缀', () => {
    const redactor = createSecretRedactor([SECRET]);
    expect(redactor.push('可见 sk-live')).toBe('可见 ');
    redactor.discard();
    expect(redactor.flush).toBeTypeOf('function');
    expect(() => redactor.push('after')).toThrow(/已结束/);
  });

  it('非 secret 文本原样输出，空 secret 被忽略', () => {
    const redactor = createSecretRedactor(['', SECRET]);
    const { visible, tail } = stream(redactor, ['普通运营文本，没有密钥。']);
    expect(visible + tail).toBe('普通运营文本，没有密钥。');
  });

  it('secret 含有正则元字符时按字面匹配', () => {
    const special = 'a+b.c*d[e]';
    const redactor = createSecretRedactor([special]);
    expect(redactor.push(`x ${special} y`)).toBe(`x ${SECRET_PLACEHOLDER} y`);
  });

  it('redact 对完整字符串独立脱敏且不记录原文', () => {
    const redactor = createSecretRedactor([SECRET]);
    const text = redactor.redact(`错误：Authorization: Bearer ${SECRET}`);
    expect(text).toBe(`错误：Authorization: Bearer ${SECRET_PLACEHOLDER}`);
    expect(JSON.stringify(redactor)).not.toContain(SECRET);
  });

  it('redact 不把完整字段末尾的普通 secret 前缀误判为流式残留', () => {
    const redactor = createSecretRedactor(['sk-secret']);
    expect(redactor.redact('ao_check_audience_and_pls')).toBe('ao_check_audience_and_pls');
  });

  it('redactDeep 递归处理对象/数组中的字符串', () => {
    const value = {
      apiKey: SECRET,
      nested: [{ text: `x${SECRET}` }, 42, null, true],
      traceability: { executed_at: '2026-12-11T00:00:00.000Z' },
    };
    const safe = redactDeep(value, (text) => createSecretRedactor([SECRET]).redact(text));
    expect(JSON.stringify(safe)).not.toContain(SECRET);
    expect((safe.nested[0] as { text: string }).text).toBe(`x${SECRET_PLACEHOLDER}`);
    expect(value.apiKey).toBe(SECRET);
  });
});