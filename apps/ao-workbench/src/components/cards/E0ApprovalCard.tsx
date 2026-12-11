import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentE0 } from '@/lib/cards';
import { Badge, Fold, OptionCard } from '@/components/ui';
import { SYNTHETIC_NOTE, SYNTHETIC_OPERATORS } from './actions';
import type { CardActions } from './actions';

export function E0ApprovalCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentE0(card.payload);
  const approved = view.approved || card.status === 'approved';
  const rejected = card.status === 'rejected';
  const failed = card.status === 'failed';
  const approve = view.options.find((option) => option.id === 'approve');
  const reject = view.options.find((option) => option.id === 'reject');
  const approvePending = actions.isPending(card.key, 'e0.approve');
  const rejectPending = actions.isPending(card.key, 'e0.reject');

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title">
          {view.productId} · 上市前背书
        </strong>
        <Badge tone={approved ? 'ok' : rejected || failed ? 'err' : 'err'}>
          {approved ? '背书已生效' : rejected ? '已驳回' : failed ? '操作未完成' : '上市前背书待审批'}
        </Badge>
      </div>
      <div className="flex-row">
        <Badge tone="neutral">{view.badge}</Badge>
        <Badge tone={view.fabricationPassed === false ? 'err' : 'ok'}>
          {view.fabricationPassed === false ? '反编造校验未通过' : '反编造校验通过'}
        </Badge>
        {view.approvalId === null ? <Badge tone="neutral">草稿待保存</Badge> : null}
      </div>

      <div className="grid-2">
        {approve === undefined ? null : (
          <OptionCard option={approve}>
            <button
              type="button"
              className="ao-btn ao-btn-primary ao-btn-sm"
              disabled={approved || approvePending || view.approvalId === null || approve.disabled === true}
              onClick={() => {
                actions.onAction({
                  kind: 'e0.approve',
                  cardKey: card.key,
                  reviewerId: SYNTHETIC_OPERATORS.reviewer,
                  productId: view.productId,
                  ...(view.approvalId === null ? {} : { approvalId: view.approvalId }),
                });
              }}
            >
              批准
            </button>
          </OptionCard>
        )}
        {reject === undefined ? null : (
          <OptionCard option={reject}>
            <button
              type="button"
              className="ao-btn ao-btn-secondary ao-btn-sm"
              disabled={approved || rejected || rejectPending || view.approvalId === null || reject.disabled === true}
              onClick={() => {
                actions.onAction({
                  kind: 'e0.reject',
                  cardKey: card.key,
                  reviewerId: SYNTHETIC_OPERATORS.reviewer,
                  productId: view.productId,
                  ...(view.approvalId === null ? {} : { approvalId: view.approvalId }),
                });
              }}
            >
              驳回
            </button>
          </OptionCard>
        )}
      </div>

      <div className="muted-text">
        合成审批人：<span className="ao-num">{SYNTHETIC_OPERATORS.reviewer}</span>（{SYNTHETIC_NOTE}）
      </div>

      <Fold label="展开上市前背书草案明细（E0 核验）">
        <div className="stack-sm">
          <div>
            <strong>1. 面料与场景推理：</strong>
            {view.draft.physical}
          </div>
          <div>
            <strong>2. 延续款证据：</strong>
            {view.draft.continuation}
          </div>
          <div>
            <strong>3. 主播现场演示清单：</strong>
            {view.draft.checklist.length === 0 ? '未提供' : view.draft.checklist.join(' · ')}
          </div>
          <div>
            <strong>完整草案 JSON：</strong>
            <pre className="trace-json">{JSON.stringify(card.payload, null, 2)}</pre>
          </div>
        </div>
      </Fold>

      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m2')}>
          看卖点
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
      </div>
    </div>
  );
}