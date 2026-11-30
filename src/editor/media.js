// Медиа редактора: проверка адресов, ссылки, сжатие и загрузка картинок, адреса YouTube.
import { testHook } from '../test-hook.js';

export const URL_ERROR = 'Адрес должен начинаться с https:// или http://, либо быть ссылкой внутри сайта (/…, ./…).';

function isSafeUrl(value, { strictRelative }) {
  const url = String(value ?? '').trim();
  if (!url || /[\s<>"'`\\]/.test(url)) return false;
  if (/^https?:\/\/[^/]/i.test(url)) return true;
  if (url.startsWith('//')) return false;
  if (strictRelative && !/^(\/|\.\/|\.\.\/)/.test(url)) return false;
  // Относительный путь: до первого «/», «?» или «#» нет двоеточия (иначе это схема).
  return !/^[^/?#]*:/.test(url);
}

/**
 * Адрес картинки/фото из диалога: http(s) (в том числе Supabase Storage) или путь, начинающийся
 * с «/», «./» или «../». Просто слово («Загрузка…») — не адрес. `javascript:`, `data:` и другие схемы — нет.
 */
export function isSafeMediaUrl(value) {
  return isSafeUrl(value, { strictRelative: true });
}

/** Адрес ссылки: всё, что можно картинке, плюс якорь `#…` и `mailto:`. */
export function isSafeLinkUrl(value) {
  const url = String(value ?? '').trim();
  if (/^#[^\s<>"'`]*$/.test(url)) return url.length > 1;
  if (/^mailto:[^\s<>"'`]+@[^\s<>"'`]+$/i.test(url)) return true;
  return isSafeUrl(url, { strictRelative: false });
}

/** Внешняя ссылка (http/https на другой сайт) открывается в новой вкладке; якоря и свой сайт — нет. */
export function linkTargetFor(href, base = window.location.href) {
  const url = String(href ?? '').trim();
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    return new URL(url).host === new URL(base).host ? null : '_blank';
  } catch {
    return null;
  }
}

/** Ссылка YouTube (watch, youtu.be, shorts, embed) → адрес для вставки или null. */
export function youtubeUrl(value) {
  const url = String(value ?? '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.replace(/^(www\.|m\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = parsed.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') id = parsed.searchParams.get('v');
    else id = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] ?? null;
  }
  if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}

/**
 * Сжимает картинку: длинная сторона не больше maxSide, формат WebP с качеством quality.
 * GIF и SVG не трогаем (анимация/вектор) — их загрузить нельзя, см. readImageFile.
 */
export async function compressImage(file, maxSide = 1920, quality = 0.82) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('compress_failed'))), 'image/webp', quality);
    });
    const name = `${String(file.name || 'image').replace(/\.[^.]*$/, '') || 'image'}.webp`;
    return new File([blob], name, { type: 'image/webp' });
  } finally {
    bitmap.close?.();
  }
}

const RASTER = /^image\/(png|jpe?g|webp|bmp|avif)$/i;

/** Файл → сжатие → Storage. Возвращает публичный адрес. */
export async function uploadImageFile(store, file) {
  if (!file || !RASTER.test(file.type)) throw new Error('Нужна картинка PNG, JPG или WebP.');
  const compressed = await compressImage(file, 1920, 0.82);
  const upload = testHook?.uploadMedia ?? store.uploadMedia;
  const { url } = await upload(compressed);
  return url;
}
