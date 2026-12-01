// Листание страниц раздела: видна одна страница A4, под листом «◀ Стр. k из M ▶».
// Листать — кнопками, стрелками ←/→ и свайпом на телефоне. Все страницы остаются в DOM (размер и текст те же),
// невидимые просто скрыты, поэтому разбивка, поиск по тексту и перелистывание работают как прежде.
import { createPeel, restPoint } from './peel.js';
import { motionOn } from './motion.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Загиб уголка в покое и под мышью — по ширине листа (на телефоне меньше, чтобы не закрыть номер страницы).
const restSize = (W) => Math.round(Math.min(52, W * 0.09));
const hoverSize = (W) => Math.round(Math.min(74, W * 0.13));
const TURN_SHARE = 0.32; // дальше этой доли диагонали — отпущенный лист переворачивается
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
    list.forEach((page, i) => {
      page.classList.toggle('is-current', i === index);
      // Следующая страница уже лежит под текущей: под загибом видно её, а не пустой лист.
      page.classList.toggle('is-next', i === index + 1);
    });
    bar.hidden = list.length <= 1;
    label.textContent = `Стр. ${index + 1} из ${list.length}`;
    prev.disabled = index <= 0;
    next.disabled = index >= list.length - 1;
    // Края следующих листов под верхним и загнутый уголок самого листа — пока есть куда листать.
    box.classList.toggle('has-more', index < list.length - 1);
    setRest();
    onChange?.(index, list.length);
  }

  // ---- Уголок листа: маленький загиб, его можно потянуть рукой ----
  let rest = null; // { peel, page, stop }

  function clearRest() {
    rest?.stop?.();
    rest?.peel.clear();
    rest = null;
  }

  /** grow — уголок плавно отгибается из ровного листа (после перелистывания). */
  function setRest({ grow = false } = {}) {
    clearRest();
    const list = pages();
    if (!box || index >= list.length - 1) return;
    const page = list[index];
    const peel = createPeel(page);
    const { W, H } = peel.size();
    const target = restPoint(W, H, restSize(W));
    rest = { peel, page, point: target, stop: null };
    if (grow && motionOn(doc)) {
      peel.set([W, H]);
      rest.stop = peel.animate([W, H], target, 320, null);
    } else {
      peel.set(target);
    }
    const grip = doc.createElement('span');
    grip.className = 'peel-grip';
    grip.title = 'Следующая страница — нажмите или потяните за уголок';
    peel.layer.appendChild(grip);
    wireGrip(grip, rest);
  }

  function ease(state, to, ms = 180) {
    state.stop?.();
    // Анимации выключены — уголок встаёт на место сразу.
    if (motionOn(doc)) state.stop = state.peel.animate(state.point, to, ms, null);
    else state.peel.set(to);
    state.point = to;
  }

  /** Пока прежний лист уходит, уголок нового ровный (иначе срез угла виден под уходящим листом). */
  function flattenRest() {
    if (!rest) return;
    rest.stop?.();
    const { W, H } = rest.peel.size();
    rest.point = [W, H];
    rest.peel.set(rest.point);
  }

  function wireGrip(grip, state) {
    const { W, H } = state.peel.size();
    grip.addEventListener('pointerenter', () => { if (!state.dragging) ease(state, restPoint(W, H, hoverSize(W))); });
    grip.addEventListener('pointerleave', () => { if (!state.dragging) ease(state, restPoint(W, H, restSize(W))); });
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      grip.setPointerCapture?.(event.pointerId);
      state.stop?.();
      state.dragging = true;
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      const toPage = (e) => {
        const rect = state.page.getBoundingClientRect();
        const scale = rect.width / W || 1;
        return [(e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale];
      };
      // Анимации выключены — лист не тянется за рукой: нажатие просто перелистывает.
      const follow = motionOn(doc);
      let frame = 0;
      const onMove = (e) => {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 6) moved = true;
        if (!moved || !follow) return;
        const [x, y] = toPage(e);
        state.point = [Math.min(W, Math.max(-W, x)), Math.min(H, Math.max(-H, y))];
        // Не чаще одного раза за кадр: движения мыши приходят чаще, чем экран успевает рисовать.
        if (!frame) {
          frame = win.requestAnimationFrame(() => {
            frame = 0;
            if (state.dragging) state.peel.set(state.point);
          });
        }
      };
      const onUp = () => {
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onCancel);
        state.dragging = false;
        if (frame) win.cancelAnimationFrame(frame);
        frame = 0;
        const pulled = Math.hypot(W - state.point[0], H - state.point[1]) / Math.hypot(W, H);
        if (!moved || !follow || pulled > TURN_SHARE) go(index + 1, { from: follow ? state.point : undefined });
        else ease(state, restPoint(W, H, restSize(W)), 260);
      };
      const onCancel = () => {
        moved = true;
        state.point = state.point ?? restPoint(W, H, restSize(W));
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onCancel);
        state.dragging = false;
        ease(state, restPoint(W, H, restSize(W)), 260);
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
      grip.addEventListener('pointercancel', onCancel);
    });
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
    clearRest();
    pages().forEach((page) => page.classList.remove('is-current', 'is-next'));
    box?.classList.remove('is-paged', 'has-more');
    box = null;
    index = 0;
    bar.hidden = true;
  }

  function go(target, { from } = {}) {
    const total = pages().length;
    if (!box || target < 0 || target >= total || target === index) return;
    const snapshot = turn.captureCurrentSheet();
    const direction = target > index ? 1 : -1;
    // Вперёд загиб продолжается с того места, где был уголок (в покое или под рукой).
    const start = direction > 0 ? (from ?? rest?.point) : undefined;
    index = target;
    apply();
    // Экран не прокручивается: читатель остаётся там, где перелистнул.
    turn.turnPaper(snapshot, direction, { from: start });
  }

  const abort = new AbortController();
  // Перелистывание: пока уходит прежний лист, уголок нового ровный; потом плавно отгибается.
  paper.addEventListener('paper:turning', () => flattenRest(), { signal: abort.signal });
  paper.addEventListener('paper:turned', () => { if (box) setRest({ grow: true }); }, { signal: abort.signal });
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
