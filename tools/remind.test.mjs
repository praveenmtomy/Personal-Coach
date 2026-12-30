// Checks workout reminders in the real Google Sheet script, with a pretend Sheet and clock: node tools/remind.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
const tabs = {}, props = { PUSH_PUBLIC: 'k' }, triggers = []; let clock = 0, sent = [];
const cell = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00Z') : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v); // what a real Sheet does to values
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.map(cell)); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = cell(v); }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = cell(x); }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const fmt = (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return f === 'H' ? String(+p.hour) : f === 'HH:mm' ? `${p.hour}:${p.minute}` : `${p.year}-${p.month}-${p.day}`; };
const ctx = vm.createContext({ console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) },
  ScriptApp: { getProjectTriggers: () => triggers, newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: (m) => ({ create: () => triggers.push({ m, getHandlerFunction: () => f }) }) }) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(String(s)).digest()], base64Encode: (a) => Buffer.from(a).toString('base64'), formatDate: fmt } });
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext('pushFlush = () => { __out(PUSH_QUEUE); PUSH_QUEUE = []; }', Object.assign(ctx, { __out: (q) => sent.push(...q) }));
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));
const call = (action, person_id, o = {}) => post({ action, person_id, ...o }), at = (t) => { clock = Date.parse(t); };
const phone = (p, tz, o = {}) => ctx.upsertRaw('web_push', [p + '1', p, 'https://x/' + p, 'k:p', 'k:a', tz, o.quiet || 'yes', '', '', new Date(), o.msgs || '']);
const [maya, jon, sam] = ['maya', 'jon', 'sam'].map((n) => n + '-0000-0000'), row = (p) => ctx.rowsOf('reminders').find((r) => r.person_id === p);
// runs the 5-minute timer from one moment to another and says who got a reminder, and when
const run = (from, to, step = 5) => { const got = []; for (let t = Date.parse(from); t < Date.parse(to); t += step * 60e3) { clock = t; sent = []; ctx.pushReminders(); sent.forEach((x) => got.push([x.sub.endpoint.slice(10).split('-')[0], new Date(t).toISOString().slice(0, 16), x])); } return got; };

// 1. the app can ask whether reminders work, without saying who is asking
assert.deepEqual(JSON.parse(ctx.doGet({ parameter: { action: 'push' } })), { ok: true, push_key: 'k', remind: true }); assert.equal(call('chat_unread', maya, { seen: {} }).remind, true);
// 2. the 30-minute timer that is already running makes the 5-minute one, once
at('2027-01-03T00:00:00Z'); ctx.pushMorning(); ctx.pushMorning(); assert.deepEqual(triggers.map((t) => [t.getHandlerFunction(), t.m]), [['pushReminders', 5]]);
// 3. a week: Mon, Wed, Fri at 6:30 pm in Sydney (UTC+11), and someone with no group at all in Los Angeles, Sunday 6 am, although nights are quiet
phone(maya, 'Australia/Sydney'); phone(jon, 'America/Los_Angeles', { msgs: 'no' });
assert(call('remind_set', maya, { days: [1, 3, 5], at: 18 * 60 + 30, tz: 'Australia/Sydney', done: '', breaks: [] }).ok); assert(call('remind_set', jon, { days: [0], at: 360, tz: 'America/Los_Angeles' }).ok);
let g = run('2027-01-04T00:02:00Z', '2027-01-11T00:00:00Z');
assert.deepEqual(g.map((x) => x.slice(0, 2)), [['maya', '2027-01-04T07:32'], ['maya', '2027-01-06T07:32'], ['maya', '2027-01-08T07:32'], ['jon', '2027-01-10T14:02']]);
assert.equal(g[0][2].msg.kind, 'remind'); assert.equal(g[0][2].ttl, 7200); assert(!/maya|day a/i.test(JSON.stringify(g[0][2].msg)));
// 4. only the 30-minute timer: at most half an hour late, still once
{ const l = []; for (let t = Date.parse('2027-01-11T00:10:00Z'); t < Date.parse('2027-01-12T00:00:00Z'); t += 18e5) { clock = t; sent = []; ctx.pushMorning(); l.push(...sent.map(() => new Date(t).toISOString().slice(11, 16))); } assert.deepEqual(l, ['07:40']); }
// 5. not after training that day, not on a break, and again afterwards
const set = (o) => assert(call('remind_set', maya, { days: [1, 3, 5], at: 1110, tz: 'Australia/Sydney', ...o }).ok);
at('2027-01-13T02:00:00Z'); set({ done: '2027-01-13' }); assert.equal(run('2027-01-13T02:00:00Z', '2027-01-14T00:00:00Z').length, 0); assert.equal(run('2027-01-15T02:00:00Z', '2027-01-16T00:00:00Z').length, 1);
at('2027-01-17T02:00:00Z'); set({ breaks: [{ from: '2027-01-18', until: '2027-01-20' }] }); assert.deepEqual(run('2027-01-18T00:00:00Z', '2027-01-23T00:00:00Z').map((x) => x[1]), ['2027-01-22T07:30']);
// 6. a new time that has just gone by waits for the next day; a later one the same day still comes; saving the same again changes nothing
at('2027-01-25T07:40:00Z'); set({ at: 1115 }); assert.equal(run('2027-01-25T07:40:00Z', '2027-01-25T12:00:00Z').length, 0);
at('2027-01-25T08:00:00Z'); set({ at: 1200 }); assert.equal(run('2027-01-25T08:00:00Z', '2027-01-25T09:20:00Z').length, 1); set({ at: 1200, done: '2027-01-24' }); assert.equal(run('2027-01-25T09:20:00Z', '2027-01-25T12:00:00Z').length, 0);
// 7. the script was down: an old reminder is dropped. Just before midnight still belongs to the right day
assert.equal(run('2027-01-27T10:05:00Z', '2027-01-27T13:00:00Z').length, 0, 'more than an hour late');
at('2027-02-01T00:00:00Z'); set({ days: [1], at: 1438 }); assert.deepEqual(run('2027-02-01T12:50:00Z', '2027-02-02T12:50:00Z', 7).map((x) => x[1]), ['2027-02-01T13:04']);
{ at('2027-02-08T13:04:00Z'); sent = []; ctx.pushReminders(); assert.equal(sent.length, 1, '12:04 am on Tuesday, for Monday'); assert.equal(row(maya).sent, 'd2027-02-08'); }
// 8. the clocks change (Sydney, 3 October 2027, 2 am becomes 3 am): once that day, also at a time that doesn't exist
at('2027-09-30T00:00:00Z'); set({ days: [0], at: 150 }); assert.equal(run('2027-10-02T12:00:00Z', '2027-10-03T12:00:00Z').length, 1);
// 9. reminders only: no messages on that phone
const fam = call('group_create', maya, { name: 'Fam', display_name: 'Maya' }).group.id; call('group_join', jon, { group: fam, display_name: 'Jon' }); at('2027-02-10T20:00:00Z'); sent = [];
call('chat_send', maya, { group: fam, text: 'hi' }); assert.equal(sent.length, 0); phone(jon, 'America/Los_Angeles'); call('chat_send', maya, { group: fam, text: 'hi' }); assert.equal(sent.length, 1);
// 10. bad input, the open door, off, delete
for (const bad of [{ days: [], at: 5 }, { days: [9], at: 5 }, { days: [1], at: 1440 }, { days: [1], at: -1 }, { days: [1], at: 1.5 }, { days: [1] }, { days: 'x', at: 5 }]) assert.equal(call('remind_set', sam, { tz: 'UTC', ...bad }).ok, false, JSON.stringify(bad));
post({ type: 'reminders', row: { id: sam, person_id: sam, days: 'd1', at: 5 } }); assert(!row(sam));
assert(call('remind_set', jon, { off: true }).ok); assert(!row(jon)); assert(call('remind_set', jon, { off: true }).ok); assert(row(maya)); call('delete_me', maya); assert(!row(maya));
// 11. in the app: which day comes next (just after midnight it's easy to pick the wrong one)
const src = fs.readFileSync(new URL('../remind.js', import.meta.url), 'utf8').replace(/^import.*$/mg, ''), { next } = await import('data:text/javascript,' + encodeURIComponent(src));
const n = (days, time, now) => next({ days, time }, new Date(now)), wed = '2026-12-30T01:57';
assert.deepEqual([n([4], '02:05', wed), n([3], '02:05', wed), n([3], '01:00', wed), n([1, 6], '18:00', wed)], ['tomorrow', 'today', 'a week from today', 'on Saturday']);
console.log('reminders: all checks passed');
