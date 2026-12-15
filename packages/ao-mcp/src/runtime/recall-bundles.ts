/**
 * 老客召回试点确定性合成输入束（R2 / Issue #36）。
 *
 * 覆盖：
 * - `SNAP-SYN-RECALL-2026-11`：完整质量通过快照（覆盖 `2024-09`..`2026-11`），包含两家门店、
 *   B0–B4（含 `R=24` 归 B3 与 `R=25` 归 B4 边界）、高频高活与普通会员两档分层、
 *   临界流失预警（R=3/6/12）与异常高频候选；
 * - `SNAP-SYN-RECALL-2026-12`：次月复盘观察快照（覆盖至 `2026-12`）；
 * - `SNAP-SYN-RECALL-BAD`：质量未过负例快照（触发 `UPSTREAM_QUALITY_BLOCKED`）；
 * - 所有实体均标注 `-SYN-` 且仅含合成会员键，零真实业务数据与手机号。
 */
import { deepFreeze } from '../schemas/upstream.js';
import type {
  RecallMemberRecord,
  RecallSnapshotMeta,
  StratumReviewInput,
} from '@ao/core';

export interface RecallBundleSnapshotRecord {
  readonly snapshot: RecallSnapshotMeta;
  readonly members: readonly RecallMemberRecord[];
}

export interface RecallReviewOutcomeEntry {
  readonly store_code: string;
  readonly bucket: 'B1' | 'B2' | 'B3' | 'B4';
  readonly treatment_returned_ratio: number;
  readonly control_returned_ratio: number;
  readonly historical_p0: number;
}

export interface RecallBundleSource {
  getSnapshotBundle(snapshotId: string): RecallBundleSnapshotRecord | null;
  getReviewOutcomeRatio(
    reviewSnapshotId: string,
    storeCode: string,
    bucket: 'B1' | 'B2' | 'B3' | 'B4',
  ): RecallReviewOutcomeEntry | null;
}

function buildMonthList(startYear: number, startMonth: number, count: number): string[] {
  const out: string[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i += 1) {
    out.push(`${String(y)}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function makeSyntheticMembers(): readonly RecallMemberRecord[] {
  const members: RecallMemberRecord[] = [];
  // 2026-11 当月活跃会员（用于 L1 来源矩阵 & B0 活跃池，含 1 名纯新客、2 名近期历史月、1 名高活异常候选）
  members.push({
    member_key: 'SYN-RM-ACTIVE-001',
    active_months: ['2026-09', '2026-11'],
    first_order_date: '2026-09-15',
    latest_store_code: 'SHOP-SYN-KM-01',
    monthly_stores: { '2026-09': 'SHOP-SYN-KM-01', '2026-11': 'SHOP-SYN-KM-01' },
    reachable: true,
  });
  members.push({
    member_key: 'SYN-RM-ACTIVE-002',
    active_months: ['2026-10', '2026-11'],
    first_order_date: '2025-04-01',
    latest_store_code: 'SHOP-SYN-KM-01',
    monthly_stores: { '2026-10': 'SHOP-SYN-KM-01', '2026-11': 'SHOP-SYN-KM-01' },
    reachable: true,
  });
  members.push({
    member_key: 'SYN-RM-ACTIVE-003',
    active_months: ['2026-10'],
    first_order_date: '2026-10-05',
    latest_store_code: 'SHOP-SYN-KM-01',
    monthly_stores: { '2026-10': 'SHOP-SYN-KM-01' },
    reachable: true,
  });
  // 高频高活候选（最近 12 月活跃 11 个月 >= DKA 默认阈值 11）
  members.push({
    member_key: 'SYN-RM-ANOMALY-001',
    active_months: buildMonthList(2025, 12, 11),
    first_order_date: '2025-01-10',
    latest_store_code: 'SHOP-SYN-KM-01',
    reachable: true,
  });

  // B1（R=4..6，含 R=6 临界预警）
  for (let i = 1; i <= 5; i += 1) {
    members.push({
      member_key: `SYN-RM-KM-B1-${String(i).padStart(2, '0')}`,
      active_months: i === 1 ? ['2026-05'] : ['2026-06'],
      first_order_date: '2025-02-01',
      latest_store_code: 'SHOP-SYN-KM-01',
      reachable: true,
    });
  }

  // SHOP-SYN-KM-01 B2（R=7..12，10 名可触达，便于 80/20 对照拆分 8 实验 + 2 对照）
  for (let i = 1; i <= 10; i += 1) {
    const activeMonths =
      i <= 2
        ? ['2025-11'] // R=12 临界预警
        : i <= 6
          ? ['2026-02'] // R=9
          : ['2026-03']; // R=8
    members.push({
      member_key: `SYN-RM-KM-B2-${String(i).padStart(2, '0')}`,
      active_months: activeMonths,
      first_order_date: '2024-11-01',
      latest_store_code: 'SHOP-SYN-KM-01',
      reachable: true,
    });
  }

  // SHOP-SYN-CD-02 B3（含 R=24 -> 2024-11 边界）+ B4（R=25 -> 2024-10 边界）
  for (let i = 1; i <= 6; i += 1) {
    members.push({
      member_key: `SYN-RM-CD-B3-${String(i).padStart(2, '0')}`,
      active_months: i === 1 ? ['2024-11'] : ['2025-05'], // R=24 与 R=18，均归 B3
      first_order_date: '2024-09-01',
      latest_store_code: 'SHOP-SYN-CD-02',
      reachable: true,
    });
  }
  members.push({
    member_key: 'SYN-RM-CD-B4-01',
    active_months: ['2024-10'], // R=25 归 B4
    first_order_date: '2024-09-01',
    latest_store_code: 'SHOP-SYN-CD-02',
    reachable: true,
  });

  // B0 临界预警样本（R=3 -> 2026-08）
  members.push({
    member_key: 'SYN-RM-KM-B0-CRIT',
    active_months: ['2026-08'],
    first_order_date: '2025-03-01',
    latest_store_code: 'SHOP-SYN-KM-01',
    reachable: true,
  });

  return deepFreeze(members);
}

const SYNTHETIC_MEMBERS = makeSyntheticMembers();

const SNAPSHOTS: Readonly<Record<string, RecallBundleSnapshotRecord>> = deepFreeze({
  'SNAP-SYN-RECALL-2026-11': {
    snapshot: {
      snapshot_id: 'SNAP-SYN-RECALL-2026-11',
      published: true,
      quality_passed: true,
      coverage_min_month: '2024-09',
      coverage_max_month: '2026-11',
      dda_contract_version: '1.1.0',
      declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
      phone_anomaly_rate: 0.01,
      baseline_anomaly_rate: 0.01,
    },
    members: SYNTHETIC_MEMBERS,
  },
  'SNAP-SYN-RECALL-2026-12': {
    snapshot: {
      snapshot_id: 'SNAP-SYN-RECALL-2026-12',
      published: true,
      quality_passed: true,
      coverage_min_month: '2024-09',
      coverage_max_month: '2026-12',
      dda_contract_version: '1.1.0',
      declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
      phone_anomaly_rate: 0.01,
      baseline_anomaly_rate: 0.01,
    },
    members: SYNTHETIC_MEMBERS,
  },
  'SNAP-SYN-RECALL-BAD': {
    snapshot: {
      snapshot_id: 'SNAP-SYN-RECALL-BAD',
      published: false,
      quality_passed: false,
      coverage_min_month: '2024-09',
      coverage_max_month: '2026-11',
      dda_contract_version: '1.1.0',
      declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
      phone_anomaly_rate: 0.12,
      baseline_anomaly_rate: 0.01,
    },
    members: [],
  },
});

export function createSyntheticRecallBundleSource(): RecallBundleSource {
  return {
    getSnapshotBundle(snapshotId: string): RecallBundleSnapshotRecord | null {
      return SNAPSHOTS[snapshotId] ?? null;
    },
    getReviewOutcomeRatio(
      reviewSnapshotId: string,
      storeCode: string,
      bucket: 'B1' | 'B2' | 'B3' | 'B4',
    ): RecallReviewOutcomeEntry | null {
      if (!(reviewSnapshotId in SNAPSHOTS)) return null;
      const baseByBucket: Record<'B1' | 'B2' | 'B3' | 'B4', RecallReviewOutcomeEntry> = {
        B1: {
          store_code: storeCode,
          bucket: 'B1',
          treatment_returned_ratio: 0.25,
          control_returned_ratio: 0.12,
          historical_p0: 0.12,
        },
        B2: {
          store_code: storeCode,
          bucket: 'B2',
          treatment_returned_ratio: 0.25,
          control_returned_ratio: 0.0,
          historical_p0: 0.1,
        },
        B3: {
          store_code: storeCode,
          bucket: 'B3',
          treatment_returned_ratio: 0.2,
          control_returned_ratio: 0.0,
          historical_p0: 0.08,
        },
        B4: {
          store_code: storeCode,
          bucket: 'B4',
          treatment_returned_ratio: 0.1,
          control_returned_ratio: 0.0,
          historical_p0: 0.05,
        },
      };
      return baseByBucket[bucket];
    },
  };
}

export function buildStrataOutcomesForReview(
  strata: readonly { readonly store_code: string; readonly bucket: 'B1' | 'B2' | 'B3' | 'B4'; readonly treatment_count: number; readonly control_count: number }[],
  reviewSnapshotId: string,
  bundleSource: RecallBundleSource,
): readonly StratumReviewInput[] {
  return strata.map((s) => {
    const outcome = bundleSource.getReviewOutcomeRatio(reviewSnapshotId, s.store_code, s.bucket);
    const tRatio = outcome?.treatment_returned_ratio ?? 0.2;
    const cRatio = outcome?.control_returned_ratio ?? 0.05;
    return {
      store_code: s.store_code,
      bucket: s.bucket,
      treatment_count: s.treatment_count,
      control_count: s.control_count,
      treatment_returned: Math.min(s.treatment_count, Math.round(s.treatment_count * tRatio)),
      control_returned: Math.min(s.control_count, Math.round(s.control_count * cRatio)),
      historical_p0: outcome?.historical_p0 ?? 0.1,
    };
  });
}
