import type { ReactNode } from 'react';
import { SCENARIOS } from '@/lib/scenarios';

export function Composer({
  value,
  running,
  empty,
  onValue,
  onSend,
}: {
  readonly value: string;
  readonly running: boolean;
  readonly empty: boolean;
  readonly onValue: (text: string) => void;
  readonly onSend: (text: string) => void;
}): ReactNode {
  const submit = (): void => {
    const text = value.trim();
    if (text === '' || running) return;
    onSend(text);
  };

  return (
    <div className="agent-composer-wrap">
      <form
        className="composer-box"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor="agent-composer-input" className="sr-only">
          向 AO 运营助手下达指令（Enter 发送，Shift+Enter 换行）
        </label>
        <textarea
          id="agent-composer-input"
          rows={2}
          className="composer-textarea"
          value={value}
          placeholder="输入店铺、款号或运营需求（如：昆明店画像 / 奥莱店 / 6.8折 / 新品背书 / 不建议推 / 排品 / 调拨 / 口碑复盘）"
          onChange={(event) => onValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <button type="submit" className="ao-btn ao-btn-primary ao-btn-sm" disabled={running || value.trim() === ''}>
          发送
        </button>
      </form>
      {empty ? (
        <div className="empty-scenario-pills" aria-label="常用运营快捷指令">
          {SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className="quick-chip"
              disabled={running}
              onClick={() => onSend(scenario.prompt)}
            >
              {scenario.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}