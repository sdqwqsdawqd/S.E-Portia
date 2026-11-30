// Тестовый крючок: существует только в сборке `vite --mode test`.
// Другие модули добавляют в него свои методы: `if (testHook) testHook.x = ...`.
export const testHook = import.meta.env.MODE === 'test'
  ? (window.__portiaTest = window.__portiaTest || {})
  : null;

// Правило R3: «пустое» сохранение схемой редактора для визуального теста. Динамический импорт —
// TipTap не попадает в сборку посетителя (в production эта ветка вырезается целиком).
if (import.meta.env.MODE === 'test') {
  testHook.roundTrip = async (html) => (await import('./editor/schema/index.js')).roundTrip(html);
}

// Разбивка на страницы и санитайзер для браузерных тестов разбивки.
if (import.meta.env.MODE === 'test') {
  testHook.paginate = async (html, options) => (await import('./charter/paginate.js')).paginateSection(html, options);
  testHook.sanitize = async (html) => (await import('./data/sanitize.js')).sanitizeCharterHtml(html);
}
