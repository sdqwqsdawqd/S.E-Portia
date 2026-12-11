import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Текст</p></div></div>';
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 3, updatedAt: null };

/** Подменяет список редакторов и вызовы выдачи/снятия доступа; возвращает журнал вызовов. */
async function mockAccess(page, initial = []) {
  const editors = [...initial];
  const calls = [];
  await page.route('**/rest/v1/charter_editors*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(editors.map((email) => ({ email, added_at: '2026-12-01T10:00:00Z' }))) });
  });
  await page.route('**/rest/v1/rpc/add_charter_editor*', async (route) => {
    const body = route.request().postDataJSON();
    calls.push(['add', body.p_email]);
    if (!editors.includes(body.p_email)) editors.push(body.p_email);
    await route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/rest/v1/rpc/remove_charter_editor*', async (route) => {
    const body = route.request().postDataJSON();
    calls.push(['remove', body.p_email]);
    editors.splice(editors.indexOf(body.p_email), 1);
    await route.fulfill({ status: 204, body: '' });
  });
  return calls;
}

async function openAs(page, session) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBackup(page, null);
  await mockSupabase(page, CHARTER);
  await page.addInitScript((s) => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: s };
  }, session);
  await page.goto('./?edit=1');
  await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready', { timeout: 15000 });
}

test.describe('доступ к редактору', () => {
  test('an editor the owner let in gets the editor, but not the «Доступ» button', async ({ page }) => {
    await mockAccess(page);
    await openAs(page, { isOwner: false, canEdit: true, email: 'editor@example.test' });
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Доступ' })).toHaveCount(0);
  });

  test('someone without access does not get the editor and sees which mail they used, with a link to log in again', async ({ page }) => {
    await openAs(page, { isOwner: false, canEdit: false, email: 'stranger@example.test' });
    await page.waitForTimeout(800);
    await expect(page.locator('#right-page-content .ProseMirror')).toHaveCount(0);
    const notice = page.locator('.charter-notice');
    await expect(notice).toContainText('stranger@example.test');
    await expect(notice).toContainText('нет доступа');
    await expect(notice.getByRole('link')).toHaveAttribute('href', /owner-login\.html$/);
    // Сообщение не пропадает само через пару секунд.
    await page.waitForTimeout(7000);
    await expect(notice).toBeVisible();
  });

  test('not logged in at all: the message says so and links to the login page', async ({ page }) => {
    await openAs(page, { isOwner: false, canEdit: false, email: null });
    const notice = page.locator('.charter-notice');
    await expect(notice).toContainText('Вы не вошли');
    await expect(notice.getByRole('link')).toHaveAttribute('href', /owner-login.html$/);
  });

  test('the link from the email lands on the main page: an editor is taken straight to the editor', async ({ page }) => {
    await mockAccess(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.addInitScript(() => {
      window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: false, canEdit: true, email: 'editor@example.test' } };
    });
    await page.goto('./#access_token=test&type=magiclink');
    await expect(page).toHaveURL(/\?edit=1/);
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible({ timeout: 15000 });
  });

  test('the owner sees who has access, adds and removes people by mail', async ({ page }) => {
    const calls = await mockAccess(page, ['first@example.test']);
    await openAs(page, { isOwner: true, canEdit: true, email: 'owner@example.test' });
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    await page.getByRole('button', { name: 'Доступ' }).click();
    const dialog = page.getByRole('dialog', { name: 'Доступ к редактору' });
    await expect(dialog).toContainText('first@example.test');
    // Неверная почта не отправляется.
    await dialog.getByLabel('Почта').fill('не почта');
    await dialog.getByRole('button', { name: 'Выдать доступ' }).click();
    await expect(dialog).toContainText('Проверьте почту');
    expect(calls).toEqual([]);
    await dialog.getByLabel('Почта').fill('  New.Person@Example.test ');
    await dialog.getByRole('button', { name: 'Выдать доступ' }).click();
    await expect(dialog).toContainText('new.person@example.test');
    expect(calls).toEqual([['add', 'new.person@example.test']]);
    await dialog.getByRole('button', { name: 'Убрать доступ: first@example.test' }).click();
    await page.getByRole('dialog', { name: 'Убрать доступ у first@example.test?' }).getByRole('button', { name: 'Убрать' }).click();
    await expect(dialog).not.toContainText('first@example.test');
    expect(calls).toEqual([['add', 'new.person@example.test'], ['remove', 'first@example.test']]);
  });

  test('the login page sends a link to any mail, not only the owner’s', async ({ page }) => {
    let requested = null;
    await page.route('**/auth/v1/otp*', async (route) => {
      requested = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('./owner-login.html');
    await page.locator('#ownerEmail').fill('editor@example.test');
    await page.locator('#loginForm button[type="submit"]').click();
    await expect(page.locator('#loginStatus')).toContainText('Ссылка отправлена');
    expect(requested?.email).toBe('editor@example.test');
  });
});
