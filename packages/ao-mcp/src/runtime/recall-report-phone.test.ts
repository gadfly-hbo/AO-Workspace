import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { RUNTIME_DB_PATH_ENV } from '@ao/core';
import { createAoRuntimeServer } from './server.js';

const mocks = vi.hoisted(() => ({ reportIdCalls: 0 }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    randomBytes: (size: number, callback?: unknown) => {
      if (size === 8 && callback === undefined) {
        mocks.reportIdCalls += 1;
        if (mocks.reportIdCalls === 1) return Buffer.from('01234567890aaaaa', 'hex');
        if (mocks.reportIdCalls === 2) return Buffer.from('13000000000aaaaa', 'hex');
        return Buffer.from(mocks.reportIdCalls === 3 ? 'abcdef0123456789' : 'abcdef0123456790', 'hex');
      }
      return (actual.randomBytes as (n: number, cb?: unknown) => unknown)(size, callback);
    },
  };
});

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('日常报告生成链：合法随机编号误报固定合成回归', () => {
  it('随机编号含 11 位数字时重抽，报告成功且同参重新生成新编号', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ao-report-phone-'));
    tempDirs.push(root);
    const delivery = join(root, 'delivery');
    const dbDir = join(root, 'db');
    const secrets = join(root, 'secrets');
    mkdirSync(delivery, { recursive: true });
    mkdirSync(dbDir, { recursive: true });
    mkdirSync(secrets, { recursive: true });
    const hmacKeyPath = join(secrets, 'recall.hmac');
    writeFileSync(hmacKeyPath, Buffer.alloc(32, 7));
    const env = {
      [RUNTIME_DB_PATH_ENV]: join(dbDir, 'ao.sqlite'),
      AO_RECALL_EXPORT_DIR: join(root, 'exports'),
      AO_RECALL_DELIVERY_DIR: delivery,
      AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
    };
    const rt = createAoRuntimeServer({ env, includeRecall: true, now: () => new Date('2026-12-15T10:00:00.000Z') });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'ao-report-phone-test', version: '0.0.0' });
    await Promise.all([rt.server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const args = {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        store_codes: ['SHOP-SYN-KM-01'],
      };
      const res = await client.callTool({ name: 'ao_recall_diagnosis_report', arguments: args });
      const text = ((res.content as { text?: string }[]) ?? [])[0]?.text ?? '';
      expect(res.isError, text).toBe(false);
      const parsed = JSON.parse(text) as { data?: { report_id?: string; report_url?: string } };
      expect(parsed.data?.report_id).toBe('RPT-abcdef0123456789');
      expect(parsed.data?.report_url).toContain('RPT-abcdef0123456789');
      expect(mocks.reportIdCalls).toBeGreaterThanOrEqual(3);

      const res2 = await client.callTool({ name: 'ao_recall_diagnosis_report', arguments: args });
      const text2 = ((res2.content as { text?: string }[]) ?? [])[0]?.text ?? '';
      expect(res2.isError, text2).toBe(false);
      const parsed2 = JSON.parse(text2) as { data?: { report_id?: string; report_url?: string } };
      expect(parsed2.data?.report_id).toBe('RPT-abcdef0123456790');
      expect(parsed2.data?.report_url).not.toBe(parsed.data?.report_url);
    } finally {
      await client.close();
      await rt.close();
    }
  });
});
