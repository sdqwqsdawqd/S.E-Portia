import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const card = (name) => `<article class="leadership-card"><div class="leader-photo"><img src="/S.E-Portia/Portia2.png" alt="${name}"></div><div class="leader-details"><strong>${name}</strong><span><span class="rank-ldrs">Лидер</span> — описание</span></div></article>`;
const SECTIONS = [{ id: 'page1', label: 'Руководство' }, { id: 'page2', label: 'Пусто' }];
const PAGE1 = `<div class="content-block"><h2 class="block-title">8.1 — Руководство</h2><div class="leadership-grid">${card('Первый')}${card('Второй')}</div></div>`;
const PAGE2 = '<div class="content-block"><h2 class="block-title">Пустой раздел</h2><div class="block-text"><p>Текст</p></div></div>';
const CHARTER = { content: { page1: PAGE1, page2: PAGE2, __sections: JSON.stringify(SECTIONS) }, revision: 4, updatedAt: null };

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

const pageHtml = (page, id = 'page1') => page.evaluate((key) => window.__portiaTest.editorSession.getPages()[key], id);
const names = async (page, id = 'page1') => {
  const html = await pageHtml(page, id);
  return [...html.matchAll(/<strong>([^<]+)<\/strong>/g)].map((m) => m[1]);
};

async function fillCard(page, { name, role = 'Профессор', description = 'Новый участник' }) {
  const dialog = page.getByRole('dialog', { name: 'Карточка руководства' });
  await dialog.getByLabel('Ссылка на фото').fill('/S.E-Portia/Portia2.png');
  await dialog.getByLabel('Имя').fill(name);
  await dialog.getByLabel('Должность').fill(role);
  await dialog.getByLabel('Цвет должности').selectOption('rank-prfs');
  await dialog.getByLabel('Описание').fill(description);
  await dialog.getByRole('button', { name: 'Вставить' }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe('редактор: руководство', () => {
  test('«+ Добавить в руководство» appends a card to the end of the grid', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: '+ Добавить в руководство' }).click();
    await fillCard(page, { name: 'Третий' });
    await expect.poll(() => names(page)).toEqual(['Первый', 'Второй', 'Третий']);
    const html = await pageHtml(page);
    expect(html).toContain('<span class="rank-prfs">Профессор</span>');
    expect(html).not.toContain('Добавить в руководство');
    expect(html).not.toContain('card-controls');
  });

  test('↑ and ↓ reorder cards', async ({ page }) => {
    await openEditor(page);
    const cards = page.locator('#right-page-content .ProseMirror .leadership-card');
    await cards.nth(1).hover();
    await cards.nth(1).getByRole('button', { name: 'Выше' }).click();
    await expect.poll(() => names(page)).toEqual(['Второй', 'Первый']);
    await cards.nth(0).hover();
    await cards.nth(0).getByRole('button', { name: 'Ниже' }).click();
    await expect.poll(() => names(page)).toEqual(['Первый', 'Второй']);
  });

  test('«Изменить» opens the card dialog and «Удалить» can be undone', async ({ page }) => {
    await openEditor(page);
    const cards = page.locator('#right-page-content .ProseMirror .leadership-card');
    await cards.nth(0).hover();
    await cards.nth(0).getByRole('button', { name: 'Изменить' }).click();
    const dialog = page.getByRole('dialog', { name: 'Карточка руководства' });
    await expect(dialog.getByLabel('Имя')).toHaveValue('Первый');
    await dialog.getByLabel('Имя').fill('Первый Изменённый');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    await expect.poll(() => names(page)).toEqual(['Первый Изменённый', 'Второй']);

    await cards.nth(1).hover();
    await cards.nth(1).getByRole('button', { name: 'Удалить' }).click();
    await expect.poll(() => names(page)).toEqual(['Первый Изменённый']);
    await page.locator('.undo-toast').getByRole('button', { name: 'Вернуть' }).click();
    await expect.poll(() => names(page)).toEqual(['Первый Изменённый', 'Второй']);
  });

  test('a card «Вернуть» toast goes away when switching sections', async ({ page }) => {
    await openEditor(page);
    const cards = page.locator('#right-page-content .ProseMirror .leadership-card');
    await cards.nth(0).hover();
    await cards.nth(0).getByRole('button', { name: 'Удалить' }).click();
    await expect(page.locator('.undo-toast')).toBeVisible();
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('.undo-toast')).toHaveCount(0);
  });

  test('«+ Блок» → «Руководство» creates a grid with one card in a section without one', async ({ page }) => {
    await openEditor(page);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await page.locator('#right-page-content .ProseMirror p', { hasText: 'Текст' }).click();
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Руководство' }).click();
    await fillCard(page, { name: 'Новый' });
    const html = await pageHtml(page, 'page2');
    expect(html).toContain('class="leadership-grid"');
    await expect.poll(() => names(page, 'page2')).toEqual(['Новый']);
  });
});
