import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup } from './helpers.js';

const SECTIONS = [{ id: 'page1', label: 'Начало' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Пункт</h2><div class="block-text"><p>Текст</p></div></div>';
const CHARTER = { content: { page1: PAGE1, __sections: JSON.stringify(SECTIONS) }, revision: 3, updatedAt: null };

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

test.describe('вход в редактор по почте и паролю', () => {
  test('anyone you added in Supabase gets the editor; there is no «Доступ» button any more', async ({ page }) => {
    await openAs(page, { isOwner: false, canEdit: true, email: 'editor@example.test' });
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Доступ' })).toHaveCount(0);
  });

  test('not logged in: the message links to the login page', async ({ page }) => {
    await openAs(page, { isOwner: false, canEdit: false, email: null });
    await expect(page.locator('#right-page-content .ProseMirror')).toHaveCount(0);
    const notice = page.locator('.charter-notice');
    await expect(notice).toContainText('Войдите');
    await expect(notice.getByRole('link')).toHaveAttribute('href', /owner-login\.html$/);
  });

  test('the login page asks for mail and password, logs in and opens the editor', async ({ page }) => {
    let sent = null;
    await page.route('**/auth/v1/token*', async (route) => {
      sent = { url: route.request().url(), body: route.request().postDataJSON() };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'test-token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r',
          user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'editor@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
        }),
      });
    });
    await mockBackup(page, null);
    await mockSupabase(page, CHARTER);
    await page.goto('./owner-login.html');
    // Писем и ссылок больше нет.
    await expect(page.getByRole('button', { name: 'Отправить ссылку для входа' })).toHaveCount(0);
    await page.getByLabel('Почта').fill('Editor@Example.test ');
    await page.getByLabel('Пароль').fill('secret-123');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page).toHaveURL(/index\.html\?edit=1$/);
    expect(sent.url).toContain('grant_type=password');
    expect(sent.body).toMatchObject({ email: 'editor@example.test', password: 'secret-123' });
    // Не перекидывает обратно: на ?edit=1 открывается сам редактор, а не просто устав.
    await expect(page.locator('#right-page-content .ProseMirror')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.charter-notice')).toHaveCount(0);
  });

  test('a wrong password says so and stays on the login page', async ({ page }) => {
    await page.route('**/auth/v1/token*', (route) => route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' }),
    }));
    await page.goto('./owner-login.html');
    await page.getByLabel('Почта').fill('editor@example.test');
    await page.getByLabel('Пароль').fill('wrong');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.locator('#loginStatus')).toContainText('Неверная почта или пароль');
    await expect(page).toHaveURL(/owner-login\.html/);
  });
});
