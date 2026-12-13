/**
 * M2 商品卖点与背书：商品选择、F/A 客观属性、E0 草案与审批状态、批准/驳回。
 * 所有写操作经经典动作 API（classic.m2.*），Host 回执同时回写智能助手卡片。
 */
import type { ReactNode } from 'react';
import {
  SYNTHETIC_IDENTITIES,
  skuById,
  SKUS,
} from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import { e0StateOf, classicPending } from '@/lib/classic-derive';
import {
  SelectRow,
  type ClassicPageProps,
} from '@/components/classic/shared';

export function M2Fabe({ state, onPatch, onAction, onJump }: ClassicPageProps): ReactNode {
  const sku = skuById(state.classic.m2SkuId);
  const productId = sku.host.m2ProductId;
  const mapped = productId !== null;
  const e0 = e0StateOf(state, productId);
  const isE0 = sku.evidenceStage === 'V1_E0';
  const draft = sku.e0DraftDefault;
  const draftPending = classicPending(state, 'classic.m2.draft');
  const approvePending = classicPending(state, 'classic.m2.approve');
  const rejectPending = classicPending(state, 'classic.m2.reject');
  const canDraft = mapped && isE0 && draft !== null && !draftPending;
  const canApprove = mapped && isE0 && e0.status !== 'approved' && e0.approvalId !== null && !approvePending;
  const canReject = mapped && isE0 && e0.approvalId !== null && !rejectPending;
  const approvalStateLabel = e0.status === 'approved' ? '已生效' : e0.status === 'rejected' ? '已驳回' : '待审批';

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">商品卖点与背书</h2>
          <p className="muted-text">先确认面料与优势事实，再走上市前背书审批；未接入系统的款式只读展示。</p>
        </div>
        <div className="flex-row">
          <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => { onPatch({ m3SkuId: sku.id }); onJump('m3'); }}>
            去匹配
          </button>
          <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => { onPatch({ m5SkuId: sku.id }); onJump('m5'); }}>
            去工单
          </button>
        </div>
      </div>

      <div className="classic-split">
        <div className="surface-block stack-md">
          <div>
            <span className="section-label">2026Q4 商品（{String(SKUS.length)} 款）</span>
            <p className="muted-text">上新预估款先走背书，市场实证款看买家好评证据。</p>
          </div>
          <div className="select-list">
            {SKUS.map((item) => (
              <SelectRow
                key={item.id}
                active={item.id === sku.id}
                ariaLabel={`${item.id} ${item.name}`}
                onSelect={() => onPatch({ m2SkuId: item.id })}
              >
                <div className="flex-between">
                  <strong className="ao-num">{item.id}</strong>
                  <Badge tone={item.evidenceStage === 'V2_E1' ? 'ok' : 'neutral'}>{item.stageLabel}</Badge>
                </div>
                <div className="sku-name">{item.name}</div>
                <div className="flex-between muted-text">
                  <span className="ao-num">¥{String(item.tagPrice)} · {item.lifecycle}</span>
                  <span className={item.sizeRate < 60 ? 'text-err ao-num' : 'ao-num'}>齐码 {String(item.sizeRate)}%</span>
                </div>
              </SelectRow>
            ))}
          </div>
        </div>

        <div className="stack-md">
          <div className="surface-block stack-md">
            <div className="flex-between">
              <div>
                <div className="flex-row">
                  <Badge tone={isE0 ? 'neutral' : 'ok'}>{sku.stageLabel}</Badge>
                  <Badge tone="neutral">{sku.seasonBatch}</Badge>
                  <Badge tone="neutral">{sku.lifecycle}</Badge>
                </div>
                <h3 className="entity-title">
                  {sku.id} · {sku.name}
                </h3>
              </div>
              <div className="align-end">
                <span className="section-label">吊牌价 / 价格带</span>
                <strong className="metric-value ao-num">¥{String(sku.tagPrice)}</strong>
                <div className="muted-text">{sku.priceBand}</div>
              </div>
            </div>

            {sku.marginRate === null ? (
              <div className="alert-box alert-neutral">
                新品暂缺成本倍率，系统按 7.0 折底价红线兜底（不低于 ¥{String(Math.round(sku.tagPrice * 0.7))}）。
              </div>
            ) : (
              <div className="grid-4">
                <MetricCell label="毛利率" value={`${String(sku.marginRate)}%`} />
                <MetricCell label="售罄率" value={`${String(sku.sellThrough ?? 0)}%`} />
                <MetricCell label="平均折扣" value={`${String(sku.avgDiscount ?? 0)}折`} />
                <MetricCell label="退疵率" value={`${String(sku.defectRate ?? 0)}%`} tone={(sku.defectRate ?? 0) >= 5 ? 'err' : 'normal'} />
              </div>
            )}

            <div className="grid-2">
              <div className="surface-white">
                <span className="section-label">面料工艺（系统只读）</span>
                <p className="body-text">{sku.fAttr}</p>
              </div>
              <div className="surface-white">
                <span className="section-label">对比优势与买家利益</span>
                <p className="body-text">{sku.aClaim}</p>
                <div className="muted-text">买家利益：{sku.v1SellPoint}</div>
              </div>
            </div>

            <div className="grid-2">
              <div className="surface-white">
                <div className="flex-between">
                  <span className="section-label">买家好评证据（满 30 条达标）</span>
                  <strong className="ao-num">
                    {String(sku.e1Count)} / {String(sku.e1Target)}
                  </strong>
                </div>
                <Meter percent={Math.min(100, Math.round((sku.e1Count / sku.e1Target) * 100))} tone={sku.e1Count >= 30 ? 'ok' : 'neutral'} />
                <div className="muted-text">
                  {sku.e1Count >= 30 ? '买家好评证据已达标' : '未满 30 条，先使用上市前背书承接'}
                </div>
              </div>
              <div className="surface-white">
                <div className="flex-between">
                  <span className="section-label">尺码齐码率（≥60% 健康）</span>
                  <strong className={sku.sizeRate < 60 ? 'ao-num text-err' : 'ao-num'}>{String(sku.sizeRate)}%</strong>
                </div>
                <Meter percent={sku.sizeRate} tone={sku.sizeRate < 60 ? 'err' : 'ok'} />
                <div className="muted-text">{sku.sizeRate < 60 ? '低于 60% 断码红线' : '尺码结构健康'}</div>
              </div>
            </div>
          </div>

          {isE0 ? (
            <div className="surface-block stack-md">
              <div className="flex-between">
                <div>
                  <span className="section-label">上市前背书（新品冷启动）</span>
                  <div className="flex-row">
                    <strong>审批状态：</strong>
                    <Badge tone={e0.status === 'approved' ? 'ok' : e0.status === 'rejected' ? 'err' : 'neutral'}>
                      {approvalStateLabel}
                    </Badge>
                  </div>
                </div>
                <div className="flex-row">
                  <button
                    type="button"
                    className="ao-btn ao-btn-secondary ao-btn-sm"
                    disabled={!canDraft}
                    onClick={() => {
                      if (draft === null) return;
                      onAction({ kind: 'classic.m2.draft', skuId: sku.id, draftPayload: draft });
                    }}
                  >
                    AI起草
                  </button>
                  <button
                    type="button"
                    className="ao-btn ao-btn-primary ao-btn-sm"
                    disabled={!canApprove}
                    onClick={() =>
                      onAction({
                        kind: 'classic.m2.approve',
                        skuId: sku.id,
                        ...(e0.approvalId === null ? {} : { approvalId: e0.approvalId }),
                        reviewerId: SYNTHETIC_IDENTITIES.reviewer,
                      })
                    }
                  >
                    批准
                  </button>
                  <button
                    type="button"
                    className="ao-btn ao-btn-secondary ao-btn-sm"
                    disabled={!canReject}
                    onClick={() =>
                      onAction({
                        kind: 'classic.m2.reject',
                        skuId: sku.id,
                        ...(e0.approvalId === null ? {} : { approvalId: e0.approvalId }),
                        reviewerId: SYNTHETIC_IDENTITIES.reviewer,
                      })
                    }
                  >
                    驳回
                  </button>
                </div>
              </div>

              {mapped ? null : (
                <div className="alert-box alert-err">
                  该款式未接入系统审批对象，暂不能起草与审批；请选择 D01 等已映射款式演练。
                </div>
              )}
              {e0.status === 'approved' ? <strong className="outcome-line">背书已生效</strong> : null}
              {e0.status === 'rejected' ? <strong className="outcome-line">背书已驳回</strong> : null}

              <div className="alert-box alert-err">
                严禁编造：仅引用真实面料参数与 {sku.continuationRef}，不得虚构检测编号或买家实拍。
              </div>

              <div className="stack-sm">
                <div className="surface-white">
                  <strong className="block-title">1. 面料与保暖依据</strong>
                  <p className="body-text">{draft?.physical_inference ?? '暂无草案'}</p>
                </div>
                <div className="surface-white">
                  <strong className="block-title">2. 老款复购参考</strong>
                  <p className="body-text">{draft?.continuation_proof ?? '暂无草案'}</p>
                </div>
                <div className="surface-white">
                  <strong className="block-title">3. 主播现场演示清单</strong>
                  <ul className="plain-list">
                    {(draft?.live_demo_checklist ?? []).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="surface-block stack-md">
              <span className="section-label">买家好评证据与差评提醒</span>
              <div className="grid-2">
                <div className="alert-box alert-ok">
                  <strong>正向买单词</strong>
                  <ul className="plain-list">
                    {sku.e1Highlights.map((item) => (
                      <li key={item.word}>
                        <strong>{item.word}</strong> <span className="ao-num">({String(item.count)}次)</span> · {item.note}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="alert-box alert-err">
                  <strong>差评痛点词</strong>
                  {sku.e1Negatives.length === 0 ? (
                    <p className="muted-text">暂无集中差评词。</p>
                  ) : (
                    <ul className="plain-list">
                      {sku.e1Negatives.map((item) => (
                        <li key={item.word}>
                          <strong>{item.word}</strong> <span className="ao-num">({String(item.count)}次)</span> · {item.action}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="surface-block">
            <Fold label="查看专业口径明细（FABE / E0·E1 编码与数据来源）">
              <div className="stack-sm muted-text">
                <div>
                  证据阶段：<code className="code-tag">{sku.evidenceStage}</code>
                </div>
                <div>
                  审批状态码：<code className="code-tag">{isE0 ? e0.status : 'E1_READY'}</code>
                </div>
                <div>
                  字段映射：F=面料工艺（product_attr_value）· A=对比优势 · B=买家利益 · E0=上市前背书 · E1=买家好评证据
                </div>
                <div>系统映射：{productId ?? '未接入（null）'}</div>
              </div>
            </Fold>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCell({
  label,
  value,
  tone = 'normal',
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: 'normal' | 'err';
}): ReactNode {
  return (
    <div className="surface-white">
      <span className="section-label">{label}</span>
      <strong className={tone === 'err' ? 'metric-value ao-num text-err' : 'metric-value ao-num'}>{value}</strong>
    </div>
  );
}

function Meter({ percent, tone }: { readonly percent: number; readonly tone: 'ok' | 'err' | 'neutral' }): ReactNode {
  return (
    <div className="meter">
      <span className={`meter-fill is-${tone}`} style={{ width: `${String(percent)}%` }} />
    </div>
  );
}