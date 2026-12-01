import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

// Как в живом уставе: выделение обёрнуто вокруг подсказки, в подсказке жирный заголовок.
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">'
  + '<p>Слово <span class="tooltip"><span class="highlight-green"><strong>Устный</strong></span><span class="tooltip-box"><strong>Замечание (устный выговор):</strong><br>• Пояснение</span></span> — текст.</p>'
  + '<p><br><span class="highlight-red"><span class="tooltip">Кэнсэки<span class="tooltip-box">Кэнсэки:<br>• Пояснение</span></span></span> — самое суровое наказание.</p>'
  + '</div></div>';
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify([{ id: 'page1', label: 'Начало' }]) }, revision: 2, updatedAt: null };

async function open(page, edit) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  if (edit) {
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
  }
  await page.goto(edit ? './?edit=1' : './');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

for (const edit of [false, true]) {
  test(`bold text inside a tooltip is readable on its dark box (${edit ? 'editor' : 'visitor'})`, async ({ page }) => {
    await open(page, edit);
    const colors = await page.locator('#right-page-content .tooltip-box').first().evaluate((box) => ({
      box: getComputedStyle(box).color,
      strong: getComputedStyle(box.querySelector('strong')).color,
    }));
    expect(colors.strong).toBe(colors.box);
  });
}

test('in the editor a highlight around a tooltip is one plaque, no empty one above it', async ({ page }) => {
  await open(page, true);
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
  const rects = await page.locator('#right-page-content .ProseMirror .highlight-red').first()
    .evaluate((el) => [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0).length);
  expect(rects).toBe(1);
  const separators = await page.locator('#right-page-content .ProseMirror img.ProseMirror-separator')
    .evaluateAll((imgs) => imgs.map((img) => getComputedStyle(img).display));
  expect(separators.length).toBeGreaterThan(0);
  separators.forEach((d) => expect(d).toBe('inline'));
});
