// The last 12 months in numbers. Pure functions: no screen code, no storage. Everything stays on the phone.
import { AREAS, QUICK_AREAS } from './bodymap.js';
import { worked } from './plan.js';

const DAY = 864e5, iso = (t) => new Date(t).toISOString().slice(0, 10), ms = (s) => Date.parse(s + 'T00:00:00Z');
export const shift = (d, n) => iso(ms(d) + n * DAY);
const between = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const KEYS = Object.keys(AREAS);
// Areas of a workout someone logged themselves. Before v47 it only had a focus word, such as "Upper body" or "Legs".
export const areasIn = (e) => e.areas || QUICK_AREAS[e.focus] || KEYS.filter((a) => AREAS[a] === e.focus);
const didSet = (t) => t.done || t.kg || t.reps;
// The moves done in a session. Someone who saved it without ticking any set most likely did what was planned (saved since v47).
function movesDone(s) {
  const ticked = Object.keys(s.log || {}).filter((id) => s.log[id].some(didSet));
  return ticked.length ? ticked : s.pain != null ? s.plan || [] : [];
}

// One entry per workout day: { date: { main:Set, help:Set, moves:{area:Set(ids)} } }.
// Walks and sport are active days, but they don't colour the body: that is for muscle work only.
export function trainingDays(sessions, dayRecords) {
  const out = {};
  const at = (d) => (out[d] ??= { main: new Set(), help: new Set(), moves: {} });
  for (const s of sessions) for (const id of movesDone(s)) {
    const [m, h] = worked(id); if (!m.length || id === 'brisk-walk') continue;
    const d = at(s.date);
    m.forEach((a) => { d.main.add(a); (d.moves[a] ??= new Set()).add(id); }); h.forEach((a) => d.help.add(a));
  }
  for (const r of dayRecords) for (const e of r.extra || []) {
    areasIn(e).forEach((a) => at(r.date).main.add(a));
  }
  return out;
}

// times a week for each area between two dates; helping counts as half
function perWeek(days, from, to) {
  const weeks = Math.max(1, (between(from, to) + 1) / 7), o = Object.fromEntries(KEYS.map((a) => [a, { main: 0, help: 0, week: 0 }]));
  let n = 0;
  for (const [d, x] of Object.entries(days)) {
    if (d < from || d > to) continue; n++;
    for (const a of KEYS) if (x.main.has(a)) o[a].main++; else if (x.help.has(a)) o[a].help++;
  }
  for (const a of KEYS) o[a].week = (o[a].main + o[a].help / 2) / weeks;
  return { areas: o, workouts: n, weeks };
}
export const AIM = 2; // times a week for each area (WHO: muscle work for the major muscle groups on 2 or more days a week)
export const level = (w) => (w >= AIM * 0.85 ? 3 : w >= 1 ? 2 : w > 0 ? 1 : 0);

// sore spots from setup: never suggest extra work there
export const SORE = { back: ['back'], knee: ['legs', 'calves'], shoulder: ['shoulders'] };

export function yearSummary({ sessions, dayRecords, injuries = [], today }) {
  const days = trainingDays(sessions, dayRecords), dates = Object.keys(days).filter((d) => d <= today).sort();
  const yearAgo = shift(today, -364), first = dates[0];
  if (!first) return { workouts: 0, weeksIn: 0, days };
  const from = first > yearAgo ? first : yearAgo, all = perWeek(days, from, today);
  const from8 = shift(today, -55) > from ? shift(today, -55) : from, from4 = shift(today, -27) > from ? shift(today, -27) : from;
  const last8 = perWeek(days, from8, today), last4 = perWeek(days, from4, today);
  const weeksIn = Math.floor((between(first, today) + 1) / 7);
  const sore = new Set(injuries.flatMap((i) => SORE[i] || []));
  const order = [...KEYS].sort((a, b) => all.areas[b].week - all.areas[a].week);
  const out = { from, first, days, order, sore, weeksIn, workouts: all.workouts, areas: all.areas, recent: last4.areas, fullYear: first <= yearAgo };
  // a projection needs 4 weeks of history and some training in the last 4 weeks
  out.stopped = weeksIn >= 4 && last4.workouts === 0;
  if (weeksIn >= 4 && !out.stopped) {
    const rate = last8.workouts / last8.weeks;
    out.projection = { rate, workouts: Math.round(rate * 12), until: shift(today, 84),
      onTrack: KEYS.filter((a) => last8.areas[a].week >= AIM * 0.85), low: KEYS.filter((a) => last8.areas[a].week < AIM * 0.85) };
    out.focus = KEYS.filter((a) => !sore.has(a) && last4.areas[a].week < AIM * 0.85)
      .sort((a, b) => last4.areas[a].week - last4.areas[b].week || last4.areas[a].main - last4.areas[b].main).slice(0, 2);
  }
  return out;
}

export function areaMonths(days, area, today) { // last 12 calendar months, oldest first
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const k = new Date(Date.UTC(y, m - 12 + i, 1)).toISOString().slice(0, 7);
    return { month: k, n: Object.entries(days).filter(([d, x]) => d.startsWith(k) && x.main.has(area)).length };
  });
}

// One weight for every 2 weeks: the average of that fortnight's weigh-ins (a single morning can be a kilo out).
// Fortnights are counted from the first weigh-in ever, so past points never move.
export function fortnights(body, today) {
  const rows = body.filter((b) => b.weight != null && b.date <= today).sort((a, b) => a.date.localeCompare(b.date)), out = {};
  for (const r of rows) (out[Math.floor(between(rows[0].date, r.date) / 14)] ??= []).push(r);
  return Object.values(out).map((l) => ({ date: l.at(-1).date, kg: Math.round(l.reduce((t, r) => t + r.weight, 0) / l.length * 1000) / 1000 })) // fine enough for pounds to come back exactly
    .filter((p) => p.date > shift(today, -365));
}
export const weighInDue = (points, today) => !points.length || between(points.at(-1).date, today) >= 14;
// Where weight could be in 12 weeks: between half and all of the recent pace, because weight change slows down.
// Only for people whose goal is weight, with 4 points in the last 10 weeks and a recent one. Never past their own target.
export function weightProjection(points, target, today) {
  const l = points.filter((p) => between(p.date, today) < 70).map((p) => ({ x: between(today, p.date) / 7, kg: p.kg }));
  if (!target || l.length < 4 || l.at(-1).x < -3) return null;
  const now = l.at(-1).kg; if (now <= target) return { reached: true, now };
  const mx = l.reduce((t, p) => t + p.x, 0) / l.length, my = l.reduce((t, p) => t + p.kg, 0) / l.length;
  const slope = l.reduce((t, p) => t + (p.x - mx) * (p.kg - my), 0) / l.reduce((t, p) => t + (p.x - mx) ** 2, 0); // kg a week
  const pace = Math.max(slope, -now * 0.01); // never faster than 1% a week
  if (pace > 0.05) return { up: true, now };
  if (pace > -0.05) return { flat: true, now };
  const at = (k) => Math.max(target, Math.round((now + pace * 12 * k) * 2) / 2);
  return { now, low: at(1), high: at(0.5) };
}
