import './styles/tokens.css';
import './styles/layout.css';
import './styles/content.css';
import './styles/document.css';
import './styles/boot.css';
import { createCharterStore } from './data/charter-store.js';
import { mountCharter } from './charter/render.js';
import { createBootScreen } from './boot/boot-screen.js';
import { detectBootMode } from './boot/boot-mode.js';
import { initMotionToggles } from './charter/motion.js';
import { showNotice } from './charter/notice.js';
import { LOAD_TIMEOUT_MS } from './config.js';
import { testHook } from './test-hook.js';

const BACKUP_RETRY_MS = 15000;

const store = createCharterStore();
const loadTimeoutMs = testHook?.loadTimeoutMs ?? LOAD_TIMEOUT_MS;
// Режим выбирается сразу, до загрузки данных.
initMotionToggles(window);
const boot = createBootScreen(document.getElementById('bootScreen'), detectBootMode());

let view = null;
let shownRevision = -1;
let pending = null; // обновление, пришедшее до показа устава
let shownCharter = null;
let editorSession = null; // есть только у владельца в режиме ?edit=1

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
  applyCharter(charter);
}

/**
 * Показывает новую версию устава. В режиме редактора решает save.js: своя/старая версия не применяется,
 * при несохранённых правках — только плашка «Есть более новая версия», без правок — применяется.
 */
function applyCharter(charter) {
  if (editorSession && editorSession.receiveRemote(charter) !== 'apply') return false;
  shownRevision = charter.revision;
  shownCharter = charter;
  editorSession?.markSaved(charter);
  view.update(charter);
  return true;
}

function applyPending() {
  const next = pending;
  pending = null;
  if (next && next.revision > shownRevision) handleUpdate(next).catch(() => {});
}

// Одна фоновая попытка получить данные Supabase, если показана резервная копия.
function scheduleBackupRetry() {
  setTimeout(async () => {
    try {
      const fresh = await store.load({ timeoutMs: loadTimeoutMs });
      if (fresh.source !== 'supabase' || fresh.revision <= shownRevision || !hasPages(fresh)) return;
      if (applyCharter(fresh)) showNotice('Устав обновлён');
    } catch {
      // Резервной копии достаточно.
    }
  }, testHook?.backupRetryMs ?? BACKUP_RETRY_MS);
}

function failToError() {
  boot.setDataStatus('error');
  setState('error');
  return boot.showError(() => {
    setState('loading');
    return loadAndShow();
  });
}

async function loadAndShow() {
  let charter;
  try {
    charter = await store.load({ timeoutMs: loadTimeoutMs });
  } catch {
    await failToError();
    return;
  }
  let mounted;
  try {
    // Лист собирается под заставкой, чтобы её растворение сразу открывало устав.
    mounted = mountCharter(document, charter);
  } catch {
    await failToError();
    return;
  }
  boot.setDataStatus(charter.source === 'backup' ? 'backup' : 'ok');
  boot.clearError();
  shownRevision = charter.revision;
  shownCharter = charter;
  view = mounted;
  await boot.finish();
  setState('ready');
  applyPending();
  if (charter.source === 'backup') scheduleBackupRetry();
  startEditorIfOwner().catch(() => showNotice('Редактор не загрузился. Обновите страницу.', 6000));
}

/** `?edit=1` и вошёл владелец → отдельный чанк редактора. Посетители его не скачивают. */
async function startEditorIfOwner() {
  if (editorSession) return;
  // Ссылка из письма могла привести на главную страницу устава (а не в редактор): если вход
  // только что выполнен и доступ есть — открываем редактор сами.
  if (new URLSearchParams(location.search).get('edit') !== '1') {
    if (!/access_token|type=magiclink|type=signup/.test(location.hash) && !new URLSearchParams(location.search).has('code')) return;
    const fresh = testHook?.ownerSession ?? await store.getOwnerSession();
    if (fresh?.canEdit ?? fresh?.isOwner) location.replace(`${location.pathname}?edit=1`);
    return;
  }
  const session = testHook?.ownerSession ?? await store.getOwnerSession();
  const canEdit = session?.canEdit ?? session?.isOwner;
  if (!canEdit) {
    // Плашка не исчезает и говорит, под какой почтой вход: так видно, если вошли не той почтой.
    const login = { text: 'Войти', href: './owner-login.html' };
    if (!session?.email) {
      showNotice('Вы не вошли в аккаунт — редактор открывается после входа по ссылке на почту.', 0, login);
    } else if (session.checkFailed) {
      showNotice(`Не удалось проверить доступ для ${session.email}. Обновите страницу.`, 0, { text: 'Обновить', href: location.href });
    } else {
      showNotice(`Вы вошли как ${session.email} — у этой почты нет доступа к редактору. Владелец должен выдать доступ именно этой почте.`, 0, { text: 'Войти другой почтой', href: './owner-login.html' });
    }
    return;
  }
  const { bootEditor } = await import('./editor/boot-editor.js');
  if (editorSession) return;
  editorSession = bootEditor({ store, view, charter: shownCharter, isOwner: Boolean(session.isOwner) });
  if (testHook) testHook.editorSession = editorSession;
}

async function start() {
  // Подписка раньше загрузки: обновление, пришедшее во время старта, не теряется.
  store.subscribe((next) => {
    if (!view) {
      if (!pending || next.revision > pending.revision) pending = next;
      return;
    }
    handleUpdate(next).catch(() => {});
  });
  await loadAndShow();
}

// Редактор сохранил или загрузил версию: она теперь показана (эхо realtime не считается новой).
document.addEventListener('editor:base-changed', (event) => {
  const charter = event.detail?.charter;
  if (!charter) return;
  shownRevision = Math.max(shownRevision, charter.revision);
  shownCharter = charter;
});

if (testHook) testHook.emitUpdate = (charter) => handleUpdate(charter);

start().catch(() => { failToError().catch(() => {}); });
