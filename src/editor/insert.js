// Вставка блоков на лист и правка атомов (подсказка, карточка, картинка) по месту.
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

const LISTS = new Set(['bulletList', 'orderedList']);

/**
 * Позиция «сразу после текущего блока». Внутри списка — после всего списка,
 * при topLevel — после пункта раздела верхнего уровня.
 */
export function positionAfterBlock(state, { topLevel = false } = {}) {
  const { selection } = state;
  if (selection instanceof NodeSelection && (!topLevel || selection.$from.depth === 0)) {
    return selection.node.isInline ? selection.$from.after(selection.$from.depth) : selection.to;
  }
  const { $from } = selection;
  if ($from.depth === 0) return selection.to;
  if (topLevel) return $from.after(1);
  let depth = $from.depth;
  while (depth > 1 && !$from.node(depth).isTextblock) depth -= 1;
  for (let d = 1; d < depth; d += 1) {
    if (LISTS.has($from.node(d).type.name)) {
      depth = d;
      break;
    }
  }
  return $from.after(depth);
}

/** Вставляет блок после текущего и ставит курсор в его первый текст. */
export function insertBlock(editor, content, options = {}) {
  const pos = positionAfterBlock(editor.state, options);
  return editor.chain().focus()
    .insertContentAt(pos, content)
    .command(({ tr }) => {
      const $pos = tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size));
      const node = tr.doc.nodeAt(pos);
      if (node && node.isAtom && !node.isInline) tr.setSelection(NodeSelection.create(tr.doc, pos));
      else tr.setSelection(TextSelection.near($pos));
      tr.scrollIntoView();
      return true;
    })
    .run();
}

/** Меняет атрибуты узла в позиции pos (правка через диалог). */
export function updateNodeAt(editor, pos, attrs) {
  return editor.chain().focus().command(({ tr }) => {
    const node = tr.doc.nodeAt(pos);
    if (!node) return false;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
    tr.setSelection(NodeSelection.create(tr.doc, pos));
    return true;
  }).run();
}

/** Текст → безопасный HTML: только текстовые узлы и `<br>` на месте переносов строк. */
export function textToHtml(text) {
  const box = document.createElement('div');
  String(text ?? '').replace(/\r\n?/g, '\n').trim().split('\n').forEach((line, i) => {
    if (i) box.appendChild(document.createElement('br'));
    box.appendChild(document.createTextNode(line));
  });
  return box.innerHTML;
}
