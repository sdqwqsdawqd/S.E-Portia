// Листание страниц раздела: видна одна страница A4, под листом «◀ Стр. k из M ▶».
// Листать — кнопками, стрелками ←/→ и свайпом на телефоне. Все страницы остаются в DOM (размер и текст те же),
// невидимые просто скрыты, поэтому разбивка, поиск по тексту и перелистывание работают как прежде.
const SVG_NS = 'http://www.w3.org/2000/svg';
const SWIPE_MIN = 50;

function chevron(doc, direction) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', direction < 0 ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5');
  svg.appendChild(path);
  return svg;
}

function isTyping(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"]'));
}

/**
 * @param {HTMLElement} paper — #paperStack; панель встаёт сразу после него
 * @param {{turn: {captureCurrentSheet: Function, turnPaper: Function}, onChange?: (index:number, total:number) => void}} options
 */
export function createPager(paper, { turn, onChange }) {
  const doc = paper.ownerDocument;
  const win = doc.defaultView;

  const bar = doc.createElement('nav');
  bar.className = 'pager';
  bar.setAttribute('aria-label', 'Страницы раздела');
  bar.hidden = true;
  const button = (name, direction) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = `pager-btn pager-${direction < 0 ? 'prev' : 'next'}`;
    b.setAttribute('aria-label', name);
    b.title = name;
    b.appendChild(chevron(doc, direction));
    b.addEventListener('click', () => go(index + direction));
    return b;
  };
  const prev = button('Предыдущая страница', -1);
  const next = button('Следующая страница', 1);
  const label = doc.createElement('span');
  label.className = 'pager-label';
  label.setAttribute('aria-live', 'polite');
  bar.append(prev, label, next);
  paper.after(bar);

  let box = null;
  let index = 0;

  const pages = () => (box ? Array.from(box.querySelectorAll(':scope > article.a4-page')) : []);

  function apply() {
    const list = pages();
    list.forEach((page, i) => page.classList.toggle('is-current', i === index));
    bar.hidden = list.length <= 1;
    label.textContent = `Стр. ${index + 1} из ${list.length}`;
    prev.disabled = index <= 0;
    next.disabled = index >= list.length - 1;
    // Края следующих листов под верхним и загнутый уголок — пока есть куда листать.
    box.classList.toggle('has-more', index < list.length - 1);
    box.querySelectorAll('.page-corner').forEach((corner) => corner.remove());
    if (index < list.length - 1) {
      const corner = doc.createElement('span');
      corner.className = 'page-corner';
      corner.setAttribute('aria-hidden', 'true');
      corner.title = 'Следующая страница';
      corner.addEventListener('click', () => go(index + 1));
      list[index].appendChild(corner);
    }
    onChange?.(index, list.length);
  }

  /** Подключает стопку страниц; start — номер страницы (с нуля), лишний обрезается до последней. */
  function attach(container, start = 0) {
    if (box && box !== container) box.classList.remove('is-paged');
    box = container;
    box.classList.add('is-paged');
    index = Math.max(0, Math.min(start, pages().length - 1));
    apply();
  }

  function detach() {
    box?.classList.remove('is-paged', 'has-more');
    box?.querySelectorAll('.page-corner').forEach((corner) => corner.remove());
    box = null;
    index = 0;
    bar.hidden = true;
  }

  function go(target) {
    const total = pages().length;
    if (!box || target < 0 || target >= total || target === index) return;
    const snapshot = turn.captureCurrentSheet();
    const direction = target > index ? 1 : -1;
    index = target;
    apply();
    turn.turnPaper(snapshot, direction);
    // Если верх листа ушёл вверх (или под липкую шапку на телефоне), новая страница начинается с её верха.
    const top = paper.getBoundingClientRect().top;
    const offset = parseFloat(win.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0;
    if (top < offset) win.scrollTo({ top: Math.max(win.scrollY + top - offset - 12, 0) });
  }

  const abort = new AbortController();
  doc.addEventListener('keydown', (event) => {
    if (!box || bar.hidden || event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    if (isTyping(event.target) || doc.querySelector('.editor-dialog-backdrop')) return;
    event.preventDefault();
    go(index + (event.key === 'ArrowRight' ? 1 : -1));
  }, { signal: abort.signal });

  let touch = null;
  paper.addEventListener('touchstart', (event) => {
    // Лист увеличен пальцами — движение одним пальцем двигает увеличенный лист, а не листает.
    const zoomed = (win.visualViewport?.scale ?? 1) > 1.01;
    touch = event.touches.length === 1 && !zoomed ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { passive: true, signal: abort.signal });
  paper.addEventListener('touchend', (event) => {
    const end = event.changedTouches[0];
    if (!touch || !end || !box) return;
    const dx = end.clientX - touch.x;
    const dy = end.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
  }, { passive: true, signal: abort.signal });

  return {
    attach,
    detach,
    go,
    page: () => index,
    element: bar,
    destroy() {
      abort.abort();
      bar.remove();
    },
  };
}
