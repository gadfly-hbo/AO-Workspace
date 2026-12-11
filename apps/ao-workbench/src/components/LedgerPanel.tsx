import type { ReactNode } from 'react';
import type { LedgerEntry, TraceabilityShape } from '@/types';
import { FAIL_CLOSED_CODES, PROVENANCE_FIELDS, PROVENANCE_LABELS, recoveryActionOf } from '@/lib/scenarios';
import { Fold } from '@/components/ui';

export function LedgerPanel({
  provenance,
  ledger,
}: {
  readonly provenance: TraceabilityShape | null;
  readonly ledger: readonly LedgerEntry[];
}): ReactNode {
  return (
    <div className="stack-md">
      <div className="stack-sm">
        <span className="section-label">5 项强制溯源</span>
        <div className="provenance-grid">
          {PROVENANCE_FIELDS.map((field) => (
            <div key={field} className="provenance-cell">
              <span className="muted-text">{PROVENANCE_LABELS[field]}</span>
              <code className="code-tag">{provenance === null ? '未提供' : provenance[field]}</code>
            </div>
          ))}
        </div>
        <Fold label="展开完整 7 项溯源与时间">
          <pre className="trace-json">{JSON.stringify(provenance, null, 2)}</pre>
        </Fold>
      </div>

      <div className="stack-sm">
        <div className="flex-between">
          <span className="section-label">运行台账</span>
          <span className="muted-text ao-num">{String(ledger.length)} 条</span>
        </div>
        {ledger.length === 0 ? (
          <div className="muted-text">暂无写入。审批、放行、排品、工单与调拨会实时落在这里。</div>
        ) : (
          <div className="ledger-list">
            {ledger.map((entry) => (
              <div key={entry.key} className="ledger-row">
                <div className="flex-between">
                  <strong>{entry.summary}</strong>
                  <span className="muted-text ao-num">{entry.time}</span>
                </div>
                <div className="flex-row">
                  <code className="code-tag">{entry.table}</code>
                  <code className="code-tag ao-num">{entry.recordId}</code>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Fold label="展开 7 类 Fail-Closed 原始错误码">
        <div className="stack-sm">
          {FAIL_CLOSED_CODES.map((code) => (
            <div key={code} className="code-row">
              <code className="code-tag">{code}</code>
              <span className="muted-text">{recoveryActionOf(code) ?? '未提供恢复动作'}</span>
            </div>
          ))}
        </div>
      </Fold>
    </div>
  );
}