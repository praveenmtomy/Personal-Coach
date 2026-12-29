// The fun bits: weekly ring, streaks, badges, confetti and a little buzz.
import * as db from './db.js';
import { inWeek } from './breaks.js';

const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const monday = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x); };
const parse = (s) => new Date(s + 'T12:00:00');

// Every day with a finished workout or a logged activity
export async function activeDays(isDone) {
  const set = new Set(), workouts = new Set();
  for (const s of await db.all('sessions').catch(() => [])) if (isDone(s)) { set.add(s.date); workouts.add(s.id); }
  for (const x of await db.all('kv').catch(() => [])) if (x?.kind === 'day' && x.extra?.length) { set.add(x.date); if (x.extra.some((e) => e.pt)) workouts.add('pt:' + x.date); }
  return { days: set, workouts: workouts.size };
}
// breaks: a week with a holiday or sick day in it never ends the streak (it counts if the target was met anyway)
export function stats(days, target, breaks = []) {
  const byWeek = {};
  for (const d of days) { const w = monday(parse(d)); byWeek[w] = (byWeek[w] || 0) + 1; }
  const thisWeek = monday(new Date());
  let streak = 0; const x = parse(thisWeek);
  for (let i = 1; i < 104; i++) { x.setDate(x.getDate() - 7); if ((byWeek[ymd(x)] || 0) >= target) streak++; else if (!inWeek(breaks, ymd(x))) break; }
  const week = byWeek[thisWeek] || 0;
  if (week >= target) streak++;
  const fullWeeks = Object.values(byWeek).filter((n) => n >= target).length;
  return { week, target, streak, fullWeeks, today: days.has(ymd()), last: [...days].filter((d) => d <= ymd()).sort().pop() || '' };
}

export const BADGES = [
  ['first', '🌱', 'First step', 'Finished your first workout', (s) => s.workouts >= 1],
  ['w5', '💪', 'Five down', '5 workouts', (s) => s.workouts >= 5],
  ['w10', '🔟', 'Double digits', '10 workouts', (s) => s.workouts >= 10],
  ['w25', '⭐', 'Regular', '25 workouts', (s) => s.workouts >= 25],
  ['w50', '🏅', 'Fifty', '50 workouts', (s) => s.workouts >= 50],
  ['w100', '🏆', 'Centurion', '100 workouts', (s) => s.workouts >= 100],
  ['week', '✅', 'Full week', 'Hit your weekly target', (s) => s.fullWeeks >= 1],
  ['streak4', '🔥', 'On fire', '4-week streak', (s) => s.streak >= 4],
  ['streak12', '🌋', 'Unstoppable', '12-week streak', (s) => s.streak >= 12],
  ['team', '👏', 'Team player', 'High-fived a friend', (s) => s.cheers >= 1],
  ['buddy', '🐾', 'Buddy up', 'Finished a buddy week', (s) => s.races >= 1],
  ['home', '🏡', 'Home together', 'Both got home in a buddy week', (s) => s.homes >= 1],
  ['cam', '🎥', 'On camera', 'Filmed a set for a form check', (s) => s.videos >= 1],
];
// Returns badges earned for the first time now (and saves them)
export async function checkBadges(s) {
  const have = (await db.get('kv', 'badges').catch(() => null)) || {}, fresh = [];
  for (const [id, , , , test] of BADGES) if (!have[id] && test(s)) { have[id] = ymd(); fresh.push(id); }
  if (fresh.length) await db.put('kv', have, 'badges');
  return { have, fresh };
}
export const badge = (id) => BADGES.find((b) => b[0] === id);

// Ring showing active days this week
export function ring(n, target, size = 92) {
  const r = size / 2 - 8, c = 2 * Math.PI * r, pc = Math.min(1, target ? n / target : 0);
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="9"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--teal)" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pc)}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset .8s ease"/>
    <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" class="ring-t">${n}/${target}</text></svg>`;
}

export function buzz(p = 15) { try { navigator.vibrate?.(p); } catch { /* not on iPhone */ } }

// Small confetti burst; respects "reduce motion"
export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas'), dpr = devicePixelRatio || 1;
  cv.className = 'confetti'; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; document.body.append(cv);
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const cols = ['#13b89b', '#f2a31b', '#e0115f', '#3d7bf2', '#ffffff'];
  const bits = Array.from({ length: 120 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 4,
    s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * cols.length) | 0] }));
  const t0 = performance.now();
  (function f(t) {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) { b.vy += 0.35; b.x += b.vx; b.y += b.vy; b.r += b.vr; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore(); }
    if (t - t0 < 2600) requestAnimationFrame(f); else cv.remove();
  })(t0);
}

// Coloured initials for friends
export function avatar(name, cls = '') {
  const n = String(name || '?').trim(), ini = n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="av ${cls}" style="background:hsl(${h} 55% 42%)">${ini.replace(/[<>&"]/g, '')}</span>`;
}
