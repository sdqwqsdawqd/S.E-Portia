import './styles/tokens.css';
import './styles/layout.css';
import './styles/content.css';
import { createCharterStore } from './data/charter-store.js';
import { mountCharter } from './charter/render.js';
import { testHook } from './test-hook.js';

const store = createCharterStore();
let view = null;
let shownRevision = -1;

function setState(value) {
  document.documentElement.dataset.charterState = value;
}

function hasPages(charter) {
  return Boolean(charter && charter.pages && Object.keys(charter.pages).length && charter.sections?.length);
}

async function handleUpdate(next) {
  if (!view) return;
  let charter = next;
  // Realtime может прислать строку без большого `content` — тогда берём устав заново.
  if (!hasPages(charter)) {
    try {
      charter = await store.load();
    } catch {
      return;
    }
  }
  if (!hasPages(charter) || charter.revision < shownRevision) return;
  shownRevision = charter.revision;
  view.update(charter);
}

async function start() {
  let charter;
  try {
    charter = await store.load();
  } catch {
    setState('error');
    // Временное сообщение; полноценный экран ошибки — заставка (Task 4).
    document.getElementById('right-page-content').textContent = 'Не удалось загрузить устав. Попробуйте обновить страницу позже.';
    return;
  }
  shownRevision = charter.revision;
  view = mountCharter(document, charter);
  setState('ready');
  store.subscribe((next) => { handleUpdate(next).catch(() => {}); });
}

if (testHook) testHook.emitUpdate = (charter) => handleUpdate(charter);

start();
