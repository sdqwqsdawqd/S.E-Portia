import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text">'
  + '<p>Первое слово альфа в строке</p><p>Второе слово бета в строке</p>'
  + '<p><img src="/S.E-Portia/Portia2.png" class="media-width-100 media-align-center" alt="лого"></p></div></div>';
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

const pageHtml = (page) => page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);

/** Координаты начала и конца слова на листе. */
function wordBox(page, word) {
  return page.evaluate((needle) => {
    const root = document.querySelector('#right-page-content .ProseMirror');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const at = walker.currentNode.data.indexOf(needle);
      if (at >= 0) {
        const range = document.createRange();
        range.setStart(walker.currentNode, at);
        range.setEnd(walker.currentNode, at + needle.length);
        const r = range.getBoundingClientRect();
        return { x1: r.left + 1, x2: r.right - 1, y: r.top + r.height / 2 };
      }
    }
    return null;
  }, word);
}

async function dragSelect(page, word, { ctrl = false } = {}) {
  const box = await wordBox(page, word);
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.move(box.x1, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x2, box.y, { steps: 5 });
  await page.mouse.up();
  if (ctrl) await page.keyboard.up('Control');
}

test.describe('редактор: картинки и мультивыделение', () => {
  test('clicking an image opens «Заменить ▾» with width, alignment and delete', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror img').click();
    const menu = page.getByRole('menu', { name: 'Картинка' });
    await expect(menu).toBeVisible();
    for (const name of ['Заменить файлом', 'Заменить ссылкой', 'Ширина: 50 %', 'Ширина: 75 %', 'Ширина: 100 %', 'Слева', 'По центру', 'Справа', 'Удалить']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    }
    await menu.getByRole('menuitem', { name: 'Ширина: 50 %' }).click();
    expect(await pageHtml(page)).toContain('media-width-50');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('deleting an image can be undone from the toast', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror img').click();
    await page.getByRole('menu', { name: 'Картинка' }).getByRole('menuitem', { name: 'Удалить' }).click();
    expect(await pageHtml(page)).not.toContain('<img');
    await page.locator('.undo-toast').getByRole('button', { name: 'Вернуть' }).click();
    expect(await pageHtml(page)).toContain('<img');
  });

  test('Ctrl + mouse selection formats several fragments at once, one undo reverts all', async ({ page }) => {
    await openEditor(page);
    await dragSelect(page, 'альфа');
    await dragSelect(page, 'бета', { ctrl: true });
    await page.getByRole('button', { name: 'Толщина текста' }).click();
    await page.getByRole('menuitem', { name: /^Жирный/ }).click();
    const html = await pageHtml(page);
    expect(html).toMatch(/font-weight: ?700[^>]*>альфа</);
    expect(html).toMatch(/font-weight: ?700[^>]*>бета</);
    await page.locator('#right-page-content .ProseMirror').press('Control+z');
    const reverted = await pageHtml(page);
    expect(reverted).not.toContain('font-weight');
  });

  test('after formatting, the Ctrl fragments are released and not formatted again', async ({ page }) => {
    await openEditor(page);
    await dragSelect(page, 'альфа');
    await dragSelect(page, 'бета', { ctrl: true });
    await page.getByRole('button', { name: 'Толщина текста' }).click();
    await page.getByRole('menuitem', { name: /^Жирный/ }).click();
    await expect(page.locator('#right-page-content .multi-selection')).toHaveCount(0);
    // Новое выделение с клавиатуры (без щелчка мышью) — курсив только ему.
    const box = await wordBox(page, 'Первое');
    await page.mouse.click(box.x1 - 1, box.y);
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.getByRole('button', { name: 'Курсив' }).click();
    const html = await pageHtml(page);
    expect(html).not.toMatch(/<em>[^<]*(альфа|бета)/);
    expect(html).toMatch(/<em>Пе<\/em>/);
  });
});
