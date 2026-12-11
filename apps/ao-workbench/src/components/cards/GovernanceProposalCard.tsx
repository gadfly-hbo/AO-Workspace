import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentGovernance } from '@/lib/cards';
import { Alert, Badge, Fold, OptionCard } from '@/components/ui';
import { SYNTHETIC_NOTE, SYNTHETIC_OPERATORS } from './actions';
import type { CardActions } from './actions';

export function GovernanceProposalCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentGovernance(card.payload);
  const adopted = card.status === 'adopted' || card.status === 'exported' || view.evolutionId !== null;
  const exported = card.status === 'exported';
  const adoptPending = actions.isPending(card.key, 'governance.adopt');
  const exportPending = actions.isPending(card.key, 'governance.export');
  const adopt = view.options.find((option) => option.id === 'adopt');
  const exportOption = view.options.find((option) => option.id === 'export');
  const decidedText =
    card.status === 'exported'
      ? '治理提案已导出，等待人工评审'
      : card.status === 'adopted'
        ? '已采纳并写入升级台账'
        : null;

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title">{view.productId} · 好评词升级主推卖点</strong>
        <Badge tone={view.unlocked ? 'ok' : 'err'}>
          {view.unlocked ? '可聚类复盘' : '评分样本未解锁'}
        </Badge>
      </div>

      {view.unlocked ? (
        <div className="stack-sm">
          <div className="flex-row">
            <Badge tone="neutral">{view.anomaly}</Badge>
            {view.terms.map((term) => (
              <Badge key={term} tone="brand">{term}</Badge>
            ))}
          </div>
          <div className="muted-text">
            建议将上述高频好评词升级为主推卖点；采纳后保留治理审批人字段，再导出治理提案包给人工评审。
          </div>
          <div className="grid-2">
            {adopt === undefined ? null : (
              <OptionCard option={{ ...adopt, ...(adopted ? { badge: '已生效' } : {}) }}>
                <button
                  type="button"
                  className="ao-btn ao-btn-primary ao-btn-sm"
                  disabled={adopted || adoptPending || adopt.disabled === true}
                  onClick={() => {
                    actions.onAction({
                      kind: 'governance.adopt',
                      cardKey: card.key,
                      approvedBy: SYNTHETIC_OPERATORS.governance,
                      productId: view.productId,
                    });
                  }}
                >
                  采纳
                </button>
              </OptionCard>
            )}
            {exportOption === undefined ? null : (
              <OptionCard option={exportOption}>
                <button
                  type="button"
                  className="ao-btn ao-btn-secondary ao-btn-sm"
                  disabled={!adopted || exported || exportPending}
                  onClick={() => {
                    actions.onAction({
                      kind: 'governance.export',
                      cardKey: card.key,
                      approvedBy: SYNTHETIC_OPERATORS.governance,
                      productId: view.productId,
                    });
                  }}
                >
                  导出
                </button>
              </OptionCard>
            )}
          </div>
        </div>
      ) : (
        <Alert tone="neutral">
          上架未满 14 天或有效评价不足 20 条，口碑聚类保持锁定；原始错误码在轨迹中保留。
        </Alert>
      )}

      {decidedText === null ? null : <div className="muted-text">{decidedText}</div>}

      <div className="muted-text">
        合成治理审批人：<span className="ao-num">{SYNTHETIC_OPERATORS.governance}</span>（{SYNTHETIC_NOTE}）
      </div>

      <Fold label="展开治理提案与专业口径">
        <pre className="trace-json">{JSON.stringify(card.payload, null, 2)}</pre>
      </Fold>

      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m6')}>
          看复盘
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
      </div>
    </div>
  );
}