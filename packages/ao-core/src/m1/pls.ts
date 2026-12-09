import { M1_RULES } from './rules.js';
import type {
  M1ConflictOverrideTrace,
  M1CrossPlatformScores,
  M1DouyinP3Features,
  M1Drawer,
  M1JdP3Features,
  M1JdS1Features,
  M1JdS2Features,
  M1Platform,
  M1PlsDrawerGene,
  M1PlsDrawerGenes,
  M1PlsFeaturePack,
  M1PlsGene,
  M1PlsGeneCategory,
  M1TmallP3Features,
  M1TmallS1Features,
} from './types.js';

export interface M1PlsScoreResult {
  readonly scores: M1CrossPlatformScores | null;
  readonly featuresMissing: boolean;
}

function jdP3(features: M1JdP3Features): number {
  return Math.min(
    100,
    100 * features.very_high +
      75 * features.high +
      50 * features.mid +
      20 * features.low +
      ((features.house_tgi ?? 0) >= M1_RULES.p3.jdHouseTgiBonusMin ? 5 : 0) +
      ((features.plus_tgi ?? 0) >= M1_RULES.p3.jdPlusTgiBonusMin ? 5 : 0),
  );
}

function tmallP3(features: M1TmallP3Features): number {
  return (
    100 * features.l5 +
    78 * features.l4 +
    55 * features.l3 +
    30 * features.l2 +
    10 * features.l1
  );
}

function douyinP3(features: M1DouyinP3Features): number {
  return (
    0.5 * (100 * features.high + 55 * features.mid + 20 * features.low) +
    0.5 * Math.min(100, 100 * features.annual_spend_over_1000 * 1.2)
  );
}

function jdS1(features: M1JdS1Features): number {
  return (
    100 *
    (features.promo_extreme_or_high + 0.5 * features.promo_mid) *
    features.coupon_modifier
  );
}

function tmallS1(features: M1TmallS1Features): number {
  return 100 * features.discount_high + 50 * features.discount_mid;
}

function jdS2Friction(features: M1JdS2Features): number {
  return (
    100 *
      (features.review_extreme + 0.75 * features.review_high + 0.4 * features.review_mid) -
    20 * Math.min(1, (features.impulse_ratio * features.impulse_tgi) / 100)
  );
}

function weightedMean(parts: readonly Readonly<{ weight: number; value: number }>[]): number {
  const weight = parts.reduce((sum, part) => sum + part.weight, 0);
  return parts.reduce((sum, part) => sum + part.weight * part.value, 0) / weight;
}

function finalScore(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function calculateM1PlsScores(
  features: M1PlsFeaturePack | undefined,
  validPlatforms: readonly M1Platform[],
): M1PlsScoreResult {
  const valid = new Set(validPlatforms);
  const jd = valid.has('jd') ? features?.jd : undefined;
  const tmall = valid.has('tmall') ? features?.tmall : undefined;
  const douyin = valid.has('douyin') ? features?.douyin : undefined;

  const p3Parts = [
    jd?.p3 === undefined
      ? null
      : { weight: M1_RULES.p3.platformWeights.jd, value: jdP3(jd.p3) },
    tmall?.p3 === undefined
      ? null
      : { weight: M1_RULES.p3.platformWeights.tmall, value: tmallP3(tmall.p3) },
    douyin?.p3 === undefined
      ? null
      : { weight: M1_RULES.p3.platformWeights.douyin, value: douyinP3(douyin.p3) },
  ].filter((part) => part !== null);
  const s1Parts = [
    jd?.s1 === undefined
      ? null
      : { weight: M1_RULES.s1.platformWeights.jd, value: jdS1(jd.s1) },
    tmall?.s1 === undefined
      ? null
      : { weight: M1_RULES.s1.platformWeights.tmall, value: tmallS1(tmall.s1) },
  ].filter((part) => part !== null);
  const friction = jd?.s2 === undefined ? null : jdS2Friction(jd.s2);

  const featuresMissing =
    features === undefined ||
    validPlatforms.some((platform) => {
      if (platform === 'jd') {
        return features.jd?.p3 === undefined || features.jd.s1 === undefined || features.jd.s2 === undefined;
      }
      if (platform === 'tmall') {
        return features.tmall?.p3 === undefined || features.tmall.s1 === undefined;
      }
      return features.douyin?.p3 === undefined;
    });

  if (p3Parts.length === 0 || s1Parts.length === 0 || friction === null) {
    return { scores: null, featuresMissing: true };
  }
  return {
    scores: Object.freeze({
      s_p3: finalScore(weightedMean(p3Parts)),
      s_s1: finalScore(weightedMean(s1Parts)),
      s_s2_friction: finalScore(friction),
    }),
    featuresMissing,
  };
}

interface M1GeneContribution {
  readonly platform: M1Platform;
  readonly category: M1PlsGeneCategory;
  readonly value: number;
}

interface M1GeneAggregate {
  readonly label: string;
  significance: number;
  readonly contributions: M1GeneContribution[];
}

export interface M1PlsGeneResult {
  readonly drawerGenes: M1PlsDrawerGenes | null;
  readonly code: string | null;
  readonly conflictOverrideTrace: readonly M1ConflictOverrideTrace[];
  readonly geneMissing: boolean;
}

function sourceWeight(drawer: M1Drawer, platform: M1Platform): number {
  const weights: Readonly<Partial<Record<M1Platform, number>>> =
    M1_RULES.genes.sourceWeights[drawer];
  return weights[platform] ?? 0;
}

function platformConfidence(drawer: M1Drawer, platform: M1Platform): number {
  return platform === 'tmall' && drawer !== 'L1'
    ? M1_RULES.genes.tmallSharedConfidence
    : 1;
}

function compareLabels(first: string, second: string): number {
  const firstPoints = Array.from(first);
  const secondPoints = Array.from(second);
  const length = Math.min(firstPoints.length, secondPoints.length);
  for (let index = 0; index < length; index += 1) {
    const difference =
      (firstPoints[index]?.codePointAt(0) ?? 0) - (secondPoints[index]?.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return firstPoints.length - secondPoints.length;
}

function compareAggregates(first: M1GeneAggregate, second: M1GeneAggregate): number {
  return second.significance - first.significance || compareLabels(first.label, second.label);
}

function dominantContribution(
  aggregate: M1GeneAggregate,
  category?: M1PlsGeneCategory,
): M1GeneContribution {
  const candidates = aggregate.contributions.filter(
    (contribution) => category === undefined || contribution.category === category,
  );
  const first = candidates[0];
  if (first === undefined) throw new Error('融合基因缺少来源贡献');
  return candidates.reduce((selected, candidate) => {
    const candidateSignificance = roundedSignificance(candidate.value);
    const selectedSignificance = roundedSignificance(selected.value);
    if (candidateSignificance !== selectedSignificance) {
      return candidateSignificance > selectedSignificance ? candidate : selected;
    }
    const selectedIndex = M1_RULES.platforms.indexOf(selected.platform);
    const candidateIndex = M1_RULES.platforms.indexOf(candidate.platform);
    return candidateIndex < selectedIndex ? candidate : selected;
  }, first);
}

function roundedSignificance(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

function consumptionTier(score: number): string {
  if (score >= M1_RULES.p3.highNetWorthMin) return '高净值';
  if (score >= M1_RULES.p3.midTierMin) return '中腰';
  return '基础';
}

export function fuseM1PlsGenes(
  genes: readonly M1PlsGene[] | undefined,
  validPlatforms: readonly M1Platform[],
  scores: M1CrossPlatformScores | null,
  entityId: string,
): M1PlsGeneResult {
  if (genes === undefined) {
    return {
      drawerGenes: null,
      code: null,
      conflictOverrideTrace: Object.freeze([]),
      geneMissing: true,
    };
  }

  const valid = new Set(validPlatforms);
  const aggregates = new Map<M1Drawer, Map<string, M1GeneAggregate>>();
  for (const gene of genes) {
    if (
      !valid.has(gene.platform) ||
      gene.tgi < M1_RULES.genes.minTgi ||
      gene.ratio < M1_RULES.genes.minRatio - M1_RULES.EPS
    ) {
      continue;
    }
    const weight = sourceWeight(gene.drawer, gene.platform);
    if (weight === 0) continue;
    const value =
      weight *
      platformConfidence(gene.drawer, gene.platform) *
      gene.ratio *
      gene.tgi /
      100;
    let drawerAggregates = aggregates.get(gene.drawer);
    if (drawerAggregates === undefined) {
      drawerAggregates = new Map();
      aggregates.set(gene.drawer, drawerAggregates);
    }
    const aggregate = drawerAggregates.get(gene.label) ?? { label: gene.label, significance: 0, contributions: [] };
    aggregate.significance += value;
    aggregate.contributions.push({
      platform: gene.platform,
      category: gene.category,
      value,
    });
    drawerAggregates.set(gene.label, aggregate);
  }

  for (const drawerAggregates of aggregates.values()) {
    for (const aggregate of drawerAggregates.values()) {
      aggregate.significance = roundedSignificance(aggregate.significance);
    }
  }

  const representatives = new Map<M1Drawer, string>();
  const traces: M1ConflictOverrideTrace[] = [];
  const drawerEntries = M1_RULES.drawers.map((drawer) => {
    const sorted = [...(aggregates.get(drawer)?.values() ?? [])].sort(compareAggregates);
    const top = sorted.slice(0, 3);
    const staticGenes = sorted.filter((aggregate) =>
      aggregate.contributions.some((contribution) => contribution.category === 'static'),
    );
    const transactionGenes = sorted.filter((aggregate) =>
      aggregate.contributions.some((contribution) => contribution.category === 'transaction'),
    );
    const hasConflict = staticGenes.length > 0 && transactionGenes.length > 0;
    const representative = hasConflict ? transactionGenes[0] : sorted[0];
    if (representative !== undefined) representatives.set(drawer, representative.label);

    if (hasConflict) {
      const staticGene = staticGenes[0];
      const transactionGene = transactionGenes[0];
      if (staticGene !== undefined && transactionGene !== undefined) {
        const staticSource = dominantContribution(staticGene, 'static');
        const transactionSource = dominantContribution(transactionGene, 'transaction');
        traces.push(
          Object.freeze({
            entity_id: entityId,
            static_fact_platform: staticSource.platform,
            static_tag_label: staticGene.label,
            transaction_fact_platform: transactionSource.platform,
            transaction_tag_label: transactionGene.label,
            override_rule: 'transaction_behavior_overrides_static_prediction',
            note: '低频平台静态属性被高频平台强交易行为覆盖，写入 conflict_override_trace（PRD §3.1）',
          }),
        );
      }
    }

    const outputGenes =
      representative !== undefined && !top.includes(representative)
        ? [...top.slice(0, 2), representative]
        : top;
    const output = outputGenes.map((aggregate): M1PlsDrawerGene => {
      const source = dominantContribution(
        aggregate,
        aggregate === representative && hasConflict ? 'transaction' : undefined,
      );
      return Object.freeze({
        label: aggregate.label,
        significance: aggregate.significance,
        category: source.category,
        representative: aggregate === representative,
      });
    });
    return [drawer, Object.freeze(output)] as const;
  });

  const drawerGenes = Object.freeze(
    Object.fromEntries(drawerEntries) as Record<M1Drawer, readonly M1PlsDrawerGene[]>,
  );
  const p2 = representatives.get('P2');
  const l1 = representatives.get('L1');
  const l3 = representatives.get('L3');
  const s1 = representatives.get('S1');
  const s3 = representatives.get('S3');
  const geneMissing = [p2, l1, l3, s1, s3].some((label) => label === undefined);
  const code =
    scores !== null &&
    p2 !== undefined &&
    l1 !== undefined &&
    l3 !== undefined &&
    s1 !== undefined &&
    s3 !== undefined
      ? `P[${p2}·${consumptionTier(scores.s_p3)}]×L[${l1}·${l3}]×S[${s1}·${s3}]`
      : null;

  return {
    drawerGenes,
    code,
    conflictOverrideTrace: Object.freeze(traces),
    geneMissing,
  };
}
