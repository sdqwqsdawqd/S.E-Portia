const PAGE_KEY = /^page(\d+)$/;

function pad(n) {
  return String(n).padStart(2, '0');
}

export function pagesOf(content) {
  const out = {};
  if (!content || typeof content !== 'object') return out;
  for (const [key, value] of Object.entries(content)) {
    if (PAGE_KEY.test(key) && typeof value === 'string') out[key] = value;
  }
  return out;
}

function fromStored(raw) {
  if (typeof raw !== 'string') return null;
  let list;
  try {
    list = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const items = list.filter((s) => s && typeof s.id === 'string' && PAGE_KEY.test(s.id));
  return items.length ? items : null;
}

export function parseSections(content) {
  const stored = fromStored(content?.__sections);
  if (stored) {
    return stored.map((s, i) => ({
      id: s.id,
      label: typeof s.label === 'string' && s.label ? s.label : `Раздел ${s.id.match(PAGE_KEY)[1]}`,
      num: pad(i + 1),
    }));
  }
  return Object.keys(pagesOf(content))
    .sort((a, b) => Number(a.match(PAGE_KEY)[1]) - Number(b.match(PAGE_KEY)[1]))
    .map((id, i) => ({ id, label: `Раздел ${id.match(PAGE_KEY)[1]}`, num: pad(i + 1) }));
}

/** Содержимое устава для сохранения; changelog — журнал изменений (если есть). */
export function buildContent(pages, sections, changelog) {
  const out = { ...pages, __sections: JSON.stringify(sections) };
  delete out.__styles;
  if (changelog?.length) out.__changelog = JSON.stringify(changelog);
  return out;
}

export function nextSectionId(sections) {
  let max = 0;
  for (const s of sections) {
    const m = PAGE_KEY.exec(s.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `page${max + 1}`;
}
