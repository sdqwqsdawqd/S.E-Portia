import { describe, it, expect } from 'vitest';
import { stringOffset, pluckShape } from '../../src/charter/string-nav.js';

describe('stringOffset', () => {
  it('starts at rest', () => {
    expect(stringOffset(0, 7)).toBe(0);
  });
  it('rings in between', () => {
    expect(Math.abs(stringOffset(0.045, 7))).toBeGreaterThan(3);
  });
  it('has died down after 0.8 s', () => {
    expect(Math.abs(stringOffset(0.8, 7))).toBeLessThan(0.3);
  });
});

describe('pluckShape', () => {
  it('peaks exactly at the plucked point', () => {
    expect(pluckShape(120, 120, 400)).toBe(1);
  });
  it('is zero at both ends', () => {
    expect(pluckShape(0, 120, 400)).toBe(0);
    expect(pluckShape(400, 120, 400)).toBe(0);
  });
  it('falls linearly on each side', () => {
    expect(pluckShape(60, 120, 400)).toBeCloseTo(0.5);
    expect(pluckShape(260, 120, 400)).toBeCloseTo(0.5);
  });
});
