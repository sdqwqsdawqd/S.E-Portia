import { test, expect } from '@playwright/test';
import { loadFixture, mockSupabase, mockBackup, FIXTURE_MISSING_MESSAGE } from './helpers.js';

const fixture = loadFixture();

test.describe('нить-струна в меню', () => {
  test.skip(!fixture, FIXTURE_MISSING_MESSAGE);

  test.beforeEach(async ({ page }) => {
    await mockBackup(page, null);
    await mockSupabase(page, fixture);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
  });

  test('no walking spider or button webs, one string per nav', async ({ page }) => {
    await expect(page.locator('.spider-layer, .spider-print, .nav-web, .button-web')).toHaveCount(0);
    await expect(page.locator('.nav-list svg.string-nav')).toHaveCount(1);
    await expect(page.locator('#mobileTabs svg.string-nav')).toHaveCount(1);
  });

  test('plucks on navigation and then comes to rest', async ({ page }) => {
    const path = page.locator('.nav-list svg.string-nav path').first();
    const rest = await path.getAttribute('d');
    await page.locator('.nav-list .nav-item').nth(2).click();
    await page.waitForTimeout(60);
    expect(await path.getAttribute('d')).not.toBe(rest);
    await page.waitForTimeout(2000); // щипок, перелистывание и загиб уголка успевают затихнуть
    const frames = await page.evaluate(() => new Promise((resolve) => {
      let count = 0;
      const original = window.requestAnimationFrame;
      window.requestAnimationFrame = (cb) => { count += 1; return original(cb); };
      setTimeout(() => { window.requestAnimationFrame = original; resolve(count); }, 500);
    }));
    expect(frames).toBe(0);
    // В покое струна снова прямая (длина могла измениться: под разделом появились пункты страниц).
    const across = (await path.getAttribute('d')).match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2 === 0);
    expect(new Set(across).size).toBe(1);
    expect(rest).toMatch(/^M/);
  });

  test('active knot is larger', async ({ page }) => {
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.waitForTimeout(1200);
    const radii = await page.locator('.nav-list svg.string-nav circle').evaluateAll((cs) => cs.map((c) => Number(c.getAttribute('r'))));
    expect(Math.max(...radii)).toBeGreaterThan(3);
    expect(radii.filter((r) => r > 3)).toHaveLength(1);
  });
});
