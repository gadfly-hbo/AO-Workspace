import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRuntimeEventBus } from '@ao/core';
import { createAoPiHost } from './host.js';
import type { AoPiHost } from './host.js';
import type { PresentationEvent } from './events.js';
import {
  REPO_ROOT,
  TEST_API_KEY,
  createHostFixture,
  mockModelConfig,
  startMockModelServer,
} from './test-support.js';
import type { HostFixture, MockModelServer } from './test-support.js';

async function waitFor(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor 超时');
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}

interface Harness {
  readonly server: MockModelServer;
  readonly fixture: HostFixture;
  readonly host: AoPiHost;
  readonly events: PresentationEvent[];
}

const harnesses: Array<() => Promise<void>> = [];

async function harness(mode: 'complete' | 'hold' | 'error' = 'complete', options: {
  persistSessions?: boolean;
  injectedBus?: boolean;
} = {}): Promise<Harness> {
  const server = await startMockModelServer(mode);
  const fixture = createHostFixture(REPO_ROOT);
  fixture.setModel(mockModelConfig(server));
  const runtimeEvents = options.injectedBus === true ? createRuntimeEventBus() : undefined;
  const host = createAoPiHost(
    fixture.options({
      ...(options.persistSessions === true ? { persistSessions: true } : {}),
      ...(runtimeEvents === undefined ? {} : { runtimeEvents }),
    }),
  );
  const events: PresentationEvent[] = [];
  host.subscribe((event) => events.push(event));
  harnesses.push(async () => {
    await host.close();
    await fixture.cleanup();
    await server.close();
  });
  return { server, fixture, host, events };
}

afterEach(async () => {
  for (const cleanup of harnesses.splice(0)) await cleanup();
});

describe('会话生命周期（H09）', () => {
  it('尚未 open 时会话操作 Fail-Closed 为 not_open；无 assistant 消息时禁止伪造工具上下文', async () => {
    const { host } = await harness('complete');
    await expect(host.prompt('x')).rejects.toMatchObject({ code: 'not_open' });
    await expect(
      host.executeTool({ server: 'ao-runtime-mcp', tool: 'ao_check_audience_and_pls', args: {} }),
    ).rejects.toMatchObject({ code: 'not_open' });
    await host.open();
    await expect(
      host.executeTool({ server: 'ao-runtime-mcp', tool: 'ao_check_audience_and_pls', args: {} }),
    ).rejects.toMatchObject({ code: 'tool_context_unavailable' });
  }, 60_000);

  it('忙时 session_busy；stop 中断后以 cancelled 收口且会话恢复空闲', async () => {
    const { host, server, events } = await harness('hold');
    await host.open();
    const running = host.prompt('进行中的请求');
    await waitFor(() => server.requests.length === 1);
    expect(host.status.busy).toBe(true);
    await expect(host.prompt('第二个请求')).rejects.toMatchObject({ code: 'session_busy' });
    await host.stop();
    const result = await running;
    expect(result.outcome).toBe('cancelled');
    expect(host.status.busy).toBe(false);
    const settled = events.filter((event) => event.type === 'run.settled');
    expect(settled).toHaveLength(1);
    expect(settled[0]).toMatchObject({ outcome: 'cancelled' });
    expect(events.some((event) => event.type === 'message.final')).toBe(false);
  }, 60_000);

  it('模型调用失败时 run.settled(failed) 携带稳定错误码且消息已脱敏', async () => {
    const { host, events } = await harness('error');
    await host.open();
    const result = await host.prompt('触发合成失败');
    expect(result.outcome).toBe('failed');
    expect(result.error?.code).toBe('run_failed');
    const settled = events.filter((event) => event.type === 'run.settled');
    expect(settled[0]).toMatchObject({ outcome: 'failed', error: { code: 'run_failed' } });
    expect(JSON.stringify(events)).not.toContain(TEST_API_KEY);
  }, 60_000);

  it('configure 递增 generation，旧 open/run 立即失效为 configuration_changed', async () => {
    const { host, server, events } = await harness('hold');
    const first = await host.open();
    expect(first.generation).toBe(1);
    const running = host.prompt('配置切换前的 run');
    await waitFor(() => server.requests.length === 1);
    const reopened = await host.configure({ model: mockModelConfig(server) });
    expect(reopened.generation).toBe(2);
    expect(reopened.sessionId).not.toBe(first.sessionId);
    const settled = await running;
    expect(settled.outcome).toBe('failed');
    expect(settled.error?.code).toBe('configuration_changed');
    const failedEvent = events.find(
      (event) => event.type === 'run.settled' && (event as { outcome: string }).outcome === 'failed',
    ) as { error?: { code?: string } } | undefined;
    expect(failedEvent?.error?.code).toBe('configuration_changed');
    expect(host.status.generation).toBe(2);
    expect(host.status.active).toBe(true);
  }, 60_000);

  it('close 在 run 中断时发送 run.settled(failed/closed)，重复 close 幂等且不再有事件', async () => {
    const { host, server, events } = await harness('hold');
    await host.open();
    const running = host.prompt('关闭前的 run');
    await waitFor(() => server.requests.length === 1);
    await host.close();
    const result = await running;
    expect(result.outcome).toBe('failed');
    expect(result.error?.code).toBe('closed');
    const settled = events.filter((event) => event.type === 'run.settled');
    expect(settled).toHaveLength(1);
    expect(settled[0]).toMatchObject({ outcome: 'failed', error: { code: 'closed' } });
    const count = events.length;
    await host.close();
    await host.close('unknown-session');
    expect(events.length).toBe(count);
    await expect(host.open()).rejects.toMatchObject({ code: 'closed' });
    expect(host.status.active).toBe(false);
  }, 60_000);

  it('注入的 runtimeEvents 不被 Host 关闭；自建总线随 close 释放', async () => {
    const bus = createRuntimeEventBus();
    const closeSpy = vi.spyOn(bus, 'close');
    const server = await startMockModelServer('complete');
    const fixture = createHostFixture(REPO_ROOT);
    fixture.setModel(mockModelConfig(server));
    const host = createAoPiHost(fixture.options({ runtimeEvents: bus }));
    await host.open();
    await host.close();
    expect(closeSpy).not.toHaveBeenCalled();
    expect(bus.subscriberCount).toBe(0);
    await fixture.cleanup();
    await server.close();
  }, 60_000);

  it('持久化模式只写受控 sessionDir，并在 message_end 后落 JSONL', async () => {
    const { host, fixture } = await harness('complete', { persistSessions: true });
    await host.open();
    await host.prompt('写一条持久化会话');
    expect(existsSync(fixture.sessionDir)).toBe(true);
    const entries = readdirSync(fixture.sessionDir);
    expect(entries.some((name) => name.endsWith('.jsonl'))).toBe(true);
    const rootEntries = readdirSync(fixture.dir).filter((name) => name !== 'runtime.db');
    for (const name of rootEntries) {
      expect(['runtime.db-wal', 'runtime.db-shm', 'dda-contract.json', 'ao-pi-sessions']).toContain(name);
    }
    expect(existsSync(join(fixture.dir, 'ao-pi-agent'))).toBe(false);
  }, 60_000);

  it('单个 listener 抛错被隔离并计数，不影响其它订阅者', async () => {
    const { host } = await harness('complete');
    const received: PresentationEvent[] = [];
    host.subscribe(() => {
      throw new Error('listener boom');
    });
    host.subscribe((event) => received.push(event));
    await host.open();
    const result = await host.prompt('驱动事件');
    expect(result.outcome).toBe('completed');
    expect(received.length).toBeGreaterThan(0);
    expect(host.status.listenerErrorCount).toBeGreaterThan(0);
  }, 60_000);

  it('stop 目标不匹配、configure 越权字段均 Fail-Closed', async () => {
    const { host } = await harness('complete');
    await host.open();
    await expect(host.stop('other-session')).rejects.toMatchObject({ code: 'session_not_found' });
    await expect(
      host.configure({ runtimeDbPath: '/tmp/other.db' } as never),
    ).rejects.toMatchObject({ code: 'configuration_invalid' });
    await expect(
      host.configure({ model: { provider: 'ao-test-provider', modelId: 'ao-mock-1', apiKey: '' } }),
    ).rejects.toMatchObject({ code: 'model_config_invalid' });
    await expect(
      host.configure({
        model: {
          provider: 'ao-test-provider',
          modelId: 'ao-mock-1',
          apiKey: TEST_API_KEY,
          providerConfig: { models: [] },
        },
      }),
    ).rejects.toMatchObject({ code: 'model_config_invalid' });
  }, 60_000);
});