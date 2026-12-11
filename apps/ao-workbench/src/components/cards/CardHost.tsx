import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import type { CardActions } from './actions';
import { AssortmentHealthCard } from './AssortmentHealthCard';
import { E0ApprovalCard } from './E0ApprovalCard';
import { GovernanceProposalCard } from './GovernanceProposalCard';
import { Q4InterceptCard } from './Q4InterceptCard';
import { TransferAuditCard } from './TransferAuditCard';
import { WorkOrderCard } from './WorkOrderCard';

export function CardHost({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  switch (card.cardType) {
    case 'E0ApprovalCard':
      return <E0ApprovalCard card={card} actions={actions} />;
    case 'Q4InterceptCard':
      return <Q4InterceptCard card={card} actions={actions} />;
    case 'AssortmentHealthCard':
      return <AssortmentHealthCard card={card} actions={actions} />;
    case 'WorkOrderCard':
      return <WorkOrderCard card={card} actions={actions} />;
    case 'TransferAuditCard':
      return <TransferAuditCard card={card} actions={actions} />;
    case 'GovernanceProposalCard':
      return <GovernanceProposalCard card={card} actions={actions} />;
    default:
      return null;
  }
}