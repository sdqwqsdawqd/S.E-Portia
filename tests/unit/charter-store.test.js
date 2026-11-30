import { describe, it, expect, vi, afterEach } from 'vitest';
import { createCharterStore, ConflictError, AuthError } from '../../src/data/charter-store.js';

const row = {
  content: { page1: '<p>a</p>', __styles: 'x' },
  revision: '7',
  updated_at: '2026-01-01T00:00:00Z',
};

function mockClient({ single, rpc } = {}) {
  return {
    from: () => ({ select: () => ({ eq: () => ({ single: single || (async () => ({ data: row, error: null })) }) }) }),
    rpc: rpc || (async () => ({ data: row, error: null })),
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
    auth: {},
    storage: {},
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('charter-store', () => {
  it('load returns supabase data with source "supabase"', async () => {
    const c = await createCharterStore(mockClient()).load();
    expect(c.source).toBe('supabase');
    expect(c.revision).toBe(7);
    expect(c.updatedAt).toBe('2026-01-01T00:00:00Z');
    expect(c.pages.page1).toBe('<p>a</p>');
  });

  it('load ignores __styles', async () => {
    const c = await createCharterStore(mockClient()).load();
    expect(c.pages).not.toHaveProperty('__styles');
  });

  it('load falls back to backup when supabase exceeds timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ content: { page1: '<p>b</p>' }, revision: 3, updatedAt: null }) })));
    const store = createCharterStore(mockClient({ single: () => new Promise(() => {}) }));
    const c = await store.load({ timeoutMs: 20 });
    expect(c.source).toBe('backup');
    expect(c.revision).toBe(3);
    expect(fetch).toHaveBeenCalledWith('/charter-backup.json', expect.objectContaining({ cache: 'no-cache' }));
  });

  it('load throws charter_unavailable when both fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('net'); }));
    const store = createCharterStore(mockClient({ single: async () => ({ data: null, error: { message: 'x' } }) }));
    await expect(store.load({ timeoutMs: 20 })).rejects.toThrow('charter_unavailable');
  });

  it('save maps 40001 to ConflictError', async () => {
    const store = createCharterStore(mockClient({ rpc: async () => ({ data: null, error: { code: '40001', message: 'x' } }) }));
    await expect(store.save({}, 1)).rejects.toBeInstanceOf(ConflictError);
  });

  it('save maps owner_only to AuthError', async () => {
    const store = createCharterStore(mockClient({ rpc: async () => ({ data: null, error: { message: 'owner_only' } }) }));
    await expect(store.save({}, 1)).rejects.toBeInstanceOf(AuthError);
  });

  it('save maps an expired session (JWT expired / 42501) to AuthError', async () => {
    for (const error of [{ code: 'PGRST301', message: 'JWT expired' }, { code: '42501', message: 'denied' }]) {
      const store = createCharterStore(mockClient({ rpc: async () => ({ data: null, error }) }));
      await expect(store.save({}, 1)).rejects.toBeInstanceOf(AuthError);
    }
  });

  it('save returns normalized charter from array result', async () => {
    const store = createCharterStore(mockClient({ rpc: async () => ({ data: [row], error: null }) }));
    const c = await store.save({}, 6);
    expect(c.revision).toBe(7);
    expect(c.source).toBe('supabase');
  });
});

describe('charter-store backup timeout', () => {
  it('gives the backup fetch a 6s abort signal so a stalled backup ends in charter_unavailable', async () => {
    // AbortSignal.timeout живёт на настоящих таймерах: подменяем его управляемым сигналом.
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    try {
      vi.stubGlobal('fetch', vi.fn((url, opts) => new Promise((resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
      })));
      const store = createCharterStore(mockClient({ single: async () => ({ data: null, error: { message: 'x' } }) }));
      const result = expect(store.load({ timeoutMs: 20 })).rejects.toThrow('charter_unavailable');
      await new Promise((r) => setTimeout(r, 30));
      expect(timeout).toHaveBeenCalledWith(6000);
      expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
      controller.abort(new Error('timeout'));
      await result;
    } finally {
      timeout.mockRestore();
    }
  });
});
