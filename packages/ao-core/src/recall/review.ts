import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createTraceability } from '../traceability.js';
import { RecallKernelError } from './errors.js';
import {
  assertAllowlistedMetrics,
  assertMonthFormat,
  assertNoPiiPayload,
  assertSnapshotQuality,
  shiftMonth,
} from './guards.js';
import type { RecallStore } from './store.js';
import type {
  RecallKernelDeps,
  ReviewBatchData,
  ReviewBatchInput,
  StratumReviewResult,
} from './types.js';

const Z_975 = 1.959963984540054;
const Z_80 = 0.8416212335729143;
const DEFAULT_DELTA = 0.05;
const DEFAULT_ALLOCATION_K = 0.25;

/** Abramowitz & Stegun 7.1.26 逼近计算非负实数的互补误差函数 erfc(x)。 */
function erfcApprox(x: number): number {
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
    t;
  const res = poly * Math.exp(-ax * ax);
  return Math.min(1, Math.max(0, res));
}

/**
 * 双侧合并方差双比例 z 检验（α = 0.05）。
 * 若两组率完全相同或合并标准误为 0（如均为 0% 或 100%），返回 p_value = 1 且不显著。
 */
export function computeTwoProportionZTest(
  treatmentReturned: number,
  treatmentCount: number,
  controlReturned: number,
  controlCount: number,
): { readonly p_value: number; readonly statistically_significant: boolean } {
  if (treatmentCount <= 0 || controlCount <= 0) {
    return { p_value: 1, statistically_significant: false };
  }
  const p1 = treatmentReturned / treatmentCount;
  const p2 = controlReturned / controlCount;
  if (p1 === p2) {
    return { p_value: 1, statistically_significant: false };
  }
  const pPooled = (treatmentReturned + controlReturned) / (treatmentCount + controlCount);
  const se = Math.sqrt(pPooled * (1 - pPooled) * (1 / treatmentCount + 1 / controlCount));
  if (se === 0) {
    return { p_value: 1, statistically_significant: false };
  }
  const z = Math.abs(p1 - p2) / se;
  const pValue = Math.min(1, Math.max(0, erfcApprox(z / Math.SQRT2)));
  return {
    p_value: pValue,
    statistically_significant: z > Z_975,
  };
}

/**
 * DKA 12-01-06 动态分层样本量公式（80/20 分配、双侧 95% 置信、80% 检验把握、Δ=+5pp）。
 */
export function computeDynamicSampleSize(
  historicalP0: number,
  options: { readonly delta?: number; readonly k?: number } = {},
): { readonly required_treatment: number; readonly required_control: number } {
  const delta = options.delta ?? DEFAULT_DELTA;
  const k = options.k ?? DEFAULT_ALLOCATION_K;
  if (historicalP0 <= 0 || historicalP0 + delta >= 1) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `历史基准对照回流率 p0=${String(historicalP0)} 超出有效区间`);
  }
  const p1 = historicalP0 + delta;
  const pBar = (p1 + k * historicalP0) / (1 + k);
  const term1 = Z_975 * Math.sqrt((1 + 1 / k) * pBar * (1 - pBar));
  const term2 =
    Z_80 * Math.sqrt(p1 * (1 - p1) + (historicalP0 * (1 - historicalP0)) / k);
  const required_treatment = Math.ceil(((term1 + term2) ** 2) / (delta ** 2));
  const required_control = Math.ceil(k * required_treatment);
  return { required_treatment, required_control };
}

export function reviewRecallBatch(
  input: ReviewBatchInput,
  deps: RecallKernelDeps & { readonly store: RecallStore },
): AoEnvelope<ReviewBatchData> {
  assertNoPiiPayload(input, 'review_batch_input');
  assertAllowlistedMetrics(input.requested_metrics, input.review_snapshot.declared_gaps);
  assertSnapshotQuality(input.review_snapshot);

  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  const observationMonth = shiftMonth(statMonth, 1);

  if (input.review_snapshot.coverage_max_month < observationMonth) {
    throw new RecallKernelError(
      'REVIEW_SNAPSHOT_NOT_READY',
      `次月观察快照尚未覆盖 ${observationMonth}（当前覆盖至 ${input.review_snapshot.coverage_max_month}）`,
      {
        diagnostics: {
          observation_month: observationMonth,
          coverage_max_month: input.review_snapshot.coverage_max_month,
        },
      },
    );
  }

  const existingLocked = deps.store.getReview(input.batch_id);
  if (existingLocked !== null) {
    throw new RecallKernelError(
      'RECALL_REVIEW_LOCKED',
      `批次 ${input.batch_id} 的次月复盘结果已锁定，迟到数据不得覆盖原结论`,
      { diagnostics: { batch_id: input.batch_id } },
    );
  }

  const strata: StratumReviewResult[] = input.strata_outcomes.map((s) => {
    if (
      !Number.isInteger(s.treatment_count) ||
      !Number.isInteger(s.control_count) ||
      !Number.isInteger(s.treatment_returned) ||
      !Number.isInteger(s.control_returned) ||
      s.treatment_count < 0 ||
      s.control_count < 0 ||
      s.treatment_returned < 0 ||
      s.control_returned < 0 ||
      s.treatment_returned > s.treatment_count ||
      s.control_returned > s.control_count
    ) {
      throw new RecallKernelError(
        'RECALL_INPUT_INVALID',
        `分层 ${s.store_code}/${s.bucket} 人数或回流人数不合法`,
      );
    }
    const total = s.treatment_count + s.control_count;
    if (total < 5) {
      return {
        store_code: s.store_code,
        bucket: s.bucket,
        treatment_count: s.treatment_count,
        control_count: s.control_count,
        treatment_returned: s.treatment_returned,
        control_returned: s.control_returned,
        treatment_rate: s.treatment_count > 0 ? s.treatment_returned / s.treatment_count : null,
        control_rate: null,
        lift_pp: null,
        p_value: null,
        statistically_significant: null,
        required_treatment: null,
        required_control: null,
        sample_tier: 'insufficient_sample',
        disclosure: '样本不足（n < 5），不出增量',
      };
    }
    if (s.treatment_count === 0 || s.control_count === 0) {
      return {
        store_code: s.store_code,
        bucket: s.bucket,
        treatment_count: s.treatment_count,
        control_count: s.control_count,
        treatment_returned: s.treatment_returned,
        control_returned: s.control_returned,
        treatment_rate: s.treatment_count > 0 ? s.treatment_returned / s.treatment_count : null,
        control_rate: s.control_count > 0 ? s.control_returned / s.control_count : null,
        lift_pp: null,
        p_value: null,
        statistically_significant: null,
        required_treatment: null,
        required_control: null,
        sample_tier: 'empty_arm',
        disclosure: '分组样本不足（实验组或对照组为空），不出增量',
      };
    }

    const treatmentRate = s.treatment_returned / s.treatment_count;
    const controlRate = s.control_returned / s.control_count;
    const liftPp = (treatmentRate - controlRate) * 100;
    const zTest = computeTwoProportionZTest(
      s.treatment_returned,
      s.treatment_count,
      s.control_returned,
      s.control_count,
    );

    if (s.historical_p0 === null) {
      return {
        store_code: s.store_code,
        bucket: s.bucket,
        treatment_count: s.treatment_count,
        control_count: s.control_count,
        treatment_returned: s.treatment_returned,
        control_returned: s.control_returned,
        treatment_rate: treatmentRate,
        control_rate: controlRate,
        lift_pp: liftPp,
        p_value: zTest.p_value,
        statistically_significant: zTest.statistically_significant,
        required_treatment: null,
        required_control: null,
        sample_tier: 'exploratory',
        disclosure: '小样本，仅供观察（无可靠历史对照基线）',
      };
    }

    const req = computeDynamicSampleSize(s.historical_p0);
    const isDecisionGrade =
      s.treatment_count >= req.required_treatment &&
      s.control_count >= req.required_control;
    const disclosure = !isDecisionGrade
      ? '小样本，仅供观察'
      : zTest.statistically_significant
        ? '满足事前决策级样本设计要求；事后双比例检验显著（p < 0.05）'
        : '满足事前决策级样本设计要求，但事后双比例检验未达显著（p >= 0.05，微小波动不作为显著增量结论）';

    return {
      store_code: s.store_code,
      bucket: s.bucket,
      treatment_count: s.treatment_count,
      control_count: s.control_count,
      treatment_returned: s.treatment_returned,
      control_returned: s.control_returned,
      treatment_rate: treatmentRate,
      control_rate: controlRate,
      lift_pp: liftPp,
      p_value: zTest.p_value,
      statistically_significant: zTest.statistically_significant,
      required_treatment: req.required_treatment,
      required_control: req.required_control,
      sample_tier: isDecisionGrade ? 'decision_grade' : 'exploratory',
      disclosure,
    };
  });

  const nowDate = deps.now ? deps.now() : new Date();
  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});
  const data: ReviewBatchData = {
    batch_id: input.batch_id,
    issue_snapshot_id: input.issue_snapshot_id,
    review_snapshot_id: input.review_snapshot.snapshot_id,
    observation_month: observationMonth,
    locked: true,
    strata,
    dda_contract_version: input.review_snapshot.dda_contract_version,
    declared_gaps: [...input.review_snapshot.declared_gaps],
  };

  assertNoPiiPayload(data, 'review_batch_data');
  deps.store.saveReview(data, nowDate.toISOString());
  return successEnvelope(data, traceability);
}
