// Runs the same made-up people through the Google version and the cloud version and compares every answer.
//   DB=postgres://... node tools/cloud/parity.test.mjs      (an empty test database with supabase/migrations applied; needs the npm package "postgres")
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert'; import { createRequire } from 'node:module';
import { handlePost, handleGet, handleTimer } from '../../supabase/functions/api/core.js';
const pg = createRequire(process.env.PG_FROM || import.meta.url)('postgres'), postgres = pg.default || pg, sql = postgres(process.env.DB, { onnotice() {} });
const db = { load: async (p) => (await sql`select public.fb_load(${sql.json(p)}) r`)[0].r, save: async (p) => (await sql`select public.fb_save(${sql.json(p)}) r`)[0].r, stats: async () => (await sql`select public.fb_stats() r`)[0].r };
let clock = Date.parse('2027-03-01T12:00:00Z'), req = 0, count = 0;
class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const math = Object.create(Math, { random: { value: () => 0.5 } }), id = (n) => { const h = crypto.createHash('md5').update(req + ':' + n).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; };
const secrets = { PEPPER: 'pepper', PUSH_PUBLIC: 'B'.repeat(87), PUSH_PRIVATE: 'x' }, opts = { db, secrets, Date: Clock, Math: math, uuid: id };
// ---- the Google version, with a pretend Sheet
const tabs = {}, props = { ...secrets }; let un = 0, cur = []; const strip = (v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v);
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.map(strip)); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = strip(v); }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = strip(x); }); }); } }; } });
const fmt = (d, tz, f) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'GMT'; } /* like Google does */ const o = { timeZone: tz, hourCycle: 'h23' }; return f === 'yyyy-MM-dd' ? new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d) : f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { ...o, hour: 'numeric' }).format(d)) : new Intl.DateTimeFormat('en-GB', { ...o, hour: '2-digit', minute: '2-digit' }).format(d); };
const ctx = vm.createContext({ console, Date: Clock, Math: math, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) }, ScriptApp: { getProjectTriggers: () => [{ getHandlerFunction: () => 'pushReminders' }] },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => id(un++), computeDigest: (_, s) => [...crypto.createHash('sha256').update(typeof s === 'string' ? s : Buffer.from(s.map((x) => x & 255))).digest()].map((x) => (x > 127 ? x - 256 : x)),
    base64Encode: (a) => Buffer.from(a.map((x) => x & 255)).toString('base64'), base64EncodeWebSafe: (a) => Buffer.from(a.map((x) => x & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'), base64DecodeWebSafe: (s) => [...Buffer.from(s, 'base64url')], newBlob: (s) => ({ getBytes: () => [...Buffer.from(s)] }), formatDate: fmt } });
vm.runInContext(fs.readFileSync(new URL('../../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext('pushFlush = () => { __q.push(...PUSH_QUEUE.map((x) => ({ to: x.sub.id, msg: x.msg, ttl: x.ttl }))); PUSH_QUEUE = []; }; reportMail = () => {}', Object.assign(ctx, { __q: cur }));
const plainJson = (v) => JSON.parse(JSON.stringify(v ?? null)), order = (l) => l.map((x) => JSON.stringify(x)).sort();
// ---- both at once
const both = async (body) => {
  req++; un = 0; cur.length = 0; count++;
  const a = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } })), pa = plainJson(cur);
  const r = await handlePost(structuredClone(body), opts), b = plainJson(r.res), pb = plainJson(r.push.map((x) => ({ to: x.sub.id, msg: x.msg, ttl: x.ttl })));
  const label = `${body.action || 'records'} (step ${count})`;
  assert.deepEqual(b, a, label); assert.deepEqual(order(pb), order(pa), label + ' notifications'); clock += 1000; return b;
};
const timer = async (all = true) => {
  req++; un = 0; cur.length = 0; count++; delete props.MISS_AT_; const fn = all ? 'pushMorning' : 'pushReminders'; ctx[fn](); if (all) { ctx.cleanPhotos(); ctx.cleanChat(); }
  const pa = plainJson(cur), r = await handleTimer(all, opts); assert.deepEqual(r.res.errors, []);
  assert.deepEqual(order(plainJson(r.push.map((x) => ({ to: x.sub.id, msg: x.msg, ttl: x.ttl })))), order(pa), 'timer step ' + count); clock += 1000; return r;
};
const call = async (action, person_id, o = {}) => { const r = await both({ action, person_id, ...o }); assert(r.ok, action + ': ' + r.error); return r; };
const today = (n = 0) => new Date(clock + n * 864e5).toISOString().slice(0, 10), later = (d) => { clock += d * 864e5; };
const people = ['maya', 'priya', 'jon', 'sam', 'zed', 'ana'].map((n) => n + '-0000-0000'), [maya, priya, jon, sam, zed, ana] = people;
const jpg = 'data:image/jpeg;base64,' + Buffer.from('pretend photo').toString('base64'), clip = 'data:video/mp4;base64,' + Buffer.from('pretend clip').toString('base64');
const active = (p, n = 0, o = {}) => both({ type: 'days', row: { id: p + ':' + today(n), person_id: p, date: today(n), workout: 'yes', activity: '', ...o } });
const sub = (p) => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + p, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }; };
const look = async (g) => { for (const p of people) { await both({ action: 'group_board', person_id: p, group: g, today: today(), tz: p === priya ? 'Asia/Kolkata' : 'Australia/Sydney' }); await both({ action: 'group_inbox', person_id: p }); await both({ action: 'chat_unread', person_id: p, seen: {} }); await both({ action: 'chat_list', person_id: p, group: g }); await both({ action: 'recipe_list', person_id: p, group: g }); } };

// sign-in, wrong PINs, a taken name, backups, a new name
await both({ action: 'signup', user: 'Maya', pin_hash: 'h1', person_id: maya }); await both({ action: 'signup', user: 'maya', pin_hash: 'h2', person_id: jon }); await both({ action: 'signup', user: 'x', pin_hash: 'h', person_id: jon });
await both({ action: 'backup', person_id: maya, pin_hash: 'h1', data: { profile: { name: 'Maya é 🐾', note: "'quoted" }, big: 'x'.repeat(100000) } });
let r = await both({ action: 'signin', user: ' MAYA ', pin_hash: 'h1' }); assert.equal(r.backup.profile.name, 'Maya é 🐾');
for (let i = 0; i < 6; i++) await both({ action: 'signin', user: 'maya', pin_hash: 'bad' }); await both({ action: 'signin', user: 'maya', pin_hash: 'h1' }); clock += 16 * 60e3; assert((await both({ action: 'signin', user: 'maya', pin_hash: 'h1' })).ok);
await both({ action: 'signup', user: 'maya two', pin_hash: 'h1', person_id: maya }); await both({ action: 'signup', user: 'maya two', old_hash: 'h1', pin_hash: 'h1', person_id: maya }); await both({ action: 'signin', user: 'maya', pin_hash: 'h1' });
await both({ action: 'signin', user: 'nobody', pin_hash: 'h' }); await both({ action: 'nonsense' });
// groups
const g = (await call('group_create', maya, { name: '=Our <family>', display_name: '-Maya', avatar: 'e:🦁' })).group.id, h = (await call('group_create', zed, { name: 'Others', display_name: 'Zed' })).group.id;
for (const [p, n] of [[priya, 'Priya'], [jon, "'Jon"], [sam, 'Sam'], [ana, 'Ana']]) await call('group_join', p, { group: ' ' + g.toUpperCase() + ' ', display_name: n }); await call('group_join', jon, { group: h, display_name: 'Jon' });
await both({ action: 'group_join', person_id: zed, group: 'nope', display_name: 'Z' }); await both({ action: 'group_board', person_id: zed, group: g }); await both({ action: 'group_mine', person_id: jon }); await both({ action: 'group_mine', person_id: 'x' });
await call('set_avatar', priya, { avatar: jpg }); await call('set_avatar', jon, { avatar: '' });
for (const p of [maya, priya, jon, sam]) await call('webpush_on', p, { sub: sub(p), tz: p === priya ? 'Asia/Kolkata' : 'Australia/Sydney', quiet: p === jon, hello: true }); await both({ action: 'webpush_on', person_id: ana, sub: { endpoint: 'https://evil.example/x' } });
// days, health, private records, and tables that phones may not write directly
await both([...Array(20)].map((_, i) => ({ type: 'days', row: { id: maya + ':' + today(-i * 2), person_id: maya, date: today(-i * 2), workout: i % 2 ? 'yes' : '', activity: i % 3 ? 'Walk' : '' } })));
await active(priya); await active(priya, 0, { workout: '', activity: '=Swim' }); await active(jon, -1); await active(sam, -4);
await both({ type: 'health', row: { person_id: ana, date: today() + 'T10:00', steps: '8123.4', exercise_min: 41, workouts: 1 } }); await both({ type: 'health', row: { person_id: ana, date: today(-1), steps: '', exercise_min: 'x' } });
await both([{ type: 'people', row: { id: maya, name: 'Maya', age: 40, goal: '-5 kg' } }, { type: 'workouts', row: { id: maya + ':1', person_id: maya, name: 'Maya', exercises: { a: 1 } } }, { type: 'body', row: { id: maya + ':b', person_id: maya, weight_kg: 70.5 } }, { type: 'chat', row: { id: 'x', group_id: g, text: 'no' } }, { type: 'nope', row: { id: 1 } }]);
await look(g);
// chat, photos, reactions, comments
for (const [p, t] of [[maya, 'Hello <all>'], [jon, '=1+1'], [priya, "'quote"], [zed, 'let me in'], [sam, ' ']]) await both({ action: 'chat_send', person_id: p, group: g, text: t }); await call('chat_send', sam, { group: g, text: '', media: clip }); await call('chat_send', sam, { group: g, text: 'pic', media: jpg }); await both({ action: 'chat_send', person_id: sam, group: g, media: 'data:text/html;base64,aa' });
let msgs = (await call('chat_list', maya, { group: g })).messages; for (const m of msgs) await both({ action: 'chat_photo', person_id: maya, group: g, key: m.key });
assert.equal((await call('chat_photo', maya, { group: g, key: msgs.find((m) => m.media === 'video').key })).media, clip);
// answering one message, emojis on a chat photo
{ const key = (t) => msgs.find((m) => m.text === t).key, list = async (p) => (await call('chat_list', p, { group: g })).messages, last = async (p) => (await list(p)).at(-1), pic = key('pic');
  await call('chat_send', maya, { group: g, text: 'Me too', reply: key('=1+1') }); assert.deepEqual((await last(jon)).re, { key: key('=1+1'), name: (await list(maya)).find((m) => m.text === '=1+1').name, mine: true, text: '=1+1', media: '' });
  await call('chat_send', jon, { group: g, text: 'Lovely', reply: pic }); assert.equal((await last(maya)).re.media, 'photo');
  await call('chat_send', jon, { group: h, text: 'over here', reply: pic }); assert.deepEqual((await call('chat_list', jon, { group: h })).messages.at(-1).re, { gone: true }, 'nothing from another group'); await call('chat_delete', jon, { group: h, key: (await call('chat_list', jon, { group: h })).messages.at(-1).key });
  for (const [p, e, on] of [[maya, '👍', true], [maya, '👍', true], [jon, '👍', true], [jon, '❤️', true], [jon, '❤️', false], [priya, '🍕', true], [zed, '👍', true]]) await both({ action: 'chat_react', person_id: p, group: g, key: pic, emoji: e, on });
  const m = (await list(maya)).find((x) => x.key === pic); assert.deepEqual([m.reacts, m.did], [{ '👍': 2 }, ['👍']]); await call('chat_react', maya, { group: g, key: key('=1+1'), emoji: '👍', on: true }); assert.deepEqual((await list(jon)).find((x) => x.key === key('=1+1')).reacts, { '👍': 1 }, 'plain words too'); assert.equal((await both({ action: 'chat_react', person_id: maya, group: g, key: 'nope', emoji: '👍', on: true })).ok, false); }
await both({ action: 'chat_delete', person_id: maya, group: g, key: msgs[1].key }); await call('chat_delete', maya, { group: g, key: msgs[0].key });
const ph = (await call('photo_post', priya, { groups: [g, h, 'x'], image: jpg, caption: '@lunch', meal: true, recipe: { title: 'Dal', how: 'Cook\nslowly', how_image: jpg, thumb: jpg } })).photo, ph2 = (await call('photo_post', jon, { groups: [g, h], image: jpg, caption: 'gym' })).photo;
{ // the same photo in the chat: one set of emojis, and only for the person who shared it
  await call('chat_send', priya, { group: g, text: 'twin', media: jpg, photo: ph }); await call('chat_send', jon, { group: g, text: 'not mine', media: jpg, photo: ph }); const ms = (await call('chat_list', maya, { group: g })).messages, k = (t) => ms.find((m) => m.text === t).key;
  await call('chat_react', maya, { group: g, key: k('twin'), emoji: '👍', on: true }); await call('photo_react', jon, { group: g, photo: ph, emoji: '👍' }); await call('chat_react', maya, { group: g, key: k('not mine'), emoji: '😂', on: true });
  assert.deepEqual((await call('photo_get', maya, { group: g, photo: ph })).reacts, { '👍': 2 }); assert.deepEqual((await call('chat_list', maya, { group: g })).messages.find((m) => m.text === 'twin').reacts, { '👍': 2 });
  await call('chat_delete', jon, { group: g, key: k('not mine') }); }
for (const p of people) { await both({ action: 'photo_react', person_id: p, group: g, photo: ph, emoji: '🔥' }); await both({ action: 'photo_comment', person_id: p, group: g, photo: ph2, text: 'Nice ' + p[0] }); await both({ action: 'photo_get', person_id: p, photo: ph, group: g }); await both({ action: 'photo_get', person_id: p, photo: ph2, group: p === zed ? h : g }); }
await both({ action: 'photo_react', person_id: jon, group: g, photo: ph, emoji: '🔥' }); await both({ action: 'photo_delete', person_id: maya, photo: ph2 }); for (let i = 0; i < 3; i++) await both({ action: 'photo_post', person_id: jon, groups: [g], image: jpg });
await look(g); await look(h);
// recipes
const rec = (await call('recipe_list', maya, { group: g })).recipes[0].id; await call('recipe_get', maya, { group: g, recipe: rec }); await call('recipe_love', maya, { group: g, recipe: rec, on: true }); await both({ action: 'recipe_save', person_id: maya, group: g, recipe: rec, title: 'Mine' });
await call('recipe_save', priya, { group: g, recipe: rec, title: 'Dal 2', how: '-stir', image: jpg, how_image: '' }); const rec2 = (await call('recipe_save', sam, { group: g, title: 'Toast', how: 'x' })).id; await both({ action: 'recipe_off', person_id: jon, group: g, recipe: rec2 }); await call('recipe_off', maya, { group: g, recipe: rec2 });
await both({ action: 'recipe_save', person_id: maya, group: g, photo: ph, title: 'Dal' }); await call('recipe_get', priya, { group: g, recipe: rec });
// high-fives, hellos, challenges, plans, question of the day
for (const p of people) { await both({ action: 'group_cheer', person_id: p, group: g, member: 'p2', kind: 'cheer', note: '+1 <b>', today: today() }); await both({ action: 'group_cheer', person_id: p, group: g, member: 'p4', kind: 'nudge' }); }
await both({ action: 'group_edit', person_id: jon, group: g, name: 'Mine' }); await call('group_edit', maya, { group: g, name: 'Family', challenge: { title: 'March', kind: 'days', target: 40, start: today(-5), end: today(20) } }); await look(g);
await call('group_edit', maya, { group: g, challenge: { title: 'Walks', kind: 'custom', target: 40, start: today(-5), end: today(20), rule: { what: 'Walk', by: 'km', amt: 5, per: 4, weeks: 4 } } });
const cid = (await call('chat_unread', jon, { breaks: [] })).chals[g].cid; await call('chal_mark', jon, { group: g, cid, days: [today(), today(-1), 'x', today(9)] }); await both({ action: 'chal_mark', person_id: sam, group: g, cid: 'old', days: [] });
const plan = (await call('plan_add', maya, { group: g, what: 'walk', place: '-park', at: clock + 864e5, off: 660, text: 'Walk?' })).plan; for (const p of [priya, jon, sam, zed]) await both({ action: 'plan_reply', person_id: p, group: g, plan, yes: p !== jon }); await call('plan_reply', priya, { group: g, plan, yes: false }); await both({ action: 'plan_off', person_id: jon, group: g, plan });
for (const p of people) await both({ action: 'daily_answer', person_id: p, group: g, q: 'walk', pick: p === jon ? 'c' : 'a', today: today(p === priya ? 1 : 0) }); await look(g);
// buddy weeks, reminders, breaks
await call('buddy_ask', maya, { group: g, member: 'p2', dare: 'dance' }); await both({ action: 'buddy_ask', person_id: maya, group: g, member: 'p3' }); await look(g); let bud = (await call('group_inbox', priya)).buddies[0].id;
await call('buddy_reply', priya, { buddy: bud, yes: true }); await call('buddy_say', priya, { buddy: bud, note: 'Go!' }); await both({ action: 'buddy_ask', person_id: jon, group: g, member: 'p1' }); await call('buddy_ask', jon, { group: g, member: 'p4' }); await call('buddy_ask', sam, { group: g, member: 'p3' }); await look(g);
await call('remind_set', maya, { days: [0, 1, 2, 3, 4, 5, 6], at: 7 * 60, tz: 'Australia/Sydney' }); await call('remind_set', jon, { days: [2], at: 420, tz: 'Bogus/Zone', breaks: [{ from: today(), until: today(2) }] }); await both({ action: 'remind_set', person_id: sam, days: [], at: 1 });
for (let i = 0; i < 60; i++) { await timer(i % 6 === 0); clock += 29 * 60e3; } await call('chat_send', maya, { group: g, text: 'late one' }); await look(g);
for (let d = 0; d < 9; d++) { await active(maya); if (d % 2) await active(priya); await active(ana); for (let i = 0; i < 6; i++) { await timer(); clock += 4 * 36e5; } await both({ action: 'group_inbox', person_id: ana }); await both({ action: 'group_inbox', person_id: maya }); } await look(g);
for (const p of people) { const a = (await both({ action: 'group_inbox', person_id: p })).asks; if (a?.[0]) await call('ask_reply', p, { ask: a[0].id, hi: true, today: today() }); } await call('buddy_done', maya, { buddy: bud }); await look(g);
// reports and blocks
await call('chat_send', sam, { group: g, text: 'something rude', media: jpg }); msgs = (await call('chat_list', maya, { group: g })).messages; const rude = msgs.at(-1).key;
await both({ action: 'report_send', person_id: maya, group: g, kind: 'chat', item: rude }); await call('chat_send', jon, { group: g, text: 'Not nice', reply: rude }); await call('report_send', maya, { group: g, kind: 'chat', item: rude, reason: 'rude' }); assert.deepEqual((await call('chat_list', maya, { group: g })).messages.at(-1).re, { gone: true }, 'a reported message is not quoted'); assert.equal((await call('chat_list', jon, { group: g })).messages.at(-1).re.text, 'something rude'); await call('report_send', priya, { group: g, kind: 'person', item: 'p4', reason: 'spam', block: true }); await look(g);
const bl = (await call('block_list', priya)).blocked[0].id; await call('chat_send', sam, { group: g, text: 'again' }); await look(g); await call('block_off', priya, { id: bl }); await call('block_on', jon, { group: g, kind: 'person', item: 'p1' }); await look(g);
// leaving, removing, deleting everything
await call('group_leave', ana, { group: g }); await look(g); await call('group_remove', maya, { group: g, member: 'p4' }); await both({ action: 'group_join', person_id: sam, group: g, display_name: 'Sam' }); await call('group_join', ana, { group: g, display_name: 'Ana 2' }); await look(g);
await call('webpush_off', maya, { endpoint: 'https://fcm.googleapis.com/fcm/send/' + maya }); later(5); await timer(); await look(g); later(30); await timer(); await look(g);
await call('chat_send', jon, { group: h, text: 'bye' }); const del = async (p) => { const b = await call('delete_me', p); return b.removed; }; assert(await del(jon) > 5); await look(g); await look(h); await del(maya); await look(g);
// both stores hold the same rows in the end
for (const [t, s] of Object.entries(tabs)) { if (t === 'blobs') continue; const ids = (await sql`select id from fb.${sql(t)}`).map((x) => x.id).sort(); assert.deepEqual(ids, s.rows.slice(1).map((x) => String(x[0])).sort(), t); }
assert.deepEqual((await sql`select key from fb.blobs`).map((x) => x.key).sort(), [...new Set((tabs.blobs?.rows || []).slice(1).map((x) => x[0]))].sort(), 'photos and backups');
for (const t of Object.keys(tabs)) if (t !== 'blobs') { const n = (await sql`select to_jsonb(x)::text j from fb.${sql(t)} x`).filter((x) => x.j.includes(maya) || x.j.includes(jon)); assert.equal(n.length, 0, t + ' still names a deleted person'); }

// many at once: nothing gets lost, and PINs can't be guessed in bulk
const live = { ...opts, Date, uuid: undefined, Math }, go = (b) => handlePost(b, live).then((x) => x.res);
const c = (await go({ action: 'group_create', person_id: maya, name: 'Busy', display_name: 'Maya' })).group.id;
const joined = await Promise.all(people.slice(1).map((p) => go({ action: 'group_join', person_id: p, group: c, display_name: p }))); assert(joined.every((x) => x.ok));
const sent = await Promise.all([...Array(40)].map((_, i) => go({ action: 'chat_send', person_id: people[i % 6], group: c, text: 'm' + i }))); assert(sent.every((x) => x.ok)); assert.equal((await go({ action: 'chat_list', person_id: maya, group: c })).messages.length, 40);
await go({ action: 'signup', user: 'target', pin_hash: 'right', person_id: ana });
const tries = await Promise.allSettled([...Array(40)].map((_, i) => go({ action: 'signin', user: 'target', pin_hash: 'guess' + i }))); const real = tries.filter((x) => x.value?.error === 'Wrong name or PIN').length; assert(real <= 5, `${real} guesses got through`);
assert.match((await go({ action: 'signin', user: 'target', pin_hash: 'right' })).error, /Too many/);
assert.equal((await handleGet({ action: 'stats' }, live)).ok, true); assert.equal((await handleGet({ action: 'health', person: ana }, live)).ok, true);
// the owner's page: only with the right phone and PIN
const own = { ...live, db: { ...db, users: async () => (await sql`select public.fb_users() r`)[0].r } }, ask = (action, person_id, o) => handlePost({ action, person_id, ...o }, own).then((x) => x.res);
await go({ action: 'signup', user: 'boss', pin_hash: 'b', person_id: maya }); await sql`insert into fb.props values ('admins', ${maya})`; await go({ action: 'signup', user: 'other', pin_hash: 'o', person_id: priya });
assert.equal((await ask('chat_unread', maya, { seen: {} })).admin, true); assert.equal((await ask('chat_unread', priya, { seen: {} })).admin, undefined);
for (const [w, pin] of [[priya, 'o'], [maya, 'wrong'], [zed, 'b']]) for (const a of ['admin_users', 'admin_reports', 'admin_decide']) assert.equal((await ask(a, w, { pin_hash: pin })).ok, false);
await sql`update fb.accounts set fails = 0, locked_until = 0`; const u = await ask('admin_users', maya, { pin_hash: 'b' }); assert(u.people.length >= 6 && u.people.some((x) => x.name === 'Maya' && x.groups === 'Busy' && x.signin)); assert(u.people.every((x) => !('pid' in x)) && !JSON.stringify(u).includes(maya));
await go({ action: 'webpush_on', person_id: maya, sub: sub(maya), tz: 'UTC' }); const bad = (await go({ action: 'chat_list', person_id: maya, group: c })).messages.find((m) => m.name === zed).key;
await sql`delete from fb.reports`; const told = await handlePost({ action: 'report_send', person_id: priya, group: c, kind: 'chat', item: bad, reason: 'rude' }, own); assert(told.push.some((x) => x.msg.tag === 'report'));
const rp = await ask('admin_reports', maya, { pin_hash: 'b' }); assert.equal(rp.waiting, 1); assert.equal(rp.report.reason, 'Rude or bullying'); await ask('admin_decide', maya, { pin_hash: 'b', report: rp.report.id, what: 'stop' });
assert.equal((await ask('admin_reports', maya, { pin_hash: 'b' })).waiting, 0); assert(!(await go({ action: 'chat_list', person_id: priya, group: c })).messages.some((m) => m.key === bad)); assert.match((await go({ action: 'chat_list', person_id: zed, group: c })).error, /switched off/);

// forgot PIN: only the owner makes a code, it works once, for a day, for that name, and not after 5 wrong tries (also many at once)
{ const code = async (user) => (await ask('admin_pin', maya, { pin_hash: 'b', user })).code, reset = (user, c, pin_hash = 'new') => go({ action: 'reset', user, code: c, pin_hash }), NO = /no working code/;
  for (const [w, pin] of [[priya, 'o'], [maya, 'wrong'], [zed, 'b']]) assert.equal((await ask('admin_pin', w, { pin_hash: pin, user: 'other' })).code, undefined);
  assert.equal((await ask('admin_pin', maya, { pin_hash: 'b', user: 'nobody' })).ok, false); assert.match((await reset('other', '')).error, NO); assert.match((await reset('nobody', '1')).error, NO);
  await go({ action: 'backup', person_id: priya, pin_hash: 'o', data: { hello: 1 } }); const c1 = await code('other'), c2 = await code('Other'); assert.match(c2, /^\d{8}$/); assert(!JSON.stringify(await sql`select * from fb.accounts`).includes(c2));
  assert.match((await reset('other', c1)).error, /not right/); assert.match((await reset('target', c2)).error, NO); assert.match((await reset('other', c2, '')).error, /new PIN/);
  await sql`update fb.accounts set locked_until = ${Date.now() + 9e5} where id = 'other'`; const got = await reset('other', c2); assert.deepEqual([got.ok, got.person_id, got.backup.hello], [true, priya, 1]); assert.match((await reset('other', c2)).error, NO);
  assert.equal((await go({ action: 'signin', user: 'other', pin_hash: 'o' })).ok, false); assert.equal((await go({ action: 'signin', user: 'other', pin_hash: 'new' })).ok, true);
  const c3 = await code('other'), many = await Promise.allSettled([...Array(30)].map(() => reset('other', 'x'))); assert(many.filter((x) => /not right/.test(x.value?.error)).length <= 5); for (let i = 0; i < 5; i++) await reset('other', 'x'); assert.match((await reset('other', c3)).error, NO);
  const c4 = await code('other'); await sql`update fb.accounts set reset = split_part(reset, '|', 1) || '|' || ${String(Date.now() - 1)} || '|0' where id = 'other'`; assert.match((await reset('other', c4)).error, NO);
  assert((await ask('admin_users', maya, { pin_hash: 'b' })).people.some((x) => x.user === 'other')); }

// recovery email: only counts once confirmed, then a code goes there; other phones, old codes, too many emails and a broken service
{ const box = [], mo = { ...live, mail: async (m) => { if (m.to.startsWith('broken')) throw new Error('no'); box.push(m); } }, m = (action, o) => handlePost({ action, ...o }, mo).then((x) => x.res), me = { person_id: ana, pin_hash: 'right' }, wrong = (c) => (c === '00000000' ? '11111111' : '00000000');
  await sql`update fb.accounts set fails = 0, locked_until = 0`; assert.equal((await go({ action: 'reset_ask', user: 'target' })).sent, false); assert.match((await go({ action: 'mail_add', ...me, email: 'a@b.co' })).error, /not switched on/); assert.equal((await go({ action: 'backup', ...me, data: {} })).mail_on, undefined);
  assert.equal((await m('backup', { ...me, data: { x: 1 } })).mail_on, true); assert.equal((await m('reset_ask', { user: 'target' })).sent, false); assert.equal((await m('reset_ask', { user: 'nobody' })).ok, false);
  for (const email of ['', 'a', 'a@b', 'a b@c.co', 'a@b.co,c@d.co', 'a@b.co\nBcc: x@y.co', '<a@b.co>']) assert.match((await m('mail_add', { ...me, email })).error, /look right/, email); assert.match((await m('mail_add', { person_id: ana, pin_hash: 'bad', email: 'a@b.co' })).error, /Wrong/); assert.equal(box.length, 0);
  assert.equal((await m('mail_add', { ...me, email: 'ana.long+x@mail.example.com' })).ok, true); const c1 = box.pop(); assert.deepEqual([c1.to, c1.kind, c1.user], ['ana.long+x@mail.example.com', 'confirm', 'target']);
  assert.equal((await m('reset_ask', { user: 'target' })).sent, false); assert.match((await m('reset', { user: 'target', code: c1.code, pin_hash: 'evil' })).error, /no working code/); // not confirmed yet, and a confirm code never resets a PIN
  assert.match((await m('mail_ok', { ...me, code: wrong(c1.code) })).error, /not right/); assert.equal((await m('mail_ok', { ...me, code: c1.code })).mail, 'a•••@mail.example.com');
  const asked = await m('reset_ask', { user: ' Target' }); assert.deepEqual(asked, { ok: true, sent: true }); const c2 = box.pop(); assert.equal(c2.kind, 'reset'); assert(!JSON.stringify(await sql`select * from fb.accounts`).includes(c2.code));
  const byHand = (await handlePost({ action: 'admin_pin', person_id: maya, pin_hash: 'b', user: 'target' }, own)).res.code; assert.match((await m('reset', { user: 'target', code: wrong(c2.code), pin_hash: 'n' })).error, /not right/);
  const r = await m('reset', { user: 'target', code: c2.code, pin_hash: 'n1' }); assert.deepEqual([r.ok, r.mail, r.backup.x], [true, 'a•••@mail.example.com', 1]); for (const c of [c2.code, byHand]) assert.equal((await m('reset', { user: 'target', code: c, pin_hash: 'z' })).ok, false);
  me.pin_hash = 'n1'; assert.equal((await m('signup', { user: 'target2', person_id: ana, pin_hash: 'n1', old_hash: 'n1' })).ok, true); assert.equal((await m('signin', { user: 'target2', pin_hash: 'n1' })).mail, 'a•••@mail.example.com'); // a new sign-in name keeps the email
  assert.equal((await m('reset_ask', { user: 'target2' })).sent, true); const c3 = box.pop(); await Promise.allSettled([...Array(20)].map(() => m('reset', { user: 'target2', code: 'x', pin_hash: 'z' }))); for (let i = 0; i < 5; i++) await m('reset', { user: 'target2', code: 'x', pin_hash: 'z' }); assert.match((await m('reset', { user: 'target2', code: c3.code, pin_hash: 'z' })).error, /no working code/);
  assert.match((await m('mail_add', { ...me, email: 'broken@x.co' })).error, /could not be sent/); let n = 0; for (let i = 0; i < 10; i++) if ((await m('reset_ask', { user: 'target2' })).ok) n++; assert(n <= 3); assert.match((await m('reset_ask', { user: 'target2' })).error, /enough emails/);
  await sql`update fb.accounts set mail = replace(mail, '"n":6', '"n":0') where id = 'target2'`; await m('reset_ask', { user: 'target2' }); const c4 = box.pop(); await sql`update fb.accounts set mail = regexp_replace(mail, '"until":[0-9]+', '"until":1') where id = 'target2'`; assert.match((await m('reset', { user: 'target2', code: c4.code, pin_hash: 'z' })).error, /no working code/);
  assert.equal((await m('mail_off', me)).mail, ''); assert.equal((await m('reset_ask', { user: 'target2' })).sent, false); await m('delete_me', { person_id: ana }); assert.equal((await sql`select 1 from fb.accounts where person_id = ${ana}`).length, 0);
  const { limited, LIMITS } = await import('../../supabase/functions/api/limits.js'), hits = {}, hit = async (add) => { for (const k in add) hits[k] = Math.max(0, (hits[k] || 0) + add[k]); return { mine: { ...hits }, all: {} }; }, ask1 = () => limited({ action: 'reset_ask', user: 'x' }, 50, hit, async () => ({ res: { ok: true, sent: true }, mail: {} }));
  for (let i = 0; i < LIMITS.mine.mail; i++) assert.equal((await ask1()).res.ok, true); assert.match((await ask1()).res.error, /Too many emails/); hits.mail = 0; await limited({ action: 'reset_ask', user: 'x' }, 50, hit, async () => ({ res: { ok: true, sent: false } })); assert.equal(hits.mail, 0);
  const { mailer } = await import('../../supabase/functions/api/mail.js'), sent = []; assert.equal(mailer('', 'a@b.co'), null); assert.equal(mailer('k', ''), null); await mailer('k', 'us@x.co', async (u, o) => { sent.push(JSON.parse(o.body)); return new Response('{}', { status: 201 }); })({ to: 'q@w.co', kind: 'reset', code: '12345678', user: 'ana' }); assert(sent[0].textContent.includes('1234 5678') && sent[0].to[0].email === 'q@w.co'); await assert.rejects(mailer('k', 'us@x.co', async () => new Response('bad q@w.co', { status: 400 }))({ to: 'q@w.co', kind: 'reset', code: '1', user: 'a' }), (e) => /400/.test(e.message) && !e.message.includes('q@w.co')); }

console.log(`cloud parity OK: ${count} steps gave the same answers, notifications and stored rows; 40 at once OK; ${real} of 40 guesses got through; owner page OK (the copy is in move.test.mjs)`); await sql.end();
