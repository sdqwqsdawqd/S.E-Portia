// Управление руководством в редакторе: «+ Добавить в руководство» у сетки, «↑ ↓ Изменить Удалить» у карточки.
// Это только вид редактора (NodeView): сохраняемый HTML (renderHTML) не меняется.
import { icon } from './icons.js';
import { renderCardElement } from './schema/leadership.js';
import { cardDialog } from './dialogs.js';
import { showUndoToast } from './undo-toast.js';

function button(doc, label, text, onClick, className = '', iconName = null) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = `editor-btn is-compact ${className}`.trim();
  b.setAttribute('aria-label', label);
  b.title = label;
  if (iconName) b.append(icon(iconName, '', doc));
  if (text) b.append(doc.createTextNode(text));
  b.addEventListener('mousedown', (event) => event.preventDefault());
  b.addEventListener('click', (event) => {
    event.preventDefault();
    onClick();
  });
  return b;
}

/** Переставляет карточку на соседнее место в сетке (delta = -1 выше, +1 ниже). */
function moveCard(editor, pos, delta) {
  const { state } = editor;
  const node = state.doc.nodeAt(pos);
  if (!node) return;
  const $pos = state.doc.resolve(pos);
  const index = $pos.index();
  const parent = $pos.parent;
  const target = index + delta;
  if (target < 0 || target >= parent.childCount) return;
  const tr = state.tr.delete(pos, pos + node.nodeSize);
  const neighbour = parent.child(target);
  const insertAt = delta < 0 ? pos - neighbour.nodeSize : pos + neighbour.nodeSize;
  tr.insert(insertAt, node);
  editor.view.dispatch(tr.scrollIntoView());
}

/**
 * Подменяет узлы руководства версиями с элементами управления.
 * @param {Array} extensions — charterExtensions()
 * @param {{ getEditor: () => import('@tiptap/core').Editor, store: object }} context
 */
export function withLeadershipControls(extensions, { getEditor, store }) {
  return extensions.map((ext) => {
    if (ext.name === 'leadershipGrid') {
      return ext.extend({
        addNodeView() {
          return ({ node, getPos }) => {
            const doc = document;
            const dom = doc.createElement('div');
            dom.className = 'leadership-edit';
            const content = doc.createElement('div');
            content.className = 'leadership-grid';
            const add = button(doc, '+ Добавить в руководство', 'Добавить в руководство', () => {
              const editor = getEditor();
              const pos = getPos();
              if (!editor?.isEditable || typeof pos !== 'number') return;
              const grid = editor.state.doc.nodeAt(pos);
              cardDialog(editor, store, null, { insertAt: pos + grid.nodeSize - 1 });
            }, 'leadership-add', 'plus');
            const bar = doc.createElement('div');
            bar.className = 'leadership-add-bar';
            bar.contentEditable = 'false';
            bar.appendChild(add);
            dom.append(content, bar);
            return {
              dom,
              contentDOM: content,
              update: (next) => next.type === node.type,
              stopEvent: (event) => bar.contains(event.target),
              ignoreMutation: (mutation) => bar.contains(mutation.target),
            };
          };
        },
      });
    }
    if (ext.name === 'leadershipCard') {
      return ext.extend({
        addNodeView() {
          return ({ node, getPos }) => {
            const doc = document;
            const dom = renderCardElement(node.attrs);
            const controls = doc.createElement('div');
            controls.className = 'card-controls';
            controls.contentEditable = 'false';
            const at = () => (typeof getPos() === 'number' ? getPos() : null);
            const editor = () => getEditor();
            controls.append(
              button(doc, 'Выше', '', () => { const p = at(); if (p !== null && editor()?.isEditable) moveCard(editor(), p, -1); }, '', 'up'),
              button(doc, 'Ниже', '', () => { const p = at(); if (p !== null && editor()?.isEditable) moveCard(editor(), p, 1); }, '', 'down'),
              button(doc, 'Изменить', 'Изменить', () => {
                const p = at();
                const ed = editor();
                if (p === null || !ed?.isEditable) return;
                cardDialog(ed, store, { node: ed.state.doc.nodeAt(p), pos: p });
              }, '', 'edit'),
              button(doc, 'Удалить', 'Удалить', () => {
                const p = at();
                const ed = editor();
                if (p === null || !ed?.isEditable) return;
                const card = ed.state.doc.nodeAt(p);
                ed.chain().focus().setNodeSelection(p).deleteSelection().run();
                showUndoToast(doc, {
                  bound: true,
                  text: `Удалено: карточка ${card?.attrs.photoAlt ? `«${card.attrs.photoAlt}»` : 'руководства'}`,
                  // Возвращаем ту же карточку на её место (а не «отмену», которая могла бы откатить и другие правки).
                  onUndo: () => ed.chain().focus().insertContentAt(Math.min(p, ed.state.doc.content.size), card.toJSON()).run(),
                });
              }, 'is-danger', 'trash'),
            );
            dom.appendChild(controls);
            return {
              dom,
              update: () => false,
              stopEvent: (event) => controls.contains(event.target),
              ignoreMutation: () => true,
            };
          };
        },
      });
    }
    return ext;
  });
}
