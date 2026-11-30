import { test, expect } from 'vitest';
import { sanitizeCharterHtml } from '../../src/data/sanitize.js';

test('strips scripts, handlers, js urls, foreign iframes', () => {
  const out = sanitizeCharterHtml('<p onclick="x">a</p><script>1</script><a href="javascript:alert(1)">l</a><iframe src="https://evil.example"></iframe><img src=x onerror=1>');
  expect(out).not.toMatch(/script|onclick|onerror|javascript:|evil/);
});
test('keeps youtube-nocookie/youtube embeds, charter classes, safe inline styles', () => {
  const out = sanitizeCharterHtml('<iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe><span class="rank-hrs" style="color:#ff0000;position:fixed">r</span>');
  expect(out).toContain('youtube-nocookie.com/embed/abc');
  expect(out).toContain('class="rank-hrs"');
  expect(out).toContain('color:#ff0000');
  expect(out).not.toContain('position');
});
test('secret game trigger is stripped, heading text kept', () => {
  const out = sanitizeCharterHtml('<h2 class="block-title secret-game-trigger" data-open-secret-game>7 — Документы</h2>');
  expect(out).not.toContain('data-open-secret-game');
  expect(out).not.toContain('secret-game-trigger');
  expect(out).toContain('class="block-title"');
  expect(out).toContain('7 — Документы');
});
test('drops non-whitelisted classes but keeps text', () => {
  expect(sanitizeCharterHtml('<span class="formatted-content evil">t</span>')).toBe('<span>t</span>');
});
test('drops unsafe style values', () => {
  expect(sanitizeCharterHtml('<p style="color:red;background-color:url(x)">t</p>')).not.toContain('url(');
});
test('target blank gets rel noopener', () => {
  const out = sanitizeCharterHtml('<a href="https://a.example" target="_blank">x</a>');
  expect(out).toContain('rel="noopener noreferrer"');
});
test('keeps relative and mailto links', () => {
  const out = sanitizeCharterHtml('<a href="#page2">a</a><a href="mailto:a@b.c">m</a>');
  expect(out).toContain('href="#page2"');
  expect(out).toContain('mailto:a@b.c');
});
test('rejects css backslash escapes in style values', () => {
  const out = sanitizeCharterHtml('<p style="background-color:u\\72l(https://x);color:red">t</p>');
  expect(out).not.toMatch(/\\|https:\/\/x/);
  expect(out).toContain('color:red');
});
