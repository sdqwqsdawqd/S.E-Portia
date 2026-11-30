import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SUPABASE_URL, SUPABASE_KEY } from '../src/config.js';

const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/export-backup.mjs <outFile>');
  process.exit(0);
}

try {
  const url = `${SUPABASE_URL}/rest/v1/charter_state?id=eq.main&select=content,revision,updated_at`;
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  const row = rows[0];
  if (!row || !row.content) throw new Error('empty response');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ content: row.content, revision: Number(row.revision), updatedAt: row.updated_at ?? null }));
  console.log(`backup written: ${out} (revision ${row.revision})`);
} catch (e) {
  console.warn(`export-backup skipped: ${e.message}`);
}
process.exit(0);
