import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const block = (title, text) => `<div class="content-block"><h2 class="block-title">${title}</h2><div class="block-text"><p>${text}</p></div></div>`;
const PAGE1 = block('1.1 — Первый', 'Текст один') + block('1.2 — Второй', 'Текст два') + block('1.3 — Третий', 'Текст три');
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 2, updatedAt: null };

async function openEditor(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
}

test.describe('перетаскивание блоков', () => {
  test('the handle sits in the left margin, not on the text', async ({ page }) => {
    await openEditor(page);
    const heading = page.locator('#right-page-content .ProseMirror h2').nth(1);
    await heading.hover();
    const handle = page.locator('.drag-handle');
    await expect(handle).toBeVisible();
    const h = await handle.boundingBox();
    const text = await page.locator('#right-page-content .ProseMirror').boundingBox();
    expect(h.x + h.width).toBeLessThanOrEqual(text.x - 6);
    await expect(handle.locator('svg.ui-icon')).toHaveCount(1);
  });

  test('pointing at the handle outlines the block it will move', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror h2').nth(1).hover();
    await page.locator('.drag-handle').hover();
    await expect(page.locator('#right-page-content .is-drag-target')).toHaveCount(1);
    await expect(page.locator('#right-page-content .is-drag-target')).toContainText('1.2 — Второй');
    await page.mouse.move(5, 5);
    await expect(page.locator('#right-page-content .is-drag-target')).toHaveCount(0);
  });

  test('the drop line is a teal thread with knots, and the block moves', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror h2').nth(0).hover();
    const handle = await page.locator('.drag-handle').boundingBox();
    const target = await page.locator('#right-page-content .ProseMirror .content-block').nth(2).boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + 40, target.y + target.height - 4, { steps: 12 });
    const cursor = page.locator('.charter-dropcursor');
    await expect(cursor).toHaveCount(1);
    const look = await cursor.evaluate((el) => ({
      bg: getComputedStyle(el).backgroundColor,
      knot: getComputedStyle(el, '::before').content,
    }));
    expect(look.bg).toBe('rgb(0, 188, 166)');
    expect(look.knot).not.toBe('none');
    await page.mouse.up();
    const html = await page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);
    expect(html.indexOf('1.1 — Первый')).toBeGreaterThan(html.indexOf('1.3 — Третий'));
  });

  test('moving the mouse slowly from the text to the handle does not make it disappear', async ({ page }) => {
    await openEditor(page);
    const heading = page.locator('#right-page-content .ProseMirror h2').nth(1);
    const hb = await heading.boundingBox();
    await page.mouse.move(hb.x + 30, hb.y + hb.height / 2);
    const handle = page.locator('.drag-handle');
    await expect(handle).toBeVisible();
    const h = await handle.boundingBox();
    // Медленно, через зазор между текстом и ручкой.
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2, { steps: 25 });
    await page.waitForTimeout(200);
    await expect(handle).toBeVisible();
    // И её можно взять: блок переставляется.
    const target = await page.locator('#right-page-content .ProseMirror .content-block').nth(2).boundingBox();
    await page.mouse.down();
    await page.mouse.move(target.x + 40, target.y + target.height - 4, { steps: 12 });
    await page.mouse.up();
    const html = await page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);
    expect(html.indexOf('1.2 — Второй')).toBeGreaterThan(html.indexOf('1.3 — Третий'));
  });

  test('a point dropped onto the text of another point lands before or after it, not nowhere', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1600 });
    const long = (t) => `<div class="content-block"><h2 class="block-title">${t}</h2><div class="block-text">${Array.from({ length: 6 }, (_, i) => `<p>${t}: абзац ${i + 1}</p>`).join('')}</div></div>`;
    await mockBackup(page, null);
    await mockSupabase(page, { content: { page1: long('А') + long('Б') + long('В'), __sections: JSON.stringify([{ id: 'page1', label: 'Начало' }]) }, revision: 2, updatedAt: null });
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
    await page.goto('./?edit=1');
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    const order = () => page.evaluate(() => [...document.querySelectorAll('#right-page-content .ProseMirror .content-block > h2')].map((h) => h.textContent));
    const grab = async (n) => {
      const hb = await page.locator('#right-page-content .ProseMirror .content-block > h2').nth(n).boundingBox();
      await page.mouse.move(hb.x + 20, hb.y + hb.height / 2);
      const g = await page.locator('.drag-handle').boundingBox();
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2, { steps: 8 });
      await page.mouse.down();
    };
    // «А» — на нижнюю половину текста «Б» → встаёт после «Б».
    await grab(0);
    let p = await page.locator('#right-page-content .ProseMirror p', { hasText: 'Б: абзац 5' }).boundingBox();
    await page.mouse.move(p.x + 80, p.y + p.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(order).toEqual(['Б', 'А', 'В']);
    // «В» — на верхнюю половину текста «Б» → встаёт перед «Б».
    await grab(2);
    p = await page.locator('#right-page-content .ProseMirror p', { hasText: 'Б: абзац 1' }).boundingBox();
    await page.mouse.move(p.x + 80, p.y + p.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(order).toEqual(['В', 'Б', 'А']);
    // Текст пунктов не потерялся.
    const html = await page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);
    for (const t of ['А', 'Б', 'В']) expect((html.match(new RegExp(`${t}: абзац`, 'g')) || []).length).toBe(6);
  });
});
