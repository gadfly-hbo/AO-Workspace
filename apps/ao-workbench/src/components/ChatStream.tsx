import type { ReactNode } from 'react';
import type { CardInstance, ChatMessage } from '@/types';
import { skillNameOf } from '@/lib/scenarios';
import { CardHost } from '@/components/cards/CardHost';
import type { CardActions } from '@/components/cards/actions';

function AgentCards({
  cards,
  actions,
}: {
  readonly cards: readonly CardInstance[];
  readonly actions: CardActions;
}): ReactNode {
  return cards.map((card) => <CardHost key={card.key} card={card} actions={actions} />);
}

export function ChatStream({
  messages,
  actions,
}: {
  readonly messages: readonly ChatMessage[];
  readonly actions: CardActions;
}): ReactNode {
  return (
    <>
      {messages.map((message) =>
        message.role === 'user' ? (
          <div key={message.id} className="msg-user">
            <div className="msg-head">
              <strong>运营负责人</strong>
              <span className="muted-text ao-num">{message.time}</span>
            </div>
            <p className="msg-user-body">{message.text}</p>
          </div>
        ) : (
          <div key={message.id} className="msg-agent">
            <div className="msg-head">
              <strong>AO 运营助手</strong>
              <span className="ao-badge ao-badge-brand">{skillNameOf(message.skill ?? '')}</span>
              <span className="muted-text ao-num">{message.time}</span>
            </div>
            {message.text === '' ? null : (
              <div className="msg-agent-text">
                {message.text
                  .split(/\n{2,}/)
                  .filter((paragraph) => paragraph.trim() !== '')
                  .map((paragraph) => (
                    <p key={paragraph.slice(0, 24)}>{paragraph}</p>
                  ))}
              </div>
            )}
            <AgentCards cards={message.cards} actions={actions} />
          </div>
        ),
      )}
    </>
  );
}