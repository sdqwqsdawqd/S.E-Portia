// Подсветка блока, который переставит ручка перетаскивания: украшение ProseMirror (в сохраняемый HTML не попадает).
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('dragTarget');

export const DragTargetHighlight = Extension.create({
  name: 'dragTargetHighlight',
  addProseMirrorPlugins() {
    return [new Plugin({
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
