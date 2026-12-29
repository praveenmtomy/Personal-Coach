// Checks plans and the question of the day in the real Google Sheet script, with a pretend Sheet: node tools/together.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
import * as tog from '../together.js';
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
const no = (action, p, o, re) => { const r = post({ action, person_id: p, ...o }); assert.equal(r.ok, false, action); assert.match(r.error, re); };
const g = call('group_create', maya, { name: 'Our family', display_name: 'Maya' }).group.id;
for (const [p, n] of [[priya, 'Priya'], [jon, 'Jon'], [sam, 'Sam']]) call('group_join', p, { group: g, display_name: n });
call('group_create', zed, { name: 'Other', display_name: 'Zed' });
const board = (p) => call('group_board', p, { group: g }), H = 36e5, at = (h) => clock + h * H;
const add = (p, o = {}) => call('plan_add', p, { group: g, what: 'walk', place: 'park', at: at(24), off: 0, text: 'Walk at the park. Who is in?', ...o }).plan;
const h = { esc: (v) => String(v ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt()};`), avatar: (a, n) => `[${n[0]}]` };
assert.deepEqual([board(maya).plans, board(maya).daily], [[], []]);

// 1. a plan: the planner is in, the group is told once each through the chat, only members can see or touch it
let id = add(maya); assert.equal(tabs.chat.rows.length, 2); assert.equal(pushed.length, 1); assert.match(pushed[0][1].body, /Maya: Walk at the park/);
let p = board(priya).plans[0]; assert.deepEqual([p.what, p.place, p.by, p.mine, p.yes, p.no], ['walk', 'park', 'Maya', false, ['p1'], []]); assert.equal(board(maya).plans[0].mine, true);
assert(!JSON.stringify(board(priya)).includes('0000-0000'), 'no phone ids leave the server');
for (const a of ['plan_add', 'plan_reply', 'plan_off', 'daily_answer']) no(a, zed, { group: g, plan: id }, /not in this group/);
const zg = call('group_mine', zed).groups[0].id; assert(call('plan_reply', zed, { group: zg, plan: id, yes: true }).gone, 'not through another group');
// 2. answers: yes tells the planner once, a first no does not, dropping out does
pushed.length = 0; const say = (who, yes) => call('plan_reply', who, { group: g, plan: id, yes });
say(priya, true); say(priya, true); assert.equal(pushed.length, 1); assert.equal(pushed[0][0], maya); assert.match(pushed[0][1].body, /Priya is in/);
say(jon, false); assert.equal(pushed.length, 1); say(priya, false); assert.equal(pushed.length, 2); assert.match(pushed[1][1].body, /can't make your plan/); say(priya, true); say(maya, false);
p = board(sam).plans[0]; assert.deepEqual([p.yes.sort(), p.no], [['p1', 'p2'], ['p3']]);
assert.match(tog.planHtml(p, board(sam), 'p4', h), /Maya and Priya are in[\s\S]*Jon can't make it[\s\S]*data-tg="yes"/);
// 3. bad input
no('plan_add', maya, { group: g, what: 'walk', at: at(-5) }, /another time/); no('plan_add', maya, { group: g, what: 'walk', at: 'x' }, /another time/); no('plan_add', maya, { group: g, what: ' ', at: at(5) }, /what you want/);
id = add(jon, { what: '=HACK()<b>', place: '-somewhere', at: at(5) }); assert.match(tabs.plans.rows.at(-1)[3], /^'=/); p = board(maya).plans.find((x) => x.id === id); assert.equal(p.what, '=HACK() b'); assert.equal(p.place, '-somewhere');
assert.equal(tog.coming(board(maya))[0].id, id, 'soonest first'); for (const w of ['constructor', '__proto__', 'toString']) assert.doesNotMatch(tog.icon({ what: w }) + tog.title({ what: w, place: w }, 'Jon'), /undefined|function/);
// 4. calling off: only the planner; the chat says so; the replies go too
no('plan_off', maya, { group: g, plan: id }, /Only the person who made/); call('plan_off', jon, { group: g, plan: id, text: 'It is off' }); assert.equal(tabs.chat.rows.at(-1)[3], 'It is off'); assert(!tabs.plan_replies.rows.some((r) => r[1] === id)); assert(call('plan_reply', sam, { group: g, plan: id, yes: true }).gone);
for (let i = 0; i < 9; i++) add(sam, { at: at(30 + i) }); no('plan_add', sam, { group: g, what: 'run', at: at(50) }, /already has 10/);
// 5. question of the day: one answer each, can be changed, a wrong date falls back to today
const ans = (who, pick, o = {}) => call('daily_answer', who, { group: g, q: 'walk', pick, today: day(), ...o });
ans(maya, 'a'); ans(maya, 'b'); ans(priya, 'a', { today: day(1) }); ans(jon, 'a', { today: '1999-01-01' }); assert.deepEqual(board(sam).daily, [{ who: 'p1', day: day(), q: 'walk', pick: 'b' }, { who: 'p2', day: day(1), q: 'walk', pick: 'a' }, { who: 'p3', day: day(), q: 'walk', pick: 'a' }]);
no('daily_answer', maya, { group: g, q: 'walk', pick: 'c' }, /Pick one/); no('daily_answer', maya, { group: g, q: '=x', pick: 'a' }, /Pick one/); assert.equal(call('group_board', zed, { group: zg }).daily.length, 0);
// 6. old things go: from the board after two hours, from the Sheet later
later(26 / 24 + 0.01); assert.equal(board(maya).plans.length, 9); later(4); ctx.togetherClean(); assert.equal(tabs.daily.rows.length, 1); assert(tabs.plans.rows.length > 1); later(9); ctx.togetherClean(); assert.equal(tabs.plans.rows.length, 1); assert.equal(tabs.plan_replies.rows.length, 1);
// 7. someone leaves: their plan and answers go from view. Not through the open door. Deleting removes everything
id = add(priya); ans(priya, 'a'); call('group_leave', priya, { group: g }); assert.equal(board(maya).plans.length, 0); assert.equal(board(maya).daily.length, 0);
for (const t of ['plans', 'plan_replies', 'daily']) { post({ type: t, row: { id: 'x', group_id: g } }); assert(!tabs[t].rows.some((r) => r[0] === 'x')); }
add(jon); ans(jon, 'a'); call('delete_me', jon); add(maya); call('delete_me', maya); for (const t of ['plans', 'plan_replies', 'daily']) assert(!tabs[t].rows.slice(1).some((r) => r.includes(jon) || r.includes(g)), t);
// 8. the phone: a new question every day, times for people elsewhere, an old script shows nothing
const ids = Array.from({ length: 42 }, (_, i) => tog.question(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).id); assert.equal(new Set(ids).size, 42);
for (let i = 0; i < 42; i++) { const q = tog.question(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)); assert(q.text && q.a && q.b && /^[a-z]{1,12}$/.test(q.id)); }
const here = -new Date(clock).getTimezoneOffset(), e = { what: 'walk', place: 'mine', at: clock, by: 'Priya Rao', off: here }; assert.doesNotMatch(tog.when(e, clock), /your time/); assert.match(tog.when({ ...e, off: here + 600 }, clock), /^Today, .* your time \(.* for Priya\)/); assert.equal(tog.title(e, e.by), "Walk at Priya's place");
assert.equal(tog.cardHtml({ people: [] }, 'p1', day(), h), ''); assert.equal(tog.names(['A', 'B', 'C']), 'A, B and C');
console.log('together: all checks passed');
