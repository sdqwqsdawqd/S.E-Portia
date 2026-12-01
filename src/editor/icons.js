// Значки редактора: линии 1.5 px на сетке 16×16, цвет — цвет текста кнопки.
const SVG_NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  undo: 'M6 3.5 2.5 7 6 10.5M2.5 7H10a3.5 3.5 0 0 1 0 7H8',
  redo: 'M10 3.5 13.5 7 10 10.5M13.5 7H6a3.5 3.5 0 0 0 0 7h2',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  edit: 'M10.5 2.5 13.5 5.5 6 13H3v-3ZM9 4l3 3',
  sections: 'M6 4h7.5M6 8h7.5M6 12h7.5M2.6 4h.8M2.6 8h.8M2.6 12h.8',
  history: 'M2.6 8a5.4 5.4 0 1 0 1.6-3.8M2.2 2v2.8H5M8 5v3l2.2 1.6',
  save: 'M3 2.5h8l2.5 2.5v8.5H2.5v-11ZM5.5 2.5v3h4v-3M5 13.5v-4h6v4',
  exit: 'M6.5 2.5h-4v11h4M10 5l3 3-3 3M13 8H6',
  bold: 'M4.5 2.8h4.3a2.5 2.5 0 0 1 0 5H4.5ZM4.5 7.8h5a2.7 2.7 0 0 1 0 5.4h-5Z',
  italic: 'M7 2.8h5M4 13.2h5M9.6 2.8 6.4 13.2',
  underline: 'M4.5 2.5v5a3.5 3.5 0 0 0 7 0v-5M3.5 14h9',
  strike: 'M2.5 8h11M11 4.3C10.4 3.2 9.3 2.5 7.8 2.5c-1.9 0-3.2 1-3.2 2.5 0 .9.5 1.6 1.5 2M5 11.5c.6 1.2 1.8 2 3.4 2 2 0 3.3-1 3.3-2.5 0-.4-.1-.8-.3-1.1',
  'text-color': 'M3.5 12.5 8 2.5l4.5 10M5.3 8.6h5.4',
  fill: 'M3.2 7.4 7.6 3l5 5-4.4 4.4a1 1 0 0 1-1.4 0L3.2 8.8a1 1 0 0 1 0-1.4ZM3.4 8h9.1M14 10.4s1 1.3 1 2a1 1 0 0 1-2 0c0-.7 1-2 1-2Z',
  size: 'M1.5 4h7M5 4v9M9.5 7.5h5M12 7.5V13',
  'align-left': 'M2.5 3.5h11M2.5 6.5h7M2.5 9.5h11M2.5 12.5h7',
  'align-center': 'M2.5 3.5h11M4.5 6.5h7M2.5 9.5h11M4.5 12.5h7',
  'align-right': 'M2.5 3.5h11M6.5 6.5h7M2.5 9.5h11M6.5 12.5h7',
  'align-justify': 'M2.5 3.5h11M2.5 6.5h11M2.5 9.5h11M2.5 12.5h11',
  // Стили устава — маленькая паутина: отдел PORTIA.
  web: 'M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2M8 4.4l2.5 1.1L11.6 8l-1.1 2.5L8 11.6l-2.5-1.1L4.4 8l1.1-2.5ZM8 6.4l1.1.5.5 1.1-.5 1.1-1.1.5-1.1-.5L6.4 8l.5-1.1Z',
  'list-numbers': 'M7 4h7M7 8h7M7 12h7M2.4 2.9l1.1-.6v3.9M2.2 9.2c.3-.6 1.9-.7 1.9.3 0 .8-1.9 1.5-1.9 2.6h2',
  'list-dots': 'M6.5 4h7.5M6.5 8h7.5M6.5 12h7.5M3 3.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4ZM3 7.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4ZM3 11.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4Z',
  'list-dash': 'M6.5 4h7.5M6.5 8h7.5M6.5 12h7.5M1.8 4h2.6M1.8 8h2.6M1.8 12h2.6',
  plus: 'M8 3v10M3 8h10',
  caret: 'M4.5 6.5 8 10l3.5-3.5',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  trash: 'M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.7 6.5v4.5M9.3 6.5v4.5',
  grip: 'M6 3.5h.01M10 3.5h.01M6 8h.01M10 8h.01M6 12.5h.01M10 12.5h.01',
  heading: 'M3 3v10M10 3v10M3 8h7M12.5 7.5l1.5-1V13',
  paragraph: 'M9.5 13V3M12.5 13V3M13.5 3H7a3 3 0 0 0 0 6h2.5',
  block: 'M2.5 3h11M2.5 6.5h7M3 9.5h10.5v4H3Z',
  callout: 'M2.5 3.5h11v7H8l-3 2.5v-2.5H2.5ZM8 5.5v2.2M8 9.2h.01',
  link: 'M6.5 9.5l3-3M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1',
  image: 'M2.5 3h11v10h-11ZM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5M10.5 5.5h.01',
  video: 'M2 4h12v8H2ZM6.5 6v4L10 8Z',
  info: 'M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8ZM8 7.2V11M8 5h.01',
  person: 'M8 2.5a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2ZM2.8 13.5c.6-2.6 2.7-4 5.2-4s4.6 1.4 5.2 4',
  divider: 'M2 8h12M5 4.5h6M5 11.5h6',
  upload: 'M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10.5v3h11v-3',
  width: 'M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5',
  close: 'M4 4l8 8M12 4l-8 8',
};

export const ICON_NAMES = Object.keys(PATHS);

/** Значок: <span class="tool-icon [extra]"><svg class="ui-icon">…</svg></span>. */
export function icon(name, extraClass = '', doc = document) {
  const d = PATHS[name];
  if (!d) throw new Error(`Нет значка «${name}»`);
  const wrap = doc.createElement('span');
  wrap.className = `tool-icon ${extraClass}`.trim();
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  wrap.appendChild(svg);
  return wrap;
}

/** Меняет рисунок уже вставленного значка (например, выравнивание под курсором). */
export function setIcon(wrap, name) {
  const d = PATHS[name];
  if (d) wrap.querySelector('path')?.setAttribute('d', d);
}
