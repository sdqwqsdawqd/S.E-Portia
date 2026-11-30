import { test, expect, describe } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import { charterExtensions, roundTrip, setCharterContent } from '../../src/editor/schema/index.js';
import { sanitizeCharterHtml } from '../../src/data/sanitize.js';

const FIXTURE = resolve('tests/fixtures/live/charter.json');
const fixture = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) : null;

const block = (inner) => `<div class="content-block"><h2 class="block-title">Т</h2><div class="block-text">${inner}</div></div>`;

function editorWith(html) {
  const editor = new Editor({ element: null, extensions: charterExtensions() });
  setCharterContent(editor, html);
  return editor;
}

describe('roundTrip сохраняет элементы устава', () => {
  test('tooltip survives roundtrip', () => {
    const out = roundTrip(block('<span class="tooltip"><span class="highlight-green"><strong>Устный</strong></span><span class="tooltip-box"><strong>Замечание:</strong><br>• a</span></span>'));
    expect(out).toContain('class="tooltip"');
    expect(out).toContain('class="tooltip-box"');
    expect(out).toContain('Замечание:');
    expect(out).toContain('<span class="highlight-green"><strong>Устный</strong></span>');
  });

  test('large tooltip keeps its size class', () => {
    const out = roundTrip(block('<span class="tooltip"><span class="highlight-red">x</span><span class="tooltip-box tooltip-box-large">y</span></span>'));
    expect(out).toContain('class="tooltip-box tooltip-box-large"');
  });

  test('whitespace between two tooltips stays a space', () => {
    const out = roundTrip(block('<span class="tooltip">a<span class="tooltip-box">x</span></span>\n  <span class="tooltip">b<span class="tooltip-box">y</span></span>'));
    expect(out).toMatch(/<\/span><\/span> <span class="tooltip">/);
  });

  test('leadership card keeps photo and details', () => {
    const out = roundTrip('<div class="content-block"><div class="leadership-grid"><article class="leadership-card"><div class="leader-photo"><img src="pfp/a.png" alt="A"><br></div><div class="leader-details"><strong><strong>nick</strong></strong><span><span>Роль&nbsp;</span>- текст</span></div></article></div></div>');
    expect(out).toContain('<div class="leadership-grid"><article class="leadership-card"><div class="leader-photo"><img src="pfp/a.png" alt="A"></div>');
    expect(out).toContain('<div class="leader-details"><strong><strong>nick</strong></strong><span><span>Роль&nbsp;</span>- текст</span></div>');
  });

  test('nested leader-photo still yields the photo', () => {
    const out = roundTrip('<div class="content-block"><div class="leadership-grid"><article class="leadership-card"><div class="leader-photo"><div class="leader-photo"><img src="x.jpg"><br></div><br></div><div class="leader-details">d</div></article></div></div>');
    expect(out).toContain('<div class="leader-photo"><img src="x.jpg"></div><div class="leader-details">d</div>');
  });

  test('placeholder card without photo survives', () => {
    const out = roundTrip('<div class="content-block"><div class="leadership-grid"><article class="leadership-card"><div class="leader-photo"><span>Фото</span></div></article></div></div>');
    expect(out).toContain('<article class="leadership-card"><div class="leader-photo"><span>Фото</span></div>');
    expect(out).not.toContain('<img');
  });

  test('dash list stays dash', () => {
    const out = roundTrip(block('<ul class="content-list"><li>a</li><li>b</li></ul>'));
    expect(out).toContain('<ul class="dash-list">');
    expect(out).not.toContain('content-list');
  });

  test('sub-list and plain lists keep their kind', () => {
    const out = roundTrip(block('<ul class="content-list"><li>a<ul class="sub-list"><li>s</li></ul></li></ul><ol><li>n</li></ol><ul><li>d</li></ul>'));
    expect(out).toContain('<ul class="sub-list">');
    expect(out).toContain('<ol>');
    expect(out).toContain('<ul><li><p>d</p></li></ul>');
  });

  test('rank class survives', () => {
    const out = roundTrip(block('<span class="rank-hrs">Ранг А</span> и <span class="rank-lrs"><strong>D</strong></span>'));
    expect(out).toContain('<span class="rank-hrs">Ранг А</span>');
    expect(out).toContain('<span class="rank-lrs"><strong>D</strong></span>');
  });

  test('nested whitelisted classes all survive', () => {
    const out = roundTrip(block('<span class="content-list"><span class="block-title"><span class=""><span class="brand-green">Линейка</span></span></span></span>'));
    expect(out).toContain('class="content-list"');
    expect(out).toContain('class="block-title"');
    expect(out).toContain('class="brand-green"');
    expect(out).not.toContain('class=""');
  });

  test('inline color/background/size/weight survive', () => {
    const out = roundTrip(block('<span style="color:#635858">c</span> <span style="background-color:#ffee00">b</span> <span style="font-size:22px">s</span> <span style="font-weight:700">w</span>'));
    expect(out).toMatch(/<span style="color: ?(#635858|rgb\(99, 88, 88\));?">c<\/span>/);
    expect(out).toMatch(/<span style="background-color: ?(#ffee00|rgb\(255, 238, 0\));?">b<\/span>/);
    expect(out).toMatch(/<span style="font-size: ?22px;?">s<\/span>/);
    expect(out).toMatch(/<span style="font-weight: ?700;?">w<\/span>/);
    expect(out).not.toContain('<strong>w');
  });

  test('nested span styles cascade like the browser', () => {
    const out = roundTrip(block('<span style="font-weight:700"><span style="color:rgb(28, 36, 34);font-weight:400;font-style:normal;text-decoration:none">a<span style="font-weight:700">B</span></span></span>'));
    const div = document.createElement('div');
    div.innerHTML = out;
    const weight = (text) => [...div.querySelectorAll('span')].reverse()
      .find((s) => s.textContent === text || s.textContent.endsWith(text))?.style.fontWeight;
    expect(weight('a')).toBe('400');
    expect(weight('B')).toBe('700');
  });

  test('italic, underline and links survive', () => {
    const out = roundTrip(block('<em>i</em> <span style="text-decoration:underline">u</span> <a class="doc-link" href="https://a.example" target="_blank">l</a> <a href="#page2">p</a>'));
    expect(out).toContain('<em>i</em>');
    expect(out).toContain('<u>u</u>');
    expect(out).toMatch(/<a [^>]*class="doc-link"[^>]*>l<\/a>/);
    expect(out).toContain('href="#page2"');
  });

  test('links keep their own target/rel: no target is not turned into _blank', () => {
    const out = roundTrip(block('<a href="https://www.youtube.com/watch?v=x">y</a> <a class="doc-link" href="https://docs.google.com/x" target="_blank">d</a> <a href="#page2">p</a>'));
    const youtube = out.match(/<a [^>]*href="https:\/\/www\.youtube\.com\/watch\?v=x"[^>]*>/)[0];
    expect(youtube).not.toContain('target=');
    expect(youtube).not.toContain('nofollow');
    const docs = out.match(/<a [^>]*href="https:\/\/docs\.google\.com\/x"[^>]*>/)[0];
    expect(docs).toContain('target="_blank"');
    expect(docs).not.toContain('nofollow');
    const internal = out.match(/<a [^>]*href="#page2"[^>]*>/)[0];
    expect(internal).not.toContain('target=');
    expect(internal).not.toContain('rel=');
  });

  test('hard breaks are kept', () => {
    const out = roundTrip(block('a<br>b<br><br>'));
    expect(out).toContain('<p>a<br>b<br><br></p>');
  });

  test('section wrappers, heading class and qualification-list survive', () => {
    const out = roundTrip('<div class="content-block"><h2 class="block-title secret-game-trigger" data-open-secret-game="">7 — Д</h2><div class="block-text qualification-list"><p><span class="green-title">x</span></p></div></div>');
    expect(out).toContain('<div class="content-block"><h2 class="block-title">7 — Д</h2><div class="block-text qualification-list"><p><span class="green-title">x</span></p></div></div>');
    expect(out).not.toContain('secret');
  });

  test('empty spans and formatted-content wrappers are dropped, text kept', () => {
    const out = roundTrip(block('<span class="formatted-content info-document-copy"><span></span></span><span class="formatted-content info-document-copy">t</span><span>u</span>'));
    expect(out).not.toContain('formatted-content');
    expect(out).not.toMatch(/<span>/);
    expect(out).toContain('tu');
  });

  test('media image keeps classes, style and alt', () => {
    const out = roundTrip(block('<img src="https://x.example/a.webp" alt="" style="max-width:85%;height:auto" class="media-width-100 media-align-center">'));
    expect(out).toMatch(/<img [^>]*class="media-width-100 media-align-center"/);
    expect(out).toContain('src="https://x.example/a.webp"');
    expect(out).toMatch(/style="max-width: ?85%/);
  });

  test('callout keeps its variant', () => {
    const out = roundTrip('<div class="content-block"><div class="callout callout-warning"><p>внимание</p></div></div>');
    expect(out).toContain('<div class="callout callout-warning"><p>внимание</p></div>');
  });

  test('youtube embed survives and still shows after sanitize', () => {
    const out = roundTrip('<div class="content-block"><iframe src="https://www.youtube.com/embed/abc123"></iframe></div>');
    expect(out).toContain('youtube-nocookie.com/embed/abc123');
    expect(sanitizeCharterHtml(out)).toContain('<iframe');
  });

  test('roundtrip output passes the sanitizer unchanged in classes', () => {
    const out = roundTrip(block('<span class="rank-mrs">r</span><ul class="content-list"><li>x</li></ul>'));
    const clean = sanitizeCharterHtml(out);
    expect(clean).toContain('class="rank-mrs"');
    expect(clean).toContain('class="dash-list"');
  });
});

describe('команды схемы', () => {
  test('tooltip text is derived safely from an unsanitized labelHtml attribute', () => {
    const editor = new Editor({
      element: null,
      extensions: charterExtensions(),
      content: {
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'tooltip', attrs: { labelHtml: '<img src=x onerror="window.__pwned=1">X', boxHtml: 'b' } }],
        }],
      },
    });
    expect(editor.getText()).toContain('X');
    expect(window.__pwned).toBeUndefined();
    expect(editor.getHTML()).not.toContain('onerror');
    editor.destroy();
  });

  test('setFontWeight sets font-weight on the selection', () => {
    const editor = editorWith('<p>abc</p>');
    editor.chain().setTextSelection({ from: 1, to: 4 }).setFontWeight('800').run();
    expect(editor.getHTML()).toMatch(/<span style="font-weight: ?800;?">abc<\/span>/);
    editor.destroy();
  });

  test('toggleCharterClass keeps one colour group per fragment', () => {
    const editor = editorWith('<p>abc</p>');
    editor.chain().setTextSelection({ from: 1, to: 4 }).toggleCharterClass('rank-lrs').run();
    expect(editor.getHTML()).toContain('<span class="rank-lrs">abc</span>');
    editor.chain().setTextSelection({ from: 1, to: 4 }).toggleCharterClass('highlight-red').run();
    expect(editor.getHTML()).toContain('<span class="highlight-red">abc</span>');
    expect(editor.getHTML()).not.toContain('rank-lrs');
    editor.chain().setTextSelection({ from: 1, to: 4 }).toggleCharterClass('doc-link').run();
    expect(editor.getHTML()).toContain('highlight-red');
    expect(editor.getHTML()).toContain('doc-link');
    editor.chain().setTextSelection({ from: 1, to: 4 }).toggleCharterClass('highlight-red').run();
    expect(editor.getHTML()).not.toContain('highlight-red');
    editor.destroy();
  });

  test('toggleCharterClass ignores classes outside the whitelist', () => {
    const editor = editorWith('<p>abc</p>');
    expect(editor.chain().setTextSelection({ from: 1, to: 4 }).toggleCharterClass('evil').run()).toBe(false);
    editor.destroy();
  });

  test('setListStyle switches between dots, dash and numbers', () => {
    const editor = editorWith('<ul><li><p>a</p></li></ul>');
    editor.chain().setTextSelection(3).setListStyle('dash').run();
    expect(editor.getHTML()).toContain('<ul class="dash-list">');
    editor.chain().setTextSelection(3).setListStyle('numbers').run();
    expect(editor.getHTML()).toContain('<ol>');
    editor.chain().setTextSelection(3).setListStyle('dots').run();
    expect(editor.getHTML()).toContain('<ul><li>');
    editor.destroy();
  });
});

describe('живой устав', () => {
  const pages = fixture ? Object.entries(fixture.content).filter(([k]) => /^page\d+$/.test(k)) : [];

  test.skipIf(!fixture)('roundTrip is idempotent', () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const [id, html] of pages) {
      const once = roundTrip(html);
      expect(roundTrip(once), id).toBe(once);
    }
  });

  test.skipIf(!fixture)('roundTrip keeps every visible word', () => {
    const words = (html) => {
      const div = document.createElement('div');
      div.innerHTML = sanitizeCharterHtml(html);
      return div.textContent.replace(/\s+/g, '');
    };
    for (const [id, html] of pages) expect(words(roundTrip(html)), id).toBe(words(html));
  });
});
