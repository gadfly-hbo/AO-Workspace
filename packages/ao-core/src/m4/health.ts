import { resolveMapQuadrant } from '../m3/index.js';
import type { M3Quadrant } from '../m3/index.js';
import { M4_RULES } from './rules.js';
import type {
  M4Candidate,
  M4KickedReplacement,
  M4LiveSequenceStage,
  M4PriceBand,
  M4QuadrantMix,
  M4RiskLights,
  M4Role,
  M4Scene,
  M4SelectedItem,
} from './types.js';

export interface M4EvaluatedCandidate {
  readonly candidate: M4Candidate;
  readonly quadrant: M3Quadrant;
  readonly role: M4Role;
}

export interface M4Health {
  readonly quadrantMix: M4QuadrantMix;
  readonly riskLights: M4RiskLights;
}

export interface M4ReplacementResult {
  readonly finalSelection: readonly M4EvaluatedCandidate[];
  readonly kickedAndReplaced: readonly M4KickedReplacement[];
}

const AUTO_QUADRANT_RANK: Readonly<Record<M3Quadrant, number>> = {
  Q1: 0,
  Q2: 1,
  Q3: 2,
  Q4: 3,
};
const STORE_OUTPUT_RANK: Readonly<Record<M3Quadrant, number>> = AUTO_QUADRANT_RANK;
const LIVE_OUTPUT_RANK: Readonly<Record<M4Role, number>> = {
  Q2_icebreak: 0,
  Q1: 1,
  Q3: 2,
  Q2_scale: 3,
  Q4: 4,
};

function compareCodePoints(first: string, second: string): number {
  const firstPoints = Array.from(first);
  const secondPoints = Array.from(second);
  const length = Math.min(firstPoints.length, secondPoints.length);
  for (let index = 0; index < length; index += 1) {
    const difference =
      (firstPoints[index]?.codePointAt(0) ?? 0) -
      (secondPoints[index]?.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return firstPoints.length - secondPoints.length;
}

function compareScoreThenId(first: M4EvaluatedCandidate, second: M4EvaluatedCandidate): number {
  const firstScore = first.candidate.map_scores.m_score + first.candidate.map_scores.a_score;
  const secondScore = second.candidate.map_scores.m_score + second.candidate.map_scores.a_score;
  return (
    secondScore - firstScore ||
    compareCodePoints(first.candidate.product_id, second.candidate.product_id)
  );
}

export function evaluateM4Candidate(candidate: M4Candidate): M4EvaluatedCandidate {
  const quadrant = resolveMapQuadrant(candidate.map_scores.m_score, candidate.map_scores.a_score);
  const role: M4Role =
    quadrant === 'Q2'
      ? candidate.valid_review_count >= M4_RULES.e1ReadyReviewCount
        ? 'Q2_scale'
        : 'Q2_icebreak'
      : quadrant;
  return { candidate, quadrant, role };
}

export function priceBandOf(tagPrice: number): M4PriceBand {
  if (tagPrice < M4_RULES.priceBandUpperBounds[0]) return '¥0-399';
  if (tagPrice < M4_RULES.priceBandUpperBounds[1]) return '¥400-699';
  if (tagPrice < M4_RULES.priceBandUpperBounds[2]) return '¥700-999';
  return '¥1000+';
}

function isPreLaunch(item: M4EvaluatedCandidate): boolean {
  return item.candidate.lifecycle_stage === 'pre_launch';
}

function hasShortSizes(item: M4EvaluatedCandidate): boolean {
  const size = item.candidate.size_completeness_rate;
  return !isPreLaunch(item) && size !== null && size < M4_RULES.sizeCompletenessMin;
}

function isShortHero(item: M4EvaluatedCandidate): boolean {
  return item.candidate.is_hero && hasShortSizes(item);
}

function roundRatio(count: number, targetSlots: number): number {
  return Math.round((count / targetSlots) * 10000) / 10000;
}

export function computeM4Health(
  selected: readonly M4EvaluatedCandidate[],
  targetSlots: number,
): M4Health {
  const counts: Record<M4Role, number> = {
    Q1: 0,
    Q2_icebreak: 0,
    Q2_scale: 0,
    Q3: 0,
    Q4: 0,
  };
  let zeroReviewCount = 0;
  for (const item of selected) {
    counts[item.role] += 1;
    if (item.candidate.valid_review_count === 0) zeroReviewCount += 1;
  }
  return {
    quadrantMix: Object.freeze({
      Q1: roundRatio(counts.Q1, targetSlots),
      Q2_icebreak: roundRatio(counts.Q2_icebreak, targetSlots),
      Q2_scale: roundRatio(counts.Q2_scale, targetSlots),
      Q3: roundRatio(counts.Q3, targetSlots),
      Q4: roundRatio(counts.Q4, targetSlots),
    }),
    riskLights: Object.freeze({
      q4_overflow:
        counts.Q4 / targetSlots > M4_RULES.q4RatioMax + M4_RULES.comparisonTolerance,
      zero_review_overflow:
        zeroReviewCount / targetSlots >
        M4_RULES.zeroReviewRatioMax + M4_RULES.comparisonTolerance,
      size_shortage_detected: selected.some(isShortHero),
    }),
  };
}

export function selectInitialCandidates(
  candidates: readonly M4EvaluatedCandidate[],
  selectedIds: readonly string[] | null,
  targetSlots: number,
): M4EvaluatedCandidate[] {
  if (selectedIds !== null) {
    const byId = new Map(candidates.map((item) => [item.candidate.product_id, item]));
    return selectedIds.map((productId) => {
      const found = byId.get(productId);
      if (found === undefined) throw new Error(`已校验候选丢失：${productId}`);
      return found;
    });
  }
  return [...candidates]
    .sort(
      (first, second) =>
        AUTO_QUADRANT_RANK[first.quadrant] - AUTO_QUADRANT_RANK[second.quadrant] ||
        compareScoreThenId(first, second),
    )
    .slice(0, Math.min(targetSlots, candidates.length));
}

function replacementEligible(
  item: M4EvaluatedCandidate,
  retainedIds: ReadonlySet<string>,
  kickedIds: ReadonlySet<string>,
): boolean {
  return (
    !retainedIds.has(item.candidate.product_id) &&
    !kickedIds.has(item.candidate.product_id) &&
    item.quadrant !== 'Q4' &&
    !hasShortSizes(item)
  );
}

function storeReplacementComparator(
  preferredBand: M4PriceBand | null,
): (first: M4EvaluatedCandidate, second: M4EvaluatedCandidate) => number {
  return (first, second) => {
    if (preferredBand !== null) {
      const sameBandDifference =
        Number(priceBandOf(first.candidate.tag_price) !== preferredBand) -
        Number(priceBandOf(second.candidate.tag_price) !== preferredBand);
      if (sameBandDifference !== 0) return sameBandDifference;
    }
    const firstRoleRank = first.quadrant === 'Q3' ? 1 : 0;
    const secondRoleRank = second.quadrant === 'Q3' ? 1 : 0;
    return firstRoleRank - secondRoleRank || compareScoreThenId(first, second);
  };
}

function compareLiveReplacement(
  first: M4EvaluatedCandidate,
  second: M4EvaluatedCandidate,
): number {
  const firstReady =
    first.candidate.valid_review_count >= M4_RULES.e1ReadyReviewCount ||
    first.candidate.e0_approved;
  const secondReady =
    second.candidate.valid_review_count >= M4_RULES.e1ReadyReviewCount ||
    second.candidate.e0_approved;
  return Number(secondReady) - Number(firstReady) || compareScoreThenId(first, second);
}

export function replaceM4Risks(
  initialSelection: readonly M4EvaluatedCandidate[],
  candidates: readonly M4EvaluatedCandidate[],
  targetSlots: number,
  scene: M4Scene,
): M4ReplacementResult {
  const kicked = initialSelection.filter((item) => item.quadrant === 'Q4' || isShortHero(item));
  const kickedIds = new Set(kicked.map((item) => item.candidate.product_id));
  const retained = initialSelection.filter((item) => !kickedIds.has(item.candidate.product_id));
  const retainedIds = new Set(retained.map((item) => item.candidate.product_id));
  const pool = candidates.filter((item) => replacementEligible(item, retainedIds, kickedIds));
  const finalSelection = [...retained];
  const replacementIds: (string | null)[] = kicked.map(() => null);
  const originalGapCount = Math.max(0, targetSlots - initialSelection.length);
  const slots: (M4PriceBand | null)[] = [
    ...kicked.map((item) => priceBandOf(item.candidate.tag_price)),
    ...Array.from({ length: originalGapCount }, () => null),
  ];
  const liveScene = scene === 'live_normal' || scene === 'live_promo';

  for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
    if (pool.length === 0) break;
    const preferredBand = slots[slotIndex] ?? null;
    pool.sort(liveScene ? compareLiveReplacement : storeReplacementComparator(preferredBand));
    const replacement = pool.shift();
    if (replacement === undefined) break;
    finalSelection.push(replacement);
    if (slotIndex < kicked.length) replacementIds[slotIndex] = replacement.candidate.product_id;
  }

  return {
    finalSelection,
    kickedAndReplaced: kicked.map((item, index) =>
      Object.freeze({
        kicked_product_id: item.candidate.product_id,
        kick_reason: item.quadrant === 'Q4' ? ('Q4' as const) : ('HERO_SIZE_SHORTAGE' as const),
        replacement_product_id: replacementIds[index] ?? null,
      }),
    ),
  };
}

export function sortM4ForOutput(
  selected: readonly M4EvaluatedCandidate[],
  scene: M4Scene,
): M4EvaluatedCandidate[] {
  const liveScene = scene === 'live_normal' || scene === 'live_promo';
  return [...selected].sort((first, second) => {
    const rankDifference = liveScene
      ? LIVE_OUTPUT_RANK[first.role] - LIVE_OUTPUT_RANK[second.role]
      : STORE_OUTPUT_RANK[first.quadrant] - STORE_OUTPUT_RANK[second.quadrant];
    return rankDifference || compareScoreThenId(first, second);
  });
}

export function toM4SelectedItem(item: M4EvaluatedCandidate): M4SelectedItem {
  return Object.freeze({
    product_id: item.candidate.product_id,
    product_name: item.candidate.product_name,
    tag_price: item.candidate.tag_price,
    price_band: priceBandOf(item.candidate.tag_price),
    lifecycle_stage: item.candidate.lifecycle_stage,
    quadrant: item.quadrant,
    m_score: item.candidate.map_scores.m_score,
    a_score: item.candidate.map_scores.a_score,
    is_hero: item.candidate.is_hero,
    size_completeness_rate: item.candidate.size_completeness_rate,
    valid_review_count: item.candidate.valid_review_count,
  });
}

export function buildM4LiveSequence(
  sortedSelection: readonly M4EvaluatedCandidate[],
): readonly M4LiveSequenceStage[] {
  const stages = [
    { stage: 1, name: '福利引流', role: 'Q2_icebreak' },
    { stage: 2, name: '利润主推', role: 'Q1' },
    { stage: 3, name: '形象新品', role: 'Q3' },
    { stage: 4, name: '返场券收割', role: 'Q2_scale' },
  ] as const;
  return Object.freeze(
    stages.map((stage) =>
      Object.freeze({
        stage: stage.stage,
        name: stage.name,
        role: stage.role,
        product_ids: Object.freeze(
          sortedSelection
            .filter((item) => item.role === stage.role)
            .map((item) => item.candidate.product_id),
        ),
      }),
    ),
  );
}
