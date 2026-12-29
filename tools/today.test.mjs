// "Active today" for friends in different time zones, with the real Google Sheet script and a pretend Sheet: node tools/today.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
import { onMyDay, dayName } from '../today.js';
const tabs = {}, props = {}; let clock = 0;
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const dateIn = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const fmt = (d, tz, f) => f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) : dateIn(d, tz);
const ctx = vm.createContext({ console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => SHEET }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(String(s)).digest()], base64Encode: (a) => Buffer.from(a).toString('base64'), formatDate: fmt } });
const SHEET = process.env.TZ = 'Australia/Sydney'; // the script runs in the Sheet's zone
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext('pushTo = () => {}; pushFlush = () => {}', ctx);
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));
const call = (action, p, o = {}) => { const r = post({ action, person_id: p.id, ...o }); assert(r.ok, action + ': ' + r.error); return r; };
const at = (t) => { clock = Date.parse(t); };
const [tom, nat, ana, kiri] = [['tomy', SHEET], ['nat', 'Asia/Kolkata'], ['ana', 'America/New_York'], ['kiri', 'Pacific/Auckland']].map(([n, tz]) => ({ id: n + '-0000-0000', n, tz }));
const local = (p) => dateIn(new Date(clock), p.tz);
const log = (p, activity = 'Tennis') => post([{ type: 'days', row: { id: p.id + ':' + local(p), person_id: p.id, date: local(p), workout: '', activity } }]);

at('2026-12-29T06:00:00Z');
const g = call('group_create', tom, { name: 'Family', display_name: 'tomy' }).group.id;
for (const p of [nat, ana, kiri]) call('group_join', p, { group: g, display_name: p.n });
const raw = (p, old) => call('group_board', p, { group: g, ...(old ? {} : { today: local(p), tz: p.tz }) });
const board = (p, old, days) => onMyDay(raw(p, old), local(p), days);
const lit = (p, old, days) => board(p, old, days).people.filter((x) => x.activeToday).map((x) => x.name).sort().join();

// 1. what Nat saw: 29 December 7:55 pm in India, already 1:25 am on the 30th in Sydney. Right with the old request too (script not updated yet)
at('2026-12-29T11:58:00Z'); log(tom, 'Walk');
at('2026-12-29T14:25:00Z'); log(nat);
assert.equal(raw(nat, true).people.some((x) => x.activeToday), false, 'the bug: on the Sheet\'s clock nobody was active');
assert.equal(lit(nat, true), 'nat,tomy'); assert.equal(lit(nat), 'nat,tomy');
// 2. for Tomy it is a new day, but Nat is still on the day she trained: her room is lit once the script knows her clock
assert.equal(lit(tom), 'nat'); assert.equal(raw(tom).today, '2026-12-30');
at('2026-12-29T19:00:00Z'); assert.equal(lit(tom), ''); assert.equal(lit(nat), '', 'past midnight in India: a new day for her too');
// 3. ahead of the Sheet: 12:30 am on the 31st in Auckland is still the 30th in Sydney
at('2026-12-30T11:30:00Z'); log(kiri); assert.equal(lit(kiri, true), 'kiri'); assert.equal(lit(kiri), 'kiri'); assert.equal(lit(tom), 'kiri'); assert.equal(lit(tom, true), 'kiri');
// 4. far behind: a Wednesday evening run in New York, seen from India on Thursday morning
at('2026-12-31T00:30:00Z'); log(ana); at('2026-12-31T03:00:00Z'); raw(ana); assert.equal(lit(ana), 'ana,kiri'); assert.match(lit(nat), /ana/);
// 5. my own room lights from this phone, before the Sheet has it
at('2027-01-02T03:00:00Z'); let b = board(tom, false, new Set([local(tom)])); let me = b.people.find((x) => x.me); assert.equal(me.activeToday, true); assert(me.days.includes(local(tom)));
assert.deepEqual(onMyDay(structuredClone(b), local(tom), new Set([local(tom)])), b, 'running it twice changes nothing');
// 6. the week turns at each person's own midnight: Monday 1 am in Sydney is still Sunday evening in India
at('2027-01-03T14:00:00Z'); assert.equal(raw(nat).week, '2026-12-28'); assert.equal(raw(tom).week, '2027-01-04');
// 7. a high-five lasts for the sender's whole day, also past midnight in Sydney
at('2027-01-05T12:00:00Z'); log(tom); let r = raw(nat), t = r.people.find((x) => x.name === 'tomy'); call('group_cheer', nat, { group: g, member: t.id, today: local(nat) });
at('2027-01-05T13:30:00Z'); assert.equal(raw(nat).people.find((x) => x.name === 'tomy').cheered, true);
// 8. quiet days are counted on my calendar, with the old script too
at('2027-01-06T14:00:00Z'); r = board(nat, true).people.find((x) => x.name === 'tomy'); assert.equal(r.activeToday, false); assert.equal(r.quiet, 1);
// 9. a made-up date is not believed, zones stay on the server, can't be sent as a record, and go with "Delete my data"
assert.equal(call('group_board', nat, { group: g, today: '2031-01-01', tz: '=HACK()' }).today, dateIn(new Date(clock), SHEET));
assert(!JSON.stringify(raw(tom)).includes('Kolkata')); assert.equal(tabs.zones.rows.filter((x) => x[1] === nat.id)[0][2], 'Asia/Kolkata');
post([{ type: 'zones', row: { id: nat.id, person_id: nat.id, tz: 'UTC' } }]); assert.equal(tabs.zones.rows.filter((x) => x[1] === nat.id)[0][2], 'Asia/Kolkata');
call('delete_me', nat); assert(!tabs.zones.rows.some((x) => x[1] === nat.id));
// 10. day names in "What's new"
assert.deepEqual(['2026-12-30', '2026-12-29', '2026-12-28'].map((d) => dayName(d, '2026-12-29')), ['Today', 'Today', 'Yesterday']);
console.log('today: all good');
