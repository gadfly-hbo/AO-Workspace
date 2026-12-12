/**
 * M3 货品匹配评估：人货双向、四象限、单款结论、Q4 ≥10 字特批放行与审计留痕。
 * 以货找人自动屏蔽数据异常账号；放行写操作经经典动作 API。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Quadrant } from '@/types';
import {
  ENTITIES,
  SKUS,
  SYNTHETIC_IDENTITIES,
  entityById,
  quadMeta,
  skuById,
  type SkuEntityMap,
} from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import { q4AuditsOf } from '@/lib/classic-derive';
import {
  QuadrantBadge,
  QuadrantMap,
  QuadTag,
  type ClassicPageProps,
  type QuadrantPoint,
} from '@/components/classic/shared';

const REASON_MIN = 10;

interface EvaluatedPoint extends QuadrantPoint {
  readonly entityId: string;
  readonly skuId: string;
  readonly note: string;
}

function mappingOf(skuId: string, entityId: string): SkuEntityMap {
  const sku = skuById(skuId);
  return (
    sku.mapByEntity[entityId] ?? {
      M: 40,
      A: 40,
      quad: 'Q4' as Quadrant,
      note: '无匹配或单平台参考，按 Q4 处理。',
    }
  );
}

export function M3Match({ state, onPatch, onAction, onJump }: ClassicPageProps): ReactNode {
  const classic = state.classic;
  const isPathA = classic.m3Path === 'A';
  const entity = entityById(classic.m3EntityId);
  const sku = skuById(classic.m3SkuId);
  const unsupported = isPathA && entity.grade === 'unsupported';
  const [reason, setReason] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!dialogOpen) return;
    reasonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDialogOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialogOpen]);

  const points: readonly EvaluatedPoint[] = isPathA
    ? SKUS.map((item) => {
        const mapping = mappingOf(item.id, entity.id);
        return {
          id: item.id,
          title: `${item.id} ${item.name}`,
          sub: `¥${String(item.tagPrice)} · ${item.isLaunched ? '在售' : '未上市'}`,
          entityId: entity.id,
          skuId: item.id,
          ...mapping,
        };
      })
    : ENTITIES.filter((item) => item.grade !== 'unsupported').map((item) => {
        const mapping = mappingOf(sku.id, item.id);
        return {
          id: item.id,
          title: item.name,
          sub: `${item.typeLabel} · ${item.plainGrade}`,
          entityId: item.id,
          skuId: sku.id,
          ...mapping,
        };
      });

  const selectedId = isPathA ? classic.m3SkuId : classic.m3EntityId;
  const selectedPoint = points.find((point) => point.id === selectedId) ?? points[0];
  if (selectedPoint === undefined) return null;
  const selectedEntity = entityById(selectedPoint.entityId);
  const selectedSku = skuById(selectedPoint.skuId);
  const selectedMeta = quadMeta(selectedPoint.quad);
  const audits = q4AuditsOf(state);
  const reasonLength = [...reason.trim()].length;
  const tooShort = reasonLength > 0 && reasonLength < REASON_MIN;
  const isProxy = selectedEntity.grade === 'proxy';

  const openDialog = (): void => {
    setReason('');
    setDialogOpen(true);
  };

  const confirmRelease = (): void => {
    if (reasonLength < REASON_MIN) return;
    onAction({
      kind: 'classic.m3.release',
      skuId: selectedSku.id,
      entityId: selectedEntity.id,
      reason: reason.trim(),
      operatorId: SYNTHETIC_IDENTITIES.operator,
    });
    setDialogOpen(false);
    setReason('');
  };

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">货品匹配评估</h2>
          <p className="muted-text">先看四象限结论，再按需特批或做工单；不建议推款必须留下 ≥10 字理由。</p>
        </div>
        <div className="tablist" role="tablist" aria-label="人货双向路径切换">
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={isPathA}
            onClick={() => onPatch({ m3Path: 'A' })}
          >
            以人找货
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={!isPathA}
            onClick={() => onPatch({ m3Path: 'B' })}
          >
            以货找人
          </button>
        </div>
      </div>

      <div className="surface-block filter-row">
        {isPathA ? (
          <>
            <div className="field-block">
              <label htmlFor="m3-entity" className="field-label">
                选择店铺 / 账号（以人找货）
              </label>
              <select
                id="m3-entity"
                className="field-select"
                value={entity.id}
                onChange={(event) => onPatch({ m3EntityId: event.target.value })}
              >
                {ENTITIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} [{item.plainGrade}]
                  </option>
                ))}
              </select>
            </div>
            <Badge tone={entity.grade === 'full' ? 'ok' : entity.grade === 'unsupported' ? 'err' : 'neutral'}>
              {entity.plainConfidence}
            </Badge>
          </>
        ) : (
          <>
            <div className="field-block">
              <label htmlFor="m3-sku" className="field-label">
                选择商品（以货找人）
              </label>
              <select
                id="m3-sku"
                className="field-select"
                value={sku.id}
                onChange={(event) => onPatch({ m3SkuId: event.target.value })}
              >
                {SKUS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id} · {item.name}（¥{String(item.tagPrice)}）
                  </option>
                ))}
              </select>
            </div>
            <span className="muted-text">已自动屏蔽数据异常账号（轻户外测试号）</span>
          </>
        )}
      </div>

      {unsupported ? (
        <div className="alert-box alert-err" role="alert">
          该账号人群数据异常（可信度 12%），暂不支持直接选品匹配，请先切换其他店铺或排查数据来源。
        </div>
      ) : (
        <>
          {isProxy ? (
            <div className="alert-box alert-neutral" role="status">
              该门店仅有京东单平台样本，跨平台综合匹配分暂不出具，以下分值仅作单平台参考。
            </div>
          ) : null}

          <div className="classic-split-right">
            <div className="surface-block stack-md">
              <div className="flex-between">
                <div>
                  <span className="section-label">综合匹配度四象限图（横轴：购买顺畅度 · 纵轴：款式吸引力）</span>
                  <h3 className="entity-title">
                    {isPathA ? `${entity.name} × ${String(SKUS.length)} 款` : `${sku.id} × 有效店铺/渠道`}
                  </h3>
                </div>
                <div className="flex-row quad-legend">
                  <span className="quad-legend-item is-q1">优先主推</span>
                  <span className="quad-legend-item is-q2">补评价与券</span>
                  <span className="quad-legend-item is-q3">需换卖点</span>
                  <span className="quad-legend-item is-q4">不建议推</span>
                </div>
              </div>

              <QuadrantMap
                points={points}
                selectedId={selectedPoint.id}
                onSelect={(id) => onPatch(isPathA ? { m3SkuId: id } : { m3EntityId: id })}
              />

              <div className="table-scroll">
                <table className="data-table" style={{ minWidth: '560px' }}>
                  <thead>
                    <tr>
                      <th scope="col">评估对象</th>
                      <th scope="col">款式吸引力</th>
                      <th scope="col">购买顺畅度</th>
                      <th scope="col">匹配建议</th>
                      <th scope="col">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => {
                      const active = point.id === selectedPoint.id;
                      const rowProxy = entityById(point.entityId).grade === 'proxy';
                      return (
                        <tr key={point.id} className={active ? 'is-selected' : ''}>
                          <td>
                            <strong>{point.title}</strong>
                            <div className="muted-text">{point.sub}</div>
                          </td>
                          <td className="ao-num">{rowProxy ? `—（${String(point.M)}）` : String(point.M)}</td>
                          <td className="ao-num">{rowProxy ? `—（${String(point.A)}）` : String(point.A)}</td>
                          <td>
                            <QuadTag quad={point.quad} />
                            {rowProxy ? <span className="muted-text"> · 仅单平台</span> : null}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="ao-btn ao-btn-secondary ao-btn-sm"
                              onClick={() => onPatch(isPathA ? { m3SkuId: point.id } : { m3EntityId: point.id })}
                            >
                              {active ? '已选' : '查看'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="surface-block stack-md">
              <div className="flex-between">
                <span className="section-label">单款评估结论</span>
                <QuadrantBadge quad={selectedPoint.quad} />
              </div>
              <div>
                <div className="muted-text">店铺/账号：{selectedEntity.name}</div>
                <strong className="entity-title">
                  商品：{selectedSku.id} {selectedSku.name}
                </strong>
              </div>

              <div className="grid-2">
                <div className="surface-white">
                  <span className="section-label">款式吸引力</span>
                  {isProxy ? (
                    <>
                      <strong className="metric-value ao-num">—（仅单平台）</strong>
                      <div className="muted-text">单平台参考 {String(selectedPoint.M)}</div>
                    </>
                  ) : (
                    <>
                      <strong className="metric-value ao-num">{String(selectedPoint.M)}</strong>
                      <div className="muted-text">{selectedSku.isLaunched ? '结合面料、卖点与好评' : '仅按面料工艺预估'}</div>
                    </>
                  )}
                </div>
                <div className="surface-white">
                  <span className="section-label">购买顺畅度</span>
                  {isProxy ? (
                    <>
                      <strong className="metric-value ao-num">—（仅单平台）</strong>
                      <div className="muted-text">单平台参考 {String(selectedPoint.A)}</div>
                    </>
                  ) : (
                    <>
                      <strong className="metric-value ao-num">{String(selectedPoint.A)}</strong>
                      <div className="muted-text">
                        ¥{String(selectedSku.tagPrice)} · 齐码{String(selectedSku.sizeRate)}%
                      </div>
                    </>
                  )}
                </div>
              </div>

              {selectedSku.isLaunched ? null : (
                <div className="alert-box alert-neutral">
                  未上市新品：吸引力仅按客观面料参数预估，折扣底价按 7.0 折兜底。
                </div>
              )}

              <div className="surface-white">
                <strong className="block-title">选品建议：</strong>
                <p className="body-text">{selectedPoint.note}</p>
              </div>

              <div className="flex-row">
                <button
                  type="button"
                  className={selectedPoint.quad === 'Q4' ? 'ao-btn ao-btn-danger ao-btn-sm' : 'ao-btn ao-btn-primary ao-btn-sm'}
                  onClick={() => {
                    if (selectedPoint.quad === 'Q4') {
                      openDialog();
                      return;
                    }
                    onPatch({
                      m4EntityId: selectedEntity.id,
                      m4Ids: state.classic.m4Ids.includes(selectedSku.id)
                        ? state.classic.m4Ids
                        : [...state.classic.m4Ids, selectedSku.id],
                    });
                    onJump('m4');
                  }}
                >
                  {selectedPoint.quad === 'Q4' ? '特批放行' : '加入试推'}
                </button>
                <button
                  type="button"
                  className="ao-btn ao-btn-secondary ao-btn-sm"
                  disabled={selectedPoint.quad === 'Q4' || selectedEntity.grade === 'proxy'}
                  onClick={() => {
                    onPatch({ m5SkuId: selectedSku.id, m5EntityId: selectedEntity.id });
                    onJump('m5');
                  }}
                >
                  做工单
                </button>
              </div>

              <Fold label="查看专业口径（B=MAP / Q1–Q4 映射）">
                <div className="muted-text">
                  专业口径：M 分（款式吸引力）={String(selectedPoint.M)}，A 分（购买顺畅度）={String(selectedPoint.A)}，象限=
                  <code className="code-tag">{selectedPoint.quad}</code>
                  （Q1=优先主推 / Q2=需补评价与券 / Q3=需换卖点 / Q4=不建议推）。
                </div>
              </Fold>
            </div>
          </div>

          <div className="surface-block">
            <Fold label={`不建议推款特批留痕（${String(audits.length)} 条 · Q4 审计）`}>
              {audits.length === 0 ? (
                <p className="muted-text">暂无特批放行记录。Q4 款放行需填写 ≥10 字理由并留痕。</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table" style={{ minWidth: '640px' }}>
                    <thead>
                      <tr>
                        <th scope="col">编号</th>
                        <th scope="col">时间</th>
                        <th scope="col">店铺 × 款号</th>
                        <th scope="col">吸引 / 顺畅</th>
                        <th scope="col">特批理由</th>
                        <th scope="col">去向</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audits.map((audit) => (
                        <tr key={audit.id}>
                          <td>
                            <strong className="ao-num">{audit.id}</strong>
                          </td>
                          <td className="muted-text ao-num">{audit.time}</td>
                          <td>
                            <code className="code-tag">{audit.entityId}</code> × <code className="code-tag">{audit.skuId}</code>
                          </td>
                          <td className="ao-num">
                            {audit.mScore === null ? '—' : String(audit.mScore)} / {audit.aScore === null ? '—' : String(audit.aScore)}
                          </td>
                          <td>{audit.reason ?? '—'}</td>
                          <td>
                            <span className="muted-text">{audit.target}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Fold>
          </div>
        </>
      )}

      {dialogOpen ? (
        <>
          <div className="modal-backdrop" aria-hidden="true" onClick={() => setDialogOpen(false)} />
          <div
            className="modal-box"
            data-testid="m3-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="m3-dialog-title"
          >
            <div className="flex-between">
              <h3 id="m3-dialog-title" className="entity-title">
                特批放行不建议推商品
              </h3>
              <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => setDialogOpen(false)}>
                取消
              </button>
            </div>
            <p className="muted-text">
              {selectedSku.id} × {selectedEntity.name} · 吸引力 {String(selectedPoint.M)} / 顺畅度 {String(selectedPoint.A)} ·{' '}
              {selectedMeta.label}
            </p>
            <label htmlFor="m3-reason" className="field-label">
              特批理由（不少于 {String(REASON_MIN)} 字）
            </label>
            <textarea
              ref={reasonRef}
              id="m3-reason"
              className="field-textarea"
              value={reason}
              aria-invalid={tooShort}
              aria-describedby={tooShort ? 'm3-reason-error' : undefined}
              onChange={(event) => setReason(event.target.value)}
            />
            {tooShort ? (
              <div id="m3-reason-error" className="field-error">
                理由不足 {String(REASON_MIN)} 字，当前 {String(reasonLength)} 字
              </div>
            ) : null}
            <div className="flex-row">
              <button
                type="button"
                className="ao-btn ao-btn-primary ao-btn-sm"
                disabled={reasonLength < REASON_MIN}
                onClick={confirmRelease}
              >
                确认放行
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}