import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = ['Один', 'Два', 'Три', 'Четыре', 'Пять'].map((label, i) => ({ id: `page${i + 1}`, label }));
const PAGES = Object.fromEntries(SECTIONS.map((s) => [s.id, `<div class="content-block"><h2 class="block-title">${s.label}</h2><div class="block-text"><p>Текст</p></div></div>`]));
const CHARTER = { content: { ...PAGES, __sections: JSON.stringify(SECTIONS) }, revision: 3, updatedAt: null };

const path = (page) => page.locator('.nav-list svg.string-nav path').first();

test.describe('струна: каждый щипок и длина', () => {
  test('every hover plucks, even while the string still rings', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    await page.waitForTimeout(300);
    await page.locator('.nav-list .nav-item').nth(4).hover();
    await page.waitForTimeout(40);
    await page.locator('.nav-list .nav-item').nth(1).hover();
    // Изгиб теперь у второго пункта: самая отклонённая вершина пути на его высоте.
    const item = await page.locator('.nav-list .nav-item').nth(1).evaluate((b) => b.offsetTop + b.offsetHeight / 2);
    await page.waitForTimeout(30);
    const d = await path(page).getAttribute('d');
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
    // Вершины ломаной — пары «поперёк, вдоль»; среди них есть излом точно у второго пункта.
    const along = nums.filter((_, i) => i % 2 === 1);
    expect(along.some((y) => Math.abs(y - item) < 1.5)).toBe(true);
    await expect(page.locator('.nav-list .string-flash')).toHaveCount(1);
  });

  test('the string gets shorter after a section is deleted', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const charter = CHARTER;
    await mockBackup(page, null);
    await mockSupabase(page, charter);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    const height = () => page.locator('.nav-list svg.string-nav').evaluate((s) => Number(s.getAttribute('height')));
    const before = await height();
    const last = await page.locator('.nav-list .nav-item').last().evaluate((b) => b.offsetTop + b.offsetHeight);
    expect(before).toBeLessThanOrEqual(last + 12);
    for (const left of [4, 3]) {
      const sections = SECTIONS.slice(0, left).map((x, i) => ({ ...x, num: String(i + 1).padStart(2, '0') }));
      await page.evaluate((c) => window.__portiaTest.emitUpdate(c), { pages: PAGES, sections, revision: 20 - left, source: 'supabase', updatedAt: null });
      await expect(page.locator('.nav-list .nav-item')).toHaveCount(left);
      const after = await height();
      const bottom = await page.locator('.nav-list .nav-item').last().evaluate((b) => b.offsetTop + b.offsetHeight);
      expect(after).toBeLessThanOrEqual(bottom + 12);
    }
  });

  test('on a phone the string never leaves its strip, however many plucks pile up', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    const pills = page.locator('#mobileTabs .mobile-pill');
    for (const i of [1, 2, 0]) await pills.nth(i).hover();
    await pills.nth(1).click();
    const worst = await page.evaluate(() => new Promise((resolve) => {
      const svg = document.querySelector('#mobileTabs svg.string-nav');
      const h = Number(svg.getAttribute('height'));
      let max = 0;
      const t0 = performance.now();
      (function sample() {
        const nums = svg.querySelector('path').getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
        nums.filter((_, i) => i % 2 === 1).forEach((y) => { max = Math.max(max, y - h, -y); });
        if (performance.now() - t0 < 400) requestAnimationFrame(sample); else resolve(max);
      })();
    }));
    expect(worst).toBeLessThanOrEqual(0);
  });
});
