/**
 * 临时验收 stdio 进程生命周期：连接、到期/撤回/漂移退出与脱敏事件保留。
 */
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AcceptanceGuardError, appendAcceptanceEvent, startAcceptanceWatch } from '@ao/core';
import type { AcceptanceContext } from '@ao/core';

export interface AcceptanceStdioSnapshotLifecycle {
  readonly verifyFinalSnapshot: () => void;
  readonly checkSnapshotIdentity: () => void;
}

export async function runAcceptanceStdioServer(
  server: Server,
  close: () => Promise<void>,
  context: AcceptanceContext,
  snapshotLifecycle?: AcceptanceStdioSnapshotLifecycle,
): Promise<void> {
  let shuttingDown = false;
  let watch: ReturnType<typeof startAcceptanceWatch> | null = null;
  let finalTimer: NodeJS.Timeout | undefined;

  const shutdown = async (code: number, event?: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (event !== undefined) appendAcceptanceEvent(context, event);
    watch?.stop();
    if (finalTimer !== undefined) clearTimeout(finalTimer);
    try {
      await close();
    } catch {
      // 关闭失败仍确保进程退出，避免许可到期后悬挂。
    } finally {
      process.exit(code);
    }
  };

  watch = startAcceptanceWatch(context, () => {
    void shutdown(2);
  }, {
    ...(snapshotLifecycle === undefined ? {} : { onTick: snapshotLifecycle.checkSnapshotIdentity }),
  });
  if (snapshotLifecycle !== undefined) {
    const validFrom = Date.parse(context.permit.valid_from);
    const validTo = Date.parse(context.permit.valid_to);
    const leadMs = Math.min(120_000, Math.max(1_000, Math.floor((validTo - validFrom) / 3)));
    const delay = Math.max(0, validTo - leadMs - Date.now());
    finalTimer = setTimeout(() => {
      if (shuttingDown) return;
      try {
        snapshotLifecycle.verifyFinalSnapshot();
      } catch (error) {
        appendAcceptanceEvent(context, 'guard_stop',
          error instanceof AcceptanceGuardError ? error.code : 'FINAL_VERIFY_FAILED');
        void shutdown(2);
      }
    }, delay);
    finalTimer.unref?.();
  }

  const finalizeBeforeExit = (): boolean => {
    if (snapshotLifecycle === undefined) return true;
    try {
      snapshotLifecycle.verifyFinalSnapshot();
      return true;
    } catch (error) {
      appendAcceptanceEvent(context, 'guard_stop',
        error instanceof AcceptanceGuardError ? error.code : 'FINAL_VERIFY_FAILED');
      return false;
    }
  };

  const handleClientClosed = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    watch?.stop();
    if (finalTimer !== undefined) clearTimeout(finalTimer);
    const ok = finalizeBeforeExit();
    appendAcceptanceEvent(context, ok ? 'transport_closed' : 'transport_closed_with_failure');
    void close().finally(() => process.exit(ok ? 0 : 2));
  };
  server.onclose = handleClientClosed;
  process.stdin.once('end', handleClientClosed);
  process.stdin.once('close', handleClientClosed);

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      if (shuttingDown) return;
      if (snapshotLifecycle !== undefined) {
        try {
          snapshotLifecycle.verifyFinalSnapshot();
        } catch (error) {
          appendAcceptanceEvent(context, 'guard_stop',
            error instanceof AcceptanceGuardError ? error.code : 'FINAL_VERIFY_FAILED');
          void shutdown(2);
          return;
        }
      }
      void shutdown(0, 'signal_stop');
    });
  }

  const transport = new StdioServerTransport();
  try {
    await server.connect(transport);
    appendAcceptanceEvent(context, 'mcp_started');
  } catch (error) {
    const reason = error instanceof AcceptanceGuardError ? error.code : 'transport_failed';
    appendAcceptanceEvent(context, 'start_failed', reason);
    await shutdown(2);
  }
}
