// Nightly copies of the whole database, and putting one back. files = the private bucket: put(name, bytes), get(name), del(names)
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { gunzipSync, gzipSync } from 'node:zlib';
const sha = (b) => createHash('sha256').update(b).digest('hex'), pack = (o) => gzipSync(Buffer.from(JSON.stringify(o))), unpack = (b) => JSON.parse(gunzipSync(b).toString());
const NAME = /^\d{4}-\d\d-\d\d(-before-\d+)?$/;
async function part(files, p) { const b = Buffer.from(await files.get(p.file)); if (sha(b) !== p.sha) throw new Error('damaged: ' + p.file); return unpack(b); }

// Photos the database only has the address of (see moveOut). blobs: { key: text or null }, as fb_load gives them; fills in the missing ones
export async function fillFiles({ rpc, files, blobs }) {
  const none = Object.keys(blobs || {}).filter((k) => blobs[k] === null); if (!none.length) return;
  for (const [key, f] of Object.entries(await rpc('fb_blob_files', { p_keys: none }))) { const b = Buffer.from(await files.get('blobs/' + f.sha)); if (sha(b) !== f.sha) throw new Error('damaged: ' + f.sha); blobs[key] = f.prefix + b.toString('base64'); }
}
// Once a photo is in a finished copy, and its file reads back the same, the database only keeps its address. That leaves the 500 MB for everything else
async function moveOut({ rpc, files, day, end }) {
  let n = 0;
  for (const { key, sha: s } of await rpc('fb_blobs_todo', { p_day: day })) { if (Date.now() > end) break; if (sha(Buffer.from(await files.get('blobs/' + s))) !== s) { console.error('damaged file, photo stays in the database', s); continue; } if (await rpc('fb_blob_moved', { p_key: key, p_sha: s })) n++; }
  return n;
}

// more: not finished within the time, the next call carries on (photos that are stored already are skipped)
export async function backup({ rpc, files, day = new Date().toISOString().slice(0, 10), ms = 80000 }) {
  const end = Date.now() + ms, st = await rpc('fb_backup_state', { p_day: day }); if (st.done) return { ok: true, day, already: true, moved: await moveOut({ rpc, files, day, end }) };
  const stored = new Set(st.blobs.filter((b) => b.have).map((b) => b.sha)), blobs = [], parts = [], counts = {}, lost = new Set();
  for (const { key } of st.blobs.filter((b) => !b.have)) {
    if (Date.now() > end) return { ok: true, day, more: true };
    const b = await rpc('fb_backup_blob', { p_key: key }); if (!b) continue; // deleted a moment ago
    if (b.body === null) { lost.add(key); console.error('photo file is gone', key.split(':')[0], b.sha); continue; } // must never stop the copy of everything else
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
  for (const b of (await rpc('fb_backup_state', { p_day: day })).blobs) { if (lost.has(b.key)) continue; if (!stored.has(b.sha)) return { ok: true, day, more: true }; blobs.push({ key: b.key, prefix: b.prefix, sha: b.sha }); }
  counts.blobs = blobs.length;
  for (const p of parts) if ((await part(files, p)).length !== p.rows) throw new Error('not complete: ' + p.file); // read back before it counts as a copy
  await files.put(`${day}/manifest.json.gz`, pack({ v: 1, day, at: new Date().toISOString(), counts, parts, blobs }));
  await rpc('fb_backup_done', { p_day: day, p_counts: counts, p_shas: [...new Set(blobs.map((b) => b.sha))] });
  const old = await rpc('fb_backup_old'); if (old.length) await files.del(old);
  return { ok: true, day, counts, cleared: old.length, moved: await moveOut({ rpc, files, day, end }), ...(lost.size ? { lost: lost.size } : {}) };
}

// Replaces everything with the copy of that day. Everything in the copy is checked first, and what is there now is copied too.
export async function restore({ rpc, files, day }) {
  if (!NAME.test(day || '')) throw new Error('Which day?');
  const m = unpack(Buffer.from(await files.get(`${day}/manifest.json.gz`))), pre = await rpc('fb_restore', { p: {} }), blob = async (b) => { const body = Buffer.from(await files.get('blobs/' + b.sha)); if (sha(body) !== b.sha) throw new Error('damaged: ' + b.sha); return body; };
  for (const p of m.parts) await part(files, p); for (const b of m.blobs) if (b.prefix === null) await blob(b); // sign-in backups are text and go back into the database
  const photos = m.blobs.filter((b) => b.prefix !== null), gone = photos.length ? await rpc('fb_files_missing', { p_shas: photos.map((b) => b.sha) }) : []; if (gone.length) throw new Error('damaged: ' + gone.length + ' photos are missing'); // each was checked when it was stored
  let kept = null; if (Object.values(pre.counts).some(Boolean)) { kept = `${new Date().toISOString().slice(0, 10)}-before-${Date.now()}`; const k = await backup({ rpc, files, day: kept }); if (!k.ok || k.more) throw new Error('Could not copy what is there now. Nothing was changed'); }
  await rpc('fb_import', { p: { start: true } });
  for (const p of m.parts) { const rows = await part(files, p); for (let i = 0; i < rows.length; i += 500) await rpc('fb_import', { p: { table: p.t, rows: rows.slice(i, i + 500) } }); }
  for (const b of m.blobs) await rpc('fb_restore', { p: { blob: b.prefix === null ? { key: b.key, prefix: null, body: (await blob(b)).toString('base64') } : { key: b.key, prefix: b.prefix, sha: b.sha } } });
  const now = (await rpc('fb_restore', { p: {} })).counts, wrong = Object.keys(m.counts).filter((t) => m.counts[t] !== now[t]);
  if (wrong.length) return { ok: false, error: 'Not the same: ' + wrong.join(', '), kept };
  await rpc('fb_restore', { p: { finish: true } }); return { ok: true, day, counts: now, kept };
}

// For the copy the Google Sheet fetches every night. b: { state } | { table, after } | { blobs: [keys] } (as many as fit) | { stop: true or false }
// Photo diaries are left out: they only grow, and the whole lot would cross the line every night
export async function exportPart({ rpc, files, b }) {
  if (b.state) { const s = await rpc('fb_backup_state', { p_day: 'sheet' }); return { ok: true, tables: s.tables, blobs: s.blobs.map((x) => x.key).filter((k) => !k.startsWith('diary:')) }; }
  if (b.table) return { ok: true, ...(await rpc('fb_backup_rows', { p_table: String(b.table), p_after: Number(b.after) || 0 })) };
  if (b.blobs) {
    const got = []; let size = 0;
    for (const key of b.blobs) {
      const x = await rpc('fb_backup_blob', { p_key: String(key) }), body = x && (x.body === null ? Buffer.from(await files.get('blobs/' + x.sha)) : Buffer.from(x.body, 'base64'));
      got.push(x ? { key, text: x.prefix === null ? body.toString() : x.prefix + body.toString('base64') } : { key, gone: true }); // gone: deleted a moment ago
      size += body ? body.length : 0; if (size > 3e6) break;
    }
    return { ok: true, blobs: got };
  }
  if ('stop' in b) { await rpc('fb_stop', { p_on: !!b.stop }); return { ok: true }; }
  return { ok: false, error: 'Unknown request' };
}
