import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import type { M1Assessment, M1CrossPlatformScores } from '../m1/index.js';
import * as m3Entry from './index.js';
import { M3KernelError, M3_RULES } from './index.js';
import type {
  M3Audience,
  M3CrossPlatformScores,
  M3KernelErrorCode,
} from './index.js';

type Extends<Left, Right> = Left extends Right ? true : false;
type Assert<Value extends true> = Value;

describe('M3 公开导出与结构兼容（AO-CORE-07 / R39）', () => {
  it.each(['evalMapAndPush', 'resolveMapQuadrant', 'M3_RULES', 'M3KernelError'] as const)(
    '主入口与 M3 入口的 %s 引用相等',
    (name) => {
      expect(core[name]).toBe(m3Entry[name]);
    },
  );

  it('主入口与 M3 入口共享 countQ4OverrideReasonChars，并采用内核有效字数口径', () => {
    const coreCount = Reflect.get(core, 'countQ4OverrideReasonChars') as unknown;
    const moduleCount = Reflect.get(m3Entry, 'countQ4OverrideReasonChars') as unknown;
    expect(coreCount).toBe(moduleCount);
    expect(typeof coreCount).toBe('function');
    if (typeof coreCount !== 'function') throw new Error('缺少公开有效字数计数函数');
    const count = coreCount as (reason: string | null) => number;
    expect([
      count(null),
      count('\u0301'.repeat(10)),
      count('\uFE0F'.repeat(10)),
      count('\u034F'.repeat(10)),
      count('\u20E3'.repeat(10)),
      count('\u0903'.repeat(10)),
      count('\u0001'.repeat(10)),
      count('十\u200B个\u200B汉\u200B字'),
      count(' 一 二 三 四 五 六 七 八 九 十 '),
      count('😀'.repeat(10)),
      count('1234567890'),
      count('\uFF01'.repeat(10)),
    ]).toEqual([0, 0, 0, 0, 0, 0, 0, 4, 10, 10, 10, 10]);
  });

  it('M1Assessment 与 M1CrossPlatformScores 可直接作为 M3 人群输入，且 M3 不导入 M1', () => {
    const assessmentCompatible: Assert<Extends<M1Assessment, M3Audience>> = true;
    const scoresCompatible: Assert<Extends<M1CrossPlatformScores, M3CrossPlatformScores>> = true;
    expect(assessmentCompatible).toBe(true);
    expect(scoresCompatible).toBe(true);
  });

  it('主入口不导出夹具，也不泄露仅供内部测试的算分截断辅助函数', () => {
    expect(Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key))).toEqual([]);
    expect('clampM3Score' in core).toBe(false);
  });
});

describe('M3 冻结规则与模块错误（§6.7）', () => {
  it('M3_RULES 固定全部门槛、公式系数与四条运营动作', () => {
    expect(M3_RULES).toEqual({
      quadrantCutoffs: { m: 60, a: 60 },
      sizeCompletenessMin: 0.6,
      q4MinReasonChars: 10,
      discountComparisonTolerance: 1e-9,
      priceCap: { base: 400, perP3Point: 12 },
      aWeights: { priceFit: 0.6, friction: 0.4 },
      e1FrictionReduction: 0.3,
      sizePenalty: { base: 0.8, rateWeight: 0.2 },
      recommendedAction: {
        Q1: '信号型：守住正价与常规会员价，推 L2 连带搭配；齐码率 < 60% 亮断码预警；B 精简前置缩短下单链路；按 S3 活跃时段与脉冲月放量挂车；严禁盲目打折',
        Q2: '引导型：重兵投入 E（货架 E 前置，直播 B→E）；E1 未达标先推破冰权益包走 E0，达标后配 S1 券且新品守 7.0 折红线；切忌无 E 无券只投曝光',
        Q3: '火花型：换货或升维（切 L1 高阶 / L3 先锋款）；重写 A→B，点燃场景与审美情绪价值；新品优先购与 VIP 体验权益；严禁发 10 元小券硬推老款',
        Q4: '策略熔断：从常规货盘池剔除，仅经软拦截审批后特批流转；默认不生成定制 FABE；暂停付费曝光与发券；严禁迷信加频强推',
      },
    });
    expect(Object.isFrozen(M3_RULES)).toBe(true);
    expect(Object.isFrozen(M3_RULES.quadrantCutoffs)).toBe(true);
    expect(Object.isFrozen(M3_RULES.priceCap)).toBe(true);
    expect(Object.isFrozen(M3_RULES.aWeights)).toBe(true);
    expect(Object.isFrozen(M3_RULES.sizePenalty)).toBe(true);
    expect(Object.isFrozen(M3_RULES.recommendedAction)).toBe(true);
  });

  it.each([
    'M3_INPUT_INVALID',
    'M3_STORE_REQUIRED',
    'M3_PRODUCT_CARD_INVALID',
    'M3_ENTITY_PROXY',
    'M3_AUDIENCE_SCORES_UNAVAILABLE',
    'M3_SIZE_RATE_REQUIRED',
    'M3_MARGIN_FLOOR_UNAVAILABLE',
  ] as const)('M3KernelError 保留模块名与错误码 %s', (code: M3KernelErrorCode) => {
    const error = new M3KernelError(code, '合成错误');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('M3KernelError');
    expect(error.code).toBe(code);
    expect(error.message).toBe('合成错误');
  });
});
