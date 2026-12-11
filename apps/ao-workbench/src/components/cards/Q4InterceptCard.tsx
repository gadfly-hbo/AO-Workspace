import { useState } from 'react';
import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentQ4 } from '@/lib/cards';
import { Badge, OptionCard } from '@/components/ui';
import { SYNTHETIC_NOTE, SYNTHETIC_OPERATORS } from './actions';
import type { CardActions } from './actions';

export function Q4InterceptCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentQ4(card.payload);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const released = view.released || card.status === 'released';
  const releasePending = actions.isPending(card.key, 'q4.release');
  const release = view.options.find((option) => option.id === 'release');
  const swap = view.options.find((option) => option.id === 'switch');
  const inputId = `q4-reason-${String(card.seq)}`;
  const liveError =
    reason.trim().length > 0 && reason.trim().length < view.minReason
      ? `理由不足 ${String(view.minReason)} 字，请补充特批依据`
      : null;

  const submit = (): void => {
    if (reason.trim().length < view.minReason) {
      setError(`理由不足 ${String(view.minReason)} 字，请补充特批依据`);
      return;
    }
    setError(null);
    actions.onAction({
      kind: 'q4.release',
      cardKey: card.key,
      reason: reason.trim(),
      operatorId: SYNTHETIC_OPERATORS.operator,
      productId: view.productId,
      entityId: view.entityId,
    });
  };

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title">
          {view.entityId} × {view.productId}
        </strong>
        <Badge tone={released ? 'neutral' : 'err'}>
          {released ? '已特批放行' : '不建议推 · 需特批'}
        </Badge>
      </div>

      <div className="flex-row">
        <Badge tone="err" >
          款式吸引力 {view.mScore === null ? '见轨迹' : String(view.mScore)}
        </Badge>
        <Badge tone="err">购买顺畅度 {view.aScore === null ? '见轨迹' : String(view.aScore)}</Badge>
        <span className="muted-text">该款为不建议推商品，强制主推需填写 ≥{String(view.minReason)} 字特批理由。</span>
      </div>

      {released ? (
        <div className="stack-sm">
          <div className="muted-text">
            已记录特批理由与审计编号。{card.outcome === undefined ? '' : card.outcome}
          </div>
          <div className="flex-row">
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m3')}>
              看匹配
            </button>
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
              看轨迹
            </button>
          </div>
        </div>
      ) : (
        <div className="grid-2">
          {release === undefined ? null : (
            <OptionCard option={release}>
              <div className="stack-sm">
                <label htmlFor={inputId} className="field-label">
                  特批理由（≥{String(view.minReason)} 字）
                </label>
                <textarea
                  id={inputId}
                  rows={3}
                  className="field-textarea"
                  value={reason}
                  placeholder="填写特批依据，例如：配合户外专场试陈列 5 件，观察试穿转化"
                  aria-invalid={error !== null}
                  aria-describedby={`${inputId}-help ${inputId}-error`}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (error !== null) setError(null);
                  }}
                />
                <div id={`${inputId}-help`} className="muted-text ao-num">
                  {reason.trim().length}/{view.minReason} 字
                </div>
                <div id={`${inputId}-error`} className="field-error" role="alert">
                  {error ?? liveError ?? ''}
                </div>
                <button
                  type="button"
                  className="ao-btn ao-btn-danger ao-btn-sm"
                  disabled={releasePending || reason.trim().length < view.minReason}
                  onClick={submit}
                >
                  放行
                </button>
              </div>
            </OptionCard>
          )}
          {swap === undefined ? null : (
            <OptionCard option={swap}>
              <button
                type="button"
                className="ao-btn ao-btn-secondary ao-btn-sm"
                onClick={() => actions.onFollowUp('换一款更适合的主推款')}
              >
                换款
              </button>
            </OptionCard>
          )}
        </div>
      )}

      <div className="muted-text">
        合成操作人：<span className="ao-num">{SYNTHETIC_OPERATORS.operator}</span>（{SYNTHETIC_NOTE}）
      </div>
      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m3')}>
          看匹配
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
      </div>
    </div>
  );
}