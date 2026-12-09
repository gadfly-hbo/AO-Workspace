import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_01 } from '../fixtures/mock-01.js';
import * as core from '../index.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import type { RuntimeStore } from '../runtime/store.js';
import { TRACEABILITY_KEYS } from '../traceability.js';
import { AO_RULE_VERSION } from '../version.js';
import * as m1Entry from './index.js';
import { checkAudienceAndPls, M1KernelError, M1_RULES } from './index.js';
import type {
  M1Assessment,
  M1AssessmentData,
  M1Deps,
  M1Drawer,
  M1Input,
  M1KernelErrorCode,
  M1Platform,
  M1PlsFeaturePack,
  M1PlsGene,
  M1PlsPack,
  M1Portrait,
} from './index.js';

const NOW = '2026-12-09T01:02:03.000Z';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261209-01',
  doa_contract_version: '1.0.0',
} as const;
const ASSESSMENT_KEYS = [
  'assessment_id',
  'entity_type',
  'entity_id',
  'view_mode',
  'gate_status',
  'allow_enter_m3',
  'platform_lights',
  'available_platforms',
  'removed_platforms',
  'degraded_dimensions',
  'warning_codes',
  'cross_platform_scores',
  'pls_code',
  'pls_drawer_genes',
  'conflict_override_trace',
  'assessed_at',
  'assessed_by',
] as const;
const SNAPSHOT_KEYS = [
  ...ASSESSMENT_KEYS,
  's_p3',
  's_s1',
  's_fric',
  'rule_version',
] as const;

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

type Mock01Entity = (typeof MOCK_01.data.entities)[number];

function goldenFeatures(): M1PlsFeaturePack {
  return {
    jd: {
      p3: { very_high: 0.1, high: 0.2, mid: 0.4, low: 0.3, house_tgi: 160 },
      s1: { promo_extreme_or_high: 0.3, promo_mid: 0.2, coupon_modifier: 1.1 },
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
      p3: { high: 0.2, mid: 0.5, low: 0.3, annual_spend_over_1000: 0.4 },
    },
  };
}

function fixtureGene(entity: Mock01Entity, label: string, drawer: M1Drawer): M1PlsGene {
  const fact = entity.tag_facts.find((candidate) => candidate.tag_label === label);
  if (fact === undefined) throw new Error(`夹具 ${entity.entity_id} 缺少标签 ${label}`);
  return {
    drawer,
    platform: fact.platform,
    label: fact.tag_label,
    ratio: fact.tag_ratio,
    tgi: fact.tgi,
    category: fact.tag_category,
  };
}

function supplementalGene(
  drawer: M1Drawer,
  platform: M1Platform,
  label: string,
  category: M1PlsGene['category'] = 'static',
): M1PlsGene {
  return { drawer, platform, label, ratio: 0.2, tgi: 140, category };
}

function goldenPlsFor(entity: Mock01Entity): M1PlsPack | null {
  if (entity.entity_id === 'SHOP-SYN-KM-01') {
    return {
      features: goldenFeatures(),
      genes: [
        fixtureGene(entity, '未婚', 'P2'),
        fixtureGene(entity, '孕产', 'P2'),
        fixtureGene(entity, '婚庆', 'L2'),
        supplementalGene('L1', 'tmall', '简约'),
        supplementalGene('L3', 'jd', '国货', 'transaction'),
        supplementalGene('S1', 'jd', '满减'),
        supplementalGene('S3', 'douyin', '直播', 'transaction'),
      ],
    };
  }
  if (entity.entity_id === 'SHOP-SYN-CD-02') {
    return {
      features: goldenFeatures(),
      genes: [
        fixtureGene(entity, '性价比', 'S1'),
        fixtureGene(entity, '居家育儿', 'L2'),
        supplementalGene('P2', 'jd', '家庭'),
        supplementalGene('L1', 'tmall', '简约'),
        supplementalGene('L3', 'jd', '国货', 'transaction'),
        supplementalGene('S3', 'douyin', '直播', 'transaction'),
      ],
    };
  }
  return null;
}

function makeInput(overrides: Partial<M1Input> = {}): M1Input {
  return {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-TEST-01',
    portraits_by_platform: {
      tmall: portrait(),
      douyin: portrait(),
      jd: portrait(),
    },
    ...overrides,
  };
}

function inputWithPortrait(
  platform: M1Platform,
  overrides: Partial<M1Portrait>,
): M1Input {
  const input = makeInput();
  return {
    ...input,
    portraits_by_platform: {
      ...input.portraits_by_platform,
      [platform]: portrait(overrides),
    },
  };
}

function makeDeps(store: RuntimeStore, assessmentId = 'ASSESS-SYN-TEST-01'): M1Deps {
  return {
    traceability: TRACEABILITY_INPUT,
    store,
    now: () => new Date(NOW),
    nextAssessmentId: () => assessmentId,
  };
}

function assessmentOf(envelope: AoEnvelope<M1Assessment>): M1Assessment {
  if (envelope.data === null) throw new Error('期望信封带完整安检结论');
  return envelope.data as M1Assessment;
}

function kernelErrorOf(fn: () => unknown): M1KernelError {
  try {
    fn();
  } catch (error) {
    if (error instanceof M1KernelError) return error;
    throw error;
  }
  throw new Error('期望抛出 M1KernelError');
}

function expectKernelError(
  fn: () => unknown,
  code: M1KernelErrorCode,
  path: string,
): void {
  const error = kernelErrorOf(fn);
  expect(error.code).toBe(code);
  expect(error.message).toContain(path);
}

let root: string;
let store: RuntimeStore;

function openStore(): RuntimeStore {
  return openRuntimeStore({
    dbPath: join(root, 'runtime', 'runtime.db'),
    extraRepoRoots: [],
    now: () => new Date(NOW),
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m1-kernel-'));
  store = openStore();
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M1 黄金样例与 Fail-Closed（AO-M1-01 / AO-M1-02 / AO-M1-03）', () => {
  it.each([
    'SHOP-SYN-KM-01',
    'SHOP-SYN-CD-02',
    'ACC-SYN-DY-003',
    'SHOP-SYN-GZ-04',
  ])('MOCK-01 实体 %s 的安检结论逐项等于夹具预期', (entityId) => {
    const entity = MOCK_01.data.entities.find((candidate) => candidate.entity_id === entityId);
    const expected = MOCK_01.expected.assessments.find(
      (candidate) => candidate.entity_id === entityId,
    );
    if (entity === undefined || expected === undefined) {
      throw new Error(`夹具缺少实体 ${entityId}`);
    }
    const pls = goldenPlsFor(entity);
    const envelope = checkAudienceAndPls(
      {
        entity_type: entity.entity_type,
        entity_id: entity.entity_id,
        portraits_by_platform: entity.portraits_by_platform,
        ...(pls === null ? {} : { pls: { sensitive: pls } }),
        persist_snapshot: false,
      },
      makeDeps(store),
    );
    const assessment = assessmentOf(envelope);

    expect({
      gate_status: assessment.gate_status,
      allow_enter_m3: assessment.allow_enter_m3,
      platform_lights: assessment.platform_lights,
      degraded_dimensions: assessment.degraded_dimensions,
      warning_codes: assessment.warning_codes,
    }).toEqual({
      gate_status: expected.gate_status,
      allow_enter_m3: expected.allow_enter_m3,
      platform_lights: expected.platform_lights,
      degraded_dimensions: expected.degraded_dimensions,
      warning_codes: expected.warning_codes,
    });
    expect(Object.keys(assessment)).toEqual(ASSESSMENT_KEYS);
    expect(assessment).toMatchObject({
      entity_type: entity.entity_type,
      entity_id: entity.entity_id,
      view_mode: 'sensitive',
      assessed_at: NOW,
      assessed_by: null,
    });
    if (pls === null) {
      expect(assessment.cross_platform_scores).toBeNull();
      expect(assessment.pls_code).toBeNull();
      expect(assessment.pls_drawer_genes).toBeNull();
      expect(assessment.conflict_override_trace).toEqual([]);
    } else {
      const scores = assessment.cross_platform_scores;
      expect(scores).not.toBeNull();
      if (scores === null) throw new Error('full / degraded 必须出融合分');
      for (const value of Object.values(scores)) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
      expect(assessment.pls_code).not.toBeNull();
      if (assessment.pls_code === null) throw new Error('full / degraded 必须生成 PLS 编码');
      expect(assessment.pls_code).toMatch(/^P\[[^\]]+\]×L\[[^\]]+\]×S\[[^\]]+\]$/);
      expect(assessment.pls_drawer_genes).not.toBeNull();
      if (entity.entity_id === 'SHOP-SYN-KM-01') {
        expect(assessment.conflict_override_trace).toEqual(MOCK_01.expected.conflict_override_trace);
      } else {
        expect(assessment.conflict_override_trace).toEqual([]);
      }
    }
    expect(Object.keys(envelope.traceability)).toEqual([...TRACEABILITY_KEYS]);
    expect(envelope.traceability.executed_at).toBe(assessment.assessed_at);

    if (expected.gate_status === 'proxy' || expected.gate_status === 'unsupported') {
      expect(envelope.ok).toBe(false);
      if (envelope.ok) throw new Error('proxy / unsupported 必须返回失败信封');
      expect(envelope.error.code).toBe(
        expected.gate_status === 'proxy' ? 'PROXY_SCORE_DISABLED' : 'UNSUPPORTED_ENTITY',
      );
      expect(envelope.data).toBe(assessment);
      for (const [key, value] of Object.entries(assessment)) {
        if (key === 'cross_platform_scores' || key === 'pls_code' || key.startsWith('s_')) {
          expect(value).toBeNull();
        }
        if (key.includes('score') || /^s_(p3|s1|s2|fric)/.test(key)) {
          expect(typeof value).not.toBe('number');
        }
      }
    } else {
      expect(envelope.ok).toBe(true);
      if (!envelope.ok) throw new Error('full / degraded 必须返回成功信封');
      expect(envelope.error).toBeNull();
    }
  });

  it('R1-G / R34：未婚、孕产、婚庆全部映射 P2 时按规则输出 jd.未婚 ← tmall.婚庆', () => {
    const entity = MOCK_01.data.entities.find((candidate) => candidate.entity_id === 'SHOP-SYN-KM-01');
    if (entity === undefined) throw new Error('夹具缺少 SHOP-SYN-KM-01');
    const originalPls = goldenPlsFor(entity);
    if (originalPls === null) throw new Error('夹具缺少 SHOP-SYN-KM-01 的 PLS 输入');
    const contrastGenes = (originalPls.genes ?? []).map((gene): M1PlsGene =>
      gene.label === '未婚' || gene.label === '孕产' || gene.label === '婚庆'
        ? { ...gene, drawer: 'P2' }
        : gene,
    );
    expect(
      contrastGenes
        .filter((gene) => ['未婚', '孕产', '婚庆'].includes(gene.label))
        .map((gene) => gene.drawer),
    ).toEqual(['P2', 'P2', 'P2']);

    const assessment = assessmentOf(
      checkAudienceAndPls(
        {
          entity_type: entity.entity_type,
          entity_id: entity.entity_id,
          portraits_by_platform: entity.portraits_by_platform,
          pls: { sensitive: { ...originalPls, genes: contrastGenes } },
          persist_snapshot: false,
        },
        makeDeps(store),
      ),
    );

    // 这是主源 0.7 × 天猫置信度 0.8 的规则结果，不改动婚庆原映射为 L2 的黄金用例。
    expect(assessment.conflict_override_trace).toEqual([
      {
        entity_id: 'SHOP-SYN-KM-01',
        static_fact_platform: 'jd',
        static_tag_label: '未婚',
        transaction_fact_platform: 'tmall',
        transaction_tag_label: '婚庆',
        override_rule: 'transaction_behavior_overrides_static_prediction',
        note: '低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）',
      },
    ]);
    expect(assessment.pls_drawer_genes?.P2).toEqual([
      { label: '未婚', significance: 0.2778, category: 'static', representative: false },
      { label: '婚庆', significance: 0.0954, category: 'transaction', representative: true },
      { label: '孕产', significance: 0.0891, category: 'transaction', representative: false },
    ]);
  });
});

describe('M1 快照持久化（AO-M1-06）', () => {
  it('四档默认各落一条完整快照，并在每次提交后恰好广播一条事件', () => {
    const events: RuntimeMutatedEvent[] = [];
    store.events.subscribe((event) => events.push(event));
    const entityIds = [
      'SHOP-SYN-KM-01',
      'SHOP-SYN-CD-02',
      'ACC-SYN-DY-003',
      'SHOP-SYN-GZ-04',
    ];

    for (const [index, entityId] of entityIds.entries()) {
      const entity = MOCK_01.data.entities.find((candidate) => candidate.entity_id === entityId);
      if (entity === undefined) throw new Error(`夹具缺少实体 ${entityId}`);
      const assessmentId = `ASSESS-SYN-${index + 1}`;
      const pls = goldenPlsFor(entity);
      const envelope = checkAudienceAndPls(
        {
          entity_type: entity.entity_type,
          entity_id: entity.entity_id,
          portraits_by_platform: entity.portraits_by_platform,
          ...(pls === null ? {} : { pls: { sensitive: pls } }),
        },
        makeDeps(store, assessmentId),
      );
      const assessment = assessmentOf(envelope);
      const record = store.get<M1AssessmentData>('ao_pls_assessment_snapshot', assessmentId);
      if (record === null) throw new Error(`快照 ${assessmentId} 未落盘`);

      expect(record.id).toBe(assessment.assessment_id);
      expect(record.data.assessment_id).toBe(record.id);
      expect(Object.keys(record.data)).toEqual(SNAPSHOT_KEYS);
      expect(record.data.rule_version).toBe(AO_RULE_VERSION);
      expect(Object.keys(record.traceability)).toEqual([...TRACEABILITY_KEYS]);
      expect(record.traceability).toEqual(envelope.traceability);
      if (assessment.cross_platform_scores === null) {
        expect(record.data.s_p3).toBeNull();
        expect(record.data.s_s1).toBeNull();
        expect(record.data.s_fric).toBeNull();
      } else {
        expect(record.data.s_p3).toBe(assessment.cross_platform_scores.s_p3);
        expect(record.data.s_s1).toBe(assessment.cross_platform_scores.s_s1);
        expect(record.data.s_fric).toBe(assessment.cross_platform_scores.s_s2_friction);
      }
      if (assessment.gate_status === 'proxy' || assessment.gate_status === 'unsupported') {
        expect(record.data.cross_platform_scores).toBeNull();
        expect(record.data.pls_code).toBeNull();
      }

      expect(events).toHaveLength(index + 1);
      expect(events[index]).toMatchObject({
        type: 'runtime.mutated',
        table: 'ao_pls_assessment_snapshot',
        recordId: assessmentId,
        action: 'insert',
      });
      expect(events[index]?.summary.trim().length).toBeGreaterThan(0);
    }
  });

  it('persist_snapshot=false 不写库不广播但仍返回完整结论', () => {
    const events: RuntimeMutatedEvent[] = [];
    store.events.subscribe((event) => events.push(event));
    const envelope = checkAudienceAndPls(
      makeInput({ persist_snapshot: false }),
      makeDeps(store),
    );
    expect(envelope.ok).toBe(true);
    expect(assessmentOf(envelope).gate_status).toBe('full');
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    expect(events).toEqual([]);
  });

  it('persist_snapshot=false 时不需要 store', () => {
    const envelope = checkAudienceAndPls(makeInput({ persist_snapshot: false }), {
      traceability: TRACEABILITY_INPUT,
      now: () => new Date(NOW),
      nextAssessmentId: () => 'ASSESS-SYN-NO-STORE',
    });
    expect(envelope.ok).toBe(true);
    expect(assessmentOf(envelope).assessment_id).toBe('ASSESS-SYN-NO-STORE');
  });

  it('默认需要 store，缺失时抛 M1_STORE_REQUIRED', () => {
    expectKernelError(
      () =>
        checkAudienceAndPls(makeInput(), {
          traceability: TRACEABILITY_INPUT,
          now: () => new Date(NOW),
        }),
      'M1_STORE_REQUIRED',
      'deps.store',
    );
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
  });

  it('输入校验失败时零写入零广播', () => {
    const events: RuntimeMutatedEvent[] = [];
    store.events.subscribe((event) => events.push(event));
    expectKernelError(
      () => checkAudienceAndPls(makeInput({ entity_id: ' ' }), makeDeps(store)),
      'M1_INPUT_INVALID',
      'input.entity_id',
    );
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    expect(events).toEqual([]);

    expectKernelError(
      () =>
        checkAudienceAndPls(
          makeInput({ pls: [] as unknown as NonNullable<M1Input['pls']> }),
          makeDeps(store),
        ),
      'M1_INPUT_INVALID',
      'input.pls',
    );
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    expect(events).toEqual([]);
  });

  it('关闭并重开 Runtime Store 后快照读取一致', () => {
    const envelope = checkAudienceAndPls(makeInput(), makeDeps(store));
    const assessmentId = assessmentOf(envelope).assessment_id;
    const before = store.get<M1AssessmentData>('ao_pls_assessment_snapshot', assessmentId);
    store.close();
    store = openStore();
    const after = store.get<M1AssessmentData>('ao_pls_assessment_snapshot', assessmentId);
    expect(after).toEqual(before);
  });
});

describe('M1 重放、标识与不可变性（AO-M1-06）', () => {
  it('同输入与同注入时钟及标识生成器时两次结果逐字节一致', () => {
    const input = makeInput({
      persist_snapshot: false,
      view_mode: 'seed',
      assessed_by: '合成审核人',
    });
    const first = checkAudienceAndPls(input, makeDeps(store, 'ASSESS-SYN-REPLAY'));
    const second = checkAudienceAndPls(input, makeDeps(store, 'ASSESS-SYN-REPLAY'));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(assessmentOf(first).assessed_at).toBe(first.traceability.executed_at);
    expect(assessmentOf(first).assessed_by).toBe('合成审核人');
    expect(assessmentOf(first).view_mode).toBe('seed');
  });

  it('未注入标识生成器时使用 ASSESS- 前缀且每次标识不同', () => {
    const deps: M1Deps = {
      traceability: TRACEABILITY_INPUT,
      now: () => new Date(NOW),
    };
    const input = makeInput({ persist_snapshot: false });
    const first = checkAudienceAndPls(input, deps);
    const second = checkAudienceAndPls(input, deps);
    expect(assessmentOf(first).assessment_id).toMatch(/^ASSESS-/);
    expect(assessmentOf(second).assessment_id).toMatch(/^ASSESS-/);
    expect(assessmentOf(second).assessment_id).not.toBe(assessmentOf(first).assessment_id);
  });

  it('返回结论及嵌套灯色均冻结，严格模式下改写抛 TypeError', () => {
    const assessment = assessmentOf(
      checkAudienceAndPls(makeInput({ persist_snapshot: false }), makeDeps(store)),
    );
    expect(Object.isFrozen(assessment)).toBe(true);
    expect(Object.isFrozen(assessment.platform_lights)).toBe(true);
    expect(() => {
      (assessment as { gate_status: string }).gate_status = 'proxy';
    }).toThrow(TypeError);
    expect(() => {
      (assessment.platform_lights as { age_light: string }).age_light = 'red';
    }).toThrow(TypeError);
  });
});

describe('M1 输入校验', () => {
  it.each([
    {
      name: '实体类型非法',
      input: { ...makeInput(), entity_type: 'warehouse' } as unknown as M1Input,
      path: 'input.entity_type',
    },
    {
      name: '实体 ID 空白',
      input: makeInput({ entity_id: '  ' }),
      path: 'input.entity_id',
    },
    {
      name: '画像包不是对象',
      input: { ...makeInput(), portraits_by_platform: null } as unknown as M1Input,
      path: 'input.portraits_by_platform',
    },
    {
      name: '出现三平台以外的键',
      input: {
        ...makeInput(),
        portraits_by_platform: { ...makeInput().portraits_by_platform, pdd: portrait() },
      } as unknown as M1Input,
      path: 'input.portraits_by_platform.pdd',
    },
    {
      name: '女性比率不是有限数',
      input: inputWithPortrait('tmall', { female_ratio: Number.NaN }),
      path: 'input.portraits_by_platform.tmall.female_ratio',
    },
    {
      name: 'Apple 比率超出上限',
      input: inputWithPortrait('jd', { ios_ratio: 1.01 }),
      path: 'input.portraits_by_platform.jd.ios_ratio',
    },
    {
      name: '省份占比低于下限',
      input: inputWithPortrait('douyin', { top1_province_ratio: -0.01 }),
      path: 'input.portraits_by_platform.douyin.top1_province_ratio',
    },
    {
      name: '年龄三段占比和偏离 1',
      input: inputWithPortrait('tmall', { age_le30: 0.30001 }),
      path: 'input.portraits_by_platform.tmall.age_le30',
    },
    {
      name: 'Top1 省空白',
      input: inputWithPortrait('tmall', { top1_province: '  ' }),
      path: 'input.portraits_by_platform.tmall.top1_province',
    },
    {
      name: '水位非法',
      input: { ...makeInput(), view_mode: 'other' } as unknown as M1Input,
      path: 'input.view_mode',
    },
    {
      name: '审核人为空白字符串',
      input: makeInput({ assessed_by: ' ' }),
      path: 'input.assessed_by',
    },
    {
      name: '持久化开关不是布尔值',
      input: { ...makeInput(), persist_snapshot: 'yes' } as unknown as M1Input,
      path: 'input.persist_snapshot',
    },
    {
      name: '标签不是字符串数组',
      input: inputWithPortrait('tmall', {
        top_tags: ['通勤', 7] as unknown as readonly string[],
      }),
      path: 'input.portraits_by_platform.tmall.top_tags',
    },
  ])('$name 抛 M1_INPUT_INVALID 并点名路径', ({ input, path }) => {
    expectKernelError(
      () => checkAudienceAndPls(input, makeDeps(store)),
      'M1_INPUT_INVALID',
      path,
    );
  });

  it('年龄占比和误差不超过 1e-6 时可接受', () => {
    const envelope = checkAudienceAndPls(
      inputWithPortrait('tmall', { age_le30: 0.3000009 }),
      makeDeps(store),
    );
    expect(envelope.ok).toBe(true);
  });

  it('deps 缺失抛 M1_INPUT_INVALID', () => {
    expectKernelError(
      () => checkAudienceAndPls(makeInput(), undefined as unknown as M1Deps),
      'M1_INPUT_INVALID',
      'deps',
    );
  });

  it('deps.traceability 缺失抛 M1_INPUT_INVALID', () => {
    expectKernelError(
      () => checkAudienceAndPls(makeInput(), { store } as M1Deps),
      'M1_INPUT_INVALID',
      'deps.traceability',
    );
  });

  it('上游溯源字段非法时统一包装为 M1_INPUT_INVALID', () => {
    expectKernelError(
      () =>
        checkAudienceAndPls(makeInput({ persist_snapshot: false }), {
          traceability: { ...TRACEABILITY_INPUT, dda_snapshot_id: ' ' },
        }),
      'M1_INPUT_INVALID',
      'deps.traceability',
    );
  });
});

describe('M1 公开导出', () => {
  it('主入口与 M1 入口的运行时导出引用相等', () => {
    expect(core.checkAudienceAndPls).toBe(m1Entry.checkAudienceAndPls);
    expect(core.M1_RULES).toBe(m1Entry.M1_RULES);
    expect(core.M1KernelError).toBe(m1Entry.M1KernelError);
    expect(M1_RULES.age.green_max_pp).toBe(6);
    expect(Object.isFrozen(M1_RULES.sex.douyin_jd)).toBe(true);
  });

  it('R1-H：基因规则公开配置不含无引用权重常量', () => {
    expect(Object.keys(M1_RULES.genes)).toEqual([
      'minTgi',
      'minRatio',
      'tmallSharedConfidence',
      'sourceWeights',
    ]);
  });

  it('主入口仍不导出夹具或合成数据', () => {
    const leaking = Object.keys(core).filter((key) =>
      /fixture|golden|mock|synthetic/i.test(key),
    );
    expect(leaking).toEqual([]);
  });
});
