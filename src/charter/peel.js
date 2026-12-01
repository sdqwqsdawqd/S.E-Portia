// Загиб бумаги: нижний правый угол листа C = (W, H) тянут в точку P. Линия сгиба — серединный перпендикуляр
// к отрезку CP. Всё, что по сторону угла от сгиба, срезается с листа (clip-path) и ложится поверх
// зеркальным отражением — это изнанка загнутой части («клапан»). Бумага не растягивается: площадь
// листа + клапана всегда равна площади страницы.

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

/**
 * @returns {{page: number[][], flap: number[][], m: number[], n: number[]}}
 *   page — что остаётся от листа; flap — загнутая часть на своём новом месте; n — нормаль сгиба к углу
 */
export function peelGeometry(W, H, [px, py]) {
  const rect = [[0, 0], [W, 0], [W, H], [0, H]];
  const dx = W - px;
  const dy = H - py;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return { page: rect, flap: [], m: [W, H], n: [Math.SQRT1_2, Math.SQRT1_2] };
  const n = [dx / len, dy / len];
  const m = [(W + px) / 2, (H + py) / 2];
  const page = clipHalf(rect, m, n, -1);
  const folded = clipHalf(rect, m, n, 1);
  const flap = folded.map(([x, y]) => {
    const d = (x - m[0]) * n[0] + (y - m[1]) * n[1];
    return [x - 2 * d * n[0], y - 2 * d * n[1]];
  });
  return { page, flap, m, n };
}

/** Угол в покое: маленький загиб под 45°. */
export function restPoint(W, H, size = 52) {
  return [W - size, H - size];
}

/** Куда уводить угол, чтобы лист целиком ушёл вверх через зажим. */
export function finalPoint(W, H) {
  return [-W, -1.6 * H];
}

const poly = (points, dx = 0, dy = 0) => `polygon(${points.map(([x, y]) => `${(x - dx).toFixed(1)}px ${(y - dy).toFixed(1)}px`).join(', ')})`;

/**
 * Рисует загиб на элементе листа. Клапан — отдельный слой рядом с листом (у того же родителя),
 * чтобы clip-path листа его не обрезал.
 * @param {HTMLElement} el
 */
export function createPeel(el) {
  const doc = el.ownerDocument;
  const layer = doc.createElement('div');
  layer.className = 'peel-layer';
  layer.setAttribute('aria-hidden', 'true');
  // Тень клапана — drop-shadow на обёртке (на самом клапане clip-path срезал бы её).
  const lift = doc.createElement('div');
  lift.className = 'peel-lift';
  const flap = doc.createElement('div');
  flap.className = 'peel-flap';
  lift.appendChild(flap);
  layer.appendChild(lift);
  el.after(layer);

  const size = () => ({ W: el.offsetWidth, H: el.offsetHeight });

  function place() {
    layer.style.left = `${el.offsetLeft}px`;
    layer.style.top = `${el.offsetTop}px`;
    const { W, H } = size();
    layer.style.width = `${W}px`;
    layer.style.height = `${H}px`;
  }

  function set(point) {
    place();
    const { W, H } = size();
    const g = peelGeometry(W, H, point);
    if (!g.flap.length) {
      el.style.clipPath = '';
      flap.hidden = true;
      return g;
    }
    // Срезается только сторона за линией сгиба; всё остальное, в том числе за краями листа
    // (всплывающие подсказки), остаётся видимым.
    const wide = [[-2 * W, -2 * H], [3 * W, -2 * H], [3 * W, 3 * H], [-2 * W, 3 * H]];
    const keep = clipHalf(wide, g.m, g.n, -1);
    el.style.clipPath = keep.length > 2 ? poly(keep) : 'polygon(0 0, 0 0, 0 0)';
    const xs = g.flap.map((p) => p[0]);
    const ys = g.flap.map((p) => p[1]);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const box = { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
    flap.hidden = false;
    flap.style.left = `${box.left}px`;
    flap.style.top = `${box.top}px`;
    flap.style.width = `${box.width}px`;
    flap.style.height = `${box.height}px`;
    flap.style.clipPath = poly(g.flap, box.left, box.top);
    // Свет и тень на изнанке: у сгиба темнее (бумага выгибается), к краю светлее.
    const angle = (Math.atan2(-g.n[0], g.n[1]) * 180) / Math.PI;
    flap.style.background = `linear-gradient(${angle.toFixed(1)}deg, #cfc6ae 0%, #ece6d6 22%, #f7f3e8 55%, #e4dcc8 100%)`;
    // Тень от клапана на листе тем шире, чем выше он поднят.
    const height = Math.min(1, Math.hypot(W - point[0], H - point[1]) / (W * 0.9));
    lift.style.filter = `drop-shadow(${(-2 - 6 * height).toFixed(1)}px ${(-2 - 5 * height).toFixed(1)}px ${(3 + 10 * height).toFixed(1)}px rgba(0, 0, 0, ${(0.28 + 0.12 * height).toFixed(2)}))`;
    return g;
  }

  /** Плавный переход угла из from в to; done — по окончании. Возвращает отмену. */
  function animate(from, to, ms, done) {
    const win = doc.defaultView;
    const start = win.performance.now();
    let frame = 0;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const k = ease(t);
      set([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]);
      if (t < 1) frame = win.requestAnimationFrame(step);
      else done?.();
    };
    set(from);
    frame = win.requestAnimationFrame(step);
    return () => win.cancelAnimationFrame(frame);
  }

  function clear() {
    el.style.clipPath = '';
    layer.remove();
  }

  return { set, animate, clear, layer, size };
}
