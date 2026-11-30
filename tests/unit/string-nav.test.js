import { describe, it, expect } from 'vitest';
import { stringOffset } from '../../src/charter/string-nav.js';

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
