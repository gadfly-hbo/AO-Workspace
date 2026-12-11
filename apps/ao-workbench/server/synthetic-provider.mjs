/**
 * 回环 OpenAI-compatible 合成 Provider。
 * - 只监听 127.0.0.1，不访问外网；
 * - 按 6 个冻结场景确定性发出真实 MCP tool_calls；
 * - 只在收到工具结果后生成运营白话终文。
 */
import { createServer } from 'node:http';
import { finalText } from './plain-language.mjs';
import { planOf, routeScenario } from './scenario-plan.mjs';

function asRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function textOfContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => (asRecord(block)?.['text'] ?? ''))
    .filter((text) => typeof text === 'string')
    .join('');
}

function lastUserIndex(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (asRecord(messages[index])?.['role'] === 'user') return index;
  }
  return -1;
}

function plainToolName(fullName) {
  const marker = fullName.lastIndexOf('__');
  return marker === -1 ? fullName : fullName.slice(marker + 2);
}

function parseToolContent(content) {
  if (typeof content === 'string') {
    const trimmed = content.trim();
    if (trimmed === '') return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (Array.isArray(content)) {
    for (const block of content) {
      const entry = asRecord(block);
      if (entry !== null && entry['type'] === 'text' && typeof entry['text'] === 'string') {
        const parsed = parseToolContent(entry['text']);
        if (parsed !== null) return parsed;
      }
    }
  }
  return null;
}

function collectToolResults(messages, startIndex) {
  const names = new Map();
  for (let index = startIndex + 1; index < messages.length; index += 1) {
    const message = asRecord(messages[index]);
    if (message === null) continue;
    if (message['role'] === 'assistant' && Array.isArray(message['tool_calls'])) {
      for (const call of message['tool_calls']) {
        const entry = asRecord(call);
        const id = entry?.['id'];
        const name = asRecord(entry?.['function'])?.['name'];
        if (typeof id === 'string' && typeof name === 'string') names.set(id, plainToolName(name));
      }
    }
  }
  const results = [];
  for (let index = startIndex + 1; index < messages.length; index += 1) {
    const message = asRecord(messages[index]);
    if (message === null || message['role'] !== 'tool') continue;
    const tool = names.get(message['tool_call_id']) ?? 'unknown';
    const parsed = parseToolContent(message['content']);
    if (parsed === null) {
      results.push({ tool, ok: false, data: {}, error: { code: 'TOOL_ERROR' } });
      continue;
    }
    if (parsed !== null && typeof parsed === 'object' && typeof parsed.ok === 'boolean') {
      results.push({
        tool,
        ok: parsed.ok,
        data: asRecord(parsed.data) ?? {},
        error: asRecord(parsed.error),
      });
    } else {
      const record = asRecord(parsed) ?? {};
      results.push({ tool, ok: record['isError'] !== true, data: record, error: null });
    }
  }
  return results;
}

function resolveToolName(tools, step) {
  for (const tool of Array.isArray(tools) ? tools : []) {
    const name = asRecord(tool)?.['function']?.['name'];
    if (typeof name === 'string' && name.endsWith(`__${step.tool}`)) return name;
  }
  return null;
}

function completionChunk(delta, finishReason) {
  return {
    id: 'chatcmpl-ao-workbench',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'ao-synthetic-1',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

function writeChunk(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function streamText(res, text) {
  const chunks = text.match(/.{1,18}/gs) ?? [text];
  for (const chunk of chunks) writeChunk(res, completionChunk({ content: chunk }, null));
  writeChunk(res, completionChunk({}, 'stop'));
  res.write('data: [DONE]\n\n');
  res.end();
}

function streamToolCall(res, name, args) {
  writeChunk(
    res,
    completionChunk(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${String(Date.now())}_${String(Math.random()).slice(2, 8)}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      null,
    ),
  );
  writeChunk(res, completionChunk({}, 'tool_calls'));
  res.write('data: [DONE]\n\n');
  res.end();
}

export async function startSyntheticProvider() {
  const requests = [];
  const server = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid json' } }));
        return;
      }
      requests.push(body);
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const start = lastUserIndex(messages);
      const prompt = start === -1 ? '' : textOfContent(asRecord(messages[start])?.['content']);
      const scenarioId = routeScenario(prompt);
      const plan = planOf(scenarioId);
      const called = messages
        .slice(start + 1)
        .filter((message) => asRecord(message)?.['role'] === 'assistant')
        .flatMap((message) => (Array.isArray(asRecord(message)?.['tool_calls']) ? asRecord(message)['tool_calls'] : []))
        .filter((call) => asRecord(call) !== null).length;

      const stream = body.stream !== false;
      if (!stream) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'chatcmpl-ao-workbench', object: 'chat.completion', created: 1, model: 'ao-synthetic-1', choices: [{ index: 0, message: { role: 'assistant', content: finalText(scenarioId, collectToolResults(messages, start)) }, finish_reason: 'stop' }] }));
        return;
      }

      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });

      if (plan === null || called >= plan.steps.length) {
        streamText(res, finalText(scenarioId, collectToolResults(messages, start)));
        return;
      }
      const step = plan.steps[called];
      const name = step === undefined ? null : resolveToolName(body.tools, step);
      if (step === undefined || name === null) {
        streamText(res, '当前环境缺少该演练所需的工具，请检查 Host 工具注册。');
        return;
      }
      streamToolCall(res, name, step.args);
    });
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('合成 Provider 未能监听端口');
  return {
    baseUrl: `http://127.0.0.1:${String(address.port)}/v1`,
    requests,
    async close() {
      await new Promise((resolve) => {
        server.close(() => resolve());
      });
      server.closeAllConnections?.();
    },
  };
}