// Workout reminders: a phone notification on the days and at the time each person picks (settings.remind = {on, days, time}).
// The Google script sends them, so they come even when the app is closed. What the reminder says about today's workout
// stays on the phone (kv remindInfo, read by sw.js).
import * as db from './db.js';
import * as sync from './sync.js';
import * as push from './push.js';

const get = (k) => db.get('kv', k).catch(() => null);
export const WEEK = [1, 2, 3, 4, 5, 6, 0]; // weekday numbers as in Date, shown from Monday
export const dayName = (n, weekday = 'short') => new Date(2024, 0, 7 + n).toLocaleDateString(undefined, { weekday });
export const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export function text({ days, time }) {
  const l = WEEK.filter((d) => days.includes(d)).map((d) => dayName(d)), [h, m] = time.split(':').map(Number);
  const at = new Date(2024, 0, 7, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${l.length === 7 ? 'Every day' : l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]} at ${at}`;
}
// "today", "tomorrow" or the weekday of the next reminder, so a wrong day is noticed before saving (easy just after midnight)
export function next({ days, time }, now = new Date()) {
  const [h, m] = time.split(':').map(Number);
  for (let i = 0; i < 8; i++) { const d = new Date(now); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0); if (d > now && days.includes(d.getDay())) return `${i === 0 ? 'today' : i === 1 ? 'tomorrow' : i === 7 ? 'a week from today' : 'on ' + dayName(d.getDay(), 'long')}`; }
  return '';
}
// Can this phone get reminders? The script says so once it has been updated; until then the app doesn't offer them.
export const ready = async () => push.supported() && !!(await get('pushKey')) && !!(await get('remindOk'));
// Reminders are on here only if this phone also gets notifications (settings can come from another phone)
export const isOn = async (s) => !!s?.remind?.on && (await push.isLive());

// Takes the choice to the script whenever something it needs has changed: days, time, time zone, the last day a workout
// was finished (no reminder after that) and breaks. Offline it simply tries again next time.
let busy = null;
export async function send(settings, must) {
  if (busy) await busy.catch(() => {});
  const r = settings?.remind; if (!r || !sync.enabled() || !sync.myId() || (r.on && !(await push.isLive()))) return;
  const want = r.on ? { days: r.days, at: mins(r.time), tz: push.zone(), done: (await get('remindInfo'))?.done || '', breaks: settings.breaks || [] } : { off: true };
  const key = JSON.stringify([sync.myId(), want]); if (!must && (key === (await get('remindSent')) || !navigator.onLine)) return;
  busy = (async () => { await sync.remindSet(want); await db.put('kv', key, 'remindSent'); })();
  try { await busy; } catch (e) { if (must) throw e; } finally { busy = null; }
}
// plan: what the reminder says on each of the next days, {day: text}. other = for days that aren't in it.
export async function keepInfo(plan, other) {
  const ss = await db.all('sessions').catch(() => []), kv = await db.all('kv').catch(() => []);
  const done = [...ss.filter((s) => s.pain != null).map((s) => s.date), ...kv.filter((x) => x?.kind === 'day' && x.extra?.some((e) => e.pt)).map((x) => x.date)].sort().pop() || '';
  const v = { days: plan, other, done };
  if (JSON.stringify(v) !== JSON.stringify(await get('remindInfo'))) await db.put('kv', v, 'remindInfo');
}
