// Подсказка: `span.tooltip` = подпись + `span.tooltip-box` (всплывающий текст). Правится диалогом целиком.
import { Node } from '@tiptap/core';
import { cleanInnerHtml, elementWithHtml } from './html-fragment.js';

function boxOf(element) {
  return Array.from(element.children).find((child) => child.classList.contains('tooltip-box'))
    ?? element.querySelector('.tooltip-box');
}

export const Tooltip = Node.create({
  name: 'tooltip',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      labelHtml: { default: '', rendered: false },
      boxHtml: { default: '', rendered: false },
      large: { default: false, rendered: false },
    };
  },

  parseHTML() {
    return [{
      tag: 'span.tooltip',
      getAttrs: (element) => {
        const box = boxOf(element);
        const label = element.cloneNode(true);
        label.querySelectorAll('.tooltip-box').forEach((node) => node.remove());
        return {
          labelHtml: cleanInnerHtml(label),
          boxHtml: cleanInnerHtml(box),
          large: Boolean(box?.classList.contains('tooltip-box-large')),
        };
      },
    }];
  },

  renderHTML({ node }) {
    const root = elementWithHtml('span', { class: 'tooltip' }, node.attrs.labelHtml);
    root.appendChild(elementWithHtml('span', {
      class: node.attrs.large ? 'tooltip-box tooltip-box-large' : 'tooltip-box',
    }, node.attrs.boxHtml));
    return root;
  },

  renderText({ node }) {
    const div = document.createElement('div');
    div.innerHTML = node.attrs.labelHtml;
    return div.textContent;
  },
});
