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
  accounts: ['id', 'person_id', 'pin_hash', 'fails', 'locked_until', 'updated'],
  // Private friend groups. The id is the secret invite code. Members only ever see the groups they joined.
  groups: ['id', 'name', 'owner_id', 'challenge', 'updated'],
  group_members: ['id', 'group_id', 'person_id', 'display_name', 'active', 'updated', 'avatar'],
  // High-fives and nudges between members of one group (one of each per person per day). A high-five can carry a one-line note the group sees.
  cheers: ['id', 'group_id', 'from_id', 'to_id', 'date', 'kind', 'updated', 'note'],
  // Post-workout photos: the picture is kept in the "blobs" tab, shown only to the groups chosen. Deleted after PHOTO_DAYS.
  photos: ['id', 'person_id', 'group_ids', 'date', 'file_id', 'caption', 'updated'],
  // Reactions and comments on a photo belong to one group: other groups the photo is in don't see them
  photo_reacts: ['id', 'photo_id', 'group_id', 'person_id', 'emoji', 'updated'],
  photo_comments: ['id', 'photo_id', 'group_id', 'person_id', 'text', 'updated'],
  // Group chat: text, plus an optional photo or 10-second video (kept PHOTO_DAYS in "blobs"). Text is deleted after 30 days.
  chat: ['id', 'group_id', 'person_id', 'text', 'file_id', 'updated', 'media'],
  // Phone app (iOS / Android) notification addresses. Only used to send "new message" pings. Removed with Delete my data.
  push_tokens: ['id', 'person_id', 'token', 'platform', 'updated'],
};
const CHAT_DAYS = 30;
// How long photos and videos are kept (feed and chat). Change this one number to keep them for less time; the app shows whatever is set here.
const PHOTO_DAYS = 5;
const GROUP_ACTIONS = ['chat_unread', 'chat_list', 'chat_send', 'chat_photo', 'chat_delete', 'photo_react', 'photo_comment', 'set_avatar', 'photo_post', 'photo_get', 'photo_delete', 'delete_me', 'group_inbox', 'group_cheer', 'group_create', 'group_join', 'group_leave', 'group_mine', 'group_board', 'group_edit', 'group_remove', 'push_register', 'push_unregister'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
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
  }
}
/* ---------- Owner's view: a "Users" tab listing everyone who uses the app ----------
   Rebuilt automatically at most every 10 minutes while people use the app, or any time from the
   Fitkin menu → Refresh Users tab. Only people with edit access to this Sheet (you) can see it. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fitkin').addItem('Refresh Users tab', 'buildUsers').addToUi();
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
    Object.keys(u.wkDays).length, u.wk, u.total, u.signin ? 'yes' : 'no', u.backup ? 'yes' : 'no']);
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
  if (e && e.parameter && e.parameter.action === 'board') return out(board());
  if (e && e.parameter && e.parameter.action === 'stats') return out(publicStats());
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
  const today = fmt(new Date()), daysAgo = (d) => Math.round((new Date(today + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5);
  const short = {}; members.forEach((m, i) => { short[String(m.person_id)] = { id: 'p' + (i + 1), name: m.display_name }; });
  const cheers = rowsOf('cheers').filter((c) => String(c.group_id) === String(group.id) && short[String(c.from_id)] && short[String(c.to_id)])
    .map((c) => ({ from: String(c.from_id), to: String(c.to_id), date: ymd(c.date), kind: String(c.kind), at: c.updated instanceof Date ? c.updated.getTime() : 0, note: c.kind === 'cheer' ? String(c.note || '').slice(0, 120) : '' }));
  const sentRow = (to, kind) => cheers.filter((c) => c.from === String(me) && c.to === to && c.date === today && c.kind === kind)[0];
  const sent = (to, kind) => !!sentRow(to, kind);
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
    const all = Object.keys(Object.assign({}, ...Object.values(w))).sort(), last = all.length ? all[all.length - 1] : '';
    return { id: 'p' + (i + 1), me: pid === String(me), owner: pid === String(group.owner_id), name: m.display_name, avatar: m.avatar || '', days: week, count: week.length, streak,
      avg4: Math.round((last4 / 4) * 10) / 10, steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null, progress,
      last, quiet: last ? daysAgo(last) : null, activeToday: last === today,
      cheersToday: cheers.filter((c) => c.to === pid && c.date === today && c.kind === 'cheer').length,
      cheered: sent(pid, 'cheer'), noted: !!(sentRow(pid, 'cheer') || {}).note, nudged: sent(pid, 'nudge') };
  }).sort((a, b) => b.count - a.count || b.streak - a.streak || b.avg4 - a.avg4);
  // Group feed: the last 7 days of workouts, activities and high-fives
  const feed = [];
  rowsOf('days').forEach((d) => {
    const pid = String(d.person_id), date = ymd(d.date); if (!short[pid] || daysAgo(date) > 6) return;
    const what = [String(d.workout) === 'yes' ? 'did a workout' : '', d.activity ? 'logged ' + String(d.activity).slice(0, 60) : ''].filter(Boolean).join(' and ');
    if (what) feed.push({ date, at: d.updated instanceof Date ? d.updated.getTime() : 0, who: short[pid].id, name: short[pid].name, text: what, kind: 'act' });
  });
  // nudges stay between the two people; high-fives show to the group
  cheers.forEach((c) => { if (c.kind === 'nudge' && c.from !== String(me) && c.to !== String(me)) return; if (daysAgo(c.date) <= 6) feed.push({ date: c.date, at: c.at, who: short[c.from].id, name: short[c.from].name, text: (c.kind === 'nudge' ? 'nudged ' : 'high-fived ') + short[c.to].name, note: c.note, kind: c.kind, toMe: c.to === String(me) }); });
  const reacts = rowsOf('photo_reacts'), comments = rowsOf('photo_comments');
  rowsOf('photos').forEach((ph) => {
    const pid = String(ph.person_id), date = ymd(ph.date);
    if (!short[pid] || daysAgo(date) > PHOTO_DAYS - 1 || String(ph.group_ids).split(',').indexOf(String(group.id)) < 0) return;
    feed.push({ date, at: ph.updated instanceof Date ? ph.updated.getTime() : 0, who: short[pid].id, name: short[pid].name, text: 'posted a photo', kind: 'photo',
      photo: photoKey(ph.id), caption: String(ph.caption || '').slice(0, 120), mine: pid === String(me),
      reacts: reactCounts(reacts, ph.id, group.id), comments: comments.filter((c) => String(c.photo_id) === String(ph.id) && String(c.group_id) === String(group.id)).length });
  });
  feed.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));
  // Weekly recap: on Sunday it covers this week, Monday to Wednesday it covers last week
  const dow = new Date(today + 'T12:00:00').getDay(), recapWeek = dow === 0 ? thisWeek : (dow >= 1 && dow <= 3 ? weeksBack(1) : '');
  let recap = null;
  if (recapWeek) {
    const prev = (() => { const x = new Date(recapWeek + 'T12:00:00'); x.setDate(x.getDate() - 7); return fmt(x); })();
    const rows = members.map((m) => { const w = byPerson[String(m.person_id)] || {}; return { name: m.display_name, n: size(w[recapWeek]), before: size(w[prev]) }; });
    const total = rows.reduce((t, r) => t + r.n, 0), top = rows.slice().sort((x, y) => y.n - x.n)[0];
    const imp = rows.map((r) => ({ name: r.name, d: r.n - r.before })).sort((x, y) => y.d - x.d)[0];
    const onTrack = rows.filter((r) => r.n >= 3).length;
    recap = { week: recapWeek, thisWeek: recapWeek === thisWeek, total, onTrack, members: rows.length,
      top: top && top.n ? { name: top.name, n: top.n } : null, improved: imp && imp.d > 0 ? { name: imp.name, d: imp.d } : null };
  }
  return { ok: true, week: thisWeek, today, people, challenge: ch, recap, feed: feed.slice(0, 40).map((f) => { delete f.at; return f; }) };
}
function parseChallenge(v) {
  try { const c = typeof v === 'string' && v ? JSON.parse(v.replace(/^'/, '')) : null; return c && c.start && c.end && c.target ? c : null; } catch (e) { return null; }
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
const REACTS = ['❤️', '🔥', '👏', '💪', '😂'];
const chatKey = (id) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'chat:' + id)).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
const msOf = (v) => (v instanceof Date ? v.getTime() : Number(new Date(v)) || 0);
// Chat photos and videos go after PHOTO_DAYS, messages after 30 days
function cleanChat() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('chat'); if (!sh) return;
  const now = Date.now();
  rowsOf('chat').reverse().forEach((c) => {
    const age = now - msOf(c.updated);
    if (age > CHAT_DAYS * 864e5) { if (c.file_id) blobDel('chat:' + c.file_id); sh.deleteRow(c._row); }
    else if (c.file_id && age > PHOTO_DAYS * 864e5) { blobDel('chat:' + c.file_id); sh.getRange(c._row, 5).setValue('expired'); }
  });
}
function chatAction(b, g, me, act, members) {
  const gid = String(g.id), short = {}, names = {};
  act.forEach((m, i) => { short[String(m.person_id)] = { id: 'p' + (i + 1), avatar: m.avatar || '' }; });
  members.forEach((m) => { if (String(m.group_id) === gid) names[String(m.person_id)] = m.display_name; });
  const mineRows = () => rowsOf('chat').filter((c) => String(c.group_id) === gid);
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
    const id = Utilities.getUuid(), fileId = md ? Utilities.getUuid() : '';
    if (md) blobPut('chat:' + fileId, md); // kept in this Sheet, only read by this script
    groupSheet('chat').appendRow([id, gid, me, clean(text), fileId, new Date(), md ? (isVideo ? 'video' : 'photo') : '']);
    try { pushChat(g, me, act, names, text, md ? (isVideo ? 'video' : 'photo') : ''); } catch (err) { /* a failed ping never stops the message */ }
    return { ok: true, key: chatKey(id) };
  }
  if (b.action === 'chat_photo') {
    const c = byKey(b.key); if (!c || !c.file_id || c.file_id === 'expired') return { ok: false, error: 'This has expired' };
    const data = blobGet('chat:' + c.file_id); if (!data) return { ok: false, error: 'This has expired' };
    return { ok: true, media: data };
  }
  if (b.action === 'chat_delete') {
    const c = byKey(b.key); if (!c || String(c.person_id) !== me) return { ok: false, error: 'You can only delete your own messages' };
    if (c.file_id) blobDel('chat:' + c.file_id);
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName('chat').deleteRow(c._row);
    return { ok: true };
  }
  // chat_list: the latest 100 messages, oldest first
  const cut = Date.now() - CHAT_DAYS * 864e5;
  const msgs = mineRows().filter((c) => msOf(c.updated) > cut).sort((x, y) => msOf(x.updated) - msOf(y.updated)).slice(-100).map((c) => {
    const pid = String(c.person_id), s = short[pid];
    return { key: chatKey(c.id), who: s ? s.id : '', name: names[pid] || 'Someone', avatar: s ? s.avatar : '', mine: pid === me, text: String(c.text || '').replace(/^'/, ''),
      media: c.file_id ? (c.file_id === 'expired' ? 'expired' : String(c.media || 'photo')) : '', at: msOf(c.updated) };
  });
  return { ok: true, messages: msgs, media_days: PHOTO_DAYS };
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
// "Delete my data": removes every row about this person, the groups they run, their sign-in, backup and photos.
function deleteMe(me) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const owned = {}; rowsOf('groups').forEach((g) => { if (String(g.owner_id) === me) owned[String(g.id)] = true; });
  rowsOf('photos').forEach((ph) => { if (String(ph.person_id) === me) blobDel('photo:' + ph.file_id); });
  rowsOf('chat').forEach((c) => { if (c.file_id && (String(c.person_id) === me || owned[String(c.group_id)])) blobDel('chat:' + c.file_id); });
  let n = 0;
  Object.keys(TABS).forEach((name) => {
    const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return;
    const v = sh.getDataRange().getValues(), h = v.shift();
    const col = (k) => h.indexOf(k);
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i], id = String(r[0]);
      const hit = id === me || id.indexOf(me + ':') === 0 || [col('person_id'), col('from_id'), col('to_id'), col('owner_id')].some((c) => c >= 0 && String(r[c]) === me)
        || (name === 'groups' && owned[id]) || ((name === 'group_members' || name === 'cheers' || name === 'chat') && owned[String(r[col('group_id')])]);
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
function groupAction(b) {
  const me = String(b.person_id || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(me)) return { ok: false, error: 'Missing phone id' };
  const gs = groupSheet('groups'), ms = groupSheet('group_members');
  const groups = rowsOf('groups'), members = rowsOf('group_members');
  const find = (code) => groups.filter((g) => String(g.id) === String(code || '').trim().toLowerCase())[0];
  const activeIn = (gid) => members.filter((m) => String(m.group_id) === String(gid) && String(m.active) === 'yes');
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
    gs.appendRow([id, clean(name), me, '', new Date()]);
    ms.appendRow([id + ':' + me, id, me, clean(dn), 'yes', new Date(), cleanAvatar(b.avatar)]);
    return { ok: true, group: { id, name, owner: true } };
  }
  if (b.action === 'delete_me') return deleteMe(me);
  if (b.action === 'push_register' || b.action === 'push_unregister') return pushRegister(b, me);
  if (b.action === 'chat_unread') {
    // new chat messages from others in each of my groups, since I last opened that chat (never opened: last 3 days)
    const seen = b.seen && typeof b.seen === 'object' ? b.seen : {}, mineIds = {};
    members.forEach((m) => { if (String(m.person_id) === me && String(m.active) === 'yes') mineIds[String(m.group_id)] = true; });
    const out = {}, floor = Date.now() - 3 * 864e5;
    rowsOf('chat').forEach((c) => {
      const gid = String(c.group_id); if (!mineIds[gid] || String(c.person_id) === me) return;
      const t = msOf(c.updated); if (t <= Math.max(Number(seen[gid]) || 0, Number(seen[gid]) ? 0 : floor)) return;
      out[gid] = out[gid] || { n: 0, last: 0 }; out[gid].n++; out[gid].last = Math.max(out[gid].last, t);
    });
    return { ok: true, groups: out };
  }
  if (b.action === 'group_mine') {
    // the groups this person is in, so a new phone or Home Screen app can show them after sign-in
    const list = members.filter((m) => String(m.person_id) === me && String(m.active) === 'yes').map((m) => {
      const g = groups.filter((x) => String(x.id) === String(m.group_id))[0];
      return g ? { id: String(g.id), name: g.name, owner: String(g.owner_id) === me } : null;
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
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    if (rowsOf('photos').filter((ph) => String(ph.person_id) === me && ymd2(ph.date, tz) === today).length >= 3) return { ok: false, error: 'You can post 3 photos a day' };
    const id = Utilities.getUuid(), fileId = Utilities.getUuid();
    blobPut('photo:' + fileId, String(b.image).split(',')[1]); // kept in this Sheet, only read by this script
    groupSheet('photos').appendRow([id, me, gids.join(','), today, fileId, clean(String(b.caption || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 120)), new Date()]);
    return { ok: true, photo: photoKey(id) };
  }
  if (b.action === 'photo_get' || b.action === 'photo_delete' || b.action === 'photo_react' || b.action === 'photo_comment') {
    cleanPhotos();
    const ph = rowsOf('photos').filter((x) => photoKey(x.id) === String(b.photo))[0];
    if (!ph) return { ok: false, error: 'This photo has expired' };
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
    if (ctx) {
      const nameIn = (pid) => (members.filter((m) => String(m.group_id) === gid && String(m.person_id) === String(pid))[0] || {}).display_name || 'Someone';
      rowsOf('photo_reacts').forEach((x) => { if (String(x.photo_id) === String(ph.id) && String(x.group_id) === gid) { r.reacts[x.emoji] = (r.reacts[x.emoji] || 0) + 1; if (String(x.person_id) === me) r.mine.push(x.emoji); } });
      r.comments = rowsOf('photo_comments').filter((x) => String(x.photo_id) === String(ph.id) && String(x.group_id) === gid && inG(x.person_id))
        .map((x) => ({ name: nameIn(x.person_id), text: String(x.text).replace(/^'/, ''), mine: String(x.person_id) === me, at: x.updated instanceof Date ? x.updated.getTime() : 0 }));
    }
    return r;
  }
  if (b.action === 'group_inbox') {
    // high-fives and nudges sent to me in the last 3 days, across my groups
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), since = Utilities.formatDate(new Date(Date.now() - 3 * 864e5), tz, 'yyyy-MM-dd');
    const mineIds = {}; members.forEach((m) => { if (String(m.person_id) === me && String(m.active) === 'yes') mineIds[String(m.group_id)] = true; });
    const nameOf = (gid, pid) => { const m = members.filter((x) => String(x.group_id) === gid && String(x.person_id) === pid)[0]; return m ? m.display_name : ''; };
    const items = rowsOf('cheers').filter((c) => String(c.to_id) === me && mineIds[String(c.group_id)])
      .map((c) => ({ id: Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(c.id))).slice(0, 12),
        group: String(c.group_id), group_name: (groups.filter((x) => String(x.id) === String(c.group_id))[0] || {}).name || '', from: nameOf(String(c.group_id), String(c.from_id)),
        date: c.date instanceof Date ? Utilities.formatDate(c.date, tz, 'yyyy-MM-dd') : String(c.date), kind: String(c.kind), note: String(c.kind) === 'cheer' ? String(c.note || '').slice(0, 120) : '' }))
      .filter((c) => c.date >= since && c.from);
    return { ok: true, items };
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
  if (!inGroup) return { ok: false, error: 'You\'re not in this group' };
  if (b.action === 'group_leave') { setMember(g.id, mine.display_name, false); return { ok: true }; }
  if (b.action === 'group_board') {
    const r = groupBoard(g, activeIn(g.id), me);
    r.group = { id: g.id, name: g.name, owner };
    // newest chat message from someone else, so the app can show an unread dot
    r.media_days = PHOTO_DAYS;
    r.chat_last = rowsOf('chat').filter((c) => String(c.group_id) === String(g.id) && String(c.person_id) !== me).reduce((t, c) => Math.max(t, msOf(c.updated)), 0);
    return r;
  }
  if (b.action.indexOf('chat_') === 0) return chatAction(b, g, me, activeIn(g.id), members);
  if (b.action === 'group_cheer') {
    const act = activeIn(g.id), n = Number(String(b.member || '').slice(1)) - 1, m = act[n], kind = b.kind === 'nudge' ? 'nudge' : 'cheer';
    if (!m || String(m.person_id) === me) return { ok: false, error: 'Member not found' };
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    const note = kind === 'cheer' ? clean(String(b.note || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 120)) : '';
    upsertRaw('cheers', [g.id + ':' + me + ':' + m.person_id + ':' + today + ':' + kind, g.id, me, String(m.person_id), today, kind, new Date(), note]);
    try { pushCheer(g, me, members, String(m.person_id), kind, note); } catch (err) { /* never stops the high-five */ }
    return { ok: true };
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
  if (!cols || !r.row || r.type === 'accounts' || r.type === 'groups' || r.type === 'group_members' || r.type === 'cheers' || r.type === 'photos' || r.type === 'photo_reacts' || r.type === 'photo_comments' || r.type === 'chat' || r.type === 'push_tokens') return;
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
    const text = blobGet('backup:' + a.person_id);
    return { ok: true, user, person_id: a.person_id, backup: text ? JSON.parse(text) : null };
  }
  if (b.action === 'backup') {
    const a = findAccount(sh, b.person_id, 1), err = check(sh, a, b.pin_hash);
    if (err) return { ok: false, error: err };
    blobPut('backup:' + a.person_id, JSON.stringify(b.data || {}));
    return { ok: true, at: Date.now() };
  }
  return { ok: false, error: 'Unknown action' };
}

// Optional: run once from the editor to check the script can use this Sheet.
function authorise() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  return 'OK';
}

/* ---------- Phone app notifications (iOS and Android apps only; the website never gets these) ----------
   Off until you paste a Firebase service account key into Project Settings → Script Properties as
   FCM_SERVICE_ACCOUNT (see native/README.md). Until then nothing is sent and nothing changes.
   What a ping shows: the group name, the sender's display name and the first 100 characters of the message. */
function pushRegister(b, me) {
  const token = String(b.token || '').trim();
  if (!/^[A-Za-z0-9_:\-]{20,4096}$/.test(token)) return { ok: false, error: 'Bad notification token' };
  const sh = groupSheet('push_tokens'), rows = rowsOf('push_tokens');
  rows.filter((r) => String(r.token) === token).reverse().forEach((r) => sh.deleteRow(r._row));
  if (b.action === 'push_register') {
    if (rows.filter((r) => String(r.person_id) === me && String(r.token) !== token).length >= 5) {
      // keep the newest few phones per person
      rowsOf('push_tokens').filter((r) => String(r.person_id) === me).slice(0, -4).reverse().forEach((r) => sh.deleteRow(r._row));
    }
    sh.appendRow([Utilities.getUuid(), me, token, b.platform === 'ios' ? 'ios' : 'android', new Date()]);
  }
  return { ok: true };
}
function pushChat(g, me, act, names, text, media) {
  if (!pushOn()) return;
  const from = names[me] || 'Someone', gname = String(g.name || 'Your group');
  const body = text ? text.slice(0, 100) + (text.length > 100 ? '…' : '') : (media === 'video' ? '🎥 Video' : '📷 Photo');
  const lower = ' ' + String(text || '').toLowerCase();
  const msgs = [];
  act.forEach((m) => {
    const pid = String(m.person_id); if (pid === me) return;
    const nm = String(names[pid] || '').toLowerCase().trim();
    const mentioned = nm && (lower.indexOf('@' + nm) >= 0 || lower.indexOf('@' + nm.split(' ')[0]) >= 0 || lower.indexOf('@all') >= 0);
    msgs.push({ person: pid, title: mentioned ? from + ' mentioned you in ' + gname : gname, body: mentioned ? body : from + ': ' + body, data: { kind: 'chat', group: String(g.id) }, thread: String(g.id) });
  });
  pushSend(msgs);
}
function pushCheer(g, me, members, to, kind, note) {
  if (!pushOn()) return;
  const name = (members.filter((m) => String(m.group_id) === String(g.id) && String(m.person_id) === me)[0] || {}).display_name || 'Someone';
  pushSend([{ person: to, title: String(g.name || 'Fitkin'), body: kind === 'nudge' ? '👋 ' + name + ' gave you a nudge. Time to move?' : '🙌 ' + name + ' high-fived you' + (note ? ': ' + String(note).replace(/^'/, '') : ''), data: { kind: kind, group: String(g.id) }, thread: String(g.id) }]);
}
function pushOn() { return !!PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT'); }
function pushSend(msgs) {
  if (!msgs.length) return;
  const sa = JSON.parse(PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT'));
  const tokens = rowsOf('push_tokens'), auth = 'Bearer ' + fcmAccessToken(sa), reqs = [], sent = [];
  msgs.forEach((m) => tokens.filter((t) => String(t.person_id) === m.person).forEach((t) => {
    sent.push(t);
    reqs.push({ url: 'https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', method: 'post', contentType: 'application/json', headers: { Authorization: auth }, muteHttpExceptions: true,
      payload: JSON.stringify({ message: { token: String(t.token), notification: { title: m.title, body: m.body }, data: m.data,
        android: { priority: 'high', notification: { tag: m.thread, channel_id: 'chat' } },
        apns: { payload: { aps: { sound: 'default', 'thread-id': m.thread } } } } }) });
  }));
  if (!reqs.length) return;
  const res = UrlFetchApp.fetchAll(reqs), sh = groupSheet('push_tokens'), dead = [];
  res.forEach((r, i) => { const c = r.getResponseCode(); if (c === 404 || (c === 400 && /registration token|UNREGISTERED/i.test(r.getContentText()))) dead.push(String(sent[i].token)); });
  if (dead.length) rowsOf('push_tokens').filter((r) => dead.indexOf(String(r.token)) >= 0).reverse().forEach((r) => sh.deleteRow(r._row));
}
// Short-lived Google sign-in for sending pings, made from the service account key and kept for 50 minutes
function fcmAccessToken(sa) {
  const cache = CacheService.getScriptCache(), hit = cache.get('fcm_token'); if (hit) return hit;
  const now = Math.floor(Date.now() / 1000), enc = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const head = enc({ alg: 'RS256', typ: 'JWT' }), claim = enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(head + '.' + claim, sa.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig } });
  const tok = JSON.parse(r.getContentText()).access_token;
  cache.put('fcm_token', tok, 3000);
  return tok;
}
