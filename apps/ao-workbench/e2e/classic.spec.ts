import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const EVIDENCE = fileURLToPath(new URL('../../../.local/issue-13/e2e/', import.meta.url));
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

async function openClassic(page: Page, module: 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7'): Promise<void> {
  await page.getByRole('tab', { name: '传统模式' }).click();
  const expand = page.getByRole('button', { name: /^(展开侧栏|打开导航栏)$/ });
  if (await expand.isVisible()) await expand.click();
  const nav = page.getByRole('navigation', { name: 'AO 七大业务模块' });
  await nav.getByRole('button', { name: new RegExp(`M${module.slice(1)}`) }).click();
  const collapse = page.getByRole('button', { name: /^(收起导航栏)$/ });
  if (await collapse.isVisible()) await collapse.click();
  await expect(page.getByTestId(`classic-${module}`)).toBeVisible();
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => {
    const offenders = Array.from(document.querySelectorAll('*'))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          cls: element.className === '' ? '' : String(element.className).slice(0, 80),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((entry) => entry.right > window.innerWidth + 1)
      .sort((a, b) => b.right - a.right)
      .slice(0, 5);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      offenders,
    };
  });
  expect(
    metrics.scrollWidth,
    `${label} 横向溢出 ${String(metrics.scrollWidth)} > ${String(metrics.innerWidth)} ${JSON.stringify(metrics.offenders)}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test('M1–M7 三视口零溢出、零 JS 报错、M1 首屏零旧术语', async ({ page }) => {
  for (const [name, width, height] of [
    ['1440', 1440, 900],
    ['845', 845, 900],
    ['390', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openApp(page);
    for (const module of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const) {
      await openClassic(page, module);
      if (module === 'm1') {
        const m1Visible = await page.getByTestId('classic-m1').evaluate((root) => {
          const clone = root.cloneNode(true) as HTMLElement;
          for (const details of Array.from(clone.querySelectorAll('details'))) details.remove();
          return (clone.textContent ?? '').replace(/\s+/g, ' ');
        });
        expect(m1Visible).not.toMatch(/PLS|P3|S1|S2|MAP/);
      }
      await expectNoOverflow(page, `${name}-${module}`);
    }
    await page.screenshot({ path: join(EVIDENCE, `${name}-classic-m7.png`) });
  }
});

test('双模同步：E0 审批 → 传统 M2 生效；Q4 特批留痕；M5 签发；M7 采纳置灰', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '新品背书' }).click();
  await expect(page.getByText('上市前背书待审批')).toBeVisible();
  await page.getByRole('button', { name: '批准' }).click();
  await expect(page.getByText('已签发生效')).toBeVisible();

  await openClassic(page, 'm2');
  await expect(page.getByText('已生效', { exact: true })).toBeVisible();

  await openClassic(page, 'm3');
  await page.getByRole('button', { name: '特批放行' }).click();
  const dialog = page.getByTestId('m3-dialog');
  await dialog.getByLabel(/特批理由/).fill('配合户外专场试陈列五件观察转化');
  await dialog.getByRole('button', { name: '确认放行' }).click();
  await expect(page.getByText(/特批并留痕/)).toBeVisible();

  await openClassic(page, 'm5');
  const discount = page.getByLabel(/执行折扣/);
  await discount.fill('7.5');
  await page.getByRole('button', { name: '签发工单' }).click();
  await expect(page.getByTestId('classic-m5')).toContainText(/CG-\d{4}-\d{5}/);
  await expect(page.getByTestId('classic-m5').getByText(/CG-\d{4}-\d{5}/)).toHaveCount(1);
  // S-3 / F-4：真实链路（前端 → Host → MCP）签发回执的台账「折扣」须与工单实际生效折扣同口径「X 折」。
  // 行级定位：按款号锁到经典签发行（轨迹行是「—」），块内其它文字不再能替这行通过。
  await expect(
    page
      .getByTestId('classic-m5')
      .locator('details', { hasText: '已签发脚本工单台账' })
      .locator('tbody tr', { hasText: 'SM26Q4-D01' }),
  ).toContainText('7.5 折');

  await openClassic(page, 'm7');
  await page.getByRole('tab', { name: '调拨审计' }).click();
  await page.getByRole('button', { name: '采纳' }).click();
  await expect(page.getByRole('button', { name: '已处理' })).toBeDisabled();
  await page.screenshot({ path: join(EVIDENCE, '1440-classic-sync.png') });

  await page.getByRole('tab', { name: '智能助手' }).click();
  await page.getByRole('button', { name: /^台账/ }).click();
  await expect(page.locator('#ledger-drawer').getByText('ao_transfer_allocation_ledger').first()).toBeVisible();
  await expect(page.locator('#ledger-drawer').getByText(/LEDGER-SYN-\d{4}/).first()).toBeVisible();
});

test('基础键盘可达与对比度检查', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.getByRole('tab', { name: '传统模式' }).click();
  await page.getByRole('button', { name: '展开侧栏' }).click();
  await page.getByRole('navigation', { name: 'AO 七大业务模块' }).getByRole('button', { name: /M1/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('classic-m1')).toBeVisible();

  const contrast = await page.evaluate(() => {
    const parse = (value: string): number[] => {
      const nums = value.match(/\d+(?:\.\d+)?/g) ?? ['0', '0', '0'];
      return nums.slice(0, 3).map((entry) => Number(entry) / 255);
    };
    const luminance = (rgb: number[]): number => {
      const [r = 0, g = 0, b = 0] = rgb.map((channel) =>
        channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const body = getComputedStyle(document.body);
    const bg = getComputedStyle(document.querySelector('.ao-shell') as HTMLElement);
    const l1 = luminance(parse(bg.backgroundColor));
    const l2 = luminance(parse(body.color));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});
