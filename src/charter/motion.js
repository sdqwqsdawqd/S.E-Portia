// Переключатель «Анимации»: выключает заставку с пауком, дрожание нити, перелистывание и плавные переходы.
// Выбор хранится на устройстве; на странице — атрибут html[data-motion="on|off"].
export const MOTION_KEY = 'portia-motion';

export function motionEnabled(win = window) {
  try {
    return win.localStorage.getItem(MOTION_KEY) !== 'off';
  } catch {
    return true;
  }
}

function mark(win, on) {
  win.document.documentElement.dataset.motion = on ? 'on' : 'off';
  win.document.querySelectorAll('.motion-toggle').forEach((toggle) => {
    toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    const state = toggle.querySelector('.motion-state');
    if (state) state.textContent = on ? 'вкл' : 'выкл';
  });
}

export function setMotion(win, on) {
  try {
    win.localStorage.setItem(MOTION_KEY, on ? 'on' : 'off');
  } catch {
    // Хранилище недоступно — выбор действует до закрытия вкладки.
  }
  mark(win, on);
}

export function applyMotion(win = window) {
  mark(win, motionEnabled(win));
}

/** Сейчас анимации разрешены (по отметке на странице). */
export function motionOn(doc = document) {
  return doc.documentElement.dataset.motion !== 'off';
}

/** Подключает кнопки-переключатели .motion-toggle. */
export function initMotionToggles(win = window) {
  applyMotion(win);
  win.document.querySelectorAll('.motion-toggle').forEach((toggle) => {
    toggle.addEventListener('click', () => setMotion(win, !motionOn(win.document)));
  });
}
