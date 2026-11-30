import { test, expect } from '@playwright/test';
import { loadFixture, toCharter, mockSupabase, mockBackup, FIXTURE_MISSING_MESSAGE } from './helpers.js';

const fixture = loadFixture();
const PAGE = { firstHeight: 760, pageHeight: 900, width: 640 };

/** Разбивает HTML в странице через тестовый крючок и возвращает сведения о результате. */
function paginateIn(page, html, options = PAGE) {
  return page.evaluate(async ({ html, options }) => {
    const host = document.createElement('div');
    host.className = 'paper-body';
    host.style.cssText = `position:absolute;left:-20000px;top:0;width:${options.width}px;visibility:hidden`;
    document.body.appendChild(host);
    const out = await window.__portiaTest.paginate(html, { doc: document, measureHost: host, ...options });
    const probe = document.createElement('div');
    probe.className = 'paper-body';
    probe.style.cssText = `position:absolute;left:-20000px;top:0;width:${options.width}px`;
    document.body.appendChild(probe);
    const heights = out.pages.map((pageEl) => {
      probe.replaceChildren(pageEl.cloneNode(true));
      return { height: probe.getBoundingClientRect().height, oversize: pageEl.hasAttribute('data-oversize') };
    });
    const tooltipsWhole = out.pages.every((pageEl) => [...pageEl.querySelectorAll('.tooltip')].every((t) => t.querySelector('.tooltip-box')));
    const source = document.createElement('div');
    source.innerHTML = html;
    const norm = (s) => s.replace(/\s+/g, '');
    const result = {
      count: out.pages.length,
      text: norm(out.pages.map((p) => p.textContent).join('')),
      expected: norm(source.textContent),
      heights,
      tooltipsWhole,
      breakTops: out.breakTops,
      htmls: out.pages.map((p) => p.innerHTML),
    };
    host.remove();
    probe.remove();
    return result;
  }, { html, options });
}

test.describe('разбивка на страницы', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!fixture, FIXTURE_MISSING_MESSAGE);
    await mockBackup(page, null);
    await mockSupabase(page, fixture);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
  });

  test('no text is lost or duplicated in any section, pages fit, tooltips stay whole', async ({ page }) => {
    const charter = toCharter(fixture);
    for (const section of charter.sections) {
      const html = await page.evaluate((h) => window.__portiaTest.sanitize(h), charter.pages[section.id]);
      const r = await paginateIn(page, html);
      expect(r.text, section.id).toBe(r.expected);
      expect(r.tooltipsWhole, section.id).toBe(true);
      r.heights.forEach((h, i) => {
        const limit = i === 0 ? PAGE.firstHeight : PAGE.pageHeight;
        if (!h.oversize) expect(h.height, `${section.id} page ${i + 1}`).toBeLessThanOrEqual(limit + 1);
      });
      expect(r.breakTops.length, section.id).toBe(r.count - 1);
    }
  });

  test('a long section splits into several pages', async ({ page }) => {
    const charter = toCharter(fixture);
    const longest = charter.sections.reduce((a, s) => (charter.pages[s.id].length > charter.pages[a.id].length ? s : a));
    const html = await page.evaluate((h) => window.__portiaTest.sanitize(h), charter.pages[longest.id]);
    const r = await paginateIn(page, html);
    expect(r.count).toBeGreaterThan(1);
  });

  test('inline markup crossing a <br> break is reopened on the next page', async ({ page }) => {
    const lines = Array.from({ length: 60 }, (_, i) => `строка ${i}`).join('<br>');
    const html = `<div class="content-block"><div class="block-text"><span class="rank-hrs">${lines}</span></div></div>`;
    const r = await paginateIn(page, html, { firstHeight: 300, pageHeight: 300, width: 400 });
    expect(r.count).toBeGreaterThan(1);
    r.htmls.forEach((h) => expect(h).toContain('class="rank-hrs"'));
    expect(r.text).toBe(r.expected);
  });

  test('hidden tooltip boxes do not take up room on the page', async ({ page }) => {
    const box = Array.from({ length: 40 }, (_, i) => `пояснение ${i}`).join('<br>');
    const lines = Array.from({ length: 5 }, (_, i) => `строка ${i}`).join('<br>');
    const html = `<div class="content-block"><div class="block-text">Слово <span class="tooltip">Термин<span class="tooltip-box tooltip-box-large">${box}</span></span><br>${lines}</div></div>`;
    const r = await paginateIn(page, html, { firstHeight: 400, pageHeight: 400, width: 400 });
    expect(r.count).toBe(1);
  });

  test('a long paragraph with line breaks is split by lines, not shrunk', async ({ page }) => {
    const lines = Array.from({ length: 60 }, (_, i) => `строка ${i}`).join('<br>');
    const html = `<div class="content-block"><div class="block-text"><p>${lines}</p></div></div>`;
    const r = await paginateIn(page, html, { firstHeight: 300, pageHeight: 300, width: 400 });
    expect(r.count).toBeGreaterThan(1);
    r.heights.forEach((h) => expect(h.oversize).toBe(false));
    expect(r.text).toBe(r.expected);
  });

  test('an oversized image gets its own page and is marked to shrink', async ({ page }) => {
    const html = '<p>до</p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" style="width:300px;height:1200px"><p>после</p>';
    const r = await paginateIn(page, html, { firstHeight: 600, pageHeight: 600, width: 400 });
    expect(r.count).toBe(3);
    expect(r.heights[1].oversize).toBe(true);
  });
});
