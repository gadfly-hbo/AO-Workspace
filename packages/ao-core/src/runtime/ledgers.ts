import { RuntimeStoreError } from './errors.js';

/**
 * PRD 第 914–928 行 §5.6 的 9 张 AO 自有运行库逻辑台账（R4）。
 * 表名、逻辑主键与归属模块逐字取自该表；顺序也保持一致。
 */
const LEDGER_SEEDS = [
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

export type RuntimeTableName = (typeof LEDGER_SEEDS)[number]['table'];

export type LedgerModule = (typeof LEDGER_SEEDS)[number]['module'];

export interface RuntimeLedgerDefinition {
  readonly table: RuntimeTableName;
  readonly primary_key: string;
  readonly module: LedgerModule;
}

/** 冻结的台账注册表：拒绝写入 9 张台账以外的任意表。 */
export const RUNTIME_LEDGERS: readonly RuntimeLedgerDefinition[] = Object.freeze(
  LEDGER_SEEDS.map((seed) =>
    Object.freeze({
      table: seed.table,
      primary_key: seed.primary_key,
      module: seed.module,
    }),
  ),
);

export const RUNTIME_TABLE_NAMES: readonly RuntimeTableName[] = Object.freeze(
  LEDGER_SEEDS.map((seed) => seed.table),
);

const LEDGER_BY_TABLE: ReadonlyMap<RuntimeTableName, RuntimeLedgerDefinition> = new Map(
  RUNTIME_LEDGERS.map((ledger) => [ledger.table, ledger]),
);

export function isRuntimeTableName(value: unknown): value is RuntimeTableName {
  return typeof value === 'string' && LEDGER_BY_TABLE.has(value as RuntimeTableName);
}

/** 取台账的逻辑主键列名；未知表名抛 `AO_RUNTIME_TABLE_UNKNOWN`。 */
export function primaryKeyOf(table: RuntimeTableName): string {
  const ledger = LEDGER_BY_TABLE.get(table);
  if (ledger === undefined) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_TABLE_UNKNOWN',
      `未登记的 AO Runtime 台账表：${JSON.stringify(table)}；允许值：${RUNTIME_TABLE_NAMES.join(', ')}`,
    );
  }
  return ledger.primary_key;
}