// Разбивка раздела на страницы A4. Хранится раздел одним куском; страницы строятся только при показе.

const BLOCK_CONTAINERS = new Set(['DIV', 'UL', 'OL', 'SECTION', 'ARTICLE', 'BLOCKQUOTE']);
const ATOMIC_BLOCKS = new Set(['IMG', 'IFRAME', 'FIGURE', 'HR', 'TABLE', 'VIDEO', 'LI', 'H1', 'H2', 'H3', 'H4']);
// Абзац — блок с потоком текста внутри: делится по переносам строк <br>.
const TEXT_BLOCKS = new Set(['P']);
const HEADINGS = new Set(['H1', 'H2', 'H3', 'H4']);
const ATOMIC_CLASSES = ['leadership-card', 'tooltip', 'tooltip-box'];
const MAX_PASSES = 6;
// Хвост последней страницы не выше этой доли листа приклеивается к предыдущей (она удлиняется).
export const TAIL_SHARE = 0.25;

const sum = (units, list) => list.reduce((total, i) => total + units[i].height, 0);

// Если до конца пункта осталось не больше этой доли листа — лист чуть удлиняется, пункт не обрывается.
export const STRETCH_SHARE = 0.15;

/**
 * Раскладка единиц по страницам с ёмкостью capAt(номер страницы).
 * @returns {{pages: number[][], tall: Set<number>}} tall — страницы, удлинённые ради конца пункта
 */
function planWithCaps(units, capAt) {
  const pages = [];
  const tall = new Set();
  let page = [];
  let used = 0;
  const close = () => { pages.push(page); page = []; used = 0; };

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    const cap = capAt(pages.length);
    if (page.length && used + unit.height > cap) {
      // Конец пункта (до начала следующего) маленький — оставляем его здесь, лист удлиняется.
      if (!unit.blockStart) {
        let j = i;
        while (j < units.length && (j === i || !units[j].blockStart)) j += 1;
        const rest = sum(units, Array.from({ length: j - i }, (_, k) => i + k));
        if (rest <= cap * STRETCH_SHARE && used + rest <= cap * (1 + STRETCH_SHARE)) {
          for (let k = i; k < j; k += 1) page.push(k);
          tall.add(pages.length);
          close();
          i = j - 1;
          continue;
        }
      }
      if (unit.breakBefore) {
        close();
      } else {
        // Разрывать нельзя прямо здесь: переносим хвост страницы с последнего допустимого места.
        let from = -1;
        for (let j = page.length - 1; j > 0; j -= 1) {
          if (units[page[j]].breakBefore) { from = j; break; }
        }
        if (from > 0) {
          const moved = page.splice(from);
          close();
          page = moved;
          used = sum(units, moved);
        }
      }
    }
    page.push(i);
    used += unit.height;
  }
  if (page.length) pages.push(page);
  return { pages, tall };
}

/**
 * Чистая раскладка: индексы единиц по страницам и удлинённые страницы.
 * @param {Array<{height:number, breakBefore:boolean, atomic:boolean, blockStart?:boolean}>} units
 * @param {{firstHeight:number, pageHeight:number}} heights
 */
export function planLayout(units, { firstHeight, pageHeight }) {
  return planWithCaps(units, (index) => (index === 0 ? firstHeight : pageHeight));
}

/** То же, только страницы. */
export function planPages(units, heights) {
  return planLayout(units, heights).pages;
}

function isAtomicElement(el) {
  return ATOMIC_BLOCKS.has(el.tagName) || ATOMIC_CLASSES.some((c) => el.classList.contains(c));
}

function isBlockContainer(el, pageHeight) {
  if (!BLOCK_CONTAINERS.has(el.tagName) || isAtomicElement(el)) return false;
  if (el.classList.contains('leadership-grid')) return true;
  // Выноска неделима, пока помещается на страницу.
  if (el.classList.contains('callout')) return el.getBoundingClientRect().height > pageHeight;
  return true;
}

function isBlockLevel(node, win) {
  if (node.nodeType !== 1) return false;
  if (BLOCK_CONTAINERS.has(node.tagName) || ATOMIC_BLOCKS.has(node.tagName)) return true;
  const display = win.getComputedStyle(node).display;
  return display === 'block' || display === 'flex' || display === 'grid' || display === 'list-item' || display === 'table';
}

/**
 * Точки, где может начаться новая страница: перед блоками, перед пунктами списков, после <br>.
 * @returns {Array<{node:Node, offset:number, breakBefore:boolean}>}
 */
function collectBoundaries(root, pageHeight) {
  const win = root.ownerDocument.defaultView;
  const points = [];
  const at = (parent, index, element) => {
    let breakBefore = true;
    // Карточки одной строки сетки не разрываются между собой.
    if (element?.classList?.contains('leadership-card')) {
      const prev = element.previousElementSibling;
      if (prev && Math.abs(prev.getBoundingClientRect().top - element.getBoundingClientRect().top) < 2) breakBefore = false;
    }
    points.push({ node: parent, offset: index, breakBefore, blockStart: Boolean(element?.classList?.contains('content-block')), heading: false });
  };

  // Строки внутри потока текста: разрыв только после <br>, внутрь подсказок не заходим.
  function inlineFlow(node) {
    Array.from(node.childNodes).forEach((child, index) => {
      if (child.nodeType !== 1) return;
      if (child.tagName === 'BR') {
        at(node, index + 1, null);
      } else if (!ATOMIC_CLASSES.some((c) => child.classList.contains(c)) && !isBlockLevel(child, win)) {
        inlineFlow(child);
      }
    });
  }

  function blockFlow(container) {
    let inInline = false;
    Array.from(container.childNodes).forEach((child, index) => {
      const block = isBlockLevel(child, win);
      if (!block) {
        if (child.nodeType === 3 && !child.textContent.trim() && !inInline) return;
        if (!inInline) at(container, index, null);
        inInline = true;
        if (child.nodeType === 1) {
          if (child.tagName === 'BR') at(container, index + 1, null);
          else if (!ATOMIC_CLASSES.some((c) => child.classList.contains(c))) inlineFlow(child);
        }
        return;
      }
      inInline = false;
      if (isBlockContainer(child, pageHeight)) {
        at(container, index, child);
        blockFlow(child);
      } else if (TEXT_BLOCKS.has(child.tagName)) {
        at(container, index, child);
        inlineFlow(child);
      } else {
        at(container, index, child);
        if (HEADINGS.has(child.tagName) || child.classList.contains('block-title')) points[points.length - 1].heading = true;
      }
    });
  }

  blockFlow(root);
  return points;
}

function rangeBetween(doc, root, from, to) {
  const range = doc.createRange();
  range.setStart(from ? from.node : root, from ? from.offset : 0);
  if (to) range.setEnd(to.node, to.offset);
  else range.setEnd(root, root.childNodes.length);
  return range;
}

function rangeTop(range) {
  let top = Infinity;
  for (const rect of range.getClientRects()) {
    if (rect.height > 0 || rect.width > 0) top = Math.min(top, rect.top);
  }
  return top;
}

/** Единицы раскладки с высотами, измеренными в отрендеренном root. */
export function measureUnits(root, pageHeight) {
  const doc = root.ownerDocument;
  const rootRect = root.getBoundingClientRect();
  const points = collectBoundaries(root, pageHeight);
  const tops = points.map((point, i) => rangeTop(rangeBetween(doc, root, point, points[i + 1])));
  // Пустой отрезок (нулевой высоты) получает верх следующего.
  let next = rootRect.bottom;
  for (let i = tops.length - 1; i >= 0; i -= 1) {
    if (!Number.isFinite(tops[i])) tops[i] = next;
    next = tops[i];
  }
  if (tops.length) tops[0] = rootRect.top;
  const units = points.map((point, i) => ({
    ...point,
    top: tops[i] - rootRect.top,
    height: Math.max(0, (i + 1 < tops.length ? tops[i + 1] : rootRect.bottom) - tops[i]),
    atomic: false,
  }));
  // Строка-заголовок внутри абзаца: короткая и набрана крупнее текста (как «Основная линейка»).
  const base = parseFloat(doc.defaultView.getComputedStyle(root).fontSize) || 14;
  units.forEach((unit, i) => {
    if (unit.heading || unit.height === 0) return;
    unit.heading = isHeadingLine(rangeBetween(doc, root, points[i], points[i + 1]), base);
  });
  // Заголовок не остаётся внизу страницы один: с ним на странице минимум HEADING_KEEP строк текста
  // (единицы нулевой высоты не считаются). Склейка не переходит в следующий пункт.
  units.forEach((unit, i) => {
    if (!unit.heading) return;
    let need = HEADING_KEEP;
    for (let k = i + 1; k < units.length && need > 0; k += 1) {
      if (units[k].blockStart) break;
      units[k].breakBefore = false;
      if (units[k].height > 0 && !units[k].heading) need -= 1;
    }
  });
  return units;
}

const HEADING_KEEP = 2;

function isHeadingLine(range, base) {
  const text = range.toString().replace(/\s+/g, ' ').trim();
  if (!text || text.length > 80) return false;
  const walker = range.commonAncestorContainer.ownerDocument.createTreeWalker(
    range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentNode,
    NodeFilter.SHOW_TEXT,
  );
  let found = false;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim() || !range.intersectsNode(node)) continue;
    const parent = node.parentElement;
    if (parent.closest('.tooltip-box')) continue;
    found = true;
    const big = parseFloat(parent.ownerDocument.defaultView.getComputedStyle(parent).fontSize) >= base * 1.15;
    if (!big && !parent.closest('.green-title')) return false;
  }
  return found;
}

/** Нумерованные списки, продолженные на следующей странице, продолжают нумерацию. */
function markListItems(root) {
  root.querySelectorAll('ol').forEach((ol) => {
    const start = Number(ol.getAttribute('start')) || 1;
    Array.from(ol.children).forEach((li, i) => li.setAttribute('data-pgn', String(start + i)));
  });
}

function fixListNumbers(fragmentRoot) {
  fragmentRoot.querySelectorAll('ol').forEach((ol) => {
    const first = ol.querySelector(':scope > li[data-pgn]');
    if (first && first.getAttribute('data-pgn') !== '1') ol.setAttribute('start', first.getAttribute('data-pgn'));
  });
  fragmentRoot.querySelectorAll('[data-pgn]').forEach((li) => li.removeAttribute('data-pgn'));
}

/** Режет root по плану: каждая страница — клон содержимого между её первой единицей и началом следующей. */
export function buildPages(root, plan, units) {
  const doc = root.ownerDocument;
  return plan.map((indices, p) => {
    const from = p === 0 ? null : units[indices[0]];
    const nextPage = plan[p + 1];
    const to = nextPage ? units[nextPage[0]] : null;
    const page = doc.createElement('div');
    page.className = 'a4-flow';
    const range = rangeBetween(doc, root, from, to);
    // cloneContents не включает общего предка: оборачиваем в мелкие клоны всех предков до root.
    let content = range.cloneContents();
    let ancestor = range.commonAncestorContainer;
    if (ancestor.nodeType !== 1) ancestor = ancestor.parentNode;
    while (ancestor && ancestor !== root) {
      const shell = ancestor.cloneNode(false);
      shell.appendChild(content);
      content = shell;
      ancestor = ancestor.parentNode;
    }
    page.appendChild(content);
    fixListNumbers(page);
    return page;
  });
}

// Окно подсказки на листе не занимает места (всплывает поверх), а при измерении попадает в прямоугольники:
// на время измерения такие окна скрываются.
function hideTooltipBoxes(node) {
  const boxes = Array.from(node.querySelectorAll('.tooltip-box'));
  const previous = boxes.map((box) => box.style.display);
  boxes.forEach((box) => { box.style.display = 'none'; });
  return () => boxes.forEach((box, i) => { box.style.display = previous[i]; });
}

function measureHeight(host, page) {
  host.replaceChildren(page);
  const restore = hideTooltipBoxes(page);
  const height = host.getBoundingClientRect().height;
  restore();
  host.replaceChildren();
  return height;
}

// «Метки» содержимого для сопоставления листа посетителя и листа редактора: каждый непробельный символ
// и каждый неделимый элемент (картинка, видео, линия, карточка, подсказка целиком).
const TOKEN_ATOMS = new Set(['IMG', 'IFRAME', 'HR', 'VIDEO']);
const TOKEN_ATOM_CLASSES = ['leadership-card', 'tooltip'];
const TOKEN_SKIP = '.card-controls, .leadership-add-bar, .a4-break, .ProseMirror-separator, .ProseMirror-trailingBreak';

/**
 * Последовательность меток содержимого.
 * @returns {Array<{node: Node, index: number|null}>}
 */
export function tokenize(root) {
  const tokens = [];
  (function walk(node) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.data;
        for (let i = 0; i < text.length; i += 1) if (!/\s/.test(text[i])) tokens.push({ node: child, index: i });
      } else if (child.nodeType === 1) {
        if (child.matches(TOKEN_SKIP)) continue;
        if (TOKEN_ATOMS.has(child.tagName) || TOKEN_ATOM_CLASSES.some((c) => child.classList.contains(c))) {
          tokens.push({ node: child, index: null });
        } else {
          walk(child);
        }
      }
    }
  }(root));
  return tokens;
}

/** Номер первой метки, стоящей в точке boundary или после неё. */
function firstTokenAt(doc, tokens, boundary) {
  const range = doc.createRange();
  range.setStart(boundary.node, boundary.offset);
  range.collapse(true);
  for (let i = 0; i < tokens.length; i += 1) {
    const { node, index } = tokens[i];
    const cmp = index === null ? range.comparePoint(node, 0) : range.comparePoint(node, index);
    if (cmp >= 0) return i;
  }
  return tokens.length;
}

/**
 * Разбивает HTML раздела на страницы.
 * @param {string} html — уже очищенный санитайзером HTML
 * @param {{doc: Document, measureHost: HTMLElement, firstHeight: number, pageHeight: number}} options
 * @returns {{pages: HTMLElement[], breakTops: number[]}}
 */
export function paginateSection(html, { doc, measureHost, firstHeight, pageHeight }) {
  const root = doc.createElement('div');
  root.innerHTML = html;
  markListItems(root);
  measureHost.replaceChildren(root);
  const restoreTooltips = hideTooltipBoxes(root);
  const units = measureUnits(root, pageHeight);
  restoreTooltips();

  const caps = [];
  const capAt = (index) => caps[index] ?? (index === 0 ? firstHeight : pageHeight);
  let plan = [];
  let tall = new Set();
  let pages = [];
  // Обёртки, клонированные на обе стороны разрыва, добавляют отступы: ужимаем ёмкость переполненной страницы.
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    measureHost.replaceChildren(root);
    const planned = units.length ? planWithCaps(units, capAt) : { pages: [[]], tall: new Set() };
    plan = planned.pages;
    tall = planned.tall;
    pages = units.length ? buildPages(root, plan, units) : [doc.createElement('div')];
    let overflow = false;
    pages.forEach((page, index) => {
      const limit = (index === 0 ? firstHeight : pageHeight) * (tall.has(index) ? 1 + STRETCH_SHARE : 1);
      const height = measureHeight(measureHost, page);
      if (height > limit + 1) {
        if (plan[index].length > 1) {
          caps[index] = capAt(index) - (height - limit) - 2;
          overflow = true;
        } else {
          page.setAttribute('data-oversize', '');
          page.style.zoom = String(limit / height);
        }
      }
    });
    if (!overflow) break;
  }

  tall.forEach((index) => pages[index]?.setAttribute('data-tall', ''));
  // Ради пары строк не листают: короткий хвост остаётся на предыдущей странице, она становится длиннее.
  if (plan.length > 1 && !tall.has(plan.length - 2)) {
    const last = pages[pages.length - 1];
    const before = pages[pages.length - 2];
    const zoomed = last.hasAttribute('data-oversize') || before.hasAttribute('data-oversize');
    if (!zoomed && measureHeight(measureHost, last) <= pageHeight * TAIL_SHARE) {
      plan = [...plan.slice(0, -2), [...plan[plan.length - 2], ...plan[plan.length - 1]]];
      measureHost.replaceChildren(root);
      pages = buildPages(root, plan, units);
      pages[pages.length - 1].setAttribute('data-tall', '');
    }
  }

  measureHost.replaceChildren();
  const breakTops = plan.slice(1).map((indices) => units[indices[0]].top);
  // Номер метки, с которой начинается каждая следующая страница (для пунктира в редакторе).
  const tokens = tokenize(root);
  const breakTokens = plan.slice(1).map((indices) => firstTokenAt(doc, tokens, units[indices[0]]));
  return { pages, breakTops, breakTokens };
}
