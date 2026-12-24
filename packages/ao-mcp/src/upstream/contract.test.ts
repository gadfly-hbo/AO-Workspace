import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DDA_CONTRACT_PATH_ENV,
  SYNTHETIC_DDA_CONTRACT,
  loadDdaContractFromEnv,
  loadDdaContractFromPath,
  parseDdaContract,
  validateDdaContract,
} from './contract.js';
import { UpstreamReadonlyError } from './security.js';
import type { DdaContractFs } from './contract.js';
import type { UpstreamReadonlyErrorCode } from './security.js';

type MutableRecord = Record<string, unknown>;

function errorOf(fn: () => unknown): UpstreamReadonlyError {
  try {
    fn();
  } catch (error) {
    if (error instanceof UpstreamReadonlyError) return error;
    throw error;
  }
  throw new Error('期望抛出 UpstreamReadonlyError');
}

function contractErrorCodeOf(fn: () => unknown): UpstreamReadonlyErrorCode {
  return errorOf(fn).code;
}

/** 深拷贝合成契约并去掉冻结，供拒绝路径逐条变异（不触碰原常量）。 */
function cloneSyntheticContract(): MutableRecord {
  return JSON.parse(JSON.stringify(SYNTHETIC_DDA_CONTRACT)) as MutableRecord;
}

function arrayField(record: MutableRecord, key: string): unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) throw new Error(`字段 ${key} 不是数组`);
  return value;
}

function objectAt(array: unknown[], index: number): MutableRecord {
  const item = array[index];
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new Error(`数组下标 ${index} 不是对象`);
  }
  return item as MutableRecord;
}

function assetAt(contract: MutableRecord, index: number): MutableRecord {
  return objectAt(arrayField(contract, 'assets'), index);
}

function contractWithAssetMutation(
  index: number,
  mutate: (asset: MutableRecord) => void,
): MutableRecord {
  const contract = cloneSyntheticContract();
  mutate(assetAt(contract, index));
  return contract;
}

interface RecordingFs extends DdaContractFs {
  readonly calls: string[];
}

function fakeFs(
  outcome: { readonly text: string } | { readonly error: unknown },
): RecordingFs {
  const calls: string[] = [];
  return Object.freeze({
    calls,
    readFileSync: (path: string, encoding: 'utf8'): string => {
      calls.push(`${path}:${encoding}`);
      if ('error' in outcome) throw outcome.error;
      return outcome.text;
    },
  });
}

const SYNTHETIC_TEXT = JSON.stringify(SYNTHETIC_DDA_CONTRACT);
const CONTRACT_PATH = '/synthetic/dda-contract-v1.json';

describe('DDA 契约本地校验（AO-P2-03 / dda-collaboration §2）', () => {
  it('合成契约样本通过校验并产出冻结摘要', () => {
    expect(SYNTHETIC_DDA_CONTRACT.contract_id).toBe('domain-data-contract');
    expect(SYNTHETIC_DDA_CONTRACT.version).toBe('1.0.1');
    expect(SYNTHETIC_DDA_CONTRACT.status).toBe('active');
    expect(SYNTHETIC_DDA_CONTRACT.access.read_only).toBe(true);
    expect(SYNTHETIC_DDA_CONTRACT.synthetic).toBe(true);

    const summary = validateDdaContract(SYNTHETIC_DDA_CONTRACT);
    expect(summary.contract_id).toBe('domain-data-contract');
    expect(summary.version).toBe('1.0.1');
    expect(summary.read_only).toBe(true);
    expect(summary.assets).toHaveLength(18);
    expect(summary.assets.filter((asset) => asset.domain === 'product')).toHaveLength(5);
    expect(summary.assets.filter((asset) => asset.domain === 'channel')).toHaveLength(4);
    expect(summary.assets.filter((asset) => asset.domain === 'audience')).toHaveLength(9);

    const assetIds = summary.assets.map((asset) => asset.asset_id);
    for (const required of [
      'product_style',
      'product_attr_snapshot',
      'channel_account',
      'portrait_context',
      'audience_portrait_fact',
    ]) {
      expect(assetIds).toContain(required);
    }

    expect(summary.incremental_gaps).toHaveLength(5);
    expect(summary.incremental_gaps.every((id) => assetIds.includes(id))).toBe(true);

    expect(summary.non_public_tables).toHaveLength(10);
    expect(summary.non_public_tables.every((table) => /^(ods_|meta_)/.test(table))).toBe(true);
    expect(summary.assets.every((asset) => !/^(ods_|meta_)/i.test(asset.table))).toBe(true);

    expect(Object.isFrozen(summary)).toBe(true);
    expect(Object.isFrozen(summary.assets)).toBe(true);
    expect(Object.isFrozen(summary.incremental_gaps)).toBe(true);
    expect(Object.isFrozen(summary.non_public_tables)).toBe(true);
    for (const asset of summary.assets) expect(Object.isFrozen(asset)).toBe(true);
    expect(Object.isFrozen(SYNTHETIC_DDA_CONTRACT)).toBe(true);
    expect(Object.isFrozen(SYNTHETIC_DDA_CONTRACT.assets)).toBe(true);
  });

  it('规则 1：contract_id 不符 → DDA_CONTRACT_ID_MISMATCH', () => {
    const contract = cloneSyntheticContract();
    contract['contract_id'] = 'other-contract';
    expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
      'DDA_CONTRACT_ID_MISMATCH',
    );
  });

  it('规则 2：主版本不符或版本格式无效 → 对应拒绝码', () => {
    const wrongMajor = cloneSyntheticContract();
    wrongMajor['version'] = '2.0.0';
    expect(contractErrorCodeOf(() => validateDdaContract(wrongMajor))).toBe(
      'DDA_CONTRACT_MAJOR_UNSUPPORTED',
    );
    for (const version of ['latest', '', 'v1.0.0', '.1']) {
      const invalid = cloneSyntheticContract();
      invalid['version'] = version;
      expect(contractErrorCodeOf(() => validateDdaContract(invalid))).toBe(
        'DDA_CONTRACT_VERSION_INVALID',
      );
    }
    for (const version of [1, null, undefined]) {
      const invalid = cloneSyntheticContract();
      invalid['version'] = version;
      expect(contractErrorCodeOf(() => validateDdaContract(invalid))).toBe(
        'DDA_CONTRACT_VERSION_INVALID',
      );
    }
  });

  it('规则 3：status 非 active → DDA_CONTRACT_NOT_ACTIVE', () => {
    const contract = cloneSyntheticContract();
    contract['status'] = 'draft';
    expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
      'DDA_CONTRACT_NOT_ACTIVE',
    );
  });

  it('规则 4：access.read_only 非 true 或缺失 → DDA_CONTRACT_NOT_READ_ONLY', () => {
    const readWrite = cloneSyntheticContract();
    readWrite['access'] = { read_only: false };
    expect(contractErrorCodeOf(() => validateDdaContract(readWrite))).toBe(
      'DDA_CONTRACT_NOT_READ_ONLY',
    );
    const missingAccess = cloneSyntheticContract();
    delete missingAccess['access'];
    expect(contractErrorCodeOf(() => validateDdaContract(missingAccess))).toBe(
      'DDA_CONTRACT_NOT_READ_ONLY',
    );
  });

  it('规则 5：assets 缺失 / 非数组 / 空 → DDA_CONTRACT_ASSETS_MISSING', () => {
    for (const assets of [[], 'not-an-array', null, undefined]) {
      const contract = cloneSyntheticContract();
      contract['assets'] = assets;
      expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
        'DDA_CONTRACT_ASSETS_MISSING',
      );
    }
    const missing = cloneSyntheticContract();
    delete missing['assets'];
    expect(contractErrorCodeOf(() => validateDdaContract(missing))).toBe(
      'DDA_CONTRACT_ASSETS_MISSING',
    );
  });

  it('规则 6：asset_id 缺失或重复 → DDA_CONTRACT_ASSET_ID_INVALID', () => {
    const duplicate = cloneSyntheticContract();
    assetAt(duplicate, 1)['asset_id'] = assetAt(duplicate, 0)['asset_id'];
    expect(contractErrorCodeOf(() => validateDdaContract(duplicate))).toBe(
      'DDA_CONTRACT_ASSET_ID_INVALID',
    );
    for (const badValue of [undefined, null, 42, '']) {
      const contract = cloneSyntheticContract();
      assetAt(contract, 2)['asset_id'] = badValue;
      expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
        'DDA_CONTRACT_ASSET_ID_INVALID',
      );
    }
  });

  it('规则 7：table 缺失或重复 → DDA_CONTRACT_TABLE_INVALID', () => {
    const duplicate = cloneSyntheticContract();
    assetAt(duplicate, 1)['table'] = assetAt(duplicate, 0)['table'];
    expect(contractErrorCodeOf(() => validateDdaContract(duplicate))).toBe(
      'DDA_CONTRACT_TABLE_INVALID',
    );
    for (const badValue of [undefined, null, 7, '']) {
      const contract = cloneSyntheticContract();
      assetAt(contract, 3)['table'] = badValue;
      expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
        'DDA_CONTRACT_TABLE_INVALID',
      );
    }
  });

  it('规则 8：缺少必需资产 → DDA_CONTRACT_REQUIRED_ASSET_MISSING', () => {
    const contract = cloneSyntheticContract();
    const assets = arrayField(contract, 'assets');
    contract['assets'] = assets.filter(
      (asset) =>
        typeof asset === 'object' &&
        asset !== null &&
        (asset as MutableRecord)['asset_id'] !== 'product_style',
    );
    const error = errorOf(() => validateDdaContract(contract));
    expect(error.code).toBe('DDA_CONTRACT_REQUIRED_ASSET_MISSING');
    expect(error.message).toContain('product_style');
  });

  it('规则 9：公共资产表以 ods_/meta_ 开头 → DDA_CONTRACT_PUBLIC_TABLE_DENIED', () => {
    for (const table of ['ods_product_style_raw', ' Meta_ingest_batch ', 'ODS_hidden']) {
      const contract = contractWithAssetMutation(0, (asset) => {
        asset['table'] = table;
      });
      expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
        'DDA_CONTRACT_PUBLIC_TABLE_DENIED',
      );
    }
  });

  it('规则 10：公共资产与非公开表存在交集 → DDA_CONTRACT_TABLE_OVERLAP', () => {
    const contract = cloneSyntheticContract();
    const publicTable = assetAt(contract, 0)['table'];
    arrayField(contract, 'non_public_tables').push(publicTable);
    expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
      'DDA_CONTRACT_TABLE_OVERLAP',
    );
  });

  it('附加 Fail-Closed：非对象契约、未知资产状态、资产项非对象', () => {
    for (const raw of [null, undefined, 'contract', 42, []]) {
      expect(contractErrorCodeOf(() => validateDdaContract(raw))).toBe(
        'DDA_CONTRACT_SHAPE_INVALID',
      );
    }
    const unknownStatus = contractWithAssetMutation(4, (asset) => {
      asset['status'] = 'unknown_status';
    });
    expect(contractErrorCodeOf(() => validateDdaContract(unknownStatus))).toBe(
      'DDA_CONTRACT_ASSET_STATUS_INVALID',
    );
    const nonObjectAsset = cloneSyntheticContract();
    arrayField(nonObjectAsset, 'assets').push('boom');
    expect(contractErrorCodeOf(() => validateDdaContract(nonObjectAsset))).toBe(
      'DDA_CONTRACT_ASSET_SHAPE_INVALID',
    );
    const nonArrayNonPublic = cloneSyntheticContract();
    nonArrayNonPublic['non_public_tables'] = 'ods_x';
    expect(contractErrorCodeOf(() => validateDdaContract(nonArrayNonPublic))).toBe(
      'DDA_CONTRACT_SHAPE_INVALID',
    );
  });

  it('按月度引用与订单范围核 1.3.x，拒绝伪装的旧缺口与 003', () => {
    const contract = cloneSyntheticContract();
    Object.assign(contract, {
      version: '1.3.1', schema_migration: '011',
      member_semantics: { coverage_snapshot_id: 'SNAP-202611-002' },
      member_order_semantics: { snapshot_kind: 'member_order_fact', coverage_snapshot_id: 'SNAP-202611-003',
        amount_rule: 'signed', refund_rule: 'display only' },
      declared_gaps: ['coupon_redemption', 'inventory_availability'],
    });
    for (const id of ['fact_member_monthly_active', 'dim_member_profile', 'fact_member_order_line']) {
      arrayField(contract, 'assets').push({ asset_id: id, table: id, domain: 'member', kind: id.startsWith('dim') ? 'dimension' : 'fact' });
    }
    // 只有两个非空描述的伪造订单声明不具备完整范围。
    expect(() => validateDdaContract(contract)).toThrow(/订单事实口径/);
    contract['version'] = '1.2.2';
    contract['schema_migration'] = '009';
    contract['declared_gaps'] = ['transaction_amount', 'refund', 'coupon_redemption'];
    delete contract['member_order_semantics'];
    arrayField(contract, 'assets').pop();
    arrayField(contract, 'assets').push({ asset_id: 'shop', table: 'dim_shop', domain: 'channel', kind: 'dimension' });
    expect(validateDdaContract(contract).declared_gaps).toEqual(contract['declared_gaps']);
    for (const delta of [
      { member_semantics: { coverage_snapshot_id: 'SNAP-202611-003' } },
      { declared_gaps: ['coupon_redemption', 'inventory_availability'] },
      { declared_gaps: ['coupon_redemption'] }, { version: '1.3.7' },
      { version: '1.3.1', member_order_semantics: {} }, { schema_migration: '007' },
    ]) expect(() => validateDdaContract({ ...contract, ...delta })).toThrow();
  });

  it('DDA 1.1.0 兼容（R0 修复）：逐资产省略 status 时归一为 available 并透传 declared_gaps', () => {
    const contract = cloneSyntheticContract();
    contract['version'] = '1.1.0';
    contract['declared_gaps'] = ['transaction_amount', 'refund', 'coupon_redemption'];
    const assets = arrayField(contract, 'assets');
    for (const item of assets) {
      delete (item as MutableRecord)['status'];
    }
    assets.push(
      { asset_id: 'fact_member_monthly_active', table: 'fact_member_monthly_active', domain: 'member', kind: 'fact' },
      { asset_id: 'dim_member_profile', table: 'dim_member_profile', domain: 'member', kind: 'dimension' },
    );
    const summary = validateDdaContract(contract);
    expect(summary.version).toBe('1.1.0');
    expect(summary.assets).toHaveLength(20);
    expect(summary.assets.every((asset) => asset.status === 'available')).toBe(true);
    expect(summary.declared_gaps).toEqual(['transaction_amount', 'refund', 'coupon_redemption']);

    // 显式非法 status 仍 Fail-Closed
    (assets[0] as MutableRecord)['status'] = 'unknown_status';
    expect(contractErrorCodeOf(() => validateDdaContract(contract))).toBe(
      'DDA_CONTRACT_ASSET_STATUS_INVALID',
    );
  });
});

describe('DDA 契约加载（env 与 fs 注入，AO-P2-03）', () => {
  it('从注入的 env / fs 读取并通过校验', () => {
    const fs = fakeFs({ text: SYNTHETIC_TEXT });
    const summary = loadDdaContractFromEnv({
      env: { [DDA_CONTRACT_PATH_ENV]: CONTRACT_PATH },
      fs,
    });
    expect(summary.contract_id).toBe('domain-data-contract');
    expect(summary.assets).toHaveLength(18);
    expect(fs.calls).toEqual([`${CONTRACT_PATH}:utf8`]);
  });

  it('路径缺失或空白 → Fail-Closed，且不触碰文件系统', () => {
    const fs = fakeFs({ text: SYNTHETIC_TEXT });
    expect(contractErrorCodeOf(() => loadDdaContractFromEnv({ env: {}, fs }))).toBe(
      'DDA_CONTRACT_PATH_MISSING',
    );
    expect(
      contractErrorCodeOf(() =>
        loadDdaContractFromEnv({ env: { [DDA_CONTRACT_PATH_ENV]: '   ' }, fs }),
      ),
    ).toBe('DDA_CONTRACT_PATH_BLANK');
    expect(fs.calls).toEqual([]);
  });

  it('文件不可读 → DDA_CONTRACT_FILE_UNREADABLE（保留 cause）', () => {
    const cause = new Error('ENOENT: no such file');
    const fs = fakeFs({ error: cause });
    const error = errorOf(() =>
      loadDdaContractFromPath(CONTRACT_PATH, {
        fs,
      }),
    );
    expect(error.code).toBe('DDA_CONTRACT_FILE_UNREADABLE');
    expect(error.message).toContain(CONTRACT_PATH);
    expect(error.cause).toBe(cause);
  });

  it('JSON 无效 → DDA_CONTRACT_JSON_INVALID；合法 JSON 但语义不符则透传校验码', () => {
    const brokenFs = fakeFs({ text: '{"contract_id": ' });
    expect(
      contractErrorCodeOf(() => loadDdaContractFromPath(CONTRACT_PATH, { fs: brokenFs })),
    ).toBe('DDA_CONTRACT_JSON_INVALID');

    const wrongContract = cloneSyntheticContract();
    wrongContract['contract_id'] = 'other-contract';
    const wrongFs = fakeFs({ text: JSON.stringify(wrongContract) });
    expect(
      contractErrorCodeOf(() => loadDdaContractFromPath(CONTRACT_PATH, { fs: wrongFs })),
    ).toBe('DDA_CONTRACT_ID_MISMATCH');

    expect(contractErrorCodeOf(() => parseDdaContract('[1,2,3]'))).toBe(
      'DDA_CONTRACT_SHAPE_INVALID',
    );
  });
});

describe('源码无硬编码本机绝对路径（AO-P2-03 / spec §8）', () => {
  // 运行期拼接，避免本测试自身成为「字面量出现处」而误导后续全目录静态扫描。
  const LOCAL_ROOT_MARKERS: readonly string[] = Object.freeze([
    ['', 'Users', ''].join('/'),
    ['', 'home', ''].join('/'),
    ['', 'private', ''].join('/'),
  ]);

  // spec §8 要求静态扫描同时断言两个包的生产源码（S-1：此前仅钉住 ao-mcp/src）。
  const PACKAGE_SOURCE_DIRS: readonly { readonly label: string; readonly dir: string }[] =
    Object.freeze([
      { label: 'packages/ao-mcp/src', dir: fileURLToPath(new URL('..', import.meta.url)) },
      {
        label: 'packages/ao-cli/src',
        dir: fileURLToPath(new URL('../../../ao-cli/src', import.meta.url)),
      },
    ]);

  function sourceFiles(dir: string): string[] {
    const collected: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        collected.push(...sourceFiles(full));
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        collected.push(full);
      }
    }
    return collected;
  }

  function assertNoLocalAbsolutePaths(label: string, dir: string): void {
    const files = sourceFiles(dir);
    expect(files.length, `${label} 应至少包含一个生产源码文件`).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const marker of LOCAL_ROOT_MARKERS) {
        expect(text.includes(marker), `${file} 含硬编码本机路径 ${marker}`).toBe(false);
      }
    }
  }

  for (const { label, dir } of PACKAGE_SOURCE_DIRS) {
    it(`${label} 生产源码不含本机绝对路径字面量`, () => {
      assertNoLocalAbsolutePaths(label, dir);
    });
  }
});