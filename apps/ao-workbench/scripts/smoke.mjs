import assert from 'node:assert/strict';
import { startHostBridge } from '../server/host-bridge.mjs';

const bridge = await startHostBridge({ port: 0 });
const controller = new AbortController();
const checks = [];
let reader;
let decoder = new TextDecoder();
let raw = '';

function pass(name) {
  checks.push(name);
  console.log(`PASS ${name}`);
}

async function readChunk(timeoutMs = 30_000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('SSE 读取超时')), timeoutMs);
  });
  try {
    const result = await Promise.race([reader.read(), timeout]);
    if (result.done) return false;
    raw += decoder.decode(result.value, { stream: true });
    return true;
  } finally {
    clearTimeout(timer);
  }
}

async function readUntil(predicate, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate(raw)) {
    if (Date.now() > deadline) throw new Error('等待 SSE 事件超时');
    const more = await readChunk(deadline - Date.now());
    if (!more) break;
  }
  assert.equal(predicate(raw), true, 'SSE 未收到预期事件');
}

async function post(path, body) {
  const response = await fetch(`${bridge.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

try {
  const health = await (await fetch(`${bridge.url}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.skills, 6);
  assert.equal(health.tools, 15);
  pass('real host health: 6 skills / 15 tools');

  const sse = await fetch(`${bridge.url}/api/events?after=0`, { signal: controller.signal });
  assert.equal(sse.headers.get('content-type')?.includes('text/event-stream'), true);
  reader = sse.body.getReader();
  pass('SSE endpoint text/event-stream');

  const prompt = await post('/api/prompt', { text: '把重工机能羽绒服 D08 推给昆明南屏街店做排品' });
  assert.equal(prompt.status, 200);
  assert.equal(prompt.body.outcome, 'completed');
  await readUntil(
    (text) => text.includes('"type":"run.settled"') && text.includes('"cardType":"Q4InterceptCard"'),
  );
  assert.equal(raw.includes('event: AO_EVENT'), true);
  assert.equal(raw.includes('Q4_INTERCEPT_REQUIRED'), true);
  assert.equal(raw.includes('sk-ao-workbench-SYNTHETIC'), false);
  pass('prompt streams tool.result + Q4 card via AO_EVENT, secrets redacted');

  const q4Card = bridge.events().find((event) => event.type === 'card.render' && event.cardType === 'Q4InterceptCard');
  assert.ok(q4Card, '缺少 Q4 卡片事件');
  const released = await post('/api/actions', {
    kind: 'q4.release',
    cardKey: `${q4Card.requestId}:${String(q4Card.seq)}`,
    productId: 'PROD-SYN-26Q4-014',
    entityId: 'SHOP-SYN-KM-01',
    reason: '合成·演练放行理由，非真实业务判断',
    operatorId: 'SYN-WORKBENCH-OPERATOR-01',
  });
  assert.equal(released.status, 200);
  assert.equal(released.body.ok, true);
  await readUntil((text) => text.includes('"table":"ao_map_soft_override_audit"'));
  pass('card action executes real tool and runtime.mutated reaches SSE');

  const status = await (await fetch(`${bridge.url}/api/status`)).json();
  assert.equal(status.model, 'ao-synthetic-1');
  assert.equal(status.tools.length, 15);
  assert.equal(status.sessionId, bridge.sessionId);
  pass('status reports single synthetic session');

  console.log(`SMOKE_PASS ${String(checks.length)} checks`);
} catch (error) {
  console.error(`SMOKE_FAIL ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  controller.abort();
  await bridge.close();
}