import DOMPurify from 'dompurify';

const ALLOWED_CLASSES = new Set(('content-block block-title block-text brand-green green-title highlight-brand highlight-green highlight-orange highlight-purple highlight-red rank-lrs rank-jmrs rank-mrs rank-jhrs rank-hrs rank-prfs rank-ldrs tooltip tooltip-box tooltip-box-large doc-link content-list sub-list qualification-list leadership-grid leadership-card leader-photo leader-details media-width-50 media-width-75 media-width-100 media-align-left media-align-center media-align-right callout callout-note callout-warning callout-danger secret-game-trigger dash-list').split(/\s+/));

const ALLOWED_STYLES = new Set(['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-align', 'width', 'max-width', 'height']);

const IFRAME_SRC = /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//i;

function cleanStyle(value) {
  return String(value)
    .split(';')
    .map((decl) => {
      const i = decl.indexOf(':');
      if (i < 0) return '';
      const prop = decl.slice(0, i).trim().toLowerCase();
      const val = decl.slice(i + 1).trim();
      if (!ALLOWED_STYLES.has(prop) || !val) return '';
      if (/url\s*\(|expression|javascript|[<>\\@]/i.test(val)) return '';
      return `${prop}:${val}`;
    })
    .filter(Boolean)
    .join(';');
}

let purifier;
function getPurifier() {
  if (purifier) return purifier;
  purifier = DOMPurify(window);
  purifier.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'iframe' && !IFRAME_SRC.test(node.getAttribute?.('src') || '')) {
      node.parentNode?.removeChild(node);
    }
  });
  purifier.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName === 'class') {
      const kept = data.attrValue.split(/\s+/).filter((c) => ALLOWED_CLASSES.has(c));
      if (kept.length) data.attrValue = kept.join(' ');
      else data.keepAttr = false;
    } else if (data.attrName === 'style') {
      const css = cleanStyle(data.attrValue);
      if (css) data.attrValue = css;
      else data.keepAttr = false;
    }
  });
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
  return purifier;
}

export function sanitizeCharterHtml(html) {
  return getPurifier().sanitize(String(html ?? ''), {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['data-open-secret-game', 'target', 'allowfullscreen', 'frameborder', 'allow', 'loading', 'referrerpolicy'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#|\/|\.\.?\/|[^:]*$)/i,
  });
}
