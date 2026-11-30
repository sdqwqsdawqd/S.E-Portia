import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSections, pagesOf } from '../../src/data/content-model.js';

export const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/live/charter.json', import.meta.url));
export const FIXTURE_MISSING_MESSAGE = 'tests/fixtures/live/charter.json отсутствует: запустите `npm test` (pretest скачивает снимок устава из Supabase)';

/** Снимок устава из Supabase ({content, revision, updatedAt}) или null, если его нет. */
export function loadFixture() {
  if (!existsSync(FIXTURE_PATH)) return null;
  return JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
}

/** Тот же объект Charter, что выдаёт charter-store. */
export function toCharter(fixture, source = 'supabase') {
  return {
    pages: pagesOf(fixture.content),
    sections: parseSections(fixture.content),
    revision: Number(fixture.revision || 0),
    updatedAt: fixture.updatedAt ?? null,
    source,
  };
}

/**
 * Подменяет REST-ответ Supabase для charter_state.
 * charter — снимок формата {content, revision, updatedAt}; может быть функцией, тогда вызывается на каждый запрос.
 */
export async function mockSupabase(page, charter, { delayMs = 0, fail = false } = {}) {
  await page.route('**/rest/v1/charter_state*', async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (fail) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'unavailable' }) });
      return;
    }
    const snap = typeof charter === 'function' ? charter() : charter;
    const row = { content: snap.content, revision: snap.revision, updated_at: snap.updatedAt ?? null };
    const accept = route.request().headers().accept || '';
    // .single() просит один объект; обычный select — массив строк.
    const body = accept.includes('vnd.pgrst.object') ? row : [row];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  // Realtime в тестах не ходит в сеть: соединение открыто, но молчит.
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, () => {});
}

/** Подменяет резервную копию: снимок или null (404). */
export async function mockBackup(page, charter) {
  await page.route('**/charter-backup.json*', async (route) => {
    if (!charter) {
      await route.fulfill({ status: 404, body: 'not found' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ content: charter.content, revision: charter.revision, updatedAt: charter.updatedAt ?? null }),
    });
  });
}

/** Текст первого h2 в HTML-фрагменте (разбирается в браузере, как и на сайте). */
export function firstHeadingText(page, html) {
  return page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    return doc.querySelector('h2, h3')?.textContent.trim() ?? '';
  }, html);
}
