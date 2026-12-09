import { describe, expect, it } from 'vitest';
import {
  AO_CODE_VERSION,
  AO_RULE_VERSION,
  TRACEABILITY_KEYS,
  TRACEABILITY_MANDATORY_KEYS,
  createTraceability,
} from './index.js';
import type { Traceability, TraceabilityInput } from './index.js';

const FIXED_CLOCK = (): Date => new Date('2026-12-08T03:04:05.678Z');

const BASE_INPUT: TraceabilityInput = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261207-01',
  doa_contract_version: '1.0.0',
};

function create(input: TraceabilityInput = BASE_INPUT, now: () => Date = FIXED_CLOCK): Traceability {
  return createTraceability(input, { now });
}

describe('溯源元包 Traceability（AO-BASE-02 / R1 / R11）', () => {
  it('正向：7 个键、顺序与 TRACEABILITY_KEYS 完全一致，executed_at 为注入时钟的 ISO-8601 UTC', () => {
    const traceability = create();

    expect(TRACEABILITY_MANDATORY_KEYS).toEqual([
      'dda_contract_version',
      'dda_snapshot_id',
      'doa_contract_version',
      'ao_rule_version',
      'external_model_version',
    ]);
    expect([...TRACEABILITY_KEYS]).toEqual([
      'dda_contract_version',
      'dda_snapshot_id',
      'doa_contract_version',
      'ao_rule_version',
      'external_model_version',
      'ao_code_version',
      'executed_at',
    ]);
    expect(Object.keys(traceability)).toEqual([...TRACEABILITY_KEYS]);
    expect(traceability.executed_at).toBe('2026-12-08T03:04:05.678Z');
  });

  it('默认值：ao_rule_version 取 AO_RULE_VERSION；external_model_version 缺省或 null 时为 N/A；显式字符串原样保留', () => {
    const byDefault = create();
    expect(byDefault.ao_rule_version).toBe('ao-rules-v2.0.0');
    expect(byDefault.ao_rule_version).toBe(AO_RULE_VERSION);
    expect(byDefault.external_model_version).toBe('N/A');
    expect(byDefault.ao_code_version).toBe(AO_CODE_VERSION);
    expect(byDefault.ao_code_version).toBe('0.1.0');

    const withNull = create({ ...BASE_INPUT, external_model_version: null });
    expect(withNull.external_model_version).toBe('N/A');

    const withModel = create({ ...BASE_INPUT, external_model_version: 'newprod-forecast-v3.2.1' });
    expect(withModel.external_model_version).toBe('newprod-forecast-v3.2.1');

    const withRuleOverride = create({ ...BASE_INPUT, ao_rule_version: 'ao-rules-v9.9.9' });
    expect(withRuleOverride.ao_rule_version).toBe('ao-rules-v9.9.9');
  });

  const UPSTREAM_KEYS = [
    'dda_contract_version',
    'dda_snapshot_id',
    'doa_contract_version',
  ] as const;
  const INVALID_UPSTREAM_VALUES: readonly unknown[] = [undefined, '', '   ', '\t\n', 42, null, {}, []];

  for (const key of UPSTREAM_KEYS) {
    for (const invalid of INVALID_UPSTREAM_VALUES) {
      it(`反向：上游必填键 ${key} 收到 ${JSON.stringify(invalid) ?? String(invalid)} 时抛错并点名该键`, () => {
        const input = { ...BASE_INPUT, [key]: invalid } as unknown as TraceabilityInput;
        expect(() => createTraceability(input, { now: FIXED_CLOCK })).toThrow(new RegExp(key));
      });
    }
  }

  it('反向：external_model_version 为空白串 / 数字 / 对象时抛错', () => {
    for (const invalid of ['', '   ', 42, {}, []] as unknown[]) {
      const input = {
        ...BASE_INPUT,
        external_model_version: invalid,
      } as unknown as TraceabilityInput;
      expect(() => createTraceability(input, { now: FIXED_CLOCK })).toThrow(/external_model_version/);
    }
  });

  it('反向：显式传入空白的 ao_rule_version 时抛错（而不是静默回退默认值）', () => {
    const input = { ...BASE_INPUT, ao_rule_version: '  ' } as unknown as TraceabilityInput;
    expect(() => createTraceability(input, { now: FIXED_CLOCK })).toThrow(/ao_rule_version/);
  });

  it('反向：input 本身为 null / 非对象时抛错', () => {
    for (const invalid of [null, undefined, 'x', 7] as unknown[]) {
      expect(() =>
        createTraceability(invalid as unknown as TraceabilityInput, { now: FIXED_CLOCK }),
      ).toThrow(/traceability/i);
    }
  });

  it('反向：注入时钟返回非法 Date 时抛错', () => {
    expect(() => createTraceability(BASE_INPUT, { now: () => new Date(Number.NaN) })).toThrow(
      /executed_at/,
    );
  });

  it('边界：executed_at 随注入时钟变化（不是写死值）', () => {
    const first = create(BASE_INPUT, () => new Date('2026-01-02T03:04:05.000Z'));
    const second = create(BASE_INPUT, () => new Date('2027-09-10T11:12:13.000Z'));

    expect(first.executed_at).toBe('2026-01-02T03:04:05.000Z');
    expect(second.executed_at).toBe('2027-09-10T11:12:13.000Z');
    expect(first.executed_at).not.toBe(second.executed_at);
  });

  it('边界：未注入时钟时使用系统时间且为可解析的 UTC ISO-8601 字符串', () => {
    const traceability = createTraceability(BASE_INPUT);
    expect(traceability.executed_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Number.isNaN(Date.parse(traceability.executed_at))).toBe(false);
  });

  it('禁止副作用：返回对象与键清单已冻结，严格模式改写抛错且值不变', () => {
    const traceability = create();

    expect(Object.isFrozen(traceability)).toBe(true);
    expect(Object.isFrozen(TRACEABILITY_KEYS)).toBe(true);
    expect(Object.isFrozen(TRACEABILITY_MANDATORY_KEYS)).toBe(true);

    expect(() => {
      (traceability as unknown as Record<string, string>).dda_snapshot_id = 'FORGED';
    }).toThrow(TypeError);
    expect(traceability.dda_snapshot_id).toBe('SNAP-SYN-20261207-01');

    expect(() => {
      (TRACEABILITY_KEYS as unknown as string[]).push('injected_key');
    }).toThrow(TypeError);
    expect(TRACEABILITY_KEYS).toHaveLength(7);

    expect(() => {
      (TRACEABILITY_MANDATORY_KEYS as unknown as string[]).pop();
    }).toThrow(TypeError);
    expect(TRACEABILITY_MANDATORY_KEYS).toHaveLength(5);
  });

  it('禁止副作用：调用方传入的 input 对象未被改写、也未被冻结', () => {
    const input: TraceabilityInput = { ...BASE_INPUT };
    const snapshot = structuredClone(input);

    createTraceability(input, { now: FIXED_CLOCK });

    expect(input).toEqual(snapshot);
    expect(Object.keys(input)).toEqual([
      'dda_contract_version',
      'dda_snapshot_id',
      'doa_contract_version',
    ]);
    expect(Object.isFrozen(input)).toBe(false);
  });
});