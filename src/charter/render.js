import { changelogHtml, isLogSection } from '../data/changelog.js';
import { sanitizeCharterHtml } from '../data/sanitize.js';
import { createStringNav } from './string-nav.js';
import { createPaperTurn } from './paper-turn.js';
import { createPager } from './pager.js';
import { paginateSection } from './paginate.js';
import { createPage, measureMetrics, measureHost, renderPages, PAGE_WIDTH } from './pages.js';
import { testHook } from '../test-hook.js';

const PAGE_HEIGHT = 1123;
const MIN_FIT_ZOOM = 0.75;
const PAGER_ROOM = 72; // панель листания под листом и отступ

const NAVS = [
  { selector: '.nav-list', item: 'nav-item', num: 'nav-num', label: 'nav-label' },
  { selector: '#mobileTabs', item: 'mobile-pill', num: 'pill-num', label: 'pill-label' },
];

/**
 * Показывает устав в готовом каркасе index.html.
 * @param {Document} root
 * @param {{pages:Record<string,string>, sections:Array<{id,label,num}>, revision:number, source:string}} charter
 */
export function mountCharter(root, charter) {
  const doc = root;
  const win = doc.defaultView;
  const paper = doc.getElementById('paperStack');
  const content = doc.getElementById('right-page-content');
  const status = doc.getElementById('charterStatus');
  const turn = createPaperTurn(paper);
  const pager = createPager(paper, { turn, onChange: (index) => markSubnav(index) });

  const navs = NAVS
    .map((nav) => ({ ...nav, container: doc.querySelector(nav.selector) }))
    .filter((nav) => nav.container);

  let state = charter;
  let currentId = null;

  function sectionIndex(id) {
    return state.sections.findIndex((s) => s.id === id);
  }

  function renderNav() {
    for (const nav of navs) {
      nav.container.querySelectorAll('[data-target]').forEach((button) => button.remove());
      for (const section of state.sections) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = nav.item;
        button.dataset.target = section.id;
        const num = doc.createElement('span');
        num.className = nav.num;
        num.textContent = section.num;
        const label = doc.createElement('span');
        label.className = nav.label;
        label.textContent = section.label;
        button.append(num, label);
        nav.container.appendChild(button);
      }
    }
  }

  function markActive(id) {
    for (const nav of navs) {
      nav.container.querySelectorAll('[data-target]').forEach((button) => {
        const active = button.dataset.target === id;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
    const tabs = doc.getElementById('mobileTabs');
    const pill = tabs?.querySelector(`[data-target="${CSS.escape(id)}"]`);
    if (pill && tabs.clientWidth) {
      // Только горизонтальная прокрутка вкладок, страница не дёргается.
      tabs.scrollTo({ left: pill.offsetLeft - (tabs.clientWidth - pill.offsetWidth) / 2, behavior: 'smooth' });
    }
  }

  let mode = 'read';
  let previewing = false;
  let relayoutTimer = 0;

  // Лист уменьшается целиком, чтобы страница A4 помещалась по ширине; разбивка от масштаба не зависит.
  // На компьютере при чтении (и в предпросмотре) страница ещё и вписывается по высоте экрана, но не мельче 75 %.
  function applyZoom() {
    const area = paper.parentElement;
    const style = win.getComputedStyle(area);
    const available = area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    let zoom = Math.min(1, Math.max(0.1, available / PAGE_WIDTH));
    const desktop = win.matchMedia('(min-width: 901px)').matches;
    if (desktop && (mode === 'read' || previewing)) {
      const room = win.innerHeight - parseFloat(style.paddingTop) - PAGER_ROOM;
      zoom = Math.min(zoom, Math.max(MIN_FIT_ZOOM, Math.min(1, room / PAGE_HEIGHT)));
    }
    paper.style.setProperty('--sheet-zoom', String(Math.round(zoom * 1000) / 1000));
  }

  function scheduleRelayout() {
    win.clearTimeout(relayoutTimer);
    relayoutTimer = win.setTimeout(() => {
      const section = state.sections.find((s) => s.id === currentId);
      if (section && mode === 'read') layout(section, pager.page());
    }, 100);
  }

  // Картинки, ещё не загруженные при разбивке, меняют высоту: одна перераскладка после их загрузки.
  // Каждый адрес картинки ждём один раз: битая картинка (404) не «загрузится» и в новом листе,
  // и без этого запоминания вызывала бы перераскладку снова и снова.
  const settledImages = new Set();
  function watchImages() {
    const pending = Array.from(content.querySelectorAll('img'))
      .filter((img) => !img.complete && !settledImages.has(img.currentSrc || img.src));
    pending.forEach((img) => {
      const settle = () => {
        settledImages.add(img.currentSrc || img.src);
        scheduleRelayout();
      };
      img.addEventListener('load', settle, { once: true });
      img.addEventListener('error', settle, { once: true });
    });
  }

  /** Разбивка HTML раздела на страницы (та же для посетителя, предпросмотра и пунктира редактора). */
  function paginate(section, html) {
    const metrics = measureMetrics(doc, section);
    const host = measureHost(doc, metrics.width);
    // Тест: один раз разбивка «не видит» высоту картинок (как будто они ещё грузились).
    let blind = null;
    if (testHook?.underMeasureImagesOnce) {
      testHook.underMeasureImagesOnce = false;
      blind = doc.createElement('style');
      blind.textContent = '.a4-measure img { height: 0 !important; }';
      doc.head.appendChild(blind);
    }
    try {
      return paginateSection(sanitizeCharterHtml(html ?? ''), {
        doc, measureHost: host, firstHeight: metrics.firstHeight, pageHeight: metrics.pageHeight,
      });
    } finally {
      blind?.remove();
    }
  }

  // Страховка: если текст или картинка на показанной странице вылезли за низ листа (картинка догрузилась,
  // шрифт сменился — что угодно, что разбивка не увидела), раздел раскладывается заново. Не больше 3 раз подряд.
  const MAX_HEALS = 3;
  let heals = 0;
  let overflowWatch = null;
  function pageOverflows() {
    return Array.from(content.querySelectorAll(':scope > article.a4-page')).some((sheet) => {
      const flow = sheet.querySelector('.a4-flow');
      const body = sheet.querySelector('.a4-body');
      if (!flow || !body || flow.hasAttribute('data-oversize') || sheet.classList.contains('is-tall')) return false;
      return flow.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom > 2;
    });
  }
  function watchOverflow() {
    overflowWatch?.disconnect();
    overflowWatch = null;
    if (mode !== 'read' || typeof win.ResizeObserver !== 'function') return;
    const check = () => {
      if (mode !== 'read' || !pageOverflows()) return;
      if (heals >= MAX_HEALS) return;
      heals += 1;
      scheduleRelayout();
    };
    overflowWatch = new win.ResizeObserver(check);
    content.querySelectorAll(':scope > article.a4-page .a4-flow').forEach((flow) => overflowWatch.observe(flow));
  }

  // Под текстом раздела «Логи» — автоматический журнал изменений (в правку редактора не входит).
  function withChangelog(section, html) {
    return isLogSection(section) ? `${html ?? ''}${changelogHtml(state.changelog ?? [])}` : html;
  }

  function layout(section, startPage = 0) {
    const { pages } = paginate(section, withChangelog(section, state.pages[section.id]));
    renderPages(content, { pages, section, revision: state.revision });
    pager.attach(content, startPage);
    if (!pageOverflows()) heals = 0;
    watchOverflow();
    renderSubnav(section);
    // Подсказки доступны с клавиатуры и по касанию (iOS): tabindex добавляется при показе, в текст устава не попадает.
    content.querySelectorAll('.tooltip').forEach((tip) => tip.setAttribute('tabindex', '0'));
    if (testHook) testHook.layoutCount = (testHook.layoutCount || 0) + 1;
    watchImages();
  }

  function renderSection(section, startPage = 0) {
    if (mode === 'edit') {
      overflowWatch?.disconnect();
      pager.detach();
      removeSubnav();
      content.replaceChildren(createPage(doc, {
        section, revision: state.revision, index: 0, total: 1, editing: true,
      }));
      return;
    }
    layout(section, startPage);
  }

  // Страницы открытого раздела — маленькими пунктами «01.1, 01.2 …» под ним в меню слева.
  function removeSubnav() {
    doc.querySelectorAll('.nav-list .nav-sub').forEach((node) => node.remove());
  }

  function renderSubnav(section) {
    removeSubnav();
    const nav = doc.querySelector('.nav-list');
    const pages = Array.from(content.querySelectorAll(':scope > article.a4-page'));
    const owner = nav?.querySelector(`.nav-item[data-target="${CSS.escape(section.id)}"]`);
    if (owner && pages.length > 1) {
      const box = doc.createElement('div');
      box.className = 'nav-sub';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `Страницы раздела ${section.num}`);
      pages.forEach((sheet, i) => {
        const item = doc.createElement('button');
        item.type = 'button';
        item.className = 'nav-subitem';
        item.dataset.page = String(i);
        const num = doc.createElement('span');
        num.className = 'nav-subnum';
        num.textContent = `${section.num}.${i + 1}`;
        const text = doc.createElement('span');
        text.className = 'nav-sublabel';
        const heading = sheet.querySelector('.a4-flow .block-title, .a4-flow h2, .a4-flow h3');
        text.textContent = heading?.textContent.replace(/s+/g, ' ').trim() || 'продолжение';
        item.append(num, text);
        box.appendChild(item);
      });
      owner.after(box);
      markSubnav(pager.page());
    }
    strings.forEach((string) => string.redraw());
  }

  function markSubnav(index) {
    doc.querySelectorAll('.nav-list .nav-subitem').forEach((item) => {
      const on = Number(item.dataset.page) === index;
      item.classList.toggle('active', on);
      if (on) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
  }

  function renderStatus() {
    if (!status) return;
    status.textContent = state.source === 'backup'
      ? `Резервная копия · ред. ${state.revision}`
      : `Архив · ред. ${state.revision}`;
  }

  function announce(id) {
    doc.dispatchEvent(new CustomEvent('charter:section-shown', { detail: { id } }));
  }

  function show(id) {
    const index = Math.max(sectionIndex(id), 0);
    const section = state.sections[index];
    if (!section || section.id === currentId) return;

    const previousIndex = sectionIndex(currentId);
    const snapshot = currentId ? turn.captureCurrentSheet() : null;
    currentId = section.id;

    markActive(section.id);
    strings.forEach((string) => string.setActive(section.id));

    // Если лист прокручен далеко вниз, новый раздел начинается с его верха.
    const paperTop = paper.getBoundingClientRect().top + win.scrollY;
    const offset = parseFloat(win.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0;
    if (win.scrollY > paperTop - offset) win.scrollTo({ top: Math.max(paperTop - offset - 12, 0) });

    renderSection(section);
    turn.turnPaper(snapshot, index >= previousIndex ? 1 : -1);
    announce(section.id);
  }

  function update(next) {
    state = next;
    renderNav();
    strings.forEach((string) => string.redraw());
    renderStatus();

    const kept = state.sections.find((s) => s.id === currentId);
    if (!kept) {
      currentId = null;
      show(state.sections[0]?.id);
      return;
    }
    const scrollTop = win.scrollY;
    markActive(kept.id);
    strings.forEach((string) => string.setActive(kept.id, { pluck: false }));
    renderSection(kept, pager.page());
    win.scrollTo({ top: scrollTop });
    announce(kept.id);
  }

  renderNav();
  const abort = new AbortController();
  const strings = [];
  // Если сборка упала на полпути, снимаем всё, что успели навесить: повторная попытка начинается с чистого листа.
  const teardown = () => {
    abort.abort();
    pager.destroy();
    strings.forEach((string) => string.destroy());
    for (const nav of navs) nav.container.querySelectorAll('[data-target]').forEach((button) => button.remove());
  };
  try {
    navs.forEach((nav) => strings.push(createStringNav(nav.container, `.${nav.item}`, {
      orientation: nav.selector === '.nav-list' ? 'vertical' : 'horizontal',
    })));
    for (const nav of navs) {
      nav.container.addEventListener('click', (event) => {
        const sub = event.target.closest('.nav-subitem');
        if (sub) {
          pager.go(Number(sub.dataset.page));
          return;
        }
        const button = event.target.closest('[data-target]');
        if (button) show(button.dataset.target);
      }, { signal: abort.signal });
    }
    if (testHook?.failMountOnce) {
      testHook.failMountOnce = false;
      throw new Error('mount_failed');
    }
    renderStatus();
    show(state.sections[0]?.id);
  } catch (error) {
    teardown();
    throw error;
  }

  applyZoom();
  win.addEventListener('resize', applyZoom, { signal: abort.signal });
  doc.fonts?.ready.then(() => {
    if (!abort.signal.aborted && mode === 'read' && currentId) scheduleRelayout();
  });

  return {
    show,
    update,
    currentId: () => currentId,
    /** 'read' — страницы A4; 'edit' — один лист для редактора. */
    setMode(next) {
      if (next === mode) return;
      mode = next;
      const section = state.sections.find((s) => s.id === currentId);
      if (section) renderSection(section);
      applyZoom();
    },
    editHost: () => content.querySelector('.a4-page.is-editing .a4-body'),
    /** Где в длинном листе редактора начнутся страницы 2, 3, … для данного HTML. */
    measureBreaks(html) {
      const section = state.sections.find((s) => s.id === currentId);
      return section ? paginate(section, html).breakTokens : [];
    },
    /** Предпросмотр: настоящие страницы поверх скрытого (не уничтоженного) листа редактора; null — убрать. */
    renderPreview(html) {
      content.querySelectorAll('.a4-preview').forEach((node) => node.remove());
      const sheet = content.querySelector('.a4-page.is-editing');
      if (html === null) {
        if (sheet) sheet.hidden = false;
        pager.detach();
        previewing = false;
        applyZoom();
        return;
      }
      const section = state.sections.find((s) => s.id === currentId);
      if (!section) return;
      const box = doc.createElement('div');
      box.className = 'a4-preview paper-pages';
      renderPages(box, { pages: paginate(section, withChangelog(section, html)).pages, section, revision: state.revision });
      box.querySelectorAll('.tooltip').forEach((tip) => tip.setAttribute('tabindex', '0'));
      if (sheet) sheet.hidden = true;
      content.appendChild(box);
      pager.attach(box, 0);
      previewing = true;
      applyZoom();
    },
    relayout: scheduleRelayout,
    /** Номер показанной страницы (с нуля) и переход на другую. */
    page: () => pager.page(),
    setPage: (n) => pager.go(n),
  };
}
