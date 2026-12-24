/**
 * 确定性自包含 HTML 经营报告渲染器（Issue #57 · docs/engineering-workflow.md §5.2）。
 *
 * 设计红线：
 * - 单文件自包含 HTML（内联 CSS + 内联 SVG 图表），零 `<script>`、零外部 CDN/字体/图片请求；
 * - 严格遵守克制 UI 规范：80%+ 中性灰白 + 唯一品牌色 `#6D28D9` + 2 状态色 `#15803D` / `#B91C1C`，
 *   全页仅 4 种字号（12 / 14 / 16 / 18px）与 3 种字重（400 / 500 / 700），零渐变/投影/动效/装饰 emoji；
 * - 主体 100% 运营白话（结论与行动建议前置）；所有技术溯源字段统一收进底部默认折叠 `<details class="tech-details">`；
 * - 所有动态文本一律经过 `escapeHtml` 实体转义，防 XSS / 标签注入。
 */
import type {
  DormantBucketSummary,
  RecallBucket,
  ReviewBatchData,
  StoredBatchRecord,
} from '@ao/core';

const BUCKET_PLAIN_LABELS: Readonly<Record<RecallBucket, string>> = {
  B0: '近 3 个月活跃',
  B1: '4–6 个月预警',
  B2: '7–12 个月浅沉睡',
  B3: '13–24 个月深沉睡',
  B4: '2 年以上超长沉默',
};

const REPORT_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #F8FAFC;
    color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    font-size: 14px;
    font-weight: 400;
    line-height: 1.5;
  }
  .page {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .topbar {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .brand-head { display: flex; flex-direction: column; gap: 4px; }
  .page-title { margin: 0; font-size: 18px; font-weight: 700; color: #0F172A; }
  .sub-title { margin: 0; font-size: 12px; font-weight: 400; color: #475569; }
  .card {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .call-card { background: #F5F3FF; border: 1px solid #DDD6FE; }
  .call-card-ok { background: #F0FDF4; border: 1px solid #BBF7D0; }
  .notice-warn {
    background: #FEF2F2;
    border: 1px solid #FECACA;
    border-radius: 6px;
    padding: 12px;
    font-size: 14px;
    color: #0F172A;
  }
  .notice-info {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 12px;
    font-size: 14px;
    color: #475569;
  }
  .sec-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .sec-title { margin: 0; font-size: 16px; font-weight: 700; color: #0F172A; }
  .badge {
    display: inline-block;
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
  }
  .tone-brand { background: #F5F3FF; color: #6D28D9; border: 1px solid #DDD6FE; }
  .tone-ok { background: #F0FDF4; color: #15803D; border: 1px solid #BBF7D0; }
  .tone-neutral { background: #F1F5F9; color: #475569; border: 1px solid #E2E8F0; }
  .tone-danger { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
  .lead-text { margin: 0; font-size: 14px; font-weight: 500; color: #0F172A; }
  .body-copy, .plain-list { margin: 0; font-size: 14px; font-weight: 400; color: #0F172A; }
  .plain-list { padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
  }
  .kpi-box {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .k-label { font-size: 12px; font-weight: 500; color: #475569; }
  .k-val { font-size: 18px; font-weight: 700; color: #0F172A; }
  .k-sub { font-size: 12px; font-weight: 400; color: #475569; }
  .chart-wrap {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .legend-row { display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px; color: #475569; }
  .legend-item { display: inline-flex; align-items: center; gap: 8px; }
  .swatch { display: inline-block; width: 12px; height: 12px; border-radius: 2px; }
  .swatch-brand { background: #6D28D9; }
  .swatch-neutral { background: #94A3B8; }
  .table-scroll { width: 100%; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { padding: 8px 12px; border-bottom: 1px solid #E2E8F0; text-align: left; vertical-align: top; }
  th { background: #F8FAFC; font-size: 12px; font-weight: 500; color: #475569; white-space: nowrap; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .store-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .store-card {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .store-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .store-name { font-size: 14px; font-weight: 700; color: #0F172A; }
  .store-kpi { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .store-kpi > div {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 4px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .k-val-md { font-size: 16px; font-weight: 700; color: #0F172A; }
  .tech-details { border: 1px solid #E2E8F0; border-radius: 6px; padding: 8px 12px; background: #F8FAFC; }
  .tech-details summary { cursor: pointer; font-size: 12px; font-weight: 500; color: #475569; }
  .tech-grid { margin-top: 8px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
  .mono {
    margin: 4px 0 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    color: #475569;
    overflow-wrap: anywhere;
  }
  @media print {
    body { background: #FFFFFF; }
  }
`;

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtInt(n: number): string {
  return n.toLocaleString('en-US');
}

function fmtPct(ratio: number | null, digits = 1): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function wrapReportDocument(title: string, headerTitle: string, subtitle: string, badgeHtml: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<main class="page">
  <header class="topbar">
    <div class="brand-head">
      <h1 class="page-title">${escapeHtml(headerTitle)}</h1>
      <p class="sub-title">${escapeHtml(subtitle)}</p>
    </div>
    ${badgeHtml}
  </header>
  ${bodyHtml}
</main>
</body>
</html>
`;
}

export interface DiagnosisCriticalStoreItem {
  readonly store_code: string | null;
  readonly r_months: number;
  readonly current_bucket: RecallBucket;
  readonly next_bucket: RecallBucket;
  readonly member_count: number;
}

export interface RenderDiagnosisReportInput {
  readonly report_id: string;
  readonly snapshot_id: string;
  readonly stat_month: string;
  readonly start_month: string;
  readonly scope_label: string;
  readonly store_count: number | null;
  readonly unmatched_geo_store_count: number;
  readonly active_total_members: number;
  readonly pure_new_count: number;
  readonly returning_old_count: number;
  readonly pending_origin_count: number;
  readonly pool_total_members: number;
  readonly pool_pending_review_count: number;
  readonly tier_counts: Readonly<{ readonly high_freq_active: number; readonly other_member: number }>;
  readonly pools: readonly DormantBucketSummary[];
  readonly critical_warning_summary: readonly DiagnosisCriticalStoreItem[];
  readonly verification_only?: boolean;
  readonly identity_gap?: { readonly policy_id: string; readonly policy_sha256: string };
  readonly anomaly_total_candidates: number | null;
  readonly anomaly_threshold: number | null;
  readonly dda_contract_version: string;
  readonly snapshot_contract_version?: string | null;
  readonly processing_version?: string | null;
  readonly doa_contract_version: string;
  readonly doa_shacl_validated: boolean;
  readonly doa_shacl_source: string;
  readonly data_readiness: string;
  readonly snapshot_basis_disclosure?: string;
  readonly report_trace_digest?: string;
}

export interface DiagnosisPlainConclusions {
  readonly badge_text: string;
  readonly headline_summary: string;
  readonly action_suggestions: readonly string[];
}

export function buildDiagnosisPlainConclusions(input: RenderDiagnosisReportInput): DiagnosisPlainConclusions {
  const activeTotal = input.active_total_members;
  if (input.verification_only) {
    const pending = input.pending_origin_count > 0 || input.pool_pending_review_count > 0;
    return {
      badge_text: '仅供本机验收',
      headline_summary: `${input.stat_month} 活跃会员 ${fmtInt(activeTotal)} 人，来源待核 ${fmtInt(input.pending_origin_count)} 人。会员存量 ${fmtInt(input.pool_total_members)} 人，存量待核 ${fmtInt(input.pool_pending_review_count)} 人。`,
      action_suggestions: [
        `来源按 ${input.start_month} 起的可见活跃月份核算，结论只适用于该窗口。`,
        ...(input.identity_gap ? ['少量会员未匹配到首单月记录。已保留当月活跃人数，有历史活跃记录的按最近一次归属，其余单列待核。'] : []),
        pending || input.data_readiness !== 'full'
          ? '先核实待核记录和历史覆盖。两项待核分别统计，不合并计数。'
          : '请复核统计范围和分段合计。此报告不用于触达决策。',
      ],
    };
  }
  const oldShareText = activeTotal > 0 ? `${((input.returning_old_count / activeTotal) * 100).toFixed(1)}%` : '0.0%';

  const b1 = input.pools.find((p) => p.bucket === 'B1')?.current_pool_count ?? 0;
  const b2 = input.pools.find((p) => p.bucket === 'B2')?.current_pool_count ?? 0;
  const b3 = input.pools.find((p) => p.bucket === 'B3')?.current_pool_count ?? 0;
  const b4 = input.pools.find((p) => p.bucket === 'B4')?.current_pool_count ?? 0;
  const deepCount = b2 + b3;
  const totalCritical = input.critical_warning_summary.reduce((acc, w) => acc + w.member_count, 0);

  const byStoreCrit = new Map<string, number>();
  for (const w of input.critical_warning_summary) {
    const sc = w.store_code ?? '未归属门店';
    byStoreCrit.set(sc, (byStoreCrit.get(sc) ?? 0) + w.member_count);
  }
  const topStores = [...byStoreCrit.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2);

  const dormantTotal = b1 + b2 + b3 + b4;
  const dominantDormantLabel =
    deepCount >= dormantTotal * 0.5 && deepCount > 0
      ? '超过半数沉睡客集中在 7–24 个月未消费区间'
      : `待唤醒沉睡会员共 ${fmtInt(dormantTotal)} 人（含 4–6 个月预警 ${fmtInt(b1)} 人）`;

  const headlineSummary =
    activeTotal === 0
      ? `${input.stat_month} 统计周期内暂无消费活跃会员；总会员盘子共 ${fmtInt(input.pool_total_members)} 人，其中待唤醒沉睡存量 ${fmtInt(dormantTotal)} 人。`
      : `${input.stat_month} 月共有 ${fmtInt(activeTotal)} 人到店消费，其中历史回流老客占 ${oldShareText}（${fmtInt(input.returning_old_count)} 人），首次消费新客 ${fmtInt(input.pure_new_count)} 人；${dominantDormantLabel}。`;

  const suggestions: string[] = [];
  if (topStores.length > 0 && totalCritical > 0) {
    const storeText = topStores.map(([sc, cnt]) => `${sc}（${fmtInt(cnt)} 人次）`).join('、');
    suggestions.push(
      `优先防流失：先针对临界预警人数最多的门店（${storeText}）发起「4–12 个月挽留」小范围触达试跑。`,
    );
  } else {
    suggestions.push('当前高频核心客暂无集中跨桶预警，可围绕 4–12 个月浅沉睡人群按门店节奏常规触达。');
  }
  if (b3 > 0) {
    suggestions.push(
      `唤醒深沉睡：13–24 个月深沉睡共有 ${fmtInt(b3)} 人，建议单独分组配券并在发单时按 20% 留出对比观察组验证真实增量。`,
    );
  }
  if (input.unmatched_geo_store_count > 0) {
    suggestions.push(
      `范围核对提示：快照内另有部分门店暂未关联到标准省市标签，如手上有明确门店清单，可在派单前发我逐一核对。`,
    );
  }

  const badgeText =
    activeTotal > 0 && input.returning_old_count >= input.pure_new_count
      ? '老客复购支撑显著 · 建议聚焦沉睡唤醒'
      : '新老客并行驱动 · 建议做好挽留与分层测试';

  return {
    badge_text: badgeText,
    headline_summary: headlineSummary,
    action_suggestions: suggestions,
  };
}

export function renderDiagnosisReportHtml(input: RenderDiagnosisReportInput): string {
  const conclusions = buildDiagnosisPlainConclusions(input);
  const activeTotal = input.active_total_members;
  const oldPct = activeTotal > 0 ? (input.returning_old_count / activeTotal) * 100 : 0;
  const newPct = activeTotal > 0 ? (input.pure_new_count / activeTotal) * 100 : 0;

  const showOriginCounts = input.verification_only &&
    (activeTotal === 0 || input.pending_origin_count > 0 || oldPct === 0 || newPct === 0);
  const shareLabel = (pct: number) => input.verification_only
    ? (activeTotal ? `占当月活跃人数 ${pct.toFixed(1)}%` : '无可用分母')
    : `占当月消费 ${pct.toFixed(1)}%`;

  const oldBarWidth = activeTotal > 0 ? Math.max(0, Math.min(596, Math.round((input.returning_old_count / activeTotal) * 596))) : 298;
  const newBarStart = oldBarWidth + 4;
  const newBarWidth = Math.max(0, 600 - newBarStart);

  const maxPool = Math.max(1, ...input.pools.map((p) => p.current_pool_count));
  const bucketOrder: readonly RecallBucket[] = ['B0', 'B1', 'B2', 'B3', 'B4'];
  const poolByBucket = new Map(input.pools.map((p) => [p.bucket, p]));

  const barRowsSvg = bucketOrder
    .map((bucket, idx) => {
      const pool = poolByBucket.get(bucket);
      const count = pool?.current_pool_count ?? 0;
      const rateText = pool?.recall_rate === null || pool?.recall_rate === undefined ? '暂无上期基线' : `本月回流率 ${fmtPct(pool.recall_rate, 1)}`;
      const barW = count > 0 ? Math.max(6, Math.round((count / maxPool) * 280)) : 2;
      const fill = bucket === 'B0' ? '#94A3B8' : bucket === 'B4' ? '#CBD5E1' : '#6D28D9';
      const yLabel = 22 + idx * 34;
      const yRect = 10 + idx * 34;
      const yVal = 23 + idx * 34;
      return `
        <text x="0" y="${String(yLabel)}" font-size="12" fill="#0F172A">${escapeHtml(BUCKET_PLAIN_LABELS[bucket])}</text>
        <rect x="132" y="${String(yRect)}" width="${String(barW)}" height="18" rx="3" fill="${fill}" />
        <text x="${String(142 + barW)}" y="${String(yVal)}" font-size="12" fill="#475569">${escapeHtml(`${fmtInt(count)} 人 · ${rateText}`)}</text>`;
    })
    .join('');

  const storeAgg = new Map<string, { total: number; details: string[] }>();
  for (const w of input.critical_warning_summary) {
    const sc = w.store_code ?? '未归属门店';
    const cur = storeAgg.get(sc) ?? { total: 0, details: [] };
    cur.total += w.member_count;
    cur.details.push(`满 ${String(w.r_months)} 个月未购（${fmtInt(w.member_count)} 人）`);
    storeAgg.set(sc, cur);
  }
  const criticalRows = [...storeAgg.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .slice(0, 15);

  const totalCritical = input.critical_warning_summary.reduce((acc, w) => acc + w.member_count, 0);
  const scopePart = input.store_count !== null ? `${input.scope_label} · ${String(input.store_count)} 家门店` : input.scope_label;
  const subtitle = `${scopePart} · 统计月份 ${input.stat_month}`;

  const bodyHtml = `
  ${input.snapshot_basis_disclosure ? `<div class="notice-info"><strong>统计口径说明</strong>：${escapeHtml(input.snapshot_basis_disclosure)}</div>` : ''}
  <article class="card call-card">
    <div class="sec-head">
      <h2 class="sec-title">一句话结论与行动建议</h2>
      <span class="badge tone-brand">${escapeHtml(conclusions.badge_text)}</span>
    </div>
    <p class="lead-text">${escapeHtml(conclusions.headline_summary)}</p>
    <ul class="plain-list">
      ${conclusions.action_suggestions.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
    </ul>
  </article>

  <article class="card">
    <h2 class="sec-title">本月客群概览（${escapeHtml(input.stat_month)}）</h2>
    <div class="kpi-grid">
      <div class="kpi-box">
        <span class="k-label">本月消费活跃总人数</span>
        <strong class="k-val">${fmtInt(activeTotal)} 人</strong>
        <span class="k-sub">${escapeHtml(scopePart)}</span>
      </div>
      <div class="kpi-box">
        <span class="k-label">历史回流老客</span>
        <strong class="k-val">${fmtInt(input.returning_old_count)} 人</strong>
        <span class="k-sub">${shareLabel(oldPct)}</span>
      </div>
      <div class="kpi-box">
        <span class="k-label">首次消费新客</span>
        <strong class="k-val">${fmtInt(input.pure_new_count)} 人</strong>
        <span class="k-sub">${shareLabel(newPct)}</span>
      </div>
      <div class="kpi-box">
        <span class="k-label">门店可分析总会员盘子</span>
        <strong class="k-val">${fmtInt(input.pool_total_members)} 人</strong>
        <span class="k-sub">高频核心客 ${fmtInt(input.tier_counts.high_freq_active)} 人 · 普通会员 ${fmtInt(input.tier_counts.other_member)} 人</span>
      </div>
    </div>
    <div class="chart-wrap">
      <span class="k-label">本月消费来源构成</span>
      ${showOriginCounts
        ? `<p class="k-sub">${activeTotal === 0
          ? '当月无活跃会员，不计算占比'
          : `历史回流老客 ${fmtInt(input.returning_old_count)} 人 · 首次消费新客 ${fmtInt(input.pure_new_count)} 人 · 来源待核 ${fmtInt(input.pending_origin_count)} 人`}</p>`
        : `<svg viewBox="0 0 600 44" width="100%" height="44" role="img" aria-label="历史回流老客与首次消费新客占比图">
        <rect x="0" y="6" width="${String(oldBarWidth)}" height="24" rx="4" fill="#6D28D9" />
        <rect x="${String(newBarStart)}" y="6" width="${String(newBarWidth)}" height="24" rx="4" fill="#CBD5E1" />
        <text x="10" y="22" font-size="12" font-weight="500" fill="#FFFFFF">${escapeHtml(`历史回流老客 ${oldPct.toFixed(1)}%`)}</text>
        <text x="${String(Math.min(460, newBarStart + 8))}" y="22" font-size="12" font-weight="500" fill="#0F172A">${escapeHtml(`新客 ${newPct.toFixed(1)}%`)}</text>
      </svg>`}
    </div>
  </article>

  <article class="card">
    <div class="sec-head">
      <h2 class="sec-title">沉睡存量结构与自然回流率</h2>
      <span class="badge tone-neutral">按最近一次消费距今月数划分</span>
    </div>
    <div class="chart-wrap">
      <svg viewBox="0 0 660 185" width="100%" height="185" role="img" aria-label="五个沉睡档位人数分布图">
        ${barRowsSvg}
      </svg>
    </div>
  </article>

  <article class="card">
    <div class="sec-head">
      <h2 class="sec-title">重点防流失关注门店（高频核心客临近滑桶）</h2>
      <span class="badge tone-neutral">共 ${fmtInt(totalCritical)} 人次需优先关注</span>
    </div>
    ${
      criticalRows.length > 0
        ? `<div class="table-scroll">
      <table>
        <thead>
          <tr><th>门店</th><th class="num">临界预警人次</th><th>分布明细</th></tr>
        </thead>
        <tbody>
          ${criticalRows
            .map(
              ([sc, info]) =>
                `<tr><td>${escapeHtml(sc)}</td><td class="num">${fmtInt(info.total)} 人次</td><td>${escapeHtml(info.details.join(' · '))}</td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`
        : '<p class="notice-info">当前范围内暂无高频核心客临近跨桶预警。</p>'
    }
    ${
      input.unmatched_geo_store_count > 0 && input.verification_only
        ? '<div class="notice-info">部分历史门店缺少标准省市标签，请核实覆盖范围。</div>'
        : input.unmatched_geo_store_count > 0
        ? '<div class="notice-info"><strong>覆盖范围提醒</strong>：当前快照内仍有部分历史门店暂未关联到标准省市标签；如果您手上有明确的门店清单，欢迎在发起派单前提供核对，避免遗漏。</div>'
        : ''
    }
    <details class="tech-details">
      <summary>查看技术溯源与校验口径（研发/审计用）</summary>
      <div class="tech-grid">
        <div><span class="k-label">数据快照与起点</span><p class="mono">${escapeHtml(input.snapshot_id)} · 矩阵起点 ${escapeHtml(input.start_month)} · data_readiness=${escapeHtml(input.data_readiness)}</p></div>
        <div><span class="k-label">恒等式核对</span><p class="mono">五桶合计 + pending_review_count(${String(input.pool_pending_review_count)}) = total_members(${String(input.pool_total_members)}) · 来源待核 ${String(input.pending_origin_count)}</p></div>
        ${input.identity_gap ? `<div><span class="k-label">身份断档裁决</span><p class="mono">${escapeHtml(input.identity_gap.policy_id)} · ${escapeHtml(input.identity_gap.policy_sha256)}</p></div>` : ''}
        <div><span class="k-label">异常观察与本体门禁</span><p class="mono">${input.anomaly_total_candidates === null || input.anomaly_threshold === null
          ? '高频异常候选未查询（仅做月度汇总核验）'
          : `高频异常候选 ${String(input.anomaly_total_candidates)}（阈值 ${String(input.anomaly_threshold)}，保守不剔除）`}· DOA SHACL validated=${String(input.doa_shacl_validated)} (${escapeHtml(input.doa_shacl_source)} / ${escapeHtml(input.doa_contract_version)})</p></div>
        <div><span class="k-label">契约与能力边界</span><p class="mono">DDA 消费 ${escapeHtml(input.dda_contract_version)}${input.snapshot_contract_version ? ` · 快照发布 ${escapeHtml(input.snapshot_contract_version)} · 加工 ${escapeHtml(input.processing_version ?? '—')}` : ''} · 不含逐笔交易金额、退款与核销流水，不估算销售金额或 ROI</p></div>
        ${input.snapshot_basis_disclosure ? `<div><span class="k-label">快照统计口径</span><p class="mono">${escapeHtml(input.snapshot_basis_disclosure)}</p></div>` : ''}
        ${input.report_trace_digest ? `<div><span class="k-label">内部查询指纹（仅供追溯）</span><p class="mono">${escapeHtml(input.report_trace_digest)}</p></div>` : ''}
      </div>
    </details>
  </article>`;

  return wrapReportDocument(
    `老客召回门店诊断报告 · ${input.stat_month}`,
    '老客召回门店经营诊断报告',
    subtitle,
    `<span class="badge tone-brand">${escapeHtml(input.stat_month)} 诊断快照</span>`,
    bodyHtml,
  );
}

export interface RenderBatchPlanReportInput {
  readonly batch: StoredBatchRecord;
  readonly approver_id: string;
  readonly decided_at: string;
  readonly upstream_label: string;
  readonly dda_contract_version: string;
  readonly doa_contract_version: string;
  readonly doa_shacl_validated: boolean;
  readonly doa_shacl_source: string;
  readonly export_requests: readonly { readonly rc_code: string; readonly store_code: string; readonly treatment_count: number; readonly sha256: string }[];
}

export function renderBatchPlanReportHtml(input: RenderBatchPlanReportInput): string {
  const { batch } = input;
  const totalTreatment = batch.treatment_member_keys.length;
  const totalControl = batch.control_member_keys.length;
  const totalEligible = totalTreatment + totalControl;
  const holdoutShareText = totalEligible > 0 ? `${((totalControl / totalEligible) * 100).toFixed(2)}%` : `${(batch.holdout_ratio * 100).toFixed(0)}%`;

  const byStore = new Map<
    string,
    {
      rc_code: string;
      treatment: number;
      control: number;
      strata: { bucket: RecallBucket; treatment_count: number; control_count: number; no_lift: boolean }[];
    }
  >();
  const rcByStore = new Map(batch.work_orders.map((w) => [w.store_code, w.code]));

  for (const s of batch.strata) {
    let entry = byStore.get(s.store_code);
    if (entry === undefined) {
      entry = {
        rc_code: rcByStore.get(s.store_code) ?? '待生成',
        treatment: 0,
        control: 0,
        strata: [],
      };
      byStore.set(s.store_code, entry);
    }
    entry.treatment += s.treatment_count;
    entry.control += s.control_count;
    entry.strata.push({
      bucket: s.bucket,
      treatment_count: s.treatment_count,
      control_count: s.control_count,
      no_lift: s.no_lift,
    });
    byStore.set(s.store_code, entry);
  }

  const isDailyOperationalList = batch.traceability.daily_binding !== undefined;
  const treatmentLabel = isDailyOperationalList ? '实验组运营名单' : '计划触达';
  const treatmentKpiLabel = isDailyOperationalList ? '实验组运营名单人数' : '计划触达人数';
  const storeCardsHtml = [...byStore.entries()]
    .map(([storeCode, info]) => {
      const rows = info.strata
        .map(
          (st) =>
            `<tr><td>${escapeHtml(BUCKET_PLAIN_LABELS[st.bucket])}</td><td class="num">${fmtInt(st.treatment_count)}</td><td class="num">${fmtInt(st.control_count)}</td></tr>`,
        )
        .join('');
      const hasLow = info.strata.some((s) => s.no_lift);
      return `<div class="store-card">
        <div class="store-head">
          <span class="store-name">${escapeHtml(storeCode)}</span>
          <span class="badge tone-brand">${escapeHtml(info.rc_code)}</span>
        </div>
        <div class="store-kpi">
          <div><span class="k-label">${treatmentLabel}</span><strong class="k-val-md">${fmtInt(info.treatment)} 人</strong></div>
          <div><span class="k-label">对比观察组</span><strong class="k-val-md">${fmtInt(info.control)} 人</strong></div>
        </div>
        <div class="table-scroll">
          <table>
            <thead><tr><th>沉睡档位</th><th class="num">${treatmentLabel}</th><th class="num">对比观察</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${hasLow ? '<p class="k-sub">部分分层人数较少（不足 5 人），次月仅作观察参考。</p>' : ''}
      </div>`;
    })
    .join('');

  const bodyHtml = `
  <article class="card call-card">
    <div class="sec-head">
      <h2 class="sec-title">一句话方案结论与下一步</h2>
      <span class="badge tone-ok">已由本机账户人工确认签核</span>
    </div>
    <p class="lead-text">${isDailyOperationalList
      ? `本次共圈选业务入选候选会员 ${fmtInt(totalEligible)} 人，覆盖 ${String(byStore.size)} 家门店：已按规范留出 ${holdoutShareText}（${fmtInt(totalControl)} 人）作为对比观察组不导出，其余 ${fmtInt(totalTreatment)} 人进入实验组运营候选名单。`
      : `本次共圈选合规待召回会员 ${fmtInt(totalEligible)} 人，覆盖 ${String(byStore.size)} 家门店：已按规范留出 ${holdoutShareText}（${fmtInt(totalControl)} 人）作为对比观察组不触达，其余 ${fmtInt(totalTreatment)} 人进入正式触达名单。`}</p>
    <p class="body-copy">${isDailyOperationalList
      ? '下一步：请将私下交付的实验组运营候选名单交由运营人员自行决定是否及如何触达。本名单未核验会员触达许可，不能据此声称已核准触达，导出人数不等同于实际触达人数；AO 与 Agent 不具备触达能力。待下月新数据到达后，可按同版快照生成次月复盘效果报告。'
      : '下一步：请使用受控导出目录内的门店请求文件交由离线工具还原外呼名单；待下月新数据到达后，可一键生成次月复盘效果报告。'}</p>
  </article>

  <article class="card">
    <h2 class="sec-title">方案总览</h2>
    <div class="kpi-grid">
      <div class="kpi-box">
        <span class="k-label">${treatmentKpiLabel}</span>
        <strong class="k-val">${fmtInt(totalTreatment)} 人</strong>
        <span class="k-sub">${isDailyOperationalList ? '占业务入选总人数' : '占合规总人数'} ${totalEligible > 0 ? ((totalTreatment / totalEligible) * 100).toFixed(2) : '0.00'}%</span>
      </div>
      <div class="kpi-box">
        <span class="k-label">${isDailyOperationalList ? '对照组（不导出）' : '对比观察组（不触达）'}</span>
        <strong class="k-val">${fmtInt(totalControl)} 人</strong>
        <span class="k-sub">占 ${holdoutShareText}（满足 ≥ ${(batch.holdout_ratio * 100).toFixed(0)}% 要求）</span>
      </div>
      <div class="kpi-box">
        <span class="k-label">生成门店工单</span>
        <strong class="k-val">${String(batch.work_orders.length)} 张</strong>
        <span class="k-sub">${escapeHtml(input.upstream_label)}</span>
      </div>
    </div>
    <div class="notice-info">
      ${isDailyOperationalList
        ? '<strong>为什么要留出对照组？</strong> 对照组名单严禁进入任何运营名单导出文件，仅用于在次月按发单时的锁定分组对比“实验组与对照组次月回流率差异”。本名单未核验会员触达许可，缺少实际触达记录时不能将名单交付等同于实际触达。'
        : '<strong>为什么要留出对比观察组？</strong> 观察组名单不会进入任何外呼或发券导出文件，仅用于在次月对比“有触达 vs 无触达”的真实回流差异，判断活动是否真正带来新增回流。'}
    </div>
  </article>

  <article class="card">
    <h2 class="sec-title">各门店工单与名额明细</h2>
    <div class="store-grid">${storeCardsHtml}</div>
    <details class="tech-details">
      <summary>查看技术溯源与校验口径（研发/审计用）</summary>
      <div class="tech-grid">
        <div><span class="k-label">批次与运行编号</span><p class="mono">${escapeHtml(batch.batch_id)} / ${escapeHtml(batch.run_id)}</p></div>
        <div><span class="k-label">快照与审批留痕</span><p class="mono">${escapeHtml(batch.snapshot_id)}（${escapeHtml(batch.stat_month)}）· 签核人 ${escapeHtml(input.approver_id)} @ ${escapeHtml(input.decided_at)}</p></div>
        <div><span class="k-label">摘要指纹</span><p class="mono">params=${escapeHtml(batch.params_digest)} / summary=${escapeHtml(batch.summary_digest)}</p></div>
        <div><span class="k-label">契约与门禁</span><p class="mono">DDA ${escapeHtml(input.dda_contract_version)} / DOA ${escapeHtml(input.doa_contract_version)} (validated=${String(input.doa_shacl_validated)}, ${escapeHtml(input.doa_shacl_source)}) · 导出 ${String(input.export_requests.length)} 份签名请求</p></div>
      </div>
    </details>
  </article>`;

  return wrapReportDocument(
    `老客召回派单方案报告 · ${batch.batch_id}`,
    '老客召回派单方案报告',
    `批次 ${batch.batch_id} · 统计月份 ${batch.stat_month} · 覆盖 ${String(byStore.size)} 家门店`,
    `<span class="badge tone-ok">已签核可执行</span>`,
    bodyHtml,
  );
}

export interface RenderReviewOutcomeReportInput {
  readonly batch: StoredBatchRecord;
  readonly reviewData: ReviewBatchData;
  readonly dda_contract_version: string;
  readonly doa_contract_version: string;
  readonly doa_shacl_validated: boolean;
  readonly doa_shacl_source: string;
}

export function renderReviewOutcomeReportHtml(input: RenderReviewOutcomeReportInput): string {
  const { batch, reviewData } = input;
  const isDailyOperationalList = batch.traceability.daily_binding !== undefined;
  const isDecisionGradeTier = (s: ReviewBatchData['strata'][number]) =>
    s.sample_tier !== 'exploratory' &&
    s.sample_tier !== 'insufficient_sample' &&
    s.sample_tier !== 'empty_arm';
  const sigPositive = reviewData.strata.filter(
    (s) => isDecisionGradeTier(s) && s.statistically_significant === true && (s.lift_pp ?? 0) > 0,
  );
  const sigNegative = reviewData.strata.filter(
    (s) => isDecisionGradeTier(s) && s.statistically_significant === true && (s.lift_pp ?? 0) < 0,
  );
  const expSigPositive = reviewData.strata.filter(
    (s) => s.sample_tier === 'exploratory' && s.statistically_significant === true && (s.lift_pp ?? 0) > 0,
  );
  const expSigNegative = reviewData.strata.filter(
    (s) => s.sample_tier === 'exploratory' && s.statistically_significant === true && (s.lift_pp ?? 0) < 0,
  );
  const hasNonSig = reviewData.strata.some((s) => s.statistically_significant === false);

  let headlineSummary = isDailyOperationalList
    ? `次月（${reviewData.observation_month}）复盘按发单时锁定分组共跟踪 ${String(reviewData.strata.length)} 个门店分群：`
    : `次月（${reviewData.observation_month}）复盘共跟踪 ${String(reviewData.strata.length)} 个门店分群：`;
  let badgeText = isDailyOperationalList ? '实验组与对照组差异尚不明显' : '差异尚不明显 · 建议暂缓扩大投入';
  let badgeTone = 'tone-neutral';
  const suggestions: string[] = [];

  if (sigPositive.length > 0) {
    badgeText = isDailyOperationalList
      ? `共 ${String(sigPositive.length)} 个分群实验组回流率高于对照组`
      : `共 ${String(sigPositive.length)} 个分群效果明确`;
    badgeTone = 'tone-ok';
    const labels = sigPositive
      .slice(0, 3)
      .map((s) => `${s.store_code}「${BUCKET_PLAIN_LABELS[s.bucket]}」(+${(s.lift_pp ?? 0).toFixed(1)}%)`)
      .join('、');
    if (isDailyOperationalList) {
      headlineSummary += `其中 ${labels} 实验组次月回流率明显高于对照组；`;
      suggestions.push('实验组与对照组次月回流率差异已按锁定分组统计；因缺少实际触达记录，该差异不归因为触达效果，建议结合线下运营执行记录复核后再决策。');
    } else {
      headlineSummary += `其中 ${labels} 触达组回流率明显高于对比观察组；`;
      suggestions.push('建议继续保留或聚焦上述效果明确的高转化分群。');
    }
  } else if (sigNegative.length > 0) {
    const negLabels = sigNegative
      .slice(0, 3)
      .map((s) => `${s.store_code}「${BUCKET_PLAIN_LABELS[s.bucket]}」(${(s.lift_pp ?? 0).toFixed(1)}%)`)
      .join('、');
    badgeTone = 'tone-danger';
    if (isDailyOperationalList) {
      badgeText = `共 ${String(sigNegative.length)} 个分群对照组回流率高于实验组（待复核）`;
      headlineSummary += `其中 ${negLabels} 对照组次月回流率高于实验组（缺少实际触达记录，不归因为触达效果，也不据此建议停投）；`;
    } else {
      badgeText = `共 ${String(sigNegative.length)} 个分群观察组高于触达组（待复核）`;
      headlineSummary += `其中 ${negLabels} 观察组次月回流率高于触达组；`;
    }
  } else if (expSigPositive.length > 0 || expSigNegative.length > 0) {
    badgeTone = 'tone-neutral';
    badgeText = '探索性观察（无可靠事前基准或样本偏少，未确认增量）';
    const expParts: string[] = [];
    if (expSigPositive.length > 0) {
      const labels = expSigPositive
        .slice(0, 3)
        .map((s) => `${s.store_code}「${BUCKET_PLAIN_LABELS[s.bucket]}」(+${(s.lift_pp ?? 0).toFixed(1)}%)`)
        .join('、');
      expParts.push(
        isDailyOperationalList
          ? `${labels} 观察到实验组回流率高于对照组`
          : `${labels} 观察到触达组回流率高于观察组`,
      );
    }
    if (expSigNegative.length > 0) {
      const labels = expSigNegative
        .slice(0, 3)
        .map((s) => `${s.store_code}「${BUCKET_PLAIN_LABELS[s.bucket]}」(${(s.lift_pp ?? 0).toFixed(1)}%)`)
        .join('、');
      expParts.push(
        isDailyOperationalList
          ? `${labels} 观察到对照组回流率高于实验组`
          : `${labels} 观察到观察组回流率高于触达组`,
      );
    }
    headlineSummary += `其中 ${expParts.join('，')}，但缺少事前可比历史对照基准或样本不足，属于探索性观察，不代表决策级样本量，亦未确认增量；`;
    suggestions.push(
      isDailyOperationalList
        ? '上述差异仅供探索观察，不得据此宣称已达决策级样本量、已确认增量或归因为触达效果，也不作为扩投/停投依据。'
        : '上述差异缺少事前可比历史对照基准或样本不足，仅供探索观察，不作为已确认增量或扩大投入依据。',
    );
  } else {
    headlineSummary += isDailyOperationalList
      ? '各分群实验组与对照组的次月回流率暂未拉开明确差距；'
      : '各分群的触达组与对比观察组回流率暂未拉开明确差距；';
  }
  if (sigNegative.length > 0) {
    suggestions.push(isDailyOperationalList
      ? '部分分群出现对照组次月回流率高于实验组的情况；因缺少实际触达记录，不归因为触达效果，也不据此建议停投，请结合线下运营执行情况复核分组与样本背景。'
      : '部分分群出现观察组回流高于触达组的情况，建议复查触达文案与发券门槛后停投。');
  }
  if (hasNonSig || (sigPositive.length === 0 && expSigPositive.length === 0 && expSigNegative.length === 0)) {
    suggestions.push(isDailyOperationalList
      ? '对于差异不明显或样本偏少的分群，当前微小波动属于正常随机起伏，仅供参考观察，不作为触达归因依据。'
      : '对于差异不明显或样本偏少的分群，当前微小波动属于正常随机起伏，不建议作为扩大投放的依据。');
  }

  const chartRows = reviewData.strata.slice(0, 8);
  const maxRate = Math.max(
    0.05,
    ...chartRows.flatMap((s) => [s.treatment_rate ?? 0, s.control_rate ?? 0]),
  );
  const chartSvgHeight = Math.max(60, chartRows.length * 48 + 8);
  const chartSvgRows = chartRows
    .map((s, idx) => {
      const tRate = s.treatment_rate ?? 0;
      const cRate = s.control_rate ?? 0;
      const tWidth = Math.max(4, Math.round((tRate / maxRate) * 260));
      const cWidth = Math.max(4, Math.round((cRate / maxRate) * 260));
      const baseY = 8 + idx * 48;
      const label = `${s.store_code} · ${BUCKET_PLAIN_LABELS[s.bucket]}`;
      const isExploratory = s.sample_tier === 'exploratory';
      const diffText =
        s.lift_pp === null
          ? '样本不足'
          : s.statistically_significant === true && s.lift_pp > 0
            ? `高出 ${s.lift_pp.toFixed(1)} 个百分点${isExploratory ? '·探索观察' : ''}`
            : s.statistically_significant === true && s.lift_pp < 0
              ? `低于对照组 ${Math.abs(s.lift_pp).toFixed(1)} 个百分点${isExploratory ? '·探索观察' : ''}`
              : '差异不明显';
      return `
        <text x="0" y="${String(baseY + 12)}" font-size="12" fill="#0F172A">${escapeHtml(label)}</text>
        <rect x="170" y="${String(baseY)}" width="${String(tWidth)}" height="12" rx="2" fill="#6D28D9" />
        <text x="${String(178 + tWidth)}" y="${String(baseY + 10)}" font-size="12" fill="${!isExploratory && s.statistically_significant === true && (s.lift_pp ?? 0) > 0 ? '#15803D' : '#475569'}">${escapeHtml(`${fmtPct(s.treatment_rate, 1)}（${diffText}）`)}</text>
        <rect x="170" y="${String(baseY + 16)}" width="${String(cWidth)}" height="12" rx="2" fill="#94A3B8" />
        <text x="${String(178 + cWidth)}" y="${String(baseY + 26)}" font-size="12" fill="#475569">${escapeHtml(fmtPct(s.control_rate, 1))}</text>`;
    })
    .join('');

  const detailRowsHtml = reviewData.strata
    .map((s) => {
      const legacy = s as Partial<typeof s>;
      const tRetStr = legacy.treatment_returned === undefined ? '—' : `${fmtInt(legacy.treatment_returned)} 人`;
      const cRetStr = legacy.control_returned === undefined ? '—' : `${fmtInt(legacy.control_returned)} 人`;
      const tCell = legacy.treatment_returned === undefined && s.treatment_rate === null ? '—' : `${tRetStr}（${fmtPct(s.treatment_rate, 1)}）`;
      const cCell = legacy.control_returned === undefined && s.control_rate === null ? '—' : `${cRetStr}（${fmtPct(s.control_rate, 1)}）`;
      const diffCell = s.lift_pp === null ? '—' : `${s.lift_pp >= 0 ? '+' : ''}${s.lift_pp.toFixed(1)}%`;

      let verdictBadge = isDailyOperationalList
        ? '<span class="badge tone-neutral">实验组与对照组差异尚不明显</span>'
        : '<span class="badge tone-neutral">差异尚不明显，暂不扩大</span>';
      if (s.sample_tier === 'insufficient_sample' || s.sample_tier === 'empty_arm') {
        verdictBadge = '<span class="badge tone-neutral">样本不足，不出增量</span>';
      } else if (s.sample_tier === 'exploratory') {
        if (legacy.statistically_significant === true && (s.lift_pp ?? 0) > 0) {
          verdictBadge = isDailyOperationalList
            ? '<span class="badge tone-neutral">探索观察 · 实验组高于对照组（无事前基准，未确认增量）</span>'
            : '<span class="badge tone-neutral">探索观察 · 触达组高于观察组（样本偏少或无基准，未确认增量）</span>';
        } else if (legacy.statistically_significant === true && (s.lift_pp ?? 0) < 0) {
          verdictBadge = isDailyOperationalList
            ? '<span class="badge tone-neutral">探索观察 · 对照组高于实验组（无事前基准，仅供复核）</span>'
            : '<span class="badge tone-neutral">探索观察 · 观察组高于触达组（样本偏少或无基准，仅供复核）</span>';
        } else {
          verdictBadge = '<span class="badge tone-neutral">样本偏少，仅供观察</span>';
        }
      } else if (legacy.statistically_significant === true && (s.lift_pp ?? 0) > 0) {
        verdictBadge = isDailyOperationalList
          ? '<span class="badge tone-ok">样本充足 · 实验组回流率高于对照组</span>'
          : '<span class="badge tone-ok">样本充足且效果明确</span>';
      } else if (legacy.statistically_significant === true && (s.lift_pp ?? 0) < 0) {
        verdictBadge = isDailyOperationalList
          ? '<span class="badge tone-danger">对照组回流率高于实验组（缺触达记录，仅供复核）</span>'
          : '<span class="badge tone-danger">触达低于观察组，建议停投</span>';
      }

      return `<tr>
        <td>${escapeHtml(s.store_code)}</td>
        <td>${escapeHtml(BUCKET_PLAIN_LABELS[s.bucket])}</td>
        <td class="num">${escapeHtml(tCell)}</td>
        <td class="num">${escapeHtml(cCell)}</td>
        <td class="num">${escapeHtml(diffCell)}</td>
        <td>${verdictBadge}</td>
      </tr>`;
    })
    .join('');

  const bodyHtml = `
  <article class="card ${sigPositive.length > 0 ? 'call-card-ok' : 'call-card'}">
    <div class="sec-head">
      <h2 class="sec-title">${isDailyOperationalList ? '一句话复盘结论与观察说明' : '一句话复盘结论与投入建议'}</h2>
      <span class="badge ${sigPositive.length > 0 ? 'tone-ok' : 'tone-brand'}">${escapeHtml(badgeText)}</span>
    </div>
    <p class="lead-text">${escapeHtml(headlineSummary)}</p>
    <ul class="plain-list">
      ${suggestions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
    </ul>
  </article>

  <article class="card">
    <div class="sec-head">
      <h2 class="sec-title">${isDailyOperationalList ? '实验组 vs 对照组 次月回流率对比' : '触达组 vs 对比观察组 回流率对比'}</h2>
      <div class="legend-row">
        <span class="legend-item"><span class="swatch swatch-brand"></span>${isDailyOperationalList ? '实验组（运营候选名单）' : '计划触达组'}</span>
        <span class="legend-item"><span class="swatch swatch-neutral"></span>${isDailyOperationalList ? '对照组（未导出）' : '对比观察组（未触达）'}</span>
      </div>
    </div>
    <div class="chart-wrap">
      <svg viewBox="0 0 660 ${String(chartSvgHeight)}" width="100%" height="${String(chartSvgHeight)}" role="img" aria-label="${isDailyOperationalList ? '实验组与对照组次月回流率对比图' : '触达组与对比观察组回流率对比图'}">
        ${chartSvgRows}
      </svg>
    </div>
  </article>

  <article class="card">
    <div class="sec-head">
      <h2 class="sec-title">各门店分群复盘明细</h2>
      <span class="badge tone-ok">结论已锁定归档 · 不可覆盖</span>
    </div>
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>门店</th>
            <th>沉睡档位</th>
            <th class="num">${isDailyOperationalList ? '实验组回流（人 / 率）' : '触达组回流（人 / 率）'}</th>
            <th class="num">${isDailyOperationalList ? '对照组回流（人 / 率）' : '观察组回流（人 / 率）'}</th>
            <th class="num">${isDailyOperationalList ? '回流率差值' : '对比差值'}</th>
            <th>${isDailyOperationalList ? '差异说明' : '效果判断'}</th>
          </tr>
        </thead>
        <tbody>${detailRowsHtml}</tbody>
      </table>
    </div>
    <div class="notice-warn">
      ${isDailyOperationalList
        ? '<strong>口径说明（运营名单分组 vs. 实际触达）</strong>：本复盘严格按发单时的锁定分组统计实验组与对照组的次月回流率差异；AO 不掌握实际触达记录，不得将导出人数等同于实际触达人数，亦不直接归因为触达效果或据此建议停投。'
        : '<strong>特别提示（真实投放 vs. 历史试算）</strong>：若本批次是基于历史快照做的无实际发券空跑回测，对比组间的微幅波动属于随机抽样误差，不作为真实营销投入收益依据。'}
    </div>
    <details class="tech-details">
      <summary>查看技术溯源与校验口径（研发/审计用）</summary>
      <div class="tech-grid">
        <div><span class="k-label">发单与复盘快照</span><p class="mono">issue=${escapeHtml(reviewData.issue_snapshot_id)} / review=${escapeHtml(reviewData.review_snapshot_id)} / obs=${escapeHtml(reviewData.observation_month)} / locked=${String(reviewData.locked)}</p></div>
        <div><span class="k-label">统计明细</span><p class="mono">${escapeHtml(reviewData.strata.map((s) => `${s.store_code}/${s.bucket}:tier=${s.sample_tier},p=${(s as Partial<typeof s>).p_value === null || (s as Partial<typeof s>).p_value === undefined ? '—' : ((s as Partial<typeof s>).p_value as number).toFixed(4)}`).join('；'))}</p></div>
        <div><span class="k-label">受控白名单与门禁</span><p class="mono">DDA ${escapeHtml(input.dda_contract_version)} / DOA ${escapeHtml(input.doa_contract_version)} (validated=${String(input.doa_shacl_validated)}, ${escapeHtml(input.doa_shacl_source)}) · 已屏蔽财务 ROI 估算</p></div>
      </div>
    </details>
  </article>`;

  return wrapReportDocument(
    isDailyOperationalList ? `老客召回次月分组回流复盘报告 · ${batch.batch_id}` : `老客召回次月复盘报告 · ${batch.batch_id}`,
    isDailyOperationalList ? '老客召回次月分组回流复盘报告' : '老客召回次月复盘效果报告',
    isDailyOperationalList
      ? `批次 ${batch.batch_id} · 圈选月 ${batch.stat_month} → 观察月 ${reviewData.observation_month}`
      : `批次 ${batch.batch_id} · 投放月 ${batch.stat_month} → 观察月 ${reviewData.observation_month}`,
    `<span class="badge ${badgeTone}">${escapeHtml(badgeText)}</span>`,
    bodyHtml,
  );
}
