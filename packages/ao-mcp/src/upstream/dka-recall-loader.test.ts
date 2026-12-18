import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadDkaRecallRules } from './dka-recall-loader.js';
import { createRecallUpstreamTools } from './recall-tools.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createFakeDkaRoot(options: { readonly badVersion?: boolean; readonly injectPii?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'ao-dka-fake-'));
  tempDirs.push(root);
  const pack12 = join(root, '10-领域知识产线', '12-通用领域包');
  const pack14 = join(root, '10-领域知识产线', '14-诊断探针与验收用例');
  mkdirSync(pack12, { recursive: true });
  mkdirSync(pack14, { recursive: true });

  writeFileSync(
    join(pack12, '12-01-04 老会员来源全周期分段口径.md'),
    [
      '---',
      '编号: 12-01-04',
      '指标名称: 老会员来源全周期分段口径',
      '生效日期: 2026-12-14',
      '口径版本: v0.2',
      '---',
      '',
      '## 计算口径与依赖',
      '### 3. 纯新客（当月）双条件',
      '当月消费活跃且首次下单日期落入当月才归入纯新客。',
      '## 溯源',
      '内部溯源占位',
    ].join('\n'),
    'utf8',
  );
  const secretMk = `mk_${'a'.repeat(64)}`;
  writeFileSync(
    join(pack12, '12-01-05 沉睡存量池与高频治理规则.md'),
    [
      '---',
      '编号: 12-01-05',
      '标题: 沉睡存量池与高频治理规则',
      '生效日期: 2026-12-14',
      `口径版本: ${options.badVersion ? 'v0.9' : 'v0.1'}`,
      '---',
      '',
      '## 事实',
      '### 2. 五个互斥周期桶',
      '0–3M 活跃对应 0 <= R <= 3；R=24 归 B3（13–24M 深沉睡），R >= 25 归 B4（24M+ 超长沉默）。',
      '',
      '### 3. 与既有 90 天购买沉睡的关系',
      '本条按自然月差 R 分桶，不替代「90 天无有效购买」沉睡规则。',
      ...(options.injectPii ? [`泄露测试 ${secretMk} 与 13812345678 / 138-1234-5678`] : []),
      '',
      '## 高频异常号人工治理',
      '### 1. 默认候选与运行值',
      '默认候选异常阈值为 11，一期保守默认不剔除。',
      '## 溯源',
      '内部溯源占位',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(
    join(pack12, '12-01-06 召回效果评估口径.md'),
    [
      '---',
      '编号: 12-01-06',
      '指标名称: 召回效果评估口径',
      '生效日期: 2026-12-14',
      '口径版本: v0.1',
      '---',
      '',
      '## 动态分层样本量',
      'alpha=0.05，power=0.8，MDE=5pp。',
    ].join('\r\n'),
    'utf8',
  );
  writeFileSync(
    join(pack14, '14-03 老客复购召回验收用例库.md'),
    [
      '---',
      '编号: 14-03',
      '标题: 老客复购召回验收用例库',
      '生效日期: 2026-12-14',
      '口径版本: v0.2',
      '---',
      '',
      '## C01 跨月多购与跨年最近月归属',
      '按最近活跃月归属。',
      '## C05 五桶边界与超长沉默回流',
      '验证 R=24 归 B3 与 R>=25 归 B4。',
      '## C13 EZR 固定起点、留空与首单缺失护栏',
      '首单缺失触发阻断。',
    ].join('\n'),
    'utf8',
  );
  return root;
}

describe('dka_get_recall_rules 本地加载器与原文检索（R2 + R6.2 / #47）', () => {
  it('默认向后兼容：未传 includeCardExcerpt / sectionQuery 时不返回 card_excerpts 与 excerpt_meta', () => {
    const result = loadDkaRecallRules({ env: {} });
    expect(result.source).toBe('synthetic');
    expect(result.dka_tag).toBe('member-recall-2026.12.14');
    expect(result.anchors.map((a) => `${a.entry_id}+${a.version}`)).toEqual([
      '12-01-04+v0.2',
      '12-01-05+v0.1',
      '12-01-06+v0.1',
      '14-03+v0.2',
    ]);
    expect(result.card_excerpts).toBeUndefined();
    expect(result.excerpt_meta).toBeUndefined();
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('synthetic 模式下启用 includeCardExcerpt / sectionQuery 返回同构合成摘录（含 0–3M 与 90 天口径差异）', () => {
    const full = loadDkaRecallRules({ env: {}, topic: 'dormant_pool', includeCardExcerpt: true });
    expect(full.source).toBe('synthetic');
    expect(full.card_excerpts?.length).toBeGreaterThanOrEqual(3);
    expect(full.excerpt_meta?.source).toBe('synthetic');
    expect(full.excerpt_meta?.topic).toBe('dormant_pool');
    expect(full.card_excerpts?.every((c) => c.entry_id === '12-01-05')).toBe(true);

    const searched = loadDkaRecallRules({
      env: {},
      topic: 'dormant_pool',
      sectionQuery: '0–3M 90天',
    });
    expect(searched.card_excerpts?.length).toBeGreaterThanOrEqual(1);
    const joined = searched.card_excerpts!.map((c) => `${c.section_heading}\n${c.content}`).join('\n');
    expect(joined).toContain('90 天');
    expect(joined).toContain('0–3M');
  });

  it('fake DKA_ROOT：支持 Markdown 分节检索、maxChars 截断、空命中安全返回、脱敏零 PII 与零宿主绝对路径', () => {
    const fakeRoot = createFakeDkaRoot({ injectPii: true });

    // 1. 检索命中 90 天条款并校验脱敏与相对路径
    const hit90 = loadDkaRecallRules({
      env: { DKA_ROOT: fakeRoot },
      topic: 'dormant_pool',
      includeCardExcerpt: true,
      sectionQuery: '90天',
    });
    expect(hit90.source).toBe('real');
    expect(hit90.excerpt_meta).toMatchObject({
      source: 'real',
      topic: 'dormant_pool',
      query: '90天',
      truncated: false,
    });
    expect(hit90.card_excerpts?.length).toBeGreaterThanOrEqual(1);
    const first = hit90.card_excerpts![0]!;
    expect(first.section_heading).toContain('90 天');
    expect(first.content).not.toContain(`mk_${'a'.repeat(64)}`);
    expect(first.content).not.toContain('13812345678');
    expect(first.content).not.toContain('138-1234-5678');
    expect(first.content).toContain('[REDACTED_KEY]');
    expect(first.content).toContain('[REDACTED_PHONE]');
    expect(first.file).not.toContain(fakeRoot);
    expect(first.file).toBe('10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md');

    // 2. 无 sectionQuery 时跳过 溯源 章节并尊重 maxChars 截断预算
    const truncatedRes = loadDkaRecallRules({
      env: { DKA_ROOT: fakeRoot },
      topic: 'all',
      includeCardExcerpt: true,
      maxChars: 200,
    });
    expect(truncatedRes.excerpt_meta?.truncated).toBe(true);
    expect(truncatedRes.excerpt_meta?.total_chars).toBeLessThanOrEqual(200);
    expect(truncatedRes.card_excerpts?.some((c) => c.section_heading === '溯源')).toBe(false);

    // 3. 未命中关键词时正常返回空数组与 matched_section_count: 0
    const miss = loadDkaRecallRules({
      env: { DKA_ROOT: fakeRoot },
      topic: 'review_eval',
      sectionQuery: '不存在的指标关键词ZZZ',
    });
    expect(miss.card_excerpts).toEqual([]);
    expect(miss.excerpt_meta).toMatchObject({
      matched_section_count: 0,
      returned_section_count: 0,
      total_chars: 0,
      truncated: false,
    });
  });

  it('Fail-Closed：坏 DKA_ROOT、版本锚点不符、非法类型与越界参数一律阻断', async () => {
    expect(() => loadDkaRecallRules({ env: { DKA_ROOT: join(tmpdir(), 'missing-dka-root') } })).toThrow();
    expect(() => loadDkaRecallRules({ env: { DKA_ROOT: '   ' } })).toThrow();

    const badVerRoot = createFakeDkaRoot({ badVersion: true });
    expect(() => loadDkaRecallRules({ env: { DKA_ROOT: badVerRoot }, includeCardExcerpt: true })).toThrow(
      /版本锚点不符/,
    );

    expect(() => loadDkaRecallRules({ env: {}, sectionQuery: '   ' })).toThrow();
    expect(() => loadDkaRecallRules({ env: {}, sectionQuery: 'x'.repeat(121) })).toThrow();
    expect(() => loadDkaRecallRules({ env: {}, maxChars: 100 })).toThrow();
    expect(() => loadDkaRecallRules({ env: {}, maxChars: 16001 })).toThrow();
    expect(() => loadDkaRecallRules({ env: {}, maxChars: 500.5 })).toThrow();

    const tools = createRecallUpstreamTools(createSyntheticUpstreamProvider(), {});
    const dkaTool = tools.find((t) => t.name === 'dka_get_recall_rules')!;
    const badExtra = await dkaTool.handler({ unknown_arg: 1 });
    expect(badExtra.ok).toBe(false);
    const badBool = await dkaTool.handler({ include_card_excerpt: 'true' });
    expect(badBool.ok).toBe(false);
  });

  const dkaRoot = process.env['DKA_ROOT'];
  const hasRealDka =
    dkaRoot !== undefined &&
    existsSync(join(dkaRoot, '10-领域知识产线', '12-通用领域包', '12-01-04 老会员来源全周期分段口径.md'));

  it.skipIf(!hasRealDka)(
    'DKA_ROOT 真实取卡：读取 member-recall-2026.12.14 四份真实卡片并验证多主题原文检索',
    () => {
      const base = loadDkaRecallRules({ env: { DKA_ROOT: dkaRoot } });
      expect(base.source).toBe('real');
      expect(base.dka_tag).toBe('member-recall-2026.12.14');
      expect(base.anchors.map((a) => `${a.entry_id}+${a.version}`)).toEqual([
        '12-01-04+v0.2',
        '12-01-05+v0.1',
        '12-01-06+v0.1',
        '14-03+v0.2',
      ]);

      // 1. dormant_pool 检索 90 天口径与 0–3M 活跃边界
      const dormant90 = loadDkaRecallRules({
        env: { DKA_ROOT: dkaRoot },
        topic: 'dormant_pool',
        includeCardExcerpt: true,
        sectionQuery: '90 天',
      });
      expect(dormant90.source).toBe('real');
      expect(dormant90.card_excerpts?.length).toBeGreaterThanOrEqual(1);
      expect(dormant90.card_excerpts![0]!.entry_id).toBe('12-01-05');
      expect(dormant90.card_excerpts![0]!.content).toContain('90 天');
      expect(dormant90.card_excerpts![0]!.file).not.toContain(dkaRoot!);

      // 2. origin_matrix 检索纯新客双条件
      const originNew = loadDkaRecallRules({
        env: { DKA_ROOT: dkaRoot },
        topic: 'origin_matrix',
        sectionQuery: '纯新客',
      });
      expect(originNew.card_excerpts?.length).toBeGreaterThanOrEqual(1);
      expect(originNew.card_excerpts![0]!.entry_id).toBe('12-01-04');
      expect(originNew.card_excerpts![0]!.content).toContain('纯新客');

      // 3. acceptance_cases 检索 C05
      const accC05 = loadDkaRecallRules({
        env: { DKA_ROOT: dkaRoot },
        topic: 'acceptance_cases',
        sectionQuery: 'C05',
      });
      expect(accC05.card_excerpts?.length).toBeGreaterThanOrEqual(1);
      expect(accC05.card_excerpts![0]!.entry_id).toBe('14-03');
    },
  );
});
