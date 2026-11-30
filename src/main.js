import './styles/tokens.css';
import './styles/layout.css';
import './styles/content.css';
import './styles/boot.css';
import { createCharterStore } from './data/charter-store.js';
import { mountCharter } from './charter/render.js';
import { createBootScreen } from './boot/boot-screen.js';
import { detectBootMode } from './boot/boot-mode.js';
import { showNotice } from './charter/notice.js';
import { LOAD_TIMEOUT_MS } from './config.js';
import { testHook } from './test-hook.js';

const BACKUP_RETRY_MS = 15000;

const store = createCharterStore();
const loadTimeoutMs = testHook?.loadTimeoutMs ?? LOAD_TIMEOUT_MS;
// Режим выбирается сразу, до загрузки данных.
const boot = createBootScreen(document.getElementById('bootScreen'), detectBootMode());

let view = null;
let shownRevision = -1;
let pending = null; // обновление, пришедшее до показа устава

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
      shownRevision = fresh.revision;
      view.update(fresh);
      showNotice('Устав обновлён');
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
    if (testHook?.failMountOnce) {
      testHook.failMountOnce = false;
      throw new Error('mount_failed');
    }
    // Лист собирается под заставкой, чтобы её растворение сразу открывало устав.
    mounted = mountCharter(document, charter);
  } catch {
    await failToError();
    return;
  }
  boot.setDataStatus(charter.source === 'backup' ? 'backup' : 'ok');
  boot.clearError();
  shownRevision = charter.revision;
  view = mounted;
  await boot.finish();
  setState('ready');
  applyPending();
  if (charter.source === 'backup') scheduleBackupRetry();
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

if (testHook) testHook.emitUpdate = (charter) => handleUpdate(charter);

start().catch(() => { failToError().catch(() => {}); });
