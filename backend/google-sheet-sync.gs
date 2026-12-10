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
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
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
  const weeksBack = (n) => { const x = new Date(); x.setDate(x.getDate() - 7 * n); return monday(x); };
  const people = members.map((m) => {
    const w = byPerson[m.id] || {};
    const week = w[thisWeek] ? [...w[thisWeek]].sort() : [];
    let streak = 0; for (let i = 1; i < 52; i++) { if ((w[weeksBack(i)] || new Set()).size >= 3) streak++; else break; }
    if (week.length >= 3) streak++;
    const last4 = [1, 2, 3, 4].reduce((t, i) => t + (w[weeksBack(i)] || new Set()).size, 0);
    return { id: m.id, name: m.display_name, days: week, count: week.length, streak, avg4: Math.round((last4 / 4) * 10) / 10 };
  }).sort((a, b) => b.count - a.count || b.streak - a.streak || b.avg4 - a.avg4);
  return { ok: true, week: thisWeek, people };
}

function upsert(r) {
  const cols = TABS[r.type];
  if (!cols || !r.row || !r.row.id) return;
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
