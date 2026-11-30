// Тестовый крючок: существует только в сборке `vite --mode test`.
// Другие модули добавляют в него свои методы: `if (testHook) testHook.x = ...`.
export const testHook = import.meta.env.MODE === 'test'
  ? (window.__portiaTest = window.__portiaTest || {})
  : null;
