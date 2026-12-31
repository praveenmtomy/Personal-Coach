// Runs the same rules as the Google Sheet script, on a real database.
// One request: read the rows it needs, run the rules in memory, write back what changed in one go. If someone else changed
// one of those rows meanwhile, it starts again, so nothing gets lost and nobody has to stand in line.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { makeLogic } from './logic.js';
import { TIMES, NUMBERS } from './types.js';

class Need extends Error { constructor(what) { super('needs ' + what); } }
const fmts = {};
const parts = (d, tz) => {
  let f = fmts[tz];
  if (!f) { const make = (z) => new Intl.DateTimeFormat('en-GB', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); try { f = make(tz); } catch { f = make('UTC'); } fmts[tz] = f; }
  return Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
};
const formatDate = (d, tz, f) => { const p = parts(d, tz); if (f === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`; if (f === 'H') return String(Number(p.hour)); if (f === 'HH:mm') return `${p.hour}:${p.minute}`; throw new Error('date format ' + f); };
const signed = (b) => Array.from(b, (x) => (x > 127 ? x - 256 : x)), buf = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((x) => x & 255)));

// Tables, blobs and props read so far for one request, plus what the rules changed
function sheets(seen, opts) {
  const D = opts.Date, needs = { tables: new Set(), blobs: new Set() }, tabs = {}, blobPut = {}, blobDel = new Set(), props = {};
  const isNum = (t, c) => (NUMBERS[t] || []).includes(c);
  const fromDb = (t, c, v) => (v === null || v === undefined ? '' : TIMES.includes(c) ? new D(v) : v);
  const cell = (v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v); // like the Sheet: a leading ' only means "this is text"
  let TABS = null;
  const tab = (t) => {
    if (!TABS[t]) return null; if (tabs[t]) return tabs[t];
    if (!seen.tables[t]) { needs.tables.add(t); throw new Need(t); }
    const cols = TABS[t], rows = seen.tables[t].map((r) => { const v = cols.map((c) => fromDb(t, c, r[c])); return { v, was: v.slice(), id: r.id, rev: r.rev }; });
    const put = (row, i, v) => { if (i < cols.length) row.v[i] = cell(v); };
    return (tabs[t] = { t, cols, rows, start: rows.slice(),
      getLastRow: () => rows.length + 1, setFrozenRows() {}, deleteRow(n) { if (n > 1) rows.splice(n - 2, 1); },
      appendRow(r) { rows.push({ v: cols.map((_, i) => cell(r[i] === undefined ? '' : r[i])) }); },
      getDataRange: () => ({ getValues: () => [cols.slice(), ...rows.map((r) => r.v.slice())] }),
      getRange: (n, c, h = 1, w = 1) => ({ setFontWeight() {},
        getValues: () => rows.slice(n - 2, n - 2 + h).map((r) => r.v.slice(c - 1, c - 1 + w)),
        setValue(v) { if (n > 1) put(rows[n - 2], c - 1, v); },
        setValues(m) { if (n > 1) m.forEach((line, i) => line.forEach((v, j) => put(rows[n - 2 + i], c - 1 + j, v))); } }) });
  };
  const ss = { getSheetByName: tab, insertSheet: tab, getSpreadsheetTimeZone: () => 'UTC', getName: () => '', toast() {} };
  let n = 0;
  const env = {
    Date: D, Math: opts.Math || Math, console: { error: (m) => { if (!needs.tables.size && !needs.blobs.size) console.error(m); } },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss }, LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    ContentService: null, CacheService: null,
    PropertiesService: { getScriptProperties: () => ({
      getProperty(k) {
        if (k === 'PUSH_HELD') return '1';
        if (['PEPPER', 'PUSH_PUBLIC', 'PUSH_PRIVATE'].includes(k)) { const v = opts.secrets[k]; if (!v && k === 'PEPPER') throw new Error('PEPPER is not set'); return v || null; }
        return props[k] ?? seen.props[k] ?? null;
      },
      setProperty(k, v) { if (k !== 'PUSH_HELD') props[k] = String(v); }, deleteProperty() {} }) },
    Utilities: { DigestAlgorithm: { SHA_256: 1 }, getUuid: () => (opts.uuid ? opts.uuid(n++) : randomUUID()), formatDate,
      computeDigest: (_, s) => signed(createHash('sha256').update(buf(s)).digest()), computeHmacSha256Signature: (v, k) => signed(createHmac('sha256', buf(k)).update(buf(v)).digest()),
      base64Encode: (a) => buf(a).toString('base64'), base64EncodeWebSafe: (a) => buf(a).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: (s) => signed(Buffer.from(s, 'base64url')), newBlob: (s) => ({ getBytes: () => signed(Buffer.from(String(s), 'utf8')) }) },
    blobGet(k) { if (k in blobPut) return blobPut[k]; if (blobDel.has(k)) return null; if (!(k in seen.blobs)) { needs.blobs.add(k); throw new Need(k); } return seen.blobs[k]; },
    blobPut(k, v) { blobPut[k] = v; blobDel.delete(k); }, blobDel(k) { delete blobPut[k]; blobDel.add(k); },
  };
  const toDb = (t, c, v) => (v === '' || v === null || v === undefined ? (TIMES.includes(c) || isNum(t, c) ? null : '') : v instanceof D ? v.toISOString() : isNum(t, c) ? Number(v) : String(v));
  const blobRow = (k, v) => { const m = /^(data:[a-z0-9/;=.,-]+;base64,)([A-Za-z0-9+/=]*)$/i.exec(v); return m ? { key: k, prefix: m[1], text: m[2] } : /^(photo|recipe):/.test(k) ? { key: k, prefix: '', text: v } : { key: k, text: v }; };
  const same = (a, b) => a === b || (a instanceof D && b instanceof D && +a === +b);
  const changes = () => {
    const dels = [], ops = [];
    Object.values(tabs).forEach(({ t, cols, rows, start }) => {
      const kept = new Set(rows); start.forEach((r) => { if (!kept.has(r) || String(r.v[0]) !== r.id) dels.push({ t, op: 'del', id: r.id }); });
      rows.forEach((r) => {
        const row = {}, moved = r.was && String(r.v[0]) !== r.id;
        cols.forEach((c, i) => { if (!r.was || moved || !same(r.v[i], r.was[i])) row[c] = toDb(t, c, r.v[i]); });
        if (!r.was || moved) ops.push({ t, op: 'new', row, id: row.id }); else if (Object.keys(row).length) ops.push({ t, op: 'set', id: r.id, rev: r.rev, row });
      });
    });
    return { ops: dels.concat(ops), blobPut: Object.entries(blobPut).map(([k, v]) => blobRow(k, String(v))), blobDel: [...blobDel], props };
  };
  return { env, needs, changes, setTabs: (T) => { TABS = T; } };
}

// Requests about one group only read that group
const ONE = new Set(['group_board', 'group_join', 'group_leave', 'group_edit', 'group_remove', 'group_cheer', 'chat_list', 'chat_send', 'chat_photo', 'chat_react', 'chat_delete', 'chal_mark', 'buddy_ask',
  'plan_add', 'plan_reply', 'plan_off', 'daily_answer', 'recipe_list', 'recipe_get', 'recipe_save', 'recipe_love', 'recipe_off']);
const learned = {}; // which tables an action turned out to need, so the next request reads them in one go
let ACTIONS = null;

/* db.load(p) and db.save(p) call the two database functions. opts: { db, secrets, Date?, uuid?, Math? }
   run(logic) does the work and returns the answer. Returns { res, push, report, changed } */
async function transact(opts, scope, key, run, check) {
  for (let clash = 0; clash < 8; clash++) {
    const seen = { tables: {}, blobs: {}, props: {} };
    let want = { tables: learned[key] || [], blobs: [] };
    for (let step = 0; step < 60; step++) {
      if (step === 0 || want.tables.length || want.blobs.length) { const got = await opts.db.load({ ...scope, now: opts.Date.now(), ...want }); Object.assign(seen.tables, got.tables); Object.assign(seen.blobs, got.blobs); seen.props = got.props; }
      const s = sheets(seen, opts), logic = makeLogic(s.env); s.setTabs(logic.TABS); ACTIONS = logic.GROUP_ACTIONS;
      let res, err = null; try { res = run(logic); } catch (e) { err = e; }
      if (s.needs.tables.size || s.needs.blobs.size) { want = { tables: [...s.needs.tables], blobs: [...s.needs.blobs] }; continue; } // also when the rules caught the error themselves
      if (err) throw err;
      learned[key] = [...new Set([...(learned[key] || []), ...Object.keys(seen.tables)])];
      const c = s.changes(), set = new Set(c.ops.filter((o) => o.op !== 'new').map((o) => o.t + o.id));
      const checks = check ? (seen.tables[check] || []).filter((r) => !set.has(check + r.id)).map((r) => ({ t: check, id: r.id, rev: r.rev })) : [];
      if (c.ops.length || c.blobPut.length || c.blobDel.length || Object.keys(c.props).length || checks.length) { const r = await opts.db.save({ ...c, checks }); if (r.conflict) break; }
      return { res, push: logic.takePush(), mail: logic.takeMail(), report: logic.newReport(), changed: c.ops, seen };
    }
  }
  throw new Error('Busy right now. Try again');
}

/* ----- For the person who looks after FitBurrow (props: admins = their phone id). Needs their PIN as well, every time ----- */
const admins = (seen) => String(seen.props.admins || '').split(',').filter(Boolean);
async function reportPush(out, opts) {
  const got = await opts.db.load({ mode: 'timer', now: opts.Date.now(), tables: ['web_push'] }), ids = admins(out.seen);
  return got.tables.web_push.filter((r) => ids.includes(r.person_id)).map((r) => ({ sub: { id: r.id, endpoint: r.endpoint, p256dh: r.p256dh.slice(2), auth: r.auth.slice(2) }, msg: { title: 'Someone sent a report', body: out.report.reason + '. Please look at it within 24 hours: Settings > Look after FitBurrow.', tag: 'report', kind: 'hi', group: '' } }));
}
async function adminAction(b, opts) {
  const me = String(b.person_id || ''), scope = { mode: 'mine', me };
  const ok = await transact(opts, scope, 'admin', (l) => { const sh = l.accountSheet(), err = l.check(sh, l.findAccount(sh, me, 1), String(b.pin_hash || '')); return err ? { ok: false, error: err } : { ok: true }; }, 'accounts');
  if (!ok.res.ok || !admins(ok.seen).includes(me)) return { ...none, res: { ok: false, error: 'Not allowed' } };
  if (b.action === 'admin_users') return { ...none, res: { ok: true, ...(await opts.db.users()) } };
  if (b.action === 'admin_pin') { const user = String(b.user || '').trim().toLowerCase(); return transact(opts, { mode: 'mine', me, user }, 'admin_pin', (l) => { const code = l.resetCode(user); return code ? { ok: true, code } : { ok: false, error: 'There is no sign-in with that name' }; }, 'accounts'); }
  if (b.action === 'admin_decide') return transact(opts, { mode: 'timer' }, 'admin_decide', (l) => { l.decideReport(String(b.report), String(b.what)); return { ok: true }; });
  if (b.action === 'admin_reports') return transact(opts, { mode: 'timer' }, 'admin_reports', (l) => {
    const wait = l.rowsOf('reports').filter((r) => String(r.status) === 'waiting'), r = wait[0], data = r?.media ? l.blobGet('report:' + r.id) || '' : '';
    return { ok: true, waiting: wait.length, report: r ? { id: String(r.id), reason: r.reason, about: l.plain(r.about_name), group: l.plain(r.group_name), kind: r.kind, from: l.plain(r.from_name), text: l.plain(r.text), media: data } : null };
  });
  return { ...none, res: { ok: false, error: 'Unknown action' } };
}

const none = { push: [], report: null, changed: [] };
// What the "FitBurrow Watch" Shortcut sends: { type: 'watch', code, date, and one of workout, steps, minutes }. `from` is what started the Shortcut: the word "test" from the app's buttons, or something about the workout from the iPhone, which is never kept. Flat, so the Shortcut stays simple. Returns a health record, or what is wrong.
// Numbers come as text in the phone's own style: 9120.7, 9.120,7 or 9 120,7
export function watchRecord(b, now) {
  const num = (v) => { let t = String(v ?? '').replace(/[^\d.,]/g, ''); if (/^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(t) || /^\d{1,3}(,\d{2,3})+,\d{3}$/.test(t)) t = t.replace(/[.,]/g, ''); else { const p = Math.max(t.lastIndexOf('.'), t.lastIndexOf(',')); if (p >= 0) t = t.slice(0, p).replace(/[.,]/g, '') + '.' + t.slice(p + 1); } return Math.round(Number(t) || 0); };
  const code = String(b.code || '').trim(), date = String(b.date || '').slice(0, 10), t = Date.parse(date + 'T12:00:00Z');
  if (!/^[\w-]{8,80}$/.test(code)) return { error: 'That code is not right. Copy it again in FitBurrow' };
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(Math.abs(t - now) < 2.2 * 864e5)) return { error: 'The date is not right' };
  return { row: { person_id: code, date, steps: Math.min(num(b.steps), 200000), exercise_min: Math.min(num(b.minutes), 1440), workouts: num(b.workout) > 0 && !/^\s*test\b/i.test(String(b.from ?? '')) ? 1 : 0 } };
}
export async function handlePost(body, opts) {
  opts = { Date, ...opts };
  if (body && body.type === 'watch' && !body.action) { const w = watchRecord(body, opts.Date.now()); if (w.error) return { ...none, res: { ok: false, error: w.error } }; body = { type: 'health', row: w.row }; }
  if (!ACTIONS) { const s = sheets({ tables: {}, blobs: {}, props: {} }, opts); ACTIONS = makeLogic(s.env).GROUP_ACTIONS; }
  if (body && typeof body.action === 'string' && ACTIONS.includes(body.action)) {
    const me = String(body.person_id || ''), group = body.group ? String(body.group).trim().toLowerCase() : null, one = ONE.has(body.action) && group;
    const out = await transact(opts, { mode: one ? 'group' : 'mine', me, group, all: body.action === 'delete_me' }, body.action, (l) => l.groupAction(body));
    if (body.action === 'chat_unread' && out.res.ok && admins(out.seen).includes(me)) out.res.admin = true;
    if (out.report && admins(out.seen).length) out.push.push(...await reportPush(out, opts));
    return out;
  }
  if (body && /^admin_/.test(body.action)) return adminAction(body, opts);
  // the sign-in row is always checked again while saving, so guessing many PINs at once doesn't get round the limit
  if (body && body.action) {
    if (!opts.mail && body.action === 'reset_ask') return { ...none, res: { ok: true, sent: false } };
    if (!opts.mail && body.action === 'mail_add') return { ...none, res: { ok: false, error: 'Recovery emails are not switched on yet' } };
    const out = await transact(opts, { mode: 'mine', me: String(body.person_id || ''), user: String(body.user || '').trim().toLowerCase() }, 'account:' + body.action, (l) => l.account(body), 'accounts');
    if (opts.mail && out.res.ok && ['signin', 'reset', 'backup'].includes(body.action)) out.res.mail_on = true; // the app only offers a recovery email when one can be sent
    if (out.mail) try { await opts.mail(out.mail); } catch (e) { console.error('MAIL', e.message); out.res = { ok: false, error: 'The email could not be sent. Try again later' }; }
    return out;
  }
  const records = (Array.isArray(body) ? body : [body]).filter((r) => r && typeof r === 'object').slice(0, 200);
  records.forEach((r) => { if (r.type === 'health' && r.row) r.row.id = r.row.person_id + ':' + String(r.row.date).slice(0, 10); });
  const out = await transact(opts, { mode: 'ids', ids: records.map((r) => String(r.row?.id || '')).filter(Boolean) }, 'records', (l) => { records.forEach((r) => l.upsert(r)); return { ok: true, n: records.length }; });
  return out;
}
export async function handleGet(q, opts) {
  opts = { Date, ...opts };
  if (q.action === 'board') return { ok: true, week: '', people: [] };
  if (q.action === 'stats') return opts.db.stats();
  if (q.action === 'push') return { ok: true, push_key: opts.secrets.PUSH_PUBLIC || '', remind: true };
  if (q.action === 'health' && q.person) return (await transact(opts, { mode: 'mine', me: String(q.person) }, 'health', (l) => l.healthFor(q.person))).res;
  return { ok: true, app: 'fitburrow' };
}
// The timer: every 5 minutes reminders, every 30 minutes the rest. One problem never stops the other jobs
export async function handleTimer(all, opts) {
  opts = { Date, ...opts }; const push = [], errors = [];
  for (const job of all ? ['remindDue', 'morningSummary', 'missYou', 'buddyResults', 'togetherClean', 'cleanPhotos', 'cleanChat'] : ['remindDue']) {
    try { push.push(...(await transact(opts, { mode: 'timer' }, 'timer:' + job, (l) => { l[job](); return { ok: true }; })).push); } catch (e) { errors.push(job + ': ' + e.message); console.error(job, e); }
  }
  return { ...none, res: { ok: !errors.length, errors }, push };
}
