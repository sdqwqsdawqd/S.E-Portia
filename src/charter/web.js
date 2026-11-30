// Паутина в меню: связующие нити между пунктами и «затягивание» пункта, на котором долго стоят.
const SVG_NS = 'http://www.w3.org/2000/svg';
export const IDLE_WEB_DELAY = 16000;

export function makeSvgElement(doc, name, attributes = {}) {
  const element = doc.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

/** Угловые фрагменты сети на кнопке; подпись остаётся читаемой. */
export function addButtonWeb(button) {
  if (button.querySelector('.button-web')) return;
  const doc = button.ownerDocument;
  const web = makeSvgElement(doc, 'svg', {
    class: 'button-web', viewBox: '0 0 220 58', preserveAspectRatio: 'none', 'aria-hidden': 'true',
  });
  [
    'M4 55 C12 37 18 20 29 4 M4 55 C21 47 38 40 57 37 M4 55 C24 55 43 54 64 50',
    'M12 39 C26 34 39 33 51 35 M8 48 C26 45 42 45 60 48',
    'M216 3 C208 21 202 38 191 54 M216 3 C199 11 182 18 163 21 M216 3 C196 3 177 4 156 8',
    'M208 19 C194 24 181 25 169 23 M212 10 C194 13 178 13 160 10',
  ].forEach((d) => web.appendChild(makeSvgElement(doc, 'path', { d })));
  [[4, 55], [29, 4], [216, 3], [191, 54]].forEach(([cx, cy]) => {
    web.appendChild(makeSvgElement(doc, 'circle', { cx, cy, r: 1.45 }));
  });
  button.appendChild(web);
}

/** Нити между соседними пунктами списка. Возвращает redraw() для перерисовки после смены пунктов. */
export function addNavigationWeb(container, itemSelector) {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const web = makeSvgElement(doc, 'svg', { class: 'nav-web', 'aria-hidden': 'true' });
  container.prepend(web);

  const redraw = () => {
    const items = Array.from(container.querySelectorAll(itemSelector));
    const horizontal = container.classList.contains('mobile-tabs');
    const span = horizontal ? Math.max(container.scrollWidth, container.clientWidth) : container.clientWidth;
    const length = horizontal ? container.clientHeight : container.scrollHeight;
    web.setAttribute('width', span);
    web.setAttribute('height', length);
    web.setAttribute('viewBox', `0 0 ${span} ${length}`);
    web.replaceChildren();

    for (let index = 0; index < items.length - 1; index += 1) {
      const from = items[index];
      const to = items[index + 1];
      const start = horizontal
        ? { x: from.offsetLeft + from.offsetWidth * 0.72, y: from.offsetTop + from.offsetHeight * 0.38 }
        : { x: from.offsetLeft + 22, y: from.offsetTop + from.offsetHeight * 0.68 };
      const end = horizontal
        ? { x: to.offsetLeft + to.offsetWidth * 0.28, y: to.offsetTop + to.offsetHeight * 0.62 }
        : { x: to.offsetLeft + 22, y: to.offsetTop + to.offsetHeight * 0.32 };
      const middle = horizontal
        ? { x: (start.x + end.x) / 2, y: start.y + (index % 2 ? -13 : 13) }
        : { x: start.x + (index % 2 ? -14 : 14), y: (start.y + end.y) / 2 };
      web.appendChild(makeSvgElement(doc, 'path', {
        d: `M ${start.x} ${start.y} Q ${middle.x} ${middle.y} ${end.x} ${end.y}`,
      }));
      web.appendChild(makeSvgElement(doc, 'path', {
        d: horizontal
          ? `M ${start.x} ${start.y} L ${middle.x} ${middle.y} L ${end.x} ${end.y}`
          : `M ${start.x - 9} ${start.y} L ${middle.x} ${middle.y} L ${end.x + 9} ${end.y}`,
      }));
      web.appendChild(makeSvgElement(doc, 'circle', {
        class: 'web-knot', cx: middle.x, cy: middle.y, r: 1.35,
      }));
    }
  };

  let alive = true;
  redraw();
  win.addEventListener('resize', redraw);
  doc.fonts?.ready.then(() => { if (alive) redraw(); });
  const destroy = () => {
    alive = false;
    win.removeEventListener('resize', redraw);
    web.remove();
  };
  return { redraw, destroy };
}

/** Через IDLE_WEB_DELAY на активном пункте нарастает паутина; при уходе — растворяется. */
export function createIdleWeb(doc, buttonSelector) {
  const win = doc.defaultView;
  let timer = null;
  function scheduleIdleWeb(targetId) {
    win.clearTimeout(timer);
    doc.querySelectorAll(buttonSelector).forEach((button) => {
      if (button.classList.contains('web-covered')) {
        button.classList.remove('web-covered');
        button.classList.add('web-dissolving');
        win.setTimeout(() => button.classList.remove('web-dissolving'), 760);
      }
    });
    timer = win.setTimeout(() => {
      doc.querySelectorAll(buttonSelector).forEach((button) => {
        if (button.dataset.target === targetId) {
          button.classList.remove('web-dissolving');
          button.classList.add('web-covered');
        }
      });
    }, IDLE_WEB_DELAY);
  }
  scheduleIdleWeb.cancel = () => win.clearTimeout(timer);
  return scheduleIdleWeb;
}
