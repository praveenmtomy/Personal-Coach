/**
 * Personal Coach: Google Sheet backup.
 * Paste this into Extensions > Apps Script of a new Google Sheet, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Copy the web app URL into the app's config.js as SYNC_URL.
 *
 * The app posts one JSON record at a time. Each record has a stable id, so sending it again
 * updates the same row instead of adding a duplicate.
 */
const TABS = {
  people: ['id', 'name', 'age', 'sex', 'height_cm', 'start_weight_kg', 'goal', 'experience', 'days_per_week', 'minutes', 'trains_at', 'pain_areas', 'health_condition', 'doctor_check_needed', 'consent_at', 'updated'],
  workouts: ['id', 'person_id', 'name', 'date', 'session', 'exercises', 'sets_done', 'back_pain', 'notes', 'updated'],
  body: ['id', 'person_id', 'name', 'date', 'weight_kg', 'waist_cm', 'updated'],
  activities: ['id', 'person_id', 'name', 'date', 'extra_activity', 'day_note', 'updated'],
  weeks: ['id', 'person_id', 'name', 'week_of', 'note', 'updated'],
  videos: ['id', 'person_id', 'name', 'date', 'exercise', 'reps', 'score', 'tracking', 'back_warnings', 'updated'],
  // Friends leaderboard: only a display name and which days someone was active. No weights or health answers.
  members: ['id', 'display_name', 'active', 'updated'],
  days: ['id', 'person_id', 'date', 'workout', 'activity', 'updated'],
  // Apple Watch / Apple Health totals for the day, sent by the iPhone Shortcut
  health: ['id', 'person_id', 'date', 'steps', 'exercise_min', 'workouts', 'updated'],
  // Sign-in: the PIN is never stored, only a slow hash of it made on the phone, hashed again here
  accounts: ['id', 'person_id', 'pin_hash', 'fails', 'locked_until', 'updated'],
  // Private friend groups. The id is the secret invite code. Members only ever see the groups they joined.
  groups: ['id', 'name', 'owner_id', 'challenge', 'updated'],
  group_members: ['id', 'group_id', 'person_id', 'display_name', 'active', 'updated'],
};
const GROUP_ACTIONS = ['group_create', 'group_join', 'group_leave', 'group_mine', 'group_board', 'group_edit', 'group_remove'];
const BACKUP_FOLDER = 'Personal Coach backups';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body && GROUP_ACTIONS.indexOf(body.action) >= 0) return out(groupAction(body));
    if (body && body.action) return out(account(body));
    const records = Array.isArray(body) ? body : [body];
    records.forEach(upsert);
    return out({ ok: true, n: records.length });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'board') return out(board());
  if (e && e.parameter && e.parameter.action === 'health' && e.parameter.person) return out(healthFor(e.parameter.person));
  return out({ ok: true, app: 'personal-coach-sync' });
}

function rowsOf(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues(), h = v.shift();
  return v.map((r, i) => { const o = Object.fromEntries(h.map((k, j) => [k, r[j]])); o._row = i + 2; return o; });
}
// The old everyone-together board now only answers with an empty list: friends see each other inside private groups.
function board() { return { ok: true, week: '', people: [] }; }

// Leaderboard for one group: active days this week (Mon to Sun), weekly streak, and challenge progress.
// Device ids never leave the server: each person gets a short id that only means something inside this group.
function groupBoard(group, members, me) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
  const fmt = (d) => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const ymd = (v) => (v instanceof Date ? fmt(v) : String(v).slice(0, 10));
  const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return fmt(x); };
  const thisWeek = monday(new Date());
  const ids = {}; members.forEach((m) => { ids[String(m.person_id)] = true; });
  const ch = parseChallenge(group.challenge);
  const byPerson = {}, workouts = {}, steps = {}, chSteps = {};
  const add = (pid, date) => {
    const wk = monday(new Date(date + 'T12:00:00'));
    if (!byPerson[pid]) byPerson[pid] = {};
    if (!byPerson[pid][wk]) byPerson[pid][wk] = {};
    byPerson[pid][wk][date] = true;
  };
  rowsOf('days').forEach((d) => {
    const pid = String(d.person_id); if (!ids[pid]) return;
    const date = ymd(d.date); add(pid, date);
    if (String(d.workout) === 'yes') { if (!workouts[pid]) workouts[pid] = {}; workouts[pid][date] = true; }
  });
  rowsOf('health').forEach((h) => {
    const pid = String(h.person_id); if (!ids[pid]) return;
    const date = ymd(h.date);
    if (Number(h.exercise_min) >= 30 || Number(h.workouts) > 0) add(pid, date);
    if (monday(new Date(date + 'T12:00:00')) === thisWeek) { if (!steps[pid]) steps[pid] = []; steps[pid].push(Number(h.steps) || 0); }
    if (ch && date >= ch.start && date <= ch.end) chSteps[pid] = (chSteps[pid] || 0) + (Number(h.steps) || 0);
  });
  const weeksBack = (n) => { const x = new Date(); x.setDate(x.getDate() - 7 * n); return monday(x); };
  const size = (o) => (o ? Object.keys(o).length : 0);
  const people = members.map((m, i) => {
    const pid = String(m.person_id), w = byPerson[pid] || {};
    const week = w[thisWeek] ? Object.keys(w[thisWeek]).sort() : [];
    let streak = 0; for (let k = 1; k < 52; k++) { if (size(w[weeksBack(k)]) >= 3) streak++; else break; }
    if (week.length >= 3) streak++;
    const last4 = [1, 2, 3, 4].reduce((t, k) => t + size(w[weeksBack(k)]), 0);
    const st = steps[pid] || [];
    let progress = null;
    if (ch) {
      if (ch.kind === 'steps') progress = chSteps[pid] || 0;
      else {
        const pool = ch.kind === 'workouts' ? (workouts[pid] || {}) : Object.assign({}, ...Object.values(w));
        progress = Object.keys(pool).filter((d) => d >= ch.start && d <= ch.end).length;
      }
    }
    return { id: 'p' + (i + 1), me: pid === String(me), owner: pid === String(group.owner_id), name: m.display_name, days: week, count: week.length, streak,
      avg4: Math.round((last4 / 4) * 10) / 10, steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null, progress };
  }).sort((a, b) => b.count - a.count || b.streak - a.streak || b.avg4 - a.avg4);
  return { ok: true, week: thisWeek, people, challenge: ch };
}
function parseChallenge(v) {
  try { const c = typeof v === 'string' && v ? JSON.parse(v.replace(/^'/, '')) : null; return c && c.start && c.end && c.target ? c : null; } catch (e) { return null; }
}

/* ---------- Private groups ---------- */
function groupSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), cols = TABS[name];
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold'); }
  return sh;
}
function newCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now());
  for (let i = 0; i < 10; i++) c += abc[(bytes[i] + 256) % abc.length];
  return c;
}
const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30);
function groupAction(b) {
  const me = String(b.person_id || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(me)) return { ok: false, error: 'Missing phone id' };
  const gs = groupSheet('groups'), ms = groupSheet('group_members');
  const groups = rowsOf('groups'), members = rowsOf('group_members');
  const find = (code) => groups.filter((g) => String(g.id) === String(code || '').trim().toLowerCase())[0];
  const activeIn = (gid) => members.filter((m) => String(m.group_id) === String(gid) && String(m.active) === 'yes');
  const myRow = (gid) => members.filter((m) => String(m.group_id) === String(gid) && String(m.person_id) === me)[0];
  const setMember = (gid, name, active) => {
    const row = [gid + ':' + me, gid, me, clean(cleanName(name)), active ? 'yes' : 'no', new Date()], r = myRow(gid);
    if (r) ms.getRange(r._row, 1, 1, row.length).setValues([row]); else ms.appendRow(row);
  };
  if (b.action === 'group_create') {
    const name = cleanName(b.name), dn = cleanName(b.display_name);
    if (!name || !dn) return { ok: false, error: 'Add a group name and your display name' };
    if (groups.filter((g) => String(g.owner_id) === me).length >= 20) return { ok: false, error: 'You already run 20 groups' };
    const id = newCode();
    gs.appendRow([id, clean(name), me, '', new Date()]);
    ms.appendRow([id + ':' + me, id, me, clean(dn), 'yes', new Date()]);
    return { ok: true, group: { id, name, owner: true } };
  }
  const g = find(b.group);
  if (!g) return { ok: false, error: 'That invite link isn\'t valid any more' };
  const owner = String(g.owner_id) === me, mine = myRow(g.id), inGroup = mine && String(mine.active) === 'yes';
  if (b.action === 'group_join') {
    const dn = cleanName(b.display_name);
    if (!dn) return { ok: false, error: 'Add a display name' };
    if (mine && String(mine.active) === 'removed') return { ok: false, error: 'The group owner removed you from this group' };
    if (!inGroup && activeIn(g.id).length >= 100) return { ok: false, error: 'This group is full' };
    setMember(g.id, dn, true);
    return { ok: true, group: { id: g.id, name: g.name, owner } };
  }
  if (b.action === 'group_mine') return { ok: true }; // kept for older phones
  if (!inGroup) return { ok: false, error: 'You\'re not in this group' };
  if (b.action === 'group_leave') { setMember(g.id, mine.display_name, false); return { ok: true }; }
  if (b.action === 'group_board') {
    const r = groupBoard(g, activeIn(g.id), me);
    r.group = { id: g.id, name: g.name, owner };
    return r;
  }
  if (!owner) return { ok: false, error: 'Only the person who made the group can change it' };
  if (b.action === 'group_edit') {
    const name = b.name !== undefined ? cleanName(b.name) || g.name : g.name;
    let ch = '';
    if (b.challenge) {
      const c = b.challenge, kind = ['days', 'workouts', 'steps'].indexOf(c.kind) >= 0 ? c.kind : 'days';
      const target = Math.max(1, Math.min(10000000, Math.round(Number(c.target) || 0)));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.start) || !/^\d{4}-\d{2}-\d{2}$/.test(c.end) || c.end < c.start) return { ok: false, error: 'Check the challenge dates' };
      ch = JSON.stringify({ title: cleanName(c.title) || 'Challenge', kind, target, start: c.start, end: c.end });
    } else if (b.challenge === undefined) ch = g.challenge;
    gs.getRange(g._row, 1, 1, 5).setValues([[g.id, clean(name), g.owner_id, ch || '', new Date()]]);
    return { ok: true };
  }
  if (b.action === 'group_remove') {
    // remove a member by the short id the board shows (p1 = first to join, and so on)
    const act = activeIn(g.id), n = Number(String(b.member || '').slice(1)) - 1, m = act[n];
    if (!m || String(m.person_id) === me) return { ok: false, error: 'Member not found' };
    ms.getRange(m._row, 5).setValue('removed');
    return { ok: true };
  }
  return { ok: false, error: 'Unknown action' };
}

function upsert(r) {
  const cols = TABS[r.type];
  if (!cols || !r.row || r.type === 'accounts' || r.type === 'groups' || r.type === 'group_members') return;
  if (r.type === 'health') {
    r.row.date = String(r.row.date).slice(0, 10);
    r.row.id = r.row.person_id + ':' + r.row.date;
    ['steps', 'exercise_min', 'workouts'].forEach((k) => { r.row[k] = Math.round(Number(r.row[k]) || 0); });
  }
  if (!r.row.id) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(r.type) || ss.insertSheet(r.type);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold'); }
  const row = cols.map((c) => (c === 'updated' ? new Date() : clean(r.row[c])));
  const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map((x) => String(x[0])) : [];
  const i = ids.indexOf(String(r.row.id));
  if (i >= 0) sh.getRange(i + 2, 1, 1, cols.length).setValues([row]);
  else sh.appendRow(row);
}
// Stop text that starts with = + - @ being run as a formula
function clean(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// One person's Apple Health days (last 90), for their own History screen
function healthFor(person) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('health');
  if (!sh || sh.getLastRow() < 2) return { ok: true, days: [] };
  const tz = ss.getSpreadsheetTimeZone(), v = sh.getDataRange().getValues(), h = v.shift();
  const cutoff = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), tz, 'yyyy-MM-dd');
  const days = v.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])))
    .filter((r) => String(r.person_id) === String(person))
    .map((r) => ({ date: r.date instanceof Date ? Utilities.formatDate(r.date, tz, 'yyyy-MM-dd') : String(r.date), steps: r.steps, exercise_min: r.exercise_min, workouts: r.workouts }))
    .filter((r) => r.date >= cutoff);
  return { ok: true, days };
}

/* ---------- Sign-in and full backups ---------- */
function pepper(h) {
  // second hash with a secret kept in Script Properties, so the Sheet alone can't be used to guess PINs
  const props = PropertiesService.getScriptProperties();
  let k = props.getProperty('PEPPER');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('PEPPER', k); }
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, k + ':' + h));
}
function accountSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), cols = TABS.accounts;
  const sh = ss.getSheetByName('accounts') || ss.insertSheet('accounts');
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); }
  return sh;
}
function findAccount(sh, key, col) {
  const n = sh.getLastRow(); if (n < 2) return null;
  const v = sh.getRange(2, 1, n - 1, TABS.accounts.length).getValues();
  for (let i = 0; i < v.length; i++) if (String(v[i][col]) === String(key)) return { row: i + 2, id: v[i][0], person_id: v[i][1], pin_hash: v[i][2], fails: Number(v[i][3]) || 0, locked: Number(v[i][4]) || 0 };
  return null;
}
function writeAcc(sh, a) { sh.getRange(a.row, 1, 1, 6).setValues([[a.id, a.person_id, a.pin_hash, a.fails, a.locked, new Date()]]); }
function check(sh, a, hash) {
  if (!a) return 'No account with that name';
  if (a.locked > Date.now()) return 'Too many tries. Wait 15 minutes';
  if (a.pin_hash !== pepper(hash)) { a.fails++; if (a.fails >= 5) { a.locked = Date.now() + 15 * 60000; a.fails = 0; } writeAcc(sh, a); return 'Wrong name or PIN'; }
  if (a.fails || a.locked) { a.fails = 0; a.locked = 0; writeAcc(sh, a); }
  return null;
}
function folder() { const it = DriveApp.getFoldersByName(BACKUP_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER); }
function account(b) {
  const sh = accountSheet(), user = String(b.user || '').trim().toLowerCase();
  if (b.action === 'signup') {
    if (!/^[a-z0-9 ._-]{2,24}$/.test(user) || !b.person_id || !b.pin_hash) return { ok: false, error: 'Use 2 to 24 letters or numbers for the name' };
    const a = findAccount(sh, user, 0);
    if (a && String(a.person_id) !== String(b.person_id)) return { ok: false, error: 'That name is taken. Try another' };
    const mine = findAccount(sh, b.person_id, 1);
    if (mine && mine.id !== user) { const err = check(sh, mine, b.old_hash || ''); if (err) return { ok: false, error: 'This phone already has a sign-in: ' + mine.id }; sh.deleteRow(mine.row); }
    const row = [user, b.person_id, pepper(b.pin_hash), 0, 0, new Date()];
    const again = findAccount(sh, user, 0);
    if (again) sh.getRange(again.row, 1, 1, 6).setValues([row]); else sh.appendRow(row);
    return { ok: true, user };
  }
  if (b.action === 'signin') {
    const a = findAccount(sh, user, 0), err = check(sh, a, b.pin_hash);
    if (err) return { ok: false, error: err };
    const f = folder().getFilesByName(a.person_id + '.json');
    return { ok: true, user, person_id: a.person_id, backup: f.hasNext() ? JSON.parse(f.next().getBlob().getDataAsString()) : null };
  }
  if (b.action === 'backup') {
    const a = findAccount(sh, b.person_id, 1), err = check(sh, a, b.pin_hash);
    if (err) return { ok: false, error: err };
    const name = a.person_id + '.json', text = JSON.stringify(b.data || {}), fd = folder(), f = fd.getFilesByName(name);
    if (f.hasNext()) f.next().setContent(text); else fd.createFile(name, text, MimeType.PLAIN_TEXT);
    return { ok: true, at: Date.now() };
  }
  return { ok: false, error: 'Unknown action' };
}

// Run this once from the Apps Script editor (pick "authorise" in the function list, press Run)
// to give the script permission to use the Sheet and the Drive backup folder.
function authorise() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  folder().getName();
  return 'OK';
}
