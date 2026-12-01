import { test, expect } from '@playwright/test';
import {
  loadFixture, toCharter, mockSupabase, mockBackup, firstHeadingText, FIXTURE_MISSING_MESSAGE,
} from './helpers.js';

const fixture = loadFixture();
const pad = (n) => String(n).padStart(2, '0');

test.describe('посетительская часть', () => {
  test.skip(!fixture, FIXTURE_MISSING_MESSAGE);

  test.beforeEach(async ({ page }) => {
    await mockBackup(page, null);
  });

  test('renders first section from supabase and never shows text before data', async ({ page }) => {
    const charter = toCharter(fixture);
    const first = charter.sections[0];
    await mockSupabase(page, fixture, { delayMs: 4000 });
    await page.goto('./');

    const content = page.locator('#right-page-content');
    await expect(content).toBeAttached();
    await page.waitForTimeout(400);
    expect(await content.innerHTML()).toBe('');
    expect(await page.locator('.nav-list [data-target]').count()).toBe(0);

    const expected = await firstHeadingText(page, charter.pages[first.id]);
    expect(expected).not.toBe('');
    await expect(content.locator('h2, h3').first()).toHaveText(expected);
    await expect(page.locator('#right-page-content .a4-title').first()).toContainText(`РАЗДЕЛ 01 — ${first.label}`);
  });

  test('navigation switches section and eyebrow', async ({ page }) => {
    const charter = toCharter(fixture);
    const second = charter.sections[1];
    await mockSupabase(page, fixture);
    await page.goto('./');

    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('#right-page-content .a4-title').first()).toContainText(`РАЗДЕЛ 02 — ${second.label}`);
    await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText('ДОК. № 02');
    const expected = await firstHeadingText(page, charter.pages[second.id]);
    await expect(page.locator('#right-page-content h2, #right-page-content h3').first()).toHaveText(expected);
    await expect(page.locator('.nav-list .nav-item').nth(1)).toHaveAttribute('aria-current', 'page');
  });

  test('section-shown event fires with the section id', async ({ page }) => {
    const charter = toCharter(fixture);
    await mockSupabase(page, fixture);
    await page.addInitScript(() => {
      window.__shown = [];
      document.addEventListener('charter:section-shown', (e) => window.__shown.push(e.detail.id));
    });
    await page.goto('./');
    await expect.poll(() => page.evaluate(() => window.__shown)).toContain(charter.sections[0].id);
    await page.locator('.nav-list .nav-item').nth(2).click();
    await expect.poll(() => page.evaluate(() => window.__shown.at(-1))).toBe(charter.sections[2].id);
  });

  test('realtime update re-renders current section', async ({ page }) => {
    const charter = toCharter(fixture);
    const first = charter.sections[0];
    await mockSupabase(page, fixture);
    await page.goto('./');
    await expect(page.locator('#right-page-content .content-block').first()).toBeVisible();

    const updated = {
      ...charter,
      revision: charter.revision + 1,
      pages: {
        ...charter.pages,
        [first.id]: '<div class="content-block"><h2 class="block-title">Проверка обновления</h2><div class="block-text"><p>Новый текст<img src="x" onerror="window.__xss=1"></p></div></div>',
      },
      sections: charter.sections.map((s, i) => (i === 1 ? { ...s, label: 'Переименованный раздел' } : s)),
    };
    await page.evaluate((next) => window.__portiaTest.emitUpdate(next), updated);

    await expect(page.locator('#right-page-content h2').first()).toHaveText('Проверка обновления');
    await expect(page.locator('.nav-list .nav-item').nth(1)).toContainText('Переименованный раздел');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#right-page-content .a4-title').first()).toContainText(first.label);
  });

  test('realtime update without pages reloads the charter', async ({ page }) => {
    const charter = toCharter(fixture);
    const first = charter.sections[0];
    let snapshot = fixture;
    await mockSupabase(page, () => snapshot);
    await page.goto('./');
    await expect(page.locator('#right-page-content .content-block').first()).toBeVisible();

    snapshot = {
      ...fixture,
      revision: fixture.revision + 1,
      content: { ...fixture.content, [first.id]: '<div class="content-block"><h2 class="block-title">Загружено заново</h2></div>' },
    };
    await page.evaluate((rev) => window.__portiaTest.emitUpdate({
      pages: {}, sections: [], revision: rev, updatedAt: null, source: 'supabase',
    }), snapshot.revision);
    await expect(page.locator('#right-page-content h2').first()).toHaveText('Загружено заново');
  });

  test('shows a message when the charter is unavailable', async ({ page }) => {
    await mockSupabase(page, fixture, { fail: true });
    await page.goto('./');
    await expect(page.locator('#right-page-content')).toContainText('Устав временно недоступен', { timeout: 12000 });
  });

  test('mobile 375px has tabs and no horizontal scroll', async ({ page }) => {
    const charter = toCharter(fixture);
    await page.setViewportSize({ width: 375, height: 812 });
    await mockSupabase(page, fixture);
    await page.goto('./');
    await expect(page.locator('#right-page-content .content-block').first()).toBeVisible();

    await expect(page.locator('#mobileTabs .mobile-pill')).toHaveCount(charter.sections.length);
    await expect(page.locator('#mobileTabs')).toBeVisible();
    await expect(page.locator('.sidebar')).toBeHidden();

    for (let i = 0; i < charter.sections.length; i += 1) {
      await page.locator('#mobileTabs .mobile-pill').nth(i).click();
      await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText(`ДОК. № ${pad(i + 1)}`);
      await page.waitForTimeout(650);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `раздел ${i + 1}`).toBeLessThanOrEqual(375);
      const pill = await page.locator('#mobileTabs .mobile-pill').nth(i).boundingBox();
      expect(pill.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('#mobileTabs .mobile-pill').first().click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/screens/mobile-375.png', fullPage: false });
  });

  test('tooltips open from the keyboard', async ({ page }) => {
    const html = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Слово <span class="tooltip">Термин<span class="tooltip-box">Пояснение термина</span></span> в строке</p></div></div>';
    await mockSupabase(page, {
      content: { page1: html, __sections: JSON.stringify([{ id: 'page1', label: 'Начало' }]) },
      revision: 1,
      updatedAt: null,
    });
    await page.goto('./');
    // Лист перераскладывается после загрузки шрифтов — фокус ставим, когда раскладка улеглась.
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => { const a = await page.evaluate(() => window.__portiaTest.layoutCount); await page.waitForTimeout(250); return a === await page.evaluate(() => window.__portiaTest.layoutCount); }).toBe(true);
    const tip = page.locator('#right-page-content .tooltip').first();
    await expect(tip).toHaveAttribute('tabindex', '0');
    const box = tip.locator('.tooltip-box');
    await expect(box).toBeHidden();
    await tip.focus();
    await expect(box).toBeVisible();
    await tip.blur();
    await expect(box).toBeHidden();
    // Табом: после перехода по вкладкам фокус доходит до подсказки.
    await page.locator('#right-page-content').evaluate((node) => node.previousElementSibling?.focus?.());
    await page.keyboard.press('Tab');
    for (let i = 0; i < 40 && !(await tip.evaluate((node) => node === document.activeElement)); i += 1) {
      await page.keyboard.press('Tab');
    }
    await expect(tip).toBeFocused();
    await expect(box).toBeVisible();
  });

  test('desktop screenshots', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockSupabase(page, fixture);
    await page.goto('./');
    await expect(page.locator('#right-page-content .content-block').first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/screens/desktop-1.png' });
    const count = await page.locator('.nav-list .nav-item').count();
    for (let i = 1; i < count; i += 1) {
      await page.locator('.nav-list .nav-item').nth(i).click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `test-results/screens/desktop-${i + 1}.png`, fullPage: true });
    }
  });
});
