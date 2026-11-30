import { describe, it, expect } from 'vitest';
import { planPages } from '../../src/charter/paginate.js';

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
