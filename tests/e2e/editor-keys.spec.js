import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup, mockUpdateCharter } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }, { id: 'page2', label: 'Правила' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Первый пункт</h2><div class="block-text"><p>Текст первого раздела</p></div></div>';
const PAGE2 = '<div class="content-block"><h2 class="block-title">Второй пункт</h2><div class="block-text"><p>Текст второго раздела</p></div></div>';
const CHARTER = { content: { page1: PAGE1, page2: PAGE2, __sections: JSON.stringify(SECTIONS) }, revision: 7, updatedAt: null };

async function openEditor(page) {
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  const calls = await mockUpdateCharter(page);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
  return calls;
}

const sheet = (page) => page.locator('#right-page-content .ProseMirror');
const status = (page) => page.locator('.editor-status');

/** Нажатие с русской раскладкой: key — русская буква, code — физическая клавиша. */
function pressRu(page, code, key, mods = {}) {
  return page.evaluate(({ code, key, mods }) => {
    const target = document.activeElement || document.body;
    const event = new KeyboardEvent('keydown', { code, key, ctrlKey: true, bubbles: true, cancelable: true, ...mods });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }, { code, key, mods });
}

async function typeInto(page, heading, text) {
  await sheet(page).locator('h2', { hasText: heading }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}

test.describe('редактор: клавиши и счётчик', () => {
  test('Ctrl+S on a Russian layout saves and blocks the browser dialog', async ({ page }) => {
    const calls = await openEditor(page);
    await typeInto(page, 'Первый пункт', ' правка');
    const prevented = await pressRu(page, 'KeyS', 'ы');
    expect(prevented).toBe(true);
    await expect.poll(() => calls.length).toBe(1);
    await expect(status(page)).toHaveText('Сохранено');
  });

  test('Ctrl+Z / Ctrl+Y by physical keys undo and redo', async ({ page }) => {
    await openEditor(page);
    await typeInto(page, 'Первый пункт', ' ещё');
    await pressRu(page, 'KeyZ', 'я');
    await expect(sheet(page).locator('h2').first()).toHaveText('Первый пункт');
    await pressRu(page, 'KeyY', 'н');
    await expect(sheet(page).locator('h2').first()).toHaveText('Первый пункт ещё');
  });

  test('editor shortcuts do nothing while a dialog is open', async ({ page }) => {
    const calls = await openEditor(page);
    await typeInto(page, 'Первый пункт', ' x');
    await page.getByRole('button', { name: 'Разделы' }).click();
    await expect(page.getByRole('dialog', { name: 'Разделы' })).toBeVisible();
    await pressRu(page, 'KeyS', 'ы');
    await page.waitForTimeout(300);
    expect(calls.length).toBe(0);
  });

  test('unsaved counter counts changed sections and the section list', async ({ page }) => {
    await openEditor(page);
    await expect(status(page)).toHaveText('Сохранено');
    await typeInto(page, 'Первый пункт', ' 1');
    await expect(status(page)).toHaveText('● Не сохранено: 1');
    await page.locator('.nav-list .nav-item').nth(1).click();
    await typeInto(page, 'Второй пункт', ' 2');
    await expect(status(page)).toHaveText('● Не сохранено: 2');
    await page.getByRole('button', { name: 'Разделы' }).click();
    const panel = page.getByRole('dialog', { name: 'Разделы' });
    await panel.getByRole('textbox').nth(0).fill('Начало книги');
    await panel.getByRole('textbox').nth(0).press('Tab');
    await panel.getByRole('button', { name: 'Готово' }).click();
    await expect(status(page)).toHaveText('● Не сохранено: 3');
  });

  test('deleting a section shows «Удалено · Вернуть» and Вернуть puts it back in place', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'Разделы' }).click();
    const panel = page.getByRole('dialog', { name: 'Разделы' });
    await panel.getByRole('button', { name: 'Удалить раздел «Начало»' }).click();
    await page.getByRole('dialog', { name: 'Удалить раздел «Начало»?' }).getByRole('button', { name: 'Удалить' }).click();
    await panel.getByRole('button', { name: 'Готово' }).click();
    const toast = page.locator('.undo-toast');
    await expect(toast).toContainText('Удалено');
    await expect(page.locator('.nav-list .nav-label')).toHaveText(['Правила']);
    await toast.getByRole('button', { name: 'Вернуть' }).click();
    await expect(page.locator('.nav-list .nav-label')).toHaveText(['Начало', 'Правила']);
    await expect(toast).toHaveCount(0);
    await expect(status(page)).toHaveText('Сохранено');
    const html = await page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);
    expect(html).toBe(PAGE1);
  });

  test('«Вернуть» after saving brings the section back with its text', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'Разделы' }).click();
    const panel = page.getByRole('dialog', { name: 'Разделы' });
    await panel.getByRole('button', { name: 'Удалить раздел «Правила»' }).click();
    await page.getByRole('dialog', { name: 'Удалить раздел «Правила»?' }).getByRole('button', { name: 'Удалить' }).click();
    await panel.getByRole('button', { name: 'Готово' }).click();
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    await page.locator('.undo-toast').getByRole('button', { name: 'Вернуть' }).click();
    await expect(page.locator('.nav-list .nav-label')).toHaveText(['Начало', 'Правила']);
    const html = await page.evaluate(() => window.__portiaTest.editorSession.getPages().page2);
    expect(html).toBe(PAGE2);
    await expect(status(page)).toHaveText('● Не сохранено: 1');
  });

  test('the undo toast disappears by itself', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'Разделы' }).click();
    const panel = page.getByRole('dialog', { name: 'Разделы' });
    await panel.getByRole('button', { name: 'Удалить раздел «Правила»' }).click();
    await page.getByRole('dialog', { name: 'Удалить раздел «Правила»?' }).getByRole('button', { name: 'Удалить' }).click();
    await panel.getByRole('button', { name: 'Готово' }).click();
    await expect(page.locator('.undo-toast')).toBeVisible();
    await expect(page.locator('.undo-toast')).toHaveCount(0, { timeout: 8000 });
  });
});
