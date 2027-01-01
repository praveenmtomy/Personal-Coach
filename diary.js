// Photo diary: one photo per workout, kept until the person deletes it. Every photo is on this phone, and with a sign-in also online (the server's diary_ actions).
// It has a database of its own on the phone, so the big pictures never slow down the log or its backup.
import * as db from './db.js';
import * as account from './account.js';
import { diaryCall } from './sync.js';

let dbp;
const open = () => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open('fitburrow-photos', 1);
  // meta: { key, date, v, state, thumb, at }. state: new = not online yet, ok = online too, far = online, not on this phone yet, gone = deleted here, still to be deleted online
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'key' }); r.result.createObjectStore('img'); };
  r.onsuccess = () => { const d = r.result; d.onclose = () => { dbp = null; }; d.onversionchange = () => { d.close(); dbp = null; }; res(d); };
  r.onerror = r.onblocked = () => { dbp = null; rej(r.error || new Error('Storage is busy')); };
}));
const once = async (stores, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(stores, mode), q = fn(...stores.map((s) => t.objectStore(s))); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error || new Error('Could not save on this phone')); }); };
const tx = (...a) => once(...a).catch((e) => { if (e?.name === 'QuotaExceededError') throw new Error('This phone is full'); dbp = null; return once(...a); }); // iPhone sometimes drops the connection
const meta = (key) => tx(['meta'], 'readonly', (m) => m.get(key));
const setMeta = (x) => tx(['meta'], 'readwrite', (m) => m.put(x));
const drop = (key) => tx(['meta', 'img'], 'readwrite', (m, i) => { i.delete(key); m.delete(key); });

export const newKey = () => (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 36);
export const sessionKey = (id) => ('s-' + id).replace(/[^A-Za-z0-9-]/g, '').slice(0, 60); // a workout from the plan has an id of its own already
// Photos newest first, without the big pictures
export const list = async () => ((await tx(['meta'], 'readonly', (m) => m.getAll())) || []).filter((x) => x.state !== 'gone').sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
export const safe = (x) => x.state === 'ok' || x.state === 'far';
export async function save(key, date, image, thumb) {
  const at = Date.now();
  await tx(['meta', 'img'], 'readwrite', (m, i) => { i.put(image, key); m.put({ key, date, thumb, state: 'new', v: '', at }); });
  sync().catch(() => {});
}
export async function remove(key) {
  const x = await meta(key); if (!x) return;
  if (x.state === 'new' && !x.sent) await drop(key); else await tx(['meta', 'img'], 'readwrite', (m, i) => { i.delete(key); m.put({ ...x, state: 'gone', thumb: '', at: Date.now() }); });
  sync().catch(() => {});
}
// The picture itself; fetched once on a new phone, then kept here. makeThumb(image) makes the small one
export async function image(key, makeThumb) {
  const have = await tx(['img'], 'readonly', (i) => i.get(key)); if (have) return have;
  const x = await meta(key), j = await diaryCall('diary_get', { key });
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(j.image)) throw new Error('That photo can\'t be shown');
  const thumb = await makeThumb(j.image), now = await meta(key);
  if (x && now && now.at === x.at && now.state === 'far') await tx(['meta', 'img'], 'readwrite', (m, i) => { i.put(j.image, key); m.put({ ...now, thumb, v: j.v, state: 'ok' }); });
  return j.image;
}

// What has to change on this phone, given what is online. Kept apart so it can be tested
export function plan(here, online) {
  const by = Object.fromEntries(here.map((x) => [x.key, x])), there = Object.fromEntries(online.map((x) => [x.key, x])), out = [];
  for (const o of online) { const x = by[o.key]; if (!x) { if (o.v) out.push(['far', o]); } else if (safe(x) && !o.v) out.push(['drop', o]); else if (safe(x) && o.v !== x.v) out.push(['far', o]); }
  for (const x of here) if (x.state === 'ok' && !there[x.key]) out.push(['again', x]); // the server has never heard of it: this phone's copy goes up again
    else if (x.state === 'far' && !there[x.key]) out.push(['drop', x]);
  return out;
}
let busy = null, more = false; export let problem = '';
let told = () => {}; export const onChange = (fn) => { told = fn; };
// One at a time; a photo added in the middle gets its own round after it
export function sync() {
  if (busy) { more = true; return busy; }
  return (busy = run().finally(() => { busy = null; if (more) { more = false; sync().catch(() => {}); } }));
}
async function run() {
  if (!account.enabled() || !navigator.onLine) return;
  const a = await account.get(); if (!a || a.stale) return; // without a sign-in nobody could get them back, so they stay on the phone
  let changed = false; const was = problem; problem = '';
  try {
    const all = async () => (await tx(['meta'], 'readonly', (m) => m.getAll())) || [];
    const send = async () => {
      for (const x of (await all()).sort((p, q) => p.at - q.at)) {
        if (x.state === 'gone') { await diaryCall('diary_off', { key: x.key }); if ((await meta(x.key))?.at === x.at) await drop(x.key); }
        if (x.state !== 'new') continue;
        const img = await tx(['img'], 'readonly', (i) => i.get(x.key)); if (!img) { await drop(x.key); continue; }
        await setMeta({ ...x, sent: true }); // from here it may be online, whatever answer comes back
        const j = await diaryCall('diary_add', { key: x.key, date: x.date, image: img }), now = await meta(x.key);
        if (now?.at === x.at && now.state === 'new') { await setMeta({ ...x, sent: undefined, state: 'ok', v: j.v }); changed = true; }
      }
    };
    await send(); let again = false;
    const online = (await diaryCall('diary_list')).photos;
    for (const [what, o] of plan(await all(), online)) {
      changed = true;
      if (what === 'drop') await drop(o.key);
      else if (what === 'again') { again = true; await setMeta({ ...(await meta(o.key)), state: 'new' }); }
      else await tx(['meta', 'img'], 'readwrite', (m, i) => { i.delete(o.key); m.put({ key: o.key, date: o.date, v: o.v, state: 'far', thumb: '', at: Date.now() }); });
    }
    if (again) await send();
    await db.put('kv', Date.now(), 'diaryAt').catch(() => {});
  } catch (e) { problem = navigator.onLine ? e.message : ''; if (problem === 'Unknown action') problem = ''; throw e; } finally { if (changed || was !== problem) told(); }
}
// Opening the app: send what is waiting, and look for changes from another phone now and then
export async function start() {
  addEventListener('online', () => sync().catch(() => {}));
  const waiting = (await tx(['meta'], 'readonly', (m) => m.getAll()) || []).some((x) => x.state === 'new' || x.state === 'gone'), at = (await db.get('kv', 'diaryAt').catch(() => null)) || 0;
  if (waiting || Date.now() - at > 6 * 36e5) await sync();
}
export const wipe = () => tx(['meta', 'img'], 'readwrite', (m, i) => { m.clear(); i.clear(); });

/* ----- what it looks like ----- */
// "12 weeks apart"
export function apart(a, b) {
  const n = Math.round(Math.abs(Date.parse(b) - Date.parse(a)) / 864e5), say = (x, w) => `${x} ${w}${x === 1 ? '' : 's'} apart`;
  return n === 0 ? 'Same day' : n < 14 ? say(n, 'day') : n < 84 ? say(Math.round(n / 7), 'week') : n < 700 ? say(Math.round(n / 30.44), 'month') : say(Math.round(n / 365.25), 'year');
}
// By day, newest photo of a day first
export const byDay = (photos) => photos.reduce((o, x) => { (o[x.date] ??= []).push(x); return o; }, {});
