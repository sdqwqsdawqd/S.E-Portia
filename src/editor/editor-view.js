// Редактор на листе: один TipTap-редактор на текущий раздел, верхняя панель, предпросмотр, сессия правки.
import { openAccessPanel } from './access-panel.js';
import { lastChangeText } from '../data/changelog.js';
import { createImageDrop } from './image-drop.js';
import { DragTargetHighlight, setDragTarget } from './drag-target.js';
import { icon, setIcon } from './icons.js';
import { Editor, Extension, getSchema } from '@tiptap/core';
import DragHandle from '@tiptap/extension-drag-handle';
import { charterExtensions, htmlToDoc } from './schema/index.js';
import { createToolbar } from './toolbar.js';
import { closeColorPicker } from './color-picker.js';
import { cardDialog, confirmDialog, imageDialog, linkDialog, tooltipDialog } from './dialogs.js';
import { openSectionsPanel } from './sections-panel.js';
import { openHistoryPanel } from './history-panel.js';
import { nextSectionId } from '../data/content-model.js';
import { createPageBreaks } from './page-breaks.js';
import { shortcutOf } from './shortcuts.js';
import { dismissBoundToast } from './undo-toast.js';
import { MultiSelect } from './multi-select.js';
import { openImageMenu, closeImageMenu } from './image-menu.js';
import { withLeadershipControls } from './leadership-view.js';

const STATUS_SAVED = 'Сохранено';
const statusDirty = (count) => `Не сохранено: ${count}`;
export const NEW_SECTION_LABEL = 'Новый раздел';
export const NEW_SECTION_HTML = '<div class="content-block"><h2 class="block-title">Новый раздел</h2><div class="block-text"><p></p></div></div>';

const pad = (n) => String(n).padStart(2, '0');
const renumber = (list) => list.map((s, i) => ({ id: s.id, label: s.label, num: pad(i + 1) }));
const sectionsKey = (list) => JSON.stringify(list.map((s) => [s.id, s.label]));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function barButton(label, className, onClick, iconName) {
  const button = el('button', `editor-btn ${className}`.trim());
  button.type = 'button';
  // Значок и подпись; подпись можно сменить через .tool-text (aria-label — постоянное имя кнопки).
  button.append(icon(iconName), el('span', 'tool-text', label));
  button.setAttribute('aria-label', label);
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
export function mountEditor({ store, view, charter, isOwner = false }) {
  const doc = document;
  const html = doc.documentElement;
  const paper = doc.getElementById('paperStack');
  // Лист редактора — одна длинная страница A4; view отдаёт её область текста.
  const sheetHost = () => view.editHost?.() ?? doc.getElementById('right-page-content');
  const breaks = createPageBreaks({
    getHost: sheetHost,
    getHtml: () => editor?.getHTML() ?? '',
    measureBreaks: (source) => view.measureBreaks?.(source) ?? [],
  });

  let base = charter; // последняя сохранённая (или загруженная) версия
  const edits = new Map(); // id раздела → { html, baseline } (baseline null — раздела нет в base)
  let sections = renumber(charter.sections); // список разделов в редакторе (имена, порядок)
  const deleted = new Set(); // разделы base, удалённые в редакторе
  let editor = null;
  let currentId = null;
  let preview = false;
  let busy = false; // идёт сохранение: лист только для чтения
  let statusNote = null; // { text, kind } — до следующей правки
  let dragPos = null; // блок под ручкой перетаскивания

  const extensions = [
    ...withLeadershipControls(charterExtensions(), { getEditor: () => editor, store }),
    MultiSelect,
    DragTargetHighlight,
    createImageDrop({ getEditor: () => editor, store }),
    DragHandle.configure({
      render: () => {
        const handle = el('div', 'drag-handle');
        handle.title = 'Перетащите, чтобы переставить блок';
        handle.setAttribute('aria-hidden', 'true');
        handle.appendChild(icon('grip'));
        // Наведение на ручку обводит блок, который она переставит (украшение ProseMirror, в HTML не попадает).
        const mark = (on) => {
          if (editor && !editor.isDestroyed) setDragTarget(editor.view, on ? dragPos : null);
        };
        handle.addEventListener('mouseenter', () => mark(true));
        handle.addEventListener('mouseleave', () => mark(false));
        handle.addEventListener('dragend', () => mark(false));
        return handle;
      },
      onNodeChange: ({ pos }) => {
        dragPos = typeof pos === 'number' && pos >= 0 ? pos : null;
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
  const undo = barButton('Отменить', 'editor-only is-compact', () => editor?.chain().focus().undo().run(), 'undo');
  const redo = barButton('Повторить', 'editor-only is-compact', () => editor?.chain().focus().redo().run(), 'redo');
  undo.title = 'Отменить (Ctrl+Z)';
  redo.title = 'Повторить (Ctrl+Shift+Z)';
  const previewButton = barButton('Предпросмотр', 'editor-preview-toggle', () => setPreview(!preview), 'eye');
  previewButton.setAttribute('aria-pressed', 'false');
  const sectionsButton = barButton('Разделы', 'editor-only editor-panel-btn', () => openSectionsPanel(session), 'sections');
  sectionsButton.title = 'Разделы: добавить, переименовать, переставить, удалить';
  const historyButton = barButton('История', 'editor-only editor-panel-btn', () => openHistoryPanel({ session, store }), 'history');
  historyButton.title = 'История версий';
  // Выдать доступ другим людям может только владелец.
  const accessButton = isOwner ? barButton('Доступ', 'editor-only editor-panel-btn', () => openAccessPanel({ store }), 'person') : null;
  if (accessButton) accessButton.title = 'Кто ещё может править устав';
  const save = barButton('Сохранить', 'editor-only is-primary', () => {
    doc.dispatchEvent(new CustomEvent('editor:save-request', { detail: { session } }));
  }, 'save');
  const exit = barButton('Выйти', 'editor-only editor-exit', () => exitEditor(), 'exit');
  exit.title = 'Выйти из редактора';
  const statusWrap = el('div', 'editor-bar-status');
  // Когда устав менялся в последний раз — рядом с состоянием сохранения.
  const lastChange = el('span', 'editor-lastchange');
  statusWrap.append(title, status, lastChange);
  const actions = el('div', 'editor-bar-actions');
  actions.append(...[undo, redo, previewButton, sectionsButton, historyButton, accessButton, save, exit].filter(Boolean));
  bar.append(statusWrap, actions);

  const toolbar = createToolbar({ getEditor: () => editor, store });
  dock.append(bar, toolbar.element);
  paper.parentNode.insertBefore(dock, paper);
  html.classList.add('is-editing');

  // ---- Состояние ----
  function getChangedPages() {
    const pages = {};
    for (const [id, entry] of edits) if (entry.html !== entry.baseline) pages[id] = entry.html;
    return pages;
  }

  function isDirty() {
    return Object.keys(getChangedPages()).length > 0 || deleted.size > 0 || sectionsKey(sections) !== sectionsKey(base.sections);
  }

  /** Изменённые (и добавленные) разделы + удалённые + 1, если у общих разделов другие названия или порядок. */
  function changeCount() {
    const baseIds = new Set(base.sections.map((s) => s.id));
    const ids = new Set(sections.map((s) => s.id));
    const listChanged = sectionsKey(sections.filter((s) => baseIds.has(s.id)))
      !== sectionsKey(base.sections.filter((s) => ids.has(s.id)));
    return Object.keys(getChangedPages()).length + deleted.size + (listChanged ? 1 : 0);
  }

  /** Все разделы для сохранения: сохранённые + правки, без удалённых. */
  function getPages() {
    const pages = { ...base.pages, ...getChangedPages() };
    for (const id of deleted) delete pages[id];
    return pages;
  }

  function refreshBar() {
    const dirty = isDirty();
    status.textContent = statusNote?.text ?? (dirty ? statusDirty(changeCount()) : STATUS_SAVED);
    lastChange.textContent = lastChangeText(base.revision, base.updatedAt);
    status.classList.toggle('is-dirty', dirty && statusNote?.kind !== 'error');
    status.classList.toggle('is-error', statusNote?.kind === 'error');
    status.classList.toggle('is-busy', statusNote?.kind === 'saving');
    undo.disabled = busy || !editor?.can().undo();
    redo.disabled = busy || !editor?.can().redo();
    save.disabled = busy;
    sectionsButton.disabled = busy;
    historyButton.disabled = busy;
  }

  function emitChange() {
    statusNote = null;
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
    // «Вернуть» карточки или картинки относится к прежнему листу — при смене раздела плашка уходит.
    dismissBoundToast();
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
    const host = sheetHost();
    host.replaceChildren();
    const instance = new Editor({
      element: host,
      extensions,
      injectCSS: false,
      editable: !preview && !busy,
      // Начальное содержимое — не шаг истории: Ctrl+Z не стирает раздел.
      content: htmlToDoc(schema, source).toJSON(),
      editorProps: {
        attributes: { class: 'charter-editor', 'aria-label': 'Текст раздела', spellcheck: 'true' },
        handleDoubleClickOn: (_view, _pos, node, nodePos) => openNodeDialog(node, nodePos),
        // Клик по картинке — меню «Заменить ▾».
        handleClickOn: (pmView, _pos, node, nodePos, _event, direct) => {
          if (!direct || node.type.name !== 'image' || !editor?.isEditable) return false;
          const anchor = pmView.nodeDOM(nodePos);
          if (anchor) openImageMenu(editor, nodePos, anchor, { store });
          return false;
        },
      },
    });
    editor = instance;
    const current = instance.getHTML();
    edits.set(id, { html: current, baseline: entry ? entry.baseline : current });
    instance.on('update', () => {
      const entry = edits.get(id);
      if (editor !== instance || !entry) return;
      entry.html = instance.getHTML();
      emitChange();
      breaks.refresh();
    });
    instance.on('transaction', () => {
      if (editor !== instance) return;
      toolbar.refresh();
      refreshBar();
    });
    toolbar.refresh();
    refreshBar();
    breaks.refreshNow();
    if (preview) view.renderPreview?.(instance.getHTML());
  }

  function setPreview(on) {
    preview = on;
    closeColorPicker();
    toolbar.closeMenus();
    html.classList.toggle('is-preview', on);
    previewButton.setAttribute('aria-pressed', on ? 'true' : 'false');
    previewButton.querySelector('.tool-text').textContent = on ? 'Вернуться к правке' : 'Предпросмотр';
    previewButton.setAttribute('aria-label', on ? 'Вернуться к правке' : 'Предпросмотр');
    setIcon(previewButton.querySelector('.tool-icon'), on ? 'edit' : 'eye');
    previewButton.title = on ? 'Вернуться к правке' : 'Предпросмотр: как видит посетитель';
    title.textContent = on ? 'Предпросмотр' : 'Редактор';
    editor?.setEditable(!on && !busy);
    view.renderPreview?.(on ? editor?.getHTML() ?? '' : null);
    if (!on) breaks.refreshNow();
  }

  /** Лист и меню разделов показывают текущее состояние редактора (имена, порядок, новые разделы). */
  function syncView() {
    view.update({ ...base, pages: getPages(), sections: sections.map((s) => ({ ...s })) });
  }

  function setSections(list) {
    sections = renumber(list);
    syncView();
    emitChange();
  }

  function addSection() {
    const known = [...sections, ...base.sections, ...[...Object.keys(base.pages), ...edits.keys()].map((id) => ({ id }))];
    const id = nextSectionId(known);
    edits.set(id, { html: NEW_SECTION_HTML, baseline: null });
    sections = renumber([...sections, { id, label: NEW_SECTION_LABEL }]);
    syncView();
    view.show(id);
    emitChange();
    return id;
  }

  /** Убирает раздел из устава (после сохранения). Последний раздел не удаляется. */
  /** Удаляет раздел; возвращает снимок для «Вернуть» (или false). */
  function removeSection(id) {
    const index = sections.findIndex((s) => s.id === id);
    if (sections.length <= 1 || index < 0) return false;
    // Текст храним в самом снимке: после «Сохранить» его уже нет ни в правках, ни в base.
    const snapshot = { section: { ...sections[index] }, index, html: edits.get(id)?.html ?? base.pages[id] ?? '' };
    sections = renumber(sections.filter((s) => s.id !== id));
    edits.delete(id);
    if (Object.hasOwn(base.pages, id)) deleted.add(id);
    syncView();
    emitChange();
    return snapshot;
  }

  /** Возвращает удалённый раздел на прежнее место с его текстом. */
  function restoreSection(snapshot) {
    const { section, index, html } = snapshot;
    if (sections.some((s) => s.id === section.id)) return;
    const list = [...sections];
    list.splice(Math.min(index, list.length), 0, { ...section });
    sections = renumber(list);
    deleted.delete(section.id);
    edits.set(section.id, { html, baseline: Object.hasOwn(base.pages, section.id) ? base.pages[section.id] : null });
    syncView();
    emitChange();
  }

  /**
   * Подставляет набор разделов (версия из истории, черновик) как несохранённые правки.
   * pages — HTML разделов (можно только изменённые), list — полный список разделов.
   * knownIds (черновик) — разделы, которые были, когда шла правка: удаляются только они, если их нет в list;
   * разделы, появившиеся позже (в другом месте), остаются в конце со своим текстом.
   * Без knownIds (версия из истории) — устав становится ровно таким, как list.
   */
  function applyChanges({ pages, sections: list, knownIds = null }) {
    edits.clear();
    deleted.clear();
    const ids = new Set(list.map((s) => s.id));
    const known = knownIds ? new Set(knownIds) : null;
    for (const [id, value] of Object.entries(pages)) {
      if (base.pages[id] !== value) edits.set(id, { html: value, baseline: base.pages[id] ?? null });
    }
    const added = [];
    for (const s of base.sections) {
      if (ids.has(s.id)) continue;
      if (!known || known.has(s.id)) deleted.add(s.id);
      else added.push(s);
    }
    sections = renumber([...list, ...added]);
    syncView();
    emitChange();
  }

  /** Пока идёт сохранение, лист и кнопки правки заблокированы: ничего не теряется между запросом и ответом. */
  function setBusy(on) {
    busy = on;
    editor?.setEditable(!preview && !on);
    refreshBar();
  }

  function setStatus(text, kind = 'info') {
    statusNote = text ? { text, kind } : null;
    refreshBar();
  }

  async function exitEditor() {
    if (isDirty()) {
      const ok = await confirmDialog({
        title: 'Выйти из редактора?',
        text: 'Есть несохранённые изменения — в устав они не попадут. Черновик останется на этом устройстве, его можно будет восстановить при следующем входе.',
        confirmLabel: 'Выйти без сохранения',
      });
      if (!ok) return;
    }
    window.removeEventListener('beforeunload', onBeforeUnload);
    doc.dispatchEvent(new CustomEvent('editor:exit'));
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

  // Ctrl+S / Ctrl+Z / Ctrl+Y (и Shift) по физическим кнопкам; при открытом диалоге клавиши редактора молчат.
  function onShortcut(event) {
    const action = shortcutOf(event);
    if (!action) return;
    if (action === 'save') event.preventDefault();
    if (doc.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const field = event.target?.closest?.('input, textarea, select');
    if (action !== 'save' && field) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === 'save') {
      if (!busy) doc.dispatchEvent(new CustomEvent('editor:save-request', { detail: { session } }));
      return;
    }
    if (preview || busy || !editor) return;
    if (action === 'undo') editor.chain().focus().undo().run();
    else editor.chain().focus().redo().run();
  }
  window.addEventListener('keydown', onShortcut, true);

  /** Новая сохранённая версия: правки сбрасываются, текущий лист остаётся, если совпадает с ней. */
  function markSaved(next) {
    base = next;
    sections = renumber(next.sections);
    deleted.clear();
    statusNote = null;
    syncView(); // лист и журнал изменений в «Логах» — из новой сохранённой версии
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
    window.removeEventListener('keydown', onShortcut, true);
    closeImageMenu();
    editor?.destroy();
    editor = null;
    dock.remove();
    html.classList.remove('is-editing', 'is-preview');
    breaks.destroy();
    view.renderPreview?.(null);
    view.setMode?.('read');
  }

  const session = {
    getPages,
    getChangedPages,
    getSections: () => sections.map((s) => ({ ...s })),
    setSections,
    addSection,
    removeSection,
    restoreSection,
    changeCount,
    applyChanges,
    setBusy,
    isBusy: () => busy,
    setStatus,
    dock,
    view,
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

  view.setMode?.('edit');
  mountSection(view.currentId());
  return session;
}
