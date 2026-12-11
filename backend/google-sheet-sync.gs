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
};
const BACKUP_FOLDER = 'Personal Coach backups';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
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

// Leaderboard: active days this week (Mon to Sun) and streak of weeks with 3+ active days.
function board() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rows = (name) => { const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return []; const v = sh.getDataRange().getValues(); const h = v.shift(); return v.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]]))); };
  const tz = ss.getSpreadsheetTimeZone();
  const fmt = (d) => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return fmt(x); };
  const thisWeek = monday(new Date());
  const members = rows('members').filter((m) => String(m.active) !== 'no');
  const byPerson = {};
  rows('days').forEach((d) => {
    const date = d.date instanceof Date ? fmt(d.date) : String(d.date);
    const wk = monday(new Date(date + 'T12:00:00'));
    if (!byPerson[d.person_id]) byPerson[d.person_id] = {};
    if (!byPerson[d.person_id][wk]) byPerson[d.person_id][wk] = new Set();
    byPerson[d.person_id][wk].add(date);
  });
  const steps = {};
  rows('health').forEach((h) => {
    const date = h.date instanceof Date ? fmt(h.date) : String(h.date);
    const wk = monday(new Date(date + 'T12:00:00'));
    if (Number(h.exercise_min) >= 30 || Number(h.workouts) > 0) {
      if (!byPerson[h.person_id]) byPerson[h.person_id] = {};
      if (!byPerson[h.person_id][wk]) byPerson[h.person_id][wk] = new Set();
      byPerson[h.person_id][wk].add(date);
    }
    if (wk === thisWeek) { if (!steps[h.person_id]) steps[h.person_id] = []; steps[h.person_id].push(Number(h.steps) || 0); }
  });
  const weeksBack = (n) => { const x = new Date(); x.setDate(x.getDate() - 7 * n); return monday(x); };
  const people = members.map((m) => {
    const w = byPerson[m.id] || {};
    const week = w[thisWeek] ? [...w[thisWeek]].sort() : [];
    let streak = 0; for (let i = 1; i < 52; i++) { if ((w[weeksBack(i)] || new Set()).size >= 3) streak++; else break; }
    if (week.length >= 3) streak++;
    const last4 = [1, 2, 3, 4].reduce((t, i) => t + (w[weeksBack(i)] || new Set()).size, 0);
    const st = steps[m.id] || [];
    return { id: m.id, name: m.display_name, days: week, count: week.length, streak, avg4: Math.round((last4 / 4) * 10) / 10,
      steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null };
  }).sort((a, b) => b.count - a.count || b.streak - a.streak || b.avg4 - a.avg4);
  return { ok: true, week: thisWeek, people };
}

function upsert(r) {
  const cols = TABS[r.type];
  if (!cols || !r.row || r.type === 'accounts') return;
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
