// Checks report and block in the real Google Sheet script, with a pretend Sheet: node tools/safety.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
const tabs = {}, props = {}; let clock = Date.parse('2027-03-01T12:00:00Z'), pushed = [];
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; }); }); } }; } });
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const fmt = (d, tz, f) => f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const mails = [], shown = [];
const ctx = vm.createContext({ MailApp: { sendEmail: (...a) => mails.push(a) }, HtmlService: { createHtmlOutput: (t) => ({ setWidth: () => ({ setHeight: () => t }) }) }, console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC', getOwner: () => ({ getEmail: () => 'owner@example.com' }), getUrl: () => 'https://sheet.example', toast() {} }), getUi: () => ({ alert: (t) => shown.push(t), showModalDialog: (h, t) => shown.push(t + h) }) },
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
const pic = 'data:image/jpeg;base64,' + 'A'.repeat(8), G = { group: g }, board = (p) => call('group_board', p, G), chat = (p) => call('chat_list', p, G).messages;
const say = (p, text, o = {}) => call('chat_send', p, { ...G, text, ...o }).key, act = (a, p, kind, item, o = {}) => call(a, p, { ...G, kind, item, ...o });
const names = (p) => board(p).people.map((x) => x.name).sort().join(), id = (p, n) => board(p).people.find((x) => x.name === n).id;
const tag = 'maya:priya', blobs = (k) => (tabs.blobs?.rows || []).slice(1).filter((r) => r[0].startsWith(k)).length;
for (const p of [maya, priya, jon, sam]) post({ type: 'days', row: { id: p + ':' + day(), person_id: p, date: day(), workout: 'yes', activity: '' } });
call('group_edit', maya, { ...G, challenge: { title: 'Go', kind: 'days', target: 2, start: day(-1), end: day(3) } });

// 1. everything exists first: messages, photo, comments, hearts, note, recipe, plan, buddy week
const m1 = say(priya, 'Mean words'), m2 = say(jon, 'Hello', { media: pic }), ph = call('photo_post', priya, { groups: [g], image: pic, caption: 'Curry', meal: true, recipe: { title: 'Curry' } }).photo;
const mp = call('photo_post', maya, { groups: [g], image: pic, caption: 'Mine' }).photo; for (const p of [priya, jon]) { call('photo_comment', p, { ...G, photo: mp, text: 'From ' + p }); call('photo_react', p, { ...G, photo: mp, emoji: '🔥' }); }
call('group_cheer', priya, { ...G, member: 'p1', kind: 'cheer', note: 'Nasty note' }); const plan = call('plan_add', priya, { ...G, what: 'walk', at: clock + 864e5, off: 0 }).plan;
call('buddy_ask', priya, { ...G, member: 'p1', dare: 'none', today: day() }); call('buddy_reply', maya, { buddy: board(maya).buddies[0].id, yes: true, today: day() });
const rec = call('recipe_list', maya, G).recipes[0].id; assert.equal(board(maya).safety, 1); assert.equal(call('chat_unread', maya).groups[g].n, 2);

// 2. a report hides that one thing for the sender only, saves a copy, and emails the owner without the content
no('report_send', maya, { ...G, kind: 'chat', item: m1, reason: 'x' }, /what's wrong/); no('report_send', priya, { ...G, kind: 'chat', item: m1, reason: 'rude' }, /yours/); no('report_send', zed, { ...G, kind: 'chat', item: m1, reason: 'rude' }, /not in this group/);
no('report_send', maya, { ...G, kind: 'chat', item: 'nope', reason: 'rude' }, /isn't there/); no('report_send', maya, { ...G, kind: 'constructor', item: m1, reason: 'rude' }, /isn't there/); assert.equal(mails.length, 0);
act('report_send', maya, 'chat', m1, { reason: 'rude' }); assert.deepEqual([chat(maya).length, chat(jon).length, chat(priya).length], [1, 2, 2]);
assert.equal(mails.length, 1); assert.equal(mails[0][0], 'owner@example.com'); assert.doesNotMatch(mails[0].join(), /Mean|Priya|Maya|family/); act('report_send', maya, 'chat', m2, { reason: 'other' }); assert.equal(blobs('report:'), 1); assert.equal(chat(maya).length, 0);
const cm = call('photo_get', maya, { ...G, photo: mp }).comments[0]; act('report_send', maya, 'comment', cm.key, { reason: 'rude' }); assert.equal(call('photo_get', maya, { ...G, photo: mp }).comments.length, 1); assert.equal(board(maya).feed.find((f) => f.caption === 'Mine').comments, 1);
const note = board(maya).feed.find((f) => f.note); act('report_send', maya, 'note', note.key, { reason: 'rude' }); assert(!JSON.stringify([board(maya), call('group_inbox', maya)]).includes('Nasty')); assert(JSON.stringify(board(jon)).includes('Nasty'));

// 3. the owner decides: nothing wrong, take down, or switch groups off for that person
const decide = (kind, what) => { const r = tabs.reports.rows.find((x) => x[6] === kind && x[2] === 'waiting'); ctx.decideReport(r[0], what); return r; };
ctx.lookAtReports(); assert.match(shown.at(-1), /reports waiting[\s\S]*Rude or bullying[\s\S]*Mean words/); decide('chat', 'down'); assert.equal(chat(jon).length, 1); decide('chat', 'ok'); assert.equal(chat(jon).length, 1); assert.equal(blobs('report:'), 0);
decide('comment', 'down'); assert.equal(call('photo_get', jon, { ...G, photo: mp }).comments.length, 1); decide('note', 'down'); assert(!JSON.stringify(board(jon)).includes('Nasty')); ctx.lookAtReports(); assert.match(shown.at(-1), /No reports/);
say(sam, '<img src=x onerror=alert(1)>"'); act('report_send', jon, 'chat', chat(jon).at(-1).key, { reason: 'spam' }); ctx.lookAtReports(); assert.doesNotMatch(shown.at(-1), /<img src=x/); decide('chat', 'ok');

// 4. block: both ways, in every group, never told; short ids and the challenge total stay as they were
const before = board(jon), sent = pushed.length; act('block_on', maya, 'photo', ph); assert.equal(pushed.length, sent, 'nobody is told');
assert.equal(names(maya), 'Jon,Maya,Sam'); assert.equal(names(priya), 'Jon,Priya,Sam'); assert.equal(names(jon), 'Jon,Maya,Priya,Sam'); assert.equal(id(maya, 'Jon'), id(jon, 'Jon')); assert.deepEqual(board(jon).people.map((x) => x.id), before.people.map((x) => x.id));
const total = (p) => board(p).people.reduce((t, x) => t + x.progress, board(p).others?.progress || 0); assert.deepEqual([total(maya), total(priya), total(jon)], [4, 4, 4]); assert.equal(board(jon).others, undefined);
for (const [p, other] of [[maya, 'Priya'], [priya, 'Maya']]) { const all = JSON.stringify([{ ...board(p), members: 0, group: 0 }, chat(p), call('group_inbox', p), call('recipe_list', p, G)]); assert(!all.includes(other), p + ' still sees ' + other); }
no('photo_get', maya, { ...G, photo: ph }, /expired/); no('photo_react', priya, { ...G, photo: mp, emoji: '🔥' }, /expired/); no('recipe_get', maya, { ...G, recipe: rec }, /taken out/); assert(call('plan_reply', maya, { ...G, plan, yes: true }).gone);
no('group_cheer', priya, { ...G, member: 'p1', kind: 'nudge' }, /not found/); no('buddy_ask', priya, { ...G, member: 'p1', today: day() }, /not found/); assert(tabs.buddies.rows.slice(1).every((r) => r[5] === 'off'));
let v = call('photo_get', maya, { ...G, photo: mp }); assert.deepEqual([v.comments.length, v.reacts['🔥']], [1, 1]);
pushed.length = 0; vm.runInContext('pushTo = (ids, msg) => __pushed.push([Object.keys(ids).sort().join(), msg])', ctx); say(priya, 'hi'); assert.equal(pushed[0][0], [jon, sam].sort().join()); assert.equal(call('chat_unread', maya).groups[g].n, 1);
const g2 = call('group_create', priya, { name: 'Two', display_name: 'Pri' }).group.id; call('group_join', maya, { group: g2, display_name: 'May' }); assert.equal(call('group_board', maya, { group: g2 }).people.length, 1); // every group, also later ones
assert.deepEqual(board(maya).members.map((x) => x.name).sort(), ['Jon', 'Priya', 'Sam']); assert.equal(board(jon).members, undefined);
// only my own list, no phone ids, and only I can undo
let l = call('block_list', maya).blocked; assert.deepEqual(l.map((x) => x.name), ['Priya']); assert(!JSON.stringify(l).includes('0000')); assert.deepEqual(call('block_list', priya).blocked, []); call('block_off', priya, { id: l[0].id }); assert.equal(names(maya), 'Jon,Maya,Sam');
call('block_off', maya, l[0]); assert.equal(names(maya), 'Jon,Maya,Priya,Sam');
// the owner can take out someone who blocked them
act('block_on', sam, 'person', id(sam, 'Maya')); assert.equal(names(maya), 'Jon,Maya,Priya'); call('group_remove', maya, { ...G, member: board(maya).members.find((x) => x.name === 'Sam').id }); assert.equal(names(jon), 'Jon,Maya,Priya');

// 5. switched off: can't post, read or rejoin, can still leave and delete; clearing the status lets them back in
act('report_send', jon, 'person', id(jon, 'Priya'), { reason: 'violent', block: true }); assert.equal(names(jon), 'Jon,Maya'); decide('person', 'stop');
no('chat_send', priya, { ...G, text: 'x' }, /switched off/); no('group_board', priya, G, /switched off/); no('group_create', priya, { name: 'a', display_name: 'b' }, /switched off/); const row = tabs.reports.rows.find((r) => r[2] === 'stopped'); row[2] = ''; board(priya); row[2] = 'stopped'; call('group_leave', priya, G);
// 6. not through the open door, a daily limit, and Delete my data
for (const t of ['blocks', 'reports']) { post({ type: t, row: { id: 'x' } }); assert(!tabs[t].rows.some((r) => r[0] === 'x')); }
const keys = Array.from({ length: 21 }, (_, i) => say(maya, 'm' + i)); keys.slice(0, 18).forEach((k) => act('report_send', jon, 'chat', k, { reason: 'other' })); no('report_send', jon, { ...G, kind: 'chat', item: keys[20], reason: 'other' }, /a lot of reports/);
call('delete_me', jon); assert(!JSON.stringify([tabs.reports.rows, tabs.blocks.rows]).includes(jon)); assert(tabs.reports.rows.some((r) => r[7] === 'm3' && r[9] === ''), 'an open report outlives its sender'); call('delete_me', priya); assert(!JSON.stringify(tabs).includes(priya)); assert.equal(blobs('report:'), 0);
console.log('report and block: all good');
