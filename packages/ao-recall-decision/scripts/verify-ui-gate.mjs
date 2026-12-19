import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME_DB_PATH_ENV } from '../../ao-core/dist/index.js';
import { createAoRuntimeServer } from '../../ao-mcp/dist/index.js';
import { AO_RECALL_DELIVERY_DIR_ENV } from '../../ao-mcp/dist/runtime/recall-delivery.js';
import { createRecallDecisionServer } from '../dist/index.js';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '../../..');
const screenshotDir = process.env.AO_UI_SCREENSHOT_DIR
  ? resolve(process.env.AO_UI_SCREENSHOT_DIR)
  : resolve(repoRoot, '.local/recall-pilot-r3/screenshots');

const decisionRequire = createRequire(resolve(repoRoot, 'packages/ao-recall-decision/package.json'));
const mcpRequire = createRequire(resolve(repoRoot, 'packages/ao-mcp/package.json'));
const { chromium } = decisionRequire('@playwright/test');
const { Client } = mcpRequire('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = mcpRequire('@modelcontextprotocol/sdk/inMemory.js');

const ALLOWED_FONT_SIZES = new Set(['12px', '14px', '16px', '18px']);
const ALLOWED_FONT_WEIGHTS = new Set(['400', '500', '700']);
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/i;
const HEX64_ALPHA_RE = /(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;
const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/;

async function connectMcp(server) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-r3-ui-gate', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function parseMcpData(res) {
  const text = res.content?.[0]?.text ?? '';
  assert.equal(res.isError, false, `MCP 工具调用失败：${text}`);
  return JSON.parse(text).data;
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    return await chromium.launch({ headless: true });
  }
}

async function assertRestrainedUi(page, expectedOrigin, label) {
  const metrics = await page.evaluate(() => {
    const htmlOverflow = document.documentElement.scrollWidth > window.innerWidth;
    const bodyOverflow = document.body.scrollWidth > window.innerWidth;
    const fontSizes = new Set();
    const fontWeights = new Set();
    const gradientHits = [];
    const shadowHits = [];
    const animationHits = [];

    for (const el of document.querySelectorAll('*')) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || el.hidden) continue;
      fontSizes.add(style.fontSize);
      fontWeights.add(style.fontWeight);
      if (style.backgroundImage && style.backgroundImage !== 'none') {
        gradientHits.push(`${el.tagName}:${style.backgroundImage}`);
      }
      if (style.boxShadow && style.boxShadow !== 'none') {
        shadowHits.push(`${el.tagName}:${style.boxShadow}`);
      }
      if (style.animationName && style.animationName !== 'none') {
        animationHits.push(`${el.tagName}:${style.animationName}`);
      }
    }

    const buttons = Array.from(document.querySelectorAll('button')).map((b) => ({
      id: b.id,
      text: (b.textContent || '').trim(),
      hidden: Boolean(b.closest('[hidden]')),
    }));

    const detailsClosed = Array.from(document.querySelectorAll('details')).every((d) => !d.open);
    const bodyText = document.body.innerText || '';

    return {
      innerWidth: window.innerWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      htmlOverflow,
      bodyOverflow,
      fontSizes: Array.from(fontSizes),
      fontWeights: Array.from(fontWeights),
      gradientHits,
      shadowHits,
      animationHits,
      buttons,
      detailsClosed,
      bodyText,
    };
  });

  assert.equal(
    metrics.htmlOverflow,
    false,
    `${label}: 检测到横向滚动溢出 docScrollWidth=${metrics.docScrollWidth} innerWidth=${metrics.innerWidth}`,
  );
  assert.equal(
    metrics.bodyOverflow,
    false,
    `${label}: body 横向溢出 bodyScrollWidth=${metrics.bodyScrollWidth} innerWidth=${metrics.innerWidth}`,
  );
  for (const fs of metrics.fontSizes) {
    assert.ok(ALLOWED_FONT_SIZES.has(fs), `${label}: 发现越界字号 ${fs}`);
  }
  for (const fw of metrics.fontWeights) {
    assert.ok(ALLOWED_FONT_WEIGHTS.has(fw), `${label}: 发现越界字重 ${fw}`);
  }
  assert.equal(metrics.gradientHits.length, 0, `${label}: 禁止渐变 ${metrics.gradientHits.join(', ')}`);
  assert.equal(metrics.shadowHits.length, 0, `${label}: 禁止投影 ${metrics.shadowHits.join(', ')}`);
  assert.equal(
    metrics.animationHits.length,
    0,
    `${label}: 禁止循环动画 ${metrics.animationHits.join(', ')}`,
  );
  for (const btn of metrics.buttons) {
    assert.ok(
      btn.text.length > 0 && btn.text.length <= 6,
      `${label}: 按钮 ${btn.id} 文案超过 6 字：${btn.text}`,
    );
  }
  assert.equal(metrics.detailsClosed, true, `${label}: 技术溯源 <details> 默认必须折叠`);
  assert.equal(EMOJI_RE.test(metrics.bodyText), false, `${label}: 页面禁止装饰 emoji`);
  assert.equal(MEMBER_KEY_RE.test(metrics.bodyText), false, `${label}: 页面不得泄露 member_key`);
  const maskedBody = metrics.bodyText.replace(HEX64_ALPHA_RE, '<HEX64>');
  assert.equal(PHONE_RE.test(maskedBody), false, `${label}: 页面不得出现手机号`);
  assert.ok(page.url().startsWith(expectedOrigin), `${label}: URL 必须停留回环源`);
}

async function main() {
  mkdirSync(screenshotDir, { recursive: true });
  const tempRoot = mkdtempSync(join(tmpdir(), 'ao-r3-ui-gate-'));
  const dbPath = join(tempRoot, 'ao-runtime.sqlite');
  const exportDir = join(tempRoot, 'export');
  const deliveryDir = join(tempRoot, 'delivery');
  const hmacKeyPath = join(tempRoot, 'recall-hmac.key');
  writeFileSync(hmacKeyPath, Buffer.alloc(32, 0x5a));
  const env = {
    [RUNTIME_DB_PATH_ENV]: dbPath,
    AO_RECALL_EXPORT_DIR: exportDir,
    [AO_RECALL_DELIVERY_DIR_ENV]: deliveryDir,
    AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
  };

  let decisionSrv;
  let mcpSrv;
  let browser;
  try {
    decisionSrv = await createRecallDecisionServer({ env, port: 0 });
    mcpSrv = createAoRuntimeServer({
      env: { ...env, AO_RECALL_DECISION_BASE_URL: decisionSrv.baseUrl },
      includeRecall: true,
    });
    const mcpClient = await connectMcp(mcpSrv.server);

    const segments = [
      { store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' },
      { store_code: 'SHOP-SYN-CD-02', bucket: 'B3', activity_tier: 'other_member' },
    ];

    async function createTicket(seed) {
      const prev = parseMcpData(
        await mcpClient.callTool({
          name: 'ao_recall_issue_batch',
          arguments: {
            action: 'preview',
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
            seed,
            holdout_ratio: 0.2,
            segments,
          },
        }),
      );
      const issued = parseMcpData(
        await mcpClient.callTool({
          name: 'ao_recall_issue_batch',
          arguments: {
            action: 'issue',
            run_id: prev.run_id,
            gate_token: prev.gate_token,
            snapshot_id: 'SNAP-SYN-RECALL-2026-11',
            stat_month: '2026-11',
            seed,
            holdout_ratio: 0.2,
            segments,
            upstream_ref: { taskCode: 'T-000001', handoffSequence: 1, briefVersion: 1 },
          },
        }),
      );
      return { ...issued, gate_token: prev.gate_token };
    }

    const batchApprove = await createTicket('r3-ui-approve');
    const batchReject = await createTicket('r3-ui-reject');

    // 签核前导出必须被拦截（真实凭证已传，拦截原因为未签核）
    const preExport = await mcpClient.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'export',
        run_id: batchApprove.run_id,
        gate_token: batchApprove.gate_token,
        batch_id: batchApprove.batch_id,
      },
    });
    assert.equal(preExport.isError, true, '签核前 export 必须失败');
    assert.ok(
      (preExport.content?.[0]?.text ?? '').includes('RECALL_APPROVAL_REQUIRED'),
      `签核前 export 应报 RECALL_APPROVAL_REQUIRED：${preExport.content?.[0]?.text}`,
    );

    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const nonLoopbackRequests = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('request', (req) => {
      const reqUrl = req.url();
      if (!reqUrl.startsWith(decisionSrv.baseUrl)) {
        nonLoopbackRequests.push(reqUrl);
      }
    });

    // 1. 三视口验证 + 真实截图（批准前待签核态）
    const viewports = [
      { width: 1440, height: 900, file: 'r3-decision-1440x900.png', label: '桌面 1440x900' },
      { width: 845, height: 900, file: 'r3-decision-845x900.png', label: '分屏 845x900' },
      { width: 390, height: 844, file: 'r3-decision-390x844.png', label: '窄屏 390x844' },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(batchApprove.decision_url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#btn-approve');
      await assertRestrainedUi(page, decisionSrv.baseUrl, vp.label);
      await page.screenshot({ path: join(screenshotDir, vp.file), fullPage: true });
    }

    // 2. 桌面视口点击【批准发单】并验证通过 MCP 成功导出交付包
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(batchApprove.decision_url, { waitUntil: 'networkidle' });
    await page.click('#btn-approve');
    await page.waitForFunction(
      () => (document.getElementById('status-badge')?.textContent || '').includes('已批准发单'),
    );
    await assertRestrainedUi(page, decisionSrv.baseUrl, '批准后桌面态');
    await page.screenshot({ path: join(screenshotDir, 'r3-decision-approved.png'), fullPage: true });
    await page.goto(batchApprove.decision_url, { waitUntil: 'networkidle' });
    await assertRestrainedUi(page, decisionSrv.baseUrl, '批准后重访终态页');

    const approvedExport = parseMcpData(
      await mcpClient.callTool({
        name: 'ao_recall_issue_batch',
        arguments: {
          action: 'export',
          run_id: batchApprove.run_id,
          gate_token: batchApprove.gate_token,
          batch_id: batchApprove.batch_id,
        },
      }),
    );
    assert.ok(approvedExport.delivery_pack?.manifest_path, '批准后 export 必须生成 delivery_pack');
    assert.equal(existsSync(approvedExport.delivery_pack.manifest_path), true);

    // 3. 验证【驳回】必填原因拦截 + 驳回停顿终态截图
    await page.goto(batchReject.decision_url, { waitUntil: 'networkidle' });
    await page.click('#btn-open-reject');
    await assertRestrainedUi(page, decisionSrv.baseUrl, '展开驳回原因框');
    await page.click('#btn-confirm-reject');
    await page.waitForFunction(
      () => (document.getElementById('action-feedback')?.textContent || '').includes('请填写驳回原因'),
    );
    await page.fill('#reject-note', '门店月底盘点与大促撞期，暂缓本次老客触达');
    await page.click('#btn-confirm-reject');
    await page.waitForFunction(
      () => (document.getElementById('status-badge')?.textContent || '').includes('已驳回'),
    );
    await assertRestrainedUi(page, decisionSrv.baseUrl, '驳回后桌面态');
    await page.screenshot({ path: join(screenshotDir, 'r3-decision-rejected.png'), fullPage: true });
    await page.goto(batchReject.decision_url, { waitUntil: 'networkidle' });
    await assertRestrainedUi(page, decisionSrv.baseUrl, '驳回后重访终态页');

    const invalidPage = await context.newPage();
    invalidPage.on('pageerror', (err) => pageErrors.push(err.message));
    invalidPage.on('request', (req) => {
      if (!req.url().startsWith(decisionSrv.baseUrl)) nonLoopbackRequests.push(req.url());
    });
    const invalidResp = await invalidPage.goto(`${decisionSrv.baseUrl}/decisions/TKT-NOT-FOUND`, {
      waitUntil: 'networkidle',
    });
    assert.equal(invalidResp?.status(), 404);
    await assertRestrainedUi(invalidPage, decisionSrv.baseUrl, '无效票据 404 页');
    await invalidPage.close();

    const rejectedExport = await mcpClient.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'export',
        run_id: batchReject.run_id,
        gate_token: batchReject.gate_token,
        batch_id: batchReject.batch_id,
      },
    });
    assert.equal(rejectedExport.isError, true, '驳回后 export 必须永久被拒');
    assert.ok(
      (rejectedExport.content?.[0]?.text ?? '').includes('RECALL_BATCH_REJECTED'),
      `驳回后 export 应报 RECALL_BATCH_REJECTED：${rejectedExport.content?.[0]?.text}`,
    );

    assert.equal(consoleErrors.length, 0, `console.error 非零：${consoleErrors.join('; ')}`);
    assert.equal(pageErrors.length, 0, `pageerror 非零：${pageErrors.join('; ')}`);
    assert.equal(
      nonLoopbackRequests.length,
      0,
      `发现非 127.0.0.1 外连请求：${nonLoopbackRequests.join(', ')}`,
    );

    console.log(
      `[decision-ui-gate] PASS: 3 视口 + 批准/驳回全链路零错误（截图目录：${screenshotDir}）`,
    );
  } finally {
    await browser?.close();
    await mcpSrv?.close();
    await decisionSrv?.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[decision-ui-gate] FAIL:', err);
  process.exit(1);
});
