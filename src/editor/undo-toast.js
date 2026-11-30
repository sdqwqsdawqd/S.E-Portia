// Плашка «Удалено · Вернуть»: одна за раз, сама исчезает.
let current = null;

/**
 * @param {Document} doc
 * @param {{ text: string, onUndo: () => void, ms?: number }} options
 * @returns {{ dismiss(): void }}
 */
export function showUndoToast(doc, { text, onUndo, ms = 6000 }) {
  current?.dismiss();
  const toast = doc.createElement('div');
  toast.className = 'undo-toast';
  toast.setAttribute('role', 'status');
  const label = doc.createElement('span');
  label.className = 'undo-toast-text';
  label.textContent = text;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'editor-btn is-compact undo-toast-action';
  button.textContent = 'Вернуть';
  toast.append(label, button);

  let timer = 0;
  const handle = {
    dismiss() {
      clearTimeout(timer);
      toast.remove();
      if (current === handle) current = null;
    },
  };
  button.addEventListener('click', () => {
    handle.dismiss();
    onUndo();
  });
  doc.body.appendChild(toast);
  timer = setTimeout(() => handle.dismiss(), ms);
  current = handle;
  return handle;
}
