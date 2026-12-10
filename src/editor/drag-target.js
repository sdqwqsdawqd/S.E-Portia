// Подсветка блока, который переставит ручка перетаскивания: украшение ProseMirror (в сохраняемый HTML не попадает).
import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('dragTarget');

export const DragTargetHighlight = Extension.create({
  name: 'dragTargetHighlight',
  addProseMirrorPlugins() {
    return [dropBlockPlugin(), new Plugin({
      key,
      state: {
        init: () => null,
        apply(tr, pos) {
          const meta = tr.getMeta(key);
          if (meta !== undefined) return meta;
          return pos === null || !tr.docChanged ? pos : null;
        },
      },
      props: {
        decorations(state) {
          const pos = key.getState(state);
          const node = pos === null ? null : state.doc.nodeAt(pos);
          if (!node) return null;
          return DecorationSet.create(state.doc, [Decoration.node(pos, pos + node.nodeSize, { class: 'is-drag-target' })]);
        },
      },
    })];
  },
});

/** pos — начало блока или null (снять подсветку). */
export function setDragTarget(view, pos) {
  if (key.getState(view.state) === pos) return;
  view.dispatch(view.state.tr.setMeta(key, pos).setMeta('addToHistory', false));
}

// Перетаскивание целого пункта за ручку: где бы его ни отпустили — на тексте другого пункта или между
// пунктами, — он встаёт перед пунктом под мышью (верхняя половина) или после него (нижняя).
// Без этого отпущенный на тексте пункт «никуда не помещался» (пункт нельзя вставить внутрь абзаца).
const EDGE = 70; // у края экрана при перетаскивании страница сама прокручивается
const STEP = 18;

function dropBlockPlugin() {
  return new Plugin({
    props: {
      handleDOMEvents: {
        dragover(view, event) {
          if (!view.dragging) return false;
          const win = view.dom.ownerDocument.defaultView;
          if (event.clientY < EDGE) win.scrollBy(0, -STEP);
          else if (event.clientY > win.innerHeight - EDGE) win.scrollBy(0, STEP);
          return false;
        },
      },
      handleDrop(view, event, _slice, moved) {
        const { selection, doc } = view.state;
        // Ручка выделяет пункт целиком (NodeSelection или диапазон блоков) — края на верхнем уровне.
        if (!moved || selection.empty || selection.$from.depth !== 0 || selection.$to.depth !== 0) return false;
        let target = doc.content.size;
        let found = false;
        doc.forEach((child, offset) => {
          if (found) return;
          const dom = view.nodeDOM(offset);
          if (!(dom instanceof HTMLElement)) return;
          const rect = dom.getBoundingClientRect();
          if (event.clientY < rect.top + rect.height / 2) {
            target = offset;
            found = true;
          }
        });
        event.preventDefault();
        // На своё же место — ничего не делаем.
        if (target === selection.from || target === selection.to) return true;
        const content = doc.slice(selection.from, selection.to).content;
        const tr = view.state.tr.delete(selection.from, selection.to);
        const at = tr.mapping.map(target);
        tr.insert(at, content);
        if (content.childCount === 1) tr.setSelection(NodeSelection.create(tr.doc, at));
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    },
  });
}
