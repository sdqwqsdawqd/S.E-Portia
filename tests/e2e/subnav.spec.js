import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const block = (title, lines) => `<div class="content-block"><h2 class="block-title">${title}</h2><div class="block-text">${Array.from({ length: lines }, (_, i) => `<p>${title}: строка ${i + 1}. Текст устава для проверки меню.</p>`).join('')}</div></div>`;
const CHARTER = { content: { page1: block('1.1 — Начало', 90), __sections: JSON.stringify([{ id: 'page1', label: 'Длинный' }]) }, revision: 4, updatedAt: null };

test('the menu lists only sections, no page items under them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
  expect(await page.locator('#right-page-content > article.a4-page').count()).toBeGreaterThan(2);
  await expect(page.locator('.nav-list .nav-sub, .nav-list .nav-subitem')).toHaveCount(0);
});
