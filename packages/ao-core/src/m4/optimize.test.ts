import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AoEnvelope } from '../envelope.js';
import { MOCK_04 } from '../fixtures/mock-04.js';
import type { Mock04Candidate, Mock04Quadrant } from '../fixtures/mock-04.js';
import type { M2LifecycleStage } from '../m2/index.js';
import type { M3Quadrant } from '../m3/index.js';
import type { RuntimeMutatedEvent } from '../runtime/event-bus.js';
import { openRuntimeStore } from '../runtime/sqlite-store.js';
import type { RuntimeStore } from '../runtime/store.js';
import { M4KernelError, optimizeAssortment } from './index.js';
import type {
  M4AssortmentPlanData,
  M4Candidate,
  M4Deps,
  M4Input,
  M4KernelErrorCode,
  M4Plan,
  M4Scene,
} from './index.js';

const NOW = '2026-12-09T05:06:07.000Z';
const TRACEABILITY_INPUT = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-M4-001',
  doa_contract_version: '1.0.0',
} as const;
const PLAN_KEYS = [
  'plan_id',
  'entity_type',
  'entity_id',
  'scene',
  'target_slots_k',
  'candidate_count',
  'selected_count',
  'unfilled_slots',
  'quadrant_mix',
  'scene_benchmark',
  'risk_lights',
  'auto_replace_applied',
  'kicked_and_replaced',
  'selected_items',
  'live_sequence_4stage',
] as const;
const SELECTED_ITEM_KEYS = [
  'product_id',
  'product_name',
  'tag_price',
  'price_band',
  'lifecycle_stage',
  'quadrant',
  'm_score',
  'a_score',
  'is_hero',
  'size_completeness_rate',
  'valid_review_count',
] as const;
const PLAN_RECORD_KEYS = [
  'plan_id',
  'entity_type',
  'entity_id',
  'scene',
  'season_batch_filter',
  'target_slots_k',
  'candidate_product_ids',
  'initial_selected_product_ids',
  'auto_replace_risks',
  'selected_items_json',
  'kicked_replaced_json',
  'quadrant_mix',
  'health_lights_json',
  'live_sequence_json',
  'created_by',
  'exported_at',
] as const;
const QUADRANT_SCORES: Readonly<Record<M3Quadrant, { readonly m: number; readonly a: number }>> = {
  Q1: { m: 80, a: 80 },
  Q2: { m: 80, a: 40 },
  Q3: { m: 40, a: 80 },
  Q4: { m: 40, a: 40 },
};

interface CandidateOptions {
  readonly productName?: string | null;
  readonly tagPrice?: number;
  readonly lifecycleStage?: M2LifecycleStage;
  readonly isHero?: boolean;
  readonly size?: number | null;
  readonly reviewCount?: number;
  readonly e0Approved?: boolean;
  readonly mScore?: number;
  readonly aScore?: number;
}

function candidate(
  productId: string,
  quadrant: M3Quadrant = 'Q1',
  options: CandidateOptions = {},
): M4Candidate {
  const scores = QUADRANT_SCORES[quadrant];
  const lifecycleStage = options.lifecycleStage ?? 'icebreak';
  return {
    product_id: productId,
    product_name: options.productName === undefined ? `合成·${productId}` : options.productName,
    tag_price: options.tagPrice ?? 899,
    lifecycle_stage: lifecycleStage,
    is_hero: options.isHero ?? false,
    size_completeness_rate:
      options.size === undefined ? (lifecycleStage === 'pre_launch' ? null : 0.8) : options.size,
    valid_review_count: options.reviewCount ?? 40,
    e0_approved: options.e0Approved ?? false,
    map_scores: {
      m_score: options.mScore ?? scores.m,
      a_score: options.aScore ?? scores.a,
    },
  };
}

function candidatesFor(
  specifications: readonly (readonly [string, M3Quadrant?, CandidateOptions?])[],
): M4Candidate[] {
  return specifications.map(([id, quadrant = 'Q1', options = {}]) =>
    candidate(id, quadrant, options),
  );
}

function makeInput(overrides: Partial<M4Input> = {}): M4Input {
  return {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-M4-001',
    scene: 'store_normal',
    target_slots_k: 4,
    candidates: candidatesFor([
      ['P001'],
      ['P002'],
      ['P003'],
      ['P004'],
    ]),
    season_batch_filter: '26Q4',
    auto_replace_risks: false,
    persist_plan: false,
    created_by: 'OP-SYN-M4',
    ...overrides,
  };
}

function persistentInput(overrides: Partial<M4Input> = {}): M4Input {
  return makeInput({ ...overrides, persist_plan: true });
}

function inputWithoutPersistFlag(overrides: Partial<M4Input> = {}): M4Input {
  const input = persistentInput(overrides) as unknown as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(input).filter(([key]) => key !== 'persist_plan'),
  ) as unknown as M4Input;
}

function asInput(value: unknown): M4Input {
  return value as M4Input;
}

function dataOf(envelope: AoEnvelope<M4Plan>): M4Plan {
  if (!envelope.ok) throw new Error(`期望 M4 成功信封，实际得到 ${envelope.error.code}`);
  return envelope.data;
}

function expectKernelError(
  fn: () => unknown,
  code: M4KernelErrorCode,
  messagePart?: string,
): M4KernelError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof M4KernelError)) throw error;
    expect(error.code).toBe(code);
    if (messagePart !== undefined) expect(error.message).toContain(messagePart);
    return error;
  }
  throw new Error(`期望抛出 ${code}`);
}

function selectedIds(plan: M4Plan): string[] {
  return plan.selected_items.map((item) => item.product_id);
}

function withoutKey(value: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([candidateKey]) => candidateKey !== key));
}

let root: string;
let store: RuntimeStore;
let events: RuntimeMutatedEvent[];

function openStore(path = join(root, 'runtime', 'runtime.db')): RuntimeStore {
  return openRuntimeStore({
    dbPath: path,
    extraRepoRoots: [],
    now: () => new Date(NOW),
  });
}

function makeDeps(
  target: RuntimeStore | null = store,
  planId = 'PLAN-SYN-M4-001',
): M4Deps {
  return {
    traceability: TRACEABILITY_INPUT,
    ...(target === null ? {} : { store: target }),
    now: () => new Date(NOW),
    nextPlanId: () => planId,
  };
}

function evaluate(
  input: M4Input = makeInput(),
  deps: M4Deps = makeDeps(),
): AoEnvelope<M4Plan> {
  return optimizeAssortment(input, deps);
}

function expectNoSideEffects(): void {
  expect(store.list('ao_assortment_plan')).toEqual([]);
  expect(events).toEqual([]);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-m4-kernel-'));
  store = openStore();
  events = [];
  store.events.subscribe((event) => events.push(event));
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe('M4 三盏红灯与不足坑位（AO-M4-01）', () => {
  it('Q4 恰为 1/20=5% 不亮灯，超过 5% 才亮灯', () => {
    const exactCandidates = [
      ...candidatesFor(Array.from({ length: 19 }, (_, index) => [`Q1-${index}`] as const)),
      candidate('Q4-ONE', 'Q4'),
    ];
    const exact = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 20,
          candidates: exactCandidates,
          selected_product_ids: exactCandidates.map((item) => item.product_id),
        }),
      ),
    );
    expect(exact.quadrant_mix.Q4).toBe(0.05);
    expect(exact.risk_lights.q4_overflow).toBe(false);

    const aboveCandidates = [
      ...candidatesFor(Array.from({ length: 18 }, (_, index) => [`Q1-${index}`] as const)),
      candidate('Q4-ONE', 'Q4'),
    ];
    const above = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 19,
          candidates: aboveCandidates,
          selected_product_ids: aboveCandidates.map((item) => item.product_id),
        }),
      ),
    );
    expect(above.risk_lights.q4_overflow).toBe(true);
  });

  it('Q4 红灯分母固定为 K，而不是实际入选数', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 20,
          candidates: [candidate('ONLY-Q4', 'Q4'), candidate('NOT-SELECTED')],
          selected_product_ids: ['ONLY-Q4'],
        }),
      ),
    );
    expect(plan.selected_count).toBe(1);
    expect(plan.unfilled_slots).toBe(19);
    expect(plan.quadrant_mix.Q4).toBe(0.05);
    expect(plan.risk_lights.q4_overflow).toBe(false);
  });

  it('0 评价款恰为 25% 不亮灯，超过 25% 才亮灯', () => {
    const exact = dataOf(
      evaluate(
        makeInput({
          candidates: [
            candidate('ZERO', 'Q1', { reviewCount: 0 }),
            candidate('POSITIVE-1'),
            candidate('POSITIVE-2'),
            candidate('POSITIVE-3'),
          ],
        }),
      ),
    );
    expect(exact.risk_lights.zero_review_overflow).toBe(false);

    const above = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 3,
          candidates: [
            candidate('ZERO', 'Q1', { reviewCount: 0 }),
            candidate('POSITIVE-1'),
            candidate('POSITIVE-2'),
          ],
        }),
      ),
    );
    expect(above.risk_lights.zero_review_overflow).toBe(true);
  });

  it('0 评价红灯分母固定为 K：2/8 不亮而不是按 2/2 亮灯', () => {
    const candidates = [
      candidate('ZERO-1', 'Q1', { reviewCount: 0 }),
      candidate('ZERO-2', 'Q1', { reviewCount: 0 }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 8,
          candidates,
          selected_product_ids: ['ZERO-1', 'ZERO-2'],
        }),
      ),
    );
    expect(plan.selected_count).toBe(2);
    expect(plan.unfilled_slots).toBe(6);
    expect(plan.risk_lights.zero_review_overflow).toBe(false);
  });

  it('断码红灯只看非未上市主推款，0.6 恰好不亮，低于 0.6 才亮', () => {
    const atBoundary = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [candidate('HERO', 'Q1', { isHero: true, size: 0.6 })],
        }),
      ),
    );
    expect(atBoundary.risk_lights.size_shortage_detected).toBe(false);

    const below = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [candidate('HERO', 'Q1', { isHero: true, size: 0.599999 })],
        }),
      ),
    );
    expect(below.risk_lights.size_shortage_detected).toBe(true);
  });

  it('非主推断码与未上市主推款均不亮断码红灯', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 3,
          candidates: [
            candidate('NON-HERO', 'Q1', { size: 0.1 }),
            candidate('PRE-NULL', 'Q1', {
              lifecycleStage: 'pre_launch',
              isHero: true,
              size: null,
              reviewCount: 0,
            }),
            candidate('PRE-ZERO', 'Q1', {
              lifecycleStage: 'pre_launch',
              isHero: true,
              size: 0,
              reviewCount: 0,
            }),
          ],
        }),
      ),
    );
    expect(plan.risk_lights.size_shortage_detected).toBe(false);
  });

  it('候选不足 K 时如实留空，不复制任何商品充数', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 6,
          candidates: [candidate('ONLY-1'), candidate('ONLY-2')],
        }),
      ),
    );
    expect(plan.selected_count).toBe(2);
    expect(plan.unfilled_slots).toBe(4);
    expect(selectedIds(plan)).toEqual(['ONLY-1', 'ONLY-2']);
    expect(new Set(selectedIds(plan)).size).toBe(2);
  });
});

describe('M4 角色配比、场景基准与输出键序（AO-M4-02）', () => {
  it('五项配比以 K 为分母，Q2 以 29/30 条评价拆破冰与放量', () => {
    const candidates = [
      candidate('Q1', 'Q1'),
      candidate('Q2-ICE', 'Q2', { reviewCount: 29 }),
      candidate('Q2-SCALE', 'Q2', { reviewCount: 30 }),
      candidate('Q3', 'Q3'),
      candidate('Q4', 'Q4'),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 8,
          candidates,
          selected_product_ids: candidates.map((item) => item.product_id),
        }),
      ),
    );
    expect(plan.quadrant_mix).toEqual({
      Q1: 0.125,
      Q2_icebreak: 0.125,
      Q2_scale: 0.125,
      Q3: 0.125,
      Q4: 0.125,
    });
    expect(plan.unfilled_slots).toBe(3);
  });

  it('配比保留四位小数：1/3=0.3333、2/3=0.6667', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 3,
          candidates: [
            candidate('Q1-A', 'Q1'),
            candidate('Q1-B', 'Q1'),
            candidate('Q2-A', 'Q2', { reviewCount: 30 }),
          ],
        }),
      ),
    );
    expect(plan.quadrant_mix).toEqual({
      Q1: 0.6667,
      Q2_icebreak: 0,
      Q2_scale: 0.3333,
      Q3: 0,
      Q4: 0,
    });
  });

  it.each([
    ['Q1', 60, 60],
    ['Q2', 60, 59],
    ['Q3', 59, 60],
    ['Q4', 59, 59],
  ] as const)('map_scores 经 M3 分界判定为 %s', (quadrant, mScore, aScore) => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [candidate('BOUNDARY', 'Q1', { mScore, aScore })],
        }),
      ),
    );
    expect(plan.selected_items[0]?.quadrant).toBe(quadrant);
    expect(plan.selected_items[0]?.m_score).toBe(mScore);
    expect(plan.selected_items[0]?.a_score).toBe(aScore);
  });

  it.each([
    ['store_normal', { Q1: 0.5, Q2: 0.3, Q3: 0.2, Q4_max: 0.05 }],
    ['store_promo', { Q1: 0.4, Q2: 0.45, Q3: 0.15, Q4_max: 0.05 }],
    ['live_normal', { Q1: 0.5, Q2: 0.3, Q3: 0.2, Q4_max: 0.05 }],
    ['live_promo', { Q1: 0.4, Q2: 0.45, Q3: 0.15, Q4_max: 0.05 }],
  ] as const)('%s 使用冻结场景基准', (scene: M4Scene, benchmark) => {
    const plan = dataOf(evaluate(makeInput({ scene })));
    expect(plan.scene_benchmark).toEqual(benchmark);
  });

  it('M4Plan 15 键与 selected_items 11 键严格按规格键序，candidate_count 等于候选数', () => {
    const input = makeInput();
    const plan = dataOf(evaluate(input));
    expect(Object.keys(plan)).toEqual(PLAN_KEYS);
    expect(plan.candidate_count).toBe(input.candidates.length);
    expect(plan.selected_items).toHaveLength(4);
    for (const item of plan.selected_items) expect(Object.keys(item)).toEqual(SELECTED_ITEM_KEYS);
    expect(plan.selected_items[0]).toMatchObject({
      product_id: 'P001',
      price_band: '¥700-999',
      lifecycle_stage: 'icebreak',
      quadrant: 'Q1',
    });
  });

  it.each([
    [399.99, '¥0-399'],
    [400, '¥400-699'],
    [699.99, '¥400-699'],
    [700, '¥700-999'],
    [999.99, '¥700-999'],
    [1000, '¥1000+'],
  ] as const)('吊牌价 %s 落入价格带 %s', (tagPrice, priceBand) => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [candidate('PRICE', 'Q1', { tagPrice })],
        }),
      ),
    );
    expect(plan.selected_items[0]?.price_band).toBe(priceBand);
  });
});

describe('M4 踢出补位与自动入选（AO-M4-03）', () => {
  it('auto_replace_risks=false 不踢不补，风险原样保留', () => {
    const candidates = [
      candidate('Q4', 'Q4'),
      candidate('HERO-SHORT', 'Q1', { isHero: true, size: 0.4 }),
      candidate('SAFE', 'Q2'),
      candidate('UNUSED'),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 4,
          candidates,
          selected_product_ids: ['Q4', 'HERO-SHORT', 'SAFE'],
          auto_replace_risks: false,
        }),
      ),
    );
    expect(plan.auto_replace_applied).toBe(false);
    expect(plan.kicked_and_replaced).toEqual([]);
    expect(selectedIds(plan)).toEqual(['HERO-SHORT', 'SAFE', 'Q4']);
    expect(plan.unfilled_slots).toBe(1);
    expect(plan.risk_lights).toMatchObject({ q4_overflow: true, size_shortage_detected: true });
  });

  it('显式入选按入选顺序踢出，两者皆是记 Q4；门店逐坑位按价格带与角色补位', () => {
    const candidates = [
      candidate('KEEP', 'Q2', { tagPrice: 300 }),
      candidate('R-Q3-SAME', 'Q3', { tagPrice: 550, mScore: 59, aScore: 100 }),
      candidate('BAD-Q4', 'Q4', { tagPrice: 500, mScore: 59, aScore: 59 }),
      candidate('R-Q1-OTHER', 'Q1', { tagPrice: 900, mScore: 100, aScore: 100 }),
      candidate('DUAL', 'Q4', { tagPrice: 500, isHero: true, size: 0.4 }),
      candidate('R-Q1-SAME', 'Q1', { tagPrice: 599, mScore: 70, aScore: 70 }),
      candidate('HERO-SHORT', 'Q1', { tagPrice: 900, isHero: true, size: 0.5 }),
      candidate('BAD-SHORT', 'Q1', { tagPrice: 510, size: 0.1 }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 3,
          candidates,
          selected_product_ids: ['DUAL', 'KEEP', 'HERO-SHORT'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.auto_replace_applied).toBe(true);
    expect(plan.kicked_and_replaced).toEqual([
      {
        kicked_product_id: 'DUAL',
        kick_reason: 'Q4',
        replacement_product_id: 'R-Q1-SAME',
      },
      {
        kicked_product_id: 'HERO-SHORT',
        kick_reason: 'HERO_SIZE_SHORTAGE',
        replacement_product_id: 'R-Q1-OTHER',
      },
    ]);
    expect(plan.selected_count).toBe(3);
    expect(plan.unfilled_slots).toBe(0);
    expect(selectedIds(plan)).not.toContain('BAD-Q4');
    expect(selectedIds(plan)).not.toContain('BAD-SHORT');
  });

  it('门店同价格带内 Q1/Q2 优先于 Q3，再按 M+A 降序与 product_id 码点升序', () => {
    const candidates = [
      candidate('KICK', 'Q4', { tagPrice: 500 }),
      candidate('Q3-HIGH', 'Q3', { tagPrice: 500, mScore: 59, aScore: 100 }),
      candidate('Q2-HIGH', 'Q2', { tagPrice: 500, mScore: 60, aScore: 40 }),
      candidate('Q1-TIE-B', 'Q1', { tagPrice: 500, mScore: 60, aScore: 60 }),
      candidate('Q1-TIE-A', 'Q1', { tagPrice: 500, mScore: 60, aScore: 60 }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates,
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced[0]?.replacement_product_id).toBe('Q1-TIE-A');
  });

  it('门店原有缺口没有价格带偏好，按角色、M+A 与 ID 补位', () => {
    const candidates = [
      candidate('KEEP', 'Q1', { tagPrice: 500 }),
      candidate('Q3-SAME-BAND', 'Q3', { tagPrice: 500, mScore: 59, aScore: 100 }),
      candidate('Q1-OTHER-BAND', 'Q1', { tagPrice: 900, mScore: 70, aScore: 70 }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 2,
          candidates,
          selected_product_ids: ['KEEP'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced).toEqual([]);
    expect(selectedIds(plan)).toContain('Q1-OTHER-BAND');
    expect(selectedIds(plan)).not.toContain('Q3-SAME-BAND');
  });

  it('直播补位证据就绪优先，其后按 M+A 与 ID，不看价格带或象限优先级', () => {
    const candidates = [
      candidate('KICK', 'Q4', { tagPrice: 999 }),
      candidate('NO-EVIDENCE-HIGH', 'Q1', {
        tagPrice: 999,
        reviewCount: 0,
        e0Approved: false,
        mScore: 100,
        aScore: 100,
      }),
      candidate('E0-READY', 'Q3', {
        tagPrice: 100,
        reviewCount: 0,
        e0Approved: true,
        mScore: 59,
        aScore: 60,
      }),
      candidate('E1-READY', 'Q2', {
        tagPrice: 100,
        reviewCount: 30,
        e0Approved: false,
        mScore: 70,
        aScore: 70,
      }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          scene: 'live_normal',
          target_slots_k: 1,
          candidates,
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced[0]?.replacement_product_id).toBe('E1-READY');
  });

  it('门店同价格带且同象限时按 M+A 降序补位，而不是按 product_id 抢先', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [
            candidate('KICK', 'Q4', { tagPrice: 500 }),
            candidate('A-LOW', 'Q1', { tagPrice: 500, mScore: 60, aScore: 60 }),
            candidate('Z-HIGH', 'Q1', { tagPrice: 500, mScore: 90, aScore: 90 }),
          ],
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced[0]?.replacement_product_id).toBe('Z-HIGH');
  });

  it('直播 valid_review_count<30 但 e0_approved=true 仍证据就绪，排在两者均不满足的高分款之前', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          scene: 'live_normal',
          target_slots_k: 1,
          candidates: [
            candidate('KICK', 'Q4'),
            candidate('A-NEITHER-HIGH', 'Q1', {
              reviewCount: 0,
              e0Approved: false,
              mScore: 100,
              aScore: 100,
            }),
            candidate('Z-E0-READY', 'Q1', {
              reviewCount: 0,
              e0Approved: true,
              mScore: 60,
              aScore: 60,
            }),
          ],
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced[0]?.replacement_product_id).toBe('Z-E0-READY');
  });

  it('live_promo 使用直播比较器：证据就绪优先于被踢坑位的同价格带', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          scene: 'live_promo',
          target_slots_k: 1,
          candidates: [
            candidate('KICK', 'Q4', { tagPrice: 500 }),
            candidate('A-SAME-BAND-NO-EVIDENCE', 'Q1', {
              tagPrice: 500,
              reviewCount: 0,
              e0Approved: false,
              mScore: 100,
              aScore: 100,
            }),
            candidate('Z-OTHER-BAND-E0', 'Q1', {
              tagPrice: 900,
              reviewCount: 0,
              e0Approved: true,
              mScore: 60,
              aScore: 60,
            }),
          ],
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced[0]?.replacement_product_id).toBe('Z-OTHER-BAND-E0');
  });

  it('初始入选 K-1 且一款被踢时先补被踢坑位再补原缺口，并记录踢补前入选顺序', () => {
    const plan = dataOf(
      evaluate(
        persistentInput({
          target_slots_k: 3,
          candidates: [
            candidate('KICK', 'Q4', { tagPrice: 500 }),
            candidate('KEEP', 'Q1', { tagPrice: 900 }),
            candidate('SAME-BAND-LOW', 'Q1', {
              tagPrice: 500,
              mScore: 60,
              aScore: 60,
            }),
            candidate('OTHER-BAND-HIGH', 'Q1', {
              tagPrice: 900,
              mScore: 90,
              aScore: 90,
            }),
          ],
          selected_product_ids: ['KICK', 'KEEP'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced).toEqual([
      {
        kicked_product_id: 'KICK',
        kick_reason: 'Q4',
        replacement_product_id: 'SAME-BAND-LOW',
      },
    ]);
    expect(selectedIds(plan)).toEqual(['OTHER-BAND-HIGH', 'KEEP', 'SAME-BAND-LOW']);
    expect(plan.selected_count).toBe(3);
    expect(plan.unfilled_slots).toBe(0);
    const record = store.get<M4AssortmentPlanData>('ao_assortment_plan', plan.plan_id);
    expect(record?.data.initial_selected_product_ids).toEqual(['KICK', 'KEEP']);
  });

  it('补位池排除 Q4 与所有非未上市断码款，未上市款可补；池空则留空', () => {
    const candidates = [
      candidate('KICK', 'Q4'),
      candidate('BAD-Q4', 'Q4'),
      candidate('BAD-NON-HERO-SHORT', 'Q1', { size: 0.2 }),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates,
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced).toEqual([
      { kicked_product_id: 'KICK', kick_reason: 'Q4', replacement_product_id: null },
    ]);
    expect(plan.selected_count).toBe(0);
    expect(plan.unfilled_slots).toBe(1);

    const preLaunchPlan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [
            candidate('KICK', 'Q4'),
            candidate('PRE-LAUNCH', 'Q3', {
              lifecycleStage: 'pre_launch',
              size: null,
              reviewCount: 0,
            }),
          ],
          selected_product_ids: ['KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(preLaunchPlan.kicked_and_replaced[0]?.replacement_product_id).toBe('PRE-LAUNCH');
  });

  it('非主推断码入选款不踢，但也不能作为新补位款', () => {
    const candidates = [
      candidate('NON-HERO-SHORT', 'Q1', { size: 0.2 }),
      candidate('KICK', 'Q4'),
      candidate('SAFE', 'Q2'),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 3,
          candidates,
          selected_product_ids: ['NON-HERO-SHORT', 'KICK'],
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced).toEqual([
      { kicked_product_id: 'KICK', kick_reason: 'Q4', replacement_product_id: 'SAFE' },
    ]);
    expect(selectedIds(plan)).toEqual(['NON-HERO-SHORT', 'SAFE']);
    expect(plan.unfilled_slots).toBe(1);
    expect(plan.risk_lights.size_shortage_detected).toBe(false);
  });

  it('自动入选按 Q1>Q2>Q3>Q4、M+A 降序、ID 升序取前 K', () => {
    const candidates = [
      candidate('Q4', 'Q4', { mScore: 59, aScore: 59 }),
      candidate('Q2-B', 'Q2', { mScore: 60, aScore: 40 }),
      candidate('Q1-Z', 'Q1', { mScore: 60, aScore: 60 }),
      candidate('Q3', 'Q3', { mScore: 59, aScore: 100 }),
      candidate('Q1-A', 'Q1', { mScore: 60, aScore: 60 }),
      candidate('Q2-A', 'Q2', { mScore: 100, aScore: 40 }),
    ];
    const input = persistentInput({ target_slots_k: 5, candidates });
    const plan = dataOf(evaluate(input));
    const record = store.get<M4AssortmentPlanData>('ao_assortment_plan', plan.plan_id);
    expect(record?.data.initial_selected_product_ids).toEqual([
      'Q1-A',
      'Q1-Z',
      'Q2-A',
      'Q2-B',
      'Q3',
    ]);
    expect(selectedIds(plan)).toEqual(['Q1-A', 'Q1-Z', 'Q2-A', 'Q2-B', 'Q3']);
  });

  it('显式空 selected_product_ids 抛 M4_INPUT_INVALID；省略入参才自动选款', () => {
    const candidates = [candidate('Q4', 'Q4'), candidate('Q1', 'Q1')];
    expectKernelError(
      () =>
        evaluate(
          persistentInput({ target_slots_k: 1, candidates, selected_product_ids: [] }),
        ),
      'M4_INPUT_INVALID',
      '省略该入参',
    );
    expectNoSideEffects();

    const automatic = dataOf(evaluate(makeInput({ target_slots_k: 1, candidates })));
    expect(selectedIds(automatic)).toEqual(['Q1']);
  });

  it('自动入选入口同样执行踢出补位并重算最终清单', () => {
    const candidates = [
      candidate('HERO-SHORT', 'Q1', { isHero: true, size: 0.4, mScore: 90, aScore: 90 }),
      candidate('Q1-SAFE', 'Q1', { mScore: 80, aScore: 80 }),
      candidate('Q2-FILL', 'Q2'),
    ];
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 2,
          candidates,
          auto_replace_risks: true,
        }),
      ),
    );
    expect(plan.kicked_and_replaced).toEqual([
      {
        kicked_product_id: 'HERO-SHORT',
        kick_reason: 'HERO_SIZE_SHORTAGE',
        replacement_product_id: 'Q2-FILL',
      },
    ]);
    expect(plan.selected_count).toBe(2);
    expect(plan.unfilled_slots).toBe(0);
    expect(selectedIds(plan)).toEqual(['Q1-SAFE', 'Q2-FILL']);
    expect(plan.risk_lights.size_shortage_detected).toBe(false);
  });
});

describe('M4 输出排序与直播 4 段序位（AO-M4-04 / R20）', () => {
  const orderingCandidates = () => [
    candidate('Q4', 'Q4'),
    candidate('Q3', 'Q3'),
    candidate('Q2-ICE', 'Q2', { reviewCount: 0, mScore: 80, aScore: 40 }),
    candidate('Q2-SCALE', 'Q2', { reviewCount: 30, mScore: 90, aScore: 40 }),
    candidate('Q1-B', 'Q1', { mScore: 60, aScore: 60 }),
    candidate('Q1-A', 'Q1', { mScore: 60, aScore: 60 }),
  ];

  it('门店按 Q1→Q2→Q3→Q4 分组，Q2 不拆组，组内按分数与 ID', () => {
    const candidates = orderingCandidates();
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 6,
          candidates,
          selected_product_ids: candidates.map((item) => item.product_id),
        }),
      ),
    );
    expect(selectedIds(plan)).toEqual(['Q1-A', 'Q1-B', 'Q2-SCALE', 'Q2-ICE', 'Q3', 'Q4']);
    expect(plan.live_sequence_4stage).toBeNull();
  });

  it.each(['live_normal', 'live_promo'] as const)('%s 输出固定四段，Q4 置后但不进序位', (scene) => {
    const candidates = orderingCandidates();
    const plan = dataOf(
      evaluate(
        makeInput({
          scene,
          target_slots_k: 6,
          candidates,
          selected_product_ids: candidates.map((item) => item.product_id),
        }),
      ),
    );
    expect(selectedIds(plan)).toEqual(['Q2-ICE', 'Q1-A', 'Q1-B', 'Q3', 'Q2-SCALE', 'Q4']);
    expect(plan.live_sequence_4stage).toEqual([
      { stage: 1, name: '福利引流', role: 'Q2_icebreak', product_ids: ['Q2-ICE'] },
      { stage: 2, name: '利润主推', role: 'Q1', product_ids: ['Q1-A', 'Q1-B'] },
      { stage: 3, name: '形象新品', role: 'Q3', product_ids: ['Q3'] },
      { stage: 4, name: '返场券收割', role: 'Q2_scale', product_ids: ['Q2-SCALE'] },
    ]);
    const sequence = plan.live_sequence_4stage;
    if (sequence === null) throw new Error('直播场景必须输出四段序位');
    expect(sequence.flatMap((stage) => stage.product_ids)).not.toContain('Q4');
  });

  it.each(['store_normal', 'store_promo'] as const)('%s 的 live_sequence_4stage 为 null', (scene) => {
    expect(dataOf(evaluate(makeInput({ scene }))).live_sequence_4stage).toBeNull();
  });

  it('直播缺角色时仍输出四段，空段 product_ids 为 []', () => {
    const plan = dataOf(
        evaluate(
          makeInput({
            scene: 'live_normal',
            target_slots_k: 1,
            candidates: [candidate('ONLY-Q1')],
          }),
        ),
      );
    expect(plan.live_sequence_4stage).toEqual([
      { stage: 1, name: '福利引流', role: 'Q2_icebreak', product_ids: [] },
      { stage: 2, name: '利润主推', role: 'Q1', product_ids: ['ONLY-Q1'] },
      { stage: 3, name: '形象新品', role: 'Q3', product_ids: [] },
      { stage: 4, name: '返场券收割', role: 'Q2_scale', product_ids: [] },
    ]);
  });
});

describe('M4 MOCK-04 黄金样例（AO-M4-05）', () => {
  const fixtureScores: Readonly<Record<Mock04Quadrant, { readonly m: number; readonly a: number }>> = {
    Q1: { m: 80, a: 80 },
    Q2: { m: 80, a: 40 },
    Q3: { m: 40, a: 80 },
    Q4: { m: 40, a: 40 },
  };

  function mapFixtureCandidate(fixtureCandidate: Mock04Candidate): M4Candidate {
    const scores = fixtureScores[fixtureCandidate.quadrant];
    return {
      product_id: fixtureCandidate.product_id,
      product_name: fixtureCandidate.product_name,
      tag_price: fixtureCandidate.tag_price,
      lifecycle_stage: fixtureCandidate.is_pre_launch ? 'pre_launch' : 'icebreak',
      is_hero: fixtureCandidate.is_hero,
      size_completeness_rate: fixtureCandidate.size_completeness_rate,
      valid_review_count: fixtureCandidate.valid_review_count,
      e0_approved: !fixtureCandidate.is_pre_launch && fixtureCandidate.valid_review_count > 0,
      map_scores: { m_score: scores.m, a_score: scores.a },
    };
  }

  function goldenInput(autoReplace: boolean): M4Input {
    return makeInput({
      entity_type: MOCK_04.data.entity_type,
      entity_id: MOCK_04.data.entity_id,
      scene: MOCK_04.data.scene,
      season_batch_filter: MOCK_04.data.season_batch_filter,
      target_slots_k: MOCK_04.data.target_slots_k,
      candidates: MOCK_04.data.candidates.map(mapFixtureCandidate),
      selected_product_ids: MOCK_04.data.initial_selected_product_ids,
      auto_replace_risks: autoReplace,
    });
  }

  it('体检前三盏灯与 expected.initial_risk_lights 逐项相等', () => {
    const plan = dataOf(evaluate(goldenInput(false)));
    expect(plan.risk_lights).toEqual(MOCK_04.expected.initial_risk_lights);
    expect(plan.kicked_and_replaced).toEqual([]);
    expect(plan.selected_count).toBe(16);
  });

  it('踢出清单、补位顺序、最终 16 款与三灯终态复现黄金样例', () => {
    const plan = dataOf(evaluate(goldenInput(true)));
    expect(plan.kicked_and_replaced).toEqual([
      {
        kicked_product_id: 'PROD-SYN-26Q4-101',
        kick_reason: 'HERO_SIZE_SHORTAGE',
        replacement_product_id: 'PROD-SYN-26Q4-108',
      },
      {
        kicked_product_id: 'PROD-SYN-26Q4-102',
        kick_reason: 'HERO_SIZE_SHORTAGE',
        replacement_product_id: 'PROD-SYN-26Q4-109',
      },
      {
        kicked_product_id: 'PROD-SYN-26Q4-123',
        kick_reason: 'Q4',
        replacement_product_id: 'PROD-SYN-26Q4-122',
      },
      {
        kicked_product_id: 'PROD-SYN-26Q4-124',
        kick_reason: 'Q4',
        replacement_product_id: 'PROD-SYN-26Q4-120',
      },
    ]);
    expect(plan.kicked_and_replaced.map((item) => item.kicked_product_id)).toEqual(
      MOCK_04.expected.kicked_product_ids,
    );
    expect(plan.selected_count).toBe(MOCK_04.expected.final_selected_count);
    expect(plan.selected_count).toBe(16);
    expect(plan.unfilled_slots).toBe(0);
    expect(plan.risk_lights).toEqual(MOCK_04.expected.final_risk_lights);
    expect(plan.quadrant_mix).toEqual({
      Q1: 0.375,
      Q2_icebreak: 0.3125,
      Q2_scale: 0,
      Q3: 0.3125,
      Q4: 0,
    });
  });

  it('24 款候选经 M4 输出的象限均与夹具标注一致', () => {
    for (const fixtureCandidate of MOCK_04.data.candidates) {
      const mapped = mapFixtureCandidate(fixtureCandidate);
      const plan = dataOf(
        evaluate(
          makeInput({
            target_slots_k: 1,
            candidates: [mapped],
            selected_product_ids: [mapped.product_id],
          }),
        ),
      );
      expect(plan.selected_items[0]?.quadrant, fixtureCandidate.product_id).toBe(
        fixtureCandidate.quadrant,
      );
    }
  });
});

describe('M4 落盘、关闭重开与重放（AO-M4-06）', () => {
  it.each(['omitted', 'explicit'] as const)('persist_plan=%s 时写 16 键记录并恰好广播一次', (mode) => {
    const input = mode === 'omitted' ? inputWithoutPersistFlag() : persistentInput();
    const envelope = evaluate(input);
    const plan = dataOf(envelope);
    expect(plan.plan_id).toBe('PLAN-SYN-M4-001');
    const record = store.get<M4AssortmentPlanData>('ao_assortment_plan', 'PLAN-SYN-M4-001');
    expect(record).not.toBeNull();
    if (record === null) throw new Error('M4 方案必须落盘');
    expect(record.id).toBe(plan.plan_id);
    expect(Object.keys(record.data)).toEqual(PLAN_RECORD_KEYS);
    expect(record.data).toEqual({
      plan_id: 'PLAN-SYN-M4-001',
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-M4-001',
      scene: 'store_normal',
      season_batch_filter: '26Q4',
      target_slots_k: 4,
      candidate_product_ids: ['P001', 'P002', 'P003', 'P004'],
      initial_selected_product_ids: ['P001', 'P002', 'P003', 'P004'],
      auto_replace_risks: false,
      selected_items_json: plan.selected_items,
      kicked_replaced_json: [],
      quadrant_mix: plan.quadrant_mix,
      health_lights_json: plan.risk_lights,
      live_sequence_json: null,
      created_by: 'OP-SYN-M4',
      exported_at: null,
    });
    expect(record.traceability).toEqual(envelope.traceability);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'runtime.mutated',
      table: 'ao_assortment_plan',
      recordId: plan.plan_id,
      action: 'insert',
    });
  });

  it('persist_plan=false 不要求 store，且零写入零广播', () => {
    const plan = dataOf(evaluate(makeInput({ persist_plan: false }), makeDeps(null)));
    expect(plan.plan_id).toBe('PLAN-SYN-M4-001');
    expectNoSideEffects();
  });

  it('省略 auto_replace_risks / season_batch_filter / created_by 时输出与落盘使用规定默认值', () => {
    const input = asInput(
      withoutKey(
        withoutKey(
          withoutKey(persistentInput(), 'auto_replace_risks'),
          'season_batch_filter',
        ),
        'created_by',
      ),
    );
    const plan = dataOf(evaluate(input));
    expect(plan.auto_replace_applied).toBe(false);
    const record = store.get<M4AssortmentPlanData>('ao_assortment_plan', plan.plan_id);
    expect(record?.data).toMatchObject({
      auto_replace_risks: false,
      season_batch_filter: null,
      created_by: null,
    });
  });

  it('关闭重开后按 plan_id 读取的数据逐字段一致', () => {
    const plan = dataOf(evaluate(persistentInput()));
    const before = store.get<M4AssortmentPlanData>('ao_assortment_plan', plan.plan_id);
    expect(before).not.toBeNull();
    store.close();
    store = openStore();
    const reopened = store.get<M4AssortmentPlanData>('ao_assortment_plan', plan.plan_id);
    expect(reopened).toEqual(before);
  });

  it('同输入、同时钟与同 plan_id 在两个空 Store 中逐字节重放，各写一条并各广播一次', () => {
    const secondStore = openStore(join(root, 'runtime-replay', 'runtime.db'));
    const secondEvents: RuntimeMutatedEvent[] = [];
    secondStore.events.subscribe((event) => secondEvents.push(event));
    try {
      const input = persistentInput({ scene: 'live_promo', auto_replace_risks: true });
      const first = evaluate(input, makeDeps(store, 'PLAN-SYN-REPLAY'));
      const second = evaluate(input, makeDeps(secondStore, 'PLAN-SYN-REPLAY'));
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(store.list('ao_assortment_plan')).toHaveLength(1);
      expect(secondStore.list('ao_assortment_plan')).toHaveLength(1);
      expect(events).toHaveLength(1);
      expect(secondEvents).toHaveLength(1);
    } finally {
      secondStore.close();
    }
  });

  it('未注入标识生成器时使用 PLAN- 前缀', () => {
    const deps: M4Deps = {
      traceability: TRACEABILITY_INPUT,
      now: () => new Date(NOW),
    };
    const plan = dataOf(evaluate(makeInput(), deps));
    expect(plan.plan_id).toMatch(/^PLAN-[0-9a-f-]{36}$/);
    expectNoSideEffects();
  });

  it('nextPlanId 返回空白时抛 M4_INPUT_INVALID，零写入零广播', () => {
    expectKernelError(
      () => evaluate(persistentInput(), makeDeps(store, '  ')),
      'M4_INPUT_INVALID',
      'nextPlanId',
    );
    expectNoSideEffects();
  });

  it('缺 store 且需要落盘时抛 M4_STORE_REQUIRED，零副作用', () => {
    for (const input of [persistentInput(), inputWithoutPersistFlag()]) {
      expectKernelError(() => evaluate(input, makeDeps(null)), 'M4_STORE_REQUIRED', 'deps.store');
      expectNoSideEffects();
    }
  });

  it('plan_id 撞号时原样抛存储错误，不写第二条也不广播第二次', () => {
    const input = persistentInput();
    expect(evaluate(input).ok).toBe(true);
    expect(() => evaluate(input)).toThrow();
    expect(store.list('ao_assortment_plan')).toHaveLength(1);
    expect(events).toHaveLength(1);
  });
});

describe('M4 固定输入键集与非法输入零副作用（AO-M4-07）', () => {
  const invalidCases: readonly { readonly name: string; readonly input: unknown }[] = [
    { name: 'input=null', input: null },
    { name: 'input=array', input: [] },
    { name: 'input 含未知键', input: { ...persistentInput(), unexpected: true } },
    { name: 'entity_type 非法', input: persistentInput({ entity_type: 'warehouse' as never }) },
    { name: 'entity_id 空白', input: persistentInput({ entity_id: '  ' }) },
    { name: 'scene 非法', input: persistentInput({ scene: 'live_replay' as never }) },
    { name: 'K=0', input: persistentInput({ target_slots_k: 0 }) },
    { name: 'K=201', input: persistentInput({ target_slots_k: 201 }) },
    { name: 'K 非整数', input: persistentInput({ target_slots_k: 1.5 }) },
    { name: 'K=NaN', input: persistentInput({ target_slots_k: Number.NaN }) },
    { name: 'candidates=[]', input: persistentInput({ candidates: [] }) },
    { name: 'candidates 非数组', input: { ...persistentInput(), candidates: null } },
    {
      name: '候选 product_id 重复',
      input: persistentInput({ candidates: [candidate('DUP'), candidate('DUP')] }),
    },
    {
      name: '候选含未知键',
      input: persistentInput({ candidates: [{ ...candidate('P'), unexpected: true } as M4Candidate] }),
    },
    {
      name: '候选缺 product_name',
      input: persistentInput({ candidates: [withoutKey(candidate('P'), 'product_name')] as unknown as M4Candidate[] }),
    },
    {
      name: '候选 product_id 空白',
      input: persistentInput({ candidates: [candidate('  ')] }),
    },
    {
      name: '候选 product_name 非字符串/null',
      input: persistentInput({ candidates: [{ ...candidate('P'), product_name: 1 } as unknown as M4Candidate] }),
    },
    {
      name: 'tag_price=0',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { tagPrice: 0 })] }),
    },
    {
      name: 'tag_price=Infinity',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { tagPrice: Infinity })] }),
    },
    {
      name: 'lifecycle_stage 非法',
      input: persistentInput({ candidates: [{ ...candidate('P'), lifecycle_stage: 'unknown' } as unknown as M4Candidate] }),
    },
    {
      name: 'is_hero 非布尔',
      input: persistentInput({ candidates: [{ ...candidate('P'), is_hero: 1 } as unknown as M4Candidate] }),
    },
    {
      name: '非未上市 size=null',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { size: null })] }),
    },
    {
      name: '非未上市缺 size',
      input: persistentInput({ candidates: [withoutKey(candidate('P'), 'size_completeness_rate')] as unknown as M4Candidate[] }),
    },
    {
      name: '非未上市 size<0',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { size: -0.01 })] }),
    },
    {
      name: '非未上市 size>1',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { size: 1.01 })] }),
    },
    {
      name: 'valid_review_count=-1',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { reviewCount: -1 })] }),
    },
    {
      name: 'valid_review_count 非整数',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { reviewCount: 1.5 })] }),
    },
    {
      name: 'e0_approved 非布尔',
      input: persistentInput({ candidates: [{ ...candidate('P'), e0_approved: 'yes' } as unknown as M4Candidate] }),
    },
    {
      name: 'map_scores=null',
      input: persistentInput({ candidates: [{ ...candidate('P'), map_scores: null } as unknown as M4Candidate] }),
    },
    {
      name: 'map_scores 缺 a_score',
      input: persistentInput({ candidates: [{ ...candidate('P'), map_scores: { m_score: 80 } } as M4Candidate] }),
    },
    {
      name: 'map_scores 含未知键',
      input: persistentInput({ candidates: [{ ...candidate('P'), map_scores: { m_score: 80, a_score: 80, extra: 0 } } as M4Candidate] }),
    },
    {
      name: 'm_score<0',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { mScore: -1 })] }),
    },
    {
      name: 'a_score>100',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { aScore: 101 })] }),
    },
    {
      name: 'm_score 非整数',
      input: persistentInput({ candidates: [candidate('P', 'Q1', { mScore: 80.5 })] }),
    },
    {
      name: 'selected_product_ids 非数组',
      input: { ...persistentInput(), selected_product_ids: null },
    },
    {
      name: '显式入选含空白 ID',
      input: persistentInput({ selected_product_ids: ['  '] }),
    },
    {
      name: '显式入选重复',
      input: persistentInput({ selected_product_ids: ['P001', 'P001'] }),
    },
    {
      name: '显式入选不在候选池',
      input: persistentInput({ selected_product_ids: ['NOT-IN-POOL'] }),
    },
    {
      name: '显式入选数超过 K',
      input: persistentInput({ target_slots_k: 1, selected_product_ids: ['P001', 'P002'] }),
    },
    {
      name: 'season_batch_filter 非字符串/null',
      input: persistentInput({ season_batch_filter: 1 as never }),
    },
    {
      name: 'auto_replace_risks 非布尔',
      input: persistentInput({ auto_replace_risks: 1 as never }),
    },
    {
      name: 'persist_plan 非布尔',
      input: { ...makeInput(), persist_plan: 1 },
    },
    {
      name: 'created_by 非字符串/null',
      input: persistentInput({ created_by: 1 as never }),
    },
  ];

  it.each(invalidCases)('$name 抛 M4_INPUT_INVALID，零写入零广播', ({ input }) => {
    expectKernelError(() => evaluate(asInput(input)), 'M4_INPUT_INVALID');
    expectNoSideEffects();
  });

  it.each([
    ['deps=null', null],
    ['deps=array', []],
    ['deps.now 非函数', { ...makeDeps(), now: NOW }],
    ['deps.nextPlanId 非函数', { ...makeDeps(), nextPlanId: 'PLAN' }],
    ['deps.store=null', { ...makeDeps(), store: null }],
  ] as const)('%s 抛 M4_INPUT_INVALID，零副作用', (_name, deps) => {
    expectKernelError(
      () => evaluate(persistentInput(), deps as unknown as M4Deps),
      'M4_INPUT_INVALID',
    );
    expectNoSideEffects();
  });

  it('非法 traceability 包装为 M4_INPUT_INVALID，零副作用', () => {
    const deps = { ...makeDeps(), traceability: { dda_contract_version: '1.0.0' } };
    expectKernelError(
      () => evaluate(persistentInput(), deps as M4Deps),
      'M4_INPUT_INVALID',
      'traceability',
    );
    expectNoSideEffects();
  });

  it('K=1 与 K=200 均合法；未上市 size 可为 null、0 或 1', () => {
    for (const targetSlots of [1, 200]) {
      const plan = dataOf(
        evaluate(
          makeInput({
            target_slots_k: targetSlots,
            candidates: [
              candidate('PRE-NULL', 'Q1', {
                lifecycleStage: 'pre_launch',
                size: null,
                reviewCount: 0,
              }),
              candidate('PRE-ZERO', 'Q2', {
                lifecycleStage: 'pre_launch',
                size: 0,
                reviewCount: 0,
              }),
              candidate('PRE-ONE', 'Q3', {
                lifecycleStage: 'pre_launch',
                size: 1,
                reviewCount: 0,
              }),
            ],
          }),
        ),
      );
      expect(plan.selected_count).toBe(targetSlots === 1 ? 1 : 3);
      expect(plan.unfilled_slots).toBe(targetSlots === 1 ? 0 : 197);
    }
  });

  it.each([-3, 2, Number.NaN, Number.POSITIVE_INFINITY])(
    '未上市 size=%s 越界或非有限时抛 M4_INPUT_INVALID，零写入零广播',
    (size) => {
      expectKernelError(
        () =>
          evaluate(
            persistentInput({
              target_slots_k: 1,
              candidates: [
                candidate('PRE-INVALID', 'Q1', {
                  lifecycleStage: 'pre_launch',
                  size,
                  reviewCount: 0,
                }),
              ],
            }),
          ),
        'M4_INPUT_INVALID',
      );
      expectNoSideEffects();
    },
  );

  it('map_scores 的 0/100 边界、product_name=null 与可空可选字段均合法', () => {
    const plan = dataOf(
      evaluate(
        makeInput({
          target_slots_k: 1,
          candidates: [
            {
              ...candidate('BOUNDARY', 'Q4', { mScore: 0, aScore: 0 }),
              product_name: null,
            },
          ],
          season_batch_filter: null,
          created_by: null,
        }),
      ),
    );
    expect(plan.selected_items[0]).toMatchObject({
      product_name: null,
      m_score: 0,
      a_score: 0,
      quadrant: 'Q4',
    });
  });
});
