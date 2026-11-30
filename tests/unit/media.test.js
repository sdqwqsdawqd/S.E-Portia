import { describe, it, expect } from 'vitest';
import { isSafeMediaUrl, isSafeLinkUrl } from '../../src/editor/media.js';

describe('isSafeMediaUrl', () => {
  it('accepts http(s) and explicit relative paths', () => {
    for (const url of ['https://a.b/c.png', 'http://a.b/c.png', '/pfp/a.png', './pfp/a.png', '../pfp/a.png']) {
      expect(isSafeMediaUrl(url), url).toBe(true);
    }
  });

  it('rejects bare words, placeholders and dangerous schemes', () => {
    for (const url of ['Загрузка…', 'pfp/a.png', 'abc', '//evil.com/x', 'javascript:alert(1)', 'data:image/png;base64,AA', '']) {
      expect(isSafeMediaUrl(url), url).toBe(false);
    }
  });

  it('links stay tolerant of bare relative paths', () => {
    expect(isSafeLinkUrl('rules.html')).toBe(true);
    expect(isSafeLinkUrl('#page2')).toBe(true);
    expect(isSafeLinkUrl('javascript:alert(1)')).toBe(false);
  });
});
