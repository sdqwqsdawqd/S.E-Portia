// Инлайн-оформление устава: классы-акценты, стиль текста (цвет, фон, размер, жирность), жирный без «перехвата» font-weight.
import { Extension, Mark, getStyleProperty } from '@tiptap/core';
import { TextStyle } from '@tiptap/extension-text-style';
import Bold from '@tiptap/extension-bold';

export const COLOR_CLASSES = [
  'highlight-brand', 'highlight-green', 'highlight-orange', 'highlight-purple', 'highlight-red',
  'rank-lrs', 'rank-jmrs', 'rank-mrs', 'rank-jhrs', 'rank-hrs', 'rank-prfs', 'rank-ldrs',
];

/** Классы, которые можно повесить на фрагмент текста (span). */
export const INLINE_CLASSES = ['brand-green', 'green-title', ...COLOR_CLASSES, 'doc-link', 'block-title', 'content-list'];

const INLINE_SET = new Set(INLINE_CLASSES);
const COLOR_SET = new Set(COLOR_CLASSES);

export const FONT_WEIGHTS = ['400', '600', '700', '800'];

/** Оставляет только разрешённые классы; пустой результат → null. */
export function pickClasses(value, allowed, rename = {}) {
  const out = [];
  for (const raw of String(value ?? '').split(/\s+/)) {
    const name = rename[raw] ?? raw;
    if (name && allowed.has(name) && !out.includes(name)) out.push(name);
  }
  return out.length ? out.join(' ') : null;
}

const classesOf = (mark) => String(mark.attrs.class ?? '').split(/\s+/).filter(Boolean);

/**
 * Класс-акцент на фрагменте: `<span class="rank-hrs">`. Несколько разных классов могут вкладываться
 * друг в друга (`span.content-list > span.block-title`), поэтому метка не исключает сама себя.
 * Приоритет выше textStyle: в живом уставе стиль размера/подчёркивания лежит внутри акцента.
 */
export const CharterClass = Mark.create({
  name: 'charterClass',
  priority: 150,
  excludes: '',

  addAttributes() {
    return {
      class: {
        default: null,
        parseHTML: (element) => pickClasses(element.getAttribute('class'), INLINE_SET),
        renderHTML: (attributes) => (attributes.class ? { class: attributes.class } : {}),
      },
    };
  },

  parseHTML() {
    return [{
      tag: 'span[class]',
      consuming: false,
      getAttrs: (element) => (pickClasses(element.getAttribute('class'), INLINE_SET) ? null : false),
    }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', HTMLAttributes, 0];
  },

  addCommands() {
    return {
      /** Включает/выключает класс-акцент; у фрагмента одна «цветовая» группа (rank-… или highlight-…). */
      toggleCharterClass: (name) => ({ tr, state, dispatch }) => {
        if (!INLINE_SET.has(name)) return false;
        const type = state.schema.marks[this.name];
        const { from, to, empty } = tr.selection;
        if (empty) return false;

        const ranges = [];
        let everywhere = true;
        tr.doc.nodesBetween(from, to, (node, pos) => {
          if (!node.isInline) return;
          const start = Math.max(pos, from);
          const end = Math.min(pos + node.nodeSize, to);
          const marks = node.marks.filter((m) => m.type === type);
          if (!marks.some((m) => classesOf(m).includes(name))) everywhere = false;
          ranges.push({ start, end, marks });
        });
        if (!ranges.length) return false;
        if (!dispatch) return true;

        const drop = everywhere
          ? (cls) => cls === name
          : (cls) => cls === name || (COLOR_SET.has(name) && COLOR_SET.has(cls));
        for (const { start, end, marks } of ranges) {
          for (const mark of marks) {
            const classes = classesOf(mark);
            const kept = classes.filter((cls) => !drop(cls));
            if (kept.length === classes.length) continue;
            tr.removeMark(start, end, mark);
            if (kept.length) tr.addMark(start, end, type.create({ class: kept.join(' ') }));
          }
        }
        if (!everywhere) tr.addMark(from, to, type.create({ class: name }));
        return true;
      },
    };
  },
});

const TEXT_STYLE_PROPS = ['color', 'background-color', 'font-size', 'font-weight'];

/** Вложенные span-ы наследуют стиль родителя (как в браузере): дочерний стиль идёт последним и побеждает. */
function cascadeNestedSpanStyles(element) {
  const parentStyle = element.getAttribute('style') || '';
  const visit = (node) => {
    for (const child of Array.from(node.children)) {
      if (child.tagName === 'SPAN') {
        const own = child.getAttribute('style') || '';
        child.setAttribute('style', [parentStyle, own].filter(Boolean).join(';'));
      } else {
        visit(child);
      }
    }
  };
  visit(element);
}

/** textStyle, который берёт только span со значимыми свойствами: пустые `<span>` не сохраняются. */
export const CharterTextStyle = TextStyle.extend({
  parseHTML() {
    return [{
      tag: 'span[style]',
      consuming: false,
      getAttrs: (element) => {
        cascadeNestedSpanStyles(element);
        return TEXT_STYLE_PROPS.some((prop) => getStyleProperty(element, prop)) ? {} : false;
      },
    }];
  },
}).configure({ mergeNestedSpanStyles: false });

/** Жирность как стиль: `font-weight: 400|600|700|800` на textStyle. */
export const FontWeight = Extension.create({
  name: 'fontWeight',

  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        fontWeight: {
          default: null,
          parseHTML: (element) => getStyleProperty(element, 'font-weight'),
          renderHTML: (attributes) => (attributes.fontWeight ? { style: `font-weight: ${attributes.fontWeight}` } : {}),
        },
      },
    }];
  },

  addCommands() {
    return {
      setFontWeight: (weight) => ({ chain }) => {
        if (!FONT_WEIGHTS.includes(String(weight))) return false;
        return chain().setMark('textStyle', { fontWeight: String(weight) }).run();
      },
      unsetFontWeight: () => ({ chain }) => chain().setMark('textStyle', { fontWeight: null }).removeEmptyTextStyle().run(),
    };
  },
});

/** `<strong>/<b>` — жирный; `span style="font-weight"` остаётся стилем (у strong свой цвет в content.css). */
export const CharterBold = Bold.extend({
  parseHTML() {
    return [
      { tag: 'strong' },
      { tag: 'b', getAttrs: (node) => node.style.fontWeight !== 'normal' && null },
    ];
  },
});
