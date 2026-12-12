/**
 * M4 上新试推方案：场景与候选货盘、结构配比与风险灯、踢出补位重算、门店铺货清单。
 * 写操作只经经典动作 classic.m4.replace；补位结果先由本地纯函数派生，Host 方案号回填说明。
 */
import type { ReactNode } from 'react';
import {
  ENTITIES,
  SKUS,
  SYNTHETIC_IDENTITIES,
  entityById,
  optimizeClassicAssortment,
  quadMeta,
  skuById,
  type SkuEntityMap,
  type SkuFixture,
} from '@/lib/fixtures';
import { Badge } from '@/components/ui';
import { classicPending, latestOkOutcomeOf } from '@/lib/classic-derive';
import type { ClassicPageProps } from '@/components/classic/shared';

const PRICE_BANDS = ['¥0-399', '¥400-699', '¥700-999', '¥1000+'] as const;

const FALLBACK_MAP: SkuEntityMap = {
  M: 40,
  A: 40,
  quad: 'Q4',
  note: '该店铺暂无此款的匹配结论，按不建议推处理。',
};

interface PlanRow {
  readonly sku: SkuFixture;
  readonly mapping: SkuEntityMap;
}

function mappingOf(sku: SkuFixture, entityId: string): SkuEntityMap {
  return sku.mapByEntity[entityId] ?? FALLBACK_MAP;
}

export function M4Plan({ state, onPatch, onAction, onJump }: ClassicPageProps): ReactNode {
  const classic = state.classic;
  const entity = entityById(classic.m4EntityId);
  const isLive = classic.m4Mode === 'live';
  const targetSlots = classic.m4TargetSlots;
  const replacePending = classicPending(state, 'classic.m4.replace');
  const replaceOutcome = latestOkOutcomeOf(state, ['classic.m4.replace']);
  const optimized =
    replaceOutcome === null ? null : optimizeClassicAssortment(classic.m4Ids, entity.id, targetSlots);
  const planIds = optimized?.kept ?? classic.m4Ids;
  const plan: readonly PlanRow[] = planIds.map((id) => {
    const sku = skuById(id);
    return { sku, mapping: mappingOf(sku, entity.id) };
  });

  const candidates = SKUS.filter(
    (item) => classic.m4Batch === 'all' || item.seasonBatch === classic.m4Batch,
  );
  const total = Math.max(1, plan.length);
  const q1 = plan.filter((row) => row.mapping.quad === 'Q1').length;
  const q2Fresh = plan.filter((row) => row.mapping.quad === 'Q2' && row.sku.e1Count < 30).length;
  const q2Scale = plan.filter((row) => row.mapping.quad === 'Q2' && row.sku.e1Count >= 30).length;
  const q3 = plan.filter((row) => row.mapping.quad === 'Q3').length;
  const q4 = plan.filter((row) => row.mapping.quad === 'Q4').length;
  const zeroReview = plan.filter((row) => row.sku.e1Count === 0).length;
  const stockouts = plan.filter((row) => row.sku.sizeRate < 60);
  const pct = (count: number): number => Math.round((count / total) * 100);
  const planServerId = (() => {
    const data = replaceOutcome?.data;
    if (data === null || data === undefined || typeof data !== 'object') return null;
    const value = (data as Record<string, unknown>)['planId'];
    return typeof value === 'string' ? value : null;
  })();
  const planServerCount = (() => {
    const data = replaceOutcome?.data;
    if (data === null || data === undefined || typeof data !== 'object') return null;
    const value = (data as Record<string, unknown>)['selectedCount'];
    return typeof value === 'number' ? value : null;
  })();

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">上新试推方案</h2>
          <p className="muted-text">先定场景与货盘，再看结构配比与风险灯；断码与不建议推款可一键踢出补位。</p>
        </div>
        <div className="flex-row">
          <button
            type="button"
            className="ao-btn ao-btn-primary ao-btn-sm"
            disabled={replacePending || plan.length === 0}
            onClick={() =>
              onAction({
                kind: 'classic.m4.replace',
                entityId: entity.id,
                targetSlots,
                scene: isLive ? 'live_normal' : 'store_normal',
                productIds: planIds,
                operatorId: SYNTHETIC_IDENTITIES.operator,
              })
            }
          >
            踢出补位
          </button>
        </div>
      </div>

      <div className="surface-block stack-md">
        <span className="section-label">步骤 1 · 场景与候选货盘设定</span>
        <div className="grid-4">
          <div className="field-block">
            <label htmlFor="m4-entity" className="field-label">
              目标店铺 / 直播间
            </label>
            <select
              id="m4-entity"
              className="field-select"
              value={entity.id}
              onChange={(event) => onPatch({ m4EntityId: event.target.value })}
            >
              {ENTITIES.filter((item) => item.grade !== 'unsupported').map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field-block">
            <span className="field-label" id="m4-mode-label">
              试推场景
            </span>
            <div className="tablist" role="tablist" aria-labelledby="m4-mode-label">
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={!isLive}
                onClick={() => onPatch({ m4Mode: 'store' })}
              >
                门店铺货
              </button>
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={isLive}
                onClick={() => onPatch({ m4Mode: 'live' })}
              >
                直播过品
              </button>
            </div>
          </div>
          <div className="field-block">
            <label htmlFor="m4-batch" className="field-label">
              上新波段
            </label>
            <select
              id="m4-batch"
              className="field-select"
              value={classic.m4Batch}
              onChange={(event) => onPatch({ m4Batch: event.target.value })}
            >
              <option value="all">2026Q4 全部（{String(SKUS.length)} 款）</option>
              <option value="2026Q4 · 第一批(10月)">第一批(10月)</option>
              <option value="2026Q4 · 第二批(11月)">第二批(11月)</option>
            </select>
          </div>
          <div className="field-block">
            <label htmlFor="m4-slots" className="field-label">
              目标坑位
            </label>
            <input
              id="m4-slots"
              type="number"
              min={2}
              max={12}
              className="field-select ao-num"
              value={targetSlots}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next) && next >= 2 && next <= 12) onPatch({ m4TargetSlots: next });
              }}
            />
          </div>
        </div>

        <div className="stack-sm">
          <span className="field-label" data-testid="m4-selected-count">
            已选货盘（{String(plan.length)} / {String(targetSlots)} 款）
          </span>
          <div className="flex-row">
            {candidates.map((item) => {
              const checked = planIds.includes(item.id);
              return (
                <label key={item.id} className="check-chip">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = checked
                        ? planIds.filter((id) => id !== item.id)
                        : [...planIds, item.id];
                      onPatch({ m4Ids: next });
                    }}
                  />
                  <span>
                    <strong className="ao-num">{item.id}</strong> {item.name.slice(0, 7)}
                  </span>
                  <span className={item.sizeRate < 60 ? 'ao-badge ao-badge-err' : 'ao-badge ao-badge-neutral'}>
                    齐码{String(item.sizeRate)}%
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="surface-block stack-md">
          <div className="flex-between">
            <div>
              <span className="section-label">步骤 2 · 货盘结构配比</span>
              <h3 className="entity-title">{isLive ? '直播间过品结构' : '门店波段铺货结构'}</h3>
            </div>
            <Badge tone={plan.length === targetSlots ? 'ok' : 'neutral'}>
              坑位 {String(plan.length)}/{String(targetSlots)}
            </Badge>
          </div>

          <div className="ratio-bar" role="img" aria-label="货盘角色配比条">
            {pct(q1) > 0 ? <div className="mix-seg mix-q1" style={{ flexGrow: q1 }} /> : null}
            {pct(q2Fresh + q2Scale) > 0 ? (
              <div className="mix-seg mix-q2" style={{ flexGrow: q2Fresh + q2Scale }} />
            ) : null}
            {pct(q3) > 0 ? <div className="mix-seg mix-q3" style={{ flexGrow: q3 }} /> : null}
            {pct(q4) > 0 ? <div className="mix-seg mix-q4" style={{ flexGrow: q4 }} /> : null}
          </div>

          <div className="grid-2 mix-legend">
            <div>
              <Badge tone="ok">优先主推</Badge> <strong className="ao-num">{String(pct(q1))}%</strong> ({String(q1)}款 · 建议50%)
            </div>
            <div>
              <Badge tone="neutral">补评价与券</Badge> <strong className="ao-num">{String(pct(q2Fresh + q2Scale))}%</strong>（新品
              {String(q2Fresh)}/在售{String(q2Scale)} · 建议30%）
            </div>
            <div>
              <Badge tone="neutral">需换卖点</Badge> <strong className="ao-num">{String(pct(q3))}%</strong> ({String(q3)}款 · 建议20%)
            </div>
            <div>
              <Badge tone="err">不建议推</Badge> <strong className="ao-num">{String(pct(q4))}%</strong> ({String(q4)}款 · 上限≤5%)
            </div>
          </div>

          <div className="stack-sm">
            <span className="section-label">结构风险检查</span>
            <div
              className={`alert-box ${q4 > 0 ? 'alert-err' : 'alert-ok'}`}
              data-testid="m4-risk-q4"
              role="status"
            >
              1. 不建议推款式：
              {q4 > 0
                ? `超限 ${String(q4)} 款（${plan
                    .filter((row) => row.mapping.quad === 'Q4')
                    .map((row) => row.sku.id)
                    .join('、')}）`
                : '通过（0 款不建议推）'}
            </div>
            <div className={`alert-box ${pct(zeroReview) > 25 ? 'alert-err' : 'alert-ok'}`}>
              2. 零评价新品上限 (≤25%)：{String(pct(zeroReview))}%（
              {pct(zeroReview) > 25 ? '超限，建议先用新品尝鲜客承接' : '达标'}）
            </div>
            <div className={`alert-box ${stockouts.length > 0 ? 'alert-err' : 'alert-ok'}`}>
              3. 齐码率 (&lt;60% 断码)：
              {stockouts.length > 0
                ? `${stockouts
                    .map((row) => `${row.sku.id}(${String(row.sku.sizeRate)}%)`)
                    .join('、')} 已断码`
                : '通过（全部 ≥60%）'}
            </div>
            {planServerId === null ? null : (
              <div className="muted-text">
                系统方案：{planServerId}
                {planServerCount === null ? '' : `（${String(planServerCount)} 坑）`}；当前页面保留本地预览，写入共享运行台账。
              </div>
            )}
          </div>
        </div>

        <div className="surface-block stack-md">
          <div className="flex-between">
            <div>
              <span className="section-label">价格带 × 客群消费力</span>
              <h3 className="entity-title">价格分布 vs {entity.name.replace('森马', '')} 承接力</h3>
            </div>
            <span className="muted-text">消费力曲线</span>
          </div>
          <div className="surface-white">
            <PriceOverlay rows={plan} entityId={entity.id} />
          </div>
          <div className="muted-text">
            柱状条 = 货盘价格带占比；折线 = {entity.name} 客群消费承接度 (0–100)。
          </div>
        </div>
      </div>

      <div className="section-divider stack-md">
        <div className="flex-between">
          <div>
            <span className="section-label">步骤 3 · {isLive ? '直播间过品排品表' : '门店波段铺货清单'}</span>
            <h3 className="entity-title">{isLive ? '直播间过品排品表' : '门店波段铺货清单'}</h3>
          </div>
          <span className="muted-text">可直接推至执行待办生成脚本工单</span>
        </div>
        <div className="table-scroll">
          <table className="data-table" style={{ minWidth: '640px' }} data-testid="m4-plan-table">
            <thead>
              <tr>
                <th scope="col">{isLive ? '过品顺位' : '款号 / 批次'}</th>
                <th scope="col">商品名称</th>
                <th scope="col">吊牌价</th>
                <th scope="col">吸引 / 顺畅</th>
                <th scope="col">匹配建议</th>
                <th scope="col">齐码率</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((row, index) => {
                const meta = quadMeta(row.mapping.quad);
                return (
                  <tr key={row.sku.id}>
                    <td>
                      {isLive ? (
                        <>
                          <strong className="ao-num">#{String(index + 1)}</strong>
                          <div className="muted-text">{row.sku.id}</div>
                        </>
                      ) : (
                        <>
                          <strong>{row.sku.id}</strong>
                          <div className="muted-text">{row.sku.seasonBatch}</div>
                        </>
                      )}
                    </td>
                    <td>
                      <strong>{row.sku.name}</strong>
                      <div className="muted-text">{row.sku.stageLabel}</div>
                    </td>
                    <td className="ao-num">¥{String(row.sku.tagPrice)}</td>
                    <td className="ao-num">
                      {String(row.mapping.M)} / {String(row.mapping.A)}
                    </td>
                    <td>
                      <span className={`quad-tag is-${row.mapping.quad.toLowerCase()} ${meta.tone}`}>{meta.label}</span>
                    </td>
                    <td className={row.sku.sizeRate < 60 ? 'ao-num text-err' : 'ao-num'}>
                      {String(row.sku.sizeRate)}%
                    </td>
                    <td>
                      <button
                        type="button"
                        className="ao-btn ao-btn-secondary ao-btn-sm"
                        disabled={row.mapping.quad === 'Q4'}
                        onClick={() => {
                          onPatch({ m5SkuId: row.sku.id, m5EntityId: entity.id });
                          onJump('m5');
                        }}
                      >
                        做工单
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function PriceOverlay({ rows, entityId }: { readonly rows: readonly PlanRow[]; readonly entityId: string }): ReactNode {
  const entity = entityById(entityId);
  const total = Math.max(1, rows.length);
  const width = 460;
  const height = 210;
  const padL = 36;
  const padR = 24;
  const padT = 24;
  const padB = 32;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const step = innerW / PRICE_BANDS.length;

  const bars = PRICE_BANDS.map((band, index) => {
    const count = rows.filter((row) => row.sku.priceBand === band).length;
    const share = Math.round((count / total) * 100);
    const barH = (share / 100) * innerH;
    const x = padL + index * step + step * 0.22;
    const bw = step * 0.56;
    return {
      band,
      share,
      x,
      y: padT + innerH - barH,
      bw,
      centerX: padL + index * step + step / 2,
    };
  });

  const line = PRICE_BANDS.map((band, index) => {
    const value = entity.priceAffinity[band] ?? 0;
    return {
      band,
      value,
      x: padL + index * step + step / 2,
      y: padT + innerH - (value / 100) * innerH,
    };
  });

  return (
    <svg
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      className="price-overlay"
      role="img"
      aria-label="价格带分布与客群消费承接度"
    >
      <line className="chart-axis" x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} />
      {bars.map((bar) => (
        <g key={bar.band}>
          <rect className="chart-bar" x={bar.x} y={bar.y} width={bar.bw} height={padT + innerH - bar.y} rx={2} />
          <text className="chart-label" x={bar.centerX} y={bar.y - 6} textAnchor="middle">
            {String(bar.share)}%
          </text>
          <text className="chart-label" x={bar.centerX} y={height - 8} textAnchor="middle">
            {bar.band}
          </text>
        </g>
      ))}
      <polyline
        className="chart-line"
        points={line.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
      />
      {line.map((point) => (
        <g key={point.band}>
          <circle className="chart-dot" cx={point.x} cy={point.y} r={4} />
          <text className="chart-value" x={point.x} y={point.y - 10} textAnchor="middle">
            {String(point.value)}
          </text>
        </g>
      ))}
    </svg>
  );
}
