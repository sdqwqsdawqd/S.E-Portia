import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: '/S.E-Portia/',
  // Чанк редактора грузится динамически: заранее собираем его зависимости, иначе dev-сервер
  // находит их при первом входе владельца и перезагружает страницу.
  optimizeDeps: {
    entries: ['index.html', 'owner-login.html', 'src/editor/boot-editor.js'],
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        'owner-login': resolve(import.meta.dirname, 'owner-login.html'),
      },
    },
  },
});
