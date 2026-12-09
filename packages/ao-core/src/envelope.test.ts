import { describe, expect, it } from 'vitest';
import {
  TRACEABILITY_KEYS,
  createFailClosedError,
  createTraceability,
  failureEnvelope,
  successEnvelope,
} from './index.js';
import type { Traceability } from './index.js';

const FIXED_CLOCK = (): Date => new Date('2026-12-08T03:04:05.678Z');

/** 规格书 §2.2（行 137–170）两个示例共用的溯源输入。 */
function makeTraceability(): Traceability {
  return createTraceability(
    {
      dda_contract_version: '1.0.0',
      dda_snapshot_id: 'SNAP-SYN-20261207-01',
      doa_contract_version: '1.0.0',
    },
    { now: FIXED_CLOCK },
  );
}

const UV_MESSAGE =
  '商品累计去重购买人数 UV=1420，未达 2,000 刚性门槛，样本不足，暂不评估货渠匹配与跨店调拨。';

describe('统一返回信封（AO-BASE-02 / R2）', () => {
  it('正向（成功）：ok=true、error=null、data 与入参深度相等，顶层键顺序固定', () => {
    const data = { pls_score: 87.5, quadrant: 'Q1-明星' };
    const envelope = successEnvelope(data, makeTraceability());

    expect(envelope.ok).toBe(true);
    expect(envelope.error).toBeNull();
    expect(envelope.data).toEqual({ pls_score: 87.5, quadrant: 'Q1-明星' });
    expect(Object.keys(envelope)).toEqual(['ok', 'data', 'error', 'traceability']);
    expect(Object.keys(envelope.traceability)).toEqual([...TRACEABILITY_KEYS]);
  });

  it('正向（成功）：data 可为任意值类型（此处 number 与 null 也照原样承载）', () => {
    expect(successEnvelope(0, makeTraceability()).data).toBe(0);
    expect(successEnvelope(null, makeTraceability()).data).toBeNull();
  });

  it('正向（失败）：ok=false，error 键顺序固定为 code, message, recovery_action', () => {
    const error = createFailClosedError('Q4_INTERCEPT_REQUIRED', 'Q4 红区需人工放行原因');
    const envelope = failureEnvelope(error, makeTraceability(), { ma_score: 0.31, quadrant: 'Q4' });

    expect(envelope.ok).toBe(false);
    expect(Object.keys(envelope)).toEqual(['ok', 'data', 'error', 'traceability']);
    expect(Object.keys(envelope.error)).toEqual(['code', 'message', 'recovery_action']);
    expect(envelope.error.code).toBe('Q4_INTERCEPT_REQUIRED');
    expect(envelope.data).toEqual({ ma_score: 0.31, quadrant: 'Q4' });
  });

  it('正向（失败）：没有诊断上下文时 data 严格为 null（绝不填充 0 或伪造分数）', () => {
    const error = createFailClosedError('CLUSTERING_GATE_UNMET', '还差 6 天 / 还差 9 条有效评价');

    expect(failureEnvelope(error, makeTraceability()).data).toBeNull();
    expect(failureEnvelope(error, makeTraceability(), null).data).toBeNull();
  });

  it('冻结示例一致性（成功）：对照规格书 §2.2 行 137–150 示例逐字断言 5 个强制溯源键', () => {
    const envelope = successEnvelope({}, makeTraceability());

    expect(envelope.ok).toBe(true);
    expect(envelope.data).toEqual({});
    expect(envelope.error).toBeNull();
    expect(envelope.traceability.dda_contract_version).toBe('1.0.0');
    expect(envelope.traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');
    expect(envelope.traceability.doa_contract_version).toBe('1.0.0');
    expect(envelope.traceability.ao_rule_version).toBe('ao-rules-v2.0.0');
    expect(envelope.traceability.external_model_version).toBe('N/A');
  });

  it('冻结示例一致性（UV 不足）：对照规格书 §2.2 行 154–170 示例逐字断言', () => {
    const error = createFailClosedError('INSUFFICIENT_UV_SAMPLE', UV_MESSAGE);
    const envelope = failureEnvelope(error, makeTraceability(), {
      current_uv: 1420,
      required_uv: 2000,
    });

    expect(envelope.ok).toBe(false);
    expect(envelope.data).toEqual({ current_uv: 1420, required_uv: 2000 });
    expect(envelope.error.code).toBe('INSUFFICIENT_UV_SAMPLE');
    expect(envelope.error.message).toBe(
      '商品累计去重购买人数 UV=1420，未达 2,000 刚性门槛，样本不足，暂不评估货渠匹配与跨店调拨。',
    );
    expect(envelope.error.recovery_action).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
    expect(envelope.traceability).toEqual(makeTraceability());
  });

  it('确定性与可重放：同入参同时钟的两个信封 JSON 逐字节相同，且可无损 round-trip', () => {
    const first = failureEnvelope(
      createFailClosedError('INSUFFICIENT_UV_SAMPLE', UV_MESSAGE),
      makeTraceability(),
      { current_uv: 1420, required_uv: 2000 },
    );
    const second = failureEnvelope(
      createFailClosedError('INSUFFICIENT_UV_SAMPLE', UV_MESSAGE),
      makeTraceability(),
      { current_uv: 1420, required_uv: 2000 },
    );

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });

  it('反向：failureEnvelope 拒绝非法 error 对象（运行时守卫，不依赖类型）', () => {
    expect(() =>
      failureEnvelope(
        { code: 'NOPE', message: 'x', recovery_action: 'y' } as never,
        makeTraceability(),
      ),
    ).toThrow(/NOPE/);

    expect(() =>
      failureEnvelope(
        { code: 'E0_NOT_APPROVED', message: 'x', recovery_action: 'DO_ANYTHING' } as never,
        makeTraceability(),
      ),
    ).toThrow(/recovery_action/);

    expect(() =>
      failureEnvelope({ code: 'E0_NOT_APPROVED', message: '  ', recovery_action: 'STOP_AND_RENDER_E0_APPROVAL_CARD' } as never, makeTraceability()),
    ).toThrow(/message/);

    expect(() => failureEnvelope(null as never, makeTraceability())).toThrow(/error/);
  });

  it.each(TRACEABILITY_KEYS)('反向：两种信封对溯源键 %s 的缺失与空白均逐键拒绝', (key) => {
    const missing: Record<string, unknown> = { ...makeTraceability() };
    delete missing[key];
    const blank = { ...makeTraceability(), [key]: '   ' };
    const error = createFailClosedError('E0_NOT_APPROVED', 'E0 未审批');

    expect(() => successEnvelope({}, missing as never)).toThrow(key);
    expect(() => failureEnvelope(error, missing as never)).toThrow(key);
    expect(() => successEnvelope({}, blank)).toThrow(key);
    expect(() => failureEnvelope(error, blank)).toThrow(key);
  });

  it('反向：successEnvelope 与 failureEnvelope 拒绝 null traceability', () => {
    const error = createFailClosedError('E0_NOT_APPROVED', 'E0 未审批');
    expect(() => successEnvelope({}, null as never)).toThrow(/traceability/);
    expect(() => failureEnvelope(error, null as never)).toThrow(/traceability/);
  });

  it('反向：failureEnvelope 拒绝非对象诊断上下文', () => {
    const error = createFailClosedError('E0_NOT_APPROVED', 'E0 未审批');

    expect(() => failureEnvelope(error, makeTraceability(), [] as never)).toThrow(/diagnostics/);
    expect(() => failureEnvelope(error, makeTraceability(), 'ctx' as never)).toThrow(/diagnostics/);
  });

  it('禁止副作用：信封 / error / traceability 冻结，严格模式改写抛错且值不变', () => {
    const envelope = failureEnvelope(
      createFailClosedError('DISCOUNT_BELOW_70', '折扣触碰 7.0 折红线'),
      makeTraceability(),
      { proposed_discount: 0.65 },
    );

    expect(Object.isFrozen(envelope)).toBe(true);
    expect(Object.isFrozen(envelope.error)).toBe(true);
    expect(Object.isFrozen(envelope.traceability)).toBe(true);

    expect(() => {
      (envelope as unknown as Record<string, unknown>).ok = true;
    }).toThrow(TypeError);
    expect(envelope.ok).toBe(false);

    expect(() => {
      (envelope.error as unknown as Record<string, unknown>).code = 'PROXY_SCORE_DISABLED';
    }).toThrow(TypeError);
    expect(envelope.error.code).toBe('DISCOUNT_BELOW_70');

    expect(() => {
      (envelope.traceability as unknown as Record<string, string>).ao_rule_version = 'forged';
    }).toThrow(TypeError);
    expect(envelope.traceability.ao_rule_version).toBe('ao-rules-v2.0.0');
  });

  it('禁止副作用：调用方传入的 data / 诊断对象未被冻结、未被改写', () => {
    const data = { a: 1, nested: { b: 2 } };
    const success = successEnvelope(data, makeTraceability());

    expect(Object.isFrozen(data)).toBe(false);
    expect(Object.isFrozen(success.data)).toBe(false);
    expect(success.data).toBe(data);
    expect(data).toEqual({ a: 1, nested: { b: 2 } });

    data.a = 99;
    expect(success.data.a).toBe(99);

    const diagnostics = { current_uv: 1420, required_uv: 2000 };
    const failure = failureEnvelope(
      createFailClosedError('INSUFFICIENT_UV_SAMPLE', UV_MESSAGE),
      makeTraceability(),
      diagnostics,
    );

    expect(Object.isFrozen(diagnostics)).toBe(false);
    expect(diagnostics).toEqual({ current_uv: 1420, required_uv: 2000 });
    expect(failure.data).toEqual({ current_uv: 1420, required_uv: 2000 });
    expect(failure.data).toBe(diagnostics);
  });
});