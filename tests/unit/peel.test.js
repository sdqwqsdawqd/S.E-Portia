import { describe, it, expect } from 'vitest';
import { peelGeometry, polygonArea, restPoint, finalPoint } from '../../src/charter/peel.js';

const W = 800;
const H = 1100;
const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);

describe('peelGeometry', () => {
  it('a flat page: whole sheet, no flap', () => {
    const g = peelGeometry(W, H, [W, H]);
    expect(polygonArea(g.page)).toBeCloseTo(W * H, 0);
    expect(g.flap).toEqual([]);
  });

  it('a 45° dog-ear: the corner triangle is cut off and folded back onto the sheet', () => {
    const d = 60;
    const g = peelGeometry(W, H, [W - d, H - d]);
    // С листа срезан треугольник с катетами d (площадь d²/2)…
    expect(polygonArea(g.page)).toBeCloseTo(W * H - (d * d) / 2, 0);
    // …и тот же треугольник лежит поверх листа, вершиной к точке, куда тянут угол.
    expect(polygonArea(g.flap)).toBeCloseTo((d * d) / 2, 0);
    expect(g.flap.some((p) => close(p, [W - d, H - d]))).toBe(true);
    g.flap.forEach(([x, y]) => {
      expect(x).toBeGreaterThanOrEqual(W - d - 0.01);
      expect(y).toBeGreaterThanOrEqual(H - d - 0.01);
    });
  });

  it('folded area always equals the cut-off area (paper does not stretch)', () => {
    for (const p of [[500, 700], [200, 900], [700, 200], [-100, 300]]) {
      const g = peelGeometry(W, H, p);
      expect(polygonArea(g.page) + polygonArea(g.flap)).toBeCloseTo(W * H, 0);
    }
  });

  it('the final point folds the whole sheet away', () => {
    const g = peelGeometry(W, H, finalPoint(W, H));
    expect(polygonArea(g.page)).toBeLessThan(1);
    expect(polygonArea(g.flap)).toBeCloseTo(W * H, 0);
  });

  it('the resting corner is a small 45° fold', () => {
    expect(restPoint(W, H, 52)).toEqual([W - 52, H - 52]);
  });
});

describe('the bottom-left corner (turning back)', () => {
  it('a left dog-ear is the mirror of the right one', () => {
    const d = 60;
    const g = peelGeometry(W, H, [d, H - d], 'left');
    expect(polygonArea(g.page)).toBeCloseTo(W * H - (d * d) / 2, 0);
    expect(polygonArea(g.flap)).toBeCloseTo((d * d) / 2, 0);
    g.flap.forEach(([x, y]) => {
      expect(x).toBeLessThanOrEqual(d + 0.01);
      expect(y).toBeGreaterThanOrEqual(H - d - 0.01);
    });
  });

  it('rest and final points for the left corner are mirrored', () => {
    expect(restPoint(W, H, 52, 'left')).toEqual([52, H - 52]);
    const g = peelGeometry(W, H, finalPoint(W, H, 'left'), 'left');
    expect(polygonArea(g.page)).toBeLessThan(1);
  });
});
