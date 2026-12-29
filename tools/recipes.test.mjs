// Checks meal photos and Our recipes in the real Google Sheet script, with a pretend Sheet: node tools/recipes.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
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
const pic = (n) => 'data:image/jpeg;base64,' + n.repeat(8), board = (p) => call('group_board', p, { group: g }), R = (a, p, o = {}) => call('recipe_' + a, p, { group: g, ...o });
const list = (p) => R('list', p).recipes, get = (p, recipe) => R('get', p, { recipe }).recipe, blobs = (k) => (tabs.blobs?.rows || []).slice(1).filter((r) => r[0].startsWith(k)).length;
const zg = call('group_mine', zed).groups[0].id; assert.equal(board(maya).recipes, 0);

// 1. a meal is a photo with a name; a workout photo can't become a recipe
let key = call('photo_post', priya, { groups: [g], image: pic('A'), caption: 'Chickpea curry', meal: true }).photo;
const work = call('photo_post', priya, { groups: [g], image: pic('B'), caption: 'Run' }).photo;
let f = board(maya).feed; assert.deepEqual(f.filter((x) => x.kind === 'photo').map((x) => x.meal).sort(), [false, true]);
let v = call('photo_get', maya, { photo: key, group: g }); assert.equal(v.meal, true); assert.equal(v.recipe, ''); assert.equal(call('photo_get', maya, { photo: work, group: g }).meal, undefined);
no('recipe_save', maya, { group: g, photo: work, title: 'Run' }, /expired/); no('recipe_save', zed, { group: zg, photo: key, title: 'x' }, /expired/); no('recipe_list', zed, { group: g }, /not in this group/);
// 2. saving someone's meal: it is still theirs, they are told once, saving twice is the same one
pushed.length = 0; let id = R('save', maya, { photo: key, title: 'Chickpea curry', thumb: pic('T') }).id; assert.equal(R('save', jon, { photo: key, title: 'Other' }).id, id); assert.equal(pushed.length, 1); assert.equal(pushed[0][0], priya); assert.match(pushed[0][1].body, /Maya saved your Chickpea curry/);
assert.equal(call('photo_get', jon, { photo: key, group: g }).recipe, id); let r = get(jon, id); assert.deepEqual([r.by, r.mine, r.how, r.image, r.edit, r.remove], ['Priya', false, '', pic('A'), false, false]);
assert(!JSON.stringify([list(jon), r, board(jon)]).includes('0000-0000'), 'no phone ids leave the server');
// 3. the cook adds how; only the cook and whoever saved it can; other parts stay
R('save', priya, { recipe: id, title: 'Chickpea curry', how: '- 1 onion\n- 2 cans <b>chickpeas</b>' }); r = get(jon, id); assert.equal(r.how, '- 1 onion\n- 2 cans  b chickpeas /b'); assert.equal(r.image, pic('A')); no('recipe_save', jon, { group: g, recipe: id, title: 'x' }, /Only the cook/); no('recipe_off', jon, { group: g, recipe: id }, /Only the cook/); assert(get(maya, id).edit);
R('save', maya, { recipe: id, title: 'Curry', how: 'Simmer', how_image: pic('H') }); assert.equal(get(jon, id).howImg, pic('H')); R('save', maya, { recipe: id, title: 'Curry', how_image: pic('I') }); assert.equal(get(jon, id).howImg, pic('I')); assert.equal(blobs('recipe:'), 2, 'the old picture went');
R('save', maya, { recipe: id, title: 'Curry', how_image: '' }); assert.equal(get(jon, id).howImg, ''); assert.equal(blobs('recipe:'), 1);
// 4. hearts, one each; most loved first
R('love', jon, { recipe: id, on: true }); R('love', jon, { recipe: id, on: true }); R('love', sam, { recipe: id, on: true }); later(0.1); const soup = R('save', sam, { title: 'Soup', how: '=1+1' }).id; assert.deepEqual(list(jon).map((x) => [x.title, x.hearts, x.loved]), [['Curry', 2, true], ['Soup', 0, false]]); assert.equal(get(jon, soup).how, '=1+1'); assert.match(tabs.recipes.rows.at(-1)[5], /^'=/); R('love', jon, { recipe: id, on: false }); assert.equal(get(jon, id).hearts, 1);
f = board(maya).feed.filter((x) => x.kind === 'recipe'); assert.deepEqual(f.map((x) => [x.name, x.text, x.recipe]), [['Sam', 'Soup', soup]]);
// 5. bad input
no('recipe_save', sam, { group: g, title: ' ' }, /name first/); no('recipe_save', sam, { group: g, title: 'x', image: 'data:text/html;base64,AA' }, /too big/); no('recipe_save', sam, { group: g, title: 'x', how_image: pic('A').padEnd(700100, 'A') }, /too big/); no('recipe_get', zed, { group: zg, recipe: id }, /taken out/); no('photo_post', sam, { groups: [g], image: pic('A'), meal: true, recipe: { title: '' } }, /name first/); assert.equal(R('save', sam, { title: 'Tiny', thumb: 'javascript:1' }).id.length, 36); assert.equal(list(sam).find((x) => x.title === 'Tiny').thumb, '');
// 6. posting and saving in one go, in two groups; meals and other photos each have their own daily limit
call('group_join', sam, { group: zg, display_name: 'Sam' }); call('photo_post', sam, { groups: [g, zg], image: pic('C'), caption: 'Salad', meal: true, recipe: { title: 'Salad', how: 'Mix', thumb: pic('T') } }); assert.equal(call('recipe_list', zed, { group: zg }).recipes.length, 1); assert(list(jon).some((x) => x.title === 'Salad' && x.by === 'Sam')); assert.equal(board(jon).feed.filter((x) => x.text === 'Salad' && x.kind === 'recipe').length, 0);
for (let i = 0; i < 2; i++) call('photo_post', sam, { groups: [g], image: pic('D'), meal: true }); no('photo_post', sam, { groups: [g], image: pic('D'), meal: true }, /3 meals/); call('photo_post', sam, { groups: [g], image: pic('D') });
// 7. the photo goes after a few days, the recipe stays, also when the cook leaves the group
later(7); assert.match(post({ action: 'photo_get', person_id: maya, photo: key, group: g }).error, /expired/); assert.equal(get(maya, id).image, pic('A')); call('group_leave', priya, { group: g }); assert.equal(get(jon, id).by, 'Priya');
// 8. taking it out removes its pictures and hearts; the owner can too
const n = blobs('recipe:'); R('off', maya, { recipe: id }); assert.equal(blobs('recipe:'), n - 1); assert(!tabs.photo_reacts.rows.some((x) => x[1] === 'recipe:' + id)); no('recipe_get', jon, { group: g, recipe: id }, /taken out/); R('off', maya, { recipe: soup });
// 9. full book, the closed door, deleting
while (list(jon).length < 60) R('save', jon, { title: 'More' }); no('recipe_save', jon, { group: g, title: 'x' }, /full/); assert(call('photo_post', jon, { groups: [g], image: pic('E'), meal: true, recipe: { title: 'Late' } }).full);
post({ type: 'recipes', row: { id: 'x', group_id: g } }); assert(!tabs.recipes.rows.some((x) => x[0] === 'x')); call('delete_me', sam); assert(!tabs.recipes.rows.some((x) => x.includes(sam))); assert.equal(blobs('recipe:'), 0); call('delete_me', maya); assert(!tabs.recipes.rows.some((x) => x[1] === g));
console.log('recipes: all checks passed');
