#!/usr/bin/env node
/**
 * G03-WB-01·002 A 阶段临时验收：显式只读预览进程（非正式端口）。
 * 仅接受签名临时许可 + 权威撤回 + 唯一运行占用；到期/撤回/漂移即关闭并保留脱敏事件。
 */
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import {
  AcceptanceGuardError,
  appendAcceptanceEvent,
  assertAcceptanceRoleOccupancy,
  claimAcceptanceRole,
  loadAcceptanceContext,
  startAcceptanceWatch,
} from '@ao/core';
import { parseDecisionServerCliArgs } from '../cli-start.js';
import { createRecallDecisionServer } from '../server.js';

function fail(message: string): never {
  throw new AcceptanceGuardError('ACCEPTANCE_SCOPE_INVALID', message);
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function assertPreviewDeliveryDir(
  permit: { readonly evidence_root: string },
  env: Readonly<Record<string, string | undefined>>,
): string {
  const evidenceRoot = realpathSync.native(permit.evidence_root);
  const raw = (env['AO_RECALL_DELIVERY_DIR'] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) fail('预览必须显式配置私有 AO_RECALL_DELIVERY_DIR');
  if (!existsSync(raw)) fail('预览报告目录不存在');
  const st = lstatSync(raw);
  if (!st.isDirectory() || st.isSymbolicLink()) fail('预览报告目录必须为真实目录');
  const real = realpathSync.native(raw);
  if (!isInside(evidenceRoot, real)) fail('预览报告目录必须位于许可绑定的证据根内');
  if ((env['AO_RECALL_EXPORT_DIR'] ?? '').trim() !== '' ||
      (env['AO_RECALL_HMAC_KEY_PATH'] ?? '').trim() !== '') {
    fail('临时验收预览不得注入导出目录或正式 HMAC 密钥路径');
  }
  return real;
}

const { readOnlyPreview } = parseDecisionServerCliArgs(process.argv.slice(2));
if (!readOnlyPreview) {
  throw new AcceptanceGuardError('ACCEPTANCE_SCOPE_INVALID', '临时验收预览必须显式传入 --read-only-preview');
}
const env = process.env;
const executablePath = process.argv[1] ?? '';
const context = loadAcceptanceContext({
  env,
  role: 'preview',
  executablePath,
  now: new Date(),
});
const rawPort = (env['AO_RECALL_DECISION_PORT'] ?? '').trim();
if (!/^\d+$/.test(rawPort) || Number(rawPort) !== context.permit.preview.port ||
    context.permit.preview.port === 18799) {
  throw new AcceptanceGuardError('ACCEPTANCE_SCOPE_INVALID', '预览端口必须严格等于许可绑定的非正式端口');
}
const deliveryDir = assertPreviewDeliveryDir(context.permit, env);
claimAcceptanceRole(context, new Date());

const handle = await createRecallDecisionServer({
  env,
  readOnlyPreview: true,
  host: '127.0.0.1',
  port: context.permit.preview.port,
  deliveryDir,
  requestGuard: () => {
    const live = loadAcceptanceContext({
      env,
      role: 'preview',
      executablePath,
      now: new Date(),
      fullRelease: false,
    });
    assertAcceptanceRoleOccupancy(live, 'preview');
  },
});
process.stdout.write(
  `[ao-recall-acceptance-preview] listening on ${handle.baseUrl} (read-only preview)\n`,
);

let closing = false;
let watch: ReturnType<typeof startAcceptanceWatch> | null = null;
async function shutdown(code: number): Promise<void> {
  if (closing) return;
  closing = true;
  watch?.stop();
  try {
    await handle.close();
  } finally {
    process.exit(code);
  }
}
watch = startAcceptanceWatch(context, () => {
  void shutdown(2);
});
appendAcceptanceEvent(context, 'preview_started');
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    appendAcceptanceEvent(context, 'signal_stop');
    void shutdown(0);
  });
}
