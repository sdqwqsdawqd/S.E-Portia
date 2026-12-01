// Загиб бумаги: нижний угол листа (правый C = (W, H) — вперёд, левый C = (0, H) — назад) тянут в точку P.
// Линия сгиба — серединный перпендикуляр к отрезку CP. Всё, что по сторону угла от сгиба, срезается с листа
// (clip-path) и ложится поверх зеркальным отражением — это изнанка загнутой части («клапан»). Бумага не
// растягивается: площадь листа + клапана всегда равна площади страницы.

/** Отсечение многоугольника полуплоскостью (X − M)·n ≤ 0 (keep = -1) или ≥ 0 (keep = 1). */
function clipHalf(poly, m, n, keep) {
  const side = ([x, y]) => keep * ((x - m[0]) * n[0] + (y - m[1]) * n[1]);
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function polygonArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

const cornerOf = (W, H, corner) => (corner === 'left' ? [0, H] : [W, H]);

/**
 * @param {'right'|'left'} corner
 * @returns {{page: number[][], flap: number[][], m: number[], n: number[]}}
 *   page — что остаётся от листа; flap — загнутая часть на своём новом месте; n — нормаль сгиба к углу
 */
export function peelGeometry(W, H, [px, py], corner = 'right') {
  const rect = [[0, 0], [W, 0], [W, H], [0, H]];
  const [cx, cy] = cornerOf(W, H, corner);
  const dx = cx - px;
  const dy = cy - py;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return { page: rect, flap: [], m: [cx, cy], n: [corner === 'left' ? -Math.SQRT1_2 : Math.SQRT1_2, Math.SQRT1_2] };
  const n = [dx / len, dy / len];
  const m = [(cx + px) / 2, (cy + py) / 2];
  const page = clipHalf(rect, m, n, -1);
  const folded = clipHalf(rect, m, n, 1);
  const flap = folded.map(([x, y]) => {
    const d = (x - m[0]) * n[0] + (y - m[1]) * n[1];
    return [x - 2 * d * n[0], y - 2 * d * n[1]];
  });
  return { page, flap, m, n };
}

/** Угол в покое: маленький загиб под 45°. */
export function restPoint(W, H, size = 52, corner = 'right') {
  return corner === 'left' ? [size, H - size] : [W - size, H - size];
}

/** Куда уводить угол, чтобы лист целиком ушёл вверх через зажим. */
export function finalPoint(W, H, corner = 'right') {
  return corner === 'left' ? [2 * W, -1.6 * H] : [-W, -1.6 * H];
}

/** Угол листа без загиба. */
export function flatPoint(W, H, corner = 'right') {
  return cornerOf(W, H, corner);
}

const poly = (points, dx = 0, dy = 0) => `polygon(${points.map(([x, y]) => `${(x - dx).toFixed(1)}px ${(y - dy).toFixed(1)}px`).join(', ')})`;

/**
 * Рисует загибы на элементе листа (правый и/или левый нижний угол). Клапаны — отдельный слой рядом
 * с листом (у того же родителя), чтобы clip-path листа их не обрезал.
 * @param {HTMLElement} el
 */
export function createPeel(el) {
  const doc = el.ownerDocument;
  const layer = doc.createElement('div');
  layer.className = 'peel-layer';
  layer.setAttribute('aria-hidden', 'true');
  el.after(layer);

  const corners = {}; // corner → { point, lift, flap, g }
  const size = () => ({ W: el.offsetWidth, H: el.offsetHeight });

  function slot(corner) {
    if (!corners[corner]) {
      // Тень клапана — drop-shadow на обёртке (на самом клапане clip-path срезал бы её).
      const lift = doc.createElement('div');
      lift.className = 'peel-lift';
      const flap = doc.createElement('div');
      flap.className = 'peel-flap';
      flap.dataset.corner = corner;
      lift.appendChild(flap);
      layer.prepend(lift);
      corners[corner] = { point: null, lift, flap, g: null };
    }
    return corners[corner];
  }

  function place() {
    layer.style.left = `${el.offsetLeft}px`;
    layer.style.top = `${el.offsetTop}px`;
    const { W, H } = size();
    layer.style.width = `${W}px`;
    layer.style.height = `${H}px`;
  }

  function drawFlap(state, corner, W, H) {
    const { g, flap, lift, point } = state;
    if (!g.flap.length) {
      flap.hidden = true;
      return;
    }
    const xs = g.flap.map((p) => p[0]);
    const ys = g.flap.map((p) => p[1]);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    flap.hidden = false;
    flap.style.left = `${left}px`;
    flap.style.top = `${top}px`;
    flap.style.width = `${Math.max(...xs) - left}px`;
    flap.style.height = `${Math.max(...ys) - top}px`;
    flap.style.clipPath = poly(g.flap, left, top);
    // Свет и тень на изнанке: у сгиба темнее (бумага выгибается), к краю светлее.
    const angle = (Math.atan2(-g.n[0], g.n[1]) * 180) / Math.PI;
    flap.style.background = `linear-gradient(${angle.toFixed(1)}deg, #cfc6ae 0%, #ece6d6 22%, #f7f3e8 55%, #e4dcc8 100%)`;
    // Тень от клапана на листе тем шире, чем выше он поднят.
    const [cx, cy] = cornerOf(W, H, corner);
    const height = Math.min(1, Math.hypot(cx - point[0], cy - point[1]) / (W * 0.9));
    const sx = (corner === 'left' ? 1 : -1) * (2 + 6 * height);
    lift.style.filter = `drop-shadow(${sx.toFixed(1)}px ${(-2 - 5 * height).toFixed(1)}px ${(3 + 10 * height).toFixed(1)}px rgba(0, 0, 0, ${(0.28 + 0.12 * height).toFixed(2)}))`;
  }

  /** Угол corner — в точке point (угол на своём месте — лист там не загнут). */
  function set(point, corner = 'right') {
    place();
    const { W, H } = size();
    const state = slot(corner);
    state.point = point;
    state.g = peelGeometry(W, H, point, corner);
    drawFlap(state, corner, W, H);
    // Срезаются только стороны за линиями сгиба; всё остальное, в том числе за краями листа
    // (всплывающие подсказки), остаётся видимым.
    let keep = [[-2 * W, -2 * H], [3 * W, -2 * H], [3 * W, 3 * H], [-2 * W, 3 * H]];
    let folded = false;
    for (const s of Object.values(corners)) {
      if (!s.g?.flap.length) continue;
      folded = true;
      keep = clipHalf(keep, s.g.m, s.g.n, -1);
    }
    if (!folded) el.style.clipPath = '';
    else el.style.clipPath = keep.length > 2 ? poly(keep) : 'polygon(0 0, 0 0, 0 0)';
    return state.g;
  }

  /** Плавный переход угла из from в to; done — по окончании. Возвращает отмену. */
  function animate(from, to, ms, done, corner = 'right') {
    const win = doc.defaultView;
    const start = win.performance.now();
    let frame = 0;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const k = ease(t);
      set([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k], corner);
      if (t < 1) frame = win.requestAnimationFrame(step);
      else done?.();
    };
    set(from, corner);
    frame = win.requestAnimationFrame(step);
    return () => win.cancelAnimationFrame(frame);
  }

  function clear() {
    el.style.clipPath = '';
    layer.remove();
  }

  return { set, animate, clear, layer, size };
}
