import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const EVIDENCE = fileURLToPath(new URL('../../../.local/issue-12/e2e/', import.meta.url));
mkdirSync(EVIDENCE, { recursive: true });

let consoleErrors: string[] = [];

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  await page.request.post('/api/session/clear');
});

test.afterEach(() => {
  expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
});

async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText('今天想处理哪项运营工作？')).toBeVisible();
}

async function visibleWidth(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const left = Math.max(0, rect.left);
    const right = Math.min(window.innerWidth, rect.right);
    return Math.max(0, right - left);
  });
}

async function expectNoOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth, `横向溢出 ${String(metrics.scrollWidth)} > ${String(metrics.innerWidth)}`).toBeLessThanOrEqual(
    metrics.innerWidth,
  );
}

test('三视口零横向溢出、默认双侧栏 0px、可展开收起、console.error=0', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  expect(await visibleWidth(page, '#sidebar')).toBe(0);
  expect(await visibleWidth(page, '#pi-trace-rail')).toBe(0);
  await expectNoOverflow(page);
  await page.screenshot({ path: join(EVIDENCE, '1440-agent-default.png') });

  await page.getByRole('button', { name: '展开侧栏' }).click();
  expect(await visibleWidth(page, '#sidebar')).toBe(248);
  await page.screenshot({ path: join(EVIDENCE, '1440-agent-sidebar.png') });
  await page.getByRole('button', { name: '收起导航栏' }).click();
  expect(await visibleWidth(page, '#sidebar')).toBe(0);

  await page.getByRole('button', { name: /^轨迹/ }).click();
  expect(await visibleWidth(page, '#pi-trace-rail')).toBe(320);
  await page.screenshot({ path: join(EVIDENCE, '1440-agent-trace.png') });
  await page.getByRole('button', { name: /^轨迹/ }).click();
  expect(await visibleWidth(page, '#pi-trace-rail')).toBe(0);

  await page.getByRole('tab', { name: '传统模式' }).click();
  await expect(page.getByText('M1 · 店铺与账号客群画像')).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-classic.png') });
  await page.getByRole('tab', { name: '智能助手' }).click();

  for (const [name, width, height] of [
    ['845', 845, 900],
    ['390', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openApp(page);
    expect(await visibleWidth(page, '#sidebar')).toBe(0);
    expect(await visibleWidth(page, '#pi-trace-rail')).toBe(0);
    await expectNoOverflow(page);
    await page.screenshot({ path: join(EVIDENCE, `${name}-agent-default.png`) });

    await page.getByRole('button', { name: '打开导航栏' }).click();
    expect(await visibleWidth(page, '#sidebar')).toBeGreaterThan(0);
    await expectNoOverflow(page);
    await page.screenshot({ path: join(EVIDENCE, `${name}-agent-sidebar.png`) });
    await page.getByRole('button', { name: '收起导航栏' }).click();
    expect(await visibleWidth(page, '#sidebar')).toBe(0);

    await page.getByRole('button', { name: /^轨迹/ }).click();
    expect(await visibleWidth(page, '#pi-trace-rail')).toBeGreaterThan(0);
    await expectNoOverflow(page);
    await page.screenshot({ path: join(EVIDENCE, `${name}-agent-trace.png`) });
    await page.getByRole('button', { name: '关闭执行轨迹' }).click();
  }
});

test('E0 审批 → 真实工单 → 轨迹/台账 → 双模切换状态保持', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '新品背书' }).click();
  await expect(page.getByText('上市前背书待审批')).toBeVisible();
  await expect(page.getByText(/SYN-WORKBENCH-REVIEWER-01/)).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-e0-pending.png') });

  await page.getByRole('button', { name: '批准' }).click();
  await expect(page.getByText('已签发生效')).toBeVisible();
  const orderCode = await page.locator('.card-title').filter({ hasText: '工单' }).first().textContent();
  expect(orderCode).toMatch(/CG-\d{4}-\d{5}/);
  await expect(page.getByText('证据轨 E0')).toBeVisible();
  await expect(page.getByText('抖音直播', { exact: true })).toBeVisible();
  await expect(page.getByText('猫京详情', { exact: true })).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-e0-workorder.png') });

  await page.getByRole('button', { name: /^轨迹/ }).click();
  const firstTrace = page.locator('#pi-trace-rail').getByTestId('trace-item').first();
  await expect(firstTrace).toBeVisible();
  const traceCount = await page.locator('#pi-trace-rail').getByTestId('trace-item').count();
  expect(traceCount).toBeGreaterThanOrEqual(3);
  await expect(page.locator('#pi-trace-rail').getByText('ao_issue_content_workorder')).toBeVisible();
  await firstTrace.getByText('展开入参 / 出参 JSON').click();
  await expect(firstTrace.locator('pre.trace-json')).toBeVisible();

  await page.getByRole('button', { name: /^台账/ }).click();
  const ledgerDrawer = page.locator('#ledger-drawer');
  await expect(ledgerDrawer.getByText('5 项强制溯源')).toBeVisible();
  await expect(ledgerDrawer.getByText('DDA 契约')).toBeVisible();
  await expect(ledgerDrawer.getByText('ao_content_work_order')).toBeVisible();
  await expect(ledgerDrawer.getByText(/CG-\d{4}-\d{5}/).first()).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-e0-ledger.png') });
  await ledgerDrawer.getByRole('button', { name: '关闭' }).click();

  await page.getByRole('tab', { name: '传统模式' }).click();
  await expect(page.getByText(/详细页后续 Issue 交付。/)).toBeVisible();
  await page.getByRole('tab', { name: '智能助手' }).click();
  await expect(page.getByText('已签发生效')).toBeVisible();
  await expect(page.getByText(/CG-\d{4}-\d{5}/).first()).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-e0-after-mode-switch.png') });
});

test('Q4 不足 10 字拦截、足字放行并写入台账', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '选品拦截' }).click();
  await expect(page.getByText('不建议推 · 需特批')).toBeVisible();
  const reason = page.getByLabel(/特批理由/);
  await reason.fill('太短');
  const release = page.getByRole('button', { name: '放行' });
  await expect(release).toBeDisabled();
  await expect(page.getByText(/理由不足 10 字/)).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-q4-blocked.png') });

  await reason.fill('合成·配合户外专场试陈列五件观察转化');
  await expect(release).toBeEnabled();
  await release.click();
  await expect(page.getByText('已特批放行')).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-q4-released.png') });

  await page.getByRole('button', { name: /^台账/ }).click();
  const ledgerDrawer = page.locator('#ledger-drawer');
  await expect(ledgerDrawer.getByText('ao_map_soft_override_audit')).toBeVisible();
  await expect(ledgerDrawer.getByText(/OVR-SYN-\d{4}/).first()).toBeVisible();
});

test('PM-02：E0 历史卡跨轮次后仍可批准并签发工单', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '新品背书' }).click();
  await expect(page.getByText('上市前背书待审批')).toBeVisible();
  await page.getByRole('textbox').fill('帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText(/已完成客群体检/)).toBeVisible();
  await page.getByRole('button', { name: '批准' }).click();
  await expect(page.getByText('已签发生效')).toBeVisible();
  await expect(page.locator('.card-title').filter({ hasText: '工单' }).first()).toContainText(/CG-\d{4}-\d{5}/);
  await page.screenshot({ path: join(EVIDENCE, '1440-pm02-cross-turn-approved.png') });
});

test('PM-01：两张在途 E0 草案独立处理，驳回旧卡不影响新卡', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '新品背书' }).click();
  await expect(page.getByText('上市前背书待审批')).toBeVisible();
  await page.getByRole('textbox').fill('帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单');
  await page.getByRole('textbox').press('Enter');
  const e0Cards = page.locator('.decision-block').filter({ hasText: '上市前背书' });
  await expect(e0Cards).toHaveCount(2);
  await e0Cards.nth(0).getByRole('button', { name: '驳回' }).click();
  await expect(e0Cards.nth(0).getByText('已驳回')).toBeVisible();
  await expect(e0Cards.nth(1).getByText('上市前背书待审批')).toBeVisible();
  await e0Cards.nth(1).getByRole('button', { name: '批准' }).click();
  await expect(page.getByText('已签发生效')).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-pm01-two-drafts-independent.png') });
});

test('清空并刷新后新会话不误报事件流缺口', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '新品背书' }).click();
  await expect(page.getByText('上市前背书待审批')).toBeVisible();
  await page.getByRole('button', { name: '清空' }).click();
  await page.reload();
  await expect(page.getByText('今天想处理哪项运营工作？')).toBeVisible();
  await page.getByRole('button', { name: '选品拦截' }).click();
  await expect(page.getByText('不建议推 · 需特批')).toBeVisible();
  await expect(page.getByText(/事件流出现缺口/)).toHaveCount(0);
});

test('口碑复盘：治理采纳与提案导出均走真实工具并写台账', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '口碑复盘' }).click();
  await expect(page.getByText('PROD-SYN-26Q4-203 · 好评词升级主推卖点')).toBeVisible();
  await expect(page.getByText(/SYN-WORKBENCH-GOV-01/)).toBeVisible();
  await page.getByRole('button', { name: '采纳' }).click();
  await expect(page.getByText('已采纳并写入升级台账')).toBeVisible();
  await page.getByRole('button', { name: '导出' }).click();
  await expect(page.getByText('治理提案已导出，等待人工评审')).toBeVisible();
  await page.getByRole('button', { name: /^台账/ }).click();
  const ledgerDrawer = page.locator('#ledger-drawer');
  await expect(ledgerDrawer.getByText('ao_e1_benefit_evolution').first()).toBeVisible();
  await expect(ledgerDrawer.getByText(/GOV-E1-SYN-\d{4}/).first()).toBeVisible();
  await page.screenshot({ path: join(EVIDENCE, '1440-governance-exported.png') });
});