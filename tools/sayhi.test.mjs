// Checks "ask one friend to say hi" and breaks in the real Google Sheet script, with a pretend Sheet: node tools/sayhi.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
import { stats } from '../fun.js'; import * as br from '../breaks.js';
const tabs = {}, props = {}; let clock = Date.parse('2027-03-01T12:00:00Z'), pushed = [];
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const fmt = (d, tz, f) => f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const ctx = vm.createContext({ console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) },
  ScriptApp: { getProjectTriggers: () => [{ getHandlerFunction: () => 'pushReminders' }] },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(String(s)).digest()], base64Encode: (a) => Buffer.from(a).toString('base64'), formatDate: fmt } });
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext('pushTo = (ids, msg) => __pushed.push([Object.keys(ids)[0], msg]); pushFlush = () => {}', Object.assign(ctx, { __pushed: pushed }));
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));
const call = (action, person_id, o = {}) => { const r = post({ action, person_id, ...o }); assert(r.ok, action + ': ' + r.error); return r; };
const [maya, priya, jon, sam, zed] = ['maya', 'priya', 'jon', 'sam', 'zed'].map((n) => n + '-0000-0000');
const day = () => new Date(clock).toISOString().slice(0, 10), later = (d) => { clock += d * 864e5; }, at = (t) => { clock = Date.parse(t); };
const moved = (...who) => post(who.map((p) => ({ type: 'days', row: { id: p + ':' + day(), person_id: p, date: day(), workout: 'yes', activity: '' } })));
const tick = () => { pushed.length = 0; ctx.pushMorning(); return [...pushed]; };
const asks = (p) => call('group_inbox', p).asks, breaks = (p, list) => call('chat_unread', p, { seen: {}, breaks: list });

const g = call('group_create', maya, { name: 'Our family', display_name: 'Maya' }).group.id;
for (const [p, n] of [[priya, 'Priya'], [jon, 'Jon'], [sam, 'Sam']]) call('group_join', p, { group: g, display_name: n });
call('group_create', zed, { name: 'Other', display_name: 'Zed' });
const hiBefore = () => (tabs.cheers?.rows.length || 1) - 1;

// 1. two quiet days: nothing. Three: exactly one friend, never the whole group, and never someone from another group
moved(maya, priya, jon, sam, zed); later(2); moved(maya, priya, zed); assert.equal(tick().length, 0);
later(1.05); moved(maya, priya, zed); let s = tick(); // Jon and Sam are both quiet: one friend each
assert.equal(s.length, 2); assert.equal(new Set(s.map((x) => x[0])).size, 2); assert(s.every(([p]) => [maya, priya].includes(p)));
assert(s.every(([, m]) => /^👋 (Jon|Sam) might like a hello from you$/.test(m.body) && m.group === ''));
assert.deepEqual([maya, priya, jon, sam, zed].map((p) => asks(p).length), [1, 1, 0, 0, 0]);
later(0.1); assert.equal(tick().length, 0, 'asked once, not every hour');
// 2. "Say hi" sends a normal hello; "Not now" tells nobody. Only the asked friend can answer
const who = (n) => [maya, priya].find((p) => asks(p)[0]?.name === n), forSam = who('Sam'), forJon = who('Jon'), id = asks(forSam)[0].id;
assert(call('ask_reply', zed, { ask: id, hi: true }).gone); assert.equal(hiBefore(), 0);
pushed.length = 0; call('ask_reply', forSam, { ask: id, hi: true }); assert.equal(pushed.length, 1); assert.equal(pushed[0][0], sam); assert.match(pushed[0][1].body, /said hi to you/);
assert.equal(asks(forSam).length, 0); assert.equal(call('group_inbox', sam).items[0].kind, 'nudge'); assert.deepEqual(asks(sam), []);
pushed.length = 0; call('ask_reply', forJon, { ask: asks(forJon)[0].id, hi: false }); assert.equal(pushed.length, 0); assert.equal(asks(forJon).length, 0); assert.equal(call('group_inbox', jon).items.length, 0);
// 3. limits: the same person not again within 2 weeks; after "Not now" that friend is left alone for a month
for (let i = 0; i < 10; i++) { later(1); moved(maya, priya); assert.equal(tick().length, 0); }
moved(jon, sam); later(1.5); moved(maya, priya); later(1.6); moved(maya, priya); later(1.5); moved(maya, priya); s = tick(); assert.equal(s.length, 1); assert.equal(s[0][0], forSam, 'the friend who said Not now is not asked');
// 4. it disappears once the person is back
const back = asks(forSam)[0].name === 'Jon' ? jon : sam; moved(back); assert.equal(asks(forSam).length, 0);
// 5. on a break: nobody is asked, nobody is told, and the board doesn't say "quiet"
const fresh = () => { for (const t of ['asks', 'cheers', 'days', 'breaks']) if (tabs[t]) tabs[t].rows.length = Math.min(1, tabs[t].rows.length); delete props.MISS_AT; };
const wait = (n, ...who) => { let out = []; for (let i = 0; i < n; i++) { later(1); moved(...who); out.push(...tick()); } return out; };
const person = (n, me = maya) => call('group_board', me, { group: g }).people.find((x) => x.name === n);
fresh(); at('2027-06-07T12:00:00Z'); moved(maya, priya, jon, sam);
assert.equal(breaks(jon, [{ from: day(), until: br.shift(day(), 6) }]).breaks_ok, true); breaks(sam, [{ from: day(), until: '' }]);
assert.equal(wait(7, maya, priya).length, 0); assert.equal(person('Jon').quiet, 0); assert.equal(person('Jon').last, ''); assert.equal(person('Sam').quiet, 0);
assert(!/break|until/i.test(JSON.stringify(call('group_board', maya, { group: g }))), 'the group is never told about a break');
later(1); moved(maya, priya); assert(person('Jon').quiet < 3, 'just back is not "quiet for 8 days"');
s = wait(4, maya, priya); assert.equal(s.length, 1, 'three quiet days after the break ends'); assert.match(s[0][1].body, /Jon/);
// an ask that is waiting goes away when the person starts a break; people on a break are not asked either
const f = s[0][0]; assert.equal(asks(f).length, 1); breaks(jon, [{ from: day(), until: '' }]); assert.equal(asks(f).length, 0);
fresh(); at('2027-07-05T12:00:00Z'); moved(maya, priya, jon, sam); breaks(maya, [{ from: day(), until: '' }]); breaks(priya, [{ from: day(), until: '' }]); assert.equal(wait(4, maya, priya).length, 0);
// 6. someone already said hi: no need to ask
fresh(); at('2027-08-02T12:00:00Z'); moved(maya, priya, jon, sam); wait(2, maya, priya, sam); call('group_cheer', maya, { group: g, member: 'p3', kind: 'nudge' }); assert.equal(wait(3, maya, priya, sam).length, 0);
// 7. a friend who is asleep is not asked until their morning; long-gone people are left in peace
fresh(); at('2027-09-06T12:00:00Z'); tab('web_push').rows = [['id', 'person_id', 'endpoint', 'p256dh', 'auth', 'tz', 'quiet', 'held', 'status', 'updated'], ...[maya, priya, sam].map((p) => [p, p, '', '', '', 'Australia/Sydney', 'yes', '', '', new Date()])];
moved(maya, priya, jon, sam); assert.equal(wait(4, maya, priya, sam).length, 0, '10 pm in Sydney'); later(0.5); assert.equal(tick().length, 1);
tabs.web_push.rows.length = 1; fresh(); at('2027-10-04T12:00:00Z'); moved(maya, jon); clock += 20 * 864e5; moved(maya); assert.equal(tick().length, 0, 'gone for 20 days');
// 8. time zones: the clock counts real hours, so nobody is asked after two and a half days
fresh(); at('2027-11-01T23:30:00Z'); moved(maya, jon); clock += 2.6 * 864e5; moved(maya); assert.equal(tick().length, 0); clock += 0.5 * 864e5; assert.equal(tick().length, 1);
// 9. bad input, old apps, deleting
breaks(jon, [{ from: 'x' }, { from: '2027-01-05', until: '2027-01-01' }, null, { from: '2027-01-01', until: '2027-01-03', why: 'flu' }]); assert.equal(tabs.breaks.rows.find((r) => r[0] === jon)[2], '[{"from":"2027-01-01","until":"2027-01-03"}]');
assert.equal(call('chat_unread', jon, { seen: {} }).breaks_ok, undefined); assert.equal(tabs.breaks.rows.filter((r) => r[0] === jon).length, 1);
post({ type: 'breaks', row: { id: maya, person_id: maya, list: '[]' } }); assert(!tabs.breaks.rows.some((r) => r[0] === maya)); // not through the open door
call('delete_me', jon); for (const t of ['breaks', 'asks', 'days']) assert(!tabs[t].rows.some((r) => r.includes(jon)), t);

// ---- on the phone: breaks.js and the weekly streak (runs on today's real date)
const d = (n) => br.shift(br.today(), -n), wk = (n) => { const m = br.monday(br.today()); return br.shift(m, -7 * n); };
const week = (n, c = 3) => Array.from({ length: c }, (_, i) => br.shift(wk(n), i));
const days = new Set([...week(1), ...week(3), ...week(4)]);
assert.equal(stats(days, 3).streak, 1); assert.equal(stats(days, 3, [{ from: wk(2), until: br.shift(wk(2), 6) }]).streak, 3); assert.equal(stats(days, 3, [{ from: br.shift(wk(2), 3), until: br.shift(wk(2), 3) }]).streak, 3, 'one sick day is enough');
assert.equal(stats(new Set([...week(3), ...week(4)]), 3, [{ from: wk(2), until: '' }]).streak, 2, 'open break');
assert.equal(br.current([{ from: d(2), until: '' }]).from, d(2)); assert.equal(br.current([{ from: d(2), until: d(0) }])?.until, d(0)); assert.equal(br.current([{ from: d(5), until: d(1) }]), undefined);
assert.deepEqual(br.end([{ from: d(9), until: d(8) }, { from: d(2), until: '' }]), [{ from: d(9), until: d(8) }, { from: d(2), until: d(1) }]); assert.deepEqual(br.end([{ from: d(0), until: '' }]), []);
assert.deepEqual(br.settle([{ from: d(6), until: '' }], d(2)), [{ from: d(6), until: d(3) }]); assert.deepEqual(br.settle([{ from: d(6), until: '' }], d(6)), [{ from: d(6), until: '' }]);
assert.equal(br.backAfter([], d(5)), true); assert.equal(br.backAfter([], d(4)), false); assert.equal(br.backAfter([], ''), false); assert.equal(br.backAfter([{ from: d(3), until: d(1) }], d(4)), true); assert.equal(br.backAfter([{ from: d(8), until: '' }], d(9)), false);
assert.equal(br.backAfter([], d(0)), false);
console.log('say hi and breaks: all checks passed');
