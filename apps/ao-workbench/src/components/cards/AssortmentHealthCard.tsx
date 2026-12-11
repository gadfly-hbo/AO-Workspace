import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentAssortment } from '@/lib/cards';
import { Badge, Fold, OptionCard } from '@/components/ui';
import { SYNTHETIC_OPERATORS } from './actions';
import type { CardActions } from './actions';

export function AssortmentHealthCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentAssortment(card.payload);
  const replace = view.options.find((option) => option.id === 'replace');
  const keep = view.options.find((option) => option.id === 'keep');
  const applied = view.autoReplaceApplied || card.status === 'replaced';
  const replacePending = actions.isPending(card.key, 'assortment.replace');
  const total = view.mix.q1 + view.mix.q2 + view.mix.q3 + view.mix.q4 || 1;

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title">门店 {String(view.targetSlots)} 坑位排品方案</strong>
        <Badge tone={applied ? 'ok' : view.riskLights.sizeShortage || view.riskLights.q4Overflow ? 'err' : 'ok'}>
          {applied ? '已补位' : `${String(view.kicked.length)} 款风险待处理`}
        </Badge>
      </div>

      <div className="flex-row">
        <Badge tone="neutral">入选 {String(view.selectedCount)} / {String(view.targetSlots)} 坑</Badge>
        <span className="muted-text ao-num">方案 {view.planId}</span>
      </div>

      <div className="ratio-bar" aria-label="坑位角色配比条">
        <div className="mix-seg mix-q1" style={{ flexGrow: view.mix.q1 / total }}>主推</div>
        <div className="mix-seg mix-q2" style={{ flexGrow: view.mix.q2 / total }}>补券</div>
        <div className="mix-seg mix-q3" style={{ flexGrow: view.mix.q3 / total }}>换点</div>
        {view.mix.q4 > 0 ? (
          <div className="mix-seg mix-q4" style={{ flexGrow: view.mix.q4 / total }}>错配</div>
        ) : null}
      </div>

      <div className="flex-row">
        <Badge tone={view.riskLights.q4Overflow ? 'err' : 'ok'}>
          Q4 超标 {view.riskLights.q4Overflow ? '是' : '否'}
        </Badge>
        <Badge tone={view.riskLights.zeroReview ? 'err' : 'ok'}>
          0 评超标 {view.riskLights.zeroReview ? '是' : '否'}
        </Badge>
        <Badge tone={view.riskLights.sizeShortage ? 'err' : 'ok'}>
          断码 {view.riskLights.sizeShortage ? '是' : '否'}
        </Badge>
      </div>

      <div className="grid-2">
        {replace === undefined ? null : (
          <OptionCard option={{ ...replace, ...(applied ? { badge: '已执行' } : {}) }}>
            <button
              type="button"
              className="ao-btn ao-btn-primary ao-btn-sm"
              disabled={applied || replacePending}
              onClick={() => {
                actions.onAction({
                  kind: 'assortment.replace',
                  cardKey: card.key,
                  planId: view.planId,
                  operatorId: SYNTHETIC_OPERATORS.operator,
                });
              }}
            >
              补位
            </button>
          </OptionCard>
        )}
        {keep === undefined ? null : (
          <OptionCard option={keep}>
            <span className="muted-text">保留观察，不调用工具；可稍后重新体检</span>
          </OptionCard>
        )}
      </div>

      <Fold label="展开排品明细与完整方案 JSON">
        <div className="stack-sm">
          {view.kicked.length === 0 ? (
            <div className="muted-text">当前无踢出补位记录</div>
          ) : (
            <div className="muted-text">已踢出：{view.kicked.join(' · ')}</div>
          )}
          <pre className="trace-json">{JSON.stringify(card.payload, null, 2)}</pre>
        </div>
      </Fold>

      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m4')}>
          看试推
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
      </div>
    </div>
  );
}