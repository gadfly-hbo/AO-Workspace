import type { ReactNode } from 'react';
import type { TraceEntry } from '@/types';
import { Badge, Fold } from '@/components/ui';

const SERVER_LABELS: Readonly<Record<string, string>> = {
  'upstream-readonly-mcp': '只读资产',
  'ao-runtime-mcp': '执行引擎',
};

export function TraceList({ traces }: { readonly traces: readonly TraceEntry[] }): ReactNode {
  if (traces.length === 0) {
    return <div className="muted-text">暂无工具调用。发起一次运营任务后，这里会显示真实 MCP 调用链。</div>;
  }
  return (
    <>
      {traces.map((trace) => {
        const blocked = trace.errorCode !== undefined;
        return (
          <article
            key={trace.callId}
            className={`trace-item ${blocked ? 'is-blocked' : ''}`}
            data-testid="trace-item"
          >
            <div className="flex-between">
              <Badge tone={blocked ? 'err' : trace.ok === true ? 'ok' : 'neutral'}>
                {SERVER_LABELS[trace.server] ?? trace.server}
              </Badge>
              <span className="muted-text ao-num">
                {trace.durationMs === undefined ? '进行中' : `${String(trace.durationMs)} ms`}
              </span>
            </div>
            <code className="trace-tool">{trace.tool}</code>
            {blocked ? (
              <div className="trace-error">
                <code className="code-tag">{trace.errorCode}</code>
                {trace.recoveryAction === undefined ? null : (
                  <div className="muted-text">恢复动作 {trace.recoveryAction}</div>
                )}
              </div>
            ) : null}
            <Fold label="展开入参 / 出参 JSON">
              <pre className="trace-json">
                {JSON.stringify({ request: trace.args, response: trace.result ?? null }, null, 2)}
              </pre>
              {trace.traceability === undefined ? null : (
                <div className="muted-text">溯源 {trace.traceability.dda_snapshot_id}</div>
              )}
            </Fold>
          </article>
        );
      })}
    </>
  );
}