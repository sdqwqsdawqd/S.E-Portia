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

/**
 * Подменяет RPC update_charter. respond(body, n) → { revision } (успех: строка с присланным content),
 * { conflict: true }, { auth: true } или { fail: true }. Возвращает массив тел запросов.
 */
export async function mockUpdateCharter(page, respond = (body) => ({ revision: body.p_expected_revision + 1 })) {
  const calls = [];
  await page.route('**/rest/v1/rpc/update_charter*', async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    const result = (await respond(body, calls.length)) || {};
    if (result.conflict) {
      await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: '40001', message: 'revision_conflict', details: null, hint: null }) });
    } else if (result.auth) {
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'owner_only', details: null, hint: null }) });
    } else if (result.fail) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) });
    } else {
      const row = { id: 'main', content: body.p_content, revision: result.revision, updated_at: result.updatedAt ?? new Date().toISOString() };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) });
    }
  });
  return calls;
}

/** Подменяет charter_revisions: список [{revision, created_at, content}] (новые первыми, как в базе). */
export async function mockRevisions(page, revisions) {
  await page.route('**/rest/v1/charter_revisions*', async (route) => {
    const url = new URL(route.request().url());
    const wanted = url.searchParams.get('revision');
    if (wanted) {
      const found = revisions.find((r) => `eq.${r.revision}` === wanted);
      if (!found) {
        await route.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'no rows' }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: found.content }) });
      return;
    }
    const list = [...revisions].sort((a, b) => b.revision - a.revision).map(({ revision, created_at }) => ({ revision, created_at }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) });
  });
}
