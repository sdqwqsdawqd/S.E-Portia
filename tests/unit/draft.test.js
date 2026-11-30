import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DRAFT_KEY, writeDraft, readDraft, clearDraft, flushDraft } from '../../src/editor/draft.js';

const SECTIONS = [{ id: 'page1', label: 'Начало', num: '01' }, { id: 'page3', label: 'Новый раздел', num: '02' }];
const PAGES = { page1: '<p>Моя правка</p>', page3: '<p></p>' };

describe('draft', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    clearDraft();
    vi.useRealTimers();
  });

  it('uses the v2 key', () => {
    expect(DRAFT_KEY).toBe('portia-editor-draft-v2');
  });

  it('draft roundtrip', () => {
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'));
    writeDraft({ pages: PAGES, sections: SECTIONS, baseRevision: 45, baseSectionIds: ['page1', 'page2'] });
    // Запись с задержкой 800 мс: сразу в хранилище ничего нет.
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    vi.advanceTimersByTime(799);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    vi.advanceTimersByTime(1);
    const draft = readDraft();
    expect(draft).toEqual({
      pages: PAGES,
      sections: SECTIONS,
      baseRevision: 45,
      baseSectionIds: ['page1', 'page2'],
      savedAt: Date.parse('2026-11-30T10:00:00Z'),
    });
  });

  it('draft without baseSectionIds is still read (baseSectionIds: null)', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ version: 2, pages: PAGES, sections: SECTIONS, baseRevision: 1, savedAt: 1 }));
    expect(readDraft().baseSectionIds).toBeNull();
  });

  it('debounce keeps only the last write', () => {
    writeDraft({ pages: { page1: '<p>1</p>' }, sections: SECTIONS, baseRevision: 1 });
    vi.advanceTimersByTime(500);
    writeDraft({ pages: { page1: '<p>2</p>' }, sections: SECTIONS, baseRevision: 1 });
    vi.advanceTimersByTime(500);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    vi.advanceTimersByTime(300);
    expect(readDraft().pages.page1).toBe('<p>2</p>');
  });

  it('flushDraft writes the pending draft at once', () => {
    writeDraft({ pages: PAGES, sections: SECTIONS, baseRevision: 3 });
    flushDraft();
    expect(readDraft().baseRevision).toBe(3);
  });

  it('clearDraft removes the stored draft and cancels a pending write', () => {
    writeDraft({ pages: PAGES, sections: SECTIONS, baseRevision: 3 });
    flushDraft();
    writeDraft({ pages: PAGES, sections: SECTIONS, baseRevision: 4 });
    clearDraft();
    vi.advanceTimersByTime(2000);
    expect(readDraft()).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('readDraft rejects malformed', () => {
    const good = { version: 2, pages: PAGES, sections: SECTIONS, baseRevision: 45, savedAt: 1 };
    const bad = [
      'not json',
      'null',
      '[]',
      '"строка"',
      JSON.stringify({}),
      JSON.stringify({ ...good, version: 1 }),
      JSON.stringify({ ...good, pages: 'x' }),
      JSON.stringify({ ...good, pages: [] }),
      JSON.stringify({ ...good, pages: { page1: 5 } }),
      JSON.stringify({ ...good, pages: { __styles: '<p></p>' } }),
      JSON.stringify({ ...good, sections: 'x' }),
      JSON.stringify({ ...good, sections: [] }),
      JSON.stringify({ ...good, sections: [{ id: 'evil', label: 'x' }] }),
      JSON.stringify({ ...good, sections: [{ id: 'page1' }] }),
      JSON.stringify({ ...good, sections: [null] }),
      JSON.stringify({ ...good, baseRevision: '45' }),
      JSON.stringify({ ...good, savedAt: 'вчера' }),
      JSON.stringify({ ...good, baseSectionIds: 'page1' }),
      JSON.stringify({ ...good, baseSectionIds: ['evil'] }),
      JSON.stringify({ ...good, baseSectionIds: [1] }),
    ];
    for (const raw of bad) {
      localStorage.setItem(DRAFT_KEY, raw);
      expect(readDraft(), raw).toBeNull();
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(good));
    expect(readDraft()).not.toBeNull();
  });

  it('readDraft survives a broken localStorage', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(readDraft()).toBeNull();
    spy.mockRestore();
  });
});
