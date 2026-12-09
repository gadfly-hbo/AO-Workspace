import { describe, expect, it } from 'vitest';
import { MOCK_01 } from './mock-01.js';

type Light = 'green' | 'yellow' | 'red' | 'na';

interface Portrait {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly ios_ratio: number;
  readonly top1_province: string;
  readonly top1_province_ratio: number;
}

const P = 100; // 比率 → pp（R8：差值 × 100）

/** PRD 第 4 章 m1.gate.age_spread_thresholds：绿 ≤6 / 黄 ≤12 / 红 >12 pp。 */
function ageLight(portraits: readonly Portrait[]): Light {
  const buckets = ['age_le30', 'age_31_40', 'age_ge41'] as const;
  let worst = 0;
  for (const bucket of buckets) {
    const values = portraits.map((portrait) => portrait[bucket]);
    worst = Math.max(worst, (Math.max(...values) - Math.min(...values)) * P);
  }
  if (worst <= 6) return 'green';
  if (worst <= 12) return 'yellow';
  return 'red';
}

/** PRD 第 4 章 m1.gate.sex_spread_thresholds：抖-京 ≤8 且 猫-抖 ≤15 绿；黄上限 15/20；主导反转红灯。 */
function sexLight(tmall: Portrait, douyin: Portrait, jd: Portrait): Light {
  const douyinJd = Math.abs(douyin.female_ratio - jd.female_ratio) * P;
  const tmallDouyin = Math.abs(tmall.female_ratio - douyin.female_ratio) * P;
  const inverted = (tmall.female_ratio - 0.5) * (douyin.female_ratio - 0.5) < 0
    || (douyin.female_ratio - 0.5) * (jd.female_ratio - 0.5) < 0;
  if (inverted) return 'red';
  if (douyinJd <= 8 && tmallDouyin <= 15) return 'green';
  if (douyinJd <= 15 && tmallDouyin <= 20) return 'yellow';
  return 'red';
}

/** PRD 第 4 章 m1.gate.ios_spread_thresholds：抖-京 Apple 占比差 绿 ≤7 / 黄 ≤12 / 红 >12 pp。 */
function iosLight(douyin: Portrait, jd: Portrait): Light {
  const spread = Math.abs(douyin.ios_ratio - jd.ios_ratio) * P;
  if (spread <= 7) return 'green';
  if (spread <= 12) return 'yellow';
  return 'red';
}

/** PRD 第 4 章 m1.gate.top1_province_diff：一致且差 ≤12 pp 绿；一致超 12 pp 黄；不一致红。 */
function provinceLight(portraits: readonly Portrait[]): Light {
  const provinces = new Set(portraits.map((portrait) => portrait.top1_province));
  if (provinces.size > 1) return 'red';
  const ratios = portraits.map((portrait) => portrait.top1_province_ratio);
  const spread = (Math.max(...ratios) - Math.min(...ratios)) * P;
  return spread <= 12 ? 'green' : 'yellow';
}

function computeLights(
  portraitsByPlatform: Readonly<Record<string, Portrait | undefined>>,
): Record<string, Light> {
  const platforms = Object.keys(portraitsByPlatform);
  if (platforms.length < 2) {
    return { age_light: 'na', sex_light: 'na', ios_light: 'na', province_light: 'na' };
  }
  const tmall = portraitsByPlatform.tmall;
  const douyin = portraitsByPlatform.douyin;
  const jd = portraitsByPlatform.jd;
  if (!tmall || !douyin || !jd) {
    throw new Error('三平台画像缺失，测试无法按默认阈值复算灯色');
  }
  return {
    age_light: ageLight([tmall, douyin, jd]),
    sex_light: sexLight(tmall, douyin, jd),
    ios_light: iosLight(douyin, jd),
    province_light: provinceLight([tmall, douyin, jd]),
  };
}

describe('MOCK-01 · M1 四档降级矩阵（PRD §5.7）', () => {
  const entitiesOf = () => MOCK_01.data.entities;
  const assessmentOf = (entityId: string) => {
    const found = MOCK_01.expected.assessments.find((entry) => entry.entity_id === entityId);
    if (!found) throw new Error(`缺少 ${entityId} 的期望评估`);
    return found;
  };

  it('恰 4 个虚构实体，四档状态各一', () => {
    const entities = entitiesOf();
    expect(entities).toHaveLength(4);
    expect(new Set(entities.map((entity) => entity.entity_id))).toEqual(
      new Set(['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'ACC-SYN-DY-003', 'SHOP-SYN-GZ-04']),
    );
    expect(entities.every((entity) => entity.entity_id.includes('-SYN-'))).toBe(true);
    expect(entities.every((entity) => entity.entity_name.includes('合成'))).toBe(true);
    expect(
      MOCK_01.expected.assessments.map((assessment) => assessment.gate_status),
    ).toEqual(['full', 'degraded', 'proxy', 'unsupported']);
  });

  it('每个平台三段年龄占比之和为 1（1e-9 容差）', () => {
    for (const entity of entitiesOf()) {
      for (const [platform, portrait] of Object.entries(entity.portraits_by_platform)) {
        const sum = portrait.age_le30 + portrait.age_31_40 + portrait.age_ge41;
        expect(
          Math.abs(sum - 1),
          `${entity.entity_id}.${platform} 年龄占比之和应为 1，实际 ${sum}`,
        ).toBeLessThan(1e-9);
      }
    }
  });

  it('按 Config Plane 默认阈值复算的四维灯色与 expected.platform_lights 逐项一致', () => {
    for (const entity of entitiesOf()) {
      const assessment = assessmentOf(entity.entity_id);
      expect(computeLights(entity.portraits_by_platform), entity.entity_id).toEqual(
        assessment.platform_lights,
      );
    }
  });

  it('状态机结论：full 三平台无红黄、degraded 至少两平台且含黄、proxy 恰一平台、unsupported 三红', () => {
    const entities = entitiesOf();
    const full = entities[0]!;
    expect(Object.keys(full.portraits_by_platform).sort()).toEqual(['douyin', 'jd', 'tmall']);
    const fullAssessment = assessmentOf(full.entity_id);
    expect(fullAssessment.gate_status).toBe('full');
    for (const light of Object.values(fullAssessment.platform_lights)) {
      expect(light).toBe('green');
    }

    const degraded = entities[1]!;
    expect(Object.keys(degraded.portraits_by_platform).length).toBeGreaterThanOrEqual(2);
    const degradedAssessment = assessmentOf(degraded.entity_id);
    expect(degradedAssessment.gate_status).toBe('degraded');
    expect(Object.values(degradedAssessment.platform_lights)).toContain('yellow');
    expect(Object.values(degradedAssessment.platform_lights)).not.toContain('red');

    const proxy = entities[2]!;
    expect(Object.keys(proxy.portraits_by_platform)).toEqual(['douyin']);
    expect(assessmentOf(proxy.entity_id).gate_status).toBe('proxy');

    const unsupported = entities[3]!;
    const unsupportedAssessment = assessmentOf(unsupported.entity_id);
    expect(unsupportedAssessment.gate_status).toBe('unsupported');
    expect(unsupportedAssessment.platform_lights.age_light).toBe('red');
    expect(unsupportedAssessment.platform_lights.sex_light).toBe('red');
    expect(unsupportedAssessment.platform_lights.province_light).toBe('red');
    expect(unsupported.portraits_by_platform.tmall?.top1_province).not.toBe(
      unsupported.portraits_by_platform.douyin?.top1_province,
    );
    expect(unsupported.portraits_by_platform.douyin?.top1_province).not.toBe(
      unsupported.portraits_by_platform.jd?.top1_province,
    );
  });

  it('门禁标记：allow_enter_m3 仅 unsupported 为 false，cross_platform_scores_allowed 仅 full / degraded 为 true（R16）', () => {
    for (const entity of entitiesOf()) {
      const assessment = assessmentOf(entity.entity_id);
      expect(assessment.allow_enter_m3, entity.entity_id).toBe(
        assessment.gate_status !== 'unsupported',
      );
      expect(assessment.cross_platform_scores_allowed, entity.entity_id).toBe(
        assessment.gate_status === 'full' || assessment.gate_status === 'degraded',
      );
    }
    expect(
      MOCK_01.expected.assessments
        .filter((entry) => entry.cross_platform_scores_allowed)
        .map((entry) => entry.gate_status),
    ).toEqual(['full', 'degraded']);
    expect(assessmentOf('ACC-SYN-DY-003').warning_codes).toContain('PROXY_SCORE_DISABLED');
    expect(assessmentOf('SHOP-SYN-GZ-04').warning_codes).toContain('UNSUPPORTED_ENTITY');
  });

  it('极差守卫：每个实体每个维度的复算极差与全部默认阈值的距离都 ≥ 0.5pp（不压在阈值边界上）', () => {
    const THRESHOLDS = {
      age: [6, 12],
      sex_douyin_jd: [8, 15],
      sex_tmall_douyin: [15, 20],
      ios: [7, 12],
      province: [12],
    } as const;

    const distanceToAll = (spread: number, thresholds: readonly number[]): number =>
      Math.min(...thresholds.map((threshold) => Math.abs(spread - threshold)));
    const assertOffBoundary = (
      label: string,
      spread: number,
      thresholds: readonly number[],
    ): void => {
      expect(
        distanceToAll(spread, thresholds),
        `${label} 极差 ${spread}pp 距阈值 ${thresholds.join(' / ')} 太近`,
      ).toBeGreaterThanOrEqual(0.5);
    };

    for (const entity of entitiesOf()) {
      const { tmall, douyin, jd } = entity.portraits_by_platform;
      if (!tmall || !douyin || !jd) continue; // 单平台实体四维灯色为 na，不参与极差守卫
      const portraits = [tmall, douyin, jd];
      for (const bucket of ['age_le30', 'age_31_40', 'age_ge41'] as const) {
        const values = portraits.map((portrait) => portrait[bucket]);
        const spread = (Math.max(...values) - Math.min(...values)) * P;
        assertOffBoundary(
          `${entity.entity_id}.${bucket}`,
          spread,
          THRESHOLDS.age,
        );
      }
      assertOffBoundary(
        `${entity.entity_id}.female_ratio(抖-京)`,
        Math.abs(douyin.female_ratio - jd.female_ratio) * P,
        THRESHOLDS.sex_douyin_jd,
      );
      assertOffBoundary(
        `${entity.entity_id}.female_ratio(猫-抖)`,
        Math.abs(tmall.female_ratio - douyin.female_ratio) * P,
        THRESHOLDS.sex_tmall_douyin,
      );
      assertOffBoundary(
        `${entity.entity_id}.ios_ratio`,
        Math.abs(douyin.ios_ratio - jd.ios_ratio) * P,
        THRESHOLDS.ios,
      );
      const provinceRatios = portraits.map((portrait) => portrait.top1_province_ratio);
      assertOffBoundary(
        `${entity.entity_id}.top1_province_ratio`,
        (Math.max(...provinceRatios) - Math.min(...provinceRatios)) * P,
        THRESHOLDS.province,
      );
    }
  });

  it('full 实体含「低频平台静态 vs 高频平台强交易」冲突样例', () => {
    const full = entitiesOf()[0]!;
    const facts = full.tag_facts;
    const jdStatic = facts.find(
      (fact) => fact.platform === 'jd' && fact.tag_category === 'static' && fact.tag_label === '未婚',
    );
    const douyinTransaction = facts.find(
      (fact) =>
        fact.platform === 'douyin' &&
        fact.tag_category === 'transaction' &&
        fact.tag_label === '孕产',
    );
    const tmallTransaction = facts.find(
      (fact) =>
        fact.platform === 'tmall' &&
        fact.tag_category === 'transaction' &&
        fact.tag_label === '婚庆',
    );
    expect(jdStatic?.tgi).toBeGreaterThanOrEqual(120);
    expect(douyinTransaction?.tgi).toBeGreaterThanOrEqual(120);
    expect(tmallTransaction?.tgi).toBeGreaterThanOrEqual(120);
    expect(MOCK_01.expected.conflict_override_trace.length).toBeGreaterThanOrEqual(1);
    expect(MOCK_01.expected.conflict_override_trace[0]?.override_rule).toBe(
      'transaction_behavior_overrides_static_prediction',
    );
  });
});