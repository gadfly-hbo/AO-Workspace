import { describe, expect, it } from 'vitest';
import { MOCK_04 } from './mock-04.js';

type RiskLights = {
  readonly q4_overflow: boolean;
  readonly zero_review_overflow: boolean;
  readonly size_shortage_detected: boolean;
};

/** PRD 第 4 章 m4.assortment.* 默认值：Q4 ≤5%、0 评价 ≤25%、主推款齐码率 ≥0.60。 */
const Q4_RATIO_MAX = 0.05;
const ZERO_REVIEW_RATIO_MAX = 0.25;
const SIZE_COMPLETENESS_MIN = 0.6;

const candidatesOf = () => MOCK_04.data.candidates;
const candidateOf = (productId: string) => {
  const found = candidatesOf().find((candidate) => candidate.product_id === productId);
  if (!found) throw new Error(`候选池缺少 ${productId}`);
  return found;
};

function computeRiskLights(selectedIds: readonly string[]): RiskLights {
  const selected = selectedIds.map(candidateOf);
  const total = selected.length;
  const q4Count = selected.filter((candidate) => candidate.quadrant === 'Q4').length;
  const zeroReviewCount = selected.filter(
    (candidate) => candidate.valid_review_count === 0,
  ).length;
  const sizeShortage = selected.some(
    (candidate) => candidate.is_hero && candidate.size_completeness_rate < SIZE_COMPLETENESS_MIN,
  );
  return {
    q4_overflow: q4Count / total > Q4_RATIO_MAX,
    zero_review_overflow: zeroReviewCount / total > ZERO_REVIEW_RATIO_MAX,
    size_shortage_detected: sizeShortage,
  };
}

describe('MOCK-04 · M4 货盘体检与排品（PRD §5.7）', () => {
  it('24 款候选、K=16、门店平销场景；恰 2 款 Q4、恰 2 款主推断码、0 评价款 ≤4', () => {
    const candidates = candidatesOf();
    expect(candidates).toHaveLength(24);
    expect(MOCK_04.data.target_slots_k).toBe(16);
    expect(MOCK_04.data.scene).toBe('store_normal');
    expect(candidates.filter((candidate) => candidate.quadrant === 'Q4')).toHaveLength(2);
    expect(
      candidates.filter(
        (candidate) => candidate.is_hero && candidate.size_completeness_rate < SIZE_COMPLETENESS_MIN,
      ),
    ).toHaveLength(2);
    expect(MOCK_04.data.initial_selected_product_ids).toHaveLength(16);
    expect(new Set(MOCK_04.data.initial_selected_product_ids).size).toBe(16);
    const selectedZeroReview = MOCK_04.data.initial_selected_product_ids
      .map(candidateOf)
      .filter((candidate) => candidate.valid_review_count === 0);
    expect(selectedZeroReview.length).toBeLessThanOrEqual(4);
  });

  it('按规定阈值复算体检前三盏灯与 expected.initial_risk_lights 一致', () => {
    const lights = computeRiskLights(MOCK_04.data.initial_selected_product_ids);
    expect(lights).toEqual(MOCK_04.expected.initial_risk_lights);
    expect(lights).toEqual({
      q4_overflow: true,
      zero_review_overflow: false,
      size_shortage_detected: true,
    });
  });

  it('被踢出清单恰为 2 款 Q4 + 2 款断码主推，且都来自初始入选池', () => {
    const kicked = MOCK_04.expected.kicked_product_ids;
    expect(kicked).toHaveLength(4);
    for (const productId of kicked) {
      expect(MOCK_04.data.initial_selected_product_ids).toContain(productId);
      const candidate = candidateOf(productId);
      const isQ4 = candidate.quadrant === 'Q4';
      const isSizeShortHero =
        candidate.is_hero && candidate.size_completeness_rate < SIZE_COMPLETENESS_MIN;
      expect(isQ4 || isSizeShortHero, `${productId} 应为 Q4 或断码主推`).toBe(true);
    }
    expect(new Set(kicked.map((productId) => candidateOf(productId).quadrant))).toEqual(
      new Set(['Q1', 'Q4']),
    );
  });

  it('expected 不钉补位选中清单（R13：补位算法未实现，留待 #7 定公式）', () => {
    expect(Object.keys(MOCK_04.expected)).toEqual([
      'initial_risk_lights',
      'kicked_product_ids',
      'final_selected_count',
      'final_risk_lights',
    ]);
    expect('replacement_product_ids' in MOCK_04.expected).toBe(false);
    expect(JSON.stringify(MOCK_04.expected)).not.toContain('replacement_product_ids');
  });

  it('踢出 4 款后剩 20 款候选 ≥ K，且存在 4 款补位使三盏灯全灭', () => {
    const kicked = new Set(MOCK_04.expected.kicked_product_ids);
    const remaining = candidatesOf().filter((candidate) => !kicked.has(candidate.product_id));
    expect(remaining).toHaveLength(20);
    expect(remaining.length).toBeGreaterThanOrEqual(MOCK_04.data.target_slots_k);
    expect(remaining.filter((candidate) => candidate.quadrant === 'Q4')).toHaveLength(0);
    for (const hero of remaining.filter((candidate) => candidate.is_hero)) {
      expect(hero.size_completeness_rate).toBeGreaterThanOrEqual(SIZE_COMPLETENESS_MIN);
    }

    const kept = MOCK_04.data.initial_selected_product_ids
      .filter((productId) => !kicked.has(productId));
    expect(kept).toHaveLength(MOCK_04.data.target_slots_k - kicked.size);
    const pool = remaining.filter((candidate) => !kept.includes(candidate.product_id));
    expect(pool.length).toBeGreaterThanOrEqual(kicked.size);

    // 穷举 4 款补位组合，证明「补位后三盏灯全灭」可由候选池数据推出（不钉具体选中哪 4 款）。
    const combos: string[][] = [];
    for (let a = 0; a < pool.length; a += 1) {
      for (let b = a + 1; b < pool.length; b += 1) {
        for (let c = b + 1; c < pool.length; c += 1) {
          for (let d = c + 1; d < pool.length; d += 1) {
            combos.push([
              pool[a]!.product_id,
              pool[b]!.product_id,
              pool[c]!.product_id,
              pool[d]!.product_id,
            ]);
          }
        }
      }
    }
    expect(combos.length).toBeGreaterThan(0);
    const feasible = combos.some((combo) => {
      const finalSelection = [...kept, ...combo];
      if (finalSelection.length !== MOCK_04.data.target_slots_k) return false;
      const lights = computeRiskLights(finalSelection);
      return (
        lights.q4_overflow === false &&
        lights.zero_review_overflow === false &&
        lights.size_shortage_detected === false
      );
    });
    expect(feasible, '候选池中不存在能满足体检全绿约束的 4 款补位组合').toBe(true);

    expect(MOCK_04.expected.final_selected_count).toBe(MOCK_04.data.target_slots_k);
    expect(MOCK_04.expected.final_risk_lights).toEqual({
      q4_overflow: false,
      zero_review_overflow: false,
      size_shortage_detected: false,
    });
  });

  it('候选字段与 M4 排品所需结构一致（价格、象限、齐码率、评价数、未上市标记）', () => {
    for (const candidate of candidatesOf()) {
      expect(candidate.product_id).toContain('-SYN-');
      expect(candidate.product_name).toContain('合成');
      expect(candidate.tag_price).toBeGreaterThan(0);
      expect(['Q1', 'Q2', 'Q3', 'Q4']).toContain(candidate.quadrant);
      expect(candidate.size_completeness_rate).toBeGreaterThanOrEqual(0);
      expect(candidate.size_completeness_rate).toBeLessThanOrEqual(1);
      expect(Number.isInteger(candidate.valid_review_count)).toBe(true);
      expect(typeof candidate.is_pre_launch).toBe('boolean');
      expect(typeof candidate.is_hero).toBe('boolean');
    }
  });
});