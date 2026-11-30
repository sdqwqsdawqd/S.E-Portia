# Пересборка устава Portia — план работ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Статический сайт устава на GitHub Pages, где текст приходит только из Supabase за заставкой с пауком, обновляется в реальном времени и правится владельцем в TipTap-редакторе; оформление — токены PORTIA OS.

**Architecture:** Vite (ванильный JS, без фреймворка), две страницы-входа: `index.html` (устав) и `owner-login.html`. Посетительская часть — модули `src/data`, `src/boot`, `src/charter`, `src/game`. Редактор — отдельный чанк `src/editor`, грузится динамическим `import()` только после проверки владельца. Сборка и публикация — GitHub Actions → Pages.

**Tech Stack:** Vite (последний стабильный 6.x/7.x), `@supabase/supabase-js` 2.x, TipTap 3.x (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/extension-text-style` (TextStyleKit), `@tiptap/extension-text-align`, `@tiptap/extension-image`, `@tiptap/extension-youtube`, `@tiptap/extension-drag-handle`), DOMPurify 3.x, Firebase 12.x (рейтинг игры), Vitest + jsdom, Playwright (Chromium). Версии фиксируются точно в `package.json` при установке.

**Spec:** `docs/superpowers/specs/2026-11-30-portia-charter-rebuild-design.md`

## Global Constraints

- Адрес сайта не меняется: `https://sdqwqsdawqd.github.io/S.E-Portia/`; Vite `base: '/S.E-Portia/'`.
- Текст устава не попадает ни в исходники, ни в коммиты (тестовые снимки — только в gitignored `tests/fixtures/live/`). Единственный источник — `public.charter_state` (`id='main'`), проект `https://bfhqsarezczhclgesudw.supabase.co`, публичный ключ `sb_publishable_2tQQkpGQCj0h7OPRcJASLA_AU6gS-bw`, владелец `qloxzick@gmail.com`.
- Формат `content`: `page*` → HTML; `__sections` → JSON-строка `[{id,label,num}]`; `__styles` игнорируется при чтении и не пишется.
- Схема Supabase не меняется. Запись только через RPC `update_charter(p_expected_revision bigint, p_content jsonb)`; конфликт = код `40001` / `revision_conflict`. Медиа — бакет `portia-media`.
- Картинки не меняются; `pfp/*` должны остаться по адресу `/S.E-Portia/pfp/...` (в базе есть абсолютные ссылки на них).
- Уровней допуска нет нигде.
- Интерфейс только на русском.
- Токены: `--bg #07100f`, `--panel #0c1715`, `--teal #00bca6`, `--teal-dim #12897a`, `--paper #f3f0e6`, `--danger #d55449`, `--warning #efb84e`; радиусы: карточка 7px, панель/диалог 10px, кнопка/поле/вкладка 0, ярлык 999px; кнопка 40px / компакт 32px; на ≤900px нажимаемое ≥44px, шрифт полей 16px; служебные надписи 11px uppercase letter-spacing .12em. Шрифты: IBM Plex Mono (интерфейс, заголовки, номера), Golos Text (абзацы).
- Цвета рангов (`.rank-*`): оттенок как в текущем `styles.css:782-838`, меняются только яркость/контраст.
- Заставка: фон `#020706`, спуск 900ms `cubic-bezier(.16,1,.3,1)` от `translateY(-46vh)`, строки с задержкой `200 + i*280`ms, печать `steps(18)` 260ms, минимум показа 1650ms, растворение 220ms, ключ `sessionStorage` `portia-charter-boot-seen`; таймаут Supabase 6000ms.
- Строки заставки: «ПОДКЛЮЧЕНИЕ К АРХИВУ… OK», «ЗАГРУЗКА УСТАВА… OK» (или «ЗАГРУЗКА УСТАВА… РЕЗЕРВНАЯ КОПИЯ»), «УСТАВ PORTIA ГОТОВ». Подписи: «PORTIA», «Устав отдела».

## Review Focus

1. Первое сохранение ревизии 45 новым редактором ломает подсказки, карточки руководства или цвета → Task 6 визуальное сравнение всех разделов до/после прогона через TipTap.
2. Supabase медленный/лежит → заставка не висит вечно, показывается резервная копия, затем ошибка с «Повторить»; поздние данные подставляются с плашкой → Task 4.
3. Два окна редактора / правка из другой вкладки во время несохранённых изменений → не затирать, не применять молча → Task 8.
4. В базе опасный HTML (`<script>`, `onerror`, `javascript:`, чужой `<iframe>`) → вырезается при показе → Task 1.
5. Телефон 375px: вкладки разделов, чтение, без горизонтальной прокрутки; внутри iframe PORTIA OS нет полноэкранной заставки → Task 3, Task 4.

---

### Task 1: Каркас Vite, модель данных и очистка HTML

**Files:**
- Create: `package.json` (переписать), `vite.config.js`, `vitest.config.js`, `src/config.js`, `src/data/content-model.js`, `src/data/sanitize.js`, `tests/unit/content-model.test.js`, `tests/unit/sanitize.test.js`, `.gitignore` (добавить `dist/`, `tests/fixtures/live/`, `test-results/`, `playwright-report/`)
- Move to `public/`: `pfp/`, `assets/`, `Portia.png`, `Portia2.png`, `Плац.png`, `Postroenie.jpg`, `favicon.svg`
- Delete: `script.js`, `styles.css`, `legacy.css`, `content-editor.*`, `editor-*.{js,mjs}`, `charter-theme.js`, `supabase-data.js`, `firebase-ranking.js`, `sections/`, `portia-charter-2026-11-03.json`, `tests/*.test.mjs`, `.vscode/` (оставить `docs/`, `supabase/`)

**Interfaces:**
- Produces:
  - `src/config.js`: `export const SUPABASE_URL, SUPABASE_KEY, OWNER_EMAIL, FIREBASE_CONFIG` (значения из старых `supabase-data.js` / `firebase-ranking.js`), `export const LOAD_TIMEOUT_MS = 6000`.
  - `parseSections(content: object): Array<{id:string,label:string,num:string}>` — из `__sections`; при пустом/битом — по ключам `page\d+` в числовом порядке, label = `Раздел N`; `num` всегда двузначный по позиции.
  - `pagesOf(content): Record<string,string>` — только строковые `page*`.
  - `buildContent(pages: Record<string,string>, sections): object` — `{...pages, __sections: JSON.stringify(sections)}`, без `__styles`.
  - `nextSectionId(sections): string` — первый свободный `pageN`.
  - `sanitizeCharterHtml(html: string): string` (DOMPurify).

- [ ] **Step 1: Write failing tests**

```js
// content-model.test.js
test('parseSections keeps stored order and renumbers', () => {
  const c = { page2:'b', page1:'a', __sections: JSON.stringify([{id:'page2',label:'Правила',num:'09'},{id:'page1',label:'О отделе',num:'01'}]) };
  expect(parseSections(c)).toEqual([{id:'page2',label:'Правила',num:'01'},{id:'page1',label:'О отделе',num:'02'}]);
});
test('parseSections falls back to page keys when metadata broken', () => {
  expect(parseSections({ page10:'x', page2:'y', __sections:'{' }).map(s=>s.id)).toEqual(['page2','page10']);
});
test('buildContent drops __styles', () => {
  expect(buildContent({page1:'a'}, [{id:'page1',label:'A',num:'01'}])).not.toHaveProperty('__styles');
});
test('nextSectionId', () => expect(nextSectionId([{id:'page1'},{id:'page3'}])).toBe('page4'));

// sanitize.test.js (jsdom)
test('strips scripts, handlers, js urls, foreign iframes', () => {
  const out = sanitizeCharterHtml('<p onclick="x">a</p><script>1</script><a href="javascript:alert(1)">l</a><iframe src="https://evil.example"></iframe><img src=x onerror=1>');
  expect(out).not.toMatch(/script|onclick|onerror|javascript:|evil/);
});
test('keeps youtube-nocookie/youtube embeds, charter classes, safe inline styles, secret trigger', () => {
  const out = sanitizeCharterHtml('<iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe><span class="rank-hrs" style="color:#ff0000;position:fixed">r</span><h2 class="block-title" data-open-secret-game>7</h2>');
  expect(out).toContain('youtube-nocookie.com/embed/abc');
  expect(out).toContain('class="rank-hrs"');
  expect(out).toContain('color:#ff0000');
  expect(out).not.toContain('position');
  expect(out).toContain('data-open-secret-game');
});
test('drops non-whitelisted classes but keeps text', () => {
  expect(sanitizeCharterHtml('<span class="formatted-content evil">t</span>')).toBe('<span>t</span>');
});
```

- [ ] **Step 2:** `npx vitest run tests/unit` → FAIL (модули не найдены).
- [ ] **Step 3: Implement.** Белый список классов: `content-block block-title block-text brand-green green-title highlight-brand highlight-green highlight-orange highlight-purple highlight-red rank-lrs rank-jmrs rank-mrs rank-jhrs rank-hrs rank-prfs rank-ldrs tooltip tooltip-box tooltip-box-large doc-link content-list sub-list qualification-list leadership-grid leadership-card leader-photo leader-details media-width-50 media-width-75 media-width-100 media-align-left media-align-center media-align-right callout callout-note callout-warning callout-danger secret-game-trigger dash-list`. Стили через хук `uponSanitizeAttribute`: разрешены только `color, background-color, font-size, font-weight, font-style, text-decoration, text-align, width, max-width, height` со значениями без `url(`/`expression`. `iframe` только с `src` на `https://www.youtube(-nocookie)?.com/embed/`. Ссылки `http(s):`/`mailto:`/относительные; `target=_blank` → `rel="noopener noreferrer"`.
- [ ] **Step 4:** `npx vitest run tests/unit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Каркас Vite, модель данных устава и очистка HTML"`

### Task 2: Хранилище устава (Supabase, резервная копия, реальное время, сохранение)

**Files:**
- Create: `src/data/charter-store.js`, `scripts/export-backup.mjs`, `tests/unit/charter-store.test.js`

**Interfaces:**
- Consumes: Task 1 `parseSections`, `pagesOf`, `config`.
- Produces (`charter-store.js`):
  - `type Charter = { pages: Record<string,string>, sections: Section[], revision: number, updatedAt: string|null, source: 'supabase'|'backup' }`
  - `createCharterStore(client = createClient(...)) → store` со методами:
    - `load({ timeoutMs = LOAD_TIMEOUT_MS }): Promise<Charter>` — Supabase c таймаутом; при ошибке/таймауте `fetch(import.meta.env.BASE_URL + 'charter-backup.json', {cache:'no-cache'})`; если и это не удалось — throw `Error('charter_unavailable')`.
    - `subscribe(cb: (c: Charter) => void): () => void` — realtime UPDATE на `charter_state id=eq.main`.
    - `save(content: object, expectedRevision: number): Promise<Charter>` — RPC; ошибки: `ConflictError` (40001/`revision_conflict`), `AuthError` (`owner_only|permission|policy`).
    - `listRevisions(): Promise<Array<{revision:number, created_at:string}>>` — `charter_revisions` по убыванию, limit 50.
    - `getRevision(revision): Promise<object /*content*/>`.
    - `getOwnerSession(): Promise<{isOwner:boolean,email:string|null}>`, `sendMagicLink(email)` (redirect `new URL('index.html?edit=1', location.href)`), `signOut()`, `uploadMedia(file): Promise<{url}>` (путь `YYYY-MM-DD/<uuid>.<ext>`, как сейчас).
  - `scripts/export-backup.mjs` — `node scripts/export-backup.mjs <outFile>`: читает `charter_state` публичным ключом через `fetch` REST, пишет `{content, revision, updatedAt}`; при ошибке выходит с кодом 0 и не создаёт файл (сборка не должна падать из-за сети).

- [ ] **Step 1: Write failing tests** (мок клиента: объект с `from().select().eq().single()`, `rpc`, `channel`; `fetch` через `vi.stubGlobal`):
  - `load returns supabase data with source "supabase"`;
  - `load falls back to backup when supabase exceeds timeout` (мок промис, который не резолвится; `timeoutMs: 20`) → `source === 'backup'`;
  - `load throws charter_unavailable when both fail`;
  - `save maps 40001 to ConflictError`; `save maps owner_only to AuthError`;
  - `load ignores __styles` (нет такого поля в результате).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npx vitest run` → PASS; `node scripts/export-backup.mjs tests/fixtures/live/charter.json` создаёт файл с `revision >= 45`.
- [ ] **Step 5: Commit** `"Хранилище устава: Supabase, резервная копия, realtime, сохранение"`

### Task 3: Посетительская часть в стиле PORTIA OS

**Files:**
- Create: `index.html` (только каркас: `aside.sidebar`, `nav.nav-list`, `.mobile-bar` с `#mobileTabs`, `main.content-area > .paper` c `#paperSectionNumber`, `#paperEyebrow`, `#right-page-content`; без текста устава), `src/main.js`, `src/charter/render.js`, `src/charter/spider.js`, `src/charter/web.js`, `src/charter/paper-turn.js`, `src/styles/tokens.css`, `src/styles/layout.css`, `src/styles/content.css`, `playwright.config.js`, `tests/e2e/helpers.js`, `tests/e2e/visitor.spec.js`

**Interfaces:**
- Consumes: Task 2 `Charter`, `createCharterStore`; Task 1 `sanitizeCharterHtml`.
- Produces (`render.js`):
  - `mountCharter(root: Document, charter: Charter) → view` с методами `view.show(id: string)`, `view.update(charter: Charter)` (перерисовка навигации; текущий раздел перерисовывается на месте с сохранением `scrollTop`; если раздел удалён — первый), `view.currentId(): string`.
  - Событие `document` `charter:section-shown` `{detail:{id}}` (нужно игре и редактору).
- Перенос из старого `script.js` (git history, коммит `c1ba113`): `addButtonWebs`, `addNavigationWeb`, `SpiderWalker`, `scheduleIdleWeb`, `captureCurrentSheet`/`turnPaper` — поведение то же, цвета из токенов.
- Шрифты: `<link>` Google Fonts в `index.html` — IBM Plex Mono 400/500/600/700, Golos Text 400/500/600/700, `display=swap`.
- `content.css`: все смысловые классы из белого списка Task 1 в новой палитре; `.block-text > p { margin: 0 }` (TipTap оборачивает строки в `<p>`); `ul.dash-list, ul.content-list` — маркер «—»; `.callout-*` — фон-плашка с левой полосой (`--teal`, `--warning`, `--danger`), радиус 7px.
- `tests/e2e/helpers.js`: `mockSupabase(page, charter, { delayMs, fail })` — перехват `**/rest/v1/charter_state*`, отдача `[{content, revision, updated_at}]` из `tests/fixtures/live/charter.json`; `mockBackup(page, charter|null)`.

- [ ] **Step 1: Write failing e2e tests** (`visitor.spec.js`):
  - `renders first section from supabase and never shows text before data` — до ответа мока `#right-page-content` пуст, после — содержит заголовок первого раздела из фикстуры.
  - `navigation switches section and eyebrow` — клик по второму пункту → `#paperEyebrow` = `Раздел 02 из 08 — <label>`.
  - `realtime update re-renders current section` — вызвать в странице `window.__portiaTest.emitUpdate(charter2)` (тестовый крючок, включается только при `import.meta.env.MODE === 'test'`) → новый текст без перезагрузки.
  - `mobile 375px has tabs and no horizontal scroll` — `document.documentElement.scrollWidth <= 375`.
- [ ] **Step 2:** `npx playwright test tests/e2e/visitor.spec.js` → FAIL.
- [ ] **Step 3:** implement (заставку пока заменяет мгновенное скрытие; её делает Task 4).
- [ ] **Step 4:** run → PASS; глазами сравнить ПК и 375px (скриншоты в `test-results/`).
- [ ] **Step 5: Commit** `"Посетительская часть устава в стиле PORTIA OS"`

### Task 4: Заставка, резервная копия и ошибки загрузки

**Files:**
- Create: `src/boot/boot-mode.js`, `src/boot/boot-screen.js`, `src/styles/boot.css`, `src/charter/notice.js`, `tests/unit/boot-mode.test.js`, `tests/e2e/boot.spec.js`
- Modify: `src/main.js`, `index.html` (разметка заставки внутри `<body>` первой, чтобы она была видна до JS)

**Interfaces:**
- Produces:
  - `bootMode({ reducedMotion: boolean, embedded: boolean, seen: boolean }): 'full'|'quiet'` — `full` только если все три `false`.
  - `createBootScreen(el: HTMLElement, mode) → { setDataStatus(status: 'ok'|'backup'|'error'): void, finish(): Promise<void>, showError(onRetry: () => void): void }` — `finish()` ждёт `max(1650ms с начала, загрузка паука)` в `full`, сразу в `quiet`; растворение 220ms; в `full` пишет `sessionStorage` ключ.
  - `showNotice(text: string, ms = 4000)` — плашка вверху листа (`role="status"`).
- Поведение `main.js`: `mode` → экран → `store.load()` → `setDataStatus` → `finish()` → `mountCharter`. При `charter_unavailable`: `showError` с текстом «Устав временно недоступен» и кнопкой «Повторить» (повторяет загрузку). При `source==='backup'`: подписка + одна фоновая попытка `load()` через 15 с; когда приходят данные Supabase — `view.update` + `showNotice('Устав обновлён')`.
- `quiet`-режим: тёмный экран с полосой загрузки 2px `--teal` (анимация `indeterminate`), без паука и строк.
- CSS-страховка: `animation: boot-failsafe 220ms ease 9s forwards` (на случай падения JS).
- `embedded = window.self !== window.top` (в try/catch → `true`).

- [ ] **Step 1: Write failing tests**
  - unit: `bootMode` таблица из 4 случаев (`{false,false,false}`→`full`, любой `true`→`quiet`).
  - e2e: `full boot shows spider lines then charter` (задержка мока 300ms; видны 3 строки; после — `.boot-screen` скрыт, текст на месте); `boot screen waits for slow data` (задержка 3000ms → экран виден на 2500ms); `backup after timeout shows "РЕЗЕРВНАЯ КОПИЯ"` (мок `fail`, бэкап есть); `error with retry` (оба падают → видна кнопка «Повторить»; после починки мока клик → текст); `second load in same tab is quiet` (перезагрузка → нет `.boot-core`); `reduced motion is quiet` (`page.emulateMedia({reducedMotion:'reduce'})`); `embedded in iframe is quiet` (тестовая страница с `<iframe src=...>`).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement (вёрстка/стили заставки — по `Global Constraints`; паук — `Portia2.png`).
- [ ] **Step 4:** `npx vitest run && npx playwright test tests/e2e/boot.spec.js` → PASS.
- [ ] **Step 5: Commit** `"Заставка с пауком, резервная копия и экран ошибки"`

### Task 5: Секретная мини-игра

**Files:**
- Create: `src/game/secret-shooter.js`, `src/game/ranking.js`, `src/styles/game.css`, `tests/e2e/game.spec.js`
- Modify: `src/main.js`

**Interfaces:**
- Consumes: `view` (Task 3), событие клика по `[data-open-secret-game]`.
- Produces: `initSecretGame(view)`. Перенос `SecretShooter`, `gameAudio`, `openSecretGame/closeSecretGame`, `renderLeaderboard` из старого `script.js` и `firebase-ranking.js` (коллекция `portiaScores`, ключи localStorage прежние). Firebase грузится динамически при первом открытии игры. Триггер открывается и с клавиатуры (Enter/Space), т.к. sanitize/рендер даёт ему `tabindex="0" role="button" aria-label="Открыть секретный режим"`.

- [ ] **Step 1:** e2e `opens game from section 7 title by click and Enter, Escape returns to section` → FAIL.
- [ ] **Step 2:** implement; **Step 3:** PASS; **Step 4: Commit** `"Перенести секретную игру"`

### Task 6: Схема редактора для всех элементов устава

**Files:**
- Create: `src/editor/schema/index.js`, `src/editor/schema/charter-marks.js`, `src/editor/schema/blocks.js`, `src/editor/schema/tooltip.js`, `src/editor/schema/leadership.js`, `src/editor/schema/callout.js`, `tests/unit/schema.test.js`, `tests/e2e/roundtrip.spec.js`

**Interfaces:**
- Produces: `charterExtensions(): Extension[]` и `roundTrip(html: string): string` (создаёт headless `Editor`, `setContent(html)`, `getHTML()`).
- Состав:
  - `StarterKit` (heading levels [2,3], bulletList, orderedList, link, underline, hardBreak), `TextStyleKit` (color, backgroundColor, fontSize; fontFamily/lineHeight выключены), `TextAlign` (types: heading, paragraph), `Image` (атрибуты `class`, `style`, `alt`), `Youtube` (`nocookie: true`).
  - `FontWeight` — глобальный атрибут `fontWeight` на `textStyle` (`font-weight`), команда `setFontWeight('400'|'600'|'700'|'800')`.
  - `CharterClass` mark: `span` с классами из белого списка инлайн-классов (`brand-green green-title highlight-* rank-* doc-link block-title content-list`), атрибут `class`; команда `toggleCharterClass(name)` (у одного фрагмента одна «цветовая» группа: выбор `rank-*` снимает другой `rank-*`/`highlight-*`).
  - Глобальный атрибут `class` (только белый список) на `heading, paragraph, bulletList, orderedList, listItem, link`; команды `setListStyle('dots'|'dash'|'numbers')` (`dash` = bulletList с `class="dash-list"`; `content-list` читается как `dash`).
  - Узлы: `ContentBlock` (`div.content-block`, content `block+`), `BlockText` (`div.block-text`, content `block+`, сохраняет доп. класс `qualification-list`), `Callout` (`div.callout.callout-{note|warning|danger}`, attr `variant`).
  - `Tooltip` — inline atom: parse `span.tooltip` → attrs `{ labelHtml, boxHtml, large }` (innerHTML частей, `sanitizeCharterHtml`); render — исходная структура; редактируется диалогом (Task 7).
  - `LeadershipGrid` (`div.leadership-grid`, content `leadershipCard*`) и `LeadershipCard` atom: attrs `{ photoSrc, photoAlt, detailsHtml }`; parse `article.leadership-card` (фото из `.leader-photo img` либо пусто → заглушка «Фото»); render `<article class="leadership-card"><div class="leader-photo"><img…></div><div class="leader-details">…</div></article>`.
  - Заголовок с `data-open-secret-game` → атрибут `secretTrigger: true`, render добавляет `data-open-secret-game tabindex="0" role="button" aria-label="Открыть секретный режим"`.
  - Пустые `span` без классов/стилей и класс `formatted-content info-document-copy` не сохраняются (текст остаётся).

- [ ] **Step 1: Write failing tests**
  - unit: `tooltip survives roundtrip` (`<span class="tooltip"><span class="highlight-green"><strong>Устный</strong></span><span class="tooltip-box"><strong>Замечание:</strong><br>• a</span></span>` → после `roundTrip` содержит `class="tooltip"`, `class="tooltip-box"`, `Замечание:`); `leadership card keeps photo and details`; `placeholder card without photo survives`; `dash list stays dash` (`ul.content-list` → `class="dash-list"`); `rank class survives`; `inline color/background/size/weight survive`; `secret trigger gets a11y attrs`; `roundTrip is idempotent` (`roundTrip(roundTrip(x)) === roundTrip(x)` для каждого раздела фикстуры).
  - e2e `roundtrip.spec.js`: для каждого раздела из `tests/fixtures/live/charter.json` — скриншот листа с исходным HTML и с `roundTrip(html)`; `expect(diffRatio).toBeLessThan(0.01)` (сравнение через `pixelmatch` или `toHaveScreenshot` с маской на анимации, анимации выключены).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS для всех 8 разделов (при несовпадении — чинить схему/`content.css`, не тест).
- [ ] **Step 5: Commit** `"Схема TipTap для всех элементов устава"`

### Task 7: Редактор — вход, панель форматирования, блоки, медиа, предпросмотр

**Files:**
- Create: `owner-login.html`, `src/owner-login.js`, `src/editor/boot-editor.js`, `src/editor/editor-view.js`, `src/editor/toolbar.js`, `src/editor/color-picker.js`, `src/editor/dialogs.js`, `src/editor/media.js`, `src/styles/editor.css`, `tests/e2e/editor.spec.js`
- Modify: `src/main.js` (после показа устава: если `?edit=1` и `store.getOwnerSession().isOwner` → `import('./editor/boot-editor.js')`), `vite.config.js` (второй вход `owner-login.html`)

**Interfaces:**
- Consumes: Task 2 store, Task 3 `view`, Task 6 `charterExtensions`.
- Produces: `mountEditor({ store, view, charter }) → editorSession` с `getPages(): Record<string,string>` (HTML всех разделов; неоткрытые — как были), `isDirty(): boolean`, `markSaved(charter)`, событием `editor:change`. Один TipTap-редактор на текущий раздел; при смене раздела HTML текущего кладётся в `pages`.
- Верхняя панель (липкая, над листом): статус («Сохранено» / «Есть несохранённые изменения»), Отменить, Повторить, «Предпросмотр», «Сохранить», «Выйти». Панель форматирования:
  - толщина (Обычный 400 / Полужирный 600 / Жирный 700 / Очень жирный 800), курсив, подчёркивание, зачёркивание;
  - цвет текста и цвет фона: `color-picker.js` (поле насыщенности/яркости, оттенок, HEX, 8 последних цветов в localStorage `portia-editor-recent-colors`, «Сбросить»);
  - размер (12/14/16/18/20/24 px + «как в тексте»); выравнивание;
  - «Стили устава»: бирюза, выделения ×5, ранги ×7, зелёный заголовок — кнопки с образцом цвета;
  - списки: «1. Нумерованный», «• Точки», «— Тире»; Tab/Shift+Tab — вложенность.
- Меню «+ Блок»: Заголовок, Абзац, Новый пункт (`ContentBlock` с заголовком и текстом), Выноска (Заметка/Предупреждение/Опасность), Ссылка, Картинка (файл → `compressImage(file, 1920, 0.82)` WebP → `store.uploadMedia`; или ссылка), Видео YouTube, Подсказка (диалог «текст» + «пояснение»), Карточка руководства (диалог: фото файл/ссылка, имя, должность с выбором цвета ранга, описание), Разделитель.
- Двойной клик по подсказке/карточке/картинке — тот же диалог для правки; у картинки: ширина 50/75/100 %, выравнивание.
- Перетаскивание блоков — `@tiptap/extension-drag-handle`.
- «Предпросмотр» — скрывает панели и делает лист нередактируемым; повторное нажатие возвращает.
- Посетители: в сборке посетителя нет кода редактора (проверка — Step 4).

- [ ] **Step 1: Write failing e2e tests** (сессия владельца подменяется тестовым крючком `window.__portiaTest.ownerSession` только в `MODE==='test'`):
  - `anonymous with ?edit=1 sees no editor` (нет `.editor-bar`);
  - `owner formats selection bold 700, color #d55449, background, size 20px` → HTML листа содержит соответствующие `style`;
  - `owner applies rank preset` → `class="rank-hrs"`;
  - `owner toggles three list styles` → `<ol>`, `<ul>` без класса, `<ul class="dash-list">`;
  - `owner inserts callout warning`, `tooltip`, `leadership card` → разметка есть, предпросмотр показывает подсказку при наведении;
  - `undo/redo via Ctrl+Z / Ctrl+Shift+Z`;
  - `preview hides toolbars and disables editing`;
  - `toolbar fits 375px without horizontal scroll`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement.
- [ ] **Step 4:** PASS; `npm run build` и `grep -L "@tiptap" dist/assets/index-*.js` — посетительский чанк не содержит TipTap.
- [ ] **Step 5: Commit** `"Редактор устава на TipTap: форматирование, блоки, медиа, предпросмотр"`

### Task 8: Сохранение, черновик, конфликты, разделы, история версий

**Files:**
- Create: `src/editor/save.js`, `src/editor/draft.js`, `src/editor/sections-panel.js`, `src/editor/history-panel.js`, `tests/unit/draft.test.js`, `tests/e2e/save.spec.js`
- Modify: `src/editor/editor-view.js`, `src/main.js` (realtime в режиме редактора идёт через `save.js`)

**Interfaces:**
- Consumes: Task 1 `buildContent`, `nextSectionId`; Task 2 `save`, `ConflictError`, `AuthError`, `listRevisions`, `getRevision`; Task 7 `editorSession`.
- Produces:
  - `draft.js`: `writeDraft({pages, sections, baseRevision})`, `readDraft(): Draft|null` (валидирует форму, иначе `null`), `clearDraft()`; ключ `portia-editor-draft-v2`; запись с debounce 800ms.
  - `save.js`: `saveAll(session, store)` → `store.save(buildContent(...), baseRevision)`; успех → `markSaved`, `clearDraft`, статус «Сохранено». `ConflictError` → диалог «Устав изменён в другом месте»: «Скачать мою копию JSON» (файл `portia-charter-<дата>.json`) и «Загрузить новую версию» (отбрасывает правки только после подтверждения). `AuthError` → «Сессия истекла — войдите снова» со ссылкой на `owner-login.html`; правки остаются в черновике.
  - Realtime в режиме редактора: если `isDirty()` — не применять, показать плашку «Есть более новая версия от <время>»; если не `dirty` — применить.
  - При открытии редактора, если есть черновик с правками: диалог «Восстановить черновик от <время>?» (Восстановить / Удалить); если `draft.baseRevision !== charter.revision` — предупреждение в диалоге.
  - `sections-panel.js`: список разделов: переименовать, вверх/вниз, «Добавить раздел» (`nextSectionId`, пустой `ContentBlock`), «Удалить» (подтверждение с названием; удалённый раздел остаётся в истории версий).
  - `history-panel.js`: последние 50 ревизий (номер, дата по-русски), «Посмотреть» (лист в режиме только чтения), «Вернуть эту версию» (подставляет её в редактор как несохранённые изменения; сохраняется обычным «Сохранить»).
  - `beforeunload` предупреждает при `isDirty()`.

- [ ] **Step 1: Write failing tests**
  - unit: `readDraft rejects malformed`, `draft roundtrip`.
  - e2e: `save sends all pages and __sections with expected revision`; `conflict shows dialog and keeps edits`; `auth error keeps draft`; `remote update while dirty is not applied`; `draft offered after reload`; `add, rename, reorder, delete section persists in payload`; `restore revision fills editor as dirty`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `"Сохранение, черновик, конфликты, разделы и история версий"`

### Task 9: Публикация через GitHub Actions и переключение Pages

**Files:**
- Create: `.github/workflows/pages.yml`
- Modify: `README.md` (как устроено, как править), `docs/editor-guide.md` (переписать под новый редактор)

**Interfaces:**
- Consumes: всё выше.
- Workflow: триггеры `push` в `main`, `schedule: '0 3 * * *'`, `workflow_dispatch`; `permissions: pages: write, id-token: write, contents: read`; шаги: checkout → setup-node 22 + npm cache → `npm ci` → `npx vitest run` → `node scripts/export-backup.mjs public/charter-backup.json` → `npm run build` → `actions/upload-pages-artifact` (`dist`) → `actions/deploy-pages`. (Playwright запускается локально перед слиянием, не в CI.)

- [ ] **Step 1:** Полный прогон локально: `npm test && npx playwright test && npm run build` → всё PASS; `npx vite preview --base /S.E-Portia/` — ручная проверка ПК/375px, вход владельца на реальном Supabase, правка + сохранение + видимость во второй (анонимной) вкладке без перезагрузки, затем возврат исходного текста через «Историю версий».
- [ ] **Step 2: Commit** `"Публикация через GitHub Actions"`; `git push -u origin charter-rebuild` — **только после разрешения пользователя на отправку в GitHub**.
- [ ] **Step 3: Переключение (явное разрешение пользователя обязательно, спросить отдельно):** `gh api -X PUT repos/sdqwqsdawqd/S.E-Portia/pages -f build_type=workflow`, сразу затем слияние `charter-rebuild` в `main` и push; дождаться зелёного прогона `gh run watch`.
- [ ] **Step 4: Проверка вживую:** `https://sdqwqsdawqd.github.io/S.E-Portia/` — заставка, текст ревизии ≥45, нет 404 в консоли, `charter-backup.json` отдаётся; окно «Устав» в PORTIA OS открывается без полноэкранной заставки; `owner-login.html` → письмо → `?edit=1` открывает редактор.
- [ ] **Откат при проблеме:** `gh api -X PUT repos/sdqwqsdawqd/S.E-Portia/pages -f build_type=legacy -f "source[branch]=main" -f "source[path]=/"` и `git revert -m 1 <merge>`; push.
