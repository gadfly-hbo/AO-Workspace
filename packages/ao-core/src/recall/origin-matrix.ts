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
import type { RecallStore } from './store.js';
import type {
  OriginAssignment,
  OriginMatrixInput,
  OriginMatrixResult,
  OriginMatrixRow,
  OriginSourceEntry,
  RecallKernelDeps,
  RecallMemberRecord,
  YearMonth,
} from './types.js';

export interface OriginMatrixDeps extends RecallKernelDeps {
  readonly store?: RecallStore;
}

interface MergedMember {
  readonly member_key: string;
  readonly active_months: readonly YearMonth[];
  readonly active_set: ReadonlySet<YearMonth>;
  readonly first_order_date: string | null;
  readonly latest_store_code: string | null;
}

/** 按 member_key 去重并合并同月多门店记录（C04：同月多行只计 1 人）。 */
export function mergeMembersByKey(
  records: readonly RecallMemberRecord[],
  excludedMemberKeys: ReadonlySet<string>,
): readonly MergedMember[] {
  const map = new Map<
    string,
    {
      months: Set<YearMonth>;
      firstOrderDate: string | null;
      latestStoreCode: string | null;
      monthlyStores: Record<YearMonth, string>;
    }
  >();

  for (const rec of records) {
    assertNoPiiPayload(rec.member_key, 'member.member_key');
    if (excludedMemberKeys.has(rec.member_key)) continue;

    let acc = map.get(rec.member_key);
    if (acc === undefined) {
      acc = {
        months: new Set(),
        firstOrderDate: rec.first_order_date ?? null,
        latestStoreCode: rec.latest_store_code ?? null,
        monthlyStores: {},
      };
      map.set(rec.member_key, acc);
    }
    for (const ym of rec.active_months) {
      assertMonthFormat(ym, 'member.active_months[]');
      acc.months.add(ym);
    }
    if (rec.monthly_stores) {
      for (const [ym, storeCode] of Object.entries(rec.monthly_stores)) {
        assertMonthFormat(ym, 'member.monthly_stores key');
        acc.monthlyStores[ym] = storeCode;
      }
    }
    if (rec.first_order_date !== undefined && rec.first_order_date !== null) {
      if (acc.firstOrderDate === null || rec.first_order_date < acc.firstOrderDate) {
        acc.firstOrderDate = rec.first_order_date;
      }
    }
    if (rec.latest_store_code !== undefined) {
      acc.latestStoreCode = rec.latest_store_code;
    }
  }

  const result: MergedMember[] = [];
  for (const [member_key, acc] of map.entries()) {
    const active_months = [...acc.months].sort();
    const lastMonth = active_months[active_months.length - 1];
    const storeFromLastMonth = lastMonth !== undefined ? acc.monthlyStores[lastMonth] : undefined;
    result.push({
      member_key,
      active_months,
      active_set: acc.months,
      first_order_date: acc.firstOrderDate,
      latest_store_code: storeFromLastMonth ?? acc.latestStoreCode,
    });
  }
  return result;
}

function resolveStartMonth(input: OriginMatrixInput, analysisMonth: YearMonth): YearMonth {
  if (input.start_mode === 'fixed') {
    if (!input.start_month) {
      throw new RecallKernelError('RECALL_INPUT_INVALID', 'fixed 起点模式必须提供 start_month');
    }
    return assertMonthFormat(input.start_month, 'start_month');
  }
  const rollingMonths = input.rolling_months ?? 24;
  if (!Number.isInteger(rollingMonths) || rollingMonths < 1) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'rolling_months 必须是正整数');
  }
  return shiftMonth(analysisMonth, -(rollingMonths - 1));
}

function toMonthOfDate(dateStr: string): YearMonth {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `first_order_date 格式不合法：${dateStr}`);
  }
  return dateStr.slice(0, 7);
}

export function buildOriginMatrix(
  input: OriginMatrixInput,
  deps: OriginMatrixDeps,
): AoEnvelope<OriginMatrixResult> {
  assertNoPiiPayload(input, 'origin_matrix_input');
  assertAllowlistedMetrics(input.requested_metrics, input.snapshot.declared_gaps);
  assertSnapshotQuality(input.snapshot);

  if (!input.analysis_months || input.analysis_months.length === 0) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'analysis_months 不能为空');
  }

  const excluded = deps.store ? deps.store.getExcludedMemberKeys() : new Set<string>();
  const mergedMembers = mergeMembersByKey(input.members, excluded);
  const storeFilter =
    input.store_codes && input.store_codes.length > 0 ? new Set(input.store_codes) : null;

  const rows: OriginMatrixRow[] = [];
  let hasDegradedRow = false;

  for (const rawAnalysisMonth of input.analysis_months) {
    const analysisMonth = assertMonthFormat(rawAnalysisMonth, 'analysis_months[]');
    const startMonth = resolveStartMonth(input, analysisMonth);

    if (analysisMonth > input.snapshot.coverage_max_month) {
      throw new RecallKernelError(
        'COVERAGE_INSUFFICIENT',
        `分析月 ${analysisMonth} 超出快照最大覆盖月 ${input.snapshot.coverage_max_month}`,
        {
          diagnostics: {
            analysis_month: analysisMonth,
            coverage_min_month: input.snapshot.coverage_min_month,
            coverage_max_month: input.snapshot.coverage_max_month,
          },
        },
      );
    }
    if (startMonth > analysisMonth) {
      throw new RecallKernelError(
        'RECALL_INPUT_INVALID',
        `统计起点 ${startMonth} 不能晚于分析月 ${analysisMonth}`,
      );
    }
    if (startMonth < input.snapshot.coverage_min_month) {
      throw new RecallKernelError(
        'COVERAGE_INSUFFICIENT',
        `统计起点 ${startMonth} 早于快照最小覆盖月 ${input.snapshot.coverage_min_month}，请调整起点`,
        {
          diagnostics: {
            requested_start_month: startMonth,
            coverage_min_month: input.snapshot.coverage_min_month,
            coverage_max_month: input.snapshot.coverage_max_month,
          },
        },
      );
    }

    const activeInT = mergedMembers.filter((m) => {
      if (!m.active_set.has(analysisMonth)) return false;
      if (storeFilter !== null && (m.latest_store_code === null || !storeFilter.has(m.latest_store_code))) {
        return false;
      }
      return true;
    });

    const assignments: OriginAssignment[] = [];
    const monthCounts = new Map<YearMonth, number>();
    let preStartCount = 0;
    let pureNewCount = 0;
    let pendingCount = 0;
    const startMonthFirstDay = `${startMonth}-01`;

    for (const member of activeInT) {
      // 检查首单日与月度活跃冲突（C02 N005）
      if (member.first_order_date !== null) {
        const firstOrderMonth = toMonthOfDate(member.first_order_date);
        const earliestActive = member.active_months[0];
        if (earliestActive !== undefined && earliestActive < firstOrderMonth) {
          throw new RecallKernelError(
            'FIRST_ORDER_CONFLICT_BLOCKED',
            `会员 ${member.member_key} 存在早于首单月的消费活跃，已阻断发布`,
            { diagnostics: { member_key: member.member_key } },
          );
        }
        // C02 N002 仅保证 [S, T-1] 可见活跃，故限定首单月 >= startMonth
        if (
          firstOrderMonth >= startMonth &&
          firstOrderMonth >= input.snapshot.coverage_min_month &&
          firstOrderMonth <= analysisMonth &&
          !member.active_set.has(firstOrderMonth)
        ) {
          throw new RecallKernelError(
            'FIRST_ORDER_CONFLICT_BLOCKED',
            `会员 ${member.member_key} 首单月在覆盖窗口内但缺少当月活跃记录，已阻断发布`,
            { diagnostics: { member_key: member.member_key, first_order_month: firstOrderMonth } },
          );
        }
      }

      // 最近月互斥归属：[S, T-1] 内取最大活跃月
      let recentPrev: YearMonth | undefined;
      for (const ym of member.active_months) {
        if (ym >= startMonth && ym < analysisMonth) {
          if (recentPrev === undefined || ym > recentPrev) {
            recentPrev = ym;
          }
        }
      }

      if (recentPrev !== undefined) {
        monthCounts.set(recentPrev, (monthCounts.get(recentPrev) ?? 0) + 1);
        assignments.push({
          member_key: member.member_key,
          origin_type: 'recent_history_month',
          origin_month: recentPrev,
          first_order_date: member.first_order_date,
        });
      } else if (member.first_order_date === null) {
        pendingCount += 1;
        hasDegradedRow = true;
        assignments.push({
          member_key: member.member_key,
          origin_type: 'pending_verification',
          first_order_date: null,
        });
      } else if (member.first_order_date >= startMonthFirstDay) {
        pureNewCount += 1;
        assignments.push({
          member_key: member.member_key,
          origin_type: 'pure_new',
          first_order_date: member.first_order_date,
        });
      } else {
        preStartCount += 1;
        assignments.push({
          member_key: member.member_key,
          origin_type: 'pre_start_history',
          first_order_date: member.first_order_date,
        });
      }
    }

    const totalMembers = activeInT.length;
    const assignedMonthSum = [...monthCounts.values()].reduce((acc, v) => acc + v, 0);
    const residual = totalMembers - assignedMonthSum - pureNewCount - pendingCount;
    if (residual < 0 || residual !== preStartCount) {
      throw new RecallKernelError(
        'NEGATIVE_RESIDUAL_BLOCKED',
        `分析月 ${analysisMonth} 行恒等式校验失败（残差 ${String(residual)}）`,
      );
    }

    // 历史月份列由近及远排列；DOA §5.2 约定：JSON sources 省略 count=0 列
    const sources: OriginSourceEntry[] = [];
    const sortedHistoryMonths = [...monthCounts.keys()].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
    for (const ym of sortedHistoryMonths) {
      const count = monthCounts.get(ym) ?? 0;
      if (count > 0) {
        sources.push({ category: ym, count, share: totalMembers > 0 ? count / totalMembers : 0 });
      }
    }
    if (preStartCount > 0) {
      sources.push({
        category: 'pre_start_history',
        count: preStartCount,
        share: totalMembers > 0 ? preStartCount / totalMembers : 0,
      });
    }
    if (pureNewCount > 0) {
      sources.push({
        category: 'pure_new',
        count: pureNewCount,
        share: totalMembers > 0 ? pureNewCount / totalMembers : 0,
      });
    }
    if (pendingCount > 0) {
      sources.push({
        category: 'pending_verification',
        count: pendingCount,
        share: totalMembers > 0 ? pendingCount / totalMembers : 0,
      });
    }

    // C13 留空规则：分析月对角及未来月份为 null，不得输出 0
    const reservedCells: Record<YearMonth, null> = { [analysisMonth]: null };
    const nextMonth = shiftMonth(analysisMonth, 1);
    if (monthDiff(nextMonth, analysisMonth) === 1) {
      reservedCells[nextMonth] = null;
    }
    for (const m of input.analysis_months) {
      if (m >= analysisMonth) {
        reservedCells[m] = null;
      }
    }

    rows.push({
      analysis_month: analysisMonth,
      start_month: startMonth,
      matrix_status: pendingCount > 0 ? 'pending_review' : 'verified',
      total_members: totalMembers,
      identity_check: 'pass',
      sources,
      assignments,
      reserved_month_cells: reservedCells,
    });
  }

  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});
  const result: OriginMatrixResult = {
    dda_contract_version: input.snapshot.dda_contract_version,
    declared_gaps: [...input.snapshot.declared_gaps],
    data_readiness: hasDegradedRow ? 'degraded' : 'full',
    rows,
  };
  assertNoPiiPayload(result, 'origin_matrix_result');
  return successEnvelope(result, traceability);
}
