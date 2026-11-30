let timer = null;

/** Плашка вверху листа; сама исчезает через ms. */
export function showNotice(text, ms = 4000) {
  const paper = document.getElementById('paperStack');
  if (!paper) return null;
  document.querySelectorAll('.charter-notice').forEach((node) => node.remove());
  clearTimeout(timer);
  const notice = document.createElement('div');
  notice.className = 'charter-notice';
  notice.setAttribute('role', 'status');
  notice.textContent = text;
  paper.prepend(notice);
  timer = setTimeout(() => notice.remove(), ms);
  return notice;
}
