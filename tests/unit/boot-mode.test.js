import { describe, it, expect } from 'vitest';
import { bootMode } from '../../src/boot/boot-mode.js';

describe('bootMode', () => {
  const cases = [
    [{ reducedMotion: false, embedded: false, seen: false }, 'full'],
    [{ reducedMotion: true, embedded: false, seen: false }, 'quiet'],
    [{ reducedMotion: false, embedded: true, seen: false }, 'quiet'],
    [{ reducedMotion: false, embedded: false, seen: true }, 'quiet'],
  ];
  it.each(cases)('%j -> %s', (input, expected) => {
    expect(bootMode(input)).toBe(expected);
  });
});
