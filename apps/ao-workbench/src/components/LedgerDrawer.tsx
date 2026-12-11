import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { LedgerEntry, TraceabilityShape } from '@/types';
import { Alert } from '@/components/ui';
import { LedgerPanel } from './LedgerPanel';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * 冻结 Demo 的右侧台账抽屉壳层（切片 1 静态壳，内容复用共享运行台账）。
 * 支持 Escape（由 App 统一）、backdrop 关闭与 Tab 焦点约束。
 */
export function LedgerDrawer({
  open,
  provenance,
  ledger,
  onClose,
}: {
  readonly open: boolean;
  readonly provenance: TraceabilityShape | null;
  readonly ledger: readonly LedgerEntry[];
  readonly onClose: () => void;
}): ReactNode {
  const panel = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => {
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div id="ledger-drawer" className="drawer-backdrop is-open" onClick={onClose}>
      <section
        ref={panel}
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const nodes = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
          const first = nodes[0];
          const last = nodes[nodes.length - 1];
          if (first === undefined || last === undefined) return;
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <div className="drawer-header">
          <div>
            <span className="section-label">CONTRACT &amp; AO RUNTIME</span>
            <h2 id="drawer-title" className="drawer-title">
              契约溯源与运行台账
            </h2>
          </div>
          <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="drawer-ribbon">
          <Alert tone="ok">写入目标：AO Runtime DB · 上游 DDA / DKA / DOA 零写回（双模实时同步）</Alert>
        </div>
        <div className="drawer-body">
          <LedgerPanel provenance={provenance} ledger={ledger} />
        </div>
      </section>
    </div>
  );
}