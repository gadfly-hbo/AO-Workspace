/**
 * 独立极薄 RC 工单终审页 HTTP 服务（仅绑定 `127.0.0.1`，spec §5 / RH-HL-02 / RH-UI-01 / RH-UI-02）。
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { userInfo } from 'node:os';
import { join, sep } from 'node:path';
import {
  RUNTIME_DB_PATH_ENV,
  RecallKernelError,
  openRecallStore,
  recordHumanBatchDecision,
} from '@ao/core';
import type { RecallStore } from '@ao/core';
import { renderDecisionPageHtml } from './render-html.js';
import type { DecisionServerHandle, DecisionServerOptions } from './types.js';
import { assertDecisionOutputSafe, buildDecisionViewModel, redactPiiText } from './view-model.js';

export const DEFAULT_DECISION_HOST = '127.0.0.1';
export const DEFAULT_DECISION_PORT = 18799;
export const DEFAULT_TICKET_TTL_SECONDS = 1800;

export const DECISION_PORT_ENV = 'AO_RECALL_DECISION_PORT';
export const DECISION_TICKET_TTL_ENV = 'AO_RECALL_TICKET_TTL_SECONDS';
export const DECISION_DELIVERY_DIR_ENV = 'AO_RECALL_DELIVERY_DIR';

const MAX_BODY_BYTES = 16 * 1024;
const SPOOF_APPROVER_KEYS = ['approver_id', 'approver', 'actor', 'user'] as const;
const REPORT_FILENAME_RE = /^[A-Za-z0-9._-]+\.html$/;

const CSP_HEADER =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; font-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const REPORT_CSP_HEADER =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export class DecisionServerError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options: { readonly cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'DecisionServerError';
    this.code = code;
  }
}

/** 读取本机登录账户，绝不接受 Agent 或请求体传入覆盖。 */
export function resolveLocalLoginAccount(customResolver?: () => string): string {
  let username: string;
  try {
    username = customResolver ? customResolver() : userInfo().username;
  } catch (error) {
    throw new DecisionServerError(
      'APPROVER_ACCOUNT_UNAVAILABLE',
      '无法获取当前本机登录账户，拒绝启动人工签核通道',
      { cause: error },
    );
  }
  const trimmed = typeof username === 'string' ? username.trim() : '';
  if (trimmed === '') {
    throw new DecisionServerError(
      'APPROVER_ACCOUNT_UNAVAILABLE',
      '当前本机登录账户为空，拒绝签核操作',
    );
  }
  return trimmed;
}

function parsePort(options: DecisionServerOptions, env: Readonly<Record<string, string | undefined>>): number {
  if (options.port !== undefined) {
    if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
      throw new DecisionServerError('DECISION_PORT_INVALID', `端口号无效：${String(options.port)}`);
    }
    return options.port;
  }
  const raw = env[DECISION_PORT_ENV];
  if (raw === undefined || raw.trim() === '') return DEFAULT_DECISION_PORT;
  const num = Number(raw.trim());
  if (!Number.isInteger(num) || num < 0 || num > 65535) {
    throw new DecisionServerError('DECISION_PORT_INVALID', `${DECISION_PORT_ENV} 无效：${raw}`);
  }
  return num;
}

function parseTtlSeconds(
  options: DecisionServerOptions,
  env: Readonly<Record<string, string | undefined>>,
): number {
  if (options.ticketTtlSeconds !== undefined) {
    if (!Number.isFinite(options.ticketTtlSeconds) || options.ticketTtlSeconds <= 0) {
      throw new DecisionServerError('DECISION_TTL_INVALID', 'ticketTtlSeconds 必须是正数');
    }
    return options.ticketTtlSeconds;
  }
  const raw = env[DECISION_TICKET_TTL_ENV];
  if (raw === undefined || raw.trim() === '') return DEFAULT_TICKET_TTL_SECONDS;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num <= 0) {
    throw new DecisionServerError('DECISION_TTL_INVALID', `${DECISION_TICKET_TTL_ENV} 无效：${raw}`);
  }
  return num;
}

function applySecurityHeaders(
  res: ServerResponse,
  contentType: string,
  csp: string = CSP_HEADER,
): void {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  assertDecisionOutputSafe(serialized, 'api_response');
  applySecurityHeaders(res, 'application/json; charset=utf-8');
  res.statusCode = status;
  res.end(serialized);
}

function sendHtml(res: ServerResponse, status: number, html: string, csp: string = CSP_HEADER): void {
  assertDecisionOutputSafe(html, 'decision_page_html');
  applySecurityHeaders(res, 'text/html; charset=utf-8', csp);
  res.statusCode = status;
  res.end(html);
}

function sendApiError(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, {
    ok: false,
    error: { code, message: redactPiiText(message) },
  });
}

function safeDecodeTicket(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      reject(new DecisionServerError('INVALID_CONTENT_TYPE', 'Content-Type 必须为 application/json'));
      return;
    }
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let settled = false;
    req.on('data', (chunk: Uint8Array) => {
      if (settled) return;
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        req.pause();
        reject(new DecisionServerError('PAYLOAD_TOO_LARGE', '请求体超过 16KB 限制'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new DecisionServerError('INVALID_JSON_BODY', '请求体必须是 JSON 对象'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new DecisionServerError('INVALID_JSON_BODY', '请求体不是合法 JSON'));
      }
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function resolveDeliveryDirStatus(
  options: DecisionServerOptions,
  env: Readonly<Record<string, string | undefined>>,
): { readonly delivery_dir_configured: boolean; readonly reports_enabled: boolean } {
  const configuredDir = options.deliveryDir ?? env[DECISION_DELIVERY_DIR_ENV];
  const trimmedDir = configuredDir?.trim() ?? '';
  if (trimmedDir === '') {
    return { delivery_dir_configured: false, reports_enabled: false };
  }
  if (!existsSync(trimmedDir)) {
    return { delivery_dir_configured: true, reports_enabled: false };
  }
  try {
    return { delivery_dir_configured: true, reports_enabled: statSync(trimmedDir).isDirectory() };
  } catch {
    return { delivery_dir_configured: true, reports_enabled: false };
  }
}

export async function createRecallDecisionServer(
  options: DecisionServerOptions = {},
): Promise<DecisionServerHandle> {
  const host = options.host ?? DEFAULT_DECISION_HOST;
  if (host !== '127.0.0.1') {
    throw new DecisionServerError(
      'NON_LOOPBACK_HOST_FORBIDDEN',
      `终审页严禁监听非回环地址：${host}；仅允许 127.0.0.1`,
    );
  }
  const env = options.env ?? process.env;
  const port = parsePort(options, env);
  const ttlSeconds = parseTtlSeconds(options, env);
  const nowFn = options.now ?? (() => new Date());

  // 启动即验证本机登录账户与 DB 路径可打开（Fail-Closed）
  resolveLocalLoginAccount(options.resolveApprover);
  const store: RecallStore = openRecallStore(env[RUNTIME_DB_PATH_ENV]);
  let closed = false;
  let boundPort = port;

  const server = createServer((req, res) => {
    void (async () => {
      const hostHeader = req.headers.host;
      const expectedHost = `127.0.0.1:${String(boundPort)}`;
      if (hostHeader !== undefined && hostHeader.toLowerCase() !== expectedHost) {
        sendApiError(res, 403, 'FORBIDDEN_HOST', '拒绝非本机回环 Host 请求');
        return;
      }

      const reqUrl = new URL(req.url ?? '/', `http://${expectedHost}`);
      const path = reqUrl.pathname;
      const method = req.method ?? 'GET';

      if (method === 'GET' && path === '/health') {
        const deliveryStatus = resolveDeliveryDirStatus(options, env);
        sendJson(res, 200, {
          ok: true,
          service: 'ao-recall-decision',
          host: '127.0.0.1',
          ...deliveryStatus,
        });
        return;
      }

      const reportMatch = /^\/reports\/([^/]+)$/.exec(path);
      if (method === 'GET' && reportMatch !== null) {
        const filename = safeDecodeTicket(reportMatch[1]!);
        if (filename === null || filename.includes('..') || !REPORT_FILENAME_RE.test(filename)) {
          sendApiError(res, 400, 'RECALL_INPUT_INVALID', '报告文件名非法');
          return;
        }
        const configuredDir = options.deliveryDir ?? env[DECISION_DELIVERY_DIR_ENV];
        const trimmedDir = configuredDir?.trim() ?? '';
        if (trimmedDir === '' || !existsSync(trimmedDir)) {
          sendApiError(res, 404, 'NOT_FOUND', '未配置或未找到交付报告目录');
          return;
        }
        const realDir = realpathSync.native(trimmedDir);
        const candidatePath = join(realDir, filename);
        if (!existsSync(candidatePath)) {
          sendApiError(res, 404, 'NOT_FOUND', '未找到请求的 HTML 报告');
          return;
        }
        const realFile = realpathSync.native(candidatePath);
        if (realFile !== realDir && !realFile.startsWith(`${realDir}${sep}`)) {
          sendApiError(res, 403, 'FORBIDDEN_PATH', '拒绝读取交付目录之外的文件');
          return;
        }
        if (!statSync(realFile).isFile()) {
          sendApiError(res, 404, 'NOT_FOUND', '未找到请求的 HTML 报告');
          return;
        }
        const htmlContent = readFileSync(realFile, 'utf8');
        sendHtml(res, 200, htmlContent, REPORT_CSP_HEADER);
        return;
      }

      const pageMatch = /^\/decisions\/([^/]+)$/.exec(path);
      if (method === 'GET' && pageMatch !== null) {
        const ticket = safeDecodeTicket(pageMatch[1]!);
        const approverHint = resolveLocalLoginAccount(options.resolveApprover);
        const batch = ticket === null ? null : store.getBatchByTicket(ticket);
        const approval = batch === null ? null : store.getLatestApproval(batch.batch_id);
        const model = buildDecisionViewModel({
          ticket: ticket ?? pageMatch[1]!,
          batch,
          approval,
          nowMs: nowFn().getTime(),
          ttlSeconds,
          approverHint,
        });
        const status =
          model.ticket_state === 'invalid' ? 404 : model.ticket_state === 'expired' ? 410 : 200;
        sendHtml(res, status, renderDecisionPageHtml(model));
        return;
      }

      const apiGetMatch = /^\/api\/decisions\/([^/]+)$/.exec(path);
      if (method === 'GET' && apiGetMatch !== null) {
        const ticket = safeDecodeTicket(apiGetMatch[1]!);
        if (ticket === null) {
          sendApiError(res, 400, 'RECALL_INPUT_INVALID', '票据编号编码非法');
          return;
        }
        const approverHint = resolveLocalLoginAccount(options.resolveApprover);
        const batch = store.getBatchByTicket(ticket);
        const approval = batch === null ? null : store.getLatestApproval(batch.batch_id);
        const model = buildDecisionViewModel({
          ticket,
          batch,
          approval,
          nowMs: nowFn().getTime(),
          ttlSeconds,
          approverHint,
        });
        const status =
          model.ticket_state === 'invalid' ? 404 : model.ticket_state === 'expired' ? 410 : 200;
        sendJson(res, status, model);
        return;
      }

      const apiPostMatch = /^\/api\/decisions\/([^/]+)\/decide$/.exec(path);
      if (method === 'POST' && apiPostMatch !== null) {
        const ticket = safeDecodeTicket(apiPostMatch[1]!);
        if (ticket === null) {
          sendApiError(res, 400, 'RECALL_INPUT_INVALID', '票据编号编码非法');
          return;
        }
        const originHeader = req.headers.origin;
        const expectedOrigin = `http://${expectedHost}`;
        if (originHeader !== undefined && originHeader !== expectedOrigin) {
          sendApiError(res, 403, 'FORBIDDEN_ORIGIN', '拒绝跨源提交签核请求');
          return;
        }

        let body: Record<string, unknown>;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          if (error instanceof DecisionServerError) {
            if (error.code === 'PAYLOAD_TOO_LARGE') {
              res.setHeader('Connection', 'close');
              res.once('finish', () => {
                req.destroy();
              });
            }
            sendApiError(res, 400, error.code, error.message);
            return;
          }
          sendApiError(res, 400, 'INVALID_JSON_BODY', '无法解析请求体');
          return;
        }

        // RH-UI-02：严格拒绝任何来自页面/调用方的审批人覆写字段
        for (const forbiddenKey of SPOOF_APPROVER_KEYS) {
          if (Object.hasOwn(body, forbiddenKey)) {
            sendApiError(
              res,
              400,
              'APPROVER_OVERRIDE_FORBIDDEN',
              `禁止传入 ${forbiddenKey}；审批人身份强制由服务端本机登录账户确定`,
            );
            return;
          }
        }

        const approverId = resolveLocalLoginAccount(options.resolveApprover);
        const batch = store.getBatchByTicket(ticket);
        if (batch === null) {
          sendApiError(res, 404, 'TICKET_NOT_FOUND', '未找到对应签核票据');
          return;
        }
        const existingApproval = store.getLatestApproval(batch.batch_id);
        const view = buildDecisionViewModel({
          ticket,
          batch,
          approval: existingApproval,
          nowMs: nowFn().getTime(),
          ttlSeconds,
          approverHint: approverId,
        });
        if (view.ticket_state === 'approved' || view.ticket_state === 'rejected') {
          sendApiError(res, 409, 'TICKET_ALREADY_USED', '该一次性签核票据已使用，不得重复提交');
          return;
        }
        if (view.ticket_state === 'expired') {
          sendApiError(res, 410, 'TICKET_EXPIRED', '签核票据已过期，请重新预览生成新工单');
          return;
        }

        const decision = body['decision'];
        if (decision !== 'approved' && decision !== 'rejected') {
          sendApiError(res, 400, 'RECALL_INPUT_INVALID', 'decision 必须是 approved 或 rejected');
          return;
        }
        const expectedDigest = body['expected_summary_digest'];
        if (typeof expectedDigest !== 'string' || expectedDigest.trim() === '') {
          sendApiError(res, 400, 'RECALL_INPUT_INVALID', '缺少 expected_summary_digest');
          return;
        }
        const rejectNote = typeof body['reject_note'] === 'string' ? body['reject_note'] : undefined;

        try {
          const approval = recordHumanBatchDecision(
            {
              approval_ticket: ticket,
              decision,
              approver_id: approverId,
              expected_summary_digest: expectedDigest,
              ...(rejectNote === undefined ? {} : { reject_note: rejectNote }),
            },
            { store, now: nowFn },
          );
          sendJson(res, 200, {
            ok: true,
            approval,
            halt_agent: decision === 'rejected',
            next_step:
              decision === 'rejected'
                ? '工单已驳回，Agent 必须停顿，不得自动重试。'
                : '工单已批准，可继续执行受控导出。',
          });
        } catch (error) {
          if (error instanceof RecallKernelError) {
            const status = error.code === 'APPROVAL_FINGERPRINT_MISMATCH' ? 409 : 400;
            sendApiError(res, status, error.code, error.message);
            return;
          }
          throw error;
        }
        return;
      }

      sendApiError(res, 404, 'NOT_FOUND', '未找到请求路径');
    })().catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        try {
          sendApiError(res, 500, 'INTERNAL_ERROR', msg);
        } catch {
          applySecurityHeaders(res, 'application/json; charset=utf-8');
          res.statusCode = 500;
          res.end('{"ok":false,"error":{"code":"INTERNAL_ERROR","message":"服务内部异常"}}');
        }
      } else {
        res.end();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      store.close();
      reject(err);
    };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      const addr = server.address();
      if (addr !== null && typeof addr === 'object') {
        boundPort = addr.port;
      }
      resolve();
    });
  });

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await new Promise<void>((resolve) => {
      server.close(() => {
        store.close();
        resolve();
      });
    });
  };

  return Object.freeze({
    host: '127.0.0.1',
    port: boundPort,
    baseUrl: `http://127.0.0.1:${String(boundPort)}`,
    close,
  });
}
