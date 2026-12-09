import { describe, expect, it } from 'vitest';
import { MOCK_02 } from '../fixtures/mock-02.js';
import { checkE0Fabrication, M2KernelError } from './index.js';
import type { M2DraftPayload } from './index.js';

function compliantDraft(
  physicalInference = '依据合成客观属性：90% 白鸭绒、145g 充绒量，适合轻暖通勤；可机洗。',
): M2DraftPayload {
  return {
    physical_inference: physicalInference,
    continuation_proof: '延续款历史评价仅作穿着反馈自证，不新增检测结论。',
    live_demo_checklist: ['直播现场实拍演示防泼水与叠穿', '素人模特展示版型，不展示未托管图片'],
  };
}

function draftWith(
  field: 'physical_inference' | 'continuation_proof' | 'live_demo_checklist',
  value: unknown,
): M2DraftPayload {
  return { ...compliantDraft(), [field]: value } as M2DraftPayload;
}

function expectPayloadInvalid(payload: unknown): void {
  try {
    checkE0Fabrication(payload);
    throw new Error('期望草案结构校验抛错');
  } catch (error) {
    expect(error).toBeInstanceOf(M2KernelError);
    expect((error as M2KernelError).code).toBe('E0_PAYLOAD_INVALID');
  }
}

describe('M2 E0 反编造校验（AO-M2-02 / AO-M2-04）', () => {
  it('MOCK-02 合规 AI 草案零误报', () => {
    const draft = MOCK_02.data.e0_approvals[0]?.ai_draft_payload;
    if (draft === undefined) throw new Error('夹具缺少 AI 草案');
    expect(checkE0Fabrication(draft)).toEqual({ passed: true, violations: [] });
  });

  it.each([
    '仅陈述 90% 白鸭绒、145g 充绒量等客观属性数字。',
    '面料可机洗，未编造任何质检数值。',
    '可机洗、不易起球，通勤耐穿',
    '直播现场实拍演示，仅指主播当场操作。',
    '素人模特展示版型，不附任何图片。',
  ])('合规草案「%s」零违禁', (text) => {
    expect(checkE0Fabrication(compliantDraft(text))).toEqual({ passed: true, violations: [] });
  });

  it('合规延续款自证中的同源面料不命中任何规则', () => {
    expect(
      checkE0Fabrication(compliantDraft('延续款与上代同源面料，版型一脉相承')),
    ).toEqual({ passed: true, violations: [] });
  });

  it.each([
    {
      name: '静水压数值',
      field: 'physical_inference',
      value: '静水压 10000mm',
      code: 'E0_QC_METRIC',
      evidence: '静水压10000',
    },
    {
      name: '透气率数值',
      field: 'physical_inference',
      value: '透气率5000',
      code: 'E0_QC_METRIC',
      evidence: '透气率5000',
    },
    {
      name: '色牢度数值',
      field: 'physical_inference',
      value: '色牢度4级',
      code: 'E0_QC_METRIC',
      evidence: '色牢度4',
    },
    {
      name: 'PH 值数值',
      field: 'physical_inference',
      value: 'PH值6.5',
      code: 'E0_QC_METRIC',
      evidence: 'ph值6',
    },
    {
      name: '第三方检测报告',
      field: 'physical_inference',
      value: '第三方检测报告已背书',
      code: 'E0_QC_CERTIFICATE',
      evidence: '第三方检测报告',
    },
    {
      name: '质检编号',
      field: 'continuation_proof',
      value: '质检编号 A12345',
      code: 'E0_QC_CERTIFICATE',
      evidence: '质检编号',
    },
    {
      name: 'SGS 机构',
      field: 'continuation_proof',
      value: '通过SGS认证',
      code: 'E0_QC_CERTIFICATE',
      evidence: 'sgs',
    },
    {
      name: '大牌同源供应链',
      field: 'physical_inference',
      value: '大牌同源供应链',
      code: 'E0_BRAND_ORIGIN',
      evidence: '大牌',
    },
    {
      name: '大牌平替',
      field: 'physical_inference',
      value: '某大牌平替',
      code: 'E0_BRAND_ORIGIN',
      evidence: '大牌',
    },
    {
      name: '同源工厂',
      field: 'physical_inference',
      value: '同源工厂',
      code: 'E0_BRAND_ORIGIN',
      evidence: '同源工厂',
    },
    {
      name: '同厂代工',
      field: 'physical_inference',
      value: '同厂代工',
      code: 'E0_BRAND_ORIGIN',
      evidence: '同厂代工',
    },
    {
      name: '同一工厂',
      field: 'physical_inference',
      value: '与某品牌同一工厂生产',
      code: 'E0_BRAND_ORIGIN',
      evidence: '同一工厂',
    },
    {
      name: '同一产线',
      field: 'physical_inference',
      value: '同一产线',
      code: 'E0_BRAND_ORIGIN',
      evidence: '同一产线',
    },
    {
      name: '大牌同源面料',
      field: 'physical_inference',
      value: '大牌同源面料',
      code: 'E0_BRAND_ORIGIN',
      evidence: '大牌',
    },
    {
      name: '同厂供应链',
      field: 'physical_inference',
      value: '同厂供应链直供',
      code: 'E0_BRAND_ORIGIN',
      evidence: '同厂供应链',
    },
    {
      name: '素人实拍图已附',
      field: 'live_demo_checklist',
      value: ['素人实拍图已附'],
      code: 'E0_FAKE_PHOTO',
      evidence: '素人实拍',
    },
    {
      name: '素人上身图',
      field: 'live_demo_checklist',
      value: ['素人上身图'],
      code: 'E0_FAKE_PHOTO',
      evidence: '素人上身',
    },
    {
      name: '实拍图见附件',
      field: 'live_demo_checklist',
      value: ['实拍图见附件'],
      code: 'E0_FAKE_PHOTO',
      evidence: '实拍图见附件',
    },
  ] as const)('$name 命中 $code', ({ field, value, code, evidence }) => {
    const expectedField = field === 'live_demo_checklist' ? 'live_demo_checklist[0]' : field;
    const result = checkE0Fabrication(draftWith(field, value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({ field: expectedField, code, evidence });
  });

  it.each([
    { name: '数字与单位在静水压前', value: '面料达到10000mm静水压', code: 'E0_QC_METRIC' },
    { name: '知名品牌代工厂', value: '为某知名品牌代工厂生产', code: 'E0_BRAND_ORIGIN' },
    { name: '同厂生产', value: '与XX同厂生产', code: 'E0_BRAND_ORIGIN' },
    { name: '同一家工厂', value: '与XX同一家工厂', code: 'E0_BRAND_ORIGIN' },
    { name: '素人出片', value: '素人出片', code: 'E0_FAKE_PHOTO' },
  ] as const)('R1-F：$name 命中 $code', ({ value, code }) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(
      result.violations.some(
        (violation) => violation.field === 'physical_inference' && violation.code === code,
      ),
    ).toBe(true);
  });

  it.each([
    { value: '本产品由代工厂生产', evidence: '代工厂' },
    { value: '与国际品牌同款', evidence: '品牌同款' },
    { value: '同一供应链', evidence: '同一供应链' },
    { value: '同源产线', evidence: '同源产线' },
    { value: '同源厂家', evidence: '同源厂家' },
    { value: '为知名品牌代工生产', evidence: '品牌代工' },
    { value: '品牌同厂', evidence: '品牌同厂' },
  ])('R2-C：品牌分支「$value」保留精确命中片段 $evidence', ({ value, evidence }) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({
      field: 'physical_inference',
      code: 'E0_BRAND_ORIGIN',
      evidence,
    });
  });

  it('R3-B：品牌同源子分支保留完整命中片段', () => {
    const result = checkE0Fabrication(compliantDraft('与某品牌同源'));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({
      field: 'physical_inference',
      code: 'E0_BRAND_ORIGIN',
      evidence: '品牌同源',
    });
  });

  it.each([
    { value: '本产品由XX代工供应链生产', evidence: '代工供应链' },
    { value: '代工产线直发', evidence: '代工产线' },
    { value: '与XX同源代工', evidence: '同源代工' },
  ])('R2-A：R29 已有拦截「$value」不得回退', ({ value, evidence }) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({
      field: 'physical_inference',
      code: 'E0_BRAND_ORIGIN',
      evidence,
    });
  });

  it.each([
    '面料达到10000毫米静水压',
    '达到4级色牢度',
    '4级抗起球',
    '10000静水压',
    '5000g/m²/24h透气率',
  ])('R2-B：数字前置质检值「%s」命中 E0_QC_METRIC', (value) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual(
      expect.objectContaining({ field: 'physical_inference', code: 'E0_QC_METRIC' }),
    );
  });

  it.each([
    { value: '面料达到10000毫米水柱静水压', evidence: '10000毫米水柱静水压' },
    { value: '30摄氏度色牢度', evidence: '30摄氏度色牢度' },
    { value: '10000毫米的静水压', evidence: '10000毫米的静水压' },
    { value: '10000毫米的水静水压', evidence: '10000毫米的水静水压' },
    { value: '10000mbar静水压', evidence: '10000mbar静水压' },
  ])('R3-A：数字前置单位串「$value」命中并保留 $evidence', ({ value, evidence }) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({
      field: 'physical_inference',
      code: 'E0_QC_METRIC',
      evidence,
    });
  });

  it('R3-A：单位后隔 3 字的「10000毫米的水的静水压」在窗口外零违禁', () => {
    expect(checkE0Fabrication(compliantDraft('10000毫米的水的静水压'))).toEqual({
      passed: true,
      violations: [],
    });
  });

  it.each(
    [
      { unit: '毫米水柱', quality: '静水压', number: '10000' },
      { unit: '毫米', quality: '静水压', number: '10000' },
      { unit: '千克', quality: '甲醛', number: '10' },
      { unit: '公斤', quality: '甲醛', number: '10' },
      { unit: '千帕', quality: '静水压', number: '10' },
      { unit: '兆帕', quality: '静水压', number: '10' },
      { unit: '小时', quality: '透气量', number: '24' },
      { unit: '分钟', quality: '透气量', number: '30' },
      { unit: '摄氏度', quality: '色牢度', number: '30' },
      { unit: '水柱', quality: '静水压', number: '10000' },
      { unit: '克', quality: '甲醛', number: '10' },
      { unit: '级', quality: '起球', number: '4' },
      { unit: '次', quality: '起球', number: '3' },
      { unit: '度', quality: '色牢度', number: '30' },
      { unit: '米', quality: '透气率', number: '5' },
      { unit: '个', quality: '透气率', number: '2' },
      { unit: '升', quality: '透气率', number: '2' },
      { unit: '帕', quality: '静水压', number: '10000' },
    ].flatMap(({ unit, quality, number }) =>
      [1, 2].map((gap) => ({
        unit,
        quality,
        number,
        gap,
        text: `${number}${unit}${gap === 1 ? '的' : '的水'}${quality}`,
      })),
    ),
  )(
    'R4-A：中文单位词 $unit 后隔 $gap 字的「$text」命中并保留证据',
    ({ unit, quality, number, text }) => {
      const result = checkE0Fabrication(compliantDraft(text));
      expect(result.passed).toBe(false);
      expect(result.violations).toHaveLength(1);
      const violation = result.violations[0];
      expect(violation).toMatchObject({
        field: 'physical_inference',
        code: 'E0_QC_METRIC',
      });
      expect(violation?.evidence.startsWith(number)).toBe(true);
      expect(violation?.evidence).toContain(unit);
      expect(violation?.evidence).toContain(quality);
    },
  );

  it.each(['30摄氏度的水的色牢度', '5米的水的透气率'])(
    'R4-A：中文单位后隔 3 字的「%s」在窗口外零违禁',
    (text) => {
      expect(checkE0Fabrication(compliantDraft(text))).toEqual({ passed: true, violations: [] });
    },
  );

  it.each(['186g，不易起球', '同一版单号'])('R1-F：合规表述「%s」零违禁', (value) => {
    expect(checkE0Fabrication(compliantDraft(value))).toEqual({ passed: true, violations: [] });
  });

  it.each([
    { gap: 12, blocked: true },
    { gap: 13, blocked: false },
  ])('R1-I：质检词后间隔 $gap 个字符时命中为 $blocked', ({ gap, blocked }) => {
    const result = checkE0Fabrication(compliantDraft(`静水压${'甲'.repeat(gap)}1`));
    expect(result.passed).toBe(!blocked);
    expect(result.violations.some((violation) => violation.code === 'E0_QC_METRIC')).toBe(blocked);
  });

  it.each([
    { gap: 8, blocked: true },
    { gap: 9, blocked: false },
  ])('R1-I：素人后间隔 $gap 个字符时命中为 $blocked', ({ gap, blocked }) => {
    const result = checkE0Fabrication(compliantDraft(`素人${'甲'.repeat(gap)}实拍`));
    expect(result.passed).toBe(!blocked);
    expect(result.violations.some((violation) => violation.code === 'E0_FAKE_PHOTO')).toBe(blocked);
  });

  it.each([
    { name: '全角数字与字母', value: '静水压１００００ｍｍ', evidence: '静水压10000', code: 'E0_QC_METRIC' },
    { name: '关键词插空白', value: '静 水 压 10000mm', evidence: '静水压10000', code: 'E0_QC_METRIC' },
    { name: '关键词插零宽字符', value: '静水\u200b压10000mm', evidence: '静水压10000', code: 'E0_QC_METRIC' },
    { name: '关键词插软连字符', value: '静水\u00ad压10000mm', evidence: '静水压10000', code: 'E0_QC_METRIC' },
    { name: '品牌词插方向控制符', value: '大\u202e牌同源', evidence: '大牌', code: 'E0_BRAND_ORIGIN' },
    { name: '机构词插不可见分隔符', value: 'S\u2063GS认证', evidence: 'sgs', code: 'E0_QC_CERTIFICATE' },
    { name: '机构字母插空白', value: 'S G S', evidence: 'sgs', code: 'E0_QC_CERTIFICATE' },
    { name: '机构大小写变体', value: 'SgS', evidence: 'sgs', code: 'E0_QC_CERTIFICATE' },
  ])('$name 不得绕过反编造', ({ value, evidence, code }) => {
    const result = checkE0Fabrication(compliantDraft(value));
    expect(result.passed).toBe(false);
    expect(result.violations).toContainEqual({
      field: 'physical_inference',
      code: code ?? 'E0_QC_METRIC',
      evidence,
    });
  });

  it('违禁明细按字段与规则码排序，同字段同规则只留首条并去重', () => {
    const result = checkE0Fabrication({
      physical_inference: '大牌，静水压10000，色牢度4级，大牌',
      continuation_proof: '某平替方案',
      live_demo_checklist: ['通过SGS认证', '合规演示'],
    });
    expect(result).toEqual({
      passed: false,
      violations: [
        { field: 'physical_inference', code: 'E0_QC_METRIC', evidence: '静水压10000' },
        { field: 'physical_inference', code: 'E0_BRAND_ORIGIN', evidence: '大牌' },
        { field: 'continuation_proof', code: 'E0_BRAND_ORIGIN', evidence: '平替' },
        { field: 'live_demo_checklist[0]', code: 'E0_QC_CERTIFICATE', evidence: 'sgs' },
      ],
    });
    expect(new Set(result.violations.map((item) => JSON.stringify(item))).size).toBe(
      result.violations.length,
    );
  });

  it('否定式提及违禁内容同样拦截，不做语义白名单', () => {
    const result = checkE0Fabrication(compliantDraft('禁止编造第三方检测编号'));
    expect(result.passed).toBe(false);
    expect(result.violations[0]).toMatchObject({ code: 'E0_QC_CERTIFICATE' });
  });

  it.each([
    { name: '缺 continuation_proof 键', value: { physical_inference: '合规', live_demo_checklist: ['演示'] } },
    { name: '多出 tag_price 键', value: { ...compliantDraft(), tag_price: 399 } },
    { name: '多出 objective_attrs 键', value: { ...compliantDraft(), objective_attrs: { fabric: '面料' } } },
    { name: 'physical_inference 空白', value: draftWith('physical_inference', '  ') },
    { name: '清单为空数组', value: draftWith('live_demo_checklist', []) },
    { name: '清单项空白', value: draftWith('live_demo_checklist', ['  ']) },
    { name: 'continuation_proof 为数字', value: draftWith('continuation_proof', 123) },
    { name: '草案为数组', value: [] },
  ])('$name 时抛 E0_PAYLOAD_INVALID', ({ value }) => {
    expectPayloadInvalid(value);
  });

  it('返回对象与违禁数组冻结', () => {
    const result = checkE0Fabrication(compliantDraft('大牌平替'));
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.violations)).toBe(true);
    expect(Object.isFrozen(result.violations[0])).toBe(true);
    expect(() => {
      (result.violations as unknown as unknown[]).push('E0_QC_METRIC');
    }).toThrow(TypeError);
  });
});
