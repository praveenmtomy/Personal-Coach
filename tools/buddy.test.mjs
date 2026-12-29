// Checks the buddy week in the real Google Sheet script, with a pretend Sheet: node tools/buddy.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
import * as bud from '../buddy.js';
const tabs = {}, props = {}; let clock = Date.parse('2027-03-01T12:00:00Z'), pushed = [];
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const fmt = (d, tz, f) => f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const ctx = vm.createContext({ console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: () => '1', put() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(String(s)).digest()], base64Encode: (a) => Buffer.from(a).toString('base64'), formatDate: fmt } });
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext('pushTo = (ids, msg) => __pushed.push([Object.keys(ids)[0], msg]); pushFlush = () => {}', Object.assign(ctx, { __pushed: pushed }));
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));
const call = (action, person_id, o = {}) => { const r = post({ action, person_id, ...o }); assert(r.ok, action + ': ' + r.error); return r; };
const [maya, priya, jon, sam, zed] = ['maya', 'priya', 'jon', 'sam', 'zed'].map((n) => n + '-0000-0000');
const day = (n = 0) => new Date(clock + n * 864e5).toISOString().slice(0, 10), later = (d) => { clock += d * 864e5; };
const moved = (p, ...ns) => post(ns.map((n) => ({ type: 'days', row: { id: p + ':' + day(n), person_id: p, date: day(n), workout: '', activity: 'Walk' } })));
const no = (action, p, o, re) => { const r = post({ action, person_id: p, ...o }); assert.equal(r.ok, false, action); assert.match(r.error, re); };
const g = call('group_create', maya, { name: 'Our family', display_name: 'Maya' }).group.id;
for (const [p, n] of [[priya, 'Priya'], [jon, 'Jon'], [sam, 'Sam']]) call('group_join', p, { group: g, display_name: n });
call('group_create', zed, { name: 'Other', display_name: 'Zed' });
const board = (p) => call('group_board', p, { group: g }).buddies, home = (p) => call('group_inbox', p).buddies;
const ask = (p, member, dare = 'song') => call('buddy_ask', p, { group: g, member, dare, today: day() });
const see = (p, x = home(p)[0]) => bud.info(x, day());
assert.deepEqual(board(maya), []); assert.deepEqual(home(maya), []);

// 1. an invite: only the two of them see it, only the friend can answer
ask(maya, 'p2'); assert.equal(pushed.length, 1); assert.equal(pushed[0][0], priya); assert.match(pushed[0][1].body, /Maya wants to do a buddy week/); assert.equal(pushed[0][1].group, g);
assert.equal(see(maya).kind, 'waiting'); assert.equal(see(priya).kind, 'invite'); assert.equal(board(jon).length, 0); assert.equal(home(zed).length, 0);
no('buddy_ask', maya, { group: g, member: 'p3' }, /already asked/); no('buddy_ask', maya, { group: g, member: 'p1' }, /not found/); no('buddy_ask', zed, { group: g, member: 'p1' }, /not in this group/);
let id = home(priya)[0].id; assert(call('buddy_reply', jon, { buddy: id, yes: true }).gone); assert(call('buddy_reply', maya, { buddy: id, yes: true }).gone);
assert(!JSON.stringify(board(priya)).includes('0000-0000'), 'no phone ids leave the server');
// 2. yes: starts today for 7 days, the group can watch, both are busy, Sam's invite to Maya is answered
ask(sam, 'p1'); pushed.length = 0; call('buddy_reply', priya, { buddy: id, yes: true, today: day() }); assert.equal(pushed[0][0], maya); assert.match(pushed[0][1].body, /Priya said yes/);
assert.equal(home(sam).filter((x) => x.status === 'no').length, 1); assert.equal(board(jon).length, 1); assert.equal(see(jon, board(jon)[0]).mine, false);
no('buddy_ask', jon, { group: g, member: 'p1' }, /Maya is already/); no('buddy_ask', maya, { group: g, member: 'p3' }, /You're already/);
// 3. steps: one a day whatever you do, never more than 5, days outside the week don't count, the phone may be ahead
moved(maya, -1, 0); post({ type: 'days', row: { id: maya + ':' + day(), person_id: maya, date: day(), workout: 'yes', activity: 'Walk, Swim' } }); assert.equal(see(maya).n, 1);
post({ type: 'days', row: { id: maya + ':' + day(1), person_id: maya, date: day(1), workout: '', activity: '' } }); assert.equal(home(maya)[0].from.days.length, 1, 'an undone walk is not a step'); assert.equal(board(jon)[0].from.days.length, 1);
assert.equal(bud.info(home(maya)[0], day(), new Set([day(), day(1), day(-3)])).n, 2);
moved(priya, 0, 1, 2); later(3); assert.equal(see(priya).n, 3); assert.equal(see(priya).left, 3); assert.equal(see(maya).m, 3);
pushed.length = 0; call('buddy_say', maya, { buddy: id, note: 'Race you <b>home</b>!' }); assert.equal(pushed[0][0], priya); assert.match(tabs.cheers.rows.at(-1)[7], /^Race you\s+b home \/b !$/); assert(call('buddy_say', jon, { buddy: id, note: 'x' }).gone);
moved(maya, 0, 1, 2, 3); call('buddy_done', maya, { buddy: id }); assert.equal(home(maya)[0].done, '', 'no dare before the end');
// 4. the end: one notification each, once; the result; the dare
pushed.length = 0; ctx.buddyResults(); assert.equal(pushed.length, 0); later(4); ctx.buddyResults(); assert.deepEqual(pushed.map((x) => x[0]).sort(), [maya, priya].sort()); ctx.buddyResults(); assert.equal(pushed.length, 2);
let m = see(maya), p = see(priya); assert.equal(m.kind, 'result'); assert.equal(m.n, 5); assert.equal(m.result, 'won'); assert.equal(p.result, 'lost'); assert.deepEqual(m.past, { both: 0, me: 1, them: 0 }); assert.deepEqual(p.past, { both: 0, me: 0, them: 1 });
assert.match(bud.ending(m).join(), /You won, 5 to 3.*Priya's dare: 🎤/); assert.match(bud.ending(p).join(), /Maya won, 5 to 3.*Your dare/);
pushed.length = 0; call('buddy_done', priya, { buddy: id }); assert.match(pushed[0][1].body, /Priya did the dare/); assert(see(maya).dareDone); assert.equal(see(jon, board(jon)[0]).kind, 'result');
// a day that reaches the Sheet late still counts
moved(priya, -4, -3); assert.equal(see(priya).result, 'home'); assert.match(bud.ending(see(maya)).join(), /lantern/); assert.equal(see(maya).past.both, 1);
later(3); assert.equal(home(maya).length, 0, 'a result goes after 3 days');
// 5. again, and both ask each other at the same moment
ask(priya, 'p1', 'dance'); assert(ask(maya, 'p2').started); assert.equal(see(priya).kind, 'live'); assert.equal(home(maya)[0].dare, 'dance');
// 6. a break stops it without saying why; so does "stop"
call('chat_unread', priya, { seen: {}, breaks: [{ from: day(), until: '' }] }); assert.equal(see(maya).kind, 'off'); assert.equal(board(jon).length, 0); assert(!/break|until/i.test(JSON.stringify(board(maya))));
no('buddy_ask', priya, { group: g, member: 'p3' }, /on a break/); ask(maya, 'p3'); id = home(jon)[0].id; call('buddy_reply', jon, { buddy: id, yes: true, today: '1999-01-01' }); assert.equal(see(jon).start, day());
pushed.length = 0; call('buddy_off', jon, { buddy: id }); assert(home(maya).filter((x) => x.id === id).every((x) => x.status === 'off')); assert.equal(pushed.length, 0); later(8); ctx.buddyResults(); assert.equal(pushed.length, 0);
// 7. no, take back, no answer
ask(maya, 'p3'); id = home(jon).find((x) => x.status === 'asked').id; call('buddy_reply', jon, { buddy: id, yes: false }); assert(home(maya).some((x) => x.status === 'no')); assert(!home(jon).some((x) => x.id === id));
ask(maya, 'p3'); id = home(jon).find((x) => x.status === 'asked').id; call('buddy_off', maya, { buddy: id }); assert(!home(jon).length); ask(maya, 'p3', '<b>'); assert.equal(home(jon)[0].dare, 'none'); later(3.1); assert.equal(home(jon).length, 0); id = tabs.buddies.rows.at(-1)[0]; assert(call('buddy_reply', jon, { buddy: id, yes: true }).gone);
// 8. asleep at the end: told in the morning. Leaving the group frees the other one
ask(maya, 'p3'); id = home(jon)[0].id; call('buddy_reply', jon, { buddy: id, yes: true }); clock = Date.parse(day(7) + 'T13:00:00Z');
tab('web_push').rows = [['id', 'person_id', 'endpoint', 'p256dh', 'auth', 'tz', 'quiet', 'held', 'status', 'updated'], [maya, maya, '', '', '', 'Australia/Sydney', 'yes', '', '', new Date()]]; pushed.length = 0; ctx.buddyResults(); assert.equal(pushed.length, 0); later(0.5); ctx.buddyResults(); assert.equal(pushed.length, 2);
ask(maya, 'p3'); call('buddy_reply', jon, { buddy: home(jon).find((x) => x.status === 'asked').id, yes: true }); call('group_leave', jon, { group: g }); assert.equal(home(maya).filter((x) => x.status === 'on').length, 0); ask(maya, 'p3');
// 9. not through the open door; deleting removes it
post({ type: 'buddies', row: { id: 'x', group_id: g, from_id: maya, to_id: sam, status: 'on' } }); assert(!tabs.buddies.rows.some((r) => r[0] === 'x'));
call('delete_me', maya); assert.equal(tabs.buddies.rows.slice(1).filter((r) => r.includes(maya)).length, 0);
console.log('buddy week: all checks passed');
