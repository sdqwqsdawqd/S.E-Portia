// Пунктир «— стр. k —» на листе редактора: там же, где разорвутся страницы у посетителя.
const DELAY = 300;

/**
 * @param {{ getHost: () => HTMLElement|null, getHtml: () => string, measureBreaks: (html: string) => number[] }} options
 * @returns {{ refresh(): void, refreshNow(): void, destroy(): void }}
 */
export function createPageBreaks({ getHost, getHtml, measureBreaks }) {
  let timer = 0;
  let alive = true;

  function draw() {
    const host = getHost();
    if (!alive || !host) return;
    const tops = measureBreaks(getHtml());
    host.querySelectorAll(':scope > .a4-break').forEach((line) => line.remove());
    const doc = host.ownerDocument;
    tops.forEach((top, i) => {
      const line = doc.createElement('div');
      line.className = 'a4-break';
      line.setAttribute('aria-hidden', 'true');
      line.contentEditable = 'false';
      line.style.top = `${Math.round(top)}px`;
      const label = doc.createElement('span');
      label.textContent = `— стр. ${i + 2} —`;
      line.appendChild(label);
      host.appendChild(line);
    });
  }

  return {
    refresh() {
      clearTimeout(timer);
      timer = setTimeout(draw, DELAY);
    },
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
