// Схема редактора устава: всё, что встречается в живом уставе, читается и сохраняется так, чтобы выглядеть так же.
import { Editor } from '@tiptap/core';
import { DOMParser as PMDOMParser } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import { sanitizeCharterHtml } from '../../data/sanitize.js';
import { CharterBold, CharterClass, CharterTextStyle, FontWeight } from './charter-marks.js';
import { BlockClass, BlockText, CharterImage, CharterYoutube, ContentBlock } from './blocks.js';
import { Callout } from './callout.js';
import { Tooltip } from './tooltip.js';
import { LeadershipCard, LeadershipGrid } from './leadership.js';

/**
 * Ссылка: из классов остаётся только `doc-link`. target/rel берутся ровно из разметки:
 * у Link по умолчанию target="_blank" и rel="… nofollow", и при каждом разборе ссылка без target
 * получала бы их (внутренние `#…` открывались бы в новой вкладке).
 */
const CharterLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      target: { default: null, parseHTML: (element) => element.getAttribute('target') },
      rel: { default: null, parseHTML: (element) => element.getAttribute('rel') },
      class: {
        default: null,
        parseHTML: (element) => (element.classList.contains('doc-link') ? 'doc-link' : null),
      },
    };
  },
}).configure({ openOnClick: false, autolink: false, HTMLAttributes: { class: null, target: null, rel: null } });

/** Все расширения редактора устава. */
export function charterExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      bold: false,
      link: false,
      code: false,
      codeBlock: false,
      trailingNode: false,
      // Линия, куда упадёт перетаскиваемый блок: бирюзовая нить (цвет и узелки — в editor.css).
      dropcursor: { color: false, width: 3, class: 'charter-dropcursor' },
    }),
    CharterBold,
    CharterLink,
    TextStyleKit.configure({ textStyle: false, fontFamily: false, lineHeight: false }),
    CharterTextStyle,
    FontWeight,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    CharterClass,
    BlockClass,
    ContentBlock,
    BlockText,
    Callout,
    Tooltip,
    LeadershipGrid,
    LeadershipCard,
    CharterImage,
    CharterYoutube,
  ];
}

/**
 * HTML раздела → документ ProseMirror. Вход сначала проходит санитайзер посетителя:
 * редактор видит ровно то, что видят на сайте. Разбор свой (а не setContent со строкой),
 * потому что TipTap выбрасывает текстовые узлы «\n  », а между инлайн-элементами это видимый пробел.
 */
export function htmlToDoc(schema, html) {
  const clean = sanitizeCharterHtml(html);
  const body = new window.DOMParser().parseFromString(`<!doctype html><body>${clean}</body>`, 'text/html').body;
  return PMDOMParser.fromSchema(schema).parse(body);
}

/** Загружает HTML раздела в редактор. */
export function setCharterContent(editor, html, options = {}) {
  return editor.commands.setContent(htmlToDoc(editor.schema, html), { emitUpdate: false, ...options });
}

/** «Пустое» сохранение: разобрать HTML схемой редактора и выдать его обратно. */
export function roundTrip(html) {
  const editor = new Editor({ element: null, injectCSS: false, extensions: charterExtensions() });
  try {
    setCharterContent(editor, html);
    return editor.getHTML();
  } finally {
    editor.destroy();
  }
}
