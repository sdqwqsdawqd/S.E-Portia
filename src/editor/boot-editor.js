// Отдельный чанк редактора: грузится только после проверки владельца (посетители его не скачивают).
import '../styles/editor.css';
import { mountEditor } from './editor-view.js';
import { createSaveController } from './save.js';

export { mountEditor };

/**
 * Запускает редактор поверх уже показанного устава.
 * У сессии появляется receiveRemote(charter) → 'apply' | 'held' | 'ignore' для realtime.
 */
export function bootEditor({ store, view, charter, isOwner = false }) {
  const session = mountEditor({ store, view, charter, isOwner });
  const controller = createSaveController({ session, store, view });
  session.receiveRemote = controller.handleRemote;
  session.saveAll = controller.save;
  controller.offerDraft();
  return session;
}
