import { parseChangelog } from './changelog.js';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY, OWNER_EMAIL, LOAD_TIMEOUT_MS } from '../config.js';
import { parseSections, pagesOf } from './content-model.js';

export class ConflictError extends Error {
  constructor(message = 'revision_conflict') { super(message); this.name = 'ConflictError'; }
}
export class AuthError extends Error {
  constructor(message = 'owner_only') { super(message); this.name = 'AuthError'; }
}

function toCharter(content, revision, updatedAt, source) {
  return {
    pages: pagesOf(content),
    sections: parseSections(content),
    changelog: parseChangelog(content),
    revision: Number(revision || 0),
    updatedAt: updatedAt || null,
    source,
  };
}

function fromRow(row) {
  if (!row) return null;
  return toCharter(row.content, row.revision, row.updated_at, 'supabase');
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createCharterStore(client = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})) {
  async function loadSupabase() {
    const { data, error } = await client
      .from('charter_state')
      .select('content,revision,updated_at')
      .eq('id', 'main')
      .single();
    if (error || !data) throw new Error('supabase_failed');
    return fromRow(data);
  }

  async function loadBackup() {
    const res = await fetch(import.meta.env.BASE_URL + 'charter-backup.json', { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error('backup_failed');
    const json = await res.json();
    return toCharter(json.content, json.revision, json.updatedAt, 'backup');
  }

  async function load({ timeoutMs = LOAD_TIMEOUT_MS } = {}) {
    try {
      return await withTimeout(loadSupabase(), timeoutMs);
    } catch {
      try {
        return await loadBackup();
      } catch {
        throw new Error('charter_unavailable');
      }
    }
  }

  function subscribe(cb) {
    const channel = client
      .channel('portia-charter-live')
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'charter_state', filter: 'id=eq.main',
      }, (payload) => cb(fromRow(payload.new)))
      .subscribe();
    return () => client.removeChannel(channel);
  }

  async function save(content, expectedRevision) {
    const { data, error } = await client.rpc('update_charter', {
      p_expected_revision: Number(expectedRevision),
      p_content: content,
    });
    if (error) {
      const msg = error.message || '';
      if (error.code === '40001' || /revision_conflict/i.test(msg)) throw new ConflictError(msg || 'revision_conflict');
      // owner_only / 42501 — не владелец; PGRST30x / «JWT expired» — истёк вход.
      if (error.code === '42501' || /^PGRST30/.test(error.code || '') || /owner_only|permission|policy|jwt/i.test(msg)) {
        throw new AuthError(msg || 'owner_only');
      }
      throw new Error(msg || 'save_failed');
    }
    return fromRow(Array.isArray(data) ? data[0] : data);
  }

  async function listRevisions() {
    const { data, error } = await client
      .from('charter_revisions')
      .select('revision,created_at')
      .eq('charter_id', 'main')
      .order('revision', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message || 'list_failed');
    return data || [];
  }

  async function getRevision(revision) {
    const { data, error } = await client
      .from('charter_revisions')
      .select('content')
      .eq('charter_id', 'main')
      .eq('revision', Number(revision))
      .single();
    if (error) throw new Error(error.message || 'revision_failed');
    return data.content;
  }

  /**
   * Кто вошёл: isOwner — владелец, canEdit — может открыть редактор. Редактор — любой вошедший:
   * пользователей заводит владелец в Supabase (Authentication → Users), сами зарегистрироваться нельзя.
   */
  async function getOwnerSession() {
    const { data, error } = await client.auth.getSession();
    if (error) return { isOwner: false, canEdit: false, email: null };
    const email = data.session?.user?.email?.toLowerCase() || null;
    return { isOwner: email === OWNER_EMAIL, canEdit: Boolean(email), email };
  }

  /** Вход по почте и паролю; неверные данные — AuthError с code 'bad_credentials'. */
  async function signInWithPassword(email, password) {
    const { error } = await client.auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password });
    if (!error) return;
    const bad = error.status === 400 || /invalid/i.test(error.message || '');
    const failure = new AuthError(bad ? 'bad_credentials' : 'sign_in_failed');
    failure.code = bad ? 'bad_credentials' : 'sign_in_failed';
    throw failure;
  }

  const signOut = () => client.auth.signOut();

  async function uploadMedia(file) {
    const session = await getOwnerSession();
    if (!session.canEdit) throw new AuthError('owner_only');
    const ext = String(file?.name || '').split('.').pop()?.toLowerCase() || 'bin';
    const safeExt = /^[a-z0-9]{2,5}$/.test(ext) ? ext : 'bin';
    const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${safeExt}`;
    const { error } = await client.storage.from('portia-media').upload(path, file, {
      cacheControl: '31536000', upsert: false, contentType: file.type || undefined,
    });
    if (error) throw new Error(error.message || 'upload_failed');
    const { data } = client.storage.from('portia-media').getPublicUrl(path);
    return { path, url: data.publicUrl };
  }

  return { load, subscribe, save, listRevisions, getRevision, getOwnerSession, signInWithPassword, signOut, uploadMedia };
}
