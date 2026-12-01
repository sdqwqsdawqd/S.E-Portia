// Журнал изменений устава: при каждом сохранении редактор дописывает запись (номер редакции, дата, какие
// разделы изменены). Хранится в самом уставе (`__changelog`), чтобы его видели посетители;
// показывается под текстом раздела «Логи». Последние CHANGELOG_LIMIT записей, новые сверху.
export const CHANGELOG_LIMIT = 10;

const names = (value) => (Array.isArray(value) ? value.filter((n) => typeof n === 'string') : []);

function normalize(entry) {
  if (!entry || typeof entry !== 'object' || !Number.isFinite(entry.rev) || typeof entry.at !== 'string') return null;
  return {
    rev: entry.rev,
    at: entry.at,
    changed: names(entry.changed),
    added: names(entry.added),
    removed: names(entry.removed),
    renamed: Array.isArray(entry.renamed)
      ? entry.renamed.filter((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((n) => typeof n === 'string'))
      : [],
    reordered: entry.reordered === true,
  };
}

/** Журнал из содержимого устава; испорченные записи пропускаются. */
export function parseChangelog(content) {
  const raw = content?.__changelog;
  if (typeof raw !== 'string') return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map(normalize).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/**
 * Запись о том, чем новое состояние отличается от сохранённого base; null — отличий нет.
 * @param {{revision:number, pages:Record<string,string>, sections:Array<{id,label}>}} base
 */
export function changelogEntry(base, pages, sections, at = new Date().toISOString()) {
  const before = new Map(base.sections.map((s) => [s.id, s]));
  const after = new Map(sections.map((s) => [s.id, s]));
  const entry = { rev: base.revision + 1, at, changed: [], added: [], removed: [], renamed: [] };
  for (const s of sections) {
    const old = before.get(s.id);
    if (!old) {
      entry.added.push(s.label);
      continue;
    }
    if (old.label !== s.label) entry.renamed.push([old.label, s.label]);
    if ((base.pages[s.id] ?? '') !== (pages[s.id] ?? '')) entry.changed.push(s.label);
  }
  for (const s of base.sections) if (!after.has(s.id)) entry.removed.push(s.label);
  const kept = (list) => list.map((s) => s.id).filter((id) => before.has(id) && after.has(id));
  const reordered = kept(base.sections).join() !== kept(sections).join();
  entry.reordered = reordered;
  const empty = !entry.changed.length && !entry.added.length && !entry.removed.length && !entry.renamed.length && !reordered;
  return empty ? null : entry;
}

/** Новая запись сверху, не больше CHANGELOG_LIMIT. */
export function appendEntry(list, entry) {
  return [entry, ...list.filter((e) => e.rev !== entry.rev)].slice(0, CHANGELOG_LIMIT);
}

const escape = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function formatDate(iso, timeZone) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone })
    .replace(/\s*г\.?$/, '');
}

function describe(entry) {
  const parts = [];
  const list = (word, many, items) => {
    if (items.length) parts.push(`${items.length > 1 ? many : word}: ${items.map(escape).join(', ')}`);
  };
  list('изменён', 'изменены', entry.changed);
  list('добавлен', 'добавлены', entry.added);
  list('удалён', 'удалены', entry.removed);
  entry.renamed.forEach(([from, to]) => parts.push(`переименован: «${escape(from)}» → «${escape(to)}»`));
  if (entry.reordered) parts.push('изменён порядок разделов');
  return parts.join('; ');
}

/** HTML блока «Журнал изменений» (пустая строка, если записей нет). */
export function changelogHtml(list, { timeZone } = {}) {
  if (!list.length) return '';
  const items = list.map((entry) => {
    const date = formatDate(entry.at, timeZone);
    return `<li><p><strong>Ред. ${entry.rev}</strong>${date ? ` · ${escape(date)}` : ''} — ${describe(entry)}</p></li>`;
  }).join('');
  return `<div class="content-block changelog"><h2 class="block-title">Журнал изменений</h2>`
    + `<div class="block-text"><ul class="dash-list">${items}</ul></div></div>`;
}

/** Раздел, под которым показывается журнал. */
export function isLogSection(section) {
  return /лог/i.test(section?.label ?? '');
}
