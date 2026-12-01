import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = ['Начало', 'Правила', 'Норма', 'Логи'].map((label, i) => ({ id: `page${i + 1}`, label }));
const PAGES = Object.fromEntries(SECTIONS.map((s) => [s.id, `<div class="content-block"><h2 class="block-title">${s.label}</h2><div class="block-text"><p>Текст</p></div></div>`]));
const CHARTER = { content: { ...PAGES, __sections: JSON.stringify(SECTIONS) }, revision: 3, updatedAt: null };

async function openPanel(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
  await page.getByRole('button', { name: 'Разделы' }).click();
  return page.getByRole('dialog', { name: 'Разделы' });
}

const names = (panel) => panel.locator('.sections-name').evaluateAll((inputs) => inputs.map((i) => i.value));

test.describe('окно «Разделы»', () => {
  test('a row can be dragged by its grip to a new place', async ({ page }) => {
    const panel = await openPanel(page);
    const grip = await panel.locator('.sections-grip').nth(0).boundingBox();
    const target = await panel.locator('.sections-row').nth(2).boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, target.y + target.height * 0.75, { steps: 10 });
    await expect(panel.locator('.sections-row.is-dragging')).toHaveCount(1);
    await page.mouse.up();
    expect(await names(panel)).toEqual(['Правила', 'Норма', 'Начало', 'Логи']);
    await expect(page.locator('.nav-list .nav-label')).toHaveText(['Правила', 'Норма', 'Начало', 'Логи']);
    await expect(panel.locator('.sections-num')).toHaveText(['01', '02', '03', '04']);
  });

  test('up, down and delete are icons with their names kept', async ({ page }) => {
    const panel = await openPanel(page);
    for (const name of ['Выше — Правила', 'Ниже — Правила', 'Удалить раздел «Правила»']) {
      const button = panel.getByRole('button', { name });
      await expect(button.locator('svg.ui-icon')).toHaveCount(1);
      expect((await button.innerText()).trim()).toBe('');
    }
    await panel.getByRole('button', { name: 'Ниже — Начало' }).click();
    expect(await names(panel)).toEqual(['Правила', 'Начало', 'Норма', 'Логи']);
  });
});
