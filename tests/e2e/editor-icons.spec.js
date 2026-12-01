import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Текст</p></div></div>';
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 2, updatedAt: null };

test('every editor button has a drawn icon, the old glyphs are gone, the status has one dot', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
  const missing = await page.locator('.editor-dock button').evaluateAll((buttons) => buttons
    .filter((b) => !b.querySelector('svg.ui-icon'))
    .map((b) => b.getAttribute('aria-label') || b.textContent));
  expect(missing).toEqual([]);
  const text = await page.locator('.editor-dock').innerText();
  expect(text).not.toMatch(/[⇤⇥↔☰◆↶↷≡◷▾▆]/);
  await page.locator('#right-page-content .ProseMirror h2').click();
  await page.keyboard.type('x');
  await expect(page.locator('.editor-status')).toHaveText('Не сохранено: 1');
  // Пункты меню «+ Блок» тоже со значками.
  await page.getByRole('button', { name: '+ Блок' }).click();
  const bare = await page.getByRole('menu', { name: '+ Блок' }).getByRole('menuitem').evaluateAll((items) => items
    .filter((i) => !i.querySelector('svg.ui-icon, .editor-swatch')).map((i) => i.textContent));
  expect(bare).toEqual([]);
});
