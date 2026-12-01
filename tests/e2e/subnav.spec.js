import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const block = (title, lines) => `<div class="content-block"><h2 class="block-title">${title}</h2><div class="block-text">${Array.from({ length: lines }, (_, i) => `<p>${title}: строка ${i + 1}. Текст устава для проверки пунктов страниц в меню.</p>`).join('')}</div></div>`;
const SECTIONS = [{ id: 'page1', label: 'Длинный' }, { id: 'page2', label: 'Короткий' }];
const LONG = block('1.1 — Начало', 30) + block('1.2 — Середина', 30) + block('1.3 — Конец', 30);
const SHORT = block('2.1 — Один', 2);
const CHARTER = { content: { page1: LONG, page2: SHORT, __sections: JSON.stringify(SECTIONS) }, revision: 4, updatedAt: null };

async function open(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

const subitems = (page) => page.locator('.nav-list .nav-sub .nav-subitem');
const label = (page) => page.locator('.pager-label');

test.describe('страницы раздела в меню', () => {
  test('pages of the open section appear under it as 01.1, 01.2 … with their first heading', async ({ page }) => {
    await open(page);
    const total = await page.locator('#right-page-content > article.a4-page').count();
    expect(total).toBeGreaterThan(2);
    await expect(subitems(page)).toHaveCount(total);
    const nums = await subitems(page).locator('.nav-subnum').allInnerTexts();
    expect(nums).toEqual(Array.from({ length: total }, (_, i) => `01.${i + 1}`));
    await expect(subitems(page).first()).toContainText('1.1 — Начало');
    await expect(subitems(page).first()).toHaveAttribute('aria-current', 'page');
    // Пункты стоят сразу под своим разделом.
    const order = await page.locator('.nav-list').evaluate((nav) => [...nav.children].map((c) => (c.getAttribute('class') || '').split(' ')[0]));
    expect(order.filter((c) => c !== 'string-nav')).toEqual(['nav-item', 'nav-sub', 'nav-item']);
  });

  test('clicking a page item flips to it; flipping highlights the item', async ({ page }) => {
    await open(page);
    const total = await subitems(page).count();
    await subitems(page).nth(total - 1).click();
    await expect(label(page)).toHaveText(`Стр. ${total} из ${total}`);
    await expect(subitems(page).nth(total - 1)).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('ArrowLeft');
    await expect(subitems(page).nth(total - 2)).toHaveAttribute('aria-current', 'page');
    await expect(subitems(page).nth(total - 1)).not.toHaveAttribute('aria-current', 'page');
  });

  test('a one-page section has no page items; they follow the open section', async ({ page }) => {
    await open(page);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('.nav-list .nav-sub')).toHaveCount(0);
    await page.locator('.nav-list .nav-item').nth(0).click();
    await expect(subitems(page).first()).toBeVisible();
  });
});
