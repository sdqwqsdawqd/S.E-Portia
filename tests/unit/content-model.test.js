import { test, expect } from 'vitest';
import { parseSections, pagesOf, buildContent, nextSectionId } from '../../src/data/content-model.js';

test('parseSections keeps stored order and renumbers', () => {
  const c = { page2: 'b', page1: 'a', __sections: JSON.stringify([{ id: 'page2', label: 'Правила', num: '09' }, { id: 'page1', label: 'О отделе', num: '01' }]) };
  expect(parseSections(c)).toEqual([{ id: 'page2', label: 'Правила', num: '01' }, { id: 'page1', label: 'О отделе', num: '02' }]);
});
test('parseSections falls back to page keys when metadata broken', () => {
  expect(parseSections({ page10: 'x', page2: 'y', __sections: '{' }).map((s) => s.id)).toEqual(['page2', 'page10']);
});
test('parseSections fallback labels and nums', () => {
  expect(parseSections({ page2: 'y', page10: 'x' })).toEqual([
    { id: 'page2', label: 'Раздел 2', num: '01' },
    { id: 'page10', label: 'Раздел 10', num: '02' },
  ]);
});
test('pagesOf keeps only string page keys', () => {
  expect(pagesOf({ page1: 'a', page2: 5, __sections: '[]', other: 'z' })).toEqual({ page1: 'a' });
});
test('buildContent drops __styles', () => {
  expect(buildContent({ page1: 'a' }, [{ id: 'page1', label: 'A', num: '01' }])).not.toHaveProperty('__styles');
});
test('buildContent serializes sections', () => {
  const s = [{ id: 'page1', label: 'A', num: '01' }];
  const out = buildContent({ page1: 'a' }, s);
  expect(out.page1).toBe('a');
  expect(JSON.parse(out.__sections)).toEqual(s);
});
test('nextSectionId', () => expect(nextSectionId([{ id: 'page1' }, { id: 'page3' }])).toBe('page4'));
