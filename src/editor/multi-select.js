// Ctrl + выделение мышью добавляет ещё один фрагмент; оформление применяется ко всем сразу одним шагом отмены.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('multiSelect');

/** Дополнительные (Ctrl) диапазоны, кроме текущего выделения. */
export function getExtraRanges(state) {
  return key.getState(state) ?? [];
}

export const MultiSelect = Extension.create({
  name: 'multiSelect',
  addProseMirrorPlugins() {
    return [new Plugin({
      key,
      state: {
        init: () => [],
        apply(tr, ranges) {
          const meta = tr.getMeta(key);
          if (meta === 'clear') return [];
          const mapped = ranges
            .map((r) => ({ from: tr.mapping.map(r.from), to: tr.mapping.map(r.to) }))
            .filter((r) => r.to > r.from);
          return meta?.add ? [...mapped, meta.add] : mapped;
        },
      },
      props: {
        decorations(state) {
          const ranges = getExtraRanges(state);
          if (!ranges.length) return null;
          return DecorationSet.create(state.doc, ranges.map((r) => Decoration.inline(r.from, r.to, { class: 'multi-selection' })));
        },
        handleDOMEvents: {
          mousedown(view, event) {
            if (event.button !== 0) return false;
            const { selection } = view.state;
            if (event.ctrlKey || event.metaKey) {
              if (selection instanceof TextSelection && selection.to > selection.from) {
                view.dispatch(view.state.tr.setMeta(key, { add: { from: selection.from, to: selection.to } }).setMeta('addToHistory', false));
              }
            } else if (getExtraRanges(view.state).length) {
              view.dispatch(view.state.tr.setMeta(key, 'clear').setMeta('addToHistory', false));
            }
            return false;
          },
        },
      },
    })];
  },
});

/**
 * Применяет команду ко всем диапазонам (дополнительные + текущее выделение) в одной транзакции.
 * @param {import('@tiptap/core').Editor} editor
 * @param {(chain: any) => any} run
 */
export function applyToSelections(editor, run) {
  const extras = getExtraRanges(editor.state);
  let chain = editor.chain().focus();
  if (!extras.length) return run(chain).run();
  const { from, to } = editor.state.selection;
  for (const range of extras) chain = run(chain.setTextSelection(range));
  chain = run(chain.setTextSelection({ from, to }));
  // После применения фрагменты отпускаются: следующая кнопка действует только на новое выделение.
  chain = chain.command(({ tr }) => {
    tr.setMeta(key, 'clear');
    return true;
  });
  return chain.run();
}

/** Цепочка команд, которая при run() применяется ко всем выделенным фрагментам. */
export function multiChain(editor) {
  const calls = [];
  const proxy = new Proxy({}, {
    get(_, name) {
      if (name === 'run') return () => applyToSelections(editor, (chain) => calls.reduce((acc, [n, args]) => acc[n](...args), chain));
      return (...args) => {
        calls.push([name, args]);
        return proxy;
      };
    },
  });
  return proxy;
}
