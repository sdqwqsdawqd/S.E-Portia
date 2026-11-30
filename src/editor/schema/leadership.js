// Руководство: `div.leadership-grid` из карточек `article.leadership-card` (фото + описание).
import { Node } from '@tiptap/core';
import { cleanInnerHtml, elementWithHtml } from './html-fragment.js';

export const PHOTO_PLACEHOLDER = 'Фото';

export const LeadershipGrid = Node.create({
  name: 'leadershipGrid',
  group: 'block',
  content: 'leadershipCard*',

  parseHTML() {
    return [{ tag: 'div.leadership-grid' }];
  },

  renderHTML() {
    return ['div', { class: 'leadership-grid' }, 0];
  },
});

/** Карточка — атом: фото (или заглушка «Фото») и HTML описания; правится диалогом. */
export const LeadershipCard = Node.create({
  name: 'leadershipCard',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      photoSrc: { default: null, rendered: false },
      photoAlt: { default: null, rendered: false },
      detailsHtml: { default: '', rendered: false },
    };
  },

  parseHTML() {
    return [{
      tag: 'article.leadership-card',
      getAttrs: (element) => {
        const img = element.querySelector('.leader-photo img') ?? element.querySelector('img');
        return {
          photoSrc: img?.getAttribute('src') || null,
          photoAlt: img ? img.getAttribute('alt') : null,
          detailsHtml: cleanInnerHtml(element.querySelector('.leader-details')),
        };
      },
    }];
  },

  renderHTML({ node }) {
    return renderCardElement(node.attrs);
  },
});

/** DOM карточки (тот же для сохранения и для вида в редакторе). */
export function renderCardElement({ photoSrc, photoAlt, detailsHtml }) {
  const card = document.createElement('article');
  card.className = 'leadership-card';
  const photo = document.createElement('div');
  photo.className = 'leader-photo';
  if (photoSrc) {
    const img = document.createElement('img');
    img.setAttribute('src', photoSrc);
    if (photoAlt != null) img.setAttribute('alt', photoAlt);
    photo.appendChild(img);
  } else {
    const placeholder = document.createElement('span');
    placeholder.textContent = PHOTO_PLACEHOLDER;
    photo.appendChild(placeholder);
  }
  card.append(photo, elementWithHtml('div', { class: 'leader-details' }, detailsHtml));
  return card;
}
