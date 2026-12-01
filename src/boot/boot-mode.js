import { motionEnabled } from '../charter/motion.js';

export const BOOT_SEEN_KEY = 'portia-charter-boot-seen';

/** Полная заставка, если не iframe, не повторный заход в этой вкладке и анимации не выключены на сайте;
 * настройка анимаций Windows не учитывается. */
export function bootMode({ embedded, seen, motion = true }) {
  return !embedded && !seen && motion ? 'full' : 'quiet';
}

/** Внутри iframe (PORTIA OS) полноэкранной заставки нет; недоступность top = встроено. */
export function isEmbedded(win = window) {
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
}

export function wasBootSeen(win = window) {
  try {
    return win.sessionStorage.getItem(BOOT_SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

export function detectBootMode(win = window) {
  return bootMode({
    embedded: isEmbedded(win),
    seen: wasBootSeen(win),
    motion: motionEnabled(win),
  });
}
