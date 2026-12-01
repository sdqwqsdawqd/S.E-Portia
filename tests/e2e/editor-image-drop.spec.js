import { test, expect } from '@playwright/test';
import { PNG } from 'pngjs';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Текст один</p><p>Текст два</p><p>Текст три</p></div></div>';
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 2, updatedAt: null };
const UPLOADED = 'https://bfhqsarezczhclgesudw.supabase.co/storage/v1/object/public/portia-media/drop.webp';

async function openEditor(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript((url) => {
    window.__portiaTest = {
      ...(window.__portiaTest || {}),
      ownerSession: { isOwner: true, email: 'owner@example.test' },
      uploadMedia: async (file) => {
        window.__uploaded = (window.__uploaded || 0) + 1;
        window.__uploadedType = file.type;
        return { path: 'drop.webp', url };
      },
    };
  }, UPLOADED);
  await page.goto('./?edit=1');
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
}

function png() {
  const image = new PNG({ width: 40, height: 30 });
  image.data.fill(180);
  return Array.from(PNG.sync.write(image));
}

const pageHtml = (page) => page.evaluate(() => window.__portiaTest.editorSession.getPages().page1);

/** Перетаскивает файл на абзац с текстом anchor: dragenter → dragover → (проверка) → drop. */
async function dragFile(page, anchor, { drop = true } = {}) {
  return page.evaluate(({ bytes, anchor, drop }) => {
    const root = document.querySelector('#right-page-content .ProseMirror');
    const para = [...root.querySelectorAll('p')].find((p) => p.textContent === anchor);
    const box = para.getBoundingClientRect();
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'photo.png', { type: 'image/png' }));
    const at = { bubbles: true, cancelable: true, dataTransfer: data, clientX: box.left + 20, clientY: box.bottom - 2 };
    para.dispatchEvent(new DragEvent('dragenter', at));
    para.dispatchEvent(new DragEvent('dragover', at));
    const zone = document.querySelector('.image-drop-zone');
    const shown = zone && !zone.hidden ? zone.textContent : null;
    if (drop) para.dispatchEvent(new DragEvent('drop', at));
    return shown;
  }, { bytes: png(), anchor, drop });
}

test.describe('картинка перетаскиванием и вставкой', () => {
  test('dragging a picture file over the sheet shows the drop frame', async ({ page }) => {
    await openEditor(page);
    const shown = await dragFile(page, 'Текст два', { drop: false });
    expect(shown).toContain('Отпустите, чтобы вставить картинку');
    await page.evaluate(() => document.querySelector('#right-page-content .ProseMirror').dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: document.body })));
    await expect(page.locator('.image-drop-zone')).toBeHidden();
  });

  test('a dropped file is compressed, uploaded and inserted where it fell', async ({ page }) => {
    await openEditor(page);
    await dragFile(page, 'Текст два');
    await expect.poll(() => pageHtml(page)).toContain('portia-media/drop.webp');
    const html = await pageHtml(page);
    expect(html.indexOf('drop.webp')).toBeGreaterThan(html.indexOf('Текст два'));
    expect(html.indexOf('drop.webp')).toBeLessThan(html.indexOf('Текст три'));
    expect(await page.evaluate(() => window.__uploadedType)).toBe('image/webp');
    await expect(page.locator('.image-drop-zone')).toBeHidden();
  });

  test('pasting a picture with Ctrl+V uploads and inserts it', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror p', { hasText: 'Текст один' }).click();
    await page.evaluate((bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], 'shot.png', { type: 'image/png' }));
      document.querySelector('#right-page-content .ProseMirror')
        .dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, png());
    await expect.poll(() => pageHtml(page)).toContain('portia-media/drop.webp');
    expect(await page.evaluate(() => window.__uploaded)).toBe(1);
  });

  test('an upload that finishes after switching sections does not land in the other section', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    const two = [{ id: 'page1', label: 'Начало' }, { id: 'page2', label: 'Второй' }];
    await mockSupabase(page, { content: { page1: PAGE1, page2: '<div class="content-block"><h2 class="block-title">Второй</h2><div class="block-text"><p>Другой текст</p></div></div>', __sections: JSON.stringify(two) }, revision: 2, updatedAt: null });
    await page.addInitScript((url) => {
      window.__portiaTest = {
        ...(window.__portiaTest || {}),
        ownerSession: { isOwner: true, email: 'owner@example.test' },
        uploadMedia: () => new Promise((resolve) => { window.__release = () => resolve({ path: 'drop.webp', url }); }),
      };
    }, UPLOADED);
    await page.goto('./?edit=1');
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    await dragFile(page, 'Текст два');
    await expect.poll(() => page.evaluate(() => typeof window.__release)).toBe('function');
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('#right-page-content .ProseMirror h2')).toHaveText('Второй');
    await expect(page.locator('.image-drop-zone')).toBeHidden();
    await page.evaluate(() => window.__release());
    await expect(page.locator('.undo-toast')).toBeVisible();
    const pages = await page.evaluate(() => window.__portiaTest.editorSession.getPages());
    expect(pages.page2).not.toContain('drop.webp');
  });

  test('pasting text from Word (html + picture of it) pastes the text, uploads nothing', async ({ page }) => {
    await openEditor(page);
    await page.locator('#right-page-content .ProseMirror p', { hasText: 'Текст один' }).click();
    await page.keyboard.press('End');
    await page.evaluate((bytes) => {
      const data = new DataTransfer();
      data.setData('text/html', '<p>Вставка из Word</p>');
      data.setData('text/plain', 'Вставка из Word');
      data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
      document.querySelector('#right-page-content .ProseMirror')
        .dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, png());
    await expect.poll(() => pageHtml(page)).toContain('Вставка из Word');
    expect(await page.evaluate(() => window.__uploaded ?? 0)).toBe(0);
  });
});
