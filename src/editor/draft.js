// Локальный черновик редактора: изменённые разделы, список разделов и ревизия, от которой шла правка.
export const DRAFT_KEY = 'portia-editor-draft-v2';
export const DRAFT_DELAY_MS = 800;

const PAGE_KEY = /^page\d+$/;

let timer = null;
let pending = null;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validSections(list) {
  return Array.isArray(list) && list.length > 0 && list.every((s) => isPlainObject(s)
    && typeof s.id === 'string' && PAGE_KEY.test(s.id) && typeof s.label === 'string');
}

function validPages(pages) {
  return isPlainObject(pages) && Object.entries(pages).every(([key, value]) => PAGE_KEY.test(key) && typeof value === 'string');
}

function store(value) {
  try {
    if (value) localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Хранилище недоступно или переполнено: черновик — страховка, не обязательство.
  }
}

/** Запоминает черновик (запись в хранилище — через 800 мс после последнего вызова). */
export function writeDraft({ pages, sections, baseRevision, baseSectionIds }) {
  pending = { version: 2, pages, sections, baseRevision, baseSectionIds, savedAt: Date.now() };
  clearTimeout(timer);
  timer = setTimeout(flushDraft, DRAFT_DELAY_MS);
}

/** Немедленно записывает отложенный черновик (уход со страницы, ошибка сохранения). */
export function flushDraft() {
  clearTimeout(timer);
  timer = null;
  if (!pending) return;
  const value = pending;
  pending = null;
  store(value);
}

/** Черновик или null, если его нет или он повреждён. */
export function readDraft() {
  let raw;
  try {
    raw = localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(data) || data.version !== 2) return null;
  if (!validPages(data.pages) || !validSections(data.sections)) return null;
  if (typeof data.baseRevision !== 'number' || !Number.isFinite(data.baseRevision)) return null;
  if (typeof data.savedAt !== 'number' || !Number.isFinite(data.savedAt)) return null;
  // Разделы версии, от которой шла правка (в ранних черновиках поля нет).
  const ids = data.baseSectionIds;
  if (ids !== undefined && !(Array.isArray(ids) && ids.every((id) => typeof id === 'string' && PAGE_KEY.test(id)))) return null;
  return {
    pages: data.pages,
    sections: data.sections,
    baseRevision: data.baseRevision,
    baseSectionIds: ids ?? null,
    savedAt: data.savedAt,
  };
}

/** Удаляет черновик и отменяет отложенную запись. */
export function clearDraft() {
  clearTimeout(timer);
  timer = null;
  pending = null;
  store(null);
}
