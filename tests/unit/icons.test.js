// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { icon, ICON_NAMES } from '../../src/editor/icons.js';

describe('icon', () => {
  it('draws every named icon as a 16×16 line svg inside .tool-icon', () => {
    expect(ICON_NAMES.length).toBeGreaterThan(25);
    for (const name of ICON_NAMES) {
      const node = icon(name);
      expect(node.classList.contains('tool-icon'), name).toBe(true);
      const svg = node.querySelector('svg.ui-icon');
      expect(svg?.getAttribute('viewBox'), name).toBe('0 0 16 16');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.querySelector('path')?.getAttribute('d')?.length, name).toBeGreaterThan(5);
    }
  });

  it('refuses an unknown name', () => {
    expect(() => icon('nope')).toThrow(/nope/);
  });

  it('can add an extra class', () => {
    expect(icon('caret', 'tool-caret').classList.contains('tool-caret')).toBe(true);
  });
});
