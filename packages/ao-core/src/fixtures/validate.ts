import { TRACEABILITY_KEYS } from '../traceability.js';
import {
  FIXTURE_IDS,
  FIXTURE_MODULE_BY_ID,
} from './types.js';
import type { FixtureId, FixtureModule, SyntheticFixture } from './types.js';
import {
  SYNTHETIC_ID_MARK,
  SYNTHETIC_NAME_MARK,
  WORK_ORDER_CODE_PATTERN,
  deepFreeze,
  hasSyntheticName,
  isRatio,
  isSyntheticId,
} from './synthetic.js';

const FIXTURE_ID_SET: ReadonlySet<string> = new Set<string>(FIXTURE_IDS);

/** 年龄三段占比不是 `*_ratio` / `*_rate` 命名，按字段名显式纳入 [0, 1] 校验。 */
const AGE_SHARE_KEYS: ReadonlySet<string> = new Set(['age_le30', 'age_31_40', 'age_ge41']);

function fail(path: string, reason: string): never {
  throw new Error(`合成夹具校验失败：${path} ${reason}`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return String(value);
}

function requireNonBlankString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(path, `必须是非空字符串，实际收到 ${describeValue(value)}`);
  }
  return value;
}

function assertTraceability(value: unknown): void {
  if (!isPlainObject(value)) {
    fail('traceability', '必须是对象');
  }
  for (const key of TRACEABILITY_KEYS) {
    requireNonBlankString(value[key], `traceability.${key}`);
  }
  const snapshotId = value.dda_snapshot_id;
  if (typeof snapshotId !== 'string' || !snapshotId.includes('SYN')) {
    fail(
      'traceability.dda_snapshot_id',
      `必须含合成标记 SYN，实际收到 ${describeValue(snapshotId)}`,
    );
  }
  const externalModelVersion = value.external_model_version;
  if (
    typeof externalModelVersion === 'string' &&
    externalModelVersion !== 'N/A' &&
    !externalModelVersion.includes('SYN')
  ) {
    fail(
      'traceability.external_model_version',
      `非 N/A 时必须含合成标记 SYN，实际收到 ${describeValue(externalModelVersion)}`,
    );
  }
}

/**
 * 递归扫描整个夹具：数组、嵌套对象都要走到。
 * 规则：`*_id` / 嵌套 `id` 必须含 `-SYN-`；`*_name` 必须含「合成」；
 * `*_ratio` / `*_rate` 与年龄三段占比（`age_le30` / `age_31_40` / `age_ge41`）必须在 [0, 1]；
 * `work_order_code` 仅允许冻结格式 `CG-YYMM-NNNNN`。
 */
function scanNested(value: unknown, path: string, isRoot: boolean): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      scanNested(item, `${path}[${index}]`, false);
    });
    return;
  }
  if (!isPlainObject(value)) return;

  for (const [key, fieldValue] of Object.entries(value)) {
    const fieldPath = path === '' ? key : `${path}.${key}`;
    if (key === 'id' && isRoot) {
      // 夹具自身 id 取值 MOCK-0x，是 ID 命名约定的唯一例外。
      continue;
    }
    if (key === 'work_order_code') {
      if (typeof fieldValue !== 'string' || !WORK_ORDER_CODE_PATTERN.test(fieldValue)) {
        fail(fieldPath, `必须匹配工单短码格式 ^CG-\\d{4}-\\d{5}$，实际收到 ${describeValue(fieldValue)}`);
      }
      continue;
    }
    if (key === 'id' || key.endsWith('_id')) {
      if (fieldValue === null || fieldValue === undefined) continue;
      if (!isSyntheticId(fieldValue)) {
        fail(
          fieldPath,
          `业务实体 ID 必须含合成段 ${SYNTHETIC_ID_MARK}，实际收到 ${describeValue(fieldValue)}`,
        );
      }
      continue;
    }
    if (key.endsWith('_name')) {
      if (fieldValue === null || fieldValue === undefined) continue;
      if (!hasSyntheticName(fieldValue)) {
        fail(
          fieldPath,
          `显示名称必须含「${SYNTHETIC_NAME_MARK}」二字，实际收到 ${describeValue(fieldValue)}`,
        );
      }
      continue;
    }
    if (key.endsWith('_ratio') || key.endsWith('_rate') || AGE_SHARE_KEYS.has(key)) {
      if (fieldValue === null || fieldValue === undefined) continue;
      if (!isRatio(fieldValue)) {
        fail(
          fieldPath,
          `比率必须为 0–1 小数，实际收到 ${describeValue(fieldValue)}`,
        );
      }
      continue;
    }
    scanNested(fieldValue, fieldPath, false);
  }
}

/**
 * 合成黄金夹具校验器：结构、合成标记、编号与模块对应、ID / 命名约定、
 * 比率区间、溯源元包与整棵对象树逐层递归检查；任何违规都抛错并带字段路径。
 */
export function assertSyntheticFixture(value: unknown): SyntheticFixture {
  if (!isPlainObject(value)) {
    fail('fixture', `必须是对象，实际收到 ${describeValue(value)}`);
  }

  for (const key of ['id', 'synthetic', 'module', 'description', 'traceability', 'data', 'expected']) {
    if (!Object.hasOwn(value, key)) {
      fail(key, '缺少必填键');
    }
  }

  if (value.synthetic !== true) {
    fail('synthetic', `必须为字面量 true，实际收到 ${describeValue(value.synthetic)}`);
  }

  const id = value.id;
  if (typeof id !== 'string' || !FIXTURE_ID_SET.has(id)) {
    fail('id', `必须是 ${FIXTURE_IDS.join(' / ')} 之一，实际收到 ${describeValue(id)}`);
  }
  const fixtureId = id as FixtureId;

  const expectedModule: FixtureModule = FIXTURE_MODULE_BY_ID[fixtureId];
  if (value.module !== expectedModule) {
    fail(
      'module',
      `必须与夹具编号对应为 ${expectedModule}，实际收到 ${describeValue(value.module)}`,
    );
  }

  requireNonBlankString(value.description, 'description');
  assertTraceability(value.traceability);

  if (!isPlainObject(value.data)) {
    fail('data', `必须是对象，实际收到 ${describeValue(value.data)}`);
  }
  if (!isPlainObject(value.expected)) {
    fail('expected', `必须是对象，实际收到 ${describeValue(value.expected)}`);
  }

  scanNested(value, '', true);

  return value as unknown as SyntheticFixture;
}

/** 构造夹具：加载即校验并深冻结，任何字段被改写都会在严格模式下抛错。 */
export function defineSyntheticFixture<Id extends FixtureId, Data, Expected>(
  fixture: SyntheticFixture<Id, Data, Expected>,
): SyntheticFixture<Id, Data, Expected> {
  assertSyntheticFixture(fixture);
  return deepFreeze(fixture);
}