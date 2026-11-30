// История версий: последние 50 ревизий, просмотр версии на листе (только чтение) и «Вернуть эту версию»
// — версия подставляется в редактор как несохранённые правки и сохраняется обычным «Сохранить».
import { sanitizeCharterHtml } from '../data/sanitize.js';
import { pagesOf, parseSections } from '../data/content-model.js';
import { confirmDialog, openDialog } from './dialogs.js';
import { showNotice } from '../charter/notice.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Дата и время по-русски в местном времени браузера. */
export function formatRevisionDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'дата неизвестна';
  return date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

let active = null; // открытый просмотр версии

/** Закрывает просмотр версии, если он открыт. */
export function closeRevisionPreview() {
  active?.close();
}

function showRevisionPreview({ session, revision, createdAt, content }) {
  closeRevisionPreview();
  const doc = document;
  const html = doc.documentElement;
  const sheet = doc.getElementById('right-page-content');
  const pages = pagesOf(content);
  const sections = parseSections(content);
  const when = formatRevisionDate(createdAt);

  const banner = el('div', 'editor-history-banner');
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', `Просмотр версии ${revision}`);
  const text = el('p', 'editor-history-text');
  text.append(el('span', 'editor-history-tag', 'Только чтение'), el('span', 'editor-history-title', `Просмотр версии ${revision} от ${when}`));
  const restore = el('button', 'editor-btn is-primary', 'Вернуть эту версию');
  restore.type = 'button';
  const close = el('button', 'editor-btn', 'Закрыть');
  close.type = 'button';
  const actions = el('div', 'editor-history-actions');
  actions.append(restore, close);
  banner.append(text, actions);

  const box = el('div', 'paper-body editor-history-preview');
  box.setAttribute('aria-label', `Версия ${revision}, только чтение`);

  function render() {
    const id = session.currentId();
    const own = sections.find((s) => s.id === id);
    if (id && Object.hasOwn(pages, id)) {
      box.innerHTML = sanitizeCharterHtml(pages[id]);
      return;
    }
    const label = own?.label ?? session.getSections().find((s) => s.id === id)?.label ?? 'этот раздел';
    box.replaceChildren(el('p', 'editor-history-empty', `В версии ${revision} нет раздела «${label}».`));
  }

  const onShown = () => render();
  const onKey = (event) => {
    if (event.key === 'Escape' && !doc.querySelector('.editor-dialog-backdrop')) finish();
  };

  function finish() {
    if (active !== api) return;
    active = null;
    doc.removeEventListener('charter:section-shown', onShown);
    doc.removeEventListener('keydown', onKey);
    banner.remove();
    box.remove();
    sheet.hidden = false;
    html.classList.remove('is-history');
  }

  restore.addEventListener('click', async () => {
    if (session.isDirty()) {
      const ok = await confirmDialog({
        title: `Вернуть версию ${revision}?`,
        text: `Несохранённые правки в редакторе заменятся версией ${revision}. В устав она попадёт после «Сохранить».`,
        confirmLabel: 'Вернуть эту версию',
      });
      if (!ok) return;
    }
    finish();
    session.applyChanges({ pages, sections });
    showNotice(`Версия ${revision} в редакторе — нажмите «Сохранить», чтобы она попала в устав`, 6000);
  });
  close.addEventListener('click', () => finish());

  const api = { close: finish };
  active = api;
  html.classList.add('is-history');
  sheet.hidden = true;
  sheet.parentNode.insertBefore(box, sheet);
  session.dock.appendChild(banner);
  render();
  doc.addEventListener('charter:section-shown', onShown);
  doc.addEventListener('keydown', onKey);
  restore.focus();
  return api;
}

/** Диалог «История версий». */
export function openHistoryPanel({ session, store }) {
  let list;
  const dialogApi = openDialog({
    title: 'История версий',
    submitLabel: 'Закрыть',
    submitClass: '',
    cancelLabel: null,
    render: (form) => {
      form.appendChild(el('p', 'editor-dialog-text', 'Последние 50 сохранений. Просмотр открывает версию на листе; «Вернуть» подставляет её в редактор.'));
      list = el('ol', 'history-list');
      list.setAttribute('aria-label', 'Версии устава');
      list.setAttribute('aria-busy', 'true');
      list.appendChild(el('li', 'history-empty', 'Загрузка…'));
      form.appendChild(list);
    },
  });

  async function view(item, button) {
    button.disabled = true;
    button.textContent = 'Загрузка…';
    try {
      const content = await store.getRevision(item.revision);
      dialogApi.close();
      showRevisionPreview({ session, revision: item.revision, createdAt: item.created_at, content });
    } catch {
      button.disabled = false;
      button.textContent = 'Посмотреть';
      dialogApi.showError(`Не удалось открыть версию ${item.revision}. Проверьте связь и попробуйте ещё раз.`);
    }
  }

  store.listRevisions().then((items) => {
    list.replaceChildren();
    list.removeAttribute('aria-busy');
    // charter_revisions хранит заменённые версии, поэтому открытая версия в списке не встречается:
    // показываем её первой строкой — только для сведения, без «Посмотреть».
    const current = session.getCharter();
    const open = Number(current.revision);
    const currentRow = el('li', 'history-row');
    const currentInfo = el('div', 'history-info');
    currentInfo.append(el('span', 'history-num', `Текущая версия ${open}`));
    if (current.updatedAt) currentInfo.append(el('span', 'history-date', formatRevisionDate(current.updatedAt)));
    currentRow.appendChild(currentInfo);
    list.appendChild(currentRow);
    const past = items.filter((item) => Number(item.revision) !== open);
    if (!past.length) {
      list.appendChild(el('li', 'history-empty', 'Прежних версий пока нет.'));
      return;
    }
    for (const item of past) {
      const row = el('li', 'history-row');
      const info = el('div', 'history-info');
      info.appendChild(el('span', 'history-num', `Версия ${item.revision}`));
      info.appendChild(el('span', 'history-date', formatRevisionDate(item.created_at)));
      const button = el('button', 'editor-btn is-compact', 'Посмотреть');
      button.type = 'button';
      button.setAttribute('aria-label', `Посмотреть версию ${item.revision}`);
      button.addEventListener('click', () => view(item, button));
      row.append(info, button);
      list.appendChild(row);
    }
  }).catch(() => {
    list.replaceChildren(el('li', 'history-empty', 'Не удалось загрузить историю версий. Проверьте связь и откройте её ещё раз.'));
    list.removeAttribute('aria-busy');
  });

  return dialogApi;
}
