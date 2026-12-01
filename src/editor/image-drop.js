// Картинка с компьютера перетаскиванием на лист или вставкой из буфера (Ctrl+V):
// рамка «Отпустите, чтобы вставить картинку», затем сжатие и загрузка тем же путём, что «Картинка → Файл с компьютера».
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { uploadImageFile } from './media.js';
import { insertBlock } from './insert.js';
import { showUndoToast } from './undo-toast.js';
import { icon } from './icons.js';

const IMAGE = /^image\//i;
const DROP_TEXT = 'Отпустите, чтобы вставить картинку';
const BUSY_TEXT = 'Загрузка картинки…';

const imagesOf = (transfer) => Array.from(transfer?.files ?? []).filter((file) => IMAGE.test(file.type));
const carriesFiles = (transfer) => Array.from(transfer?.types ?? []).includes('Files');

/**
 * @param {{ getEditor: () => import('@tiptap/core').Editor|null, store: object }} options
 */
export function createImageDrop({ getEditor, store }) {
  let zone = null;
  let label = null;
  let busy = 0;

  function frame(view) {
    const page = view.dom.closest('.a4-page') ?? view.dom.parentElement;
    if (!zone || !page.contains(zone)) {
      zone = document.createElement('div');
      zone.className = 'image-drop-zone';
      zone.hidden = true;
      zone.setAttribute('aria-hidden', 'true');
      label = document.createElement('span');
      label.className = 'image-drop-text';
      zone.append(icon('image'), label);
      page.appendChild(zone);
    }
    return zone;
  }

  function show(view, text) {
    const node = frame(view);
    label.textContent = text;
    node.classList.toggle('is-busy', text === BUSY_TEXT);
    node.hidden = false;
  }

  function hide() {
    if (zone && !busy) zone.hidden = true;
  }

  async function insertFiles(view, files) {
    const target = getEditor(); // раздел, куда бросили картинку
    busy += 1;
    show(view, BUSY_TEXT);
    try {
      for (const file of files) {
        const url = await uploadImageFile(store, file);
        // Пока файл грузился, открыли другой раздел: в чужой раздел картинку не вставляем.
        if (!target || target.isDestroyed || getEditor() !== target) {
          showUndoToast(document, { text: 'Картинка загрузилась, но открыт другой раздел — вставьте её ещё раз.', onUndo: () => {}, ms: 6000 });
          return;
        }
        insertBlock(target, { type: 'image', attrs: { src: url, alt: null, class: 'media-width-100 media-align-center' } });
      }
    } catch (error) {
      showUndoToast(document, { text: error.message || 'Не удалось загрузить картинку.', onUndo: () => {}, ms: 4000 });
    } finally {
      busy -= 1;
      hide();
    }
  }

  return Extension.create({
    name: 'imageDrop',
    addProseMirrorPlugins() {
      return [new Plugin({
        key: new PluginKey('imageDrop'),
        props: {
          handleDOMEvents: {
            dragenter(view, event) {
              if (view.editable && carriesFiles(event.dataTransfer)) show(view, DROP_TEXT);
              return false;
            },
            dragover(view, event) {
              if (view.editable && carriesFiles(event.dataTransfer)) {
                event.preventDefault();
                if (zone?.hidden) show(view, DROP_TEXT);
              }
              return false;
            },
            dragleave(view, event) {
              if (!view.dom.contains(event.relatedTarget)) hide();
              return false;
            },
            dragend() {
              hide();
              return false;
            },
          },
          handleDrop(view, event, _slice, moved) {
            if (moved || !view.editable) return false;
            const files = imagesOf(event.dataTransfer);
            if (!files.length) {
              hide();
              return false;
            }
            event.preventDefault();
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
            insertFiles(view, files);
            return true;
          },
          handlePaste(view, event) {
            if (!view.editable) return false;
            // Word, Excel и др. кладут вместе с текстом его картинку — тогда вставляем текст, как обычно.
            const data = event.clipboardData;
            if (data?.getData('text/html') || data?.getData('text/plain').trim()) return false;
            const files = imagesOf(data);
            if (!files.length) return false;
            event.preventDefault();
            insertFiles(view, files);
            return true;
          },
        },
      })];
    },
  });
}
