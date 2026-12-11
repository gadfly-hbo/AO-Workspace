import type { ReactNode } from 'react';
import type { DecisionOptionView } from '@/lib/cards';

export function Badge({
  tone = 'neutral',
  children,
}: {
  readonly tone?: 'neutral' | 'ok' | 'err' | 'brand';
  readonly children: ReactNode;
}): ReactNode {
  return <span className={`ao-badge ao-badge-${tone}`}>{children}</span>;
}

export function SectionLabel({ children }: { readonly children: ReactNode }): ReactNode {
  return <span className="section-label">{children}</span>;
}

export function Fold({
  label,
  children,
  open = false,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly open?: boolean;
}): ReactNode {
  return (
    <details className="ao-fold" open={open}>
      <summary>{label}</summary>
      <div className="ao-fold-body">{children}</div>
    </details>
  );
}

export function OptionCard({
  option,
  children,
}: {
  readonly option: DecisionOptionView;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <div className={`option-card ${option.tone === 'primary' ? 'is-recommended' : ''}`}>
      <div className="stack-sm">
        <div className="flex-between">
          <Badge tone={option.badge === '推荐' || option.badge === '已生效' ? 'brand' : 'neutral'}>
            {option.badge}
          </Badge>
          <span className="muted-text ao-num">置信度 {option.confidence}</span>
        </div>
        <strong className="option-title">{option.title}</strong>
        <div className="option-meta">假设：{option.assumption}</div>
        <div className="option-meta">权衡：{option.tradeoff}</div>
      </div>
      {children}
    </div>
  );
}

export function Alert({
  tone,
  children,
}: {
  readonly tone: 'neutral' | 'ok' | 'err';
  readonly children: ReactNode;
}): ReactNode {
  return <div className={`alert-box alert-${tone}`}>{children}</div>;
}