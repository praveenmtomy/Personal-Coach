// Fitkin phone app extras: Apple Health / Health Connect steps and workouts, push notifications for
// group messages, the Android back button. Only included in the iOS / Android builds; the website
// never loads this file. The screens themselves all come from the web app.
import { SYNC_URL } from '../config.js';
import * as db from '../db.js';
import CFG from './config.js';

const C = window.Capacitor;
const NATIVE = !!C?.isNativePlatform?.();
const platform = NATIVE ? C.getPlatform() : 'web';
const IOS = platform === 'ios';
const HEALTH = IOS ? 'Apple Health' : 'Health Connect';
const PUSH_READY = !!CFG.push?.[platform];
const Health = NATIVE ? C.registerPlugin('Health') : null;
const Push = NATIVE && PUSH_READY ? C.registerPlugin('FirebaseMessaging') : null;
const App = NATIVE ? C.registerPlugin('App') : null;

// Phone-app settings live in localStorage (not the backed-up IndexedDB), because they belong to this phone
const ls = { get: (k) => { try { return localStorage.getItem('native.' + k); } catch { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem('native.' + k); else localStorage.setItem('native.' + k, String(v)); } catch { /* none */ } } };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const deviceId = () => db.get('kv', 'device').catch(() => null);
const post = (body, opts = {}) => fetch(SYNC_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(sel, ms = 6000) { for (let t = 0; t < ms; t += 150) { const el = $(sel); if (el) return el; await sleep(150); } return null; }
const ymd = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

/* ---------- Apple Health / Health Connect ---------- */
const HEALTH_READ = IOS ? ['steps', 'workouts', 'exerciseTime'] : ['steps', 'workouts'];
async function healthAvailable() {
  try { const a = await Health.isAvailable(); return a.available ? '' : (a.reason || `${HEALTH} isn't available on this phone`); } catch (e) { return String(e?.message || e); }
}
async function healthEnable() {
  const why = await healthAvailable();
  if (why) return IOS ? why : `${why}. Install "Health Connect" from the Play Store, then try again.`;
  await Health.requestAuthorization({ read: HEALTH_READ, write: [] });
  ls.set('health', 'on'); ls.set('healthAt', null);
  healthSync(true);
  return '';
}
// The last 7 days: steps, exercise minutes and number of workouts per day. Only those three numbers leave the phone.
async function readDays(days = 7) {
  const end = new Date(), start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (days - 1));
  const out = {};
  for (let i = 0; i < days; i++) { const d = new Date(start); d.setDate(d.getDate() + i); out[ymd(d)] = { steps: 0, exercise_min: 0, workouts: 0 }; }
  const range = { startDate: start.toISOString(), endDate: end.toISOString() }, wmin = {};
  try {
    const { samples } = await Health.queryAggregated({ ...range, dataType: 'steps', bucket: 'day', aggregation: 'sum' });
    for (const s of samples || []) { const k = ymd(s.startDate); if (out[k]) out[k].steps += Math.round(s.value || 0); }
  } catch { /* no permission for steps */ }
  try {
    const { workouts } = await Health.queryWorkouts({ ...range, limit: 200 });
    for (const w of workouts || []) { const k = ymd(w.startDate); if (out[k]) { out[k].workouts++; wmin[k] = (wmin[k] || 0) + (w.duration || 0) / 60; } }
  } catch { /* no permission for workouts */ }
  if (IOS) {
    try {
      const { samples } = await Health.readSamples({ ...range, dataType: 'exerciseTime', limit: 5000 });
      for (const s of samples || []) { const k = ymd(s.startDate); if (out[k]) out[k].exercise_min += s.value || 0; }
    } catch { /* no permission for exercise minutes */ }
  }
  for (const k in out) out[k].exercise_min = Math.round(Math.max(out[k].exercise_min, wmin[k] || 0));
  return out;
}
let healthBusy = false;
async function healthSync(force = false) {
  if (ls.get('health') !== 'on' || healthBusy || !SYNC_URL || !navigator.onLine) return;
  if (!force && Date.now() - Number(ls.get('healthAt') || 0) < 15 * 60e3) return;
  const person = await deviceId(); if (!person) return;
  healthBusy = true;
  try {
    const days = await readDays();
    const rows = Object.entries(days).filter(([, v]) => v.steps || v.exercise_min || v.workouts)
      .map(([date, v]) => ({ type: 'health', row: { person_id: person, date, ...v } }));
    // same record the iPhone Shortcut sends, so History, active days and step challenges just work
    if (rows.length) await post(rows, { mode: 'no-cors' });
    ls.set('healthAt', Date.now());
  } catch { /* try again next time the app opens */ }
  healthBusy = false;
}

/* ---------- Push notifications (group messages, @mentions, high-fives) ---------- */
async function pushRegister(token) {
  const person = await deviceId(); if (!person || !token) return;
  const j = await (await post({ action: 'push_register', person_id: person, token, platform })).json();
  if (!j.ok) throw new Error(j.error || 'Could not turn on notifications');
  ls.set('pushToken', token); ls.set('pushAt', Date.now());
}
async function pushEnable() {
  if (!Push) return 'Notifications are switched on in the next version of the app.';
  const p = await Push.requestPermissions();
  if (p.receive !== 'granted') return IOS ? 'Notifications are off for Fitkin. Turn them on in the iPhone Settings app → Fitkin → Notifications.' : 'Notifications are off for Fitkin. Turn them on in Android Settings → Apps → Fitkin → Notifications.';
  const { token } = await Push.getToken();
  await pushRegister(token);
  ls.set('push', 'on');
  return '';
}
async function pushDisable() {
  ls.set('push', 'off');
  const token = ls.get('pushToken'), person = await deviceId();
  if (token && person) post({ action: 'push_unregister', person_id: person, token, platform }).catch(() => {});
  ls.set('pushToken', null);
  try { await Push?.deleteToken(); } catch { /* none */ }
}
async function openGroupChat(gid) {
  if (!gid) return;
  $('.tabs button[data-tab="friends"]')?.click();
  const chip = await waitFor(`[data-g="${CSS.escape(gid)}"]`); if (!chip) return;
  if (!chip.classList.contains('on')) { chip.click(); await sleep(400); }
  (await waitFor('#g-chat'))?.click();
}
function pushListen() {
  if (!Push) return;
  if (!IOS) Push.createChannel({ id: 'chat', name: 'Group messages', description: 'New messages, @mentions and high-fives in your groups', importance: 4 }).catch(() => {});
  Push.addListener('tokenReceived', ({ token }) => { if (ls.get('push') === 'on' && token !== ls.get('pushToken')) pushRegister(token).catch(() => {}); });
  Push.addListener('notificationActionPerformed', ({ notification }) => openGroupChat(notification?.data?.group));
}
async function pushRefresh() {
  // keep this phone's address fresh on the server (once a day)
  if (!Push || ls.get('push') !== 'on' || Date.now() - Number(ls.get('pushAt') || 0) < 864e5) return;
  try { const { token } = await Push.getToken(); await pushRegister(token); } catch { /* next time */ }
}

/* ---------- Sheet: "Phone app" settings, and a one-time welcome ---------- */
function showSheet(html) {
  const d = $('#sheet'); $('#sheet-body').innerHTML = html;
  d.querySelectorAll('[data-nclose]').forEach((b) => b.addEventListener('click', () => d.close()));
  if (!d.open) d.showModal();
}
async function phoneSheet(welcome = false) {
  const healthOn = ls.get('health') === 'on', pushOn = ls.get('push') === 'on';
  showSheet(`<div class="sheet-head"><h2>${welcome ? 'Welcome to the app' : 'Phone app'}</h2><button class="btn small" data-nclose>${welcome ? 'Later' : 'Close'}</button></div>
    ${welcome ? `<p>${Push ? 'Two things' : 'Something'} the app can do that the website couldn't.</p>` : ''}
    <h2>Steps and workouts</h2>
    <label class="check"><input type="checkbox" id="n-health" ${welcome || healthOn ? 'checked' : ''}> <span>Read my steps and workouts from ${HEALTH}<br><small class="kv">Your daily steps, exercise minutes and number of workouts are sent to Fitkin, so your groups see your active days and step challenges count. Nothing else is read, and nothing is written to ${HEALTH}.</small></span></label>
    <p class="kv" id="n-hst"></p>
    ${Push ? `<h2>Notifications</h2>
    <label class="check"><input type="checkbox" id="n-push" ${welcome || pushOn ? 'checked' : ''}> <span>Tell me about new group messages, @mentions and high-fives<br><small class="kv">The notification shows the group, who wrote, and the start of the message.</small></span></label>
    <p class="kv" id="n-pst"></p>` : ''}
    ${welcome ? '<button class="btn primary wide" id="n-go">Continue</button>' : ''}`);
  const apply = async (which) => {
    const box = $('#n-' + which), st = $('#n-' + (which === 'health' ? 'hst' : 'pst'));
    if (!box) return true;
    const wanted = box.checked;
    st.textContent = '';
    try {
      if (which === 'health') {
        if (box.checked) { const err = await healthEnable(); if (err) { box.checked = false; st.textContent = err; } else st.textContent = 'On. Your numbers show in History within a few minutes.'; }
        else { ls.set('health', 'off'); st.textContent = `Off. To remove Fitkin's access completely, use ${IOS ? 'the Health app → Sharing → Apps → Fitkin' : 'Health Connect → App permissions → Fitkin'}.`; }
      } else if (box.checked) { const err = await pushEnable(); if (err) { box.checked = false; st.textContent = err; } else st.textContent = 'On.'; }
      else { await pushDisable(); st.textContent = 'Off.'; }
    } catch (e) { box.checked = false; st.textContent = String(e?.message || e); }
    return box.checked === wanted;
  };
  if (welcome) {
    $('#n-go').addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'One moment…';
      const ok = (await apply('health')) & (await apply('push'));
      if (!ok) { e.target.disabled = false; e.target.textContent = 'Done'; e.target.onclick = () => $('#sheet').close(); } else $('#sheet').close();
    });
  } else {
    $('#n-health').addEventListener('change', () => apply('health'));
    $('#n-push')?.addEventListener('change', () => apply('push'));
  }
}
async function maybeWelcome() {
  if (ls.get('welcomed')) return;
  for (;;) {
    const profile = await db.get('kv', 'profile').catch(() => null), dev = await deviceId();
    if (profile && dev && !$('#sheet')?.open) break;
    await sleep(15000);
  }
  ls.set('welcomed', Date.now());
  phoneSheet(true);
}

/* ---------- Hooks into the web app's screens ---------- */
function hookScreens() {
  // "Connect Apple Watch" (an iPhone Shortcut on the website) becomes the phone app's own health + notifications sheet
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#watchset, #gs-watch')) return;
    e.preventDefault(); e.stopImmediatePropagation(); phoneSheet(false);
  }, true);
  const relabel = () => {
    const a = $('#watchset'); if (a && a.dataset.n !== '1') { a.dataset.n = '1'; a.textContent = `${HEALTH} and notifications`; }
    const b = $('#gs-watch'); if (b && b.dataset.n !== '1') { b.dataset.n = '1'; b.textContent = `⌚ Steps from ${HEALTH}`; }
  };
  new MutationObserver(relabel).observe(document.body, { childList: true, subtree: true });
  // Android back button: close a sheet, then go Home, then leave the app in the background
  App.addListener('backButton', () => {
    const d = $('#sheet');
    if (d?.open) { d.dispatchEvent(new MouseEvent('click', { bubbles: true })); if (d.open) d.close(); return; }
    if (!/^#today/.test(location.hash) && location.hash) { $('.tabs button[data-tab="today"]')?.click(); return; }
    App.minimizeApp();
  });
  App.addListener('resume', () => { healthSync(); pushRefresh(); });
}

if (NATIVE) {
  hookScreens();
  pushListen();
  setTimeout(() => { healthSync(); pushRefresh(); maybeWelcome(); }, 2500);
}
