// Меню «Заменить ▾» по клику на картинку: заменить файлом или ссылкой, ширина, выравнивание, удалить.
import { icon } from './icons.js';
import { imageDialog } from './dialogs.js';
import { updateNodeAt } from './insert.js';
import { uploadImageFile } from './media.js';
import { showUndoToast } from './undo-toast.js';

const WIDTHS = ['media-width-50', 'media-width-75', 'media-width-100'];
const ALIGNS = [
  { value: 'media-align-left', label: 'Слева' },
  { value: 'media-align-center', label: 'По центру' },
  { value: 'media-align-right', label: 'Справа' },
];

let closeActive = null;

export function closeImageMenu() {
  closeActive?.();
}

function withClass(className, group, value) {
  const classes = String(className ?? '').split(/\s+/).filter((c) => c && !group.includes(c));
  return [...classes, value].join(' ');
}

/**
 * @param {import('@tiptap/core').Editor} editor
 * @param {number} pos — позиция узла картинки
 * @param {HTMLElement} anchor
 * @param {{ store: object }} options
 */
export function openImageMenu(editor, pos, anchor, { store }) {
  closeImageMenu();
  const doc = anchor.ownerDocument;
  const node = () => editor.state.doc.nodeAt(pos);
  const setClass = (group, value) => {
    const current = node();
    if (current?.type.name === 'image') updateNodeAt(editor, pos, { ...current.attrs, class: withClass(current.attrs.class, group, value) });
  };

  const menu = doc.createElement('div');
  menu.className = 'image-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Картинка');

  const group = (title) => {
    const label = doc.createElement('div');
    label.className = 'image-menu-label';
    label.textContent = title;
    menu.appendChild(label);
  };
  const item = (label, onSelect, className = '', iconName = null) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = `image-menu-item ${className}`.trim();
    button.setAttribute('role', 'menuitem');
    if (iconName) button.append(icon(iconName, '', doc));
    button.append(doc.createTextNode(label));
    button.addEventListener('click', () => {
      close();
      onSelect();
    });
    menu.appendChild(button);
    return button;
  };

  group('Заменить');
  item('Заменить файлом', () => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const url = await uploadImageFile(store, file);
        const current = node();
        if (current?.type.name === 'image') updateNodeAt(editor, pos, { ...current.attrs, src: url });
      } catch (error) {
        showUndoToast(doc, { text: error.message || 'Не удалось загрузить файл.', onUndo: () => {}, ms: 4000 });
      }
    });
    input.click();
  }, '', 'upload');
  item('Заменить ссылкой', () => {
    const current = node();
    if (current) imageDialog(editor, store, { node: current, pos });
  }, '', 'link');
  group('Ширина');
  for (const width of WIDTHS) item(`Ширина: ${width.split('-').pop()} %`, () => setClass(WIDTHS, width), '', 'width');
  group('Выравнивание');
  for (const align of ALIGNS) item(align.label, () => setClass(ALIGNS.map((a) => a.value), align.value), '', { 'media-align-left': 'align-left', 'media-align-center': 'align-center', 'media-align-right': 'align-right' }[align.value]);
  item('Удалить', () => {
    const removed = node();
    editor.chain().focus().setNodeSelection(pos).deleteSelection().run();
    showUndoToast(doc, {
      bound: true,
      text: 'Удалено: картинка',
      onUndo: () => removed && editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), removed.toJSON()).run(),
    });
  }, 'is-danger', 'trash');

  doc.body.appendChild(menu);
  // Под картинкой, а если там нет места — над ней; всегда в пределах окна.
  const rect = anchor.getBoundingClientRect();
  const win = doc.defaultView;
  const { width, height } = menu.getBoundingClientRect();
  const below = rect.bottom + 6;
  const top = below + height <= win.innerHeight - 8 ? below : Math.max(8, rect.top - height - 6);
  menu.style.left = `${Math.round(Math.min(Math.max(8, rect.left), win.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.round(Math.min(top, win.innerHeight - height - 8))}px`;
  menu.querySelector('[role="menuitem"]')?.focus();

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      editor.commands.focus();
    }
  };
  const onPointer = (event) => {
    if (!menu.contains(event.target) && event.target !== anchor) close();
  };
  function close() {
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onPointer, true);
    menu.remove();
    if (closeActive === close) closeActive = null;
  }
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onPointer, true);
  closeActive = close;
}
