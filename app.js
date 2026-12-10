import { EXERCISES, buildPlan, needsDoctor } from './plan.js';
import * as db from './db.js';
import * as sync from './sync.js';
import { loadPose, Analyzer, drawPose, expandFrame, JOINTS } from './pose.js';
let mpTs = 0; // MediaPipe needs ever-increasing timestamps
const detect = (pl, v) => pl.detectForVideo(v, (mpTs = Math.max(mpTs + 1, performance.now())));

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s) => parseYmd(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const r1 = (n) => Math.round(n * 10) / 10;
const view = $('#view');
export const APP_VERSION = '6';

const state = { tab: 'today', day: null, open: null, settings: {}, session: null, profile: null, plan: null };
let PROGRAM = null;

/* ---------- boot ---------- */
async function boot() {
  try { state.settings = (await db.get('kv', 'settings')) || {}; } catch { state.settings = {}; }
  try { state.profile = (await db.get('kv', 'profile')) || null; } catch { state.profile = null; }
  if (state.profile) PROGRAM = state.plan = buildPlan(state.profile);
  sync.init(state.profile);
  db.persist();
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  $('#btn-settings').addEventListener('click', openSettings);
  $('#file-cap').addEventListener('change', onFilePicked);
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
    // a new version took over: reload once so the screen runs the new code
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
  }
  $('#ver').textContent = 'v' + APP_VERSION;
  if (!state.profile) return renderSetup();
  go(location.hash.slice(1) || 'today');
}
function go(tab) {
  if (!state.profile) return renderSetup();
  if (!['today', 'history', 'progress', 'videos'].includes(tab)) tab = 'today';
  state.tab = tab;
  history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#title').textContent = { today: 'Today', history: 'History', progress: 'Progress', videos: 'Videos' }[tab];
  ({ today: renderToday, history: renderHistory, progress: renderProgress, videos: renderVideos })[tab]();
  scrollTo(0, 0);
}

/* ---------- Today ---------- */
const autoDay = () => PROGRAM.schedule[new Date().getDay()] || 'rest';
const demoImg = (id) => `<img src="demos/${id}.svg" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'Demo coming soon'}))">`;
const dose = (it) => `${it.sets} × ${it.reps}${it.unit === 'reps' ? '' : ' ' + it.unit}${it.each ? ' each' : ''}`;

async function loadSession(day) {
  const id = ymd() + '-' + day;
  state.session = (await db.get('sessions', id).catch(() => null)) || { id, date: ymd(), day, log: {}, pain: null, notes: '' };
}
const saveSession = () => { const s = state.session; sync.session(s, PROGRAM?.days[s.day]?.title); return db.put('sessions', s).catch(() => {}); };

async function renderToday() {
  state.day ??= autoDay();
  const day = state.day;
  await loadSession(day);
  if (!PROGRAM.days[day] && !['rest', 'back'].includes(day)) state.day = 'rest';
  const chips = [...Object.entries(PROGRAM.days).map(([k, d]) => [k, d.title]), ['rest', 'Walk'], ['back', PROGRAM.dailyTitle]]
    .map(([k, l]) => `<button class="chip ${k === day ? 'on' : ''}" data-day="${k}">${l}${k === autoDay() ? ' · today' : ''}</button>`).join('');
  const d = PROGRAM.days[day];
  let body;
  if (d) {
    body = `<p class="lead">${esc(d.title)}</p>
      <p class="sub">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(PROGRAM.name)}</p>
      <div class="note"><b>Warm up:</b> ${esc(PROGRAM.warmup)}</div>
      ${d.items.map(exCard).join('')}
      ${d.finisher ? `<div class="note"><b>Finish:</b> ${esc(d.finisher)}</div>` : ''}
      <div class="note">${esc(PROGRAM.note)}</div>
      <button class="btn primary wide" id="finish">${state.session.pain != null ? 'Session saved · edit' : 'Finish session'}</button>`;
  } else if (day === 'rest') {
    body = `<p class="lead">Walk and recover</p><p class="sub">${esc(PROGRAM.restDay)}</p>
      <h2>${esc(PROGRAM.dailyTitle)}</h2>${PROGRAM.backRoutine.map(exCard).join('')}`;
  } else {
    body = `<p class="lead">${esc(PROGRAM.dailyTitle)}</p><p class="sub">5 minutes, every day.</p>${PROGRAM.backRoutine.map(exCard).join('')}`;
  }
  view.innerHTML = `<div class="day-pick">${chips}</div>${body}`;
  view.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { state.day = b.dataset.day; state.open = null; renderToday(); }));
  view.querySelectorAll('.ex-head').forEach((b) => b.addEventListener('click', () => { state.open = state.open === b.dataset.id ? null : b.dataset.id; renderToday(); }));
  view.querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', () => openRecorder(b.dataset.rec)));
  view.querySelectorAll('[data-addset]').forEach((b) => b.addEventListener('click', () => { const l = setLog(b.dataset.addset); l.push({ kg: l.at(-1)?.kg ?? '', reps: '', done: false }); saveSession(); renderToday(); }));
  view.querySelectorAll('[data-exnote]').forEach((t) => t.addEventListener('change', () => { (state.session.exNotes ??= {})[t.dataset.exnote] = t.value.trim(); saveSession(); }));
  view.querySelectorAll('.set input').forEach((i) => i.addEventListener('change', () => { setLog(i.dataset.ex)[i.dataset.i][i.dataset.k] = i.value; saveSession(); }));
  view.querySelectorAll('.setbtn').forEach((b) => b.addEventListener('click', () => {
    const s = setLog(b.dataset.ex)[b.dataset.i]; s.done = !s.done; saveSession(); renderToday();
  }));
  $('#finish')?.addEventListener('click', openFinish);
}
function planItem(id) {
  const d = PROGRAM.days[state.day];
  return (d ? d.items : PROGRAM.backRoutine).find((x) => x.id === id);
}
function setLog(id) {
  const it = planItem(id);
  state.session.log[id] ??= Array.from({ length: it.sets }, () => ({ kg: '', reps: '', done: false }));
  return state.session.log[id];
}
function exCard(it) {
  const ex = EXERCISES[it.id], log = state.session.log[it.id] || [];
  const done = log.length && log.filter((s) => s.done).length >= it.sets;
  const open = state.open === it.id;
  const unitLabel = it.unit === 'reps' ? 'reps' : it.unit;
  const sets = open ? setLog(it.id) : [];
  return `<article class="ex ${done ? 'done' : ''}">
    <button class="ex-head" data-id="${it.id}" aria-expanded="${open}">
      <span class="ex-thumb">${demoImg(it.id)}</span>
      <span><span class="ex-name">${esc(ex.name)}</span><br><span class="ex-dose">${dose(it)}</span></span>
      <span class="tick" aria-label="${done ? 'Done' : 'Not done'}">✓</span>
    </button>
    ${open ? `<div class="sets">
      <div class="demo">${demoImg(it.id)}</div>
      <ul class="cues">${ex.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <p class="kv">Film it: ${esc(ex.view)}, phone at hip height, 3 to 4 m away, head to feet in frame.</p>
      ${sets.map((s, i) => `<div class="set">
        <span class="n">${i + 1}</span>
        <label class="field"><input inputmode="decimal" data-ex="${it.id}" data-i="${i}" data-k="kg" value="${esc(s.kg)}" placeholder="0" aria-label="Set ${i + 1} weight"><span>kg</span></label>
        <label class="field"><input inputmode="numeric" data-ex="${it.id}" data-i="${i}" data-k="reps" value="${esc(s.reps)}" placeholder="${it.reps}" aria-label="Set ${i + 1} ${unitLabel}"><span>${unitLabel}</span></label>
        <button class="setbtn ${s.done ? 'on' : ''}" data-ex="${it.id}" data-i="${i}" aria-label="Mark set ${i + 1} done">✓</button>
      </div>`).join('')}
      <div class="row"><button class="btn recbtn" data-rec="${it.id}"><span class="dot"></span>Record a set</button>
      <button class="btn" data-addset="${it.id}">+ Set</button></div>
      <textarea class="ta" data-exnote="${it.id}" rows="2" placeholder="Note for this exercise: seat height, weight to try next time, how it felt…" aria-label="Exercise note">${esc(state.session.exNotes?.[it.id] || '')}</textarea>
    </div>` : ''}
  </article>`;
}
function openFinish() {
  const s = state.session;
  sheet(`<div class="sheet-head"><h2>How was it?</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="fin">
      <label>Back pain right now (0 to 10): <output id="painv">${s.pain ?? 0}</output>
        <input type="range" min="0" max="10" step="1" name="pain" value="${s.pain ?? 0}"></label>
      <p class="kv">Up to 3 that settles by tomorrow morning is OK. Sharper pain, pain that builds during a set or spreads down a leg: stop that move and check with your doctor or physio.</p>
      <label>Notes<textarea name="notes" rows="3" style="border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:10px">${esc(s.notes)}</textarea></label>
      <button class="btn primary wide">Save session</button>
    </form>`);
  const f = $('#fin');
  f.pain.addEventListener('input', () => { $('#painv').textContent = f.pain.value; });
  f.addEventListener('submit', async (e) => { e.preventDefault(); s.pain = +f.pain.value; s.notes = f.notes.value; await saveSession(); closeSheet(); renderToday(); });
}

/* ---------- Progress ---------- */
async function renderProgress() {
  const rows = (await db.all('body').catch(() => [])).sort((a, b) => a.date.localeCompare(b.date));
  const sessions = await db.all('sessions').catch(() => []);
  const st = state.settings, today = rows.find((r) => r.date === ymd()) || {};
  const ws = rows.filter((r) => r.weight != null), wa = rows.filter((r) => r.waist != null);
  const last7 = ws.filter((r) => (Date.now() - parseYmd(r.date)) / 864e5 < 7);
  const avg7 = last7.length ? last7.reduce((t, r) => t + r.weight, 0) / last7.length : null;
  const start = num(st.startWeight) ?? num(state.profile?.weight) ?? ws[0]?.weight ?? null;
  const tg = state.plan?.targets;
  const g1 = start ? start * 0.9 : null, g2 = start ? start * 0.85 : null;
  const lost = start && avg7 ? start - avg7 : null;
  const pct = lost != null ? (lost / start) * 100 : null;
  const waistNow = wa.at(-1)?.waist, waistFirst = wa[0]?.waist;
  view.innerHTML = `
    <form class="form note" id="logf">
      <strong>Log for ${esc(fmtDate(ymd()))}</strong>
      <div class="row" style="flex-wrap:nowrap">
        <label class="field" style="flex:1"><input name="weight" inputmode="decimal" placeholder="Weight" value="${today.weight ?? ''}" aria-label="Morning weight"><span>kg</span></label>
        <label class="field" style="flex:1"><input name="waist" inputmode="decimal" placeholder="Waist" value="${today.waist ?? ''}" aria-label="Waist at navel"><span>cm</span></label>
      </div>
      <button class="btn primary">Save</button>
      <span class="kv" style="margin:0">Weigh each morning after the toilet, before food. Waist at the belly button, relaxed, once a week.</span>
    </form>
    <div class="stats">
      <div class="stat"><div class="l">7-day average</div><div class="v">${avg7 ? r1(avg7) + ' kg' : '–'}</div>
        <div class="d ${lost > 0 ? 'down' : lost < 0 ? 'up' : ''}">${lost != null ? (lost >= 0 ? '−' : '+') + r1(Math.abs(lost)) + ' kg since start' : 'Log a few mornings'}</div></div>
      <div class="stat"><div class="l">Waist</div><div class="v">${waistNow ? r1(waistNow) + ' cm' : '–'}</div>
        <div class="d ${waistFirst - waistNow > 0 ? 'down' : ''}">${waistNow && waistFirst !== waistNow ? (waistFirst - waistNow >= 0 ? '−' : '+') + r1(Math.abs(waistFirst - waistNow)) + ' cm since first' : 'Weekly'}</div></div>
    </div>
    ${start ? `<div class="note"><b>${pct != null ? r1(Math.max(0, pct)) : 0}% lost</b> of ${r1(start)} kg start
      <div class="bar"><i style="width:${Math.min(100, Math.max(0, (pct || 0) / 15 * 100))}%"></i></div>
      <span class="kv">10% goal ${r1(g1)} kg · 15% goal ${r1(g2)} kg</span></div>` : `<div class="note">Add your start weight in <button class="btn small" id="go-set">Settings</button> to see % lost toward your goals.</div>`}
    ${tg ? `<div class="note"><b>Daily targets:</b> about ${tg.kcal.toLocaleString()} kcal and ${tg.protein} g protein.
      <span class="kv" style="display:block;margin:4px 0 0">Estimated from your setup (maintenance about ${tg.maintain.toLocaleString()} kcal). After 2 weeks, adjust from your real weight trend: aim to lose 0.5 to 1% of body weight a week.</span></div>` : ''}
    <div class="chart" id="chart" aria-label="Weight chart"></div>
    <h2>Weekly averages</h2>${weekTable(ws, wa, sessions)}
    <h2>Entries</h2>
    ${rows.length ? `<table><thead><tr><th>Date</th><th class="num">kg</th><th class="num">cm</th><th></th></tr></thead><tbody>
      ${rows.slice().reverse().slice(0, 60).map((r) => `<tr><td>${esc(fmtDate(r.date))}</td><td class="num">${r.weight ?? ''}</td><td class="num">${r.waist ?? ''}</td>
      <td class="num"><button class="btn small" data-del="${esc(r.date)}" aria-label="Delete ${esc(r.date)}">Delete</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">No entries yet.</p>'}`;
  $('#go-set')?.addEventListener('click', openSettings);
  $('#logf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, w = num(f.weight.value), c = num(f.waist.value);
    if (w == null && c == null) return;
    const rec = { date: ymd(), weight: w, waist: c }; await db.put('body', rec); sync.body(rec);
    renderProgress();
  });
  view.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await db.del('body', b.dataset.del); renderProgress(); }));
  drawChart($('#chart'), ws, g1, g2);
}
function weekKey(s) { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
function weekTable(ws, wa, sessions) {
  const w = {};
  const at = (k) => (w[k] ??= { wt: [], waist: null, n: 0 });
  ws.forEach((r) => at(weekKey(r.date)).wt.push(r.weight));
  wa.forEach((r) => { at(weekKey(r.date)).waist = r.waist; });
  sessions.filter(sessionDone).forEach((s) => at(weekKey(s.date)).n++);
  const keys = Object.keys(w).sort().reverse();
  if (!keys.length) return '<p class="empty">Your weekly trend shows here.</p>';
  return `<table><thead><tr><th>Week of</th><th class="num">Avg kg</th><th class="num">Waist</th><th class="num">Sessions</th></tr></thead><tbody>
    ${keys.map((k) => { const x = w[k]; const a = x.wt.length ? r1(x.wt.reduce((t, v) => t + v, 0) / x.wt.length) : '';
      return `<tr><td>${esc(fmtDate(k))}</td><td class="num">${a}</td><td class="num">${x.waist ?? ''}</td><td class="num">${x.n}</td></tr>`; }).join('')}</tbody></table>`;
}
let chartRO;
function drawChart(el, ws, g1, g2) {
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight;
    if (ws.length < 2) { el.innerHTML = `<p class="empty" style="padding-top:80px">Two or more weigh-ins draw your trend.</p>`; return; }
    const t0 = parseYmd(ws[0].date).getTime(), t1 = parseYmd(ws.at(-1).date).getTime() || t0 + 1;
    const vals = ws.map((r) => r.weight).concat(g1 && g1 > Math.min(...ws.map((r) => r.weight)) - 3 ? [g1] : []);
    const lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1);
    const L = 40, R = 12, T = 14, B = 26;
    const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const avg = ws.map((r, i) => { const win = ws.filter((q) => { const dd = (parseYmd(r.date) - parseYmd(q.date)) / 864e5; return dd >= 0 && dd < 7; });
      return [x(parseYmd(r.date).getTime()), y(win.reduce((t, q) => t + q.weight, 0) / win.length)]; });
    const ticks = []; const step = Math.max(1, Math.round((hi - lo) / 4));
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily weight with 7-day average">
      ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${v}</text>`).join('')}
      ${g1 && g1 >= lo ? `<line x1="${L}" x2="${W - R}" y1="${y(g1)}" y2="${y(g1)}" stroke="var(--teal)" stroke-dasharray="5 5"/><text x="${W - R}" y="${y(g1) - 5}" text-anchor="end" font-size="12" fill="var(--teal-ink)">10% goal</text>` : ''}
      ${ws.map((r) => `<circle cx="${x(parseYmd(r.date).getTime())}" cy="${y(r.weight)}" r="3" fill="var(--mute)" opacity=".6"/>`).join('')}
      <polyline points="${avg.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--teal)" stroke-width="3" stroke-linejoin="round"/>
      <text x="${L}" y="${H - 6}" font-size="12" fill="var(--mute)">${esc(fmtDate(ws[0].date))}</text>
      <text x="${W - R}" y="${H - 6}" font-size="12" fill="var(--mute)" text-anchor="end">${esc(fmtDate(ws.at(-1).date))}</text></svg>`;
  };
  chartRO?.disconnect(); chartRO = new ResizeObserver(draw); chartRO.observe(el);
}

/* ---------- History: calendar, notes and extra activities ---------- */
const ACTIVITIES = ['Walk', 'Run', 'Bootcamp or class', 'Sport or game', 'Bike', 'Swim', 'Other'];
const dayKey = (d) => 'day:' + d, weekNoteKey = (d) => 'week:' + weekKey(d);
let histMonth = null, histSel = null;
async function renderHistory() {
  histSel ??= ymd();
  const sel = parseYmd(histSel);
  histMonth ??= new Date(sel.getFullYear(), sel.getMonth(), 1);
  const [sessions, body, vids, kv] = await Promise.all([db.all('sessions'), db.all('body'), db.all('videos'), db.all('kv')].map((p) => p.catch(() => [])));
  const by = {};
  const at = (d) => (by[d] ??= { s: [], b: null, v: [], day: null });
  sessions.filter(sessionDone).forEach((s) => at(s.date).s.push(s));
  body.forEach((b) => { at(b.date).b = b; });
  vids.forEach((v) => at(v.date).v.push(v));
  kv.filter((x) => x?.kind === 'day').forEach((x) => { at(x.date).day = x; });
  const m = histMonth, first = new Date(m.getFullYear(), m.getMonth(), 1), lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysIn; d++) {
    const k = ymd(new Date(m.getFullYear(), m.getMonth(), d)), x = by[k];
    const marks = x ? [x.s.length && 'm-tr', x.day?.extra?.length && 'm-ex', x.v.length && 'm-vd', (x.day?.note || x.s.some((s) => s.notes || Object.values(s.exNotes || {}).some(Boolean))) && 'm-nt', x.b && 'm-wt'].filter(Boolean) : [];
    cells.push(`<button class="cal-d ${k === ymd() ? 'today' : ''} ${k === histSel ? 'sel' : ''} ${x?.s.length ? 'trained' : ''}" data-d="${k}" aria-label="${esc(fmtDate(k))}${marks.length ? ', has entries' : ''}">
      <span>${d}</span><i>${marks.map((c) => `<b class="${c}"></b>`).join('')}</i></button>`);
  }
  const monthName = m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const trainedThisMonth = Object.entries(by).filter(([k, x]) => k.startsWith(ymd(first).slice(0, 7)) && (x.s.length || x.day?.extra?.length)).length;
  view.innerHTML = `<div class="cal-head"><button class="btn small" id="pm" aria-label="Previous month">‹</button><h2>${esc(monthName)}</h2><button class="btn small" id="nm" aria-label="Next month">›</button></div>
    <p class="kv">${trainedThisMonth} active day${trainedThisMonth === 1 ? '' : 's'} this month</p>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="cal-w">${d}</span>`).join('')}${cells.join('')}</div>
    <p class="legend"><span><b class="m-tr"></b>Workout</span><span><b class="m-ex"></b>Extra activity</span><span><b class="m-vd"></b>Video</span><span><b class="m-nt"></b>Note</span><span><b class="m-wt"></b>Weigh-in</span></p>
    <div id="dayv"></div>`;
  $('#pm').addEventListener('click', () => { histMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderHistory(); });
  $('#nm').addEventListener('click', () => { histMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderHistory(); });
  view.querySelectorAll('.cal-d').forEach((b) => b.addEventListener('click', () => { histSel = b.dataset.d; renderHistory(); }));
  renderDay(histSel, by[histSel] || { s: [], b: null, v: [], day: null });
}
const sessionDone = (s) => s.pain != null || s.notes || Object.values(s.log || {}).some((l) => l.some((x) => x.done)) || Object.values(s.exNotes || {}).some(Boolean);
async function renderDay(d, x) {
  const dayRec = x.day || { kind: 'day', date: d, note: '', extra: [] };
  const wk = (await db.get('kv', weekNoteKey(d)).catch(() => null)) || { kind: 'week', week: weekKey(d), note: '' };
  const sess = x.s.map((s) => {
    const plan = PROGRAM?.days[s.day];
    const rows = Object.entries(s.log || {}).map(([id, sets]) => {
      const done = sets.filter((t) => t.done || t.kg || t.reps);
      const note = s.exNotes?.[id];
      if (!done.length && !note) return '';
      return `<li><b>${esc(EXERCISES[id]?.name || id)}</b>${done.length ? ': ' + done.map((t) => `${esc(t.kg || 0)} kg × ${esc(t.reps || '?')}`).join(', ') : ''}${note ? `<br><span class="kv">${esc(note)}</span>` : ''}</li>`;
    }).join('');
    return `<div class="note"><b>${esc(plan?.title || ({ rest: 'Walk day', back: 'Daily routine' }[s.day] || 'Session ' + s.day))}</b>${s.pain != null ? ` · back pain ${esc(s.pain)}/10` : ''}
      <ul class="loglist">${rows || '<li class="kv">No sets logged</li>'}</ul>${s.notes ? `<p class="kv" style="margin:4px 0 0">${esc(s.notes)}</p>` : ''}</div>`;
  }).join('');
  const vids = x.v.map((v) => `<button class="vrow" data-open="${v.id}"><span>${esc(EXERCISES[v.ex]?.name || 'Clip')}</span>${v.summary?.score != null ? `<span class="rep ${v.summary.score >= 80 ? 'good' : v.summary.score >= 60 ? 'check' : 'fix'}">${v.summary.score}</span>` : ''}</button>`).join('');
  $('#dayv').innerHTML = `<h2>${esc(parseYmd(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    ${sess || '<p class="kv">No workout logged.</p>'}
    ${x.b ? `<p class="kv">Weigh-in: ${x.b.weight != null ? esc(x.b.weight) + ' kg' : ''}${x.b.waist != null ? ' · waist ' + esc(x.b.waist) + ' cm' : ''}</p>` : ''}
    ${vids ? `<h3 class="h3">Videos</h3>${vids}` : ''}
    <h3 class="h3">Extra activity</h3>
    ${dayRec.extra.map((e, i) => `<div class="xrow"><span><b>${esc(e.what)}</b>${e.mins ? ' · ' + esc(e.mins) + ' min' : ''}${e.note ? `<br><span class="kv">${esc(e.note)}</span>` : ''}</span><button class="btn small" data-xdel="${i}" aria-label="Remove">Remove</button></div>`).join('')}
    <form class="form xform" id="xf">
      <div class="row" style="flex-wrap:nowrap"><select name="what" aria-label="Activity" style="flex:1">${ACTIVITIES.map((a) => `<option>${a}</option>`).join('')}</select>
      <label class="field" style="width:120px"><input name="mins" inputmode="numeric" placeholder="0" aria-label="Minutes"><span>min</span></label></div>
      <label class="field"><input name="note" placeholder="Details, e.g. 5 km easy, felt good" aria-label="Activity details"></label>
      <button class="btn">Add activity</button>
    </form>
    <h3 class="h3">Day note</h3>
    <textarea class="ta" id="dnote" rows="3" placeholder="How did today go? Sleep, energy, food, pain…">${esc(dayRec.note)}</textarea>
    <h3 class="h3">Note for the week of ${esc(fmtDate(weekKey(d)))}</h3>
    <textarea class="ta" id="wnote" rows="3" placeholder="Wins, what to change next week…">${esc(wk.note)}</textarea>
    <p class="kv" id="saved" aria-live="polite"></p>`;
  const saveDay = async () => { await db.put('kv', dayRec, dayKey(d)); sync.day(dayRec); };
  const flash = () => { const s = $('#saved'); if (s) { s.textContent = 'Saved'; setTimeout(() => { if (s.isConnected) s.textContent = ''; }, 1500); } };
  $('#dnote').addEventListener('change', async (e) => { dayRec.note = e.target.value; await saveDay(); flash(); });
  $('#wnote').addEventListener('change', async (e) => { wk.note = e.target.value; await db.put('kv', wk, weekNoteKey(d)); sync.week(wk); flash(); });
  $('#xf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    dayRec.extra.push({ what: f.what.value, mins: num(f.mins.value), note: f.note.value.trim() }); await saveDay(); renderHistory();
  });
  view.querySelectorAll('[data-xdel]').forEach((b) => b.addEventListener('click', async () => { dayRec.extra.splice(+b.dataset.xdel, 1); await saveDay(); renderHistory(); }));
  view.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => showResult(+b.dataset.open)));
}

/* ---------- Videos ---------- */
const urls = [];
async function renderVideos() {
  urls.splice(0).forEach(URL.revokeObjectURL);
  const vids = (await db.all('videos').catch(() => [])).sort((a, b) => b.id - a.id);
  view.innerHTML = `<div class="row" style="margin-bottom:14px">
      <button class="btn" id="up">Analyse a video from Photos</button></div>
    ${vids.length ? vids.map((v) => { const u = URL.createObjectURL(v.blob); urls.push(u);
      return `<article class="vid" data-vid="${v.id}">${player(u)}
        <h3>${esc(EXERCISES[v.ex]?.name || 'Workout clip')}</h3><p class="kv" style="margin:0">${esc(new Date(v.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</p>
        ${summaryHtml(v.summary, v.ex)}
        <div class="row"><button class="btn small" data-share="${v.id}">Share or save</button><button class="btn small" data-vdel="${v.id}">Delete</button></div></article>`; }).join('')
      : '<p class="empty">No recordings yet. Open an exercise on Today and tap Record a set.</p>'}`;
  $('#up').addEventListener('click', () => { pendingEx = null; pickFile(false); });
  view.querySelectorAll('[data-vid]').forEach((a) => { const v = vids.find((x) => x.id === +a.dataset.vid); attachReplay(a.querySelector('video'), a.querySelector('canvas'), v?.summary?.log); });
  view.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => shareVideo(vids.find((v) => v.id === +b.dataset.share))));
  view.querySelectorAll('[data-vdel]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.sure) { await db.del('videos', +b.dataset.vdel); renderVideos(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; }
  }));
}
function summaryHtml(s, exId) {
  if (!s) return '';
  const out = [];
  const pct = (x) => Math.round((x || 0) * 100) + '%';
  if (s.v !== 2) { // older clips
    out.push(`<p style="margin:8px 0 0">${s.reps?.length ?? 0} reps · tracking ${pct(s.tracking)}</p>`);
    return out.join('');
  }
  // Back-safety first
  const back = [...new Set([...(s.warns || []), ...s.reps.flatMap((r) => r.back.map((b) => `Rep ${r.n}: ${b}`))])];
  if (back.length) out.push(`<div class="warnbox"><b>Back safety first</b><ul>${back.slice(0, 5).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
    <span>Pain that builds during a set or spreads down a leg: stop this move.</span></div>`);
  if (s.reps.length) {
    out.push(`<div class="scoreline"><span class="big ${s.score >= 80 ? 'good' : s.score >= 60 ? 'check' : 'fix'}">${s.score}</span><span><b>${s.reps.length} reps</b> · set score out of 100<br><span class="kv">Tracking ${pct(s.tracking)} · full body in frame ${pct(s.fullBody)}</span></span></div>`);
    out.push(`<div class="scroll"><table class="reptable"><thead><tr><th>Rep</th><th class="num">Score</th><th class="num">${esc(s.reps[0].depthLabel)}</th><th class="num">Down</th><th class="num">Up</th><th class="num">Peak</th><th class="num">Hold</th></tr></thead><tbody>
      ${s.reps.map((r) => `<tr><td><span class="rep ${r.flag}">${r.n}</span></td><td class="num"><b>${r.score}</b></td><td class="num">${Math.round(r.depth)}°</td><td class="num">${r1(r.down)} s</td><td class="num">${r1(r.up)} s</td><td class="num">${r.peak ? r.peak.toFixed(2) + ' m/s' : '–'}</td><td class="num">${r1(r.hold)} s</td></tr>`).join('')}</tbody></table></div>`);
    const notes = [...new Set(s.reps.flatMap((r) => r.notes))];
    if (notes.length) out.push(`<p class="kv"><b>Fix next:</b> ${esc(notes.slice(0, 3).join('; '))}.</p>`);
    if (s.velLoss > 0.3) out.push(`<p class="kv">Bar speed dropped ${Math.round(s.velLoss * 100)}% from the first reps to the last: that set was close to your limit. Keep 3 to 4 reps in the tank.</p>`);
    else if (s.slow > 1.3) out.push(`<p class="kv">Last reps were ${Math.round((s.slow - 1) * 100)}% slower than the first: you were close to your limit.</p>`);
  } else {
    out.push(`<p style="margin:8px 0 0">Tracking ${pct(s.tracking)} · full body in frame ${pct(s.fullBody)}</p>`);
    if (EXERCISES[exId]?.track?.joint) out.push('<p class="kv">No reps counted. Film side-on with head to feet in frame, and use the full range.</p>');
  }
  if (s.fullBody < 0.9) out.push(`<p class="kv">Step back so head to feet stay in view the whole set.</p>`);
  return out.join('');
}

// Replay: draw the saved analysis over a video while it plays
function attachReplay(video, canvas, log) {
  if (!log?.length) return;
  const ctx = canvas.getContext('2d');
  const draw = () => {
    const W = canvas.clientWidth, H = canvas.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !W) return;
    const dpr = devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const s = Math.min(W / vw, H / vh), dw = vw * s, dh = vh * s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.translate((W - dw) / 2, (H - dh) / 2);
    const t = video.currentTime * 1000;
    let lo = 0, hi = log.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (log[m].t <= t) lo = m; else hi = m - 1; }
    const f = expandFrame(log[lo]); if (f) drawPose(ctx, f.lm, dw, dh, f.S, f.o);
  };
  const tick = () => { draw(); if (!video.paused && !video.ended && video.isConnected) requestAnimationFrame(tick); };
  video.addEventListener('play', tick); video.addEventListener('seeked', draw); video.addEventListener('loadeddata', draw);
}
const player = (u, cls = '') => `<div class="player ${cls}"><video src="${u}#t=0.05" controls playsinline preload="metadata"></video><canvas></canvas></div>`;

async function shareVideo(v) {
  const ext = v.type?.includes('mp4') ? 'mp4' : 'webm';
  const file = new File([v.blob], `${v.ex || 'set'}-${v.date}.${ext}`, { type: v.type || 'video/mp4' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: EXERCISES[v.ex]?.name || 'Workout clip' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
}

/* ---------- Recorder ---------- */
const rec = { stream: null, facing: 'environment', an: null, mr: null, chunks: [], recording: false, t0: 0, raf: 0, ex: null, wake: null, ac: null, hud: true };
let pendingEx = null;

async function openRecorder(exId) {
  rec.ex = exId;
  const ex = EXERCISES[exId];
  rec.an = new Analyzer(ex.track);
  $('#rec-name').textContent = ex.name;
  $('#rec-reps').textContent = ex.track?.joint ? '0' : '–';
  $('#rec-time').textContent = '0:00';
  $('#rec-go').classList.remove('on');
  buildHud(ex);
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { pendingEx = exId; return pickFile(true); }
  $('#rec').hidden = false; document.body.style.overflow = 'hidden';
  hint('Starting camera…');
  try { await startCam(); } catch (e) {
    closeRecorder(); pendingEx = exId;
    toastSheet('Camera not available', `The app couldn't open the camera (${esc(e.message || e.name)}). Allow camera access for this site in Settings › Safari › Camera, or record with your camera app instead.`,
      `<button class="btn primary wide" id="usecam">Use camera app</button>`);
    $('#usecam').addEventListener('click', () => { closeSheet(); pickFile(true); });
    return;
  }
  try { rec.wake = await navigator.wakeLock?.request('screen'); } catch {}
  hint('Loading pose tracker…');
  loadPose().then((pl) => { rec.pl = pl; cancelAnimationFrame(rec.raf); loop(); }).catch((e) => { console.warn(e); hint('Pose tracking unavailable. You can still record.', 'warn'); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getCam(facing) {
  const base = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  try { return await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, facingMode: { exact: facing } } }); }
  catch (e) {
    // Some phones reject "exact": pick the camera by its label instead
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const want = facing === 'user' ? /front|user|facetime/i : /back|rear|environment/i;
    const dev = cams.find((d) => want.test(d.label));
    if (dev) return navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, deviceId: { exact: dev.deviceId } } });
    return navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, facingMode: facing } });
  }
}
async function startCam() {
  const v = $('#cam');
  // iOS needs the old camera fully released before it opens the other one
  rec.stream?.getTracks().forEach((t) => t.stop()); rec.stream = null; v.srcObject = null;
  await sleep(150);
  rec.stream = await getCam(rec.facing);
  rec.facing = rec.stream.getVideoTracks()[0]?.getSettings?.().facingMode || rec.facing;
  v.srcObject = rec.stream; await v.play().catch(() => {});
  const m = rec.facing === 'user'; v.classList.toggle('mirror', m); $('#overlay').classList.toggle('mirror', m);
  lastT = -1; rec.an?.reset();
}
async function flipCam() {
  if (rec.recording) return;
  const prev = rec.facing;
  rec.facing = prev === 'user' ? 'environment' : 'user';
  hint('Switching camera…');
  try { await startCam(); } catch (e) {
    console.warn(e); rec.facing = prev;
    try { await startCam(); } catch {}
    hint('Couldn\'t switch camera on this phone', 'warn');
  }
}
function hint(t, cls = '') { const h = $('#rec-hint'); h.textContent = t; h.className = 'rec-hint ' + cls; h.hidden = !t; }

function buildHud(ex) {
  const tr = ex.track || {};
  $('#hud').innerHTML = `
    <div class="hud-sec"><div class="hud-h">${tr.point === 'wrist' ? 'Hands' : tr.point === 'ankle' ? 'Feet' : 'Hips'} height vs start</div><canvas id="hud-chart"></canvas></div>
    <div class="hud-speed"><b id="h-speed">–</b><span>m/s<br><i id="h-dir">speed now</i></span></div>
    <div class="hud-sec"><div class="hud-h">Live</div>
      ${JOINTS.map((j) => `<div class="hud-row"><span class="jn" id="jn-${j.k}">${j.n}</span><span>${j.label}</span><b id="ja-${j.k}">–</b></div>`).join('')}</div>
    <div class="hud-sec" id="hud-rep"><div class="hud-h">Rep numbers</div><div class="hud-sub">${tr.joint ? 'Appear after your first rep' : 'Form check only for this move'}</div></div>`;
  $('#rec').classList.toggle('hud-off', !rec.hud);
}
function updateHud(r) {
  if (!rec.hud) return;
  const sp = $('#h-speed'), dir = $('#h-dir');
  sp.textContent = r.speed != null ? r.speed.toFixed(2) : '–';
  dir.textContent = r.dir === 'up' ? '▲ lifting' : r.dir === 'down' ? '▼ lowering' : r.dir === 'hold' ? '■ holding' : 'speed now';
  for (const j of JOINTS) {
    const a = r.A?.[j.k], s = r.S?.[j.k] || 'none';
    $('#ja-' + j.k).textContent = a == null ? '–' : Math.round(a) + '°';
    $('#jn-' + j.k).className = 'jn ' + s;
  }
  drawHudChart();
}
function repHud(rep) {
  $('#hud-rep').innerHTML = `<div class="hud-h">Rep ${rep.n} numbers <span class="sc ${rep.flag}">${rep.score}</span></div>
    <div class="hud-grid">
      <div><small>${esc(rep.depthLabel)}</small><b>${Math.round(rep.depth)}°</b></div>
      <div><small>Lift time</small><b>${r1(rep.up)} s</b></div>
      <div><small>Lowering</small><b>${r1(rep.down)} s</b></div>
      <div><small>Peak speed</small><b>${rep.peak ? rep.peak.toFixed(2) : '–'} m/s</b></div>
      <div><small>Avg speed up</small><b>${rep.avgUp ? rep.avgUp.toFixed(2) : '–'} m/s</b></div>
      <div><small>Hold at top</small><b>${r1(rep.hold)} s</b></div>
    </div>
    ${rep.back.length || rep.notes.length ? `<div class="hud-note ${rep.back.length ? 'fix' : ''}">${esc((rep.back.length ? 'Back: ' + rep.back[0] : rep.notes[0]))}</div>` : ''}`;
}
function drawHudChart() {
  const c = $('#hud-chart'); if (!c) return;
  const W = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1;
  if (!W) return;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const hs = rec.an.hist; if (hs.length < 2) return;
  const tEnd = hs.at(-1).t, x = (t) => W - ((tEnd - t) / 8000) * W;
  const hv = hs.filter((p) => p.h != null).map((p) => p.h);
  const lo = Math.min(-10, ...hv), hi = Math.max(10, ...hv);
  const Ht = H * 0.66, y = (v) => 4 + (1 - (v - lo) / (hi - lo)) * (Ht - 8);
  ctx.strokeStyle = '#ffffff33'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y(0)); ctx.lineTo(W, y(0)); ctx.stroke();
  ctx.strokeStyle = '#3fe0c2'; ctx.lineWidth = 2; ctx.beginPath();
  let first = true; for (const p of hs) { if (p.h == null) { first = true; continue; } first ? ctx.moveTo(x(p.t), y(p.h)) : ctx.lineTo(x(p.t), y(p.h)); first = false; }
  ctx.stroke();
  // speed bars underneath
  const vmax = Math.max(0.5, ...hs.map((p) => p.v || 0));
  ctx.fillStyle = '#e0115f';
  for (const p of hs) if (p.v) { const bh = (p.v / vmax) * (H - Ht - 4); ctx.fillRect(x(p.t) - 1, H - bh, 2, bh); }
  ctx.fillStyle = '#ffffffaa'; ctx.font = '11px system-ui'; ctx.textBaseline = 'top';
  ctx.fillText(`${hi > 0 ? '+' : ''}${Math.round(hi)} cm`, 2, 2); ctx.textBaseline = 'bottom'; ctx.fillText('m/s', 2, H);
}

let lastT = -1;
function loop() {
  const v = $('#cam'), c = $('#overlay');
  if ($('#rec').hidden) return;
  if (v.readyState >= 2 && v.currentTime !== lastT && rec.pl) {
    lastT = v.currentTime;
    const vw = v.videoWidth, vh = v.videoHeight;
    const W = c.clientWidth, H = c.clientHeight, s = Math.min(W / vw, H / vh), dw = vw * s, dh = vh * s;
    const dpr = devicePixelRatio || 1;
    if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const now = performance.now();
    let res; try { res = detect(rec.pl, v); } catch (e) { console.warn(e); }
    const lm = res?.landmarks?.[0], world = res?.worldLandmarks?.[0];
    const r = rec.an.frame(lm, world, now, vw, vh);
    ctx.translate((W - dw) / 2, (H - dh) / 2);
    if (lm) drawPose(ctx, lm, dw, dh, r.S, r.side);
    updateHud(r);
    if (r.rep && rec.recording) { $('#rec-reps').textContent = rec.an.reps.length; repHud(r.rep); beep(r.rep.flag === 'good' ? 880 : r.rep.flag === 'check' ? 660 : 440); }
    const w = $('#rec-warn'); w.hidden = !r.warn; if (r.warn) w.textContent = r.warn;
    if (!rec.recording && $('#rec-count').hidden) {
      if (!lm) hint('Step into view');
      else if (!r.full) hint('Move back: head to feet in frame', 'warn');
      else hint('Ready. Tap the red button', 'ok');
    } else if (rec.recording) hint('');
  }
  if (rec.recording) { const s = Math.floor((Date.now() - rec.t0) / 1000); $('#rec-time').textContent = `${Math.floor(s / 60)}:${pad(s % 60)}`; }
  rec.raf = requestAnimationFrame(loop);
}
function beep(f = 880, d = 0.08) {
  try { const ac = rec.ac ??= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f; g.gain.value = 0.15; o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch {}
}
async function toggleRecord() {
  if (rec.recording) return stopRecording();
  if (!rec.stream) return;
  try { rec.ac ??= new AudioContext(); rec.ac.resume(); } catch {}
  const cnt = $('#rec-count'); cnt.hidden = false; hint('');
  for (const n of [3, 2, 1]) { cnt.textContent = n; beep(660); await sleep(1000); if ($('#rec').hidden) return; }
  cnt.hidden = true; beep(990, 0.15);
  const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  rec.chunks = []; rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type, videoBitsPerSecond: 4e6 } : undefined);
  rec.mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.mr.start(1000); rec.recording = true; rec.t0 = Date.now(); rec.an.reset();
  $('#rec-reps').textContent = rec.an.counts ? '0' : '–';
  $('#rec-go').classList.add('on'); $('#rec-go').setAttribute('aria-label', 'Stop recording');
}
async function stopRecording() {
  rec.recording = false; $('#rec-go').classList.remove('on'); $('#rec-go').setAttribute('aria-label', 'Start recording');
  const done = new Promise((r) => (rec.mr.onstop = r)); rec.mr.stop(); await done;
  const type = rec.mr.mimeType || 'video/mp4';
  const blob = new Blob(rec.chunks, { type });
  const summary = rec.an.summary();
  const id = await saveVideo(rec.ex, blob, type, summary);
  closeRecorder();
  showResult(id);
}
async function saveVideo(ex, blob, type, summary) {
  const v = { at: Date.now(), date: ymd(), ex, blob, type, summary: summary && JSON.parse(JSON.stringify(summary)) };
  const id = await db.put('videos', v); sync.video(id, v); return id;
}
function closeRecorder() {
  cancelAnimationFrame(rec.raf); rec.stream?.getTracks().forEach((t) => t.stop()); rec.stream = null;
  if (rec.mr?.state === 'recording') rec.mr.stop();
  rec.recording = false; rec.wake?.release?.().catch(() => {}); rec.wake = null;
  $('#rec').hidden = true; $('#rec-count').hidden = true; $('#rec-warn').hidden = true; document.body.style.overflow = '';
}
async function showResult(id) {
  const v = await db.get('videos', id); if (!v) return;
  const u = URL.createObjectURL(v.blob);
  sheet(`<div class="sheet-head"><h2>${esc(EXERCISES[v.ex]?.name || 'Clip')}</h2><button class="btn small" data-close>Done</button></div>
    ${player(u, 'tall')}
    ${summaryHtml(v.summary, v.ex)}
    <p class="kv">Quick on-phone check: angles are from one camera, so treat them as estimates. For a full form check, share the clip to your coach chat.</p>
    <div class="row"><button class="btn primary" id="sh">Share or save</button><button class="btn" id="again">Record another</button></div>`);
  const pl = $('#sheet .player'); attachReplay(pl.querySelector('video'), pl.querySelector('canvas'), v.summary?.log);
  $('#sh').addEventListener('click', () => shareVideo(v));
  $('#again').addEventListener('click', () => { closeSheet(); openRecorder(v.ex); });
  if (state.tab === 'videos') renderVideos();
}

/* ---------- Fallback: camera app / Photos, analysed after ---------- */
function pickFile(camera) {
  const f = $('#file-cap');
  if (camera) f.setAttribute('capture', 'environment'); else f.removeAttribute('capture');
  f.value = ''; f.click();
}
async function onFilePicked(e) {
  const file = e.target.files?.[0]; if (!file) return;
  let ex = pendingEx;
  if (!ex) { ex = await chooseExercise(); if (!ex) return; }
  toastSheet('Analysing your set…', '<span id="prog">Loading pose tracker…</span>', '');
  let summary = null;
  try { summary = await analyseFile(file, EXERCISES[ex].track, (t) => { const p = $('#prog'); if (p) p.textContent = t; }); }
  catch (err) { console.warn(err); }
  const id = await saveVideo(ex, file, file.type, summary);
  closeSheet(); showResult(id);
}
function chooseExercise() {
  return new Promise((res) => {
    sheet(`<div class="sheet-head"><h2>Which exercise?</h2><button class="btn small" data-close>Cancel</button></div>
      <div class="form">${Object.entries(EXERCISES).map(([k, x]) => `<button class="btn" data-pick="${k}">${esc(x.name)}</button>`).join('')}</div>`, () => res(null));
    document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.pick; closeSheet(true); res(k); }));
  });
}
async function analyseFile(file, track, onProg) {
  const pl = await loadPose(onProg);
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(file);
  await new Promise((r, j) => { v.onloadeddata = r; v.onerror = j; });
  const an = new Analyzer(track);
  const fps = 15, dur = v.duration;
  for (let t = 0, i = 0; t < dur; t += 1 / fps, i++) {
    v.currentTime = t; await new Promise((r) => (v.onseeked = r));
    const res = detect(pl, v);
    an.frame(res.landmarks?.[0], res.worldLandmarks?.[0], t * 1000, v.videoWidth, v.videoHeight);
    if (i % 15 === 0) onProg(`Analysing… ${Math.round((t / dur) * 100)}%`);
  }
  URL.revokeObjectURL(v.src);
  return an.summary();
}


/* ---------- Setup (first run, or redo from Settings) ---------- */
const STEPS = [
  { title: 'About you', sub: 'Used to set your plan and daily targets. Stays on this phone.', fields: [
    { k: 'name', label: 'First name (optional)', type: 'text' },
    { k: 'age', label: 'Age', type: 'num', unit: 'years', req: true, min: 16, max: 90 },
    { k: 'sex', label: 'Sex (for the calorie estimate)', type: 'pick', opts: [['male', 'Male'], ['female', 'Female']], req: true },
    { k: 'height', label: 'Height', type: 'num', unit: 'cm', req: true, min: 120, max: 230 },
    { k: 'weight', label: 'Weight today', type: 'num', unit: 'kg', req: true, min: 35, max: 300 },
  ] },
  { title: 'Your goal', sub: 'Pick what matters most right now.', fields: [
    { k: 'goal', label: 'Main goal', type: 'pick', req: true, opts: [['fat', 'Lose fat'], ['strength', 'Get stronger'], ['fitness', 'General fitness']] },
    { k: 'exp', label: 'Training experience', type: 'pick', req: true, opts: [['new', 'New to it'], ['returning', 'Coming back after a break'], ['regular', 'Training regularly']] },
  ] },
  { title: 'Your training', sub: 'Be realistic: consistency beats ambition.', fields: [
    { k: 'days', label: 'Days a week', type: 'pick', req: true, opts: [[2, '2'], [3, '3'], [4, '4'], [5, '5']] },
    { k: 'minutes', label: 'Minutes per session', type: 'pick', req: true, opts: [[30, '30'], [45, '45'], [60, '60']] },
    { k: 'place', label: 'Where you train', type: 'pick', req: true, opts: [['gym', 'Full gym'], ['dumbbells', 'Home with dumbbells'], ['bodyweight', 'Bodyweight only']] },
  ] },
  { title: 'Health and safety', sub: 'So the plan goes easy where it needs to.', fields: [
    { k: 'injuries', label: 'Any pain or injury in these areas? Tick all that apply.', type: 'multi', opts: [['back', 'Lower back'], ['knee', 'Knees'], ['shoulder', 'Shoulders']] },
    { k: 'conditions', label: 'Do you have a heart condition, high blood pressure, diabetes, are pregnant, or take regular medication?', type: 'pick', req: true, opts: [[false, 'No'], [true, 'Yes']] },
  ] },
];
let draft = null, stepI = 0;
function renderSetup(redo) {
  draft = redo ? { ...state.profile } : (draft || { injuries: [] }); stepI = redo ? 0 : stepI;
  document.body.classList.add('setup');
  $('#title').textContent = 'Set up your plan';
  drawStep();
}
function drawStep() {
  const last = stepI === STEPS.length;
  const dots = `<div class="steps">${[...STEPS, 0].map((_, i) => `<i class="${i <= stepI ? 'on' : ''}"></i>`).join('')}</div>`;
  if (last) return drawReview(dots);
  const st = STEPS[stepI];
  view.innerHTML = `${dots}<p class="lead">${esc(st.title)}</p><p class="sub">${esc(st.sub)}</p>
    <form class="form" id="stepf" novalidate>
      ${st.fields.map((f) => {
        if (f.type === 'num' || f.type === 'text') return `<label>${esc(f.label)}<span class="field"><input name="${f.k}" ${f.type === 'num' ? 'inputmode="decimal"' : 'autocomplete="given-name"'} value="${esc(draft[f.k] ?? '')}">${f.unit ? `<span>${f.unit}</span>` : ''}</span></label>`;
        const multi = f.type === 'multi';
        return `<fieldset class="pick"><legend>${esc(f.label)}</legend><div class="row">${f.opts.map(([v, l]) => {
          const on = multi ? (draft[f.k] || []).includes(v) : draft[f.k] === v;
          return `<button type="button" class="chip ${on ? 'on' : ''}" data-k="${f.k}" data-v='${JSON.stringify(v)}' data-multi="${multi}" aria-pressed="${on}">${esc(l)}</button>`; }).join('')}</div></fieldset>`;
      }).join('')}
      <p class="err" id="err" role="alert"></p>
      <div class="row">${stepI ? '<button type="button" class="btn" id="back">Back</button>' : ''}<button class="btn primary" style="flex:1">Next</button></div>
    </form>`;
  view.querySelectorAll('.chip[data-k]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k, v = JSON.parse(b.dataset.v);
    if (b.dataset.multi === 'true') { const a = new Set(draft[k] || []); a.has(v) ? a.delete(v) : a.add(v); draft[k] = [...a]; }
    else draft[k] = v;
    readInputs(); drawStep();
  }));
  $('#back')?.addEventListener('click', () => { readInputs(); stepI--; drawStep(); });
  $('#stepf').addEventListener('submit', (e) => {
    e.preventDefault(); readInputs();
    const miss = st.fields.find((f) => f.req && (draft[f.k] == null || draft[f.k] === '' || (f.type === 'num' && !(draft[f.k] >= f.min && draft[f.k] <= f.max))));
    if (miss) { $('#err').textContent = `Please check: ${miss.label}.`; return; }
    stepI++; drawStep(); scrollTo(0, 0);
  });
}
function readInputs() {
  view.querySelectorAll('#stepf input').forEach((i) => { draft[i.name] = i.inputMode === 'decimal' ? num(i.value) : i.value.trim(); });
}
function drawReview(dots) {
  const p = draft, plan = buildPlan(p), t = plan.targets, doc = needsDoctor(p);
  view.innerHTML = `${dots}<p class="lead">${p.name ? esc(p.name) + ', here' : 'Here'}'s your plan</p>
    <p class="sub">${esc(plan.name)} · ${Object.keys(plan.days).length} sessions a week</p>
    ${doc ? `<div class="warnbox"><b>Check with your doctor first</b><br>${p.age >= 45 ? 'Because you\'re 45 or over' : ''}${p.age >= 45 && (p.injuries?.length || p.conditions) ? ', and ' : ''}${p.injuries?.length ? 'because of the pain you mentioned' : ''}${p.injuries?.length && p.conditions ? ' and ' : ''}${p.conditions ? 'because of your health condition' : ''}, please get the all-clear from your doctor or physio before you start.</div>` : ''}
    ${Object.values(plan.days).map((d) => `<div class="note"><b>${esc(d.title)}:</b> ${d.items.map((i) => esc(EXERCISES[i.id].name)).join(', ')}${d.finisher ? '. ' + esc(d.finisher) : ''}</div>`).join('')}
    ${t ? `<div class="stats"><div class="stat"><div class="l">Daily calories</div><div class="v">${t.kcal.toLocaleString()}</div><div class="d">about</div></div>
      <div class="stat"><div class="l">Daily protein</div><div class="v">${t.protein} g</div><div class="d">spread over 3 to 4 meals</div></div></div>
      ${p.goal === 'fat' ? `<p class="kv">First goal: ${r1(t.goal10)} kg (10% down), at 0.5 to 1% of your weight a week.</p>` : ''}` : ''}
    <form class="form" id="agree">
      <label class="check"><input type="checkbox" name="ok" required> <span>I understand this is general fitness guidance, not medical advice${doc ? ', and I have my doctor\'s all-clear (or will get it before training)' : ''}. I'll stop any move that causes sharp or spreading pain.</span></label>
      ${sync.enabled() ? `<label class="check"><input type="checkbox" name="share" ${p.consentSync ? 'checked' : ''}> <span>Back up my name, setup answers (including the health answers above), workouts, weigh-ins and notes to my coach's Google Sheet, so my coach can follow my progress and I don't lose my data. Optional. You can turn it off any time in Settings. Videos stay on this phone.</span></label>` : ''}
      <p class="err" id="err" role="alert"></p>
      <div class="row"><button type="button" class="btn" id="back">Back</button><button class="btn primary" style="flex:1">Start my plan</button></div>
    </form>`;
  $('#back').addEventListener('click', () => { stepI--; drawStep(); });
  $('#agree').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!e.target.ok.checked) { $('#err').textContent = 'Please tick the box to continue.'; return; }
    state.profile = { ...draft, agreedAt: Date.now(), consentSync: e.target.share?.checked ? (draft.consentSync || Date.now()) : null };
    await db.put('kv', state.profile, 'profile');
    sync.setProfile(state.profile); if (state.profile.consentSync) backfill();
    PROGRAM = state.plan = buildPlan(state.profile);
    if (!state.settings.startWeight) { state.settings = { ...state.settings, startWeight: state.profile.weight, startDate: ymd() }; await db.put('kv', state.settings, 'settings'); }
    draft = null; stepI = 0; state.day = null; document.body.classList.remove('setup');
    go('today');
  });
}

// Send everything already on the phone (first time someone turns backup on)
async function backfill() {
  sync.person(state.profile);
  for (const s of await db.all('sessions').catch(() => [])) if (sessionDone(s)) await sync.session(s, PROGRAM?.days[s.day]?.title);
  for (const b of await db.all('body').catch(() => [])) await sync.body(b);
  for (const x of await db.all('kv').catch(() => [])) { if (x?.kind === 'day') await sync.day(x); if (x?.kind === 'week') await sync.week(x); }
}

/* ---------- Settings ---------- */
function openSettings() {
  const s = state.settings;
  sheet(`<div class="sheet-head"><h2>Settings</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="setf">
      <label>Start weight<span class="field"><input name="startWeight" inputmode="decimal" value="${esc(s.startWeight ?? '')}"><span>kg</span></span></label>
      <label>Start date<span class="field"><input name="startDate" type="date" value="${esc(s.startDate ?? '')}"></span></label>
      <button class="btn primary wide">Save</button>
    </form>
    <h2>Your plan</h2>
    ${state.profile ? `<p class="kv">${esc(state.plan.name)} · age ${esc(state.profile.age)} · ${esc(state.profile.height)} cm · goal: ${esc({ fat: 'lose fat', strength: 'get stronger', fitness: 'general fitness' }[state.profile.goal])}${state.profile.injuries?.length ? ' · easy on ' + esc(state.profile.injuries.join(', ')) : ''}</p>` : ''}
    <button class="btn wide" id="redo">Redo setup questions</button>
    ${sync.enabled() && state.profile ? `<h2>Coach backup</h2>
      <label class="check"><input type="checkbox" id="syncon" ${state.profile.consentSync ? 'checked' : ''}> <span>Back up my profile, workouts, weigh-ins and notes to my coach's Google Sheet</span></label>
      <p class="kv" id="syncst"></p>` : ''}
    <h2>Your data</h2>
    <p class="kv">Everything (logs, sessions and videos) is stored only on this phone, in this browser. Nothing is uploaded. Back it up now and then.</p>
    <div class="row"><button class="btn" id="exp">Back up logs</button><label class="btn">Restore<input type="file" id="imp" accept="application/json" hidden></label></div>
    <p class="kv" id="usage"></p><p class="kv">Personal Coach version ${APP_VERSION}</p>`);
  $('#redo').addEventListener('click', () => { closeSheet(); renderSetup(true); });
  const syncSt = async () => { const el = $('#syncst'); if (!el) return; const n = await sync.pending(), last = await db.get('kv', 'lastSync').catch(() => null);
    el.textContent = !state.profile.consentSync ? 'Off. Nothing is sent.' : n ? `${n} change${n > 1 ? 's' : ''} waiting to send${navigator.onLine ? '' : ' (offline)'}.` : last ? 'Up to date. Last sent ' + new Date(last).toLocaleString() + '.' : 'On.'; };
  syncSt();
  $('#syncon')?.addEventListener('change', async (e) => {
    state.profile = { ...state.profile, consentSync: e.target.checked ? Date.now() : null };
    await db.put('kv', state.profile, 'profile'); sync.setProfile(state.profile);
    if (e.target.checked) { await backfill(); sync.flush(); }
    syncSt();
  });
  navigator.storage?.estimate?.().then((e) => { const u = $('#usage'); if (u) u.textContent = `Using ${r1(e.usage / 1e6)} MB on this phone.`; });
  $('#setf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    state.settings = { ...s, startWeight: num(f.startWeight.value), startDate: f.startDate.value };
    await db.put('kv', state.settings, 'settings'); closeSheet(); go(state.tab);
  });
  $('#exp').addEventListener('click', async () => {
    const data = { app: 'repcoach', v: 1, at: new Date().toISOString(), settings: state.settings, profile: state.profile, body: await db.all('body'), sessions: await db.all('sessions') };
    const file = new File([JSON.stringify(data, null, 1)], `repcoach-backup-${ymd()}.json`, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove();
  });
  $('#imp').addEventListener('change', async (e) => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (d.app !== 'repcoach') throw new Error('Not a backup file');
      for (const r of d.body || []) await db.put('body', r);
      for (const r of d.sessions || []) await db.put('sessions', r);
      if (d.settings) { state.settings = d.settings; await db.put('kv', d.settings, 'settings'); }
      if (d.profile) { state.profile = d.profile; await db.put('kv', d.profile, 'profile'); PROGRAM = state.plan = buildPlan(d.profile); document.body.classList.remove('setup'); }
      closeSheet(); go(state.tab);
    } catch (err) { $('#usage').textContent = 'Could not restore: ' + err.message; }
  });
}

/* ---------- sheet helper ---------- */
let onSheetClose = null;
function sheet(html, onClose) {
  const d = $('#sheet'); $('#sheet-body').innerHTML = html; onSheetClose = onClose || null;
  d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet()));
  if (!d.open) d.showModal();
}
function closeSheet(silent) {
  const d = $('#sheet'); d.querySelectorAll('video').forEach((v) => v.pause());
  if (d.open) d.close();
  if (!silent) onSheetClose?.(); onSheetClose = null;
}
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
function toastSheet(title, body, actions) {
  sheet(`<div class="sheet-head"><h2>${esc(title)}</h2></div><p>${body}</p>${actions}`);
}

$('#rec-close').addEventListener('click', closeRecorder);
$('#rec-go').addEventListener('click', toggleRecord);
$('#rec-flip').addEventListener('click', flipCam);
$('#rec-hud').addEventListener('click', () => { rec.hud = !rec.hud; $('#rec').classList.toggle('hud-off', !rec.hud); $('#rec-hud').textContent = rec.hud ? 'Data on' : 'Data off'; });

boot();
