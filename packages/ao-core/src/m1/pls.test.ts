import { describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { checkAudienceAndPls, M1KernelError, M1_RULES } from './index.js';
import type {
  M1Assessment,
  M1Drawer,
  M1Input,
  M1Platform,
  M1PlsFeaturePack,
  M1PlsGene,
  M1Portrait,
} from './index.js';

const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261209-PLS',
  doa_contract_version: '1.0.0',
} as const;
const EXPECTED_SOURCE_WEIGHTS: Readonly<
  Record<M1Drawer, Readonly<Record<M1Platform, number>>>
> = {
  P1: { tmall: 0.7, douyin: 0.7, jd: 0.7 },
  P2: { tmall: 0.7, douyin: 0.3, jd: 0.7 },
  P3: { tmall: 0.7, douyin: 0.3, jd: 0.7 },
  L1: { tmall: 1, douyin: 0.3, jd: 0 },
  L2: { tmall: 0.7, douyin: 0.7, jd: 0.3 },
  L3: { tmall: 0.7, douyin: 0.7, jd: 0.7 },
  S1: { tmall: 0.3, douyin: 0, jd: 0.7 },
  S2: { tmall: 0, douyin: 0.7, jd: 0.7 },
  S3: { tmall: 0, douyin: 0.7, jd: 0.7 },
};

type M1TestInput = M1Input & { readonly pls?: unknown };

function portrait(overrides: Partial<M1Portrait> = {}): M1Portrait {
  return {
    age_le30: 0.3,
    age_31_40: 0.4,
    age_ge41: 0.3,
    female_ratio: 0.6,
    ios_ratio: 0.5,
    top1_province: '浙江',
    top1_province_ratio: 0.2,
    ...overrides,
  };
}

function fullFeatures() {
  return {
    jd: {
      p3: {
        very_high: 0.1,
        high: 0.2,
        mid: 0.4,
        low: 0.3,
        house_tgi: 160,
      },
      s1: {
        promo_extreme_or_high: 0.3,
        promo_mid: 0.2,
        coupon_modifier: 1.1,
      },
      s2: {
        review_extreme: 0.1,
        review_high: 0.2,
        review_mid: 0.3,
        impulse_ratio: 0.25,
        impulse_tgi: 160,
      },
    },
    tmall: {
      p3: { l1: 0.2, l2: 0.3, l3: 0.3, l4: 0.15, l5: 0.05 },
      s1: { discount_high: 0.4, discount_mid: 0.3 },
    },
    douyin: {
      p3: {
        high: 0.2,
        mid: 0.5,
        low: 0.3,
        annual_spend_over_1000: 0.4,
      },
    },
  };
}

function codingGenes() {
  return [
    { drawer: 'P2', platform: 'jd', label: '未婚', ratio: 0.2, tgi: 140, category: 'static' },
    { drawer: 'L1', platform: 'tmall', label: '简约', ratio: 0.2, tgi: 140, category: 'static' },
    { drawer: 'L1', platform: 'douyin', label: '简约', ratio: 0.2, tgi: 140, category: 'static' },
    { drawer: 'L3', platform: 'jd', label: '国货', ratio: 0.2, tgi: 140, category: 'transaction' },
    { drawer: 'S1', platform: 'jd', label: '满减', ratio: 0.2, tgi: 140, category: 'static' },
    { drawer: 'S3', platform: 'douyin', label: '直播', ratio: 0.2, tgi: 140, category: 'transaction' },
  ] as const;
}

function makeInput(overrides: Partial<M1TestInput> = {}): M1TestInput {
  return {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-PLS-01',
    portraits_by_platform: {
      tmall: portrait(),
      douyin: portrait(),
      jd: portrait(),
    },
    persist_snapshot: false,
    ...overrides,
  };
}

function run(input: M1TestInput): AoEnvelope<M1Assessment> {
  return checkAudienceAndPls(input, {
    traceability: TRACEABILITY_INPUT,
    now: () => new Date('2026-12-09T01:02:03.000Z'),
    nextAssessmentId: () => 'ASSESS-SYN-PLS-01',
  });
}

function assessmentOf(envelope: AoEnvelope<M1Assessment>): M1Assessment {
  if (envelope.data === null) throw new Error('期望信封带完整安检结论');
  return envelope.data as M1Assessment;
}

function gene(overrides: Partial<M1PlsGene> = {}): M1PlsGene {
  return {
    drawer: 'P1',
    platform: 'jd',
    label: '合成基因',
    ratio: 0.2,
    tgi: 140,
    category: 'static',
    ...overrides,
  };
}

function assessmentWithGenes(genes: readonly M1PlsGene[]): M1Assessment {
  return assessmentOf(
    run(makeInput({ pls: { sensitive: { features: fullFeatures(), genes } } })),
  );
}

function assessmentWithFeatures(features: M1PlsFeaturePack): M1Assessment {
  return assessmentOf(
    run(makeInput({ pls: { sensitive: { features, genes: codingGenes() } } })),
  );
}

function invalidInput(pls: unknown): M1TestInput {
  return makeInput({ pls } as unknown as Partial<M1TestInput>);
}

function expectInvalidInput(input: M1TestInput, path: string): void {
  let thrown: unknown;
  try {
    run(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(M1KernelError);
  if (!(thrown instanceof M1KernelError)) throw new Error('期望抛出 M1KernelError');
  expect(thrown.code).toBe('M1_INPUT_INVALID');
  expect(thrown.message).toContain(path);
}

describe('M1 PLS 融合分（AO-M1-04）', () => {
  it('三平台手算样例严格按公式加权并只对最终分取整', () => {
    const assessment = assessmentOf(
      run(makeInput({ pls: { sensitive: { features: fullFeatures(), genes: codingGenes() } } })),
    );

    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 51,
      s_s1: 48,
      s_s2_friction: 29,
    });
    expect(assessment.warning_codes).toEqual([]);
  });

  it('京东消费力与促销敏感原值超过上限时最终分封顶 100', () => {
    const features = fullFeatures();
    const assessment = assessmentOf(
      run(
        makeInput({
          pls: {
            sensitive: {
              features: {
                jd: {
                  p3: {
                    very_high: 1,
                    high: 0,
                    mid: 0,
                    low: 0,
                    house_tgi: 150,
                    plus_tgi: 200,
                  },
                  s1: { ...features.jd.s1, coupon_modifier: 3 },
                  s2: features.jd.s2,
                },
              },
              genes: codingGenes(),
            },
          },
        }),
      ),
    );

    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 100,
      s_s1: 100,
      s_s2_friction: 29,
    });
    expect(assessment.warning_codes).toEqual(['PLS_FEATURES_MISSING']);
  });

  it('天猫被红灯剔除后仅用京抖重归一消费力并仅用京东算促销敏感', () => {
    const input = makeInput({
      portraits_by_platform: {
        tmall: portrait({ top1_province: '广东' }),
        douyin: portrait(),
        jd: portrait(),
      },
      pls: { sensitive: { features: fullFeatures(), genes: codingGenes() } },
    });
    const assessment = assessmentOf(run(input));

    expect(assessment.gate_status).toBe('degraded');
    expect(assessment.removed_platforms).toEqual(['tmall']);
    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 54,
      s_s1: 44,
      s_s2_friction: 29,
    });
    expect(assessment.warning_codes).toEqual(['DEGRADED_DIMENSION_WEIGHTED']);
  });

  it('有效京东缺决策摩擦块时三项整体不出分并披露特征缺失', () => {
    const features = fullFeatures();
    const assessment = assessmentOf(
      run(
        makeInput({
          pls: {
            sensitive: {
              features: {
                jd: { p3: features.jd.p3, s1: features.jd.s1 },
                tmall: features.tmall,
                douyin: features.douyin,
              },
              genes: codingGenes(),
            },
          },
        }),
      ),
    );

    expect(assessment.cross_platform_scores).toBeNull();
    expect(assessment.pls_code).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_FEATURES_MISSING']);
  });

  it('有效抖音缺消费力块时其余分照算但仍披露部分特征缺失', () => {
    const features = fullFeatures();
    const assessment = assessmentOf(
      run(
        makeInput({
          pls: {
            sensitive: {
              features: { jd: features.jd, tmall: features.tmall },
              genes: codingGenes(),
            },
          },
        }),
      ),
    );

    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 50,
      s_s1: 48,
      s_s2_friction: 29,
    });
    expect(assessment.warning_codes).toEqual(['PLS_FEATURES_MISSING']);
  });

  it('显式 seed 水位只读取新品尝鲜客特征包', () => {
    const seedFeatures = fullFeatures();
    seedFeatures.douyin.p3.annual_spend_over_1000 = 0.8;
    const assessment = assessmentOf(
      run(
        makeInput({
          view_mode: 'seed',
          pls: {
            sensitive: { features: fullFeatures(), genes: codingGenes() },
            seed: { features: seedFeatures, genes: codingGenes() },
          },
        }),
      ),
    );

    expect(assessment.view_mode).toBe('seed');
    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 57,
      s_s1: 48,
      s_s2_friction: 29,
    });
  });

  it('请求 seed 但只有 sensitive 包时不出分并披露对应水位缺失', () => {
    const assessment = assessmentOf(
      run(
        makeInput({
          view_mode: 'seed',
          pls: { sensitive: { features: fullFeatures(), genes: codingGenes() } },
        }),
      ),
    );

    expect(assessment.cross_platform_scores).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_FEATURES_MISSING', 'PLS_GENE_MISSING']);
  });

  it('不传 view_mode 时默认读取 sensitive 全店客群的特征包', () => {
    const seedFeatures = fullFeatures();
    seedFeatures.douyin.p3.annual_spend_over_1000 = 0.8;
    const assessment = assessmentOf(
      run(
        makeInput({
          pls: {
            sensitive: { features: fullFeatures(), genes: codingGenes() },
            seed: { features: seedFeatures, genes: codingGenes() },
          },
        }),
      ),
    );

    expect(assessment.view_mode).toBe('sensitive');
    expect(assessment.cross_platform_scores?.s_p3).toBe(51);
  });

  it.each([
    {
      name: 'proxy',
      portraits: { douyin: portrait() },
      warning: 'PROXY_SCORE_DISABLED',
    },
    {
      name: 'unsupported',
      portraits: {},
      warning: 'UNSUPPORTED_ENTITY',
    },
  ])('$name 即使带完整特征也不出分且不带 PLS 告警', ({ portraits, warning }) => {
    const assessment = assessmentOf(
      run(
        makeInput({
          portraits_by_platform: portraits,
          pls: { sensitive: { features: fullFeatures(), genes: codingGenes() } },
        }),
      ),
    );

    expect(assessment.cross_platform_scores).toBeNull();
    expect(assessment.pls_code).toBeNull();
    expect(assessment.pls_drawer_genes).toBeNull();
    expect(assessment.conflict_override_trace).toEqual([]);
    expect(assessment.warning_codes).toEqual([warning]);
  });

  it('R1-A：评价三档均为零且冲动项满格时最终摩擦分截断到 0', () => {
    const features = fullFeatures();
    features.jd.s2 = {
      review_extreme: 0,
      review_high: 0,
      review_mid: 0,
      impulse_ratio: 1,
      impulse_tgi: 100,
    };
    const envelope = run(
      makeInput({ pls: { sensitive: { features, genes: codingGenes() } } }),
    );

    expect(envelope.ok).toBe(true);
    expect(assessmentOf(envelope).cross_platform_scores?.s_s2_friction).toBe(0);
  });

  it.each([
    { name: 'plus_tgi 199 且有房 149 均不加分', plus: 199, house: 149, expected: 53 },
    { name: 'plus_tgi 200 单独加 5', plus: 200, house: 149, expected: 58 },
    { name: 'house_tgi 150 单独加 5', plus: 199, house: 150, expected: 58 },
    { name: '两项达到阈值共加 10', plus: 200, house: 150, expected: 63 },
  ])('R1-C：$name', ({ plus, house, expected }) => {
    const base = fullFeatures();
    const features: M1PlsFeaturePack = {
      jd: {
        ...base.jd,
        p3: {
          very_high: 0.2,
          high: 0.2,
          mid: 0.2,
          low: 0.4,
          house_tgi: house,
          plus_tgi: plus,
        },
      },
    };

    expect(assessmentWithFeatures(features).cross_platform_scores?.s_p3).toBe(expected);
  });

  it('R1-C：京东两项加分先在平台内封顶 100，再参与跨平台加权', () => {
    const features = fullFeatures();
    const assessment = assessmentWithFeatures({
      jd: {
        p3: {
          very_high: 0.95,
          high: 0,
          mid: 0,
          low: 0.05,
          house_tgi: 150,
          plus_tgi: 200,
        },
        s1: features.jd.s1,
        s2: features.jd.s2,
      },
      tmall: {
        p3: { l1: 1, l2: 0, l3: 0, l4: 0, l5: 0 },
        s1: features.tmall.s1,
      },
    });

    expect(assessment.cross_platform_scores?.s_p3).toBe(58);
  });

  it('R1-C：抖音年消项在平台内封顶 100，使年消贡献恰为 50', () => {
    const features = fullFeatures();
    const assessment = assessmentWithFeatures({
      jd: {
        p3: { very_high: 0, high: 0, mid: 0, low: 1 },
        s1: features.jd.s1,
        s2: features.jd.s2,
      },
      douyin: {
        p3: { high: 1, mid: 0, low: 0, annual_spend_over_1000: 1 },
      },
    });

    expect(assessment.cross_platform_scores?.s_p3).toBe(51);
  });

  it('R1-C：冲动项大于 1 时按 1 计且只减 20', () => {
    const features = fullFeatures();
    features.jd.s2 = {
      review_extreme: 0,
      review_high: 1,
      review_mid: 0,
      impulse_ratio: 1,
      impulse_tgi: 200,
    };

    expect(assessmentWithFeatures(features).cross_platform_scores?.s_s2_friction).toBe(55);
  });

  it('R1-I：S1_jd 100 与 S1_tmall 0 明确按京东 0.6 权重得 60', () => {
    const features = fullFeatures();
    features.jd.s1 = {
      promo_extreme_or_high: 1,
      promo_mid: 0,
      coupon_modifier: 1,
    };
    features.tmall.s1 = { discount_high: 0, discount_mid: 0 };

    expect(assessmentWithFeatures(features).cross_platform_scores?.s_s1).toBe(60);
  });
});

describe('M1 九大抽屉基因融合（AO-M1-05）', () => {
  it.each(M1_RULES.drawers)('R1-D：%s 抽屉三平台来源权重逐格符合规格表', (drawer) => {
    const actual: Readonly<Partial<Record<M1Platform, number>>> =
      M1_RULES.genes.sourceWeights[drawer];
    const expected = EXPECTED_SOURCE_WEIGHTS[drawer];
    for (const platform of M1_RULES.platforms) {
      expect(actual[platform] ?? 0, `${drawer}.${platform}`).toBe(expected[platform]);
    }
    expect(Object.keys(actual).sort()).toEqual(
      M1_RULES.platforms.filter((platform) => expected[platform] > 0).sort(),
    );
  });

  it('R1-D：主源、辅源、独占权重常量分别只取 0.7、0.3、1.0', () => {
    const weights = Object.values(M1_RULES.genes.sourceWeights).flatMap((row) =>
      Object.values(row),
    );
    expect(weights).toHaveLength(23);
    expect([...new Set(weights)].sort((left, right) => left - right)).toEqual([0.3, 0.7, 1]);
  });

  it('TGI 与占比按阈值过滤，恰在阈值上的基因保留', () => {
    const assessment = assessmentWithGenes([
      gene({ label: '低TGI', tgi: 119 }),
      gene({ label: '阈值TGI', tgi: 120 }),
      gene({ label: '低占比', ratio: 0.009 }),
      gene({ label: '阈值占比', ratio: 0.01 }),
    ]);

    expect(
      assessment.pls_drawer_genes?.P1.map(({ label, significance }) => ({
        label,
        significance,
      })),
    ).toEqual([
      { label: '阈值TGI', significance: 0.168 },
      { label: '阈值占比', significance: 0.0098 },
    ]);
  });

  it('被红灯剔除的平台基因不参与融合', () => {
    const assessment = assessmentOf(
      run(
        makeInput({
          portraits_by_platform: {
            tmall: portrait({ top1_province: '广东' }),
            douyin: portrait(),
            jd: portrait(),
          },
          pls: {
            sensitive: {
              features: fullFeatures(),
              genes: [
                gene({ label: '保留' }),
                gene({ label: '剔除', platform: 'tmall' }),
              ],
            },
          },
        }),
      ),
    );

    expect(assessment.removed_platforms).toEqual(['tmall']);
    expect(assessment.pls_drawer_genes?.P1.map((item) => item.label)).toEqual(['保留']);
  });

  it('来源权重与天猫共有维置信度逐项生效，非来源平台权重为零', () => {
    const assessment = assessmentWithGenes([
      gene({ drawer: 'L1', platform: 'tmall', label: '天猫审美', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'L1', platform: 'douyin', label: '抖音审美', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'L1', platform: 'jd', label: '非来源审美', ratio: 0.5, tgi: 200 }),
      gene({ drawer: 'P2', platform: 'tmall', label: '天猫生活', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'P2', platform: 'jd', label: '京东生活', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'P2', platform: 'douyin', label: '抖音生活', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'S1', platform: 'douyin', label: '非来源促单', ratio: 0.5, tgi: 200 }),
    ]);

    expect(
      assessment.pls_drawer_genes?.L1.map(({ label, significance }) => ({ label, significance })),
    ).toEqual([
      { label: '天猫审美', significance: 0.12 },
      { label: '抖音审美', significance: 0.036 },
    ]);
    expect(
      assessment.pls_drawer_genes?.P2.map(({ label, significance }) => ({ label, significance })),
    ).toEqual([
      { label: '京东生活', significance: 0.084 },
      { label: '天猫生活', significance: 0.0672 },
      { label: '抖音生活', significance: 0.036 },
    ]);
    expect(assessment.pls_drawer_genes?.S1).toEqual([]);
  });

  it('同抽屉同标签跨平台求和后再排序', () => {
    const assessment = assessmentWithGenes([
      gene({ drawer: 'P2', platform: 'jd', label: '同城', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'P2', platform: 'douyin', label: '同城', ratio: 0.1, tgi: 120 }),
      gene({ drawer: 'P2', platform: 'tmall', label: '同城', ratio: 0.1, tgi: 120 }),
    ]);

    expect(assessment.pls_drawer_genes?.P2).toEqual([
      { label: '同城', significance: 0.1872, category: 'static', representative: true },
    ]);
  });

  it('融合显著度并列时按标签码点升序且每抽屉最多三条', () => {
    const assessment = assessmentWithGenes(
      ['D', 'B', 'A', 'C'].map((label) => gene({ label, ratio: 0.1, tgi: 120 })),
    );

    expect(assessment.pls_drawer_genes?.P1.map((item) => item.label)).toEqual(['A', 'B', 'C']);
    expect(assessment.pls_drawer_genes?.P1[0]?.representative).toBe(true);
  });

  it('R2-G：并列标签按 Unicode 码点升序而非 UTF-16 码元序', () => {
    const assessment = assessmentWithGenes([
      gene({ label: '\u{10000}', ratio: 0.1, tgi: 120 }),
      gene({ label: '\uFFFF', ratio: 0.1, tgi: 120 }),
    ]);

    expect(assessment.pls_drawer_genes?.P1.map((item) => item.label)).toEqual([
      '\uFFFF',
      '\u{10000}',
    ]);
  });

  it('原始融合值有浮点噪声但四位小数相同时按标签码点排序并选代表', () => {
    const lowerRaw = 0.2 * 120 / 100;
    const higherRaw = 0.200001 * 120 / 100;
    expect(lowerRaw).not.toBe(higherRaw);
    expect(Math.round(lowerRaw * 1e4) / 1e4).toBe(Math.round(higherRaw * 1e4) / 1e4);

    const assessment = assessmentWithGenes([
      gene({ drawer: 'L1', platform: 'tmall', label: 'B', ratio: 0.200001, tgi: 120 }),
      gene({ drawer: 'L1', platform: 'tmall', label: 'A', ratio: 0.2, tgi: 120 }),
    ]);

    expect(assessment.pls_drawer_genes?.L1).toEqual([
      { label: 'A', significance: 0.24, category: 'static', representative: true },
      { label: 'B', significance: 0.24, category: 'static', representative: false },
    ]);
  });

  it('R3-C：三方来源贡献四位小数并列时按平台顺序而非插入顺序取天猫', () => {
    const jdStatic = 0.7 * 0.2 * 200 / 100;
    const tmallStatic = 0.7 * 0.8 * 0.25 * 200 / 100;
    const douyinStatic = 0.7 * 0.2 * 200 / 100;
    const rounded = (value: number) => Math.round(value * 1e4) / 1e4;
    expect([jdStatic, tmallStatic, douyinStatic].map(rounded)).toEqual([0.28, 0.28, 0.28]);

    const assessment = assessmentWithGenes([
      gene({ drawer: 'P1', platform: 'jd', label: '静态三方并列', ratio: 0.2, tgi: 200 }),
      gene({ drawer: 'P1', platform: 'tmall', label: '静态三方并列', ratio: 0.25, tgi: 200 }),
      gene({ drawer: 'P1', platform: 'douyin', label: '静态三方并列', ratio: 0.2, tgi: 200 }),
      gene({
        drawer: 'P1',
        platform: 'jd',
        label: '交易参照',
        ratio: 0.2,
        tgi: 200,
        category: 'transaction',
      }),
    ]);

    expect(assessment.conflict_override_trace).toHaveLength(1);
    expect(assessment.conflict_override_trace[0]).toMatchObject({
      static_fact_platform: 'tmall',
      static_tag_label: '静态三方并列',
      transaction_fact_platform: 'jd',
      transaction_tag_label: '交易参照',
    });
  });

  it('R4-B：两方来源贡献原始值不等但四位小数并列时按平台顺序', () => {
    const tmallStatic = 0.7 * 0.8 * 0.25 * 120 / 100;
    const douyinStatic = 0.7 * 0.200001 * 120 / 100;
    const douyinTransaction = 0.7 * 0.2 * 120 / 100;
    const jdTransaction = 0.7 * 0.200001 * 120 / 100;
    const rounded = (value: number) => Math.round(value * 1e4) / 1e4;
    expect(rounded(tmallStatic)).toBe(rounded(douyinStatic));
    expect(rounded(douyinTransaction)).toBe(rounded(jdTransaction));
    expect(douyinStatic).toBeGreaterThan(tmallStatic);
    expect(jdTransaction).toBeGreaterThan(douyinTransaction);

    const assessment = assessmentWithGenes([
      gene({
        drawer: 'P1',
        platform: 'jd',
        label: '交易并列',
        ratio: 0.200001,
        tgi: 120,
        category: 'transaction',
      }),
      gene({
        drawer: 'P1',
        platform: 'douyin',
        label: '交易并列',
        ratio: 0.2,
        tgi: 120,
        category: 'transaction',
      }),
      gene({ drawer: 'P1', platform: 'douyin', label: '静态并列', ratio: 0.200001, tgi: 120 }),
      gene({ drawer: 'P1', platform: 'tmall', label: '静态并列', ratio: 0.25, tgi: 120 }),
    ]);

    expect(assessment.conflict_override_trace).toHaveLength(1);
    expect(assessment.conflict_override_trace[0]).toMatchObject({
      static_fact_platform: 'tmall',
      static_tag_label: '静态并列',
      transaction_fact_platform: 'douyin',
      transaction_tag_label: '交易并列',
    });
  });

  it('显著度保留四位小数且九个抽屉键始终齐全', () => {
    const assessment = assessmentWithGenes([
      gene({ label: '精度', ratio: 0.012345, tgi: 137 }),
    ]);

    expect(Object.keys(assessment.pls_drawer_genes ?? {})).toEqual([
      'P1',
      'P2',
      'P3',
      'L1',
      'L2',
      'L3',
      'S1',
      'S2',
      'S3',
    ]);
    expect(assessment.pls_drawer_genes?.P1[0]?.significance).toBe(0.0118);
    expect(assessment.pls_drawer_genes?.L2).toEqual([]);
  });

  it('静态与交易并存时强交易基因成为代表并写完整覆盖轨迹', () => {
    const assessment = assessmentWithGenes([
      gene({ drawer: 'P2', platform: 'jd', label: '静态高', ratio: 0.3, tgi: 150 }),
      gene({
        drawer: 'P2',
        platform: 'douyin',
        label: '交易低',
        ratio: 0.1,
        tgi: 130,
        category: 'transaction',
      }),
    ]);

    expect(assessment.pls_drawer_genes?.P2).toEqual([
      { label: '静态高', significance: 0.315, category: 'static', representative: false },
      { label: '交易低', significance: 0.039, category: 'transaction', representative: true },
    ]);
    expect(assessment.conflict_override_trace).toEqual([
      {
        entity_id: 'SHOP-SYN-PLS-01',
        static_fact_platform: 'jd',
        static_tag_label: '静态高',
        transaction_fact_platform: 'douyin',
        transaction_tag_label: '交易低',
        override_rule: 'transaction_behavior_overrides_static_prediction',
        note: '低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）',
      },
    ]);
    expect(Object.keys(assessment.conflict_override_trace[0] ?? {})).toEqual([
      'entity_id',
      'static_fact_platform',
      'static_tag_label',
      'transaction_fact_platform',
      'transaction_tag_label',
      'override_rule',
      'note',
    ]);
  });

  it('交易基因排在第四位时仍覆盖静态预测并替换输出列表第三条', () => {
    const assessment = assessmentWithGenes([
      ...codingGenes().filter((item) => item.drawer !== 'P2'),
      gene({ drawer: 'P2', platform: 'jd', label: '静态高', ratio: 0.3, tgi: 150 }),
      gene({ drawer: 'P2', platform: 'jd', label: '静态次', ratio: 0.28, tgi: 150 }),
      gene({ drawer: 'P2', platform: 'jd', label: '静态三', ratio: 0.26, tgi: 150 }),
      gene({
        drawer: 'P2',
        platform: 'douyin',
        label: '交易四',
        ratio: 0.1,
        tgi: 130,
        category: 'transaction',
      }),
    ]);

    expect(assessment.pls_drawer_genes?.P2).toEqual([
      { label: '静态高', significance: 0.315, category: 'static', representative: false },
      { label: '静态次', significance: 0.294, category: 'static', representative: false },
      { label: '交易四', significance: 0.039, category: 'transaction', representative: true },
    ]);
    expect(assessment.conflict_override_trace).toEqual([
      {
        entity_id: 'SHOP-SYN-PLS-01',
        static_fact_platform: 'jd',
        static_tag_label: '静态高',
        transaction_fact_platform: 'douyin',
        transaction_tag_label: '交易四',
        override_rule: 'transaction_behavior_overrides_static_prediction',
        note: '低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）',
      },
    ]);
    expect(assessment.pls_code).toBe('P[交易四·中腰]×L[简约·国货]×S[满减·直播]');
  });

  it('同一抽屉去掉交易基因后由最高静态基因代表且不写覆盖轨迹', () => {
    const assessment = assessmentWithGenes([
      ...codingGenes().filter((item) => item.drawer !== 'P2'),
      gene({ drawer: 'P2', platform: 'jd', label: '静态高', ratio: 0.3, tgi: 150 }),
      gene({ drawer: 'P2', platform: 'jd', label: '静态次', ratio: 0.28, tgi: 150 }),
      gene({ drawer: 'P2', platform: 'jd', label: '静态三', ratio: 0.26, tgi: 150 }),
    ]);

    expect(assessment.pls_drawer_genes?.P2).toEqual([
      { label: '静态高', significance: 0.315, category: 'static', representative: true },
      { label: '静态次', significance: 0.294, category: 'static', representative: false },
      { label: '静态三', significance: 0.273, category: 'static', representative: false },
    ]);
    expect(assessment.conflict_override_trace).toEqual([]);
    expect(assessment.pls_code).toBe('P[静态高·中腰]×L[简约·国货]×S[满减·直播]');
  });

  it('单类别抽屉由最高显著度基因代表且不写覆盖轨迹', () => {
    const assessment = assessmentWithGenes([
      gene({ label: '低', ratio: 0.1, tgi: 120 }),
      gene({ label: '高', ratio: 0.2, tgi: 120 }),
    ]);

    expect(assessment.pls_drawer_genes?.P1.map((item) => item.representative)).toEqual([
      true,
      false,
    ]);
    expect(assessment.conflict_override_trace).toEqual([]);
  });

  it('多个冲突抽屉的轨迹按九大抽屉固定顺序排列', () => {
    const assessment = assessmentWithGenes([
      gene({ drawer: 'L1', platform: 'tmall', label: 'L1静态' }),
      gene({ drawer: 'L1', platform: 'douyin', label: 'L1交易', category: 'transaction' }),
      gene({ drawer: 'P2', platform: 'jd', label: 'P2静态' }),
      gene({ drawer: 'P2', platform: 'douyin', label: 'P2交易', category: 'transaction' }),
    ]);

    expect(assessment.conflict_override_trace.map((item) => item.static_tag_label)).toEqual([
      'P2静态',
      'L1静态',
    ]);
    expect(assessment.conflict_override_trace.map((item) => item.transaction_tag_label)).toEqual([
      'P2交易',
      'L1交易',
    ]);
  });
});

describe('M1 PLS 编码（AO-M1-05）', () => {
  it('五个代表抽屉按逐字格式与取整后消费水位编码', () => {
    const assessment = assessmentWithGenes(codingGenes());

    expect(assessment.cross_platform_scores?.s_p3).toBe(51);
    expect(assessment.pls_code).toBe('P[未婚·中腰]×L[简约·国货]×S[满减·直播]');
    expect(assessment.warning_codes).toEqual([]);
  });

  it.each([
    { score: 70, tier: '高净值' },
    { score: 69, tier: '中腰' },
    { score: 45, tier: '中腰' },
    { score: 44, tier: '基础' },
  ])('取整后消费力为 $score 时水位为 $tier', ({ score, tier }) => {
    const features = fullFeatures();
    const veryHigh = (score - 20) / 80;
    const assessment = assessmentOf(
      run(
        makeInput({
          pls: {
            sensitive: {
              features: {
                jd: {
                  p3: { very_high: veryHigh, high: 0, mid: 0, low: 1 - veryHigh },
                  s1: features.jd.s1,
                  s2: features.jd.s2,
                },
              },
              genes: codingGenes(),
            },
          },
        }),
      ),
    );

    expect(assessment.cross_platform_scores?.s_p3).toBe(score);
    expect(assessment.pls_code).toBe(`P[未婚·${tier}]×L[简约·国货]×S[满减·直播]`);
  });

  it.each([
    {
      name: '原值 69.5 取整为 70 后判高净值',
      p3: { very_high: 0.3, high: 0.3, mid: 0.3, low: 0.1 },
      raw: 69.5,
      rounded: 70,
      tier: '高净值',
    },
    {
      name: '原值 69.2 取整为 69 后判中腰',
      p3: { very_high: 0.3, high: 0.3, mid: 0.29, low: 0.11 },
      raw: 69.2,
      rounded: 69,
      tier: '中腰',
    },
  ])('R1-K：$name', ({ p3, raw, rounded, tier }) => {
    const rawP3 =
      100 * p3.very_high + 75 * p3.high + 50 * p3.mid + 20 * p3.low;
    expect(rawP3).toBe(raw);
    const features = fullFeatures();
    const assessment = assessmentWithFeatures({
      jd: { p3, s1: features.jd.s1, s2: features.jd.s2 },
    });

    expect(assessment.cross_platform_scores?.s_p3).toBe(rounded);
    expect(assessment.pls_code).toBe(`P[未婚·${tier}]×L[简约·国货]×S[满减·直播]`);
  });

  it('任一编码抽屉缺基因时不出编码但保留分数并告警', () => {
    const assessment = assessmentWithGenes(
      codingGenes().filter((item) => item.drawer !== 'S3'),
    );

    expect(assessment.cross_platform_scores).toEqual({
      s_p3: 51,
      s_s1: 48,
      s_s2_friction: 29,
    });
    expect(assessment.pls_drawer_genes?.S3).toEqual([]);
    expect(assessment.pls_code).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_GENE_MISSING']);
  });

  it('只有完整编码基因而没有特征时保留抽屉基因但分数与编码为空', () => {
    const assessment = assessmentOf(
      run(makeInput({ pls: { sensitive: { genes: codingGenes() } } })),
    );

    expect(assessment.pls_drawer_genes?.P2[0]?.label).toBe('未婚');
    expect(assessment.cross_platform_scores).toBeNull();
    expect(assessment.pls_code).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_FEATURES_MISSING']);
  });

  it('基因输入缺省时抽屉对象与编码为空并告警', () => {
    const assessment = assessmentOf(
      run(makeInput({ pls: { sensitive: { features: fullFeatures() } } })),
    );

    expect(assessment.cross_platform_scores?.s_p3).toBe(51);
    expect(assessment.pls_drawer_genes).toBeNull();
    expect(assessment.pls_code).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_GENE_MISSING']);
  });

  it('空基因数组仍返回九抽屉空数组且不出编码', () => {
    const assessment = assessmentWithGenes([]);

    expect(Object.values(assessment.pls_drawer_genes ?? {})).toHaveLength(9);
    expect(Object.values(assessment.pls_drawer_genes ?? {}).every((items) => items.length === 0)).toBe(true);
    expect(assessment.pls_code).toBeNull();
    expect(assessment.warning_codes).toEqual(['PLS_GENE_MISSING']);
  });
});

describe('M1 PLS 输入校验与不可变性', () => {
  it.each([
    { name: 'PLS 不是对象', input: invalidInput(null), path: 'input.pls' },
    {
      name: '水位键越界',
      input: invalidInput({ other: { features: fullFeatures() } }),
      path: 'input.pls.other',
    },
    {
      name: '特征平台键越界',
      input: invalidInput({ sensitive: { features: { pdd: {} } } }),
      path: 'input.pls.sensitive.features.pdd',
    },
    {
      name: '占比越界',
      input: invalidInput({
        sensitive: { features: { jd: { p3: { very_high: 0.1, high: 1.2, mid: 0.4, low: 0.3 } } } },
      }),
      path: 'input.pls.sensitive.features.jd.p3.high',
    },
    {
      name: '消费力层级占比和不为 1',
      input: invalidInput({
        sensitive: { features: { jd: { p3: { very_high: 0.1, high: 0.21, mid: 0.4, low: 0.3 } } } },
      }),
      path: 'input.pls.sensitive.features.jd.p3',
    },
    {
      name: 'TGI 为负数',
      input: invalidInput({
        sensitive: { features: { jd: { p3: { very_high: 0.1, high: 0.2, mid: 0.4, low: 0.3, house_tgi: -1 } } } },
      }),
      path: 'input.pls.sensitive.features.jd.p3.house_tgi',
    },
    {
      name: '京东促销缺用券修正',
      input: invalidInput({
        sensitive: { features: { jd: { s1: { promo_extreme_or_high: 0.3, promo_mid: 0.2 } } } },
      }),
      path: 'input.pls.sensitive.features.jd.s1.coupon_modifier',
    },
    {
      name: '基因抽屉非法',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), drawer: 'X' }] } }),
      path: 'input.pls.sensitive.genes[0].drawer',
    },
    {
      name: '基因平台非法',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), platform: 'pdd' }] } }),
      path: 'input.pls.sensitive.genes[0].platform',
    },
    {
      name: '基因类别非法',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), category: 'model' }] } }),
      path: 'input.pls.sensitive.genes[0].category',
    },
    {
      name: '基因标签空白',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), label: ' ' }] } }),
      path: 'input.pls.sensitive.genes[0].label',
    },
    {
      name: '基因占比不是有限数',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), ratio: Number.NaN }] } }),
      path: 'input.pls.sensitive.genes[0].ratio',
    },
    {
      name: '基因 TGI 非法',
      input: invalidInput({ sensitive: { genes: [{ ...gene(), tgi: -1 }] } }),
      path: 'input.pls.sensitive.genes[0].tgi',
    },
    {
      name: '同抽屉同平台同标签重复',
      input: invalidInput({ sensitive: { genes: [gene(), gene()] } }),
      path: 'input.pls.sensitive.genes[1]',
    },
  ])('$name 抛 M1_INPUT_INVALID 并点名路径', ({ input, path }) => {
    expectInvalidInput(input, path);
  });

  it('R1-J：抖音消费力 high、mid、low 之和不为 1 时抛 M1_INPUT_INVALID', () => {
    expectInvalidInput(
      invalidInput({
        sensitive: {
          features: {
            douyin: {
              p3: { high: 0.5, mid: 0.4, low: 0, annual_spend_over_1000: 0 },
            },
          },
        },
      }),
      'input.pls.sensitive.features.douyin.p3',
    );
  });

  it('同抽屉同标签跨平台类别不一致时抛错且安检入口零写入零广播', () => {
    const storeCalls: string[] = [];
    const store = new Proxy({}, {
      get: (_target, property) => () => {
        storeCalls.push(String(property));
      },
    });
    let thrown: unknown;
    try {
      checkAudienceAndPls(
        makeInput({
          pls: {
            sensitive: {
              genes: [
                gene({ drawer: 'P2', platform: 'jd', label: '类别矛盾', category: 'static' }),
                gene({ drawer: 'P2', platform: 'douyin', label: '类别矛盾', category: 'transaction' }),
              ],
            },
          },
        }),
        {
          traceability: TRACEABILITY_INPUT,
          store: store as never,
          now: () => new Date('2026-12-09T01:02:03.000Z'),
          nextAssessmentId: () => 'ASSESS-SYN-PLS-01',
        },
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(M1KernelError);
    if (!(thrown instanceof M1KernelError)) throw new Error('期望抛出 M1KernelError');
    expect(thrown.code).toBe('M1_INPUT_INVALID');
    expect(thrown.message).toContain('input.pls.sensitive.genes');
    expect(thrown.message).toContain('类别矛盾');
    expect(storeCalls).toEqual([]);
  });

  it('返回的分数、九抽屉基因与覆盖轨迹均深冻结且可纯 JSON 序列化', () => {
    const assessment = assessmentWithGenes([
      ...codingGenes(),
      gene({
        drawer: 'P2',
        platform: 'douyin',
        label: '孕产',
        category: 'transaction',
      }),
    ]);
    const scores = assessment.cross_platform_scores;
    const drawers = assessment.pls_drawer_genes;
    const firstGene = drawers?.P2[0];
    const firstTrace = assessment.conflict_override_trace[0];
    if (scores === null || drawers === undefined || drawers === null || firstGene === undefined || firstTrace === undefined) {
      throw new Error('期望完整分数、基因与冲突轨迹');
    }

    expect(Object.isFrozen(assessment)).toBe(true);
    expect(Object.isFrozen(scores)).toBe(true);
    expect(Object.isFrozen(drawers)).toBe(true);
    expect(Object.values(drawers).every((items) => Object.isFrozen(items))).toBe(true);
    expect(Object.values(drawers).flat().every((item) => Object.isFrozen(item))).toBe(true);
    expect(Object.isFrozen(assessment.conflict_override_trace)).toBe(true);
    expect(Object.isFrozen(firstTrace)).toBe(true);
    expect(() => {
      (scores as { s_p3: number }).s_p3 = 0;
    }).toThrow(TypeError);
    expect(() => {
      (firstGene as { representative: boolean }).representative = false;
    }).toThrow(TypeError);
    expect(() => {
      (firstTrace as { note: string }).note = '改写';
    }).toThrow(TypeError);
    expect(JSON.parse(JSON.stringify(assessment))).toEqual(assessment);
  });
});
