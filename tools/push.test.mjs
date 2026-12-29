// Runs the real Google Sheet script against a pretend Sheet and checks phone notifications end to end: node tools/push.test.mjs
import vm from 'node:vm'; import fs from 'node:fs'; import crypto from 'node:crypto'; import assert from 'node:assert';
const b64 = (b) => Buffer.from(b).toString('base64url'), sig = (b) => Array.from(b, (x) => (x > 127 ? x - 256 : x)), buf = (a) => Buffer.from(a.map((x) => x & 255));
const tabs = {}, props = {}, cache = {}, triggers = []; let sent = [], reply = () => 201, uses = 0, locked = false, clock = Date.now();
const tab = (name) => (tabs[name] ??= { rows: [], getLastRow() { return this.rows.length; }, appendRow(r) { this.rows.push(r.slice()); }, deleteRow(i) { this.rows.splice(i - 1, 1); }, setFrozenRows() {},
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; },
  getRange(r, c, h = 1, w = 1) { const me = this; return { setFontWeight() {}, getValues: () => me.rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)), setValue(v) { me.rows[r - 1][c - 1] = v; }, setValues(v) { v.forEach((row, i) => { me.rows[r - 1 + i] ??= []; row.forEach((x, j) => { me.rows[r - 1 + i][c - 1 + j] = x; }); }); } }; } });
const ss = { getSheetByName: (n) => tabs[n] || null, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC', getName: () => 'x' };
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const ctx = vm.createContext({
  console, Date: FakeDate, SpreadsheetApp: { getActiveSpreadsheet: () => ss },
  LockService: { getScriptLock: () => ({ waitLock() { locked = true; }, tryLock() { return (locked = true); }, releaseLock() { locked = false; } }) },
  ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, setProperties: (o) => Object.assign(props, o), deleteProperty: (k) => { delete props[k]; } }) },
  ScriptApp: { getProjectTriggers: () => triggers, newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push({ getHandlerFunction: () => f }) }) }) }) },
  MailApp: { getRemainingDailyQuota: () => 100 },
  UrlFetchApp: { getRequest() {}, fetchAll(l) { assert(!locked, 'sending must not hold the lock'); uses++; sent.push(...l); return l.map((r) => ({ getResponseCode: () => reply(r) })); } },
  Utilities: { DigestAlgorithm: { SHA_256: 1 }, getUuid: () => crypto.randomUUID(), newBlob: (s) => ({ getBytes: () => sig(Buffer.from(s)) }),
    base64Encode: (a) => (typeof a === 'string' ? Buffer.from(a) : buf(a)).toString('base64'), base64EncodeWebSafe: (a) => buf(a).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64DecodeWebSafe: (s) => { assert(s.length % 4 === 0, 'padding'); return sig(Buffer.from(s, 'base64url')); },
    computeDigest: (_, a) => sig(crypto.createHash('sha256').update(typeof a === 'string' ? a : buf(a)).digest()), computeHmacSha256Signature: (v, k) => sig(crypto.createHmac('sha256', buf(k)).update(buf(v)).digest()),
    formatDate: (d, tz, f) => (f === 'H' ? String(+new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)) : d.toISOString().slice(0, 10)) },
});
vm.runInContext(fs.readFileSync(new URL('../backend/google-sheet-sync.gs', import.meta.url), 'utf8'), ctx);
const call = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }));

// 1. the maths against known answers: RFC 8291 section 5, and Node's own crypto
{
  const un = (s) => Array.from(Buffer.from(s, 'base64url'));
  const out = ctx.pushEncrypt({ p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    Array.from(Buffer.from('When I grow up, I want to be a watermelon')), un('DGv6ra1nlYgDCS1FRnbzlw'), BigInt('0x' + Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url').toString('hex')));
  assert.equal(b64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  for (const n of [0, 1, 15, 16, 17, 400]) { const k = crypto.randomBytes(16), iv = crypto.randomBytes(12), d = crypto.randomBytes(n), c = crypto.createCipheriv('aes-128-gcm', k, iv);
    assert.equal(b64(ctx.aesGcm([...k], [...iv], [...d])), b64(Buffer.concat([c.update(d), c.final(), c.getAuthTag()]))); }
}
// a pretend phone, able to read what is sent to it
let count = 0;
const phone = () => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16), endpoint = `https://web.push.apple.com/Q${++count}`;
  return { endpoint, sub: { endpoint, keys: { p256dh: b64(e.getPublicKey()), auth: b64(auth) } }, read(r) {
    const m = buf(r.payload), salt = m.subarray(0, 16), pub = m.subarray(21, 86), h = (k, d) => crypto.createHmac('sha256', k).update(d).digest(), ex = (s, ikm, info, n) => h(h(s, ikm), Buffer.concat([info, Buffer.from([1])])).subarray(0, n);
    const ikm = ex(auth, e.computeSecret(pub), Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), pub]), 32), ct = m.subarray(86);
    const d = crypto.createDecipheriv('aes-128-gcm', ex(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), ex(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)); d.setAuthTag(ct.subarray(-16));
    const t = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]); assert.equal(t.at(-1), 2); return JSON.parse(t.subarray(0, -1)); } }; };
const take = () => { const s = sent; sent = []; return s; };
const [maya, priya, jon, zed] = ['maya', 'priya', 'jon', 'zed'].map((n) => n + '-0000-0000');

// 2. before authorise() everything works as before and nothing is sent
const g = call({ action: 'group_create', person_id: maya, name: 'Our family', display_name: 'Maya' }).group.id;
for (const [p, n] of [[priya, 'Priya'], [jon, 'Jon']]) assert(call({ action: 'group_join', person_id: p, group: g, display_name: n }).ok);
call({ action: 'group_create', person_id: zed, name: 'Other', display_name: 'Zed' });
assert.equal(call({ action: 'chat_unread', person_id: maya, seen: {} }).push_key, '');
assert.equal(call({ action: 'webpush_on', person_id: priya, sub: phone().sub }).ok, false);
assert(call({ action: 'chat_send', person_id: maya, group: g, text: 'hi' }).ok); assert.equal(take().length, 0);

// 3. switched on
ctx.authorise(); const pub = props.PUSH_PUBLIC; ctx.authorise(); assert.equal(props.PUSH_PUBLIC, pub); assert.deepEqual(triggers.map((t) => t.getHandlerFunction()), ['pushMorning', 'pushReminders']);
const key = call({ action: 'chat_unread', person_id: maya, seen: {} }).push_key; assert.equal(key, pub);
clock = Date.parse('2027-01-05T12:00:00Z');
const P = phone(), J = phone(), M = phone(), Z = phone(), on = (person_id, ph, o = {}) => call({ action: 'webpush_on', person_id, sub: ph.sub, tz: 'Europe/London', ...o });
assert(on(priya, P, { hello: true }).ok); assert.equal(P.read(take()[0]).kind, 'hello');
assert(on(jon, J, { tz: 'Australia/Sydney' }).ok); assert(on(maya, M).ok); assert(on(zed, Z).ok); assert.equal(take().length, 0);
for (const bad of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/.push.apple.com/x']) assert.equal(call({ action: 'webpush_on', person_id: zed, sub: { ...Z.sub, endpoint: bad } }).ok, false, bad);
assert.equal(call({ action: 'webpush_on', person_id: zed, sub: { endpoint: Z.endpoint, keys: { ...Z.sub.keys, p256dh: 'B' + 'A'.repeat(86) } } }).ok, false);

// 4. a message reaches Priya only: not the sender, not another group, and Jon is asleep (11 pm in Sydney)
assert(call({ action: 'chat_send', person_id: maya, group: g, text: '=Walk at 6? 🐨 ' + 'x'.repeat(300) }).ok);
let s = take(); assert.equal(s.length, 1); assert.equal(s[0].url, P.endpoint);
let m = P.read(s[0]); assert.equal(m.title, 'Our family'); assert(m.body.startsWith('Maya: =Walk at 6? 🐨 ')); assert(m.body.endsWith('…')); assert.deepEqual(m.add, { [g]: 1 });
{ // the signature is one a notification service would accept
  const [, t, k] = s[0].headers.Authorization.match(/^vapid t=(.+), k=(.+)$/), [h, c, sg] = t.split('.'), claim = JSON.parse(Buffer.from(c, 'base64url')), raw = Buffer.from(k, 'base64url');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.subarray(1, 33)), y: b64(raw.subarray(33)) };
  assert(crypto.verify('sha256', Buffer.from(h + '.' + c), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sg, 'base64url')));
  assert.equal(claim.aud, 'https://web.push.apple.com'); assert(claim.exp * 1000 - clock < 864e5); assert.equal(k, key);
}
call({ action: 'chat_send', person_id: priya, group: g, text: 'Yes' }); s = take(); assert.equal(s.length, 1); assert.equal(s[0].url, M.endpoint);
// 5. say hi goes only to the person it was for
call({ action: 'group_cheer', person_id: maya, group: g, member: 'p2', kind: 'nudge' }); s = take(); assert.equal(s.length, 1); assert.match(P.read(s[0]).body, /Maya said hi/);
// 6. Jon's morning: one notification for both messages; the timer does nothing before 7
ctx.pushMorning(); assert.equal(take().length, 0);
clock = Date.parse('2027-01-05T20:10:00Z'); ctx.pushMorning(); s = take(); assert.equal(s.length, 1); m = J.read(s[0]); assert.equal(m.body, '2 new messages'); assert.deepEqual(m.add, { [g]: 2 });
ctx.pushMorning(); assert.equal(take().length, 0); assert.equal(props.PUSH_HELD, undefined);
// ...but not if Jon opened the app during the night, and not held at all with quiet nights off
clock = Date.parse('2027-01-05T13:00:00Z'); call({ action: 'chat_send', person_id: maya, group: g, text: 'late' }); take();
call({ action: 'chat_unread', person_id: jon, seen: {} }); clock = Date.parse('2027-01-05T21:00:00Z'); ctx.pushMorning(); assert.equal(take().length, 0);
clock = Date.parse('2027-01-05T13:00:00Z'); on(jon, J, { tz: 'Australia/Sydney', quiet: false }); call({ action: 'chat_send', person_id: maya, group: g, text: 'late' }); assert.equal(take().length, 2);
// 7. trouble: refused text falls back to an empty ping, a dead phone is removed, a crash never loses the message
reply = (r) => (r.payload ? 400 : 201); call({ action: 'chat_send', person_id: maya, group: g, text: 'x' }); s = take(); assert.equal(s.length, 4); assert(!s[3].payload && !s[3].headers['Content-Encoding']); assert(tabs.web_push.rows.some((r) => r[8] === '400/201'));
reply = (r) => (r.url === J.endpoint ? 410 : 201); call({ action: 'chat_send', person_id: maya, group: g, text: 'x' }); take(); assert(!tabs.web_push.rows.some((r) => r[2] === J.endpoint)); assert(tabs.web_push.rows.some((r) => r[2] === P.endpoint));
reply = () => { throw new Error('down'); }; const e = console.error; console.error = () => {}; assert(call({ action: 'chat_send', person_id: maya, group: g, text: 'x' }).ok); console.error = e; reply = () => 201; take();
// 8. off, leaving, and deleting
assert(call({ action: 'webpush_off', person_id: maya, endpoint: P.endpoint }).ok); assert(tabs.web_push.rows.some((r) => r[2] === P.endpoint), 'only your own phone');
call({ action: 'webpush_off', person_id: priya, endpoint: P.endpoint }); call({ action: 'chat_send', person_id: maya, group: g, text: 'x' }); assert.equal(take().length, 0);
on(priya, P); call({ action: 'group_leave', person_id: priya, group: g }); call({ action: 'chat_send', person_id: maya, group: g, text: 'x' }); assert.equal(take().length, 0);
call({ action: 'delete_me', person_id: priya }); assert(!tabs.web_push.rows.some((r) => r[1] === priya));
const t0 = performance.now(); for (let i = 0; i < 10; i++) ctx.pushEncrypt(P.sub.keys, Array(200).fill(65));
console.log(`push: all checks passed (${((performance.now() - t0) / 10).toFixed(0)} ms to encrypt one)`);
