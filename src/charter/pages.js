// Оформление страниц A4: шапка, заголовок первой страницы, колонтитул, паутина в углу.
export const PAGE_WIDTH = 794;
export const PAGE_HEAD = 'KURODZAKURA S.E. · ОТДЕЛ PORTIA';
export const DOC_TITLE = 'УСТАВ ОТДЕЛА «PORTIA»';

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Пустая страница с шапкой и колонтитулом; содержимое кладётся в `.a4-body`.
 * @param {Document} doc
 * @param {{section:{num:string,label:string}, revision:number, index:number, total:number, editing?:boolean}} options
 */
export function createPage(doc, { section, revision, index, total, editing = false }) {
  const page = el(doc, 'article', editing ? 'a4-page is-editing' : 'a4-page');
  page.setAttribute('aria-label', editing ? `Раздел ${section.num}` : `Страница ${index + 1} из ${total}`);

  const web = el(doc, 'img', 'a4-web');
  web.src = `${import.meta.env.BASE_URL}assets/web-corner.svg`;
  web.alt = '';
  web.setAttribute('aria-hidden', 'true');

  const head = el(doc, 'header', 'a4-head');
  head.append(el(doc, 'span', 'a4-org', PAGE_HEAD), el(doc, 'span', 'a4-docno', `ДОК. № ${section.num}`));
  page.append(web, head);

  if (index === 0) {
    const title = el(doc, 'div', 'a4-title');
    title.append(
      el(doc, 'span', 'a4-title-main', DOC_TITLE),
      el(doc, 'span', 'a4-title-section', `РАЗДЕЛ ${section.num} — ${section.label}`),
    );
    page.append(title);
  }

  page.append(el(doc, 'div', 'a4-body paper-body'));

  if (!editing) {
    const foot = el(doc, 'footer', 'a4-foot');
    foot.append(
      el(doc, 'span', 'a4-edition', `УСТАВ PORTIA · РЕД. ${revision}`),
      el(doc, 'span', 'a4-pageno', `СТР. ${index + 1} ИЗ ${total}`),
    );
    page.append(foot);
    if (index === total - 1) {
      const seal = el(doc, 'img', 'a4-seal');
      seal.src = `${import.meta.env.BASE_URL}assets/seal-spider.svg`;
      seal.alt = '';
      seal.setAttribute('aria-hidden', 'true');
      page.append(seal);
    }
  }
  return page;
}

/** Высоты области текста первой и следующих страниц и ширина для измерений (при масштабе 1). */
export function measureMetrics(doc, section) {
  const box = el(doc, 'div', 'a4-measure-pages');
  box.style.cssText = 'position:absolute;left:-20000px;top:0;visibility:hidden;pointer-events:none';
  const first = createPage(doc, { section, revision: 0, index: 0, total: 2 });
  const next = createPage(doc, { section, revision: 0, index: 1, total: 2 });
  box.append(first, next);
  doc.body.appendChild(box);
  const firstBody = first.querySelector('.a4-body').getBoundingClientRect();
  const nextBody = next.querySelector('.a4-body').getBoundingClientRect();
  box.remove();
  return { firstHeight: firstBody.height, pageHeight: nextBody.height, width: nextBody.width };
}

/** Скрытый лист для измерения разбивки той же ширины, что и область текста страницы. */
export function measureHost(doc, width) {
  let host = doc.querySelector('.a4-measure');
  if (!host) {
    host = el(doc, 'div', 'paper-body a4-measure');
    host.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(host);
  }
  host.style.width = `${width}px`;
  return host;
}

/**
 * Кладёт страницы раздела в стопку.
 * @param {HTMLElement} stack
 * @param {{pages: HTMLElement[], section: {num:string,label:string}, revision: number}} options
 */
export function renderPages(stack, { pages, section, revision }) {
  const doc = stack.ownerDocument;
  const sheets = pages.map((flow, index) => {
    const page = createPage(doc, { section, revision, index, total: pages.length });
    page.querySelector('.a4-body').appendChild(flow);
    return page;
  });
  stack.replaceChildren(...sheets);
}
