import type { ClassicModule } from '@/types';

export const SYNTHETIC_OPERATORS = {
  reviewer: 'SYN-WORKBENCH-REVIEWER-01',
  operator: 'SYN-WORKBENCH-OPERATOR-01',
  governance: 'SYN-WORKBENCH-GOV-01',
} as const;

export const SYNTHETIC_NOTE = '合成演练操作人，非真实员工';

export interface CardActions {
  onAction(request: import('@/types').ActionRequest): void;
  isPending(cardKey: string, kind: import('@/types').ActionKind): boolean;
  onOpenTrace(): void;
  onJumpModule(module: ClassicModule): void;
  onFollowUp(text: string): void;
  onToast(message: string): void;
}