let timer = null;

/**
 * Плашка вверху листа; сама исчезает через ms (0 — не исчезает).
 * link — {text, href}: ссылка в конце плашки.
 */
export function showNotice(text, ms = 4000, link = null) {
  const paper = document.getElementById('paperStack');
  if (!paper) return null;
  document.querySelectorAll('.charter-notice').forEach((node) => node.remove());
  clearTimeout(timer);
  const notice = document.createElement('div');
  notice.className = 'charter-notice';
  notice.setAttribute('role', 'status');
  notice.textContent = text;
  if (link) {
    const a = document.createElement('a');
    a.className = 'charter-notice-link';
    a.href = link.href;
    a.textContent = link.text;
    notice.append(' ', a);
  }
  paper.prepend(notice);
  if (ms > 0) timer = setTimeout(() => notice.remove(), ms);
  return notice;
}
