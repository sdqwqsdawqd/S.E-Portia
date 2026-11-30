# Документ A4, нить-струна, удобства редактора — план работ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Разделы устава показываются как стопка одинаковых страниц A4 архивного вида; меню — нить-струна без паука; анимации не зависят от настроек Windows; редактор получает пунктир разрывов, предпросмотр страниц, клавиши PORTIA OS, счётчик несохранённого, «Удалено · Вернуть», «Заменить ▾», мультивыделение и управление руководством.

**Architecture:** Разбивка — только при показе: раздел (санитизированный HTML) рендерится в скрытый измерительный лист, блоки меряются, чистая функция `planPages` решает разрывы, `buildPages` режет DOM на страницы, `renderPages` оформляет листы. Та же разметка разрывов даёт пунктир в редакторе. Хранение (`charter_state.content`) не меняется.

**Tech Stack:** Vite, vanilla JS, TipTap 3.34.0 (уже стоит), Vitest + jsdom, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-11-30-portia-a4-document-design.md`

## Global Constraints

- Формат `content`, Supabase, RPC, санитайзер — без изменений по смыслу; разбивка на страницы не сохраняется в базу.
- Лист A4: 794 × 1123 px (210:297) при масштабе 1; на узких экранах масштаб всего стека через CSS `zoom: var(--sheet-zoom)` = `min(1, доступная ширина / 794)`, не `transform`. `<meta name="viewport">` не запрещает масштабирование (нет `user-scalable=no`, нет `maximum-scale`).
- Вид страницы («Архивный документ», без штампа): бумага `#f3f0e6`, тень, красное поле слева (`rgba(213,84,73,.35)`, 1px), шапка «KURODZAKURA S.E. · ОТДЕЛ PORTIA» слева и «ДОК. № NN» справа (NN — номер раздела), под ней линия; на первой странице раздела по центру «УСТАВ ОТДЕЛА «PORTIA»» и строкой ниже «РАЗДЕЛ NN — <название>»; колонтитул «УСТАВ PORTIA · РЕД. N» слева и «СТР. k ИЗ M» справа; SVG-паутина в правом верхнем углу каждой страницы в собственных пропорциях, `opacity ≈ .16`.
- Шрифты: абзацы — IBM Plex Serif 400/600; заголовки блоков, шапка, колонтитул, номера, меню — IBM Plex Mono; (Golos Text остаётся для интерфейса редактора, если уже используется). Google Fonts `display=swap`.
- Разрывы: только между блоками верхнего уровня, между `<li>`, на `<br>` и границах дочерних блоков внутри `.block-text`/`.content-block`; инлайн-разметка, пересекающая разрыв, клонируется на обе страницы. Неделимые: `.tooltip`, `.leadership-card`, `img`, `iframe`, `figure`; `.callout` неделим, если помещается на страницу, иначе делится по дочерним блокам. Неделимый блок выше страницы — на отдельной странице, уменьшен до её высоты. Текст никогда не теряется и не дублируется.
- Нить-струна: частота 5.5 Гц, затухание `exp(-4.2·t)`, амплитуда щипка при переходе 7 px, при наведении 1.6 px, крупный узел r=3.6 едет к цели с коэффициентом 0.18 за кадр, малые узлы r=1.8; в покое — ни одного кадра анимации. Вертикально слева в `.nav-list`, горизонтально под `#mobileTabs`.
- `prefers-reduced-motion` нигде на посетительском сайте не отключает анимации. Заставка: полная, если не iframe и не видели в этой вкладке.
- Удалить полностью: `src/charter/spider.js`, `createIdleWeb`/`IDLE_WEB_DELAY`, `addButtonWeb`, `addNavigationWeb`, связанный CSS (`.spider-*`, `.nav-web`, `.button-web`, `.web-covered`, `.web-dissolving`), `paper-web.svg` как растянутый фон листа.
- Редактор: Ctrl/Cmd+S сохранить, Ctrl+Z отменить, Ctrl+Shift+Z и Ctrl+Y повторить — по `event.code`, Alt не участвует; при открытом диалоге клавиши редактора не срабатывают; Enter/Esc в полях диалога — записать/отменить. «● Не сохранено: N» / «Сохранено». «Удалено · Вернуть» ~6000 мс. Интерфейс только на русском.
- Текст устава не коммитится; тесты на живых данных берут `tests/fixtures/live/charter.json` (gitignored) и пропускаются с сообщением без него.

## Review Focus

1. Раздел, где разрыв попадает внутрь строки с подсказкой/цветной разметкой → текст не теряется/не дублируется, подсказка цела → Task 2 тест «нет потерь текста на всех разделах фикстуры».
2. Картинки грузятся после первой разбивки → страницы пересчитываются один раз и не «дёргаются» по кругу → Task 3 тест.
3. Телефон 375 px → весь лист уменьшен, нет горизонтальной прокрутки страницы, подсказка всплывает видимой → Task 3 тест.
4. Пунктир в редакторе стоит там же, где реальный разрыв в предпросмотре → Task 4 тест.
5. Ctrl+S на русской раскладке и при открытом диалоге → сохраняет только вне диалога, браузерное сохранение не открывается → Task 5 тест.

---

### Task 1: Нить-струна вместо паука; анимации независимо от Windows

**Files:**
- Create: `src/charter/string-nav.js`, `tests/unit/string-nav.test.js`, `tests/e2e/string-nav.spec.js`
- Modify: `src/charter/render.js` (убрать паука/паутины, подключить нить), `src/boot/boot-mode.js`, `src/styles/layout.css`, `src/styles/boot.css`, `tests/unit/boot-mode.test.js`, `tests/e2e/boot.spec.js`
- Delete: `src/charter/spider.js`, `src/charter/web.js` (если после удаления в нём ничего не остаётся), неиспользуемые ассеты паутины меню

**Interfaces:**
- Produces: `stringOffset(t: number, amp: number): number` — смещение струны (чистая, `amp·exp(-4.2t)·sin(2π·5.5·t)`); `createStringNav(container: HTMLElement, itemSelector: string, { orientation: 'vertical'|'horizontal' }) → { setActive(id: string, { pluck = true } = {}): void, redraw(): void, destroy(): void }`.
- `bootMode({ embedded: boolean, seen: boolean }): 'full'|'quiet'` (параметр `reducedMotion` удалён).

- [ ] **Step 1: Failing tests** — unit: `stringOffset(0, 7) === 0`; `|stringOffset(0.8, 7)| < 0.3`; `bootMode({embedded:false, seen:false}) === 'full'`, любой `true` → `'quiet'`. e2e: нет `.spider-layer`, `.nav-web`, `.button-web` в DOM; есть одна `svg.string-nav` в `.nav-list` и одна в `#mobileTabs`; после клика по разделу 3 и ожидания 1,2 с — `requestAnimationFrame` не вызывается 500 мс подряд (покой); с `page.emulateMedia({ reducedMotion: 'reduce' })` в новой вкладке заставка `data-mode="full"` и паук анимируется (`getAnimations().length > 0` у `.boot-core img`).
- [ ] **Step 2:** `npx vitest run tests/unit && npx playwright test tests/e2e/string-nav.spec.js tests/e2e/boot.spec.js` → FAIL.
- [ ] **Step 3:** Implement. Удалить блоки `@media (prefers-reduced-motion)` на посетительском сайте.
- [ ] **Step 4:** Полный `npx vitest run` и `npx playwright test` → PASS.
- [ ] **Step 5: Commit** `"Нить-струна вместо паука; анимации независимо от настроек Windows"`

### Task 2: Разбивка на страницы (ядро)

**Files:**
- Create: `src/charter/paginate.js`, `tests/unit/paginate.test.js`, `tests/e2e/paginate.spec.js`

**Interfaces:**
- Produces:
  - `planPages(units: Array<{ height: number, breakBefore: boolean, atomic: boolean }>, { firstHeight: number, pageHeight: number }): number[][]` — чистая: индексы единиц по страницам; новая страница начинается только у единицы с `breakBefore: true` (или если единица не влезает и она `atomic`/`breakBefore`); единица выше `pageHeight` — одна на странице и помечается для уменьшения.
  - `measureUnits(root: HTMLElement): Array<{ height, breakBefore, atomic, node, path }>` — разбивает отрендеренный раздел на единицы по правилам разрывов из Global Constraints.
  - `buildPages(root: HTMLElement, plan: number[][], units) → HTMLElement[]` — фрагменты для страниц; клонирует предков (инлайн-разметку и контейнеры) так, чтобы каждая страница была валидной.
  - `paginateSection(html: string, { doc, measureHost: HTMLElement, firstHeight, pageHeight }) → { pages: HTMLElement[], breakTops: number[] }` — `breakTops` = y-координаты разрывов внутри непрерывного листа (для пунктира).

- [ ] **Step 1: Failing tests** — unit (`planPages` на синтетических единицах): всё влезает → одна страница; `[600, 600]` при `pageHeight 1000` → две; atomic `1500` → своя страница; первая страница использует `firstHeight`; e2e (в браузере, на фикстуре и на синтетическом HTML): `textContent` склейки всех страниц (без пробельных различий) равен `textContent` исходного раздела для каждого раздела фикстуры; ни одна страница не выше `pageHeight` (кроме помеченных уменьшенных); `.tooltip` всегда целиком на одной странице; синтетический `<div class="block-text"><span class="rank-hrs">a<br>b</span></div>` с разрывом на `<br>` даёт на обеих страницах `span.rank-hrs`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `"Разбивка раздела на страницы A4"`

### Task 3: Страницы A4 у посетителя

**Files:**
- Create: `src/charter/pages.js`, `src/styles/document.css`, `public/assets/page-web.svg`, `tests/e2e/a4.spec.js`
- Modify: `index.html` (вместо `.paper` с `.paper-meta` — `<div class="paper-stack" id="paperStack">`; шрифт IBM Plex Serif в ссылке Google Fonts; viewport без запрета масштаба), `src/charter/render.js`, `src/charter/paper-turn.js`, `src/styles/layout.css`, `src/styles/content.css`, `src/main.js`, `tests/e2e/visitor.spec.js`, `tests/e2e/roundtrip.spec.js`, `tests/e2e/helpers.js`

**Interfaces:**
- Consumes: Task 2 `paginateSection`.
- Produces:
  - `renderPages(stack: HTMLElement, { pages: HTMLElement[], section: {id,label,num}, revision: number }) → void` — каждая страница `article.a4-page` > `header.a4-head` + (на первой) `.a4-title` + `div.a4-body` + `footer.a4-foot` + `svg/img.a4-web`.
  - `view` (из `mountCharter`) сохраняет `show(id)`, `update(charter)`, `currentId()` и событие `charter:section-shown`; добавляет `view.setMode('read'|'edit')`, `view.editHost(): HTMLElement` (в режиме `edit` — `.a4-body` единственного листа, это и есть `#right-page-content`), `view.renderPreview(html: string)`, `view.relayout()`.
  - `--sheet-zoom` пересчитывается на resize (debounce 150 мс).
- Пересчёт страниц: после `document.fonts.ready`, после `load` каждой картинки раздела (одна перераскладка на пачку, debounce 100 мс), на resize разбивка НЕ пересчитывается — она не зависит от масштаба (меряется при zoom 1 в измерительном хосте вне потока), меняется только `--sheet-zoom`, при realtime-обновлении.

- [ ] **Step 1: Failing tests** — e2e: у раздела 2 фикстуры ≥ 2 `article.a4-page`, у всех одинаковые `offsetWidth/offsetHeight` (794×1123 при ширине окна 1440); шапка содержит «KURODZAKURA S.E. · ОТДЕЛ PORTIA» и «ДОК. № 02»; первая страница содержит «УСТАВ ОТДЕЛА «PORTIA»» и «РАЗДЕЛ 02 — Правила» (из фикстуры), колонтитул «СТР. 1 ИЗ M»; нет `.paper-meta`; размер страниц одинаков на всех 8 разделах; при 375 px `--sheet-zoom` < 0.5, `scrollWidth <= 375`, наведение/фокус подсказки показывает `.tooltip-box` в видимой области; картинка, загруженная с задержкой 1 с, приводит к ровно одной перераскладке (счётчик через `testHook.layoutCount`); `roundtrip.spec` сравнивает постранично и проходит (порог 0.01).
- [ ] **Step 2:** FAIL. **Step 3:** Implement (перелистывание анимирует стопку). **Step 4:** полный прогон PASS; сам посмотреть скриншоты 1440 и 375 и сравнить с макетом «А» (без штампа).
- [ ] **Step 5: Commit** `"Страницы A4 в архивном стиле"`

### Task 4: Редактор — лист с пунктиром разрывов и предпросмотр страниц

**Files:**
- Create: `src/editor/page-breaks.js`, `tests/e2e/editor-a4.spec.js`
- Modify: `src/editor/editor-view.js`, `src/styles/editor.css`

**Interfaces:**
- Consumes: Task 3 `view.setMode`, `view.editHost`, `view.renderPreview`; Task 2 `paginateSection` (`breakTops`).
- Produces: `createPageBreaks(host: HTMLElement, getHtml: () => string) → { refresh(): void, destroy(): void }` — рисует поверх листа пунктирные линии с подписью «— стр. k —» на `breakTops`; `refresh` с debounce 300 мс на `editor:change`.
- Предпросмотр: TipTap скрывается, не уничтожается; `view.renderPreview(getHtml())`; возврат — редактор на прежнем месте, история отмен цела.

- [ ] **Step 1: Failing tests** — в режиме правки один лист `.a4-page.is-editing` с шапкой; число пунктирных линий = (число страниц в предпросмотре − 1); y каждой линии совпадает с началом соответствующей страницы в предпросмотре в пределах 2 px (сравнение по тексту первой строки страницы); после ввода абзаца пунктир сдвигается; «Предпросмотр» → `article.a4-page` ≥ 2 и нет contenteditable; «Вернуться к правке» → Ctrl+Z отменяет последнюю правку.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS (полный прогон).
- [ ] **Step 5: Commit** `"Редактор: пунктир страниц и предпросмотр A4"`

### Task 5: Клавиши, «Не сохранено: N», «Удалено · Вернуть»

**Files:**
- Create: `src/editor/shortcuts.js`, `src/editor/undo-toast.js`, `tests/unit/shortcuts.test.js`, `tests/e2e/editor-keys.spec.js`
- Modify: `src/editor/editor-view.js`, `src/editor/save.js`, `src/editor/sections-panel.js`, `src/editor/dialogs.js`, `src/styles/editor.css`

**Interfaces:**
- Produces:
  - `shortcutOf(event: { ctrlKey, metaKey, altKey, shiftKey, code }): 'save'|'undo'|'redo'|null` — ровно:
    ```js
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
    if (event.code === 'KeyS') return event.shiftKey ? null : 'save';
    if (event.code === 'KeyZ') return event.shiftKey ? 'redo' : 'undo';
    if (event.code === 'KeyY') return event.shiftKey ? null : 'redo';
    return null;
    ```
  - `session.changeCount(): number` — изменённые HTML разделов + добавленные + удалённые + 1, если список разделов (названия/порядок) отличается.
  - `showUndoToast(doc, { text: string, onUndo: () => void, ms = 6000 }) → { dismiss(): void }` — одна плашка за раз (новая заменяет старую), `role="status"`, кнопка «Вернуть».
- Подключение: обработчик `keydown` на `window` (capture) в режиме правки, `preventDefault` для `save` всегда; ничего не делает, если открыт `[role=dialog][aria-modal=true]`. Верхняя панель: «● Не сохранено: N» или «Сохранено». Плашка после «Удалить» раздела (sections-panel) — «Вернуть» восстанавливает раздел с его HTML и местом.

- [ ] **Step 1: Failing tests** — unit: таблица `shortcutOf` (KeyS/KeyZ/KeyY с Ctrl, Meta, Shift, Alt; `code` при русской раскладке тот же). e2e: Ctrl+S (dispatch `code: 'KeyS'`, `key: 'ы'`) отправляет RPC; Ctrl+Y повторяет; при открытом диалоге Ctrl+S не отправляет; правка двух разделов → «Не сохранено: 2», переименование ещё +1; удаление раздела → плашка «Удалено · Вернуть», клик «Вернуть» возвращает раздел на место; через 6 с плашка исчезает.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `"Клавиши PORTIA OS, счётчик несохранённого, «Удалено · Вернуть»"`

### Task 6: «Заменить ▾» для картинок и мультивыделение

**Files:**
- Create: `src/editor/image-menu.js`, `src/editor/multi-select.js`, `tests/e2e/editor-media-multi.spec.js`
- Modify: `src/editor/editor-view.js`, `src/editor/toolbar.js`, `src/editor/schema/index.js` (подключить плагин), `src/styles/editor.css`

**Interfaces:**
- Consumes: Task 5 `showUndoToast`; существующие диалоги картинки в `dialogs.js`, `isSafeMediaUrl`, `compressImage`/`store.uploadMedia` в `media.js`.
- Produces:
  - `openImageMenu(editor, pos: number, anchor: HTMLElement)` — пункты: «Заменить файлом», «Заменить ссылкой», «Ширина: 50 % / 75 % / 100 %», «Выравнивание: слева / по центру / справа», «Удалить» (→ плашка «Удалено · Вернуть»). Открывается одиночным кликом по картинке в режиме правки; Esc закрывает.
  - `MultiSelect` (расширение TipTap): Ctrl + выделение мышью добавляет диапазон (подсветка декорацией); обычный клик без Ctrl сбрасывает; `getExtraRanges(state): Array<{from,to}>`.
  - `applyToSelections(editor, run: (chain) => chain)` — применяет команду ко всем диапазонам (текущее выделение + дополнительные) в ОДНОЙ транзакции (одна `chain()` с `setTextSelection` перед каждым применением); все кнопки форматирования панели (толщина, курсив/подчёркивание/зачёркивание, цвет, фон, размер, стили устава) вызывают её.

- [ ] **Step 1: Failing tests** — клик по картинке → меню с 5 группами пунктов; «Ширина 50 %» → класс `media-width-50`; «Удалить» → картинки нет, «Вернуть» → вернулась; Ctrl+выделение двух слов в разных абзацах → «Жирный 700» → оба в `font-weight:700`; один Ctrl+Z отменяет оба.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `"«Заменить ▾» для картинок и мультивыделение"`

### Task 7: Руководство — добавление и управление карточками

**Files:**
- Create: `src/editor/leadership-view.js`, `tests/e2e/editor-leadership.spec.js`
- Modify: `src/editor/schema/leadership.js` (NodeView только в редакторе), `src/editor/insert.js`, `src/editor/toolbar.js` (пункт «+ Блок» → «Руководство»), `src/styles/editor.css`

**Interfaces:**
- Consumes: существующие `LeadershipGrid`/`LeadershipCard` (attrs `photoSrc, photoAlt, detailsHtml`), диалог карточки в `dialogs.js`, Task 5 `showUndoToast`.
- Produces: в режиме правки под каждой `.leadership-grid` кнопка «+ Добавить в руководство» (диалог карточки → новая карточка в конец сетки); на каждой карточке «↑», «↓», «Изменить», «Удалить» (→ «Удалено · Вернуть»); «+ Блок» → «Руководство» вставляет сетку с одной карточкой из диалога. Сериализация HTML (`getHTML()`) не меняется — элементы управления только в NodeView.

- [ ] **Step 1: Failing tests** — «+ Добавить в руководство» → заполнить ник/должность/описание/ссылку на фото → в `getPages()` новый `article.leadership-card` в конце сетки; «↑» у последней меняет порядок; «Удалить» + «Вернуть»; в `getHTML()` нет кнопок управления; «+ Блок» → «Руководство» в пустом разделе создаёт `.leadership-grid` с карточкой.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `"Руководство: добавление и управление карточками"`

### Task 8: Документация и проверка

**Files:**
- Modify: `docs/editor-guide.md`, `README.md`

- [ ] **Step 1:** Обновить `docs/editor-guide.md` (пунктир страниц, предпросмотр, клавиши, «Не сохранено: N», «Удалено · Вернуть», «Заменить ▾», Ctrl+выделение, руководство) и README (страницы A4, нить, анимации всегда).
- [ ] **Step 2:** `npm test`, `npx playwright test` дважды, `npm run build` → всё PASS; `npx vite preview` — просмотреть ПК и 375 px.
- [ ] **Step 3: Commit** `"Документация: страницы A4 и новые возможности редактора"`. Отправка в GitHub — только после разрешения владельца.
