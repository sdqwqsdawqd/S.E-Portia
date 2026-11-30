import { sanitizeCharterHtml } from '../data/sanitize.js';
import { addButtonWeb, addNavigationWeb, createIdleWeb } from './web.js';
import { SpiderWalker } from './spider.js';
import { createPaperTurn } from './paper-turn.js';
import { testHook } from '../test-hook.js';

const pad = (n) => String(n).padStart(2, '0');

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
  const paper = doc.querySelector('.paper');
  const content = doc.getElementById('right-page-content');
  const number = doc.getElementById('paperSectionNumber');
  const eyebrow = doc.getElementById('paperEyebrow');
  const status = doc.getElementById('charterStatus');
  const turn = createPaperTurn(paper);

  const navs = NAVS
    .map((nav) => ({ ...nav, container: doc.querySelector(nav.selector) }))
    .filter((nav) => nav.container);
  const scheduleIdleWeb = createIdleWeb(doc, navs.map((nav) => `.${nav.item}`).join(', '));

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
        addButtonWeb(button);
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

  function renderSection(section) {
    number.textContent = section.num;
    eyebrow.textContent = `Раздел ${section.num} из ${pad(state.sections.length)} — ${section.label}`;
    content.innerHTML = sanitizeCharterHtml(state.pages[section.id] ?? '');
    // Подсказки доступны с клавиатуры и по касанию (iOS): tabindex добавляется при показе, в текст устава не попадает.
    content.querySelectorAll('.tooltip').forEach((tip) => tip.setAttribute('tabindex', '0'));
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
    walkers.forEach((walker) => walker.walkTo(section.id));
    scheduleIdleWeb(section.id);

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
    webs.forEach((web) => web.redraw());
    renderStatus();

    const kept = state.sections.find((s) => s.id === currentId);
    if (!kept) {
      currentId = null;
      show(state.sections[0]?.id);
      return;
    }
    const scrollTop = win.scrollY;
    markActive(kept.id);
    walkers.forEach((walker) => walker.walkTo(kept.id));
    renderSection(kept);
    win.scrollTo({ top: scrollTop });
    announce(kept.id);
  }

  renderNav();
  const abort = new AbortController();
  const webs = [];
  const walkers = [];
  // Если сборка упала на полпути, снимаем всё, что успели навесить: повторная попытка начинается с чистого листа.
  const teardown = () => {
    abort.abort();
    scheduleIdleWeb.cancel();
    webs.forEach((web) => web.destroy());
    walkers.forEach((walker) => walker.destroy());
    for (const nav of navs) nav.container.querySelectorAll('[data-target]').forEach((button) => button.remove());
  };
  try {
    navs.forEach((nav) => webs.push(addNavigationWeb(nav.container, `.${nav.item}`)));
    navs.forEach((nav) => walkers.push(new SpiderWalker(nav.container, `.${nav.item}`)));
    for (const nav of navs) {
      nav.container.addEventListener('click', (event) => {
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

  return {
    show,
    update,
    currentId: () => currentId,
  };
}
