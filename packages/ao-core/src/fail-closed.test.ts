import { describe, expect, it } from 'vitest';
import {
  FAIL_CLOSED_ERROR_CATALOG,
  FAIL_CLOSED_ERROR_CODES,
  RECOVERY_ACTIONS,
  assertFailClosedCode,
  createFailClosedError,
  isFailClosedCode,
} from './index.js';
import type { FailClosedCode, RecoveryAction } from './index.js';

/** 期望值逐字取自规格书 §2.6「Fail-Closed 7 类硬门禁错误码总表」（行 876–882）。 */
const SPEC_TABLE = [
  {
    code: 'UNSUPPORTED_ENTITY',
    trigger_modules: ['M1', 'M3'],
    trigger_tools: ['ao_check_audience_and_pls', 'ao_eval_map_and_push'],
  },
  {
    code: 'PROXY_SCORE_DISABLED',
    trigger_modules: ['M1'],
    trigger_tools: ['ao_check_audience_and_pls'],
  },
  {
    code: 'E0_NOT_APPROVED',
    trigger_modules: ['M5'],
    trigger_tools: ['ao_issue_content_workorder'],
  },
  {
    code: 'Q4_INTERCEPT_REQUIRED',
    trigger_modules: ['M3'],
    trigger_tools: ['ao_eval_map_and_push'],
  },
  {
    code: 'DISCOUNT_BELOW_70',
    trigger_modules: ['M3', 'M5'],
    trigger_tools: ['ao_eval_map_and_push', 'ao_issue_content_workorder'],
  },
  {
    code: 'CLUSTERING_GATE_UNMET',
    trigger_modules: ['M6'],
    trigger_tools: ['ao_review_e1_and_export_proposal'],
  },
  {
    code: 'INSUFFICIENT_UV_SAMPLE',
    trigger_modules: ['M7'],
    trigger_tools: ['ao_audit_channel_transfer_and_eval'],
  },
] as const;

describe('7 类 Fail-Closed 错误码（AO-BASE-03 / R5）', () => {
  it('正向：恰好 7 个码，顺序与规格书 §2.6 表一致', () => {
    expect(FAIL_CLOSED_ERROR_CODES).toHaveLength(7);
    expect([...FAIL_CLOSED_ERROR_CODES]).toEqual(SPEC_TABLE.map((row) => row.code));
  });

  it('正向：目录键集合与码集合一致，且顺序一致', () => {
    expect(Object.keys(FAIL_CLOSED_ERROR_CATALOG)).toEqual([...FAIL_CLOSED_ERROR_CODES]);
  });

  for (const row of SPEC_TABLE) {
    it(`正向：${row.code} 的触发模块与工具逐项对齐 §2.6 表`, () => {
      const entry = FAIL_CLOSED_ERROR_CATALOG[row.code];
      expect(entry.code).toBe(row.code);
      expect([...entry.trigger_modules]).toEqual([...row.trigger_modules]);
      expect([...entry.trigger_tools]).toEqual([...row.trigger_tools]);
      expect(entry.recovery_action).toBe(RECOVERY_ACTIONS[row.code]);
    });
  }

  it('冻结值：INSUFFICIENT_UV_SAMPLE 的 recovery_action 恒为 DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP', () => {
    expect(RECOVERY_ACTIONS.INSUFFICIENT_UV_SAMPLE).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
    expect(FAIL_CLOSED_ERROR_CATALOG.INSUFFICIENT_UV_SAMPLE.recovery_action).toBe(
      'DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP',
    );
    expect(
      createFailClosedError('INSUFFICIENT_UV_SAMPLE', '样本不足').recovery_action,
    ).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
  });

  it('冻结值：7 个 recovery_action 互不重复且均为大写机器码', () => {
    const actions = Object.values(RECOVERY_ACTIONS);
    expect(actions).toHaveLength(7);
    expect(new Set(actions).size).toBe(7);
    for (const action of actions) {
      expect(action).toMatch(/^[A-Z0-9_]+$/);
    }
  });

  it('正向：createFailClosedError 的键顺序为 code, message, recovery_action 且对象冻结', () => {
    const error = createFailClosedError('UNSUPPORTED_ENTITY', '三平台安检红灯');
    expect(Object.keys(error)).toEqual(['code', 'message', 'recovery_action']);
    expect(error.code).toBe('UNSUPPORTED_ENTITY');
    expect(error.message).toBe('三平台安检红灯');
    expect(error.recovery_action).toBe('BLOCK_M3_AND_EXPLAIN_CONFLICT');
    expect(Object.isFrozen(error)).toBe(true);
  });

  it('正向：assertFailClosedCode 接受全部合法码并原样返回', () => {
    for (const code of FAIL_CLOSED_ERROR_CODES) {
      expect(assertFailClosedCode(code)).toBe(code);
      expect(isFailClosedCode(code)).toBe(true);
    }
  });

  it('反向：isFailClosedCode 对未知码、小写码、空串、null、非字符串均为 false', () => {
    for (const invalid of [
      'NOPE',
      'unsupported_entity',
      '',
      '  ',
      null,
      undefined,
      42,
      {},
      [],
      true,
    ] as unknown[]) {
      expect(isFailClosedCode(invalid)).toBe(false);
    }
  });

  it('反向：assertFailClosedCode 对未知码抛错且信息含该非法值', () => {
    expect(() => assertFailClosedCode('NOPE')).toThrow(/NOPE/);
    expect(() => assertFailClosedCode('unsupported_entity')).toThrow(/unsupported_entity/);
    expect(() => assertFailClosedCode(null)).toThrow(/null/);
  });

  it('反向：assertFailClosedCode 在错误信息里带上非字符串非法值', () => {
    expect(() => assertFailClosedCode(42)).toThrow(/42/);
    expect(() => assertFailClosedCode(true)).toThrow(/true/);
    expect(() => assertFailClosedCode({ code: 'UNSUPPORTED_ENTITY' })).toThrow(/object/);
    expect(() => assertFailClosedCode(['UNSUPPORTED_ENTITY'])).toThrow(/array/);
  });

  it('反向：createFailClosedError 拒绝未知码与空白消息', () => {
    expect(() => createFailClosedError('NOPE' as never, 'x')).toThrow(/NOPE/);
    expect(() => createFailClosedError('E0_NOT_APPROVED', '')).toThrow(/message/);
    expect(() => createFailClosedError('E0_NOT_APPROVED', '   ')).toThrow(/message/);
  });

  it('类型层拒绝：未知码不能作为 FailClosedCode，也不能直接传入 createFailClosedError（由 pnpm typecheck 守卫）', () => {
    // @ts-expect-error 'NOPE' 不属于 FailClosedCode
    const invalidCode: FailClosedCode = 'NOPE';
    expect(invalidCode).toBe('NOPE');

    expect(() => {
      // @ts-expect-error 未知码在类型层即被拒绝，运行时再兜一层
      createFailClosedError('NOPE', 'x');
    }).toThrow(/NOPE/);

    // @ts-expect-error recovery_action 仅接受目录内定义的机器码
    const invalidAction: RecoveryAction = 'DO_ANYTHING';
    expect(invalidAction).toBe('DO_ANYTHING');
  });

  it('禁止副作用：码表、恢复动作表与目录对象冻结，push / 赋值 / delete 后内容不变', () => {
    expect(Object.isFrozen(FAIL_CLOSED_ERROR_CODES)).toBe(true);
    expect(Object.isFrozen(RECOVERY_ACTIONS)).toBe(true);
    expect(Object.isFrozen(FAIL_CLOSED_ERROR_CATALOG)).toBe(true);

    for (const entry of Object.values(FAIL_CLOSED_ERROR_CATALOG)) {
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(entry.trigger_modules)).toBe(true);
      expect(Object.isFrozen(entry.trigger_tools)).toBe(true);
    }

    expect(() => {
      (FAIL_CLOSED_ERROR_CODES as unknown as string[]).push('FAKE_CODE');
    }).toThrow(TypeError);
    expect(FAIL_CLOSED_ERROR_CODES).toHaveLength(7);

    expect(() => {
      (RECOVERY_ACTIONS as unknown as Record<string, string>).INSUFFICIENT_UV_SAMPLE = 'SKIP';
    }).toThrow(TypeError);
    expect(RECOVERY_ACTIONS.INSUFFICIENT_UV_SAMPLE).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');

    expect(() => {
      delete (FAIL_CLOSED_ERROR_CATALOG as unknown as Record<string, unknown>).UNSUPPORTED_ENTITY;
    }).toThrow(TypeError);
    expect(Object.keys(FAIL_CLOSED_ERROR_CATALOG)).toHaveLength(7);

    expect(() => {
      (FAIL_CLOSED_ERROR_CATALOG.UNSUPPORTED_ENTITY.trigger_modules as unknown as string[]).push(
        'M7',
      );
    }).toThrow(TypeError);
    expect([...FAIL_CLOSED_ERROR_CATALOG.UNSUPPORTED_ENTITY.trigger_modules]).toEqual(['M1', 'M3']);
  });
});