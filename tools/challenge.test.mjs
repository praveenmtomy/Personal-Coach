// Checks challenges people build themselves: the counting (challenge.js) and the real Google Sheet script with a pretend Sheet: node tools/challenge.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
import * as c from '../challenge.js';
// distances: read from notes, shown in the person's unit
for (const [t, km] of [['5 km, Felt good', 5], ['500 m', 0.5], ['1.5 km', 1.5], ['3 miles, Easy', 4.828], ['1 mile', 1.609], ['2,5 km', 2.5], ['Felt good', 0], ['10 min easy', 0], ['', 0], [undefined, 0]]) assert(Math.abs(c.kmIn(t) - km) < 0.001, t);
c.setFarUnit('km'); assert.equal(c.farText(5), '5 km'); assert.equal(c.farText(0.5), '500 m'); assert.equal(c.farText(c.kmIn('3 miles')), '4.8 km');
c.setFarUnit('mi'); assert.equal(c.farText(5), '3.1 miles'); assert.equal(c.farText(c.toKm(3)), '3 miles'); assert.equal(c.farText(c.toKm(1)), '1 mile'); assert.equal(c.farText(c.toKm(0.25)), '0.25 miles');
assert.deepEqual(c.farOpts('Walk', ['3.1 miles', null, '3 miles']).slice(2, 4), ['3 miles', '3.1 miles']); assert.equal(c.farOpts('Yoga'), null); c.setFarUnit('km');
assert.equal(c.guessFar('en-US', 'America/New_York'), 'mi'); assert.equal(c.guessFar('en-GB', 'Europe/London'), 'mi'); assert.equal(c.guessFar('en-US', 'Australia/Sydney'), 'km'); assert.equal(c.guessFar('fr-CA', 'America/Toronto'), 'km');
// what counts
const rule = { what: 'Walk', by: 'km', amt: 5, per: 4, weeks: 4 }, L = (date, what, mins, km) => ({ date, what, mins, km }), met = (r, log) => c.daysMet(r, log, '2027-01-01', '2027-01-28');
assert.equal(c.ruleText(rule), 'Walk 5 km, 4 days a week'); assert.equal(c.ruleText({ what: 'Yoga', by: 'mins', amt: 30, per: 7, weeks: 1 }), 'Yoga for 30 min, every day'); assert.equal(c.ruleText({ what: c.ANY, by: '', amt: 0, per: 1, weeks: 1 }), 'Any activity, 1 day a week');
assert.deepEqual(met(rule, [L('2027-01-02', 'Walk', 60, 5), L('2027-01-03', 'Walk', 30, 2.5), L('2027-01-03', 'Walk', 30, 2.5), L('2027-01-04', 'Walk', 60, 3), L('2027-01-05', 'Run', 60, 9), L('2027-01-06', 'Walk', 60, 0), L('2027-01-07', 'Walk', 50, 4.828), L('2026-12-31', 'Walk', 60, 5), L('2027-01-29', 'Walk', 60, 5)]), ['2027-01-02', '2027-01-03', '2027-01-07']);
assert.deepEqual(met({ ...rule, what: c.ANY, by: 'mins', amt: 30 }, [L('2027-01-02', 'Yoga', 15), L('2027-01-02', 'Walk', 15), L('2027-01-03', 'Yoga', 20)]), ['2027-01-02']);
assert.deepEqual(met({ ...rule, what: c.GYM, by: '', amt: 0 }, [L('2027-01-02', 'Workout'), L('2027-01-03', 'Yoga', 20)]), ['2027-01-02']);
// the script
const tabs = {}, props = {}; let clock = Date.parse('2027-01-06T12:00:00Z');
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, k, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(k - 1, k - 1 + w)), setValue(v) { me.rows[r - 1][k - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][k - 1 + j] = x; }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const fmt = (d, tz, f) => f === 'H' ? '12' : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const ctx = vm.createContext({ console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) },
  ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(String(s)).digest()], base64Encode: (a) => Buffer.from(a).toString('base64'), formatDate: fmt } });
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8') + '\npushFlush = () => {};', ctx);
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));
const call = (action, person_id, o = {}) => { const r = post({ action, person_id, ...o }); assert(r.ok, action + ': ' + r.error); return r; };
const [maya, jon, zed] = ['maya', 'jon', 'zed'].map((n) => n + '-0000-0000'), g = call('group_create', maya, { name: 'Family', display_name: 'Maya' }).group.id;
call('group_join', jon, { group: g, display_name: 'Jon' }); call('group_create', zed, { name: 'Other', display_name: 'Zed' });
const ch = (o = {}) => ({ title: '🤝 Walk 5 km', kind: 'custom', target: 32, start: '2027-01-04', end: '2027-01-31', rule, ...o }), board = (p) => call('group_board', p, { group: g }), of = (n) => board(maya).people.find((x) => x.name === n);
assert.equal(post({ action: 'group_edit', person_id: jon, group: g, challenge: ch() }).ok, false, 'only the owner');
for (const bad of [null, { ...rule, per: 8 }, { ...rule, weeks: 0 }, { ...rule, amt: 'x' }, { ...rule, what: '' }, { ...rule, per: 2.5 }]) assert.equal(post({ action: 'group_edit', person_id: maya, group: g, challenge: ch({ rule: bad }) }).ok, false, JSON.stringify(bad));
call('group_edit', maya, { group: g, challenge: ch() }); let b = board(jon); const cid = b.challenge.cid;
assert(b.custom && cid); assert.deepEqual(b.challenge.rule, rule); assert.equal(call('chat_unread', jon, { seen: {} }).chals[g].cid, cid); assert.deepEqual(call('chat_unread', zed, { seen: {} }).chals, {});
call('chal_mark', jon, { group: g, cid, days: ['2027-01-05', '2027-01-04', '2027-01-04', '2027-01-03', '2027-01-20', 'x', '2027-02-01'] });
assert.deepEqual(of('Jon').done, ['2027-01-04', '2027-01-05']); assert.equal(of('Jon').progress, 2); assert.deepEqual(of('Maya').done, []);
call('chal_mark', jon, { group: g, cid, days: ['2027-01-04'] }); assert.equal(of('Jon').progress, 1, 'an undone walk goes away'); assert.equal(tabs.chal_days.rows.length, 2);
assert.equal(post({ action: 'chal_mark', person_id: zed, group: g, cid, days: ['2027-01-04'] }).ok, false, 'not in the group');
post([{ type: 'chal_days', row: { id: g + ':' + maya, group_id: g, person_id: maya, cid, days: '["2027-01-04"]' } }]); assert.equal(of('Maya').progress, 0, 'not writable by the backup queue');
call('group_edit', maya, { group: g, name: 'Fam' }); assert.equal(board(maya).challenge.cid, cid, 'renaming keeps it');
call('group_edit', maya, { group: g, challenge: ch() }); assert.equal(of('Jon').progress, 0, 'a new challenge starts at 0'); assert.equal(post({ action: 'chal_mark', person_id: jon, group: g, cid, days: [] }).ok, false);
call('group_edit', maya, { group: g, challenge: { title: 'x', kind: 'days', target: 5, start: '2027-01-04', end: '2027-01-10' } }); post([{ type: 'days', row: { id: jon + ':1', person_id: jon, date: '2027-01-05', workout: 'yes', activity: '' } }]); assert.equal(of('Jon').progress, 1, 'ready-made ones still count active days'); assert.equal(of('Jon').done, undefined);
call('chal_mark', jon, { group: (call('group_edit', maya, { group: g, challenge: ch() }), g), cid: board(jon).challenge.cid, days: ['2027-01-05'] }); call('delete_me', maya); assert.equal(tabs.chal_days.rows.length, 1, 'gone with the group');
console.log('challenges: all checks passed');
