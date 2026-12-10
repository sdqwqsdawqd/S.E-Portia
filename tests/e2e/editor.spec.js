import { test, expect } from '@playwright/test';
import { PNG } from 'pngjs';
import { mockSupabase, mockBackup } from './helpers.js';

// Синтетический устав: тесты редактора не зависят от живого снимка.
const SECTIONS = [{ id: 'page1', label: 'Начало' }, { id: 'page2', label: 'Правила' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Первый пункт</h2><div class="block-text"><p>Обычный текст для правки</p></div></div>';
const PAGE2 = '<div class="content-block"><h2 class="block-title">Второй пункт</h2><div class="block-text"><p>Текст второго раздела</p></div></div>';
const CHARTER = {
  content: { page1: PAGE1, page2: PAGE2, __sections: JSON.stringify(SECTIONS) },
  revision: 7,
  updatedAt: null,
};

async function openEditor(page, { owner = true } = {}) {
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  if (owner) {
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
  }
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .content-block').first()).toBeVisible();
  if (owner) await expect(page.locator('.editor-bar')).toBeVisible();
}

const sheet = (page) => page.locator('#right-page-content .ProseMirror');
const pageHtml = (page, id = 'page1') => page.evaluate((key) => window.__portiaTest.editorSession.getPages()[key], id);

/** Выделяет фрагмент текста на листе (как мышью). */
async function selectText(page, text) {
  await sheet(page).click();
  await page.evaluate((needle) => {
    const root = document.querySelector('#right-page-content .ProseMirror');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(needle);
      if (at >= 0) {
        window.getSelection().setBaseAndExtent(node, at, node, at + needle.length);
        return;
      }
    }
    throw new Error(`нет текста: ${needle}`);
  }, text);
  await expect.poll(() => page.evaluate(() => window.__portiaTest.editorSession.selectedText())).toBe(text);
}

/** Ставит курсор в конец фрагмента. */
async function caretAfter(page, text) {
  await sheet(page).getByText(text).first().click();
  await page.keyboard.press('End');
}

test.describe('редактор устава', () => {
  test('anonymous with ?edit=1 sees no editor', async ({ page }) => {
    await openEditor(page, { owner: false });
    await page.waitForTimeout(500);
    await expect(page.locator('.editor-bar')).toHaveCount(0);
    await expect(page.locator('[contenteditable="true"]')).toHaveCount(0);
  });

  test('owner formats selection bold 700, color #d55449, background, size 20px', async ({ page }) => {
    await openEditor(page);
    await expect(page.locator('.editor-status')).toHaveText('Сохранено');
    await selectText(page, 'Обычный');

    await page.getByRole('button', { name: 'Толщина текста' }).click();
    await page.getByRole('menuitem', { name: /Жирный 700/ }).click();

    await page.getByRole('button', { name: 'Цвет текста' }).click();
    await page.getByLabel('HEX').fill('#d55449');
    await page.getByRole('button', { name: 'Применить' }).click();

    await page.getByRole('button', { name: 'Цвет фона' }).click();
    await page.getByLabel('HEX').fill('#efb84e');
    await page.getByRole('button', { name: 'Применить' }).click();

    await page.getByRole('button', { name: 'Размер текста' }).click();
    await page.getByRole('menuitem', { name: '20 px' }).click();

    const html = await pageHtml(page);
    // ProseMirror пишет style через cssText, поэтому браузер отдаёт цвет как rgb() — это тот же цвет.
    expect(html).toContain('font-weight: 700');
    expect(html).toMatch(/(?<!-)color: (#d55449|rgb\(213, 84, 73\))/);
    expect(html).toMatch(/background-color: (#efb84e|rgb\(239, 184, 78\))/);
    expect(html).toContain('font-size: 20px');
    await expect(page.locator('.editor-status')).toHaveText(/Не сохранено: \d+/);

    // Последние цвета запоминаются.
    const recent = await page.evaluate(() => JSON.parse(localStorage.getItem('portia-editor-recent-colors')));
    expect(recent.slice(0, 2)).toEqual(['#efb84e', '#d55449']);
  });

  test('owner applies rank preset', async ({ page }) => {
    await openEditor(page);
    await selectText(page, 'текст');
    await page.getByRole('button', { name: 'Стили устава' }).click();
    await page.getByRole('menuitem', { name: 'Ранг HRs' }).click();
    expect(await pageHtml(page)).toContain('class="rank-hrs"');
  });

  test('owner toggles three list styles', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '1. Нумерованный' }).click();
    expect(await pageHtml(page)).toMatch(/<ol>/);
    await page.getByRole('button', { name: '• Точки' }).click();
    let html = await pageHtml(page);
    expect(html).toMatch(/<ul>/);
    expect(html).not.toContain('<ol');
    await page.getByRole('button', { name: '— Тире' }).click();
    html = await pageHtml(page);
    expect(html).toContain('<ul class="dash-list">');
  });

  test('owner inserts callout warning, tooltip, leadership card; preview shows tooltip on hover', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');

    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Выноска: предупреждение' }).click();
    expect(await pageHtml(page)).toContain('class="callout callout-warning"');

    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Подсказка' }).click();
    const tooltipDialog = page.getByRole('dialog', { name: 'Подсказка' });
    await tooltipDialog.getByLabel('Текст').fill('Термин');
    await tooltipDialog.getByLabel('Пояснение').fill('Объяснение термина');
    await tooltipDialog.getByRole('button', { name: 'Вставить' }).click();
    await expect(tooltipDialog).toHaveCount(0);
    let html = await pageHtml(page);
    expect(html).toContain('<span class="tooltip">Термин<span class="tooltip-box">Объяснение термина</span></span>');

    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Руководство' }).click();
    const card = page.getByRole('dialog', { name: 'Карточка руководства' });
    await card.getByLabel('Ссылка на фото').fill('/S.E-Portia/Portia2.png');
    await card.getByLabel('Имя').fill('Тестовый');
    await card.getByLabel('Должность').fill('Аналитик');
    await card.getByLabel('Цвет должности').selectOption('rank-ldrs');
    await card.getByLabel('Описание').fill('Описание участника');
    await card.getByRole('button', { name: 'Вставить' }).click();
    html = await pageHtml(page);
    expect(html).toContain('class="leadership-grid"');
    expect(html).toContain('<img src="/S.E-Portia/Portia2.png"');
    expect(html).toContain('<strong>Тестовый</strong>');
    expect(html).toContain('<span class="rank-ldrs">Аналитик</span>');

    await page.getByRole('button', { name: 'Предпросмотр' }).click();
    const box = page.locator('#right-page-content .a4-preview .tooltip-box').first();
    await expect(box).toBeHidden();
    await page.locator('#right-page-content .a4-preview .tooltip').first().hover();
    await expect(box).toBeVisible();
    await expect(box).toHaveText('Объяснение термина');
  });

  test('double click on tooltip opens the same dialog for editing', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Подсказка' }).click();
    const dialog = page.getByRole('dialog', { name: 'Подсказка' });
    await dialog.getByLabel('Текст').fill('Слово');
    await dialog.getByLabel('Пояснение').fill('Старое');
    await dialog.getByRole('button', { name: 'Вставить' }).click();

    await sheet(page).locator('.tooltip').dblclick();
    await expect(dialog.getByLabel('Пояснение')).toHaveValue('Старое');
    await dialog.getByLabel('Пояснение').fill('Новое');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    expect(await pageHtml(page)).toContain('<span class="tooltip-box">Новое</span>');
  });

  test('undo/redo via Ctrl+Z / Ctrl+Shift+Z', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.keyboard.type(' добавка');
    await expect(sheet(page)).toContainText('правки добавка');
    await page.keyboard.press('Control+z');
    await expect(sheet(page)).not.toContainText('добавка');
    await expect(page.locator('.editor-status')).toHaveText('Сохранено');
    await page.keyboard.press('Control+Shift+z');
    await expect(sheet(page)).toContainText('правки добавка');
    await page.getByRole('button', { name: 'Отменить' }).click();
    await expect(sheet(page)).not.toContainText('добавка');
    await page.getByRole('button', { name: 'Повторить' }).click();
    await expect(sheet(page)).toContainText('правки добавка');
  });

  test('preview hides toolbars and disables editing', async ({ page }) => {
    await openEditor(page);
    await expect(sheet(page)).toHaveAttribute('contenteditable', 'true');
    await page.getByRole('button', { name: 'Предпросмотр' }).click();
    await expect(page.locator('.editor-toolbar')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Сохранить' })).toBeHidden();
    await expect(sheet(page)).toHaveAttribute('contenteditable', 'false');
    await page.getByRole('button', { name: 'Вернуться к правке' }).click();
    await expect(page.locator('.editor-toolbar')).toBeVisible();
    await expect(sheet(page)).toHaveAttribute('contenteditable', 'true');
  });

  test('toolbar fits 375px without horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openEditor(page);
    const metrics = await page.evaluate(() => {
      const rects = [...document.querySelectorAll('.editor-dock button, .editor-dock select')]
        .filter((el) => el.offsetParent)
        .map((el) => el.getBoundingClientRect());
      return {
        scroll: document.documentElement.scrollWidth,
        right: Math.max(...rects.map((r) => r.right)),
        minHeight: Math.min(...rects.map((r) => r.height)),
      };
    });
    expect(metrics.scroll).toBeLessThanOrEqual(375);
    expect(metrics.right).toBeLessThanOrEqual(375);
    expect(metrics.minHeight).toBeGreaterThanOrEqual(44);
  });

  test('image and card dialogs reject javascript: and data: urls', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Картинка' }).click();
    const dialog = page.getByRole('dialog', { name: 'Картинка' });
    await dialog.getByLabel('Ссылка на картинку').fill('javascript:alert(1)');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    await expect(dialog.getByRole('alert')).toContainText('https://');
    await dialog.getByLabel('Ссылка на картинку').fill('data:image/png;base64,AAAA');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByLabel('Ссылка на картинку').fill('https://example.com/pic.png');
    await dialog.getByLabel('Ширина').selectOption('media-width-50');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    await expect(dialog).toHaveCount(0);
    const html = await pageHtml(page);
    expect(html).toContain('src="https://example.com/pic.png"');
    expect(html).toContain('media-width-50');
    expect(html).not.toContain('javascript:');
  });

  test('image upload compresses to webp and uses uploaded url', async ({ page }) => {
    await page.addInitScript(() => {
      window.__portiaTest = {
        ...(window.__portiaTest || {}),
        uploadMedia: async (file) => {
          window.__uploaded = { type: file.type, name: file.name };
          return { path: 'x.webp', url: 'https://bfhqsarezczhclgesudw.supabase.co/storage/v1/object/public/portia-media/x.webp' };
        },
      };
    });
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Картинка' }).click();
    const dialog = page.getByRole('dialog', { name: 'Картинка' });
    const image = new PNG({ width: 40, height: 30 });
    image.data.fill(200);
    const png = PNG.sync.write(image);
    await dialog.getByLabel('Файл с компьютера').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
    await expect(dialog.getByLabel('Ссылка на картинку')).toHaveValue(/portia-media\/x\.webp$/);
    expect(await page.evaluate(() => window.__uploaded.type)).toBe('image/webp');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    expect(await pageHtml(page)).toContain('portia-media/x.webp');
  });

  test('submit during a pending upload is refused and inserts nothing', async ({ page }) => {
    await page.addInitScript(() => {
      window.__portiaTest = {
        ...(window.__portiaTest || {}),
        uploadMedia: () => new Promise(() => {}),
      };
    });
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Картинка' }).click();
    const dialog = page.getByRole('dialog', { name: 'Картинка' });
    const image = new PNG({ width: 40, height: 30 });
    image.data.fill(200);
    await dialog.getByLabel('Файл с компьютера').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG.sync.write(image) });
    await expect(dialog).toContainText('Загрузка файла…');
    await expect(dialog.getByLabel('Ссылка на картинку')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Дождитесь окончания загрузки файла');
    await expect(dialog).toBeVisible();
    expect(await pageHtml(page)).not.toContain('<img');
  });

  test('links: internal without target, external opens in new tab', async ({ page }) => {
    await openEditor(page);
    await selectText(page, 'Обычный');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Ссылка' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ссылка' });
    await dialog.getByLabel('Адрес').fill('#page2');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    let html = await pageHtml(page);
    expect(html).toMatch(/<a href="#page2"[^>]*>Обычный<\/a>/);
    expect(html).not.toMatch(/<a href="#page2"[^>]*target=/);

    await selectText(page, 'правки');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Ссылка' }).click();
    await dialog.getByLabel('Адрес').fill('https://example.com/rules');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    html = await pageHtml(page);
    // После повторного разбора (смена раздела и возврат) внутренняя ссылка остаётся без target.
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(sheet(page)).toContainText('Текст второго раздела');
    await page.locator('.nav-list .nav-item').nth(0).click();
    await expect(sheet(page).locator('a[href="#page2"]')).toHaveCount(1);
    await expect(sheet(page).locator('a[href="#page2"]')).not.toHaveAttribute('target', /.*/);
    await expect(sheet(page).locator('a[href="#page2"]')).not.toHaveAttribute('rel', /.*/);
    html = await pageHtml(page);
    expect(html).toMatch(/<a href="#page2">Обычный<\/a>/);
    const external = html.match(/<a [^>]*href="https:\/\/example\.com\/rules"[^>]*>/)?.[0] ?? '';
    expect(external).toContain('target="_blank"');
  });

  test('dialog closes on Escape and keeps focus inside', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Видео YouTube' }).click();
    const dialog = page.getByRole('dialog', { name: 'Видео YouTube' });
    await expect(dialog.getByLabel('Ссылка на видео')).toBeFocused();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"]')))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('youtube embed is responsive', async ({ page }) => {
    await page.route('**/www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, body: '' }));
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.getByRole('button', { name: '+ Блок' }).click();
    await page.getByRole('menuitem', { name: 'Видео YouTube' }).click();
    const dialog = page.getByRole('dialog', { name: 'Видео YouTube' });
    await dialog.getByLabel('Ссылка на видео').fill('https://youtu.be/dQw4w9WgXcQ');
    await dialog.getByRole('button', { name: 'Вставить' }).click();
    const frame = sheet(page).locator('iframe');
    await expect(frame).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    const size = await frame.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const body = el.closest('.ProseMirror').getBoundingClientRect();
      return { ratio: r.width / r.height, fill: r.width / body.width };
    });
    expect(size.ratio).toBeCloseTo(16 / 9, 1);
    expect(size.fill).toBeGreaterThan(0.9);
  });

  test('switching sections keeps edits; untouched sections stay as they were', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.keyboard.type(' изменено');
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(sheet(page)).toContainText('Текст второго раздела');
    const pages = await page.evaluate(() => window.__portiaTest.editorSession.getPages());
    expect(pages.page1).toContain('правки изменено');
    expect(pages.page2).toBe(PAGE2);
    await page.locator('.nav-list .nav-item').nth(0).click();
    await expect(sheet(page)).toContainText('правки изменено');
    expect(await page.evaluate(() => window.__portiaTest.editorSession.isDirty())).toBe(true);
  });

  test('realtime update does not overwrite unsaved edits', async ({ page }) => {
    await openEditor(page);
    await caretAfter(page, 'Обычный текст');
    await page.keyboard.type(' моё');
    await page.evaluate(() => {
      window.__remote = [];
      document.addEventListener('editor:remote-update', (e) => window.__remote.push(e.detail.charter.revision));
    });
    await page.evaluate(async (sections) => {
      await window.__portiaTest.emitUpdate({
        pages: { page1: '<p>Чужая правка</p>', page2: '<p>Чужая</p>' },
        sections: sections.map((s, i) => ({ ...s, num: String(i + 1).padStart(2, '0') })),
        revision: 8,
        source: 'supabase',
      });
    }, SECTIONS);
    await page.waitForTimeout(300);
    await expect(sheet(page)).toContainText('правки моё');
    await expect(sheet(page)).not.toContainText('Чужая правка');
    expect(await page.evaluate(() => window.__remote)).toEqual([8]);
  });

  test('save button emits editor:save-request', async ({ page }) => {
    await openEditor(page);
    await page.evaluate(() => {
      window.__saveRequests = 0;
      document.addEventListener('editor:save-request', () => { window.__saveRequests += 1; });
    });
    await page.getByRole('button', { name: 'Сохранить' }).click();
    expect(await page.evaluate(() => window.__saveRequests)).toBe(1);
  });
});

test.describe('вход владельца', () => {
  test('owner-login page renders the form in Russian', async ({ page }) => {
    await page.goto('./owner-login.html');
    await expect(page.getByRole('heading', { name: 'Вход в редактор' })).toBeVisible();
    await expect(page.getByLabel('Ваша почта')).toBeVisible();
    // Почта не подставлена заранее: входят и владелец, и те, кому он выдал доступ.
    await expect(page.getByLabel('Ваша почта')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Отправить ссылку для входа' })).toBeVisible();
  });
});
