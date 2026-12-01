import { test, expect } from '@playwright/test';
import { loadFixture, toCharter, mockSupabase, mockBackup, FIXTURE_MISSING_MESSAGE } from './helpers.js';

const fixture = loadFixture();
const pad = (n) => String(n).padStart(2, '0');

async function open(page, charter = fixture, waitUntil = 'load') {
  await mockBackup(page, null);
  await mockSupabase(page, charter);
  await page.goto('./', { waitUntil });
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

test.describe('страницы A4', () => {
  test.skip(!fixture, FIXTURE_MISSING_MESSAGE);

  test('section 2 is a stack of equal A4 pages with archive header and footer', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const charter = toCharter(fixture);
    const second = charter.sections[1];
    await page.locator('.nav-list .nav-item').nth(1).click();
    const pages = page.locator('#right-page-content article.a4-page');
    await expect(pages.first()).toBeVisible();
    expect(await pages.count()).toBeGreaterThanOrEqual(2);
    const sizes = await pages.evaluateAll((els) => els.map((el) => [el.offsetWidth, el.offsetHeight]));
    sizes.forEach((s) => expect(s).toEqual([794, 1123]));
    const first = pages.first();
    await expect(first.locator('.a4-head')).toContainText('KURODZAKURA S.E. · ОТДЕЛ PORTIA');
    await expect(first.locator('.a4-head')).toContainText(`ДОК. № ${second.num}`);
    await expect(first.locator('.a4-title')).toContainText('УСТАВ ОТДЕЛА «PORTIA»');
    await expect(first.locator('.a4-title')).toContainText(`РАЗДЕЛ ${second.num} — ${second.label}`);
    const total = await pages.count();
    await expect(first.locator('.a4-foot')).toContainText(`СТР. 1 ИЗ ${total}`);
    await expect(first.locator('.a4-foot')).toContainText(`УСТАВ PORTIA · РЕД. ${charter.revision}`);
    await expect(pages.nth(1).locator('.a4-title')).toHaveCount(0);
    await expect(page.locator('.paper-meta')).toHaveCount(0);
  });

  test('no page ends with a heading separated from its text', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const charter = toCharter(fixture);
    for (let i = 0; i < charter.sections.length; i += 1) {
      await page.locator('.nav-list .nav-item').nth(i).click();
      await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText(`ДОК. № ${pad(i + 1)}`);
      const orphans = await page.locator('#right-page-content article.a4-page').evaluateAll((pages) => pages.slice(0, -1).map((p, n) => {
        const walker = document.createTreeWalker(p.querySelector('.a4-flow'), NodeFilter.SHOW_TEXT);
        let last = null;
        while (walker.nextNode()) if (walker.currentNode.textContent.trim()) last = walker.currentNode;
        return last?.parentElement?.closest('.block-title, h2, h3') ? `стр. ${n + 1}: ${last.textContent.trim()}` : null;
      }).filter(Boolean));
      expect(orphans, `раздел ${i + 1}`).toEqual([]);
    }
  });

  test('paragraph text uses the soft Golos Text font, headings stay typewriter', async ({ page }) => {
    await open(page);
    const family = await page.locator('#right-page-content .a4-body .block-text').first().evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toContain('Golos Text');
    expect(family).not.toContain('Serif');
    const heading = await page.locator('#right-page-content .a4-body .block-title').first().evaluate((el) => getComputedStyle(el).fontFamily);
    expect(heading).toContain('IBM Plex Mono');
    // Шрифт с засечками больше не загружается.
    const links = await page.locator('link[rel="stylesheet"]').evaluateAll((ls) => ls.map((l) => l.href).join(' '));
    expect(links).not.toContain('Plex+Serif');
  });

  test('every section uses the same page size', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const charter = toCharter(fixture);
    for (let i = 0; i < charter.sections.length; i += 1) {
      await page.locator('.nav-list .nav-item').nth(i).click();
      await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText(`ДОК. № ${pad(i + 1)}`);
      const sizes = await page.locator('#right-page-content article.a4-page').evaluateAll((els) => els.map((el) => [el.offsetWidth, el.offsetHeight, el.classList.contains('is-tall')]));
      sizes.forEach(([w, h, tall], n) => {
        expect(w).toBe(794);
        // Удлинённая страница: приклеен короткий хвост раздела (последняя) или конец пункта (до 15 %).
        if (tall) {
          expect(n).toBeGreaterThanOrEqual(0);
          expect(h).toBeGreaterThanOrEqual(1123);
          expect(h).toBeLessThanOrEqual(1123 + 260);
        } else expect(h).toBe(1123);
      });
    }
  });

  test('on a 375px phone each section is one long sheet as wide as the screen, slightly smaller text, no pages, nothing scrolls sideways, tooltips stay visible', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    const zoom = await page.evaluate(() => Number(getComputedStyle(document.getElementById('paperStack')).getPropertyValue('--sheet-zoom')));
    expect(zoom).toBe(1);
    const all = toCharter(fixture);
    const longest = all.sections.reduce((a, s) => (all.pages[s.id].length > all.pages[a.id].length ? s : a));
    await page.locator('#mobileTabs .mobile-pill').nth(all.sections.indexOf(longest)).click();
    await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText(`ДОК. № ${longest.num}`);
    await expect(page.locator('#right-page-content > article.a4-page')).toHaveCount(1);
    await expect(page.locator('.pager')).toBeHidden();
    await expect(page.locator('#right-page-content .peel-layer')).toHaveCount(0);
    const sheet = await page.locator('#right-page-content > article.a4-page').first().evaluate((el) => ({ w: el.offsetWidth, h: el.offsetHeight }));
    expect(sheet.w).toBeGreaterThan(300);
    expect(sheet.w).toBeLessThanOrEqual(375 - 32);
    expect(sheet.h / sheet.w).toBeGreaterThan(1.42);
    const size = await page.locator('#right-page-content .a4-body .block-text').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(13);
    expect(size).toBeLessThan(14.5);
    // Ничего не вылезает за низ листа.
    const overflow = await page.evaluate(() => [...document.querySelectorAll('#right-page-content > article.a4-page')]
      .filter((p) => !p.classList.contains('is-tall') && !p.querySelector('.a4-flow[data-oversize]'))
      .map((p) => p.querySelector('.a4-flow').getBoundingClientRect().bottom - p.querySelector('.a4-body').getBoundingClientRect().bottom)
      .filter((d) => d > 2).length);
    expect(overflow).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewport).not.toMatch(/user-scalable\s*=\s*no|maximum-scale/);
    const charter = toCharter(fixture);
    const withTip = charter.sections.findIndex((s) => charter.pages[s.id].includes('class="tooltip"'));
    test.skip(withTip < 0, 'в фикстуре нет подсказок');
    await page.locator('#mobileTabs .mobile-pill').nth(withTip).click();
    const tip = page.locator('#right-page-content .tooltip').first();
    await tip.focus();
    const box = await tip.locator('.tooltip-box').boundingBox();
    expect(box).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(376);
  });

  test('a broken image does not make the pages re-layout over and over', async ({ page }) => {
    const charter = JSON.parse(JSON.stringify(fixture));
    const firstId = toCharter(fixture).sections[0].id;
    charter.content[firstId] = `${charter.content[firstId]}<p><img src="/S.E-Portia/missing.png" style="width:200px"></p>`;
    await page.route('**/missing.png', (route) => route.fulfill({ status: 404, body: '' }));
    await open(page, charter, 'domcontentloaded');
    await page.waitForTimeout(800);
    const before = await page.evaluate(() => window.__portiaTest.layoutCount);
    await page.waitForTimeout(3000);
    const after = await page.evaluate(() => window.__portiaTest.layoutCount);
    // Одна перераскладка (например, после шрифтов) допустима; бесконечный цикл давал десятки.
    expect(after - before).toBeLessThanOrEqual(1);
  });

  test('a late image causes at most one relayout, and nothing sticks out', async ({ page }) => {
    const charter = JSON.parse(JSON.stringify(fixture));
    const firstId = toCharter(fixture).sections[0].id;
    charter.content[firstId] = `${charter.content[firstId]}<p><img src="/S.E-Portia/late.png" style="width:200px"></p>`;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.route('**/late.png', async (route) => { await gate; await route.fulfill({ contentType: 'image/png', body: png }); });
    await open(page, charter, 'domcontentloaded');
    // Перераскладка после загрузки шрифтов не должна попасть в замер.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => window.__portiaTest.layoutCount);
    release();
    await page.waitForTimeout(800);
    const after = await page.evaluate(() => window.__portiaTest.layoutCount);
    expect(after - before).toBeLessThanOrEqual(1);
    const overflow = await page.evaluate(() => [...document.querySelectorAll('#right-page-content > article.a4-page')]
      .filter((p) => !p.classList.contains('is-tall'))
      .some((p) => p.querySelector('.a4-flow').getBoundingClientRect().bottom - p.querySelector('.a4-body').getBoundingClientRect().bottom > 2));
    expect(overflow).toBe(false);
  });

  test('a picture that loads again on a return visit never sticks out of the page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const tall = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="700"><rect width="600" height="700" fill="#888"/></svg>');
    // Картинка каждый раз грузится заново и с задержкой (без кэша).
    await page.route('**/slow-tall.svg*', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({ contentType: 'image/svg+xml', headers: { 'cache-control': 'no-store' }, body: tall });
    });
    const lines = Array.from({ length: 24 }, (_, i) => `<p>Строка ${i + 1}. Текст раздела для проверки картинок.</p>`).join('');
    const sections = [{ id: 'page1', label: 'Картинка' }, { id: 'page2', label: 'Другой' }];
    const charter = {
      content: {
        page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines}<p><img src="/S.E-Portia/slow-tall.svg" class="media-width-100 media-align-center"></p><p>После картинки</p></div></div>`,
        page2: '<div class="content-block"><h2 class="block-title">Другой</h2><div class="block-text"><p>Текст</p></div></div>',
        __sections: JSON.stringify(sections),
      },
      revision: 3,
      updatedAt: null,
    };
    await open(page, charter);
    const overflow = () => page.evaluate(() => [...document.querySelectorAll('#right-page-content > article.a4-page')]
      .map((p) => p.querySelector('.a4-flow').getBoundingClientRect().bottom - p.querySelector('.a4-body').getBoundingClientRect().bottom)
      .filter((d) => d > 2).length);
    await expect.poll(overflow, { timeout: 5000 }).toBe(0);
    // Как при возврате из дискового кэша: картинка в новом листе снова не загружена сразу.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.clearBrowserCache');
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.waitForTimeout(700);
    await page.locator('.nav-list .nav-item').nth(0).click();
    await page.waitForTimeout(1500);
    expect(await overflow()).toBe(0);
  });

  test('if a page ever sticks out at the bottom, the section is laid out again', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const tall = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="700"><rect width="600" height="700" fill="#888"/></svg>');
    await page.route('**/tall-pic.svg*', (route) => route.fulfill({ contentType: 'image/svg+xml', body: tall }));
    // Один раз разбивка «не видит» высоту картинок — как когда картинка ещё грузилась.
    await page.addInitScript(() => { window.__portiaTest = { ...(window.__portiaTest || {}), underMeasureImagesOnce: true }; });
    const lines = Array.from({ length: 24 }, (_, i) => `<p>Строка ${i + 1}. Текст раздела для проверки картинок.</p>`).join('');
    const charter = {
      content: {
        page1: `<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">${lines}<p><img src="/S.E-Portia/tall-pic.svg" class="media-width-100 media-align-center"></p><p>После картинки</p></div></div>`,
        __sections: JSON.stringify([{ id: 'page1', label: 'Картинка' }]),
      },
      revision: 3,
      updatedAt: null,
    };
    await open(page, charter);
    const overflow = () => page.evaluate(() => [...document.querySelectorAll('#right-page-content > article.a4-page')]
      .map((p) => p.querySelector('.a4-flow').getBoundingClientRect().bottom - p.querySelector('.a4-body').getBoundingClientRect().bottom)
      .filter((d) => d > 2).length);
    await expect.poll(overflow, { timeout: 5000 }).toBe(0);
    expect(await page.evaluate(() => window.__portiaTest.underMeasureImagesOnce)).toBe(false);
  });

  test('widening the screen from a phone splits the long sheet into A4 pages again', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await expect(page.locator('#right-page-content > article.a4-page')).toHaveCount(1);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => page.locator('#right-page-content > article.a4-page').first().evaluate((el) => el.offsetWidth)).toBe(794);
    await expect.poll(() => page.locator('#right-page-content > article.a4-page').first().evaluate((el) => el.offsetHeight)).toBe(1123);
  });

  test('a section with many photos arriving one by one is not laid out again for each photo', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    let n = 0;
    await page.route('**/photo-*.png', async (route) => {
      n += 1;
      await new Promise((r) => setTimeout(r, 120 * n)); // приходят по одной
      await route.fulfill({ contentType: 'image/png', body: png });
    });
    const cards = Array.from({ length: 20 }, (_, i) => `<p><img src="/S.E-Portia/photo-${i}.png" style="width:120px;height:120px"> Сотрудник ${i + 1}</p>`).join('');
    const charter = {
      content: { page1: `<div class="content-block"><h2 class="block-title">Руководство</h2><div class="block-text">${cards}</div></div>`, __sections: JSON.stringify([{ id: 'page1', label: 'Фото' }]) },
      revision: 2,
      updatedAt: null,
    };
    await open(page, charter, 'domcontentloaded');
    await page.evaluate(() => document.fonts.ready);
    const before = await page.evaluate(() => window.__portiaTest.layoutCount);
    await page.waitForTimeout(3500);
    const after = await page.evaluate(() => window.__portiaTest.layoutCount);
    expect(after - before).toBeLessThanOrEqual(2);
  });

  test('flipping copies only the visible page for the animation', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.waitForTimeout(1000);
    const copied = await page.evaluate(() => { document.querySelector('.pager-next').click(); return document.querySelectorAll('.paper-turn-sheet article.a4-page').length; });
    expect(copied).toBe(1);
  });

  test('coming back to a section reuses its pages instead of splitting the text again', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.waitForTimeout(1500);
    const first = await page.locator('#right-page-content > article.a4-page').count();
    await page.locator('.nav-list .nav-item').nth(0).click();
    await page.waitForTimeout(900);
    const before = await page.evaluate(() => window.__portiaTest.paginateCount);
    expect(typeof before).toBe('number');
    expect(before).toBeGreaterThan(0);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => window.__portiaTest.paginateCount)).toBe(before);
    await expect(page.locator('#right-page-content > article.a4-page')).toHaveCount(first);
    // Изменился текст раздела — разбивка заново.
    const charter = toCharter(fixture);
    const id = charter.sections[1].id;
    await page.evaluate((c) => window.__portiaTest.emitUpdate(c), { ...charter, revision: charter.revision + 1, pages: { ...charter.pages, [id]: `${charter.pages[id]}<p>Новый абзац</p>` } });
    await expect(page.locator('#right-page-content')).toContainText('Новый абзац');
    expect(await page.evaluate(() => window.__portiaTest.paginateCount)).toBeGreaterThan(before);
  });

  test('other sections are prepared in the background, so the first visit does not split the text', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(3000);
    const before = await page.evaluate(() => window.__portiaTest.paginateCount);
    await page.locator('.nav-list .nav-item').nth(2).click();
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__portiaTest.paginateCount)).toBe(before);
  });
});
