// Отдельный чанк редактора: грузится только после проверки владельца (посетители его не скачивают).
import '../styles/editor.css';
import { mountEditor } from './editor-view.js';

export { mountEditor };

/** Запускает редактор поверх уже показанного устава. */
export function bootEditor({ store, view, charter }) {
  return mountEditor({ store, view, charter });
}
