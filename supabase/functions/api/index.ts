// FitBurrow's cloud server. Takes the same requests as the Google Sheet script, so the app only needs another address.
import { handleGet, handlePost, handleTimer, transact } from './core.js';
import { backup, exportPart, restore } from './backup.js';
import { limited } from './limits.js';
import { newKeys, sendAll } from './push.js';
import { stripeNews } from './pay.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, FROM = 'https://praveenmtomy.github.io/Personal-Coach/';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const MAX = 6_000_000; // the biggest thing the app sends is a 10-second clip, or a recipe with two photos
const auth = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
async function rpc(name: string, args: unknown = {}) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: auth, body: JSON.stringify(args) }), t = await r.text();
  if (!r.ok) throw new Error(`${name}: ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const db = { load: (p: unknown) => rpc('fb_load', { p }), save: (p: unknown) => rpc('fb_save', { p }), stats: () => rpc('fb_stats'), users: () => rpc('fb_users') };
// The private bucket for the nightly copies
const files = {
  async put(name: string, b: Uint8Array) { const r = await fetch(`${URL_}/storage/v1/object/backups/${name}`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }, body: b }); if (!r.ok) throw new Error(`put ${name}: ${r.status} ${(await r.text()).slice(0, 200)}`); await r.body?.cancel(); },
  async get(name: string) { const r = await fetch(`${URL_}/storage/v1/object/authenticated/backups/${name}`, { headers: auth, cache: 'no-store' }); if (!r.ok) throw new Error(`get ${name}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); },
  async del(names: string[]) { const r = await fetch(`${URL_}/storage/v1/object/backups`, { method: 'DELETE', headers: auth, body: JSON.stringify({ prefixes: names }) }); if (!r.ok) throw new Error('del: ' + r.status); await r.body?.cancel(); },
};
let secrets: Record<string, string> | null = null, read = 0;
async function getSecrets(fresh = false) {
  if (secrets && !fresh && Date.now() - read < 30000) return secrets; // read again every half minute: the move from the Sheet brings its own keys
  read = Date.now();
  let s = await rpc('fb_secrets');
  if (!s.PUSH_PUBLIC) { await rpc('fb_secrets_add', { p: await newKeys() }); s = await rpc('fb_secrets'); } // only adds what is missing
  return (secrets = s);
}
// A name for a group's live channel that only its members get. The channel itself only ever says "look again", never what was written
const live = (gid: string, s: Record<string, string>) => createHmac('sha256', s.LIVE).update(gid).digest('base64url').slice(0, 24);
const TELL: Record<string, string> = { chat: 'chat', photos: 'board', photo_reacts: 'board', photo_comments: 'board', cheers: 'board', plans: 'board', plan_replies: 'board', daily: 'board', recipes: 'board', groups: 'board', group_members: 'board', buddies: 'board', chal_days: 'board' };
// deno-lint-ignore no-explicit-any
async function after(out: any, body: any, s: Record<string, string>) {
  const jobs: Promise<unknown>[] = [];
  if (out.push?.length) jobs.push(sendAll(out.push, s, FROM).then((p: unknown) => rpc('fb_push_results', { p })));
  const g = body?.group ? String(body.group).trim().toLowerCase() : '', kinds = new Set((out.changed || []).map((c: { t: string }) => TELL[c.t]).filter(Boolean));
  const gids = g ? [g] : body?.action === 'photo_post' && Array.isArray(body.groups) ? body.groups.map(String) : [];
  if (kinds.size && gids.length && out.res?.ok) jobs.push(fetch(`${URL_}/realtime/v1/api/broadcast`, { method: 'POST', headers: auth, body: JSON.stringify({ messages: gids.flatMap((x: string) => [...kinds].map((k) => ({ topic: 'g:' + live(x, s), event: k, payload: {}, private: false }))) }) }).then(async (r) => { if (!r.ok) console.error('live', r.status, await r.text()); else await r.body?.cancel(); }));
  await Promise.allSettled(jobs);
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
// The one-time key for copying data in. Closed when there is none
const importKey = async (req: Request) => { const k = await rpc('fb_import_key'); return typeof k === 'string' && k.length >= 32 && same(req.headers.get('x-import') || '', k); };
// Who is asking, for the limits (Supabase puts the real address in x-forwarded-for itself; one a caller sends is replaced, checked 2026-12-30): the old Google address (it proves itself with the Sheet's key), or a hash of the address that changes every day
const whoIs = (req: Request, s: Record<string, string>) => (s.EXPORT && same(req.headers.get('x-export') || '', s.EXPORT) ? 'sheet' : createHmac('sha256', s.LIVE).update(new Date().toISOString().slice(0, 10) + (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()).digest('base64url').slice(0, 16));

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'Access-Control-Max-Age': '86400' } });
  try {
    const url = new URL(req.url), s = await getSecrets(/\/(timer|backup|import|export)$/.test(url.pathname)), moving = Date.now() - Number(s.MOVING || 0) < 15 * 60e3;
    if (url.pathname.endsWith('/export')) { // the Sheet's own nightly copy, with the key it made itself during the move
      if (!s.EXPORT || s.EXPORT.length < 40 || !same(req.headers.get('x-export') || '', s.EXPORT)) return json({ ok: false, error: 'Not allowed' }, 403);
      return json(await exportPart({ rpc, b: await req.json() }));
    }
    // "api" was the address of the test version. Once real data is here, a phone that still has the test must not write into it
    if (s.EXPORT && /^\/api(\/|$)/.test(url.pathname) && !/\/(timer|backup|restore|import)$/.test(url.pathname)) return json({ ok: false, error: 'This test is over. Please use the real FitBurrow. Thank you for helping!' });
    if (url.pathname.endsWith('/stripe')) { // Stripe tells us about a payment. Any answer but 200 and it tries again later
      if (req.method !== 'POST' || moving || s.STOPPED) return json({ ok: false }, 503);
      const text = await req.text(); if (text.length > 1_000_000) return json({ ok: false }, 413);
      const r = await stripeNews(text, req.headers.get('stripe-signature') || '', { db, secrets: s, from: s.APP_URL || FROM }, transact); return json({ ok: r.ok }, r.status);
    }
    if (s.STOPPED && !/\/(timer|backup|restore|import)$/.test(url.pathname)) return json({ ok: false, error: 'FitBurrow is moving. Please try again in a few minutes' });
    if (req.method === 'GET') return json(await handleGet(Object.fromEntries(url.searchParams), { db, secrets: s }));
    if (req.method !== 'POST') return json({ ok: false, error: 'Unknown request' }, 405);
    if (url.pathname.endsWith('/timer')) {
      if (!s.TIMER || !same(req.headers.get('x-timer') || '', s.TIMER)) return json({ ok: false, error: 'Not allowed' }, 403);
      if (moving || s.STOPPED) return json({ ok: true, waiting: true });
      const out = await handleTimer(url.searchParams.get('all') === '1', { db, secrets: s }); await after(out, null, s); return json({ ...out.res, sent: out.push.length });
    }
    if (url.pathname.endsWith('/backup')) {
      if (!s.TIMER || !same(req.headers.get('x-timer') || '', s.TIMER)) return json({ ok: false, error: 'Not allowed' }, 403);
      if (moving || s.STOPPED) return json({ ok: true, waiting: true });
      const out = await backup({ rpc, files }); console.log('backup', JSON.stringify(out)); return json(out);
    }
    if (url.pathname.endsWith('/restore')) { // same one-hour key as the import
      if (!await importKey(req)) return json({ ok: false, error: 'Not allowed' }, 403);
      const out = await restore({ rpc, files, day: url.searchParams.get('day') || '' }); console.log('restore', JSON.stringify(out)); return json(out);
    }
    if (url.pathname.endsWith('/import')) { // copying the Google Sheet across. Only while it is opened for an hour, with a one-time key (moveToCloud in the .gs)
      if (!await importKey(req)) return json({ ok: false, error: 'Not allowed' }, 403);
      const p = await req.json(); secrets = null; return json(await rpc('fb_import', { p }));
    }
    if (Number(req.headers.get('content-length') || 0) > MAX) return json({ ok: false, error: 'That is too big' }, 413);
    const text = await req.text(); if (text.length > MAX) return json({ ok: false, error: 'That is too big' }, 413);
    const body = JSON.parse(text), who = whoIs(req, s), out = await limited(body, text.length, (p_add: unknown, p_max: unknown) => rpc('fb_hit', { p_who: who, p_add, p_max }), (b: unknown) => handlePost(b, { db, secrets: s, from: s.APP_URL || FROM }), who === 'sheet');
    if (out.res?.ok && (body.action === 'group_board' || body.action === 'chat_list')) out.res.live = 'g:' + live(String(body.group).trim().toLowerCase(), s);
    // the channels of all my groups, for the red badge
    if (out.res?.ok && body.action === 'chat_unread') out.res.live = Object.fromEntries((out.seen.tables.group_members || []).filter((m: Record<string, string>) => m.person_id === String(body.person_id) && m.active === 'yes').map((m: Record<string, string>) => [m.group_id, 'g:' + live(m.group_id, s)]));
    // the answer goes out first; notifications follow
    // @ts-ignore EdgeRuntime is part of Supabase
    EdgeRuntime.waitUntil(after(out, body, s).catch((e: Error) => console.error('after', e.message)));
    return json(out.res);
  } catch (e) {
    console.error((e as Error).stack || e); // details stay in the server's log
    return json({ ok: false, error: /^Busy/.test((e as Error).message) ? (e as Error).message : 'Something went wrong. Try again' });
  }
});
