import { motionOn } from './motion.js';
import { createPeel, finalPoint, flatPoint } from './peel.js';

const TURN_MS = 780;

// Перелистывание как у бумаги: вперёд — прежний лист загибается от нижнего правого угла и уходит вверх
// (снимок поверх нового содержимого); назад — новый верхний лист разгибается сверху на стопку.
// По окончании на paper — событие «paper:turned» (пейджер снова кладёт загиб уголка).
export function createPaperTurn(paper) {
  const doc = paper.ownerDocument;
  const win = doc.defaultView;
  let current = null;

  // Копия только того, что видно: обёртка и текущая страница (скрытые страницы с фото не копируются).
  function cloneVisible(node) {
    const current = node.querySelector(':scope > article.a4-page.is-current');
    if (current) {
      const shell = node.cloneNode(false);
      shell.appendChild(current.cloneNode(true));
      return shell;
    }
    const preview = node.querySelector(':scope > .a4-preview');
    if (preview) {
      const shell = node.cloneNode(false);
      shell.appendChild(cloneVisible(preview));
      return shell;
    }
    return node.cloneNode(true);
  }

  function captureCurrentSheet() {
    const sheet = doc.createElement('div');
    sheet.className = 'paper-turn-sheet';
    Array.from(paper.children)
      .filter((child) => !child.classList.contains('paper-turn-sheet'))
      .forEach((child) => sheet.appendChild(cloneVisible(child)));
    sheet.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    sheet.setAttribute('aria-hidden', 'true');
    sheet.inert = true;
    const first = Array.from(paper.children).find((child) => !child.classList.contains('paper-turn-sheet'));
    return { sheet, height: first?.offsetHeight ?? paper.offsetHeight };
  }

  /** Лист, который загибается: текущая страница (или лист редактора) внутри root. */
  const sheetIn = (root) => root.querySelector('article.a4-page.is-current') ?? root.querySelector('article.a4-page');

  /**
   * @param {{sheet: HTMLElement, height: number}|null} snapshot
   * @param {number} direction 1 — вперёд, -1 — назад
   * @param {{from?: number[], corner?: 'right'|'left'}} options from — откуда продолжить загиб (уголок уже
   *   тянули рукой); corner — за какой угол уходит прежний лист (назад за левый — тоже уходит, а не возвращается)
   */
  function turnPaper(snapshot, direction, { from, corner } = {}) {
    current?.cancel();
    paper.querySelectorAll('.paper-turn-sheet').forEach((sheet) => sheet.remove());
    if (!snapshot || !motionOn(doc)) return;

    const { sheet, height } = snapshot;
    sheet.style.height = `${height}px`;
    paper.style.minHeight = `${Math.max(height, paper.offsetHeight)}px`;
    paper.classList.add('is-turning');
    paper.appendChild(sheet);
    // Загибы-уголки, скопированные в снимок, — не нужны: снимок загибается целиком.
    sheet.querySelectorAll('.peel-layer').forEach((layer) => layer.remove());
    sheet.querySelectorAll('article.a4-page').forEach((page) => { page.style.clipPath = ''; });
    // Края нижних листов в снимке закрыли бы новую страницу, которая открывается под загибом.
    sheet.querySelectorAll('.has-more').forEach((node) => node.classList.remove('has-more'));

    paper.dispatchEvent(new CustomEvent('paper:turning'));
    let peel = null;
    let stop = null;
    let fallbackTimer = 0;
    const animation = { cancel: () => finish() };
    function finish() {
      win.clearTimeout(fallbackTimer);
      stop?.();
      peel?.clear();
      sheet.remove();
      if (current !== animation) return;
      paper.classList.remove('is-turning', 'is-returning');
      paper.style.minHeight = '';
      current = null;
      paper.dispatchEvent(new CustomEvent('paper:turned'));
    }
    current = animation;

    const away = direction > 0 ? 'right' : corner;
    if (away) {
      const page = sheetIn(sheet);
      if (page) {
        peel = createPeel(page);
        const { W, H } = peel.size();
        stop = peel.animate(from ?? flatPoint(W, H, away), finalPoint(W, H, away), TURN_MS, finish, away);
      }
    } else {
      // Назад: снимок прежнего листа лежит ниже, новый верхний лист разгибается поверх.
      sheet.classList.add('paper-turn-down');
      paper.classList.add('is-returning');
      const page = sheetIn(paper.querySelector('.paper-pages') ?? paper);
      if (page) {
        page.parentElement.querySelectorAll(':scope > .peel-layer').forEach((layer) => layer.remove());
        peel = createPeel(page);
        const { W, H } = peel.size();
        stop = peel.animate(finalPoint(W, H), [W, H], TURN_MS, finish);
      }
    }
    if (!peel) finish();
    else fallbackTimer = win.setTimeout(finish, TURN_MS + 400);
  }

  return { captureCurrentSheet, turnPaper };
}
