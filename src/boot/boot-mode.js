export const BOOT_SEEN_KEY = 'portia-charter-boot-seen';

/** Полная заставка только если не reduced-motion, не iframe и не повторный заход в этой вкладке. */
export function bootMode({ reducedMotion, embedded, seen }) {
  return !reducedMotion && !embedded && !seen ? 'full' : 'quiet';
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
    reducedMotion: Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    embedded: isEmbedded(win),
    seen: wasBootSeen(win),
  });
}
