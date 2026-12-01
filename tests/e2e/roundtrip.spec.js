import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import {
  loadFixture, toCharter, mockSupabase, mockBackup, FIXTURE_MISSING_MESSAGE,
} from './helpers.js';

// «Без потерь» = выглядит так же: каждый раздел живого устава до и после «пустого» сохранения редактором
// (roundTrip) проходит обычный путь sanitize → #right-page-content и сравнивается попиксельно.

const fixture = loadFixture();
const MAX_DIFF_RATIO = 0.01;
const OUT_DIR = 'test-results/roundtrip';

const NO_MOTION = `*, *::before, *::after {
  animation: none !important; transition: none !important; caret-color: transparent !important;
}`;
// Подсказки раскрыты прямо в тексте, чтобы сравнить и их содержимое.
const OPEN_TOOLTIPS = `.tooltip-box { position: static !important; display: block !important; opacity: 1 !important;
  visibility: visible !important; transform: none !important; width: auto !important; }
.tooltip-box::after { display: none !important; }`;

/** Однотонная картинка 160×90 вместо внешних изображений: одинаковая геометрия без сети. */
function placeholderPng() {
  const png = new PNG({ width: 160, height: 90 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 40; png.data[i + 1] = 120; png.data[i + 2] = 110; png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

function compare(a, b) {
  const imgA = PNG.sync.read(a);
  const imgB = PNG.sync.read(b);
  const width = Math.max(imgA.width, imgB.width);
  const height = Math.max(imgA.height, imgB.height);
  const pad = (img) => {
    if (img.width === width && img.height === height) return img;
    const out = new PNG({ width, height });
    out.data.fill(255);
    PNG.bitblt(img, out, 0, 0, img.width, img.height, 0, 0);
    return out;
  };
  const pa = pad(imgA);
  const pb = pad(imgB);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(pa.data, pb.data, diff.data, width, height, { threshold: 0.1 });
  return { ratio: changed / (width * height), diff: PNG.sync.write(diff), sizes: [imgA.width, imgA.height, imgB.width, imgB.height] };
}

test.describe('схема редактора: вид после сохранения не меняется', () => {
  test.skip(!fixture, FIXTURE_MISSING_MESSAGE);
  test.setTimeout(120000);

  const charter = fixture ? toCharter(fixture) : null;
  const sections = charter ? charter.sections : [];

  for (const [index, section] of sections.entries()) {
    test(`раздел ${section.num} (${section.id}) выглядит так же после roundTrip`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const png = placeholderPng();
      await page.route((url) => url.hostname !== 'localhost', async (route) => {
        if (route.request().resourceType() === 'image') {
          await route.fulfill({ status: 200, contentType: 'image/png', body: png });
        } else {
          await route.fallback();
        }
      });
      await page.route('**/S.E-Portia/pfp/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
      await mockBackup(page, null);
      await mockSupabase(page, fixture);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 20000 });
      await page.addStyleTag({ content: NO_MOTION });
      await page.mouse.move(0, 0);

      await page.locator('.nav-list .nav-item').nth(index).click();
      await expect(page.locator('#right-page-content .a4-docno').first()).toHaveText(`ДОК. № ${section.num}`);
      await expect(page.locator('.paper-turn-sheet')).toHaveCount(0);

      const content = page.locator('#right-page-content');
      const settle = async () => {
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.querySelectorAll('#right-page-content img')]
            .map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
        });
        // Раскладка улеглась (после шрифтов, картинок и страховки от вылезания).
        await expect.poll(async () => { const n = await page.evaluate(() => window.__portiaTest.layoutCount); await page.waitForTimeout(250); return n === await page.evaluate(() => window.__portiaTest.layoutCount); }).toBe(true);
        await page.mouse.move(0, 0);
      };
      const shoot = async () => {
        await settle();
        const closed = await content.screenshot({ animations: 'disabled' });
        const tag = await page.addStyleTag({ content: OPEN_TOOLTIPS });
        const open = await content.screenshot({ animations: 'disabled' });
        await tag.evaluate((node) => node.remove());
        return { closed, open };
      };

      const original = charter.pages[section.id];
      const before = await shoot();
      const renderedBefore = await content.innerHTML();

      const saved = await page.evaluate((html) => window.__portiaTest.roundTrip(html), original);
      expect(saved.length).toBeGreaterThan(0);
      await page.evaluate((next) => window.__portiaTest.emitUpdate(next), {
        ...charter,
        revision: charter.revision + 1,
        pages: { ...charter.pages, [section.id]: saved },
      });
      // Лист действительно перерисован из сохранённого HTML (а не остался прежним).
      await expect.poll(() => content.innerHTML()).not.toBe(renderedBefore);
      const after = await shoot();

      mkdirSync(OUT_DIR, { recursive: true });
      const results = {};
      for (const kind of ['closed', 'open']) {
        const { ratio, diff, sizes } = compare(before[kind], after[kind]);
        results[kind] = { ratio, sizes };
        if (ratio > 0) {
          writeFileSync(`${OUT_DIR}/${section.id}-${kind}-before.png`, before[kind]);
          writeFileSync(`${OUT_DIR}/${section.id}-${kind}-after.png`, after[kind]);
          writeFileSync(`${OUT_DIR}/${section.id}-${kind}-diff.png`, diff);
        }
      }
      writeFileSync(`${OUT_DIR}/${section.id}.json`, JSON.stringify(results));
      console.log(`${section.id}: closed=${results.closed.ratio.toFixed(5)} open=${results.open.ratio.toFixed(5)} sizes=${results.closed.sizes}`);
      expect(results.closed.ratio, `${section.id}: доля отличающихся пикселей`).toBeLessThan(MAX_DIFF_RATIO);
      expect(results.open.ratio, `${section.id}: подсказки раскрыты`).toBeLessThan(MAX_DIFF_RATIO);
    });
  }
});
