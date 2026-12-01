import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup, mockUpdateCharter } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Правила' }, { id: 'page2', label: 'Логи' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Текст правил</p></div></div>';
const PAGE2 = '<div class="content-block"><h2 class="block-title">7 — Документация и утверждение</h2><div class="block-text"><p>Утверждено: офицер</p></div></div>';
const OLD = [{ rev: 7, at: '2026-11-30T12:00:00.000Z', changed: ['Правила'], added: [], removed: [], renamed: [], reordered: false }];
const CHARTER = { content: { page1: PAGE1, page2: PAGE2, __sections: JSON.stringify(SECTIONS), __changelog: JSON.stringify(OLD) }, revision: 7, updatedAt: null };

test.describe('журнал изменений', () => {
  test('a visitor sees the log under the «Логи» section only', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
    await expect(page.locator('#right-page-content .changelog')).toHaveCount(0);
    await page.locator('.nav-list .nav-item').nth(1).click();
    const log = page.locator('#right-page-content .changelog');
    await expect(log).toContainText('Журнал изменений');
    await expect(log).toContainText('Ред. 7');
    await expect(log).toContainText('30 ноября 2026');
    await expect(log).toContainText('изменён: Правила');
    // Ваш текст раздела — выше журнала.
    const text = await page.locator('#right-page-content').innerText();
    expect(text.indexOf('Утверждено: офицер')).toBeLessThan(text.indexOf('Журнал изменений'));
  });

  test('saving adds an entry automatically; the log is not editable text', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    const calls = await mockUpdateCharter(page);
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
    });
    await page.goto('./?edit=1');
    const sheet = page.locator('#right-page-content .ProseMirror');
    await expect(sheet).toBeVisible();
    await sheet.locator('p', { hasText: 'Текст правил' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' — дополнено');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect.poll(() => calls.length).toBe(1);
    const log = JSON.parse(calls[0].p_content.__changelog);
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ rev: 8, changed: ['Правила'], added: [], removed: [] });
    expect(log[1].rev).toBe(7);
    // В редакторе раздел «Логи» — только ваш текст, журнал не попадает в правку.
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(sheet).toContainText('Утверждено: офицер');
    await expect(sheet.locator('.changelog')).toHaveCount(0);
    expect(await page.evaluate(() => window.__portiaTest.editorSession.getPages().page2)).not.toContain('Журнал');
    // В предпросмотре — как у посетителя, уже с новой записью.
    await page.locator('.editor-preview-toggle').click();
    await expect(page.locator('#right-page-content .a4-preview .changelog')).toContainText('Ред. 8');
  });
});
