import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadDkaRecallRules } from './dka-recall-loader.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createFakeDkaRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'ao-dka-fake-'));
  tempDirs.push(root);
  const pack12 = join(root, '10-领域知识产线', '12-通用领域包');
  const pack14 = join(root, '10-领域知识产线', '14-诊断探针与验收用例');
  mkdirSync(pack12, { recursive: true });
  mkdirSync(pack14, { recursive: true });

  writeFileSync(
    join(pack12, '12-01-04 老会员来源全周期分段口径.md'),
    `---\n编号: 12-01-04\n指标名称: 老会员来源全周期分段口径\n生效日期: 2026-12-14\n口径版本: v0.2\n---\n正文内容`,
    'utf8',
  );
  writeFileSync(
    join(pack12, '12-01-05 沉睡存量池与高频治理规则.md'),
    `---\n编号: 12-01-05\n标题: 沉睡存量池与高频治理规则\n生效日期: 2026-12-14\n口径版本: v0.1\n---\n正文内容`,
    'utf8',
  );
  writeFileSync(
    join(pack12, '12-01-06 召回效果评估口径.md'),
    `---\r\n编号: 12-01-06\r\n指标名称: 召回效果评估口径\r\n生效日期: 2026-12-14\r\n口径版本: v0.1\r\n---\r\n正文内容`,
    'utf8',
  );
  writeFileSync(
    join(pack14, '14-03 老客复购召回验收用例库.md'),
    `---\n编号: 14-03\n标题: 老客复购召回验收用例库\n生效日期: 2026-12-14\n口径版本: v0.2\n---\n## C01\n## C13`,
    'utf8',
  );
  return root;
}

describe('dka_get_recall_rules 本地加载器', () => {
  it('未设置 DKA_ROOT 时返回明确标注 synthetic 的冻结规则集与 4 个锚点', () => {
    const result = loadDkaRecallRules({ env: {} });
    expect(result.source).toBe('synthetic');
    expect(result.dka_tag).toBe('member-recall-2026.12.14');
    expect(result.anchors.map((a) => `${a.entry_id}+${a.version}`)).toEqual([
      '12-01-04+v0.2',
      '12-01-05+v0.1',
      '12-01-06+v0.1',
      '14-03+v0.2',
    ]);
    expect(result.rules.dormancy_buckets).toHaveLength(5);
    expect(result.rules.activity_tiers).toEqual(['high_freq_active', 'other_member']);
    expect(result.rules.default_anomaly_threshold).toBe(11);
    expect(result.rules.holdout_ratio_min).toBe(0.2);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('注入有效 DKA_ROOT（含 CRLF 换行）时读取真实卡片并返回 source=real', () => {
    const fakeRoot = createFakeDkaRoot();
    const result = loadDkaRecallRules({ env: { DKA_ROOT: fakeRoot } });
    expect(result.source).toBe('real');
    expect(result.anchors.map((a) => `${a.entry_id}+${a.version}`)).toEqual([
      '12-01-04+v0.2',
      '12-01-05+v0.1',
      '12-01-06+v0.1',
      '14-03+v0.2',
    ]);
  });

  it('DKA_ROOT 指向不存在路径或空白 → Fail-Closed，绝不静默降级为 synthetic', () => {
    expect(() => loadDkaRecallRules({ env: { DKA_ROOT: join(tmpdir(), 'missing-dka-root') } })).toThrow();
    expect(() => loadDkaRecallRules({ env: { DKA_ROOT: '   ' } })).toThrow();
  });

  const dkaRoot = process.env['DKA_ROOT'];
  const hasRealDka =
    dkaRoot !== undefined &&
    existsSync(join(dkaRoot, '10-领域知识产线', '12-通用领域包', '12-01-04 老会员来源全周期分段口径.md'));

  it.skipIf(!hasRealDka)(
    'DKA_ROOT 真实取卡：读取 member-recall-2026.12.14 四份真实卡片并核对四锚点与规则',
    () => {
      const result = loadDkaRecallRules({ env: { DKA_ROOT: dkaRoot } });
      expect(result.source).toBe('real');
      expect(result.dka_tag).toBe('member-recall-2026.12.14');
      expect(result.anchors.map((a) => `${a.entry_id}+${a.version}`)).toEqual([
        '12-01-04+v0.2',
        '12-01-05+v0.1',
        '12-01-06+v0.1',
        '14-03+v0.2',
      ]);
      expect(result.rules.count_zero_serialization.json).toBe('omit');
      expect(result.rules.count_zero_serialization.markdown).toBe('show_zero_on_demand');
    },
  );
});
