import { describe, expect, it } from 'vitest';
import { RuntimeStoreError } from './errors.js';
import {
  RUNTIME_LEDGERS,
  RUNTIME_TABLE_NAMES,
  isRuntimeTableName,
  primaryKeyOf,
} from './ledgers.js';
import type { RuntimeTableName } from './ledgers.js';

/** PRD 第 914–928 行 §5.6 的 9 张逻辑台账逐字抄录（顺序、表名、逻辑主键、归属模块）。 */
const EXPECTED_LEDGERS = [
  { table: 'ao_pls_assessment_snapshot', primary_key: 'assessment_id', module: 'M1' },
  { table: 'ao_e0_ai_draft_approval', primary_key: 'approval_id', module: 'M2' },
  { table: 'ao_map_soft_override_audit', primary_key: 'override_id', module: 'M3' },
  { table: 'ao_assortment_plan', primary_key: 'plan_id', module: 'M4' },
  { table: 'ao_content_work_order', primary_key: 'work_order_code', module: 'M5' },
  { table: 'ao_e1_benefit_evolution', primary_key: 'evolution_id', module: 'M6' },
  { table: 'ao_transfer_allocation_ledger', primary_key: 'ledger_id', module: 'M7' },
  { table: 'ao_model_deviation_report', primary_key: 'report_id', module: 'M7' },
  { table: 'ao_config_rule_audit', primary_key: 'config_audit_id', module: 'Config' },
] as const;

describe('AO Runtime 台账注册表（AO-BASE-05 / R4）', () => {
  it('RUNTIME_LEDGERS 恰为 PRD §5.6 的 9 张台账，顺序 / 主键 / 模块逐项一致', () => {
    expect(RUNTIME_LEDGERS).toEqual(EXPECTED_LEDGERS);
    expect(RUNTIME_LEDGERS).toHaveLength(9);
    expect(RUNTIME_TABLE_NAMES).toEqual(EXPECTED_LEDGERS.map((entry) => entry.table));
  });

  it('注册表与其条目全部冻结，改写抛错', () => {
    expect(Object.isFrozen(RUNTIME_LEDGERS)).toBe(true);
    expect(Object.isFrozen(RUNTIME_TABLE_NAMES)).toBe(true);
    for (const ledger of RUNTIME_LEDGERS) {
      expect(Object.isFrozen(ledger)).toBe(true);
      expect(() => {
        (ledger as unknown as { module: string }).module = 'M1';
      }).toThrow(TypeError);
    }
    expect(() => {
      (RUNTIME_LEDGERS as unknown as { pop: () => unknown }).pop();
    }).toThrow(TypeError);
    expect(() => {
      (RUNTIME_TABLE_NAMES as unknown as { push: (value: string) => unknown }).push('x');
    }).toThrow(TypeError);
  });

  it('isRuntimeTableName 只接受 9 个台账名', () => {
    for (const table of RUNTIME_TABLE_NAMES) {
      expect(isRuntimeTableName(table)).toBe(true);
    }
    for (const invalid of [
      'ao_unknown_table',
      'AO_ASSORTMENT_PLAN',
      'ao_assortment_plan ',
      '',
      null,
      undefined,
      42,
      {},
      ['ao_assortment_plan'],
    ]) {
      expect(isRuntimeTableName(invalid), String(invalid)).toBe(false);
    }
  });

  it('primaryKeyOf 返回逻辑主键；未知表名抛带 code 的 RuntimeStoreError', () => {
    for (const ledger of EXPECTED_LEDGERS) {
      expect(primaryKeyOf(ledger.table)).toBe(ledger.primary_key);
    }
    try {
      primaryKeyOf('ao_unknown_table' as RuntimeTableName);
      throw new Error('期望 primaryKeyOf 抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(RuntimeStoreError);
      expect((error as RuntimeStoreError).code).toBe('AO_RUNTIME_TABLE_UNKNOWN');
      expect((error as RuntimeStoreError).message).toContain('ao_unknown_table');
    }
  });
});