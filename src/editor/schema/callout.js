// Выноска: `div.callout.callout-{note|warning|danger}`.
import { Node } from '@tiptap/core';

export const CALLOUT_VARIANTS = ['note', 'warning', 'danger'];

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'note',
        parseHTML: (element) => CALLOUT_VARIANTS.find((v) => element.classList.contains(`callout-${v}`)) ?? 'note',
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div.callout' }];
  },

  renderHTML({ node }) {
    const variant = CALLOUT_VARIANTS.includes(node.attrs.variant) ? node.attrs.variant : 'note';
    return ['div', { class: `callout callout-${variant}` }, 0];
  },
});
