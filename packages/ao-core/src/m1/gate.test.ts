import { describe, expect, it } from 'vitest';
import { evaluateM1Gate } from './gate.js';
import type { M1Platform, M1Portrait } from './types.js';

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

function threePortraits(
  tmall: Partial<M1Portrait> = {},
  douyin: Partial<M1Portrait> = {},
  jd: Partial<M1Portrait> = {},
): Readonly<Partial<Record<M1Platform, M1Portrait>>> {
  return {
    tmall: portrait(tmall),
    douyin: portrait(douyin),
    jd: portrait(jd),
  };
}

describe('M1 四维灯色（AO-M1-01）', () => {
  it.each([
    { name: '年龄极差恰为 6pp 判绿', delta: 0.06, expected: 'green' },
    { name: '年龄极差超出 6pp 判黄', delta: 0.0601, expected: 'yellow' },
    { name: '年龄极差恰为 12pp 判黄', delta: 0.12, expected: 'yellow' },
    { name: '年龄极差超出 12pp 判红', delta: 0.1201, expected: 'red' },
  ])('$name', ({ delta, expected }) => {
    const result = evaluateM1Gate({
      tmall: portrait(),
      douyin: portrait({ age_le30: 0.3 + delta, age_31_40: 0.4 - delta }),
    });
    expect(result.platform_lights.age_light).toBe(expected);
  });

  it.each([
    { name: '抖京女性差恰为 8pp 判绿', delta: 0.08, expected: 'green' },
    { name: '抖京女性差超出 8pp 判黄', delta: 0.0801, expected: 'yellow' },
    { name: '抖京女性差恰为 15pp 判黄', delta: 0.15, expected: 'yellow' },
    { name: '抖京女性差超出 15pp 判红', delta: 0.1501, expected: 'red' },
  ])('$name', ({ delta, expected }) => {
    const result = evaluateM1Gate(
      threePortraits(
        { female_ratio: 0.8 },
        { female_ratio: 0.8 },
        { female_ratio: 0.8 - delta },
      ),
    );
    expect(result.platform_lights.sex_light).toBe(expected);
  });

  it.each([
    { name: '猫抖女性差恰为 15pp 判绿', delta: 0.15, expected: 'green' },
    { name: '猫抖女性差超出 15pp 判黄', delta: 0.1501, expected: 'yellow' },
    { name: '猫抖女性差恰为 20pp 判黄', delta: 0.2, expected: 'yellow' },
    { name: '猫抖女性差超出 20pp 判红', delta: 0.2001, expected: 'red' },
  ])('$name', ({ delta, expected }) => {
    const result = evaluateM1Gate(
      threePortraits(
        { female_ratio: 0.8 },
        { female_ratio: 0.8 - delta },
        { female_ratio: 0.8 - delta },
      ),
    );
    expect(result.platform_lights.sex_light).toBe(expected);
  });

  it('女性占比跨 0.5 主导反转时即使差值很小也判红', () => {
    const result = evaluateM1Gate(
      threePortraits(
        { female_ratio: 0.49 },
        { female_ratio: 0.49 },
        { female_ratio: 0.51 },
      ),
    );
    expect(result.platform_lights.sex_light).toBe('red');
    expect(result.removed_platforms).toEqual(['douyin', 'jd']);
  });

  it.each([
    { name: 'Apple 差恰为 7pp 判绿', jdRatio: 0.43, expected: 'green' },
    { name: 'Apple 差超出 7pp 判黄', jdRatio: 0.4299, expected: 'yellow' },
    { name: 'Apple 差恰为 12pp 判黄', jdRatio: 0.38, expected: 'yellow' },
    { name: 'Apple 差超出 12pp 判红', jdRatio: 0.3799, expected: 'red' },
  ])('$name', ({ jdRatio, expected }) => {
    const result = evaluateM1Gate(threePortraits({}, {}, { ios_ratio: jdRatio }));
    expect(result.platform_lights.ios_light).toBe(expected);
  });

  it('Apple 阈值上的浮点噪声不误判为黄灯', () => {
    const result = evaluateM1Gate(threePortraits({}, { ios_ratio: 0.5 }, { ios_ratio: 0.43 }));
    expect(Math.abs(0.5 - 0.43) * 100).toBeGreaterThan(7);
    expect(result.platform_lights.ios_light).toBe('green');
  });

  it('Top1 省一致且占比差恰为 12pp 判绿', () => {
    const result = evaluateM1Gate(threePortraits({}, {}, { top1_province_ratio: 0.32 }));
    expect(result.platform_lights.province_light).toBe('green');
  });

  it('Top1 省一致且占比差超出 12pp 判黄', () => {
    const result = evaluateM1Gate(threePortraits({}, {}, { top1_province_ratio: 0.3201 }));
    expect(result.platform_lights.province_light).toBe('yellow');
  });

  it('Top1 省不一致判红', () => {
    const result = evaluateM1Gate(threePortraits({}, {}, { top1_province: '江苏' }));
    expect(result.platform_lights.province_light).toBe('red');
  });
});

describe('M1 四档状态与平台范围（AO-M1-02）', () => {
  it('三平台四维全绿判 full', () => {
    const result = evaluateM1Gate(threePortraits());
    expect(result).toMatchObject({
      gate_status: 'full',
      allow_enter_m3: true,
      platform_lights: {
        age_light: 'green',
        sex_light: 'green',
        ios_light: 'green',
        province_light: 'green',
      },
      available_platforms: ['tmall', 'douyin', 'jd'],
      removed_platforms: [],
      degraded_dimensions: [],
      warning_codes: [],
    });
  });

  it('零平台判 unsupported，四灯 na 并按平台顺序披露缺失', () => {
    const result = evaluateM1Gate({});
    expect(result).toEqual({
      gate_status: 'unsupported',
      allow_enter_m3: false,
      platform_lights: {
        age_light: 'na',
        sex_light: 'na',
        ios_light: 'na',
        province_light: 'na',
      },
      available_platforms: [],
      removed_platforms: [],
      degraded_dimensions: ['tmall_missing', 'douyin_missing', 'jd_missing'],
      warning_codes: ['UNSUPPORTED_ENTITY'],
    });
  });

  it.each(['tmall', 'douyin', 'jd'] as const)('仅 %s 一个平台判 proxy', (platform) => {
    const result = evaluateM1Gate({ [platform]: portrait() });
    expect(result.gate_status).toBe('proxy');
    expect(result.allow_enter_m3).toBe(true);
    expect(result.available_platforms).toEqual([platform]);
    expect(result.platform_lights).toEqual({
      age_light: 'na',
      sex_light: 'na',
      ios_light: 'na',
      province_light: 'na',
    });
    expect(result.warning_codes).toEqual(['PROXY_SCORE_DISABLED']);
  });

  it('猫京两平台全绿仍因缺平台判 degraded，性别与 Apple 为 na', () => {
    const result = evaluateM1Gate({ tmall: portrait(), jd: portrait() });
    expect(result).toEqual({
      gate_status: 'degraded',
      allow_enter_m3: true,
      platform_lights: {
        age_light: 'green',
        sex_light: 'na',
        ios_light: 'na',
        province_light: 'green',
      },
      available_platforms: ['tmall', 'jd'],
      removed_platforms: [],
      degraded_dimensions: ['douyin_missing'],
      warning_codes: ['DEGRADED_DIMENSION_WEIGHTED'],
    });
  });

  it('降级维度先按维度顺序列黄灯再列缺失平台', () => {
    const result = evaluateM1Gate({
      tmall: portrait({ female_ratio: 0.7 }),
      douyin: portrait({
        age_le30: 0.38,
        age_31_40: 0.32,
        female_ratio: 0.5,
        top1_province_ratio: 0.33,
      }),
    });
    expect(result.platform_lights).toEqual({
      age_light: 'yellow',
      sex_light: 'yellow',
      ios_light: 'na',
      province_light: 'yellow',
    });
    expect(result.degraded_dimensions).toEqual(['age', 'sex', 'province', 'jd_missing']);
  });

  it('仅天猫 Top1 省偏离众数时剔除天猫，保留原始省份红灯', () => {
    const result = evaluateM1Gate(threePortraits({ top1_province: '广东' }));
    expect(result.gate_status).toBe('degraded');
    expect(result.platform_lights.province_light).toBe('red');
    expect(result.removed_platforms).toEqual(['tmall']);
    expect(result.available_platforms).toEqual(['tmall', 'douyin', 'jd']);
    expect(result.degraded_dimensions).toEqual(['province']);
  });

  it('省份众数不唯一时剔除全部可用平台', () => {
    const result = evaluateM1Gate(
      threePortraits(
        { top1_province: '广东' },
        { top1_province: '浙江' },
        { top1_province: '江苏' },
      ),
    );
    expect(result.platform_lights.province_light).toBe('red');
    expect(result.removed_platforms).toEqual(['tmall', 'douyin', 'jd']);
    expect(result.gate_status).toBe('unsupported');
  });

  it('仅猫抖性别对越界时剔除猫抖，剩余京东判 proxy', () => {
    const result = evaluateM1Gate(
      threePortraits(
        { female_ratio: 0.8 },
        { female_ratio: 0.5 },
        { female_ratio: 0.5 },
      ),
    );
    expect(result.platform_lights.sex_light).toBe('red');
    expect(result.removed_platforms).toEqual(['tmall', 'douyin']);
    expect(result.gate_status).toBe('proxy');
    expect(result.warning_codes).toEqual(['PROXY_SCORE_DISABLED']);
  });

  it('三平台年龄红灯剔除全部平台判 unsupported', () => {
    const result = evaluateM1Gate(
      threePortraits({}, { age_le30: 0.43, age_31_40: 0.27 }),
    );
    expect(result.platform_lights.age_light).toBe('red');
    expect(result.removed_platforms).toEqual(['tmall', 'douyin', 'jd']);
    expect(result.gate_status).toBe('unsupported');
    expect(result.allow_enter_m3).toBe(false);
  });

  it('三平台仅 Apple 红灯时剔除抖京，剩余天猫判 proxy', () => {
    const result = evaluateM1Gate(threePortraits({}, {}, { ios_ratio: 0.37 }));
    expect(result.platform_lights.ios_light).toBe('red');
    expect(result.removed_platforms).toEqual(['douyin', 'jd']);
    expect(result.gate_status).toBe('proxy');
  });

  it.each([
    {
      name: '猫抖年龄红灯',
      portraits: { tmall: portrait(), douyin: portrait({ age_le30: 0.43, age_31_40: 0.27 }) },
    },
    {
      name: '猫抖性别红灯',
      portraits: { tmall: portrait({ female_ratio: 0.81 }), douyin: portrait() },
    },
    {
      name: '抖京 Apple 红灯',
      portraits: { douyin: portrait(), jd: portrait({ ios_ratio: 0.37 }) },
    },
    {
      name: '抖京省份红灯',
      portraits: { douyin: portrait(), jd: portrait({ top1_province: '江苏' }) },
    },
  ])('两平台出现任一红灯即 unsupported：$name', ({ portraits }) => {
    const result = evaluateM1Gate(portraits);
    expect(result.gate_status).toBe('unsupported');
    expect(result.allow_enter_m3).toBe(false);
    expect(result.warning_codes).toEqual(['UNSUPPORTED_ENTITY']);
  });
});
