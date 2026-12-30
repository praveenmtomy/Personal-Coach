// Nightly copies of the whole database, and putting one back. files = the private bucket: put(name, bytes), get(name), del(names)
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { gunzipSync, gzipSync } from 'node:zlib';
const sha = (b) => createHash('sha256').update(b).digest('hex'), pack = (o) => gzipSync(Buffer.from(JSON.stringify(o))), unpack = (b) => JSON.parse(gunzipSync(b).toString());
const NAME = /^\d{4}-\d\d-\d\d(-before-\d+)?$/;
async function part(files, p) { const b = Buffer.from(await files.get(p.file)); if (sha(b) !== p.sha) throw new Error('damaged: ' + p.file); return unpack(b); }

// more: not finished within the time, the next call carries on (photos that are stored already are skipped)
export async function backup({ rpc, files, day = new Date().toISOString().slice(0, 10), ms = 80000 }) {
  const end = Date.now() + ms, st = await rpc('fb_backup_state', { p_day: day }); if (st.done) return { ok: true, day, already: true };
  const stored = new Set(st.blobs.filter((b) => b.have).map((b) => b.sha)), blobs = [], parts = [], counts = {};
  for (const { key } of st.blobs.filter((b) => !b.have)) {
    if (Date.now() > end) return { ok: true, day, more: true };
    const b = await rpc('fb_backup_blob', { p_key: key }); if (!b) continue; // deleted a moment ago
    if (!stored.has(b.sha)) { const body = Buffer.from(b.body, 'base64'); if (sha(body) !== b.sha) throw new Error('damaged on the way: ' + key.split(':')[0]); await files.put('blobs/' + b.sha, body); stored.add(b.sha); }
  }
  for (const { t } of st.tables) {
    counts[t] = 0;
    for (let after = 0, i = 0; ; i++) {
      if (Date.now() > end) return { ok: true, day, more: true };
      const r = await rpc('fb_backup_rows', { p_table: t, p_after: after }); if (!r.rows.length) break;
      const b = pack(r.rows), file = `${day}/${t}-${String(i).padStart(4, '0')}.json.gz`; await files.put(file, b); parts.push({ t, file, sha: sha(b), rows: r.rows.length }); counts[t] += r.rows.length; after = r.last;
    }
  }
  // the photos as they are now: one that changed since the start is stored by the next call
  for (const b of (await rpc('fb_backup_state', { p_day: day })).blobs) { if (!stored.has(b.sha)) return { ok: true, day, more: true }; blobs.push({ key: b.key, prefix: b.prefix, sha: b.sha }); }
  counts.blobs = blobs.length;
  for (const p of parts) if ((await part(files, p)).length !== p.rows) throw new Error('not complete: ' + p.file); // read back before it counts as a copy
  await files.put(`${day}/manifest.json.gz`, pack({ v: 1, day, at: new Date().toISOString(), counts, parts, blobs }));
  await rpc('fb_backup_done', { p_day: day, p_counts: counts, p_shas: [...new Set(blobs.map((b) => b.sha))] });
  const old = await rpc('fb_backup_old'); if (old.length) await files.del(old);
  return { ok: true, day, counts, cleared: old.length };
}

// Replaces everything with the copy of that day. Everything in the copy is checked first, and what is there now is copied too.
export async function restore({ rpc, files, day }) {
  if (!NAME.test(day || '')) throw new Error('Which day?');
  const m = unpack(Buffer.from(await files.get(`${day}/manifest.json.gz`))), pre = await rpc('fb_restore', { p: {} }), blob = async (b) => { const body = Buffer.from(await files.get('blobs/' + b.sha)); if (sha(body) !== b.sha) throw new Error('damaged: ' + b.sha); return body; };
  for (const p of m.parts) await part(files, p); for (const b of m.blobs) await blob(b);
  let kept = null; if (Object.values(pre.counts).some(Boolean)) { kept = `${new Date().toISOString().slice(0, 10)}-before-${Date.now()}`; const k = await backup({ rpc, files, day: kept }); if (!k.ok || k.more) throw new Error('Could not copy what is there now. Nothing was changed'); }
  await rpc('fb_import', { p: { start: true } });
  for (const p of m.parts) { const rows = await part(files, p); for (let i = 0; i < rows.length; i += 500) await rpc('fb_import', { p: { table: p.t, rows: rows.slice(i, i + 500) } }); }
  for (const b of m.blobs) await rpc('fb_restore', { p: { blob: { key: b.key, prefix: b.prefix, body: (await blob(b)).toString('base64') } } });
  const now = (await rpc('fb_restore', { p: {} })).counts, wrong = Object.keys(m.counts).filter((t) => m.counts[t] !== now[t]);
  if (wrong.length) return { ok: false, error: 'Not the same: ' + wrong.join(', '), kept };
  await rpc('fb_restore', { p: { finish: true } }); return { ok: true, day, counts: now, kept };
}

// For the copy the Google Sheet fetches every night. b: { state } | { table, after } | { blobs: [keys] } (as many as fit) | { stop: true or false }
export async function exportPart({ rpc, b }) {
  if (b.state) { const s = await rpc('fb_backup_state', { p_day: 'sheet' }); return { ok: true, tables: s.tables, blobs: s.blobs.map((x) => x.key) }; }
  if (b.table) return { ok: true, ...(await rpc('fb_backup_rows', { p_table: String(b.table), p_after: Number(b.after) || 0 })) };
  if (b.blobs) {
    const got = []; let size = 0;
    for (const key of b.blobs) {
      const x = await rpc('fb_backup_blob', { p_key: String(key) }), body = x && Buffer.from(x.body, 'base64');
      got.push(x ? { key, text: x.prefix === null ? body.toString() : x.prefix + body.toString('base64') } : { key, gone: true }); // gone: deleted a moment ago
      size += body ? body.length : 0; if (size > 3e6) break;
    }
    return { ok: true, blobs: got };
  }
  if ('stop' in b) { await rpc('fb_stop', { p_on: !!b.stop }); return { ok: true }; }
  return { ok: false, error: 'Unknown request' };
}
