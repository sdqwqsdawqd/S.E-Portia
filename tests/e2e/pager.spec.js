import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

// Раздел «Длинный» — на несколько страниц, «Короткий» — на одну.
const lines = (n, word) => Array.from({ length: n }, (_, i) => `<p>${word} строка ${i + 1}. Текст устава для проверки листания страниц документа.</p>`).join('');
const SECTIONS = [{ id: 'page1', label: 'Длинный' }, { id: 'page2', label: 'Короткий' }];
const LONG = `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines(90, 'Длинная')}</div></div>`;
const SHORT = '<div class="content-block"><h2 class="block-title">Один</h2><div class="block-text"><p>Мало текста</p></div></div>';
const CHARTER = { content: { page1: LONG, page2: SHORT, __sections: JSON.stringify(SECTIONS) }, revision: 4, updatedAt: null };

async function open(page, size = { width: 1440, height: 900 }) {
  await page.setViewportSize(size);
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

const pager = (page) => page.locator('.pager');
const label = (page) => page.locator('.pager-label');
const current = (page) => page.locator('#right-page-content > article.a4-page.is-current');
const next = (page) => page.getByRole('button', { name: 'Следующая страница' });
const prev = (page) => page.getByRole('button', { name: 'Предыдущая страница' });

test.describe('листание страниц', () => {
  test('a long section shows one page at a time with «Стр. k из M»', async ({ page }) => {
    await open(page);
    const total = await page.locator('#right-page-content > article.a4-page').count();
    expect(total).toBeGreaterThan(2);
    await expect(current(page)).toHaveCount(1);
    await expect(label(page)).toHaveText(`Стр. 1 из ${total}`);
    await expect(prev(page)).toBeDisabled();
    // Видна только текущая страница.
    const visible = await page.locator('#right-page-content > article.a4-page').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility === 'visible').length);
    expect(visible).toBe(1);

    await next(page).click();
    await expect(label(page)).toHaveText(`Стр. 2 из ${total}`);
    await expect(current(page).locator('.a4-foot')).toContainText(`СТР. 2 ИЗ ${total}`);
    await expect(prev(page)).toBeEnabled();
  });

  test('arrow keys flip pages, the last page disables «next»', async ({ page }) => {
    await open(page);
    const total = await page.locator('#right-page-content > article.a4-page').count();
    for (let i = 1; i < total + 2; i += 1) await page.keyboard.press('ArrowRight');
    await expect(label(page)).toHaveText(`Стр. ${total} из ${total}`);
    await expect(next(page)).toBeDisabled();
    await page.keyboard.press('ArrowLeft');
    await expect(label(page)).toHaveText(`Стр. ${total - 1} из ${total}`);
  });

  test('a swipe on the phone flips the page', async ({ page }) => {
    await open(page, { width: 375, height: 812 });
    await page.evaluate(() => {
      const target = document.getElementById('paperStack');
      const touch = (x) => new Touch({ identifier: 1, target, clientX: x, clientY: 400 });
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(300)], changedTouches: [touch(300)] }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(120)] }));
    });
    await expect(label(page)).toHaveText(/^Стр\. 2 из/);
  });

  test('panning a pinch-zoomed page does not flip it', async ({ page }) => {
    await open(page, { width: 375, height: 812 });
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport, 'scale', { configurable: true, get: () => 2 });
      const target = document.getElementById('paperStack');
      const touch = (x) => new Touch({ identifier: 1, target, clientX: x, clientY: 400 });
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(300)], changedTouches: [touch(300)] }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(120)] }));
    });
    await page.waitForTimeout(200);
    await expect(label(page)).toHaveText(/^Стр. 1 из/);
  });

  test('on a phone the next page starts below the sticky header', async ({ page }) => {
    await open(page, { width: 375, height: 420 });
    await page.evaluate(() => window.scrollBy(0, document.getElementById('paperStack').getBoundingClientRect().top - 50));
    expect(await page.evaluate(() => Math.round(document.getElementById('paperStack').getBoundingClientRect().top))).toBe(50);
    await next(page).click();
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => document.getElementById('paperStack').getBoundingClientRect().top);
    const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
    expect(top).toBeGreaterThanOrEqual(pad - 1);
    expect(top).toBeLessThan(pad + 40);
  });

  test('a one-page section has no pager; switching sections opens page 1', async ({ page }) => {
    await open(page);
    await next(page).click();
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(pager(page)).toBeHidden();
    await page.locator('.nav-list .nav-item').nth(0).click();
    await expect(label(page)).toHaveText(/^Стр\. 1 из/);
  });

  test('a live update keeps the reader on the same page', async ({ page }) => {
    await open(page);
    await next(page).click();
    await next(page).click();
    await page.evaluate((c) => window.__portiaTest.emitUpdate(c), {
      pages: { page1: LONG.replace('Пункт', 'Пункт обновлён'), page2: SHORT },
      sections: SECTIONS.map((s, i) => ({ ...s, num: `0${i + 1}` })),
      revision: 5, source: 'supabase', updatedAt: null,
    });
    await expect(page.locator('#right-page-content .a4-foot').first()).toContainText('РЕД. 5');
    await expect(label(page)).toHaveText(/^Стр\. 3 из/);
  });

  test('on a desktop the page is scaled to fit the screen height, but not below 75 %', async ({ page }) => {
    const zoom = () => page.evaluate(() => Number(getComputedStyle(document.getElementById('paperStack')).getPropertyValue('--sheet-zoom')));
    await open(page, { width: 1440, height: 900 });
    expect(await zoom()).toBeLessThan(1);
    expect(await zoom()).toBeGreaterThanOrEqual(0.75);
    await page.setViewportSize({ width: 1440, height: 600 });
    await expect.poll(zoom).toBe(0.75);
    await page.setViewportSize({ width: 1440, height: 1500 });
    await expect.poll(zoom).toBe(1);
  });

  test('the editor keeps one long sheet, its preview flips pages', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
    await page.goto('./?edit=1');
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    await expect(pager(page)).toBeHidden();
    await page.locator('.editor-preview-toggle').click();
    await expect(label(page)).toHaveText(/^Стр. 1 из/);
    await next(page).click();
    await expect(page.locator('#right-page-content > .a4-preview > article.a4-page.is-current .a4-foot')).toContainText('СТР. 2');
    await page.locator('.editor-preview-toggle').click();
    await expect(pager(page)).toBeHidden();
  });
});
