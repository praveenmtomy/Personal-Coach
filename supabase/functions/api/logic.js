// MADE BY tools/cloud/build.mjs from backend/google-sheet-sync.gs. Don't edit: change the .gs and build again.
// env stands in for Google's services (see core.js)
export function makeLogic(env) {
const { SpreadsheetApp, LockService, ContentService, CacheService, PropertiesService, Utilities, Date, Math, console } = env;
const UrlFetchApp = null, MailApp = null, ScriptApp = null, HtmlService = null, Charts = null;
/**
 * Fitkin: Google Sheet backend. Everything (records, sign-in backups, photos) lives in this Sheet; no Drive permission needed.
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
  accounts: ['id', 'person_id', 'pin_hash', 'fails', 'locked_until', 'updated', 'reset'], // reset = a waiting code for a forgotten PIN: its hash, until when, wrong tries
  // Private friend groups. The id is the secret invite code, until someone is removed: then the group gets a new one in "code". Members only ever see the groups they joined.
  groups: ['id', 'name', 'owner_id', 'challenge', 'updated', 'code'],
  group_members: ['id', 'group_id', 'person_id', 'display_name', 'active', 'updated', 'avatar'],
  // High-fives and nudges between members of one group (one of each per person per day). A high-five can carry a one-line note the group sees.
  cheers: ['id', 'group_id', 'from_id', 'to_id', 'date', 'kind', 'updated', 'note'],
  // Post-workout photos: the picture is kept in the "blobs" tab, shown only to the groups chosen. Deleted after PHOTO_DAYS.
  photos: ['id', 'person_id', 'group_ids', 'date', 'file_id', 'caption', 'updated', 'kind'], // kind: meal, or empty
  // Reactions and comments on a photo belong to one group: other groups the photo is in don't see them
  photo_reacts: ['id', 'photo_id', 'group_id', 'person_id', 'emoji', 'updated'],
  photo_comments: ['id', 'photo_id', 'group_id', 'person_id', 'text', 'updated'],
  // Group chat: text, plus an optional photo or 10-second video (kept PHOTO_DAYS in "blobs"). Text is deleted after 30 days.
  // reply_to = the id of the message it answers, or 'gone' when that one was deleted just before the answer was sent
  // shared = the id in "photos" when it came from Share photo, so both places show the same reactions
  chat: ['id', 'group_id', 'person_id', 'text', 'file_id', 'updated', 'media', 'reply_to', 'shared'],
  // Phones that turned notifications on: where to send, the phone's time zone, "quiet at night", and what is waiting for the morning
  web_push: ['id', 'person_id', 'endpoint', 'p256dh', 'auth', 'tz', 'quiet', 'held', 'status', 'updated', 'msgs'], // msgs: 'no' = only workout reminders
  // Workout reminders: days = "d135" (0 = Sunday), at = minutes after midnight on their clock, done = last day they trained,
  // sent = the last day a reminder went out. The "d" in front keeps the Sheet from turning these into numbers or dates.
  reminders: ['id', 'person_id', 'days', 'at', 'tz', 'done', 'sent', 'updated'],
  // Breaks people take (holiday, sick days): only the dates, never why. "list" is [{from, until}], until '' = until they're back
  breaks: ['id', 'person_id', 'list', 'updated'],
  // Someone went quiet and one friend (from_id) was asked to say hi to them (to_id). status: '' waiting, 'hi' said hi, 'no' not now
  asks: ['id', 'group_id', 'from_id', 'to_id', 'status', 'asked', 'updated'],
  // Buddy weeks between two people in one group. status: asked, on, no (not this time), off (stopped, or never answered).
  // Steps are never stored: they are counted from the "days" tab. done = who did the dare, told = both heard that the week is over
  buddies: ['id', 'group_id', 'from_id', 'to_id', 'dare', 'status', 'start', 'end', 'done', 'told', 'asked', 'updated'],
  // Plans in a group ("Walk, Saturday 8 am"). at = the moment in milliseconds, off = the planner's minutes from UTC
  plans: ['id', 'group_id', 'person_id', 'what', 'place', 'at', 'off', 'updated'],
  // Who can come: answer is yes or no
  plan_replies: ['id', 'plan_id', 'group_id', 'person_id', 'answer', 'updated'],
  // Question of the day: q = which question, pick = a or b
  daily: ['id', 'group_id', 'person_id', 'date', 'q', 'pick', 'updated'],
  // Challenges people build themselves: which days counted for one person. The phone works that out, so no distances or times are here.
  // cid = which challenge, days = a list like ["2027-01-05"] (never a bare date, or the Sheet would change it)
  chal_days: ['id', 'group_id', 'person_id', 'cid', 'days', 'updated'],
  // Our recipes: person_id = whose recipe it is, saved_by = who put it in the book. Pictures are in "blobs" and stay until the recipe is taken out
  recipes: ['id', 'group_id', 'person_id', 'saved_by', 'title', 'how', 'file_id', 'how_file', 'thumb', 'photo_id', 'added', 'updated'],
  // Photo diary: one photo per workout, only for the person who added it, kept until they delete it. The phone makes the id (person:key); the picture is in "blobs" as diary:<file_id>.
  // file_id empty = deleted, so their other phones delete it too
  diary: ['id', 'person_id', 'date', 'file_id', 'updated'],
  // Each person's time zone, so "active today" follows their own clock. Groups only see whether someone was active, never the zone
  zones: ['id', 'person_id', 'tz', 'updated'],
  // Who blocked whom. It works both ways and in every group, and the other person is never told. name = as they were called then
  blocks: ['id', 'from_id', 'to_id', 'name', 'updated'],
  // Reports about something in a group, for the owner of this Sheet: menu Fitkin > Look at reports. A copy of the photo or video is in "blobs" until it's decided
  reports: ['id', 'sent', 'status', 'reason', 'about_name', 'group_name', 'kind', 'text', 'media', 'from_name', 'from_id', 'about_id', 'group_id', 'item', 'updated'],
};
const CHAT_DAYS = 30;
// How long photos and videos are kept (feed and chat). Change this one number to keep them for less time; the app shows whatever is set here.
const PHOTO_DAYS = 5;
const GROUP_ACTIONS = ['diary_list', 'diary_add', 'diary_get', 'diary_off', 'report_send', 'block_on', 'block_off', 'block_list', 'recipe_list', 'recipe_get', 'recipe_save', 'recipe_love', 'recipe_off', 'plan_add', 'plan_reply', 'plan_off', 'daily_answer', 'chat_unread', 'chat_list', 'chat_send', 'chat_photo', 'chat_react', 'chat_delete', 'photo_react', 'photo_comment', 'set_avatar', 'photo_post', 'photo_get', 'photo_delete', 'delete_me', 'group_inbox', 'group_cheer', 'group_create', 'group_join', 'group_leave', 'group_mine', 'group_board', 'group_edit', 'group_remove', 'chal_mark', 'webpush_on', 'webpush_off', 'remind_set', 'ask_reply', 'buddy_ask', 'buddy_reply', 'buddy_off', 'buddy_done', 'buddy_say'];

function doPost(e) {
  const early = cloudPost(e); if (early) return early;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { const late = cloudPost(e); if (late) return late; throw new Error('Busy right now. Try again'); }
  try {
    const moved = cloudPost(e); if (moved) return moved; // the move may have started while this one was waiting
    const body = JSON.parse(e.postData.contents);
    if (body && GROUP_ACTIONS.indexOf(body.action) >= 0) return out(groupAction(body)); // no Users-tab rebuild here: people are waiting on these
    if (body && body.action) return out(account(body));
    const records = Array.isArray(body) ? body : [body];
    records.forEach(upsert);
    usersSoon();
    return out({ ok: true, n: records.length });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
    reportMail();
    pushFlush(); // after the lock is free, so notifications never hold up other people
  }
}
/* ---------- Owner's view: a "Users" tab listing everyone who uses the app ----------
   Rebuilt automatically at most every 10 minutes while people use the app, or any time from the
   Fitkin menu → Refresh Users tab. Only people with edit access to this Sheet (you) can see it. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fitkin').addItem('Refresh Users tab', 'buildUsers').addItem('Look at reports', 'lookAtReports')
    .addSeparator().addItem('Move to the new database', 'moveToCloud').addItem('Copy from the new database now', 'copyNow').addItem('Move back to this Sheet', 'moveBack').addToUi();
}
function usersSoon() {
  try {
    const c = CacheService.getScriptCache(); if (c.get('usersAt')) return;
    c.put('usersAt', '1', 600); buildUsers();
  } catch (e) { /* never block the app */ }
}
function buildUsers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone(), d = (v) => (v ? ymd2(v, tz) : '');
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); const weekStart = Utilities.formatDate(mon, tz, 'yyyy-MM-dd');
  const weekAgo = Utilities.formatDate(new Date(Date.now() - 6 * 864e5), tz, 'yyyy-MM-dd');
  const P = {}; const get = (id) => (P[id] = P[id] || { names: [], groups: [], first: '', last: '', days: {}, wk: 0, wkDays: {}, total: 0, signin: false, backup: false });
  const seen = (u, date) => { if (!date) return; if (!u.first || date < u.first) u.first = date; if (!u.last || date > u.last) u.last = date; };
  const groupName = {}; rowsOf('groups').forEach((g) => { groupName[String(g.id)] = g.name; });
  rowsOf('people').forEach((r) => { const u = get(String(r.id)); if (r.name) u.names.push(String(r.name)); u.backup = true; seen(u, d(r.updated)); });
  rowsOf('accounts').forEach((r) => { const u = get(String(r.person_id)); u.signin = true; seen(u, d(r.updated)); });
  rowsOf('group_members').forEach((r) => {
    const u = get(String(r.person_id)); if (r.display_name) u.names.push(String(r.display_name)); seen(u, d(r.updated));
    if (String(r.active) === 'yes' && groupName[String(r.group_id)]) u.groups.push(groupName[String(r.group_id)]);
  });
  rowsOf('days').forEach((r) => { const u = get(String(r.person_id)), x = d(r.date); seen(u, x); u.days[x] = true; if (x >= weekStart) u.wkDays[x] = true; });
  rowsOf('workouts').forEach((r) => { const u = get(String(r.person_id)), x = d(r.date); if (r.name) u.names.push(String(r.name)); seen(u, x); u.total++; if (x >= weekStart) u.wk++; });
  rowsOf('chat').forEach((r) => seen(get(String(r.person_id)), d(r.updated)));
  const list = Object.keys(P).filter((id) => id && id !== 'undefined').map((id) => P[id]).filter((u) => u.first);
  const nameOf = (u) => { const c = {}; u.names.forEach((n) => { c[n] = (c[n] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || '(no name yet)'; };
  list.sort((a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : 0));
  const rows = list.map((u) => [nameOf(u), u.groups.filter((g, i, a) => a.indexOf(g) === i).join(', '), u.first, u.last,
    Object.keys(u.wkDays).length, u.wk, u.total, u.signin ? 'yes' : 'no', u.backup ? 'yes' : 'no'].map(clean)); // a name is only ever text, never a formula
  const active7 = list.filter((u) => u.last >= weekAgo).length, wkTotal = list.reduce((t, u) => t + u.wk, 0), new7 = list.filter((u) => u.first >= weekAgo).length;
  // last 14 days: people active each day, and new people each day (for the charts)
  const activeOn = {}; Object.keys(P).forEach((id) => Object.keys(P[id].days).forEach((x) => { activeOn[x] = (activeOn[x] || 0) + 1; }));
  rowsOf('workouts').forEach((r) => { const x = d(r.date), u = P[String(r.person_id)]; if (u && !u.days[x]) { u.days[x] = true; activeOn[x] = (activeOn[x] || 0) + 1; } });
  const trend = []; for (let i = 13; i >= 0; i--) { const x = Utilities.formatDate(new Date(Date.now() - i * 864e5), tz, 'yyyy-MM-dd');
    trend.push([Utilities.formatDate(new Date(Date.now() - i * 864e5), tz, 'EEE d'), activeOn[x] || 0, list.filter((u) => u.first === x).length]); }
  const sh = ss.getSheetByName('Users') || ss.insertSheet('Users', 0);
  sh.getCharts().forEach((c) => sh.removeChart(c));
  sh.clear();
  sh.getRange(1, 1, 2, 6).setValues([['People using Fitkin', 'Active in the last 7 days', 'New in the last 7 days', 'Groups', 'Workouts this week', 'Updated'],
    [list.length, active7, new7, Object.keys(groupName).length, wkTotal, Utilities.formatDate(new Date(), tz, 'EEE d MMM, h:mm a')]]);
  sh.getRange(1, 1, 1, 6).setFontWeight('bold').setFontColor('#4c635d');
  sh.getRange(2, 1, 1, 5).setFontSize(22).setFontWeight('bold').setFontColor('#0a7d69').setHorizontalAlignment('left');
  // chart data sits to the right of the table (columns L to N)
  sh.getRange(4, 12, 1, 3).setValues([['Day', 'People active', 'New people']]).setFontWeight('bold');
  sh.getRange(5, 12, trend.length, 3).setValues(trend);
  sh.insertChart(sh.newChart().setChartType(Charts.ChartType.COLUMN).addRange(sh.getRange(4, 12, trend.length + 1, 2))
    .setOption('title', 'People active each day (last 14 days)').setOption('legend', { position: 'none' }).setOption('colors', ['#13b89b'])
    .setOption('width', 560).setOption('height', 280).setPosition(1, 8, 0, 0).build());
  sh.insertChart(sh.newChart().setChartType(Charts.ChartType.COLUMN).addRange(sh.getRange(4, 12, trend.length + 1, 1)).addRange(sh.getRange(4, 14, trend.length + 1, 1))
    .setOption('title', 'New people each day (last 14 days)').setOption('legend', { position: 'none' }).setOption('colors', ['#f2a31b'])
    .setOption('width', 560).setOption('height', 280).setPosition(16, 8, 0, 0).build());
  const head = ['Name', 'Groups', 'First seen', 'Last active', 'Active days this week', 'Workouts this week', 'Workouts total', 'Sign-in set up', 'Backup on'];
  sh.getRange(4, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#13b89b').setFontColor('#ffffff');
  if (rows.length) sh.getRange(5, 1, rows.length, head.length).setValues(rows);
  sh.setFrozenRows(4); sh.autoResizeColumns(1, head.length);
  if (today) sh.getRange(3, 1).setValue('Rebuilt automatically every 10 minutes while people use the app. Menu: Fitkin → Refresh Users tab.').setFontColor('#8a9a95').setFontStyle('italic');
  // counts only (no names) for the app's "people on Fitkin" line
  PropertiesService.getScriptProperties().setProperty('stats', JSON.stringify({ people: list.length, active7, groups: Object.keys(groupName).length, at: Date.now() }));
  return { ok: true, people: list.length };
}
function publicStats() {
  let st = null; try { st = JSON.parse(PropertiesService.getScriptProperties().getProperty('stats') || 'null'); } catch (e) { st = null; }
  if (!st || Date.now() - st.at > 3600e3) { const lock = LockService.getScriptLock(); if (lock.tryLock(5000)) { try { buildUsers(); } finally { lock.releaseLock(); } } try { st = JSON.parse(PropertiesService.getScriptProperties().getProperty('stats') || 'null'); } catch (e) { st = null; } }
  return st ? { ok: true, people: st.people, active7: st.active7, groups: st.groups || 0 } : { ok: false };
}
function doGet(e) {
  if (cloudState().on) try { return cloudAnswer(CLOUD_HOME + '?' + NEAR + '&' + ((e && e.queryString) || ''), { muteHttpExceptions: true }); } catch (err) { return out({ ok: false, error: 'Something went wrong. Try again' }); }
  if (e && e.parameter && e.parameter.action === 'board') return out(board());
  if (e && e.parameter && e.parameter.action === 'stats') return out(publicStats());
  if (e && e.parameter && e.parameter.action === 'health' && e.parameter.person) return out(healthFor(e.parameter.person));
  if (e && e.parameter && e.parameter.action === 'push') return out({ ok: true, push_key: pushKey(), remind: true }); // can this script send reminders?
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
// members = everyone in the group. People hidden from each other (blocked) are left out, except in the challenge total.
// today = the date on the phone that asks, so the day and the week turn at that person's own midnight.
function groupBoard(group, members, me, today) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
  const fmt = (d) => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const ymd = (v) => (v instanceof Date ? fmt(v) : String(v).slice(0, 10));
  const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return fmt(x); };
  const now = () => new Date(today + 'T12:00:00'), thisWeek = monday(now());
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
    const pid = String(d.person_id); if (!ids[pid] || (String(d.workout) !== 'yes' && !d.activity)) return; // an undone walk leaves an empty row
    const date = ymd(d.date); add(pid, date);
    if (String(d.workout) === 'yes') { if (!workouts[pid]) workouts[pid] = {}; workouts[pid][date] = true; }
  });
  const watched = [];
  rowsOf('health').forEach((h) => {
    const pid = String(h.person_id); if (!ids[pid]) return;
    const date = ymd(h.date);
    if (Number(h.workouts) > 0) { watched.push({ pid, date, at: h.updated }); if (!workouts[pid]) workouts[pid] = {}; workouts[pid][date] = true; }
    if (Number(h.exercise_min) >= 30 || Number(h.workouts) > 0) add(pid, date);
    if (monday(new Date(date + 'T12:00:00')) === thisWeek) { if (!steps[pid]) steps[pid] = []; steps[pid].push(Number(h.steps) || 0); }
    if (ch && date >= ch.start && date <= ch.end) chSteps[pid] = (chSteps[pid] || 0) + (Number(h.steps) || 0);
  });
  const weeksBack = (n) => { const x = now(); x.setDate(x.getDate() - 7 * n); return monday(x); };
  const size = (o) => (o ? Object.keys(o).length : 0);
  const daysAgo = (d) => Math.round((new Date(today + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5);
  const short = {}; members.filter(visible).forEach((m) => { short[String(m.person_id)] = { id: m.p, name: m.display_name }; });
  const cheers = rowsOf('cheers').filter((c) => String(c.group_id) === String(group.id) && short[String(c.from_id)] && short[String(c.to_id)])
    .map((c) => ({ from: String(c.from_id), to: String(c.to_id), date: ymd(c.date), key: keyOf('note', c.id), kind: String(c.kind), at: c.updated instanceof Date ? c.updated.getTime() : 0, note: c.kind === 'cheer' && !HIDE.item[c.id] ? String(c.note || '').slice(0, 120) : '' }));
  const sentRow = (to, kind) => cheers.filter((c) => c.from === String(me) && c.to === to && c.date === today && c.kind === kind)[0];
  const sent = (to, kind) => !!sentRow(to, kind);
  const breaks = breaksOf(), zones = zonesOf(), marks = ch && ch.kind === 'custom' ? chalDays(group.id, ch) : {};
  const everyone = members.map((m) => {
    const pid = String(m.person_id), w = byPerson[pid] || {};
    const week = w[thisWeek] ? Object.keys(w[thisWeek]).sort() : [];
    const off = breaks[pid] || [];
    let streak = 0; for (let k = 1; k < 52; k++) { const wk = weeksBack(k); if (size(w[wk]) >= 3) streak++; else if (!breakInWeek(off, wk)) break; }
    if (week.length >= 3) streak++;
    const last4 = [1, 2, 3, 4].reduce((t, k) => t + size(w[weeksBack(k)]), 0);
    const st = steps[pid] || [];
    let progress = null;
    if (ch) {
      if (ch.kind === 'custom') progress = (marks[pid] || []).length;
      else if (ch.kind === 'steps') progress = chSteps[pid] || 0;
      else {
        const pool = ch.kind === 'workouts' ? (workouts[pid] || {}) : Object.assign({}, ...Object.values(w));
        progress = Object.keys(pool).filter((d) => d >= ch.start && d <= ch.end).length;
      }
    }
    const all = Object.keys(Object.assign({}, ...Object.values(w))).sort(), last = all.length ? all[all.length - 1] : '';
    // on a break, or just back: nobody is told, they simply aren't listed as quiet
    const back = lastBreakDay(off, today), rest = pausedNow(off, today) ? 0 : back ? daysAgo(back) : Infinity;
    return { id: m.p, off: !visible(m), me: pid === String(me), owner: pid === String(group.owner_id), name: m.display_name, avatar: m.avatar || '', days: week, count: week.length, streak,
      avg4: Math.round((last4 / 4) * 10) / 10, steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null, progress, done: ch && ch.kind === 'custom' ? marks[pid] || [] : undefined,
      last: rest ? last : '', quiet: rest === 0 ? 0 : last ? Math.min(daysAgo(last), rest) : null, activeToday: !!last && last >= today, here: !!last && last >= dateIn(zones[pid], today), // here = on their own clock
      cheersToday: cheers.filter((c) => c.to === pid && c.date === today && c.kind === 'cheer').length,
      cheered: sent(pid, 'cheer'), noted: !!(sentRow(pid, 'cheer') || {}).note, nudged: sent(pid, 'nudge') };
  }).sort((a, b) => b.count - a.count || b.streak - a.streak || b.avg4 - a.avg4);
  const away = everyone.filter((x) => x.off), people = everyone.filter((x) => !x.off); everyone.forEach((x) => { delete x.off; });
  const others = away.length ? { n: away.length, progress: away.reduce((t, x) => t + (x.progress || 0), 0) } : undefined; // so everyone sees the same challenge total
  // Group feed: the last 7 days of workouts, activities and high-fives
  const feed = [];
  rowsOf('days').forEach((d) => {
    const pid = String(d.person_id), date = ymd(d.date); if (!short[pid] || daysAgo(date) > 6) return;
    const what = [String(d.workout) === 'yes' ? 'did a workout' : '', d.activity ? 'logged ' + String(d.activity).slice(0, 60) : ''].filter(Boolean).join(' and ');
    if (what) feed.push({ date, at: d.updated instanceof Date ? d.updated.getTime() : 0, who: short[pid].id, name: short[pid].name, text: what, kind: 'act' });
  });
  // a workout from someone's Watch, unless they logged something that day themselves
  watched.forEach((w) => {
    if (!short[w.pid] || daysAgo(w.date) > 6 || feed.some((f) => f.kind === 'act' && f.who === short[w.pid].id && f.date === w.date)) return;
    feed.push({ date: w.date, at: w.at instanceof Date ? w.at.getTime() : 0, who: short[w.pid].id, name: short[w.pid].name, text: 'did a workout', kind: 'act', watch: true });
  });
  // nudges stay between the two people; high-fives show to the group
  cheers.forEach((c) => { if (c.kind === 'nudge' && c.from !== String(me) && c.to !== String(me)) return; if (daysAgo(c.date) <= 6) feed.push({ date: c.date, at: c.at, who: short[c.from].id, name: short[c.from].name, text: (c.kind === 'nudge' ? 'nudged ' : 'high-fived ') + short[c.to].name, note: c.note, key: c.key, kind: c.kind, toMe: c.to === String(me) }); });
  const reacts = rowsOf('photo_reacts').filter(shown), comments = rowsOf('photo_comments').filter(shown);
  rowsOf('photos').filter(shown).forEach((ph) => {
    const pid = String(ph.person_id), date = ymd(ph.date);
    if (!short[pid] || daysAgo(date) > PHOTO_DAYS - 1 || String(ph.group_ids).split(',').indexOf(String(group.id)) < 0) return;
    feed.push({ date, at: ph.updated instanceof Date ? ph.updated.getTime() : 0, who: short[pid].id, name: short[pid].name, text: 'posted a photo', kind: 'photo',
      photo: photoKey(ph.id), caption: String(ph.caption || '').slice(0, 120), mine: pid === String(me), meal: String(ph.kind) === 'meal',
      reacts: reactCounts(reacts, ph.id, group.id), comments: comments.filter((c) => String(c.photo_id) === String(ph.id) && String(c.group_id) === String(group.id)).length });
  });
  // recipes added straight to the book (one saved from a photo is already in the feed as that photo)
  const recs = rowsOf('recipes').filter((r) => String(r.group_id) === String(group.id) && shown(r));
  recs.forEach((r) => {
    const pid = String(r.person_id), date = ymd(r.added); if (r.photo_id || !short[pid] || daysAgo(date) > 6) return;
    feed.push({ date, at: msOf(r.added), who: short[pid].id, name: short[pid].name, text: plain(r.title), kind: 'recipe', recipe: String(r.id) });
  });
  feed.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));
  // Weekly recap: on Sunday it covers this week, Monday to Wednesday it covers last week
  const dow = new Date(today + 'T12:00:00').getDay(), recapWeek = dow === 0 ? thisWeek : (dow >= 1 && dow <= 3 ? weeksBack(1) : '');
  let recap = null;
  if (recapWeek) {
    const prev = (() => { const x = new Date(recapWeek + 'T12:00:00'); x.setDate(x.getDate() - 7); return fmt(x); })();
    const rows = members.filter(visible).map((m) => { const w = byPerson[String(m.person_id)] || {}; return { name: m.display_name, n: size(w[recapWeek]), before: size(w[prev]) }; });
    const total = rows.reduce((t, r) => t + r.n, 0), top = rows.slice().sort((x, y) => y.n - x.n)[0];
    const imp = rows.map((r) => ({ name: r.name, d: r.n - r.before })).sort((x, y) => y.d - x.d)[0];
    const onTrack = rows.filter((r) => r.n >= 3).length;
    recap = { week: recapWeek, thisWeek: recapWeek === thisWeek, total, onTrack, members: rows.length,
      top: top && top.n ? { name: top.name, n: top.n } : null, improved: imp && imp.d > 0 ? { name: imp.name, d: imp.d } : null };
  }
  const allDays = {}; Object.keys(byPerson).forEach((pid) => { allDays[pid] = Object.assign({}, ...Object.values(byPerson[pid])); });
  return { ok: true, week: thisWeek, today, people, others, recipes: recs.length, custom: true, challenge: ch, recap, buddies: buddyList(group, members.filter(visible), me, () => allDays, breaks), feed: feed.slice(0, 40).map((f) => { delete f.at; return f; }) };
}
function parseChallenge(v) {
  try { const c = typeof v === 'string' && v ? JSON.parse(v.replace(/^'/, '')) : null; return c && c.start && c.end && c.target ? c : null; } catch (e) { return null; }
}

// Challenges people build themselves: { what: 'Walk', by: 'km', amt: 5, per: 4, weeks: 4 } = walk 5 km, 4 days a week, for 4 weeks
function chalRule(r) {
  const n = (v, lo, hi) => { const x = Number(v); return x >= lo && x <= hi ? x : null; };
  const what = cleanName(r && r.what), by = r && ['km', 'mins'].indexOf(r.by) >= 0 ? r.by : '', per = n(r && r.per, 1, 7), weeks = n(r && r.weeks, 1, 12);
  const amt = by ? n(r.amt, by === 'km' ? 0.1 : 1, by === 'km' ? 500 : 600) : 0;
  return what && amt !== null && per === Math.floor(per) && weeks === Math.floor(weeks) && per && weeks ? { what, by, amt: Math.round(amt * 1000) / 1000, per, weeks } : null;
}
function chalDays(gid, ch) {
  const o = {};
  rowsOf('chal_days').forEach((r) => { if (String(r.group_id) !== String(gid) || String(r.cid) !== ch.cid) return; try { o[String(r.person_id)] = JSON.parse(r.days).filter((d) => d >= ch.start && d <= ch.end); } catch (e) { /* skip */ } });
  return o;
}
function chalMark(b, g, me) {
  const ch = parseChallenge(g.challenge); if (!ch || ch.kind !== 'custom' || ch.cid !== String(b.cid)) return { ok: false, error: 'This challenge isn\'t running any more' };
  const last = new Date(Date.now() + 864e5).toISOString().slice(0, 10), seen = {}; // a day ahead: it may already be tomorrow where they are
  const days = (Array.isArray(b.days) ? b.days : []).map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= ch.start && d <= ch.end && d <= last && !seen[d] && (seen[d] = true)).sort();
  upsertRaw('chal_days', [g.id + ':' + me, g.id, me, ch.cid, JSON.stringify(days), new Date()]);
  return { ok: true, days: days.length };
}

/* ---------- Private groups ---------- */
function upsertRaw(name, row) {
  const sh = groupSheet(name), n = sh.getLastRow();
  const ids = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map((x) => String(x[0])) : [];
  const i = ids.indexOf(String(row[0]));
  if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
}
/* ---------- Blobs: backups and photos are stored in this Sheet (tab "blobs"), split into chunks.
   No Google Drive permission needed. ---------- */
const CHUNK = 45000;
function blobSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('blobs') || ss.insertSheet('blobs');
  if (sh.getLastRow() === 0) { sh.appendRow(['key', 'part', 'data', 'updated']); sh.setFrozenRows(1); }
  return sh;
}
function blobRows(sh, key) {
  const n = sh.getLastRow(); if (n < 2) return [];
  const keys = sh.getRange(2, 1, n - 1, 1).getValues(), out = [];
  for (let i = 0; i < keys.length; i++) if (String(keys[i][0]) === key) out.push(i + 2);
  return out;
}
function blobDel(key) { const sh = blobSheet(); blobRows(sh, key).reverse().forEach((r) => sh.deleteRow(r)); }
function blobPut(key, text) {
  blobDel(key);
  const sh = blobSheet(), rows = [];
  for (let i = 0, p = 0; i < text.length || p === 0; i += CHUNK, p++) rows.push([key, p, "'" + text.slice(i, i + CHUNK), new Date()]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
}
function blobGet(key) {
  const sh = blobSheet(), rs = blobRows(sh, key); if (!rs.length) return null;
  return rs.map((r) => sh.getRange(r, 2, 1, 2).getValues()[0]).sort((a, b) => a[0] - b[0]).map((x) => String(x[1]).replace(/^'/, '')).join('');
}
const photoKey = (id) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'photo:' + id)).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
const REACTS = ['❤️', '👍', '👏', '🔥', '💪', '😂'];
const keyOf = (kind, id) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, kind + ':' + id)).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
const chatKey = (id) => keyOf('chat', id);
const msOf = (v) => (v instanceof Date ? v.getTime() : Number(new Date(v)) || 0);
// Chat photos and videos go after PHOTO_DAYS, messages after 30 days
function cleanChat() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('chat'); if (!sh) return;
  const now = Date.now();
  rowsOf('chat').reverse().forEach((c) => {
    const age = now - msOf(c.updated);
    if (age > CHAT_DAYS * 864e5) { dropRows('photo_reacts', (r) => String(r.photo_id) === 'chat:' + c.id); if (c.file_id) blobDel('chat:' + c.file_id); sh.deleteRow(c._row); }
    else if (c.file_id && age > PHOTO_DAYS * 864e5) { blobDel('chat:' + c.file_id); sh.getRange(c._row, 5).setValue('expired'); }
  });
}
function chatAction(b, g, me, act, members) {
  const gid = String(g.id), short = {}, names = {};
  act.forEach((m) => { short[String(m.person_id)] = { id: m.p, avatar: m.avatar || '' }; });
  members.forEach((m) => { if (String(m.group_id) === gid) names[String(m.person_id)] = m.display_name; });
  const mineRows = () => rowsOf('chat').filter((c) => String(c.group_id) === gid && shown(c));
  // Reactions to a message are kept in "photo_reacts". A photo that is in What's new too uses the ones there, for as long as it is there
  const reactId = (c) => (c.shared && rowsOf('photos').some((p) => String(p.id) === String(c.shared)) ? String(c.shared) : 'chat:' + c.id);
  const byKey = (k) => mineRows().filter((c) => chatKey(c.id) === String(k || ''))[0];
  if (b.action === 'chat_send') {
    const text = String(b.text || '').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, ' ').trim().slice(0, 500), md = String(b.media || '');
    if (!text && !md) return { ok: false, error: 'Write something first' };
    const isPhoto = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(md), isVideo = /^data:video\/(mp4|webm)(;codecs=[a-z0-9.,]+)?;base64,[A-Za-z0-9+/=]+$/i.test(md);
    if (md && !isPhoto && !isVideo) return { ok: false, error: 'That file type can\'t be sent' };
    if (isPhoto && md.length > 700000) return { ok: false, error: 'That photo is too big' };
    if (isVideo && md.length > 2600000) return { ok: false, error: 'That video is too big. Keep it to 10 seconds' };
    const day = Date.now() - 864e5, rows = rowsOf('chat').filter((c) => String(c.person_id) === me && msOf(c.updated) > day);
    if (rows.length >= 200) return { ok: false, error: 'That\'s a lot of messages today. Try again tomorrow' };
    if (isPhoto && rows.filter((c) => c.media === 'photo').length >= 10) return { ok: false, error: 'You can send 10 photos a day' };
    if (isVideo && rows.filter((c) => c.media === 'video').length >= 5) return { ok: false, error: 'You can send 5 videos a day' };
    if (md || Math.random() < 0.05) { cleanPhotos(); cleanChat(); }
    const id = Utilities.getUuid(), fileId = md ? Utilities.getUuid() : '', to = b.reply ? byKey(b.reply) : null;
    const ph = md && b.photo ? rowsOf('photos').filter((p) => photoKey(p.id) === String(b.photo) && String(p.person_id) === me && String(p.group_ids).split(',').indexOf(gid) >= 0)[0] : null;
    if (md) blobPut('chat:' + fileId, md); // kept in this Sheet, only read by this script
    groupSheet('chat').appendRow([id, gid, me, clean(text), fileId, new Date(), md ? (isVideo ? 'video' : 'photo') : '', to ? String(to.id) : b.reply ? 'gone' : '', ph ? String(ph.id) : '']);
    pushChat(g, me, act, names[me], text, md ? (isVideo ? 'video' : 'photo') : '');
    return { ok: true, key: chatKey(id) };
  }
  if (b.action === 'chat_photo') {
    const c = byKey(b.key); if (!c || !c.file_id || c.file_id === 'expired') return { ok: false, error: 'This has expired' };
    const data = blobGet('chat:' + c.file_id); if (!data) return { ok: false, error: 'This has expired' };
    return { ok: true, media: data };
  }
  if (b.action === 'chat_react') {
    const c = byKey(b.key); if (!c) return { ok: false, error: 'This message is no longer here' };
    if (REACTS.indexOf(b.emoji) < 0) return { ok: false, error: 'Not available' };
    const pid = reactId(c), id = pid + ':' + gid + ':' + me + ':' + b.emoji, have = rowsOf('photo_reacts').some((r) => String(r.id) === id);
    if (b.on === true && !have) groupSheet('photo_reacts').appendRow([id, pid, gid, me, b.emoji, new Date()]);
    if (b.on !== true) dropRows('photo_reacts', (r) => String(r.id) === id);
    return { ok: true };
  }
  if (b.action === 'chat_delete') {
    const c = byKey(b.key); if (!c || String(c.person_id) !== me) return { ok: false, error: 'You can only delete your own messages' };
    if (c.file_id) blobDel('chat:' + c.file_id);
    dropRows('photo_reacts', (r) => String(r.photo_id) === 'chat:' + c.id);
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName('chat').deleteRow(c._row);
    return { ok: true };
  }
  // chat_list: the latest 100 messages, oldest first
  const cut = Date.now() - CHAT_DAYS * 864e5;
  const kind = (c) => (c.file_id ? (c.file_id === 'expired' ? 'expired' : String(c.media || 'photo')) : ''), all = mineRows().filter((c) => msOf(c.updated) > cut), byId = {};
  all.forEach((c) => { byId[String(c.id)] = c; });
  // What a reply answers is looked up each time and never copied, so a deleted, reported or blocked message is gone from the replies too
  const quote = (c) => {
    const o = byId[String(c.reply_to)]; if (!o) return { gone: true };
    const l = Array.from(plain(o.text)), was = String(o.media || '');
    return { key: chatKey(o.id), name: names[String(o.person_id)] || 'Someone', mine: String(o.person_id) === me, text: l.slice(0, 120).join('') + (l.length > 120 ? '…' : ''), media: kind(o) === 'expired' ? was || 'photo' : kind(o) };
  };
  const hearts = (c) => {
    const pid = reactId(c), l = rowsOf('photo_reacts').filter((r) => String(r.photo_id) === pid && String(r.group_id) === gid && shown(r)); if (!l.length) return {};
    return { reacts: reactCounts(l, pid, gid), did: l.filter((r) => String(r.person_id) === me).map((r) => String(r.emoji)), by: reactNames(l, me, (p) => names[p]) };
  };
  const msgs = all.sort((x, y) => msOf(x.updated) - msOf(y.updated)).slice(-100).map((c) => {
    const pid = String(c.person_id), s = short[pid];
    return { key: chatKey(c.id), who: s ? s.id : '', name: names[pid] || 'Someone', avatar: s ? s.avatar : '', mine: pid === me, text: String(c.text || '').replace(/^'/, ''),
      media: kind(c), at: msOf(c.updated), ...(c.reply_to ? { re: quote(c) } : {}), ...hearts(c) };
  });
  return { ok: true, messages: msgs, media_days: PHOTO_DAYS, safety: 1, replies: 1 };
}
// Who chose which emoji, for the people in the group: { '👍': [{ name, mine }] }, first one first
function reactNames(rows, me, nameOf) {
  const o = {}; rows.slice().sort((x, y) => msOf(x.updated) - msOf(y.updated)).forEach((r) => { const p = String(r.person_id); (o[r.emoji] = o[r.emoji] || []).push({ name: nameOf(p) || 'Someone', mine: p === me }); }); return o;
}
function reactCounts(rows, photoId, gid) {
  const o = {}; rows.forEach((r) => { if (String(r.photo_id) === String(photoId) && String(r.group_id) === String(gid)) o[r.emoji] = (o[r.emoji] || 0) + 1; }); return o;
}
function ymd2(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v).slice(0, 10); }
function dropPhoto(ph) {
  blobDel('photo:' + ph.file_id);
  ['photo_reacts', 'photo_comments'].forEach((t) => { const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(t); if (!sh) return;
    rowsOf(t).filter((r) => String(r.photo_id) === String(ph.id)).reverse().forEach((r) => sh.deleteRow(r._row)); });
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('photos'); if (sh) sh.deleteRow(ph._row);
}
// Photos older than PHOTO_DAYS are deleted
function cleanPhotos() {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), cutoff = Utilities.formatDate(new Date(Date.now() - PHOTO_DAYS * 864e5), tz, 'yyyy-MM-dd');
  rowsOf('photos').reverse().forEach((ph) => { if (ymd2(ph.date, tz) <= cutoff) dropPhoto(ph); });
}
// Photo diary: a person's own workout photos. Nobody else can ask for them
const DIARY_DAY = 60, DIARY_MAX = 3000;
function diaryAction(b, me) {
  const mine = rowsOf('diary').filter((r) => String(r.person_id) === me), keyIn = (r) => String(r.id).slice(me.length + 1);
  // v = which picture it is now (empty: deleted), so a phone knows when it has an old one
  if (b.action === 'diary_list') return { ok: true, photos: mine.map((r) => ({ key: keyIn(r), date: ymd2(r.date, 'UTC'), v: String(r.file_id || '') })) };
  const key = typeof b.key === 'string' ? b.key : ''; if (!/^[A-Za-z0-9-]{3,60}$/.test(key)) return { ok: false, error: 'That photo isn\'t there' };
  const row = mine.filter((r) => keyIn(r) === key)[0];
  if (b.action === 'diary_get') {
    const data = row && row.file_id ? blobGet('diary:' + row.file_id) : null;
    return data ? { ok: true, image: data, v: String(row.file_id) } : { ok: false, error: 'That photo isn\'t there any more' };
  }
  if (b.action === 'diary_off') {
    if (row && row.file_id) { blobDel('diary:' + row.file_id); groupSheet('diary').getRange(row._row, 4, 1, 2).setValues([['', new Date()]]); }
    return { ok: true };
  }
  if (b.action === 'diary_add') {
    // without a sign-in nobody could ever get the photos back, so then they stay on the phone
    if (!rowsOf('accounts').some((a) => String(a.person_id) === me)) return { ok: false, error: 'Create a sign-in first' };
    if (!isJpeg(b.image, 700000)) return { ok: false, error: 'That photo is too big' };
    if (!/^\d{4}-\d\d-\d\d$/.test(String(b.date)) || isNaN(Date.parse(b.date)) || Date.parse(b.date) > Date.now() + 2 * 864e5) return { ok: false, error: 'The date is not right' };
    if (mine.filter((r) => r.file_id && Date.now() - msOf(r.updated) < 864e5).length >= DIARY_DAY) return { ok: false, error: 'You can add ' + DIARY_DAY + ' photos a day. The rest follow tomorrow' };
    if (!row && mine.length >= DIARY_MAX) return { ok: false, error: 'Your photo diary is full' };
    const fileId = Utilities.getUuid(), v = [me + ':' + key, me, String(b.date), fileId, new Date()];
    blobPut('diary:' + fileId, String(b.image));
    if (row) { if (row.file_id) blobDel('diary:' + row.file_id); groupSheet('diary').getRange(row._row, 1, 1, v.length).setValues([v]); } else groupSheet('diary').appendRow(v);
    return { ok: true, v: fileId };
  }
  return { ok: false, error: 'Unknown action' };
}
// "Delete my data": removes every row about this person, the groups they run, their sign-in, backup and photos.
function deleteMe(me) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const owned = {}; rowsOf('groups').forEach((g) => { if (String(g.owner_id) === me) owned[String(g.id)] = true; });
  rowsOf('photos').forEach((ph) => { if (String(ph.person_id) === me) blobDel('photo:' + ph.file_id); });
  rowsOf('diary').forEach((d) => { if (String(d.person_id) === me && d.file_id) blobDel('diary:' + d.file_id); });
  const msgs = {}; rowsOf('chat').forEach((c) => { if (String(c.person_id) === me || owned[String(c.group_id)]) { if (c.file_id) blobDel('chat:' + c.file_id); msgs['chat:' + c.id] = true; } });
  dropRows('photo_reacts', (r) => msgs[String(r.photo_id)]);
  dropRecipes((r) => String(r.person_id) === me || owned[String(r.group_id)]);
  rowsOf('recipes').forEach((r) => { if (String(r.saved_by) === me) groupSheet('recipes').getRange(r._row, TABS.recipes.indexOf('saved_by') + 1).setValue(''); });
  // a report I sent stays (without my name) until it's looked at; reports about me go, with their pictures
  rowsOf('reports').forEach((r) => { if (String(r.about_id) === me) blobDel('report:' + r.id); else if (String(r.from_id) === me) groupSheet('reports').getRange(r._row, TABS.reports.indexOf('from_name') + 1, 1, 2).setValues([['', '']]); });
  let n = 0;
  Object.keys(TABS).forEach((name) => {
    const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return;
    const v = sh.getDataRange().getValues(), h = v.shift();
    const col = (k) => h.indexOf(k);
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i], id = String(r[0]);
      const hit = id === me || id.indexOf(me + ':') === 0 || [col('person_id'), col('from_id'), col('to_id'), col('owner_id'), col('about_id')].some((c) => c >= 0 && String(r[c]) === me)
        || (name === 'groups' && owned[id]) || ((name === 'group_members' || name === 'cheers' || name === 'chat' || name === 'asks' || name === 'buddies' || name === 'plans' || name === 'plan_replies' || name === 'daily' || name === 'chal_days' || name === 'recipes') && owned[String(r[col('group_id')])]);
      if (hit) { sh.deleteRow(i + 2); n++; }
    }
  });
  blobDel('backup:' + me);
  return { ok: true, removed: n };
}
function groupSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), cols = TABS[name];
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold'); }
  else sh.getRange(1, 1, 1, cols.length).setValues([cols]); // adds new columns to older sheets
  return sh;
}
function newCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now());
  for (let i = 0; i < 10; i++) c += abc[(bytes[i] + 256) % abc.length];
  return c;
}
// An avatar is an emoji ("e:🦁") or a small JPEG photo as a data URL (kept under 40 KB)
function cleanAvatar(v) {
  v = String(v || '');
  if (/^e:.{1,8}$/.test(v)) return v;
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 40000) return v;
  return '';
}
const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30);
const inviteOf = (g) => (g.code ? { code: String(g.code) } : {});
function groupAction(b) {
  const me = String(b.person_id || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(me)) return { ok: false, error: 'Missing phone id' };
  const gs = groupSheet('groups'), ms = groupSheet('group_members');
  const groups = rowsOf('groups'), members = rowsOf('group_members');
  const find = (code) => groups.filter((g) => String(g.id) === String(code || '').trim().toLowerCase())[0];
  // p = the short id people have in this group; it stays the same when someone is hidden from the list
  const activeIn = (gid) => members.filter((m) => String(m.group_id) === String(gid) && String(m.active) === 'yes').map((m, i) => Object.assign({}, m, { p: 'p' + (i + 1) }));
  const seenIn = (gid) => activeIn(gid).filter(visible);
  setHidden(me);
  if (HIDE.stopped && ['delete_me', 'group_leave', 'webpush_off'].indexOf(b.action) < 0) return { ok: false, error: STOPPED };
  const myRow = (gid) => members.filter((m) => String(m.group_id) === String(gid) && String(m.person_id) === me)[0];
  const setMember = (gid, name, active) => {
    const r = myRow(gid), row = [gid + ':' + me, gid, me, clean(cleanName(name)), active ? 'yes' : 'no', new Date(), cleanAvatar(b.avatar) || (r ? r.avatar || '' : '')];
    if (r) ms.getRange(r._row, 1, 1, row.length).setValues([row]); else ms.appendRow(row);
  };
  if (b.action === 'group_create') {
    const name = cleanName(b.name), dn = cleanName(b.display_name);
    if (!name || !dn) return { ok: false, error: 'Add a group name and your display name' };
    if (groups.filter((g) => String(g.owner_id) === me).length >= 20) return { ok: false, error: 'You already run 20 groups' };
    const id = newCode();
    gs.appendRow([id, clean(name), me, '', new Date(), '']);
    ms.appendRow([id + ':' + me, id, me, clean(dn), 'yes', new Date(), cleanAvatar(b.avatar)]);
    return { ok: true, group: { id, name, owner: true } };
  }
  if (b.action === 'delete_me') return deleteMe(me);
  if (/^diary_/.test(b.action)) return diaryAction(b, me);
  if (b.action === 'webpush_on') return webpushOn(b, me);
  if (b.action === 'webpush_off') return webpushOff(b, me);
  if (b.action === 'remind_set') return remindSet(b, me);
  if (b.action === 'block_list') return { ok: true, blocked: blockList(me) };
  if (b.action === 'block_off') { dropRows('blocks', (r) => String(r.from_id) === me && keyOf('block', r.id) === String(b.id || '')); return { ok: true, blocked: blockList(me) }; }
  if (b.action === 'chat_unread') {
    // new chat messages from others in each of my groups, since I last opened that chat (never opened: last 3 days)
    const seen = b.seen && typeof b.seen === 'object' ? b.seen : {}, mineIds = {};
    members.forEach((m) => { if (String(m.person_id) === me && String(m.active) === 'yes') mineIds[String(m.group_id)] = true; });
    const out = {}, floor = Date.now() - 3 * 864e5;
    rowsOf('chat').forEach((c) => {
      const gid = String(c.group_id); if (!mineIds[gid] || String(c.person_id) === me || !shown(c)) return;
      const t = msOf(c.updated); if (t <= Math.max(Number(seen[gid]) || 0, Number(seen[gid]) ? 0 : floor)) return;
      out[gid] = out[gid] || { n: 0, last: 0 }; out[gid].n++; out[gid].last = Math.max(out[gid].last, t);
    });
    const chals = {}; // challenges people built themselves: the phone works out which of its days count
    groups.forEach((g) => { const c = mineIds[String(g.id)] ? parseChallenge(g.challenge) : null; if (c && c.kind === 'custom') chals[String(g.id)] = c; });
    pushSeen(me); // they have the app open, so nothing needs to wait for the morning
    const saved = Array.isArray(b.breaks) ? (saveBreaks(me, b.breaks), true) : undefined;
    return { ok: true, groups: out, chals, push_key: pushKey(), breaks_ok: saved, remind: true };
  }
  if (b.action === 'group_mine') {
    // the groups this person is in, so a new phone or Home Screen app can show them after sign-in
    const list = members.filter((m) => String(m.person_id) === me && String(m.active) === 'yes').map((m) => {
      const g = groups.filter((x) => String(x.id) === String(m.group_id))[0];
      return g ? { id: String(g.id), name: g.name, owner: String(g.owner_id) === me, ...inviteOf(g) } : null;
    }).filter(Boolean);
    return { ok: true, groups: list };
  }
  if (b.action === 'set_avatar') {
    const av = cleanAvatar(b.avatar); if (b.avatar && !av) return { ok: false, error: 'That picture is too big' };
    members.forEach((m) => { if (String(m.person_id) === me) ms.getRange(m._row, 7).setValue(av); });
    return { ok: true };
  }
  if (b.action === 'photo_post') {
    // share one photo with the groups chosen (only groups I'm in)
    const mineIds = members.filter((m) => String(m.person_id) === me && String(m.active) === 'yes').map((m) => String(m.group_id));
    const gids = (b.groups || []).map(String).filter((x) => mineIds.indexOf(x) >= 0);
    if (!gids.length) return { ok: false, error: 'Pick at least one group' };
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(b.image || '')) || String(b.image).length > 700000) return { ok: false, error: 'That photo is too big' };
    cleanPhotos();
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), today = buddyToday(b);
    if (rowsOf('photos').filter((ph) => String(ph.person_id) === me && ymd2(ph.date, tz) === today && (String(ph.kind) === 'meal') === (b.meal === true)).length >= 3) return { ok: false, error: b.meal === true ? 'You can post 3 meals a day' : 'You can post 3 photos a day' };
    const rec = b.meal === true && b.recipe ? recipeInput(b.recipe) : null; if (rec && rec.error) return { ok: false, error: rec.error };
    const id = Utilities.getUuid(), fileId = Utilities.getUuid();
    blobPut('photo:' + fileId, String(b.image).split(',')[1]); // kept in this Sheet, only read by this script
    groupSheet('photos').appendRow([id, me, gids.join(','), today, fileId, clean(String(b.caption || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 120)), new Date(), b.meal === true ? 'meal' : '']);
    let full = false;
    if (rec) gids.forEach((gid) => { if (recipeCount(gid) >= RECIPE_MAX) full = true; else recipeAdd(gid, me, me, rec, String(b.image).split(',')[1], id); });
    return { ok: true, photo: photoKey(id), full };
  }
  if (b.action === 'photo_get' || b.action === 'photo_delete' || b.action === 'photo_react' || b.action === 'photo_comment') {
    cleanPhotos();
    const ph = rowsOf('photos').filter((x) => photoKey(x.id) === String(b.photo))[0];
    if (!ph || !shown(ph)) return { ok: false, error: 'This photo has expired' };
    if (b.action === 'photo_delete') {
      if (String(ph.person_id) !== me) return { ok: false, error: 'Only the person who posted it can delete it' };
      dropPhoto(ph); return { ok: true };
    }
    const allowed = String(ph.group_ids).split(',').some((gid) => members.some((m) => String(m.group_id) === gid && String(m.person_id) === me && String(m.active) === 'yes')
      && members.some((m) => String(m.group_id) === gid && String(m.person_id) === String(ph.person_id) && String(m.active) === 'yes'));
    if (!allowed) return { ok: false, error: 'Not available' };
    // the group the viewer is looking from: must hold the photo and the viewer
    const gid = String(b.group || ''), inG = (pid) => members.some((m) => String(m.group_id) === gid && String(m.person_id) === String(pid) && String(m.active) === 'yes');
    const ctx = gid && String(ph.group_ids).split(',').indexOf(gid) >= 0 && inG(me);
    if (b.action === 'photo_react') {
      if (!ctx || REACTS.indexOf(b.emoji) < 0) return { ok: false, error: 'Not available' };
      const sh = groupSheet('photo_reacts'), id = ph.id + ':' + gid + ':' + me + ':' + b.emoji, hit = rowsOf('photo_reacts').filter((r) => String(r.id) === id)[0];
      if (hit) sh.deleteRow(hit._row); else sh.appendRow([id, ph.id, gid, me, b.emoji, new Date()]);
      return { ok: true };
    }
    if (b.action === 'photo_comment') {
      const text = String(b.text || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 280);
      if (!ctx || !text) return { ok: false, error: 'Write something first' };
      groupSheet('photo_comments').appendRow([Utilities.getUuid(), ph.id, gid, me, clean(text), new Date()]);
      return { ok: true };
    }
    const data = blobGet('photo:' + ph.file_id); if (!data) return { ok: false, error: 'This photo has expired' };
    const r = { ok: true, image: 'data:image/jpeg;base64,' + data, reacts: {}, mine: [], comments: [] };
    if (ctx && String(ph.kind) === 'meal') {
      const saved = rowsOf('recipes').filter((x) => shown(x) && String(x.photo_id) === String(ph.id) && String(x.group_id) === gid)[0];
      r.meal = true; r.recipe = saved ? String(saved.id) : '';
    }
    if (ctx) {
      const nameIn = (pid) => (members.filter((m) => String(m.group_id) === gid && String(m.person_id) === String(pid))[0] || {}).display_name || 'Someone';
      const rx = rowsOf('photo_reacts').filter((x) => shown(x) && String(x.photo_id) === String(ph.id) && String(x.group_id) === gid);
      rx.forEach((x) => { r.reacts[x.emoji] = (r.reacts[x.emoji] || 0) + 1; if (String(x.person_id) === me) r.mine.push(x.emoji); });
      r.by = reactNames(rx, me, nameIn);
      r.comments = rowsOf('photo_comments').filter((x) => String(x.photo_id) === String(ph.id) && String(x.group_id) === gid && inG(x.person_id) && shown(x))
        .map((x) => ({ key: keyOf('comment', x.id), name: nameIn(x.person_id), text: String(x.text).replace(/^'/, ''), mine: String(x.person_id) === me, at: x.updated instanceof Date ? x.updated.getTime() : 0 }));
    }
    return r;
  }
  if (b.action === 'group_inbox') {
    // high-fives and nudges sent to me in the last 3 days, across my groups
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), since = Utilities.formatDate(new Date(Date.now() - 3 * 864e5), tz, 'yyyy-MM-dd');
    const mineIds = {}; members.forEach((m) => { if (String(m.person_id) === me && String(m.active) === 'yes') mineIds[String(m.group_id)] = true; });
    const nameOf = (gid, pid) => { const m = members.filter((x) => String(x.group_id) === gid && String(x.person_id) === pid)[0]; return m ? m.display_name : ''; };
    const items = rowsOf('cheers').filter((c) => String(c.to_id) === me && mineIds[String(c.group_id)] && !HIDE.who[String(c.from_id)])
      .map((c) => ({ id: Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(c.id))).slice(0, 12),
        group: String(c.group_id), group_name: (groups.filter((x) => String(x.id) === String(c.group_id))[0] || {}).name || '', from: nameOf(String(c.group_id), String(c.from_id)),
        date: c.date instanceof Date ? Utilities.formatDate(c.date, tz, 'yyyy-MM-dd') : String(c.date), kind: String(c.kind), note: String(c.kind) === 'cheer' && !HIDE.item[c.id] ? String(c.note || '').slice(0, 120) : '' }))
      .filter((c) => c.date >= since && c.from);
    return { ok: true, items, asks: asksFor(me, members, groups), buddies: buddyInbox(me, members, groups) };
  }
  if (b.action === 'ask_reply') return askReply(b, me, members, groups);
  if (['buddy_reply', 'buddy_off', 'buddy_done', 'buddy_say'].indexOf(b.action) >= 0) return buddyAction(b, me, members, groups);
  const asked = String(b.group || '').trim().toLowerCase(), g = find(asked) || (b.action === 'group_join' && asked ? groups.filter((x) => String(x.code || '') === asked)[0] : null);
  if (!g) return { ok: false, error: 'That invite link isn\'t valid any more' };
  const owner = String(g.owner_id) === me, mine = myRow(g.id), inGroup = mine && String(mine.active) === 'yes';
  if (b.action === 'group_join') {
    const dn = cleanName(b.display_name);
    if (!dn) return { ok: false, error: 'Add a display name' };
    if (mine && String(mine.active) === 'removed') return { ok: false, error: 'The group owner removed you from this group' };
    if (!mine && g.code && asked !== String(g.code)) return { ok: false, error: 'That invite is an old one. Ask your friend for a new one' }; // someone removed still knows the old code
    if (!inGroup && activeIn(g.id).length >= 100) return { ok: false, error: 'This group is full' };
    setMember(g.id, dn, true);
    return { ok: true, group: { id: g.id, name: g.name, owner, ...inviteOf(g) } };
  }
  if (!inGroup) return { ok: false, error: 'You\'re not in this group' };
  if (b.action === 'group_leave') { setMember(g.id, mine.display_name, false); return { ok: true }; }
  if (b.action === 'group_board') {
    saveZone(me, b.tz);
    const r = groupBoard(g, activeIn(g.id), me, buddyToday(b));
    r.group = { id: g.id, name: g.name, owner, ...inviteOf(g) };
    Object.assign(r, togetherBoard(g, seenIn(g.id), me));
    r.safety = 1; // the app shows Report and Block once this script knows them
    if (owner) r.members = activeIn(g.id).filter((m) => String(m.person_id) !== me).map((m) => ({ id: m.p, name: plain(m.display_name) }));
    // newest chat message from someone else, so the app can show an unread dot
    r.media_days = PHOTO_DAYS;
    r.chat_last = rowsOf('chat').filter((c) => String(c.group_id) === String(g.id) && String(c.person_id) !== me && shown(c)).reduce((t, c) => Math.max(t, msOf(c.updated)), 0);
    return r;
  }
  if (b.action === 'report_send' || b.action === 'block_on') return safetyAction(b, g, mine, activeIn(g.id), me, members);
  if (b.action === 'chal_mark') return chalMark(b, g, me);
  if (b.action.indexOf('chat_') === 0) return chatAction(b, g, me, seenIn(g.id), members);
  if (b.action.indexOf('plan_') === 0 || b.action === 'daily_answer') return togetherAction(b, g, mine, seenIn(g.id), me, members);
  if (b.action.indexOf('recipe_') === 0) return recipeAction(b, g, mine, seenIn(g.id), me, members, owner);
  if (b.action === 'buddy_ask') return buddyAsk(b, g, mine, seenIn(g.id), me);
  if (b.action === 'group_cheer') {
    const m = seenIn(g.id).filter((x) => x.p === String(b.member))[0], kind = b.kind === 'nudge' ? 'nudge' : 'cheer';
    if (!m || String(m.person_id) === me) return { ok: false, error: 'Member not found' };
    const today = buddyToday(b);
    const note = kind === 'cheer' ? clean(String(b.note || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 120)) : '';
    upsertRaw('cheers', [g.id + ':' + me + ':' + m.person_id + ':' + today + ':' + kind, g.id, me, String(m.person_id), today, kind, new Date(), note]);
    pushCheer(g, mine.display_name, String(m.person_id), kind, note);
    return { ok: true };
  }
  if (!owner) return { ok: false, error: 'Only the person who made the group can change it' };
  if (b.action === 'group_edit') {
    const name = b.name !== undefined ? cleanName(b.name) || g.name : g.name;
    let ch = '';
    if (b.challenge) {
      const c = b.challenge, kind = ['days', 'workouts', 'steps', 'custom'].indexOf(c.kind) >= 0 ? c.kind : 'days', rule = kind === 'custom' ? chalRule(c.rule) : null;
      if (kind === 'custom' && !rule) return { ok: false, error: 'Check the challenge' };
      const target = Math.max(1, Math.min(10000000, Math.round(Number(c.target) || 0)));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.start) || !/^\d{4}-\d{2}-\d{2}$/.test(c.end) || c.end < c.start) return { ok: false, error: 'Check the challenge dates' };
      ch = JSON.stringify({ title: cleanName(c.title) || 'Challenge', kind, target, start: c.start, end: c.end, ...(rule ? { rule, cid: 'c' + Utilities.getUuid().slice(0, 8) } : {}) });
    } else if (b.challenge === undefined) ch = g.challenge;
    gs.getRange(g._row, 1, 1, 5).setValues([[g.id, clean(name), g.owner_id, ch || '', new Date()]]);
    return { ok: true };
  }
  if (b.action === 'group_remove') {
    // remove a member by the short id the board shows (p1 = first to join, and so on)
    const m = activeIn(g.id).filter((x) => x.p === String(b.member))[0];
    if (!m || String(m.person_id) === me) return { ok: false, error: 'Member not found' };
    const code = newCode(); ms.getRange(m._row, 5).setValue('removed'); gs.getRange(g._row, TABS.groups.indexOf('code') + 1).setValue(code);
    return { ok: true, code };
  }
  return { ok: false, error: 'Unknown action' };
}

function upsert(r) {
  if (typeof r.type !== 'string') return; // a list with one name in it would get past the checks below
  const cols = TABS[r.type];
  if (!cols || !r.row || r.type === 'accounts' || r.type === 'groups' || r.type === 'group_members' || r.type === 'cheers' || r.type === 'photos' || r.type === 'photo_reacts' || r.type === 'photo_comments' || r.type === 'chat' || r.type === 'web_push' || r.type === 'reminders' || r.type === 'breaks' || r.type === 'zones' || r.type === 'asks' || r.type === 'buddies' || r.type === 'plans' || r.type === 'plan_replies' || r.type === 'daily' || r.type === 'chal_days' || r.type === 'recipes' || r.type === 'blocks' || r.type === 'reports' || r.type === 'diary') return;
  if (r.type === 'health') {
    r.row.date = String(r.row.date).slice(0, 10);
    r.row.id = r.row.person_id + ':' + r.row.date;
    ['steps', 'exercise_min', 'workouts'].forEach((k) => { r.row[k] = Math.round(Number(r.row[k]) || 0); });
  }
  if (!r.row.id) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(r.type) || ss.insertSheet(r.type);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold'); }
  const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map((x) => String(x[0])) : [];
  const i = ids.indexOf(String(r.row.id));
  if (r.type === 'health' && i >= 0) { // a day only grows: a locked iPhone reads nothing, and that must not wipe what came before
    const had = sh.getRange(i + 2, 1, 1, cols.length).getValues()[0];
    ['steps', 'exercise_min', 'workouts'].forEach((k) => { r.row[k] = Math.max(r.row[k], Number(had[cols.indexOf(k)]) || 0); });
  }
  const row = cols.map((c) => (c === 'updated' ? new Date() : clean(r.row[c])));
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
    .map((r) => ({ date: r.date instanceof Date ? Utilities.formatDate(r.date, tz, 'yyyy-MM-dd') : String(r.date), steps: r.steps, exercise_min: r.exercise_min, workouts: r.workouts, updated: r.updated instanceof Date ? r.updated.getTime() : 0 }))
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
  for (let i = 0; i < v.length; i++) if (String(v[i][col]) === String(key)) return { row: i + 2, id: v[i][0], person_id: v[i][1], pin_hash: v[i][2], fails: Number(v[i][3]) || 0, locked: Number(v[i][4]) || 0, reset: String(v[i][6] || '') };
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
// Forgot PIN: the person who looks after FitBurrow makes an 8-digit code for someone they know, who uses it once to choose a new PIN. A new code replaces the last one
const RESET_HOURS = 24, RESET_TRIES = 5;
function resetCode(user) {
  const sh = accountSheet(), a = findAccount(sh, user, 0); if (!a) return null;
  const n = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid()).slice(0, 6).reduce((t, x) => t * 256 + (x & 255), 0), code = String(n % 1e8).padStart(8, '0');
  sh.getRange(a.row, 7, 1, 1).setValues([[[pepper(code), Date.now() + RESET_HOURS * 36e5, 0].join('|')]]);
  return code;
}
function account(b) {
  const sh = accountSheet(), user = String(b.user || '').trim().toLowerCase();
  if (b.action === 'signup') {
    if (!/^[a-z0-9 ._-]{2,24}$/.test(user) || !b.person_id || !b.pin_hash) return { ok: false, error: 'Use 2 to 24 letters or numbers for the name' };
    const a = findAccount(sh, user, 0);
    if (a && String(a.person_id) !== String(b.person_id)) return { ok: false, error: 'That name is taken. Try another' };
    const mine = findAccount(sh, b.person_id, 1);
    if (mine && mine.id !== user) { const err = check(sh, mine, b.old_hash || ''); if (err) return { ok: false, error: 'This phone already has a sign-in: ' + mine.id }; sh.deleteRow(mine.row); }
    if (mine && mine.id === user && mine.pin_hash !== pepper(b.pin_hash)) { const err = check(sh, mine, b.old_hash || ''); if (err) return { ok: false, error: 'This phone already has a sign-in: ' + user + '. Use the PIN you chose before' }; }
    const row = [user, b.person_id, pepper(b.pin_hash), 0, 0, new Date(), ''];
    const again = findAccount(sh, user, 0);
    if (again) sh.getRange(again.row, 1, 1, 7).setValues([row]); else sh.appendRow(row);
    return { ok: true, user };
  }
  if (b.action === 'signin') {
    const a = findAccount(sh, user, 0), err = check(sh, a, b.pin_hash);
    if (err) return { ok: false, error: err };
    const text = blobGet('backup:' + a.person_id);
    return { ok: true, user, person_id: a.person_id, backup: text ? JSON.parse(text) : null };
  }
  if (b.action === 'reset') {
    const a = findAccount(sh, user, 0), r = a && a.reset ? a.reset.split('|') : [];
    if (!b.pin_hash) return { ok: false, error: 'Choose a new PIN' };
    if (r.length !== 3 || Number(r[1]) < Date.now() || Number(r[2]) >= RESET_TRIES) return { ok: false, error: 'There is no working code for that name. Ask for a new code' };
    if (r[0] !== pepper(String(b.code || ''))) { sh.getRange(a.row, 7, 1, 1).setValues([[[r[0], r[1], Number(r[2]) + 1].join('|')]]); return { ok: false, error: 'That code is not right' }; }
    sh.getRange(a.row, 1, 1, 7).setValues([[a.id, a.person_id, pepper(b.pin_hash), 0, 0, new Date(), '']]);
    const text = blobGet('backup:' + a.person_id);
    return { ok: true, user, person_id: a.person_id, backup: text ? JSON.parse(text) : null };
  }
  if (b.action === 'backup') {
    const a = findAccount(sh, b.person_id, 1), right = a && a.locked > Date.now() && a.pin_hash === pepper(b.pin_hash), err = right ? null : check(sh, a, b.pin_hash); // someone guessing at a name must not stop its own phone from backing up
    if (err) return { ok: false, error: err };
    blobPut('backup:' + a.person_id, JSON.stringify(b.data || {}));
    return { ok: true, at: Date.now() };
  }
  return { ok: false, error: 'Unknown action' };
}

// Run this once from the editor (pick "authorise" at the top, then Run). It switches phone notifications on:
// makes the key pair that proves notifications come from this script, and a timer for "quiet at night" ones.
function authorise() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  MailApp.getRemainingDailyQuota(); // asks for permission to email you when someone sends a report
  UrlFetchApp.getRequest('https://fcm.googleapis.com/'); // asks for permission to reach the notification services
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PUSH_PRIVATE')) {
    const d = ecRandom();
    props.setProperties({ PUSH_PRIVATE: b64u(big32(d)), PUSH_PUBLIC: b64u(ecBytes(ecMul(d, EC.G))) });
  }
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'pushMorning')) ScriptApp.newTrigger('pushMorning').timeBased().everyMinutes(30).create();
  remindTimer();
  return 'OK';
}

/* ---------- Phone notifications (standard Web Push: no Firebase, no Apple or Google account) ----------
   Off until authorise() has been run. Each notification is encrypted so only the person's own phone can read it.
   What it shows: the group name, the sender's display name and the start of the message. */
const PUSH_FROM = 'https://praveenmtomy.github.io/Personal-Coach/';
const QUIET_FROM = 22, QUIET_TO = 7; // hours on the person's own clock
// Only the real notification services, so nobody can make this script call other sites
const PUSH_HOSTS = /^https:\/\/(fcm\.googleapis\.com|jmt17\.google\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[^\s]+$/;
let PUSH_QUEUE = []; // filled while a request is handled, sent by pushFlush once the lock is free

function pushKey() { return PropertiesService.getScriptProperties().getProperty('PUSH_PUBLIC') || ''; }
function webpushOn(b, me) {
  if (!pushKey()) return { ok: false, error: 'Notifications aren\'t switched on yet' };
  const s = b.sub || {}, ep = String(s.endpoint || ''), p = String((s.keys || {}).p256dh || ''), a = String((s.keys || {}).auth || '');
  if (ep.length > 1000 || !PUSH_HOSTS.test(ep) || !/^[A-Za-z0-9_-]{87}$/.test(p) || !/^[A-Za-z0-9_-]{22}$/.test(a)) return { ok: false, error: 'This phone\'s notifications aren\'t supported' };
  try { ecPoint(unb64u(p)); } catch (e) { return { ok: false, error: 'This phone\'s notifications aren\'t supported' }; }
  const tz = /^[A-Za-z0-9_+\/-]{1,50}$/.test(String(b.tz || '')) ? String(b.tz) : 'GMT', id = pushId(ep);
  const sh = groupSheet('web_push');
  // keep the newest few phones per person
  rowsOf('web_push').filter((r) => String(r.person_id) === me && String(r.id) !== id).slice(0, -4).reverse().forEach((r) => sh.deleteRow(r._row));
  const row = [id, me, ep, 'k:' + p, 'k:' + a, tz, b.quiet === false ? 'no' : 'yes', '', '', new Date(), b.msgs === false ? 'no' : ''];
  upsertRaw('web_push', row);
  if (b.hello) PUSH_QUEUE.push({ sub: pushSub(row), msg: { title: 'Notifications are on 🎉', body: 'You\'ll see new messages here, even when FitBurrow is closed.', tag: 'hello', kind: 'hello' } });
  return { ok: true };
}
function webpushOff(b, me) {
  const id = pushId(String(b.endpoint || ''));
  rowsOf('web_push').filter((r) => String(r.id) === id && String(r.person_id) === me).reverse().forEach((r) => groupSheet('web_push').deleteRow(r._row));
  return { ok: true };
}
const pushId = (ep) => b64u(sha256(utf8(ep))).slice(0, 20).replace(/^[^A-Za-z]/, 'x');
const pushSub = (row) => ({ id: String(row[0]), endpoint: String(row[2]), p256dh: String(row[3]).slice(2), auth: String(row[4]).slice(2) });
const plain = (v) => String(v || '').replace(/^'/, '');
function isQuiet(tz) { let h = 12; try { h = Number(Utilities.formatDate(new Date(), String(tz), 'H')); } catch (e) { /* unknown zone: send */ } return h >= QUIET_FROM || h < QUIET_TO; }
// make: what to show now. hold: how to add it to what waits until the morning
function pushTo(ids, msg, hold) {
  try {
    if (!pushKey()) return;
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('web_push'); if (!sh) return;
    const col = TABS.web_push.indexOf('held') + 1;
    rowsOf('web_push').forEach((r) => {
      if (!ids[String(r.person_id)] || String(r.msgs) === 'no') return;
      if (String(r.quiet) !== 'no' && isQuiet(r.tz)) {
        const held = parseHeld(r.held); hold(held); sh.getRange(r._row, col).setValue(JSON.stringify(held));
        PropertiesService.getScriptProperties().setProperty('PUSH_HELD', '1');
      } else PUSH_QUEUE.push({ sub: pushSub(TABS.web_push.map((c) => r[c])), msg });
    });
  } catch (e) { console.error('push: ' + e); /* a notification problem never stops the message itself */ }
}
function parseHeld(v) { try { const h = JSON.parse(v); return { chat: h.chat || {}, hi: h.hi || 0 }; } catch (e) { return { chat: {}, hi: 0 }; } }
function pushChat(g, me, act, from, text, media) {
  const ids = {}, gid = String(g.id), name = plain(g.name) || 'Your group'; act.forEach((m) => { if (String(m.person_id) !== me) ids[String(m.person_id)] = true; });
  const chars = Array.from(text || ''), what = chars.length ? chars.slice(0, 120).join('') + (chars.length > 120 ? '…' : '') : media === 'video' ? '🎬 Video' : '📷 Photo';
  pushTo(ids, { title: name, body: (plain(from) || 'Someone') + ': ' + what, tag: 'chat:' + gid, kind: 'chat', group: gid, add: { [gid]: 1 } },
    (h) => { const c = h.chat[gid] || { name, n: 0 }; c.n++; h.chat[gid] = c; });
}
function pushCheer(g, from, to, kind, note) {
  const who = plain(from) || 'Someone', gid = String(g.id);
  pushTo({ [to]: true }, { title: plain(g.name) || 'FitBurrow', body: kind === 'nudge' ? '👋 ' + who + ' said hi to you' : '👏 ' + who + ' high-fived you' + (note ? ': ' + plain(note) : ''), tag: 'hi:' + gid, kind: 'hi', group: gid }, (h) => { h.hi++; });
}
// Opening the app clears what was waiting for the morning
function pushSeen(me) {
  if (!PropertiesService.getScriptProperties().getProperty('PUSH_HELD')) return;
  const sh = groupSheet('web_push'), col = TABS.web_push.indexOf('held') + 1;
  rowsOf('web_push').forEach((r) => { if (String(r.person_id) === me && r.held) sh.getRange(r._row, col).setValue(''); });
}
// The 30-minute timer (made by authorise)
function pushMorning() {
  if (cloudTimer(true)) return;
  morningSummary();
  try { remindTimer(); remindDue(); } catch (e) { console.error('reminders: ' + e); }
  try { missYou(); } catch (e) { console.error('say hi: ' + e); }
  try { buddyResults(); } catch (e) { console.error('buddy week: ' + e); }
  try { togetherClean(); } catch (e) { console.error('together: ' + e); }
  pushFlush();
}
// People whose night is over get one notification that sums up what they missed
function morningSummary() {
  const props = PropertiesService.getScriptProperties(); if (!props.getProperty('PUSH_HELD')) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const sh = groupSheet('web_push'), col = TABS.web_push.indexOf('held') + 1; let left = false;
    rowsOf('web_push').forEach((r) => {
      if (!r.held) return;
      if (isQuiet(r.tz)) { left = true; return; }
      const h = parseHeld(r.held), gids = Object.keys(h.chat), n = gids.reduce((t, k) => t + h.chat[k].n, 0), add = {}; gids.forEach((k) => { add[k] = h.chat[k].n; });
      const one = gids.length === 1, chat = n ? n + ' new message' + (n > 1 ? 's' : '') + (one ? '' : ' in ' + gids.length + ' groups') : '';
      const hi = h.hi ? h.hi + ' high-five' + (h.hi > 1 ? 's' : '') + ' or hello' + (h.hi > 1 ? 's' : '') + ' for you' : '';
      sh.getRange(r._row, col).setValue('');
      if (n || h.hi) PUSH_QUEUE.push({ sub: pushSub(TABS.web_push.map((c) => r[c])), msg: { title: one ? h.chat[gids[0]].name : 'FitBurrow', body: [chat, hi].filter(Boolean).join(' and '), tag: one ? 'chat:' + gids[0] : 'morning', kind: n ? 'chat' : 'hi', group: one ? gids[0] : '', add } });
    });
    if (!left) props.deleteProperty('PUSH_HELD');
  } finally { lock.releaseLock(); }
}

/* ---------- Workout reminders ----------
   People choose their days and a time. A timer looks every 5 minutes; the 30-minute timer makes that one by itself and
   also looks, so an updated script needs no extra step. Quiet nights don't hold these back: the person picked the time. */
const REMIND_LATE = 60; // minutes after which a missed reminder is no longer sent
function remindTimer() {
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'pushReminders')) ScriptApp.newTrigger('pushReminders').timeBased().everyMinutes(5).create();
}
function pushReminders() { if (cloudTimer(false)) return; remindDue(); pushFlush(); }
function remindSet(b, me) {
  const sh = groupSheet('reminders'), old = rowsOf('reminders').filter((r) => String(r.person_id) === me)[0];
  if (b.off) { if (old) sh.deleteRow(old._row); return { ok: true }; }
  const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => Array.isArray(b.days) && b.days.indexOf(d) >= 0), at = Number(b.at);
  if (!pushKey()) return { ok: false, error: 'Notifications aren\'t switched on yet' };
  if (!days.length || at !== Math.floor(at) || at < 0 || at > 1439) return { ok: false, error: 'Pick at least one day and a time' };
  const tz = /^[A-Za-z0-9_+\/-]{1,50}$/.test(String(b.tz || '')) ? String(b.tz) : 'GMT', d = 'd' + days.join('');
  // a new time that has just gone by is for next time, not for right now
  const same = old && String(old.days) === d && Number(old.at) === at && String(old.tz) === tz, sent = same ? String(old.sent) : 'd' + remindDay(at, tz);
  upsertRaw('reminders', [me, me, d, at, tz, /^\d{4}-\d{2}-\d{2}$/.test(String(b.done || '')) ? 'd' + b.done : '', sent, new Date()]);
  if (Array.isArray(b.breaks)) saveBreaks(me, b.breaks);
  return { ok: true };
}
// The person's date if their time came within the last hour, otherwise ''
function remindDay(at, tz) {
  const now = new Date(), p = Utilities.formatDate(now, tz, 'HH:mm').split(':'), late = (Number(p[0]) * 60 + Number(p[1]) - at + 1440) % 1440;
  return late < REMIND_LATE ? Utilities.formatDate(new Date(now.getTime() - late * 60e3), tz, 'yyyy-MM-dd') : '';
}
function remindDue() {
  if (!pushKey()) return;
  const due = () => rowsOf('reminders').map((r) => ({ r, day: remindDay(Number(r.at), String(r.tz)) }))
    .filter((x) => x.day && String(x.r.sent) !== 'd' + x.day && String(x.r.days).slice(1).indexOf(String(new Date(x.day + 'T12:00:00Z').getUTCDay())) >= 0);
  if (!due().length) return; // most of the time there is nothing to do, and nobody has to wait for the lock
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const sh = groupSheet('reminders'), col = TABS.reminders.indexOf('sent') + 1, breaks = breaksOf(), ids = {};
    due().forEach(({ r, day }) => {
      sh.getRange(r._row, col).setValue('d' + day); const id = String(r.person_id);
      const off = (breaks[id] || []).some((x) => x.from <= day && (!x.until || x.until >= day));
      if (!off && String(r.done) !== 'd' + day) ids[id] = true;
    });
    // the phone itself adds which workout it is
    rowsOf('web_push').forEach((r) => { if (ids[String(r.person_id)]) PUSH_QUEUE.push({ sub: pushSub(TABS.web_push.map((c) => r[c])), ttl: 7200, msg: { title: '💪 Time for your workout', body: 'Tap to see what\'s on today.', tag: 'remind', kind: 'remind', group: '' } }); });
  } finally { lock.releaseLock(); }
}

/* ---------- Report and block ----------
   Block: the two people stop seeing each other in every group (messages, photos, activity), and nobody is told.
   Report: goes only to the owner of this Sheet, with a copy of what was reported, and hides it for the person who sent it.
   Owner: an email arrives, then menu Fitkin > Look at reports. To let someone back in, clear "stopped" in the status column. */
const REPORTS_A_DAY = 20;
const REASONS = { rude: 'Rude or bullying', sexual: 'Sexual or nude', violent: 'Violent or a threat', spam: 'Spam or a scam', other: 'Something else' };
const STOPPED = 'Groups are switched off for you after a report. The rest of FitBurrow still works';
let HIDE = { who: {}, item: {}, stopped: false }; // for the person asking: people and posts they don't see
let REPORT_NEW = null; // the report to email about, once the lock is free
const visible = (m) => !HIDE.who[String(m.person_id)];
const shown = (r) => !HIDE.who[String(r.person_id)] && !HIDE.item[String(r.id)];
function setHidden(me) {
  HIDE = { who: {}, item: {}, stopped: false };
  rowsOf('blocks').forEach((r) => { if (String(r.from_id) === me) HIDE.who[String(r.to_id)] = true; else if (String(r.to_id) === me) HIDE.who[String(r.from_id)] = true; });
  rowsOf('reports').forEach((r) => { if (String(r.from_id) === me && r.item) HIDE.item[String(r.item)] = true; if (String(r.about_id) === me && String(r.status) === 'stopped') HIDE.stopped = true; });
}
const blockList = (me) => rowsOf('blocks').filter((r) => String(r.from_id) === me).map((r) => ({ id: keyOf('block', r.id), name: plain(r.name) }));
// What the app points at: a message, photo, comment, high-five note, recipe or person in this group
function safetyTarget(b, gid, act, members) {
  const kind = String(b.kind || ''), key = String(b.item || ''), has = (r) => String(r.group_id) === gid, pic = (v) => (v ? 'data:image/jpeg;base64,' + v : '');
  let r = null, who = '', text = '', media = () => '';
  if (kind === 'person') { r = act.filter((m) => m.p === key)[0]; if (r) { who = r.person_id; media = () => (/^data:/.test(String(r.avatar)) ? String(r.avatar) : ''); text = 'Their name and picture: ' + plain(r.display_name); } }
  if (kind === 'chat') { r = rowsOf('chat').filter((x) => has(x) && chatKey(x.id) === key)[0]; if (r) { who = r.person_id; text = plain(r.text); media = () => (r.file_id && r.file_id !== 'expired' ? blobGet('chat:' + r.file_id) : ''); } }
  if (kind === 'photo') { r = rowsOf('photos').filter((x) => photoKey(x.id) === key && String(x.group_ids).split(',').indexOf(gid) >= 0)[0]; if (r) { who = r.person_id; text = plain(r.caption); media = () => pic(blobGet('photo:' + r.file_id)); } }
  if (kind === 'comment') { r = rowsOf('photo_comments').filter((x) => has(x) && keyOf('comment', x.id) === key)[0]; if (r) { who = r.person_id; text = plain(r.text); } }
  if (kind === 'note') { r = rowsOf('cheers').filter((x) => has(x) && keyOf('note', x.id) === key)[0]; if (r) { who = r.from_id; text = plain(r.note); } }
  if (kind === 'recipe') { r = rowsOf('recipes').filter((x) => has(x) && String(x.id) === key)[0]; if (r) { who = r.person_id; text = [plain(r.title), plain(r.how)].filter(Boolean).join('\n'); media = () => pic(blobGet('recipe:' + (r.file_id || r.how_file))); } }
  if (!r) return null;
  const m = members.filter((x) => has(x) && String(x.person_id) === String(who))[0];
  return { kind, who: String(who), id: kind === 'person' ? '' : String(r.id), text, media, name: m ? plain(m.display_name) : 'Someone' };
}
function safetyAction(b, g, mine, act, me, members) {
  const gid = String(g.id), t = safetyTarget(b, gid, act, members);
  if (!t) return { ok: false, error: 'This isn\'t there any more' };
  if (t.who === me) return { ok: false, error: 'That one is yours' };
  if (b.action === 'report_send') {
    if (!REASONS[b.reason]) return { ok: false, error: 'Tap what\'s wrong first' };
    const id = keyOf('report', me + ':' + t.kind + ':' + (t.id || gid + ':' + t.who)), rows = rowsOf('reports'), had = rows.filter((r) => String(r.id) === id)[0];
    if (!had || (t.kind === 'person' && String(had.status) !== 'waiting' && String(had.status) !== 'stopped')) {
      if (rows.filter((r) => String(r.from_id) === me && Date.now() - msOf(r.sent) < 864e5).length >= REPORTS_A_DAY) return { ok: false, error: 'That\'s a lot of reports today. You can still block someone' };
      const data = t.media() || ''; blobDel('report:' + id); if (data) blobPut('report:' + id, data);
      upsertRaw('reports', [id, new Date(), 'waiting', REASONS[b.reason], clean(t.name), clean(plain(g.name)), t.kind, clean(t.text), /^data:video/.test(data) ? 'video' : data ? 'photo' : '', clean(mine.display_name), me, t.who, gid, t.id, new Date()]);
      REPORT_NEW = { reason: REASONS[b.reason], kind: t.kind };
    }
  }
  if (b.action === 'block_on' || b.block === true) {
    upsertRaw('blocks', [me + ':' + t.who, me, t.who, clean(t.name), new Date()]);
    buddyRows().forEach((x) => { if ((x.status === 'on' || x.status === 'asked') && ((x.from === me && x.to === t.who) || (x.from === t.who && x.to === me))) buddySet(x, { status: 'off' }); });
    dropRows('asks', (a) => (String(a.from_id) === me && String(a.to_id) === t.who) || (String(a.from_id) === t.who && String(a.to_id) === me));
  }
  return { ok: true };
}
// Says that a report is waiting, never what it is about. Goes to the owner of this Sheet (or the Script Property REPORT_EMAIL)
function reportMail() {
  const r = REPORT_NEW; REPORT_NEW = null; if (!r) return;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet(), own = ss.getOwner(), to = PropertiesService.getScriptProperties().getProperty('REPORT_EMAIL') || (own && own.getEmail()); if (!to) return;
    MailApp.sendEmail(to, 'FitBurrow: someone sent a report', 'Reason: ' + r.reason + ' (' + r.kind + ').\n\nPlease look at it within 24 hours. Open the Sheet, then choose Fitkin > Look at reports:\n' + ss.getUrl());
  } catch (e) { console.error('report email: ' + e); /* the report itself is already saved */ }
}
function lookAtReports() {
  if (cloudState().on) { SpreadsheetApp.getUi().alert('Reports are in the app now: Settings > Look after FitBurrow.'); return; }
  const ui = SpreadsheetApp.getUi(), l = rowsOf('reports').filter((r) => String(r.status) === 'waiting'), r = l[0];
  if (!r) { ui.alert('No reports are waiting. 🎉'); return; }
  const h = (v) => plain(v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), data = r.media ? blobGet('report:' + r.id) || '' : '', ok = /^data:(image\/jpeg|video\/(mp4|webm))[A-Za-z0-9.,;=+\/-]*$/i.test(data);
  const pic = ok ? (String(r.media) === 'video' ? '<video controls playsinline src="' + data + '"></video>' : '<img src="' + data + '">') : '';
  ui.showModalDialog(HtmlService.createHtmlOutput('<style>body{font:15px system-ui,sans-serif;margin:4px}img,video{max-width:100%;max-height:300px;border-radius:10px;display:block;margin:10px 0}blockquote{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f1ea;margin:10px 0;padding:10px;border-radius:10px}button{display:block;width:100%;font:inherit;padding:11px;margin:8px 0;border-radius:10px;border:1px solid #bbb;background:#fff;cursor:pointer}</style>'
    + '<p><b>' + h(r.reason) + '</b><br>' + h(r.about_name) + ' in ' + h(r.group_name) + ' (' + h(r.kind) + ')<br><small>Reported by ' + (h(r.from_name) || 'someone who has left') + '</small></p>' + (r.text ? '<blockquote>' + h(r.text) + '</blockquote>' : '') + pic
    + '<button onclick="go(\'ok\')">Nothing wrong, leave it</button><button onclick="go(\'down\')">Take it down</button><button onclick="go(\'stop\')">Take it down and switch off groups for ' + h(r.about_name) + '</button><p id="s"></p>'
    + '<script>function go(w){document.querySelectorAll("button").forEach(function(b){b.disabled=true});document.getElementById("s").textContent="One moment...";google.script.run.withFailureHandler(function(e){document.getElementById("s").textContent=e.message}).withSuccessHandler(function(){google.script.host.close()}).decideReport(' + JSON.stringify(String(r.id)) + ',w)}</script>').setWidth(420).setHeight(560), l.length > 1 ? l.length + ' reports waiting' : '1 report waiting');
}
function decideReport(id, what) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const r = rowsOf('reports').filter((x) => String(x.id) === String(id))[0]; if (!r || ['ok', 'down', 'stop'].indexOf(what) < 0) return;
    if (what !== 'ok') takeDown(r);
    if (what === 'stop') dropRows('web_push', (x) => String(x.person_id) === String(r.about_id)); // no more messages on their lock screen
    blobDel('report:' + r.id);
    const sh = groupSheet('reports'); sh.getRange(r._row, TABS.reports.indexOf('status') + 1).setValue({ ok: 'nothing wrong', down: 'taken down', stop: 'stopped' }[what]); sh.getRange(r._row, TABS.reports.indexOf('updated') + 1).setValue(new Date());
  } finally { lock.releaseLock(); }
  if (rowsOf('reports').some((x) => String(x.status) === 'waiting')) SpreadsheetApp.getActiveSpreadsheet().toast('Another report is waiting: Fitkin > Look at reports');
}
function takeDown(r) {
  const it = (x) => String(x.id) === String(r.item), kind = String(r.kind);
  if (kind === 'person') { rowsOf('group_members').forEach((m) => { if (String(m.person_id) === String(r.about_id)) groupSheet('group_members').getRange(m._row, TABS.group_members.indexOf('avatar') + 1).setValue(''); }); return; }
  if (kind === 'chat') rowsOf('chat').filter(it).forEach((c) => { if (c.file_id && c.file_id !== 'expired') blobDel('chat:' + c.file_id); dropRows('photo_reacts', (x) => String(x.photo_id) === 'chat:' + c.id); });
  if (kind === 'photo') { rowsOf('photos').filter(it).forEach(dropPhoto); return; }
  if (kind === 'recipe') { dropRecipes(it); return; }
  if (kind === 'note') { rowsOf('cheers').filter(it).forEach((c) => groupSheet('cheers').getRange(c._row, TABS.cheers.indexOf('note') + 1).setValue('')); return; }
  dropRows(kind === 'chat' ? 'chat' : 'photo_comments', it);
}

/* ---------- Together today: plans people can join, and the question of the day ---------- */
const PLAN_UP = 2 * 36e5;   // a plan stays up for two hours after it starts
const PLAN_KEEP = 7;        // days until a past plan is deleted
const DAILY_KEEP = 3;       // days until answers are deleted
const PLAN_MAX = 10;        // coming plans in one group
function togetherBoard(g, act, me) {
  const gid = String(g.id), ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone(), short = {}, name = {}, t = sheetToday();
  act.forEach((m) => { short[String(m.person_id)] = m.p; name[String(m.person_id)] = plain(m.display_name); });
  const said = rowsOf('plan_replies').filter((r) => String(r.group_id) === gid && short[String(r.person_id)]);
  const who = (id, a) => said.filter((r) => String(r.plan_id) === id && String(r.answer) === a).map((r) => short[String(r.person_id)]);
  return {
    plans: rowsOf('plans').filter((p) => String(p.group_id) === gid && short[String(p.person_id)] && Number(p.at) > Date.now() - PLAN_UP)
      .map((p) => ({ id: String(p.id), what: plain(p.what), place: plain(p.place), at: Number(p.at), off: Number(p.off) || 0, by: name[String(p.person_id)], mine: String(p.person_id) === me, yes: who(String(p.id), 'yes'), no: who(String(p.id), 'no') })),
    // yesterday to tomorrow, because "today" is not the same date everywhere; the phone picks its own day
    daily: rowsOf('daily').filter((r) => String(r.group_id) === gid && short[String(r.person_id)]).map((r) => ({ who: short[String(r.person_id)], day: ymd2(r.date, tz), q: String(r.q), pick: String(r.pick) }))
      .filter((r) => r.day >= shiftDay(t, -1) && r.day <= shiftDay(t, 1)),
  };
}
function togetherAction(b, g, mine, act, me, members) {
  const gid = String(g.id), text = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
  const tell = () => { if (text(b.text, 300)) chatAction({ action: 'chat_send', text: text(b.text, 300) }, g, me, act, members); };
  if (b.action === 'daily_answer') {
    const day = buddyToday(b), q = String(b.q || ''), pick = String(b.pick || '');
    if (!/^[a-z]{1,12}$/.test(q) || (pick !== 'a' && pick !== 'b')) return { ok: false, error: 'Pick one of the two' };
    upsertRaw('daily', [gid + ':' + me + ':' + day, gid, me, day, q, pick, new Date()]);
    return { ok: true };
  }
  if (b.action === 'plan_add') {
    const what = text(b.what, 40), place = text(b.place, 60), at = Math.round(Number(b.at)), off = Math.round(Number(b.off)) || 0;
    if (!what) return { ok: false, error: 'Say what you want to do' };
    if (!(at > Date.now() - 36e5 && at < Date.now() + 60 * 864e5) || Math.abs(off) > 900) return { ok: false, error: 'Pick another time' };
    if (rowsOf('plans').filter((p) => String(p.group_id) === gid && Number(p.at) > Date.now()).length >= PLAN_MAX) return { ok: false, error: 'This group already has ' + PLAN_MAX + ' plans coming up' };
    const id = Utilities.getUuid();
    groupSheet('plans').appendRow([id, gid, me, clean(what), clean(place), at, off, new Date()]);
    upsertRaw('plan_replies', [id + ':' + me, id, gid, me, 'yes', new Date()]);
    tell(); // the ask is a normal chat message, so notifications and quiet hours work as usual
    return { ok: true, plan: id };
  }
  const p = rowsOf('plans').filter((x) => String(x.id) === String(b.plan) && String(x.group_id) === gid && shown(x))[0];
  if (!p) return { ok: true, gone: true };
  if (b.action === 'plan_off') {
    if (String(p.person_id) !== me) return { ok: false, error: 'Only the person who made the plan can call it off' };
    dropPlans((x) => String(x.id) === String(p.id)); tell();
    return { ok: true };
  }
  if (b.action === 'plan_reply') {
    const id = p.id + ':' + me, was = rowsOf('plan_replies').filter((r) => String(r.id) === id)[0], ans = b.yes === true ? 'yes' : 'no';
    if (String(p.person_id) === me) return { ok: true };
    upsertRaw('plan_replies', [id, String(p.id), gid, me, ans, new Date()]);
    // tell the planner about a yes, and about someone who drops out
    if (ans !== (was ? String(was.answer) : 'no') && act.some((m) => String(m.person_id) === String(p.person_id)))
      pushTo({ [String(p.person_id)]: true }, { title: plain(g.name) || 'FitBurrow', body: (ans === 'yes' ? '🙌 ' : '') + (plain(mine.display_name) || 'Someone') + (ans === 'yes' ? ' is in for your plan' : ' can\'t make your plan after all'), tag: 'plan:' + p.id, kind: 'hi', group: gid }, (h) => { h.hi++; });
    return { ok: true };
  }
  return { ok: false, error: 'Unknown action' };
}
function dropRows(name, hit) {
  const rows = rowsOf(name).filter(hit); if (!rows.length) return;
  const sh = groupSheet(name); rows.reverse().forEach((r) => sh.deleteRow(r._row));
}
function dropPlans(hit) {
  dropRows('plans', hit); const left = {}; rowsOf('plans').forEach((p) => { left[String(p.id)] = true; });
  dropRows('plan_replies', (r) => !left[String(r.plan_id)]);
}
// Runs on the 30-minute timer
function togetherClean() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), old = shiftDay(sheetToday(), -DAILY_KEEP);
    dropPlans((p) => Number(p.at) < Date.now() - PLAN_KEEP * 864e5);
    dropRows('daily', (r) => ymd2(r.date, tz) < old);
  } finally { lock.releaseLock(); }
}

/* ---------- Our recipes: a book each group fills together ---------- */
const RECIPE_MAX = 60; // in one group
const isJpeg = (v, max) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(v)) && String(v).length <= max;
const recipeCount = (gid) => rowsOf('recipes').filter((r) => String(r.group_id) === String(gid)).length;
// The checked parts of a recipe. A part that wasn't sent stays undefined, so a change leaves it as it was
function recipeInput(b) {
  const o = { title: String(b.title || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 60), how: String(b.how || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, ' ').trim().slice(0, 2000) };
  if (!o.title) return { error: 'Give the recipe a name first' };
  if (b.how_image && !isJpeg(b.how_image, 700000)) return { error: 'The photo of the recipe is too big' };
  if (b.image && !isJpeg(b.image, 700000)) return { error: 'That photo is too big' };
  if (b.how_image !== undefined) o.howImage = String(b.how_image || '').split(',')[1] || '';
  if (b.image !== undefined) o.image = String(b.image || '').split(',')[1] || '';
  if (b.thumb !== undefined) o.thumb = isJpeg(b.thumb, 30000) ? String(b.thumb) : '';
  return o;
}
function recipeBlob(data) { if (!data) return ''; const id = Utilities.getUuid(); blobPut('recipe:' + id, data); return id; }
function recipeAdd(gid, cook, by, rec, image, photoId) {
  const id = Utilities.getUuid(), now = new Date();
  groupSheet('recipes').appendRow([id, String(gid), cook, by, clean(rec.title), clean(rec.how), recipeBlob(image), recipeBlob(rec.howImage), rec.thumb || '', photoId || '', now, now]);
  return id;
}
function dropRecipes(hit) {
  rowsOf('recipes').filter(hit).forEach((r) => {
    [r.file_id, r.how_file].forEach((f) => { if (f) blobDel('recipe:' + f); });
    dropRows('photo_reacts', (x) => String(x.photo_id) === 'recipe:' + r.id);
  });
  dropRows('recipes', hit);
}
function recipeAction(b, g, mine, act, me, members, owner) {
  const gid = String(g.id), inG = {}; act.forEach((m) => { inG[String(m.person_id)] = true; });
  const all = rowsOf('recipes').filter((r) => String(r.group_id) === gid && shown(r)), hearts = rowsOf('photo_reacts').filter((x) => String(x.group_id) === gid && String(x.photo_id).indexOf('recipe:') === 0 && inG[String(x.person_id)]);
  const nameOf = (pid) => plain((members.filter((m) => String(m.group_id) === gid && String(m.person_id) === pid)[0] || {}).display_name) || 'Someone';
  const show = (r) => { const h = hearts.filter((x) => String(x.photo_id) === 'recipe:' + r.id); return { id: String(r.id), title: plain(r.title), by: nameOf(String(r.person_id)), mine: String(r.person_id) === me, hearts: h.length, loved: h.some((x) => String(x.person_id) === me) }; };
  if (b.action === 'recipe_list') return { ok: true, recipes: all.map((r) => Object.assign(show(r), { thumb: String(r.thumb || ''), at: msOf(r.added) })).sort((x, y) => y.hearts - x.hearts || y.at - x.at) };
  if (b.action === 'recipe_save' && !b.recipe) {
    const rec = recipeInput(b); if (rec.error) return { ok: false, error: rec.error };
    if (!b.photo) { if (all.length >= RECIPE_MAX) return { ok: false, error: 'Our recipes is full (' + RECIPE_MAX + '). Take one out first' }; return { ok: true, id: recipeAdd(gid, me, me, rec, rec.image, '') }; }
    // someone's meal photo: it has to be a meal in this group, posted by someone still in it
    const ph = rowsOf('photos').filter((x) => photoKey(x.id) === String(b.photo) && String(x.kind) === 'meal' && String(x.group_ids).split(',').indexOf(gid) >= 0 && inG[String(x.person_id)] && shown(x))[0];
    if (!ph) return { ok: false, error: 'This photo has expired' };
    const had = all.filter((r) => String(r.photo_id) === String(ph.id))[0]; if (had) return { ok: true, id: String(had.id) };
    if (all.length >= RECIPE_MAX) return { ok: false, error: 'Our recipes is full (' + RECIPE_MAX + '). Take one out first' };
    const cook = String(ph.person_id), id = recipeAdd(gid, cook, me, { title: rec.title, how: '', thumb: rec.thumb }, blobGet('photo:' + ph.file_id) || '', String(ph.id));
    if (cook !== me) pushTo({ [cook]: true }, { title: plain(g.name) || 'FitBurrow', body: '📖 ' + (plain(mine.display_name) || 'Someone') + ' saved your ' + rec.title + ' in Our recipes. Add how it\'s made?', tag: 'recipe:' + id, kind: 'hi', group: gid }, (h) => { h.hi++; });
    return { ok: true, id };
  }
  const r = all.filter((x) => String(x.id) === String(b.recipe))[0]; if (!r) return { ok: false, error: 'This recipe was taken out' };
  const cook = String(r.person_id) === me, may = cook || String(r.saved_by) === me;
  if (b.action === 'recipe_get') {
    const pic = (f) => { const d = f ? blobGet('recipe:' + f) : ''; return d ? 'data:image/jpeg;base64,' + d : ''; };
    return { ok: true, recipe: Object.assign(show(r), { how: plain(r.how), image: pic(r.file_id), howImg: pic(r.how_file), edit: may, remove: may || owner }) };
  }
  if (b.action === 'recipe_love') {
    const id = 'recipe:' + r.id + ':' + gid + ':' + me; dropRows('photo_reacts', (x) => String(x.id) === id);
    if (b.on === true) groupSheet('photo_reacts').appendRow([id, 'recipe:' + r.id, gid, me, '❤️', new Date()]);
    return { ok: true };
  }
  if (b.action === 'recipe_off') {
    if (!may && !owner) return { ok: false, error: 'Only the cook, the person who saved it or the group owner can take it out' };
    dropRecipes((x) => String(x.id) === String(r.id)); return { ok: true };
  }
  if (b.action === 'recipe_save') {
    if (!may) return { ok: false, error: 'Only the cook or the person who saved it can change it' };
    const rec = recipeInput(b); if (rec.error) return { ok: false, error: rec.error };
    const set = (k, v) => groupSheet('recipes').getRange(r._row, TABS.recipes.indexOf(k) + 1).setValue(v), swap = (k, data) => { if (r[k]) blobDel('recipe:' + r[k]); set(k, recipeBlob(data)); };
    set('title', clean(rec.title)); set('how', clean(rec.how)); set('updated', new Date());
    if (rec.howImage !== undefined) swap('how_file', rec.howImage);
    if (rec.image !== undefined) { swap('file_id', rec.image); set('thumb', rec.thumb || ''); }
    return { ok: true, id: String(r.id) };
  }
  return { ok: false, error: 'Unknown action' };
}

/* ---------- Someone went quiet: ask one friend to say hi ----------
   Private on purpose: only that friend sees it, the quiet person only ever sees the hello, and nobody is asked
   about a person who is on a break. */
const QUIET_DAYS = 3;      // ask after this many full days with nothing logged
const QUIET_MAX = 10;      // later than this it's too late for a casual hello
const SAME_PERSON = 14;    // days before anyone is asked about the same person again
const SAME_FRIEND = 7;     // days before the same friend is asked again
const AFTER_NOT_NOW = 30;  // ...and after they tapped "Not now"
const ASK_DAYS = 3;        // how long the friend sees the ask
const DAY = 864e5;

function parseBreaks(v) {
  let l = v; try { if (typeof v === 'string') l = JSON.parse(v); } catch (e) { l = []; }
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
  return (Array.isArray(l) ? l : []).filter((x) => x && ok(x.from) && (!x.until || (ok(x.until) && x.until >= x.from))).slice(-12).map((x) => ({ from: x.from, until: x.until || '' }));
}
function breaksOf() { const o = {}; rowsOf('breaks').forEach((r) => { o[String(r.person_id)] = parseBreaks(r.list); }); return o; }
function zonesOf() { const o = {}; rowsOf('zones').forEach((r) => { o[String(r.person_id)] = String(r.tz); }); return o; }
function saveZone(me, tz) { tz = String(tz || ''); if (/^[A-Za-z][A-Za-z0-9_+\/-]{1,49}$/.test(tz) && zonesOf()[me] !== tz) upsertRaw('zones', [me, me, tz, new Date()]); }
function dateIn(tz, other) { if (!tz) return other; try { return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'); } catch (e) { return other; } }
function saveBreaks(me, list) { upsertRaw('breaks', [me, me, JSON.stringify(parseBreaks(list)), new Date()]); }
const shiftDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
// One day of slack each side: "today" is not the same date everywhere in the world
const pausedNow = (list, today) => list.some((x) => x.from <= shiftDay(today, 1) && (!x.until || x.until >= shiftDay(today, -1)));
const lastBreakDay = (list, today) => list.reduce((t, x) => (x.until && x.until < today && x.until > t ? x.until : t), '');
const breakInWeek = (list, monday) => list.some((x) => x.from <= shiftDay(monday, 6) && (!x.until || x.until >= monday));
const sheetToday = () => Utilities.formatDate(new Date(), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
// When each person was last active, as a moment in time, so it works in every time zone
function lastActive() {
  const t = {}, see = (r) => { const id = String(r.person_id); t[id] = Math.max(t[id] || 0, msOf(r.updated)); };
  rowsOf('days').forEach((r) => { if (String(r.workout) === 'yes' || r.activity) see(r); });
  rowsOf('health').forEach((r) => { if (Number(r.exercise_min) >= 30 || Number(r.workouts) > 0) see(r); });
  return t;
}
function hourIn(tz) { try { return Number(Utilities.formatDate(new Date(), String(tz), 'H')); } catch (e) { return 12; } }
function missYou() {
  const props = PropertiesService.getScriptProperties(), now = Date.now();
  if (now - Number(props.getProperty('MISS_AT') || 0) < 55 * 60e3) return; // once an hour is plenty
  props.setProperty('MISS_AT', String(now));
  const active = lastActive(), breaks = breaksOf(), today = sheetToday(), ago = (v) => (now - msOf(v)) / DAY;
  // quiet since: the last active moment, or the end of a break if that is later
  const since = (id) => { const e = lastBreakDay(breaks[id] || [], today); return Math.max(active[id] || 0, e ? Date.parse(e + 'T12:00:00Z') + DAY / 2 : 0); };
  const quiet = Object.keys(active).filter((id) => { const d = (now - since(id)) / DAY; return d >= QUIET_DAYS && d <= QUIET_MAX && !pausedNow(breaks[id] || [], today); });
  if (!quiet.length) return;
  const live = {}, inGroup = {}, apart = {}, asks = rowsOf('asks'), cheers = rowsOf('cheers'), phones = {}, found = [];
  rowsOf('blocks').forEach((r) => { apart[r.from_id + ':' + r.to_id] = apart[r.to_id + ':' + r.from_id] = true; });
  rowsOf('groups').forEach((g) => { live[String(g.id)] = true; });
  rowsOf('group_members').forEach((m) => { const g = String(m.group_id); if (live[g] && String(m.active) === 'yes') (inGroup[g] = inGroup[g] || []).push(m); });
  rowsOf('web_push').forEach((r) => { const id = String(r.person_id), h = hourIn(r.tz); phones[id] = phones[id] || h >= 9 && h < 20; });
  const busy = {}; // friends who were asked not long ago
  asks.forEach((a) => { if (ago(a.asked) < (String(a.status) === 'no' ? AFTER_NOT_NOW : SAME_FRIEND)) busy[String(a.from_id)] = true; });
  quiet.forEach((id) => {
    if (asks.some((a) => String(a.to_id) === id && ago(a.asked) < SAME_PERSON)) return;
    if (cheers.some((c) => String(c.to_id) === id && msOf(c.updated) > since(id))) return; // someone already said hi
    let best = null;
    Object.keys(inGroup).forEach((g) => {
      const mine = inGroup[g].filter((m) => String(m.person_id) === id)[0]; if (!mine) return;
      inGroup[g].forEach((m) => {
        const f = String(m.person_id);
        // someone who is around themselves, not on a break, and awake (as far as we know)
        if (f === id || apart[f + ':' + id] || busy[f] || (now - (active[f] || 0)) / DAY > 2 || pausedNow(breaks[f] || [], today) || phones[f] === false) return;
        const close = cheers.filter((c) => (String(c.from_id) === f && String(c.to_id) === id) || (String(c.from_id) === id && String(c.to_id) === f)).length;
        const score = Math.min(5, close) + (phones[f] ? 2 : 0) + Math.random();
        if (!best || score > best.score) best = { score, f, g, name: plain(mine.display_name) || 'A friend' };
      });
    });
    if (best) { busy[best.f] = true; found.push({ id, best }); }
  });
  if (!found.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const sh = groupSheet('asks');
    rowsOf('asks').filter((a) => ago(a.asked) > 60).reverse().forEach((a) => sh.deleteRow(a._row));
    found.forEach(({ id, best }) => {
      sh.appendRow([Utilities.getUuid(), best.g, best.f, id, '', new Date(), new Date()]);
      pushTo({ [best.f]: true }, { title: 'FitBurrow', body: '👋 ' + best.name + ' might like a hello from you', tag: 'ask', kind: 'hi', group: '' }, () => {});
    });
  } finally { lock.releaseLock(); }
}
// What a friend still sees: gone once the person is active again, takes a break, or either of them left the group
function openAsks(me, members, groups) {
  const mine = rowsOf('asks').filter((a) => String(a.from_id) === me && !a.status && Date.now() - msOf(a.asked) < ASK_DAYS * DAY); if (!mine.length) return [];
  const active = lastActive(), breaks = breaksOf(), today = sheetToday();
  const row = (g, p) => members.filter((m) => String(m.group_id) === g && String(m.person_id) === p && String(m.active) === 'yes')[0];
  return mine.map((a) => ({ a, who: row(String(a.group_id), String(a.to_id)), me: row(String(a.group_id), me), g: groups.filter((g) => String(g.id) === String(a.group_id))[0] }))
    .filter((x) => x.who && visible(x.who) && x.me && x.g && (active[String(x.a.to_id)] || 0) < msOf(x.a.asked) && !pausedNow(breaks[String(x.a.to_id)] || [], today));
}
const asksFor = (me, members, groups) => openAsks(me, members, groups).map((x) => ({ id: String(x.a.id), name: plain(x.who.display_name), group_name: plain(x.g.name) }));
function askReply(b, me, members, groups) {
  const x = openAsks(me, members, groups).filter((y) => String(y.a.id) === String(b.ask))[0];
  if (!x) return { ok: true, gone: true };
  const hi = b.hi === true, to = String(x.a.to_id), gid = String(x.g.id), today = buddyToday(b);
  groupSheet('asks').getRange(x.a._row, TABS.asks.indexOf('status') + 1).setValue(hi ? 'hi' : 'no');
  if (hi) {
    upsertRaw('cheers', [gid + ':' + me + ':' + to + ':' + today + ':nudge', gid, me, to, today, 'nudge', new Date(), '']);
    pushCheer(x.g, x.me.display_name, to, 'nudge', '');
  }
  return { ok: true };
}

/* ---------- Buddy week ----------
   Two people in a group, 7 days. Each active day is one step, 5 steps gets you home, so there is always room for rest.
   Both home (or level) = no dare; otherwise the one behind does it. A break by either person stops the week, and
   nobody is told why. */
const BUDDY_DAYS = 7;
const BUDDY_STEPS = 5;
const BUDDY_ASK_DAYS = 3;   // an unanswered invite goes away after this
const BUDDY_SHOW_DAYS = 3;  // how long a result stays up
const buddyBroken = (list, start, end) => (list || []).some((x) => x.from <= end && (!x.until || x.until >= start));
const buddySteps = (days, start, end) => Object.keys(days || {}).filter((d) => d >= start && d <= end).sort();
// The phone's own date, if it is a possible one: "today" is not the same date everywhere in the world
function buddyToday(b) { const t = sheetToday(), d = String(b.today || ''); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= shiftDay(t, -1) && d <= shiftDay(t, 1) ? d : t; }
function buddyRows(gid) {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return rowsOf('buddies').filter((r) => !gid || String(r.group_id) === String(gid)).map((r) => ({ row: r._row, id: String(r.id), gid: String(r.group_id), from: String(r.from_id), to: String(r.to_id),
    dare: String(r.dare || ''), status: String(r.status), start: r.start ? ymd2(r.start, tz) : '', end: r.end ? ymd2(r.end, tz) : '', done: String(r.done || ''), told: String(r.told || ''), asked: msOf(r.asked), updated: msOf(r.updated) }));
}
function buddySet(x, vals) {
  const sh = groupSheet('buddies'); vals.updated = new Date();
  Object.keys(vals).forEach((k) => sh.getRange(x.row, TABS.buddies.indexOf(k) + 1).setValue(vals[k]));
}
// Same dates as the group board: anything logged, or 30 minutes of exercise from Apple Health
function buddyDays(ids) {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), o = {}, add = (r) => { const p = String(r.person_id); if (ids[p]) (o[p] = o[p] || {})[ymd2(r.date, tz)] = true; };
  rowsOf('days').forEach((d) => { if (String(d.workout) === 'yes' || d.activity) add(d); }); rowsOf('health').forEach((h) => { if (Number(h.exercise_min) >= 30 || Number(h.workouts) > 0) add(h); });
  return o;
}
const buddyWaiting = (x) => x.status === 'asked' && Date.now() - x.asked < BUDDY_ASK_DAYS * DAY;
const buddyLive = (x, breaks, today) => x.status === 'on' && x.end >= today && !buddyBroken(breaks[x.from], x.start, x.end) && !buddyBroken(breaks[x.to], x.start, x.end);
/* What one person may see in one group. Running and finished weeks show to the whole group; invites, "not this time"
   and stopped weeks only to the two people. Each side: the person's short id in this group, never their phone id. */
function buddyList(g, members, me, daysOf, breaks) {
  const rows = buddyRows(g.id); if (!rows.length) return [];
  const today = sheetToday(), days = daysOf(), idx = {}; members.forEach((m, i) => { idx[String(m.person_id)] = i; });
  const side = (p, x) => { const m = members[idx[p]]; return { id: m.p, name: plain(m.display_name), avatar: m.avatar || '', me: p === String(me), days: x.start ? buddySteps(days[p], x.start, x.end) : [] }; };
  const out = [];
  rows.filter((x) => idx[x.from] !== undefined && idx[x.to] !== undefined).sort((x, y) => y.updated - x.updated).forEach((x) => {
    const mine = x.from === String(me) || x.to === String(me), fresh = Date.now() - x.updated < 2 * DAY; let status = x.status;
    if (status === 'on' && (buddyBroken(breaks[x.from], x.start, x.end) || buddyBroken(breaks[x.to], x.start, x.end))) status = 'off';
    if (status === 'on' ? x.end < shiftDay(today, -BUDDY_SHOW_DAYS) : !mine) return;
    if (status === 'asked' && (!buddyWaiting(x) || (x.to === String(me) && pausedNow(breaks[x.from] || [], today)))) return;
    if (status === 'no' && (x.from !== String(me) || !fresh)) return;
    if (status === 'off' && (!x.start || (x.status === 'off' ? !fresh : x.end < today))) return;
    const o = { id: x.id, status, dare: x.dare, start: x.start, end: x.end, from: side(x.from, x), to: side(x.to, x), done: x.done === x.from ? 'from' : x.done === x.to ? 'to' : '' };
    // what these two did before: how often both got home, and who was ahead the other times
    if (mine) {
      const pair = { both: 0, from: 0, to: 0 };
      rows.forEach((y) => {
        if (y.status !== 'on' || y.end >= today || !((y.from === x.from && y.to === x.to) || (y.from === x.to && y.to === x.from)) || buddyBroken(breaks[y.from], y.start, y.end) || buddyBroken(breaks[y.to], y.start, y.end)) return;
        const n = (p) => Math.min(BUDDY_STEPS, buddySteps(days[p], y.start, y.end).length), a = n(x.from), c = n(x.to);
        if (a === c) { if (a === BUDDY_STEPS) pair.both++; } else if (a > c) pair.from++; else pair.to++;
      });
      o.past = pair;
    }
    out.push(o);
  });
  return out;
}
// Home: my own buddy weeks and invites in all my groups
function buddyInbox(me, members, groups) {
  const gids = {}, ids = {}; buddyRows().forEach((x) => { if (x.from === me || x.to === me) { gids[x.gid] = true; ids[x.from] = ids[x.to] = true; } });
  let days = null, breaks = null; const out = [];
  groups.filter((g) => gids[String(g.id)]).forEach((g) => {
    const act = members.filter((m) => String(m.group_id) === String(g.id) && String(m.active) === 'yes').map((m, i) => Object.assign({}, m, { p: 'p' + (i + 1) })).filter(visible); if (!act.some((m) => String(m.person_id) === me)) return;
    breaks = breaks || breaksOf();
    buddyList(g, act, me, () => (days = days || buddyDays(ids)), breaks).filter((x) => x.from.me || x.to.me).forEach((x) => out.push(Object.assign({ group: String(g.id), group_name: plain(g.name) }, x)));
  });
  return out;
}
function buddyBegin(x, today, act) {
  // the other invites of these two are answered by this one
  buddyRows(x.gid).forEach((y) => { if (y.id !== x.id && y.status === 'asked' && [y.from, y.to].some((p) => p === x.from || p === x.to)) buddySet(y, { status: 'no' }); });
  buddySet(x, { status: 'on', start: today, end: shiftDay(today, BUDDY_DAYS - 1) });
  const name = (act.filter((m) => String(m.person_id) === x.to)[0] || {}).display_name;
  return { to: x.from, body: '🐾 ' + (plain(name) || 'Your buddy') + ' said yes! Your buddy week starts today' };
}
const pushBuddy = (g, to, body, id) => pushTo({ [to]: true }, { title: plain(g.name) || 'FitBurrow', body, tag: 'buddy:' + id, kind: 'hi', group: String(g.id) }, (h) => { h.hi++; });
function buddyAsk(b, g, mine, act, me) {
  const m = act.filter((x) => x.p === String(b.member))[0], to = m && String(m.person_id), today = buddyToday(b), breaks = breaksOf(), rows = buddyRows(g.id);
  if (!m || to === me) return { ok: false, error: 'Member not found' };
  if ((breaks[me] || []).some((x) => x.from <= today && (!x.until || x.until >= today))) return { ok: false, error: 'You\'re on a break. Tap "I\'m back" on Home first' };
  const busy = (p) => rows.some((x) => (x.from === p || x.to === p) && act.some((n) => String(n.person_id) === x.from) && act.some((n) => String(n.person_id) === x.to) && buddyLive(x, breaks, today));
  if (busy(me)) return { ok: false, error: 'You\'re already in a buddy week in this group' };
  if (busy(to)) return { ok: false, error: plain(m.display_name) + ' is already in a buddy week' };
  const theirs = rows.filter((x) => x.from === to && x.to === me && buddyWaiting(x))[0];
  if (theirs) { const p = buddyBegin(theirs, today, act); pushBuddy(g, p.to, p.body, theirs.id); return { ok: true, started: true }; } // they asked first
  if (rows.some((x) => x.from === me && buddyWaiting(x))) return { ok: false, error: 'You already asked someone. Wait for their answer or take it back first' };
  const id = Utilities.getUuid(), dare = /^[a-z]{2,12}$/.test(String(b.dare)) ? String(b.dare) : 'none';
  groupSheet('buddies').appendRow([id, g.id, me, to, dare, 'asked', '', '', '', '', new Date(), new Date()]);
  pushBuddy(g, to, '🐾 ' + (plain(mine.display_name) || 'Someone') + ' wants to do a buddy week with you', id);
  return { ok: true };
}
function buddyAction(b, me, members, groups) {
  const x = buddyRows().filter((r) => r.id === String(b.buddy) && (r.from === me || r.to === me))[0], g = x && groups.filter((y) => String(y.id) === x.gid)[0];
  const act = members.filter((m) => x && String(m.group_id) === x.gid && String(m.active) === 'yes'), row = (p) => act.filter((m) => String(m.person_id) === p)[0];
  if (!x || !g || !row(x.from) || !row(x.to) || HIDE.who[x.from] || HIDE.who[x.to]) return { ok: true, gone: true };
  const other = x.from === me ? x.to : x.from, my = plain(row(me).display_name) || 'Your buddy', today = buddyToday(b), breaks = breaksOf();
  if (b.action === 'buddy_reply') {
    if (x.to !== me || !buddyWaiting(x)) return { ok: true, gone: true };
    if (b.yes !== true) { buddySet(x, { status: 'no' }); return { ok: true }; }
    const away = (p) => (breaks[p] || []).some((y) => y.from <= shiftDay(today, BUDDY_DAYS - 1) && (!y.until || y.until >= today));
    if (away(me)) return { ok: false, error: 'You\'re on a break. Tap "I\'m back" on Home first' };
    if (away(x.from)) return { ok: true, gone: true };
    const rows = buddyRows(x.gid), busy = (p) => rows.some((y) => (y.from === p || y.to === p) && row(y.from) && row(y.to) && buddyLive(y, breaks, today));
    if (busy(me)) return { ok: false, error: 'You\'re already in a buddy week in this group' };
    if (busy(x.from)) { buddySet(x, { status: 'no' }); return { ok: true, gone: true }; }
    const p = buddyBegin(x, today, act); pushBuddy(g, p.to, p.body, x.id); return { ok: true };
  }
  if (b.action === 'buddy_off') {
    if (x.status === 'asked' && x.from === me) buddySet(x, { status: 'off' });
    else if (x.status === 'on' && x.end >= today) buddySet(x, { status: 'off' });
    return { ok: true };
  }
  if (x.status !== 'on') return { ok: true, gone: true };
  if (b.action === 'buddy_done') {
    if (x.end >= today || x.done) return { ok: true };
    buddySet(x, { done: me }); pushBuddy(g, other, '😄 ' + my + ' did the dare!', x.id); return { ok: true };
  }
  // buddy_say: a quick line to the other one. It is a normal high-five with a note, so the group can join in
  const note = clean(String(b.note || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 120)), day = today;
  if (!note || x.end < today) return { ok: true, gone: true };
  upsertRaw('cheers', [x.gid + ':' + me + ':' + other + ':' + day + ':cheer', x.gid, me, other, day, 'cheer', new Date(), note]);
  pushCheer(g, row(me).display_name, other, 'cheer', note);
  return { ok: true };
}
// From the 30-minute timer: once the week is over where both people are, tell them, in the daytime
function buddyResults() {
  const today = sheetToday(), rows = buddyRows().filter((x) => x.status === 'on' && !x.told && x.end && x.end <= shiftDay(today, 1)); if (!rows.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const zones = {}, breaks = breaksOf(), members = rowsOf('group_members'), groups = rowsOf('groups');
    rowsOf('web_push').forEach((r) => { (zones[String(r.person_id)] = zones[String(r.person_id)] || []).push(String(r.tz)); });
    buddyRows().filter((x) => rows.some((r) => r.id === x.id) && x.status === 'on' && !x.told).forEach((x) => {
      const tz = (zones[x.from] || []).concat(zones[x.to] || []), late = today > shiftDay(x.end, 2);
      if (!late && (today <= x.end || tz.some((z) => dateIn(z, today) <= x.end || isQuiet(z)))) return;
      buddySet(x, { told: 'yes' });
      const row = (p) => members.filter((m) => String(m.group_id) === x.gid && String(m.person_id) === p && String(m.active) === 'yes')[0], g = groups.filter((y) => String(y.id) === x.gid)[0];
      if (late || !g || !row(x.from) || !row(x.to) || buddyBroken(breaks[x.from], x.start, x.end) || buddyBroken(breaks[x.to], x.start, x.end)) return;
      [[x.from, x.to], [x.to, x.from]].forEach(([p, o]) => pushBuddy(g, p, '🏡 Your buddy week with ' + (plain(row(o).display_name) || 'your friend') + ' is over. See how it ended!', x.id));
    });
  } finally { lock.releaseLock(); }
}
function pushFlush() {
  const q = PUSH_QUEUE; PUSH_QUEUE = []; if (!q.length) return;
  try {
    const send = (list, empty) => UrlFetchApp.fetchAll(list.map((x) => pushRequest(x.sub, empty ? null : JSON.stringify(x.msg), x.ttl))).map((r) => r.getResponseCode());
    const codes = send(q, false);
    // if a service refuses the encrypted text, still tell the phone that something is waiting
    const again = q.filter((x, i) => [400, 413, 415].indexOf(codes[i]) >= 0), status = {};
    q.forEach((x, i) => { status[x.sub.id] = codes[i]; });
    if (again.length) send(again, true).forEach((c, i) => { status[again[i].sub.id] += '/' + c; });
    pushResults(status);
  } catch (e) { console.error('push: ' + e); }
}
// Remove phones that turned notifications off, and note any problem in the Sheet's "status" column
function pushResults(status) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try {
    const sh = groupSheet('web_push'), col = TABS.web_push.indexOf('status') + 1;
    rowsOf('web_push').reverse().forEach((r) => {
      const s = status[String(r.id)]; if (s === undefined) return;
      if (/^(404|410)$|\/(404|410)$/.test(String(s))) sh.deleteRow(r._row); else if (String(r.status) !== String(s)) sh.getRange(r._row, col).setValue(s);
    });
  } finally { lock.releaseLock(); }
}
function pushRequest(sub, text, ttl) {
  const req = { url: sub.endpoint, method: 'post', muteHttpExceptions: true, headers: { TTL: String(ttl || 86400), Urgency: 'high', Authorization: 'vapid t=' + vapidToken(sub.endpoint.match(/^https:\/\/[^\/]+/)[0]) + ', k=' + pushKey() } };
  if (text !== null) { req.headers['Content-Encoding'] = 'aes128gcm'; req.contentType = 'application/octet-stream'; req.payload = signed(pushEncrypt(sub, utf8(text))); }
  return req;
}
// The signed note that proves who is sending. Good for 12 hours, reused for 5.
function vapidToken(origin) {
  const cache = CacheService.getScriptCache(), key = 'vapid:' + origin + pushKey().slice(0, 12), hit = cache.get(key); if (hit) return hit;
  const part = (o) => b64u(utf8(JSON.stringify(o)));
  const body = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_FROM });
  const t = body + '.' + b64u(ecSign(sha256(utf8(body)), toBig(unb64u(PropertiesService.getScriptProperties().getProperty('PUSH_PRIVATE')))));
  cache.put(key, t, 5 * 3600); return t;
}
// RFC 8291 (Web Push message encryption). salt and d are only passed in by the test.
function pushEncrypt(sub, data, salt, d) {
  salt = salt || randomBytes(16); d = d || ecRandom();
  const theirs = unb64u(sub.p256dh), mine = ecBytes(ecMul(d, EC.G)), secret = big32(ecMul(d, ecPoint(theirs))[0]);
  const ikm = hkdf(unb64u(sub.auth), secret, utf8('WebPush: info\0').concat(theirs, mine), 32);
  const key = hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  return salt.concat([0, 0, 16, 0, 65], mine, aesGcm(key, nonce, data.concat([2])));
}

/* ----- the maths: Apps Script has SHA-256 and HMAC built in, but not P-256 or AES ----- */
const unsigned = (a) => Array.from(a, (x) => x & 255), signed = (a) => a.map((x) => (x > 127 ? x - 256 : x));
const utf8 = (s) => unsigned(Utilities.newBlob(s).getBytes());
const b64u = (a) => Utilities.base64EncodeWebSafe(signed(a)).replace(/=+$/, '');
const unb64u = (s) => unsigned(Utilities.base64DecodeWebSafe(s + '==='.slice((s.length + 3) % 4)));
const sha256 = (a) => unsigned(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signed(a)));
const hmac = (key, a) => unsigned(Utilities.computeHmacSha256Signature(signed(a), signed(key)));
const hkdf = (salt, ikm, info, n) => hmac(hmac(salt, ikm), info.concat([1])).slice(0, n);
function randomBytes(n) { let o = []; while (o.length < n) o = o.concat(sha256(utf8(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()))); return o.slice(0, n); }
const toBig = (a) => BigInt('0x' + a.map((x) => ('0' + x.toString(16)).slice(-2)).join(''));
function big32(v) { const h = v.toString(16).padStart(64, '0'), o = []; for (let i = 0; i < 64; i += 2) o.push(parseInt(h.slice(i, i + 2), 16)); return o; }
const B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B8 = BigInt(8);
const EC = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  G: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')],
};
const mod = (a, m) => { const r = a % m; return r < B0 ? r + m : r; };
function inverse(a, m) { let r0 = m, r1 = mod(a, m), t0 = B0, t1 = B1; while (r1 > B0) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; } return mod(t0, m); }
const ecRandom = () => mod(toBig(randomBytes(48)), EC.n - B1) + B1;
const ecBytes = (P) => [4].concat(big32(P[0]), big32(P[1]));
function ecPoint(a) {
  const x = toBig(a.slice(1, 33)), y = toBig(a.slice(33));
  if (a.length !== 65 || a[0] !== 4 || x >= EC.p || y >= EC.p || mod(y * y - (x * x * x - B3 * x + EC.b), EC.p) !== B0) throw new Error('Not a point on the curve');
  return [x, y];
}
// k times P, in Jacobian coordinates so there is only one slow division
function ecMul(k, P) {
  const p = EC.p; let X = B0, Y = B1, Z = B0;
  const dbl = () => {
    if (Z === B0) return;
    const d = Z * Z % p, g = Y * Y % p, b = X * g % p, a = B3 * (X - d) * (X + d) % p, x = mod(a * a - B8 * b, p), z = mod(B2 * Y * Z, p);
    Y = mod(a * (B2 * B2 * b - x) - B8 * g * g, p); X = x; Z = z;
  };
  const add = () => {
    if (Z === B0) { X = P[0]; Y = P[1]; Z = B1; return; }
    const zz = Z * Z % p, h = mod(P[0] * zz - X, p), r = mod(P[1] * zz * Z - Y, p);
    if (h === B0) { if (r === B0) return dbl(); Z = B0; return; }
    const hh = h * h % p, hhh = h * hh % p, v = X * hh % p, x = mod(r * r - hhh - B2 * v, p);
    Y = mod(r * (v - x) - Y * hhh, p); X = x; Z = Z * h % p;
  };
  for (const c of k.toString(2)) { dbl(); if (c === '1') add(); }
  if (Z === B0) throw new Error('No point');
  const i = inverse(Z, p), ii = i * i % p; return [X * ii % p, Y * ii * i % p];
}
function ecSign(hash, d) {
  for (;;) {
    const k = ecRandom(), r = mod(ecMul(k, EC.G)[0], EC.n), s = mod(inverse(k, EC.n) * (toBig(hash) + r * d), EC.n);
    if (r !== B0 && s !== B0) return big32(r).concat(big32(s));
  }
}
let SBOX = null;
const xtime = (x) => ((x << 1) ^ (x & 128 ? 27 : 0)) & 255;
function aesBlock(w, block) {
  let s = block.map((x, i) => x ^ w[i]);
  for (let r = 1; r <= 10; r++) {
    const t = s.map((x, i) => SBOX[s[(i + 4 * (i % 4)) % 16]]); // SubBytes and ShiftRows
    if (r < 10) for (let c = 0; c < 16; c += 4) { const a = t.slice(c, c + 4), all = a[0] ^ a[1] ^ a[2] ^ a[3]; for (let i = 0; i < 4; i++) t[c + i] = a[i] ^ all ^ xtime(a[i] ^ a[(i + 1) % 4]); }
    s = t.map((x, i) => x ^ w[r * 16 + i]);
  }
  return s;
}
function aesKey(key) {
  if (!SBOX) { // built once from its definition
    SBOX = [99]; let p = 1, q = 1;
    do { p = p ^ xtime(p); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9; const x = q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4); SBOX[p] = (x ^ 99) & 255; } while (p !== 1);
  }
  const w = key.slice(); let rc = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [SBOX[t[1]] ^ rc, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; rc = xtime(rc); }
    for (let j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  return w;
}
// AES-128-GCM with a 12-byte nonce and no extra data. Returns the encrypted bytes followed by the 16-byte tag.
function aesGcm(key, nonce, data) {
  const w = aesKey(key), H = toBig(aesBlock(w, Array(16).fill(0))), R = BigInt('0xe1000000000000000000000000000000'), top = BigInt(127), out = [];
  const pad16 = (v) => big32(v).slice(16), ctr = (n) => aesBlock(w, nonce.concat([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]));
  const times = (x) => { let z = B0, v = H; for (let i = top; i >= B0; i--) { if ((x >> i) & B1) z ^= v; v = v & B1 ? (v >> B1) ^ R : v >> B1; } return z; };
  for (let i = 0; i < data.length; i += 16) { const k = ctr(2 + i / 16); data.slice(i, i + 16).forEach((x, j) => out.push(x ^ k[j])); }
  let y = B0;
  for (let i = 0; i < out.length; i += 16) { const c = out.slice(i, i + 16); while (c.length < 16) c.push(0); y = times(y ^ toBig(c)); }
  y = times(y ^ BigInt(out.length * 8));
  const e = ctr(1); return out.concat(pad16(y).map((x, i) => x ^ e[i]));
}

/* ---------- The new database ----------
   Menu Fitkin > Move to the new database copies everything there, checks it, and from then on this script passes every request on, so phones
   that still have the old address keep working. Every night it brings a full copy back into these tabs. Move back to this Sheet undoes the move.
   Script Properties: CLOUD = moved, MOVING = a move is going on (milliseconds), EXPORT = the key for the nightly copy, COPIED = when that last worked. */
const CLOUD_HOME = 'https://dqengrfthwaatfsvstpy.supabase.co/functions/v1/live', NEAR = 'forceFunctionRegion=ap-southeast-2'; // the server runs next to the database
const MOVE_KEY = ''; // works once. Never put it in the public code
const CLOUD_WAIT = 35000; // the new server reads its keys again every 30 seconds
const TIME_COLS = ['updated', 'asked', 'added'], NUM_COLS = ['steps', 'exercise_min', 'at', 'off', 'fails', 'locked_until'];
const isNumCol = (t, c) => NUM_COLS.indexOf(c) >= 0 || (t === 'health' && c === 'workouts');
function cloudState() {
  const p = PropertiesService.getScriptProperties(), at = Number(p.getProperty('MOVING') || 0);
  return { on: p.getProperty('CLOUD') === '1', moving: at > 0 && Date.now() - at < 7 * 60e3 }; // Google stops a script after 6 minutes
}
function cloudFetch(path, headers, o) {
  const r = UrlFetchApp.fetch(CLOUD_HOME + path + '?' + NEAR, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(o), muteHttpExceptions: true });
  let j = null; try { j = JSON.parse(r.getContentText()); } catch (e) { /* not our server's answer */ }
  if (!j || !j.ok) throw new Error((j && j.error) || 'The new database did not answer (' + r.getResponseCode() + ')');
  return j;
}
function cloudAnswer(url, o) {
  const j = JSON.parse(UrlFetchApp.fetch(url, o).getContentText()); // an error page is not an answer
  if (j.ok === undefined) throw new Error('no answer');
  return out(j);
}
// Passes a request on. Returns nothing when this Sheet should answer it itself
function cloudPost(e) {
  const s = cloudState(); if (!s.on && !s.moving) return null;
  const text = e.postData.contents, body = JSON.parse(text), act = body && body.action;
  if (!s.moving) try {
    const r = UrlFetchApp.fetch(CLOUD_HOME + '?' + NEAR, { method: 'post', contentType: 'text/plain;charset=utf-8', headers: { 'x-export': PropertiesService.getScriptProperties().getProperty('EXPORT') }, payload: text, muteHttpExceptions: true }).getContentText(), j = JSON.parse(r);
    if (act ? j.ok !== undefined : j.ok) return ContentService.createTextOutput(r).setMimeType(ContentService.MimeType.JSON);
  } catch (err) { console.error('passing on: ' + err); }
  if (act) return out({ ok: false, error: s.moving ? 'FitBurrow is moving to a faster home. Please try again in a few minutes' : 'Something went wrong. Try again' });
  // Phones don't wait to hear whether records arrived, so they are kept here until they can go through
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('held') || ss.insertSheet('held'), list = Array.isArray(body) ? body : [body];
  list.forEach((r) => sh.appendRow([new Date(), "'" + JSON.stringify(r)]));
  return out({ ok: true, n: list.length });
}
// Sends what was kept, or saves it in this Sheet. Only with the lock, so nothing is taken out twice
function cloudHeld(toCloud) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('held');
  while (sh && sh.getLastRow() > 0) {
    const n = Math.min(40, sh.getLastRow()), l = sh.getRange(1, 1, n, 2).getValues().map((r) => JSON.parse(String(r[1]).replace(/^'/, '')));
    if (toCloud) cloudFetch('', {}, l); else l.forEach(upsert);
    if (sh.getMaxRows() < n + 5) sh.insertRowsAfter(sh.getMaxRows(), 100); // Google never lets the last empty row go
    for (let i = n; i > 0; i--) sh.deleteRow(i); // new ones are added below
  }
}
// The timers. true = the new database looks after reminders and notifications now
function cloudTimer(long) {
  const s = cloudState(), p = PropertiesService.getScriptProperties(); if (s.moving) return true;
  const lock = LockService.getScriptLock();
  if (lock.tryLock(1000)) try { cloudHeld(s.on); } catch (e) { console.error('held: ' + e); } finally { lock.releaseLock(); }
  if (!s.on) return false;
  const ago = Date.now() - Number(p.getProperty('COPIED') || 0), hour = Number(Utilities.formatDate(new Date(), 'UTC', 'H'));
  if (long && ((ago > 20 * 3600e3 && hour >= 19) || ago > 26 * 3600e3)) try { cloudCopy(); buildUsers(); } catch (e) {
    console.error('nightly copy: ' + e);
    if (ago > 72 * 3600e3 && Date.now() - Number(p.getProperty('COPY_MAIL') || 0) > 24 * 3600e3) { p.setProperty('COPY_MAIL', String(Date.now())); const own = SpreadsheetApp.getActiveSpreadsheet().getOwner(); if (own) MailApp.sendEmail(own.getEmail(), 'FitBurrow: the nightly copy is not working', 'The copy into your Google Sheet has not worked for 3 days. The app itself is fine. Please tell Claude: ' + e.message); }
  }
  return true;
}
// Everything in this Sheet, as the new database wants it
function sheetRows(t, tz) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(t); if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues(), h = v.shift().map(String), ids = {};
  return v.map((r) => { const o = {}; TABS[t].forEach((c) => { const i = h.indexOf(c), x = i < 0 ? '' : r[i];
    o[c] = TIME_COLS.indexOf(c) >= 0 ? (x instanceof Date ? x.toISOString() : x && !isNaN(new Date(x)) ? new Date(x).toISOString() : null) : isNumCol(t, c) ? (x === '' || isNaN(Number(x)) ? null : Number(x))
      : x instanceof Date ? Utilities.formatDate(x, tz, c === 'sent' || c === 'consent_at' ? "yyyy-MM-dd'T'HH:mm:ssXXX" : 'yyyy-MM-dd') : String(x).replace(/^'/, ''); }); return o; })
    .filter((o) => o.id && !ids[o.id] && (ids[o.id] = true));
}
// New requests don't take the lock any more once MOVING is set, so the queue of those that were already waiting runs out
function getLock(lock) {
  for (const end = Date.now() + 110e3; ;) { if (lock.tryLock(10000)) return; if (Date.now() > end) throw new Error('The script stayed busy for almost 2 minutes'); }
}
function moveToCloud() {
  const ui = SpreadsheetApp.getUi(), p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.getActiveSpreadsheet();
  if (cloudState().on) { ui.alert('FitBurrow has already moved.'); return; }
  if (cloudState().moving) { ui.alert('A move is already going on. Please wait 7 minutes.'); return; }
  if (!MOVE_KEY) { ui.alert('This script has no move key. Please ask Claude for the file with the key.'); return; }
  const ask = ui.prompt('Move FitBurrow to the new database?', 'It takes a few minutes. Please keep this page open. This Sheet keeps everything it has now.\n\nType your own FitBurrow sign-in name, so that reports and the list of people come to you in the app. You can leave it empty.', ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  const user = ask.getResponseText().trim().toLowerCase(), acc = user ? findAccount(accountSheet(), user, 0) : null;
  if (user && !acc) { ui.alert('There is no sign-in called "' + user + '". Nothing has changed. Please try again, or leave it empty.'); return; }
  const start = Date.now(), send = (o) => { if (Date.now() - start > 4.8 * 60e3) throw new Error('It took too long'); return cloudFetch('/import', { 'x-import': MOVE_KEY }, o).counts; };
  p.setProperty('MOVING', String(start)); // from here records are kept aside
  const lock = LockService.getScriptLock(); let open = false, error = '';
  try {
    getLock(lock); // whoever is in the middle of something finishes first
    const tz = ss.getSpreadsheetTimeZone(), want = {}, key = p.getProperty('EXPORT') || Utilities.getUuid() + Utilities.getUuid();
    p.setProperty('EXPORT', key); send({ start: true }); open = true;
    send(Object.assign({ secrets: { PEPPER: p.getProperty('PEPPER') || '', PUSH_PUBLIC: p.getProperty('PUSH_PUBLIC') || '', PUSH_PRIVATE: p.getProperty('PUSH_PRIVATE') || '', EXPORT: key } }, acc ? { admin: String(acc.person_id) } : {}));
    const sent = Date.now();
    Object.keys(TABS).forEach((t) => { const rows = sheetRows(t, tz); want[t] = rows.length; for (let i = 0; i < rows.length; i += 500) send({ table: t, rows: rows.slice(i, i + 500) }); });
    const b = ss.getSheetByName('blobs'), keys = {}; let part = [], size = 0;
    if (b && b.getLastRow() > 1) b.getDataRange().getValues().slice(1).filter((r) => r[0] !== '').sort((x, y) => (String(x[0]) < String(y[0]) ? -1 : String(x[0]) > String(y[0]) ? 1 : x[1] - y[1])).forEach((r) => {
      const text = String(r[2]).replace(/^'/, ''); keys[r[0]] = true; part.push({ key: String(r[0]), text: text }); size += text.length;
      if (size > 2.5e6) { send({ blobs: part }); part = []; size = 0; }
    });
    if (part.length) send({ blobs: part });
    want.blobs = Object.keys(keys).length;
    const got = send({}), wrong = Object.keys(want).filter((t) => want[t] !== Number(got[t])); // counted before anything is final
    if (wrong.length) throw new Error('Not everything arrived: ' + wrong.map((t) => t + ' ' + want[t] + ' / ' + got[t]).join(', '));
    Utilities.sleep(Math.max(0, CLOUD_WAIT - (Date.now() - sent)));
    try { send({ finish: true }); } catch (e) { cloudFetch('/export', { 'x-export': key }, { state: true }); if (cloudOpen()) throw e; } // did only the answer get lost?
    open = false; p.setProperty('CLOUD', '1'); p.setProperty('COPIED', String(Date.now())); p.deleteProperty('MOVING');
    try { cloudHeld(true); } catch (e) { console.error('held: ' + e); /* the timer tries again */ }
  } catch (e) {
    error = e.message; if (open) try { cloudFetch('/import', { 'x-import': MOVE_KEY }, { start: true }); cloudFetch('/import', { 'x-import': MOVE_KEY }, { cancel: true }); } catch (x) { console.error('emptying: ' + x); }
    p.deleteProperty('MOVING'); try { cloudHeld(false); } catch (x) { console.error('held: ' + x); }
  } finally { lock.releaseLock(); }
  ui.alert(error ? 'The move did not work, so nothing has changed. FitBurrow still uses this Sheet.\n\nPlease send this to Claude: ' + error : 'Done. Everything has moved and was counted on both sides. Please tell Claude, so the app itself can switch too.');
}
// Is the one-time key still good? Then the last step didn't happen
function cloudOpen() { try { cloudFetch('/import', { 'x-import': MOVE_KEY }, {}); return true; } catch (e) { if (/Not allowed/.test(e.message)) return false; throw e; } }
// Brings everything back into these tabs. All of it is fetched and checked before anything here is changed
function cloudCopy() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), p = PropertiesService.getScriptProperties(), ask = (o) => cloudFetch('/export', { 'x-export': p.getProperty('EXPORT') }, o);
  const st = ask({ state: true }), tables = {}, blobs = []; let left = st.blobs;
  st.tables.forEach((x) => { if (!TABS[x.t]) return; const l = tables[x.t] = []; for (let after = 0; ;) { const r = ask({ table: x.t, after: after }); if (!r.rows.length) break; r.rows.forEach((o) => l.push(o)); after = r.last; } });
  while (left.length) { const r = ask({ blobs: left.slice(0, 200) }); r.blobs.forEach((b) => { if (!b.gone) blobs.push(b); }); left = left.slice(r.blobs.length); }
  Object.keys(TABS).forEach((t) => { if (!tables[t]) throw new Error('missing: ' + t); });
  ['accounts', 'people', 'group_members', 'days'].forEach((t) => { const sh = ss.getSheetByName(t), n = sh ? sh.getLastRow() - 1 : 0; if (n >= 6 && tables[t].length < n / 2) throw new Error('Suspicious: ' + t + ' would go from ' + n + ' to ' + tables[t].length + '. The old copy is kept'); });
  const fill = (sh, rows) => {
    if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
    for (let i = 0; i < rows.length; i += 100) sh.getRange(i + 1, 1, Math.min(100, rows.length - i), rows[0].length).setValues(rows.slice(i, i + 100));
  };
  Object.keys(TABS).forEach((t) => {
    const cols = TABS[t], sh = groupSheet(t); sh.clearContents();
    fill(sh, [cols].concat(tables[t].map((o) => cols.map((c) => { const v = o[c]; return v === null || v === undefined || v === '' ? '' : TIME_COLS.indexOf(c) >= 0 ? new Date(v) : isNumCol(t, c) ? v : "'" + v; }))));
  });
  // the photos go into a new tab first, which then takes the old one's place
  const old = ss.getSheetByName('blobs new'); if (old) ss.deleteSheet(old);
  const nb = ss.insertSheet('blobs new'), rows = [['key', 'part', 'data', 'updated']], now = new Date();
  blobs.forEach((b) => { for (let i = 0, n = 0; i < b.text.length || n === 0; i += CHUNK, n++) rows.push([b.key, n, "'" + b.text.slice(i, i + CHUNK), now]); });
  fill(nb, rows); nb.setFrozenRows(1); const was = ss.getSheetByName('blobs'); if (was) ss.deleteSheet(was); nb.setName('blobs');
  p.setProperty('COPIED', String(Date.now()));
}
function copyNow() {
  const ui = SpreadsheetApp.getUi(); if (!cloudState().on) { ui.alert('FitBurrow still uses this Sheet, so there is nothing to copy.'); return; }
  try { cloudCopy(); buildUsers(); ui.alert('Done. This Sheet has everything as it is now.'); } catch (e) { ui.alert('The copy did not work. Please send this to Claude: ' + e.message); }
}
function moveBack() {
  const ui = SpreadsheetApp.getUi(), p = PropertiesService.getScriptProperties(); if (!cloudState().on) { ui.alert('FitBurrow already uses this Sheet.'); return; }
  if (cloudState().moving) { ui.alert('A move is already going on. Please wait 7 minutes.'); return; }
  if (ui.alert('Move back to this Sheet?', 'Only do this when Claude has asked you to. It takes a few minutes, and nobody can use the groups meanwhile.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const stop = (on) => cloudFetch('/export', { 'x-export': p.getProperty('EXPORT') }, { stop: on }), lock = LockService.getScriptLock(); let error = '';
  p.setProperty('MOVING', String(Date.now()));
  try {
    getLock(lock); cloudHeld(true); stop(true); Utilities.sleep(CLOUD_WAIT); // nothing new arrives there any more
    cloudCopy(); p.deleteProperty('CLOUD'); p.setProperty('PUSH_HELD', '1'); p.deleteProperty('MOVING'); cloudHeld(false);
  } catch (e) { error = e.message; if (cloudState().on) try { stop(false); } catch (x) { error += ' / ' + x.message; } p.deleteProperty('MOVING'); } finally { lock.releaseLock(); }
  const last = Number(p.getProperty('COPIED') || 0);
  if (error && cloudState().on && ui.alert('The new database did not work along', 'You can use the last copy instead, from ' + Utilities.formatDate(new Date(last), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'd MMM HH:mm') + '. Anything newer would be missing. Only choose Yes when Claude has asked you to.\n\n(' + error + ')', ui.ButtonSet.YES_NO) === ui.Button.YES) { p.deleteProperty('CLOUD'); error = ''; }
  ui.alert(error ? 'Moving back did not work. Please send this to Claude: ' + error : 'Done. FitBurrow uses this Sheet again.');
}

/* ----- what the cloud does its own way ----- */
usersSoon = () => {}; pushFlush = () => {}; reportMail = () => {}; remindTimer = () => {};
blobPut = env.blobPut; blobGet = env.blobGet; blobDel = env.blobDel;
return { TABS, GROUP_ACTIONS, groupAction, account, upsert, healthFor, pushKey, decideReport, morningSummary, remindDue, missYou, buddyResults, togetherClean, cleanPhotos, cleanChat,
  check, accountSheet, findAccount, resetCode, rowsOf, plain, blobGet,
  takePush: () => PUSH_QUEUE, newReport: () => REPORT_NEW };
}
