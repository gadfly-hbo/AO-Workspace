import type { ReactNode } from 'react';
import type { SessionInfo } from '@/types';
import { MCP_SERVERS } from '@/lib/scenarios';
import { Alert, Badge } from '@/components/ui';

/**
 * 切片 1 的 MCP 资产静态壳：只展示两个 MCP Server 的资产身份与工具数量；
 * 工具名与实时状态由后续切片的 Host 事件接线补充。
 */
export function McpAssets({ session }: { readonly session: SessionInfo }): ReactNode {
  return (
    <div className="stack-md">
      <Alert tone="neutral">
        上游 DDA / DKA / DOA 严格只读，唯一写通道为 <code className="code-tag">ao-runtime-mcp</code>
        （仅写 AO Runtime DB）。
      </Alert>
      <div className="muted-text ao-num">
        {session.tools.length === 0 ? '等待 Host 连接' : `Host 已连接 ${String(session.tools.length)} 项工具`}
      </div>
      {MCP_SERVERS.map((server) => (
        <article key={server.id} className="mcp-asset" data-testid="mcp-asset">
          <div className="flex-between">
            <code className="mcp-asset-id">{server.id}</code>
            <Badge tone="ok">{`${server.mode} · ${String(server.tools)} 工具`}</Badge>
          </div>
          <div className="muted-text">{server.summary}</div>
          <div className="muted-text">
            契约 <code className="code-tag">{server.contract}</code>
          </div>
        </article>
      ))}
    </div>
  );
}