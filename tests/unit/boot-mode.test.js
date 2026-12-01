import { describe, it, expect } from 'vitest';
import { bootMode } from '../../src/boot/boot-mode.js';

describe('bootMode', () => {
  const cases = [
    [{ embedded: false, seen: false }, 'full'],
    [{ embedded: true, seen: false }, 'quiet'],
    [{ embedded: false, seen: true }, 'quiet'],
  ];
  it.each(cases)('%j -> %s', (input, expected) => {
    expect(bootMode(input)).toBe(expected);
  });

  it('ignores the OS reduced-motion preference', () => {
    expect(bootMode({ reducedMotion: true, embedded: false, seen: false })).toBe('full');
  });
});

describe('animations switched off', () => {
  it('gives a quiet boot screen', () => {
    expect(bootMode({ embedded: false, seen: false, motion: false })).toBe('quiet');
  });
});
