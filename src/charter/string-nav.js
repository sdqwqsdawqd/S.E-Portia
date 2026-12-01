// Нить-струна в меню разделов: в покое неподвижна, при переходе или наведении «щипок» с затухающими колебаниями.
// Щипок оттягивает струну острым углом в точке раздела (как настоящую струну); новые щипки складываются с ещё
// не затихшими, поэтому струна отзывается на каждое наведение.
import { motionOn } from './motion.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FREQUENCY = 5.5;
const DECAY = 4.2;
const PLUCK_AMP = 9;
const HOVER_AMP = 4;
const MAX_PLUCKS = 4;
const KNOT_EASE = 0.18;
const KNOT_R = 1.8;
const ACTIVE_R = 3.6;
const INSET = 10;
const END_PAD = 8;

/** Смещение струны в момент t (с) после щипка с амплитудой amp. */
export function stringOffset(t, amp) {
  return amp * Math.exp(-DECAY * t) * Math.sin(2 * Math.PI * FREQUENCY * t);
}

/** Форма оттянутой струны: 1 в точке щипка, линейно до 0 на концах. */
export function pluckShape(pos, pluckAt, length) {
  if (pos <= 0 || pos >= length) return 0;
  if (pos <= pluckAt) return pluckAt > 0 ? pos / pluckAt : 0;
  return length > pluckAt ? (length - pos) / (length - pluckAt) : 0;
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
  let cross = 0;
  let positions = [];
  let activeId = null;
  let knotPos = 0;
  let knotTarget = 0;
  let plucks = []; // { at, amp, start }
  let flash = null;
  let frame = 0;

  const items = () => Array.from(container.querySelectorAll(itemSelector));

  // Длина — по последнему пункту, а не по scrollHeight: в тот входит сама картинка струны,
  // и после удаления раздела струна не укорачивалась бы.
  function measure() {
    const list = items();
    const last = list[list.length - 1];
    const end = last ? (vertical ? last.offsetTop + last.offsetHeight : last.offsetLeft + last.offsetWidth) : 0;
    length = vertical ? end + END_PAD : Math.max(end, container.clientWidth);
    cross = vertical ? INSET * 2 : container.clientHeight;
    svg.setAttribute('width', vertical ? cross : length);
    svg.setAttribute('height', vertical ? length : cross);
    svg.setAttribute('viewBox', vertical ? `0 0 ${cross} ${length}` : `0 0 ${length} ${cross}`);
    positions = list.map((item) => ({
      id: item.dataset.target,
      at: vertical ? item.offsetTop + item.offsetHeight / 2 : item.offsetLeft + item.offsetWidth / 2,
    }));
  }

  function base() {
    return vertical ? INSET : cross - 4;
  }

  function point(along, across) {
    const a = Math.round(along * 10) / 10;
    const c = Math.round(across * 10) / 10;
    return vertical ? `${c} ${a}` : `${a} ${c}`;
  }

  // Отклонение струны в точке pos при текущих щипках (bends — смещение каждого щипка сейчас).
  // Сумма нескольких щипков плавно ограничена, чтобы струна не выходила за свою полосу
  // (на телефоне под вкладками места мало, снизу — всего несколько пикселей).
  function displacement(pos, bends) {
    let sum = 0;
    plucks.forEach((p, i) => { sum += bends[i] * pluckShape(pos, p.at, length); });
    const room = sum >= 0 ? cross - base() - 1 : base() - 1;
    return room > 0 ? room * Math.tanh(sum / room) : 0;
  }

  function draw(bends) {
    const b = base();
    const live = plucks.length > 0;
    const corners = live ? [...new Set(plucks.map((p) => p.at))].sort((x, y) => x - y) : [];
    const pts = [0, ...corners, length].map((at) => point(at, b + (live ? displacement(at, bends) : 0)));
    path.setAttribute('d', `M${pts[0]} ${pts.slice(1).map((p) => `L${p}`).join(' ')}`);
    const want = positions.length + (activeId !== null ? 1 : 0);
    while (knots.childElementCount < want) knots.appendChild(doc.createElementNS(SVG_NS, 'circle'));
    while (knots.childElementCount > want) knots.lastElementChild.remove();
    const circles = knots.children;
    positions.forEach(({ at }, i) => {
      const c = circles[i];
      c.setAttribute(vertical ? 'cx' : 'cy', b + (live ? displacement(at, bends) : 0));
      c.setAttribute(vertical ? 'cy' : 'cx', at);
      c.setAttribute('r', KNOT_R);
      c.removeAttribute('class');
    });
    if (activeId !== null) {
      const big = circles[positions.length];
      big.setAttribute(vertical ? 'cx' : 'cy', b + (live ? displacement(knotPos, bends) : 0));
      big.setAttribute(vertical ? 'cy' : 'cx', knotPos);
      big.setAttribute('r', ACTIVE_R);
      big.setAttribute('class', 'string-knot-active');
    }
  }

  function tick(now) {
    frame = 0;
    plucks = plucks.filter((p) => Math.abs(p.amp * Math.exp(-DECAY * ((now - p.start) / 1000))) > 0.05);
    const bends = plucks.map((p) => stringOffset((now - p.start) / 1000, p.amp));
    knotPos += (knotTarget - knotPos) * KNOT_EASE;
    const moving = Math.abs(knotTarget - knotPos) > 0.3;
    if (!moving) knotPos = knotTarget;
    draw(bends);
    if (plucks.length || moving) frame = win.requestAnimationFrame(tick);
  }

  // Короткая вспышка-кольцо там, где дёрнули струну.
  function flashAt(at) {
    flash?.remove();
    const ring = doc.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('class', 'string-flash');
    ring.setAttribute(vertical ? 'cx' : 'cy', base());
    ring.setAttribute(vertical ? 'cy' : 'cx', at);
    ring.setAttribute('r', ACTIVE_R + 2);
    svg.appendChild(ring);
    flash = ring;
    const done = () => {
      ring.remove();
      if (flash === ring) flash = null;
    };
    ring.addEventListener('animationend', done, { once: true });
    win.setTimeout(done, 700);
  }

  function pluck(at, amp) {
    if (!motionOn(doc)) return; // анимации выключены на сайте
    // Половинный сдвиг фазы не нужен: синус стартует с нуля, и новый щипок плавно добавляется к прежним.
    plucks.push({ at, amp, start: win.performance.now() });
    if (plucks.length > MAX_PLUCKS) plucks.shift();
    flashAt(at);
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
      if (!frame) draw([]);
      return;
    }
    pluck(at, PLUCK_AMP);
  }

  function redraw() {
    measure();
    plucks = plucks.filter((p) => p.at <= length);
    if (activeId !== null) {
      knotTarget = positionOf(activeId) ?? knotTarget;
      if (!frame) knotPos = knotTarget;
    }
    if (!frame) draw([]);
  }

  const abort = new AbortController();
  container.addEventListener('pointerover', (event) => {
    const item = event.target.closest?.(itemSelector);
    if (!item || item.contains(event.relatedTarget)) return;
    const at = positionOf(item.dataset.target);
    if (at !== undefined) pluck(at, item.dataset.target === activeId ? HOVER_AMP / 2 : HOVER_AMP);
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
