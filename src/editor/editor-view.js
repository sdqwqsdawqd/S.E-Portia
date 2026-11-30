// Редактор на листе: один TipTap-редактор на текущий раздел, верхняя панель, предпросмотр, сессия правки.
import { Editor, Extension, getSchema } from '@tiptap/core';
import DragHandle from '@tiptap/extension-drag-handle';
import { charterExtensions, htmlToDoc } from './schema/index.js';
import { createToolbar } from './toolbar.js';
import { closeColorPicker } from './color-picker.js';
import { cardDialog, confirmDialog, imageDialog, linkDialog, tooltipDialog } from './dialogs.js';

const STATUS_SAVED = 'Сохранено';
const STATUS_DIRTY = 'Есть несохранённые изменения';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function barButton(label, className, onClick, icon) {
  const button = el('button', `editor-btn ${className}`.trim());
  button.type = 'button';
  if (icon) {
    button.append(el('span', 'tool-icon', icon), el('span', 'tool-text', label));
    button.setAttribute('aria-label', label);
  } else {
    button.textContent = label;
  }
  button.title = label;
  button.addEventListener('mousedown', (event) => event.preventDefault());
  button.addEventListener('click', onClick);
  return button;
}

/**
 * Включает правку устава прямо на листе.
 * @param {{ store: object, view: { show, update, currentId }, charter: object }} options
 * @returns editorSession
 */
export function mountEditor({ store, view, charter }) {
  const doc = document;
  const html = doc.documentElement;
  const content = doc.getElementById('right-page-content');
  const paper = doc.querySelector('.paper');

  let base = charter; // последняя сохранённая (или загруженная) версия
  const edits = new Map(); // id раздела → { html, baseline }
  let editor = null;
  let currentId = null;
  let preview = false;

  const extensions = [
    ...charterExtensions(),
    DragHandle.configure({
      render: () => {
        const handle = el('div', 'drag-handle');
        handle.title = 'Перетащите, чтобы переставить блок';
        handle.setAttribute('aria-hidden', 'true');
        return handle;
      },
    }),
    Extension.create({
      name: 'charterEditorKeys',
      priority: 1000,
      addKeyboardShortcuts: () => ({
        'Mod-k': () => {
          if (editor) linkDialog(editor);
          return true;
        },
        // Enter на выбранной подсказке/карточке/картинке — правка в диалоге.
        Enter: () => openNodeDialog(editor?.state.selection.node, editor?.state.selection.from),
      }),
    }),
  ];
  const schema = getSchema(extensions);

  // ---- Панели ----
  const dock = el('div', 'editor-dock');
  const bar = el('div', 'editor-bar');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Редактор устава');
  const title = el('span', 'editor-bar-title', 'Редактор');
  const status = el('span', 'editor-status', STATUS_SAVED);
  status.setAttribute('role', 'status');
  const undo = barButton('Отменить', 'editor-only is-compact', () => editor?.chain().focus().undo().run(), '↶');
  const redo = barButton('Повторить', 'editor-only is-compact', () => editor?.chain().focus().redo().run(), '↷');
  undo.title = 'Отменить (Ctrl+Z)';
  redo.title = 'Повторить (Ctrl+Shift+Z)';
  const previewButton = barButton('Предпросмотр', 'editor-preview-toggle', () => setPreview(!preview));
  previewButton.setAttribute('aria-pressed', 'false');
  const save = barButton('Сохранить', 'editor-only is-primary', () => {
    doc.dispatchEvent(new CustomEvent('editor:save-request', { detail: { session } }));
  });
  const exit = barButton('Выйти', 'editor-only editor-exit', () => exitEditor());
  exit.title = 'Выйти из редактора';
  const statusWrap = el('div', 'editor-bar-status');
  statusWrap.append(title, status);
  const actions = el('div', 'editor-bar-actions');
  actions.append(undo, redo, previewButton, save, exit);
  bar.append(statusWrap, actions);

  const toolbar = createToolbar({ getEditor: () => editor, store });
  dock.append(bar, toolbar.element);
  paper.parentNode.insertBefore(dock, paper);
  html.classList.add('is-editing');

  // ---- Состояние ----
  function isDirty() {
    for (const entry of edits.values()) if (entry.html !== entry.baseline) return true;
    return false;
  }

  function getPages() {
    const pages = { ...base.pages };
    for (const [id, entry] of edits) if (entry.html !== entry.baseline) pages[id] = entry.html;
    return pages;
  }

  function refreshBar() {
    const dirty = isDirty();
    status.textContent = dirty ? STATUS_DIRTY : STATUS_SAVED;
    status.classList.toggle('is-dirty', dirty);
    undo.disabled = !editor?.can().undo();
    redo.disabled = !editor?.can().redo();
  }

  function emitChange() {
    refreshBar();
    doc.dispatchEvent(new CustomEvent('editor:change', { detail: { dirty: isDirty(), sectionId: currentId } }));
  }

  function openNodeDialog(node, pos) {
    if (!node || !editor?.isEditable) return false;
    const target = { node, pos };
    if (node.type.name === 'tooltip') tooltipDialog(editor, target);
    else if (node.type.name === 'leadershipCard') cardDialog(editor, store, target);
    else if (node.type.name === 'image') imageDialog(editor, store, target);
    else return false;
    return true;
  }

  function mountSection(id) {
    if (!id) return;
    closeColorPicker();
    toolbar.closeMenus();
    if (editor) {
      editor.destroy();
      editor = null;
    }
    currentId = id;
    const entry = edits.get(id);
    const source = entry ? entry.html : base.pages[id] ?? '';
    // Лист посетителя заменяется листом редактора (тот же HTML, тот же вид).
    content.replaceChildren();
    const instance = new Editor({
      element: content,
      extensions,
      injectCSS: false,
      editable: !preview,
      // Начальное содержимое — не шаг истории: Ctrl+Z не стирает раздел.
      content: htmlToDoc(schema, source).toJSON(),
      editorProps: {
        attributes: { class: 'charter-editor', 'aria-label': 'Текст раздела', spellcheck: 'true' },
        handleDoubleClickOn: (_view, _pos, node, nodePos) => openNodeDialog(node, nodePos),
      },
    });
    editor = instance;
    const current = instance.getHTML();
    edits.set(id, { html: current, baseline: entry ? entry.baseline : current });
    instance.on('update', () => {
      if (editor !== instance) return;
      edits.get(id).html = instance.getHTML();
      emitChange();
    });
    instance.on('transaction', () => {
      if (editor !== instance) return;
      toolbar.refresh();
      refreshBar();
    });
    toolbar.refresh();
    refreshBar();
  }

  function setPreview(on) {
    preview = on;
    closeColorPicker();
    toolbar.closeMenus();
    html.classList.toggle('is-preview', on);
    previewButton.setAttribute('aria-pressed', on ? 'true' : 'false');
    previewButton.textContent = on ? 'Вернуться к правке' : 'Предпросмотр';
    previewButton.title = on ? 'Вернуться к правке' : 'Предпросмотр: как видит посетитель';
    title.textContent = on ? 'Предпросмотр' : 'Редактор';
    editor?.setEditable(!on);
  }

  async function exitEditor() {
    if (isDirty()) {
      const ok = await confirmDialog({
        title: 'Выйти из редактора?',
        text: 'Есть несохранённые изменения. Если выйти сейчас, они пропадут.',
        confirmLabel: 'Выйти без сохранения',
      });
      if (!ok) return;
    }
    window.removeEventListener('beforeunload', onBeforeUnload);
    const url = new URL(window.location.href);
    url.searchParams.delete('edit');
    window.location.assign(url.href);
  }

  function onBeforeUnload(event) {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  const onShown = (event) => mountSection(event.detail?.id);
  doc.addEventListener('charter:section-shown', onShown);
  window.addEventListener('beforeunload', onBeforeUnload);

  /** Новая сохранённая версия: правки сбрасываются, текущий лист остаётся, если совпадает с ней. */
  function markSaved(next) {
    base = next;
    const keep = editor && currentId && next.pages[currentId] === editor.getHTML();
    edits.clear();
    if (keep) {
      const current = editor.getHTML();
      edits.set(currentId, { html: current, baseline: current });
    } else if (currentId && next.sections.some((s) => s.id === currentId)) {
      mountSection(currentId);
    }
    emitChange();
  }

  function destroy() {
    doc.removeEventListener('charter:section-shown', onShown);
    window.removeEventListener('beforeunload', onBeforeUnload);
    editor?.destroy();
    editor = null;
    dock.remove();
    html.classList.remove('is-editing', 'is-preview');
  }

  const session = {
    getPages,
    isDirty,
    markSaved,
    destroy,
    currentId: () => currentId,
    getEditor: () => editor,
    getCharter: () => base,
    isPreview: () => preview,
    setPreview,
    selectedText: () => {
      if (!editor) return '';
      const { from, to } = editor.state.selection;
      return editor.state.doc.textBetween(from, to, ' ');
    },
  };

  mountSection(view.currentId());
  return session;
}
