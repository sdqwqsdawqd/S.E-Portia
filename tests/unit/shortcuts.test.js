import { describe, it, expect } from 'vitest';
import { shortcutOf } from '../../src/editor/shortcuts.js';

const key = (code, mods = {}) => ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, code, ...mods });

describe('shortcutOf', () => {
  it.each([
    [key('KeyS', { ctrlKey: true }), 'save'],
    [key('KeyS', { metaKey: true }), 'save'],
    [key('KeyS', { ctrlKey: true, shiftKey: true }), null],
    [key('KeyZ', { ctrlKey: true }), 'undo'],
    [key('KeyZ', { ctrlKey: true, shiftKey: true }), 'redo'],
    [key('KeyY', { ctrlKey: true }), 'redo'],
    [key('KeyY', { ctrlKey: true, shiftKey: true }), null],
    [key('KeyZ', { ctrlKey: true, altKey: true }), null],
    [key('KeyS'), null],
    [key('KeyK', { ctrlKey: true }), null],
  ])('%j → %s', (event, expected) => {
    expect(shortcutOf(event)).toBe(expected);
  });
});
