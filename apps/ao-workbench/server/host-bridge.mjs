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
import { SYNTHETIC_DDA_CONTRACT, createSyntheticRuntimeBundleSource } from '@ao/mcp';
import { startSyntheticProvider } from './synthetic-provider.mjs';
import { planOf, routeScenario, WORKORDER_CONTEXT } from './scenario-plan.mjs';

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_SKILLS_DIR = resolve(APP_ROOT, '../../skills');
const SYNTHETIC_API_KEY = 'sk-ao-workbench-SYNTHETIC-DO-NOT-LEAK-4f2a';
const MODEL_ID = 'ao-synthetic-1';
const MAX_BODY = 1_000_000;
const MAX_EVENTS = 500;
/** 会话级 Map 容量上限（A5）：长会话只保留最近 500 条上下文/决策，防内存无界增长。 */
export const MAX_SESSION_MAP_ENTRIES = 500;

/**
 * 带上限的 Map：写入超限时按插入序淘汰最旧键（FIFO）。
 * 重复写入既有键沿用 Map 语义（原位更新、不改变插入顺序），因此淘汰顺序始终是「最早写入者先出」。
 * 只用于会话级缓存（动作上下文 / 决策回执）；调拨终态表 `transferTerminal` 不在本策略范围内。
 */
export class BoundedMap extends Map {
  #limit;

  constructor(limit = MAX_SESSION_MAP_ENTRIES) {
    super();
    this.#limit = limit;
  }

  set(key, value) {
    super.set(key, value);
    if (this.size > this.#limit) {
      const oldest = this.keys().next();
      if (oldest.done !== true) this.delete(oldest.value);
    }
    return this;
  }
}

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
  if (parsed !== null && (typeof parsed.ok === 'boolean' || parsed.error !== undefined)) {
    return {
      ok: parsed.ok === true,
      data: record(parsed.data) ?? {},
      error: record(parsed.error) ?? null,
    };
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
  const actionContexts = new BoundedMap();
  const decisions = new BoundedMap();
  const classicDecisions = new BoundedMap();
  // 调拨决策是终态：智能助手与经典动作共用同一张终态表，跨模式重复推进一律 409。
  const transferTerminal = new Map();
  const pendingActions = new Set();
  let closed = false;
  let runContext = null;
  let actionInFlight = false;
  let allowedHosts = new Set();
  let allowedOrigins = new Set();
  // 传统模式没有对话轮次；首次经典动作前先让 Host 产生一次真实 assistant 轮次，
  // 满足 Pi 1.9.1 嵌套工具管线的前置条件（不伪造对话，也不向 UI 广播这次内部轮次）。
  let sessionPrimed = false;
  let classicBootstrapping = false;
  const CLASSIC_CONTEXT_PROMPT = '传统模式经典动作上下文准备';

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
    if (classicBootstrapping) return;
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

  const ensureClassicContext = async () => {
    if (sessionPrimed) return;
    classicBootstrapping = true;
    try {
      await host.prompt(CLASSIC_CONTEXT_PROMPT);
      sessionPrimed = true;
    } finally {
      classicBootstrapping = false;
    }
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

  const actions = {    async 'e0.approve'(body, context) {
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

  // -------------------------------------------------------------------------
  // 经典动作（传统模式 M1–M7）：只映射可真实执行的合成 Host 对象。
  // 合成输入束（货盘候选池 / 预测候选账号）直接读自 @ao/mcp 的同一份 Host 数据，
  // 避免在桥接层复制候选清单；所有写入仍只经 ao-runtime-mcp 工具。
  // -------------------------------------------------------------------------
  const bundleSource = createSyntheticRuntimeBundleSource();
  const CLASSIC_SKUS = Object.freeze({
    'SM26Q4-D01': {
      m2: 'PROD-SYN-26Q4-001',
      m5: 'PROD-SYN-26Q4-001',
      // 路径 A 的 Host 合成预上市商品（M7 预测输入束只登记 301）。
      predict: 'PROD-SYN-26Q4-301',
    },
    'SM26Q4-D02': { m6: 'PROD-SYN-26Q4-203', m7Audit: 'PROD-SYN-26Q4-303' },
    'SM26Q4-D08': { m3: 'PROD-SYN-26Q4-014' },
  });
  const CLASSIC_ENTITIES = Object.freeze({
    'SH-KM01': { type: 'shop', id: 'SHOP-SYN-KM-01' },
    'SH-GZ02': { type: 'shop', id: 'SHOP-SYN-GZ-04' },
    'CA-DY01': { type: 'channel_account', id: 'ACC-SYN-DY-003' },
  });
  const CLASSIC_CHANNEL_TARGETS = Object.freeze({
    douyin_short_video: { type: 'channel_account', id: 'ACC-SYN-DY-003' },
    douyin_live: { type: 'channel_account', id: 'ACC-SYN-DY-003' },
    tmall_jd_pdp: { type: 'shop', id: 'SHOP-SYN-KM-01' },
    private_domain_1v1: { type: 'shop', id: 'SHOP-SYN-KM-01' },
    offline_store: { type: 'shop', id: 'SHOP-SYN-KM-01' },
  });
  const CLASSIC_RELEASE_PAIRS = Object.freeze({ 'SM26Q4-D08': 'SH-KM01' });
  const CLASSIC_M4_SCENES = new Set(['store_normal', 'store_promo', 'live_normal', 'live_promo']);
  // M7 路径 A 的合成候选账号（与 Host 预测输入束登记一致）。
  const CLASSIC_PREDICT_CANDIDATES = Object.freeze([
    'SHOP-SYN-KM-01',
    'SHOP-SYN-CD-02',
    'SHOP-SYN-SZ-05',
  ]);

  const syntheticIdentity = (value, label) => {
    const text = requireText(value, label);
    if (!/^SYN-[A-Za-z0-9-]+$/.test(text)) {
      throw new HttpError(400, `${label}必须是合成演练身份（SYN- 前缀）`);
    }
    return text;
  };

  const classicSku = (skuId) => {
    const binding = CLASSIC_SKUS[skuId] ?? {};
    return binding;
  };

  const classicProductOf = (skuId, field) => {
    const productId = classicSku(skuId)[field];
    if (typeof productId !== 'string') {
      throw new HttpError(409, `该款式未接入 Host ${field} 对象，已拒绝执行`);
    }
    return productId;
  };

  const readClassicDraft = (payload) => {
    const draft = record(payload);
    if (draft === null) throw new HttpError(400, '草案内容不能为空');
    const physical = requireText(draft['physical_inference'], '面料与保暖依据');
    const continuation = draft['continuation_proof'];
    const checklist = draft['live_demo_checklist'];
    if (!Array.isArray(checklist) || checklist.length === 0) {
      throw new HttpError(400, '主播现场演示清单至少 1 条');
    }
    return {
      physical_inference: physical,
      continuation_proof:
        typeof continuation === 'string' && continuation.trim() !== '' ? continuation.trim() : null,
      live_demo_checklist: checklist.map((item) => requireText(item, '演示清单条目')),
    };
  };

  const reasonLengthOf = (reason) => [...reason.trim()].length;

  const classicActions = {
    async 'classic.m2.draft'(body) {
      const skuId = requireText(body.skuId, '商品');
      const productId = classicProductOf(skuId, 'm2');
      const draft = readClassicDraft(body.draftPayload);
      await ensureClassicContext();
      const saved = await execute('ao-runtime-mcp', 'ao_draft_and_approve_e0', {
        action: 'save_draft',
        product_id: productId,
        draft_payload: draft,
      });
      if (!saved.ok) {
        return { ok: false, summary: '草案未保存', error: saved.error?.message ?? '草案未保存', errorCode: saved.error?.code ?? null };
      }
      const approvalId = record(saved.data)?.['approval_id'];
      const fabricationPassed = record(saved.data)?.['fabrication_check_passed'];
      if (fabricationPassed === false) {
        return {
          ok: false,
          status: 'pending',
          objectId: productId,
          summary: '草案未通过反编造校验',
          error: '草案含检测编号、虚构实拍等禁止表述，请移除后再起草',
          errorCode: 'E0_FABRICATION_BLOCKED',
          data: { approvalId: typeof approvalId === 'string' ? approvalId : null },
        };
      }
      return {
        ok: true,
        status: 'pending',
        objectId: productId,
        summary: '已保存上市前背书草案，等待人工审批',
        data: { approvalId: typeof approvalId === 'string' ? approvalId : null },
      };
    },
    async 'classic.m2.approve'(body) {
      return reviewClassicE0(body, 'approve');
    },
    async 'classic.m2.reject'(body) {
      return reviewClassicE0(body, 'reject');
    },
    async 'classic.m3.release'(body) {
      const skuId = requireText(body.skuId, '商品');
      const entityId = requireText(body.entityId, '门店');
      const productId = classicProductOf(skuId, 'm3');
      if (CLASSIC_RELEASE_PAIRS[skuId] !== entityId) {
        throw new HttpError(409, '店铺与款式的匹配对象不一致，已拒绝放行');
      }
      const entity = CLASSIC_ENTITIES[entityId];
      if (entity === undefined) throw new HttpError(409, '该实体未接入 Host 对象，已拒绝放行');
      const reason = requireText(body.reason, '特批理由');
      if (reasonLengthOf(reason) < 10) throw new HttpError(400, '特批理由不足 10 字');
      const operatorId = syntheticIdentity(body.operatorId, '合成操作人');
      await ensureClassicContext();
      const released = await execute('ao-runtime-mcp', 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: entity.type,
        entity_id: entity.id,
        product_id: productId,
        push_target: 'M5',
        q4_override_reason: reason,
        operator_id: operatorId,
      });
      if (!released.ok) {
        return {
          ok: false,
          summary: '特批放行未通过',
          error: released.error?.message ?? '特批放行未通过',
          errorCode: released.error?.code ?? null,
        };
      }
      const auditId = record(released.data)?.['override_audit_id'];
      return {
        ok: true,
        status: 'released',
        objectId: productId,
        summary: typeof auditId === 'string' ? `已特批放行（审计 ${auditId}）` : '已特批放行',
        data: {
          auditId: typeof auditId === 'string' ? auditId : null,
          reason,
          releasedAt: new Date().toISOString(),
        },
      };
    },
    async 'classic.m5.issue'(body) {
      const skuId = requireText(body.skuId, '商品');
      const productId = classicProductOf(skuId, 'm5');
      const entityId = requireText(body.entityId, '门店');
      const channel = requireText(body.channel, '渠道');
      if (!Object.hasOwn(CLASSIC_CHANNEL_TARGETS, channel)) throw new HttpError(400, `不支持的渠道：${channel}`);
      const target = CLASSIC_CHANNEL_TARGETS[channel];
      if (target === undefined) throw new HttpError(400, `不支持的渠道：${channel}`);
      const discount = body.discount;
      if (typeof discount !== 'number' || !Number.isFinite(discount)) {
        throw new HttpError(400, '执行折扣必须是数字');
      }
      if (discount < 7) throw new HttpError(400, '执行折扣低于 7.0 折底价红线');
      const operatorId = syntheticIdentity(body.operatorId, '合成操作人');
      const benefitId = requireText(body.benefitId, '利益点编号');
      const benefitText = requireText(body.benefitText, '利益点话术');
      const crowd = typeof body.crowd === 'string' ? body.crowd : '';
      // 折值单一真源：工单按 prompt_discount（比率，保留 2 位）签发，回执与台账一律取该比率换算回的折值，
      // 不再对请求原值单独舍入（两位小数半步输入曾导致台账显示与工单实际生效折扣相差 0.1 折）。
      const promptDiscount = Number((discount / 10).toFixed(2));
      const effectiveDiscount = Number((promptDiscount * 10).toFixed(2));
      await ensureClassicContext();
      const issued = await execute('ao-runtime-mcp', 'ao_issue_content_workorder', {
        product_id: productId,
        target_entity_type: target.type,
        target_entity_id: target.id,
        channel_code: channel,
        selected_benefit_id: benefitId,
        selected_benefit_text: benefitText,
        prompt_discount: promptDiscount,
        issued_by: operatorId,
      });
      if (!issued.ok) {
        return {
          ok: false,
          summary: issued.error?.code === 'E0_NOT_APPROVED' ? '上市前背书未审批，暂不能签发' : '工单签发未通过',
          error: issued.error?.message ?? '工单签发未通过',
          errorCode: issued.error?.code ?? null,
          data: { crowd, benefitId },
        };
      }
      const code = record(issued.data)?.['work_order_code'];
      return {
        ok: true,
        status: 'approved',
        objectId: productId,
        summary: typeof code === 'string' ? `已签发脚本工单 ${code}` : '已签发脚本工单',
        data: { workOrderCode: typeof code === 'string' ? code : null, productId, crowd, benefitId, channel, discount: effectiveDiscount },
      };
    },
    async 'classic.m4.replace'(body) {
      const entityId = requireText(body.entityId, '门店');
      const entity = CLASSIC_ENTITIES[entityId];
      if (entity === undefined) throw new HttpError(409, '该实体未接入 Host 货盘对象，已拒绝重算');
      const targetSlots = body.targetSlots;
      if (!Number.isInteger(targetSlots) || targetSlots < 1 || targetSlots > 200) {
        throw new HttpError(400, '目标坑位必须是 1–200 的整数');
      }
      const operatorId = syntheticIdentity(body.operatorId, '合成操作人');
      const scene = typeof body.scene === 'string' ? body.scene : 'store_normal';
      if (!CLASSIC_M4_SCENES.has(scene)) throw new HttpError(400, `不支持的试推场景：${scene}`);
      const bundle = bundleSource.getM4Bundle(entity.id);
      if (bundle === null) throw new HttpError(409, '该实体无 Host 合成货盘候选池，已拒绝重算');
      const candidateIds = [
        ...new Set([...bundle.candidates.map((entry) => entry.product_id), ...bundle.selected_product_ids]),
      ];
      if (candidateIds.length === 0) throw new HttpError(409, '没有可重算的货盘');
      const hostTargetSlots = Math.max(targetSlots, bundle.selected_product_ids.length);
      await ensureClassicContext();
      const replaced = await execute('ao-runtime-mcp', 'ao_optimize_assortment', {
        entity_type: entity.type,
        entity_id: entity.id,
        scene,
        target_slots_k: hostTargetSlots,
        candidate_product_ids: candidateIds,
        auto_replace_risks: true,
        persist_plan: true,
      });
      if (!replaced.ok) {
        return {
          ok: false,
          summary: '货盘补位未通过',
          error: replaced.error?.message ?? '货盘补位未通过',
          errorCode: replaced.error?.code ?? null,
          data: { planId: null, operatorId },
        };
      }
      const plan = record(replaced.data);
      const planId = plan?.['plan_id'];
      const kicked = Array.isArray(plan?.['kicked_and_replaced']) ? plan['kicked_and_replaced'] : [];
      return {
        ok: true,
        status: 'replaced',
        objectId: entityId,
        summary:
          typeof planId === 'string'
            ? `已重算排品方案 ${planId}，踢出 ${String(kicked.length)} 款并补位`
            : '已重算排品方案',
        data: {
          planId: typeof planId === 'string' ? planId : null,
          kicked: kicked.length,
          selectedCount: typeof plan?.['selected_count'] === 'number' ? plan['selected_count'] : null,
          hostTargetSlots,
          operatorId,
        },
      };
    },
    async 'classic.m6.adopt'(body) {
      const skuId = requireText(body.skuId, '商品');
      const productId = classicProductOf(skuId, 'm6');
      const word = requireText(body.word, '好评词');
      const approvedBy = syntheticIdentity(body.approvedBy, '合成治理审批人');
      await ensureClassicContext();
      const inspected = await execute('ao-runtime-mcp', 'ao_review_e1_and_export_proposal', {
        product_id: productId,
        action: 'inspect',
      });
      if (!inspected.ok) {
        return {
          ok: false,
          summary: '复盘巡检未通过',
          error: inspected.error?.message ?? '复盘巡检未通过',
          errorCode: inspected.error?.code ?? null,
        };
      }
      const terms = Array.isArray(record(inspected.data)?.['new_positive_terms'])
        ? record(inspected.data)['new_positive_terms'].filter((entry) => typeof entry === 'string')
        : [];
      const matched = terms.filter((term) => term.includes(word));
      if (matched.length === 0) {
        throw new HttpError(409, `好评词「${word}」不在真实买家好评词内，已拒绝采纳`);
      }
      const adopted = await execute('ao-runtime-mcp', 'ao_review_e1_and_export_proposal', {
        product_id: productId,
        action: 'adopt_v2_b',
        adopted_benefit_terms: matched,
        approved_by: approvedBy,
      });
      if (!adopted.ok) {
        const code = adopted.error?.code ?? '';
        if (code === 'M6_TERM_NOT_ADOPTABLE') {
          throw new HttpError(409, adopted.error?.message ?? '好评词不可采纳');
        }
        return {
          ok: false,
          summary: '好评词采纳未通过',
          error: adopted.error?.message ?? '好评词采纳未通过',
          errorCode: code === '' ? null : code,
        };
      }
      const data = record(adopted.data);
      const evolutionId = data?.['evolution_id'];
      const adoptedTerms = Array.isArray(data?.['adopted_v2_benefit'])
        ? data['adopted_v2_benefit']
            .map((entry) => record(entry)?.['term'])
            .filter((entry) => typeof entry === 'string')
        : matched;
      return {
        ok: true,
        status: 'adopted',
        objectId: productId,
        summary: `已采纳好评词「${word}」并升级卖点`,
        data: {
          evolutionId: typeof evolutionId === 'string' ? evolutionId : null,
          word,
          adoptedTerms,
        },
      };
    },
    async 'classic.m6.export'(body) {
      const skuId = requireText(body.skuId, '商品');
      const productId = classicProductOf(skuId, 'm6');
      const approvedBy = syntheticIdentity(body.approvedBy, '合成治理审批人');
      await ensureClassicContext();
      const exported = await execute('ao-runtime-mcp', 'ao_review_e1_and_export_proposal', {
        product_id: productId,
        action: 'export_proposal',
        approved_by: approvedBy,
      });
      if (!exported.ok) {
        return {
          ok: false,
          summary: '治理提案导出未通过',
          error: exported.error?.message ?? '治理提案导出未通过',
          errorCode: exported.error?.code ?? null,
        };
      }
      const batch = record(record(exported.data)?.['governance_proposal_bundle'])?.['proposal_batch_id'];
      return {
        ok: true,
        status: 'exported',
        objectId: productId,
        summary: typeof batch === 'string' ? `已导出治理提案 ${batch}` : '已导出治理提案',
        data: { proposalBatchId: typeof batch === 'string' ? batch : null },
      };
    },
    async 'classic.m7.predict'(body) {
      const skuId = requireText(body.skuId, '商品');
      const productId = classicProductOf(skuId, 'predict');
      await ensureClassicContext();
      const predicted = await execute('ao-runtime-mcp', 'ao_predict_channel_allocation', {
        product_ids: [productId],
        candidate_entity_ids: [...CLASSIC_PREDICT_CANDIDATES],
        persist_ledger: true,
      });
      if (!predicted.ok) {
        return {
          ok: false,
          summary: '外部预测模型未接入',
          error: predicted.error?.message ?? '外部预测模型未接入',
          errorCode: predicted.error?.code ?? 'M7_EXTERNAL_MODEL_UNAVAILABLE',
          data: { skuId, productId },
        };
      }
      const plan = record(predicted.data);
      const recommendations = Array.isArray(plan?.['recommendations']) ? plan['recommendations'] : [];
      return {
        ok: true,
        status: 'approved',
        objectId: productId,
        summary: `已返回 ${String(recommendations.length)} 条首发分货建议`,
        data: {
          requestId: plan?.['request_id'] ?? null,
          recommendations,
        },
      };
    },
    async 'classic.m7.transferAdopt'(body) {
      return decideClassicTransfer(body, 'adopt');
    },
    async 'classic.m7.transferReject'(body) {
      return decideClassicTransfer(body, 'reject');
    },
  };

  const decideClassicTransfer = async (body, action) => {
    const skuId = requireText(body.skuId, '商品');
    const productId = classicProductOf(skuId, 'm7Audit');
    const decidedBy = syntheticIdentity(body.decidedBy, '合成决策人');
    const terminal = transferTerminal.get(productId);
    if (terminal !== undefined) {
      throw new HttpError(409, `该款调拨决策已是终态（${terminal.status}），请勿重复推进`);
    }
    await ensureClassicContext();
    const audited = await execute('ao-runtime-mcp', 'ao_audit_channel_transfer_and_eval', {
      product_id: productId,
      action: 'audit',
    });
    if (!audited.ok) {
      return {
        ok: false,
        summary: '调拨审计未通过',
        error: audited.error?.message ?? '调拨审计未通过',
        errorCode: audited.error?.code ?? null,
      };
    }
    const suggestions = Array.isArray(record(audited.data)?.['transfer_suggestions'])
      ? record(audited.data)['transfer_suggestions']
      : [];
    const ledgerId = record(suggestions[0])?.['ledger_id'];
    if (typeof ledgerId !== 'string') {
      return {
        ok: false,
        summary: '当前没有需要跨店调拨的库存',
        error: '当前没有需要跨店调拨的库存',
        errorCode: null,
      };
    }
    const decided = await execute('ao-runtime-mcp', 'ao_audit_channel_transfer_and_eval', {
      product_id: productId,
      action,
      ledger_id: ledgerId,
      decision_note: '合成演练决策，非真实业务决策',
      decided_by: decidedBy,
    });
    if (!decided.ok) {
      const code = decided.error?.code ?? '';
      if (code === 'M7_LEDGER_ALREADY_DECIDED' || code === 'M7_LEDGER_NOT_FOUND') {
        throw new HttpError(409, decided.error?.message ?? '该调拨台账已处理，禁止重复推进');
      }
      return {
        ok: false,
        summary: action === 'adopt' ? '调拨采纳未通过' : '调拨驳回未通过',
        error: decided.error?.message ?? '调拨决策未通过',
        errorCode: code === '' ? null : code,
      };
    }
    const status = action === 'adopt' ? 'adopted' : 'rejected';
    transferTerminal.set(productId, { status, ledgerId });
    return {
      ok: true,
      status,
      objectId: productId,
      summary: action === 'adopt' ? `已采纳调拨建议（${ledgerId}）` : `已驳回跨店调拨建议（${ledgerId}）`,
      data: { ledgerId },
    };
  };

  const reviewClassicE0 = async (body, action) => {
    const skuId = requireText(body.skuId, '商品');
    const productId = classicProductOf(skuId, 'm2');
    const approvalId = requireText(body.approvalId, '审批号');
    const reviewerId = syntheticIdentity(body.reviewerId, '合成审批人');
    await ensureClassicContext();
    const reviewed = await execute('ao-runtime-mcp', 'ao_draft_and_approve_e0', {
      action,
      product_id: productId,
      approval_id: approvalId,
      reviewer_id: reviewerId,
      review_note: action === 'approve' ? '合成演练审批通过，非真实业务审批' : '合成演练驳回，非真实业务审批',
    });
    if (!reviewed.ok) {
      const code = reviewed.error?.code ?? '';
      const status = code === 'E0_APPROVAL_NOT_FOUND' || code === 'E0_PRODUCT_MISMATCH' ? 409 : 200;
      if (status === 409) throw new HttpError(409, reviewed.error?.message ?? '审批对象不一致');
      return {
        ok: false,
        summary: action === 'approve' ? '背书审批未通过' : '驳回未生效',
        error: reviewed.error?.message ?? '审批未生效',
        errorCode: code === '' ? null : code,
      };
    }
    const status = action === 'approve' ? 'approved' : 'rejected';
    return {
      ok: true,
      status,
      objectId: productId,
      summary: action === 'approve' ? '已批准上市前背书' : '已驳回上市前背书',
      data: { approvalId },
    };
  };

  // 幂等键只做去重索引，不替代入参校验：字段缺失时键仍可计算，由 handler 按序报错。
  const keyPart = (value) => (typeof value === 'string' ? value : String(value ?? ''));
  const CLASSIC_KEYS = {
    'classic.m2.draft': (body) => `m2.draft:${keyPart(body.skuId)}`,
    'classic.m2.approve': (body) =>
      `m2.approve:${keyPart(body.skuId)}:${keyPart(body.approvalId)}:${keyPart(body.reviewerId)}`,
    'classic.m2.reject': (body) =>
      `m2.reject:${keyPart(body.skuId)}:${keyPart(body.approvalId)}:${keyPart(body.reviewerId)}`,
    'classic.m3.release': (body) =>
      `m3.release:${keyPart(body.skuId)}:${keyPart(body.entityId)}:${keyPart(body.reason)}:${keyPart(body.operatorId)}`,
    'classic.m5.issue': (body) =>
      `m5.issue:${keyPart(body.skuId)}:${keyPart(body.entityId)}:${keyPart(body.channel)}:${keyPart(body.discount)}:${keyPart(body.benefitId)}:${keyPart(body.benefitText)}:${keyPart(body.crowd)}:${keyPart(body.operatorId)}`,
    'classic.m4.replace': (body) =>
      `m4.replace:${keyPart(body.entityId)}:${keyPart(body.targetSlots)}:${keyPart(body.scene)}:${keyPart(Array.isArray(body.productIds) ? body.productIds.join(',') : '')}:${keyPart(body.operatorId)}`,
    'classic.m6.adopt': (body) =>
      `m6.adopt:${keyPart(body.skuId)}:${keyPart(body.word)}:${keyPart(body.approvedBy)}`,
    'classic.m6.export': (body) =>
      `m6.export:${keyPart(body.skuId)}:${keyPart(body.approvedBy)}`,
    'classic.m7.predict': (body) => `m7.predict:${keyPart(body.skuId)}`,
    'classic.m7.transferAdopt': (body) =>
      `m7.transferAdopt:${keyPart(body.skuId)}:${keyPart(body.decidedBy)}`,
    'classic.m7.transferReject': (body) =>
      `m7.transferReject:${keyPart(body.skuId)}:${keyPart(body.decidedBy)}`,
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
    const status = action === 'adopt' ? 'adopted' : 'rejected';
    // 智能助手侧的调拨决策同样是终态：经典动作重复推进必须被阻断。
    transferTerminal.set(productId, { status, ledgerId });
    return {
      ok: true,
      status,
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
    if (
      req.method === 'POST' &&
      (url.pathname === '/api/prompt' ||
        url.pathname === '/api/actions' ||
        url.pathname === '/api/classic/actions')
    ) {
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
          service: 'ao-workbench-local',
          ...(typeof options.commit === 'string' && options.commit.length > 0 ? { commit: options.commit } : {}),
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
        sessionPrimed = true;
        writeJson(res, 200, result);
        return;
      }
      if (url.pathname === '/api/classic/actions' && req.method === 'POST') {
        const body = await readJson(req);
        const kind = requireText(body.kind, '动作');
        const handler = classicActions[kind];
        const keyOf = CLASSIC_KEYS[kind];
        if (handler === undefined || keyOf === undefined) {
          throw new HttpError(400, `不支持的动作：${kind}`);
        }
        if (host.status.busy) throw new HttpError(409, '会话忙，请等待当前任务结束');
        if (actionInFlight) throw new HttpError(409, '已有审批动作在执行');
        const decisionKey = keyOf(body);
        const cacheable = kind !== 'classic.m2.draft' && kind !== 'classic.m7.predict';
        const previous = cacheable ? classicDecisions.get(decisionKey) : undefined;
        if (previous !== undefined) {
          writeJson(res, 200, { ...previous, kind });
          return;
        }
        if (pendingActions.has(decisionKey)) throw new HttpError(409, '该动作正在处理，请勿重复提交');
        actionInFlight = true;
        pendingActions.add(decisionKey);
        try {
          const outcome = await handler(body);
          if (outcome.ok && cacheable) classicDecisions.set(decisionKey, outcome);
          writeJson(res, 200, { ...outcome, kind });
        } finally {
          pendingActions.delete(decisionKey);
          actionInFlight = false;
        }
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