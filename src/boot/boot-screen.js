import { BOOT_SEEN_KEY } from './boot-mode.js';

export const MIN_SHOW_MS = 1650;
export const FADE_MS = 220;
const LINE_START_MS = 200;
const LINE_STEP_MS = 280;
const TYPE_MS = 260;
const IMAGE_WAIT_CAP_MS = 4000;
// Третья строка печатается в свой слот (индекс 2), но не раньше, чем станет известен статус данных.
const READY_SLOT_MS = LINE_START_MS + 2 * LINE_STEP_MS;

const SUFFIX = { ok: 'OK', backup: 'РЕЗЕРВНАЯ КОПИЯ', error: 'ОШИБКА' };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function imageReady(img) {
  if (!img) return Promise.resolve();
  const loaded = new Promise((resolve) => {
    if (img.complete) { resolve(); return; }
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  });
  return Promise.race([loaded, sleep(IMAGE_WAIT_CAP_MS)]);
}

/**
 * Заставка из разметки index.html. mode: 'full' | 'quiet'.
 * @param {HTMLElement} el
 * @param {'full'|'quiet'} mode
 */
export function createBootScreen(el, mode) {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const startedAt = performance.now();
  const elapsed = () => performance.now() - startedAt;
  const full = mode === 'full';

  el.dataset.mode = mode;

  const img = el.querySelector('.boot-core img');
  const suffix = el.querySelector('.boot-suffix');
  let spiderReady = Promise.resolve();
  if (full) {
    spiderReady = imageReady(img).then(() => el.classList.add('is-ready'));
  }

  let readyDoneAt = 0; // момент (мс от старта), когда допечатана третья строка
  let finishing = null;

  function setDataStatus(status) {
    el.dataset.status = status;
    if (suffix) suffix.textContent = SUFFIX[status] || '';
    if (!full || status === 'error') return;
    const delay = Math.max(0, READY_SLOT_MS - elapsed());
    el.style.setProperty('--ready-delay', `${Math.round(delay)}ms`);
    el.classList.add('is-armed');
    readyDoneAt = elapsed() + delay + TYPE_MS;
  }

  function remember() {
    try { win.sessionStorage.setItem(BOOT_SEEN_KEY, '1'); } catch { /* приватный режим */ }
  }

  function finish() {
    if (finishing) return finishing;
    finishing = (async () => {
      if (el.dataset.done) return;
      if (full) {
        await spiderReady;
        const wait = Math.max(MIN_SHOW_MS, readyDoneAt) - elapsed();
        if (wait > 0) await sleep(wait);
        remember();
      }
      el.classList.add('is-leaving');
      await sleep(FADE_MS);
      el.hidden = true;
      el.dataset.done = '1';
    })();
    return finishing;
  }

  function clearError() {
    doc.querySelectorAll('.load-error').forEach((node) => node.remove());
  }

  function showError(onRetry) {
    return finish().then(() => {
      clearError();
      const host = doc.getElementById('right-page-content');
      if (!host) return;
      const box = doc.createElement('div');
      box.className = 'load-error';
      box.setAttribute('role', 'alert');
      const title = doc.createElement('p');
      title.className = 'load-error-title';
      title.textContent = 'Устав временно недоступен';
      const hint = doc.createElement('p');
      hint.className = 'load-error-hint';
      hint.textContent = 'Не удалось получить текст устава. Проверьте соединение и повторите попытку.';
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'load-error-retry';
      button.textContent = 'Повторить';
      button.addEventListener('click', () => {
        button.disabled = true;
        box.setAttribute('aria-busy', 'true');
        Promise.resolve(onRetry()).catch(() => {});
      });
      box.append(title, hint, button);
      host.replaceChildren(box);
      button.focus({ preventScroll: true });
    });
  }

  return { setDataStatus, finish, showError, clearError };
}
