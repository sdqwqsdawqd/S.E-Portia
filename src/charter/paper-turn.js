import { motionOn } from './motion.js';

// Перелистывание: снимок текущего листа уезжает вверх/вниз поверх нового содержимого.
export function createPaperTurn(paper) {
  const doc = paper.ownerDocument;
  const win = doc.defaultView;
  let current = null;
  let returning = null;

  function captureCurrentSheet() {
    const sheet = doc.createElement('div');
    sheet.className = 'paper-turn-sheet';
    Array.from(paper.children)
      .filter((child) => !child.classList.contains('paper-turn-sheet'))
      .forEach((child) => sheet.appendChild(child.cloneNode(true)));
    sheet.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    sheet.setAttribute('aria-hidden', 'true');
    sheet.inert = true;
    const first = Array.from(paper.children).find((child) => !child.classList.contains('paper-turn-sheet'));
    return { sheet, height: first?.offsetHeight ?? paper.offsetHeight };
  }

  function turnPaper(snapshot, direction) {
    current?.cancel();
    paper.querySelectorAll('.paper-turn-sheet').forEach((sheet) => sheet.remove());
    if (!snapshot || !motionOn(doc)) return;

    const { sheet, height } = snapshot;
    sheet.style.height = `${height}px`;
    paper.style.minHeight = `${Math.max(height, paper.offsetHeight)}px`;
    paper.classList.add('is-turning');
    paper.appendChild(sheet);

    let fallbackTimer;
    const animation = { cancel: () => finish() };
    const onAnimationEnd = (event) => {
      if (event.target === sheet) finish();
    };
    function finish() {
      win.clearTimeout(fallbackTimer);
      sheet.removeEventListener('animationend', onAnimationEnd);
      sheet.remove();
      if (current !== animation) return;
      returning?.classList.remove('page-return');
      returning = null;
      paper.classList.remove('is-turning', 'is-returning');
      paper.style.minHeight = '';
      current = null;
    }
    current = animation;
    sheet.addEventListener('animationend', onAnimationEnd);
    sheet.classList.add(direction > 0 ? 'paper-turn-up' : 'paper-turn-down');
    // Назад: новый верхний лист опускается сверху на стопку поверх прежнего.
    returning = direction > 0 ? null : paper.querySelector('.paper-pages article.a4-page.is-current');
    if (returning) {
      paper.classList.add('is-returning');
      returning.classList.add('page-return');
    }
    fallbackTimer = win.setTimeout(finish, 850);
  }

  return { captureCurrentSheet, turnPaper };
}
