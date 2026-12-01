import { describe, it, expect } from 'vitest';
import { parseChangelog, changelogEntry, appendEntry, changelogHtml, isLogSection, CHANGELOG_LIMIT } from '../../src/data/changelog.js';
import { buildContent } from '../../src/data/content-model.js';

const base = {
  revision: 50,
  pages: { page1: '<p>один</p>', page2: '<p>два</p>', page3: '<p>три</p>' },
  sections: [{ id: 'page1', label: 'О отделе' }, { id: 'page2', label: 'Правила' }, { id: 'page3', label: 'Логи' }],
};
const AT = '2026-12-01T12:00:00.000Z';

describe('changelogEntry', () => {
  it('lists changed, added, removed and renamed sections by name', () => {
    const pages = { page1: '<p>один!</p>', page3: '<p>три</p>', page4: '<p>новый</p>' };
    const sections = [{ id: 'page1', label: 'О отделе' }, { id: 'page3', label: 'Журнал' }, { id: 'page4', label: 'Приложение' }];
    expect(changelogEntry(base, pages, sections, AT)).toEqual({
      rev: 51, at: AT, changed: ['О отделе'], added: ['Приложение'], removed: ['Правила'], renamed: [['Логи', 'Журнал']], reordered: false,
    });
  });

  it('notes a new order when only the order changed', () => {
    const sections = [base.sections[1], base.sections[0], base.sections[2]];
    expect(changelogEntry(base, base.pages, sections, AT)).toMatchObject({ changed: [], reordered: true });
  });

  it('returns null when nothing changed', () => {
    expect(changelogEntry(base, base.pages, base.sections, AT)).toBeNull();
  });
});

describe('appendEntry / parseChangelog', () => {
  it('keeps the newest first and only the last ten', () => {
    let list = [];
    for (let rev = 1; rev <= 13; rev += 1) list = appendEntry(list, { rev, at: AT, changed: ['А'], added: [], removed: [], renamed: [] });
    expect(list).toHaveLength(CHANGELOG_LIMIT);
    expect(list[0].rev).toBe(13);
    expect(list[9].rev).toBe(4);
  });

  it('round-trips through the stored content and ignores junk', () => {
    const list = appendEntry([], { rev: 51, at: AT, changed: ['Правила'], added: [], removed: [], renamed: [] });
    const content = buildContent(base.pages, base.sections, list);
    expect(typeof content.__changelog).toBe('string');
    expect(parseChangelog(content)).toEqual(list.map((e) => ({ ...e, reordered: false })));
    expect(parseChangelog({ __changelog: 'не json' })).toEqual([]);
    expect(parseChangelog({ __changelog: JSON.stringify([{ rev: 'x' }, null, { rev: 3, at: AT, changed: ['А'] }]) }))
      .toEqual([{ rev: 3, at: AT, changed: ['А'], added: [], removed: [], renamed: [], reordered: false }]);
    expect(parseChangelog({})).toEqual([]);
  });

  it('buildContent without a log keeps the old shape', () => {
    expect(buildContent(base.pages, base.sections)).not.toHaveProperty('__changelog');
  });
});

describe('changelogHtml', () => {
  it('renders a «Журнал изменений» block with date and section names, escaped', () => {
    const html = changelogHtml([
      { rev: 52, at: AT, changed: ['<b>Правила</b>'], added: ['Приложение'], removed: [], renamed: [['Логи', 'Журнал']], reordered: false },
      { rev: 51, at: AT, changed: [], added: [], removed: ['Старый'], renamed: [], reordered: true },
    ], { timeZone: 'UTC' });
    expect(html).toContain('Журнал изменений');
    expect(html).toContain('Ред. 52');
    expect(html).toContain('1 декабря 2026');
    expect(html).not.toContain(' г.');
    expect(html).toContain('изменён: &lt;b&gt;Правила&lt;/b&gt;');
    expect(html).toContain('добавлен: Приложение');
    expect(html).toContain('переименован: «Логи» → «Журнал»');
    expect(html).toContain('удалён: Старый');
    expect(html).toContain('изменён порядок разделов');
    expect(html.indexOf('Ред. 52')).toBeLessThan(html.indexOf('Ред. 51'));
  });

  it('renders nothing for an empty log', () => {
    expect(changelogHtml([])).toBe('');
  });
});

describe('isLogSection', () => {
  it('finds the «Логи» section by its name', () => {
    expect(isLogSection({ label: 'Логи' })).toBe(true);
    expect(isLogSection({ label: 'логи и документы' })).toBe(true);
    expect(isLogSection({ label: 'Правила' })).toBe(false);
  });
});
