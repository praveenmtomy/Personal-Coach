// The nightly copy and putting it back, on a test database: node tools/cloud/backup.test.mjs   (DB and PG_FROM as in parity.test.mjs; run that one first)
import assert from 'node:assert'; import { createRequire } from 'node:module';
import { backup, restore } from '../../supabase/functions/api/backup.js';
const pg = createRequire(process.env.PG_FROM || import.meta.url)('postgres'), sql = (pg.default || pg)(process.env.DB, { onnotice() {} });
const rpc = async (n, a = {}) => { const k = Object.keys(a), v = k.map((x) => (typeof a[x] === 'object' && a[x] !== null ? sql.json(a[x]) : a[x])); return (await sql.unsafe(`select public.${n}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) r`, v))[0].r; };
const store = new Map(), files = { async put(n, b) { store.set(n, Buffer.from(b)); await sql`insert into storage.objects (bucket_id, name, metadata) values ('backups', ${n}, ${sql.json({ size: b.length })}) on conflict (bucket_id, name) do nothing`; }, async get(n) { if (!store.has(n)) throw new Error('get ' + n); return store.get(n); }, async del(ns) { for (const n of ns) { store.delete(n); await sql`delete from storage.objects where name = ${n}`; } } };
const dump = async () => { const o = {}; for (const { t } of await sql`select tablename t from pg_tables where schemaname = 'fb' and tablename <> 'props' order by 1`) o[t] = (await sql.unsafe(t === 'blobs' ? `select key, prefix, encode(sha256(body), 'hex') h from fb.blobs order by key` : `select (to_jsonb(x) - 'seq' - 'rev') j from fb.${t} x order by seq`)).map((r) => ({ ...r })); return o; };
const open = () => sql`insert into fb.props values ('import_key', ${'k'.repeat(40)}), ('import_until', ${String(Date.now() + 36e5)}) on conflict (key) do update set value = excluded.value`;
// a few people and photos to copy
for (let i = 0; i < 5; i++) { await sql`insert into fb.group_members (id, group_id, person_id, display_name) values (${'m' + i}, 'g', ${'p' + i}, ${'Name ' + i}) on conflict (id) do nothing`; await sql`insert into fb.chat (id, group_id, person_id, text) values (${'c' + i}, 'g', 'p1', ${'Hello 🐨 ' + i}) on conflict (id) do nothing`; await sql`insert into fb.blobs (key, prefix, body) values (${'photo:s' + i}, '', ${'pretend ' + (i % 3)}) on conflict (key) do nothing`; }
const before = await dump(); assert(before.group_members.length > 3 && before.blobs.length > 1); const a = await backup({ rpc, files, day: '2026-01-01' }); assert(a.ok && a.counts.chat === before.chat.length); const puts = store.size;
assert.equal((await backup({ rpc, files, day: '2026-01-01' })).already, true);
await backup({ rpc, files, day: '2026-01-02' }); assert.equal([...store.keys()].filter((k) => k.startsWith('blobs/')).length, new Set(before.blobs.map((b) => b.h)).size, 'photos stored once'); assert(store.size > puts);
assert.equal((await backup({ rpc, files, day: '2026-01-03', ms: -1 })).more, true); // out of time: not counted as a copy
await assert.rejects(restore({ rpc, files, day: '2026-01-01' }), /closed/); assert.deepEqual(await dump(), before);
// something goes badly wrong, then the copy goes back
await sql`delete from fb.chat`; await sql`update fb.group_members set display_name = 'oops'`; await sql`delete from fb.blobs`; await open();
const f = '2026-01-01/chat-0000.json.gz', good = store.get(f), broken = await dump(); store.set(f, Buffer.from('rubbish')); await assert.rejects(restore({ rpc, files, day: '2026-01-01' }), /damaged/); assert.deepEqual(await dump(), broken, 'a damaged copy must change nothing'); store.set(f, good);
await assert.rejects(restore({ rpc, files, day: '../x' }), /Which day/); const r = await restore({ rpc, files, day: '2026-01-01' }); assert(r.ok, r.error); assert.deepEqual(await dump(), before); await assert.rejects(restore({ rpc, files, day: '2026-01-01' }), /closed/);
assert(r.kept); await open(); await restore({ rpc, files, day: r.kept }); assert.deepEqual(await dump(), broken); await open(); await restore({ rpc, files, day: '2026-01-01' }); assert.deepEqual(await dump(), before); // even a restore can be undone
// clearing out: 14 kept, and photos no copy needs
await sql`insert into fb.blobs (key, prefix, body) values ('photo:gone', '', 'only once')`; await backup({ rpc, files, day: '2026-02-01' }); await sql`delete from fb.blobs where key = 'photo:gone'`; const n = [...store.keys()].filter((k) => k.startsWith('blobs/')).length;
await sql`update storage.objects set created_at = now() - interval '1 day'`; await sql`update fb_ops.backups set at = now() - interval '60 days'`; for (let i = 1; i <= 14; i++) await backup({ rpc, files, day: '2026-03-' + String(i).padStart(2, '0') });
assert.equal((await sql`select count(*)::int n from fb_ops.backups`)[0].n, 14); assert(!store.has('2026-01-01/manifest.json.gz') && store.has('2026-03-01/manifest.json.gz')); assert([...store.keys()].filter((k) => k.startsWith('blobs/')).length < n);
await open(); assert((await restore({ rpc, files, day: '2026-03-14' })).ok); assert.deepEqual(await dump(), before);
console.log('backup OK: copied, checked, put back the same, undone, and old copies cleared;', Object.values(a.counts).reduce((x, y) => x + y, 0), 'rows'); await sql.end();
