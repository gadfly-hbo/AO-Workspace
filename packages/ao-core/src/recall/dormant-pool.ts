import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createTraceability } from '../traceability.js';
import { RecallKernelError } from './errors.js';
import {
  assertAllowlistedMetrics,
  assertMonthFormat,
  assertNoPiiPayload,
  assertSnapshotQuality,
  monthDiff,
  shiftMonth,
} from './guards.js';
import { mergeMembersByKey } from './origin-matrix.js';
import type { RecallStore } from './store.js';
import type {
  CriticalWarningItem,
  DormantAssignment,
  DormantBucketSummary,
  DormantPoolInput,
  DormantPoolResult,
  RecallActivityTier,
  RecallBucket,
  RecallKernelDeps,
  YearMonth,
} from './types.js';

export interface DormantPoolDeps extends RecallKernelDeps {
  readonly store?: RecallStore;
}

const ALL_BUCKETS: readonly RecallBucket[] = ['B0', 'B1', 'B2', 'B3', 'B4'];

/** DKA 12-01-05 & DOA：D4 边界 R=24 -> B3，R>=25 -> B4。 */
export function bucketForRMonths(rMonths: number): RecallBucket {
  if (rMonths <= 3) return 'B0';
  if (rMonths <= 6) return 'B1';
  if (rMonths <= 12) return 'B2';
  if (rMonths <= 24) return 'B3';
  return 'B4';
}

function nextBucketOf(bucket: RecallBucket): RecallBucket {
  if (bucket === 'B0') return 'B1';
  if (bucket === 'B1') return 'B2';
  if (bucket === 'B2') return 'B3';
  return 'B4';
}

/**
 * 高频高活（DKA 12-01-05 / C07）：
 * 锚定最近活跃月 L，检查 [L-2,L]、[L-5,L-3]、[L-8,L-6]、[L-11,L-9] 四个连续 3 个月滚动段，
 * 每段至少有 1 个活跃月（即累计 >= 4 个活跃月且四段全覆盖）。
 * 两档分层仅返回 'high_freq_active' 或 'other_member'。
 */
export function classifyActivityTier(
  activeSet: ReadonlySet<YearMonth>,
  latestActiveMonth: YearMonth | undefined,
): RecallActivityTier {
  if (latestActiveMonth === undefined) return 'other_member';
  const segments: readonly (readonly [number, number])[] = [
    [-2, 0],
    [-5, -3],
    [-8, -6],
    [-11, -9],
  ];
  for (const [startDelta, endDelta] of segments) {
    let hit = false;
    for (let d = startDelta; d <= endDelta; d += 1) {
      if (activeSet.has(shiftMonth(latestActiveMonth, d))) {
        hit = true;
        break;
      }
    }
    if (!hit) return 'other_member';
  }
  return 'high_freq_active';
}

function evaluateSingleMemberAtMonth(
  activeMonths: readonly YearMonth[],
  firstOrderDate: string | null,
  statMonth: YearMonth,
  coverageMinMonth: YearMonth,
): {
  rMonths: number | null;
  bucket: RecallBucket | null;
  coverageStatus: 'sufficient' | 'insufficient' | 'restricted_pre_2026_01';
  latestActive: YearMonth | undefined;
} {
  let latestActive: YearMonth | undefined;
  for (const ym of activeMonths) {
    if (ym <= statMonth) {
      if (latestActive === undefined || ym > latestActive) {
        latestActive = ym;
      }
    }
  }

  if (latestActive !== undefined) {
    const r = monthDiff(statMonth, latestActive);
    return {
      rMonths: r,
      bucket: bucketForRMonths(r),
      coverageStatus: 'sufficient',
      latestActive,
    };
  }

  // 在可见覆盖窗口内无活跃记录：检查首单是否在覆盖前且已完整覆盖 >= 25 个月（C05 X001 vs X002）
  if (firstOrderDate !== null && firstOrderDate.slice(0, 7) < coverageMinMonth) {
    if (statMonth < '2026-01') {
      return {
        rMonths: null,
        bucket: null,
        coverageStatus: 'restricted_pre_2026_01',
        latestActive: undefined,
      };
    }
    const coveredMonthsCount = monthDiff(statMonth, coverageMinMonth) + 1;
    if (coveredMonthsCount >= 25) {
      return {
        rMonths: null,
        bucket: 'B4',
        coverageStatus: 'sufficient',
        latestActive: undefined,
      };
    }
    return {
      rMonths: null,
      bucket: null,
      coverageStatus: 'insufficient',
      latestActive: undefined,
    };
  }

  return {
    rMonths: null,
    bucket: null,
    coverageStatus: 'insufficient',
    latestActive: undefined,
  };
}

export function buildDormantPool(
  input: DormantPoolInput,
  deps: DormantPoolDeps,
): AoEnvelope<DormantPoolResult> {
  assertNoPiiPayload(input, 'dormant_pool_input');
  assertAllowlistedMetrics(input.requested_metrics, input.snapshot.declared_gaps);
  assertSnapshotQuality(input.snapshot);

  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  if (
    statMonth < input.snapshot.coverage_min_month ||
    statMonth > input.snapshot.coverage_max_month
  ) {
    throw new RecallKernelError(
      'COVERAGE_INSUFFICIENT',
      `统计月 ${statMonth} 超出快照覆盖范围 [${input.snapshot.coverage_min_month}, ${input.snapshot.coverage_max_month}]`,
      {
        diagnostics: {
          stat_month: statMonth,
          coverage_min_month: input.snapshot.coverage_min_month,
          coverage_max_month: input.snapshot.coverage_max_month,
        },
      },
    );
  }
  const excluded = deps.store ? deps.store.getExcludedMemberKeys() : new Set<string>();
  const rulingMap = deps.store
    ? deps.store.getEffectiveAnomalyStatusMap()
    : new Map<string, string>();
  const threshold = deps.store ? deps.store.getAnomalyThreshold() : 11;

  const merged = mergeMembersByKey(input.members, excluded);
  const storeFilter =
    input.store_codes && input.store_codes.length > 0 ? new Set(input.store_codes) : null;

  // 若调用方要求直接剔除未经人工确认的高频异常候选 -> ANOMALY_UNCONFIRMED
  if (input.exclude_unconfirmed_candidates === true) {
    const windowStart = shiftMonth(statMonth, -11);
    const unconfirmed = merged.filter((m) => {
      const count = m.active_months.filter((ym) => ym >= windowStart && ym <= statMonth).length;
      if (count < threshold) return false;
      const ruling = rulingMap.get(m.member_key);
      return ruling === undefined || ruling === 'revoked';
    });
    if (unconfirmed.length > 0) {
      throw new RecallKernelError(
        'ANOMALY_UNCONFIRMED',
        `存在 ${String(unconfirmed.length)} 名未人工确认的高频异常候选，禁止自动剔除`,
        { diagnostics: { unconfirmed_count: unconfirmed.length, threshold } },
      );
    }
  }

  const prevMonth = shiftMonth(statMonth, -1);
  const currentBucketCounts = new Map<RecallBucket, number>(ALL_BUCKETS.map((b) => [b, 0]));
  const priorBucketCounts = new Map<RecallBucket, number>(ALL_BUCKETS.map((b) => [b, 0]));
  const returnedBucketCounts = new Map<RecallBucket, number>(ALL_BUCKETS.map((b) => [b, 0]));

  const assignments: DormantAssignment[] = [];
  const criticalWarnings: CriticalWarningItem[] = [];
  let hasInsufficientCoverage = false;
  let pendingReviewCount = 0;

  for (const member of merged) {
    if (storeFilter !== null && (member.latest_store_code === null || !storeFilter.has(member.latest_store_code))) {
      continue;
    }

    const cur = evaluateSingleMemberAtMonth(
      member.active_months,
      member.first_order_date,
      statMonth,
      input.snapshot.coverage_min_month,
    );
    // 历史统计月（stat_month < coverage_max_month）时，仅在未来月首购入会的会员当期尚不存在，不计入存量池与覆盖不足
    if (
      cur.latestActive === undefined &&
      member.first_order_date !== null &&
      member.first_order_date.slice(0, 7) > statMonth
    ) {
      continue;
    }
    if (cur.coverageStatus !== 'sufficient') {
      hasInsufficientCoverage = true;
    }
    if (cur.bucket !== null) {
      currentBucketCounts.set(cur.bucket, (currentBucketCounts.get(cur.bucket) ?? 0) + 1);
    } else {
      pendingReviewCount += 1;
    }

    const activityTier = classifyActivityTier(member.active_set, cur.latestActive);
    const isCritical =
      activityTier === 'high_freq_active' &&
      (cur.rMonths === 3 || cur.rMonths === 6 || cur.rMonths === 12);

    if (isCritical && cur.bucket !== null && (cur.rMonths === 3 || cur.rMonths === 6 || cur.rMonths === 12)) {
      criticalWarnings.push({
        member_key: member.member_key,
        r_months: cur.rMonths,
        current_bucket: cur.bucket,
        next_bucket: nextBucketOf(cur.bucket),
        latest_store_code: member.latest_store_code,
      });
    }

    assignments.push({
      member_key: member.member_key,
      r_months: cur.rMonths,
      bucket: cur.bucket,
      coverage_status: cur.coverageStatus,
      activity_tier: activityTier,
      latest_store_code: member.latest_store_code,
      critical_warning: isCritical,
    });

    // C06：上月末冻结分母 & 当月回流分子（即使当月 R 归 0，仍计入上月所属桶）
    if (prevMonth >= input.snapshot.coverage_min_month) {
      const prev = evaluateSingleMemberAtMonth(
        member.active_months,
        member.first_order_date,
        prevMonth,
        input.snapshot.coverage_min_month,
      );
      if (prev.bucket !== null) {
        priorBucketCounts.set(prev.bucket, (priorBucketCounts.get(prev.bucket) ?? 0) + 1);
        if (member.active_set.has(statMonth)) {
          returnedBucketCounts.set(prev.bucket, (returnedBucketCounts.get(prev.bucket) ?? 0) + 1);
        }
      }
    }
  }

  const pools: DormantBucketSummary[] = ALL_BUCKETS.map((bucket) => {
    const prior = priorBucketCounts.get(bucket) ?? 0;
    const returned = returnedBucketCounts.get(bucket) ?? 0;
    return {
      bucket,
      pool_status: prior === 0 ? 'no_pool' : 'available',
      current_pool_count: currentBucketCounts.get(bucket) ?? 0,
      prior_pool_count: prior,
      returned_count: returned,
      recall_rate: prior === 0 ? null : returned / prior,
    };
  });

  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});
  const result: DormantPoolResult = {
    dda_contract_version: input.snapshot.dda_contract_version,
    declared_gaps: [...input.snapshot.declared_gaps],
    stat_month: statMonth,
    data_readiness: hasInsufficientCoverage ? 'degraded' : 'full',
    pending_review_count: pendingReviewCount,
    assignments,
    pools,
    critical_warnings: criticalWarnings,
  };
  assertNoPiiPayload(result, 'dormant_pool_result');
  return successEnvelope(result, traceability);
}
