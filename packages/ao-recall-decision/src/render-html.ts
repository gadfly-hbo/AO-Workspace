/**
 * 克制 UI 极薄 RC 工单终审页 HTML 渲染器（docs/engineering-workflow.md §5.2 & spec §5）。
 *
 * 视觉与排版硬约束：
 * - 80%+ 中性灰白（#FFFFFF / #F8FAFC / #F1F5F9 / #E2E8F0 / #0F172A / #475569）
 *   + 唯一主品牌色 #6D28D9 + 2 状态色（#15803D 成功 / #B91C1C 告警）；
 * - 零渐变、零投影、零循环动画、零装饰 emoji；
 * - 全页仅 4 种字号（12px / 14px / 16px / 18px）与 3 种字重（400 / 500 / 700）；
 * - 无导航、无聊天；全部 <button> 文案 <= 6 字；
 * - 零外部请求（内联 CSS 与同源 inline JS）。
 */
import type { DecisionViewModel } from './types.js';

const BUCKET_LABELS: Readonly<Record<'B1' | 'B2' | 'B3' | 'B4', string>> = {
  B1: '4–6个月预警',
  B2: '7–12个月浅沉睡',
  B3: '13–24个月深沉睡',
  B4: '24个月以上沉睡',
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function statusBadgeText(model: DecisionViewModel): { label: string; tone: 'brand' | 'ok' | 'danger' } {
  switch (model.ticket_state) {
    case 'pending':
      return { label: '待确认签核', tone: 'brand' };
    case 'approved':
      return { label: '已批准发单', tone: 'ok' };
    case 'rejected':
      return { label: '已驳回 · 请停顿', tone: 'danger' };
    case 'expired':
      return { label: '票据已过期', tone: 'danger' };
    case 'invalid':
      return { label: '票据无效', tone: 'danger' };
  }
}

function renderStoreCards(model: DecisionViewModel): string {
  if (model.store_cards.length === 0) {
    return '<p class="muted">暂无可展示的门店工单。</p>';
  }
  const isDailyOperationalList = model.is_daily_operational_list === true;
  const treatmentLabel = isDailyOperationalList ? '实验组名单' : '预计触达';
  const treatmentColLabel = isDailyOperationalList ? '实验组' : '触达';
  return `<div class="store-grid">${model.store_cards
    .map((card) => {
      const bucketRows = card.buckets
        .map(
          (b) =>
            `<tr><td>${escapeHtml(b.bucket)}（${escapeHtml(BUCKET_LABELS[b.bucket])}）</td><td class="num">${String(
              b.treatment_count,
            )}</td><td class="num">${String(b.control_count)}</td></tr>`,
        )
        .join('');
      return `<article class="store-card">
  <div class="store-head">
    <span class="store-code">${escapeHtml(card.store_code)}</span>
    <span class="rc-code">${escapeHtml(card.rc_code)}</span>
  </div>
  <div class="store-kpi">
    <div><span class="k-label">${treatmentLabel}</span><strong class="k-val">${String(card.treatment_count)} 人</strong></div>
    <div><span class="k-label">留出对照</span><strong class="k-val">${String(card.control_count)} 人</strong></div>
  </div>
  <table class="mini-table">
    <thead><tr><th>沉睡分层</th><th class="num">${treatmentColLabel}</th><th class="num">对照</th></tr></thead>
    <tbody>${bucketRows}</tbody>
  </table>
  ${
    card.no_lift_count > 0
      ? '<p class="hint">含低样本分层（不足 5 人），次月只作探索观察。</p>'
      : ''
  }
</article>`;
    })
    .join('')}</div>`;
}

export interface RenderDecisionPageOptions {
  readonly submitPath?: string;
  readonly hideTicket?: boolean;
}

export interface DecisionBatchIndexItem {
  readonly batch_id: string;
  readonly stat_month: string;
  readonly status: 'draft' | 'approved' | 'rejected' | 'export_requested' | 'reviewed';
  readonly total_treatment_count: number;
  readonly total_control_count: number;
  readonly store_count: number;
  readonly created_at: string;
  readonly is_expired?: boolean;
}

export function renderDecisionIndexHtml(
  items: readonly DecisionBatchIndexItem[],
  approverHint: string,
): string {
  const statusMap: Record<DecisionBatchIndexItem['status'], { label: string; tone: string }> = {
    draft: { label: '待确认签核', tone: 'tone-brand' },
    approved: { label: '已批准发单', tone: 'tone-ok' },
    rejected: { label: '已驳回', tone: 'tone-danger' },
    export_requested: { label: '已批准已导出', tone: 'tone-ok' },
    reviewed: { label: '已复盘锁定', tone: 'tone-ok' },
  };
  const rows =
    items.length === 0
      ? '<tr><td colspan="6" class="muted">暂无待审或近期召回批次。</td></tr>'
      : items
          .map((item) => {
            const st =
              item.status === 'draft' && item.is_expired === true
                ? { label: '已过期 · 停核', tone: 'tone-danger' }
                : (statusMap[item.status] ?? { label: item.status, tone: 'tone-brand' });
            return `<tr>
  <td class="mono"><a href="/batches/${encodeURIComponent(item.batch_id)}">${escapeHtml(item.batch_id)}</a></td>
  <td>${escapeHtml(item.stat_month)}</td>
  <td class="num">${String(item.store_count)}</td>
  <td class="num">${String(item.total_treatment_count)}</td>
  <td class="num">${String(item.total_control_count)}</td>
  <td><span class="badge ${st.tone}">${escapeHtml(st.label)}</span></td>
</tr>`;
          })
          .join('');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>老客召回本人终审工作台</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #F8FAFC; color: #0F172A; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; font-size: 14px; line-height: 1.5; }
  .page { max-width: 960px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .topbar, .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px; }
  .topbar { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  h1 { margin: 0; font-size: 18px; font-weight: 700; }
  .muted { color: #475569; font-size: 12px; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #E2E8F0; font-size: 14px; }
  th { font-size: 12px; font-weight: 500; color: #475569; }
  .num { text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  a { color: #6D28D9; text-decoration: none; font-weight: 500; }
  a:hover { text-decoration: underline; }
  .badge { display: inline-block; padding: 2px 10px; border-radius: 4px; font-size: 12px; font-weight: 500; }
  .tone-brand { background: #F5F3FF; color: #6D28D9; border: 1px solid #DDD6FE; }
  .tone-ok { background: #F0FDF4; color: #15803D; border: 1px solid #BBF7D0; }
  .tone-danger { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
</style>
</head>
<body>
<main class="page">
  <header class="topbar">
    <h1>老客召回本人终审工作台</h1>
    <span class="muted">本机账户：${escapeHtml(approverHint)}</span>
  </header>
  <section class="card">
    <p class="muted">仅本机回环访问，无需复制票据。点击批次编号进入终审详情。</p>
    <table>
      <thead><tr><th>批次编号</th><th>统计月</th><th class="num">门店数</th><th class="num">实验组</th><th class="num">对照组</th><th>状态</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>
</main>
</body>
</html>`;
}

export function renderDecisionPageHtml(
  model: DecisionViewModel,
  options: RenderDecisionPageOptions = {},
): string {
  const hideTicket = options.hideTicket === true;
  const submitPath = options.submitPath ?? `/api/decisions/${encodeURIComponent(model.ticket)}/decide`;
  const isDailyOperationalList = model.is_daily_operational_list === true;
  const badge = statusBadgeText(model);
  const titleText = model.batch_id
    ? `发单终审 · ${model.batch_id}`
    : '发单终审 · 票据不可用';

  const upstreamText = model.upstream_ref
    ? `${model.upstream_ref.taskCode} · 交接 #${String(model.upstream_ref.handoffSequence)} · 说明书 v${String(model.upstream_ref.briefVersion)}`
    : '独立发单（未关联交接任务）';

  const bodySections =
    model.ticket_state === 'invalid'
      ? `<section class="card">
  <h2 class="sec-title">无法读取终审工单</h2>
  <p class="muted">${escapeHtml(model.state_reason ?? '未找到票据对应批次。')}</p>
  <details class="tech-details">
    <summary>技术溯源与校验口径</summary>
    <p class="mono">${hideTicket ? 'status=invalid' : `ticket=${escapeHtml(model.ticket)} / status=invalid`}</p>
  </details>
</section>`
      : `
<section class="card">
  <h2 class="sec-title">1. 批次摘要</h2>
  <div class="summary-grid">
    <div class="stat-item"><span class="k-label">批次编号</span><span class="k-text">${escapeHtml(model.batch_id ?? '')}</span></div>
    <div class="stat-item"><span class="k-label">统计月份</span><span class="k-text">${escapeHtml(model.stat_month ?? '')}</span></div>
    <div class="stat-item"><span class="k-label">${isDailyOperationalList ? '实验组运营名单人数' : '预计触达人数'}</span><span class="k-text">${String(model.total_treatment_count)} 人</span></div>
    <div class="stat-item"><span class="k-label">留出对照人数</span><span class="k-text">${String(model.total_control_count)} 人</span></div>
    <div class="stat-item"><span class="k-label">来源任务</span><span class="k-text">${escapeHtml(upstreamText)}</span></div>
    <div class="stat-item"><span class="k-label">本机签核人</span><span class="k-text">${escapeHtml(model.approval?.approver_id ?? model.approver_hint ?? '')}</span></div>
  </div>
</section>

<section class="card">
  <h2 class="sec-title">2. 对照组说明</h2>
  <p class="body-copy">${isDailyOperationalList
    ? `本次按 ${(model.holdout_ratio * 100).toFixed(0)}% 比例从业务入选候选会员中留出对照组（共 ${String(model.total_control_count)} 人）。对照组名单仅用于次月效果复盘对比，<strong>绝不会进入任何运营名单导出文件</strong>。本名单未核验会员触达许可，不能据此声称已核准触达，导出人数不等同于实际触达人数；是否及如何触达由运营人员自行决定。`
    : `本次按 ${(model.holdout_ratio * 100).toFixed(0)}% 比例从合规可触达会员中留出对照组（共 ${String(model.total_control_count)} 人）。对照组名单仅用于次月效果复盘对比，<strong>绝不会进入任何触达导出文件</strong>。`}</p>
  ${
    model.low_sample_strata_count > 0
      ? `<p class="hint">共有 ${String(model.low_sample_strata_count)} 个门店分层样本少于 5 人，次月复盘仅作探索观察，不计算显著增量。</p>`
      : ''
  }
</section>

<section class="card">
  <h2 class="sec-title">3. 各门店 RC 工单并排扫视</h2>
  ${renderStoreCards(model)}
</section>

<section class="card">
  <h2 class="sec-title">4. 降级与缺口标记</h2>
  <ul class="plain-list">
    <li>本次统计只使用月度消费活跃人数与回流率，不含交易金额、客单价、退款冲销及发券 ROI。</li>
    <li>高频异常候选号按一期保守策略保留处理，未执行自动剔除。</li>
    <li>本页不展示任何会员明细与手机号，请核对门店与人数后决定批准或驳回。</li>
  </ul>
  <details class="tech-details">
    <summary>技术溯源与校验口径</summary>
    <div class="tech-grid">
      <div><span class="k-label">锁定快照</span><p class="mono">${escapeHtml(model.snapshot_id ?? '')}</p></div>
      <div><span class="k-label">运行编号</span><p class="mono">${escapeHtml(model.run_id ?? '')}</p></div>
      <div><span class="k-label">参数摘要</span><p class="mono">${escapeHtml(model.params_digest ?? '')}</p></div>
      <div><span class="k-label">批次指纹</span><p class="mono">${escapeHtml(model.summary_digest ?? '')}</p></div>
      <div><span class="k-label">版本锚点</span><p class="mono">DDA ${escapeHtml(model.dda_contract_version ?? '')} / DOA ${escapeHtml(model.doa_contract_version ?? '')} / AO ${escapeHtml(model.ao_rule_version ?? '')}</p></div>
      <div><span class="k-label">票据有效期</span><p class="mono">${escapeHtml(model.expires_at ?? '')}</p></div>
    </div>
  </details>
</section>`;

  const actionOrRecordSection =
    model.ticket_state === 'pending'
      ? `<section class="card action-card" id="action-panel">
  <h2 class="sec-title">人工确认</h2>
  <p class="muted">确认后将记录本机账户（${escapeHtml(model.approver_hint ?? '')}）与当前批次指纹；驳回后系统将立即停顿。</p>
  <div class="action-row" id="primary-actions">
    <button type="button" class="btn btn-primary" id="btn-approve">批准发单</button>
    <button type="button" class="btn btn-secondary" id="btn-open-reject">驳回</button>
  </div>
  <div class="reject-box" id="reject-box" hidden>
    <label class="k-label" for="reject-note">驳回原因（必填）</label>
    <textarea id="reject-note" rows="3" placeholder="请写明驳回原因，例如人群、门店或时间需调整"></textarea>
    <div class="action-row">
      <button type="button" class="btn btn-danger" id="btn-confirm-reject">确认驳回</button>
      <button type="button" class="btn btn-secondary" id="btn-cancel-reject">取消</button>
    </div>
  </div>
  <p class="feedback" id="action-feedback" role="status" aria-live="polite"></p>
</section>`
      : `<section class="card result-card tone-${badge.tone}" id="decision-record">
  <h2 class="sec-title">签核结果 · ${escapeHtml(badge.label)}</h2>
  <p class="body-copy">${escapeHtml(model.state_reason ?? '')}</p>
  ${
    model.approval
      ? `<div class="summary-grid">
    <div class="stat-item"><span class="k-label">签核人</span><span class="k-text">${escapeHtml(model.approval.approver_id)}</span></div>
    <div class="stat-item"><span class="k-label">签核时间</span><span class="k-text">${escapeHtml(model.approval.decided_at)}</span></div>
    ${
      model.approval.reject_note
        ? `<div class="stat-item"><span class="k-label">驳回原因</span><span class="k-text">${escapeHtml(model.approval.reject_note)}</span></div>`
        : ''
    }
  </div>`
      : ''
  }
</section>`;

  const clientConfigJson = JSON.stringify({
    submit_path: submitPath,
    expected_summary_digest: model.summary_digest,
    pending: model.ticket_state === 'pending',
    is_daily_operational_list: isDailyOperationalList,
    ...(hideTicket ? {} : { ticket: model.ticket }),
  })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(titleText)}</title>
<style>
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
    gap: 8px;
  }
  .page-title {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: #0F172A;
  }
  .badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
  }
  .tone-brand { background: #F5F3FF; color: #6D28D9; border: 1px solid #DDD6FE; }
  .tone-ok { background: #F0FDF4; color: #15803D; border: 1px solid #BBF7D0; }
  .tone-danger { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
  .card {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .sec-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #0F172A;
  }
  .body-copy, .muted, .hint, .plain-list, p {
    margin: 0;
    font-size: 14px;
    font-weight: 400;
    color: #0F172A;
  }
  .muted, .hint { color: #475569; font-size: 12px; }
  .plain-list { padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
  }
  .stat-item {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 4px;
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .k-label { font-size: 12px; font-weight: 500; color: #475569; }
  .k-text { font-size: 14px; font-weight: 500; color: #0F172A; overflow-wrap: anywhere; }
  .k-val { font-size: 16px; font-weight: 700; color: #0F172A; }
  .store-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
  }
  .store-card {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .store-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .store-code { font-size: 14px; font-weight: 700; color: #0F172A; }
  .rc-code { font-size: 12px; font-weight: 500; color: #6D28D9; }
  .store-kpi {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 4px;
    padding: 8px 12px;
  }
  .store-kpi > div { display: flex; flex-direction: column; gap: 2px; }
  .mini-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .mini-table th, .mini-table td {
    padding: 4px 0;
    border-bottom: 1px solid #E2E8F0;
    text-align: left;
    font-size: 12px;
    font-weight: 400;
  }
  .mini-table th { color: #475569; font-weight: 500; }
  .mini-table .num { text-align: right; }
  .tech-details {
    border-top: 1px solid #E2E8F0;
    padding-top: 8px;
    font-size: 12px;
  }
  .tech-details summary {
    cursor: pointer;
    font-size: 12px;
    font-weight: 500;
    color: #475569;
  }
  .tech-grid {
    margin-top: 8px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 8px;
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    font-weight: 400;
    color: #475569;
    overflow-wrap: anywhere;
  }
  .action-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .action-row[hidden] { display: none; }
  .btn {
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    padding: 8px 16px;
    border-radius: 4px;
    border: 1px solid transparent;
    cursor: pointer;
  }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-primary { background: #6D28D9; color: #FFFFFF; }
  .btn-secondary { background: #F1F5F9; color: #0F172A; border-color: #CBD5E1; }
  .btn-danger { background: #B91C1C; color: #FFFFFF; }
  .reject-box { display: flex; flex-direction: column; gap: 8px; }
  .reject-box[hidden] { display: none; }
  textarea {
    width: 100%;
    font-family: inherit;
    font-size: 14px;
    font-weight: 400;
    padding: 8px;
    border: 1px solid #CBD5E1;
    border-radius: 4px;
    color: #0F172A;
    background: #FFFFFF;
  }
  .feedback { font-size: 14px; font-weight: 500; color: #B91C1C; min-height: 20px; }
  .feedback.ok { color: #15803D; }
  .result-card.tone-ok { border-color: #BBF7D0; }
  .result-card.tone-danger { border-color: #FECACA; }
</style>
</head>
<body>
<main class="page">
  <header class="topbar">
    <h1 class="page-title">${escapeHtml(titleText)}</h1>
    <span class="badge tone-${badge.tone}" id="status-badge">${escapeHtml(badge.label)}</span>
  </header>
  ${bodySections}
  ${actionOrRecordSection}
</main>
<script>
(function () {
  var cfg = ${clientConfigJson};
  if (!cfg.pending) return;
  var approveBtn = document.getElementById('btn-approve');
  var openRejectBtn = document.getElementById('btn-open-reject');
  var rejectBox = document.getElementById('reject-box');
  var rejectNoteEl = document.getElementById('reject-note');
  var confirmRejectBtn = document.getElementById('btn-confirm-reject');
  var cancelRejectBtn = document.getElementById('btn-cancel-reject');
  var feedbackEl = document.getElementById('action-feedback');
  var primaryActions = document.getElementById('primary-actions');
  var badgeEl = document.getElementById('status-badge');

  function setBusy(busy) {
    approveBtn.disabled = busy;
    openRejectBtn.disabled = busy;
    confirmRejectBtn.disabled = busy;
    cancelRejectBtn.disabled = busy;
  }

  function submitDecision(decision, rejectNote) {
    setBusy(true);
    feedbackEl.className = 'feedback';
    feedbackEl.textContent = '';
    var payload = {
      decision: decision,
      expected_summary_digest: cfg.expected_summary_digest
    };
    if (decision === 'rejected') {
      payload.reject_note = rejectNote;
    }
    fetch(cfg.submit_path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.json().then(function (data) {
        return { ok: resp.ok, data: data };
      });
    }).then(function (res) {
      if (!res.ok) {
        setBusy(false);
        feedbackEl.textContent = (res.data && res.data.error && res.data.error.message) || '操作未成功，请刷新页面核对。';
        return;
      }
      primaryActions.hidden = true;
      rejectBox.hidden = true;
      if (decision === 'approved') {
        badgeEl.className = 'badge tone-ok';
        badgeEl.textContent = '已批准发单';
        feedbackEl.className = 'feedback ok';
        feedbackEl.textContent = cfg.is_daily_operational_list && res.data.next_step
          ? res.data.next_step
          : '已由本机账户（' + res.data.approval.approver_id + '）批准发单，可返回对话继续导出。';
      } else {
        badgeEl.className = 'badge tone-danger';
        badgeEl.textContent = '已驳回 · 请停顿';
        feedbackEl.className = 'feedback';
        feedbackEl.textContent = '工单已驳回，请停顿，勿自动重试。';
      }
    }).catch(function () {
      setBusy(false);
      feedbackEl.textContent = '请求本机服务失败，请确认终审页服务运行中。';
    });
  }

  approveBtn.addEventListener('click', function () {
    submitDecision('approved');
  });
  openRejectBtn.addEventListener('click', function () {
    rejectBox.hidden = false;
    rejectNoteEl.focus();
  });
  cancelRejectBtn.addEventListener('click', function () {
    rejectBox.hidden = true;
    feedbackEl.textContent = '';
  });
  confirmRejectBtn.addEventListener('click', function () {
    var note = (rejectNoteEl.value || '').trim();
    if (!note) {
      feedbackEl.textContent = '请填写驳回原因后再确认。';
      rejectNoteEl.focus();
      return;
    }
    submitDecision('rejected', note);
  });
})();
</script>
</body>
</html>`;
}
