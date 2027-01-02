import { EXERCISES, buildPlan, canAddSet, buildQuick, quickFits, quickDose, moveMinutes, restSecs, SHORT_REST, needsDoctor, STEP, META, isTough, swapOptions, worked, areasOf, goalsOf, goalKinds, gearOf, tapPlace } from './plan.js';
import { withLevel, levelCap, levelKg, levelChanges, LEVEL_NAME } from './levels.js';
import { sig, nameFor, makeFav, itemsFromLog, repeatFav, byUse } from './favs.js';
import { bodyMap, AREAS, QUICK_AREAS, areaNames } from './bodymap.js';
import { calories, extraText } from './calories.js';
import { askWorn, wornCard, wornText } from './worn.js';
import * as db from './db.js';
import { yearSummary, areaMonths, fortnights, weighInDue, weightProjection, areasIn, level, shift, SORE } from './yearmap.js';
import { restMap, restingIn, lastDay } from './resting.js';
import * as sync from './sync.js';
import * as account from './account.js';
import * as push from './push.js'; import * as liveCh from './live.js';
import * as fun from './fun.js';
import * as br from './breaks.js';
import * as rest from './rest.js';
import { guideSteps, guideMins, play } from './guide.js';
import * as rem from './remind.js';
import * as upd from './update.js';
import * as bud from './buddy.js';
import * as tog from './together.js';
import * as rcp from './recipes.js';
import * as dia from './diary.js';
import * as safe from './safety.js';
import { newBests, allBests } from './bests.js';
import { numField, pickField, revealField, noteField, pinPad, bindHold } from './tap.js';
import * as voice from './voice.js';
import { gearHtml } from './gear.js';
import { recoveryHtml, RECOVERY_SAY } from './recovery.js';
import * as cha from './challenge.js';
import { onMyDay, dayName } from './today.js';
import { unit, setUnit, wt, shown, toKg, liftStep, bodyStep, nextLift, guessUnit, tallUnit, setTallUnit, guessTall, shownTall, height, shownWaist, waist, waistUnit, toCm, keep } from './units.js';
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
// A weight to enter. Give it kg; it shows the person's unit. Read it back with toKg(input.value).
function weightField({ val, min, max, lo, hi, start, base, step, by, ...rest }) {
  const s = (kg) => (kg == null || kg === '' ? undefined : shown(kg));
  return numField({ ...rest, unit: unit(), step: step ?? 0.5, by, val: s(val), min: s(min), max: s(max), lo: s(lo), hi: s(hi), start: s(start), base: s(base) });
}
// Height the same way: give it cm, read it back with toCm. The limits round inwards, so the ends of the slider are always accepted.
function heightField({ val, min, max, lo, hi, start, ...rest }) {
  const ft = tallUnit() === 'ft', s = (cm, f) => (ft ? f(cm / 2.54) : cm);
  return numField({ ...rest, unit: tallUnit(), step: 1, val: shownTall(val), min: s(min, Math.ceil), max: s(max, Math.floor), lo: s(lo, Math.ceil), hi: s(hi, Math.floor), start: s(start, Math.round) });
}
const KG_LB = [['kg', 'kg', 'Kilograms'], ['lb', 'lb', 'Pounds']], CM_FT = [['cm', 'cm', 'Centimetres'], ['ft', 'ft', 'Feet and inches']];
const view = $('#view');
export const APP_VERSION = '121';

const state = { tab: 'today', day: null, open: null, settings: {}, session: null, profile: null, plan: null, locked: {} };
let PROGRAM = null;
// 4-week blocks from the start date: exercises rotate at each new block
function blockInfo() {
  const s = state.settings?.startDate; if (!s) return { block: 0, week: 1, daysLeft: 28 };
  const days = Math.max(0, Math.floor((parseYmd(ymd()) - parseYmd(s)) / 864e5));
  return { block: Math.floor(days / 28), week: Math.floor((days % 28) / 7) + 1, daysLeft: 28 - (days % 28), weeks: Math.floor(days / 7) };
}
// Joined a friend's group with just a name: no body, goal or health answers yet, so the app plans no workouts for them
const noPlan = () => !!state.profile?.lite;
const NO_PLAN = { name: 'No plan yet', days: {}, schedule: {}, targets: null };
const ownCoach = () => !!state.settings?.ownCoach || noPlan();
const homeToday = () => state.settings?.homeDay === ymd() && !['bodyweight', 'bands'].includes(state.profile?.place) && state.profile?.exp !== 'starting';
// What gym people have at home is remembered; people who train at home use this switch for a day without their gear
const homePlace = () => (state.profile?.place === 'gym' && state.settings?.homeGear) || 'bodyweight';
// A change made in the middle of a workout starts with the next one: until then the plan is built from the old choices.
// Health answers and swapped moves are never held back.
const HOLD = ['exp', 'days', 'minutes', 'place', 'focus', 'goal', 'goals', 'wants', 'target', 'swaps'];
const held = (p) => { const h = state.settings?.hold; return h?.date === ymd() ? { ...p, ...h.keep, swaps: { ...h.keep.swaps, ...p.swaps } } : p; };
// Signed up with only a goal: the plan is a preview until the questions before the first workout are answered
const isDraft = () => !!state.profile?.draft;
const makePlan = (p) => p.lite ? NO_PLAN : buildPlan(homeToday() ? { ...held(p), place: homePlace() } : held(p), { block: blockInfo().block, week: blockInfo().weeks || 0 });
function blockChanges(from, to) {
  const out = [];
  for (const k of Object.keys(to.days)) to.days[k].items.forEach((it, i) => { const was = from.days[k]?.items[i]?.id; if (was && was !== it.id) out.push([k, was, it.id]); });
  return out;
}

/* ---------- boot ---------- */
async function boot() {
  try { state.settings = (await db.get('kv', 'settings')) || {}; } catch { state.settings = {}; }
  // kg or pounds: from where the phone is the first time, then whatever the person picks
  if (!state.settings.unit) { state.settings.unit = guessUnit(); db.put('kv', state.settings, 'settings').catch(() => {}); }
  setUnit(state.settings.unit); setTallUnit(state.settings.tall || guessTall()); cha.setFarUnit(state.settings.far || cha.guessFar());
  try { state.profile = (await db.get('kv', 'profile')) || null; } catch { state.profile = null; }
  if (state.profile) PROGRAM = state.plan = makePlan(state.profile);
  const syncReady = sync.init(state.profile);
  db.get('kv', 'unread').then((u) => { if (u?.groups && !unreadAt) { unread = u.groups; paintUnread(); push.showUnread(unread); } }).catch(() => {}); syncReady.then(() => refreshUnread(true)).then(() => push.keepFresh()).catch(() => {});
  syncReady.then(() => rem.send(state.settings)).catch(() => {});
  dia.onChange(() => { if (state.tab === 'history' && !$('#sheet').open && !document.activeElement?.matches?.('textarea,input')) renderHistory(); });
  syncReady.then(() => dia.start()).catch(() => {});
  // being in a group shares active days (fixes phones where the old sharing flag was lost); share past days once
  syncReady.then(async () => {
    if (!state.profile || !(await myGroups()).length) return;
    sync.setInGroups(true);
    if (!(await db.get('kv', 'daysShared26').catch(() => null))) { await shareActiveDays(); await db.put('kv', 1, 'daysShared26'); }
  }).catch(() => {});
  const quiet = new Set(['syncq', 'lastSync', 'lastBackup', 'board', 'blockSeen', 'health', 'account', 'device', 'push', 'pushKey', 'pushAsked', 'breaksSent', 'inbox', 'remindOk', 'remindAt', 'remindSent', 'remindInfo', 'remindAsked', 'visits', 'asks']);
  db.onWrite((store, key) => { if (store !== 'videos' && !quiet.has(key) && !/^(gboard|recipes?|dayShared|chat|chatSeen):|^unread$/.test(String(key))) account.scheduleBackup(); });
  account.backup().catch(() => {});
  db.persist();
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab === 'friends') Object.assign(fr, { group: null, list: false }); go(b.dataset.tab); }));
  $('#subnav').addEventListener('click', (e) => { const b = e.target.closest('[data-me]'); if (b) go(b.dataset.me); });
  $('#btn-settings').addEventListener('click', openSettings);
  rest.init(() => { if ($('#sheet').open || document.body.classList.contains('setup')) return; if (state.tab !== 'today') go('today'); todayDone?.then(() => view.querySelector('.ex-head[aria-expanded="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); });
  $('#file-cap').addEventListener('change', onFilePicked);
  upd.init({
    mine: APP_VERSION,
    busy: () => $('#sheet').open || rec.stream || training() || document.body.matches('.setup,.resting') || !!document.activeElement?.matches?.('textarea,select,input:not([type=checkbox],[type=radio],[type=range],[type=file])'),
    leave: () => { if (state.tab === 'friends' && fr.group) history.replaceState(null, '', '#group=' + fr.group); }, // back to the same group
  });
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'pushed') { if (e.data.kind === 'chat') refreshUnread(true); else refreshInbox(true); }
    if (e.data?.type === 'open') openFromNotification(e.data.to);
  });
  $('#ver').textContent = 'v' + APP_VERSION;
  const join = new URLSearchParams(location.search).get('join');
  if (join) {
    // the part after # is the group's name, for the welcome screen; it never reaches a server
    let to = ''; try { to = decodeURIComponent(location.hash.match(/^#to=(.+)/)?.[1] || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40); } catch { /* cut-off link */ }
    try { localStorage.setItem('pendingTo', to); } catch { /* none */ }
    state.pendingJoin = join.trim().toLowerCase().slice(0, 20); history.replaceState(null, '', location.pathname + '#friends');
  }
  try { if (state.pendingJoin) localStorage.setItem('pendingJoin', state.pendingJoin); else state.pendingJoin = localStorage.getItem('pendingJoin') || null; } catch { /* none */ }
  if (!state.profile) return renderSetup();
  if (state.pendingJoin) return go('friends');
  if (/^#((chat|group)=|workout$)/.test(location.hash)) return openFromNotification(location.hash.slice(1));
  go(location.hash.slice(1) || 'today');
}
// A tapped notification: "chat=<group>", "group=<group>", "workout" (a reminder) or "today"
async function openFromNotification(to) {
  if (!state.profile || document.body.classList.contains('setup')) return;
  const [what, id] = String(to).split('='), g = id && (await myGroups()).find((x) => x.id === id);
  if (rec.stream) return; // never interrupt a recording
  if ($('#sheet').open) closeSheet(true);
  if (what === 'workout') return openWorkout();
  if (!g) return go('today');
  Object.assign(fr, { group: g.id, list: false, news: false, ppl: false }); go('friends');
  if (what === 'chat') chatSheet(g, () => { if (state.tab === 'friends') renderFriends(); });
}
// any unexpected error while setting up is shown on screen instead of failing silently
const showSetupError = (m) => { if (document.body.classList.contains('setup') && $('#err')) $('#err').textContent = `Something went wrong: ${m}. Please reload the page and try again.`; };
window.addEventListener('error', (e) => showSetupError(e.message || 'error'));
window.addEventListener('unhandledrejection', (e) => showSetupError(e.reason?.message || String(e.reason || 'error')));
// the logo and the page title take you home (Today) from any screen
document.addEventListener('click', (e) => { if (e.target.closest('#btn-home, #title') && state.profile) { if ($('#sheet').open) closeSheet(true); go('today'); } });
const ME_TABS = [['history', 'History'], ['progress', 'Progress'], ['library', 'Exercises'], ['gear', 'Gear']];
function go(tab) {
  if (!state.profile) return renderSetup();
  document.body.classList.remove('setup'); // the logo also leaves a half-done setup
  if (tab === 'videos') { lib.mode = 'vid'; tab = 'library'; }
  if (tab === 'me') tab = state.meTab || 'history';
  if (!['today', 'history', 'progress', 'friends', 'library', 'gear'].includes(tab)) tab = 'today';
  state.tab = tab; view.classList.remove('wn-busy');
  // three tabs: Today, Together (groups) and Me (History, Progress, Exercises and Gear behind small switches)
  const me = ME_TABS.some(([k]) => k === tab);
  if (me) state.meTab = tab;
  history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === (me ? 'me' : tab)));
  $('#title').textContent = me ? 'Me' : { today: 'Today', friends: 'Together' }[tab];
  const sub = $('#subnav');
  sub.hidden = !me;
  sub.innerHTML = me ? ME_TABS.map(([k, label]) => `<button class="${k === tab ? 'on' : ''}" data-me="${k}" aria-pressed="${k === tab}">${label}</button>`).join('') : '';
  ({ today: renderToday, history: renderHistory, progress: renderProgress, friends: renderFriends, library: renderLibrary, gear: renderGear })[tab]();
  refreshUnread();
  scrollTo(0, 0);
}

/* ---------- Today ---------- */
// A finished plan day is locked until the week starts again on Monday, like the ring and the streak
const RESET = parseYmd('2024-01-01').toLocaleDateString(undefined, { weekday: 'long' }); // "Monday" in the phone's language
async function loadLocks() {
  const from = weekKey(ymd()); state.locked = {};
  for (const s of await db.all('sessions').catch(() => [])) if (!s.quick && s.pain != null && s.date >= from && s.date <= ymd() && PROGRAM.days[s.day]) state.locked[s.day] = s.date;
}
// The plan day for a date: the scheduled one, or the first open one if that is already done this week
function planDay(d = new Date()) {
  const k = PROGRAM.schedule[d.getDay()], locked = weekKey(ymd(d)) === weekKey(ymd()) ? state.locked : {};
  return !k || !locked[k] ? k : Object.keys(PROGRAM.days).find((x) => !locked[x]);
}
const doneToday = () => Object.keys(state.locked).find((k) => state.locked[k] === ymd());
const autoDay = () => (doneToday() ? null : planDay()) || 'rest'; // one plan workout a day is enough to suggest
let night = false; // set by setTheme; the demos have a day and a night copy
const demoImg = (id) => `<img src="demos/${night ? 'dark/' : ''}${id}.svg" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'Demo coming soon'}))">`;
const dose = (it) => `${it.sets} × ${it.reps}${it.unit === 'reps' ? '' : ' ' + it.unit}${it.each ? ' each' : ''}`;

// Today's plan days plus the quick workout, if one was built today
const baseDay = (k) => (k === 'quick' ? state.quick : PROGRAM.days[k]);
// The day as this person does it: the plan, made harder or easier the way they chose
function dayOf(k) {
  const d = baseDay(k); if (!d) return d;
  const s = state.session?.day === k && state.session.date === ymd() ? state.session : null;
  return withLevel(d, state.profile, s ? s.level || 0 : usualLevel(k), { hold: s?.hold, plain: s?.plain, ready: (it, id) => !s?.plain?.includes(it.id) && toughReady(it, id), hasKg: (id) => !bwOnly(id) && topKg(lastTime(id)) > 0,
    light: d.rest || [], place: k === 'quick' ? d.place : homeToday() ? homePlace() : state.profile.place });
}
// Ready for the tougher version of a move? Someone who trains regularly can try it; others first finish every set of the easier one.
// After "Use the easier move", or a try with less than half the reps, it's left alone for 4 weeks.
function toughReady(it, id) {
  const p = state.profile, l = lastTime(it.id), t = lastTime(id), full = (x, reps) => x.sets.every((s) => s.done && (num(s.reps) || 0) >= reps);
  if ((pastCache?.ss || []).some((s) => s.date > daysAgo(28) && s.plain?.includes(it.id))) return false;
  if (t && t.date > daysAgo(28)) return full(t, quickDose(id).reps / 2);
  return l ? full(l, it.reps) : p.exp === 'regular' && !(p.age >= 45);
}
const levelLimit = () => levelCap(state.profile, { pain: (pastCache?.ss || []).find((s) => s.pain != null && s.date > daysAgo(14))?.pain || 0, today: ymd() });
const usualLevel = (k) => (k === 'quick' && state.quick?.mins <= 10 ? 0 : Math.min(state.profile?.level || 0, levelLimit().max));
const quickId = () => ymd() + '-quick';
const isEasy = (q) => q.easy ?? q.title === 'Easy 10 minutes'; // the easy way back after a break (older ones carry no flag)
async function loadSession(day) {
  const id = ymd() + '-' + day;
  state.session = (await db.get('sessions', id).catch(() => null)) || { id, date: ymd(), day, log: {}, pain: null, notes: '' };
  if (state.session.pain == null && state.session.level == null && baseDay(day)) state.session.level = usualLevel(day);
}
const sessionTitle = (s) => (s.quick ? `${s.quick.title}: ${areaNames(s.quick.areas).toLowerCase()}` : PROGRAM?.days[s.day]?.title);
// In the middle of a workout: a move was opened or a set was logged in the last 45 minutes, and it isn't finished
let trainAt = 0;
const training = () => Date.now() - trainAt < 45 * 60e3;
// did: the level and number of sets each move was done at, so the next suggestion compares like with like
const saveSession = () => { const s = state.session; trainAt = s.pain == null ? Date.now() : 0; if (baseDay(s.day)) for (const it of dayOf(s.day).items) if (s.log[it.id]) (s.did ??= {})[it.id] = [it.lvl || 0, it.sets]; sync.session(Object.assign({}, s, { __done: sessionDone(s) }), sessionTitle(s)); return db.put('sessions', s).catch(() => {}); };

// The app was left open overnight: show the new day (and on Monday, the open days)
function newDay() {
  if (state.drawn && state.drawn !== ymd() && state.tab === 'today' && !$('#sheet').open && !rec.stream && !document.body.classList.contains('setup')) { state.day = state.open = pastCache = null; renderToday(); }
}
// Redraws Home. at.ex = the exercise that was tapped and at.y = where it was on screen, so it stays under the thumb.
// at.keep = a redraw nobody asked for (news from a group): what is being read stays where it is.
let todayRun = 0, todayDone = null;
function renderToday(at = {}) { if (at.keep && view.classList.contains('wn-busy')) return todayDone; todayDone = drawToday(++todayRun, at); return todayDone; }
function paintToday(html, at) {
  const rows = ['.day-pick', '.quick-row'].map((q) => [q, view.querySelector(q)?.scrollLeft]), pics = {};
  // pictures that are already loaded are used again, so they don't blink
  view.querySelectorAll('.ex-thumb img, .demo img').forEach((i) => { if (i.complete && i.naturalWidth) (pics[i.getAttribute('src')] ??= []).push(i); });
  if (at.keep && scrollY > 0) { const h = $('.top').offsetHeight, b = [...view.querySelectorAll('.ex-head')].find((x) => x.getBoundingClientRect().bottom > h); if (b) at = { ex: b.dataset.id, y: b.getBoundingClientRect().top }; }
  view.innerHTML = html; view.classList.remove('wn-busy');
  view.querySelectorAll('.ex-thumb img, .demo img').forEach((i) => { const was = pics[i.getAttribute('src')]?.shift(); if (was) i.replaceWith(was); });
  for (const [q, x] of rows) if (x && view.querySelector(q)) view.querySelector(q).scrollLeft = x;
  const row = view.querySelector('.day-pick'), on = row?.querySelector('.chip.on');
  if (on) { const a = row.getBoundingClientRect(), b = on.getBoundingClientRect(); if (b.left < a.left) row.scrollLeft += b.left - a.left - 16; else if (b.right > a.right) row.scrollLeft += b.right - a.right + 16; }
  const ex = at.ex && [...view.querySelectorAll('.ex-head')].find((x) => x.dataset.id === at.ex);
  if (ex) scrollBy(0, ex.getBoundingClientRect().top - at.y);
}
async function drawToday(run, at) {
  state.drawn = ymd(); if (state.settings.hold && state.settings.hold.date !== ymd()) await dropHold();
  if (!pastCache) await loadPast();
  if (state.profile && PROGRAM && (PROGRAM.block !== blockInfo().block || (PROGRAM.beginner && PROGRAM.week !== blockInfo().weeks))) PROGRAM = state.plan = makePlan(state.profile);
  const qs = await db.get('sessions', quickId()).catch(() => null);
  await loadLocks();
  state.quick = qs?.quick || null; state.quickDone = !!qs && qs.pain != null;
  state.day ??= state.quick && !state.quickDone ? 'quick' : autoDay();
  if (state.day === 'quick' && !state.quick) state.day = autoDay();
  if (!dayOf(state.day) || state.locked[state.day]) state.day = autoDay();
  const day = state.day;
  await loadSession(day);
  // on a day with no planned workout the big button offers the quick workout, so the small one isn't needed
  const mood = await homeMood(), heroOffers = !PROGRAM.days[autoDay()] && !mood.st.today && !mood.back;
  const chips = (state.quick || heroOffers ? '' : '<button class="chip ghost" data-quick>⚡ Quick</button>') + [...(state.quick ? [['quick', state.quick.name ? `♥ ${esc(state.quick.name)}` : '⚡ Quick workout']] : []), ...Object.entries(PROGRAM.days).map(([k, d]) => [k, d.title])]
    .map(([k, l]) => state.locked[k] ? `<button class="chip locked" data-locked="${esc(l)}" aria-disabled="true" aria-label="${esc(l)}, done. Opens again on ${esc(RESET)}">✓ ${l} <span aria-hidden="true">🔒</span></button>` : `<button class="chip ${k === day ? 'on' : ''}" data-day="${k}">${l}${k === autoDay() ? ' · today' : ''}</button>`).join('')
    // the favourites used last, one tap away; one quick workout or favourite a day
    + (state.quickDone ? '' : byUse(favs()).filter((f) => f.id !== state.quick?.fav).slice(0, 3).map((f) => `<button class="chip" data-fav="${esc(f.id)}">♥ ${esc(f.name)}</button>`).join(''));
  const d = dayOf(day);
  let body;
  if (isDraft()) body = previewHtml();
  else if (day === 'quick' && d) body = quickHtml(d);
  else if (d) {
    body = `<div class="lead-row"><p class="lead">${esc(d.title)}</p>${heartHtml()}</div>
      <p class="sub">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(PROGRAM.name)}${PROGRAM.beginner ? '' : ` · block ${blockInfo().block + 1}, week ${blockInfo().week} of 4`}</p>
      ${dayMapHtml(d)}
      ${levelHtml()}
      ${await blockNote()}
      ${guideCard('warm', d)}
      ${d.items.map(exCard).join('')}
      ${d.finisher ? `<div class="note"><b>Then:</b> ${esc(d.finisher)}</div>` : ''}
      ${guideCard('cool', d)}
      <div class="note">${esc(PROGRAM.note)}<br><button class="linkish" data-myplan>Change my plan</button></div>
      <button class="btn primary wide" id="finish">Finish session</button>`;
  } else if (doneToday() || Object.keys(PROGRAM.days).every((k) => state.locked[k])) body = lockedHtml();
  else body = `<p class="lead">Rest day</p><p class="sub">${esc(PROGRAM.restDay)}</p>`;
  const homeBtn = isDraft() || PROGRAM.beginner || ['bodyweight', 'bands'].includes(state.profile.place) || !PROGRAM.days[state.day] ? ''
    : homeSwitchHtml();
  const restCard = isDraft() || mood.brk || mood.back || PROGRAM.days[day] || day === 'quick' ? '' : await restCardHtml();
  const plan = noPlan() ? await starterHtml() : ownCoach() ? `<div class="note own"><p><b>🏋️ You do your own workouts.</b> Log each one here so it counts for your week, your streak and your groups.</p>
      <div class="row"><button class="btn primary small" data-pt>Log a workout</button><button class="btn small" data-quick>⚡ Build me one</button><button class="btn small" id="own-off">Show the app's workouts</button></div></div>${day === 'quick' ? body : ''}`
    : isDraft() ? '' : `<div class="day-pick">${chips}</div>${homeBtn}`;
  const buddies = mood.brk ? '' : await buddyNotes(['live'], mood.st.days), buddyNews = mood.brk ? '' : await buddyNotes(['invite', 'result'], mood.st.days);
  const remindCard = isDraft() ? '' : await remindNote(mood), ask = await askCard(mood, remindCard);
  const html = `${await staleNote()}${await renameNote()}${askHtml((await db.get('kv', 'inbox').catch(() => null))?.asks)}${buddyNews}${await heroHtml(mood, mood.brk || mood.back ? '' : await goalRowHtml())}${remindCard}${ask}${mood.brk ? (await inboxNote(true)) + (await chatNote()) : ownCoach() ? buddies + (await inboxNote(true)) + (await chatNote()) + plan + restCard : plan + buddies + (await inboxNote(true)) + (await chatNote()) + body + restCard}`;
  if (run !== todayRun) return todayDone; // a newer redraw is on its way
  if (state.tab !== 'today' || document.body.classList.contains('setup')) return; // another screen was opened meanwhile
  paintToday(html, at);
  wornDraw = askWornToday();
  view.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () => ptSheet()));
  $('#own-off')?.addEventListener('click', () => setOwnCoach(false));
  bindStarter(); bindAskCard(); view.querySelectorAll('[data-myplan]').forEach((b) => b.addEventListener('click', myPlanSheet));
  $('#mkacc')?.addEventListener('click', () => drawCreateAccount());
  $('#goal-row')?.addEventListener('click', goalView); $('#goal-set')?.addEventListener('click', () => goalSheet()); bindRenameNote(); bindBreak(); bindRemindNote(); keepReminder().catch(() => {});
  if (!mood.brk && !mood.back && !noPlan() && !state.profile.wants && !goalsOf(state.profile).length && !(await db.get('kv', 'goalAsked').catch(() => null))) { await db.put('kv', 1, 'goalAsked'); setTimeout(() => { if (state.tab === 'today' && !$('#sheet').open) goalSheet(); }, 600); }
  $('#home-t')?.addEventListener('click', async () => {
    state.settings = { ...state.settings, homeDay: homeToday() ? null : ymd() }; await db.put('kv', state.settings, 'settings');
    PROGRAM = state.plan = makePlan(state.profile); state.open = null; renderToday();
  });
  view.querySelectorAll('.home-g [data-gear]').forEach((b) => b.addEventListener('click', async () => {
    state.settings = { ...state.settings, homeGear: tapPlace(homePlace(), b.dataset.gear) }; await db.put('kv', state.settings, 'settings');
    PROGRAM = state.plan = makePlan(state.profile); state.open = null; renderToday();
  }));
  view.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => swapSheet(planItem(b.dataset.swap))));
  $('#hero-go')?.addEventListener('click', () => startDay($('#hero-go').dataset.go));
  view.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => quickSheet()));
  bindFavs(view); $('#heart')?.addEventListener('click', () => heartTap(state.session));
  $('#q-new')?.addEventListener('click', () => makeQuick({ ...state.quick, easy: isEasy(state.quick), seed: (state.quick.seed || 0) + 1 }));
  $('#hero-photo')?.addEventListener('click', async () => photoSheet(null, { own: !(sync.enabled() && (await myGroups()).length) }));
  $('#hero-rec')?.addEventListener('click', () => recoverySheet());
  view.querySelectorAll('[data-qk]').forEach((b) => b.addEventListener('click', () => quickLog(+b.dataset.qk)));
  bindInbox(renderToday); bindBuddy();
  view.querySelectorAll('[data-readchat]').forEach((x) => x.addEventListener('click', async () => { const g = (await myGroups()).find((y) => y.id === x.dataset.readchat); if (g) chatSheet(g, () => { if (state.tab === 'today') renderToday(); }); }));
  refreshInbox();
  view.querySelectorAll('[data-locked]').forEach((b) => b.addEventListener('click', () => toast(`${b.dataset.locked} is done. It opens again on ${RESET}.`)));
  view.querySelector('[data-saw]')?.addEventListener('click', (e) => { histSel = e.target.dataset.saw; histMonth = null; go('history'); });
  view.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { state.day = b.dataset.day; state.open = null; renderToday(); }));
  view.querySelectorAll('.ex-head').forEach((b) => b.addEventListener('click', () => { const at = { ex: b.dataset.id, y: b.getBoundingClientRect().top }; state.open = state.open === b.dataset.id ? null : b.dataset.id; if (state.open) trainAt = Date.now(); renderToday(at); }));
  view.querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', () => openRecorder(b.dataset.rec)));
  view.querySelectorAll('[data-addset]').forEach((b) => b.addEventListener('click', () => { const l = setLog(b.dataset.addset); l.push({ kg: l.at(-1)?.kg ?? '', reps: '', done: false }); state.setAt = null; saveSession(); renderToday(); }));
  view.querySelectorAll('[data-exnote]').forEach((t) => t.addEventListener('change', () => { (state.session.exNotes ??= {})[t.dataset.exnote] = t.value.trim(); saveSession(); }));
  view.querySelectorAll('.setnow [data-num]').forEach((i) => i.addEventListener('change', () => { setLog(i.dataset.ex)[i.dataset.i][i.dataset.k] = setVal(i); saveSession(); }));
  view.querySelectorAll('[data-setat]').forEach((b) => b.addEventListener('click', () => { state.setAt = { id: b.dataset.ex, i: +b.dataset.setat }; renderToday(); }));
  view.querySelectorAll('[data-setdone]').forEach((b) => b.addEventListener('click', () => {
    const s = setLog(b.dataset.ex)[b.dataset.setdone]; s.done = !s.done; state.setAt = null;
    // what is on screen is what gets saved, even if nothing was changed
    if (s.done) { view.querySelectorAll('.setnow [data-num]').forEach((i) => { s[i.dataset.k] = setVal(i); }); fun.buzz(); }
    startRest(b.dataset.ex, s.done); bestCheck(b.dataset.ex, s);
    saveSession(); renderToday();
  }));
  view.querySelectorAll('[data-feel]').forEach((b) => b.addEventListener('click', () => { const f = (state.session.feel ??= {}), k = b.dataset.ex; f[k] = f[k] === b.dataset.feel ? undefined : b.dataset.feel; saveSession(); renderToday(); }));
  view.querySelectorAll('[data-lvl]').forEach((b) => b.addEventListener('click', () => setLevel(+b.dataset.lvl)));
  view.querySelectorAll('[data-easier]').forEach((b) => b.addEventListener('click', () => useEasier(planItem(b.dataset.easier))));
  $('#lvl-keep')?.addEventListener('click', keepLevel);
  $('#daymap')?.addEventListener('click', () => daySheet(dayOf(state.day)));
  view.querySelectorAll('[data-guide]').forEach((b) => b.addEventListener('click', () => guideSheet(b.dataset.guide)));
  $('#restmap')?.addEventListener('click', restSheet);
  $('#finish')?.addEventListener('click', openFinish);
  $('#stage-ok')?.addEventListener('click', async () => { await db.put('kv', Math.min(2, Math.floor((blockInfo().weeks || 0) / 2)), 'stageSeen'); renderToday(); });
  $('#blk-ok')?.addEventListener('click', async () => { await db.put('kv', blockInfo().block, 'blockSeen'); renderToday(); });
}
// Opens a day's first move that isn't done yet
function startDay(k) {
  if (gate(() => startDay(PROGRAM.days[k] ? k : nextDay(new Date())))) return;
  const log = k === state.day ? state.session.log : {}; state.day = k; const its = dayOf(k)?.items || [], it = its.find((x) => !(log[x.id] || []).some((t) => t.done)) || its[0];
  // the warm-up first, unless it's done or they're already going
  state.open = it?.id || null; trainAt = Date.now(); renderToday().then(() => (document.querySelector(state.session.guide?.warm || sessionDone(state.session) ? '.ex-head[aria-expanded="true"]' : '.gd-card') || document.querySelector('.ex-head[aria-expanded="true"]'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
// The workout for a date: the planned one, or the next open one on a day without a plan (people pick their own reminder days)
const nextDay = (d) => planDay(d) || Object.keys(PROGRAM.days).find((k) => !state.locked[k]);
async function openWorkout() {
  state.day = null; go('today'); await todayDone;
  if (state.day === 'quick') return startDay('quick');
  const k = doneToday() || ownCoach() || br.current(state.settings.breaks) ? null : nextDay(new Date()); if (k) startDay(k);
}
/* ---------- Workout reminders (remind.js): one offer on Home, and a place in Settings ---------- */
async function keepReminder(sendIt = true) {
  if (sendIt && !state.settings.remind?.on) return;
  const days = {}, week = weekKey(ymd());
  if (!ownCoach()) for (let i = 0; i < 14; i++) { const d = new Date(); d.setDate(d.getDate() + i); const same = weekKey(ymd(d)) === week, k = same ? nextDay(d) : planDay(d);
    if (k) days[ymd(d)] = `${PROGRAM.days[k].title} is ready. Tap to start.`; else if (same) days[ymd(d)] = 'You\'ve done all your workouts this week. A walk is a bonus.'; }
  await rem.keepInfo(days, noPlan() ? 'Even a 10-minute walk counts.' : ownCoach() ? 'Tap to log it when you\'re done.' : 'Your workout is ready. Tap to start.');
  if (sendIt) await rem.send(state.settings);
}
async function remindNote(mood) {
  if (state.settings.remind || mood.brk || mood.back || !mood.st.last || !(await rem.ready()) || push.blocked() || (await db.get('kv', 'remindAsked').catch(() => null))) return '';
  return `<div class="note remind"><p><b>⏰ Want a reminder on workout days?</b></p><p class="kv">Pick your days and a time. It pops up on your phone.</p>
    <div class="row"><button class="btn small primary" id="rm-yes">Pick days and time</button><button class="btn small" id="rm-no">Not now</button></div></div>`;
}
function bindRemindNote() {
  $('#rm-yes')?.addEventListener('click', () => remindSheet());
  $('#rm-no')?.addEventListener('click', async () => { await db.put('kv', 1, 'remindAsked'); $('.note.remind')?.remove(); toast('OK. You can set one any time in Settings.'); });
}
async function remindSheet(after) {
  const was = state.settings.remind, on = await rem.isOn(state.settings), plan = Object.keys(PROGRAM.schedule).map(Number);
  let days = [...(was?.days || (plan.length && !ownCoach() ? plan : [1, 3, 5]))];
  sheet(`<div class="sheet-head"><h2>Workout reminders</h2><button class="btn small" data-close>Close</button></div>
    <p>A reminder pops up on your phone, even when FitBurrow is closed. Tap it to open your workout.</p>
    <form class="form" id="rmf"><div><p class="lbl">Which days?</p><div class="rm-d" role="group" aria-label="Which days">${rem.WEEK.map((d) => `<button type="button" class="chip" data-wd="${d}" aria-label="${esc(rem.dayName(d, 'long'))}">${esc(rem.dayName(d))}</button>`).join('')}</div></div>
    <div><p class="lbl">What time?</p>${timeField(was?.time || '18:00')}</div>
    <p class="rm-s" id="rm-s" role="status"></p><p class="kv">No reminder if you've already trained that day, or while you're on a break.</p>
    <p class="err" id="rm-err" role="alert"></p><button class="btn primary big wide">${on ? 'Save' : 'Remind me'}</button>${on ? '<button type="button" class="btn wide" id="rm-off">Turn off reminders</button>' : ''}</form>`);
  const f = $('#rmf'), t = f.time, go = f.querySelector('.big'), err = $('#rm-err');
  const paint = () => { f.querySelectorAll('[data-wd]').forEach((b) => { const x = days.includes(+b.dataset.wd); b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); });
    $('#rm-s').textContent = !days.length ? 'Pick at least one day.' : t.value ? `⏰ ${rem.text({ days, time: t.value })}` : 'Pick a time.'; go.disabled = !days.length || !t.value; };
  f.querySelectorAll('[data-wd]').forEach((b) => b.addEventListener('click', () => { const d = +b.dataset.wd; days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort(); paint(); }));
  bindTime(f, paint); t.addEventListener('input', paint); paint();
  // saved on the phone only once the script has it, so the app never promises a reminder that won't come
  const save = async (r, btn, busy, done) => {
    const label = btn.textContent, turning = r.on; f.querySelectorAll('.btn').forEach((b) => { b.disabled = true; }); btn.textContent = busy; err.textContent = '';
    try {
      if (turning) { await push.allow(); await keepReminder(false); }
      await rem.send({ ...state.settings, remind: r }, true);
      state.settings = { ...state.settings, remind: r }; await db.put('kv', state.settings, 'settings'); await db.put('kv', 1, 'remindAsked');
      if (!turning && !(await push.isOn())) await push.turnOff().catch(() => {}); // nothing else needs this phone's address
      if (after) after(); else closeSheet(true);
      if (state.tab === 'today') renderToday(); toast(done);
    } catch (er) { f.querySelectorAll('.btn').forEach((b) => { b.disabled = false; }); btn.textContent = label; err.textContent = er.message.replace(/\.?$/, '.'); }
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); const r = { on: true, days, time: t.value }; save(r, go, 'Saving…', `⏰ Reminder set: ${rem.text(r)}`); });
  $('#rm-off')?.addEventListener('click', (e) => save({ on: false, days, time: t.value || '18:00' }, e.currentTarget, 'Turning off…', 'Reminders are off'));
}
// Shown once today's plan workout is finished, or every plan day of the week is
function lockedHtml() {
  const k = doneToday(), open = Object.keys(PROGRAM.days).filter((x) => !state.locked[x]).map((x) => PROGRAM.days[x].title);
  const last = k || Object.keys(state.locked).sort((a, b) => state.locked[b].localeCompare(state.locked[a]))[0];
  const next = open.length ? `Still open this week: <b>${open.map(esc).join(', ')}</b>.` : `All your workout days open again on ${esc(RESET)}. Want more before then? Use a quick workout.`;
  return `<p class="lead">${open.length ? `${esc(PROGRAM.days[k].title)} is done` : 'All done this week 🎉'}</p>
    <div class="note"><p>${open.length ? `It's saved and locked until ${esc(RESET)}. ` : ''}${next}</p><button class="btn small" data-saw="${state.locked[last]}">See what I did</button></div>`;
}
// Home for someone who joined a group but has no plan yet
async function starterHtml() {
  const acc = !account.enabled() || (await account.get());
  return `<div class="note own"><b>Want a workout plan?</b><p class="kv">What's your goal? Tap one or more.</p><div class="row">${GOAL_KINDS.map(([v, l]) => `<button type="button" class="chip" data-want="${v}" aria-pressed="false">${esc(l)}</button>`).join('')}</div><div class="row"><button class="btn small primary" id="mkplan" disabled>Show my plan</button></div></div>
    ${acc ? '' : '<div class="note own"><b>Keep your place</b><p class="kv">Pick a name and a PIN, so you stay in your group if you change phones.</p><div class="row"><button class="btn small" id="mkacc">Save my sign-in</button></div></div>'}`;
}
function bindStarter() {
  const go2 = $('#mkplan'), picked = new Set(); if (!go2) return;
  view.querySelectorAll('[data-want]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.want; picked.has(k) ? picked.delete(k) : picked.add(k);
    b.classList.toggle('on', picked.has(k)); b.setAttribute('aria-pressed', picked.has(k)); go2.disabled = !picked.size;
  }));
  go2.addEventListener('click', async () => {
    const { lite, ...p } = state.profile; go2.disabled = true;
    await changePlan({ ...PREVIEW, ...p, ...wantsOf([...picked]) }); state.day = null; await renderToday(); scrollTo(0, 0);
  });
}
function swapSheet(it) {
  const key = it.swapped || it.easier || it.id, inQuick = state.day === 'quick' ? dayOf('quick').items.map((x) => x.id) : [];
  const opts = swapOptions(key, state.profile).filter((x) => x !== it.id && x !== it.easier && !inQuick.includes(x) && (state.day !== 'quick' || quickFits(x, state.profile, state.quick.place)));
  const gear = { Bodyweight: 'No equipment', 'Resistance band': 'Resistance band', 'Dumbbell or kettlebell': 'Dumbbell or kettlebell', Machine: 'Gym machine' };
  sheet(`<div class="sheet-head"><h2>Swap ${esc(EXERCISES[it.id].name)}</h2><button class="btn small" data-close>Close</button></div>
    <p class="kv">Same muscles, sorted by the least equipment. ${state.profile.injuries?.length ? 'Moves that are hard on your ' + esc(state.profile.injuries.join(', ')) + ' are left out. ' : ''}${state.day === 'quick' ? 'Only for this workout.' : 'Your pick is used every time this move comes up.'}</p>
    ${it.easier && it.easier !== key ? `<button class="sw-opt orig" data-plain><span class="ex-thumb">${demoImg(it.easier)}</span><span><b>Back to ${esc(EXERCISES[it.easier].name)}</b><small>The easier version</small></span></button>` : ''}
    ${it.swapped || it.easier ? `<button class="sw-opt orig" data-pick="${esc(key)}"><span class="ex-thumb">${demoImg(key)}</span><span><b>Back to ${esc(EXERCISES[key].name)}</b><small>${it.easier === key ? 'The easier version' : 'The original move'}</small></span></button>` : ''}
    ${opts.map((x) => `<button class="sw-opt" data-pick="${esc(x)}"><span class="ex-thumb">${demoImg(x)}</span><span><b>${esc(EXERCISES[x].name)}</b><small>${esc(gear[META[x].equip] || META[x].equip)} · ${esc(META[x].muscles.join(', '))}${isTough(x) ? ' · <b class="tough">Tougher</b>' : ''}</small></span></button>`).join('')}`);
  $('#sheet-body').querySelector('[data-plain]')?.addEventListener('click', () => { closeSheet(true); useEasier(it); });
  $('#sheet-body').querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', async () => {
    if (it.easier && b.dataset.pick === it.easier) { closeSheet(true); return useEasier(it); }
    if (state.session.hold?.[it.id]) { delete state.session.hold[it.id]; await saveSession(); }
    if (it.easier) { (state.session.plain ??= []).push(b.dataset.pick); await saveSession(); } // the pick itself stays, it isn't made tougher again
    if (state.day === 'quick') {
      const id = b.dataset.pick, q = state.session.quick;
      q.items = q.items.map((x) => (x.id === (it.easier || it.id) ? { ...x, ...quickDose(id), id, swapped: id === key ? undefined : key } : x));
      await db.put('sessions', state.session); state.open = id; closeSheet(true); return renderToday();
    }
    const swaps = { ...(state.profile.swaps || {}) };
    if (b.dataset.pick === key) delete swaps[key]; else swaps[key] = b.dataset.pick;
    state.profile = { ...state.profile, swaps }; await db.put('kv', state.profile, 'profile');
    PROGRAM = state.plan = makePlan(state.profile); state.open = b.dataset.pick; closeSheet(true); renderToday();
  }));
}
// Today with the easier version after all. Sets already done on the tougher one stay in the workout's history.
async function useEasier(it) {
  const s = state.session; (s.plain ??= []).push(it.easier);
  if (s.hold) delete s.hold[it.id];
  if (!(s.log[it.id] || []).some((t) => t.done)) delete s.log[it.id];
  await saveSession(); state.setAt = null; state.open = it.easier; renderToday(); toast(`Back to ${EXERCISES[it.easier].name}. We'll leave it there for 4 weeks.`);
}
/* ---------- Rest timer and personal bests ---------- */
const REST = [['off', 'Off'], ['auto', 'Suggested'], [60, '1 min'], [90, '1½ min'], [120, '2 min'], [180, '3 min']];
function startRest(id, done) {
  const how = state.settings.rest ?? 'auto', it = planItem(id), items = dayOf(state.day)?.items || [];
  const left = (x) => { const l = state.session.log[x.id]; return l ? l.findIndex((t) => !t.done) : 0; };
  const same = left(it), next = same >= 0 ? it : items.find((x) => left(x) >= 0);
  // no rest after the last set of the workout, after a walk, or when changing a workout that is already saved
  if (!done || how === 'off' || !next || it.unit === 'min' || state.session.pain != null) return rest.stop();
  rest.start(how === 'auto' ? (state.day === 'quick' && state.quick?.mins <= 10 && !isEasy(state.quick) ? SHORT_REST : restSecs(id, state.profile)) : +how, next === it ? `Next: set ${same + 1}` : `Next: ${EXERCISES[next.id].name}`);
}
const repsCount = (id) => !['brisk-walk', 'cat-cow'].includes(id) && ['Bodyweight', 'Resistance band'].includes(META[id]?.equip);
const bestTxt = (b) => { if (b.kind === 'kg') return wt(b.v); const { unit: u, each } = quickDose(b.id); return `${b.v} ${u === 's' ? 'seconds' : u === 'm' ? 'metres' : 'reps'}${each ? ' each side' : ''}`; };
const bestName = (b) => EXERCISES[b.id].name;
const sessionBests = async (s) => newBests(s, await db.all('sessions').catch(() => []), repsCount).filter((b) => EXERCISES[b.id]);
// A set that beats every earlier workout is celebrated once per move, not on each heavier set after it
async function bestCheck(id, set) {
  if (!set.done) return;
  const s = state.session, was = structuredClone(s), now = structuredClone(s), i = s.log[id].indexOf(set); was.log[id][i].done = false;
  const [a, b] = await Promise.all([sessionBests(was), sessionBests(now)]), best = b.find((x) => x.id === id);
  if (!best || a.some((x) => x.id === id)) return;
  fun.confetti(); fun.buzz([20, 40, 20]); toast(`🏆 New best! ${bestName(best)}, ${bestTxt(best)}`);
}
// On the finish screen: what was beaten, and one tap to tell the groups
function bestsHtml(list, groups, tags) {
  if (!list.length) return '';
  return `<div class="bests"><h3>🏆 ${list.length > 1 ? `${list.length} new personal bests` : 'New personal best'}</h3>
    <ul>${list.map((b) => `<li><span>${esc(bestName(b))}</span><b>${esc(bestTxt(b))}</b></li>`).join('')}</ul>
    ${groups.length ? `<button class="btn wide" id="best-tell">Tell my ${groups.length > 1 ? 'groups' : 'group'}</button><p class="kv small" id="best-st" role="status">Goes to the chat of ${esc(groups.map((g) => tags[g.id] || g.name).join(', '))}.</p>` : ''}</div>`;
}
function bindBests(list, groups) {
  const b = $('#best-tell'), st = $('#best-st'); let left = groups.map((g) => g.id);
  b?.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Sending…';
    const text = `🏆 New personal best${list.length > 1 ? 's' : ''}! ${list.map((x) => `${bestName(x)}: ${bestTxt(x)}`).join(', ')}`, missed = [];
    // a group that got it is not told again when trying again
    for (const g of left) { try { await sync.chatSend(g, text); } catch { missed.push(g); } }
    left = missed;
    if (missed.length) { b.disabled = false; b.textContent = 'Try again'; st.textContent = missed.length < groups.length ? 'Some of your groups couldn\'t be told.' : 'That didn\'t send. Check your internet and try again.'; if (!b.isConnected) toast('Your personal best didn\'t send to every group.'); }
    else { b.textContent = groups.length > 1 ? '✓ Your groups know' : '✓ Your group knows'; st.textContent = ''; }
  });
}
function allBestsHtml(sessions) {
  const list = allBests(sessions, repsCount).filter((b) => EXERCISES[b.id]); if (!list.length) return '';
  const row = (b) => `<li><span>${esc(bestName(b))}<small>${esc(fmtDate(b.date))}</small></span><b>${esc(bestTxt(b))}</b></li>`;
  return `<h2>Personal bests</h2><div class="bests mine"><ul>${list.slice(0, 5).map(row).join('')}</ul>${list.length > 5 ? `<details><summary>Show all ${list.length}</summary><ul>${list.slice(5).map(row).join('')}</ul></details>` : ''}</div>`;
}
function planItem(id) {
  const d = dayOf(state.day);
  return (d?.items || []).find((x) => x.id === id);
}
function setLog(id) {
  const it = planItem(id);
  state.session.log[id] ??= Array.from({ length: it.sets }, () => ({ kg: '', reps: '', done: false }));
  return state.session.log[id];
}
const bwOnly = (id) => id === 'brisk-walk' || (PROGRAM.beginner && META[id]?.equip === 'Bodyweight');
/* ---------- Harder or easier: one tap changes today's workout ---------- */
const moveDir = (it) => { const sg = suggest(it); return sg?.moved || 0; };
function levelHtml() {
  const s = state.session, k = s.day, base = baseDay(k); if (!base || s.pain != null || (k === 'quick' && base.mins <= 10)) return '';
  const n = s.level || 0, usual = state.profile.level || 0, cap = levelLimit(), held = (x) => s.hold?.[x.id] || Object.values(s.hold || {}).find((h) => h.easier === x.id), free = (x) => !held(x) || held(x).extra, c = levelChanges(base.items.filter(free), dayOf(k).items.filter(free), moveDir); // moves already started aren't changing
  const names = (l) => l.map((id) => esc(EXERCISES[id].name)).join(', ');
  const steps = c.tougher.length ? `<li><b>Tougher version:</b> ${c.tougher.map(([, to]) => esc(EXERCISES[to].name)).join(', ')}</li>` : '';
  const rows = steps + [['heavier', 'Heavier'], ['moreSets', 'One more set'], ['more', '5 more minutes'], ['added', 'Added'], ['lighter', 'Lighter'], ['fewerSets', 'One set less'], ['less', 'Shorter'], ['gone', 'Left out']]
    .filter(([key]) => c[key].length).map(([key, l]) => `<li><b>${l}:</b> ${names(c[key])}</li>`).join('');
  const keep = n === usual ? (n ? '<p class="kv small">Every workout is like this until you change it here.</p>' : '')
    : usual > cap.max && n === cap.max ? `<p class="kv small">${esc(cap.why)}</p>`
    : `<button class="btn small" id="lvl-keep">${n ? 'Do this every workout' : 'Go back to the plan every workout'}</button>`;
  return `<section class="lvl" aria-label="Make this workout harder or easier"><div class="lvl-row">
      <button type="button" class="btn" data-lvl="-1" ${n <= -2 ? 'disabled' : ''}>− Easier</button><b role="status">${LEVEL_NAME[n]}</b><button type="button" class="btn" data-lvl="1" ${n >= 2 ? 'disabled' : ''}>+ Harder</button></div>
    ${rows ? `<ul>${rows}</ul>` : k === 'quick' && n > 0 ? '<p class="kv small">You train these areas the day before or after, so we kept these moves the same.' + (n < cap.max ? ' Tap Harder again to add a move for another area.' : '') + '</p>' : ''}${keep}</section>`;
}
async function setLevel(dir) {
  const s = state.session, was = s.level || 0, n = was + dir, cap = levelLimit();
  if (n > cap.max && dir > 0) return toast(cap.why);
  const look = (d) => JSON.stringify(d.items.map((x) => [x.id, x.sets, x.reps, s.hold?.[x.id] ? 0 : suggest(x)?.kg])), before = dayOf(s.day), old = s.hold;
  // moves already started stay as they are
  s.hold = { ...old }; for (const it of before.items) if ((s.log[it.id] || []).some((t) => t.done)) s.hold[it.id] ??= it;
  const from = look(before); s.level = n; const items = dayOf(s.day).items;
  if (look({ items }) === from && before.items.every((x) => s.hold[x.id])) { s.level = was; s.hold = old; return toast('You\'ve started every move, so there\'s nothing left to change. Tap + Set on a move to do more.'); }
  for (const id of Object.keys(s.log)) if (!s.hold[id]) {
    const l = s.log[id], it = items.find((x) => x.id === id); if (!it && l.some((t) => t.done)) continue; // done before going back to the easier move
    if (!it) { delete s.log[id]; delete s.did?.[id]; continue; }
    l.length = Math.min(l.length, it.sets); while (l.length < it.sets) l.push({ kg: '', reps: '', done: false });
  }
  state.setAt = null; await saveSession(); fun.buzz(); renderToday();
}
async function keepLevel() {
  const n = state.session.level || 0; state.profile = { ...state.profile, level: n }; await db.put('kv', state.profile, 'profile');
  await saveSession(); toast(n ? `Done. Every workout is now ${LEVEL_NAME[n].toLowerCase()}. Change it here any time.` : 'Done. Every workout is back to your plan.'); renderToday();
}
/* ---------- Guided warm-up and cool-down ---------- */
const GUIDE = { warm: ['Warm up', 'Warm-up done'], cool: ['Cool down', 'Cool-down done'] };
const guideFor = (kind, d) => guideSteps(kind, d.items, { place: d.place || (homeToday() ? homePlace() : state.profile.place), injuries: state.profile.injuries, short: !!PROGRAM.beginner || d.mins <= 10, cardio: !!d.cardio });
function guideCard(kind, d) {
  const steps = guideFor(kind, d), done = state.session.guide?.[kind];
  return `<section class="gd-card ${done ? 'done' : ''}" aria-label="${GUIDE[kind][0]}"><span class="ex-thumb">${demoImg(steps[kind === 'warm' ? 1 : 0].id)}</span>
    <div><b class="gd-name">${done ? '✓ ' + GUIDE[kind][1] : GUIDE[kind][0]}</b><p class="kv">${guideMins(steps)} min · ${esc(steps.map((x) => x.name).join(', '))}</p></div>
    <button type="button" class="btn ${done ? '' : 'primary'}" data-guide="${kind}" aria-label="${done ? 'Do it again' : 'Start'}: ${GUIDE[kind][0].toLowerCase()}">${done ? 'Again' : 'Start'}</button></section>`;
}
// s, d: the workout and its day. back: returns to the screen it was opened from (the finish screen)
function guideSheet(kind, { s = state.session, d = dayOf(state.day), back } = {}) {
  const first = d.items.find((x) => !(s.log[x.id] || []).some((t) => t.done)), name = first && EXERCISES[first.id].name; let stop = null;
  rest.stop();
  sheet(`<div class="sheet-head"><h2>${GUIDE[kind][0]}</h2><button class="btn small" ${back ? 'id="gd-back"' : 'data-close'}>${back ? 'Back' : 'Close'}</button></div><div id="gd-box"></div>`, () => stop?.());
  $('#gd-back')?.addEventListener('click', () => { stop?.(); back(); });
  stop = play($('#gd-box'), guideFor(kind, d), { img: demoImg, end: async () => {
    (s.guide ??= {})[kind] = 1;
    const warm = kind === 'warm', open = warm && first, fin = !warm && !back && s.pain == null;
    $('#gd-box').innerHTML = `<div class="celebrate"><div class="big-emoji">${warm ? '🔥' : '🌿'}</div><h2>${warm ? 'You\'re warm' : 'Nicely done'}</h2>
      <p>${!warm ? 'That\'s your cool-down done.' : !first ? 'Off you go.' : first.id === 'brisk-walk' ? 'Next is your walk. Take the first 2 minutes slowly.' : bwOnly(first.id) || META[first.id]?.equip === 'Bodyweight' ? `Next: ${esc(name)}. Take the first few slowly.` : `Next: ${esc(name)}. Do one light, slow set before your first real one.`}</p>
      <button class="btn primary wide" id="gd-ok">${open ? 'Go to my first move' : fin ? 'Finish session' : back ? 'Back' : 'Done'}</button></div>`;
    $('#gd-ok').addEventListener('click', async () => {
      if (back) return back();
      if (fin) return openFinish();
      closeSheet(true); if (!open) return;
      state.open = first.id; await renderToday(); setTimeout(() => document.querySelector('.ex-head[aria-expanded="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250); // after settleBars
    });
    if (s === state.session) { await saveSession(); renderToday({ keep: true }); } else await db.put('sessions', s).catch(() => {});
  } });
}
/* ---------- Body map: what a workout or a move works ---------- */
function dayMapHtml(d) {
  const [m, h] = areasOf(d.items.map((x) => x.id));
  return `<button class="daymap" id="daymap">${bodyMap(m, h, { labels: false })}<span><small>Today you work</small><b>${esc(areaNames(m))}</b><em>See the muscles ›</em></span></button>`;
}
function exMapHtml(id) {
  const [m, h] = worked(id); if (!m.length) return '';
  return `<div class="exmap">${bodyMap(m, h, { labels: false })}<div><p><i class="k1"></i><b>${esc(areaNames(m))}</b></p>${h.length ? `<p><i class="k2"></i>${esc(areaNames(h))} <small>${h.length > 1 ? 'help' : 'helps'}</small></p>` : ''}</div></div>`;
}
function daySheet(d) {
  const ids = d.items.map((x) => x.id), [m, h] = areasOf(ids);
  sheet(`<div class="sheet-head"><h2>${esc(d.title)}: what you work</h2><button class="btn small" data-close>Close</button></div>
    ${bodyMap(m, h)}<p class="bm-key"><span><i class="k1"></i>Main work</span>${h.length ? '<span><i class="k2"></i>Also helping</span>' : ''}</p>
    <div class="bm-list">${m.map((a) => `<p><b>${AREAS[a]}</b><span>${ids.filter((id) => worked(id)[0].includes(a)).map((id) => esc(EXERCISES[id].name)).join(', ')}</span></p>`).join('')}</div>
    <button class="btn wide" id="ds-rest" style="margin-top:12px">See which muscles are still resting</button>
    <button class="btn wide" id="ds-focus" style="margin-top:8px">Want more for one area? Choose it</button>`);
  $('#ds-rest').addEventListener('click', restSheet);
  $('#ds-focus').addEventListener('click', focusSheet);
}
/* ---------- Which muscles are still resting ---------- */
async function restNow({ skip } = {}) {
  const [ss, kv] = await Promise.all([db.all('sessions'), db.all('kv')].map((x) => x.catch(() => [])));
  return restMap(ss.filter((s) => s.id !== skip), kv.filter((x) => x?.kind === 'day'), ymd());
}
function restFigure(m, opt) { // resting areas in the sleepy colour, the others as ready
  const t = document.createElement('div'), tired = restingIn(m); t.innerHTML = bodyMap(Object.keys(m).filter((a) => !m[a].resting), [], opt);
  t.querySelectorAll('[data-area]').forEach((g) => g.classList.toggle('rs', m[g.dataset.area].resting));
  t.firstElementChild.setAttribute('aria-label', tired.length ? `Still resting: ${areaNames(tired)}` : 'All muscles are ready');
  return t.innerHTML;
}
// On Home when no workout is open. Someone who hasn't trained for 2 weeks doesn't need it.
async function restCardHtml() {
  const m = await restNow(), tired = restingIn(m), last = lastDay(m); if (!last || last < daysAgo(13)) return '';
  const all = tired.length === Object.keys(AREAS).length;
  return `<button class="daymap" id="restmap">${restFigure(m, { labels: false })}<span><small>${tired.length ? 'Still resting' : 'Ready to train'}</small><b>${all || !tired.length ? 'Your whole body' : esc(areaNames(tired))}</b><em>${tired.length ? 'See when ready ›' : 'See your muscles ›'}</em></span></button>`;
}
async function restSheet() {
  const m = await restNow(), tired = restingIn(m).sort((a, b) => m[a].ready.localeCompare(m[b].ready)), ready = Object.keys(m).filter((a) => !m[a].resting);
  const sore = new Set((state.profile.injuries || []).flatMap((i) => SORE[i] || [])), tomorrow = shift(ymd(), 1);
  const when = (d) => (d === tomorrow ? 'tomorrow' : `on ${parseYmd(d).toLocaleDateString(undefined, { weekday: 'long' })}`);
  const row = (a, say) => `<p><b>${AREAS[a]}</b><span>${say}${sore.has(a) ? '. Go easy, you told us it hurts there' : ''}</span></p>`;
  sheet(`<div class="sheet-head"><h2>Resting or ready</h2><button class="btn small" data-close>Close</button></div>
    ${restFigure(m)}<p class="bm-key"><span><i class="k1 ks"></i>Still resting</span><span><i class="k1"></i>Ready to train</span></p>
    ${tired.length ? `<h3>Still resting</h3><div class="bm-list">${tired.map((a) => row(a, `Ready ${esc(when(m[a].ready))}`)).join('')}</div>` : ''}
    ${ready.length ? `<h3>Ready to train</h3><div class="bm-list">${ready.map((a) => row(a, m[a].last ? `Last worked ${esc(fmtDate(m[a].last))}` : 'Not worked yet')).join('')}</div>` : ''}
    <p class="kv">Muscles need about 2 days after a workout. This is a guide: if something still feels sore, give it longer. Walks and sport aren't counted.</p>
    ${noPlan() || state.quickDone || !ready.length || lastDay(m) === ymd() ? '' : '<button class="btn wide" id="rs-quick">⚡ Build a quick workout</button>'}`);
  $('#rs-quick')?.addEventListener('click', () => quickSheet());
}
// In the quick workout: show what is resting. It can still be picked, and then gets fewer sets.
async function markResting(root) {
  const tired = restingIn(await restNow({ skip: quickId() })); if (!tired.length || !root?.isConnected) return;
  root.querySelectorAll('[data-area],[data-a]').forEach((x) => x.classList.toggle('rs', tired.includes(x.dataset.area || x.dataset.a)));
  root.querySelector('.bm').insertAdjacentHTML('afterend', '<p class="bm-key rs-key"><span><i class="k1 ks"></i>Still resting, so fewer sets</span></p>');
}
// Pick areas by tapping the figure, the names or a shortcut: all three stay in step. picked is a Set of area ids.
function bindPicker(root, picked, onChange = () => {}) {
  root.classList.add('bm-pick');
  root.innerHTML = `<div class="bm-quick">${Object.keys(QUICK_AREAS).map((q) => `<button type="button" data-q="${q}">${q}</button>`).join('')}</div>
    ${bodyMap([...picked])}
    <div class="pick-row bm-chips">${Object.entries(AREAS).map(([a, n]) => `<button type="button" class="chip" data-a="${a}">${n}</button>`).join('')}</div>`;
  const allOf = (q) => QUICK_AREAS[q].length === picked.size && QUICK_AREAS[q].every((a) => picked.has(a));
  const mark = (el, on) => { el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); };
  const paint = () => {
    root.querySelectorAll('[data-area]').forEach((g) => g.classList.toggle('on', picked.has(g.dataset.area)));
    root.querySelectorAll('[data-a]').forEach((b) => mark(b, picked.has(b.dataset.a)));
    root.querySelectorAll('[data-q]').forEach((b) => mark(b, allOf(b.dataset.q)));
    onChange();
  };
  const toggle = (a) => { if (picked.has(a)) picked.delete(a); else picked.add(a); paint(); };
  root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => toggle(b.dataset.a)));
  root.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { const was = allOf(b.dataset.q); picked.clear(); if (!was) QUICK_AREAS[b.dataset.q].forEach((a) => picked.add(a)); paint(); }));
  // a thumb is wider than a calf: a tap that just misses goes to the nearest muscle
  root.querySelector('.bm').addEventListener('click', (e) => {
    let hit = e.target.closest('[data-area]');
    if (!hit) {
      let best = 18;
      root.querySelectorAll('[data-area] path').forEach((p) => {
        const b = p.getBoundingClientRect(), dx = Math.max(b.left - e.clientX, 0, e.clientX - b.right), dy = Math.max(b.top - e.clientY, 0, e.clientY - b.bottom), dist = Math.hypot(dx, dy);
        if (dist < best) { best = dist; hit = p.closest('[data-area]'); }
      });
    }
    if (hit) toggle(hit.dataset.area);
  });
  paint();
}
function focusSheet(after) {
  const picked = new Set(state.profile.focus || []);
  sheet(`<div class="sheet-head"><h2>Where do you want to focus?</h2><button class="btn small" data-close>Close</button></div>
    <p class="kv" style="margin:0 0 10px">We add more work there and still train your whole body.</p><div id="bmp"></div><button class="btn primary wide" id="focus-save">Save</button>`);
  bindPicker($('#bmp'), picked);
  $('#focus-save').addEventListener('click', async () => {
    const later = await changePlan({ ...state.profile, focus: [...picked] }); toast(later ? NEXT_TIME : 'Plan updated'); go(state.tab);
    if (typeof after === 'function') after(); else closeSheet(true);
  });
}
/* ---------- Quick workout: pick areas and a time, the app builds it ---------- */
const QUICK_PLACE = [['gym', 'Gym'], ['dumbbells', 'Dumbbells'], ['bands', 'Bands'], ['bodyweight', 'Nothing']];
// What was trained today or yesterday and what the plan has for tomorrow: those areas get fewer sets
async function nearbyWork() {
  const yday = daysAgo(1), near = [];
  for (const s of await db.all('sessions').catch(() => [])) {
    if ((s.date !== yday && s.date !== ymd()) || s.id === quickId() || !sessionDone(s)) continue;
    const ticked = Object.keys(s.log || {}).filter((id) => s.log[id].some((t) => t.done || t.kg || t.reps));
    near.push(...(ticked.length ? ticked : s.plan || []));
  }
  const recent = restingIn(await restNow({ skip: quickId() })); // the same areas the body map shows as resting
  const t = new Date(); t.setDate(t.getDate() + 1);
  const next = ownCoach() ? null : PROGRAM.days[planDay(t)], nextIds = (next?.items || []).map((x) => x.id);
  return { recent, next, nextAreas: areasOf(nextIds)[0], moves: [...near, ...nextIds] };
}
// A new build keeps the moves that already have ticked sets
async function makeQuick({ areas, mins, place, seed = 0, easy = false }) {
  const s = (await db.get('sessions', quickId()).catch(() => null)) || { id: quickId(), date: ymd(), day: 'quick', log: {}, pain: null, notes: '' };
  const near = easy ? { recent: [], nextAreas: [], moves: [] } : await nearbyWork(), begun = (x) => (s.log[x.id] || []).some((t) => t.done), keep = ((state.day === 'quick' && s.quick && dayOf('quick')?.items) || s.quick?.items || []).filter(begun).map(({ extra, easier, ...x }) => x);
  const q = buildQuick(state.profile, areas, mins, { place, seed, keep, easy, light: [...new Set([...near.recent, ...near.nextAreas])], avoid: near.moves });
  const was = q.light.filter((a) => near.recent.includes(a)), soon = q.light.filter((a) => near.nextAreas.includes(a) && !was.includes(a));
  const why = [was.length && `you just worked your ${areaNames(was).toLowerCase()}`, soon.length && `${near.next.title} is tomorrow`].filter(Boolean).join(', and ');
  q.why = why ? `Fewer sets today because ${why}.` : '';
  q.rest = [...new Set([...near.recent, ...near.nextAreas])]; s.hold = Object.fromEntries(keep.map((x) => [x.id, x])); if (mins <= 10) s.level = 0;
  s.quick = q; for (const id of Object.keys(s.log)) if (!q.items.some((x) => x.id === id) && !begun({ id })) delete s.log[id];
  await db.put('sessions', s); state.day = 'quick'; state.open = null; await renderToday();
}
const levelMins = (q) => Math.max(5, Math.round((q.est + [...dayOf('quick').items.map((x) => moveMinutes(x, q.mins <= 10)), ...state.quick.items.map((x) => -moveMinutes(x, q.mins <= 10))].reduce((a, b) => a + b, 0)) / 5) * 5);
function quickHtml(q) {
  const begun = q.items.some((x) => (state.session.log[x.id] || []).some((t) => t.done)), done = state.session.pain != null;
  return `<div class="lead-row" id="q-top"><p class="lead ${q.name ? 'named' : ''}">${esc(q.name || q.title)}</p>${heartHtml()}</div><p class="sub">${esc(areaNames(q.areas))} · about ${levelMins(q)} min</p>
    ${done ? '' : `<div class="row q-row"><button class="btn small" data-quick>Change areas or time</button><button class="btn small" id="q-new">${begun ? 'Change the other moves' : 'Give me another workout'}</button></div>`}
    ${dayMapHtml(q)}
    ${levelHtml()}
    ${q.why ? `<div class="note">${esc(q.why)}</div>` : ''}
    ${!isEasy(q) && q.noMove.length ? `<div class="note">There's no safe move for ${esc(areaNames(q.noMove).toLowerCase())} with what you have today, so that's left out.</div>` : ''}
    ${!isEasy(q) && q.noTime.length ? `<div class="note">There wasn't enough time for ${esc(areaNames(q.noTime).toLowerCase())}. ${q.mins < 60 ? 'Choose a longer workout to add that.' : 'Pick fewer areas to fit that in.'}</div>` : ''}
    ${!q.fav && q.est <= q.mins - 10 ? `<div class="note">This is shorter than ${q.mins} min on purpose. It's enough for these areas in one day. Add another area to train longer.</div>` : ''}
    ${guideCard('warm', q)}
    ${q.items.map(exCard).join('')}
    ${q.finisher ? `<div class="note"><b>Then:</b> ${esc(q.finisher)}</div>` : ''}
    ${guideCard('cool', q)}
    <div class="note">${esc(q.note)}</div>
    <button class="btn primary wide" id="finish">${done ? 'Session saved · edit' : 'Finish session'}</button>`;
}
/* ---------- Favourites: save any workout, do it again with one tap ---------- */
const favs = () => state.settings?.favs || []; // in settings, so they move to a new phone with the backup
async function saveFavs(l) { state.settings = { ...state.settings, favs: l }; await db.put('kv', state.settings, 'settings'); }
// What a workout would be saved as; null when there is nothing to repeat
function favSource(s) {
  const level = s.level || 0, today = s.date === ymd() && s.pain == null && !s.quick ? baseDay(s.day) : null;
  if (s.quick) return { ...s.quick, level };
  const b = s.base || (today && { items: today.items, finisher: today.finisher, place: homeToday() ? homePlace() : state.profile.place });
  if (b) return b.items?.length ? { ...b, level } : null;
  const items = sessionDone(s) ? itemsFromLog(s) : []; // finished before v78: the level is already in the sets
  return items.length ? { items, level: 0, place: state.profile.place } : null;
}
function favOf(s) {
  const x = favSource(s); if (!x) return null; const now = sig(x.items, x.level);
  return favs().find((f) => f.sig === now || (x.fav === f.id && x.sig === now)) || null; // x.sig: a favourite that was adjusted for today is still that favourite
}
async function addFav(s) { const f = makeFav(favSource(s), favs()); await saveFavs([...favs(), f]); fun.buzz(); return f; }
const heartHtml = () => { const s = state.session, f = favOf(s); return favSource(s) ? `<button class="btn small heart ${f ? 'on' : ''}" id="heart">${f ? '♥ Saved' : '♡ Save'}</button>` : ''; };
const redrawFavs = () => (state.tab === 'today' ? renderToday() : state.tab === 'history' ? renderHistory() : null);
async function heartTap(s) {
  const had = favOf(s); if (had) return favSheet(had);
  const f = await addFav(s); await redrawFavs(); toast(`♥ Saved as "${f.name}"`, [['Rename', () => favSheet(f)]]);
}
const FAV_NAMES = ['Short on time', 'Holiday workout', 'Morning workout', 'Feel-good workout'];
function favSheet(f) {
  const own = nameFor(f.areas, favs().filter((x) => x.id !== f.id).map((x) => x.name));
  sheet(`<div class="sheet-head"><h2>Your favourite</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="favf"><p class="lbl">What do you want to call it?</p>${pickField({ name: 'n', label: 'Name', val: f.name, opts: [...new Set([own, ...FAV_NAMES])], own: 'My own name', max: 28 })}
    <button class="btn primary wide">Save name</button><button type="button" class="btn wide" id="fav-del">Remove from favourites</button></form>`);
  $('#favf').addEventListener('submit', async (e) => {
    e.preventDefault(); const name = e.target.n.value.trim() || f.name; await saveFavs(favs().map((x) => (x.id === f.id ? { ...x, name } : x)));
    const s = await db.get('sessions', quickId()).catch(() => null); if (s?.quick?.fav === f.id) { s.quick.name = name; await db.put('sessions', s); }
    closeSheet(true); redrawFavs();
  });
  $('#fav-del').addEventListener('click', async () => { const was = favs(); await saveFavs(was.filter((x) => x.id !== f.id)); closeSheet(true); await redrawFavs(); toast('Removed from favourites', [['Undo', async () => { await saveFavs(was); redrawFavs(); }]]); });
}
function favListHtml() {
  const l = byUse(favs()); if (!l.length || state.quickDone) return '';
  return `<p class="lbl">Do a favourite again</p><div class="fav-list">${l.map((f) => `<button type="button" class="chip" data-fav="${esc(f.id)}">♥ ${esc(f.name)} <small>${f.est} min</small></button>`).join('')}</div><p class="lbl">Or build a new one</p>`;
}
const bindFavs = (root) => root.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => startFav(b.dataset.fav)));
async function startFav(id, sure = false) {
  if (gate(() => startFav(id, sure))) return;
  const f = favs().find((x) => x.id === id), old = await db.get('sessions', quickId()).catch(() => null); if (!f) return;
  if (old?.pain != null) return toast('You\'ve done a quick workout today. Your favourite is ready again tomorrow.');
  if (!sure && old?.quick && old.pain == null && Object.values(old.log || {}).some((l) => l.some((t) => t.done))) {
    toastSheet('You\'ve already started one', `Your ${esc(old.quick.name || 'quick workout')} has sets ticked today. Starting ${esc(f.name)} clears them.`, '<button class="btn primary wide" data-close id="fav-keep">Keep going with that one</button><button class="btn wide" id="fav-sure" style="margin-top:8px">Start this one instead</button>');
    $('#fav-keep').addEventListener('click', () => { closeSheet(true); state.day = 'quick'; state.open = null; renderToday(); }); $('#fav-sure').addEventListener('click', () => startFav(id, true)); return;
  }
  const near = f.easy ? { recent: [], nextAreas: [] } : await nearbyWork();
  const q = repeatFav(state.profile, f, { today: ymd(), recent: near.recent, soon: near.nextAreas, next: near.next?.title }), level = Math.min(f.level, levelLimit().max);
  if (!q.items.length) return toast('None of these moves suit you right now. Build a new quick workout instead.');
  q.sig = sig(q.items, level); // no q.rest: it would hold back the level it was saved at. The note about sore areas says it instead
  await db.put('sessions', { id: quickId(), date: ymd(), day: 'quick', log: {}, pain: null, notes: '', level, quick: q });
  await saveFavs(favs().map((x) => (x.id === id ? { ...x, used: Date.now() } : x)));
  if ($('#sheet').open) closeSheet(true);
  rest.stop(); state.day = 'quick'; state.open = null; state.setAt = null; await renderToday(); $('#q-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function quickSheet() {
  if (gate(quickSheet)) return;
  const q = state.quickDone ? null : state.quick, p = state.profile, picked = new Set(q?.areas || []);
  let mins = (q && !isEasy(q) && [10, 30, 45, 60].includes(q.mins) && q.mins) || ([30, 45, 60].includes(+p.minutes) ? +p.minutes : 30), place = q?.place || (homeToday() ? homePlace() : p.place) || 'gym';
  sheet(`<div class="sheet-head"><h2>${favListHtml() ? 'Quick workout' : 'Pick your areas'}</h2><button class="btn small" data-close>Close</button></div>
    ${favListHtml()}<div id="bmp" class="q-pick"></div>
    <p class="lbl">How long?</p><div class="q-mins">${[10, 30, 45, 60].map((m) => `<button type="button" data-qm="${m}"><b>${m === 60 ? '1' : m}</b>${m === 60 ? 'hour' : 'min'}</button>`).join('')}</div>
    <p class="lbl">What do you have today? <small>pick all you have</small></p><div class="q-place bm-chips">${QUICK_PLACE.map(([k, l]) => `<button type="button" class="chip" data-qp="${k}">${l}</button>`).join('')}</div>
    <div class="q-go"><button class="btn primary wide big" id="q-build"></button></div>`);
  const mark = (sel, key, v) => document.querySelectorAll(sel).forEach((b) => { const on = b.dataset[key] === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const paint = () => { mark('[data-qm]', 'qm', mins); document.querySelectorAll('[data-qp]').forEach((b) => { const on = placeOn(place, b.dataset.qp); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); const b = $('#q-build'); b.disabled = !picked.size; b.textContent = picked.size ? 'Build my workout' : 'Pick an area first'; };
  bindPicker($('#bmp'), picked, paint); bindFavs($('#sheet-body')); markResting($('#bmp'));
  document.querySelectorAll('[data-qm]').forEach((b) => b.addEventListener('click', () => { mins = +b.dataset.qm; paint(); }));
  document.querySelectorAll('[data-qp]').forEach((b) => b.addEventListener('click', () => { place = tapPlace(place, b.dataset.qp); paint(); }));
  $('#q-build').addEventListener('click', async () => {
    $('#q-build').disabled = true; await makeQuick({ areas: [...picked], mins, place, seed: q?.seed || new Date().getDate() }); closeSheet(true);
    $('#q-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
// what each set starts from: typed or tapped already, the set before it, then last time's numbers
function setStart(it, sets, i, sg) {
  const prev = sets.slice(0, i).reverse().find((x) => x.done || x.kg !== '' || x.reps !== '');
  return { kg: num(sets[i].kg) ?? num(prev?.kg) ?? sg?.kg ?? 0, reps: num(sets[i].reps) ?? num(prev?.reps) ?? it.reps };
}
const setTxt = (it, s) => [bwOnly(it.id) || !num(s.kg) ? '' : esc(wt(s.kg)), `${esc(s.reps || '?')}${it.unit === 'reps' ? '' : ' ' + it.unit}`].filter(Boolean).join(' × ');
const setVal = (i) => (i.dataset.k === 'kg' ? toKg(i.value) ?? '' : i.value);
const FEEL = [['easy', 'Too easy'], ['right', 'Just right'], ['heavy', 'Too heavy']];
function setsHtml(it, sets, sg, unitLabel) {
  const next = sets.findIndex((s) => !s.done), at = state.setAt?.id === it.id && sets[state.setAt.i] ? state.setAt.i : next;
  const pills = `<div class="spills">${sets.map((s, i) => `<button type="button" class="spill ${s.done ? 'done' : ''} ${i === at ? 'now' : ''}" data-setat="${i}" data-ex="${it.id}" aria-pressed="${i === at}"><b>Set ${i + 1}</b><span>${s.done ? '✓ ' + setTxt(it, s) : i === next ? 'now' : 'next'}</span></button>`).join('')}</div>`;
  if (at < 0) {
    const feel = state.session.feel?.[it.id], kg = Math.max(...sets.map((s) => num(s.kg) || 0)), up = stepKg(it.id, kg, 1), down = stepKg(it.id, kg, -1);
    return `${pills}${bwOnly(it.id) || !kg ? '' : `<div class="feel"><p class="lbl">How did the weight feel?</p><div class="tchips">${FEEL.map(([k, l]) => `<button type="button" class="chip ${feel === k ? 'on' : ''}" aria-pressed="${feel === k}" data-feel="${k}" data-ex="${it.id}">${l}</button>`).join('')}</div>
      <p class="kv small">${feel === 'easy' ? `Next time we'll suggest ${wt(up)}.` : feel === 'heavy' ? (down ? `Next time we'll suggest ${wt(down)}.` : 'Next time, go without weight.') : feel === 'right' ? 'Good. You move up once every set is clean.' : 'One tap. It sets your weight for next time.'}</p></div>`}`;
  }
  const v = setStart(it, sets, at, sg), rs = { reps: 1, s: 5, m: 5, min: 1 }[it.unit] || 1;
  return `${pills}<div class="setnow">
    ${bwOnly(it.id) ? '' : weightField({ label: 'Weight', val: v.kg, min: 0, max: 400, by: unit() === 'lb' ? liftStep() : 1, lo: Math.max(0, v.kg - 15), hi: v.kg ? v.kg + 15 : 60, attrs: `data-ex="${it.id}" data-i="${at}" data-k="kg"` })}
    ${numField({ label: { reps: 'Reps', s: 'Seconds', m: 'Metres', min: 'Minutes' }[it.unit] || 'Reps', val: v.reps, unit: unitLabel, min: 0, max: 600, step: rs, attrs: `data-ex="${it.id}" data-i="${at}" data-k="reps"` })}
    <button class="btn ${sets[at].done ? '' : 'primary'} wide setbtn2" data-setdone="${at}" data-ex="${it.id}">${sets[at].done ? `Set ${at + 1} isn't done` : `Set ${at + 1} done`}</button></div>`;
}
function exCard(it) {
  const ex = EXERCISES[it.id], log = state.session.log[it.id] || [], sg = suggest(it);
  const done = log.length && log.filter((s) => s.done).length >= it.sets;
  const open = state.open === it.id;
  const unitLabel = it.unit === 'reps' ? 'reps' : it.unit;
  const sets = open ? setLog(it.id) : [];
  return `<article class="ex ${done ? 'done' : ''}">
    <button class="ex-head" data-id="${it.id}" aria-expanded="${open}">
      <span class="ex-thumb">${demoImg(it.id)}</span>
      <span><span class="ex-name">${esc(ex.name)}</span><br><span class="ex-dose">${dose(it)}</span>${sg ? `<span class="sg">Last: ${esc(sg.lastTxt)}<br><b>${esc(sg.why)}</b></span>` : ''}</span>
      <span class="tick" aria-label="${done ? 'Done' : 'Not done'}">✓</span>
    </button>
    ${open ? `<div class="sets">
      <div class="demo">${demoImg(it.id)}</div>
      ${exMapHtml(it.id)}
      <ul class="cues">${ex.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <p class="kv">Film it: ${esc(ex.view)}, phone at hip height, 3 to 4 m away, head to feet in frame.</p>
      ${setsHtml(it, sets, sg, unitLabel)}
      <div class="row"><button class="btn recbtn" data-rec="${it.id}"><span class="dot"></span>Record a set</button>
      <button class="btn" data-addset="${it.id}">+ Set</button>${it.id === 'brisk-walk' || it.extra && state.day === 'quick' || state.day !== 'quick' && (PROGRAM.beginner || !PROGRAM.days[state.day]) ? '' : `<button class="btn" data-swap="${it.id}">⇄ Swap</button>`}</div>
      ${it.easier ? `<div class="easier"><p class="kv">Tougher version of ${esc(EXERCISES[it.easier].name)}.</p><button class="btn small" data-easier="${it.id}">Too hard? Use the easier move</button></div>` : ''}
      ${it.swapped ? `<p class="kv">Swapped in for ${esc(EXERCISES[it.swapped]?.name || '')}.</p>` : ''}
      <details class="notes exn" ${state.session.exNotes?.[it.id] ? 'open' : ''}><summary>📝 Note for next time <small>tap to add</small></summary>${noteField({ val: state.session.exNotes?.[it.id], groups: NOTE.exercise, attrs: `data-exnote="${it.id}"`, ph: 'e.g. seat height 4', mic: voice.micBtn(), label: 'Exercise note' })}</details>
    </div>` : ''}
  </article>`;
}
function openFinish() {
  rest.stop();
  const s = state.session;
  sheet(`<div class="sheet-head"><h2>How was it?</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="fin">
      <div><p class="lbl">Any pain or discomfort right now?</p><p class="kv small" style="margin:0 0 6px">0 is none, 10 is the worst.</p>${pickField({ name: 'pain', label: 'Pain from 0 to 10', val: s.pain ?? 0, opts: [...Array(11).keys()], own: '' })}</div>
      <p class="kv">Up to 3 that settles by tomorrow morning is OK. Sharper pain, pain that builds during a set or spreads down a leg: stop that move and check with your doctor or physio.</p>
      ${noteField({ name: 'notes', val: s.notes, groups: NOTE.workout, mic: voice.micBtn(), label: 'Workout note' })}
      <button class="btn primary wide">Save session</button>
    </form>`);
  const f = $('#fin'); f.querySelector('.tpick').classList.add('pain');
  f.addEventListener('submit', async (e) => { e.preventDefault(); const first = s.pain == null; s.pain = +f.pain.value; s.notes = f.notes.value;
    const b = baseDay(s.day); if (b && !s.quick) s.base = { items: b.items, finisher: b.finisher || '', place: homeToday() ? homePlace() : state.profile.place }; // so it can be saved as a favourite later
    s.plan = dayOf(s.day)?.items.map((x) => x.id) || []; // what was planned: the plan rotates, and people often finish without ticking sets
    const day = dayOf(s.day); await saveSession(); await dropHold(); closeSheet(true); renderToday(); if (first) celebrate(s, day); });
}

async function blockNote() {
  const b = blockInfo(), p = state.profile;
  if (PROGRAM.beginner) {
    // every 2 weeks the starter plan grows a little: celebrate it
    const stage = Math.min(2, Math.floor((b.weeks || 0) / 2)), seenSt = (await db.get('kv', 'stageSeen').catch(() => null)) ?? 0;
    if (stage > seenSt) return `<div class="note blk"><b>Level up! 🎉</b> Two weeks done. Your walks are now ${esc(PROGRAM.days.A.items[0].reps)} minutes, with a few more moves. You've got this.
      <button class="btn small" id="stage-ok" style="margin-top:6px">Let's go</button></div>`;
    return '';
  }
  const fmtList = (ch) => ch.slice(0, 6).map(([k, was, now]) => `<li>Day ${esc(k)}: ${esc(EXERCISES[was].name)} → <b>${esc(EXERCISES[now].name)}</b></li>`).join('');
  const seen = (await db.get('kv', 'blockSeen').catch(() => null)) ?? 0;
  if (b.block > seen) {
    const ch = blockChanges(buildPlan(p, { block: b.block - 1 }), PROGRAM);
    return `<div class="note blk"><b>New block ${b.block + 1} started.</b> These moves changed:<ul>${fmtList(ch)}</ul>
      <span class="kv">Start a little lighter on the new moves for the first week, then the app suggests weights as usual.</span>
      <button class="btn small" id="blk-ok" style="margin-top:6px">Got it</button></div>`;
  }
  if (b.daysLeft <= 7 && state.settings?.startDate) {
    const ch = blockChanges(PROGRAM, buildPlan(p, { block: b.block + 1 }));
    const d = new Date(); d.setDate(d.getDate() + b.daysLeft);
    if (ch.length) return `<div class="note blk"><b>Heads-up:</b> new exercises from ${esc(d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }))}.<ul>${fmtList(ch)}</ul>
      <span class="kv">Finish this block strong: it's a good week to film a set of each lift.</span></div>`;
  }
  return '';
}

/* ---------- Progressive overload: what to lift today ---------- */
let pastCache = null;
async function loadPast() {
  const [ss, vids] = await Promise.all([db.all('sessions').catch(() => []), db.all('videos').catch(() => [])]);
  pastCache = { ss: ss.filter((s) => s.date < ymd()).sort((a, b) => b.date.localeCompare(a.date)), vids };
}
function lastTime(id) {
  for (const s of pastCache?.ss || []) {
    const sets = (s.log?.[id] || []).filter((t) => t.done || t.kg || t.reps);
    if (sets.length) return { date: s.date, sets, feel: s.feel?.[id], planned: s.did?.[id]?.[1] ?? s.quick?.items.find((x) => x.id === id)?.sets, lvl: s.did?.[id]?.[0] || 0 };
  }
  return null;
}
const stepKg = (id, kg, dir) => nextLift(kg, dir, STEP(id) > 2.5);
const topKg = (last) => Math.max(0, ...(last?.sets || []).map((t) => num(t.kg) || 0));
// What to lift today, with the chosen level on top. moved: 1 heavier or -1 lighter than it would have been
function suggest(it) {
  const last = lastTime(it.id), sg = last && usualSuggest(it, last), top = topKg(last); if (!sg || !top || bwOnly(it.id)) return sg;
  const now = it.lvl || 0; if (now > last.lvl && sg.form) return sg; // form first, then weight
  const auto = sg.kg || 0, kg = levelKg({ auto, top, was: last.lvl, now, step: (k, dir) => stepKg(it.id, k, dir) });
  if (kg === auto) return sg;
  const say = now > 0 && kg > auto ? 'Harder' : now < 0 && kg < auto ? 'Easier' : 'Back to your plan';
  return { ...sg, kg: kg || null, moved: Math.sign(kg - auto), why: kg ? `${say}: ${kg === top ? 'stay at' : 'try'} ${wt(kg)}` : `${say}: go without weight` };
}
function usualSuggest(it, last) {
  const kgs = last.sets.map((t) => num(t.kg) || 0), top = Math.max(...kgs);
  const allClean = last.sets.length >= Math.min(it.sets, last.planned || it.sets) && last.sets.every((t) => t.done && (num(t.reps) ?? 0) >= it.reps);
  const recent = (pastCache.vids || []).filter((v) => v.ex === it.id && v.summary?.score != null && (Date.now() - v.at) / 864e5 < 21);
  const form = recent.length ? recent.reduce((t, v) => t + v.summary.score, 0) / recent.length : null;
  if (bwOnly(it.id)) {
    const u = it.unit === 'reps' ? '' : ' ' + it.unit, txt = last.sets.map((t) => `${t.reps || '?'}${u}`).join(', ');
    return { lastTxt: txt, kg: null, why: allClean ? 'Nice work. Same again, or a little more if it felt easy' : 'Do what you can. Every bit counts' };
  }
  const lastTxt = last.sets.map((t) => `${shown(t.kg) || 0}×${t.reps || '?'}`).join(', '), next = stepKg(it.id, top, 1);
  if (form != null && form < 70) return { lastTxt, kg: top || null, form: true, why: `Same weight: tidy up form first (video score ${Math.round(form)})` };
  if (last.feel === 'heavy' && top) { const kg = stepKg(it.id, top, -1); return { lastTxt, kg: kg || null, why: kg ? `It felt heavy: try ${wt(kg)}` : 'It felt heavy: go without weight' }; }
  if (last.feel === 'easy' && top) return { lastTxt, kg: next, why: `It felt easy: try ${wt(next)}` };
  if (!allClean) return { lastTxt, kg: top || null, why: `Same again: hit ${it.reps} clean reps on every set` };
  if (it.unit !== 'reps') return { lastTxt, kg: top ? next : null, why: top ? `Try ${wt(next)}` : 'Go a little further or heavier' };
  if (!top) return { lastTxt, kg: null, why: `All clean: aim for ${it.reps + 2} reps` };
  return { lastTxt, kg: next, why: `All reps clean: try ${wt(next)}` };
}

/* ---------- Check-in every 2 weeks ---------- */
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
async function checkinData() {
  const p = state.profile, start = state.settings.startDate || ymd(new Date(p.agreedAt || Date.now()));
  const from = start > daysAgo(13) ? start : daysAgo(13);
  const [ss, body, vids] = await Promise.all([db.all('sessions'), db.all('body'), db.all('videos')].map((x) => x.catch(() => [])));
  // planned vs done sessions in the window
  let planned = 0, done;
  if (ownCoach()) { // own trainer: count active days against the weekly target instead of the app's plan
    const days = (await fun.activeDays(sessionDone)).days; done = [...days].filter((d) => d >= from && d <= ymd()).length;
    let n = 0; for (let d = from; d <= ymd(); d = br.shift(d, 1)) if (!br.on(state.settings.breaks, d)) n++; // days on a break don't count
    planned = n && Math.max(1, Math.round(weeklyTarget() * n / 7));
  } else {
    for (let d = parseYmd(from); ymd(d) <= ymd(); d.setDate(d.getDate() + 1)) if (PROGRAM.schedule[d.getDay()] && !br.on(state.settings.breaks, ymd(d))) planned++;
    done = new Set(ss.filter((s) => s.date >= from && (PROGRAM.days[s.day] || s.quick) && sessionDone(s)).map((s) => s.date)).size;
  }
  const adherence = planned ? Math.min(1, done / planned) : null;
  // weight trend: this week vs last week
  const w = body.filter((b) => b.weight != null), avg = (a) => a.reduce((t, b) => t + b.weight, 0) / a.length;
  const wNow = w.filter((b) => b.date > daysAgo(7)), wPrev = w.filter((b) => b.date <= daysAgo(7) && b.date > daysAgo(14));
  const wkChange = wNow.length >= 3 && wPrev.length >= 3 ? ((avg(wNow) - avg(wPrev)) / avg(wPrev)) * 100 : null;
  const waists = body.filter((b) => b.waist != null && b.date > daysAgo(28)).sort((a, b) => a.date.localeCompare(b.date));
  const waistChange = waists.length >= 2 ? waists.at(-1).waist - waists[0].waist : null;
  // lifts: top kg per exercise, last 7 days vs the 7 before
  const top = (lo, hi) => { const m = {}; ss.filter((s) => s.date > lo && s.date <= hi).forEach((s) => Object.entries(s.log || {}).forEach(([id, sets]) => sets.forEach((t) => { const k = num(t.kg); if (t.done && k) m[id] = Math.max(m[id] || 0, k); }))); return m; };
  const a = top(daysAgo(7), ymd()), b = top(daysAgo(14), daysAgo(7));
  const both = Object.keys(a).filter((k) => b[k]); const up = both.filter((k) => a[k] > b[k]).length;
  const scores = vids.filter((v) => v.date >= from && v.summary?.score != null).map((v) => v.summary.score);
  const pains = ss.filter((s) => s.date >= from && s.pain != null).map((s) => s.pain);
  const weeks = Math.floor((Date.now() - parseYmd(start)) / (7 * 864e5));
  return { from, planned, done, adherence, wkChange, waistChange, lifts: both.length ? `${up} of ${both.length} lifts went up` : null,
    form: scores.length ? Math.round(scores.reduce((t, x) => t + x, 0) / scores.length) : null,
    pain: pains.length ? pains.reduce((t, x) => t + x, 0) / pains.length : null, weeks, weighIns: wNow.length };
}
function checkinAdvice(c) {
  const p = state.profile, out = [];
  const set = (patch) => async () => { state.profile = { ...state.profile, ...patch }; await db.put('kv', state.profile, 'profile'); PROGRAM = state.plan = makePlan(state.profile); sync.setProfile(state.profile); sync.person(state.profile); };
  if (c.pain != null && c.pain > 3) out.push({ id: 'pain', t: `Back pain averaged ${r1(c.pain)}/10. Keep the same weights, and see your doctor or physio if it isn't settling.`, safety: true });
  if (ownCoach()) {
    if (c.adherence != null && c.adherence < 0.7) out.push({ id: 'sched', t: `You were active ${c.done} of ${c.planned} target days. Add a walk or a quick log on the days you don't see your trainer.` });
    if (p.goal === 'fat' && c.wkChange != null) out.push({ id: 'ok', t: c.wkChange > -0.25 ? `Weight is flat (${c.wkChange >= 0 ? '+' : ''}${r1(c.wkChange)}% this week). Share this with your trainer and add 2,000 steps a day.` : c.wkChange < -1 ? `You're losing fast (${r1(c.wkChange)}% this week). Mention it to your trainer and eat a little more to protect muscle.` : `Weight is moving at ${r1(Math.abs(c.wkChange))}% a week, right in the 0.5 to 1% target.` });
    return out;
  }
  if (c.adherence != null && c.adherence < 0.7) {
    out.push({ id: 'sched', t: `You did ${c.done} of ${c.planned} planned sessions. Fix the schedule before changing anything else.` +
      (p.days > 2 ? ` Try ${p.days - 1} days a week so it fits your life.` : ' Pick 2 fixed times and put them in your calendar.'), apply: p.days > 2 ? set({ days: p.days - 1 }) : null, label: `Switch to ${p.days - 1} days` });
  } else {
    if (p.goal === 'fat' && c.wkChange != null) {
      if (c.wkChange > -0.25) out.push({ id: 'kcal-', t: `Weight is flat (${c.wkChange >= 0 ? '+' : ''}${r1(c.wkChange)}% this week) while you're training well. Eat about 200 kcal less a day and add 2,000 steps.`, apply: set({ kcalAdj: (+p.kcalAdj || 0) - 200 }), label: 'Lower my calories' });
      else if (c.wkChange < -1) out.push({ id: 'kcal+', t: `You're losing fast (${r1(c.wkChange)}% this week). Add about 150 kcal a day to protect muscle and energy.`, apply: set({ kcalAdj: (+p.kcalAdj || 0) + 150 }), label: 'Raise my calories' });
      else out.push({ id: 'ok', t: `Weight is moving at ${r1(Math.abs(c.wkChange))}% a week, right in the 0.5 to 1% target. Keep everything the same.` });
    } else if (p.goal === 'fat') out.push({ id: 'weigh', t: `Only ${c.weighIns} weigh-in${c.weighIns === 1 ? '' : 's'} this week. Weigh most mornings so the check-in can read your trend.` });
    if (canAddSet(p) && c.weeks >= 2 && (c.pain == null || c.pain <= 3)) out.push({ id: 'sets', t: 'Sessions are on track and pain is low. Time for 3 sets of every exercise.', apply: set({ extraSet: 1 }), label: 'Add the 3rd set' });
  }
  if (c.form != null && c.form < 70) out.push({ id: 'form', t: `Average form score was ${c.form}. Keep the same weights for 2 weeks and film a set of each lift to clean them up.` });
  if (c.weeks >= 5 && (!p.lastDeload || (Date.now() - parseYmd(p.lastDeload)) / 864e5 > 35)) out.push({ id: 'deload', t: `${c.weeks} weeks of steady training. Take a lighter week: 2 sets at about 60% of your weights, then back to normal.`,
    apply: set({ deloadUntil: daysAgo(-7), lastDeload: ymd() }), label: 'Start a lighter week' });
  return out;
}
async function checkinCard() {
  if (!state.profile || noPlan() || isDraft()) return '';
  const all = (await db.all('kv').catch(() => [])).filter((x) => x?.kind === 'checkin').sort((a, b) => b.date.localeCompare(a.date));
  const start = state.settings.startDate || ymd(new Date(state.profile.agreedAt || Date.now()));
  const due = (Date.now() - parseYmd(all[0]?.date || start)) / 864e5 >= 14;
  return `<div class="note ci"><div class="ci-h"><b>${due ? 'Your 2-week check-in is ready' : 'Progress check-in'}</b>
    <button class="btn small ${due ? 'primary' : ''}" id="ci-run">${due ? 'Open' : 'Check now'}</button></div>
    <span class="kv">${all[0] ? 'Last one ' + esc(fmtDate(all[0].date)) + '. ' : ''}Every 2 weeks the app checks sessions done, weight and waist, lifts and form, then suggests changes.</span></div>`;
}
async function openCheckin() {
  const c = await checkinData(), adv = checkinAdvice(c), gc = await goalCardHtml(true), gl = await goalStatus(), gs = mainStatus(gl);
  const pct = (x) => Math.round(x * 100) + '%';
  const review = !gs ? 'Setting a goal with a target and a date makes these check-ins much more useful.'
    : gs.status === 'behind' ? (gs.t.kind === 'weight' ? 'You\'re a little behind your goal. That\'s normal: either tighten up food a bit this fortnight, or move your date out a few weeks. Both are fine.' : 'You\'re a little behind. Aim for one more active day a week, or move your date out. Both are fine.')
    : gs.status === 'reached' ? `You reached your goal${gl.length > 1 ? 's' : ''}. Time to celebrate and set the next one.` : gs.status === 'weigh' ? 'Weigh in a few mornings this week so we can see your trend.' : 'Nice work. Keep doing exactly what you\'re doing.';
  sheet(`<div class="sheet-head"><h2>Check-in</h2><button class="btn small" data-close>Close</button></div>
    <h3 class="h3">${gl.length > 1 ? 'Your goals' : 'Your goal'}</h3>${gc}<p class="kv">${esc(review)}</p>
    <p class="kv">Since ${esc(fmtDate(c.from))}</p>
    <div class="stats">
      <div class="stat"><div class="l">${ownCoach() ? 'Active days' : 'Sessions'}</div><div class="v">${c.done}/${c.planned}</div><div class="d">${c.adherence != null ? pct(c.adherence) + ' done' : ''}</div></div>
      <div class="stat"><div class="l">Weight this week</div><div class="v">${c.wkChange != null ? (c.wkChange > 0 ? '+' : '') + r1(c.wkChange) + '%' : '–'}</div><div class="d">target −0.5 to −1%</div></div>
      <div class="stat"><div class="l">Waist (4 wks)</div><div class="v">${c.waistChange != null ? (c.waistChange > 0 ? '+' : '') + shownWaist(c.waistChange) + ' ' + waistUnit() : '–'}</div><div class="d">measure weekly</div></div>
      <div class="stat"><div class="l">Form score</div><div class="v">${c.form ?? '–'}</div><div class="d">${c.lifts ? esc(c.lifts) : 'log weights to track lifts'}</div></div>
    </div>
    <h3 class="h3">Suggestions</h3>
    ${adv.map((a) => `<div class="sugg ${a.safety ? 'safety' : ''}"><p>${esc(a.t)}</p>${a.apply ? `<button class="btn small primary" data-acc="${a.id}">${esc(a.label)}</button>` : ''}</div>`).join('') || '<p class="kv">Log a few sessions and weigh-ins, and suggestions will appear here.</p>'}
    <button class="btn wide" id="ci-save">Done, save this check-in</button>`);
  bindGoalCard($('#sheet-body'));
  const accepted = [];
  document.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', async () => {
    const a = adv.find((x) => x.id === b.dataset.acc); await a.apply(); accepted.push(a.id); b.textContent = 'Done ✓'; b.disabled = true;
  }));
  $('#ci-save').addEventListener('click', async () => {
    await db.put('kv', { kind: 'checkin', date: ymd(), stats: { ...c }, accepted }, 'checkin:' + ymd());
    closeSheet(); go(state.tab);
  });
}

/* ---------- My 12 months: areas trained, fortnightly weight, what's next ---------- */
const LEVEL = ['Not yet', 'A little', 'Some', 'Plenty'];
const howOften = (w) => w >= 1.75 ? 'about twice a week or more' : w >= 1.25 ? 'between once and twice a week' : w >= 0.75 ? 'about once a week' : w > 0 ? 'less than once a week' : 'not yet';
const areaList = (l) => l.map((a) => AREAS[a].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1');
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const dateName = (k, o = { month: 'long' }) => parseYmd(k.length === 7 ? k + '-01' : k).toLocaleDateString(undefined, o);
// The move people would get if they added this area to their plan. Null when the plan can't take one (equipment, sore spots).
function moveFor(a) {
  const focus = [...new Set([...(state.profile.focus || []), a])]; if (focus.length >= Object.keys(AREAS).length) return null; // all 8 areas means no focus
  return Object.values(makePlan({ ...state.profile, focus }).days).flatMap((d) => d.items).find((x) => worked(x.id)[0].includes(a))?.id || null;
}
async function yearData() {
  const [sessions, kv, body] = await Promise.all([db.all('sessions'), db.all('kv'), db.all('body')].map((x) => x.catch(() => [])));
  const y = yearSummary({ sessions, dayRecords: kv.filter((x) => x?.kind === 'day'), injuries: state.profile.injuries, today: ymd() });
  return { y, pts: fortnights(body, ymd()) };
}
function heatMap(y, opt) { // the shared body figure, shaded by how often each area was worked
  const t = document.createElement('div'); t.innerHTML = bodyMap([], [], opt);
  t.querySelectorAll('[data-area]').forEach((g) => g.classList.add('lv' + (y.areas ? level(y.areas[g.dataset.area].week) : 0)));
  t.firstElementChild.setAttribute('aria-label', y.areas ? y.order.map((a) => `${AREAS[a]}: ${LEVEL[level(y.areas[a].week)]}`).join(', ') : 'No workouts yet');
  return t.innerHTML;
}
const yearSpan = (y) => y.fullYear || y.weeksIn >= 50 ? 'the last 12 months' : y.weeksIn >= 9 ? `the last ${Math.round(y.weeksIn / 4.35)} months` : y.weeksIn >= 2 ? `your first ${y.weeksIn} weeks` : 'your first days';
async function yearCard() {
  const { y } = await yearData();
  return `<button class="daymap yearcard" id="year-open">${heatMap(y, { labels: false })}<span><small>${y.workouts ? cap(yearSpan(y)) : 'Your training picture'}</small><b>${y.workouts ? `${y.workouts} workout${y.workouts === 1 ? '' : 's'}` : 'Starts with your first workout'}</b><em>See my summary ›</em></span></button>`;
}
async function renderYear() {
  const { y, pts } = await yearData(), p = state.profile, tw = goalsOf(p).find((g) => g.kind === 'weight')?.targetWeight ?? null;
  $('#title').textContent = 'My 12 months'; $('#subnav').hidden = true;
  const top = y.order?.slice(0, 2), low = y.order?.filter((a) => level(y.areas[a].week) < 3).slice(-2).reverse();
  const early = y.weeksIn < 4;
  view.innerHTML = `<button class="btn small" id="yr-back">‹ Back</button>
    <h2 class="yr-h">${y.workouts ? `${y.workouts} workout${y.workouts === 1 ? '' : 's'} in ${yearSpan(y)}` : 'Your first workout starts the picture'}</h2>
    ${y.workouts ? `<p class="yr-sum">${early ? `Good start. Most work so far: <b>${areaList(top)}</b>.` : `Most work: <b>${areaList(top)}</b>. ${low.length ? `Least: <b>${areaList(low)}</b>.` : 'Every area gets plenty.'}`}</p>` : ''}
    <div class="note yr-map">${heatMap(y, {})}
      <p class="bm-key yr-key">${[0, 1, 2, 3].map((i) => `<span><i class="lv${i}"></i>${LEVEL[i]}</span>`).join('')}</p>
      <p class="kv yr-hint">Tap a body part to see more. Plenty means about twice a week.</p></div>
    ${weightHtml(pts, tw)}
    <h2>What's next</h2>${nextHtml(y)}`;
  $('#yr-back').addEventListener('click', () => go('progress'));
  if (y.areas) {
    view.querySelector('.yr-map .bm').setAttribute('role', 'group');
    view.querySelectorAll('.yr-map [data-area]').forEach((g) => {
      const a = g.dataset.area, open = () => areaSheet(y, a);
      g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', `${AREAS[a]}: ${LEVEL[level(y.areas[a].week)]}`);
      g.addEventListener('click', open); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }
  $('#yr-weigh')?.addEventListener('click', () => weighSheet(renderYear));
  view.querySelectorAll('[data-pt-i]').forEach((c) => c.addEventListener('click', () => { const q = pts[c.dataset.ptI]; $('#wt-say').textContent = `${fmtDate(q.date)}: ${wt(q.kg)}`; }));
  view.querySelectorAll('[data-focus]').forEach((b) => b.addEventListener('click', async () => {
    state.profile = { ...state.profile, focus: [...new Set([...(state.profile.focus || []), b.dataset.focus])] };
    await db.put('kv', state.profile, 'profile'); sync.setProfile(state.profile);
    PROGRAM = state.plan = makePlan(state.profile); state.open = null; b.textContent = '✓ In your plan'; b.disabled = true;
  }));
}
function nextHtml(y) {
  if (y.weeksIn < 4) return `<div class="note"><b>Your look-ahead opens after 4 weeks</b>
    <div class="bar"><i style="width:${Math.round((y.weeksIn / 4) * 100)}%"></i></div><span class="kv">${y.workouts ? `${4 - y.weeksIn} more week${y.weeksIn === 3 ? '' : 's'}. Until then we don't know enough to guess, so just keep to your plan.` : 'Do your first workout and we start counting.'}</span></div>`;
  if (y.stopped) return `<div class="note"><b>Welcome back</b><p class="yr-p">You've had a break of 4 weeks or more. Start with one easy workout this week. We'll suggest areas again after that.</p></div>`;
  const q = y.projection, soreIn = Object.keys(AREAS).filter((a) => y.sore.has(a));
  return `<div class="note"><b>If you keep your current pace</b>
      <p class="yr-big">About ${q.workouts} more workouts <span class="yr-when">by ${dateName(q.until, { day: 'numeric', month: 'long' })}</span></p>
      ${q.onTrack.length ? `<p class="yr-line"><i class="ok">✓</i><span>On track for twice a week: <b>${areaList(q.onTrack)}</b></span></p>` : ''}
      ${q.low.length ? `<p class="yr-line"><i class="lo">!</i><span>Will stay below that: <b>${areaList(q.low)}</b></span></p>` : ''}
      <p class="kv yr-hint" style="text-align:left">A guess from your last 8 weeks, not a promise.</p></div>
    ${y.focus.length ? `<h3 class="h3">Focus on these</h3>${y.focus.map((a) => focusCard(y, a)).join('')}` : `<div class="note"><b>${y.projection.low.length ? 'Keep it up.' : 'Nicely balanced.'}</b> Keep doing what you're doing.</div>`}
    ${soreIn.length ? `<div class="note yr-sore"><b>Going easy on your ${esc(state.profile.injuries.map((k) => ({ back: 'lower back', knee: 'knees', shoulder: 'shoulders' }[k] || k)).join(' and '))}</b><p class="yr-p">You told us it hurts there, so we won't suggest extra work there. Ask your doctor or physio before doing more.</p></div>` : ''}`;
}
function focusCard(y, a) {
  const id = ownCoach() ? null : moveFor(a), x = y.recent[a], inPlan = (state.profile.focus || []).includes(a);
  return `<div class="note yr-focus ${id ? '' : 'plain'}">${id ? `<span class="ex-thumb">${demoImg(id)}</span>` : ''}<div><b>${AREAS[a]}</b><p class="kv">${x.main ? `Worked ${howOften(x.week)} lately.` : x.help ? 'Only helping in other moves lately.' : 'Not worked in the last 4 weeks.'}${noPlan() ? '' : ownCoach() ? ' Mention it to your trainer.' : id ? ` Try: ${esc(EXERCISES[id].name.toLowerCase())}.` : ''}</p>
    ${id ? `<button class="btn small" data-focus="${a}" ${inPlan ? 'disabled' : ''}>${inPlan ? '✓ In your plan' : 'Add to my plan'}</button>` : ''}</div></div>`;
}
function areaSheet(y, a) {
  const m = areaMonths(y.days, a, ymd()), max = Math.max(4, ...m.map((x) => x.n)), x = y.areas[a];
  const moves = {}; for (const [d, t] of Object.entries(y.days)) if (d >= y.from) (t.moves[a] || []).forEach((id) => { moves[id] = (moves[id] || 0) + 1; });
  const best = Object.entries(moves).sort((p, q) => q[1] - p[1]).slice(0, 3), last = Object.keys(y.days).filter((d) => y.days[d].main.has(a)).sort().at(-1);
  const W = 320, H = 118, bw = W / 12, top = m.findIndex((q) => q.n === Math.max(...m.map((z) => z.n)));
  sheet(`<div class="sheet-head"><h2>${AREAS[a]}</h2><button class="btn small" data-close>Close</button></div>
    <div class="yr-area">${bodyMap([a], [], { labels: false })}<div><p class="yr-big">${x.main} <span>workout${x.main === 1 ? '' : 's'}</span></p><p class="kv">${x.help ? `Also helped in ${x.help} more. ` : ''}${last ? `Last worked ${esc(fmtDate(last))}.` : ''}</p></div></div>
    <h3 class="h3">Workouts each month</h3>
    <svg class="yr-bars" viewBox="0 0 ${W} ${H + 20}" role="img" aria-label="${m.map((q) => dateName(q.month) + ' ' + q.n).join(', ')}"><line x1="0" x2="${W}" y1="${H}" y2="${H}"/>
      ${m.map((q, i) => { const h = (q.n / max) * (H - 20), X = i * bw + 4, w = bw - 8; return `${q.n ? `<path d="M${X},${H} V${H - h + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 V${H} Z"><title>${dateName(q.month)}: ${q.n}</title></path>` : ''}${q.n && (i === top || i === 11) ? `<text x="${X + w / 2}" y="${H - h - 5}" class="v">${q.n}</text>` : ''}<text x="${X + w / 2}" y="${H + 16}">${dateName(q.month, { month: 'short' })[0]}</text>`; }).join('')}</svg>
    ${best.length ? `<h3 class="h3">Moves that did it</h3><div class="bm-list yr-moves">${best.map(([id, n]) => `<p><b>${esc(EXERCISES[id]?.name || id)}</b><span>${n} time${n === 1 ? '' : 's'}</span></p>`).join('')}</div>` : ''}`);
}
function weightHtml(pts, target) {
  const head = '<h2>Your weight, every 2 weeks</h2>';
  if (!pts.length) return target ? `${head}<div class="note"><b>Weigh in once every 2 weeks</b><p class="yr-p">It takes 10 seconds, and your groups never see it.</p><button class="btn primary" id="yr-weigh">Add my weight</button></div>` : '';
  const a = pts[0], z = pts.at(-1), d = r1(shown(z.kg) - shown(a.kg)), due = weighInDue(pts, ymd()), pr = weightProjection(pts, target, ymd());
  const change = (x) => x === 0 ? 'Same' : `${x < 0 ? 'Down' : 'Up'} ${r1(Math.abs(x))} ${unit()}`;
  const look = pr?.low != null;
  const guess = (kg) => (unit() === 'lb' ? Math.round(shown(kg)) : kg); // a guess doesn't need decimals of a pound
  const say = pr?.reached ? 'You reached your goal weight.' : pr?.flat ? 'Your weight has been steady for the last 2 months.' : pr?.up ? 'Your weight has gone up a little over the last 2 months.' : pr ? (pr.high <= target ? `At this pace you could reach ${wt(target)} within 12 weeks. A guess, not a promise.` : `At this pace, around ${guess(pr.low) === guess(pr.high) ? guess(pr.low) : `${guess(pr.low)} to ${guess(pr.high)}`} ${unit()} by ${dateName(shift(ymd(), 84), { day: 'numeric', month: 'long' })}. A guess, not a promise.`) : '';
  return `${head}<div class="note yr-wt"><p class="yr-big">${wt(z.kg)} ${pts.length > 1 ? `<span>${change(d).toLowerCase()} since ${dateName(a.date, a.date.slice(0, 4) === ymd().slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' })}</span>` : '<span>your first weigh-in</span>'}</p>
    ${pts.length > 2 ? weightChart(pts, target, look ? pr : null) : ''}
    <p class="kv" id="wt-say" aria-live="polite">${esc(say || (pts.length < 3 ? 'Your line starts after 3 weigh-ins.' : 'Tap a dot to see that weigh-in.'))}</p>
    <table class="yr-tab"><thead><tr><th>Weigh-in</th><th class="num">Weight</th><th class="num">Change</th></tr></thead><tbody>${pts.slice(-4).reverse().map((q) => { const b = pts[pts.indexOf(q) - 1]; return `<tr><td>${esc(fmtDate(q.date))}</td><td class="num">${shown(q.kg).toFixed(1)} ${unit()}</td><td class="num">${b ? change(r1(shown(q.kg) - shown(b.kg))) : 'Start'}</td></tr>`; }).join('')}</tbody></table>
    <button class="btn ${due ? 'primary' : ''} wide" id="yr-weigh">${due ? 'Time to weigh in' : 'Add a weigh-in'}</button></div>`;
}
function weightChart(inKg, targetKg, prKg) {
  // everything below is in the unit shown
  const pts = inKg.map((q) => ({ ...q, kg: shown(q.kg) })), target = targetKg && shown(targetKg), pr = prKg && { ...prKg, high: shown(prKg.high), low: shown(prKg.low) };
  const W = 326, H = 170, L = 30, R = pr ? 50 : 14, T = 14, B = 24, t0 = parseYmd(pts[0].date), t1 = parseYmd(pts.at(-1).date);
  const vals = [...pts.map((q) => q.kg), ...(target ? [target] : [])], lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1), step = Math.max(1, Math.ceil((hi - lo) / 4));
  const X = (d) => L + ((parseYmd(d) - t0) / Math.max(1, t1 - t0)) * (W - L - R), Y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B), z = pts.at(-1);
  const ticks = []; for (let v = lo; v <= hi; v += step) if (!target || Math.abs(Y(v) - Y(target)) > 9) ticks.push(v);
  const months = pts.filter((q, i) => i && q.date.slice(0, 7) !== pts[i - 1].date.slice(0, 7)).filter((_, i, l) => i % Math.ceil(l.length / 5) === 0);
  return `<svg class="yr-line-c" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight every 2 weeks, from ${pts[0].kg} to ${z.kg} ${unit()}">
    ${ticks.map((v) => `<line class="g" x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${target ? `<line class="t" x1="${L}" x2="${W}" y1="${Y(target)}" y2="${Y(target)}"/><text x="${L + 4}" y="${Y(target) - 6}" class="v">Goal ${target} ${unit()}</text>` : ''}
    ${pr ? `<path class="p" d="M${X(z.date)},${Y(z.kg)} L${W - 4},${Y(pr.high)} L${W - 4},${Y(pr.low)} Z"/>` : ''}
    <polyline points="${pts.map((q) => `${X(q.date).toFixed(1)},${Y(q.kg).toFixed(1)}`).join(' ')}"/>
    ${pts.map((q, i) => `<g data-pt-i="${i}"><circle class="hit" cx="${X(q.date)}" cy="${Y(q.kg)}" r="12"/><circle cx="${X(q.date)}" cy="${Y(q.kg)}" r="4"/></g>`).join('')}
    ${months.map((q) => `<text x="${X(q.date)}" y="${H - 6}" text-anchor="middle">${dateName(q.date, { month: 'short' })}</text>`).join('')}</svg>`;
}
/* ---------- Progress ---------- */
async function badgesHtml() {
  const { have } = await fun.checkBadges(await myStats());
  return `<h2>Badges</h2><div class="badges">${fun.BADGES.map(([id, e, n, d]) => `<div class="badge ${have[id] ? '' : 'locked'}" title="${esc(d)}"><span>${e}</span><b>${esc(n)}</b><small>${esc(d)}</small></div>`).join('')}</div>`;
}
// Weigh-in without a keyboard: starts at the last numbers. Waist is only saved when it was measured.
async function weighSheet(after) {
  const rows = (await db.all('body').catch(() => [])).sort((a, b) => a.date.localeCompare(b.date)), d = ymd(), today = rows.find((x) => x.date === d) || {};
  const last = (k) => rows.filter((x) => x[k] != null && x.date < d).at(-1)?.[k], lw = last('weight'), lc = last('waist');
  const w = today.weight ?? lw ?? num(state.profile?.weight), c = today.waist ?? lc;
  const u = shownWaist, inch = tallUnit() === 'ft';
  const waistF = () => numField({ name: 'waist', label: 'Waist', note: 'at the belly button, relaxed', val: u(today.waist ?? lc), unit: waistUnit(), min: inch ? 16 : 40, max: inch ? 78 : 200, step: 0.5, lo: u(c ? c - 8 : 60), hi: u(c ? c + 8 : 140), start: inch && !c ? 39 : undefined, base: lc == null ? undefined : u(lc) });
  sheet(`<div class="sheet-head"><h2>Weigh in</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="wf"><p class="kv" style="margin:0">Slide, or tap − and +. Hold to go faster.</p>
      ${weightField({ name: 'weight', label: 'Weight', val: w, min: 30, max: 350, step: 0.1, by: bodyStep(), lo: w ? w - 4 : 40, hi: w ? w + 4 : 160, base: lw })}
      <div id="wst">${today.waist != null ? waistF() : '<button type="button" class="btn wide" id="wadd">＋ Add my waist (once a week)</button>'}</div>
      <p class="err" id="w-err"></p><button class="btn primary wide">Save</button><p class="kv small" style="margin:0;text-align:center">Your groups never see your weight.</p></form>`);
  $('#wadd')?.addEventListener('click', () => { $('#wst').innerHTML = waistF(); });
  $('#wf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, weight = toKg(f.weight.value), wst = f.waist ? keep(f.waist.value, c, shownWaist, toCm) : null;
    if (weight == null && wst == null) { $('#w-err').textContent = 'Slide to set your weight first.'; return; }
    const rec = { date: d, weight, waist: wst }; await db.put('body', rec); sync.body(rec);
    closeSheet(true); toast('Saved'); after?.();
  });
}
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
  const ci = await checkinCard();
  view.innerHTML = `${await yearCard()}${ci}${allBestsHtml(sessions)}${await badgesHtml()}
    <div class="note weighcard"><div><b>${today.weight != null || today.waist != null ? 'Logged today' : 'Morning weigh-in'}</b><p class="kv">${today.weight != null || today.waist != null ? [today.weight != null ? esc(wt(today.weight)) : '', today.waist != null ? 'waist ' + esc(waist(today.waist)) : ''].filter(Boolean).join(' · ') : 'After the toilet, before food.'}</p></div>
      <button class="btn ${today.weight != null ? '' : 'primary'}" id="weigh">${today.weight != null || today.waist != null ? 'Change' : 'Log it'}</button></div>
    <div class="stats">
      <div class="stat"><div class="l">7-day average</div><div class="v">${avg7 ? wt(avg7) : '–'}</div>
        <div class="d ${lost > 0 ? 'down' : lost < 0 ? 'up' : ''}">${lost != null ? (lost >= 0 ? '−' : '+') + wt(Math.abs(lost)) + ' since start' : 'Log a few mornings'}</div></div>
      <div class="stat"><div class="l">Waist</div><div class="v">${waistNow ? waist(waistNow) : '–'}</div>
        <div class="d ${waistFirst - waistNow > 0 ? 'down' : ''}">${waistNow && waistFirst !== waistNow ? (waistFirst - waistNow >= 0 ? '−' : '+') + waist(Math.abs(waistFirst - waistNow)) + ' since first' : 'Weekly'}</div></div>
    </div>
    ${start ? `<div class="note"><b>${pct != null ? r1(Math.max(0, pct)) : 0}% lost</b> of ${wt(start)} start
      <div class="bar"><i style="width:${Math.min(100, Math.max(0, (pct || 0) / 15 * 100))}%"></i></div>
      <span class="kv">10% goal ${wt(g1)} · 15% goal ${wt(g2)}</span></div>` : `<div class="note">Add your start weight in <button class="btn small" id="go-set">Settings</button> to see % lost toward your goals.</div>`}
    ${tg ? `<div class="note"><b>Daily targets:</b> about ${tg.kcal.toLocaleString()} kcal and ${tg.protein} g protein.
      <span class="kv" style="display:block;margin:4px 0 0">Estimated from your setup (maintenance about ${tg.maintain.toLocaleString()} kcal). After 2 weeks, adjust from your real weight trend: aim to lose 0.5 to 1% of body weight a week.</span></div>` : noPlan() || isDraft() ? '' : '<div class="note own"><b>Want a daily calorie guide?</b><p class="kv">Add your height, weight and sex. Only used for this.</p><div class="row"><button class="btn small" id="cal-add">Add them</button></div></div>'}
    <div class="chart" id="chart" aria-label="Weight chart"></div>
    <h2>Weekly averages</h2>${weekTable(ws, wa, sessions)}
    <h2>Entries</h2>
    ${rows.length ? `<table><thead><tr><th>Date</th><th class="num">${unit()}</th><th class="num">Waist (${waistUnit()})</th><th></th></tr></thead><tbody>
      ${rows.slice().reverse().slice(0, 60).map((r) => `<tr><td>${esc(fmtDate(r.date))}</td><td class="num">${shown(r.weight)}</td><td class="num">${shownWaist(r.waist)}</td>
      <td class="num"><button class="btn small" data-del="${esc(r.date)}" aria-label="Delete ${esc(r.date)}">Delete</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">No entries yet.</p>'}`;
  $('#go-set')?.addEventListener('click', openSettings);
  $('#ci-run')?.addEventListener('click', openCheckin);
  $('#cal-add')?.addEventListener('click', bodySheet);
  $('#weigh').addEventListener('click', () => weighSheet(() => { if (state.tab === 'progress') renderProgress(); }));
  $('#year-open').addEventListener('click', () => { renderYear(); scrollTo(0, 0); });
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
  return `<table><thead><tr><th>Week of</th><th class="num">Avg ${unit()}</th><th class="num">Waist (${waistUnit()})</th><th class="num">Sessions</th></tr></thead><tbody>
    ${keys.map((k) => { const x = w[k]; const a = x.wt.length ? shown(x.wt.reduce((t, v) => t + v, 0) / x.wt.length) : '';
      return `<tr><td>${esc(fmtDate(k))}</td><td class="num">${a}</td><td class="num">${shownWaist(x.waist)}</td><td class="num">${x.n}</td></tr>`; }).join('')}</tbody></table>`;
}
let chartRO;
function drawChart(el, inKg, g1kg, g2) {
  const ws = inKg.map((r) => ({ date: r.date, weight: shown(r.weight, 3) })), g1 = g1kg && shown(g1kg, 3); // in the unit shown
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
// 'My workout' is the older name of a workout picked here, and still what the Log my workout button saves
const STRENGTH = 'Strength training', isOwnWorkout = (what) => what === STRENGTH || what === 'My workout';
const ACTIVITIES = [STRENGTH, 'Walk', 'Run', 'Pilates', 'Yoga', 'Tennis', 'Pickleball', 'Padel', 'Golf', 'Bootcamp or class', 'Sport or game', 'Bike', 'Swim', 'Dance', 'Other'];
const dayKey = (d) => 'day:' + d, weekNoteKey = (d) => 'week:' + weekKey(d);
let histMonth = null, histSel = null, histPhotos = false;
const histSeg = () => `<div class="seg" role="tablist">${[['', 'Calendar'], ['1', '📸 Photos']].map(([k, l]) => `<button role="tab" aria-selected="${!!k === histPhotos}" class="${!!k === histPhotos ? 'on' : ''}" data-hm="${k}">${l}</button>`).join('')}</div>`;
const bindHistSeg = () => view.querySelectorAll('[data-hm]').forEach((b) => b.addEventListener('click', () => { histPhotos = !!b.dataset.hm; if (histPhotos) phMonth = null; renderHistory(); }));
async function renderHistory() {
  if (histPhotos) return renderPhotos();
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
  const hk = await db.get('kv', 'health').catch(() => null);
  (hk?.days || []).forEach((h) => { at(h.date).hw = h; });
  if (sync.enabled() && navigator.onLine && (!hk || Date.now() - hk.at > 30 * 60e3) && !renderHistory.busy) {
    renderHistory.busy = true; sync.health().then(() => { renderHistory.busy = false; if (state.tab === 'history') renderHistory(); }).catch(() => { renderHistory.busy = false; });
  }
  const m = histMonth, first = new Date(m.getFullYear(), m.getMonth(), 1), lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysIn; d++) {
    const k = ymd(new Date(m.getFullYear(), m.getMonth(), d)), x = by[k];
    const own = x?.day?.extra?.some((e) => e.pt), marks = x ? [(x.s.length || own) && 'm-tr', x.day?.extra?.some((e) => !e.pt) && 'm-ex', x.v.length && 'm-vd', (x.day?.note || x.s.some((s) => s.notes || Object.values(s.exNotes || {}).some(Boolean))) && 'm-nt', x.b && 'm-wt', x.hw && (x.hw.exercise_min >= 30 || x.hw.workouts > 0) && 'm-hw'].filter(Boolean) : [];
    cells.push(`<button class="cal-d ${k === ymd() ? 'today' : ''} ${k === histSel ? 'sel' : ''} ${x?.s.length || own || (x?.hw && (x.hw.exercise_min >= 30 || x.hw.workouts > 0)) ? 'trained' : x?.day?.extra?.length ? 'active' : ''}" data-d="${k}" aria-label="${esc(fmtDate(k))}${marks.length ? ', has entries' : ''}">
      <span>${d}</span><i>${marks.map((c) => `<b class="${c}"></b>`).join('')}</i></button>`);
  }
  const monthName = m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const trainedThisMonth = Object.entries(by).filter(([k, x]) => k.startsWith(ymd(first).slice(0, 7)) && (x.s.length || x.day?.extra?.length)).length;
  if (histPhotos || state.tab !== 'history') return; // another view was opened meanwhile
  view.innerHTML = `${histSeg()}<div class="cal-head"><button class="btn small" id="pm" aria-label="Previous month">‹</button><h2>${esc(monthName)}</h2><button class="btn small" id="nm" aria-label="Next month">›</button></div>
    <p class="kv">${trainedThisMonth} active day${trainedThisMonth === 1 ? '' : 's'} this month</p>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="cal-w">${d}</span>`).join('')}${cells.join('')}</div>
    <p class="legend big"><span><b class="sq tr"></b>Workout</span><span><b class="sq ex"></b>Walk or sport</span>${[['m-vd', 'Video'], ['m-nt', 'Note'], ['m-wt', 'Weigh-in'], ['m-hw', 'Apple Watch active']].filter(([c]) => cells.some((h) => h.includes(c))).map(([c, l]) => `<span><b class="${c}"></b>${l}</span>`).join('')}</p>
    <div id="dayv"></div>`;
  bindHistSeg();
  $('#pm').addEventListener('click', () => { histMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderHistory(); });
  $('#nm').addEventListener('click', () => { histMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderHistory(); });
  view.querySelectorAll('.cal-d').forEach((b) => b.addEventListener('click', () => { histSel = b.dataset.d; renderHistory(); }));
  renderDay(histSel, by[histSel] || { s: [], b: null, v: [], day: null });
}
const sessionDone = (s) => s.pain != null || s.notes || Object.values(s.log || {}).some((l) => l.some((x) => x.done)) || Object.values(s.exNotes || {}).some(Boolean);
async function renderDay(d, x) {
  const dayRec = x.day || { kind: 'day', date: d, note: '', extra: [] };
  const wk = (await db.get('kv', weekNoteKey(d)).catch(() => null)) || { kind: 'week', week: weekKey(d), note: '' };
  const kgThen = await weightOn(d), photos = Object.fromEntries((await dia.list().catch(() => [])).map((p) => [p.key, p])), used = new Set();
  const pic = (key, attr) => { if (photos[key]) { used.add(key); return dayPhoto(photos[key]); } return `<button class="linkish dp-add" ${attr}>📸 Add a photo</button>`; };
  const sess = x.s.map((s) => {
    const plan = PROGRAM?.days[s.day];
    const rows = Object.entries(s.log || {}).map(([id, sets]) => {
      const done = sets.filter((t) => t.done || t.kg || t.reps);
      const note = s.exNotes?.[id];
      if (!done.length && !note) return '';
      return `<li><b>${esc(EXERCISES[id]?.name || id)}</b>${done.length ? ': ' + done.map((t) => `${esc(wt(t.kg || 0))} × ${esc(t.reps || '?')}`).join(', ') : ''}${note ? `<br><span class="kv">${esc(note)}</span>` : ''}</li>`;
    }).join('');
    return `<div class="note"><b>${esc(s.quick?.name || (s.quick && sessionTitle(s)) || plan?.title || ({ rest: 'Daily routine', back: 'Daily routine' }[s.day] || 'Session ' + s.day))}</b>${s.pain != null ? ` · back pain ${esc(s.pain)}/10` : ''}
      <ul class="loglist">${rows || '<li class="kv">No sets logged</li>'}</ul>${s.notes ? `<p class="kv" style="margin:4px 0 0">${esc(s.notes)}</p>` : ''}${sessionDone(s) && (plan?.items?.length || s.quick) ? calHtml({ what: 'session', mins: planMins(s), bodyKg: kgThen, worn: s.worn }) : ''}</div>${sessionDone(s) && (plan?.items?.length || s.quick) ? wornSlot(s.worn, `data-wsess="${esc(s.id)}"`) : ''}${favSource(s) ? `<button class="linkish fav-h" data-hfav="${esc(s.id)}">${favOf(s) ? '♥ In your favourites' : '♡ Save to do again'}</button>` : ''}${pic(dia.sessionKey(s.id), `data-dps="${esc(s.id)}"`)}`;
  }).join('');
  const vids = x.v.map((v) => `<button class="vrow" data-open="${v.id}"><span>${esc(EXERCISES[v.ex]?.name || 'Clip')}</span>${v.summary?.score != null ? `<span class="rep ${v.summary.score >= 80 ? 'good' : v.summary.score >= 60 ? 'check' : 'fix'}">${v.summary.score}</span>` : ''}</button>`).join('');
  $('#dayv').innerHTML = `<h2>${esc(parseYmd(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    ${sess || x.day?.extra?.length || dayRec.extra?.length ? '<p class="active-day">✓ Active day</p>' : '<p class="kv">Nothing logged yet. Did you walk, play or train? Add it below and it counts.</p>'}
    ${dayRec.extra.map((e, i) => e.pt ? `<div class="note logmap ${areasIn(e).length ? '' : 'nomap'}">${areasIn(e).length ? bodyMap(areasIn(e), [], { labels: false }) : ''}<div><b>${esc(e.what)}</b>${e.focus ? `<p>${esc(e.focus)}</p>` : ''}<p class="kv">${esc(e.mins)} min${e.effort ? ' · ' + esc(e.effort) : ''}${e.note ? '<br>' + esc(e.note) : ''}</p>${calHtml({ ...e, bodyKg: kgThen })}
      <div class="row"><button class="btn small" data-xedit="${i}">${areasIn(e).length ? 'Change' : 'Add areas'}</button><button class="btn small" data-xdel="${i}">Remove</button></div></div></div>${wornSlot(e.worn, `data-wx="${i}"`)}${pic(e.photo, `data-dpx="${i}"`)}` : `<div class="xrow xact"><span><b>${esc(e.what)}</b>${e.mins ? ' · ' + esc(minsText(e.mins)) : ''}${e.effort ? ' · ' + esc(e.effort) : ''}${e.note ? `<br><span class="kv">${esc(e.note)}</span>` : ''}${calHtml({ ...e, bodyKg: kgThen })}</span><span class="row"><button class="btn small" data-aedit="${i}">Change</button><button class="btn small" data-xdel="${i}">Remove</button></span></div>${WORN_FOR.includes(e.what) || e.worn ? wornSlot(e.worn, `data-wx="${i}"`) : ''}${pic(e.photo, `data-dpx="${i}"`)}`).join('')}
    ${sess}
    ${Object.values(photos).filter((p) => p.date === d && !used.has(p.key)).map(dayPhoto).join('')}
    ${x.hw ? `<p class="kv">Apple Watch: ${Number(x.hw.steps || 0).toLocaleString()} steps${x.hw.exercise_min > 0 ? ` · ${esc(x.hw.exercise_min)} exercise min` : ''}${x.hw.workouts > 0 ? ' · workout done' : ''}</p>` : ''}
    ${x.b ? `<p class="kv">Weigh-in: ${x.b.weight != null ? esc(wt(x.b.weight)) : ''}${x.b.waist != null ? ' · waist ' + esc(waist(x.b.waist)) : ''}</p>` : ''}
    ${vids ? `<h3 class="h3">Videos</h3>${vids}` : ''}
    <h3 class="h3">Add a workout, walk or sport</h3>
    <p class="kv" style="margin:0 0 8px">Tap what you did.</p><div class="tchips">${ACTIVITIES.map((a) => `<button type="button" class="chip" data-addact="${esc(a)}">${esc(a)}</button>`).join('')}</div>
    <details class="notes" ${dayRec.note || wk.note ? 'open' : ''}><summary>Notes</summary>
    <h3 class="h3">This day</h3>${noteField({ val: dayRec.note, groups: NOTE.day, attrs: 'id="dnote"', mic: voice.micBtn(), label: 'Day note' })}
    <h3 class="h3">The week of ${esc(fmtDate(weekKey(d)))}</h3>${noteField({ val: wk.note, groups: NOTE.week, attrs: 'id="wnote"', mic: voice.micBtn(), label: 'Week note' })}</details>
    <p class="kv" id="saved" aria-live="polite"></p>`;
  const saveDay = async () => { await db.put('kv', dayRec, dayKey(d)); sync.day(dayRec); };
  const flash = () => { const s = $('#saved'); if (s) { s.textContent = 'Saved'; setTimeout(() => { if (s.isConnected) s.textContent = ''; }, 1500); } };
  $('#dnote').addEventListener('change', async (e) => { dayRec.note = e.target.value; await saveDay(); flash(); });
  $('#wnote').addEventListener('change', async (e) => { wk.note = e.target.value; await db.put('kv', wk, weekNoteKey(d)); sync.week(wk); flash(); });
  view.querySelectorAll('[data-addact]').forEach((b) => b.addEventListener('click', () => (b.dataset.addact === STRENGTH ? ptSheet(d, null, STRENGTH) : activitySheet(d, null, b.dataset.addact))));
  view.querySelectorAll('[data-aedit]').forEach((b) => b.addEventListener('click', () => activitySheet(d, +b.dataset.aedit)));
  view.querySelectorAll('[data-xedit]').forEach((b) => b.addEventListener('click', () => ptSheet(d, +b.dataset.xedit)));
  view.querySelectorAll('[data-xdel]').forEach((b) => b.addEventListener('click', async () => { const [was] = dayRec.extra.splice(+b.dataset.xdel, 1); await saveDay(); renderHistory(); if (photos[was?.photo]) toast('Removed. Its photo is still in your photo diary.'); }));
  bindDayPhotos($('#dayv'), photos);
  view.querySelectorAll('[data-dps]').forEach((b) => b.addEventListener('click', () => photoSheet(null, { own: true, target: sessionTarget(x.s.find((s) => s.id === b.dataset.dps)) })));
  view.querySelectorAll('[data-dpx]').forEach((b) => b.addEventListener('click', () => photoSheet(null, { own: true, target: extraTarget(d, +b.dataset.dpx, dayRec.extra[+b.dataset.dpx]) })));
  view.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => showResult(+b.dataset.open)));
  view.querySelectorAll('[data-wx]').forEach((b) => b.addEventListener('click', () => wornSheet(dayRec.extra[+b.dataset.wx].worn, async (w) => { dayRec.extra[+b.dataset.wx].worn = w; await saveDay(); })));
  view.querySelectorAll('[data-hfav]').forEach((b) => b.addEventListener('click', () => heartTap(x.s.find((s) => s.id === b.dataset.hfav))));
  view.querySelectorAll('[data-wsess]').forEach((b) => b.addEventListener('click', () => wornSheet(x.s.find((s) => s.id === b.dataset.wsess).worn, (w) => saveSessionWorn(b.dataset.wsess, w))));
}

/* ---------- Worn weights (wrist, arm, leg, vest) and the calorie estimate ---------- */
const planMins = (s) => +s?.quick?.est || +state.profile?.minutes || 45; // a quick workout carries its own length
async function weightOn(date) {
  const rows = (await db.all('body').catch(() => [])).filter((r) => r.weight).sort((a, b) => a.date.localeCompare(b.date));
  return (rows.filter((r) => r.date <= date).at(-1) || rows[0])?.weight || num(state.profile?.weight);
}
function calHtml(a) {
  const c = calories(a); if (!c) return '';
  return `<p class="cal-est"><b>About ${c.kcal} calories</b>${c.extra ? `<br><span class="kv">${extraText(c.extra)}</span>` : ''}</p>`;
}
// what they wore, or a quiet way to add it later
const wornSlot = (w, attr) => wornCard(w, attr) || (state.settings.wornAsk === false ? '' : `<button class="linkish wn-add" ${attr}>＋ Add weights I wore</button>`);
async function setTallTo(u) { setTallUnit(u); state.settings = { ...state.settings, tall: u }; await db.put('kv', state.settings, 'settings'); }
async function setUnitTo(u) { setUnit(u); state.settings = { ...state.settings, unit: u }; await db.put('kv', state.settings, 'settings'); }
async function rememberWorn(w) { if (w.items) { state.settings = { ...state.settings, wornLast: w }; await db.put('kv', state.settings, 'settings'); } }
async function saveSessionWorn(id, w) {
  const s = state.session?.id === id ? state.session : await db.get('sessions', id); if (!s) throw new Error('No session');
  s.worn = w; await db.put('sessions', s);
}
// change a saved answer from the calendar
function wornSheet(old, save) {
  sheet('<div class="sheet-head"><span></span><button class="btn small" data-close>Close</button></div><div id="wornq"></div>');
  askWorn($('#wornq'), { old: old?.items ? old : { none: true }, last: state.settings.wornLast, save: async (w) => { await save(w); await rememberWorn(w); }, onUnit: setUnitTo, done: () => { closeSheet(true); toast('Weights updated'); go(state.tab); return ''; } });
}
// the daily question; activity = what the calories are worked out from
function wornAsk(root, activity, save, title, after, date = ymd()) {
  if (!root || state.settings.wornAsk === false) return;
  askWorn(root, { title, last: state.settings.wornLast, save: async (w) => { await save(w); await rememberWorn(w); }, onUnit: setUnitTo,
    never: async () => { state.settings = { ...state.settings, wornAsk: false }; await db.put('kv', state.settings, 'settings'); },
    done: async (w) => { if (after) setTimeout(() => after(w)); return w.items ? `<div class="note wn-done"><p>✓ ${esc(wornText(w))}</p>${calHtml({ ...activity, bodyKg: await weightOn(date), worn: w })}</div>${after ? '<button class="btn primary wide" id="wn-ok">Done</button>' : ''}` : ''; } });
}
// Home asks about the last thing logged today, until it is answered
const WORN_FOR = ['Walk', 'Run', 'Pilates', 'Yoga', 'Dance', STRENGTH, 'My workout', 'Bootcamp or class'];
const wornDue = (e) => !!e && !e.worn && WORN_FOR.includes(e.what) && state.settings.wornAsk !== false;
function askWornFor(root, date, i, e, after) {
  const name = isOwnWorkout(e.what) ? 'workout' : e.what === 'Bootcamp or class' ? 'class' : e.what.toLowerCase();
  wornAsk(root, e, async (w) => {
    const now = await db.get('kv', dayKey(date)); if (now?.extra?.[i]?.what !== e.what) throw new Error('Changed'); // removed meanwhile
    now.extra[i].worn = w; await db.put('kv', now, dayKey(date));
  }, { run: 'Did you wear weights on your run?', walk: 'Did you wear weights on your walk?' }[name] || `Did you wear weights for your ${name}?`, after, date);
}
let wornDraw = null;
async function askWornToday() {
  const rec = await db.get('kv', dayKey(ymd())).catch(() => null), e = rec?.extra?.at(-1);
  if (wornDue(e)) askWornFor($('#worn-home'), ymd(), rec.extra.length - 1, e);
}
// right after saving the details, in the same sheet, so nobody has to go and look for it. False when there is nothing to ask.
async function wornNext(date, i, then = () => go(state.tab)) {
  const e = (await db.get('kv', dayKey(date)).catch(() => null))?.extra?.[i]; if (!wornDue(e)) return false;
  sheet(`<div class="sheet-head"><h2>✓ ${isOwnWorkout(e.what) ? 'Workout' : esc(e.what)} saved</h2><button class="btn small" data-close>Close</button></div><div id="wornq"></div>`, then);
  askWornFor($('#wornq'), date, i, e, (w) => { if (!w.items) closeSheet(); });
  $('#wornq').addEventListener('click', (ev) => { if (ev.target.id === 'wn-ok') closeSheet(); });
  return true;
}

/* ---------- Apple Watch via an iPhone Shortcut (watch.js) ---------- */
const watchSteps = async () => (await import('./watch.js')).watchSheet({ sheet, esc, android: ANDROID, today: ymd, dayName, day0: (n) => ymd(new Date(Date.now() - n * 864e5)) });

const ANDROID = /Android/i.test(navigator.userAgent), IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const WATCH = ANDROID ? 'Connect a watch' : 'Connect Apple Watch';
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
function installHtml() {
  if (STANDALONE) return '';
  if (installEvt) return '<h2>Install</h2><button class="btn primary wide" id="inst">Add FitBurrow to your home screen</button>';
  if (IOS) return '<h2>Install</h2><p class="kv">In Safari, tap the button with three lines or three dots next to the address, then <b>Share</b>, then <b>Add to Home Screen</b>. It then opens full screen like an app and works offline.</p>';
  if (ANDROID) return '<h2>Install</h2><p class="kv">In Chrome, tap the ⋮ menu, then <b>Add to Home screen</b> (or <b>Install app</b>). It then opens full screen like an app and works offline.</p>';
  return '';
}

/* ---------- Day / Night theme ---------- */
const theme = () => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } };
const DARK = matchMedia('(prefers-color-scheme: dark)');
function setTheme(t) {
  try { if (t === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', t); } catch { /* private mode */ }
  document.documentElement.style.colorScheme = t === 'auto' ? '' : t;
  const dark = t === 'dark' || (t === 'auto' && DARK.matches);
  if (dark !== night) { night = dark; document.querySelectorAll('img[src^="demos/"]').forEach((i) => { i.src = i.getAttribute('src').replace(/^demos\/(dark\/)?/, dark ? 'demos/dark/' : 'demos/'); }); }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0c1a17' : '#f4f3ee');
}
setTheme(theme());
DARK.addEventListener?.('change', () => setTheme(theme())); // the phone went from day to night

/* ---------- Today hero: weekly ring, streak, one big button ---------- */
const weeklyTarget = () => Math.max(2, Math.min(5, Object.keys(PROGRAM.days).length || state.profile?.days || 3));
async function myStats() {
  const a = await fun.activeDays(sessionDone), last = [...a.days].filter((d) => d <= ymd()).sort().pop() || '';
  // an "until I'm back" break ends by itself with the next workout or walk
  const list = br.settle(state.settings.breaks, last); if (JSON.stringify(list) !== JSON.stringify(state.settings.breaks || [])) await saveBreaks(list);
  const st = fun.stats(a.days, weeklyTarget(), list);
  const vids = await db.count('videos').catch(() => 0), cheers = (await db.get('kv', 'cheersGiven').catch(() => null)) || 0;
  const races = Object.values((await db.get('kv', 'buddyDone').catch(() => null)) || {});
  return { ...st, days: a.days, workouts: a.workouts, videos: vids, cheers, races: races.length, homes: races.filter((x) => x === 'home').length };
}
/* ---------- Taking a break, and an easy way back ---------- */
async function saveBreaks(list) {
  state.settings = { ...state.settings, breaks: list }; await db.put('kv', state.settings, 'settings');
  refreshUnread(true); // takes the dates to the server, so no friend is asked about someone who is away
}
// What Home should say first: a break that is running, a welcome back, or the usual week
async function homeMood() { const st = await myStats(), brk = br.current(state.settings.breaks); return { st, brk, back: !brk && br.backAfter(state.settings.breaks, st.last) }; }
// Would the streak still be alive if the days since the last activity were a break?
const lostStreak = (st) => { const t = fun.stats(st.days, st.target, br.add(state.settings.breaks, br.shift(st.last, 1), daysAgo(1))).streak; return t > st.streak ? t : 0; };
// The wombat from the app icon, asleep under a blanket in a lamplit burrow
const NAP = `<svg class="nap" viewBox="0 0 350 190" aria-hidden="true"><defs><linearGradient id="npSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="bw-s1"/><stop offset="1" class="bw-s2"/></linearGradient>
  <radialGradient id="npGlow" cx=".5" cy=".45"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".6" stop-color="#f6b440"/><stop offset="1" stop-color="#d98a1e"/></radialGradient><clipPath id="npRoom"><ellipse cx="175" cy="120" rx="112" ry="58"/></clipPath></defs>
  <rect width="350" height="190" class="np-sky"/><path d="M306 12a13 13 0 1 0 12 19a11 11 0 0 1-12-19Z" fill="#fbefc8"/><g fill="#fbefc8"><circle cx="42" cy="17" r="1.6"/><circle cx="98" cy="27" r="1.3"/><circle cx="150" cy="13" r="1.6"/><circle cx="216" cy="24" r="1.3"/><circle cx="262" cy="14" r="1.6"/></g>
  <path d="M0 50Q90 34 175 46T350 44V190H0Z" fill="url(#npSoil)"/><path d="M0 50Q90 34 175 46T350 44V56Q260 52 175 58T0 62Z" class="bw-grass"/>
  <path d="M28 50Q36 104 92 122" fill="none" class="bw-tun" stroke-width="18" stroke-linecap="round"/>
  <ellipse cx="175" cy="120" rx="112" ry="58" fill="url(#npGlow)"/>
  <g clip-path="url(#npRoom)"><ellipse cx="175" cy="158" rx="82" ry="15" fill="#fff6df"/>
    <g transform="translate(124 75) scale(.2)"><path d="M92 210Q84 112 150 116Q176 140 178 176Z" fill="#6b5646"/><path d="M420 210Q428 112 362 116Q336 140 334 176Z" fill="#6b5646"/><path d="M112 190Q110 140 146 140Q158 156 158 176Z" fill="#c2ab95"/><path d="M400 190Q402 140 366 140Q354 156 354 176Z" fill="#c2ab95"/>
      <path d="M150 150H362Q440 150 446 240V330Q446 440 340 448H172Q66 440 66 330V240Q72 150 150 150Z" fill="#957e6b"/><path d="M68 214Q256 186 444 214V250Q256 222 68 250Z" fill="#13a78c"/>
      <path d="M140 288Q166 312 192 288M320 288Q346 312 372 288" stroke="#1d130c" stroke-width="11" fill="none" stroke-linecap="round"/><ellipse cx="120" cy="340" rx="26" ry="16" fill="#e98a7a" opacity=".5"/><ellipse cx="392" cy="340" rx="26" ry="16" fill="#e98a7a" opacity=".5"/>
      <path d="M150 360Q150 318 200 316H312Q362 318 362 360V392Q362 446 300 446H212Q150 446 150 392Z" fill="#c2ab95"/><path d="M176 352Q176 324 210 322H302Q336 324 336 352V368Q336 404 300 406H212Q176 404 176 368Z" fill="#2a211b"/></g>
    <path d="M88 182Q90 154 134 153Q175 162 216 153Q260 154 262 182Z" fill="#0b7a67"/><path d="M96 162Q112 153 134 153Q175 162 216 153Q238 153 254 162" fill="none" stroke="#3fe0c2" stroke-width="5" stroke-linecap="round"/></g>
  <g class="np-z" fill="#5a3f2c" font-weight="900"><text x="222" y="104" font-size="15">z</text><text x="234" y="93" font-size="19">z</text><text x="248" y="106" font-size="12">z</text></g></svg>`;
function breakHero({ st, brk }) {
  return `<section class="hero away rest">${NAP}<div class="rest-t"><p class="hero-k">Taking a break</p><p class="rest-h">${st.streak ? `Rest up. Your ${st.streak}-week streak is safe.` : 'Rest up. See you soon.'}</p>
    <p class="rest-d">${brk.until ? `Back on ${esc(fmtDate(br.shift(brk.until, 1)))}` : 'Back whenever you\'re ready'}</p>${st.today ? '' : '<button class="btn primary wide big" id="brk-end">I\'m back</button><p class="kv">Ready sooner? Tap it any time.</p>'}</div></section>`;
}
function awayHero({ st }) {
  const text = ['👋', `Welcome back${state.profile.name ? ', ' + state.profile.name.trim().split(/\s+/)[0] : ''}`, noPlan() ? 'Good to see you! A 10-minute walk is plenty for today.' : 'Good to see you! 10 easy minutes is plenty for today.', st.streak ? `🔥 Your ${st.streak}-week streak is safe` : ''];
  const lost = lostStreak(st);
  return `<section class="hero away"><span class="hero-e" aria-hidden="true">${text[0]}</span><div><p class="hero-k">${esc(text[1])}</p><p class="hero-m">${esc(text[2])}</p>${text[3] ? `<p class="hero-s">${esc(text[3])}</p>` : ''}
    ${lost ? `<button class="linkish" id="brk-keep">Away or not well? Keep my ${lost}-week streak</button>` : ''}</div></section>`;
}
// Groups are told about a break unless the person unticks them, which they can do each time. The groups that were told also hear "I'm back", so nobody keeps waiting.
let telling = Promise.resolve();
const breakTold = async () => { const ids = state.settings.breakTold || [], gs = ids.length ? await myGroups() : []; return gs.filter((g) => ids.includes(g.id)); };
const saveTold = async (ids) => { state.settings = { ...state.settings, breakTold: ids }; await db.put('kv', state.settings, 'settings'); };
async function tellGroups(ids, text) {
  const sent = []; for (const g of ids) { try { await sync.chatSend(g, text); sent.push(g); } catch { /* the toast says so */ } }
  toast(sent.length === ids.length ? `✓ ${ids.length > 1 ? 'Your groups know' : 'Your group knows'}` : sent.length ? 'Some of your groups couldn\'t be told. You can write to them in Chat.' : `Couldn't tell your ${ids.length > 1 ? 'groups' : 'group'}. You can write to them in Chat.`);
  return sent;
}
async function startBreak(until, ids) {
  await saveBreaks(br.add(state.settings.breaks, ymd(), until)); await saveTold([]);
  if (ids.length) telling = tellGroups(ids, until ? `☕ I'm taking a break. Back on ${fmtDate(br.shift(until, 1))}!` : '☕ I\'m taking a break. I\'ll be back when I\'m ready!').then(saveTold);
}
async function endBreak() {
  await saveBreaks(br.end(state.settings.breaks)); state.day = null;
  telling = telling.then(async () => { const ids = (await breakTold()).map((g) => g.id); await saveTold([]); if (ids.length) await tellGroups(ids, '👋 I\'m back from my break!'); });
}
async function breakSheet() {
  const racing = ((await db.get('kv', 'inbox').catch(() => null))?.buddies || []).some((x) => bud.info(x, ymd()).kind === 'live');
  const groups = sync.enabled() ? await myGroups() : [], tags = await groupTags();
  let pick = 7; const opts = [[3, '3 days'], [7, '1 week'], [14, '2 weeks'], [0, 'Until I\'m back']];
  sheet(`<div class="sheet-head"><h2>Take a break</h2><button class="btn small" data-close>Close</button></div>
    <p>Holiday, sick, or just need a rest? Your streak waits for you.${racing ? ' Your buddy week stops too, with no dare.' : ''}</p>
    <p class="lbl">How long?</p><div class="brk-o">${opts.map(([n, l]) => `<button type="button" data-brk="${n}">${l}</button>`).join('')}</div>
    <p class="kv" id="brk-when" role="status"></p>
    ${groups.length ? `<label class="check"><input type="checkbox" id="brk-all" checked> <span><b>${groups.length > 1 ? 'Let my groups know' : `Let ${esc(tags[groups[0].id] || groups[0].name)} know`}</b></span></label><div class="brk-g" ${groups.length > 1 ? '' : 'hidden'}>${groups.map((g) => `<label class="check"><input type="checkbox" name="bt" value="${esc(g.id)}" checked> <span>${esc(tags[g.id] || g.name)}</span></label>`).join('')}</div><p class="kv" id="brk-tell" role="status"></p>` : ''}
    <button class="btn primary wide big" id="brk-go">Start my break</button>`);
  const told = () => [...document.querySelectorAll('#sheet [name=bt]:checked')].map((x) => x.value);
  const until = () => (pick ? br.shift(ymd(), pick - 1) : '');
  const paint = () => { document.querySelectorAll('[data-brk]').forEach((b) => { const on = +b.dataset.brk === pick; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('#brk-when').textContent = pick ? `Starts today. Back on ${fmtDate(br.shift(until(), 1))}. You can come back sooner.` : 'Starts today. It ends with your next workout or walk.';
    if (groups.length) $('#brk-tell').textContent = !told().length ? 'Nobody will be told.' : `They'll get a chat message that you're on a break${pick ? ` until ${fmtDate(br.shift(until(), 1))}` : ''}, and another when you tap "I'm back". It never says why.`; };
  document.querySelectorAll('[data-brk]').forEach((b) => b.addEventListener('click', () => { pick = +b.dataset.brk; paint(); })); const ticks = [...document.querySelectorAll('#sheet [name=bt]')], all = $('#brk-all');
  all?.addEventListener('change', () => { ticks.forEach((x) => { x.checked = all.checked; }); paint(); });
  ticks.forEach((x) => x.addEventListener('change', () => { all.checked = told().length > 0; paint(); })); paint();
  $('#brk-go').addEventListener('click', async (e) => { e.currentTarget.disabled = true; await startBreak(until(), told()); closeSheet(true); go('today'); });
}
function bindBreak() {
  $('#brk-new')?.addEventListener('click', breakSheet);
  $('#brk-end')?.addEventListener('click', async (e) => { e.currentTarget.disabled = true; await endBreak(); renderToday(); });
  $('#brk-keep')?.addEventListener('click', async () => { const { last } = await myStats(); await saveBreaks(br.add(state.settings.breaks, br.shift(last, 1), daysAgo(1))); fun.buzz(); await renderToday(); toast('🔥 Your streak is safe'); });
  const ten = async () => {
    const b = $('#hero-ten'); if (b) b.disabled = true;
    await makeQuick({ areas: ['legs', 'chest', 'core', 'glutes'], mins: 10, easy: true, place: 'bodyweight', seed: new Date().getDate() });
    state.open = state.quick?.items[0]?.id || null; await renderToday(); $('#q-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('#hero-ten')?.addEventListener('click', () => { if (!gate(ten)) ten(); });
  $('#hero-walk')?.addEventListener('click', () => quickLog(QUICK.findIndex((q) => q[1] === 'Walk'), 10));
}
async function heroHtml(mood, goalCard = '') {
  const { st, brk, back } = mood, k = autoDay(), planned = PROGRAM.days[k];
  const doneToday = st.today, left = Math.max(0, st.target - st.week);
  const msg = st.week >= st.target ? 'Weekly goal done! Anything more is a bonus.' : doneToday ? `Done for today. ${left} more active day${left > 1 ? 's' : ''} this week.` : `${left} active day${left > 1 ? 's' : ''} to go this week.`;
  const inGroups = sync.enabled() && (await myGroups()).length > 0;
  const going = state.quick && !state.quickDone;
  const btn = brk && !doneToday ? '' : back && noPlan() ? '<button class="btn primary wide big" id="hero-walk">🚶 I walked for 10 minutes</button>'
    : back && !going ? '<button class="btn primary wide big" id="hero-ten">Start 10 easy minutes ▸</button>'
    : isDraft() ? `<button class="btn primary wide big" id="hero-go" data-go="${k in PROGRAM.days ? k : nextDay(new Date())}">Start my first workout ▸</button><p class="kv small pv-first">First, a few quick questions so it's safe for you.</p>`
    : doneToday ? (inGroups ? '<button class="btn primary wide big" id="hero-photo">📸 Share your workout photo</button>' : (await photoTarget()).title ? '<button class="btn primary wide big" id="hero-photo">📸 Add a photo of it</button>' : '')
    : ownCoach() && !(back && going) ? '<button class="btn primary wide big" data-pt>🏋️ Log my workout</button>'
    : going ? '<button class="btn primary wide big" id="hero-go" data-go="quick">Start ' + esc(state.quick.name || 'quick workout') + ' ▸</button>'
    : planned ? `<button class="btn primary wide big" id="hero-go" data-go="${k}">Start ${esc(planned.title)} ▸</button>` : '<button class="btn primary wide big" data-quick>⚡ Build a quick workout</button>';
  const recover = doneToday ? '<button class="btn wide rc-btn" id="hero-rec">🧊 Find recovery near me</button>' : '';
  return `${brk ? breakHero(mood) : back ? awayHero(mood) : `<section class="hero">${fun.ring(st.week, st.target)}
    <div><p class="hero-k">This week</p><p class="hero-m">${esc(msg)}</p><p class="hero-s">${st.streak ? `🔥 ${st.streak}-week streak` : 'Hit your goal this week to start a streak'}</p>
    <p class="hero-r">Rest days never break your streak.</p><button class="btn small" id="brk-new">☕ Take a break</button></div></section>`}${goalCard}${btn}${recover}<div id="worn-home"></div>
    <div class="quick"><p class="hero-k">${brk ? 'Moved a little anyway?' : 'Workout, walk or sport today?'}</p><p class="kv quick-s">Tap it. It counts as an active day.</p><div class="quick-row">${QUICK.map(([e, w, m], i) => `<button class="qk" data-qk="${i}"><span>${e}</span>${esc(w)}</button>`).join('')}</div></div>`;
}
const QUICK = [['🏋️', STRENGTH, 60], ['🚶', 'Walk', 30], ['🏃', 'Run', 30], ['🎾', 'Tennis', 60], ['🏓', 'Pickleball', 60], ['🎾', 'Padel', 60], ['⛳', 'Golf', 270], ['🚴', 'Bike', 30], ['🏊', 'Swim', 30], ['🤸', 'Pilates', 45], ['🧘', 'Yoga', 30], ['⚽', 'Sport', 60], ['💃', 'Dance', 30]];
// Logs something in one tap, and offers to add details or take it back
async function tapLog(d, item, icon) {
  const load = async () => (await db.get('kv', dayKey(d)).catch(() => null)) || { kind: 'day', date: d, note: '', extra: [] };
  const rec = await load(), idx = (rec.extra || []).length, name = item.pt ? 'Workout' : item.what;
  rec.extra = [...(rec.extra || []), item];
  await db.put('kv', rec, dayKey(d)); sync.day(rec); fun.buzz(); fun.confetti();
  const far = !item.pt && (await chalFor(item.what)).length > 0;
  const undo = async () => { const r = await load(); if (r.extra?.[idx]?.what !== item.what) return; r.extra.splice(idx, 1); await db.put('kv', r, dayKey(d)); sync.day(r); if (state.tab === 'friends') renderFriends(); else renderToday(); };
  toast(far ? `${icon} ${name} logged. Add how far, so it counts in your challenge` : `${icon} ${name} logged · ${minsText(item.mins)}`, [[far ? 'Add how far' : 'Add details', () => (item.pt ? ptSheet(d, idx) : activitySheet(d, idx))], ['Undo', undo]]);
}
async function quickLog(i, short) {
  const [e, what, usual] = QUICK[i], mins = short || usual, d = ymd();
  if (what === STRENGTH) return ptSheet(d, null, STRENGTH);
  await tapLog(d, { what, mins, note: '' }, e);
  badgeCheckQuiet(); await renderToday(); await wornDraw;
  $('#worn-home .wn-ask')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
// what people usually want to write down, as taps
const NOTE = {
  exercise: [{ label: 'Next time', opts: ['Go heavier', 'Go lighter', 'Same again', 'Check my form'] }],
  workout: [{ label: 'Anything to remember?', hint: 'tap any', opts: ['Felt strong', 'Tired', 'Slept badly', 'Too easy', 'Too hard', 'Short on time'] }],
  own: [{ label: 'Anything to remember?', hint: 'optional', opts: ['Felt strong', 'Tired', 'New personal best', 'Something is sore', 'Short on time'] }],
  day: [{ label: 'How was it?', opts: ['Slept well', 'Slept badly', 'Lots of energy', 'Low energy', 'Ate well', 'Sore'] }],
  week: [{ label: 'How did it go?', opts: ['Good week', 'Busy week', 'Hard week', 'Moved more', 'Need more sleep', 'Do more next week'] }],
};
const MINS = [10, 20, 30, 45, 60, 90], LONG_MINS = [30, 60, 90, 120, 180, 240, 270, 300]; // 18 holes of golf take 4.5 to 5 hours
const minsText = (m) => (m >= 120 && m % 30 === 0 ? `${m / 60} hours` : `${m} min`);
const minsField = (v, what) => { const all = ['Golf', 'Sport', 'Sport or game'].includes(what) ? LONG_MINS : MINS, list = all.includes(+v) || !v ? all : [...all, +v].sort((a, b) => a - b); return `<div class="mins"><p class="lbl">How long?</p>${pickField({ name: 'mins', label: 'How long', val: v || '', opts: list.map((m) => [m, minsText(m)]), own: '' })}</div>`; };
// add or change a walk, sport or class: minutes, distance and how it felt, all by tapping
async function activitySheet(date, at, what, start = {}) {
  const load = async () => (await db.get('kv', dayKey(date)).catch(() => null)) || { kind: 'day', date, note: '', extra: [] };
  const old = at == null ? null : (await load()).extra?.[at]; if (at != null && !old) return;
  what = old?.what || what; const q = QUICK.find((x) => x[1] === what);
  const asks = await chalFor(what), was = /^[\d.,]+ (km|m|miles?)(?=$|, | · )/.exec(old?.note || '')?.[0], far = cha.farOpts(what, [was, ...asks.map(cha.amtText)]);
  const groups = [...(far ? [{ label: 'How far?', hint: asks.length ? 'your challenge needs it' : 'optional', opts: far, one: 1 }] : []), ...(what === 'Golf' ? [{ label: 'What did you play?', hint: 'optional', opts: ['9 holes', '18 holes', 'Driving range'], one: 1 }] : []), { label: 'How was it?', hint: 'tap any', opts: ['Felt good', 'Easy', 'Hard work', 'With family', 'With friends'] }];
  sheet(`<div class="sheet-head"><h2>${q ? q[0] + ' ' : ''}${esc(what)}</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="acts">${minsField(old?.mins || start.mins || q?.[2] || 30, what)}
      ${noteField({ name: 'note', val: old?.note ?? start.note, groups, mic: voice.micBtn(), label: 'Activity note' })}
      <button class="btn primary wide">Save</button></form>`);
  $('#acts').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, rec = await load(), item = { ...old, what, mins: num(f.mins.value) || 30, note: f.note.value.trim() };
    rec.extra = [...(rec.extra || [])]; if (old) rec.extra[at] = item; else rec.extra.push(item);
    await db.put('kv', rec, dayKey(date)); sync.day(rec); fun.buzz();
    if (!old) badgeCheckQuiet();
    if (await wornNext(date, old ? at : rec.extra.length - 1)) return;
    closeSheet(true); toast(old ? 'Saved' : `${what} logged`, old ? [] : [['📸 Add a photo', () => photoSheet(null, { own: true, target: extraTarget(date, rec.extra.length - 1, item) })]]); go(state.tab);
  });
}
let toastT = 0;
function toast(text, actions = []) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.innerHTML = `<span>${esc(text)}</span>${actions.map(([l], i) => `<button data-ta="${i}">${esc(l)}</button>`).join('')}`;
  t.querySelectorAll('[data-ta]').forEach((b) => b.addEventListener('click', () => { t.classList.remove('on'); actions[b.dataset.ta][1](); }));
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 6000);
}
async function celebrate(s, day) {
  fun.confetti(); fun.buzz([20, 40, 20]);
  const st = await myStats(), { fresh } = await fun.checkBadges(st);
  const groups = sync.enabled() ? await myGroups() : [], tags = await groupTags();
  const bests = s.pain > 3 ? [] : await sessionBests(s); // no cheering on heavier weights when something hurts
  sheet(`<div class="celebrate"><div class="big-emoji">🎉</div><h2>Workout done!</h2>
    <p>${st.week} of ${st.target} active days this week${st.streak ? ` · 🔥 ${st.streak}-week streak` : ''}.</p>
    ${fresh.map((id) => { const b = fun.badge(id); return `<div class="badge new"><span>${b[1]}</span><b>${esc(b[2])}</b><small>${esc(b[3])}</small></div>`; }).join('')}
    ${bestsHtml(bests, groups, tags)}
    <div id="wornq"></div>
    <button class="btn primary wide" id="cel-photo">📸 ${groups.length ? 'Share a photo with your group' : 'Add a photo'}</button>
    ${day && !s.guide?.cool && !(s.pain > 3) ? `<button class="btn wide rc-btn" id="cel-cool">🌿 Cool down · ${guideMins(guideFor('cool', day))} min</button>` : ''}
    <button class="btn wide rc-btn" id="cel-rec">🧊 Find recovery near me</button>
    ${!favSource(s) || favOf(s) ? '' : '<button class="btn wide" id="cel-fav" style="margin-top:8px">♡ Save to do again</button>'}
    <button class="btn wide" data-close style="margin-top:8px">Done</button></div>`);
  $('#cel-fav')?.addEventListener('click', async (e) => { const b = e.currentTarget; b.disabled = true; await addFav(s); b.textContent = '♥ Saved to your favourites'; if (state.tab === 'today') renderToday(); });
  bindBests(bests, groups);
  $('#cel-photo').addEventListener('click', () => photoSheet(null, { own: !groups.length, target: sessionTarget(s) }));
  $('#cel-cool')?.addEventListener('click', () => { const back = sheetBack(); guideSheet('cool', { s, d: day, back: () => { back(); if (s.guide?.cool) $('#cel-cool')?.remove(); } }); });
  $('#cel-rec').addEventListener('click', () => recoverySheet(sheetBack()));
  wornAsk($('#wornq'), { what: 'session', mins: planMins(s) }, (w) => saveSessionWorn(s.id, w)); // not state.session: a finished day is locked and Home has moved on
}

/* ---------- Recovery near me: opens Google Maps, no location used here ---------- */
// back: returns to the screen it was opened from (the finish screen), with its answers still there
async function recoverySheet(back, sent = false) {
  const groups = sync.enabled() ? await myGroups() : [];
  sheet(`<div class="sheet-head"><h2>Recovery near me</h2><button class="btn small" ${back ? 'id="rc-back">‹ Back' : 'data-close>Close'}</button></div>
    ${recoveryHtml(sent ? 'sent' : groups.length ? 'ask' : '', navigator.onLine)}`);
  $('#rc-back')?.addEventListener('click', back);
  $('#rc-invite')?.addEventListener('click', () => recoveryInvite(back));
}
async function recoveryInvite(back) {
  const groups = await myGroups(), tags = await groupTags(), one = groups.length === 1;
  sheet(`<div class="sheet-head"><h2>Invite my group</h2><button class="btn small" id="ri-back">‹ Back</button></div>
    <form class="form" id="rif">${pickField({ name: 'm', label: 'Message', val: RECOVERY_SAY[0], opts: RECOVERY_SAY, own: 'Write my own', max: 200 })}
    <p class="lbl">Send to the chat of</p>${groups.map((g) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.id)}" ${one ? 'checked' : ''}> <span>${esc(tags[g.id] || g.name)}</span></label>`).join('')}
    <p class="err" id="ri-err"></p><button class="btn primary wide">Send</button></form>`);
  $('#ri-back').addEventListener('click', () => recoverySheet(back));
  $('#rif').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, m = f.m.value.trim(), picked = [...f.querySelectorAll('[name=g]:checked')], btn = f.querySelector('.primary');
    if (!m || !picked.length) { $('#ri-err').textContent = m ? 'Pick at least one group.' : 'Write a message first.'; return; }
    btn.disabled = true; btn.textContent = 'Sending…'; $('#ri-err').textContent = '';
    // a group that got it is unticked, so trying again after an error never sends it twice
    try { for (const x of picked) { await sync.chatSend(x.value, m); x.checked = false; } if (f.isConnected && $('#sheet').open) recoverySheet(back, true); else toast('Sent to your group 💚'); }
    catch (er) { $('#ri-err') && ($('#ri-err').textContent = er.message); btn.disabled = false; btn.textContent = 'Send'; }
  });
}
async function badgeCheckQuiet() { const { fresh } = await fun.checkBadges(await myStats()); if (fresh.length) fun.confetti(); }

/* ---------- Profile picture: a fun avatar or your own photo ---------- */
const AVATARS = ['🐰', '🦘', '🦔', '🦁', '🐯', '🐻', '🦊', '🐼', '🐨', '🐸', '🐵', '🦉', '🐢', '🐬', '🦄', '🐝', '🦅', '🐺', '🐙', '🌟', '⚡', '🔥', '🌊', '🏃', '🚴', '🏊', '🎾', '⚽', '🏀', '🧘', '💪'];
function avatarHtml(av, name, cls = '') {
  const v = String(av || '');
  if (v.startsWith('e:')) return `<span class="av emo ${cls}">${esc(v.slice(2))}</span>`;
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)) return `<img class="av ${cls}" src="${v}" alt="">`;
  return fun.avatar(name, cls);
}
async function shrinkImage(file, max, q) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  const img = bmp || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const w = img.width, h = img.height, cv = document.createElement('canvas');
  if (max.square) { const s = Math.min(w, h); cv.width = cv.height = max.square; cv.getContext('2d').drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, max.square, max.square); }
  else { const k = Math.min(1, max.side / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); }
  return cv.toDataURL('image/jpeg', q);
}
function avatarSheet() {
  const p = state.profile; let pick = p.avatar || '';
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>Your picture</h2><button class="btn small" data-close>Close</button></div>
      <div class="av-now">${avatarHtml(pick, p.community?.name || p.name, 'xl')}</div>
      <div class="av-grid">${AVATARS.map((e) => `<button class="av-pick ${pick === 'e:' + e ? 'on' : ''}" data-av="${e}">${e}</button>`).join('')}</div>
      <div class="row"><label class="btn">📷 Use a photo<input type="file" id="av-file" accept="image/*" hidden></label><button class="btn" id="av-none">Use initials</button></div>
      <p class="kv">Only people in your groups see it, inside the app.</p><p class="err" id="av-err"></p>
      <button class="btn primary wide" id="av-save">Save</button>`);
    $('#sheet-body').querySelectorAll('[data-av]').forEach((b) => b.addEventListener('click', () => { pick = 'e:' + b.dataset.av; draw(); }));
    $('#av-none').addEventListener('click', () => { pick = ''; draw(); });
    $('#av-file').addEventListener('change', async (e) => { try { pick = await shrinkImage(e.target.files[0], { square: 160 }, 0.72); draw(); } catch { $('#av-err').textContent = 'Couldn\'t read that photo.'; } });
    $('#av-save').addEventListener('click', async () => {
      const btn = $('#av-save'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        if (sync.enabled() && (await myGroups()).length) await sync.setAvatar(pick);
        state.profile = { ...state.profile, avatar: pick }; await db.put('kv', state.profile, 'profile');
        closeSheet(true); if (state.tab === 'friends') renderFriends();
      } catch (er) { $('#av-err').textContent = er.message; btn.disabled = false; btn.textContent = 'Save'; }
    });
  };
  draw();
}

/* ---------- Post-workout photo, for the groups you pick ---------- */
// only: opened from inside one group, so just that group is ticked to start with
const readPhoto = async (file) => { const x = await shrinkImage(file, { side: 1080 }, 0.72); return x.length > 650000 ? shrinkImage(file, { side: 800 }, 0.6) : x; };
const dataBlob = async (url) => (await fetch(url)).blob();
const thumbOf = async (img) => shrinkImage(await dataBlob(img), { square: 132 }, 0.6);
const cooking = () => { try { return localStorage.getItem('cooking') === '1'; } catch { return false; } }; // the Sheet script knows meals and recipes
// The "how is it made" part of a form: a photo of the recipe, kept in s
function bindHow(s, draw, errEl) {
  $('#sheet-body .how-in')?.addEventListener('change', async (e) => { try { s.howImg = await readPhoto(e.target.files[0]); draw(); } catch { errEl().textContent = 'Couldn\'t read that photo.'; } });
  $('#sheet-body [data-howoff]')?.addEventListener('click', () => { s.howImg = ''; draw(); });
}
const howParts = () => ({ esc, mic: voice.micBtn() });
// A shared photo also goes into the chat of each group it was shared with. kv 'photoChat' remembers which message is
// which photo ({ photo: { group: message } }), so deleting the photo deletes it from the chats too.
const photoLinks = async () => (await db.get('kv', 'photoChat').catch(() => null)) || {};
let toChats = Promise.resolve(); // one photo after another; deleting waits for it
// after: a question on screen; a message would be hidden behind it, so it waits
const photoToChats = (photo, groups, img, text, quiet, after) => (toChats = toChats.then(async () => {
  const done = {}, missed = []; let why = '';
  await Promise.all(groups.map((g) => sync.chatSend(g, text, img, { photo }).then((j) => { done[g] = j.key; }, (er) => { missed.push(g); why = er.message; })));
  const all = await photoLinks(); all[photo] = { ...all[photo], ...done };
  await db.put('kv', Object.fromEntries(Object.entries(all).slice(-40)), 'photoChat').catch(() => {}); // photos only live a few days
  if (missed.length) {
    const tags = await groupTags(), names = (await myGroups()).filter((g) => missed.includes(g.id)).map((g) => tags[g.id] || g.name).join(', ');
    Promise.resolve(after).then(() => toast(`Your photo is in What's new, but not in the chat${names ? ' of ' + names : ''}: ${why}`, [['Try again', () => photoToChats(photo, missed, img, text)]]));
  } else if (!quiet) toast('📸 Your photo is in the chat and in What\'s new.');
}).catch(() => {}));
async function photoGone(photo) {
  await toChats; const all = await photoLinks(), l = all[photo]; if (!l) return;
  for (const [g, key] of Object.entries(l)) { await sync.chatDelete(g, key).catch((er) => { if (!/only delete your own/.test(er.message)) throw er; }); delete l[g]; await db.put('kv', all, 'photoChat'); } // "only your own" = already gone
  delete all[photo]; await db.put('kv', all, 'photoChat');
}
// Someone who shares a workout photo thinks the workout is in, but a photo alone lights up nothing. So ask, once it is posted.
// d = the person's own day when they posted. Resolves once the answer, and the Undo message after it, have had their time.
const PHOTO_WALK = 'Morning walk';
function countPhoto(d, cap, photo) {
  const walk = cap === PHOTO_WALK, name = walk ? 'walk' : 'workout';
  return new Promise((done) => {
    const box = $('#sheet'); let yes = false;
    const shut = () => { if (box.open) return; box.removeEventListener('close', shut); if (!yes) done(); }; // also the back button and Esc
    sheet(`<div class="celebrate"><div class="big-emoji">${walk ? '🚶' : '💪'}</div><h2>Count this as today's ${name}?</h2>
      <p>Your photo is posted, but no ${name} is logged for today yet. Count it, and your room lights up for your groups.</p>
      <button class="btn primary wide big" id="cp-yes">Yes, count it</button>
      <button class="btn wide" data-close style="margin-top:8px">No, it's just a photo</button></div>`);
    box.addEventListener('close', shut);
    $('#cp-yes').addEventListener('click', async (e) => {
      e.currentTarget.disabled = yes = true; closeSheet(true);
      await tapLog(d, { ...(walk ? { what: 'Walk', mins: 30, note: '' } : { what: 'My workout', pt: 1, areas: [], focus: '', mins: 60, effort: '', note: '' }), ...(photo ? { photo } : {}) }, walk ? '🚶' : '💪');
      badgeCheckQuiet(); if (state.tab === 'friends') renderFriends(); else if (state.tab === 'today') renderToday();
      setTimeout(done, 6200);
    });
  });
}
// own: for the photo diary first (no group is ticked). target: the workout it belongs to; without one, today's last workout that has no photo yet.
// filed: it's in the diary already, so only share it
async function photoSheet(only, start = {}) {
  const groups = sync.enabled() ? await myGroups() : [], tags = await groupTags(), s = { meal: false, dish: '', save: false, how: '', howImg: '', keep: true, own: false, filed: false, kept: '', ...start };
  s.target ??= await photoTarget(); let img = start.img || '', cap = start.cap || '', shown = false, sent = false, picked = start.picked || (s.own ? [] : groups.map((g) => g.id).filter((id) => !only || id === only));
  const keep = () => { const f = $('#phf'); if (!f) return; cap = f.cap?.value ?? cap; if (f.dish) s.dish = f.dish.value; if (f.how) s.how = f.how.value; if (f.keep) s.keep = f.keep.checked; picked = [...f.querySelectorAll('[name=g]:checked')].map((x) => x.value); };
  // closed with a photo chosen but not posted (Close, a tap outside, the back button): say so, and offer the way back
  const lost = () => toast(s.kept ? 'Your photo is in your diary, but it wasn\'t shared.' : s.own ? 'Your photo wasn\'t saved.' : 'Your photo wasn\'t posted.', [['Go back', () => photoSheet(only, { ...s, img, cap, picked })]]);
  const closed = () => { const d = $('#sheet'); if (d.open) return; d.removeEventListener('close', closed); keep(); if (img && !sent) lost(); };
  $('#sheet').addEventListener('close', closed);
  const draw = () => {
    if (shown) keep(); shown = true;
    const kinds = cooking() && !s.own && !s.filed ? `<div class="pick-row ph-k" role="group" aria-label="What is it?">${[['', '💪 Workout or day out'], ['1', '🍲 Meal']].map(([k, l]) => `<button type="button" class="chip ${!!k === s.meal ? 'on' : ''}" data-meal="${k}" aria-pressed="${!!k === s.meal}">${l}</button>`).join('')}</div>` : '';
    sheet(`<div class="sheet-head"><h2>${s.own ? 'Add a photo' : 'Share a photo'}</h2><button class="btn small" data-close>Close</button></div>${kinds}${s.own ? `<p class="kv dp-for">${esc([s.target.title, fmtDate(s.target.date)].filter(Boolean).join(' · '))}</p>` : ''}
      ${img ? `<img class="ph-prev" src="${img}" alt=""><button type="button" class="btn small" id="ph-again" style="margin-bottom:10px" ${s.filed ? 'hidden' : ''}>Use a different photo</button>` : `<div class="ph-two"><label class="ph-pick">📷<span>Take a photo</span><input type="file" class="ph-in" accept="image/*" capture="${s.meal ? 'environment' : 'user'}" hidden></label><label class="ph-pick">🖼️<span>Choose from photos</span><input type="file" class="ph-in" accept="image/*" hidden></label></div>`}
      <form class="form" id="phf">${s.meal ? `<div>${rcp.dishHtml(s.dish, { esc })}</div>
      <label class="check"><input type="checkbox" id="ph-save" ${s.save ? 'checked' : ''}> <span><b>📖 Save it in Our recipes too</b></span></label>${s.save ? rcp.howHtml(s, howParts()) : ''}`
    : s.own ? '' : `<div><p class="lbl">Caption <small>optional</small></p>${pickField({ name: 'cap', label: 'Caption', val: cap, opts: ['Workout done!', PHOTO_WALK, 'Feeling strong', 'With the family'], own: 'Write my own', max: 120, optional: true })}</div>`}
      ${s.meal || s.own || s.filed ? '' : `<label class="check"><input type="checkbox" name="keep" ${s.keep ? 'checked' : ''}> <span><b>📸 Keep it in my photo diary</b><br><small class="kv">Your groups don't see your diary.</small></span></label>`}
      ${groups.length ? `<p class="lbl">${s.own ? 'Share it too? <small>optional</small>' : 'Share with'}</p>` : ''}${groups.length > 1 ? `<label class="check"><input type="checkbox" id="ph-all" ${picked.length === groups.length ? 'checked' : ''}> <span><b>All my groups</b></span></label>` : ''}${groups.map((g) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.id)}" ${picked.includes(g.id) ? 'checked' : ''}> <span>${esc(tags[g.id] || g.name)}</span></label>`).join('')}
      <p class="kv small">${s.own ? `It stays in your photo diary until you delete it, and your groups don't see it there.${groups.length ? ' If you tick a group, they see it' : ' '}` : 'Only the groups you tick see it'}${!s.own || groups.length ? `, in their chat and in What's new. Deleted after ${mediaDays()} days${s.meal ? ', but anyone in the group can save a meal in Our recipes, where it stays until it\'s taken out' : ''}. ` : ''}<a href="#" data-privacy>Privacy</a></p>
      <div class="q-go"><p class="err" id="ph-err" role="alert"></p><button class="btn primary wide" ${img ? '' : 'disabled'}></button></div></form>`);
    const keeps = () => s.own || (!s.meal && !s.filed && !!$('#phf')?.keep?.checked), name = () => { const b = $('#phf .q-go .primary'); if (!b.disabled || !img) b.textContent = !$('#phf').querySelector('[name=g]:checked') && keeps() ? 'Save' : s.own ? 'Save and share' : 'Post'; };
    name(); $('#phf').addEventListener('change', () => setTimeout(name));
    $('#ph-again')?.addEventListener('click', () => { img = ''; draw(); });
    $('#sheet-body').querySelectorAll('[data-meal]').forEach((x) => x.addEventListener('click', () => { keep(); s.meal = !!x.dataset.meal; draw(); }));
    $('#ph-save')?.addEventListener('change', (e) => { s.save = e.target.checked; draw(); });
    bindHow(s, draw, () => $('#ph-err'));
    $('#sheet-body').querySelectorAll('.ph-in').forEach((inp) => inp.addEventListener('change', async (e) => { try { img = await readPhoto(e.target.files[0]); draw(); } catch { $('#ph-err').textContent = 'Couldn\'t read that photo.'; } }));
    $('#dish')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }); // Done closes the keyboard, it doesn't post
    const all = $('#ph-all'), boxes = [...$('#phf').querySelectorAll('[name=g]')];
    all?.addEventListener('change', () => boxes.forEach((x) => { x.checked = all.checked; }));
    boxes.forEach((x) => x.addEventListener('change', () => { if (all) all.checked = boxes.every((y) => y.checked); }));
    $('#phf').addEventListener('submit', async (e) => {
      e.preventDefault(); keep(); const btn = e.target.querySelector('.q-go .primary'), bad = (t) => { $('#ph-err').textContent = t; }, dish = s.dish.trim();
      if (!picked.length && !keeps()) return bad('Pick at least one group.');
      if (s.meal && s.save && !dish) return bad('Give the recipe a name first.');
      btn.disabled = true; btn.textContent = picked.length ? 'Posting…' : 'Saving…'; sent = true;
      try {
        if (keeps() && !s.kept) s.kept = await keepPhoto(s.target, img); // first, so a bad line never loses it
        const look = () => { if (state.tab === 'history' || state.tab === 'today') go(state.tab); };
        if (!picked.length) { closeSheet(true); fun.buzz(); look(); return toast('📸 Saved in your photo diary', [['See it', () => openDiary(s.kept)]]); }
        const extra = s.meal ? { meal: true, ...(s.save ? { recipe: { title: dish, how: s.how.trim(), how_image: s.howImg, thumb: await thumbOf(img) } } : {}) } : {};
        const res = await sync.photoPost(picked, img, s.meal ? dish : cap.trim(), extra); closeSheet(true); fun.confetti(); if (s.own) look();
        const d = ymd(), ask = !s.meal && !s.own && !s.filed && !(await myStats().catch(() => null))?.days.has(d) && !$('#sheet').open;
        const asked = ask ? countPhoto(d, cap.trim(), s.kept) : null;
        photoToChats(res.photo, picked, img, s.meal ? `🍲 ${dish || 'My meal'}` : cap.trim(), !!extra.recipe || ask, asked);
        if (extra.recipe) toast(res.full ? 'Posted. Our recipes is full, so it wasn\'t saved there.' : '📖 Posted, and saved in Our recipes.');
        if (state.tab === 'friends') renderFriends();
      } catch (er) { sent = false; if (!btn.isConnected || !$('#sheet').open) return lost(); bad(s.kept ? `It's in your photo diary, but not shared yet: ${er.message}` : er.message); btn.disabled = false; btn.textContent = 'Try again'; }
    });
  };
  draw();
}

/* ---------- Photo diary: one photo per workout, to look back on (diary.js) ---------- */
const diaryThumb = async (img) => shrinkImage(await dataBlob(img), { square: 168 }, 0.65);
// Where a photo belongs. A workout from the plan has an id; anything else someone logged remembers its photo's key itself
const sessionName = (s) => s.quick?.name || sessionTitle(s) || 'Workout';
const sessionTarget = (s) => ({ date: s.date, key: dia.sessionKey(s.id), title: sessionName(s) });
const extraTarget = (date, i, e) => ({ date, i, what: e.what, key: e.photo || '', title: e.pt ? sync.ptName(e) : e.what });
async function dayWorkouts(date) {
  const rec = await db.get('kv', dayKey(date)).catch(() => null), ss = (await db.all('sessions').catch(() => [])).filter((s) => s.date === date && sessionDone(s));
  return [...ss.map(sessionTarget), ...(rec?.extra || []).map((e, i) => extraTarget(date, i, e))];
}
async function photoTarget(date = ymd()) {
  const have = new Set((await dia.list().catch(() => [])).map((p) => p.key));
  return (await dayWorkouts(date)).reverse().find((t) => !have.has(t.key)) || { date, key: '', title: '' };
}
async function keepPhoto(t, img) {
  const key = t.key || dia.newKey();
  await dia.save(key, t.date, img, await diaryThumb(img));
  if (t.i != null && !t.key) { const k = dayKey(t.date), rec = await db.get('kv', k); if (rec?.extra?.[t.i]?.what === t.what) { rec.extra[t.i].photo = key; await db.put('kv', rec, k); } } // otherwise it is simply that day's photo
  return key;
}
async function photoName(p) { return (await dayWorkouts(p.date)).find((t) => t.key === p.key)?.title || ''; }
const thumbHtml = (p) => (p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : `<span class="dp-far" data-far="${esc(p.key)}">📷</span>`);
const dayPhoto = (p) => `<button class="dp-th" data-dph="${esc(p.key)}" aria-label="Open the photo">${thumbHtml(p)}</button>`;
const bindDayPhotos = (root) => { root.querySelectorAll('[data-dph]').forEach((b) => b.addEventListener('click', () => diaryView(b.dataset.dph))); fillFar(root); };
// On a new phone the pictures come in when they're first looked at, a few at a time
async function fillFar(root) {
  const left = [...root.querySelectorAll('[data-far]')];
  await Promise.all([0, 1, 2].map(async () => { for (let el; (el = left.shift());) { if (!el.isConnected) continue; try { await dia.image(el.dataset.far, diaryThumb); const p = (await dia.list()).find((x) => x.key === el.dataset.far); if (p?.thumb && el.isConnected) el.outerHTML = thumbHtml(p); } catch { /* offline: try again next time */ } } }));
}
function openDiary(key) { histPhotos = true; phMonth = null; go('history'); if (key) diaryView(key); }
let phMonth = null, phRun = 0;
async function renderPhotos() {
  const run = ++phRun, photos = await dia.list().catch(() => []), acc = await account.get(), by = dia.byDay(photos), waiting = photos.filter((p) => !dia.safe(p)).length;
  if (run !== phRun || !histPhotos || state.tab !== 'history') return;
  const now = new Date(), latest = photos[0] && !photos.some((p) => p.date.startsWith(ymd().slice(0, 7))) ? parseYmd(photos[0].date) : now;
  phMonth ??= new Date(latest.getFullYear(), latest.getMonth(), 1);
  const m = phMonth, lead = (m.getDay() + 6) % 7, days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), here = photos.filter((p) => p.date.startsWith(ymd(m).slice(0, 7))).length, cells = Array(lead).fill('<span></span>');
  for (let d = 1; d <= days; d++) { const k = ymd(new Date(m.getFullYear(), m.getMonth(), d)), l = by[k]; cells.push(l ? `<button class="dp-d has" data-dph="${esc(l[0].key)}" aria-label="${esc(fmtDate(k))}, ${l.length} photo${l.length > 1 ? 's' : ''}">${thumbHtml(l[0])}<b>${d}</b>${l.length > 1 ? `<i>${l.length}</i>` : ''}</button>` : `<span class="dp-d ${k === ymd() ? 'today' : ''}">${d}</span>`); }
  const safeNote = !sync.enabled() || !photos.length ? '' : !acc ? '<div class="note signin-note"><span><b>Only on this phone.</b> Create a sign-in and your photos are kept safe online too.</span><button class="btn small" id="dp-acc">Create</button></div>'
    : waiting ? `<p class="kv">${waiting} photo${waiting > 1 ? 's are' : ' is'} only on this phone for now. ${esc(dia.problem ? dia.problem + '.' : navigator.onLine ? 'Saving online…' : 'It goes online when you have signal.')}</p>` : '';
  view.innerHTML = `${histSeg()}${photos.length ? `<div class="cal-head"><button class="btn small" id="dpm" aria-label="Previous month">‹</button><h2>${esc(m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h2><button class="btn small" id="dnm" aria-label="Next month">›</button></div>
    <p class="kv">${here ? `${here} photo${here > 1 ? 's' : ''} this month. Tap one to see it.` : 'No photos this month.'}</p>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="cal-w">${d}</span>`).join('')}${cells.join('')}</div>
    ${Object.keys(by).length > 1 ? '<button class="btn wide" id="dp-cmp">👀 Then and now</button>' : ''}` : `<div class="dp-empty"><p class="big-emoji">📸</p><h2>Your photo diary</h2><p>Add a photo to each workout, and look back to see how far you've come. Your groups don't see it unless you share a photo.</p></div>`}
    <button class="btn ${photos.length ? '' : 'primary'} wide" id="dp-new" style="margin-top:8px">📸 Add a photo today</button>
    <p class="kv small" style="margin:10px 0">For an earlier workout, open its day in Calendar and tap “Add a photo”.</p>${safeNote}`;
  bindHistSeg(); bindDayPhotos(view);
  $('#dpm')?.addEventListener('click', () => { phMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderPhotos(); });
  $('#dnm')?.addEventListener('click', () => { phMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderPhotos(); });
  $('#dp-cmp')?.addEventListener('click', () => thenNow()); $('#dp-new').addEventListener('click', () => photoSheet(null, { own: true })); $('#dp-acc')?.addEventListener('click', () => drawCreateAccount());
}
// One photo, with the one before and after it a tap away
async function diaryView(key) {
  const photos = (await dia.list()).reverse(), at = photos.findIndex((p) => p.key === key), p = photos[at]; if (!p) return;
  const name = await photoName(p), step = (n, sign, l) => `<button class="btn small" data-dgo="${esc(photos[at + n]?.key || '')}" ${photos[at + n] ? '' : 'disabled'} aria-label="${l}">${sign}</button>`;
  sheet(`<div class="sheet-head"><h2>${esc(fmtDate(p.date))}</h2><button class="btn small" data-close>Close</button></div>
    <div class="dp-big" id="dp-big"><p class="kv">Loading…</p></div>
    <div class="cal-head dp-nav">${step(-1, '‹', 'Earlier photo')}<span>${esc(name)}<small class="kv">${at + 1} of ${photos.length}</small></span>${step(1, '›', 'Later photo')}</div>
    <p class="err" id="dp-err" role="alert"></p>
    ${sync.enabled() && (await myGroups()).length ? '<button class="btn wide" id="dp-share" disabled>Share with my groups</button>' : ''}
    <div class="dp-two"><button class="btn" id="dp-swap">Change photo</button><button class="btn" id="dp-del">Delete photo</button></div>`);
  const mine = $('#dp-big'); let img = '';
  $('#sheet-body').querySelectorAll('[data-dgo]').forEach((b) => b.addEventListener('click', () => diaryView(b.dataset.dgo)));
  $('#dp-share')?.addEventListener('click', () => photoSheet(null, { img, filed: true, keep: false }));
  $('#dp-swap').addEventListener('click', () => photoSheet(null, { own: true, target: { date: p.date, key: p.key, title: name } }));
  $('#dp-del').addEventListener('click', async (e) => {
    const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
    await dia.remove(p.key); closeSheet(); if (state.tab === 'history') renderHistory(); toast('Photo deleted.');
  });
  try { img = await dia.image(p.key, diaryThumb); if (mine.isConnected) { mine.innerHTML = `<img src="${esc(img)}" alt="Photo from ${esc(fmtDate(p.date))}">`; $('#dp-share')?.removeAttribute('disabled'); } } catch (er) { if (mine.isConnected) mine.innerHTML = `<p class="kv">${esc(er.message)}</p>`; }
}
// Two photos side by side: the first and the latest to start with
async function thenNow(a, b) {
  const photos = (await dia.list()).reverse(); a ??= 0; b ??= photos.length - 1;
  const side = (i, w) => `<div><p class="lbl">${w}</p><div class="dp-side" data-side="${i}">${photos[i].thumb ? `<img src="${esc(photos[i].thumb)}" alt="">` : ''}</div><p class="dp-date">${esc(parseYmd(photos[i].date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }))}</p>
    <div class="dp-two"><button class="btn small" data-cmp="${w}" data-by="-1" aria-label="${w}: earlier photo" ${i > (w === 'Now' ? a + 1 : 0) ? '' : 'disabled'}>‹</button><button class="btn small" data-cmp="${w}" data-by="1" aria-label="${w}: later photo" ${i < (w === 'Then' ? b - 1 : photos.length - 1) ? '' : 'disabled'}>›</button></div></div>`;
  sheet(`<div class="sheet-head"><h2>Then and now</h2><button class="btn small" data-close>Close</button></div><p class="dp-apart">${esc(dia.apart(photos[a].date, photos[b].date))}</p><div class="dp-cmp">${side(a, 'Then')}${side(b, 'Now')}</div><p class="kv small">Tap the arrows to pick other photos.</p>`);
  $('#sheet-body').querySelectorAll('[data-cmp]').forEach((x) => x.addEventListener('click', () => (x.dataset.cmp === 'Then' ? thenNow(a + +x.dataset.by, b) : thenNow(a, b + +x.dataset.by))));
  for (const el of $('#sheet-body').querySelectorAll('[data-side]')) dia.image(photos[el.dataset.side].key, diaryThumb).then((img) => { if (el.isConnected) el.innerHTML = `<img src="${esc(img)}" alt="">`; }).catch((er) => { if (el.isConnected && !el.firstChild) el.textContent = er.message; });
}

/* ---------- Our recipes: each group's own book (recipes.js) ---------- */
async function recipesSheet(g) {
  const key = 'recipes:' + g.id; let l = await db.get('kv', key).catch(() => null), note = l ? '' : 'Loading…';
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>Our recipes</h2><button class="btn small" data-close>Close</button></div>${note ? `<p class="kv" role="status">${esc(note)}</p>` : ''}${l ? rcp.listHtml(l, { esc }) : ''}
      <button class="btn wide" id="rc-add">＋ Add a recipe</button>`);
    $('#rc-add').addEventListener('click', () => recipeForm(g));
    $('#sheet-body').querySelectorAll('[data-rc]').forEach((x) => x.addEventListener('click', () => recipeView(g, x.dataset.rc)));
  };
  draw();
  try { l = (await sync.recipeList(g.id)).recipes; note = ''; await db.put('kv', l, key); }
  catch (er) { note = l ? 'You\'re seeing the recipes from last time.' : er.message; }
  if ($('#sheet').open && $('#sheet-body h2')?.textContent === 'Our recipes') draw();
}
async function recipeView(g, id) {
  const key = 'recipe:' + id; let r = await db.get('kv', key).catch(() => null), note = r ? '' : 'Loading…', gone = false;
  const token = recipeView.now = {}, here = () => recipeView.now === token && $('#sheet').open && !!$('#rc-back');
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>${esc(r?.title || 'Recipe')}</h2><button class="btn small" id="rc-back">‹ Recipes</button></div>${note ? `<p class="kv" role="status">${esc(note)}</p>` : ''}${r && !gone ? rcp.viewHtml(r, { esc }) + (!r.mine && safe.on() ? '<button class="linkish sf-link" id="rc-more">Report or block</button>' : '') : ''}`);
    $('#rc-back').addEventListener('click', () => recipesSheet(g)); if (!r || gone) return;
    $('.ph-view')?.addEventListener('contextmenu', (e) => e.preventDefault());
    $('#rc-more')?.addEventListener('click', () => safetySheet(g, { kind: 'recipe', item: id, name: r.by, what: 'recipe', text: r.title }, () => recipeView(g, id), () => recipesSheet(g)));
    $('#rc-made').addEventListener('click', () => photoSheet(g.id, { meal: true, dish: r.title }));
    $('#rc-edit')?.addEventListener('click', () => recipeForm(g, r));
    $('#rc-love').addEventListener('click', async () => {
      const flip = () => { r.loved = !r.loved; r.hearts = Math.max(0, (r.hearts || 0) + (r.loved ? 1 : -1)); };
      fun.buzz(); flip(); draw(); try { await sync.recipeLove(g.id, id, r.loved); await db.put('kv', r, key); } catch (er) { flip(); if (here()) draw(); toast(`Didn't send: ${er.message}`); }
    });
    $('#rc-off')?.addEventListener('click', async (e) => {
      const x = e.target; if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = 'Tap again to take it out for everyone'; return; }
      x.disabled = true; x.textContent = 'One moment…';
      try { await sync.recipeOff(g.id, id); await db.del('kv', key).catch(() => {}); await db.put('kv', ((await db.get('kv', 'recipes:' + g.id)) || []).filter((y) => y.id !== id), 'recipes:' + g.id); toast('Taken out of Our recipes.'); recipesSheet(g); }
      catch (er) { x.disabled = false; delete x.dataset.sure; x.textContent = 'Take it out of Our recipes'; toast(`Didn't work: ${er.message}`); }
    });
  };
  draw();
  try { const love = r && [r.loved, r.hearts]; const now = (await sync.recipeGet(g.id, id)).recipe; if (love && r.loved !== love[0]) { now.loved = r.loved; now.hearts = r.hearts; } r = now; note = ''; await db.put('kv', r, key); }
  catch (er) { gone = /taken out/.test(er.message); note = r && !gone ? 'You\'re seeing this recipe from last time.' : er.message; }
  if (here()) draw();
}
// Add a recipe without posting a photo, or change one
function recipeForm(g, old) {
  const s = { title: old?.title || '', how: old?.how || '', howImg: old?.howImg || '', img: old?.image || '' };
  const keep = () => { const f = $('#rcf'); if (f) { s.title = f.dish.value; s.how = f.how.value; } };
  const draw = () => {
    keep();
    sheet(`<div class="sheet-head"><h2>${old ? 'Change recipe' : 'Add a recipe'}</h2><button class="btn small" id="rc-back">‹ Back</button></div><form class="form" id="rcf"><div>${rcp.dishHtml(s.title, { esc })}</div>
      ${rcp.howHtml(s, howParts())}
      <div><p class="lbl">Photo of the meal <small>optional</small></p>${s.img ? `<img class="ph-prev" src="${s.img}" alt="The meal"><button type="button" class="btn small" id="rc-noimg">Remove this photo</button>` : '<label class="btn wide rc-pic">📷 Add a photo of the meal<input type="file" id="rc-img" accept="image/*" hidden></label>'}</div>
      <p class="kv small">Everyone in ${esc(g.name)} can see it. It stays until it's taken out.</p><p class="err" id="rc-err" role="alert"></p><button class="btn primary wide">Save</button></form>`);
    $('#rc-back').addEventListener('click', () => (old ? recipeView(g, old.id) : recipesSheet(g)));
    bindHow(s, draw, () => $('#rc-err')); $('#rc-noimg')?.addEventListener('click', () => { s.img = ''; draw(); });
    $('#rc-img')?.addEventListener('change', async (e) => { try { s.img = await readPhoto(e.target.files[0]); draw(); } catch { $('#rc-err').textContent = 'Couldn\'t read that photo.'; } });
    $('#dish').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    $('#rcf').addEventListener('submit', async (e) => {
      e.preventDefault(); keep(); const btn = e.target.querySelector('.primary'), title = s.title.trim(); if (!title) { $('#rc-err').textContent = 'Give the recipe a name first.'; return; }
      btn.disabled = true; btn.textContent = 'Saving…';
      try {
        // only what changed: the photos are the slow part
        const rec = { title, how: s.how.trim(), ...(s.howImg !== (old?.howImg || '') ? { how_image: s.howImg } : {}), ...(s.img !== (old?.image || '') ? { image: s.img, thumb: s.img ? await thumbOf(s.img) : '' } : {}) };
        const res = await sync.recipeSave(g.id, rec, old?.id); if (old) await db.del('kv', 'recipe:' + old.id).catch(() => {});
        toast(old ? 'Saved.' : '📖 Saved in Our recipes.'); if (old) recipeView(g, old.id); else { fun.confetti(); recipeView(g, res.id); } if (state.tab === 'friends') renderFriends();
      } catch (er) { $('#rc-err').textContent = er.message; btn.disabled = false; btn.textContent = 'Save'; }
    });
  };
  draw();
}

/* ---------- Goals: one or more, each with a concrete target; they share a date and a why. Stays on the phone. ---------- */
const GOAL_KINDS = [['weight', 'Lose weight'], ['strength', 'Get stronger'], ['fitness', 'Get fitter'], ['move', 'Move more, feel better']];
const GOAL_IDEAS = {
  strength: ['10 push-ups in a row', 'Squat my bodyweight', 'Carry my shopping without a break'],
  fitness: ['Run 5 km without stopping', 'Walk 10 km', 'Play a full tennis match'],
  move: ['Exercise 3 times a week', '8,000 steps a day', 'Climb the stairs without puffing'],
};
const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const goalToPlan = (k) => ({ weight: 'fat', strength: 'strength', fitness: 'fitness', move: 'fitness' }[k] || 'fitness');
const addDays = (d, n) => { const x = parseYmd(d); x.setDate(x.getDate() + n); return ymd(x); };
// a healthy pace for weight: about 0.75% of body weight a week, at least 4 weeks
const weightDate = (from, to, start = ymd()) => addDays(start, 7 * Math.max(4, Math.ceil(Math.abs(from - to) / (from * 0.0075))));
async function latestWeight() {
  const rows = (await db.all('body').catch(() => [])).filter((r) => r.weight).sort((a, b) => a.date.localeCompare(b.date));
  return rows.at(-1) || null;
}
// what the person has picked so far: { kinds, weight, text: { kind: target }, date, why }
function goalForm(p) {
  const goals = goalsOf(p), m = goals[0];
  return { kinds: p.goals ? goals.map((g) => g.kind) : goalKinds(p), weight: goals.find((g) => g.kind === 'weight')?.targetWeight, text: Object.fromEntries(goals.map((g) => [g.kind, g.targetText || ''])), date: m?.date >= ymd() ? m.date : '', why: m?.why || p.words || '' };
}
const goalLabel = (k) => GOAL_KINDS.find(([v]) => v === k)?.[1] || '';
const goalText = (g) => (g.kind === 'weight' ? `${shown(g.startWeight)} → ${wt(g.targetWeight)}` : g.targetText);
function goalFields(f, w0) {
  const w = w0 || f.now;
  const many = f.kinds.length > 1, head = (k) => (many ? `${goalLabel(k)}: your target` : 'Your target');
  const part = (k) => (k === 'weight' ? `<div class="goal-part">${w0 ? '' : weightField({ name: 'gnow', label: 'Your weight today', val: f.now, min: 35, max: 300, step: 0.5, lo: 40, hi: 160, start: 75 })}${weightField({ name: 'gw', label: many ? 'Lose weight: your target' : 'Target weight', val: num(f.weight), min: 35, max: 300, lo: w ? Math.max(35, Math.round(w * 0.7)) : 45, hi: w ? Math.max(36, Math.floor(w)) : 120, start: w ? Math.round(w * 0.95) : undefined, base: w || undefined, baseWord: 'today' })}
      <p class="kv small">${w ? `A first goal of 5 to 10% down (${shown(w * 0.95)} to ${wt(w * 0.9)}) makes a real difference. ` : ''}A healthy pace is 0.5 to 1% of your weight a week.</p></div>`
    : `<div class="goal-part"><p class="lbl">${esc(head(k))}</p>${pickField({ name: 'gtext-' + k, label: head(k), val: f.text[k], opts: GOAL_IDEAS[k], own: 'Something else', ph: 'e.g. ' + GOAL_IDEAS[k][0] })}</div>`);
  return `<fieldset class="pick"><legend>What do you want to do? <small class="kv">Pick as many as you like</small></legend><div class="row">${GOAL_KINDS.map(([v, l]) => { const on = f.kinds.includes(v); return `<button type="button" class="chip ${on ? 'on' : ''}" data-gk="${v}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(l)}</button>`; }).join('')}</div></fieldset>
    ${f.kinds.map(part).join('')}
    ${f.kinds.length ? `${whenField(f.date)}
      <div><p class="lbl">Why does it matter to you? <small>optional</small></p>${pickField({ name: 'gwhy', label: 'Why it matters', val: f.why, opts: ['Keep up with my kids', 'More energy', 'Feel stronger', 'Better health', 'A special event'], own: 'Something else', optional: true })}</div>` : ''}`;
}
// by when: tap a length of time, let us pick, or open the date picker
const inMonths = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return ymd(d); };
function whenField(date = '') {
  const opts = [['', 'Pick for me'], [inMonths(2), '2 months'], [inMonths(3), '3 months'], [inMonths(6), '6 months']], own = date && !opts.some(([v]) => v === date);
  return `<div class="when"><p class="lbl">By when?</p><div class="tchips">${opts.map(([v, l]) => `<button type="button" class="chip ${!own && v === (date || '') ? 'on' : ''}" aria-pressed="${!own && v === (date || '')}" data-when="${v}">${l}</button>`).join('')}<button type="button" class="chip ${own ? 'on' : ''}" aria-pressed="${!!own}" data-when="own">${own ? esc(fmtDate(date)) : 'Pick a date'}</button></div>
    <span class="field" ${own ? '' : 'hidden'}><input name="gdate" type="date" value="${esc(date || '')}" min="${ymd()}" aria-label="Goal date"></span></div>`;
}
// copies what is on screen into the form, so nothing is lost when another goal is ticked
function keepGoalInputs(root, f) {
  root.querySelectorAll('input[name^=g]').forEach((i) => {
    const v = i.value.trim();
    if (i.name === 'gnow') f.now = v ? toKg(v) : undefined; else if (i.name === 'gw') f.weight = v ? toKg(v) : undefined; else if (i.name === 'gdate') f.date = v; else if (i.name === 'gwhy') f.why = v;
    else if (i.name.startsWith('gtext-')) f.text[i.name.slice(6)] = v;
  });
}
// checks the form; returns { goals } or { err }. was = the goals saved before, w = weight now
function readGoals(f, was, w0) {
  const w = w0 || f.now;
  if (!f.kinds.length) return { err: 'Pick at least one goal.' };
  const why = f.why.slice(0, 80), goals = [], named = (k, t) => (f.kinds.length > 1 ? `${goalLabel(k)}: ${t[0].toLowerCase()}${t.slice(1)}` : t);
  let date = f.date;
  for (const k of f.kinds) {
    // an unfinished goal keeps its start, a new one or one after a win starts today
    const old = was.find((g) => g.kind === k), text = (f.text[k] || '').slice(0, 80), same = old && (k === 'weight' ? old.targetWeight === f.weight : old.targetText === text);
    const keep = old && (same || !old.reached), out = { kind: k, why, startDate: (keep && old.startDate) || ymd(), startWeight: (keep && old.startWeight) || w || null, reached: (same && old.reached) || null };
    if (k === 'weight') {
      const gw = f.weight; if (!(gw >= 35 && gw <= 300)) return { err: named(k, 'Slide to set your target weight.') };
      const from = out.startWeight; if (!from) return { err: 'Slide to set your weight today.' };
      if (gw >= from) return { err: `Your target is above your weight today. Pick "Get stronger" if you want to build muscle.` };
      const now = Math.min(from, w || from), pace = date && !(same && old.date === date) ? (now - gw) / now / Math.max(1, (parseYmd(date) - parseYmd(ymd())) / 6048e5) : 0;
      if (pace > 0.01) return { err: `That's faster than 1% a week. Try ${fmtDate(weightDate(now, gw))} or later.` };
      out.targetWeight = gw; date = date || weightDate(now, gw);
    } else {
      if (!text) return { err: named(k, 'Tap a target, or add your own.') };
      out.targetText = text;
    }
    goals.push(out);
  }
  date = date || addDays(ymd(), 84);
  return { goals: goals.map((g) => ({ ...g, date })) };
}
function bindGoalFields(root, f, redraw) {
  root.querySelectorAll('[data-gk]').forEach((b) => b.addEventListener('click', () => {
    keepGoalInputs(root, f); const k = b.dataset.gk, on = f.kinds.includes(k);
    f.kinds = GOAL_KINDS.map(([v]) => v).filter((v) => (v === k ? !on : f.kinds.includes(v))); redraw();
  }));
  root.querySelectorAll('[data-when]').forEach((b) => b.addEventListener('click', () => {
    const box = b.closest('.when'), i = box.querySelector('input'), own = b.dataset.when === 'own';
    box.querySelectorAll('[data-when]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    if (!own) i.value = b.dataset.when; i.parentElement.hidden = !own; if (own) try { i.showPicker?.(); } catch { /* tap the field instead */ }
  }));
}
// weight comes first in the list, so profile.goal is 'fat' whenever losing weight is one of the goals
const withGoals = (p, goals) => { const { target, goalReached, ...rest } = p; return { ...rest, goals, goal: goals.length ? goalToPlan(goals[0].kind) : p.goal }; };
async function saveGoals(goals) {
  return changePlan(withGoals(state.profile, goals));
}
async function goalSheet(after) {
  const lw = await latestWeight(), w = lw?.weight || state.profile.weight, f = goalForm(state.profile);
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>Your goals</h2><button class="btn small" data-close>Close</button></div>
      <p class="kv">A clear target keeps you going. It stays on your phone: groups never see it.</p>
      <form class="form" id="goalf">${goalFields(f, w)}
      <p class="err" id="goal-err" role="alert"></p><button class="btn primary wide">${f.kinds.length > 1 ? 'Save my goals' : 'Save my goal'}</button></form>`);
    bindGoalFields($('#sheet-body'), f, draw);
    $('#goalf').addEventListener('submit', async (e) => {
      e.preventDefault(); keepGoalInputs(e.target, f); const r = readGoals(f, goalsOf(state.profile), w);
      if (r.err) { $('#goal-err').textContent = r.err; return; }
      if (!w && f.now && f.kinds.includes('weight')) await firstWeight(f.now);
      await saveGoals(r.goals); if (typeof after === 'function') after(); else closeSheet(true); toast(`${r.goals.length > 1 ? 'Goals' : 'Goal'} saved. Let's go! 💪`); go(state.tab);
    });
  };
  draw();
}
// progress towards each goal, for the Home line, the goals sheet and the check-in
async function goalStatus() {
  const goals = goalsOf(state.profile); if (!goals.length) return [];
  const today = ymd(), lw = await latestWeight(), a = goals.some((t) => t.kind !== 'weight') ? await fun.activeDays(sessionDone) : null, tgt = weeklyTarget();
  return goals.map((t) => {
    const total = Math.max(1, (parseYmd(t.date) - parseYmd(t.startDate)) / 864e5), gone = Math.max(0, (parseYmd(today) - parseYmd(t.startDate)) / 864e5);
    const daysLeft = Math.max(0, Math.round((parseYmd(t.date) - parseYmd(today)) / 864e5)), timePct = Math.min(1, gone / total);
    if (t.kind === 'weight') {
      const now = lw?.weight ?? t.startWeight, from = t.startWeight, to = t.targetWeight;
      const pct = Math.max(0, Math.min(1, (from - now) / (from - to)));
      const expected = from - (from - to) * timePct, stale = !lw || (parseYmd(today) - parseYmd(lw.date)) / 864e5 > 7;
      const reached = now <= to;
      const status = reached ? 'reached' : stale ? 'weigh' : now <= expected + 0.3 ? 'on' : 'behind';
      return { t, pct, now, daysLeft, status, reached };
    }
    // other goals: consistency, weeks where you hit your active-days target since the goal started
    const byWeek = {};
    for (const d of a.days) if (d >= t.startDate) { const k = ymd(monday(parseYmd(d))); byWeek[k] = (byWeek[k] || 0) + 1; }
    const weeks = Math.max(1, Math.ceil((gone + 1) / 7)), hit = Object.values(byWeek).filter((n) => n >= tgt).length;
    const recent = [0, 1].map((i) => byWeek[ymd(monday(parseYmd(addDays(today, -7 * i))))] || 0);
    const status = t.reached ? 'reached' : weeks < 2 ? 'start' : (recent[1] >= tgt || recent[0] >= tgt) ? 'on' : 'behind';
    return { t, pct: t.reached ? 1 : timePct, daysLeft, status, hit, weeks, reached: !!t.reached };
  });
}
// one status for the whole card: whatever needs attention first, and "reached" only when every goal is
const mainStatus = (list) => ['behind', 'weigh', 'on', 'start', 'reached'].map((s) => list.find((g) => g.status === s)).find(Boolean) || null;
const GOAL_STATUS = { on: ['✅', 'On track'], behind: ['⚠️', 'A bit behind. One more active day this week gets you back on track.'], weigh: ['⚖️', 'Weigh in under Me → Progress to see if you\'re on track'], start: ['🚀', 'Just started. Keep showing up.'], reached: ['🎉', 'Goal reached!'] };
const GOAL_SHORT = { on: 'On track', behind: 'A bit behind', weigh: 'Weigh in', start: 'Just started', reached: '🎉 Reached!' };
const NO_GOALS = `<div class="goal-card empty"><div><b>🎯 Set your goals</b><small>A clear target and a date keeps you going.</small></div><button class="btn small primary" id="goal-set">Set goals</button></div>`;
const goalBar = (x) => `<div class="gc-bar" role="img" aria-label="${Math.round(x.pct * 100)}% of the way"><i style="width:${Math.round(x.pct * 100)}%"></i></div>`;
// Home gives the goals one slim line: the goal that needs attention first and how it's going. The rest opens on a tap.
async function goalRowHtml() {
  if (!state.profile || noPlan()) return '';
  const list = await goalStatus(), g = mainStatus(list), more = list.length - 1;
  if (!g && state.profile.wants) return ''; // new people are asked on a later visit (askCard)
  if (!g) return NO_GOALS;
  return `<button class="goal-row ${g.status}" id="goal-row" aria-haspopup="dialog"><span class="gr-t"><span aria-hidden="true">🎯</span><b>${esc(goalText(g.t))}</b>${more ? `<small>+${more} more</small>` : ''}<em>${GOAL_SHORT[g.status]}</em><i class="gr-go" aria-hidden="true">›</i></span>${g.t.kind === 'weight' ? goalBar(g) : ''}</button>`;
}
// Everything about the goals: opened from the line on Home, and part of the 2-week check-in
async function goalView() {
  const card = await goalCardHtml(), left = goalsOf(state.profile).some((t) => t.kind === 'weight') && (await goalStatus()).some((x) => x.t.kind === 'weight' && !x.reached), n = goalsOf(state.profile).length;
  sheet(`<div class="sheet-head"><h2>${n > 1 ? 'Your goals' : 'Your goal'}</h2><button class="btn small" data-close>Close</button></div>${card}
    ${left ? '<button class="btn primary wide" id="goal-weigh">⚖️ Log my weight</button>' : ''}<button class="btn wide" id="goal-edit" style="margin-top:8px">Change my goal${n > 1 ? 's' : ''}</button>`);
  bindGoalCard($('#sheet-body'));
  $('#goal-weigh')?.addEventListener('click', () => weighSheet(() => { if (state.tab === 'today') renderToday(); }));
}
async function goalCardHtml(inCheckin) {
  const list = await goalStatus(), g = mainStatus(list), many = list.length > 1;
  if (noPlan()) return '';
  if (!g) return state.profile.wants ? '' : NO_GOALS;
  const [ic, label] = g.status === 'weigh' && !inCheckin ? ['⚖️', 'Log your weight to see if you\'re on track'] : GOAL_STATUS[g.status], steps = state.plan?.targets?.steps, { t } = g, habit = list.filter((x) => x.weeks && !x.reached).sort((a, b) => b.weeks - a.weeks)[0] || list.find((x) => x.weeks);
  const left = g.reached ? '' : g.daysLeft ? `${Math.ceil(g.daysLeft / 7)} week${Math.ceil(g.daysLeft / 7) > 1 ? 's' : ''} left · ${esc(fmtDate(t.date))}` : 'Target date today';
  const weeksOn = habit ? `${habit.hit} of ${habit.weeks} week${habit.weeks > 1 ? 's' : ''} on target` : '';
  const rows = !many ? '' : list.map((x) => `<div class="gc-g"><div class="gc-h"><span>${esc(goalText(x.t))}</span>${x.reached ? '<small>🎉 Done</small>' : x.t.kind === 'weight' ? `<small>Now ${wt(x.now)}</small>` : inCheckin ? '' : `<button class="linkish" data-gdone="${x.t.kind}" aria-label="I did it: ${esc(goalText(x.t))}">I did it!</button>`}</div>${x.t.kind === 'weight' ? goalBar(x) : ''}</div>`).join('');
  return `<div class="goal-card ${g.status}">${many && !inCheckin ? '' : `<div class="gc-h"><b>🎯 ${many ? 'Your goals' : esc(goalText(t))}</b>${inCheckin ? '<button class="linkish" id="goal-edit">Edit</button>' : ''}</div>`}
    ${many ? rows : goalBar(g)}
    <div class="gc-m"><span>${!many && t.kind === 'weight' ? `Now ${wt(g.now)}` : weeksOn}</span><span>${left}</span></div>
    <p class="gc-s">${ic} ${esc(many && g.reached ? 'All goals reached!' : label)}</p>${steps && !g.reached ? `<p class="gc-why" style="font-style:normal">👟 Aim for ${steps.toLocaleString()} steps a day</p>` : ''}
    ${t.why ? `<p class="gc-why">“${esc(t.why)}”</p>` : ''}
    ${list.some((x) => x.reached) ? `<div class="row"><button class="btn small primary" id="goal-share">🎉 Share with my group</button>${g.reached ? '<button class="btn small" id="goal-new">Set a new goal</button>' : ''}</div>`
      : !many && t.kind !== 'weight' && !inCheckin ? `<button class="linkish" data-gdone="${t.kind}">I did it! Mark as reached</button>` : ''}</div>`;
}
function bindGoalCard(root) {
  root.querySelector('#goal-set')?.addEventListener('click', () => goalSheet());
  root.querySelector('#goal-edit')?.addEventListener('click', () => goalSheet());
  root.querySelector('#goal-new')?.addEventListener('click', async () => { state.profile = withGoals(state.profile, []); await db.put('kv', state.profile, 'profile'); goalSheet(); });
  root.querySelectorAll('[data-gdone]').forEach((b) => b.addEventListener('click', async () => {
    state.profile = withGoals(state.profile, goalsOf(state.profile).map((x) => (x.kind === b.dataset.gdone ? { ...x, reached: ymd() } : x)));
    await db.put('kv', state.profile, 'profile'); closeSheet(true); fun.confetti(); fun.buzz([20, 40, 20]); go(state.tab);
    toast('🎉 Goal reached!', [['Share with my group', goalShareSheet]]);
  }));
  root.querySelector('#goal-share')?.addEventListener('click', () => goalShareSheet());
}
/* ---------- Personal trainer sessions (for people who train with their own PT) ---------- */
const PT_KINDS = ['Cardio', 'Boxing', 'Mobility'];
const PT_EFFORT = [['Easy', '😌'], ['Moderate', '🙂'], ['Hard', '😤'], ['Very hard', '🥵']];
// Workouts saved before the body map only have words, e.g. "Upper body"
const focusText = (areas) => Object.keys(QUICK_AREAS).find((q) => QUICK_AREAS[q].length === areas.length && QUICK_AREAS[q].every((a) => areas.includes(a))) || areaNames(areas);
async function setOwnCoach(on, quiet) {
  state.settings = { ...state.settings, ownCoach: on ? ymd() : null }; await db.put('kv', state.settings, 'settings');
  if (!quiet) { toast(on ? 'Got it. The app won\'t plan workouts for you.' : 'The app\'s workouts are back.'); if (state.tab === 'today') renderToday(); }
}
// Log a workout done without the app's plan (alone or with a trainer), or change a saved one (at = its place in that day's list)
async function ptSheet(date = ymd(), at = null, what = 'My workout') {
  const load = async () => (await db.get('kv', dayKey(date)).catch(() => null)) || { kind: 'day', date, note: '', extra: [] };
  const old = at == null ? null : (await load()).extra?.[at];
  if (at != null && !old) return;
  let effort = old?.effort || ''; const picked = new Set(old ? areasIn(old) : []), kinds = new Set(PT_KINDS.filter((k) => (old?.focus || '').includes(k)));
  sheet(`<div class="sheet-head"><h2>What did you work?</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="ptf">
      <p class="kv" style="margin:0">Tap the body or the names. Pick as many as you like.</p><div id="bmp"></div>
      <div class="pick-row bm-chips">${PT_KINDS.map((k) => `<button type="button" class="chip ${kinds.has(k) ? 'on' : ''}" aria-pressed="${kinds.has(k)}" data-ptk="${k}">${k}</button>`).join('')}</div>
      ${minsField(old?.mins || 60)}
      <p class="lbl">How hard was it?</p><div class="pick-row">${PT_EFFORT.map(([l, e]) => `<button type="button" class="chip ${effort === l ? 'on' : ''}" data-pte="${l}">${e} ${l}</button>`).join('')}</div>
      ${noteField({ name: 'note', val: old?.note, groups: NOTE.own, max: 200, mic: voice.micBtn(), label: 'Note for yourself' })}
      <p class="kv small">Your group sees that you worked out and which areas. Effort and notes stay on your phone.</p>
      ${ownCoach() || old ? '' : '<label class="check"><input type="checkbox" name="own"> <span>I do my own workouts. Hide the app\'s plan.</span></label>'}
      <button class="btn primary wide">${old ? 'Save changes' : 'Save workout'}</button></form>`);
  bindPicker($('#bmp'), picked);
  document.querySelectorAll('[data-ptk]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.ptk, on = !kinds.has(k); if (on) kinds.add(k); else kinds.delete(k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }));
  document.querySelectorAll('[data-pte]').forEach((b) => b.addEventListener('click', () => { effort = b.dataset.pte; document.querySelectorAll('[data-pte]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#ptf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, mins = Math.round(num(f.mins.value)) || 0, areas = Object.keys(AREAS).filter((a) => picked.has(a));
    const item = { ...old, what: old?.what || what, pt: 1, areas, focus: [focusText(areas), ...PT_KINDS.filter((k) => kinds.has(k))].filter(Boolean).join(', '), mins: mins > 0 && mins < 600 ? mins : 60, effort, note: f.note.value.trim() };
    const rec = await load(); rec.extra = [...(rec.extra || [])];
    if (old) rec.extra[at] = item; else rec.extra.push(item);
    await db.put('kv', rec, dayKey(date)); sync.day(rec);
    if (old) { closeSheet(true); toast('Workout updated'); return go(state.tab); }
    fun.buzz(); fun.confetti();
    if (f.own?.checked) await setOwnCoach(true, true);
    badgeCheckQuiet(); if (state.tab === 'today') renderToday();
    const share = sync.enabled() && (await myGroups()).length > 0, target = extraTarget(date, rec.extra.length - 1, item);
    if (await wornNext(date, rec.extra.length - 1, () => { if (state.tab === 'today') renderToday(); if (share) ptShareSheet(item, target); })) return;
    if (share) ptShareSheet(item, target); else { closeSheet(true); toast('Workout logged 💪', [['📸 Add a photo', () => photoSheet(null, { own: true, target })]]); }
  });
}
async function ptShareSheet(item, target) {
  const said = [`Done my workout today${item.focus ? ': ' + item.focus.toLowerCase() : ''} 💪`, 'Workout done. Who\'s next? 😄', 'That was a tough one, but I did it!'];
  const groups = await myGroups(), tags = await groupTags();
  sheet(`<div class="sheet-head"><h2>💪 Session logged</h2><button class="btn small" data-close>Close</button></div>
    <p>It counts for your week and your groups can high-five you. Want to tell them how it went?</p>
    <form class="form" id="ptsh">${pickField({ name: 'm', label: 'Message', val: said[0], opts: said, own: 'Write my own', max: 200 })}
    <p class="lbl">Send to the chat of</p>${groups.map((g) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.id)}" checked> <span>${esc(tags[g.id] || g.name)}</span></label>`).join('')}
    <p class="err" id="ptsh-err"></p><button class="btn primary wide">Send</button>
    <button type="button" class="btn wide" id="ptsh-photo" style="margin-top:8px">📸 Share a photo instead</button>
    <button type="button" class="btn wide ghost" data-close style="margin-top:8px">Not now</button></form>`);
  $('#ptsh-photo').addEventListener('click', () => photoSheet(null, { target }));
  $('#ptsh').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, m = f.m.value.trim(), gs = [...f.querySelectorAll('[name=g]:checked')].map((x) => x.value);
    if (!m || !gs.length) return; const btn = f.querySelector('.primary'); btn.disabled = true;
    try { for (const g of gs) await sync.chatSend(g, m); closeSheet(true); toast('Sent to your group 💚'); }
    catch (er) { $('#ptsh-err').textContent = er.message; btn.disabled = false; }
  });
}
async function goalShareSheet() {
  const groups = await myGroups(), tags = await groupTags();
  if (!groups.length) { toast('Join a group first to share it.'); return; }
  const said = ['🎉 I reached my goal! Thanks for keeping me going.', 'Goal reached! On to the next one 💪', 'We did it! Couldn\'t have done it without you all 💚'];
  sheet(`<div class="sheet-head"><h2>🎉 Share your win</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="gshf">${pickField({ name: 'm', label: 'Message', val: said[0], opts: said, own: 'Write my own', max: 200 })}
    <p class="kv small">Only what you write here is shared. Your goal details and weight stay on your phone.</p>
    <p class="lbl">Share in the chat of</p>${groups.map((g) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.id)}" checked> <span>${esc(tags[g.id] || g.name)}</span></label>`).join('')}
    <p class="err" id="gsh-err"></p><button class="btn primary wide">Share</button></form>`);
  $('#gshf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, m = f.m.value.trim(), gs = [...f.querySelectorAll('[name=g]:checked')].map((x) => x.value);
    if (!m || !gs.length) return; const btn = f.querySelector('.primary'); btn.disabled = true;
    try { for (const g of gs) await sync.chatSend(g, m); closeSheet(true); fun.confetti(); toast('Shared with your group 💚'); }
    catch (er) { $('#gsh-err').textContent = er.message; btn.disabled = false; }
  });
}

/* ---------- Group chat: text, photos and 10-second videos, only for this group ---------- */
// Media can't be saved from the app: photos are drawn as backgrounds (no "Save image"), videos have no
// download or picture-in-picture, and long-press / right-click menus are blocked. Screenshots still work.
let chatTimer = 0;
// days photos and videos are kept: set on the server (PHOTO_DAYS), remembered from the last reply
const mediaDays = () => { try { return Number(localStorage.getItem('mediaDays')) || 5; } catch { return 5; } };
const CLIP_SEC = 10;
function protMedia(data) {
  if (data.startsWith('data:video')) {
    const bin = atob(data.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: data.slice(5, data.indexOf(';')) }));
    const w = document.createElement('div'); w.className = 'prot ch-vid';
    w.innerHTML = `<video playsinline loop preload="auto" disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback" src="${url}"></video><div class="shield"><span>▶</span></div>`;
    const v = w.querySelector('video'), sh = w.querySelector('.shield');
    sh.addEventListener('click', () => { if (v.paused) { v.play().catch(() => {}); sh.classList.add('on'); } else { v.pause(); sh.classList.remove('on'); } });
    return w;
  }
  const w = document.createElement('button'); w.type = 'button'; w.className = 'prot ch-pic'; w.setAttribute('aria-label', 'See the photo full screen'); w.addEventListener('click', () => bigPhoto(data)); w.style.backgroundImage = `url("${data}")`;
  const im = new Image(); im.onload = () => { w.style.aspectRatio = `${im.naturalWidth} / ${im.naturalHeight}`; }; im.src = data;
  return w;
}
// A chat photo on the whole screen, over the chat. Tap anywhere, Close, Esc or Android's back button closes it.
// Still a background, not an <img>, so there is nothing to press and save.
function bigPhoto(data) {
  const d = $('#big-photo'); d.querySelector('.prot').style.backgroundImage = `url("${data}")`;
  if (!d.open) { d.showModal(); d.focus({ preventScroll: true }); }
}
$('#big-photo').addEventListener('click', (e) => e.currentTarget.close());
$('#big-photo').addEventListener('close', (e) => { e.currentTarget.querySelector('.prot').style.backgroundImage = ''; });
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.prot')) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (e.target.closest?.('.prot')) e.preventDefault(); });
// reply = the message being answered: { key, name, mine, text, media }
async function chatSheet(g, onDone, reply = null) {
  const cached = await db.get('kv', 'chat:' + g.id).catch(() => null);
  let msgs = cached?.messages || [], err = '', media = '', busy = false, cam = null, emo = '', whoOf = '', emoWait = 0, emoLast = Promise.resolve(); const opened = new Map(); // photos already tapped open stay open
  const seen = () => { chatSeenNow(g.id); return db.put('kv', Date.now(), 'chatSeen:' + g.id).catch(() => {}); };
  const when = (t) => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };
  const mediaBtn = (m) => m.media === 'expired' ? '<span class="kv">Photo or video expired</span>' : m.media ? `<button class="ch-ph" data-cph="${esc(m.key)}">${m.media === 'video' ? '🎬 Tap to play video' : '📷 Tap to see photo'}</button>` : '';
  const what = (q) => q.text || (q.media === 'video' ? '🎬 Video' : q.media ? '📷 Photo' : ''), icon = (q) => (q.text && q.media ? (q.media === 'video' ? '🎬 ' : '📷 ') : '');
  const quoteHtml = (q) => q.gone ? '<div class="ch-q gone">This message is no longer here</div>' : `<button type="button" class="ch-q" data-cgo="${esc(q.key)}" aria-label="Go to ${q.mine ? 'your' : `${esc(q.name)}'s`} message"><b>${q.mine ? 'You' : esc(q.name)}</b><span>${icon(q)}${esc(what(q))}</span></button>`;
  // Emojis under a message. The ones given: a tap shows who gave them. After a tap on Emoji: all of them, and a tap gives yours or takes it back
  const emoHtml = (m) => {
    const did = m.did || [], pick = emo === m.key, open = !pick && whoOf === m.key, l = REACTS.filter((e) => pick || m.reacts?.[e]); if (!l.length || !sync.canReply()) return '';
    return `<div class="reacts ch-rx">${l.map((e) => `<button type="button" class="rx ${did.includes(e) ? 'on' : ''}" data-of="${esc(m.key)}" ${pick ? `data-crx="${e}" aria-pressed="${did.includes(e)}"` : `data-cwho="${e}" aria-expanded="${open}" aria-label="${e} ${m.reacts[e]}, see who"`}>${e}${m.reacts?.[e] ? `<small>${m.reacts[e]}</small>` : ''}</button>`).join('')}</div>${open ? `<div class="whos" data-of="${esc(m.key)}">${whoHtml(m, true)}</div>` : ''}`;
  };
  const body = () => msgs.length ? msgs.map((m) => `<div class="ch-m ${m.mine ? 'me' : ''}" data-k="${esc(m.key)}">${m.mine ? '' : avatarHtml(m.avatar, m.name, 'sm')}<div class="ch-b">${m.mine ? '' : `<b>${esc(m.name)}</b>`}${m.re ? quoteHtml(m.re) : ''}
      ${m.local ? `<span class="kv">${m.media === 'video' ? '🎬' : '📷'} Sending…</span>` : mediaBtn(m)}${m.text ? `<p>${esc(m.text)}</p>` : ''}${emoHtml(m)}
      <small>${esc(when(m.at))}${sync.canReply() && !String(m.key).startsWith('tmp') ? ` · <button class="linkish" data-cre="${esc(m.key)}" aria-label="Reply to ${m.mine ? 'your own' : `${esc(m.name)}'s`} message">Reply</button> · <button class="linkish" data-cem="${esc(m.key)}" aria-expanded="${emo === m.key}" aria-label="Add an emoji to ${m.mine ? 'your own' : `${esc(m.name)}'s`} message">Emoji</button>` : ''}${m.mine && !m.local ? ` · <button class="linkish" data-cdel="${esc(m.key)}">Delete</button>` : ''}${!m.mine && safe.on() ? ` · <button class="linkish" data-cmore="${esc(m.key)}" aria-label="More about ${esc(m.name)}'s message">More</button>` : ''}</small></div></div>`).join('')
    : '<div class="ch-empty"><div class="big-emoji">💬</div><p>No messages yet. Say hi, share a win, or plan a walk together.</p></div>';
  const paint = () => {
    const list = $('#ch-list'); if (!list) return;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    list.innerHTML = body(); $('#ch-err').textContent = err;
    list.querySelectorAll('[data-cph]').forEach((x) => { const el = opened.get(x.dataset.cph); if (el) x.replaceWith(el); });
    if (atEnd) list.scrollTop = list.scrollHeight;
    list.querySelectorAll('[data-cph]').forEach((x) => x.addEventListener('click', async () => {
      x.disabled = true; x.textContent = 'Loading…';
      try { const j = await sync.chatPhoto(g.id, x.dataset.cph); const el = protMedia(j.media); opened.set(x.dataset.cph, el); if (!x.isConnected) { paint(); return; } x.replaceWith(el); el.querySelector('.shield')?.click(); }
      catch (er) { x.textContent = er.message; }
    }));
    list.querySelectorAll('[data-cem]').forEach((x) => x.addEventListener('click', () => { emo = emo === x.dataset.cem ? '' : x.dataset.cem; whoOf = ''; paint(); [...list.children].find((y) => y.dataset.k === emo)?.scrollIntoView({ block: 'nearest' }); }));
    list.querySelectorAll('[data-cwho]').forEach((x) => x.addEventListener('click', () => { whoOf = whoOf === x.dataset.of ? '' : x.dataset.of; emo = ''; paint(); [...list.children].find((y) => y.dataset.k === whoOf)?.querySelector('.whos')?.scrollIntoView({ block: 'nearest' }); }));
    const react = (key, e) => {
      const m = msgs.find((y) => y.key === key); if (!m) return; const on = !(m.did || []).includes(e);
      if (m.by) m.by = { ...m.by, [e]: on ? [...(m.by[e] || []), { name: 'You', mine: true }] : (m.by[e] || []).filter((y) => !y.mine) };
      m.did = on ? [...(m.did || []), e] : m.did.filter((y) => y !== e); m.reacts = { ...m.reacts, [e]: Math.max(0, (m.reacts?.[e] || 0) + (on ? 1 : -1)) }; emo = ''; fun.buzz(); paint();
      emoWait++; emoLast = emoLast.then(() => sync.chatReact(g.id, m.key, e, on)).catch((er) => toast(`Your emoji wasn't sent: ${er.message}`)).then(() => { if (!--emoWait) refresh(); });
    };
    list.querySelectorAll('[data-crx]').forEach((x) => x.addEventListener('click', () => react(x.dataset.of, x.dataset.crx)));
    list.querySelectorAll('[data-cundo]').forEach((x) => x.addEventListener('click', () => react(x.closest('.whos').dataset.of, x.dataset.cundo)));
    list.querySelectorAll('[data-cre]').forEach((x) => x.addEventListener('click', () => replyTo(x.dataset.cre)));
    list.querySelectorAll('[data-cgo]').forEach((x) => x.addEventListener('click', () => {
      const to = [...list.children].find((y) => y.dataset.k === x.dataset.cgo); if (!to) { toast('That message is further back than this chat shows.'); return; }
      list.scrollTop += to.getBoundingClientRect().top - list.getBoundingClientRect().top - 40; to.classList.remove('hit'); void to.offsetWidth; to.classList.add('hit');
    }));
    list.querySelectorAll('[data-cmore]').forEach((x) => x.addEventListener('click', () => {
      const m = msgs.find((y) => y.key === x.dataset.cmore), draft = $('#chf').t.value; if (!m) return; stopCam();
      safetySheet(g, { kind: 'chat', item: m.key, name: m.name, what: m.media === 'video' ? 'video' : m.media === 'photo' ? 'photo' : 'message', text: m.text }, async () => { await chatSheet(g, onDone, reply); $('#chf').t.value = draft; });
    }));
    list.querySelectorAll('[data-cdel]').forEach((x) => x.addEventListener('click', async () => {
      const k = x.dataset.cdel; msgs = msgs.filter((m) => m.key !== k); paint();
      try { await sync.chatDelete(g.id, k); if (Object.values(await photoLinks()).some((l) => l[g.id] === k)) { err = 'Deleted from this chat. To remove it everywhere, open it in What\'s new and tap Delete photo.'; paint(); } } catch (er) { err = er.message; refresh(); }
    }));
  };
  // "Replying to Naif", above the ready-made answers, until it is sent or closed
  const paintReply = () => {
    const box = $('#ch-re'); if (!box) return;
    box.innerHTML = reply ? `<div class="ch-rb"><div class="ch-q"><b>Replying to ${reply.mine ? 'yourself' : esc(reply.name)}</b><span>${icon(reply)}${esc(what(reply))}</span></div><button type="button" class="btn small" aria-label="Don't reply to this message">✕</button></div>` : '';
    box.querySelector('button')?.addEventListener('click', () => { reply = null; paintReply(); });
  };
  const replyTo = (key) => { const m = msgs.find((y) => y.key === key); if (!m) return; reply = m; paintReply(); $('#chf').t.focus(); chatFit(); };
  // Swiping a message to the right answers it, like the Reply link. Up and down still scrolls (touch-action in styles.css),
  // and the left edge of the screen is left to the phone's own "back"
  let drag = null;
  const swipes = (list) => {
    const EDGE = 24, FAR = 56; let last = 0;
    const end = (go) => {
      const d = drag; drag = null; if (!d?.on) return; d.el.classList.remove('drag', 'far'); d.el.style.removeProperty('--x');
      last = Date.now(); if (go && d.x >= FAR) replyTo(d.key); refresh();
    };
    list.addEventListener('touchstart', (e) => {
      if (drag) return end(false); // a second finger
      const t = e.touches[0], el = e.target.closest('.ch-m'); if (e.touches.length > 1 || !el || t.clientX < EDGE || !sync.canReply() || el.dataset.k.startsWith('tmp')) return;
      drag = { el, key: el.dataset.k, x0: t.clientX, y0: t.clientY, x: 0, on: false };
    }, { passive: true });
    list.addEventListener('touchmove', (e) => {
      if (!drag) return; const t = e.touches[0], dx = t.clientX - drag.x0, dy = Math.abs(t.clientY - drag.y0);
      if (!drag.on) { if (dy > 10 || dx < -10) { drag = null; return; } if (dx < 12 || dx < dy * 1.5) return; drag.on = true; drag.el.classList.add('drag'); }
      const was = drag.x; drag.x = Math.max(0, Math.min(80, dx - 12)); drag.el.style.setProperty('--x', drag.x + 'px');
      if ((was >= FAR) !== (drag.x >= FAR)) { drag.el.classList.toggle('far', drag.x >= FAR); if (drag.x >= FAR) fun.buzz(); }
    }, { passive: true });
    list.addEventListener('touchend', () => end(true)); list.addEventListener('touchcancel', () => end(false));
    list.addEventListener('click', (e) => { if (Date.now() - last < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // a swipe that starts on a photo or link doesn't also tap it
  };
  let stopLive = null, again = 0; const lt = () => sync.liveTopic(g.id);
  // the cloud version says when to look; looking again a moment later catches two messages right after each other
  const listen = () => { if (stopLive || !lt() || !$('#ch-list')) return; stopLive = liveCh.watch(lt(), (what) => { if (what === 'board') { refresh(); return; } if (what !== 'chat') return; refresh(); clearTimeout(again); again = setTimeout(refresh, 700); }); };
  const refresh = async () => {
    if (!navigator.onLine || !$('#ch-list') || busy || emoWait || drag?.on) return;
    try { const n = await sync.chatList(g.id); listen(); if (busy || emoWait || drag?.on) return; if (JSON.stringify(n) !== JSON.stringify(msgs)) { msgs = n; paint(); } err = ''; seen(); }
    catch (er) { err = er.message; paint(); }
  };
  const stopCam = () => { cam?.stream?.getTracks().forEach((t) => t.stop()); clearInterval(cam?.tick); cam = null; $('#ch-rec').innerHTML = ''; };
  sheet(`<div class="sheet-head"><h2>💬 ${esc(g.name)}</h2><button class="btn small" data-close>Close</button></div>
    <div class="ch-list" id="ch-list"></div><p class="err" id="ch-err"></p>
    <div id="ch-rec"></div><div id="ch-prev"></div>
    <div id="ch-re"></div><div class="qreply">${CHAT_PICKS.map((x) => `<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <form class="cm-f ch-f" id="chf"><label class="btn small ch-cam" aria-label="Add a photo">📷<input type="file" id="ch-file" accept="image/*" hidden></label>
      <button type="button" class="btn small ch-cam" id="ch-vid" aria-label="Record a 10-second video">🎬</button>
      <input name="t" maxlength="500" placeholder="Message…" autocomplete="off" aria-label="Message">${voice.micBtn(true)}<button class="btn primary small">Send</button></form>
    <p class="kv">Only this group sees this chat, inside the app. Photos and videos are deleted after ${mediaDays()} days and can't be saved from the app. Messages go after 30 days.</p>`, () => { clearInterval(chatTimer); clearTimeout(again); stopLive?.(); stopCam(); onDone?.(); });
  paint(); paintReply(); const l = $('#ch-list'); swipes(l); l.scrollTop = l.scrollHeight;
  const prev = () => {
    const p = $('#ch-prev'); p.innerHTML = ''; $('#chf').classList.toggle('has-media', !!media); // Send, not the microphone, even with no words
    if (!media) return;
    const box = document.createElement('div'); box.className = 'ch-pv'; box.append(protMedia(media));
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn small'; x.textContent = 'Remove'; x.addEventListener('click', () => { media = ''; prev(); });
    box.append(x); p.append(box);
  };
  $('#ch-file').addEventListener('change', async (e) => { stopCam(); try { media = await shrinkImage(e.target.files[0], { side: 1080 }, 0.72); if (media.length > 650000) media = await shrinkImage(e.target.files[0], { side: 800 }, 0.6); prev(); } catch { err = 'Couldn\'t read that photo.'; paint(); } e.target.value = ''; });
  $('#ch-vid').addEventListener('click', () => (cam ? stopCam() : recordClip()));
  // Record a clip in the app (max 10 seconds, small file). Gallery videos aren't uploaded.
  async function recordClip(facing = 'user') {
    stopCam(); media = ''; prev();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { err = 'This phone can\'t record video here.'; paint(); return; }
    const box = $('#ch-rec'); box.innerHTML = '<p class="kv">Starting camera…</p>';
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } }); }
    catch { box.innerHTML = ''; err = ANDROID ? 'Allow the camera and microphone for this app in Chrome settings.' : 'Allow the camera and microphone: Settings → Safari → Camera and Microphone.'; paint(); return; }
    cam = { stream, facing };
    box.innerHTML = `<div class="ch-live"><video playsinline muted autoplay></video><span class="ch-count" id="ch-count">${CLIP_SEC}s</span></div>
      <div class="row"><button type="button" class="btn primary" id="ch-go">● Record</button><button type="button" class="btn" id="ch-flip">Flip</button><button type="button" class="btn" id="ch-cancel">Cancel</button></div>`;
    const v = box.querySelector('video'); v.srcObject = stream;
    $('#ch-cancel').addEventListener('click', stopCam);
    $('#ch-flip').addEventListener('click', () => recordClip(facing === 'user' ? 'environment' : 'user'));
    $('#ch-go').addEventListener('click', () => {
      if (cam.mr) { cam.mr.stop(); return; }
      const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
      const mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 });
      const chunks = [], t0 = Date.now(); cam.mr = mr;
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        const blob = new Blob(chunks, { type: (mr.mimeType || type || 'video/mp4').split(';')[0] }); stopCam();
        const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
        const clean = String(data).replace(/^data:video\/(mp4|webm)[^,]*,/i, (m0, k) => `data:video/${k.toLowerCase()};base64,`);
        if (clean.length > 2500000) { err = 'That clip is too big to send. Try a shorter one.'; paint(); return; }
        media = clean; prev();
      };
      mr.start(500); $('#ch-go').textContent = '■ Stop'; $('#ch-flip').disabled = true; fun.buzz();
      cam.tick = setInterval(() => { const left = Math.max(0, CLIP_SEC - Math.floor((Date.now() - t0) / 1000)); const c = $('#ch-count'); if (c) { c.textContent = left + 's'; c.classList.add('on'); } if (Date.now() - t0 >= CLIP_SEC * 1000 && mr.state === 'recording') mr.stop(); }, 200);
    });
  }
  $('#sheet-body').querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => { if (busy) return; const i = $('#chf').t, was = i.value; i.value = b.dataset.say; $('#chf').requestSubmit(); if (navigator.onLine) i.value = was; }));
  $('#chf').addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return; const f = e.target, t = f.t.value.trim(); if (!t && !media) return;
    if (!navigator.onLine) { err = 'You\'re offline. Try again when you have signal.'; paint(); return; }
    busy = true; const md = media, re = reply, kind = md.startsWith('data:video') ? 'video' : md ? 'photo' : '';
    const temp = { key: 'tmp' + Date.now(), mine: true, local: !!md, name: 'You', text: t, media: kind, at: Date.now(), ...(re ? { re } : {}) };
    msgs = [...msgs, temp]; f.t.value = ''; media = ''; reply = null; prev(); paintReply(); paint(); $('#ch-list').scrollTop = 1e9; fun.buzz();
    try { await sync.chatSend(g.id, t, md, { reply: re?.key }); busy = false; await refresh(); }
    catch (er) { busy = false; msgs = msgs.filter((m) => m !== temp); f.t.value = t; media = md; reply = re; prev(); paintReply(); err = er.message; paint(); }
  });
  clearInterval(chatTimer); let quietPolls = 0; chatTimer = setInterval(() => { if (!$('#ch-list')) { clearInterval(chatTimer); return; } if (!document.hidden && (!liveCh.up(lt()) || ++quietPolls % 8 === 0)) refresh(); }, 8000);
  refresh();
}
/* ---------- Report and block. t = what it's about: { kind, item, name, what, text } ----------
   back = return to where they were; gone = where to go when that thing is now hidden */
async function safetySheet(g, t, back, gone = back) {
  const f = String(t.name).split(' ')[0], start = (title, body) => { sheet(`<div class="sheet-head"><h2>${esc(title)}</h2><button class="btn small" id="sf-back">‹ Back</button></div>${body}<p class="err" id="sf-err" role="alert"></p>`); };
  const run = async (btn, call, all, msg) => {
    const was = btn.textContent; btn.disabled = true; btn.textContent = 'One moment…';
    try { await call(); } catch (er) { btn.disabled = false; btn.textContent = was; if ($('#sf-err')) $('#sf-err').textContent = er.message + '.'; return; }
    await forgetSeen(all ? (await myGroups()).map((x) => x.id) : [g.id]); fun.buzz(); if (btn.isConnected) await gone(); toast(msg); if (all) { refreshInbox(true); refreshUnread(true); }
  };
  const menu = () => {
    start(t.kind === 'person' ? t.name : `${t.name}'s ${t.what}`, safe.menuHtml(t, f, { esc })); $('#sf-back').addEventListener('click', back);
    $('#sf-report').addEventListener('click', report); $('#sf-block').addEventListener('click', block);
  };
  const report = () => {
    start(t.kind === 'person' ? `Report ${f}` : `Report this ${t.what}`, safe.reportHtml(f, { esc })); $('#sf-back').addEventListener('click', menu); let why = '';
    const pick = $('#sheet-body').querySelectorAll('[data-why]');
    pick.forEach((x) => x.addEventListener('click', () => { why = x.dataset.why; $('#sf-err').textContent = ''; pick.forEach((y) => { y.classList.toggle('on', y === x); y.setAttribute('aria-checked', y === x); }); }));
    $('#sf-send').addEventListener('click', (e) => {
      if (!why) { $('#sf-err').textContent = 'Tap what\'s wrong first.'; return; } const also = $('#sf-also').checked;
      run(e.target, () => sync.reportSend(g.id, t.kind, t.item, why, also), also, `Thank you. Your report is sent${also ? ` and ${f} is blocked` : ''}.`);
    });
  };
  const block = () => {
    start(`Block ${f}?`, safe.blockHtml(f, g.owner, { esc })); $('#sf-back').addEventListener('click', menu);
    $('#sf-go').addEventListener('click', (e) => run(e.target, () => sync.blockOn(g.id, t.kind, t.item), true, `${f} is blocked. You can undo this in Settings.`));
  };
  menu();
}
// What the phone remembers of these groups may still hold something that is now hidden
async function forgetSeen(ids) {
  for (const id of ids) { for (const r of (await db.get('kv', 'recipes:' + id).catch(() => null)) || []) await db.del('kv', 'recipe:' + r.id).catch(() => {}); for (const k of ['chat:', 'gboard:', 'recipes:']) await db.del('kv', k + id).catch(() => {}); }
  await db.del('kv', 'inbox').catch(() => {});
}
async function blockedSheet() {
  let l = null, note = 'Loading…';
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>People I blocked</h2><button class="btn small" id="sf-back">‹ Settings</button></div>${note ? `<p class="kv" role="status">${esc(note)}</p>` : safe.blockedHtml(l, { esc })}`);
    $('#sf-back').addEventListener('click', openSettings);
    $('#sheet-body').querySelectorAll('[data-unblock]').forEach((x) => x.addEventListener('click', async () => {
      const who = l.find((y) => y.id === x.dataset.unblock); x.disabled = true; x.textContent = 'One moment…';
      try { l = (await sync.blockOff(who.id)).blocked; await forgetSeen((await myGroups()).map((g) => g.id)); toast(`${who.name} is unblocked.`); if (x.isConnected) draw(); if (state.tab === 'friends') renderFriends(); }
      catch (er) { x.disabled = false; x.textContent = 'Unblock'; toast(`Didn't work: ${er.message}`); }
    }));
  };
  draw(); try { l = (await sync.blockList()).blocked; note = ''; } catch (er) { note = er.message; }
  if ($('#sheet').open && $('#sheet-body h2')?.textContent === 'People I blocked') draw();
}
const CHAT_PICKS = ['I\'m in 👍', 'Great work! 💪', 'Not this time', 'What time?'], CM_PICKS = ['Great work! 💪', 'Love this ❤️', 'Looking strong 🔥'];
const REACTS = ['❤️', '👍', '👏', '🔥', '💪', '😂'];
// Who chose which emoji, one line each. by = { '👍': [{ name, mine }] }; an answer saved before v121 only has counts. undo = adds a way to take back your own
function whoHtml({ reacts, by, did = [] }, undo) {
  return REACTS.filter((e) => reacts?.[e]).map((e) => {
    const l = by?.[e], rest = reacts[e] - (did.includes(e) ? 1 : 0);
    const n = [...(did.includes(e) ? ['You'] : []), ...(l ? l.filter((x) => !x.mine).map((x) => x.name) : rest > 0 ? [`${rest} ${did.includes(e) ? (rest === 1 ? 'other' : 'others') : rest === 1 ? 'person' : 'people'}`] : [])];
    return `<div class="who"><span aria-hidden="true">${e}</span><span>${esc(n.join(', '))}</span>${undo && did.includes(e) ? `<button type="button" class="linkish" data-cundo="${e}" aria-label="Remove your ${e}">Remove mine</button>` : ''}</div>`;
  }).join('');
}
const MEAL_PICKS = ['Looks delicious! 😋', 'Recipe please! 🙏', 'Save me some! 🍽️'];
async function viewPhoto(key, mine, caption, name, group) {
  sheet(`<div class="sheet-head"><h2>${esc(name)}</h2><button class="btn small" data-close>Close</button></div><p class="kv">Loading…</p>`, () => renderFriends());
  let j, q = Promise.resolve(); // send reactions and comments one after another, in order
  const later = (fn) => (q = q.then(fn).catch((er) => toast(er.message)));
  const draw = () => {
    const cm = (j.comments || []).map((c) => `<div class="cm ${c.mine ? 'me' : ''}"><b>${esc(c.name)}</b> ${esc(c.text)}${!c.mine && c.key && safe.on() ? ` <button class="linkish cm-more" data-cmmore="${esc(c.key)}" aria-label="More about ${esc(c.name)}'s comment">More</button>` : ''}</div>`).join('');
    $('#sheet-body').innerHTML = `<div class="sheet-head"><h2>${esc(name)}</h2><button class="btn small" data-close>Close</button></div>
      <div class="prot ph-view ph-bg" style="background-image:url(&quot;${j.image}&quot;)"></div>${caption ? `<p class="ph-cap">${esc(caption)}</p>` : ''}
      <div class="reacts">${REACTS.map((e) => `<button class="rx ${(j.mine || []).includes(e) ? 'on' : ''}" data-rx="${e}" aria-pressed="${(j.mine || []).includes(e)}">${e}${j.reacts?.[e] ? `<small>${j.reacts[e]}</small>` : ''}</button>`).join('')}</div>${Object.values(j.reacts || {}).some((n) => n) ? `<div class="whos">${whoHtml({ reacts: j.reacts, by: j.by, did: j.mine })}</div>` : ''}
      <div class="cms">${cm || '<p class="kv">No comments yet. Say something nice!</p>'}</div>
      <div class="qreply">${(j.meal ? MEAL_PICKS : CM_PICKS).map((x) => `<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <form class="cm-f" id="cmf"><input name="t" maxlength="280" placeholder="Add a comment…" autocomplete="off" aria-label="Comment">${voice.micBtn(true)}<button class="btn primary small">Send</button></form>
      ${j.meal ? `<button class="btn wide" id="ph-rc">${j.recipe ? '📖 See it in Our recipes' : '📖 Save to Our recipes'}</button>` : ''}
      ${mine ? '<button class="btn danger wide" id="ph-del" style="margin-top:10px">Delete photo</button>' : safe.on() ? '<button class="linkish sf-link" id="ph-more">Report or block</button>' : ''}`;
    $('#sheet-body').querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet()));
    $('.ph-view').addEventListener('contextmenu', (e) => e.preventDefault());
    { const pv = $('.ph-view'), im = new Image(); im.onload = () => { pv.style.aspectRatio = `${im.naturalWidth} / ${im.naturalHeight}`; }; im.src = j.image; }
    $('#sheet-body').querySelectorAll('[data-rx]').forEach((b) => b.addEventListener('click', async () => {
      const e = b.dataset.rx, on = (j.mine || []).includes(e);
      j.mine = on ? j.mine.filter((x) => x !== e) : [...(j.mine || []), e]; j.reacts = { ...j.reacts, [e]: Math.max(0, (j.reacts?.[e] || 0) + (on ? -1 : 1)) };
      fun.buzz(); draw();
      later(() => sync.photoReact(key, group, e));
    }));
    $('#sheet-body').querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => { $('#cmf').t.value = b.dataset.say; $('#cmf').requestSubmit(); }));
    $('#cmf').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const t = ev.target.t.value.trim(); if (!t) return;
      ev.target.querySelector('.primary').disabled = true;
      j.comments = [...(j.comments || []), { name: 'You', text: t, mine: true }]; draw();
      later(async () => { await sync.photoComment(key, group, t); j = { ...j, ...(await sync.photoGet(key, group)) }; if ($('#cmf')) draw(); });
    });
    const again = () => viewPhoto(key, mine, caption, name, group), about = async (t, gone) => { const g = (await myGroups()).find((x) => x.id === group); if (g) safetySheet(g, t, again, gone); };
    $('#ph-more')?.addEventListener('click', () => about({ kind: 'photo', item: key, name, what: 'photo', text: caption }, () => { closeSheet(true); renderFriends(); }));
    $('#sheet-body').querySelectorAll('[data-cmmore]').forEach((x) => x.addEventListener('click', () => { const c = j.comments.find((y) => y.key === x.dataset.cmmore); about({ kind: 'comment', item: c.key, name: c.name, what: 'comment', text: c.text }); }));
    $('#ph-rc')?.addEventListener('click', async (e) => {
      const g = (await myGroups()).find((x) => x.id === group); if (!g) return; if (j.recipe) return recipeView(g, j.recipe);
      if (!caption) return nameMeal(g);
      saveMeal(g, caption, e.target);
    });
    $('#ph-del')?.addEventListener('click', async (e) => {
      const b = e.target; b.disabled = true; b.textContent = 'Deleting…';
      // the chats first: if that fails, the photo is still here to try again
      try { await photoGone(key); await sync.photoDelete(key); closeSheet(); toast('Photo deleted.'); } catch (er) { if (b.isConnected) { b.disabled = false; b.textContent = `Didn't work, try again (${er.message})`; } }
    });
  };
  async function saveMeal(g, title, btn) {
    const was = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    try { const res = await sync.recipeSave(g.id, { title, photo: key, thumb: await thumbOf(j.image) }); j.recipe = res.id; toast(`📖 Saved in Our recipes.${mine ? '' : ` ${name.split(' ')[0]} has been told.`}`); recipeView(g, res.id); if (state.tab === 'friends') renderFriends(); }
    catch (er) { btn.disabled = false; btn.textContent = was; toast(`Didn't save: ${er.message}`); }
  }
  // the photo was posted without a name
  function nameMeal(g) {
    sheet(`<div class="sheet-head"><h2>Name this meal</h2><button class="btn small" data-close>Close</button></div><form class="form" id="nmf"><div>${rcp.dishHtml('', { esc })}</div><p class="err" id="nm-err" role="alert"></p><button class="btn primary wide">Save to Our recipes</button></form>`, () => renderFriends());
    $('#nmf').addEventListener('submit', (e) => { e.preventDefault(); const t = e.target.dish.value.trim(); if (!t) { $('#nm-err').textContent = 'Give it a name first.'; return; } saveMeal(g, t, e.target.querySelector('.primary')); });
  }
  try { j = await sync.photoGet(key, group); draw(); } catch (er) { $('#sheet-body .kv').textContent = er.message; }
}

/* ---------- Unread group chat: badges on the Friends tab, group cards and Chat button, plus a Today shortcut ---------- */
let unread = {}, unreadAt = 0, unreadBusy = false;
const unreadTotal = () => Object.values(unread).reduce((a, n) => a + n, 0);
const cnt = (n) => n ? `<i class="cnt" aria-label="${n} new">${n > 99 ? '99+' : n}</i>` : '';
const newMsgs = (n) => n ? `<b class="gl-new" aria-label="${n} new message${n > 1 ? 's' : ''}">💬 ${n > 99 ? '99+' : n} new</b>` : '';
function paintUnread() {
  const tab = document.querySelector('.tabs [data-tab="friends"]'), t = unreadTotal();
  if (tab) { tab.querySelector('.cnt')?.remove(); if (t) tab.insertAdjacentHTML('beforeend', cnt(t)); }
  document.querySelectorAll('[data-un]').forEach((c) => { c.innerHTML = newMsgs(unread[c.dataset.un]); });
  const gc = $('#g-chat'); if (gc && fr.group) { gc.querySelector('.cnt,.dot')?.remove(); if (unread[fr.group]) gc.insertAdjacentHTML('beforeend', cnt(unread[fr.group])); }
}
async function refreshUnread(force) {
  if (unreadBusy || document.hidden || !sync.enabled() || !navigator.onLine) return;
  if (!force && Date.now() - unreadAt < 10000) return;
  const gs = (await myGroups()).map((g) => g.id); if (!gs.length) { unread = {}; paintUnread(); push.showUnread(unread); await sync.pushInfo().catch(() => {}); return; }
  unreadBusy = true; unreadAt = Date.now();
  try {
    const before = JSON.stringify(unread); unread = await sync.chatUnread(gs); watchBadges(); paintUnread(); push.showUnread(unread); sendMarks();
    if (JSON.stringify(unread) !== before && state.tab === 'today' && !$('#sheet').open) renderToday({ keep: true });
  } catch { /* older script or offline: the Chat button dot still works */ }
  unreadBusy = false;
}
function chatSeenNow(gid) {
  if (unread[gid]) { delete unread[gid]; paintUnread(); db.put('kv', { at: Date.now(), groups: unread }, 'unread').catch(() => {}); }
  push.showUnread(unread);
}
/* ---------- Notifications: one offer on the Together tab, and a switch in Settings ---------- */
async function pushNote() {
  if (!(await push.ready()) || push.blocked() || (await push.isOn()) || (await db.get('kv', 'pushAsked').catch(() => null))) return '';
  return `<div class="note push"><p><b>🔔 Know when someone writes</b></p><p class="kv">Get a notification for new messages, high-fives and hellos, even when FitBurrow is closed.</p>
    <div class="row"><button class="btn small primary" id="push-yes">Turn on notifications</button><button class="btn small" id="push-no">Not now</button></div></div>`;
}
function bindPushNote() {
  const done = async () => { await db.put('kv', 1, 'pushAsked'); $('.note.push')?.remove(); };
  $('#push-no')?.addEventListener('click', async () => { await done(); toast('OK. You can turn them on any time in Settings.'); });
  $('#push-yes')?.addEventListener('click', async (e) => {
    const b = e.target; b.disabled = true; b.textContent = 'Turning on…';
    try { await push.turnOn(); await done(); toast('🔔 Notifications are on'); }
    catch (er) { if (push.blocked()) await done(); else { b.disabled = false; b.textContent = 'Turn on notifications'; } toast(er.message + '.'); }
  });
}
async function drawPushSettings() {
  const box = $('#set-push'); if (!box) return;
  const on = await push.isOn(), quiet = await push.quiet(), ready = await push.ready(), canRemind = await rem.ready(), reminding = await rem.isOn(state.settings);
  if (!push.supported()) { box.innerHTML = IOS && !STANDALONE ? '<h2>Notifications</h2><p class="kv">Add FitBurrow to your Home Screen first (see Install below), then turn on notifications there.</p>' : ''; return; }
  if (!ready && !on) { box.innerHTML = ''; return; }
  box.innerHTML = `<h2>Notifications</h2>
    ${push.blocked() ? `<p class="kv">Notifications are blocked for FitBurrow. ${IOS ? 'On your iPhone, open Settings → Notifications → FitBurrow and allow them' : ANDROID ? 'Press and hold the FitBurrow icon, tap App info → Notifications and allow them' : 'Allow them in your browser\'s settings for this site'}, then come back here.</p>`
    : `<label class="check"><input type="checkbox" id="push-on" ${on ? 'checked' : ''}> <span>Tell me about new messages<br><small class="kv">Also high-fives and hellos from your groups. Shows on your phone even when FitBurrow is closed.</small></span></label>
      ${on ? `<label class="check"><input type="checkbox" id="push-quiet" ${quiet ? 'checked' : ''}> <span>Quiet at night<br><small class="kv">No messages from 10 pm to 7 am. You get one summary in the morning.</small></span></label>` : ''}
      <p class="kv" id="push-st" role="status"></p>
      ${canRemind ? `<h2>Workout reminders</h2><p class="kv">${reminding ? '⏰ ' + esc(rem.text(state.settings.remind)) : 'Get a reminder on your workout days, at the time you pick.'}</p><button type="button" class="btn wide" id="set-remind">${reminding ? 'Change or turn off' : '⏰ Set a reminder'}</button>` : ''}`}`;
  $('#set-remind')?.addEventListener('click', () => remindSheet(async () => { openSettings(); await drawPushSettings(); $('#set-remind')?.scrollIntoView({ block: 'center' }); }));
  const change = (id, busy, fn) => $(id)?.addEventListener('change', async (e) => {
    const v = e.target.checked; e.target.disabled = true; $('#push-st').textContent = busy; let msg;
    try { msg = await fn(v); } catch (er) { msg = er.message + '.'; }
    await drawPushSettings(); if ($('#push-st')) $('#push-st').textContent = msg;
  });
  change('#push-on', 'One moment…', async (v) => { if (v) { await push.turnOn(); return 'Notifications are on.'; } await push.turnOff(reminding); return reminding ? 'No more messages. Your workout reminders stay on.' : 'Notifications are off.'; });
  change('#push-quiet', 'Saving…', async (v) => { await push.setQuiet(v); return v ? 'Quiet from 10 pm to 7 am.' : 'Notifications can come at any time.'; });
}
async function chatNote() {
  const t = unreadTotal(); if (!t) return '';
  const groups = await myGroups(), tags = await groupTags(), ids = Object.keys(unread).filter((id) => groups.some((g) => g.id === id));
  if (!ids.length) return '';
  const nm = (id) => esc(tags[id] || groups.find((g) => g.id === id).name);
  return `<div class="note chatnote"><p>💬 <b>${t} new message${t > 1 ? 's' : ''}</b> in ${ids.length > 1 ? `${ids.length} of your groups` : nm(ids[0])}</p>
    <div class="row">${ids.slice(0, 3).map((id) => `<button class="btn small primary" data-readchat="${esc(id)}">Read${ids.length > 1 ? ` ${nm(id)}` : ''} ${cnt(unread[id])}</button>`).join('')}</div></div>`;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshUnread(true); refreshInbox(); newDay(); } });
setInterval(() => refreshUnread(), 60000);
// Cloud version: the badge changes as soon as someone writes
const badgeLive = {}; let badgeT = 0;
async function watchBadges() {
  if (!liveCh.on()) return; const now = new Set();
  for (const g of await myGroups()) { const t = sync.liveTopic(g.id); if (!t) continue; now.add(t); badgeLive[t] ??= liveCh.watch(t, (what) => { if (what === 'chat') { clearTimeout(badgeT); badgeT = setTimeout(() => refreshUnread(true), 400); } }); }
  Object.keys(badgeLive).forEach((t) => { if (!now.has(t)) { badgeLive[t](); delete badgeLive[t]; } });
}

/* ---------- High-fives and nudges from friends, shown on Today ---------- */
let inboxBusy = false;
async function refreshInbox(force) {
  if (inboxBusy || !sync.enabled() || !navigator.onLine || !(await myGroups()).length) return;
  const ib = await db.get('kv', 'inbox').catch(() => null);
  if (!force && ib?.at && Date.now() - ib.at < 2 * 60000) return;
  inboxBusy = true;
  try {
    const seen = (x) => JSON.stringify([x?.items || [], x?.asks || [], x?.buddies || []]), now = await sync.groupInbox();
    if (seen(now) !== seen(ib) && !$('#sheet').open) { if (state.tab === 'today') renderToday({ keep: true }); else if (state.tab === 'friends' && !fr.group && !state.pendingJoin) renderFriends(); }
  } catch { /* try later */ }
  inboxBusy = false;
}
// v45: the app is now FitBurrow. iPhone never updates a Home Screen icon or name, so tell iPhone Home Screen users once how to get the new one.
async function renameNote() {
  if (!(IOS && STANDALONE) || await db.get('kv', 'renameSeen').catch(() => null)) return '';
  // v118: only for people from before the new name (17 Dec 2026). Someone new never had the old icon.
  const p = state.profile, from = [p.agreedAt, p.community?.joinedAt, state.settings.startDate && parseYmd(state.settings.startDate).getTime()].filter(Boolean);
  if (!from.length || Math.min(...from) >= Date.UTC(2026, 11, 18)) return '';
  const acc = account.enabled() ? await account.get().catch(() => null) : null;
  return `<div class="note rename"><p><b>🏡 Fitkin is now FitBurrow!</b> Your data stays the same. iPhone keeps the old icon until you add the app again.</p>
    <ol><li>${acc ? `You're signed in as <b>${esc(acc.user)}</b>. Tap <b>Back up now</b> first.` : '<b>Create a sign-in first</b> so nothing is lost.'}</li>
    <li>Press and hold the old icon on your Home Screen, then tap <b>Remove App</b>.</li>
    <li>Open <b>praveenmtomy.github.io/Personal-Coach</b> in Safari, tap Share, then <b>Add to Home Screen</b>.</li>
    <li>Open it and sign in. Everything comes back.</li></ol>
    <p class="kv" id="rn-st"></p><div class="row">${acc ? '<button class="btn primary small" id="rn-bk">Back up now</button>' : (account.enabled() ? '<button class="btn primary small" id="rn-mk">Create sign-in</button>' : '')}<button class="btn small" id="rn-ok">Got it, hide this</button></div></div>`;
}
function bindRenameNote() {
  $('#stale-in')?.addEventListener('click', async () => openSignin((await account.get())?.user));
  $('#rn-ok')?.addEventListener('click', async () => { await db.put('kv', 1, 'renameSeen'); renderToday(); });
  $('#rn-mk')?.addEventListener('click', () => drawCreateAccount());
  $('#rn-bk')?.addEventListener('click', async () => { const st = $('#rn-st'); st.textContent = 'Backing up…'; try { await account.backup(); st.textContent = 'Backed up just now. You can remove the old icon.'; } catch (x) { st.textContent = x.message + '.'; } });
}
function bindInbox(redraw) {
  $('#inbox-go')?.addEventListener('click', () => { fr.group = $('#inbox-go').dataset.g; go('friends'); });
  $('#inbox-ok')?.addEventListener('click', async () => { const ib = await db.get('kv', 'inbox').catch(() => null); await db.put('kv', (ib?.items || []).map((x) => x.id), 'inboxSeen'); redraw(); });
  view.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', async () => {
    const hi = b.dataset.hi === '1', ib = await db.get('kv', 'inbox').catch(() => null), a = ib?.asks?.find((x) => x.id === b.dataset.ask); if (!a) return;
    b.parentNode.querySelectorAll('button').forEach((x) => { x.disabled = true; }); if (hi) { b.textContent = 'Sending…'; fun.buzz(); }
    try {
      const r = await sync.askReply(a.id, hi), now = (await db.get('kv', 'inbox').catch(() => null)) || {};
      await db.put('kv', { ...now, asks: (now.asks || []).filter((x) => x.id !== a.id) }, 'inbox'); redraw();
      if (hi) toast(r.gone ? 'Thanks! No hello needed right now.' : `👋 Hi sent to ${a.name.split(' ')[0]}`);
    } catch (er) { redraw(); toast(`Didn't send: ${er.message}`); }
  }));
}
// "Sam might like a hello from you": only the one friend who was asked sees this
function askHtml(asks) {
  const a = asks?.[0]; if (!a) return ''; const first = esc(a.name.split(' ')[0]);
  return `<div class="note inbox"><p>👋 <b>${esc(a.name)}</b> might like a hello from you.</p><p class="kv">It's been quiet for a few days. Only you see this.</p>
    <div class="row"><button class="btn small primary" data-ask="${esc(a.id)}" data-hi="1">Say hi to ${first}</button><button class="btn small" data-ask="${esc(a.id)}">Not now</button></div></div>`;
}
async function inboxNote(home) { // on Home the ask has its own place at the top
  const ib = await db.get('kv', 'inbox').catch(() => null), seen = new Set((await db.get('kv', 'inboxSeen').catch(() => null)) || []);
  const fresh = (ib?.items || []).filter((x) => !seen.has(x.id)), ask = home ? '' : askHtml(ib?.asks); if (!fresh.length) return ask;
  const cheers = fresh.filter((x) => x.kind === 'cheer'), nudges = fresh.filter((x) => x.kind === 'nudge');
  const names = (l) => { const n = [...new Set(l.map((x) => x.from))]; return n.length <= 2 ? n.join(' and ') : `${n.slice(0, 2).join(', ')} and ${n.length - 2} more`; };
  const notes = cheers.filter((x) => x.note).slice(0, 4);
  return `${ask}<div class="note inbox">${cheers.length ? `<p>👏 <b>${esc(names(cheers))}</b> high-fived you. Keep it going!</p>` : ''}
    ${notes.map((x) => `<p class="hfn">💬 <b>${esc(x.from)}</b>: “${esc(x.note)}”</p>`).join('')}
    ${nudges.length ? `<p>👋 <b>${esc(names(nudges))}</b> said hi to you! Even a 10-minute walk counts today.</p>` : ''}
    <div class="row"><button class="btn small primary" id="inbox-go" data-g="${esc(fresh[0].group)}">See the group</button><button class="btn small" id="inbox-ok">Thanks</button></div></div>`;
}

/* ---------- Friends: private groups ---------- */
// Each group has its own secret invite link and its own board. People only see the groups they joined,
// so the school group never sees the tennis group. Labels you give a group stay on your phone.
// fr.group = the group that's open; null = the "My groups" list. fr.list = the person asked for the list.
const fr = { group: null, list: false, news: false, ppl: false };
function showGroups() { Object.assign(fr, { group: null, list: true }); renderFriends(); scrollTo(0, 0); }
function openGroup(id) { Object.assign(fr, { group: id, news: false, ppl: false }); history.pushState({ g: 1 }, '', '#friends'); renderFriends(); scrollTo(0, 0); }
// the phone's own back button goes from a group to the list
window.addEventListener('popstate', () => {
  if (state.tab !== 'friends') { history.replaceState(null, '', '#' + state.tab); return; }
  if (fr.group && state.profile) { if ($('#sheet').open) closeSheet(true); showGroups(); }
});
const myGroups = async () => (await db.get('kv', 'groups').catch(() => null)) || [];
const groupTags = async () => (await db.get('kv', 'groupTags').catch(() => null)) || {};
async function flushLeaves() {
  const left = (await db.get('kv', 'leaving').catch(() => null)) || []; if (!left.length || !navigator.onLine) return;
  const still = [];
  for (const id of left) { try { await sync.groupLeave(id); } catch (er) { if (!/not in this group|isn't valid/.test(er.message)) still.push(id); } }
  await db.put('kv', still, 'leaving');
}
addEventListener('online', () => flushLeaves());
// The server is the source of truth for which groups you're in (a new phone or Home Screen app starts empty)
let groupsSyncedAt = 0;
async function refreshMyGroups(force) {
  if (!sync.enabled() || !navigator.onLine || (!force && Date.now() - groupsSyncedAt < 60000)) return false;
  groupsSyncedAt = Date.now(); await flushLeaves();
  try {
    const j = await sync.groupMine(); groupsSyncedAt = Date.now();
    if (!Array.isArray(j.groups)) return; // older script without this feature
    const leaving = new Set((await db.get('kv', 'leaving').catch(() => null)) || []); j.groups = j.groups.filter((x) => !leaving.has(x.id));
    const local = await myGroups(), ids = (j.groups || []).map((g) => g.id).sort().join(), old = local.map((g) => g.id).sort().join();
    if (ids !== old || JSON.stringify(j.groups) !== JSON.stringify(local)) { await saveGroups(j.groups); return true; }
  } catch { /* offline or old script: keep the list on this phone */ }
}
async function removeMember(gid, member) {
  const { code } = await sync.groupRemove(gid, member); if (!code) return; // the group's new invite code
  await saveGroups((await myGroups()).map((x) => (x.id === gid ? { ...x, code } : x)));
  const b = await db.get('kv', 'gboard:' + gid).catch(() => null); if (b?.group) await db.put('kv', { ...b, group: { ...b.group, code } }, 'gboard:' + gid);
}
async function saveGroups(list) {
  await db.put('kv', list, 'groups');
  const on = list.length > 0; sync.setInGroups(on);
  if (on && !state.profile.community) state.profile = { ...state.profile, community: { name: state.profile.name || '', joinedAt: Date.now() } };
  if (!on && state.profile.community) state.profile = { ...state.profile, community: null };
  await db.put('kv', state.profile, 'profile'); sync.setProfile(state.profile);
}
async function shareActiveDays() {
  // dates only: which days you trained or logged an activity
  for (const s of await db.all('sessions').catch(() => [])) if (sessionDone(s) && (PROGRAM.days[s.day] || s.quick)) await sync.activeDay(s.date, true, '');
  for (const x of await db.all('kv').catch(() => [])) if (x?.kind === 'day' && x.extra?.length) await sync.activeDay(x.date, false, x.extra.map((t) => t.what).join(', '));
  sync.flush();
}
const SHARED_NOTE = `<div class="note"><b>What the group sees:</b> the display name you pick for it, which days you trained, the name of any activity you log (like "Tennis"), high-fives, and Apple Watch steps and finished workouts if you connect it. Never your weight, measurements, lifts, notes or health answers. Each group is separate: no one sees your other groups. <a href="#" data-privacy>Privacy details</a></div>`;

let frToken = 0;
async function renderFriends() {
  const token = ++frToken, live = () => token === frToken && state.tab === 'friends';
  if (!sync.enabled()) { view.innerHTML = '<p class="empty">Groups turn on once your coach connects the group\'s database.</p>'; return; }
  // show what's on the phone straight away; if the server knows different, redraw
  refreshMyGroups().then((changed) => { if (changed && token === frToken && state.tab === 'friends') renderFriends(); });
  const groups = await myGroups(), tags = await groupTags(), pend = state.pendingJoin;
  if (pend && !groups.some((g) => g.id === pend)) {
    // a code the person typed themselves: join straight away with their name, no extra screen
    let now = false; try { now = localStorage.getItem('joinNow') === pend; } catch { /* none */ }
    const dn = state.profile.community?.name || state.profile.name || '';
    if (now && dn && navigator.onLine && sync.enabled()) {
      view.innerHTML = '<p class="lead">Joining the group…</p>';
      try { await joinGroup(pend, dn); toast('You\'re in! 🎉'); fun.confetti(); return; }
      catch (er) { try { localStorage.removeItem('joinNow'); } catch { /* none */ } renderJoin(pend); $('#err').textContent = er.message; return; }
    }
    return renderJoin(pend);
  }
  state.pendingJoin = null; try { localStorage.removeItem('pendingJoin'); localStorage.removeItem('pendingTo'); } catch { /* none */ }
  if (!groups.length) return renderNoGroups();
  if (pend) fr.group = pend;
  if (!groups.some((g) => g.id === fr.group)) fr.group = groups.length === 1 && !fr.list ? groups[0].id : null; // only one group: straight in
  if (!fr.group) return renderGroupList(groups, tags, live);
  const g = groups.find((x) => x.id === fr.group);
  let b = await myMarks(await db.get('kv', 'gboard:' + g.id).catch(() => null)), err = '';
  const myDays = (await fun.activeDays(sessionDone)).days, seenB = await buddySeen();
  let offered = false; const offer = groups.length === 1 ? await pushNote() : ''; // with more groups the offer is on the list
  const draw = () => {
    if (!live() || fr.group !== g.id) return; // a newer screen or another group took over
    const keep = $('.note.push'); // stays as it is while the board reloads
    view.innerHTML = groupHtml(g, tags[g.id], b, err, buddyCard(g, b, myDays, seenB)); bindBuddy(b);
    if (offer && (keep || !offered)) { offered = true; $('.g-act').insertAdjacentHTML('afterend', offer); if (keep) $('.note.push').replaceWith(keep); else bindPushNote(); }
    paintUnread(); bindTogether(g, () => b, draw);
    $('#g-back').addEventListener('click', () => (history.state?.g ? history.back() : showGroups()));
    $('#g-week')?.addEventListener('click', () => weekSheet(g, b));
    $('#g-chal')?.addEventListener('click', () => (chalInfo(b) ? challengeView(g, b) : challengeSheet(g, b)));
    chalCheer(g, b);
    $('#g-news')?.addEventListener('click', () => { fr.news = true; draw(); });
    $('#g-ppl')?.addEventListener('click', () => { fr.ppl = true; draw(); });
    $('#g-invite')?.addEventListener('click', () => inviteSheet(g));
    $('#g-invite2')?.addEventListener('click', () => inviteSheet(g));
    $('#g-set').addEventListener('click', () => groupSettings(g, b));
    view.querySelectorAll('[data-photo]').forEach((x) => x.addEventListener('click', () => viewPhoto(x.dataset.photo, !!x.dataset.mine, x.dataset.cap, x.dataset.name, g.id)));
    view.querySelectorAll('[data-nmore]').forEach((x) => x.addEventListener('click', () => { const f = b.feed.find((y) => y.key === x.dataset.nmore), shut = () => { closeSheet(true); renderFriends(); }; if (f) safetySheet(g, { kind: 'note', item: f.key, name: f.name, what: 'note', text: f.note }, shut); }));
    $('#g-photo')?.addEventListener('click', () => photoSheet(g.id));
    $('#g-recipes')?.addEventListener('click', () => recipesSheet(g));
    view.querySelectorAll('[data-recipe]').forEach((x) => x.addEventListener('click', () => recipeView(g, x.dataset.recipe)));
    $('#g-chat')?.addEventListener('click', () => chatSheet(g, () => { if (live() && b) { b.chatUnread = false; draw(); } }));
    $('#g-me')?.addEventListener('click', () => avatarSheet());
    view.querySelectorAll('[data-cheer],[data-nudge]').forEach((x) => x.addEventListener('click', async () => {
      const nudge = !!x.dataset.nudge, id = x.dataset.cheer || x.dataset.nudge, who = (b.people || []).find((pp) => pp.id === id);
      x.disabled = true; x.textContent = nudge ? 'Sending…' : '👏 High-fived'; fun.buzz();
      // Show it straight away; the server call runs in the background (it can take a few seconds).
      if (who) { if (nudge) who.nudged = 'sending'; else { who.cheered = true; who.cheersToday = (who.cheersToday || 0) + 1; } }
      const sent = sync.groupCheer(g.id, id, nudge ? 'nudge' : 'cheer');
      if (!nudge && who) cheerNoteSheet(g, who, sent, () => { if (live()) draw(); });
      if (!nudge) db.put('kv', ((await db.get('kv', 'cheersGiven').catch(() => null)) || 0) + 1, 'cheersGiven').then(badgeCheckQuiet).catch(() => {});
      try {
        await sent;
        if (nudge) {
          const now = (b.people || []).find((pp) => pp.id === id); if (now) now.nudged = true; // the board may have reloaded meanwhile
          if (live()) draw();
          toast(`👋 Hi sent to ${String(who?.name || 'your friend').split(' ')[0]}. They'll see it when they open FitBurrow.`);
        }
      } catch (er) {
        if (who) { if (nudge) who.nudged = false; else { who.cheered = false; who.cheersToday = Math.max(0, (who.cheersToday || 1) - 1); } }
        if (live()) { draw(); toast(`Didn't send: ${er.message}`); }
      }
    }));
    view.querySelectorAll('[data-hfnote]').forEach((x) => x.addEventListener('click', () => {
      const who = (b.people || []).find((pp) => pp.id === x.dataset.hfnote); if (who) cheerNoteSheet(g, who, Promise.resolve(), () => { if (live()) draw(); });
    }));
  };
  err = navigator.onLine ? 'Loading…' : 'You\'re offline. This is how it looked last time.'; draw();
  if (!navigator.onLine) return;
  await sync.flush(); await sendMarks();
  if (!live()) return;
  try {
    b = await sync.groupBoard(g.id); err = ''; await myMarks(b); sendMarks();
    if (b.group && (b.group.name !== g.name || b.group.owner !== g.owner)) { Object.assign(g, b.group); await db.put('kv', groups, 'groups'); }
  } catch (e) {
    if (/not in this group|isn't valid/.test(e.message)) { await saveGroups(groups.filter((x) => x.id !== g.id)); toastSheet('Group removed', `You're no longer in ${esc(g.name)}.`, '<button class="btn wide" data-close>OK</button>'); $('#sheet [data-close]').addEventListener('click', () => { closeSheet(); renderFriends(); }); return; }
    err = /switched off/.test(e.message) ? e.message + '.' : 'Couldn\'t refresh. This is how it looked last time.';
  }
  draw();
}
// Boards are saved on the phone. One saved on an earlier day can't say who is active today.
const boardToday = (b) => !!b && ymd(new Date(b.at || Date.now())) === ymd();

/* My groups: every group on one page, each as a card you tap */
function groupCard(g, tag, b) {
  const ppl = b?.people || [], now = boardToday(b), on = ppl.filter((x) => x.activeToday).length;
  const faces = ppl.slice().sort((x, y) => (now ? (y.activeToday ? 1 : 0) - (x.activeToday ? 1 : 0) : 0)).slice(0, 4);
  const line = !b ? (navigator.onLine ? 'Loading…' : 'Open it when you\'re online') : ppl.length <= 1 ? 'Just you so far. Tap to invite someone.'
    : !now ? `${ppl.length} people` : on === ppl.length ? `Everyone is active today 🎉` : on ? `${on} of ${ppl.length} active today` : 'No one active yet today';
  return `<span class="gl-t"><span class="gl-r"><b class="gl-n">${esc(tag || g.name)}</b><span data-un="${esc(g.id)}">${newMsgs(unread[g.id])}</span></span>
    <span class="gl-r2">${ppl.length > 1 ? `<span class="gl-f" aria-hidden="true">${faces.map((x) => `<span class="gl-a ${now && x.activeToday ? 'on' : ''}">${avatarHtml(x.avatar, x.name)}</span>`).join('')}</span>` : ''}<span class="gl-s">${line}</span></span>${planLine(b)}${chalLine(b)}</span><i class="chev" aria-hidden="true">›</i>`;
}
async function renderGroupList(groups, tags, live) {
  const here = () => live() && !fr.group, boards = {}, myDays = (await fun.activeDays(sessionDone)).days;
  for (const g of groups) boards[g.id] = await myMarks(await db.get('kv', 'gboard:' + g.id).catch(() => null), myDays);
  const hello = (await buddyNotes(['invite', 'result'])) + (await inboxNote()) + (await pushNote());
  if (!here()) return;
  view.innerHTML = `${hello}<h2 class="gl-h">My groups</h2><p class="gl-p">Tap a group to see how everyone is going.</p>
    ${groups.map((g) => `<button class="gl" data-g="${esc(g.id)}">${groupCard(g, tags[g.id], boards[g.id])}</button>`).join('')}
    <div class="gl-add"><button class="btn" id="ga-new">＋ Start a new group</button><button class="btn" id="ga-code">🔑 Join a friend's group</button></div>
    <p class="ppl"></p>`;
  fillPeople(); bindInbox(renderFriends); bindBuddy(); bindPushNote(); refreshInbox();
  view.querySelectorAll('.gl').forEach((x) => x.addEventListener('click', () => openGroup(x.dataset.g)));
  $('#ga-new').addEventListener('click', () => createGroupSheet()); $('#ga-code').addEventListener('click', joinCodeSheet);
  if (!navigator.onLine) return;
  await sync.flush();
  // one at a time (the server handles one request at a time), and stop as soon as a group is opened
  for (const g of groups) {
    if (!here()) return;
    if (Date.now() - (boards[g.id]?.at || 0) < 60000) continue;
    let b; try { b = await myMarks(await sync.groupBoard(g.id)); } catch { b = null; }
    const card = here() && [...view.querySelectorAll('.gl')].find((x) => x.dataset.g === g.id);
    if (card && b) card.innerHTML = groupCard(g, tags[g.id], b);
    else if (card && !boards[g.id]) card.querySelector('.gl-s').textContent = 'Tap to open';
  }
}

/* One group, top to bottom: talk, who's active, cheer someone on, what's new, then the extras by name */
function groupHtml(g, tag, b, msg, buddy = '') {
  const ppl = b?.people || [], now = boardToday(b), r = b?.recap;
  const more = (id, icon, title, sub) => `<button class="g-row" id="${id}"><span class="g-ri" aria-hidden="true">${icon}</span><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><i class="chev" aria-hidden="true">›</i></button>`;
  return `<div class="g-bar"><button class="btn small" id="g-back">‹ My groups</button><button class="btn small" id="g-invite">＋ Invite</button></div>
    <h2 class="g-title">${esc(g.name)}</h2>${tag && tag !== g.name ? `<p class="g-sub">Your label: ${esc(tag)}</p>` : ''}
    ${msg && msg !== 'Loading…' ? `<p class="kv">${esc(msg)}</p>` : ''}
    <div class="g-act"><button class="btn primary" id="g-chat">💬 Chat${b?.chatUnread ? '<i class="dot" aria-label="new messages"></i>' : ''}</button><button class="btn" id="g-photo">📸 Share photo</button></div>
    ${!b ? `<p class="empty">${navigator.onLine ? 'Loading your group…' : 'Connect to the internet to see this group.'}</p>` : ''}
    ${ppl.length === 1 ? `<div class="invite-empty"><p><b>👋 Invite your first friend.</b> Groups are more fun together.</p><button class="btn primary small" id="g-invite2">Invite friends</button></div>` : ''}
    ${ppl.length > 1 ? togetherCard(b) : ''}
    ${ppl.length > 1 && now ? burrowHtml(b) : ''}
    ${ppl.length > 1 ? chalCard(g, b) + buddy : ''}
    ${ppl.length > 1 && now ? cheerHtml(ppl) : ''}
    ${feedHtml(b)}
    ${b?.recipes != null ? more('g-recipes', '🍲', 'Our recipes', b.recipes ? `${b.recipes} saved` : 'Save the meals you love') : ''}
    ${ppl.length > 1 ? more('g-week', '📅', 'Everyone\'s week', r && r.members > 1 ? `${r.thisWeek ? 'This week' : 'Last week'}: ${esc(r.total)} active days together` : 'See which days people were active') : ''}
    ${more('g-set', '⚙️', 'Group settings', g.owner ? 'Name, members, leave' : 'Label, steps, leave')}`;
}
// Only the people you can do something for: high-five those active today, say hi to those who went quiet
function cheerHtml(ppl) {
  const all = ppl.filter((x) => !x.me && cheerBtn(x)).sort((x, y) => (y.activeToday ? 1 : 0) - (x.activeToday ? 1 : 0));
  if (!all.length) return '';
  const some = fr.ppl || all.length <= 5 ? all : all.slice(0, 4);
  return `<h2>Cheer someone on</h2><div class="g-card">${some.map((x) => `<div class="ch-p">${avatarHtml(x.avatar, x.name)}<span><b>${esc(x.name)}</b><small>${x.activeToday ? (x.cheered ? 'High-fived ✓' : 'Active today') : x.quiet ? `Quiet for ${esc(x.quiet)} days` : 'Not started yet'}</small></span>${cheerBtn(x)}</div>`).join('')}
    ${some.length < all.length ? `<button class="g-more" id="g-ppl">Show ${all.length - some.length} more</button>` : ''}</div>`;
}
function weekSheet(g, b) {
  const wk = b.week ? parseYmd(b.week) : new Date();
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(wk); d.setDate(d.getDate() + i); return ymd(d); });
  sheet(`<div class="sheet-head"><h2>Everyone's week</h2><button class="btn small" data-close>Close</button></div>
    ${recapHtml(b)}
    <h3 class="h3">This week so far</h3>
    <div class="wk-h"><span class="lb-days">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<em>${d}</em>`).join('')}</span></div>
    ${b.people.map((x) => `<div class="wk-r ${x.me ? 'me' : ''}">${avatarHtml(x.avatar, x.name)}
      <span class="wk-n"><b>${esc(x.me ? 'You' : x.name)}</b><small>${x.count ? `${x.count} active day${x.count > 1 ? 's' : ''}` : 'No active days yet'}${x.streak > 1 ? ` · 🔥 ${x.streak} good weeks in a row` : ''}${x.steps != null ? ` · ${Number(x.steps).toLocaleString()} steps a day` : ''}</small></span>
      <span class="lb-days" aria-hidden="true">${days.map((d) => `<i class="${(x.days || []).includes(d) ? 'on' : ''}"></i>`).join('')}</span></div>`).join('')}
    <p class="kv">A coloured door is an active day. 3 or more in a week is a good week.</p>`);
}
/* Group challenge: one total that everybody adds to.
   The script stores a title, kind, target and dates. A title that starts with CH_ALL means the target is the
   whole group's. Older challenges had a target for each person, so theirs is multiplied by the people in the group. */
const CH_ALL = '🤝 ';
const chalUnit = (kind, n) => (kind === 'steps' ? 'steps' : kind === 'workouts' ? (n === 1 ? 'workout' : 'workouts') : kind === 'custom' ? (n === 1 ? 'day' : 'days') : n === 1 ? 'active day' : 'active days');
/* Challenges people build themselves (challenge.js). This phone works out which of its own days count and sends only those dates. */
async function myLog() {
  const log = [];
  for (const s of await db.all('sessions').catch(() => [])) if (sessionDone(s) && (PROGRAM.days[s.day] || s.quick)) log.push({ date: s.date, what: cha.GYM, mins: planMins(s) });
  for (const x of await db.all('kv').catch(() => [])) if (x?.kind === 'day') for (const e of x.extra || []) log.push({ date: x.date, what: e.pt ? cha.GYM : e.what, mins: e.mins, km: cha.kmIn(e.note) });
  return log;
}
const customOf = (c) => (c?.kind === 'custom' && c.rule && c.cid ? c : null);
const metDays = (c, log) => cha.daysMet(c.rule, log, c.start, [c.end, ymd()].sort()[0]);
// my own row is right straight away, also offline
async function myMarks(b, days) {
  if (b) onMyDay(b, ymd(), days || (await fun.activeDays(sessionDone)).days);
  const c = customOf(b?.challenge), me = c && b.people?.find((x) => x.me);
  if (me) { me.done = metDays(c, await myLog()); me.progress = me.done.length; }
  return b;
}
const chals = async () => { const ids = new Set((await myGroups()).map((g) => g.id)), all = (await db.get('kv', 'chals').catch(() => null)) || {}; return Object.entries(all).filter(([g, c]) => ids.has(g) && customOf(c)); };
// distance rules for this activity that are running now
const chalFor = async (what) => (await chals()).map(([, c]) => c).filter((c) => c.rule.by === 'km' && c.rule.what === what && c.start <= ymd() && c.end >= ymd()).map((c) => c.rule);
let marksBusy = null;
function sendMarks() { marksBusy = (marksBusy || Promise.resolve()).then(sendMarksNow).catch(() => {}); return marksBusy; }
async function sendMarksNow() {
  if (!sync.enabled() || !navigator.onLine) return;
  const list = (await chals()).filter(([, c]) => ymd() <= plus(c.end, 7)); if (!list.length) return;
  const log = await myLog();
  for (const [g, c] of list) {
    const days = metDays(c, log), now = c.cid + ':' + days.join(), k = 'marks:' + g, was = await db.get('kv', k).catch(() => null);
    if (was === now || (!days.length && !String(was || '').startsWith(c.cid + ':'))) continue;
    try { await sync.chalMark(g, c.cid, days); await db.put('kv', now, k); }
    catch (er) { if (!navigator.onLine) return; if (/finished|isn't running/.test(er.message)) await db.put('kv', now, k); } // tried again next time the app opens
  }
}
let markT = 0; sync.onDay(() => { clearTimeout(markT); markT = setTimeout(sendMarks, 1200); });
addEventListener('online', () => sendMarks());
const plus = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const dayGap = (a, z) => Math.round((parseYmd(z) - parseYmd(a)) / 864e5);
function chalInfo(b) {
  const c = b?.challenge, ppl = b?.people || [], today = ymd(); if (!c || !ppl.length || today > plus(c.end, 7)) return null; // the result stays up for a week
  const all = String(c.title).startsWith(CH_ALL), n = (x) => Number(x.progress) || 0;
  const size = ppl.length + (Number(b.others?.n) || 0), target = all ? Number(c.target) : Number(c.target) * size, total = ppl.reduce((t, x) => t + n(x), Number(b.others?.progress) || 0); // others = people hidden from me, so everyone sees the same total
  const left = dayGap(today, c.end), over = left < 0, won = total >= target;
  const custom = customOf(c), wk = custom && Math.max(0, Math.min(c.rule.weeks - 1, Math.floor(dayGap(c.start, today) / 7)));
  return { ...c, custom: !!custom, wk, title: custom ? cha.whatText(c.rule) : all ? String(c.title).slice(CH_ALL.length) : c.title, target, total, over, won, share: custom ? c.rule.per * c.rule.weeks : Math.max(1, Math.ceil(target / size)),
    pc: Math.min(100, Math.round((total / target) * 100)), rows: ppl.slice().sort((x, y) => n(y) - n(x)),
    when: over ? `Finished ${fmtDate(c.end)}` : today < c.start ? `Starts ${fmtDate(c.start)}` : left === 0 ? 'Last day' : left === 1 ? '1 day left' : `${left} days left` };
}
const inWeek = (c, x) => { const a = plus(c.start, c.wk * 7), z = plus(a, 6); return (x.done || []).filter((d) => d >= a && d <= z).length; };
const chalBar = (c) => `<div class="cg-bar ${c.won ? 'won' : ''}" aria-hidden="true"><i style="width:${Math.max(c.total ? 6 : 0, c.pc)}%"></i><span>🏆</span></div>`;
const chalLine = (b) => { const c = chalInfo(b); return c && !c.over ? `<span class="gl-c">🏆 ${c.won ? 'Challenge done! 🎉' : `Challenge: ${c.total.toLocaleString()} of ${c.target.toLocaleString()} together`}</span>` : ''; };
function chalCard(g, b) {
  const c = chalInfo(b);
  if (!c) return g.owner && b ? `<button class="cg start" id="g-chal"><span class="cg-e" aria-hidden="true">🏆</span><span class="cg-t"><b>Start a challenge</b><small>One goal for the whole group. Everyone is in.</small></span><i class="chev" aria-hidden="true">›</i></button>` : '';
  const me = c.rows.find((x) => x.me), n = Number(me?.progress) || 0;
  return `<button class="cg" id="g-chal"><span class="cg-h"><b>${c.won ? '🎉 We did it!' : `🏆 ${esc(c.title)}`}</b><small>${esc(c.when)}</small></span>
    ${chalBar(c)}<span class="cg-n"><b>${c.total.toLocaleString()}</b> of ${c.target.toLocaleString()} ${chalUnit(c.kind, c.target)} together</span>
    <span class="cg-f"><span>${c.custom && !c.over && me ? `You: ${inWeek(c, me)} of ${c.rule.per} this week` : n ? `You added ${n.toLocaleString()}` : c.over ? 'Thanks for being part of it' : 'Any walk, sport or workout counts'}</span><span class="cg-go">See everyone ›</span></span></button>`;
}
// Confetti once on each phone when the group gets there
const chalSeen = new Set();
async function chalCheer(g, b) {
  const c = chalInfo(b); if (!c?.won) return;
  const key = 'chalWon:' + g.id, id = c.start + c.end + c.target; if (chalSeen.has(g.id + id)) return; chalSeen.add(g.id + id);
  if (await db.get('kv', key).catch(() => null) === id) return;
  await db.put('kv', id, key); fun.confetti(); fun.buzz([20, 40, 20]);
}
// The dashboard: the group total, then how each person is going
function challengeView(g, b) {
  const c = chalInfo(b), wk = b.week ? parseYmd(b.week) : new Date(), now = boardToday(b), top = Math.max(c.share, ...c.rows.map((x) => Number(x.progress) || 0));
  const days = Array.from({ length: 7 }, (_, i) => { if (c.custom) return plus(c.start, c.wk * 7 + i); const d = new Date(wk); d.setDate(d.getDate() + i); return ymd(d); }), doors = c.kind !== 'steps' && !c.over;
  const lit = (x) => (c.custom ? x.done : x.days) || [], onToday = (x) => (c.custom ? lit(x).includes(ymd()) : x.activeToday), did = c.custom ? 'done today' : 'active today';
  const heads = c.custom ? days.map((d) => parseYmd(d).toLocaleDateString(undefined, { weekday: 'narrow' })) : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const mine = c.rows.find((x) => x.me), logIt = c.custom && !c.over && ymd() >= c.start && mine && !onToday(mine) && ![cha.ANY, cha.GYM].includes(c.rule.what);
  const small = (x, n) => (c.custom && !c.over ? `${inWeek(c, x)} of ${c.rule.per} this week${inWeek(c, x) >= c.rule.per ? ' ⭐' : ''}${c.rule.weeks > 1 ? ` · ${n} in all` : ''}` : `${n.toLocaleString()} ${chalUnit(c.kind, n)}${n >= c.share ? ' ⭐' : ''}`);
  const active = c.rows.filter(onToday).length, togo = Math.max(0, c.target - c.total);
  sheet(`<div class="sheet-head"><h2>🏆 ${esc(c.title)}</h2><button class="btn small" data-close>Close</button></div>
    ${c.custom ? `<p class="cd-rule">${esc(cha.ruleText(c.rule))}, for ${cha.weeksText(c.rule)}</p>` : ''}
    <div class="cd-top"><p class="cd-n"><b>${c.total.toLocaleString()}</b> of ${c.target.toLocaleString()} ${chalUnit(c.kind, c.target)}</p>${chalBar(c)}
      <p class="cd-s">${c.won ? '🎉 We did it, together!' : c.over ? `That's ${c.total.toLocaleString()} ${chalUnit(c.kind, c.total)} you did together 💚` : `${togo.toLocaleString()} to go · ${esc(c.when)}${now ? ` · ${active} ${did}` : ''}`}</p></div>
    ${logIt ? `<button class="btn primary wide" id="cv-log">＋ Log today's ${esc(c.rule.what.toLowerCase())}</button>` : ''}
    <div class="cd-h"><h3 class="h3">How everyone is going</h3>${doors ? `<span class="lb-days">${heads.map((d) => `<em>${esc(d)}</em>`).join('')}</span>` : ''}</div>
    ${c.rows.map((x) => { const n = Number(x.progress) || 0;
      return `<div class="cd-r ${x.me ? 'me' : ''}">${avatarHtml(x.avatar, x.name)}<div class="cd-m"><div class="cd-l"><b>${esc(x.me ? 'You' : x.name)}</b>${doors ? `<span class="lb-days" aria-hidden="true">${days.map((d) => `<i class="${lit(x).includes(d) ? 'on' : ''}"></i>`).join('')}</span>` : ''}</div>
        <div class="cd-b"><i class="${n >= c.share ? 'full' : ''}" style="width:${n ? Math.max(5, Math.round((n / top) * 100)) : 0}%"></i></div>
        <small>${n ? small(x, n) : c.over ? 'Next time!' : 'Not started yet'}${now && onToday(x) && !c.over ? ` · ${did}` : ''}</small></div></div>`; }).join('')}
    <p class="kv">${doors ? 'The small doors show this week. ' : ''}${c.custom && !c.over ? `⭐ means ${c.rule.per} ${chalUnit('custom', c.rule.per)} or more this week` : `⭐ means ${c.share.toLocaleString()} or more`}. ${c.custom ? `${c.rule.by === 'km' ? `Add how far when you log it. Shorter ones on the same day add up. ` : c.rule.by ? 'Shorter ones on the same day add up. ' : ''}Extra days help the group. The group sees which days counted, not your distances or times.` : c.kind === 'days' ? 'Any walk, sport or workout makes an active day.' : c.kind === 'workouts' ? 'Finished workouts and PT sessions count.' : 'Steps come from a connected Apple Watch.'} ${esc(fmtDate(c.start))} to ${esc(fmtDate(c.end))}.</p>
    ${g.owner ? (c.over || c.won ? '<button class="btn primary wide" id="cv-new">Start a new challenge</button>' : '<p class="err" id="cv-err"></p><button class="btn wide" id="cv-end">End this challenge</button>') : ''}`);
  $('#cv-log')?.addEventListener('click', () => activitySheet(ymd(), null, c.rule.what, c.rule.by === 'km' ? { note: cha.amtText(c.rule) } : c.rule.by ? { mins: c.rule.amt } : {}));
  $('#cv-new')?.addEventListener('click', () => challengeSheet(g, b));
  $('#cv-end')?.addEventListener('click', (e) => {
    const x = e.target; if (!x.dataset.sure) { x.dataset.sure = '1'; x.textContent = 'Tap again to end it for everyone'; return; }
    x.disabled = true; x.textContent = 'Ending…';
    sync.groupEdit(g.id, { challenge: null }).then(() => { closeSheet(true); toast('Challenge ended'); renderFriends(); }).catch((er) => { x.disabled = false; x.textContent = 'End this challenge'; $('#cv-err').textContent = `Didn't end: ${er.message}`; });
  });
}
/* ---------- Together today: the next plan (together.js) ---------- */
const meIn = (b) => b?.people?.find((x) => x.me)?.id || '';
const togetherCard = (b) => tog.cardHtml(b, meIn(b), raceParts);
const planLine = (b) => { const t = b?.people?.length > 1 ? tog.askLine(b, meIn(b)) : ''; return t ? `<span class="gl-c">${esc(t)}</span>` : ''; };
// get = the newest board: it may reload while an answer is on its way
function bindTogether(g, get, draw, root = view) {
  root.querySelectorAll('[data-tg]').forEach((x) => x.addEventListener('click', () => togetherTap(x, g, get, draw)));
}
async function togetherTap(x, g, get, draw) {
  const a = x.dataset.tg, b = get(), me = meIn(b), find = () => get()?.plans?.find((p) => p.id === x.dataset.id), p = find();
  if (a === 'add') return planSheet(g, get, draw);
  if (a === 'all') return plansSheet(g, get, draw);
  // show it straight away, tell the server, and put it back if that didn't work
  const change = async (apply, undo, call, done) => {
    fun.buzz(); apply(); draw();
    try { const res = await call(); apply(); await db.put('kv', get(), 'gboard:' + g.id); done?.(res); draw(); }
    catch (er) { undo(); draw(); toast(`Didn't send: ${er.message}`); }
  };
  if (!p) return;
  if (a === 'off') {
    if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = 'Tap again to call it off'; return; }
    x.disabled = true; x.textContent = 'One moment…';
    try {
      await sync.planOff(g.id, p.id, `${tog.icon(p)} ${tog.title(p, p.by)} is off, sorry! Another time.`);
      const c = get(); c.plans = c.plans.filter((y) => y.id !== p.id); await db.put('kv', c, 'gboard:' + g.id); toast('Called off. The group has been told in the chat.'); draw();
    } catch (er) { x.disabled = false; x.textContent = 'Call it off'; delete x.dataset.sure; toast(`Didn't work: ${er.message}`); }
    return;
  }
  const was = tog.mineSays(p, me), set = (v) => { const y = find(); if (y) tog.say(y, me, v); };
  return change(() => set(a), () => set(was), () => sync.planReply(g.id, p.id, a === 'yes'), (res) => {
    if (res.gone) { const c = get(); c.plans = c.plans.filter((y) => y.id !== p.id); toast('That plan was called off.'); }
    else toast(a === 'yes' ? `🙌 You're in! ${tog.first(p.by)} has been told.` : 'OK. The group can see you can\'t make it.');
  });
}
function plansSheet(g, get, draw) {
  const show = () => {
    const b = get(), l = tog.coming(b);
    sheet(`<div class="sheet-head"><h2>Plans</h2><button class="btn small" data-close>Close</button></div>${l.map((p) => `<div class="tg">${tog.planHtml(p, b, meIn(b), raceParts)}</div>`).join('') || '<p>No plans right now.</p>'}
      <button class="btn wide" data-tg="add">＋ Plan something else</button>`);
    bindTogether(g, get, () => { draw(); if ($('#sheet').open && $('#sheet h2')?.textContent === 'Plans') show(); }, $('#sheet-body'));
  };
  show();
}
// A time to tap: half an hour earlier or later, or the phone's own clock
const timeField = (v) => `<div class="tg-t"><button type="button" class="btn" data-m="-30" aria-label="30 minutes earlier">−</button><input type="time" name="time" value="${v}" required aria-label="Time"><button type="button" class="btn" data-m="30" aria-label="30 minutes later">＋</button></div>`;
function bindTime(f, then) {
  const t = f.time;
  f.querySelectorAll('[data-m]').forEach((x) => x.addEventListener('click', () => { const [h, m] = (t.value || '08:00').split(':').map(Number), n = (h * 60 + m + +x.dataset.m + 1440) % 1440; t.value = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; then?.(); }));
}
function planSheet(g, get, draw) {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return [ymd(d), i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short' })]; });
  sheet(`<div class="sheet-head"><h2>Plan something</h2><button class="btn small" data-close>Close</button></div><form class="form" id="plf">
    <div><p class="lbl">What?</p>${pickField({ name: 'what', label: 'What', val: 'walk', opts: Object.entries(tog.WHAT).map(([k, v]) => [k, v.join(' ')]), own: '✏️ Something else', max: 40, ph: 'Such as bowling' })}</div>
    <div><p class="lbl">Which day?</p>${pickField({ name: 'day', label: 'Which day', val: days[1][0], opts: days, own: '' })}</div>
    <div><p class="lbl">What time?</p>${timeField('08:00')}</div>
    <div><p class="lbl">Where?</p>${pickField({ name: 'place', label: 'Where', val: 'park', opts: Object.entries(tog.WHERE).map(([k, v]) => [k, v[0]]), own: '' })}
      <span class="field"><input id="pl-where" maxlength="60" placeholder="Or type any place…" aria-label="Or type any place" autocomplete="off" enterkeyhint="done"></span></div>
    <p class="err" id="pl-err" role="alert"></p><button class="btn primary big wide">Ask the group</button></form>`);
  const f = $('#plf'), t = f.time, own = $('#pl-where'), spots = [...own.closest('div').querySelectorAll('.chip')];
  // a typed place takes over from the buttons, and the other way round
  own.addEventListener('input', () => { const v = own.value.trim(), k = v ? '' : 'park'; f.place.value = v || k; spots.forEach((x) => { const on = x.dataset.v === k; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); });
  f.place.addEventListener('change', () => { own.value = ''; });
  own.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); own.blur(); } }); // Done closes the keyboard, it doesn't send
  bindTime(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const go = f.querySelector('.big'), bad = (m) => { $('#pl-err').textContent = m; }, what = f.what.value.trim(), place = f.place.value.trim(); bad('');
    if (!what) return bad('Say what you want to do.'); if (!t.value) return bad('Pick a time.');
    const at = new Date(`${f.day.value}T${t.value}`); if (at < Date.now()) return bad('That time has already gone. Pick a later one.');
    const plan = { what, place, at: +at, off: -at.getTimezoneOffset() }, b = get(), by = b.people.find((x) => x.me)?.name || '';
    go.disabled = true; go.textContent = 'Sending…';
    try {
      const res = await sync.planAdd(g.id, { ...plan, text: tog.chatLine(plan, by) }), c = get();
      if (!c.plans.some((x) => x.id === res.plan)) c.plans.push({ id: res.plan, ...plan, by, mine: true, yes: [meIn(c)], no: [] });
      await db.put('kv', c, 'gboard:' + g.id); closeSheet(true); fun.confetti(); toast('📣 The group has been asked. It\'s in the chat too.'); draw();
    } catch (er) { go.disabled = false; go.textContent = 'Ask the group'; bad(er.message); }
  });
}
/* ---------- Buddy week: two people race home, 5 active days in 7 (buddy.js) ---------- */
const buddySeen = async () => new Set((await db.get('kv', 'buddySeen').catch(() => null)) || []);
const raceParts = { avatar: (a, n) => avatarHtml(a, n), esc };
const walked = new Set(); // the animals walk to their place once, not at every redraw
const raceHtml = (i) => { const k = i.id + i.n + i.m, walk = !walked.has(k); walked.add(k); return bud.race(i, raceParts, walk); };
let raceList = []; // what is on the screen now
// A result counts only once the steps were fetched after the last day
const buddyInfos = (list, at, days) => (list || []).map((x) => bud.info(x, ymd(), days)).filter((i) => i.kind !== 'result' || ymd(new Date(at || 0)) > i.end);
async function buddyNotes(kinds, days) {
  const ib = await db.get('kv', 'inbox').catch(() => null); if (!ib?.buddies?.length) return '';
  const mine = new Set((await myGroups()).map((g) => g.id)), seen = await buddySeen(), by = {}; days ||= (await fun.activeDays(sessionDone)).days;
  for (const i of buddyInfos(ib.buddies, ib.at, days)) if (mine.has(i.group)) (by[i.group] ??= []).push(i);
  const show = Object.values(by).map((l) => bud.pick(l, seen)).filter((i) => i && kinds.includes(i.kind));
  return show.map((i) => buddyHtml(i, true)).join('');
}
function buddyHtml(i, home) {
  const o = esc(bud.first(i.b)), at = home && i.group_name ? ` <small>in ${esc(i.group_name)}</small>` : '', btn = (a, t, cls = '') => `<button class="btn small ${cls}" data-bd="${a}" data-id="${esc(i.id)}">${t}</button>`; raceList.push(i);
  if (i.kind === 'live') return `<button class="cg bd" data-bd="open" data-id="${esc(i.id)}"><span class="cg-h"><b>🐾 You and ${o}</b><small>${esc(i.when)}</small></span>${raceHtml(i)}<span class="cg-f"><span>${esc(bud.line(i))}</span><span class="cg-go">Open ›</span></span></button>`;
  const dare = i.dare !== 'none' && bud.DARES[i.dare];
  if (i.kind === 'invite') return `<div class="note inbox bd-n"><p>🐾 <b>${o}</b> wants to do a <b>buddy week</b> with you${at}</p><p class="kv">Race each other home: 5 active days in the next 7. If you both make it, you both win.${dare ? ` If not, whoever is behind has a dare: ${esc(bud.dareText(i.dare))}.` : ''}</p><div class="row">${btn('yes', 'I\'m in!', 'primary')}${btn('no', 'Not this time')}</div></div>`;
  if (i.kind === 'waiting') return `<div class="note bd-n"><p>🐾 Waiting for <b>${o}</b> to say yes to a buddy week.</p><button class="linkish" data-bd="off" data-id="${esc(i.id)}">Take it back</button></div>`;
  if (i.kind === 'no' || i.kind === 'off') return `<div class="note bd-n"><p>${i.kind === 'no' ? `🐾 ${o} can't do a buddy week this time.` : `🐾 Your buddy week with ${o} was called off. No dare.`}</p>${btn('hide', 'OK')}</div>`;
  const [t, d] = bud.ending(i), todo = i.result === 'lost' && dare && !i.dareDone;
  return `<div class="note inbox bd-n"><p class="bd-h">${esc(t)}</p>${raceHtml(i)}<p>${esc(d)}</p>
    <div class="row">${todo ? btn('done', '✓ I did the dare', 'primary') + btn('chat', '💬 Do it in the chat') : ''}${btn('again', '🐾 Go again', todo ? '' : 'primary')}${btn('hide', 'Close')}</div></div>`;
}
// On a group's page: my own buddy week or a way to start one, then the others'
function buddyCard(g, b, days, seen) {
  if (!Array.isArray(b?.buddies)) return ''; // the group's Sheet doesn't have this yet
  raceList = []; const all = buddyInfos(b.buddies, b.at, days).map((i) => ({ ...i, group: g.id })), me = bud.pick(all, seen), others = all.filter((i) => !i.mine && ['live', 'result'].includes(i.kind));
  const row = (i) => `<div class="bd-o"><b>${esc(bud.first(i.a))} and ${esc(bud.first(i.b))}</b><small>${i.kind === 'live' ? esc(i.when) : i.result === 'home' ? 'Both got home 🎉' : i.result === 'level' ? 'A draw' : `${esc(bud.first(i.result === 'won' ? i.a : i.b))} won 🏆`}</small>${raceHtml(i)}</div>`;
  return (me ? buddyHtml(me) : `<button class="cg start" data-bd="start"><span class="cg-e" aria-hidden="true">🐾</span><span class="cg-t"><b>Start a buddy week</b><small>Pick a friend and race each other home.</small></span><i class="chev" aria-hidden="true">›</i></button>`)
    + (others.length ? `<div class="g-card bd-os"><p class="hero-k">Other buddy weeks</p>${others.slice(0, 4).map(row).join('')}</div>` : '');
}
function bindBuddy(b) {
  const list = raceList; raceList = []; buddyFx(list);
  view.querySelectorAll('[data-bd]').forEach((x) => x.addEventListener('click', () => buddyTap(x, list.find((i) => i.id === x.dataset.id), b)));
}
// Change it on this phone straight away (both saved copies), then draw the screen again
async function buddyPatch(id, change) {
  const fix = (l) => (l || []).flatMap((x) => (x.id !== id ? [x] : change ? [{ ...x, ...change }] : []));
  const ib = await db.get('kv', 'inbox').catch(() => null); if (ib?.buddies) await db.put('kv', { ...ib, buddies: fix(ib.buddies) }, 'inbox');
  for (const g of await myGroups()) { const c = await db.get('kv', 'gboard:' + g.id).catch(() => null); if (c?.buddies?.some((x) => x.id === id)) await db.put('kv', { ...c, buddies: fix(c.buddies) }, 'gboard:' + g.id); }
}
const buddyDraw = () => { if (state.tab === 'friends') renderFriends(); else if (state.tab === 'today') renderToday({ keep: true }); };
async function buddyHide(i) { await db.put('kv', [...(await buddySeen()), bud.seenKey(i)].slice(-60), 'buddySeen'); }
async function buddyTap(x, i, b) {
  const a = x.dataset.bd, o = i ? bud.first(i.b) : '';
  if (a === 'start') return buddyAskSheet((await myGroups()).find((g) => g.id === fr.group), b);
  if (!i) return;
  if (a === 'open') return buddySheet(i);
  if (a === 'hide') { await buddyHide(i); return buddyDraw(); }
  if (a === 'chat') { const g = (await myGroups()).find((y) => y.id === i.group); if (g) chatSheet(g, buddyDraw); return; }
  if (a === 'again') {
    const g = (await myGroups()).find((y) => y.id === i.group); if (!g) return;
    let c = await db.get('kv', 'gboard:' + g.id).catch(() => null);
    if (!c?.people) { x.disabled = true; x.textContent = 'One moment…'; try { c = await sync.groupBoard(g.id); } catch (er) { toast(`Didn't work: ${er.message}`); } x.disabled = false; x.textContent = '🐾 Go again'; if (!c) return; } // the group was never opened on this phone
    return buddyAskSheet(g, c, i);
  }
  const all = [...x.parentNode.querySelectorAll('button')], was = x.textContent; all.forEach((y) => { y.disabled = true; }); x.textContent = a === 'yes' || a === 'done' ? 'Sending…' : 'One moment…'; fun.buzz();
  try {
    const res = a === 'yes' || a === 'no' ? await sync.buddyReply(i.id, a === 'yes') : a === 'done' ? await sync.buddyDone(i.id) : await sync.buddyOff(i.id);
    if (a === 'yes' && !res.gone) { const t = ymd(); await buddyPatch(i.id, { status: 'on', start: t, end: plus(t, 6) }); fun.confetti(); toast(`🐾 You're on! ${o} has been told. Your first step can be today.`); }
    else if (a === 'done' && !res.gone) { await buddyPatch(i.id, { done: i.iAsked ? 'from' : 'to' }); fun.confetti(); toast(`😄 Good sport! ${o} has been told.`); }
    else { await buddyPatch(i.id, null); if (res.gone) toast('That invite has gone. You can start a new one from your group.'); }
    buddyDraw(); if (a !== 'done') refreshInbox(true);
  } catch (er) { all.forEach((y) => { y.disabled = false; }); x.textContent = was; toast(`Didn't work: ${er.message}`); }
}
// The first time someone gets home, or a week ends well: confetti. Finished weeks also count for the badges.
async function buddyFx(list) {
  const mine = list.filter((i) => i.mine && ((i.kind === 'live' && i.n >= bud.STEPS) || i.kind === 'result')); if (!mine.length) return;
  const had = (await db.get('kv', 'buddyFx').catch(() => null)) || [], done = (await db.get('kv', 'buddyDone').catch(() => null)) || {}; let party = false, saved = false;
  for (const i of mine) {
    if (i.kind === 'result' && done[i.id] !== i.result) { done[i.id] = i.result; saved = true; }
    const k = bud.seenKey(i); if (had.includes(k)) continue; had.push(k);
    if (i.kind === 'live') { party = true; toast(`🏡 5 steps, you're home! ${i.m >= bud.STEPS ? 'You both made it.' : `Now cheer ${bud.first(i.b)} on.`}`); } else if (['home', 'won'].includes(i.result)) party = true;
  }
  if (party || saved) await db.put('kv', had.slice(-60), 'buddyFx');
  if (saved) { await db.put('kv', done, 'buddyDone'); await badgeCheckQuiet(); }
  if (party) { fun.confetti(); fun.buzz([20, 40, 20]); }
}
const BUDDY_RULES = `<ul class="bd-ul"><li><b>🐾</b><span>Every active day is one step. Any walk, sport or workout counts.</span></li><li><b>🏡</b><span>5 steps in 7 days gets you home, so there's time to rest.</span></li><li><b>🎉</b><span>Both home? You both win. If not, whoever is behind does the dare.</span></li></ul>`;
// Pick a friend, pick a dare, send. "again" goes straight to the dare with the same friend.
function buddyAskSheet(g, b, again) {
  const live = new Set((b?.buddies || []).map((x) => bud.info(x, ymd())).filter((i) => i.kind === 'live').flatMap((i) => [i.a.id, i.b.id])), all = (b?.people || []).filter((x) => !x.me), ppl = all.filter((x) => !live.has(x.id));
  const dareStep = (who, back) => {
    const keys = Object.keys(bud.DARES), real = keys.filter((k) => k !== 'none'); let dare = real[Math.floor(Math.random() * real.length)];
    sheet(`<div class="sheet-head"><h2>🐾 You and ${esc(bud.first(who))}</h2>${back ? '<button class="btn small" id="bd-back">‹ Back</button>' : '<button class="btn small" data-close>Close</button>'}</div>${BUDDY_RULES}
      <p class="lbl">Pick a dare</p><div class="bd-dares">${keys.map((k) => `<button type="button" class="chip" data-dare="${k}">${esc(bud.dareText(k))}</button>`).join('')}</div>
      <p class="err" id="bd-err"></p><button class="btn primary big wide" id="bd-go">Ask ${esc(bud.first(who))}</button>`);
    const paint = () => document.querySelectorAll('[data-dare]').forEach((x) => { const on = x.dataset.dare === dare; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); paint();
    document.querySelectorAll('[data-dare]').forEach((x) => x.addEventListener('click', () => { dare = x.dataset.dare; paint(); }));
    $('#bd-back')?.addEventListener('click', () => buddyAskSheet(g, b));
    $('#bd-go').addEventListener('click', async (e) => {
      const go = e.target; go.disabled = true; go.textContent = 'Sending…';
      try {
        const res = await sync.buddyAsk(g.id, who.id, dare); if (again) await buddyHide(again);
        await sync.groupInbox().catch(() => {}); // brings the new one to Home
        closeSheet(true); if (res.started) fun.confetti(); toast(res.started ? `🐾 ${bud.first(who)} had asked you too, so you're on!` : `🐾 ${bud.first(who)} has been asked. You start when they say yes.`); buddyDraw();
      } catch (er) { go.disabled = false; go.textContent = `Ask ${bud.first(who)}`; $('#bd-err').textContent = er.message; }
    });
  };
  const same = again && all.find((x) => x.id === again.b.id && x.name === again.b.name); if (same) return dareStep(same);
  if (ppl.length === 1) return dareStep(ppl[0]);
  sheet(`<div class="sheet-head"><h2>Start a buddy week</h2><button class="btn small" data-close>Close</button></div>${ppl.length ? `<p>Who do you want to race home?</p>
    ${ppl.map((x) => `<button class="g-row bd-p" data-p="${esc(x.id)}">${avatarHtml(x.avatar, x.name)}<span><b>${esc(x.name)}</b></span><i class="chev" aria-hidden="true">›</i></button>`).join('')}` : '<p>Everyone here is already in a buddy week. Invite someone new, or try again in a few days.</p>'}`);
  document.querySelectorAll('.bd-p').forEach((x) => x.addEventListener('click', () => dareStep(ppl.find((y) => y.id === x.dataset.p), true)));
}
function buddySheet(i) {
  const o = esc(bud.first(i.b)), p = i.past || { both: 0, me: 0, them: 0 }, dare = i.dare !== 'none' && bud.DARES[i.dare];
  sheet(`<div class="sheet-head"><h2>🐾 You and ${o}</h2><button class="btn small" data-close>Close</button></div>
    ${bud.race(i, raceParts)}<p class="bd-s"><b>${esc(bud.line(i))}</b><br>${esc(i.when)}, until ${esc(fmtDate(i.end))}</p>
    ${dare ? `<p class="bd-dare"><small>The dare for whoever is behind</small><b>${esc(bud.dareText(i.dare))}</b></p>` : ''}
    <p class="lbl">Send ${o} a line</p><div class="hf-picks" id="bd-say">${bud.SAYS.map((t) => `<button class="chip" data-say="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <p class="lbl">Your shared burrow</p>${bud.burrow(p.both)}<p class="kv">${p.both ? `You've both got home ${p.both === 1 ? 'once' : `${p.both} times`}.` : 'Get home together and it gets its first thing.'}${p.me || p.them ? ` Other weeks: you won ${p.me}, ${o} won ${p.them}.` : ''}</p>
    <details class="bd-how"><summary>How it works</summary>${BUDDY_RULES}</details>
    <p class="err" id="bd-err"></p><button class="btn wide" id="bd-stop">Stop this buddy week</button>`);
  document.querySelectorAll('[data-say]').forEach((x) => x.addEventListener('click', async () => {
    const box = $('#bd-say'), was = [...box.childNodes]; box.innerHTML = `<span class="cb done sent">Sending…</span>`; fun.buzz();
    try { await sync.buddySay(i.id, x.dataset.say); box.innerHTML = `<span class="cb done sent">✓ Sent: ${esc(x.dataset.say)}</span>`; } catch (er) { box.replaceChildren(...was); $('#bd-err').textContent = `Didn't send: ${er.message}`; }
  }));
  $('#bd-stop').addEventListener('click', async (e) => {
    const x = e.target; if (!x.dataset.sure) { x.dataset.sure = '1'; x.textContent = 'Tap again to stop. No dare for anyone'; return; }
    x.disabled = true; x.textContent = 'Stopping…';
    try { await sync.buddyOff(i.id); await buddyHide({ ...i, kind: 'off' }); await buddyPatch(i.id, null); closeSheet(true); toast('Buddy week stopped. No dare.'); buddyDraw(); refreshInbox(true); }
    catch (er) { x.disabled = false; x.textContent = 'Stop this buddy week'; $('#bd-err').textContent = `Didn't stop: ${er.message}`; }
  });
}
// The group's burrow: an underground cross-section, one room per person, lit amber when they were active today
const BW_ROOMS = [[80, 100], [200, 90], [300, 120], [250, 185], [120, 180], [45, 250], [175, 255], [300, 250]];
function burrowHtml(b) {
  const ppl = (b?.people || []).slice().sort((x, y) => (y.activeToday ? 1 : 0) - (x.activeToday ? 1 : 0) || (y.me ? 1 : 0) - (x.me ? 1 : 0));
  if (!ppl.length) return '';
  const shown = ppl.slice(0, BW_ROOMS.length), lit = ppl.filter((x) => x.activeToday).length;
  const h = shown.length <= 3 ? 170 : shown.length <= 5 ? 235 : 300;
  const pts = shown.map((_, i) => BW_ROOMS[i]);
  let tun = 'M40 48'; let prev = [40, 48];
  for (const [x, y] of pts) { tun += ` Q${(prev[0] + x) / 2 + 10} ${Math.max(prev[1], y) + 18} ${x} ${y}`; prev = [x, y]; }
  const rooms = shown.map((x, i) => { const [cx, cy] = pts[i]; const on = !!x.activeToday;
    return `${on ? `<ellipse cx="${cx}" cy="${cy}" rx="62" ry="42" fill="url(#bwHalo)"/>` : ''}<ellipse cx="${cx}" cy="${cy}" rx="36" ry="24" class="${on ? '' : 'bw-room'}" ${on ? 'fill="url(#bwGlow)"' : ''}/>
      <text x="${cx}" y="${cy + 38}" text-anchor="middle" class="bw-name ${on ? '' : 'off'}">${esc(x.me ? 'You' : String(x.name).split(' ')[0].slice(0, 10))}</text>`; }).join('');
  const avs = shown.map((x, i) => `<span class="bw-a ${x.activeToday ? '' : 'off'}" style="left:${(pts[i][0] / 350 * 100).toFixed(1)}%;top:${((pts[i][1] - 3) / h * 100).toFixed(1)}%">${avatarHtml(x.avatar, x.name)}</span>`).join('');
  const label = lit === ppl.length ? 'Everyone is active today 🎉' : lit ? `${lit} of ${ppl.length} active today` : 'No one active yet today';
  return `<div class="burrow" role="img" aria-label="${esc(label)}. A lit room means that person was active today.">
    <svg viewBox="0 0 350 ${h}" aria-hidden="true"><defs><linearGradient id="bwSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="bw-s1"/><stop offset="1" class="bw-s2"/></linearGradient>
      <radialGradient id="bwGlow"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".55" stop-color="#f6b440"/><stop offset="1" stop-color="#d98a1e"/></radialGradient>
      <radialGradient id="bwHalo"><stop offset="0" stop-color="#ffd27a" stop-opacity=".7"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient></defs>
      <rect width="350" height="${h}" class="bw-sky"/><circle cx="318" cy="22" r="12" class="bw-sun"/>
      <path d="M0 50Q90 34 175 46T350 44V${h}H0Z" fill="url(#bwSoil)"/><path d="M0 50Q90 34 175 46T350 44V56Q260 52 175 58T0 62Z" class="bw-grass"/>
      <path d="${tun}" fill="none" class="bw-tun" stroke-width="15" stroke-linecap="round" opacity=".85"/>${rooms}</svg>
    <span class="bw-k">${esc(label)}</span>${avs}</div>`;
}
function recapHtml(b) {
  const r = b?.recap; if (!r || r.members < 2) return '';
  return `<div class="recap"><p class="hero-k">${r.thisWeek ? 'This week' : 'Last week'} together</p>
    <div class="recap-row"><div><b>${esc(r.total)}</b><small>active days</small></div><div><b>${esc(r.onTrack)}/${esc(r.members)}</b><small>had a good week</small></div></div>
    ${r.top ? `<p>🏆 Most active days: <b>${esc(r.top.name)}</b>, ${esc(r.top.n)} day${r.top.n > 1 ? 's' : ''}</p>` : ''}
    ${r.improved ? `<p>📈 Most improved: <b>${esc(r.improved.name)}</b>, +${esc(r.improved.d)} day${r.improved.d > 1 ? 's' : ''}</p>` : ''}</div>`;
}
function cheerBtn(x) {
  if (x.me) return '';
  if (x.activeToday) return x.cheered ? (x.noted ? '<span class="cb done">👏 High-fived</span>' : `<button class="cb done" data-hfnote="${esc(x.id)}">💬 Message</button>`) : `<button class="cb" data-cheer="${esc(x.id)}">👏 High-five</button>`;
  if (x.quiet == null || x.quiet >= 2) return x.nudged ? `<span class="cb done sent">${x.nudged === 'sending' ? 'Sending…' : '✓ Hi sent'}</span>` : `<button class="cb nudge" data-nudge="${esc(x.id)}">👋 Say hi</button>`;
  return '';
}
// After a high-five: an optional one-line message. The high-five itself is already sent.
const HF_PICKS = ['Great work! 💪', 'Proud of you!', 'Beast mode 🔥', 'Keep it up!', 'You inspire me', 'Legend 👏'];
function cheerNoteSheet(g, who, sent, done) {
  const first = String(who.name).split(' ')[0];
  sheet(`<div class="sheet-head"><h2>👏 High-five sent to ${esc(first)}</h2><button class="btn small" data-close>Done</button></div>
    <p class="kv">Add a quick message? ${esc(g.name)} will see it in the group feed.</p>
    <div class="hf-picks">${HF_PICKS.map((t) => `<button class="chip" data-pick="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <form class="cm-f" id="hff"><input name="t" maxlength="120" placeholder="Or your own words…" autocomplete="off" aria-label="Message">${voice.micBtn(true)}<button class="btn primary small">Send</button></form>
    <p class="err" id="hf-err"></p>`);
  // Close at once and send in the background, so the screen never waits on the server.
  const send = (t) => {
    t = String(t || '').trim(); if (!t) return;
    closeSheet(true); who.noted = true; done?.(); toast(`Message sent to ${first}`);
    sent.then(() => sync.groupCheer(g.id, who.id, 'cheer', t))
      .catch((er) => { who.noted = false; done?.(); toast(`Message to ${first} didn't send: ${er.message}`); });
  };
  $('#sheet-body').querySelectorAll('[data-pick]').forEach((c) => c.addEventListener('click', () => send(c.dataset.pick)));
  $('#hff').addEventListener('submit', (e) => { e.preventDefault(); send(e.target.t.value); });
}
// "People on FitBurrow": counts only, never names
async function fillPeople() {
  const st = await sync.stats().catch(() => null); if (!st?.people) return;
  const n = (x, one, many) => `${Number(x).toLocaleString()} ${x === 1 ? one : many}`;
  const t = `💚 ${n(st.people, 'person', 'people')} on FitBurrow${st.groups ? ` · ${n(st.groups, 'group', 'groups')}` : ''}${st.active7 ? ` · ${n(st.active7, 'active this week', 'active this week')}` : ''}`;
  document.querySelectorAll('.ppl').forEach((el) => { el.textContent = t; el.classList.add('on'); });
}
function feedHtml(b) {
  const f = b?.feed || []; if (!f.length) return '';
  let last = '', out = ''; const some = fr.news || f.length <= 5 ? f : f.slice(0, 4);
  for (const x of some) {
    const l = dayName(x.date, ymd()); if (l !== last) { out += `<p class="feed-d">${esc(l)}</p>`; last = l; }
    const av = (b.people || []).find((pp) => pp.id === x.who)?.avatar;
    out += x.kind === 'recipe' ? `<button class="feed-i photo" data-recipe="${esc(x.recipe)}">${avatarHtml(av, x.name, 'sm')}<span><b>${esc(x.name)}</b> added a recipe: “${esc(x.text)}”</span><em>See it</em></button>`
      : x.kind === 'photo'
      ? `<button class="feed-i photo" data-photo="${esc(x.photo)}" data-mine="${x.mine ? 1 : ''}" data-cap="${esc(x.caption || '')}" data-name="${esc(x.name)}">${avatarHtml(av, x.name, 'sm')}<span><b>${esc(x.name)}</b> ${x.meal ? 'shared a meal 🍲' : 'posted a photo'}${x.caption ? `: “${esc(x.caption)}”` : ''}${Object.keys(x.reacts || {}).length || x.comments ? `<small class="fx">${Object.entries(x.reacts || {}).map(([e, n]) => `${e} ${n}`).join(' ')}${x.comments ? ` · 💬 ${x.comments}` : ''}</small>` : ''}</span><em>See photo</em></button>`
      : `<div class="feed-i ${x.kind}">${avatarHtml(av, x.name, 'sm')}<span><b>${esc(x.name)}</b> ${esc(x.toMe ? x.text.replace(/^(high-fived|nudged) .*/, '$1 you') : x.text).replace(/^nudged /, 'said hi to ')}${x.watch ? '<small class="hfn">From Apple Watch</small>' : ''}${x.note ? `<small class="hfn">“${esc(x.note)}”</small>` : ''}</span>${x.note && x.key && x.who !== meIn(b) && safe.on() ? `<button class="linkish" data-nmore="${esc(x.key)}" aria-label="More about ${esc(x.name)}'s note">More</button>` : ''}</div>`;
  }
  return `<h2>What's new</h2><div class="feed">${out}${some.length < f.length ? `<button class="g-more" id="g-news">Show ${f.length - some.length} more</button>` : ''}</div>`;
}
function renderNoGroups() {
  setTimeout(fillPeople, 0);
  view.innerHTML = `<p class="ppl"></p><p class="lead">Get healthier as a team</p>
    <p class="sub">Make a private group for each circle of friends, like school mates, tennis or close friends. Groups never see each other.</p>
    <button class="btn primary wide" id="g-new">Start a group</button>
    <button class="btn wide" id="g-code" style="margin-top:10px">Join a friend's group</button>
    <p class="kv" style="margin-top:10px">Got an invite link? Open it on this phone and you'll join their group.</p>`;
  $('#g-new').addEventListener('click', () => createGroupSheet());
  $('#g-code').addEventListener('click', joinCodeSheet);
}
async function joinGroup(code, dn) {
  const j = await sync.groupJoin(code, dn, state.profile.avatar || ''), groups = await myGroups();
  await saveGroups([...groups.filter((x) => x.id !== j.group.id), j.group]);
  state.pendingJoin = null; try { localStorage.removeItem('pendingJoin'); localStorage.removeItem('joinNow'); localStorage.removeItem('pendingTo'); } catch { /* none */ }
  fr.group = j.group.id; await shareActiveDays(); renderFriends();
}
const invitedTo = () => { let to = ''; try { to = localStorage.getItem('pendingTo') || ''; } catch { /* none */ } return to ? `You're invited to ${esc(to)}` : 'You\'re invited to a group'; };
// Someone new with an invite: a name is enough to join. Body, goal and health questions wait until they ask for a plan.
function renderQuickJoin(code) {
  document.body.classList.add('setup');
  $('#title').textContent = 'Welcome';
  view.innerHTML = `<div class="brand"><img src="icons/icon.svg" alt="" width="64" height="64"><div><b>Fit<i>Burrow</i></b><span>Get fit with your people</span></div></div>
    <p class="lead">${invitedTo()}</p><p class="sub">Cheer each other on, whatever you do: a walk, a class or the gym.</p>
    <form class="form" id="qj"><label>Your first name<span class="field"><input name="dn" autocomplete="given-name" maxlength="24" enterkeyhint="go"></span></label>
      <p class="err" id="err" role="alert"></p><button class="btn primary wide big">Join the group</button></form>
    <div class="note"><b>What the group sees:</b> your name, the days you're active and what you did, like "Walk". Never your weight or health answers. <a href="#" data-privacy>Privacy details</a></div>
    <p class="kv small">For people 16 and over. General fitness guidance, not medical advice.</p>
    <div class="note signin-note">Already use FitBurrow? <button type="button" class="btn small" id="go-signin">Sign in</button></div>
    ${IOS && !STANDALONE ? `<p class="kv small">Is FitBurrow already on your Home Screen? Open it there and join with the code <b class="code">${esc(code)}</b>.</p>` : ''}
    <button type="button" class="linkish" id="qj-no">Use FitBurrow without joining</button>`;
  $('#go-signin').addEventListener('click', () => openSignin());
  $('#qj-no').addEventListener('click', () => { state.pendingJoin = null; try { ['pendingJoin', 'joinNow', 'pendingTo'].forEach((k) => localStorage.removeItem(k)); } catch { /* none */ } renderSetup(); });
  $('#qj').addEventListener('submit', async (e) => {
    e.preventDefault(); const name = e.target.dn.value.trim(), btn = e.target.querySelector('.primary');
    if (!name) { $('#err').textContent = 'Add your first name so your friends know it\'s you.'; return; }
    btn.disabled = true; btn.textContent = 'Joining…'; $('#err').textContent = '';
    state.profile = { name, lite: true, injuries: [], community: { name, joinedAt: Date.now() } }; PROGRAM = state.plan = makePlan(state.profile);
    try { await joinGroup(code, name); } catch (er) {
      state.profile = null; PROGRAM = state.plan = null; if ($('#qj')) { $('#err').textContent = er.message; btn.disabled = false; btn.textContent = 'Join the group'; }
      return;
    }
    document.body.classList.remove('setup'); go('friends'); fun.confetti(); toast('You\'re in! 🎉');
  });
}
function renderJoin(code) {
  const p = state.profile;
  setTimeout(fillPeople, 0);
  view.innerHTML = `<p class="ppl"></p><p class="lead">${invitedTo()}</p>
    <p class="sub">Join to see each other's active days and take part in the group's challenges.</p>
    ${IOS && !STANDALONE ? `<div class="note inbox"><b>Using FitBurrow from your Home Screen?</b> iPhone keeps the Home Screen app separate from Safari. Join here, then in the Home Screen app sign in, or tap <b>Join with code</b> in Together and enter <b class="code">${esc(code)}</b>.</div>` : ''}${SHARED_NOTE}
    <form class="form" id="gj">${revealField({ name: 'dn', val: p.community?.name || p.name || '', before: 'Friends will see you as', label: 'Your name in this group', max: 24 })}
    <p class="err" id="err"></p><button class="btn primary wide">Join the group</button><button type="button" class="btn wide" id="gj-no" style="margin-top:8px">Not now</button></form>`;
  $('#gj-no').addEventListener('click', () => { state.pendingJoin = null; try { localStorage.removeItem('pendingJoin'); localStorage.removeItem('pendingTo'); } catch { /* none */ } renderFriends(); });
  $('#gj').addEventListener('submit', async (e) => {
    e.preventDefault(); const dn = e.target.dn.value.trim(), btn = e.target.querySelector('.primary');
    if (!dn) { $('#err').textContent = 'Please add a display name.'; return; }
    btn.disabled = true; btn.textContent = 'Joining…';
    try { await joinGroup(code, dn); } catch (er) { $('#err').textContent = er.message; btn.disabled = false; btn.textContent = 'Join the group'; }
  });
}
// a code, or a whole invite link or message that contains one
function parseCode(v) { v = String(v || '').trim(); const m = v.match(/join=([a-z0-9]+)/i) || v.match(/code:?\s*([a-z0-9]{6,20})\b/i); const c = (m ? m[1] : v).toLowerCase(); return /^[a-z0-9]{6,20}$/.test(c) ? c : ''; }
// "Paste the code": finds the code inside whatever message was copied. Typing is the fallback.
const pasteField = () => `<div class="paste"><p class="kv" style="margin:0 0 10px">Copy the message your friend sent, then tap the button. We find the code in it.</p><button type="button" class="btn primary wide" data-paste>📋 Paste the code</button>
    <p class="paste-f" hidden></p><label hidden>Group code<span class="field"><input name="c" maxlength="300" autocomplete="off" autocapitalize="none" placeholder="e.g. k7m2qp9xbc"></span></label><button type="button" class="linkish" data-typecode>Type it instead</button></div>`;
function bindPaste(form) {
  const box = form.querySelector('.paste'), c = form.elements.c, go = form.querySelector('.btn:not([type=button])'), found = box.querySelector('.paste-f'), lab = box.querySelector('label'), err = form.querySelector('.err');
  const type = (msg) => { lab.hidden = false; go.hidden = false; box.querySelector('[data-typecode]').hidden = true; err.textContent = msg || ''; };
  box.querySelector('[data-typecode]').addEventListener('click', () => { type(); c.focus(); });
  box.querySelector('[data-paste]').addEventListener('click', async () => {
    let text = null; err.textContent = '';
    try { text = await navigator.clipboard.readText(); } catch { /* not allowed on this phone */ }
    if (text == null) return type('This phone didn\'t let us paste. Press and hold in the box, then tap Paste.');
    const code = parseCode(text); if (!code) { err.textContent = 'There\'s no group code in what you copied. Copy your friend\'s message and try again.'; return; }
    c.value = code; found.innerHTML = `✓ Found the code <b class="code">${esc(code)}</b>`; found.hidden = false; go.hidden = false; box.querySelector('[data-paste]').hidden = true;
  });
}
function joinCodeSheet() {
  sheet(`<div class="sheet-head"><h2>Join a group</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="jc">${pasteField()}
    <p class="kv small">No message yet? Ask anyone in the group to tap Invite.</p><p class="err" id="jc-err"></p><button class="btn primary wide" hidden>Join</button></form>`);
  bindPaste($('#jc'));
  $('#jc').addEventListener('submit', (e) => {
    e.preventDefault(); const code = parseCode(e.target.c.value);
    if (!code) { $('#jc-err').textContent = 'That doesn\'t look like an invite code.'; return; }
    state.pendingJoin = code; try { localStorage.setItem('joinNow', code); localStorage.removeItem('pendingTo'); } catch { /* none */ } closeSheet(true); go('friends');
  });
}
const GROUP_NAMES = ['Our family', 'School friends', 'Work crew', 'Walking group', 'Tennis', 'Gym mates', 'Neighbours'];
function createGroupSheet() {
  const p = state.profile;
  sheet(`<div class="sheet-head"><h2>New group</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="gc"><div><p class="lbl">Tap a name <small>you can change it later</small></p>${pickField({ name: 'name', label: 'Group name', opts: GROUP_NAMES, max: 30, ph: 'e.g. Saturday crew' })}</div>
    ${revealField({ name: 'dn', val: p.community?.name || p.name || '', before: 'Friends will see you as', label: 'Your name in this group', max: 24 })}
    ${SHARED_NOTE}<p class="err" id="gc-err"></p><button class="btn primary wide">Create group</button></form>`);
  $('#gc').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, btn = f.querySelector('.primary');
    const name = f.elements.name.value.trim(), dn = f.dn.value.trim();
    if (!name || !dn) { $('#gc-err').textContent = name ? 'Add your name.' : 'Tap a name for the group.'; return; }
    btn.disabled = true; btn.textContent = 'Creating…';
    try {
      const j = await sync.groupCreate(name, dn, state.profile.avatar || '');
      await saveGroups([...(await myGroups()), j.group]);
      fr.group = j.group.id; await shareActiveDays(); closeSheet(true); go('friends'); inviteSheet(j.group);
    } catch (er) { $('#gc-err').textContent = er.message; btn.disabled = false; btn.textContent = 'Create group'; }
  });
}
async function inviteSheet(g) {
  // removing someone gives the group a new code, so the old one can't be used to come back
  let code = (await db.get('kv', 'gboard:' + g.id).catch(() => null))?.group?.code || g.code || g.id;
  const url = () => `${sync.inviteLink(code)}#to=${encodeURIComponent(g.name)}`;
  const msg = () => `Join my group "${g.name}" on FitBurrow so we can keep each other on track 💪\nOpen: ${url()}\nAlready have the app? Together → My groups → Join a friend's group. Code: ${code}`;
  sheet(`<div class="sheet-head"><h2>Invite to ${esc(g.name)}</h2><button class="btn small" data-close>Done</button></div>
    <p class="kv">Group code</p><div class="bigcode" id="inv-code">${esc(code)}</div>
    <div class="row">${navigator.share ? '<button class="btn primary" id="inv-share" style="flex:1">Share</button>' : ''}<button class="btn ${navigator.share ? '' : 'primary'}" id="inv-copy" style="flex:1">Copy code</button></div>
    <p class="kv">Your friend taps the link, or enters the code in FitBurrow (Together → My groups → Join a friend's group, or on the first setup screen). Share it privately: anyone with the code can join, and they won't see your other groups.</p>
    <button type="button" class="linkish" id="inv-link">Copy the link instead</button>`);
  const copy = async (text, btn, label) => { try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied ✓'; } catch { btn.textContent = 'Copy failed'; } setTimeout(() => { if (btn.isConnected) btn.textContent = label; }, 1800); };
  $('#inv-share')?.addEventListener('click', () => navigator.share({ title: 'Join ' + g.name + ' on FitBurrow', text: msg() }).catch(() => {}));
  $('#inv-copy').addEventListener('click', (e) => copy(code, e.target, 'Copy code'));
  $('#inv-link').addEventListener('click', (e) => copy(url(), e.target, 'Copy the link instead'));
  // the person who made the group may have removed someone since this phone last looked
  sync.groupMine().then((j) => { const x = j.groups?.find((y) => y.id === g.id), el = $('#inv-code'); if (x && el) { code = x.code || x.id; el.textContent = code; } }).catch(() => {});
}
// Start one in two taps: pick how long, check the number, go. Everybody in the group is in it.
const CHALLENGES = [['🔥', 'Big week', 7, 3], ['⚡', 'Two-week push', 14, 6], ['🏔️', 'Four-week climb', 28, 12]]; // icon, name, days, active days each
function challengeSheet(g, b) {
  const n = (b?.people || []).length || 1, start = ymd();
  sheet(`<div class="sheet-head"><h2>Pick a challenge</h2><button class="btn small" data-close>Close</button></div>
    <p>Every walk, sport or workout by anyone adds 1 to the group's total.</p>
    ${CHALLENGES.map(([ic, name, len, each], i) => `<button class="g-row cs" data-i="${i}"><span class="g-ri" aria-hidden="true">${ic}</span><span><b>${name}</b><small>${n * each} active days together in ${len === 7 ? '1 week' : `${len / 7} weeks`}</small></span><i class="chev" aria-hidden="true">›</i></button>`).join('')}
    ${b?.custom ? '<button class="g-row" id="cs-own"><span class="g-ri" aria-hidden="true">✨</span><span><b>Make your own</b><small>Like "Walk 5 km, 4 days a week"</small></span><i class="chev" aria-hidden="true">›</i></button>' : ''}`);
  $('#cs-own')?.addEventListener('click', () => ownChallenge(g, b));
  $('#sheet-body').querySelectorAll('.cs').forEach((x) => x.addEventListener('click', () => {
    const [ic, name, len, each] = CHALLENGES[x.dataset.i], end = plus(start, len - 1);
    const say = (t) => `That's about ${Math.round(t / n)} each. All ${n} of you are in.`;
    sheet(`<div class="sheet-head"><h2>${ic} ${name}</h2><button class="btn small" id="cs-back">‹ Back</button></div>
      <form class="form" id="cs">${numField({ name: 'target', label: 'Our goal together', val: n * each, unit: 'active days', min: n, max: n * len })}
      <p class="cs-say" aria-live="polite">${say(n * each)}</p>
      <p class="kv">📅 Today until ${esc(fmtDate(end))}<br>💬 We'll post it in the group chat, so everyone knows</p>
      <p class="err" id="cs-err"></p><button class="btn primary big wide">Start the challenge</button></form>`);
    const f = $('#cs'), val = () => Number(f.elements.target.value);
    $('#cs-back').addEventListener('click', () => challengeSheet(g, b));
    ['input', 'change', 'click'].forEach((ev) => f.addEventListener(ev, () => setTimeout(() => { if (f.isConnected) f.querySelector('.cs-say').textContent = say(val()); })));
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const go = f.querySelector('.big'), target = val(); if (go.disabled) return; go.disabled = true; go.textContent = 'Starting…';
      try { await startChallenge(g, { title: CH_ALL + name, kind: 'days', target, start, end }, `🏆 New challenge: ${name}! Let's do ${target} active days together by ${fmtDate(end)}. Any walk, sport or workout counts. We're all in!`); }
      catch (er) { go.disabled = false; go.textContent = 'Start the challenge'; $('#cs-err').textContent = er.message; }
    });
  }));
}
async function startChallenge(g, challenge, say) {
  await sync.groupEdit(g.id, { challenge });
  let told = true; try { await sync.chatSend(g.id, say); } catch { told = false; }
  closeSheet(true); fun.confetti(); toast(told ? 'Challenge started. Everyone has been told 🎉' : 'Challenge started, but the chat message didn\'t send. Tell your group in the chat.'); renderFriends();
}
// Make your own: four short questions, all by tapping, and the challenge in one sentence at the bottom
const CH_FAR = { Walk: [5, 0.5, 15], Run: [5, 0.5, 25], Bike: [15, 1, 60], Swim: [1, 0.25, 4] }; // usual, step, slider end
function ownChallenge(g, b, r = { what: 'Walk', by: 'km', amt: 5, per: 4, weeks: 4 }) {
  const n = b.people.length + (Number(b.others?.n) || 0), start = ymd(); r = { ...r };
  const kinds = [...QUICK.filter((q) => q[1] !== STRENGTH).map(([e, w]) => [w, `${e} ${w}`]), [cha.GYM, '🏋️ Workout'], [cha.ANY, '✅ Anything']];
  const usual = () => { const [km] = CH_FAR[r.what]; return cha.farUnit() === 'mi' ? cha.toKm(Math.max(0.5, Math.round(km / 1.6))) : km; };
  const much = () => {
    const opts = [['', 'Any amount'], ...(cha.hasFar(r.what) ? [['km', 'Distance']] : []), ['mins', 'Time']], [, step, hi] = CH_FAR[r.what] || [];
    return `${pickField({ name: 'by', label: 'How much', val: r.by, opts, own: '' })}
      ${r.by === 'km' ? `<div class="co-far">${numField({ name: 'amt', label: 'Each day', val: cha.fromKm(r.amt), unit: cha.farUnit() === 'mi' ? 'miles' : 'km', min: step, max: 200, step, lo: step, hi })}
        <div class="seg" role="radiogroup" aria-label="Distance in">${[['km', 'km'], ['mi', 'miles']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${cha.farUnit() === k}" class="${cha.farUnit() === k ? 'on' : ''}" data-far="${k}">${l}</button>`).join('')}</div></div>`
      : r.by === 'mins' ? numField({ name: 'amt', label: 'Each day', val: r.amt, unit: 'min', min: 5, max: 240, step: 5, lo: 5, hi: 90 }) : ''}`;
  };
  const end = () => plus(start, r.weeks * 7 - 1), target = () => r.per * r.weeks * n;
  const sum = () => `<b>${esc(cha.ruleText(r))}</b><span>for ${cha.weeksText(r)}, until ${esc(fmtDate(end()))}</span><small>Our goal: ${target()} days together. All ${n} of you are in.</small>`;
  sheet(`<div class="sheet-head"><h2>✨ Make your own</h2><button class="btn small" id="co-back">‹ Back</button></div>
    <form class="form co" id="co">
      <div><p class="lbl">What will you do?</p>${pickField({ name: 'what', label: 'What will you do', val: r.what, opts: kinds, own: '' })}</div>
      <div><p class="lbl">How much each day?</p><div id="co-much">${much()}</div></div>
      <div class="co-per"><p class="lbl">How many days a week?</p>${pickField({ name: 'per', label: 'Days a week', val: r.per, opts: [1, 2, 3, 4, 5, 6, 7].map((x) => [x, String(x)]), own: '' })}</div>
      <div><p class="lbl">For how long?</p>${pickField({ name: 'weeks', label: 'For how long', val: r.weeks, opts: [1, 2, 3, 4, 6, 8].map((x) => [x, x === 1 ? '1 week' : `${x} weeks`]), own: '' })}</div>
      <div class="co-sum" id="co-sum" aria-live="polite">${sum()}</div>
      <p class="kv">💬 We'll post it in the group chat, so everyone knows</p>
      <p class="err" id="co-err"></p><button class="btn primary big wide">Start the challenge</button></form>`);
  const f = $('#co'), paint = () => { $('#co-sum').innerHTML = sum(); };
  $('#co-back').addEventListener('click', () => challengeSheet(g, b));
  const read = (e) => {
    const k = e.target.name, v = e.target.value;
    if (e.target.type === 'range' || k === 'amt') { const x = Number(f.elements.amt.value); r.amt = r.by === 'km' ? cha.toKm(x) : x; }
    else if (k === 'per' || k === 'weeks') r[k] = Number(v);
    else if (k === 'what') { r.what = v; if (r.by === 'km' && !cha.hasFar(v)) { r.by = 'mins'; r.amt = 30; } else if (r.by === 'km') r.amt = usual(); $('#co-much').innerHTML = much(); }
    else if (k === 'by') { r.by = v; r.amt = v === 'km' ? usual() : v ? 30 : 0; $('#co-much').innerHTML = much(); }
    paint();
  };
  f.addEventListener('change', read); f.addEventListener('input', (e) => { if (e.target.type === 'range') setTimeout(() => read(e)); });
  f.addEventListener('click', async (e) => {
    const u = e.target.closest('[data-far]')?.dataset.far; if (!u || u === cha.farUnit()) return;
    await setFarTo(u); r.amt = usual(); $('#co-much').innerHTML = much(); paint();
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const go = f.querySelector('.big'); if (go.disabled) return; go.disabled = true; go.textContent = 'Starting…'; $('#co-err').textContent = '';
    try { await startChallenge(g, { title: CH_ALL + cha.whatText(r), kind: 'custom', target: target(), start, end: end(), rule: r }, `🏆 New challenge: ${cha.ruleText(r)}, for ${cha.weeksText(r)}! That's ${target()} days together by ${fmtDate(end())}. We're all in!`); }
    catch (er) { go.disabled = false; go.textContent = 'Start the challenge'; $('#co-err').textContent = er.message; }
  });
}
async function setFarTo(u) { cha.setFarUnit(u); state.settings = { ...state.settings, far: u }; await db.put('kv', state.settings, 'settings'); }
async function groupSettings(g, b) {
  const tags = await groupTags();
  const others = (b?.people || []).filter((x) => !x.me), members = b?.members || others;
  sheet(`<div class="sheet-head"><h2>${esc(g.name)}</h2><button class="btn small" data-close>Close</button></div>
    <div class="gs-more" style="margin:0 0 16px"><button class="btn wide" id="gs-watch">⌚ ${WATCH}</button></div>
    <form class="form" id="gs">
    ${g.owner ? revealField({ name: 'name', val: g.name, before: 'Group name:', label: 'Group name (members see this)' }) : ''}
    <div><p class="lbl">My own label <small>optional, only on your phone</small></p>${pickField({ name: 'tag', label: 'My own label', val: tags[g.id] || '', opts: ['Family', 'Friends', 'Work', 'School', 'Sport'], max: 30, optional: true })}</div>
    <p class="err" id="gs-err"></p><button class="btn primary wide">Save</button></form>
    ${g.owner && members.length ? `<h2>Members</h2>${members.map((x) => `<div class="row between"><span>${esc(x.name)}</span><button class="btn small" data-rm="${esc(x.id)}">Remove</button></div>`).join('')}` : ''}
    <div class="row" style="margin-top:14px"><button class="btn small" id="gs-pic">${avatarHtml(state.profile.avatar, state.profile.community?.name || state.profile.name, 'sm')} My profile picture</button><button class="btn small" id="gs-leave">${g.owner ? 'Leave and hide this group' : 'Leave this group'}</button></div>
    ${others.length && safe.on() ? '<button class="linkish sf-link" id="gs-safe">Report or block someone</button>' : ''}`);
  $('#gs-safe')?.addEventListener('click', () => {
    sheet(`<div class="sheet-head"><h2>Who is it about?</h2><button class="btn small" id="sf-back">‹ Back</button></div>${others.map((x) => `<button class="g-row" data-who="${esc(x.id)}">${avatarHtml(x.avatar, x.name)}<span><b>${esc(x.name)}</b></span><i class="chev" aria-hidden="true">›</i></button>`).join('')}`);
    $('#sf-back').addEventListener('click', () => groupSettings(g, b));
    $('#sheet-body').querySelectorAll('[data-who]').forEach((y) => y.addEventListener('click', () => { const x = others.find((o) => o.id === y.dataset.who); safetySheet(g, { kind: 'person', item: x.id, name: x.name, what: 'person' }, () => groupSettings(g, b), () => { closeSheet(true); renderFriends(); }); }));
  });
  $('#gs-pic').addEventListener('click', () => avatarSheet());
  $('#gs-watch').addEventListener('click', watchSteps);
  $('#gs').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      const gname = g.owner ? f.elements.name.value.trim() : '';
      if (gname && gname !== g.name) {
        await sync.groupEdit(g.id, { name: gname });
        const list = await myGroups(); list.forEach((x) => { if (x.id === g.id) x.name = gname; }); await db.put('kv', list, 'groups');
      }
      const t = await groupTags(); if (f.tag.value.trim()) t[g.id] = f.tag.value.trim(); else delete t[g.id];
      await db.put('kv', t, 'groupTags'); closeSheet(true); renderFriends();
    } catch (er) { $('#gs-err').textContent = er.message; }
  });
  $('#sheet-body').querySelectorAll('[data-rm]').forEach((x) => x.addEventListener('click', async () => {
    x.disabled = true;
    try { await removeMember(g.id, x.dataset.rm); x.closest('.row').remove(); toast('Removed. Older invites to this group no longer work'); renderFriends(); } catch (er) { $('#gs-err').textContent = er.message; x.disabled = false; }
  }));
  $('#gs-leave').addEventListener('click', async () => {
    // instant: hide it now, tell the server in the background (and retry later if offline)
    const left = (await db.get('kv', 'leaving').catch(() => null)) || [];
    await db.put('kv', [...new Set([...left, g.id])], 'leaving');
    await saveGroups((await myGroups()).filter((x) => x.id !== g.id)); closeSheet(true); showGroups();
    toast(`You left ${g.name}`); fun.buzz();
    flushLeaves();
  });
}

/* ---------- Library: every exercise, plus your videos ---------- */
const lib = { mode: 'ex', q: '', muscle: 'All', equip: 'All' };
async function renderLibrary() {
  const seg = `<div class="seg" role="tablist"><button role="tab" aria-selected="${lib.mode === 'ex'}" class="${lib.mode === 'ex' ? 'on' : ''}" data-mode="ex">All</button>
    <button role="tab" aria-selected="${lib.mode === 'vid'}" class="${lib.mode === 'vid' ? 'on' : ''}" data-mode="vid">My videos</button></div>`;
  if (lib.mode === 'vid') { await renderVideos(seg); bindSeg(); return; }
  const muscles = ['All', ...new Set(Object.values(META).flatMap((m) => m.muscles))];
  const equips = ['All', ...new Set(Object.values(META).map((m) => m.equip))];
  view.innerHTML = `${seg}
    <div class="tchips lib-m">${muscles.map((m) => `<button class="chip ${lib.muscle === m ? 'on' : ''}" data-mu="${esc(m)}">${esc(m)}</button>`).join('')}</div>
    <select id="leq" aria-label="Equipment" style="width:100%;margin:0 0 12px">${equips.map((e) => `<option ${lib.equip === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>
    <button type="button" class="linkish" id="lqb" ${lib.q ? 'hidden' : ''}>Search by name</button><label class="field search" ${lib.q ? '' : 'hidden'}><input id="lq" type="search" placeholder="Search exercises" value="${esc(lib.q)}" aria-label="Search exercises"></label>
    <div id="lres"></div>`;
  $('#lqb').addEventListener('click', () => { $('#lqb').hidden = true; $('#lq').parentElement.hidden = false; $('#lq').focus(); });
  const draw = () => {
    const q = lib.q.toLowerCase();
    const list = Object.entries(EXERCISES).filter(([id, x]) => {
      const m = META[id] || { muscles: [], equip: '' };
      return (!q || x.name.toLowerCase().includes(q) || m.muscles.join(' ').toLowerCase().includes(q))
        && (lib.muscle === 'All' || m.muscles.includes(lib.muscle)) && (lib.equip === 'All' || m.equip === lib.equip);
    }).sort((a, b) => a[1].name.localeCompare(b[1].name));
    $('#lres').innerHTML = `<p class="kv">${list.length} exercise${list.length === 1 ? '' : 's'}</p>` + (list.map(([id, x]) => `<button class="ex-head libi" data-lib="${id}">
      <span class="ex-thumb">${demoImg(id)}</span><span><span class="ex-name">${esc(x.name)}</span><br><span class="ex-dose">${esc((META[id]?.muscles || []).join(', '))} · ${esc(META[id]?.equip || '')}</span></span><span class="chev">›</span></button>`).join('') || '<p class="empty">No exercises match.</p>');
    view.querySelectorAll('[data-lib]').forEach((b) => b.addEventListener('click', () => openExercise(b.dataset.lib)));
  };
  draw(); bindSeg();
  $('#lq').addEventListener('input', (e) => { lib.q = e.target.value; draw(); });
  $('#leq').addEventListener('change', (e) => { lib.equip = e.target.value; draw(); });
  view.querySelectorAll('[data-mu]').forEach((b) => b.addEventListener('click', () => { lib.muscle = b.dataset.mu; renderLibrary(); }));
}
function bindSeg() { view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { lib.mode = b.dataset.mode; renderLibrary(); })); }
async function openExercise(id) {
  const x = EXERCISES[id], m = META[id] || {};
  const vids = (await db.all('videos').catch(() => [])).filter((v) => v.ex === id);
  const best = vids.filter((v) => v.summary?.score != null).sort((a, b) => b.summary.score - a.summary.score)[0];
  sheet(`<div class="sheet-head"><h2>${esc(x.name)}</h2><button class="btn small" data-close>Close</button></div>
    <div class="demo">${demoImg(id)}</div>
    ${exMapHtml(id)}
    <p class="kv">${esc(m.equip || '')}</p>
    <ul class="cues">${x.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <p class="kv">Film it: ${esc(x.view)}, phone at hip height, 3 to 4 m away, head to feet in frame.</p>
    ${vids.length ? `<p class="kv">${vids.length} recorded set${vids.length > 1 ? 's' : ''}${best ? ` · best form score ${best.summary.score}` : ''}</p>` : ''}
    <button class="btn recbtn wide" id="lrec"><span class="dot"></span>Record a set</button>`);
  $('#lrec').addEventListener('click', () => { closeSheet(); openRecorder(id); });
}

/* ---------- Gear: links to other shops ---------- */
function renderGear() { view.innerHTML = gearHtml(undefined, navigator.onLine); }

/* ---------- Videos ---------- */
const urls = [];
async function renderVideos(seg = '') {
  urls.splice(0).forEach(URL.revokeObjectURL);
  const vids = (await db.all('videos').catch(() => [])).sort((a, b) => b.id - a.id);
  view.innerHTML = `${seg}<div class="row" style="margin-bottom:14px">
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
    if (b.dataset.sure) { await db.del('videos', +b.dataset.vdel); renderLibrary(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; }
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
  if (gate(() => openRecorder(exId))) return;
  rest.stop();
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
    toastSheet('Camera not available', `The app couldn't open the camera (${esc(e.message || e.name)}). ${ANDROID ? 'Tap the icon left of the address bar in Chrome, allow Camera, then try again' : 'Allow camera access for this site in Settings › Safari › Camera'}, or record with your camera app instead.`,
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
  if (state.tab === 'library' && lib.mode === 'vid') renderLibrary();
}

/* ---------- Fallback: camera app / Photos, analysed after ---------- */
function pickFile(camera) {
  const f = $('#file-cap');
  if (camera) f.setAttribute('capture', 'environment'); else f.removeAttribute('capture');
  f.value = ''; trainAt = Date.now(); f.click(); // the camera app covers this one: don't refresh behind it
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


/* ---------- Getting started ---------- */
// Sign-up asks for a goal and a name. Everything a workout needs to be safe is asked just before the first one (gate),
// the rest one question per visit (askCard), and all of it can be changed in My plan (myPlanSheet).
const PREVIEW = { draft: true, exp: 'starting', place: 'bodyweight', days: 3, minutes: 30, injuries: [] };
const wantsOf = (kinds) => { const wants = GOAL_KINDS.map(([v]) => v).filter((v) => kinds.includes(v)); return { wants, goal: wants.length ? goalToPlan(wants[0]) : undefined }; };
const EXP = [['starting', 'Just starting: I don\'t exercise at the moment'], ['new', 'New to the gym'], ['returning', 'Coming back after a break'], ['steady', 'In between: I train 2 or 3 times a week'], ['regular', 'Experienced: a year or more of training']];
const SORE_AT = [['back', 'Lower back'], ['knee', 'Knees'], ['shoulder', 'Shoulders']];
/* Gym or home; at home, any mix of gear. 'home' on its own means they haven't said what they have yet. */
const HOME_OPTS = [['dumbbells', 'Dumbbells'], ['bands', 'Resistance bands'], ['bodyweight', 'Nothing']];
const placeOn = (place, v) => place === v || gearOf(place).includes(v);
const gearChips = (place) => HOME_OPTS.map(([k, l]) => `<button type="button" class="chip ${placeOn(place, k) ? 'on' : ''}" data-gear="${k}" aria-pressed="${placeOn(place, k)}">${l}</button>`).join('');
function placeHtml(place) {
  const home = !!place && place !== 'gym', chip = (k, l, on) => `<button type="button" class="chip ${on ? 'on' : ''}" data-where="${k}" aria-pressed="${on}">${l}</button>`;
  return `<fieldset class="pick"><legend>Where do you train?</legend><div class="row">${chip('gym', 'Gym', place === 'gym')}${chip('home', 'Home', home)}</div></fieldset>
    ${home ? `<fieldset class="pick"><legend>What do you have at home? Pick all you have.</legend><div class="row">${gearChips(place)}</div></fieldset>` : ''}`;
}
// none: the place when "Home" is tapped or the last piece of gear is taken off
function bindPlace(root, get, set, none) {
  root.querySelectorAll('[data-where]').forEach((b) => b.addEventListener('click', () => { const gym = b.dataset.where === 'gym', was = get(); if (gym ? was !== 'gym' : !was || was === 'gym') set(gym ? 'gym' : none); }));
  root.querySelectorAll('[data-gear]').forEach((b) => b.addEventListener('click', () => { const v = tapPlace(get(), b.dataset.gear, none); if (v !== get()) set(v); }));
}
// Home screen: a gym person at home today says what they have there; a home person can go without their gear
function homeSwitchHtml() {
  const on = homeToday(), gym = state.profile.place === 'gym', kit = gearOf(homePlace()).length;
  const [title, small] = gym ? [on ? 'Home workout today' : 'Training at home today?', on ? 'Tap to switch back to the gym.' : `Tap to swap the whole session to ${kit ? 'moves for what you have at home' : 'home moves'}.`]
    : [on ? 'No equipment today' : 'No equipment today?', on ? 'Bodyweight moves only. Tap to switch back.' : 'Tap to swap the whole session to bodyweight moves.'];
  return `<button class="home-t ${on ? 'on' : ''}" id="home-t" aria-pressed="${on}"><span>🏠</span><span><b>${title}</b><small>${small}</small></span></button>
    ${on && gym ? `<div class="home-g"><p class="lbl">What do you have at home? <small>pick all you have</small></p><div class="row">${gearChips(homePlace())}</div></div>` : ''}`;
}
let newbie = null; // what has been filled in on the sign-up screen
function renderSetup() {
  if (state.pendingJoin && account.enabled()) return renderQuickJoin(state.pendingJoin);
  const f = newbie ??= { kinds: [], own: false, words: '', name: '' };
  document.body.classList.add('setup'); $('#title').textContent = 'Welcome';
  view.innerHTML = `<div class="brand"><img src="icons/icon.svg" alt="" width="64" height="64"><div><b>Fit<i>Burrow</i></b><span>Get fit with your people</span></div></div>
    <form class="form" id="stepf" novalidate>
      <div><p class="lead">What's your goal?</p><p class="sub">Tap one or more. You can change it any time.</p>
        <div class="want">${GOAL_KINDS.map(([v, l]) => `<button type="button" class="chip" data-want="${v}">${esc(l)}</button>`).join('')}<button type="button" class="chip" data-want="own">In my own words</button></div></div>
      <label id="own-l" hidden>Your goal<span class="field"><input name="words" maxlength="80" placeholder="e.g. Keep up with my kids" value="${esc(f.words)}"></span><small class="kv">Then tap the closest goal above, so we can build your plan.</small></label>
      <label>First name (optional)<span class="field"><input name="name" autocomplete="given-name" maxlength="24" enterkeyhint="go" value="${esc(f.name)}"></span></label>
      <p class="err" id="err" role="alert"></p><button class="btn primary wide big">Show my plan</button></form>
    <p class="kv small">For people 16 and over. General fitness guidance, not medical advice. Your answers stay on this phone unless you choose to back them up. <a href="#" data-privacy>Privacy details</a></p>
    ${account.enabled() ? `<div class="note signin-note">Already use FitBurrow? <button type="button" class="btn small" id="go-signin">Sign in</button></div>
    <div class="note signin-note" id="code-note"><span>Got a group code from a friend?</span> <button type="button" class="btn small" id="go-code">Add it</button></div>` : ''}`;
  const form = $('#stepf'), keepIt = () => { f.words = form.words.value.trim(); f.name = form.name.value.trim(); };
  const paint = () => { view.querySelectorAll('[data-want]').forEach((b) => { const on = b.dataset.want === 'own' ? f.own : f.kinds.includes(b.dataset.want); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); $('#own-l').hidden = !f.own; };
  view.querySelectorAll('[data-want]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.want; $('#err').textContent = '';
    if (k === 'own') { f.own = !f.own; paint(); if (f.own) form.words.focus(); return; }
    f.kinds = f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k]; paint();
  }));
  $('#go-signin')?.addEventListener('click', () => openSignin());
  $('#go-code')?.addEventListener('click', () => {
    $('#code-note').innerHTML = `<form id="code-f" class="form" style="flex:1">${pasteField()}<p class="err" id="code-err"></p><button class="btn primary wide" hidden>Use this code</button></form>`;
    const c = $('#code-f'); bindPaste(c);
    c.addEventListener('submit', (e) => {
      e.preventDefault(); const code = parseCode(c.c.value);
      if (!code) { $('#code-err').textContent = 'That doesn\'t look like a group code.'; return; }
      keepIt(); state.pendingJoin = code; try { localStorage.setItem('pendingJoin', code); localStorage.removeItem('pendingTo'); } catch { /* none */ } renderSetup();
    });
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); keepIt(); const btn = form.querySelector('.primary');
    if (!f.kinds.length) { $('#err').textContent = f.own && f.words ? 'Tap the goal above that is closest to yours.' : 'Tap a goal first.'; fun.buzz(); return; }
    btn.disabled = true; $('#err').textContent = '';
    try { await changePlan({ ...PREVIEW, ...wantsOf(f.kinds), name: f.name, words: f.own ? f.words : '' }); }
    catch (er) {
      state.profile = null; PROGRAM = state.plan = null; btn.disabled = false;
      $('#err').textContent = `This phone couldn't save your plan (${er?.message || 'storage error'}). Please reload the page and try again. If you're in a private browsing tab, open the link in a normal tab.`; return;
    }
    newbie = null; state.day = null; pastCache = null; try { localStorage.removeItem('setupDraft'); } catch { /* none */ }
    document.body.classList.remove('setup'); go(state.pendingJoin ? 'friends' : 'today'); scrollTo(0, 0);
  });
  paint(); scrollTo(0, 0);
}
// Every change to the plan goes through here. Returns true when it waits for the next workout, because one is under way.
const NEXT_TIME = 'Saved. It starts with your next workout';
async function changePlan(next, { now = false } = {}) {
  const was = state.profile, mid = !now && !!was && !was.draft && !was.lite && (await db.all('sessions')).some((s) => s.date === ymd() && s.pain == null && !s.quick && PROGRAM.days[s.day] && Object.values(s.log || {}).some((l) => l.some((t) => t.done)));
  if (mid && state.settings.hold?.date !== ymd()) { state.settings = { ...state.settings, hold: { date: ymd(), keep: Object.fromEntries(HOLD.map((k) => [k, was[k]])) } }; await db.put('kv', state.settings, 'settings'); }
  await db.put('kv', next, 'profile'); state.profile = next;
  PROGRAM = state.plan = makePlan(next); sync.setProfile(next); sync.person(next);
  if (!mid) state.open = null;
  return mid;
}
async function dropHold() {
  if (!state.settings.hold) return;
  const { hold, ...rest } = state.settings; state.settings = rest; await db.put('kv', rest, 'settings');
  PROGRAM = state.plan = makePlan(state.profile); state.day = null;
}
// the first weight someone gives, wherever they give it
async function firstWeight(kg) {
  const d = ymd(), rec = { ...((await db.all('body')).find((x) => x.date === d) || { date: d, waist: null }), weight: kg };
  await db.put('body', rec); sync.body(rec); state.profile = { ...state.profile, weight: kg };
  if (!num(state.settings.startWeight)) { state.settings = { ...state.settings, startWeight: kg }; await db.put('kv', state.settings, 'settings'); }
}
// Home before the first workout: the plan to look at. The moves don't open, so nothing can be started from here.
function previewHtml() {
  const p = state.profile, kinds = goalKinds(p).map(goalLabel), n = Object.keys(PROGRAM.days).length;
  return `<div class="pv"><p class="lead">Your first plan</p><p class="sub">${n} short days a week${p.place === 'bodyweight' ? ' · no equipment needed' : ''}</p>
    ${kinds.length ? `<p class="kv">🎯 ${esc(p.words || kinds.join(' + '))}</p>` : ''}
    ${Object.entries(PROGRAM.days).map(([, d]) => `<section class="note"><b>${esc(d.title)}</b>${d.items.map((it) => `<div class="pv-m"><span class="ex-thumb">${demoImg(it.id)}</span><span>${esc(EXERCISES[it.id].name)}<small>${dose(it)}</small></span></div>`).join('')}</section>`).join('')}
    <button class="btn wide" data-myplan>Change my plan</button></div>`;
}

/* ---------- Before the first workout: two short screens, whichever way someone starts ---------- */
const gate = (then) => { if (!isDraft() && !noPlan()) return false; beforeStart(then); return true; };
const pickRow = (legend, key, opts, val) => `<fieldset class="pick"><legend>${legend}</legend><div class="row">${opts.map(([v, l]) => `<button type="button" class="chip ${val === v ? 'on' : ''}" aria-pressed="${val === v}" data-pk1="${key}" data-v='${JSON.stringify(v)}'>${esc(l)}</button>`).join('')}</div></fieldset>`;
const bindPick = (root, set) => root.querySelectorAll('[data-pk1]').forEach((b) => b.addEventListener('click', () => set(b.dataset.pk1, JSON.parse(b.dataset.v))));
function beforeStart(then) {
  const p = state.profile, known = p.known || {}, f = { exp: known.exp ? p.exp : null, place: known.place ? p.place : null };
  if (f.exp && f.place) return healthSheet({ then });
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>Before you start</h2><button class="btn small" data-close>Not now</button></div><p class="kv">1 of 2. So your plan fits you.</p>
      <form class="form" id="bs1">${pickRow('How much do you exercise now?', 'exp', EXP, f.exp)}<div id="bs-place" class="set-place">${placeHtml(f.place)}</div>
      <p class="err" id="bs-err" role="alert"></p><button class="btn primary wide big">Next</button></form>`);
    bindPick($('#bs1'), (k, v) => { f[k] = v; draw(); }); bindPlace($('#bs-place'), () => f.place, (v) => { f.place = v; draw(); }, 'home');
    $('#bs1').addEventListener('submit', async (e) => {
      e.preventDefault(); const err = !f.exp ? 'Tap how much you exercise now.' : !f.place ? 'Tap where you train.' : f.place === 'home' ? 'Tap what you have at home, or "Nothing".' : '';
      if (err) { $('#bs-err').textContent = err; return; }
      healthSheet({ then, about: f });
    });
  };
  draw();
}
// Pain, health and age. then: starting a workout (asks for the ticks); back: changing the answers from My plan.
function healthSheet({ then, about = {}, back } = {}) {
  const p = state.profile, known = !(isDraft() || noPlan()) || p.known?.health;
  const f = { sore: known ? [...(p.injuries || [])] : null, conditions: known ? p.conditions ?? null : null, age: known ? p.age : undefined, doc: !!(known && p.doctorOk), ok: false };
  const facts = () => ({ age: f.age, injuries: f.sore || [], conditions: f.conditions });
  const why = () => [f.age >= 45 && 'you\'re 45 or over', f.sore?.length && 'of the pain you mentioned', f.conditions && 'of your health condition'].filter(Boolean).join(', and because ');
  const read = () => { const r = $('#hs'); f.age = num(r.age.value) ?? undefined; if (r.doc) f.doc = r.doc.checked; if (r.ok) f.ok = r.ok.checked; };
  const paintDoc = () => { const need = needsDoctor(facts()), box = $('#hs-doc'); $('#hs-later')?.toggleAttribute('hidden', !need);
    const html = need ? `<div class="warnbox"><b>Check with your doctor first</b><br>Because ${why()}, please get the all-clear from your doctor or physio before you start.<label class="check" style="margin-top:8px"><input type="checkbox" name="doc" ${f.doc ? 'checked' : ''}> <span><b>My doctor or physio has given me the all-clear</b></span></label></div>` : '';
    if (box.dataset.why !== (need ? why() : '')) { box.dataset.why = need ? why() : ''; box.innerHTML = html; } };
  const save = async (done) => {
    const { lite, draft, known: k, ...rest } = state.profile, base = { ...PREVIEW, ...rest, ...about, ...facts(), doctorOk: f.doc && needsDoctor(facts()) ? p.doctorOk || ymd() : null, wants: p.wants || (lite ? [] : undefined) };
    if (!done) await changePlan({ ...base, draft: true, known: { ...k, ...(about.exp ? { exp: 1, place: 1 } : {}), health: 1 } }, { now: true });
    else { delete base.draft; if (!base.agreedAt) base.agreedAt = Date.now(); if (draft || lite) { state.settings = { ...state.settings, startDate: ymd() }; await db.put('kv', state.settings, 'settings'); state.day = null; pastCache = null; } await changePlan(base, { now: true }); }
  };
  const draw = () => {
    sheet(`<div class="sheet-head"><h2>${then ? 'Before you start' : 'Pain, health and age'}</h2>${then ? '<button class="btn small" data-close>Not now</button>' : '<button class="btn small" id="hs-back">Back</button>'}</div>
      <p class="kv">${then ? `${about.exp ? '2 of 2. ' : ''}So the plan goes easy where it needs to.` : 'Your plan goes easy where it needs to.'} Your groups never see this.</p>
      <form class="form" id="hs"><fieldset class="pick"><legend>Any pain or injury here? <small class="kv">Tap all that apply</small></legend><div class="row">${[...SORE_AT, ['none', 'None of these']].map(([v, l]) => { const on = v === 'none' ? f.sore?.length === 0 : !!f.sore?.includes(v); return `<button type="button" class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-sore="${v}">${l}</button>`; }).join('')}</div></fieldset>
      ${pickRow('Do you have a heart condition, high blood pressure, diabetes, are pregnant, or take regular medication?', 'conditions', [[false, 'No'], [true, 'Yes']], f.conditions)}
      ${numField({ name: 'age', label: 'Age', val: f.age, unit: 'years', min: 16, max: 90, lo: 16, hi: 90, start: 40, cls: 'row1' })}
      <div id="hs-doc" data-why=""></div>
      ${then ? `<label class="check must" id="ok-row"><input type="checkbox" name="ok" ${f.ok ? 'checked' : ''}> <span>I understand this is general fitness guidance, not medical advice. I'll stop any move that causes sharp or spreading pain.</span></label>` : ''}
      <p class="err" id="hs-err" role="alert"></p><button class="btn primary wide big">${then ? 'Start my workout' : 'Save'}</button>${then ? '<button type="button" class="btn wide" id="hs-later" hidden>I\'ll check with them first</button>' : ''}</form>`);
    const r = $('#hs'); paintDoc();
    r.age.addEventListener('input', () => { read(); paintDoc(); }); r.age.addEventListener('change', () => { read(); paintDoc(); });
    r.querySelectorAll('[data-sore]').forEach((b) => b.addEventListener('click', () => { read(); const v = b.dataset.sore; f.sore = v === 'none' ? [] : f.sore?.includes(v) ? f.sore.filter((x) => x !== v) : [...(f.sore || []), v]; if (!f.sore.length && v !== 'none') f.sore = null; f.doc = false; draw(); }));
    bindPick(r, (k, v) => { read(); if (v !== f[k]) f.doc = false; f[k] = v; draw(); });
    const missing = () => (!f.sore ? 'Tap any sore area, or "None of these".' : f.conditions == null ? 'Tap Yes or No for the health question.' : !(f.age >= 16 && f.age <= 90) ? 'Slide to set your age.' : '');
    const say = (t, row) => { $('#hs-err').textContent = t; if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); row.scrollIntoView({ behavior: 'smooth', block: 'center' }); } fun.buzz(); };
    $('#hs-back')?.addEventListener('click', back);
    $('#hs-later')?.addEventListener('click', async () => { read(); const m = missing(); if (m) return say(m); await save(false); closeSheet(true); await renderHome(); toast('Your answers are saved. Come back when you have the all-clear.'); });
    r.addEventListener('submit', async (e) => {
      e.preventDefault(); read(); const m = missing(); if (m) return say(m);
      if (then && needsDoctor(facts()) && !f.doc) return say('Tick the box if you have the all-clear, or tap "I\'ll check with them first".', $('#hs-doc'));
      if (then && !f.ok) return say('Tick "I understand" to start.', $('#ok-row'));
      r.querySelector('.primary').disabled = true;
      await save(!!then || !(isDraft() || noPlan()));
      if (!then) { go(state.tab); return back(); }
      closeSheet(true); await renderHome(); toast('Your plan now fits your answers'); setTimeout(then, 300); // once the page has settled after the sheet
    });
  };
  draw();
}
const renderHome = async () => { if (state.tab === 'today') await renderToday(); };

/* ---------- One small question per visit, once someone has started ---------- */
const ASKS = {
  signin: ['🔑 Keep your plan safe', 'Pick a name and a PIN, so nothing is lost if you change phones.', 'Save my sign-in', () => drawCreateAccount()],
  goal: ['🎯 Add a target to your goal', 'A clear target and a date keep you going.', 'Pick a target', () => goalSheet()],
  focus: ['💪 Any area you want to work on more?', 'We add a little more there and still train your whole body.', 'Pick areas', () => focusSheet()],
};
async function askCard(mood, other) {
  const p = state.profile, d = ymd(); if (!p.wants || noPlan()) return '';
  let v = (await db.get('kv', 'visits').catch(() => null)) || { n: 0 };
  if (v.last !== d) { v = { n: v.n + 1, last: d }; await db.put('kv', v, 'visits'); }
  if (mood.brk || mood.back) return '';
  const asks = (await db.get('kv', 'asks').catch(() => null)) || {}, open = (k) => !(asks[k]?.no >= 2) && !(asks[k]?.until > d), days = state.settings.startDate ? (parseYmd(d) - parseYmd(state.settings.startDate)) / 864e5 : 0;
  const can = {
    signin: async () => v.n >= 2 && account.enabled() && !(await account.get()),
    goal: async () => v.n >= 3 && !isDraft() && !goalsOf(p).length,
    focus: async () => days >= 7 && !isDraft() && !ownCoach() && !p.focus?.length,
  };
  let key = asks.today?.date === d ? asks.today.key : other ? 'remind' : null;
  if (!key) for (const k of Object.keys(ASKS)) if (open(k) && await can[k]()) { key = k; break; }
  if (key && asks.today?.date !== d) await db.put('kv', { ...asks, today: { date: d, key } }, 'asks');
  if (!ASKS[key] || !open(key) || !(await can[key]())) return '';
  const [t, s, b] = ASKS[key];
  return `<div class="note own" id="ask" data-ask="${key}"><b>${t}</b><p class="kv">${s}</p><div class="row"><button class="btn small primary" id="ask-yes">${b}</button><button class="btn small" id="ask-no">Not now</button></div></div>`;
}
function bindAskCard() {
  const box = $('#ask'); if (!box) return; const k = box.dataset.ask;
  $('#ask-yes').addEventListener('click', () => ASKS[k][3]());
  $('#ask-no').addEventListener('click', async () => {
    const asks = (await db.get('kv', 'asks')) || {}; await db.put('kv', { ...asks, [k]: { no: (asks[k]?.no || 0) + 1, until: addDays(ymd(), 7) } }, 'asks');
    box.remove(); toast(`OK. It's in Settings${k === 'signin' ? '' : ', under My plan'}, any time.`);
  });
}

/* ---------- My plan: every answer in one list, each changed on its own ---------- */
async function myPlanSheet() {
  const p = state.profile, goals = goalsOf(p), kinds = goalKinds(p), draft = isDraft(), known = (k) => !draft || p.known?.[k], unset = draft ? 'Asked before your first workout' : 'Not set', gear = gearOf(p.place);
  const place = p.place === 'gym' ? 'Gym' : gear.length ? `Home: ${gear.map((g) => HOME_OPTS.find(([k]) => k === g)?.[1].toLowerCase()).join(', ')}` : 'Home, no equipment';
  const sore = SORE_AT.filter(([k]) => p.injuries?.includes(k)).map(([, l]) => l.toLowerCase()), focus = Object.keys(AREAS).filter((a) => p.focus?.includes(a)), t = state.plan?.targets;
  const rem1 = (await rem.ready().catch(() => false)) && !draft, r = state.settings.remind;
  const rows = [
    ['goal', 'Goal', goals.length ? goals.map(goalText).join(' · ') : kinds.map(goalLabel).join(' + ') || 'Not set'],
    !goals.length && !draft && ['target', 'Target and date', 'Not set'],
    ['days', 'Days a week', p.days],
    p.exp !== 'starting' && ['minutes', 'Minutes per workout', p.minutes],
    ['exp', 'How much you exercise', known('exp') ? EXP.find(([k]) => k === p.exp)?.[1] || 'Not set' : unset],
    ['place', 'Where you train', known('place') ? place : unset],
    ['health', 'Pain, health and age', known('health') ? [sore.length ? `Easy on ${sore.join(', ')}` : 'No sore areas', p.conditions && 'health condition', p.age && `age ${p.age}`].filter(Boolean).join(' · ') : unset],
    ['focus', 'Focus areas', focus.length && focus.length < Object.keys(AREAS).length ? areaNames(focus) : 'Whole body'],
    rem1 && ['remind', 'Workout reminders', r?.on ? rem.text(r) : 'Off'],
    !draft && ['body', 'Calorie guide', t ? `About ${t.kcal.toLocaleString()} kcal a day` : 'Add your height and weight'],
    ['name', 'First name', p.name || 'Not set'],
  ].filter(Boolean);
  sheet(`<div class="sheet-head"><h2>My plan</h2><button class="btn small" data-close>Close</button></div><p class="kv">Tap anything to change it. Your past workouts stay as they are.</p>
    <div class="mp">${rows.map(([k, l, v]) => `<button type="button" data-mp="${k}"><span><b>${l}</b><small>${esc(v)}</small></span><i aria-hidden="true">›</i></button>`).join('')}</div>`);
  const pick = (k, title, opts, note = '') => { subSheet(title, `${note ? `<p class="kv">${note}</p>` : ''}<div class="mp-o">${opts.map(([v, l]) => `<button type="button" class="chip ${known(k) && p[k] === v ? 'on' : ''}" aria-pressed="${known(k) && p[k] === v}" data-pk1="${k}" data-v='${JSON.stringify(v)}'>${esc(l)}</button>`).join('')}</div>`); bindPick($('#sheet-body'), (_, v) => put({ [k]: v })); };
  const EDIT = {
    goal: () => (goals.length ? goalSheet(myPlanSheet) : wantSheet()), target: () => goalSheet(myPlanSheet), focus: () => focusSheet(myPlanSheet), remind: () => remindSheet(myPlanSheet), health: () => healthSheet({ back: myPlanSheet }), body: bodySheet,
    days: () => pick('days', 'Days a week', [2, 3, 4, 5].map((n) => [n, `${n} days`]), 'Be realistic: consistency beats ambition.'), minutes: () => pick('minutes', 'Minutes per workout', [30, 45, 60].map((n) => [n, `${n} minutes`])), exp: () => pick('exp', 'How much do you exercise now?', EXP),
    place: () => { let v = known('place') ? p.place : null; const draw = () => { subSheet('Where you train', `<div class="set-place" id="mp-pl">${placeHtml(v)}</div><p class="err" id="mp-err" role="alert"></p><button class="btn primary wide" id="mp-ok">Save</button>`); bindPlace($('#mp-pl'), () => v, (x) => { v = x; draw(); }, 'home');
      $('#mp-ok').addEventListener('click', async () => { if (!v || v === 'home') { $('#mp-err').textContent = v ? 'Tap what you have at home, or "Nothing".' : 'Tap Gym or Home.'; return; } if (state.settings.homeDay) { state.settings = { ...state.settings, homeDay: null }; await db.put('kv', state.settings, 'settings'); } put(v === p.place ? { place: v } : { place: v, swaps: {} }); }); }; draw(); },
    name: () => { subSheet('First name', `<form class="form" id="mp-n"><label>First name<span class="field"><input name="n" autocomplete="given-name" maxlength="24" value="${esc(p.name || '')}"></span></label><button class="btn primary wide">Save</button></form>`); $('#mp-n').addEventListener('submit', (e) => { e.preventDefault(); put({ name: e.target.n.value.trim() }); }); },
  };
  $('#sheet-body').querySelectorAll('[data-mp]').forEach((b) => b.addEventListener('click', () => EDIT[b.dataset.mp]()));
}
function subSheet(title, html) {
  sheet(`<div class="sheet-head"><h2>${title}</h2><button class="btn small" id="mp-back">Back</button></div>${html}`); $('#mp-back').addEventListener('click', myPlanSheet);
}
// saves one answer and goes back to the list
async function put(patch) {
  const p = state.profile, k = Object.keys(patch)[0], known = p.draft && ['exp', 'place'].includes(k) ? { known: { ...p.known, [k]: 1 } } : {};
  const later = await changePlan({ ...p, ...patch, ...known }); go(state.tab); myPlanSheet(); toast(later && k !== 'name' ? NEXT_TIME : 'Saved');
}
function wantSheet() {
  const on = new Set(goalKinds(state.profile));
  const draw = () => {
    subSheet('Your goal', `<p class="kv">Tap one or more.</p><div class="mp-o">${GOAL_KINDS.map(([v, l]) => `<button type="button" class="chip ${on.has(v) ? 'on' : ''}" aria-pressed="${on.has(v)}" data-want="${v}">${esc(l)}</button>`).join('')}</div><button class="btn primary wide" id="mp-ok" ${on.size ? '' : 'disabled'}>Save</button>`);
    $('#sheet-body').querySelectorAll('[data-want]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.want; on.has(k) ? on.delete(k) : on.add(k); draw(); }));
    $('#mp-ok').addEventListener('click', () => put(wantsOf([...on])));
  };
  draw();
}
// height, weight and sex: only the calorie guide uses them
function bodySheet() {
  const p = state.profile, f = { sex: p.sex, height: p.height, weight: p.weight };
  const draw = () => {
    subSheet('Calorie guide', `<p class="kv">Only used to estimate your daily calories and protein. Your groups never see it.</p><form class="form" id="bdf">${pickRow('Sex, for the estimate', 'sex', [['male', 'Male'], ['female', 'Female']], f.sex)}
      ${heightField({ units: { of: 'height', on: tallUnit(), opts: CM_FT }, name: 'height', label: 'Height', val: f.height, unit: 'cm', min: 120, max: 230, step: 1, lo: 140, hi: 205, start: 170, cls: 'row1' })}
      ${weightField({ units: { of: 'weight', on: unit(), opts: KG_LB }, name: 'weight', label: 'Weight', val: f.weight, unit: 'kg', min: 35, max: 300, step: 0.5, lo: 40, hi: 160, start: 75, cls: 'row1' })}
      <p class="err" id="mp-err" role="alert"></p><button class="btn primary wide">Save</button></form>`);
    const r = $('#bdf'), read = () => { f.height = keep(r.height.value, f.height, shownTall, toCm); f.weight = keep(r.weight.value, f.weight, shown, toKg); };
    bindPick(r, (k, v) => { read(); f[k] = v; draw(); });
    r.querySelectorAll('[data-setu]').forEach((b) => b.addEventListener('click', () => { const { setu, u } = b.dataset; read(); (setu === 'height' ? setTallTo : setUnitTo)(u).catch(() => {}); draw(); }));
    r.addEventListener('submit', async (e) => {
      e.preventDefault(); read(); const m = !f.sex ? 'Tap male or female.' : !f.height ? 'Slide to set your height.' : !f.weight ? 'Slide to set your weight.' : ''; if (m) { $('#mp-err').textContent = m; return; }
      if (!p.weight) await firstWeight(f.weight); put(f);
    });
  };
  draw();
}

// Send everything already on the phone (first time someone turns backup on)
async function backfill() {
  sync.person(state.profile);
  for (const s of await db.all('sessions').catch(() => [])) if (sessionDone(s)) await sync.session(s, PROGRAM?.days[s.day]?.title);
  for (const b of await db.all('body').catch(() => [])) await sync.body(b);
  for (const x of await db.all('kv').catch(() => [])) { if (x?.kind === 'day') await sync.day(x); if (x?.kind === 'week') await sync.week(x); }
}

/* ---------- Sign-in ---------- */
const pinField = (name, label) => `<label>${label}<span class="field"><input class="pinf" name="${name}" type="password" inputmode="none" pattern="[0-9]*" maxlength="6" autocomplete="${name === 'pin' ? 'current-password' : 'new-password'}"></span></label>`;
const newPins = () => `<div class="pin2">${pinField('pin1', 'New 6-digit PIN')}${pinField('pin2', 'PIN again')}</div>${pinPad()}`;
// The first ones anybody would try: 111111, 123456, 121212, 123123, 112233, 789456, 000001 and the like
const easyPin = (p) => /^(\d)\1{5}$|^(\d\d)\2\2$|^(\d{3})\3$|^(\d)\4(\d)\5(\d)\6$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p) || ['123321', '789456', '456789', '147258', '159753', '102030', '000001', '100000', '520520', '696969'].includes(p);
const newPinError = (f) => (!/^\d{6}$/.test(f.pin1.value) ? 'The PIN needs exactly 6 digits.' : f.pin1.value !== f.pin2.value ? 'The two PINs don\'t match.' : easyPin(f.pin1.value) ? 'Pick a less obvious PIN.' : '');
function drawCreateAccount() {
  const html = `<p class="lead">Save your sign-in</p>
    <p class="sub">Pick a name and a 6-digit PIN. Then you can open your plan and history on a new phone, or if this phone's data is cleared.</p>
    <form class="form" id="acf">
      <label>Sign-in name<span class="field"><input name="user" value="${esc((state.profile?.name || '').toLowerCase())}" autocomplete="username" autocapitalize="none" maxlength="24"></span></label>
      <div class="pin2">${pinField('pin1', '6-digit PIN')}${pinField('pin2', 'PIN again')}</div>${pinPad()}
      <label class="check"><input type="checkbox" name="ok"> <span>Back up my plan, workouts, weigh-ins and notes (including my setup answers) to the app's private database, so I can sign in elsewhere. Videos stay on this phone.</span></label>
      <p class="err" id="err" role="alert"></p>
      <div class="row"><button class="btn primary" style="flex:1">Save sign-in</button></div>
    </form>`;
  sheet(`<div class="sheet-head"><h2>Sign-in</h2><button class="btn small" data-close>Close</button></div>${html}`);
  const done = () => { closeSheet(); go(state.tab); };
  $('#acf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, err = $('#err'), user = f.user.value.trim();
    if (!/^[A-Za-z0-9 ._-]{2,24}$/.test(user)) return (err.textContent = 'Use 2 to 24 letters or numbers for the name.');
    const no = newPinError(f); if (no) return (err.textContent = no);
    if (!f.ok.checked) return (err.textContent = 'Please tick the backup box to save a sign-in.');
    err.textContent = 'Saving…';
    try { await account.signup(user, f.pin1.value, sync.myId()); dia.sync().catch(() => {}); done(); } catch (x) { err.textContent = x.message + '.'; }
  });
}
function openSignin(name = '') {
  sheet(`<div class="sheet-head"><h2>Sign in</h2><button class="btn small" data-close>Close</button></div>
    <p class="kv">Your plan, workouts, weigh-ins and notes come back. Videos stay on the phone that recorded them.</p>
    <form class="form" id="sif">
      <label>Sign-in name<span class="field"><input name="user" value="${esc(name)}" autocomplete="username" autocapitalize="none" maxlength="24"></span></label>
      ${pinField('pin', '6-digit PIN')}${pinPad()}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary wide">Sign in</button>
      <button type="button" class="linkish" id="si-forgot">Forgot your PIN?</button>
    </form>`);
  $('#si-forgot').addEventListener('click', () => forgotPin($('#sif').user.value.trim()));
  $('#sif').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, err = $('#err');
    err.textContent = 'Signing in…';
    try { await account.signin(f.user.value, f.pin.value); err.textContent = 'Done. Loading your plan…'; setTimeout(() => location.reload(), 300); }
    catch (x) { err.textContent = x.message + '.'; }
  });
}

// No email or phone number is kept, so a person has to know you: whoever looks after FitBurrow makes a one-time code on their own page
function forgotPin(name) {
  sheet(`<div class="sheet-head"><h2>Forgot your PIN?</h2><button class="btn small" data-close>Close</button></div>
    <p>You need a reset code. Ask the person who runs FitBurrow, or the friend who invited you.</p>
    <form class="form" id="fpf"><label>Sign-in name<span class="field"><input name="user" value="${esc(name)}" autocomplete="username" autocapitalize="none" maxlength="24"></span></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary wide">${navigator.share ? 'Ask for a code' : 'Copy a message to ask'}</button>
      <button type="button" class="btn wide" id="fp-have">I have a code</button></form>
    <p class="kv">Still signed in on another phone? Open Settings there and tap Change PIN. You don't need a code.</p>`);
  const f = $('#fpf'), user = () => f.user.value.trim();
  $('#fp-have').addEventListener('click', () => useCode(user()));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (!user()) return ($('#err').textContent = 'Type your sign-in name first.'); $('#err').textContent = '';
    const text = `Hi! I forgot my FitBurrow PIN. My sign-in name is "${user()}". Can you get me a reset code? (For whoever runs FitBurrow: Settings, Look after FitBurrow, then Forgot PIN next to my name.)`;
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a message'); } catch { $('#err').textContent = text; }
  });
}
function useCode(name) {
  sheet(`<div class="sheet-head"><h2>Choose a new PIN</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="ucf"><label>Sign-in name<span class="field"><input name="user" value="${esc(name)}" autocomplete="username" autocapitalize="none" maxlength="24"></span></label>
      <label>Reset code<span class="field"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="8 digits"></span></label>
      ${newPins()}
      <p class="err" id="err" role="alert"></p><button class="btn primary wide">Save and sign in</button></form>`);
  let busy = false;
  $('#ucf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, err = $('#err'); if (busy) return;
    if (!f.user.value.trim()) return (err.textContent = 'Type your sign-in name first.');
    if (f.code.value.replace(/\D/g, '').length !== 8) return (err.textContent = 'The reset code has 8 digits.');
    const no = newPinError(f); if (no) return (err.textContent = no);
    err.textContent = 'Saving…'; busy = true;
    try { await account.reset(f.user.value, f.code.value, f.pin1.value); err.textContent = 'Done. Loading your plan…'; setTimeout(() => location.reload(), 300); }
    catch (x) { busy = false; err.textContent = x.message + '.'; }
  });
}
function changePin() {
  sheet(`<div class="sheet-head"><h2>Change PIN</h2><button class="btn small" data-close>Close</button></div>
    <p class="kv">You don't need the old one. Other phones will ask you to sign in again.</p>
    <form class="form" id="cpf">${newPins()}<p class="err" id="err" role="alert"></p><button class="btn primary wide">Save new PIN</button></form>`);
  $('#cpf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, err = $('#err'), no = newPinError(f); if (no) return (err.textContent = no);
    err.textContent = 'Saving…';
    try { await account.changePin(f.pin1.value); closeSheet(); toast('Your new PIN is saved'); } catch (x) { err.textContent = x.message + '.'; }
  });
}
// This phone still has the old PIN, so nothing gets backed up until they sign in again
async function staleNote() {
  const a = account.enabled() ? await account.get() : null; if (!a?.stale) return '';
  return '<div class="note own"><b>🔑 Your PIN was changed on another phone</b><p class="kv">Sign in again with the new one, so this phone keeps backing up.</p><div class="row"><button class="btn small primary" id="stale-in">Sign in again</button></div></div>';
}

/* ---------- Settings ---------- */
// The person's own plan, also on a day they switched to home moves
const planLabel = () => (homeToday() ? `${buildPlan(state.profile, { block: blockInfo().block, week: blockInfo().weeks || 0 }).name} (home moves today)` : state.plan.name);
function openSettings() {
  const s = state.settings;
  sheet(`<div class="sheet-head"><h2>Settings</h2><button class="btn small" data-close>Close</button></div>
    <form class="form" id="setf">
      ${weightField({ name: 'startWeight', label: 'Start weight', val: num(s.startWeight), min: 30, max: 350, lo: num(s.startWeight) ? num(s.startWeight) - 15 : 40, hi: num(s.startWeight) ? num(s.startWeight) + 15 : 160, start: num(state.profile?.weight) ?? 75 })}
      <label>Start date<span class="field"><input name="startDate" type="date" value="${esc(s.startDate ?? '')}"></span></label>
      <button class="btn primary wide">Save</button>
    </form>
    ${state.profile ? `<h2>Taking a break</h2><p class="kv">${br.current(state.settings.breaks) ? 'You\'re on a break. Your streak waits for you.' : 'Holiday, sick, or need a rest? Your streak waits for you.'}</p><button class="btn wide" id="set-break">${br.current(state.settings.breaks) ? 'I\'m back' : '☕ Take a break'}</button>` : ''}
    <h2>Your plan</h2>
    ${noPlan() ? '<p class="kv">You don\'t have a workout plan yet.</p>' : ''}
    ${state.profile && !noPlan() ? `<p class="kv">${esc(planLabel())}</p><button class="btn primary wide" id="set-myplan">My plan</button><p class="kv small" style="margin-top:12px">Goal, days, where you train, pain and health, focus areas.</p>
      <label class="check"><input type="checkbox" id="set-own" ${ownCoach() ? 'checked' : ''}> <span>I do my own workouts, or have my own trainer<br><small class="kv">Hides the app's workouts. Log your own workouts and activities, and keep your streak, goal, check-ins and groups.</small></span></label><p class="kv small set-ok" id="own-st" role="status"></p>` : ''}
    ${noPlan() ? '<button class="btn wide" id="set-mk">Make my plan</button>' : ''}
    ${sync.enabled() && state.profile ? `<h2>Coach backup</h2>
      <label class="check"><input type="checkbox" id="syncon" ${state.profile.consentSync ? 'checked' : ''}> <span>Back up my profile, workouts, weigh-ins and notes to my coach's private database</span></label>
      <p class="kv" id="syncst"></p>
      <button class="btn wide" id="watchset">${WATCH}</button>` : ''}
    <h2>Weights</h2>
    <div class="seg" role="radiogroup" aria-label="Show weights in">${[['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${unit() === k}" class="${unit() === k ? 'on' : ''}" data-unit="${k}">${l}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="set-worn" ${s.wornAsk === false ? '' : 'checked'}> <span>Ask if I wore weights<br><small class="kv">Wrist, arm, leg or vest weights, after a workout or activity.</small></span></label>
    <h2>Height and waist</h2>
    <div class="seg" role="radiogroup" aria-label="Show height and waist in">${[['cm', 'Centimetres (cm)'], ['ft', 'Feet and inches']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${tallUnit() === k}" class="${tallUnit() === k ? 'on' : ''}" data-settall="${k}">${l}</button>`).join('')}</div>
    <h2>Distances</h2>
    <div class="seg" role="radiogroup" aria-label="Show distances in">${[['km', 'Kilometres (km)'], ['mi', 'Miles']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${cha.farUnit() === k}" class="${cha.farUnit() === k ? 'on' : ''}" data-setfar="${k}">${l}</button>`).join('')}</div>
    <h2>Rest between sets</h2><p class="kv">A countdown starts when you finish a set, and beeps when it's time to go again. Suggested gives big moves a little longer.</p>
    ${pickField({ name: 'rest', label: 'Rest between sets', val: s.rest ?? 'auto', opts: REST, own: '', attrs: 'id="set-rest"' })}
    ${account.enabled() ? `<h2>Sign-in</h2><p class="kv" id="accst">…</p><div class="row" id="accbtns"></div>` : ''}
    <h2>Your data</h2>
    <p class="kv">Your logs and videos are stored on this phone. ${sync.enabled() ? 'Only what you chose above is backed up. Videos never leave the phone.' : 'Nothing is uploaded.'} You can also save a copy as a file.</p>
    <div class="row"><button class="btn" id="exp">Back up logs</button><label class="btn">Restore<input type="file" id="imp" accept="application/json" hidden></label></div>
    <h2>Look</h2>
    <div class="seg theme" role="radiogroup" aria-label="Theme">${[['auto', 'Automatic'], ['light', '☀️ Day'], ['dark', '🌙 Night']].map(([k, l]) => `<button role="radio" aria-checked="${theme() === k}" class="${theme() === k ? 'on' : ''}" data-theme="${k}">${l}</button>`).join('')}</div>
    <p class="kv">Automatic follows your phone's light or dark setting.</p>
    <div id="set-push"></div>
    ${installHtml()}
    ${sync.enabled() ? '<h2>Your picture</h2><button class="btn wide" id="avset">Change picture</button>' : ''}
    <h2>Privacy</h2>
    <div class="row"><button class="btn" data-privacy>Privacy and safety</button><button class="btn danger" id="delme">Delete my data</button></div>
    ${sync.isOwner() ? '<button class="btn wide" id="set-owner">Look after FitBurrow</button>' : ''}
    ${safe.on() ? '<button class="btn wide" id="set-blocked" style="margin-top:10px">People I blocked</button>' : ''}
    <p class="kv" id="usage"></p><p class="kv">FitBurrow version ${APP_VERSION}</p>`);
  $('#set-blocked')?.addEventListener('click', blockedSheet);
  $('#set-owner')?.addEventListener('click', async () => (await import('./owner.js')).ownerSheet({ sheet, esc, toast }));
  $('#delme').addEventListener('click', deleteEverything); drawPushSettings();
  $('#sheet-body').querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.unit === unit()) return;
    const at = $('#sheet-body').scrollTop; await setUnitTo(b.dataset.unit); go(state.tab); openSettings(); $('#sheet-body').scrollTop = at;
  }));
  $('#sheet-body').querySelectorAll('[data-setfar]').forEach((b) => b.addEventListener('click', async () => {
    await setFarTo(b.dataset.setfar); $('#sheet-body').querySelectorAll('[data-setfar]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    if (state.tab === 'friends') renderFriends();
  }));
  $('#sheet-body').querySelectorAll('[data-settall]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.settall === tallUnit()) return;
    const at = $('#sheet-body').scrollTop; await setTallTo(b.dataset.settall); go(state.tab); openSettings(); $('#sheet-body').scrollTop = at;
  }));
  $('#set-rest').addEventListener('change', async (e) => { state.settings = { ...state.settings, rest: e.target.value }; await db.put('kv', state.settings, 'settings'); if (e.target.value === 'off') rest.stop(); });
  $('#set-worn').addEventListener('change', async (e) => { state.settings = { ...state.settings, wornAsk: e.target.checked }; await db.put('kv', state.settings, 'settings'); if (state.tab === 'today') renderToday(); });
  $('#sheet-body').querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => {
    setTheme(b.dataset.theme); $('#sheet-body').querySelectorAll('[data-theme]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
  }));
  $('#avset')?.addEventListener('click', avatarSheet);
  $('#inst')?.addEventListener('click', async () => { const e = installEvt; installEvt = null; if (!e) return; e.prompt(); await e.userChoice.catch(() => null); closeSheet(true); });
  $('#set-myplan')?.addEventListener('click', myPlanSheet);
  $('#set-mk')?.addEventListener('click', () => { closeSheet(true); go('today'); todayDone?.then(() => $('#mkplan')?.closest('.note').scrollIntoView({ behavior: 'smooth', block: 'center' })); });
  $('#set-break')?.addEventListener('click', async () => { if (!br.current(state.settings.breaks)) return breakSheet(); await endBreak(); closeSheet(true); go('today'); });
  $('#set-own')?.addEventListener('change', async (e) => {
    const on = e.target.checked; await setOwnCoach(on, true); if (state.tab === 'today') renderToday();
    if ($('#own-st')) $('#own-st').textContent = on ? "✓ Saved. Home now shows only your own workouts." : "✓ Saved. The app's workouts are back on Home.";
  });
  if (account.enabled()) (async () => {
    const acc = await account.get(), lb = await db.get('kv', 'lastBackup').catch(() => null), st = $('#accst'), bx = $('#accbtns'); if (!st) return;
    st.textContent = acc?.stale ? 'Your PIN was changed on another phone. Sign in again with the new one, so this phone keeps backing up.' : acc ? `Signed in as ${acc.user}. ${lb ? 'Last backup ' + new Date(lb).toLocaleString() + '.' : 'Not backed up yet.'}` : 'No sign-in yet. Your data is only on this phone.';
    bx.innerHTML = acc?.stale ? '<button class="btn small primary" id="again">Sign in again</button>' : acc ? '<button class="btn small" id="bk">Back up now</button><button class="btn small" id="chpin">Change PIN</button>' : '<button class="btn small primary" id="mk">Create sign-in</button>';
    $('#mk')?.addEventListener('click', () => drawCreateAccount());
    $('#again')?.addEventListener('click', () => openSignin(acc.user)); $('#chpin')?.addEventListener('click', changePin);
    $('#bk')?.addEventListener('click', async () => { st.textContent = 'Backing up…'; try { await account.backup(); st.textContent = `Signed in as ${acc.user}. Backed up just now.`; } catch (x) { st.textContent = x.message + '.'; } });
  })();
  const syncSt = async () => { const el = $('#syncst'); if (!el) return; const n = await sync.pending(), last = await db.get('kv', 'lastSync').catch(() => null);
    el.textContent = !state.profile.consentSync ? 'Off. Nothing is sent.' : n ? `${n} change${n > 1 ? 's' : ''} waiting to send${navigator.onLine ? '' : ' (offline)'}.` : last ? 'Up to date. Last sent ' + new Date(last).toLocaleString() + '.' : 'On.'; };
  syncSt();
  $('#watchset')?.addEventListener('click', () => watchSteps());
  $('#syncon')?.addEventListener('change', async (e) => {
    state.profile = { ...state.profile, consentSync: e.target.checked ? Date.now() : null };
    await db.put('kv', state.profile, 'profile'); sync.setProfile(state.profile);
    if (e.target.checked) { await backfill(); sync.flush(); }
    syncSt();
  });
  navigator.storage?.estimate?.().then((e) => { const u = $('#usage'); if (u) u.textContent = `Using ${r1(e.usage / 1e6)} MB on this phone.`; });
  $('#setf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    state.settings = { ...state.settings, startWeight: toKg(f.startWeight.value), startDate: f.startDate.value };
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
      if (d.profile) { state.profile = d.profile; await db.put('kv', d.profile, 'profile'); PROGRAM = state.plan = makePlan(d.profile); document.body.classList.remove('setup'); }
      closeSheet(); go(state.tab);
    } catch (err) { $('#usage').textContent = 'Could not restore: ' + err.message; }
  });
}

/* ---------- sheet helper ---------- */
let onSheetClose = null;
function sheet(html, onClose) {
  const d = $('#sheet'), box = $('#sheet-body'), name = () => box.querySelector('h2')?.textContent, was = d.open ? name() : null;
  box.innerHTML = html; box.classList.remove('wn-busy'); onSheetClose = onClose || null;
  if (name() !== was) box.scrollTop = 0; // a new sheet starts at its top; the same one redrawn stays where it was
  d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet()));
  chatFit();
  if (!d.open) { d.showModal(); box.focus({ preventScroll: true }); } // not the Close button: iPhone draws a ring around it
}
// Keeps what the sheet shows now, and returns a function that puts it back as it was
function sheetBack() {
  const box = $('#sheet-body'), kept = [...box.childNodes], y = box.scrollTop;
  return () => { box.replaceChildren(...kept); box.scrollTop = y; };
}
// Also covers the Android back button and Esc, which close the sheet without closeSheet().
$('#sheet').addEventListener('close', () => voice.stop());
function closeSheet(silent) {
  const d = $('#sheet'); d.querySelectorAll('video').forEach((v) => v.pause()); $('#big-photo').close();
  voice.stop(); if (d.open) { d.close(); settleBars(); } chatFit();
  if (!silent) onSheetClose?.(); onSheetClose = null;
}
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('click', (e) => { const a = e.target.closest?.('[data-privacy]'); if (a) { e.preventDefault(); openPrivacy(); } });
function openPrivacy() {
  sheet(`<div class="sheet-head"><h2>Privacy and safety</h2><button class="btn small" data-close>Close</button></div>
    <h3>On your phone</h3><p>Your plan, workouts, weigh-ins, worn weights, notes and videos are saved on this phone. Videos never leave it.</p>
    <h3>Backup (only if you tick it)</h3><p>If you turn on backup or create a sign-in, your name, setup answers (including health answers), workouts, weigh-ins, worn weights and notes are copied to a private database run by the person who shared this app with you. They can see that data. Other people who use the app can't. The database is in Sydney, on a hosting service called Supabase, and a copy is put in a private Google Sheet of the same person every night. If your network blocks Supabase, the app reaches it through another service, Netlify. You can turn backup off any time in Settings.</p>
    <h3>Groups</h3><p>A group sees only the display name you pick, which days you trained, the name of any activity you log, high-fives, and Apple Watch steps and finished workouts if you connect it. Never your body weight, measurements, notes or health answers. What you lift is only shared if you tap to tell your groups about a personal best. Each group is separate: members can't see your other groups or who is in them. Your phone's time zone is saved with your groups, so “active today” follows your own clock; the group never sees it. A plan you make, whether you can come, and your answer to the question of the day are seen by that group only; plans are deleted about a week after they happen, answers after about 3 days. If you do a buddy week with someone, your group sees both your steps and the dare; an invite is only seen by the two of you. When you say hi to someone, only they see it. If someone logs nothing for 3 days, the app may quietly ask one person in their group to say hi. If you take a break, only the dates are saved, never why: your groups get a chat message that you're on a break, unless you untick them when you start it, and nobody is asked to check on you. Your picture is seen only by your groups. Any member can share a group's code or invite link, and anyone with it can join, so share it privately. The group owner can remove people.</p><h3>Report and block</h3><p>If you block someone, the two of you stop seeing each other's messages, photos and activity in every group. They aren't told, and you can undo it in Settings. A report goes to the person who runs FitBurrow, not to your group: they see what you reported, with a copy of the photo or video until they decide, and both your names. The report itself is kept as a record. The person you report isn't told who sent it.</p><h3>Photos</h3><p>A photo you share is seen only by the groups you pick, in What's new and in their chat. Delete it in What's new and it goes from the chats too. It's stored privately in the app's database (never public) and deleted after ${mediaDays()} days, or sooner if you delete it.</p><h3>Photo diary</h3><p>Photos you add to your workouts stay until you delete them. They are on this phone and, if you have a sign-in, also in the app's private file storage in Sydney, so you still have them on a new phone. Your groups can't see your diary; they only see a photo you choose to share with them, and that copy is deleted after ${mediaDays()} days. The person who runs the app could open the files, but other people who use it can't. A photo you delete is gone from the safety copies within about 14 nights.</p><h3>Meals and recipes</h3><p>A meal photo is deleted like any other photo, but anyone in that group can save it in the group's Our recipes, with its name and your display name. A recipe is seen only by that group and stays until you, the person who saved it or the group owner takes it out, even if you leave the group. Delete my data removes your recipes.</p><h3>Group chat</h3><p>Each group has its own chat. Messages, photos and 10-second videos are seen only by that group, inside the app. Photos and videos are deleted after ${mediaDays()} days, messages after 30 days, and you can delete your own sooner. Videos are recorded in the app at a small size, so your original files are never uploaded. The app has no save, download or share button for photos and videos, and blocks long-press saving, but a phone can always take a screenshot, so only post what you're happy for your group to see.</p>
    <h3>Notifications (only if you turn them on)</h3><p>Your phone's notification address and time zone are saved with your groups, so we can tell you about new messages, high-fives and hellos. Each one is encrypted on its way through Apple, Google or your browser's maker, so they can't read it. If you set workout reminders, your days, time, breaks and the last day you trained are saved too, so a reminder only comes when it's useful. The start of a message can show on your lock screen; your phone's settings can hide that. Turn them off any time in Settings, and the address is deleted.</p>
    <h3>Voice to text</h3><p>Talking instead of typing is optional. FitBurrow never records or keeps your voice. On Android and computers, your browser turns the sound into words, and may send it to its maker (such as Google for Chrome) to do that. On iPhone, the microphone on your keyboard is Apple's: Settings → General → Keyboard shows whether it works on the phone or uses Apple's servers. Only the words you choose to send or save are kept, like anything you type.</p>
    <h3>Gear</h3><p>Links on the Gear page open the shop's own website. FitBurrow doesn't tell the shop who you are, and doesn't record what you tap or buy. The shop's own privacy rules apply there.</p>
    <h3>Recovery near me</h3><p>FitBurrow doesn't ask for your location or record what you tap. Each button opens a search in Google Maps, which may use your location to find places close to you. Google's own privacy rules apply there.</p>
    <h3>Leaving</h3><p>Leave a group any time in Together → Group settings. To leave the app completely, use Settings → Delete my data. It removes everything about you from the database and this phone straight away. The safety copies we make every night are kept for up to 14 nights, so your data is gone from those after that. Google may keep older versions of the Sheet for longer.</p>
    <h3>Your health</h3><p>FitBurrow gives general fitness guidance, not medical advice. Calorie figures are rough estimates. Check with your doctor before starting, especially if you have a health condition, pain, are pregnant, or haven't exercised in a while. Stop if you feel chest pain, dizziness, or sharp or worsening pain, and get medical help.</p>`);
}
async function deleteEverything() {
  sheet(`<div class="sheet-head"><h2>Delete my data</h2><button class="btn small" data-close>Cancel</button></div>
    <p>This removes you from every friends group, deletes your photos, sign-in and backup, and wipes the app on this phone, including videos. Groups you created are deleted for everyone in them. This can't be undone.</p>
    <p class="err" id="del-err"></p><button type="button" class="btn danger wide hold" id="del-go">Press and hold for 3 seconds to delete everything</button>`);
  bindHold($('#del-go'), 3000, async () => {
    const btn = $('#del-go'); btn.disabled = true; btn.textContent = 'Deleting…';
    const shared = sync.enabled() && (state.settings.remind || state.profile?.consentSync || state.profile?.community || (await account.get()) || (await myGroups()).length);
    if (shared) {
      try { await sync.deleteMe(); }
      catch (er) { $('#del-err').textContent = er.message + '. Nothing was deleted.'; btn.disabled = false; btn.textContent = 'Press and hold for 3 seconds to delete everything'; return; }
    }
    await push.showUnread({}); try { await (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe(); } catch { /* none */ }
    await db.wipe(); await dia.wipe().catch(() => {}); try { localStorage.clear(); } catch { /* none */ }
    location.replace(location.pathname);
  });
}
function toastSheet(title, body, actions) {
  sheet(`<div class="sheet-head"><h2>${esc(title)}</h2></div><p>${body}</p>${actions}`);
}

$('#rec-close').addEventListener('click', closeRecorder);
$('#rec-go').addEventListener('click', toggleRecord);
$('#rec-flip').addEventListener('click', flipCam);
$('#rec-hud').addEventListener('click', () => { rec.hud = !rec.hud; $('#rec').classList.toggle('hud-off', !rec.hud); $('#rec-hud').textContent = rec.hud ? 'Data on' : 'Data off'; });

// iPhone: after a sheet closes over a page that got shorter, the menu can be left floating. A tiny scroll puts it back.
function settleBars() {
  if (!matchMedia('(pointer:coarse)').matches) return;
  setTimeout(() => { if ($('#sheet').open || document.body.classList.contains('kb')) return; const y = scrollY; scrollTo(scrollX, y + 1); scrollTo(scrollX, y); heal(); }, 160);
}

// Typing in the chat: phones lay the keyboard over the page instead of making the page shorter, so the text box at the
// bottom of the sheet ended up behind it. While the keyboard is up, the sheet sits on top of it and only uses the space left.
function chatFit() {
  const d = $('#sheet'), vv = window.visualViewport, el = document.activeElement, list = $('#ch-list'), was = d.classList.contains('typing');
  const up = !!vv && d.open && !!el?.matches?.('#chf input[name=t]') && vv.scale < 1.05 && document.documentElement.clientHeight - vv.height > 120;
  if (!up && !was) return;
  const room = list?.clientHeight || 0, y = list?.scrollTop || 0;
  d.classList.toggle('typing', up);
  if (up) {
    // where the sheet would end without us, compared with where the part you can see ends (iPhone may also have moved the page up)
    const end = d.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(d).marginBottom) || 0);
    d.style.setProperty('--kb-b', Math.max(0, Math.round(end - vv.offsetTop - vv.height)) + 'px'); d.style.setProperty('--kb-h', Math.round(vv.height) + 'px');
    $('#sheet-body').scrollTop = 1e6;
  } else { d.style.removeProperty('--kb-b'); d.style.removeProperty('--kb-h'); }
  if (list) list.scrollTop = y + room - list.clientHeight; // the newest message you were looking at stays in view
}

// iPhone (iOS 26, WebKit bug 297779): after the keyboard closes, the page can stay pushed up by the keyboard's height, and everything
// pinned to the screen goes with it: the menu sat mid-screen and the title was off the top. heal() scrolls a pixel and back, in
// separate frames so that the phone really does it. Until that works, the pinned parts are moved back by the same amount (.adrift).
let healT = 0, watching = false, touching = false;
function drift() {
  const vv = window.visualViewport;
  if (!vv || vv.scale > 1.05 || document.body.classList.contains('kb') || document.documentElement.clientHeight - vv.height > 120) return 0; // zoomed in, or a keyboard is up
  return vv.offsetTop > 2 ? Math.round(vv.offsetTop) : 0;
}
function pin() {
  const d = drift();
  document.body.classList.toggle('adrift', d > 0);
  if (d) document.body.style.setProperty('--drift', d + 'px'); else document.body.style.removeProperty('--drift');
  return d;
}
function heal(n = 0) {
  clearTimeout(healT); watching = true;
  if (!pin()) { if (n > 1) watching = false; else healT = setTimeout(heal, 350, n + 1); return; } // look again: the keyboard takes a moment to slide away
  if (!touching) {
    const by = scrollY > 0 ? -1 : 1;
    scrollBy(0, by); requestAnimationFrame(() => requestAnimationFrame(() => scrollBy(0, -by)));
  }
  if (n < 6) healT = setTimeout(heal, 250 + n * 150, n + 1);
}
{
  const touch = (e) => { touching = e.touches.length > 0; if (!touching && watching && drift()) { clearTimeout(healT); healT = setTimeout(heal, 300); } };
  for (const t of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(t, touch, { passive: true });
  const moved = () => { if (watching) pin(); };
  window.visualViewport?.addEventListener('scroll', moved); window.visualViewport?.addEventListener('resize', moved); window.addEventListener('scroll', moved, { passive: true });
  window.addEventListener('pageshow', () => heal());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heal(); });
}

// iPhone keyboard fix: while typing, hide the tab bar (it would float above the keyboard), and when the
// keyboard closes, nudge the page so iOS puts fixed and sticky bars back where they belong.
{
  const typing = (el) => !!el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not(.pinf),textarea,select');
  let kbT = 0;
  const settle = () => {
    clearTimeout(kbT);
    kbT = setTimeout(() => {
      if (typing(document.activeElement)) return;
      document.body.classList.remove('kb'); chatFit();
      const y = window.scrollY; window.scrollTo(window.scrollX, y + 1); window.scrollTo(window.scrollX, y); heal();
    }, 120);
  };
  document.addEventListener('focusin', (e) => { if (typing(e.target)) { clearTimeout(kbT); document.body.classList.add('kb'); pin(); chatFit(); } });
  document.addEventListener('focusout', (e) => { if (typing(e.target)) settle(); }); // not for buttons: the nudge would stop a scroll that Start has just begun
  window.visualViewport?.addEventListener('resize', () => { chatFit(); if (!typing(document.activeElement)) settle(); });
  window.visualViewport?.addEventListener('scroll', chatFit);
}

boot();
