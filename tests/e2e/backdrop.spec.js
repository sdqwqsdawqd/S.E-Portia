import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const lines = (n) => Array.from({ length: n }, (_, i) => `<p>Строка ${i + 1}. Текст устава для проверки оформления страниц.</p>`).join('');
const SECTIONS = [{ id: 'page1', label: 'Раздел' }];
const PAGE1 = `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines(70)}</div></div>`;
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 2, updatedAt: null };

test.describe('фон и картинки', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
  });

  test('no red notebook margin on the page', async ({ page }) => {
    const border = await page.locator('#right-page-content article.a4-page').first()
      .evaluate((el) => getComputedStyle(el, '::before').borderLeftWidth);
    expect(['0px', '']).toContain(border);
  });

  test('the background grid is 64 px', async ({ page }) => {
    const size = await page.evaluate(() => getComputedStyle(document.body).backgroundSize);
    expect(size).toContain('64px 64px');
  });

  test('new web pictures are used and load; the old ones are gone', async ({ page }) => {
    const sources = await page.evaluate(() => [
      getComputedStyle(document.body, '::before').backgroundImage,
      getComputedStyle(document.body, '::after').backgroundImage,
      document.querySelector('#right-page-content .a4-web')?.getAttribute('src'),
    ].join(' '));
    expect(sources).toContain('web-orb.svg');
    expect(sources).toContain('web-corner.svg');
    // Свисающих нитей с пауком на фоне нет.
    expect(sources).not.toMatch(/web-strands|web-background|page-web|paper-web/);
    for (const name of ['web-orb', 'web-corner', 'seal-spider']) {
      const ok = await page.evaluate((n) => fetch(`/S.E-Portia/assets/${n}.svg`).then((r) => r.ok && r.headers.get('content-type').includes('svg')), name);
      expect(ok, name).toBe(true);
    }
  });

  test('the spider seal stands only on the last page of the section', async ({ page }) => {
    const pages = page.locator('#right-page-content > article.a4-page');
    const total = await pages.count();
    expect(total).toBeGreaterThan(1);
    await expect(page.locator('#right-page-content .a4-seal')).toHaveCount(1);
    await expect(pages.nth(total - 1).locator('.a4-seal')).toHaveCount(1);
  });

  test('the big web takes about half the screen, the page web is faint and large', async ({ page }) => {
    const orb = await page.evaluate(() => {
      const r = getComputedStyle(document.body, '::before');
      const w = parseFloat(r.width);
      const visible = w + parseFloat(r.right); // right отрицательный — часть за краем
      return visible / window.innerWidth;
    });
    expect(orb).toBeGreaterThan(0.42);
    expect(orb).toBeLessThan(0.6);
    const corner = await page.locator('#right-page-content .a4-web').first()
      .evaluate((el) => ({ w: el.getBoundingClientRect().width / parseFloat(getComputedStyle(document.getElementById('paperStack')).getPropertyValue('--sheet-zoom')), o: Number(getComputedStyle(el).opacity) }));
    expect(corner.w).toBeGreaterThanOrEqual(250);
    expect(corner.o).toBeLessThanOrEqual(0.25);
  });
});
