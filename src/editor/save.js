// Сохранение устава одним запросом: проверка ревизии, конфликт, истёкший вход, черновик, realtime в редакторе.
import { appendEntry, changelogEntry } from '../data/changelog.js';
import { buildContent } from '../data/content-model.js';
import { AuthError, ConflictError } from '../data/charter-store.js';
import { showNotice } from '../charter/notice.js';
import { clearDraft, flushDraft, readDraft, writeDraft } from './draft.js';
import { confirmDialog, openDialog } from './dialogs.js';
import { closeRevisionPreview } from './history-panel.js';

const pad = (n) => String(n).padStart(2, '0');

/** Местная дата YYYY-MM-DD для имени файла. */
export function localDateStamp(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const timeOf = (value) => {
  const date = value ? new Date(value) : new Date();
  return (Number.isNaN(date.getTime()) ? new Date() : date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
};

const dateTimeOf = (value) => new Date(value).toLocaleString('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function paragraph(form, text, className = 'editor-dialog-text') {
  form.appendChild(el('p', className, text));
}

/** Черновик текущих правок (только изменённые разделы + полный список разделов). */
function draftOf(session) {
  return {
    pages: session.getChangedPages(),
    sections: session.getSections(),
    baseRevision: session.getCharter().revision,
    baseSectionIds: session.getCharter().sections.map((s) => s.id),
  };
}

/** Немедленно кладёт правки в черновик: при любой неудаче сохранения они переживут перезагрузку. */
function keepDraft(session, allowed = true) {
  if (!allowed || !session.isDirty()) return;
  writeDraft(draftOf(session));
  flushDraft();
}

/** Скачивает «мою копию» устава: {content, revision, updatedAt}. */
export function downloadCopy(session) {
  const copy = {
    content: buildContent(session.getPages(), session.getSections(), session.getCharter().changelog),
    revision: session.getCharter().revision,
    updatedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `portia-charter-${localDateStamp()}.json`;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Сохраняет все разделы одним вызовом update_charter с ожидаемой ревизией.
 * hooks.onSaved(charter) — новая сохранённая версия; hooks.onConflict / onAuth — показ диалогов.
 * @returns {'saved'|'clean'|'busy'|'conflict'|'auth'|'error'}
 */
export async function saveAll(session, store, hooks = {}) {
  if (session.isBusy()) return 'busy';
  if (!session.isDirty()) {
    session.setStatus('Сохранено');
    showNotice('Нечего сохранять: изменений нет', 3000);
    return 'clean';
  }
  // Журнал изменений: запись о том, что поменялось с прошлой сохранённой версии.
  const base = session.getCharter();
  const pages = session.getPages();
  const sections = session.getSections();
  const entry = changelogEntry(base, pages, sections);
  const changelog = entry ? appendEntry(base.changelog ?? [], entry) : base.changelog;
  const content = buildContent(pages, sections, changelog);
  const expected = base.revision;
  session.setBusy(true);
  session.setStatus('Сохранение…', 'saving');
  try {
    const next = await store.save(content, expected);
    if (!next || !next.sections?.length) throw new Error('empty_response');
    session.setBusy(false);
    session.markSaved(next);
    if (hooks.canWriteDraft?.() ?? true) clearDraft();
    session.setStatus('Сохранено');
    hooks.onSaved?.(next);
    return 'saved';
  } catch (error) {
    session.setBusy(false);
    keepDraft(session, hooks.canWriteDraft?.() ?? true);
    if (error instanceof ConflictError) {
      session.setStatus('Не сохранено: устав изменён в другом месте', 'error');
      hooks.onConflict?.();
      return 'conflict';
    }
    if (error instanceof AuthError) {
      session.setStatus('Не сохранено: войдите снова', 'error');
      hooks.onAuth?.();
      return 'auth';
    }
    session.setStatus('Не сохранено: нет связи', 'error');
    showNotice('Не удалось сохранить. Правки остались в редакторе и в черновике — нажмите «Сохранить» ещё раз.', 7000);
    return 'error';
  }
}

/**
 * Связывает сессию редактора с хранилищем: кнопка «Сохранить», черновик, realtime, диалоги.
 * @returns {{ save, handleRemote, offerDraft, destroy }}
 */
export function createSaveController({ session, store, view }) {
  const doc = document;
  let banner = null;
  let latestRemote = null;
  // Пока владелец не решил судьбу старого черновика, хранилище не трогаем: ни запись, ни удаление.
  let draftResolved = true;

  function announceBase(charter) {
    doc.dispatchEvent(new CustomEvent('editor:base-changed', { detail: { charter } }));
  }

  function hideBanner() {
    banner?.remove();
    banner = null;
    latestRemote = null;
  }

  function onBaseChanged(charter) {
    if (latestRemote && charter.revision >= latestRemote.revision) hideBanner();
    announceBase(charter);
  }

  /** Отбрасывает правки (после подтверждения) и загружает последнюю сохранённую версию. */
  async function loadLatest({ ask = true } = {}) {
    if (ask && session.isDirty()) {
      const ok = await confirmDialog({
        title: 'Отбросить ваши правки?',
        text: 'Редактор загрузит последнюю сохранённую версию устава, а ваши несохранённые правки пропадут. Если они нужны — сначала скачайте свою копию JSON.',
        confirmLabel: 'Загрузить новую версию',
        danger: true,
      });
      if (!ok) return false;
    }
    let latest;
    try {
      latest = await store.load();
    } catch {
      latest = null;
    }
    if (!latest || latest.source !== 'supabase') {
      showNotice('Не удалось получить новую версию. Проверьте связь и попробуйте ещё раз.', 6000);
      return false;
    }
    closeRevisionPreview();
    session.markSaved(latest);
    view.update(latest);
    if (draftResolved) clearDraft();
    onBaseChanged(latest);
    hideBanner();
    return true;
  }

  function conflictDialog() {
    const api = openDialog({
      title: 'Устав изменён в другом месте',
      submitLabel: 'Скачать мою копию JSON',
      cancelLabel: 'Продолжить правку',
      render: (form) => {
        paragraph(form, 'Пока вы правили, устав сохранили в другом месте (например, в другой вкладке). Ваши правки не отправлены и не потеряны: они остаются в редакторе и в черновике.');
        paragraph(form, 'Скачайте свою копию, затем загрузите новую версию и перенесите в неё нужные правки.', 'editor-hint');
      },
      onSubmit: () => {
        downloadCopy(session);
        return false; // диалог остаётся: дальше — «Загрузить новую версию»
      },
      extra: [{
        label: 'Загрузить новую версию',
        className: 'is-push-left',
        // Диалог закрывается только после подтверждения и успешной загрузки; при отмене фокус возвращается в него.
        onClick: (btn) => {
          loadLatest().then((ok) => { if (ok) api.close(); else if (btn.isConnected) btn.focus(); });
          return false;
        },
      }],
    });
  }

  function authDialog() {
    openDialog({
      title: 'Сессия истекла — войдите снова',
      submitLabel: 'Закрыть',
      submitClass: '',
      cancelLabel: null,
      render: (form) => {
        paragraph(form, 'Вход владельца закончился, поэтому устав не сохранён. Правки остались в редакторе и в черновике на этом устройстве.');
        paragraph(form, 'Войдите в новой вкладке, вернитесь сюда и нажмите «Сохранить» ещё раз.', 'editor-hint');
        const link = el('a', 'editor-btn is-primary editor-dialog-link', 'Войти снова');
        link.href = 'owner-login.html';
        link.target = '_blank';
        link.rel = 'noopener';
        form.appendChild(link);
      },
    });
  }

  const save = () => saveAll(session, store, {
    onSaved: onBaseChanged, onConflict: conflictDialog, onAuth: authDialog, canWriteDraft: () => draftResolved,
  });

  function showBanner(charter) {
    latestRemote = charter;
    banner?.remove();
    banner = el('div', 'editor-remote-banner');
    banner.setAttribute('role', 'status');
    const text = el('span', 'editor-remote-text', `Есть более новая версия от ${timeOf(charter.updatedAt)}. Ваши правки не тронуты.`);
    const load = el('button', 'editor-btn is-compact', 'Загрузить её');
    load.type = 'button';
    load.addEventListener('click', () => loadLatest());
    banner.append(text, load);
    session.dock.appendChild(banner);
  }

  /**
   * Новая версия по realtime. 'ignore' — своя или старее открытой; 'held' — есть правки, показана плашка;
   * 'apply' — правок нет, версию можно показать.
   */
  function handleRemote(charter) {
    if (!charter || charter.revision <= session.getCharter().revision) return 'ignore';
    if (session.isDirty() || session.isBusy()) {
      showBanner(charter);
      doc.dispatchEvent(new CustomEvent('editor:remote-update', { detail: { charter } }));
      return 'held';
    }
    hideBanner();
    return 'apply';
  }

  function hasChanges(draft, charter) {
    const pagesChanged = Object.entries(draft.pages).some(([id, html]) => charter.pages[id] !== html);
    const key = (list) => JSON.stringify(list.map((s) => [s.id, s.label]));
    return pagesChanged || key(draft.sections) !== key(charter.sections);
  }

  /**
   * При входе в редактор: есть черновик с правками → предложить восстановить.
   * Выбор обязателен (только «Восстановить» / «Удалить черновик» с подтверждением): отложенный черновик
   * затёрла бы первая же правка новой сессии. До выбора хранилище черновика не меняется.
   */
  function offerDraft() {
    const draft = readDraft();
    if (!draft) return null;
    const charter = session.getCharter();
    if (!hasChanges(draft, charter)) {
      clearDraft();
      return null;
    }
    draftResolved = false;
    const resolve = () => {
      draftResolved = true;
      onChange(); // текущее состояние редактора теперь попадает в черновик
    };
    let api = null;
    api = openDialog({
      title: `Восстановить черновик от ${dateTimeOf(draft.savedAt)}?`,
      submitLabel: 'Восстановить',
      cancelLabel: null,
      dismissible: false,
      render: (form) => {
        paragraph(form, 'На этом устройстве остались несохранённые правки устава. Их можно вернуть в редактор и сохранить.');
        if (draft.baseRevision !== charter.revision) {
          const warn = el('p', 'editor-dialog-warning',
            `Черновик сделан для версии ${draft.baseRevision}, а сейчас открыта версия ${charter.revision}: устав успели изменить. Восстановленные разделы заменят их новый текст — проверьте перед сохранением.`);
          warn.setAttribute('role', 'note');
          form.appendChild(warn);
        }
      },
      onSubmit: () => {
        draftResolved = true;
        session.applyChanges({
          pages: draft.pages,
          sections: draft.sections,
          // Черновик без списка (ранний формат): знал только свои разделы — чужие не удаляем.
          knownIds: draft.baseSectionIds ?? draft.sections.map((s) => s.id),
        });
        resolve();
      },
      extra: [{
        label: 'Удалить черновик',
        danger: true,
        onClick: () => {
          confirmDialog({
            title: 'Удалить черновик?',
            text: 'Несохранённые правки из черновика пропадут навсегда — вернуть их будет нельзя.',
            confirmLabel: 'Удалить черновик',
            danger: true,
          }).then((ok) => {
            if (!ok) return;
            clearDraft();
            resolve();
            api?.close();
          });
          return false;
        },
      }],
    });
    return api;
  }

  // Черновик — при каждом изменении (с задержкой), сразу — при уходе со страницы.
  function onChange() {
    if (!draftResolved) return;
    if (session.isDirty()) writeDraft(draftOf(session));
    else clearDraft();
  }
  const onRequest = () => { save(); };
  const onLeave = () => { if (draftResolved) flushDraft(); };
  doc.addEventListener('editor:change', onChange);
  doc.addEventListener('editor:save-request', onRequest);
  window.addEventListener('pagehide', onLeave);
  window.addEventListener('beforeunload', onLeave);

  function destroy() {
    doc.removeEventListener('editor:change', onChange);
    doc.removeEventListener('editor:save-request', onRequest);
    window.removeEventListener('pagehide', onLeave);
    window.removeEventListener('beforeunload', onLeave);
    hideBanner();
  }

  return { save, handleRemote, offerDraft, loadLatest, destroy };
}
