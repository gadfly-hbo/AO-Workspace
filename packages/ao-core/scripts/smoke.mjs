import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENTRY = join(HERE, '..', 'dist', 'index.js');

const EXPECTED_EXPORTS = [
  'AO_CODE_VERSION',
  'AO_RULE_VERSION',
  'TRACEABILITY_MANDATORY_KEYS',
  'TRACEABILITY_KEYS',
  'createTraceability',
  'FAIL_CLOSED_ERROR_CODES',
  'RECOVERY_ACTIONS',
  'FAIL_CLOSED_ERROR_CATALOG',
  'isFailClosedCode',
  'assertFailClosedCode',
  'createFailClosedError',
  'successEnvelope',
  'failureEnvelope',
  'RUNTIME_LEDGERS',
  'RUNTIME_TABLE_NAMES',
  'isRuntimeTableName',
  'primaryKeyOf',
  'RUNTIME_DB_PATH_ENV',
  'resolveRuntimeDbPath',
  'discoverRepoRoots',
  'RuntimeStoreError',
  'openRuntimeStore',
  'openRuntimeStoreFromEnv',
  'RUNTIME_MUTATED_EVENT',
  'createRuntimeEventBus',
  'createRuntimeMutatedEvent',
];

function fail(message) {
  console.error(`[smoke] FAIL: ${message}`);
  process.exit(1);
}

const mod = await import(pathToFileURL(ENTRY).href);

const missing = EXPECTED_EXPORTS.filter((name) => !(name in mod));
if (missing.length > 0) {
  fail(`dist/index.js 缺少公开导出：${missing.join(', ')}`);
}

const traceability = mod.createTraceability(
  {
    dda_contract_version: '1.0.0',
    dda_snapshot_id: 'SNAP-SYN-20261207-01',
    doa_contract_version: '1.0.0',
  },
  { now: () => new Date('2026-12-08T03:04:05.678Z') },
);

const success = mod.successEnvelope({}, traceability);
if (success.ok !== true || success.error !== null) {
  fail('成功信封应满足 ok=true 且 error=null');
}
if (Object.keys(success).join(',') !== 'ok,data,error,traceability') {
  fail(`成功信封键顺序异常：${Object.keys(success).join(',')}`);
}

const failure = mod.failureEnvelope(
  mod.createFailClosedError('INSUFFICIENT_UV_SAMPLE', '样本不足'),
  traceability,
);
if (failure.ok !== false || failure.data !== null) {
  fail('Fail-Closed 信封应满足 ok=false 且无诊断上下文时 data=null');
}
if (failure.error.recovery_action !== 'DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP') {
  fail(`INSUFFICIENT_UV_SAMPLE 的 recovery_action 异常：${failure.error.recovery_action}`);
}
if (mod.FAIL_CLOSED_ERROR_CODES.length !== 7 || !Object.isFrozen(mod.FAIL_CLOSED_ERROR_CODES)) {
  fail('FAIL_CLOSED_ERROR_CODES 应为 7 项且已冻结');
}

// 真实读写冒烟：外部化 Runtime Store（临时目录，用例后清理）
const tmpDir = mkdtempSync(join(tmpdir(), 'ao-smoke-runtime-'));
const dbPath = join(tmpDir, 'runtime.db');
let store = null;
try {
  const runtimeTraceability = mod.createTraceability(
    {
      dda_contract_version: '1.0.0',
      dda_snapshot_id: 'SNAP-SYN-SMOKE-0001',
      doa_contract_version: '1.0.0',
    },
    { now: () => new Date('2026-12-08T03:04:05.678Z') },
  );
  store = mod.openRuntimeStore({ dbPath, extraRepoRoots: [] });
  if (store.dbPath !== dbPath) fail(`store.dbPath 应为注入路径，实际 ${store.dbPath}`);
  if (!store.dbPath.startsWith(tmpDir + sep)) fail('数据库文件未落在临时注入目录');

  const inserted = store.insert(
    'ao_assortment_plan',
    { id: 'PLAN-SYN-SMOKE-001', data: { plan_id: 'PLAN-SYN-SMOKE-001', target_slots_k: 16 } },
    { traceability: runtimeTraceability },
  );
  if (inserted.id !== 'PLAN-SYN-SMOKE-001') fail('insert 返回记录 ID 异常');
  const read = store.get('ao_assortment_plan', 'PLAN-SYN-SMOKE-001');
  if (read === null || read.data.target_slots_k !== 16) fail('insert 后 get 读取不一致');

  let rolledBack = false;
  try {
    store.transaction((tx) => {
      tx.insert(
        'ao_assortment_plan',
        { id: 'PLAN-SYN-SMOKE-002', data: { plan_id: 'PLAN-SYN-SMOKE-002' } },
        { traceability: runtimeTraceability },
      );
      throw new Error('smoke rollback');
    });
  } catch (error) {
    rolledBack = error instanceof Error && error.message === 'smoke rollback';
  }
  if (!rolledBack) fail('事务回滚未把回调错误原样抛出');
  if (store.get('ao_assortment_plan', 'PLAN-SYN-SMOKE-002') !== null) {
    fail('事务回滚后仍能读到未提交记录');
  }

  store.close();
  const leftovers = readdirSync(tmpDir);
  if (!leftovers.includes('runtime.db')) fail('关闭后临时目录缺少 runtime.db');
  if (leftovers.length !== 1) fail(`关闭后临时目录应只剩 runtime.db，实际 ${leftovers.join(', ')}`);
  store = null;
} finally {
  if (store !== null) store.close();
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log(
  `[smoke] OK: dist ESM 可直接加载，公开导出 ${EXPECTED_EXPORTS.length} 项、信封行为与 Runtime Store 真实读写核对通过`,
);