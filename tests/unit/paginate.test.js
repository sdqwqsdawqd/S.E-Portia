import { describe, it, expect } from 'vitest';
import { planPages, planLayout, STRETCH_SHARE } from '../../src/charter/paginate.js';

const u = (height, extra = {}) => ({ height, breakBefore: true, atomic: false, ...extra });
const opts = { firstHeight: 1000, pageHeight: 1000 };

describe('planPages', () => {
  it('keeps everything on one page when it fits', () => {
    expect(planPages([u(300), u(300), u(300)], opts)).toEqual([[0, 1, 2]]);
  });

  it('starts a new page when a unit does not fit', () => {
    expect(planPages([u(600), u(600)], opts)).toEqual([[0], [1]]);
  });

  it('gives an oversized unit a page of its own', () => {
    expect(planPages([u(200), u(1500, { atomic: true }), u(200)], opts)).toEqual([[0], [1], [2]]);
  });

  it('uses the smaller first-page height for the first page only', () => {
    expect(planPages([u(500), u(500), u(500)], { firstHeight: 900, pageHeight: 1000 })).toEqual([[0], [1, 2]]);
  });

  it('keeps a unit that cannot be broken before together with the previous one', () => {
    const units = [u(400), u(400), u(100), u(400, { breakBefore: false })];
    expect(planPages(units, opts)).toEqual([[0, 1], [2, 3]]);
  });

  it('never loses or reorders units', () => {
    const units = Array.from({ length: 40 }, (_, i) => u(50 + ((i * 37) % 300), { breakBefore: i % 5 !== 3 }));
    expect(planPages(units, opts).flat()).toEqual(units.map((_, i) => i));
  });
});

describe('planLayout: a little extra room instead of cutting a point off', () => {
  const b = (height, extra = {}) => u(height, { blockStart: true, ...extra });

  it('keeps the small rest of a point on its page, which becomes a bit longer', () => {
    // Пункт: 500 + 400 + 120; на страницу 1000 не влезает 120 (≤ 15 %) — остаётся, лист удлиняется.
    const { pages, tall } = planLayout([b(500), u(400), u(120), b(300)], opts);
    expect(pages).toEqual([[0, 1, 2], [3]]);
    expect([...tall]).toEqual([0]);
  });

  it('does not stretch when the rest of the point is larger than the allowance', () => {
    const { pages, tall } = planLayout([b(500), u(400), u(300), b(300)], opts);
    expect(pages).toEqual([[0, 1], [2, 3]]);
    expect(tall.size).toBe(0);
  });

  it('the allowance is 15 % of a page', () => {
    expect(STRETCH_SHARE).toBe(0.15);
  });

  it('planPages gives the same pages', () => {
    expect(planPages([b(500), u(400), u(120), b(300)], opts)).toEqual([[0, 1, 2], [3]]);
  });
});
