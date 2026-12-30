// What the "FitBurrow Watch" Shortcut sends, and what the group sees: node tools/watch.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import assert from 'node:assert';
import { watchRecord } from '../supabase/functions/api/core.js';
const now = Date.parse('2027-03-01T12:00:00Z'), code = 'maya-0000-0000', w = (o) => watchRecord({ type: 'watch', code, date: '2027-03-01', ...o }, now);
for (const [t, n] of [['9120', 9120], ['9120.687', 9121], ['9,120', 9120], ['9.120', 9120], ['9 120,7', 9121], ['9.120,7', 9121], ['1,23,456', 123456], ['12,345.6', 12346], ['', 0], [undefined, 0], ['no', 0], [42, 42]]) assert.equal(w({ steps: t }).row.steps, n, String(t));
assert.equal(w({ workout: '1' }).row.workouts, 1); assert.equal(w({ steps: '5' }).row.workouts, 0); assert.equal(w({ workout: '1', from: 'test' }).row.workouts, 0); assert.equal(w({ workout: '1', from: '' }).row.workouts, 1); assert.equal(w({ workout: '1', from: 'Tennis' }).row.workouts, 1); assert.equal(w({ minutes: '99999' }).row.exercise_min, 1440);
for (const o of [{ code: '' }, { code: 'a b c d e f g h' }, { date: '2569-03-01' }, { date: '' }, { date: '2027-02-20' }]) assert(w(o).error);
// the group's page
const tabs = {}, props = {}; class D extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
const tab = (n) => (tabs[n] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {}, getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, k = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + k)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; })); } }; } });
let n = 0; const ctx = vm.createContext({ console, Date: D, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (x) => tabs[x] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) }, CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) }, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => `${String(++n).padStart(8, '0')}-0000-4000-8000-000000000000`, computeDigest: (_, s) => [...Buffer.from(String(s))].slice(0, 32), base64Encode: (a) => Buffer.from(a).toString('base64'), base64EncodeWebSafe: (a) => Buffer.from(a).toString('base64url'), formatDate: (d) => d.toISOString().slice(0, 10) } });
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8') + '\npushFlush = () => {}; pushTo = () => {};', ctx);
const post = (o) => { const r = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } })); assert(r.ok, r.error); return r; }, jon = 'jon-0000-0000';
const g = post({ action: 'group_create', person_id: code, name: 'Our family', display_name: 'Maya' }).group.id; post({ action: 'group_join', person_id: jon, group: g, display_name: 'Jon' });
post({ action: 'group_edit', person_id: code, group: g, challenge: { title: 'Go', kind: 'workouts', target: 3, start: '2027-02-28', end: '2027-03-07' } });
const send = (o) => post({ type: 'health', row: w(o).row }), board = () => post({ action: 'group_board', person_id: jon, group: g, today: '2027-03-01', tz: 'UTC' }), maya = (b) => b.people.find((p) => p.name === 'Maya'), lines = (b) => b.feed.filter((f) => f.name === 'Maya' && f.kind === 'act');
send({ workout: '1', from: 'test' }); send({ steps: '3000' }); assert.equal(maya(board()).activeToday, false); assert.equal(lines(board()).length, 0); // a test doesn't light the room
send({ workout: '1' }); let b = board(); assert.equal(maya(b).activeToday, true); assert.equal(maya(b).progress, 1); assert.deepEqual(lines(b).map((f) => [f.text, f.watch]), [['did a workout', true]]);
send({ steps: '9120' }); send({ minutes: '42' }); send({ steps: '' }); send({ workout: '1' });
const h = JSON.parse(ctx.doGet({ parameter: { action: 'health', person: code } })).days; assert.equal(h.length, 1); assert.deepEqual([h[0].steps, h[0].exercise_min, h[0].workouts, h[0].updated], [9120, 42, 1, now]); // nothing gets lost, whatever comes last
post({ type: 'days', row: { id: code + ':2027-03-01', person_id: code, date: '2027-03-01', workout: '', activity: 'Tennis' } }); assert.deepEqual(lines(board()).map((f) => f.text), ['logged Tennis']); // one line for the day, not two
console.log('watch ok');
