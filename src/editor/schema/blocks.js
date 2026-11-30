// Блочные элементы устава: обёртки раздела, классы абзацев/списков, медиа.
import { Extension, Node } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Youtube from '@tiptap/extension-youtube';
import { INLINE_CLASSES, pickClasses } from './charter-marks.js';

/** `div.content-block` — один пункт раздела (заголовок + текст + сетки). */
export const ContentBlock = Node.create({
  name: 'contentBlock',
  group: 'block',
  content: 'block+',
  defining: true,

  parseHTML() {
    return [{ tag: 'div.content-block' }];
  },

  renderHTML() {
    return ['div', { class: 'content-block' }, 0];
  },
});

const BLOCK_TEXT_EXTRA = new Set(['qualification-list']);

/** `div.block-text` — текст пункта; дополнительный класс `qualification-list` сохраняется. */
export const BlockText = Node.create({
  name: 'blockText',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      extraClass: {
        default: null,
        parseHTML: (element) => pickClasses(element.getAttribute('class'), BLOCK_TEXT_EXTRA),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div.block-text' }];
  },

  renderHTML({ node }) {
    return ['div', { class: ['block-text', node.attrs.extraClass].filter(Boolean).join(' ') }, 0];
  },
});

const TEXT_BLOCK_CLASSES = new Set(INLINE_CLASSES);
const LIST_CLASSES = new Set(['dash-list', 'sub-list']);
const LIST_RENAME = { 'content-list': 'dash-list' };

const classAttribute = (allowed, rename) => ({
  default: null,
  parseHTML: (element) => pickClasses(element.getAttribute('class'), allowed, rename),
  renderHTML: (attributes) => (attributes.class ? { class: attributes.class } : {}),
});

/** Глобальный атрибут `class` (только белый список) и команда стиля списка. */
export const BlockClass = Extension.create({
  name: 'blockClass',

  addGlobalAttributes() {
    return [
      { types: ['heading', 'paragraph', 'listItem'], attributes: { class: classAttribute(TEXT_BLOCK_CLASSES) } },
      { types: ['bulletList', 'orderedList'], attributes: { class: classAttribute(LIST_CLASSES, LIST_RENAME) } },
    ];
  },

  addCommands() {
    return {
      /** 'dots' — обычный список, 'dash' — `ul.dash-list`, 'numbers' — нумерованный. */
      setListStyle: (style) => ({ editor, chain }) => {
        if (style === 'numbers') {
          return editor.isActive('orderedList') ? true : chain().toggleOrderedList().run();
        }
        if (style !== 'dots' && style !== 'dash') return false;
        const next = chain();
        if (!editor.isActive('bulletList')) next.toggleBulletList();
        return next.updateAttributes('bulletList', { class: style === 'dash' ? 'dash-list' : null }).run();
      },
    };
  },
});

const MEDIA_CLASSES = new Set(['media-width-50', 'media-width-75', 'media-width-100', 'media-align-left', 'media-align-center', 'media-align-right']);

/** Картинка с классами ширины/выравнивания и инлайн-стилем. */
export const CharterImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: classAttribute(MEDIA_CLASSES),
      style: {
        default: null,
        parseHTML: (element) => element.getAttribute('style') || null,
        renderHTML: (attributes) => (attributes.style ? { style: attributes.style } : {}),
      },
    };
  },
}).configure({ inline: false, allowBase64: false });

const YOUTUBE_EMBED = /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//i;

/**
 * Видео YouTube. Посетителям `data-youtube-video` срезается санитайзером, iframe остаётся
 * (его вид задаёт `.paper-body iframe`), поэтому читается и «голый» iframe.
 */
export const CharterYoutube = Youtube.extend({
  parseHTML() {
    return [
      { tag: 'div[data-youtube-video] iframe' },
      { tag: 'iframe[src]', getAttrs: (element) => (YOUTUBE_EMBED.test(element.getAttribute('src') || '') ? null : false) },
    ];
  },
}).configure({ nocookie: true });
