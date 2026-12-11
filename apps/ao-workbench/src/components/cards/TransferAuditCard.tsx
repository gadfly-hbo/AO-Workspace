import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentTransfer } from '@/lib/cards';
import { Alert, Badge, Fold } from '@/components/ui';
import { SYNTHETIC_NOTE, SYNTHETIC_OPERATORS } from './actions';
import type { CardActions } from './actions';

export function TransferAuditCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentTransfer(card.payload);
  const adopt = view.options.find((option) => option.id === 'adopt');
  const reject = view.options.find((option) => option.id === 'reject');
  const adoptPending = actions.isPending(card.key, 'transfer.adopt');
  const rejectPending = actions.isPending(card.key, 'transfer.reject');

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title">{view.productId} · 跨店调拨建议</strong>
        <Badge tone={view.insufficient ? 'err' : 'ok'}>
          {view.insufficient ? '样本不足' : `已购 ${view.buyerUv === null ? '待补充' : view.buyerUv.toLocaleString('zh-CN')} 人`}
        </Badge>
      </div>

      {view.insufficient ? (
        <Alert tone="err">
          近 30 天购买人数 {view.buyerUv === null ? '待补充' : view.buyerUv.toLocaleString('zh-CN')} 人，
          未达 {view.requiredUv === null ? '2,000' : view.requiredUv.toLocaleString('zh-CN')} 人门槛，
          暂不评估跨店调拨与匹配准确度。
        </Alert>
      ) : (
        <div className="stack-sm">
          {view.suggestions.length === 0 ? (
            <div className="muted-text">本次无待决策调拨建议</div>
          ) : (
            view.suggestions.map((suggestion) => {
              const rowState = card.rowStatus?.[suggestion.ledgerId] ?? suggestion.status;
              const pending = rowState === 'pending';
              return (
                <div key={suggestion.ledgerId} className="suggestion-row">
                  <div className="flex-between">
                    <span className="muted-text ao-num">{suggestion.ledgerId}</span>
                    <Badge tone={rowState === 'adopted' ? 'ok' : rowState === 'rejected' ? 'err' : 'neutral'}>
                      {rowState === 'adopted' ? '已采纳' : rowState === 'rejected' ? '已驳回' : '待决策'}
                    </Badge>
                  </div>
                  <div className="flex-row">
                    <span>{suggestion.sourceShopId} 匹配 {suggestion.sourceScore}</span>
                    <span className="muted-text">→</span>
                    <span>{suggestion.targetShopId} 匹配 {suggestion.targetScore}</span>
                    <Badge tone="ok">差值 +{suggestion.matchDelta}</Badge>
                  </div>
                  <div className="muted-text ao-num">
                    可调库存 {suggestion.stockQty} 件 · 建议调拨 {suggestion.suggestedQty} 件
                  </div>
                  <div className="flex-row">
                    <button
                      type="button"
                      className="ao-btn ao-btn-primary ao-btn-sm"
                      disabled={!pending || adoptPending || adopt === undefined}
                      onClick={() => {
                        actions.onAction({
                          kind: 'transfer.adopt',
                          cardKey: card.key,
                          ledgerId: suggestion.ledgerId,
                          decidedBy: SYNTHETIC_OPERATORS.operator,
                          productId: view.productId,
                        });
                      }}
                    >
                      采纳
                    </button>
                    <button
                      type="button"
                      className="ao-btn ao-btn-secondary ao-btn-sm"
                      disabled={!pending || rejectPending || reject === undefined}
                      onClick={() => {
                        actions.onAction({
                          kind: 'transfer.reject',
                          cardKey: card.key,
                          ledgerId: suggestion.ledgerId,
                          decidedBy: SYNTHETIC_OPERATORS.operator,
                          productId: view.productId,
                        });
                      }}
                    >
                      驳回
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {card.outcome !== undefined ? <div className="muted-text">{card.outcome}</div> : null}

      <div className="muted-text">
        合成决策人：<span className="ao-num">{SYNTHETIC_OPERATORS.operator}</span>（{SYNTHETIC_NOTE}）
      </div>

      <Fold label="展开调拨明细与专业口径">
        <div className="stack-sm">
          {view.insufficient && view.errorCode !== null ? (
            <div className="muted-text">原始错误码：<code className="code-tag">{view.errorCode}</code></div>
          ) : null}
          <pre className="trace-json">{JSON.stringify(card.payload, null, 2)}</pre>
        </div>
      </Fold>

      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m7')}>
          看调拨
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
      </div>
    </div>
  );
}