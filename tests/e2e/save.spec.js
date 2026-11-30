import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, mockBackup, mockUpdateCharter, mockRevisions } from './helpers.js';

// Синтетический устав: тесты сохранения не зависят от живого снимка.
const SECTIONS = [{ id: 'page1', label: 'Начало' }, { id: 'page2', label: 'Правила' }];
const PAGE1 = '<div class="content-block"><h2 class="block-title">Первый пункт</h2><div class="block-text"><p>Обычный текст для правки</p></div></div>';
const PAGE2 = '<div class="content-block"><h2 class="block-title">Второй пункт</h2><div class="block-text"><p>Текст второго раздела</p></div></div>';
const OLD1 = '<div class="content-block"><h2 class="block-title">Старый пункт</h2><div class="block-text"><p>Старая редакция</p></div></div>';
const DRAFT_KEY = 'portia-editor-draft-v2';

const snapshot = (revision, page1 = PAGE1, sections = SECTIONS) => ({
  content: { page1, page2: PAGE2, __sections: JSON.stringify(sections) },
  revision,
  updatedAt: '2026-11-30T09:15:00Z',
});

/** Открывает редактор; current() — что сейчас лежит в charter_state. */
async function openEditor(page, { current = () => snapshot(7), rpc, revisions } = {}) {
  await mockBackup(page, null);
  await mockSupabase(page, current);
  const calls = await mockUpdateCharter(page, rpc);
  if (revisions) await mockRevisions(page, revisions);
  await page.addInitScript(() => {
    window.__portiaTest = { ...(window.__portiaTest || {}), ownerSession: { isOwner: true, email: 'owner@example.test' } };
  });
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
  await page.goto('./?edit=1');
  await expect(page.locator('.editor-bar')).toBeVisible();
  await expect(sheet(page)).toBeVisible();
  return calls;
}

const sheet = (page) => page.locator('#right-page-content .ProseMirror');
const session = (page, expr) => page.evaluate(`window.__portiaTest.editorSession.${expr}`);
const dialog = (page, name) => page.getByRole('dialog', { name });
const status = (page) => page.locator('.editor-status');
const navLabels = (page) => page.locator('.nav-list .nav-label').allTextContents();

async function typeAt(page, text, addition) {
  await sheet(page).getByText(text).first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(addition);
}

const remote = (revision, page1) => ({
  pages: { page1, page2: PAGE2 },
  sections: SECTIONS.map((s, i) => ({ ...s, num: String(i + 1).padStart(2, '0') })),
  revision,
  updatedAt: '2026-11-30T09:42:00Z',
  source: 'supabase',
});

test.describe('сохранение устава', () => {
  test('save sends all pages and __sections with expected revision', async ({ page }) => {
    const calls = await openEditor(page);
    await typeAt(page, 'Обычный текст', ' сохранено');
    await expect(status(page)).toHaveText('Есть несохранённые изменения');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');

    expect(calls).toHaveLength(1);
    const [first] = calls;
    expect(first.p_expected_revision).toBe(7);
    expect(Object.keys(first.p_content).sort()).toEqual(['__sections', 'page1', 'page2']);
    expect(first.p_content.page1).toContain('правки сохранено');
    expect(first.p_content.page2).toBe(PAGE2);
    expect(JSON.parse(first.p_content.__sections).map(({ id, label }) => ({ id, label }))).toEqual(SECTIONS);
    expect(await session(page, 'isDirty()')).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBeNull();

    // Эхо своего же сохранения по realtime — не «более новая версия».
    await typeAt(page, 'сохранено', ' и ещё');
    await page.evaluate((charter) => window.__portiaTest.emitUpdate(charter), remote(8, first.p_content.page1));
    await page.waitForTimeout(300);
    await expect(page.locator('.editor-remote-banner')).toHaveCount(0);
    await expect(sheet(page)).toContainText('сохранено и ещё');

    // Следующее сохранение идёт уже от новой ревизии.
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    expect(calls[1].p_expected_revision).toBe(8);
  });

  test('conflict shows dialog and keeps edits', async ({ page }) => {
    let current = snapshot(7);
    const calls = await openEditor(page, { current: () => current, rpc: () => ({ conflict: true }) });
    await typeAt(page, 'Обычный текст', ' моя версия');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    const conflict = dialog(page, 'Устав изменён в другом месте');
    await expect(conflict).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(await session(page, 'isDirty()')).toBe(true);
    expect(await session(page, 'getPages().page1')).toContain('правки моя версия');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      conflict.getByRole('button', { name: 'Скачать мою копию JSON' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^portia-charter-\d{4}-\d{2}-\d{2}\.json$/);
    const copy = JSON.parse(readFileSync(await download.path(), 'utf8'));
    expect(Object.keys(copy).sort()).toEqual(['content', 'revision', 'updatedAt']);
    expect(copy.revision).toBe(7);
    expect(copy.content.page1).toContain('правки моя версия');
    expect(copy.content.__sections).toBeTruthy();

    // «Загрузить новую версию» без подтверждения ничего не отбрасывает.
    await conflict.getByRole('button', { name: 'Загрузить новую версию' }).click();
    const confirm = dialog(page, 'Отбросить ваши правки?');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Отмена' }).click();
    await expect(sheet(page)).toContainText('правки моя версия');
    expect(await session(page, 'isDirty()')).toBe(true);
    // Отмена подтверждения не закрывает диалог конфликта: «Скачать мою копию JSON» на месте, фокус внутри него.
    await expect(confirm).toHaveCount(0);
    await expect(conflict).toBeVisible();
    await expect(conflict.getByRole('button', { name: 'Скачать мою копию JSON' })).toBeVisible();
    await expect(conflict.getByRole('button', { name: 'Загрузить новую версию' })).toBeFocused();

    current = snapshot(9, '<div class="content-block"><h2 class="block-title">Чужой пункт</h2><div class="block-text"><p>Чужая правка</p></div></div>');
    await conflict.getByRole('button', { name: 'Загрузить новую версию' }).click();
    await dialog(page, 'Отбросить ваши правки?').getByRole('button', { name: 'Загрузить новую версию' }).click();
    await expect(sheet(page)).toContainText('Чужая правка');
    await expect(status(page)).toHaveText('Сохранено');
    expect(await session(page, 'getCharter().revision')).toBe(9);
  });

  test('auth error keeps draft', async ({ page }) => {
    await openEditor(page, { rpc: () => ({ auth: true }) });
    await typeAt(page, 'Обычный текст', ' без входа');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    const auth = dialog(page, 'Сессия истекла — войдите снова');
    await expect(auth).toBeVisible();
    await expect(auth.getByRole('link', { name: 'Войти снова' })).toHaveAttribute('href', /owner-login\.html$/);
    expect(await session(page, 'isDirty()')).toBe(true);
    const draft = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), DRAFT_KEY);
    expect(draft.baseRevision).toBe(7);
    expect(draft.pages.page1).toContain('правки без входа');
    await expect(status(page)).not.toHaveText('Сохранено');
  });

  test('remote update while dirty is not applied', async ({ page }) => {
    await openEditor(page);
    await typeAt(page, 'Обычный текст', ' моё');
    await page.evaluate((charter) => window.__portiaTest.emitUpdate(charter), remote(8, '<p>Чужая правка</p>'));
    const banner = page.locator('.editor-remote-banner');
    await expect(banner).toContainText(/Есть более новая версия от \d{1,2}:\d{2}/);
    await expect(sheet(page)).toContainText('правки моё');
    await expect(sheet(page)).not.toContainText('Чужая правка');
    expect(await session(page, 'getCharter().revision')).toBe(7);
  });

  test('remote update while clean is applied', async ({ page }) => {
    await openEditor(page);
    await page.evaluate((charter) => window.__portiaTest.emitUpdate(charter), remote(8, '<p>Чужая правка</p>'));
    await expect(sheet(page)).toContainText('Чужая правка');
    await expect(page.locator('.editor-remote-banner')).toHaveCount(0);
    expect(await session(page, 'getCharter().revision')).toBe(8);
  });

  test('draft offered after reload', async ({ page }) => {
    let current = snapshot(7);
    await openEditor(page, { current: () => current });
    await typeAt(page, 'Обычный текст', ' черновик');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toContain('правки черновик');

    current = snapshot(8);
    await page.reload();
    const offer = dialog(page, /Восстановить черновик от .+\?/);
    await expect(offer).toBeVisible();
    // Черновик сделан для 7-й ревизии, открыта 8-я — владелец предупреждён.
    await expect(offer).toContainText('версии 7');
    await expect(offer).toContainText('версия 8');
    await offer.getByRole('button', { name: 'Восстановить' }).click();
    await expect(sheet(page)).toContainText('правки черновик');
    await expect(status(page)).toHaveText('Есть несохранённые изменения');

    // «Удалить черновик» (с подтверждением) — больше не предлагается.
    await page.reload();
    await dialog(page, /Восстановить черновик/).getByRole('button', { name: 'Удалить черновик' }).click();
    await dialog(page, 'Удалить черновик?').getByRole('button', { name: 'Удалить черновик' }).click();
    await expect(sheet(page)).not.toContainText('правки черновик');
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBeNull();
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(dialog(page, /Восстановить черновик/)).toHaveCount(0);
  });

  test('unresolved draft offer is never overwritten or cleared', async ({ page }) => {
    await openEditor(page);
    await typeAt(page, 'Обычный текст', ' старый черновик');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toContain('старый черновик');
    const stored = await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);

    await page.reload();
    const offer = dialog(page, /Восстановить черновик/);
    await expect(offer).toBeVisible();
    // Отложить выбор нельзя: Esc и щелчок мимо диалог не закрывают, кнопки «Отмена» нет.
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await expect(offer).toBeVisible();
    await expect(offer.getByRole('button')).toHaveText(['Удалить черновик', 'Восстановить']);

    // Чистое обновление по realtime (markSaved → editor:change без правок) черновик не трогает.
    await page.evaluate((charter) => window.__portiaTest.emitUpdate(charter), remote(8, PAGE1));
    await expect.poll(() => session(page, 'getCharter().revision')).toBe(8);
    await page.waitForTimeout(1000);
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBe(stored);

    // Отказ от удаления в подтверждении — черновик на месте, предложение остаётся.
    await offer.getByRole('button', { name: 'Удалить черновик' }).click();
    await dialog(page, 'Удалить черновик?').getByRole('button', { name: 'Отмена' }).click();
    await expect(offer).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBe(stored);
  });

  test('stale draft keeps sections added remotely after its base', async ({ page }) => {
    const three = [...SECTIONS, { id: 'page3', label: 'Добавлено в другом месте' }];
    const PAGE3 = '<div class="content-block"><h2 class="block-title">Третий</h2><div class="block-text"><p>Чужой новый раздел</p></div></div>';
    let current = snapshot(7);
    const calls = await openEditor(page, { current: () => current });
    await typeAt(page, 'Обычный текст', ' из черновика');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toContain('из черновика');

    current = { ...snapshot(8, PAGE1, three), content: { ...snapshot(8, PAGE1, three).content, page3: PAGE3 } };
    await page.reload();
    await dialog(page, /Восстановить черновик/).getByRole('button', { name: 'Восстановить' }).click();
    await expect(sheet(page)).toContainText('правки из черновика');
    expect(await navLabels(page)).toEqual(['Начало', 'Правила', 'Добавлено в другом месте']);

    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    const content = calls[0].p_content;
    expect(JSON.parse(content.__sections).map((s) => s.id)).toEqual(['page1', 'page2', 'page3']);
    expect(content.page3).toBe(PAGE3);
    expect(content.page1).toContain('правки из черновика');
  });

  test('draft keeps a deletion made before the remote change', async ({ page }) => {
    let current = snapshot(7);
    const calls = await openEditor(page, { current: () => current });
    await page.getByRole('button', { name: 'Разделы' }).click();
    await dialog(page, 'Разделы').getByRole('button', { name: 'Удалить раздел «Правила»' }).click();
    await dialog(page, 'Удалить раздел «Правила»?').getByRole('button', { name: 'Удалить' }).click();
    await dialog(page, 'Разделы').getByRole('button', { name: 'Готово' }).click();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBeTruthy();

    current = snapshot(8);
    await page.reload();
    await dialog(page, /Восстановить черновик/).getByRole('button', { name: 'Восстановить' }).click();
    expect(await navLabels(page)).toEqual(['Начало']);
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    expect(calls[0].p_content).not.toHaveProperty('page2');
  });

  test('add, rename, reorder, delete section persists in payload', async ({ page }) => {
    const calls = await openEditor(page);
    await page.getByRole('button', { name: 'Разделы' }).click();
    const panel = dialog(page, 'Разделы');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('textbox')).toHaveCount(2);

    await panel.getByRole('button', { name: 'Добавить раздел' }).click();
    await expect(panel.getByRole('textbox')).toHaveCount(3);
    await expect(panel.getByRole('textbox').nth(2)).toHaveValue('Новый раздел');
    await panel.getByRole('textbox').nth(2).fill('Приложение');
    await panel.getByRole('textbox').nth(2).press('Tab');
    expect(await navLabels(page)).toEqual(['Начало', 'Правила', 'Приложение']);

    await panel.getByRole('button', { name: 'Выше — Приложение' }).click();
    expect(await navLabels(page)).toEqual(['Начало', 'Приложение', 'Правила']);

    await panel.getByRole('button', { name: 'Удалить раздел «Начало»' }).click();
    const confirm = dialog(page, 'Удалить раздел «Начало»?');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Удалить' }).click();
    await expect(confirm).toHaveCount(0);
    expect(await navLabels(page)).toEqual(['Приложение', 'Правила']);
    await panel.getByRole('button', { name: 'Готово' }).click();
    await expect(panel).toHaveCount(0);

    await expect(status(page)).toHaveText('Есть несохранённые изменения');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    const content = calls[0].p_content;
    expect(JSON.parse(content.__sections)).toEqual([
      { id: 'page3', label: 'Приложение', num: '01' },
      { id: 'page2', label: 'Правила', num: '02' },
    ]);
    expect(content).not.toHaveProperty('page1');
    expect(content.page2).toBe(PAGE2);
    expect(content.page3).toContain('Новый раздел');
    expect(content.page3).toContain('block-title');

    // Последний раздел удалить нельзя.
    await page.getByRole('button', { name: 'Разделы' }).click();
    await panel.getByRole('button', { name: 'Удалить раздел «Правила»' }).click();
    await dialog(page, 'Удалить раздел «Правила»?').getByRole('button', { name: 'Удалить' }).click();
    await expect(panel.getByRole('button', { name: 'Удалить раздел «Приложение»' })).toBeDisabled();
  });

  test('restore revision fills editor as dirty', async ({ page }) => {
    const revisions = [
      { revision: 7, created_at: '2026-11-30T09:15:00Z', content: snapshot(7).content },
      { revision: 6, created_at: '2026-11-29T18:03:00Z', content: snapshot(6, OLD1).content },
    ];
    const calls = await openEditor(page, { revisions });
    await page.getByRole('button', { name: 'История' }).click();
    const history = dialog(page, 'История версий');
    // Открытая версия — первой строкой, только для сведения (без кнопки «Посмотреть»).
    await expect(history.getByText('Текущая версия 7')).toBeVisible();
    await expect(history.getByRole('button', { name: 'Посмотреть версию 7' })).toHaveCount(0);
    await expect(history.getByText('Версия 6', { exact: true })).toBeVisible();
    await expect(history.getByText('открыта')).toHaveCount(0);

    await history.getByRole('button', { name: 'Посмотреть версию 6' }).click();
    const banner = page.locator('.editor-history-banner');
    await expect(banner).toContainText(/Просмотр версии 6 от \d/);
    await expect(page.locator('.editor-history-preview')).toContainText('Старая редакция');
    await expect(sheet(page)).toBeHidden();
    await banner.getByRole('button', { name: 'Закрыть' }).click();
    await expect(banner).toHaveCount(0);
    await expect(sheet(page)).toContainText('Обычный текст');
    expect(await session(page, 'isDirty()')).toBe(false);

    await page.getByRole('button', { name: 'История' }).click();
    await dialog(page, 'История версий').getByRole('button', { name: 'Посмотреть версию 6' }).click();
    await page.locator('.editor-history-banner').getByRole('button', { name: 'Вернуть эту версию' }).click();
    await expect(page.locator('.editor-history-banner')).toHaveCount(0);
    await expect(sheet(page)).toContainText('Старая редакция');
    await expect(status(page)).toHaveText('Есть несохранённые изменения');
    expect(calls).toHaveLength(0);

    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(status(page)).toHaveText('Сохранено');
    expect(calls[0].p_expected_revision).toBe(7);
    expect(calls[0].p_content.page1).toContain('Старая редакция');
  });
});
