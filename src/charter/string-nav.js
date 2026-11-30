// Нить-струна в меню разделов: в покое неподвижна, при переходе «щипок» с затухающими колебаниями.
const SVG_NS = 'http://www.w3.org/2000/svg';
const FREQUENCY = 5.5;
const DECAY = 4.2;
const PLUCK_AMP = 7;
const HOVER_AMP = 1.6;
const KNOT_EASE = 0.18;
const KNOT_R = 1.8;
const ACTIVE_R = 3.6;
const INSET = 10;

/** Смещение струны в момент t (с) после щипка с амплитудой amp. */
export function stringOffset(t, amp) {
  return amp * Math.exp(-DECAY * t) * Math.sin(2 * Math.PI * FREQUENCY * t);
}

/**
 * @param {HTMLElement} container — список кнопок раздела (.nav-list или #mobileTabs)
 * @param {string} itemSelector
 * @param {{orientation: 'vertical'|'horizontal'}} options
 */
export function createStringNav(container, itemSelector, { orientation }) {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const vertical = orientation === 'vertical';
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `string-nav string-nav--${orientation}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  const knots = doc.createElementNS(SVG_NS, 'g');
  svg.append(path, knots);
  container.prepend(svg);

  let length = 0;
  let positions = [];
  let activeId = null;
  let knotPos = 0;
  let knotTarget = 0;
  let pluckAt = 0;
  let pluckAmp = 0;
  let pluckStart = 0;
  let frame = 0;

  const items = () => Array.from(container.querySelectorAll(itemSelector));

  function measure() {
    length = vertical ? container.scrollHeight : Math.max(container.scrollWidth, container.clientWidth);
    const cross = vertical ? container.scrollWidth : container.clientHeight;
    svg.setAttribute('width', vertical ? INSET * 2 : length);
    svg.setAttribute('height', vertical ? length : cross);
    svg.setAttribute('viewBox', vertical ? `0 0 ${INSET * 2} ${length}` : `0 0 ${length} ${cross}`);
    positions = items().map((item) => ({
      id: item.dataset.target,
      at: vertical ? item.offsetTop + item.offsetHeight / 2 : item.offsetLeft + item.offsetWidth / 2,
    }));
  }

  // Линия струны проходит через base; щипок — изгиб квадратичной кривой в точке pluckAt.
  function base() {
    return vertical ? INSET : (Number(svg.getAttribute('height')) || 0) - 4;
  }

  function bendAt(pos, bend) {
    if (!bend || !length) return 0;
    const share = pos <= pluckAt ? pos / (pluckAt || 1) : (length - pos) / ((length - pluckAt) || 1);
    return bend * Math.max(0, Math.min(1, share));
  }

  function point(along, across) {
    return vertical ? `${across} ${along}` : `${along} ${across}`;
  }

  function draw(bend) {
    const b = base();
    path.setAttribute('d', bend
      ? `M${point(0, b)} Q${point(pluckAt, b + bend * 2)} ${point(length, b)}`
      : `M${point(0, b)} L${point(length, b)}`);
    knots.replaceChildren();
    for (const { at } of positions) {
      const c = doc.createElementNS(SVG_NS, 'circle');
      const across = b + bendAt(at, bend);
      c.setAttribute(vertical ? 'cx' : 'cy', across);
      c.setAttribute(vertical ? 'cy' : 'cx', at);
      c.setAttribute('r', KNOT_R);
      knots.appendChild(c);
    }
    if (activeId !== null) {
      const big = doc.createElementNS(SVG_NS, 'circle');
      big.setAttribute(vertical ? 'cx' : 'cy', b + bendAt(knotPos, bend));
      big.setAttribute(vertical ? 'cy' : 'cx', knotPos);
      big.setAttribute('r', ACTIVE_R);
      big.setAttribute('class', 'string-knot-active');
      knots.appendChild(big);
    }
  }

  function tick(now) {
    frame = 0;
    const t = (now - pluckStart) / 1000;
    const bend = stringOffset(t, pluckAmp);
    knotPos += (knotTarget - knotPos) * KNOT_EASE;
    const ringing = Math.abs(pluckAmp * Math.exp(-DECAY * t)) > 0.05;
    const moving = Math.abs(knotTarget - knotPos) > 0.3;
    if (!moving) knotPos = knotTarget;
    draw(ringing ? bend : 0);
    if (ringing || moving) frame = win.requestAnimationFrame(tick);
  }

  function pluck(at, amp) {
    pluckAt = at;
    pluckAmp = amp;
    pluckStart = win.performance.now();
    if (!frame) frame = win.requestAnimationFrame(tick);
  }

  const positionOf = (id) => positions.find((p) => p.id === id)?.at;

  function setActive(id, { pluck: shouldPluck = true } = {}) {
    measure();
    const at = positionOf(id);
    if (at === undefined) return;
    const first = activeId === null;
    activeId = id;
    knotTarget = at;
    if (first || !shouldPluck) {
      knotPos = at;
      draw(0);
      return;
    }
    pluck(at, PLUCK_AMP);
  }

  function redraw() {
    measure();
    if (activeId !== null) {
      knotTarget = positionOf(activeId) ?? knotTarget;
      if (!frame) knotPos = knotTarget;
    }
    if (!frame) draw(0);
  }

  const abort = new AbortController();
  container.addEventListener('pointerover', (event) => {
    const item = event.target.closest?.(itemSelector);
    if (!item || item.dataset.target === activeId || item.contains(event.relatedTarget)) return;
    const at = positionOf(item.dataset.target);
    if (at !== undefined && !frame) pluck(at, HOVER_AMP);
  }, { signal: abort.signal });
  win.addEventListener('resize', redraw, { signal: abort.signal });
  doc.fonts?.ready.then(() => { if (!abort.signal.aborted) redraw(); });

  redraw();

  return {
    setActive,
    redraw,
    destroy() {
      abort.abort();
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      svg.remove();
    },
  };
}
