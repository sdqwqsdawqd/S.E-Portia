// HTML-кусочки внутри атомарных узлов (подсказка, карточка): всегда через санитайзер устава.
import { sanitizeCharterHtml } from '../../data/sanitize.js';

/** Очищенный innerHTML элемента (без крайних пробелов — в разметке они не видны). */
export function cleanInnerHtml(element) {
  return element ? sanitizeCharterHtml(element.innerHTML).trim() : '';
}

/** Элемент с очищенным HTML внутри. */
export function elementWithHtml(tag, attrs, html) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null) el.setAttribute(name, value);
  }
  el.innerHTML = sanitizeCharterHtml(html ?? '');
  return el;
}

/**
 * Текст HTML-кусочка. Атрибуты атомов могут прийти мимо разбора (диалог, JSON), поэтому сначала
 * санитайзер, а разбор — в инертном документе DOMParser (он не грузит картинки и не запускает обработчики).
 */
export function textOfHtml(html) {
  const doc = new window.DOMParser().parseFromString(sanitizeCharterHtml(html ?? ''), 'text/html');
  return doc.body.textContent ?? '';
}
