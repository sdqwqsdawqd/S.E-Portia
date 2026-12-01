import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup, loadFixture, FIXTURE_MISSING_MESSAGE } from './helpers.js';

// Длинный синтетический раздел: строки через <br>, чтобы было несколько страниц.
const LINES = Array.from({ length: 90 }, (_, i) => `Строка номер ${i + 1}`).join('<br>');
const SECTIONS = [{ id: 'page1', label: 'Длинный' }, { id: 'page2', label: 'Короткий' }];
const CHARTER = {
  content: {
    page1: `<div class="content-block"><h2 class="block-title">Длинный пункт</h2><div class="block-text"><p>${LINES}</p></div></div>`,
    page2: '<div class="content-block"><h2 class="block-title">Короткий</h2><div class="block-text"><p>Мало текста</p></div></div>',
    __sections: JSON.stringify(SECTIONS),
  },
  revision: 3,
  updatedAt: null,
};

async function openEditor(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  await page.goto('./?edit=1');
  await expect(page.locator('.editor-bar')).toBeVisible();
  await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
  await expect(page.locator('.a4-break').first()).toBeAttached({ timeout: 5000 });
}

const previewButton = (page) => page.locator('.editor-preview-toggle');

test.describe('редактор: пунктир на живом уставе', () => {
  const live = loadFixture();
  test.skip(!live, FIXTURE_MISSING_MESSAGE);

  test('dash count and positions match the preview pages in every section', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, live);
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
    await page.goto('./?edit=1');
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    const count = await page.locator('.nav-list .nav-item').count();
    for (let i = 0; i < count; i += 1) {
      await page.locator('.nav-list .nav-item').nth(i).click();
      await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll('#right-page-content img')]
          .map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
      });
      await page.waitForTimeout(700);
      await expect(page.locator('.paper-turn-sheet')).toHaveCount(0);
      const dashes = await page.locator('#right-page-content .a4-break').evaluateAll((lines) => lines.map((l) => l.getBoundingClientRect().top - l.closest('.a4-body').getBoundingClientRect().top));
      await previewButton(page).click();
      const pages = page.locator('#right-page-content .a4-preview article.a4-page');
      await expect(pages.first()).toBeVisible();
      // Первая строка каждой следующей страницы и номер её вхождения среди одинаковых строк раздела.
      const starts = await pages.evaluateAll((els) => {
        const key = (t) => t.trim().slice(0, 20);
        const seen = new Map();
        const result = [];
        els.forEach((el, p) => {
          let first = true;
          const walker = document.createTreeWalker(el.querySelector('.a4-flow'), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const n = walker.currentNode;
            if (n.nodeType === 1 && first && p > 0 && (['IMG', 'IFRAME'].includes(n.tagName) || n.classList.contains('leadership-card'))) {
              result.push({ kind: 'atom' });
              first = false;
            }
            if (n.nodeType !== 3 || !n.textContent.trim()) continue;
            const k = key(n.textContent);
            const occurrence = seen.get(k) ?? 0;
            seen.set(k, occurrence + 1);
            if (first && p > 0) result.push({ kind: 'text', text: k, occurrence });
            first = false;
          }
        });
        return result;
      });
      await previewButton(page).click();
      expect(dashes.length, `раздел ${i + 1}: число пунктиров`).toBe(starts.length);
      const tops = await page.evaluate((list) => {
        const root = document.querySelector('#right-page-content .ProseMirror');
        const body = root.closest('.a4-body').getBoundingClientRect().top;
        return list.map((s) => {
          if (s.kind !== 'text') return null;
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          let occurrence = 0;
          while (walker.nextNode()) {
            const n = walker.currentNode;
            if (n.textContent.trim().slice(0, 20) === s.text && occurrence++ === s.occurrence) {
              const range = document.createRange();
              const at = n.textContent.indexOf(s.text.slice(0, 1));
              range.setStart(n, Math.max(0, at));
              range.setEnd(n, Math.max(0, at) + 1);
              return range.getBoundingClientRect().top - body;
            }
          }
          return null;
        });
      }, starts);
      tops.forEach((top, k) => {
        if (top === null) return;
        expect(Math.abs(top - dashes[k]), `раздел ${i + 1}, пунктир стр. ${k + 2}`).toBeLessThanOrEqual(2);
      });
    }
  });
});

test.describe('редактор: лист A4', () => {
  test('one editing sheet with header and dashed page breaks matching the preview pages', async ({ page }) => {
    await openEditor(page);
    await expect(page.locator('#right-page-content .a4-page.is-editing')).toHaveCount(1);
    await expect(page.locator('#right-page-content .a4-page.is-editing .a4-head')).toContainText('ДОК. № 01');

    const breaks = await page.locator('.a4-break').evaluateAll((lines) => lines.map((l) => ({
      top: l.getBoundingClientRect().top - l.closest('.a4-body').getBoundingClientRect().top,
      label: l.textContent.trim(),
    })));
    expect(breaks.length).toBeGreaterThan(0);
    expect(breaks[0].label).toBe('— стр. 2 —');

    // Где в редакторе начинается текст каждой следующей страницы предпросмотра.
    await previewButton(page).click();
    const pages = page.locator('#right-page-content .a4-preview article.a4-page');
    await expect(pages.first()).toBeVisible();
    expect(await pages.count()).toBe(breaks.length + 1);
    await expect(page.locator('#right-page-content [contenteditable="true"]')).toHaveCount(0);
    const firstLines = await pages.evaluateAll((els) => els.slice(1).map((el) => {
      const walker = document.createTreeWalker(el.querySelector('.a4-flow'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (walker.currentNode.textContent.trim()) return walker.currentNode.textContent.trim();
      return '';
    }));
    await previewButton(page).click();
    const editorTops = await page.evaluate((texts) => {
      const root = document.querySelector('#right-page-content .ProseMirror');
      const body = root.closest('.a4-body').getBoundingClientRect().top;
      return texts.map((text) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (walker.currentNode.textContent.trim() === text) {
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            return range.getBoundingClientRect().top - body;
          }
        }
        return null;
      });
    }, firstLines);
    editorTops.forEach((top, i) => {
      expect(top, `начало стр. ${i + 2}`).not.toBeNull();
      expect(Math.abs(top - breaks[i].top), `пунктир стр. ${i + 2}`).toBeLessThanOrEqual(2);
    });
  });

  test('page breaks move after typing a paragraph', async ({ page }) => {
    await openEditor(page);
    const before = await page.locator('.a4-break').first().evaluate((l) => l.offsetTop);
    await page.locator('#right-page-content .ProseMirror h2').first().click();
    await page.keyboard.press('End');
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('.a4-break').first().evaluate((l) => l.offsetTop), { timeout: 3000 }).not.toBe(before);
  });

  test('preview shows real pages and returning keeps the undo history', async ({ page }) => {
    await openEditor(page);
    const editorRoot = page.locator('#right-page-content .ProseMirror');
    await page.locator('#right-page-content .ProseMirror h2').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' правка');
    await expect(editorRoot.locator('h2').first()).toContainText('Длинный пункт правка');
    await previewButton(page).click();
    expect(await page.locator('#right-page-content .a4-preview article.a4-page').count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('#right-page-content .a4-preview')).toContainText('Длинный пункт правка');
    await expect(editorRoot).toBeHidden();
    await previewButton(page).click();
    await expect(page.locator('#right-page-content .a4-preview')).toHaveCount(0);
    await expect(editorRoot).toBeVisible();
    await editorRoot.click();
    await page.keyboard.press('Control+z');
    await expect(editorRoot.locator('h2').first()).not.toContainText('правка');
  });
});
