// Пунктир «— стр. k —» на листе редактора: там же, где разорвутся страницы у посетителя.
// Разбивка считается на листе посетителя, а линия ставится у того же символа или картинки в редакторе,
// поэтому элементы, которые есть только в редакторе (кнопки руководства и т. п.), её не сдвигают.
import { tokenize } from '../charter/paginate.js';

const DELAY = 300;

function tokenTop({ node, index }) {
  if (index === null) return node.getBoundingClientRect().top;
  const range = node.ownerDocument.createRange();
  range.setStart(node, index);
  range.setEnd(node, index + 1);
  return range.getBoundingClientRect().top;
}

/**
 * @param {{ getHost: () => HTMLElement|null, getHtml: () => string, measureBreaks: (html: string) => number[] }} options
 *   measureBreaks возвращает номера меток (tokenize), с которых начинаются страницы 2, 3, …
 * @returns {{ refresh(): void, refreshNow(): void, destroy(): void }}
 */
export function createPageBreaks({ getHost, getHtml, measureBreaks }) {
  let timer = 0;
  let alive = true;
  const watched = new WeakSet();

  // Картинки и шрифты меняют высоту строк: после их загрузки пунктир пересчитывается.
  function watchLoads(host) {
    host.querySelectorAll('img').forEach((img) => {
      if (img.complete || watched.has(img)) return;
      watched.add(img);
      img.addEventListener('load', () => schedule(), { once: true });
      img.addEventListener('error', () => schedule(), { once: true });
    });
  }

  function draw() {
    const host = getHost();
    if (!alive || !host) return;
    host.querySelectorAll(':scope > .a4-break').forEach((line) => line.remove());
    const root = host.querySelector('.ProseMirror');
    if (!root) return;
    const indices = measureBreaks(getHtml());
    const tokens = tokenize(root);
    const hostTop = host.getBoundingClientRect().top;
    const doc = host.ownerDocument;
    indices.forEach((tokenIndex, i) => {
      const token = tokens[tokenIndex];
      if (!token) return;
      const line = doc.createElement('div');
      line.className = 'a4-break';
      line.setAttribute('aria-hidden', 'true');
      line.contentEditable = 'false';
      line.style.top = `${Math.round(tokenTop(token) - hostTop)}px`;
      const label = doc.createElement('span');
      label.textContent = `— стр. ${i + 2} —`;
      line.appendChild(label);
      host.appendChild(line);
    });
    watchLoads(host);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(draw, DELAY);
  }

  document.fonts?.ready.then(() => { if (alive) schedule(); });

  return {
    refresh: schedule,
    refreshNow() {
      clearTimeout(timer);
      draw();
    },
    destroy() {
      alive = false;
      clearTimeout(timer);
      getHost()?.querySelectorAll(':scope > .a4-break').forEach((line) => line.remove());
    },
  };
}
