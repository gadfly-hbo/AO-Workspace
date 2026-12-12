/**
 * M6 上线效果复盘：聚类门槛、好评词采纳升级、差评分流与高分低销/低分高销复盘。
 * 写操作只经经典动作 classic.m6.adopt / classic.m6.export。
 */
import type { ReactNode } from 'react';
import {
  SKUS,
  SYNTHETIC_IDENTITIES,
  entityById,
  quadMeta,
  type SkuFixture,
} from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import { classicPending, m6StateOf } from '@/lib/classic-derive';
import type { ClassicPageProps } from '@/components/classic/shared';

type ReviewTag = 'ok' | 'lowHigh' | 'highLow';

function reviewTagOf(sku: SkuFixture): ReviewTag {
  const mapping = sku.mapByEntity['SH-KM01'];
  if (mapping === undefined) return 'ok';
  const sellThrough = sku.sellThrough ?? 0;
  const avgDiscount = sku.avgDiscount ?? 0;
  if (mapping.M >= 70 && sellThrough < 30 && avgDiscount >= 9) return 'highLow';
  if (mapping.M < 60 && sellThrough >= 70) return 'lowHigh';
  return 'ok';
}

function reviewLabelOf(sku: SkuFixture, tag: ReviewTag): string {
  if (tag === 'highLow') return `高分低销 · ${String(sku.avgDiscount ?? 0)}折偏贵`;
  if (tag === 'lowHigh') return '低分高销 · 连带刚需';
  return '符合预期';
}

export function M6Review({ state, onPatch, onAction }: ClassicPageProps): ReactNode {
  const classic = state.classic;
  const launched = SKUS.filter((item) => item.isLaunched);
  const sku = launched.find((item) => item.id === classic.m6SkuId) ?? launched[0];
  if (sku === undefined) return null;

  const gatePassed = sku.daysOnShelf >= 14 && sku.totalReviews >= 20;
  const mapped = sku.host.m6ProductId !== null;
  const m6 = m6StateOf(state);
  const adoptedWords = sku.e1Highlights
    .filter((item) => m6.adopted.some((term) => term.includes(item.word)))
    .map((item) => item.word);
  const adoptPending = classicPending(state, 'classic.m6.adopt');
  const exportPending = classicPending(state, 'classic.m6.export');
  const base = entityById('SH-KM01');

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">上线效果复盘</h2>
          <p className="muted-text">买家好评词先评审再升级卖点；门槛不足的商品保持锁定，不做口碑结论。</p>
        </div>
        <button
          type="button"
          className="ao-btn ao-btn-primary ao-btn-sm"
          disabled={!gatePassed || adoptedWords.length === 0 || exportPending}
          onClick={() =>
            onAction({
              kind: 'classic.m6.export',
              skuId: sku.id,
              approvedBy: SYNTHETIC_IDENTITIES.approvedBy,
            })
          }
        >
          导出提案
        </button>
      </div>

      <div className="alert-box alert-neutral">
        当前按商品全域销售口径复盘（源头暂缺抖音单账号销售明细）。采纳与导出都经系统写入共享运行台账。
      </div>

      <div className="surface-block flex-between">
        <div className="field-block">
          <label htmlFor="m6-sku" className="field-label">
            选择在售复盘商品（开启条件：上架 ≥14 天且评价 ≥20 条）
          </label>
          <select
            id="m6-sku"
            className="field-select"
            value={sku.id}
            onChange={(event) => onPatch({ m6SkuId: event.target.value })}
          >
            {launched.map((item) => {
              const passed = item.daysOnShelf >= 14 && item.totalReviews >= 20;
              return (
                <option key={item.id} value={item.id}>
                  {item.id} · {item.name}（{String(item.daysOnShelf)}天 · {String(item.totalReviews)}条 ·{' '}
                  {passed ? '已达标' : '评价不足'}）
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex-row">
          <Badge tone={gatePassed ? 'ok' : 'neutral'}>
            <span data-testid="m6-gate">
              {gatePassed ? '已解锁' : '暂锁定'} ({String(sku.daysOnShelf)}天 / {String(sku.totalReviews)}条)
            </span>
          </Badge>
          {m6.proposalBatchId === null ? null : <Badge tone="ok">已导出 {m6.proposalBatchId}</Badge>}
        </div>
      </div>

      {gatePassed ? null : (
        <div className="alert-box alert-neutral" role="status">
          上架未满 14 天或有效评价不足 20 条，暂不开启口碑分析（当前 {String(sku.daysOnShelf)} 天 ·{' '}
          {String(sku.totalReviews)} 条）。
        </div>
      )}

      {mapped ? null : (
        <div className="alert-box alert-neutral" role="status">
          该商品未接入系统复盘对象，只读展示合成复盘结论，暂不能采纳或导出。
        </div>
      )}

      <div className={gatePassed ? 'grid-2' : 'grid-2 is-greyed'}>
        <div className="surface-block stack-md">
          <div className="flex-between">
            <div>
              <span className="section-label">板块 1 · 买家好评升级卖点</span>
              <h3 className="entity-title">原企划卖点 vs 买家高频好评词</h3>
            </div>
            <Badge tone={adoptedWords.length > 0 ? 'ok' : 'neutral'}>
              {adoptedWords.length > 0 ? '已升级卖点' : '待审核'}
            </Badge>
          </div>

          <div className="surface-white">
            <span className="section-label">上新预估版原始卖点</span>
            <p className="body-text">{sku.v1SellPoint}</p>
          </div>

          <div className="stack-sm">
            <span className="section-label">买家自发高频好评词</span>
            {sku.e1Highlights.length === 0 ? (
              <div className="muted-text">未满足评价数量条件或暂无新增高频词。</div>
            ) : (
              sku.e1Highlights.map((highlight) => {
                const adopted = adoptedWords.includes(highlight.word);
                const blocked = !gatePassed || !mapped || adopted || adoptPending;
                return (
                  <div key={highlight.word} className="surface-white flex-between">
                    <div>
                      <strong>「{highlight.word}」</strong>{' '}
                      <Badge tone="ok">{String(highlight.count)} 次</Badge>
                      <div className="muted-text">{highlight.note}</div>
                    </div>
                    <button
                      type="button"
                      className="ao-btn ao-btn-primary ao-btn-sm"
                      disabled={blocked}
                      onClick={() =>
                        onAction({
                          kind: 'classic.m6.adopt',
                          skuId: sku.id,
                          word: highlight.word,
                          approvedBy: SYNTHETIC_IDENTITIES.approvedBy,
                        })
                      }
                    >
                      {adopted ? '已采纳' : '采纳'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="surface-block stack-md">
          <div className="flex-between">
            <div>
              <span className="section-label">板块 2 · 差评与退疵分流</span>
              <h3 className="entity-title">前端排雷 vs 企划改版</h3>
            </div>
            <Badge tone={(sku.defectRate ?? 0) >= 5 ? 'err' : 'ok'}>
              退疵率 {String(sku.defectRate ?? 0)}%
            </Badge>
          </div>

          {sku.e1Negatives.length === 0 ? (
            <div className="alert-box alert-ok">暂无集中差评词，退疵率处于健康区间。</div>
          ) : (
            sku.e1Negatives.map((negative) => (
              <div key={negative.word} className="alert-box alert-err">
                <strong>
                  「{negative.word}」({String(negative.count)} 次)：
                </strong>
                {negative.action}
              </div>
            ))
          )}

          <div className="grid-2">
            <div className="surface-white stack-sm">
              <strong className="block-title">通路 A · 详情页与主播排雷</strong>
              <p className="muted-text">差评词同步至执行工单与商品详情页提醒。</p>
            </div>
            <div className="surface-white stack-sm">
              <strong className="block-title">通路 B · 反馈企划改版</strong>
              <p className="muted-text">沉淀版型迭代依据并在运行台账留痕。</p>
            </div>
          </div>
        </div>
      </div>

      <div className="section-divider stack-md">
        <div className="flex-between">
          <div>
            <span className="section-label">板块 3 · 综合匹配度 vs 真实售罄复盘</span>
            <h3 className="entity-title">高分低销与低分高销识别</h3>
          </div>
          <span className="muted-text">
            以{base.name}为基准核对在售 {String(launched.length)} 款
          </span>
        </div>

        <div className="classic-split-left">
          <div className="surface-block">
            <MatchCross skus={launched} />
          </div>
          <div className="table-scroll">
            <table className="data-table" style={{ minWidth: '600px' }}>
              <thead>
                <tr>
                  <th scope="col">款号</th>
                  <th scope="col">匹配建议（昆明）</th>
                  <th scope="col">售罄率</th>
                  <th scope="col">平均折扣</th>
                  <th scope="col">退疵率</th>
                  <th scope="col">复盘诊断</th>
                </tr>
              </thead>
              <tbody>
                {launched.map((item) => {
                  const mapping = item.mapByEntity['SH-KM01'];
                  const tag = reviewTagOf(item);
                  return (
                    <tr key={item.id} className={item.id === sku.id ? 'is-selected' : ''}>
                      <td>
                        <strong>{item.id}</strong>
                        <div className="muted-text">{item.name.slice(0, 9)}</div>
                      </td>
                      <td>
                        {mapping === undefined ? (
                          <span className="muted-text">—</span>
                        ) : (
                          <>
                            <span className={`quad-tag is-${mapping.quad.toLowerCase()} ${quadMeta(mapping.quad).tone}`}>
                              {quadMeta(mapping.quad).label}
                            </span>{' '}
                            <span className="muted-text ao-num">
                              {String(mapping.M)}/{String(mapping.A)}
                            </span>
                          </>
                        )}
                      </td>
                      <td className="ao-num">
                        <strong>{String(item.sellThrough ?? 0)}%</strong>
                      </td>
                      <td className="ao-num">{String(item.avgDiscount ?? 0)}折</td>
                      <td className={((item.defectRate ?? 0) >= 5 ? 'ao-num text-err' : 'ao-num')}>
                        {String(item.defectRate ?? 0)}%
                      </td>
                      <td>
                        <Badge tone={tag === 'highLow' ? 'err' : tag === 'lowHigh' ? 'neutral' : 'ok'}>
                          {reviewLabelOf(item, tag)}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="surface-block">
        <Fold label="查看专业口径（聚类门槛 / 采纳台账 / 治理提案批次）">
          <div className="stack-sm muted-text">
            <div>
              聚类门槛：上架 ≥14 天 且 有效评价 ≥20 条（AND）。当前{' '}
              <code className="code-tag">{gatePassed ? 'CLUSTERING_UNLOCKED' : 'CLUSTERING_GATE_UNMET'}</code>
            </div>
            <div>
              升级台账：<code className="code-tag">{m6.evolutionId ?? '未生成'}</code>
            </div>
            <div>
              提案批次：<code className="code-tag">{m6.proposalBatchId ?? '未导出'}</code>
            </div>
            <div>系统映射：{sku.host.m6ProductId ?? '未接入（null）'}</div>
          </div>
        </Fold>
      </div>
    </div>
  );
}

function MatchCross({ skus }: { readonly skus: readonly SkuFixture[] }): ReactNode {
  const width = 300;
  const height = 220;
  const pad = 40;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const points = skus.map((item) => {
    const mapping = item.mapByEntity['SH-KM01'] ?? { M: 50, A: 50 };
    const mapScore = Math.round((mapping.M + mapping.A) / 2);
    const tag = reviewTagOf(item);
    return {
      id: item.id.replace('SM26Q4-', ''),
      x: pad + (mapScore / 100) * innerW,
      y: height - pad - ((item.sellThrough ?? 0) / 100) * innerH,
      sellThrough: item.sellThrough ?? 0,
      tone: tag === 'highLow' ? 'err' : tag === 'lowHigh' ? 'neutral' : 'ok',
    };
  });
  return (
    <svg
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      className="match-cross"
      role="img"
      aria-label="综合匹配度与售罄率散点图"
    >
      <line className="chart-axis" x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} />
      <line className="chart-axis" x1={pad} y1={pad} x2={pad} y2={height - pad} />
      <line className="chart-grid" x1={pad + innerW * 0.6} y1={pad} x2={pad + innerW * 0.6} y2={height - pad} />
      <line className="chart-grid" x1={pad} y1={height - pad - innerH * 0.5} x2={width - pad} y2={height - pad - innerH * 0.5} />
      <text className="chart-label" x={width / 2} y={height - 10} textAnchor="middle">
        综合匹配度
      </text>
      <text className="chart-label" x={14} y={height / 2} textAnchor="middle" transform={`rotate(-90 14 ${String(height / 2)})`}>
        售罄率(%)
      </text>
      {points.map((point) => (
        <g key={point.id}>
          <circle className={`chart-dot is-${point.tone}`} cx={point.x} cy={point.y} r={5.5} />
          <text className={`chart-value is-${point.tone}`} x={point.x} y={point.y - 10} textAnchor="middle">
            {point.id}({String(point.sellThrough)}%)
          </text>
        </g>
      ))}
    </svg>
  );
}
