/**
 * 本地 Node Host 桥接：真实 @ao/host + 真实 @ao/mcp + 回环合成 Provider。
 * 运行库、合成契约与会话目录都在系统临时目录（仓库外），进程退出清理。
 * 浏览器只经 127.0.0.1 HTTP/SSE 消费 AO_EVENT；不直接触达文件系统或数据库。
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAoPiHost, toSse } from '@ao/host';
import { SYNTHETIC_DDA_CONTRACT } from '@ao/mcp';
import { startSyntheticProvider } from './synthetic-provider.mjs';
import { planOf, routeScenario, WORKORDER_CONTEXT } from './scenario-plan.mjs';

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_SKILLS_DIR = resolve(APP_ROOT, '../../skills');
const SYNTHETIC_API_KEY = 'sk-ao-workbench-SYNTHETIC-DO-NOT-LEAK-4f2a';
const MODEL_ID = 'ao-synthetic-1';
const MAX_BODY = 1_000_000;
const MAX_EVENTS = 500;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function envelopeOf(result) {
  const value = result?.result;
  const parsed = record(value);
  if (parsed !== null && typeof parsed.ok === 'boolean') {
    return { ok: parsed.ok, data: record(parsed.data) ?? {}, error: record(parsed.error) };
  }
  return { ok: result?.ok === true, data: record(value) ?? {}, error: null };
}

function requireText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new HttpError(400, `${label}不能为空`);
  }
  return value.trim();
}

function readJson(req) {
  return new Promise((resolveBody, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
      if (raw.length > MAX_BODY) {
        reject(new HttpError(413, '请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (raw.trim() === '') {
        resolveBody({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolveBody(record(parsed) ?? {});
      } catch {
        reject(new HttpError(400, '请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function writeJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

function serveStatic(root, req, res) {
  if (root === null) return false;
  const pathname = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
  const relative = normalize(pathname).replace(/^([/\\])+/, '');
  const target = resolve(root, relative === '' ? 'index.html' : relative);
  if (!target.startsWith(root + sep) && target !== join(root, 'index.html')) return false;
  const file = statSafe(target) ? target : join(root, 'index.html');
  if (!statSafe(file)) return false;
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
  return true;
}

function statSafe(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export async function startHostBridge(options = {}) {
  const startedAt = Date.now();
  const tempDir = mkdtempSync(join(tmpdir(), 'ao-workbench-'));
  const runtimeDbPath = join(tempDir, 'runtime.db');
  const contractPath = join(tempDir, 'dda-contract.json');
  const sessionDir = join(tempDir, 'sessions');
  writeFileSync(contractPath, JSON.stringify(SYNTHETIC_DDA_CONTRACT), 'utf8');

  const provider = await startSyntheticProvider();
  const model = {
    provider: 'ao-synthetic',
    modelId: MODEL_ID,
    apiKey: SYNTHETIC_API_KEY,
    providerConfig: {
      name: 'AO Synthetic Provider',
      api: 'openai-completions',
      baseUrl: provider.baseUrl,
      models: [
        {
          id: MODEL_ID,
          name: 'AO Synthetic 1',
          api: 'openai-completions',
          baseUrl: provider.baseUrl,
          reasoning: false,
          input: ['text'],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128_000,
          maxTokens: 4_096,
        },
      ],
    },
  };

  const host = createAoPiHost({
    runtimeDbPath,
    ddaContractPath: contractPath,
    skillsDir: options.skillsDir ?? DEFAULT_SKILLS_DIR,
    model,
    cwd: tempDir,
    sessionDir,
    persistSessions: false,
  });

  const events = [];
  const replay = [];
  const sseClients = new Set();
  const eventListeners = new Set();
  const actionContexts = new Map();
  const decisions = new Map();
  const pendingActions = new Set();
  let closed = false;
  let runContext = null;
  let actionInFlight = false;
  let allowedHosts = new Set();
  let allowedOrigins = new Set();

  const broadcast = (event) => {
    events.push(event);
    replay.push(event);
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    if (replay.length > MAX_EVENTS) replay.splice(0, replay.length - MAX_EVENTS);
    const payload = toSse(event);
    for (const client of [...sseClients]) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
    for (const listener of [...eventListeners]) {
      try {
        listener(event);
      } catch {
        // 观察者异常不阻断 Host 事件流
      }
    }
  };

  const unsubscribeHost = host.subscribe((event) => {
    if (runContext !== null) {
      if (event.type === 'tool.call') {
        runContext.calls.push({
          callId: event.callId,
          server: event.server,
          tool: event.tool,
          args: event.args,
        });
      } else if (event.type === 'tool.result') {
        const call = runContext.calls.find((entry) => entry.callId === event.callId);
        runContext.results.push({
          call,
          tool: call?.tool ?? '',
          result: event.result,
        });
      }
    }
    registerActionContext(event);
    broadcast(event);
  });

  let opened;
  try {
    opened = await host.open();
  } catch (error) {
    unsubscribeHost();
    await provider.close();
    await rm(tempDir, { recursive: true, force: true });
    throw error;
  }

  const skills = [...opened.skills];
  const tools = [...opened.tools];

  const contextCall = (context, tool) =>
    [...context.calls].reverse().find((entry) => entry.tool === tool) ?? null;

  const contextResult = (context, tool) =>
    [...context.results].reverse().find((entry) => entry.tool === tool)?.result ?? null;

  const execute = async (server, tool, args) => {
    const result = await host.executeTool({ server, tool, args });
    return envelopeOf(result);
  };

  const cardKeyOf = (event) => `${event.requestId}:${String(event.seq)}`;

  function registerActionContext(event) {
    if (event.type === 'card.render') {
      const payload = record(event.payload) ?? {};
      const data = record(payload['data']) ?? payload;
      const key = cardKeyOf(event);
      if (event.cardType === 'E0ApprovalCard') {
        const approvalId = data['approval_id'];
        const productId = data['product_id'] ?? WORKORDER_CONTEXT.product_id;
        const vocabValue = runContext === null ? null : contextResult(runContext, 'dka_lookup_benefit_vocab');
        const vocabEnvelope = record(vocabValue);
        const vocab =
          vocabEnvelope !== null && typeof vocabEnvelope['ok'] === 'boolean'
            ? record(vocabEnvelope['data'])
            : vocabEnvelope;
        const entries = Array.isArray(vocab?.['entries']) ? vocab['entries'] : [];
        const first = record(entries[0]);
        const benefitId = first?.['benefit_rule_id'];
        const templates = Array.isArray(first?.['translated_b_templates']) ? first['translated_b_templates'] : [];
        if (typeof approvalId === 'string' && typeof productId === 'string') {
          actionContexts.set(key, {
            kind: 'e0',
            approvalId,
            productId,
            benefitId: typeof benefitId === 'string' ? benefitId : null,
            benefitText: typeof templates[0] === 'string' ? templates[0] : null,
          });
        }
      } else if (event.cardType === 'Q4InterceptCard') {
        const call = runContext === null ? null : contextCall(runContext, 'ao_eval_map_and_push');
        const args = record(call?.args);
        if (args !== null) {
          actionContexts.set(key, {
            kind: 'q4',
            args,
            productId: args['product_id'],
            entityId: args['entity_id'],
          });
        }
      } else if (event.cardType === 'AssortmentHealthCard') {
        const call = runContext === null ? null : contextCall(runContext, 'ao_optimize_assortment');
        const args = record(call?.args);
        const planId = data['plan_id'];
        if (args !== null && typeof planId === 'string') {
          actionContexts.set(key, { kind: 'assortment', args, planId });
        }
      } else if (event.cardType === 'TransferAuditCard') {
        const suggestions = Array.isArray(data['transfer_suggestions']) ? data['transfer_suggestions'] : [];
        const rows = suggestions
          .map((entry) => record(entry))
          .filter((entry) => entry !== null && typeof entry['ledger_id'] === 'string')
          .map((entry) => ({ ledgerId: entry['ledger_id'], productId: data['product_id'] }));
        if (rows.length > 0) actionContexts.set(key, { kind: 'transfer', rows });
      }
      return;
    }
    if (event.type === 'tool.result') {
      const data = record(record(event.result)?.['data']);
      if (
        data !== null &&
        Array.isArray(data['new_positive_terms']) &&
        data['evolution_id'] === null &&
        typeof data['product_id'] === 'string'
      ) {
        actionContexts.set(`gov:${event.callId}`, {
          kind: 'governance',
          productId: data['product_id'],
          terms: data['new_positive_terms'].filter((term) => typeof term === 'string'),
        });
      }
    }
  }

  const requireActionContext = (body, kind) => {
    const key = requireText(body.cardKey, '卡片标识');
    const context = actionContexts.get(key);
    if (context === undefined || context.kind !== kind) {
      throw new HttpError(409, '该卡片的动作上下文不存在或已失效，请重新发起对应任务');
    }
    return { key, context };
  };

  const requireMatch = (actual, expected, label) => {
    if (actual !== expected) {
      throw new HttpError(409, `${label}与卡片绑定对象不一致，已拒绝执行`);
    }
  };

  const actions = {
    async 'e0.approve'(body, context) {
      const approvalId = requireText(body.approvalId, '审批号');
      requireMatch(approvalId, context.approvalId, '审批号');
      const productId = requireText(body.productId, '商品');
      requireMatch(productId, context.productId, '商品');
      const reviewerId = requireText(body.reviewerId, '合成审批人');
      if (context.benefitId === null || context.benefitText === null) {
        throw new HttpError(409, '缺少词库利益点，无法签发工单');
      }
      const approve = await execute('ao-runtime-mcp', 'ao_draft_and_approve_e0', {
        action: 'approve',
        product_id: productId,
        approval_id: approvalId,
        reviewer_id: reviewerId,
        review_note: '合成演练审批通过，非真实业务审批',
      });
      if (!approve.ok) return { ok: false, error: '背书审批未通过' };
      const order = await execute('ao-runtime-mcp', 'ao_issue_content_workorder', {
        ...WORKORDER_CONTEXT,
        product_id: productId,
        selected_benefit_id: context.benefitId,
        selected_benefit_text: context.benefitText,
      });
      if (!order.ok) return { ok: false, error: '工单签发未通过' };
      const code = record(order.data)?.['work_order_code'];
      return {
        ok: true,
        status: 'approved',
        objectId: approvalId,
        summary: typeof code === 'string' ? `已批准并签发工单 ${code}` : '已批准并签发工单',
      };
    },
    async 'e0.reject'(body, context) {
      const approvalId = requireText(body.approvalId, '审批号');
      requireMatch(approvalId, context.approvalId, '审批号');
      const productId = requireText(body.productId, '商品');
      requireMatch(productId, context.productId, '商品');
      const reviewerId = requireText(body.reviewerId, '合成审批人');
      const rejected = await execute('ao-runtime-mcp', 'ao_draft_and_approve_e0', {
        action: 'reject',
        product_id: productId,
        approval_id: approvalId,
        reviewer_id: reviewerId,
        review_note: '合成演练驳回，非真实业务审批',
      });
      return rejected.ok
        ? { ok: true, status: 'rejected', objectId: approvalId, summary: '已驳回草案' }
        : { ok: false, error: '驳回未生效' };
    },
    async 'q4.release'(body, context) {
      const productId = requireText(body.productId, '商品');
      requireMatch(productId, context.productId, '商品');
      const entityId = requireText(body.entityId, '门店');
      requireMatch(entityId, context.entityId, '门店');
      const reason = requireText(body.reason, '特批理由');
      if (reason.length < 10) throw new HttpError(400, '特批理由不足 10 字');
      const operatorId = requireText(body.operatorId, '合成操作人');
      const released = await execute('ao-runtime-mcp', 'ao_eval_map_and_push', {
        ...context.args,
        q4_override_reason: reason,
        operator_id: operatorId,
      });
      if (!released.ok) return { ok: false, error: '放行未通过' };
      const auditId = record(released.data)?.['override_audit_id'];
      return {
        ok: true,
        status: 'released',
        objectId: `${productId}:${entityId}`,
        summary: typeof auditId === 'string' ? `已放行（审计 ${auditId}）` : '已放行',
      };
    },
    async 'assortment.replace'(body, context) {
      const planId = requireText(body.planId, '排品方案');
      requireMatch(planId, context.planId, '排品方案');
      const replaced = await execute('ao-runtime-mcp', 'ao_optimize_assortment', {
        ...context.args,
        auto_replace_risks: true,
      });
      if (!replaced.ok) return { ok: false, error: '补位未通过' };
      const kicked = Array.isArray(record(replaced.data)?.['kicked_and_replaced'])
        ? record(replaced.data)['kicked_and_replaced'].length
        : 0;
      return { ok: true, status: 'replaced', objectId: planId, summary: `已踢出 ${String(kicked)} 款并补位` };
    },
    async 'transfer.adopt'(body, context) {
      return decideTransfer(body, context, 'adopt');
    },
    async 'transfer.reject'(body, context) {
      return decideTransfer(body, context, 'reject');
    },
    async 'governance.adopt'(body, context) {
      const productId = requireText(body.productId, '商品');
      requireMatch(productId, context.productId, '商品');
      const approvedBy = requireText(body.approvedBy, '合成治理审批人');
      if (context.terms.length === 0) return { ok: false, error: '没有可采纳的好评词' };
      const adopted = await execute('ao-runtime-mcp', 'ao_review_e1_and_export_proposal', {
        product_id: productId,
        action: 'adopt_v2_b',
        adopted_benefit_terms: context.terms,
        approved_by: approvedBy,
      });
      if (!adopted.ok) return { ok: false, error: '采纳未通过' };
      return { ok: true, status: 'adopted', objectId: productId, summary: `已采纳 ${String(context.terms.length)} 个好评词` };
    },
    async 'governance.export'(body, context) {
      const productId = requireText(body.productId, '商品');
      requireMatch(productId, context.productId, '商品');
      const approvedBy = requireText(body.approvedBy, '合成治理审批人');
      const exported = await execute('ao-runtime-mcp', 'ao_review_e1_and_export_proposal', {
        product_id: productId,
        action: 'export_proposal',
        approved_by: approvedBy,
      });
      if (!exported.ok) return { ok: false, error: '导出未通过' };
      const batch = record(record(exported.data)?.['governance_proposal_bundle'])?.['proposal_batch_id'];
      return {
        ok: true,
        status: 'exported',
        objectId: productId,
        summary: typeof batch === 'string' ? `已导出治理提案 ${batch}` : '已导出治理提案',
      };
    },
  };

  const decideTransfer = async (body, context, action) => {
    const ledgerId = requireText(body.ledgerId, '调拨台账编号');
    const row = context.rows.find((entry) => entry.ledgerId === ledgerId);
    if (row === undefined) throw new HttpError(409, '调拨台账编号与卡片绑定对象不一致，已拒绝执行');
    const productId = requireText(body.productId, '商品');
    requireMatch(productId, row.productId, '商品');
    const decidedBy = requireText(body.decidedBy, '合成决策人');
    const decided = await execute('ao-runtime-mcp', 'ao_audit_channel_transfer_and_eval', {
      product_id: productId,
      action,
      ledger_id: ledgerId,
      decision_note: '合成演练决策，非真实业务决策',
      decided_by: decidedBy,
    });
    if (!decided.ok) return { ok: false, error: action === 'adopt' ? '采纳未通过' : '驳回未通过' };
    return {
      ok: true,
      status: action === 'adopt' ? 'adopted' : 'rejected',
      objectId: ledgerId,
      summary: action === 'adopt' ? '已采纳调拨建议' : '已驳回调拨建议',
    };
  };

  const CONTEXT_KIND = {
    'e0.approve': 'e0',
    'e0.reject': 'e0',
    'q4.release': 'q4',
    'assortment.replace': 'assortment',
    'transfer.adopt': 'transfer',
    'transfer.reject': 'transfer',
    'governance.adopt': 'governance',
    'governance.export': 'governance',
  };

  const decisionObjectId = (kind, body, context) => {
    if (kind === 'e0.approve' || kind === 'e0.reject') return context.approvalId;
    if (kind === 'q4.release') return `${context.productId}:${context.entityId}`;
    if (kind === 'assortment.replace') return context.planId;
    if (kind === 'transfer.adopt' || kind === 'transfer.reject') return body.ledgerId;
    return context.productId;
  };

  const admitRequest = (req, url) => {
    if (!url.pathname.startsWith('/api/')) return;
    const host = req.headers.host;
    if (typeof host !== 'string' || !allowedHosts.has(host)) {
      throw new HttpError(403, '请求来源未被允许');
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !allowedOrigins.has(origin)) {
      throw new HttpError(403, '请求来源未被允许');
    }
    if (req.method === 'POST' && (url.pathname === '/api/prompt' || url.pathname === '/api/actions')) {
      const contentType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') {
        throw new HttpError(415, '写请求必须使用 application/json');
      }
    }
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      admitRequest(req, url);
      if (url.pathname === '/api/health') {
        writeJson(res, 200, {
          ok: true,
          ready: true,
          sessionId: opened.sessionId,
          skills: skills.length,
          tools: tools.length,
          uptimeMs: Date.now() - startedAt,
        });
        return;
      }
      if (url.pathname === '/api/status') {
        writeJson(res, 200, { skills, tools, sessionId: opened.sessionId, model: MODEL_ID });
        return;
      }
      if (url.pathname === '/api/events') {
        const after = Number(url.searchParams.get('after') ?? '0');
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
          'x-content-type-options': 'nosniff',
        });
        res.write('retry: 1500\n\n');
        for (const event of replay) {
          if (event.seq > after) res.write(toSse(event));
        }
        sseClients.add(res);
        const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
        req.on('close', () => {
          clearInterval(heartbeat);
          sseClients.delete(res);
        });
        return;
      }
      if (url.pathname === '/api/prompt' && req.method === 'POST') {
        const body = await readJson(req);
        const text = requireText(body.text, '指令');
        if (host.status.busy) throw new HttpError(409, '会话忙，请等待当前任务结束');
        if (actionInFlight) throw new HttpError(409, '正在处理审批动作，请稍后');
        const scenarioId = routeScenario(text);
        runContext = { scenarioId: planOf(scenarioId) === null ? null : scenarioId, calls: [], results: [] };
        const result = await host.prompt(text);
        writeJson(res, 200, result);
        return;
      }
      if (url.pathname === '/api/actions' && req.method === 'POST') {
        const body = await readJson(req);
        const kind = requireText(body.kind, '动作');
        const handler = actions[kind];
        const contextKind = CONTEXT_KIND[kind];
        if (handler === undefined || contextKind === undefined) throw new HttpError(400, `不支持的动作：${kind}`);
        if (host.status.busy) throw new HttpError(409, '会话忙，请等待当前任务结束');
        if (actionInFlight) throw new HttpError(409, '已有审批动作在执行');
        const { key, context } = requireActionContext(body, contextKind);
        const objectId = decisionObjectId(kind, body, context);
        const decisionKey = `${key}:${kind}:${String(objectId)}`;
        const previous = decisions.get(decisionKey);
        if (previous !== undefined) {
          writeJson(res, 200, { ...previous, kind, cardKey: key });
          return;
        }
        if (pendingActions.has(decisionKey)) throw new HttpError(409, '该卡片动作正在处理，请勿重复提交');
        actionInFlight = true;
        pendingActions.add(decisionKey);
        try {
          const outcome = await handler(body, context);
          if (outcome.ok) decisions.set(decisionKey, outcome);
          writeJson(res, 200, {
            ...outcome,
            kind,
            cardKey: key,
          });
        } finally {
          pendingActions.delete(decisionKey);
          actionInFlight = false;
        }
        return;
      }
      if (url.pathname === '/api/session/clear' && req.method === 'POST') {
        if (host.status.busy || actionInFlight) throw new HttpError(409, '会话忙，请等待当前任务结束后再清空');
        runContext = null;
        replay.length = 0;
        writeJson(res, 200, { ok: true });
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        writeJson(res, 404, { error: '未知接口' });
        return;
      }
      if (!serveStatic(options.staticDir ?? null, req, res)) {
        writeJson(res, 404, { error: '未找到静态资源' });
      }
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!res.headersSent) {
        writeJson(res, status, { error: error instanceof Error ? error.message : String(error) });
      } else {
        res.end();
      }
    }
  });

  await new Promise((resolveListen) => {
    server.listen(options.port ?? 0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('Host 桥接未能监听端口');
  }
  const actualPort = address.port;
  const hostList = options.allowedHosts ?? [`127.0.0.1:${String(actualPort)}`, `localhost:${String(actualPort)}`];
  allowedHosts = new Set(hostList);
  allowedOrigins = new Set(hostList.flatMap((host) => [`http://${host}`, `https://${host}`]));

  return {
    port: address.port,
    url: `http://127.0.0.1:${String(address.port)}`,
    skills,
    tools,
    sessionId: opened.sessionId,
    events: () => [...events],
    onEvent(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    async close() {
      if (closed) return;
      closed = true;
      for (const client of sseClients) {
        try {
          client.end();
        } catch {
          // 已断开
        }
      }
      sseClients.clear();
      eventListeners.clear();
      await new Promise((resolveClose, rejectClose) => {
        server.close((error) => {
          if (error) rejectClose(error);
          else resolveClose();
        });
        // SSE/keep-alive 连接可能阻止 server.close 回调；先主动断开，再等待关闭完成。
        server.closeAllConnections?.();
      });
      await host.close();
      unsubscribeHost();
      await provider.close();
      await rm(tempDir, { recursive: true, force: true });
    },
  };
}