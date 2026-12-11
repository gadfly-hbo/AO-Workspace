import { useState } from 'react';
import type { ReactNode } from 'react';
import type { CardInstance } from '@/types';
import { presentWorkOrder } from '@/lib/cards';
import { Badge, Fold } from '@/components/ui';
import type { CardActions } from './actions';

function copyText(text: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) {
    void navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

export function WorkOrderCard({
  card,
  actions,
}: {
  readonly card: CardInstance;
  readonly actions: CardActions;
}): ReactNode {
  const view = presentWorkOrder(card.payload);
  const [copied, setCopied] = useState(false);

  const copy = (): void => {
    const text = [
      `工单 ${view.code}`,
      `证据轨 ${view.evidence}`,
      `渠道 ${view.channel}`,
      ...view.blocks.map((block) => `[${block.slot}] ${block.content}`),
    ].join('\n');
    if (copyText(text)) {
      setCopied(true);
      actions.onToast('脚本已复制');
    } else {
      actions.onToast('当前浏览器不支持复制');
    }
  };

  return (
    <div className="decision-block">
      <div className="flex-between">
        <strong className="card-title ao-num">工单 {view.code}</strong>
        <Badge tone="ok">已签发生效</Badge>
      </div>
      <div className="flex-row">
        <Badge tone="ok">证据轨 {view.evidence}</Badge>
        <Badge tone="ok">{view.discountFloor}（合规）</Badge>
        <Badge tone="neutral">槽位序 {view.slotOrder.join(' → ')}</Badge>
      </div>

      <div className="grid-5" aria-label="5 渠道预览">
        {view.channels.map((channel) => (
          <div key={channel.id} className={`channel-cell ${channel.current ? 'is-current' : ''}`}>
            <span className="channel-name">{channel.label}</span>
            <span className="muted-text">{channel.current ? '本期' : '未签发'}</span>
          </div>
        ))}
      </div>

      <div className="surface-white stack-sm">
        {view.blocks.map((block) => (
          <div key={block.slot} className="block-row">
            <Badge tone={block.readonly ? 'neutral' : 'brand'}>
              {block.slot}
              {block.readonly ? ' 只读' : ''}
            </Badge>
            <span className="block-content">{block.content}</span>
          </div>
        ))}
      </div>

      <Fold label="展开完整 Manifest 与专业口径">
        <pre className="trace-json">{JSON.stringify(card.payload, null, 2)}</pre>
      </Fold>

      <div className="flex-row">
        <button type="button" className="ao-btn ao-btn-primary ao-btn-sm" onClick={copy}>
          复制
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={() => actions.onJumpModule('m5')}>
          看工单
        </button>
        <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={actions.onOpenTrace}>
          看轨迹
        </button>
        {copied ? <span className="muted-text">已复制</span> : null}
      </div>
    </div>
  );
}