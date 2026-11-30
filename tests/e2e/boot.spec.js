import { test, expect } from '@playwright/test';
import {
  loadFixture, toCharter, mockSupabase, mockBackup, firstHeadingText, FIXTURE_MISSING_MESSAGE,
} from './helpers.js';

const fixture = loadFixture();
const HEADING = '#right-page-content h2, #right-page-content h3';

/** Укороченные таймеры через тестовый крючок (ставится до загрузки страницы). */
function tune(page, options) {
  return page.addInitScript((o) => { window.__portiaTest = { ...(window.__portiaTest || {}), ...o }; }, options);
}

test.describe('заставка и загрузка', () => {
  test.skip(!fixture, FIXTURE_MISSING_MESSAGE);

  test('full boot shows spider lines then charter', async ({ page }) => {
    const charter = toCharter(fixture);
    await mockBackup(page, null);
    await mockSupabase(page, fixture, { delayMs: 300 });
    await page.goto('./', { waitUntil: 'commit' });

    const screen = page.locator('.boot-screen');
    await expect(screen).toBeVisible();
    await expect(page.locator('.boot-core img')).toBeVisible();
    const lines = page.locator('.boot-line');
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toContainText('ПОДКЛЮЧЕНИЕ К АРХИВУ… OK');
    await expect(lines.nth(1)).toContainText('ЗАГРУЗКА УСТАВА… OK');
    await expect(lines.nth(2)).toContainText('УСТАВ PORTIA ГОТОВ');
    await expect(page.locator('.boot-name')).toHaveText('PORTIA');
    await expect(page.locator('.boot-sub')).toHaveText('Устав отдела');

    const expected = await firstHeadingText(page, charter.pages[charter.sections[0].id]);
    await expect(screen).toBeHidden({ timeout: 10000 });
    await expect(page.locator(HEADING).first()).toHaveText(expected);
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready');
  });

  test('boot screen waits for slow data', async ({ page }) => {
    await mockBackup(page, null);
    await mockSupabase(page, fixture, { delayMs: 4000 });
    await page.goto('./', { waitUntil: 'commit' });
    await page.waitForTimeout(2500);
    await expect(page.locator('.boot-screen')).toBeVisible();
    expect(await page.locator('#right-page-content').innerHTML()).toBe('');
    await expect(page.locator('.boot-screen')).toBeHidden({ timeout: 10000 });
    await expect(page.locator(HEADING).first()).toBeVisible();
  });

  test('backup after timeout shows "РЕЗЕРВНАЯ КОПИЯ"', async ({ page }) => {
    await tune(page, { loadTimeoutMs: 400, backupRetryMs: 600000 });
    await mockSupabase(page, fixture, { delayMs: 4000 });
    await mockBackup(page, fixture);
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.locator('.boot-line').nth(1)).toContainText('ЗАГРУЗКА УСТАВА… РЕЗЕРВНАЯ КОПИЯ');
    await expect(page.locator('.boot-screen')).toBeHidden({ timeout: 10000 });
    await expect(page.locator(HEADING).first()).toBeVisible();
  });

  test('late supabase data replaces the backup and shows a notice', async ({ page }) => {
    const first = toCharter(fixture).sections[0].id;
    const newer = {
      ...fixture,
      revision: fixture.revision + 1,
      content: { ...fixture.content, [first]: '<div class="content-block"><h2 class="block-title">Свежий текст</h2></div>' },
    };
    await tune(page, { loadTimeoutMs: 1500, backupRetryMs: 500 });
    let down = true; // supabase-js повторяет запросы при сбое, поэтому «лежит» до явного сигнала
    await page.route('**/rest/v1/charter_state*', async (route) => {
      if (down) { await route.abort(); return; }
      const accept = route.request().headers().accept || '';
      const row = { content: newer.content, revision: newer.revision, updated_at: null };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(accept.includes('vnd.pgrst.object') ? row : [row]),
      });
    });
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, () => {});
    await mockBackup(page, fixture);
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.locator('.boot-line').nth(1)).toContainText('РЕЗЕРВНАЯ КОПИЯ');
    down = false;
    await expect(page.locator('#right-page-content h2').first()).toHaveText('Свежий текст', { timeout: 15000 });
    const notice = page.locator('.charter-notice');
    await expect(notice).toHaveText('Устав обновлён');
    await expect(notice).toHaveAttribute('role', 'status');
    await expect(notice).toBeHidden({ timeout: 8000 });
  });

  test('error with retry', async ({ page }) => {
    await tune(page, { loadTimeoutMs: 500 });
    await mockBackup(page, null);
    await mockSupabase(page, fixture, { fail: true });
    await page.goto('./', { waitUntil: 'commit' });

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Устав временно недоступен', { timeout: 10000 });
    await expect(page.locator('.boot-screen')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'error');
    const retry = alert.getByRole('button', { name: 'Повторить' });
    await expect(retry).toBeVisible();
    expect((await retry.boundingBox()).height).toBeGreaterThanOrEqual(40);

    await mockSupabase(page, fixture);
    await retry.click();
    const charter = toCharter(fixture);
    const expected = await firstHeadingText(page, charter.pages[charter.sections[0].id]);
    await expect(page.locator(HEADING).first()).toHaveText(expected);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready');
  });

  test('second load in same tab is quiet', async ({ page }) => {
    await mockBackup(page, null);
    await mockSupabase(page, fixture);
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.locator('.boot-screen')).toBeHidden({ timeout: 10000 });
    expect(await page.evaluate(() => sessionStorage.getItem('portia-charter-boot-seen'))).not.toBeNull();

    await page.reload();
    await expect(page.locator('.boot-screen')).toHaveAttribute('data-mode', 'quiet');
    await expect(page.locator('.boot-core')).toBeHidden();
    await expect(page.locator(HEADING).first()).toBeVisible();
    await expect(page.locator('.boot-screen')).toBeHidden();
  });

  test('reduced motion still shows the full spider boot', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackup(page, null);
    await mockSupabase(page, fixture, { delayMs: 800 });
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.locator('.boot-screen')).toHaveAttribute('data-mode', 'full');
    await expect(page.locator('.boot-core img')).toBeVisible();
    const running = await page.locator('.boot-core img').evaluate((img) => img.getAnimations().length);
    expect(running).toBeGreaterThan(0);
    await expect(page.locator('.boot-screen')).toBeHidden({ timeout: 10000 });
  });

  test('embedded in iframe is quiet', async ({ page }) => {
    await mockBackup(page, null);
    await mockSupabase(page, fixture, { delayMs: 500 });
    await page.route('**/host.html', (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><iframe id="f" src="/S.E-Portia/" style="width:900px;height:700px"></iframe>',
    }));
    await page.goto('./host.html');
    const frame = page.frameLocator('#f');
    await expect(frame.locator('.boot-screen')).toHaveAttribute('data-mode', 'quiet');
    await expect(frame.locator('.boot-core')).toBeHidden();
    await expect(frame.locator(HEADING).first()).toBeVisible();
    await expect(frame.locator('.boot-screen')).toBeHidden();
  });

  test('mount failure after listeners are attached retries cleanly', async ({ page }) => {
    await tune(page, { failMountOnce: true });
    await mockBackup(page, null);
    await mockSupabase(page, fixture);
    await page.addInitScript(() => {
      window.__shown = 0;
      document.addEventListener('charter:section-shown', () => { window.__shown += 1; });
    });
    await page.goto('./', { waitUntil: 'commit' });
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Устав временно недоступен', { timeout: 10000 });
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'error');
    await expect(page.locator('.boot-screen')).toBeHidden();
    expect(await page.locator('.string-nav').count()).toBe(0);

    await alert.getByRole('button', { name: 'Повторить' }).click();
    await expect(page.locator(HEADING).first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-charter-state', 'ready');
    await expect(page.locator('.nav-list .string-nav')).toHaveCount(1);
    await expect(page.locator('#mobileTabs .string-nav')).toHaveCount(1);

    const before = await page.evaluate(() => window.__shown);
    await page.locator('.nav-list .nav-item').nth(1).click();
    await expect(page.locator('.nav-list .nav-item').nth(1)).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__shown)).toBe(before + 1);
  });
});
