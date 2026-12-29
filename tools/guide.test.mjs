// Checks the warm-up and cool-down for every plan and for quick workouts: node tools/guide.test.mjs
import { existsSync } from 'node:fs';
import { buildPlan, buildQuick, worked, META } from '../plan.js';
import { guideSteps, guideSecs, WARM, COOL } from '../guide.js';
import { AREAS } from '../bodymap.js';
const bad = {}, fail = (k, x) => (bad[k] ??= []).push(x), used = new Set(), range = {}; let n = 0;
const here = (f) => existsSync(new URL('../demos/' + f + '.svg', import.meta.url));
function check(day, o, tag) {
  for (const kind of ['warm', 'cool']) {
    const st = guideSteps(kind, day.items, o), t = guideSecs(st), k = `${kind}${o.short ? ' short' : ''}`; n++; st.forEach((s) => used.add(s.id));
    range[k] = [Math.min(range[k]?.[0] ?? 999, t), Math.max(range[k]?.[1] ?? 0, t)];
    if (st.length < (o.short ? (kind === 'warm' ? 3 : 2) : 4)) fail('few steps', tag + ' ' + kind + ' ' + st.map((s) => s.id));
    if (t > (kind === 'warm' ? (o.short ? 150 : 300) : o.short ? 100 : 200)) fail('too long', tag + ' ' + t);
    if (new Set(st.map((s) => s.id)).size !== st.length) fail('repeat', tag);
    if (st.some((s) => s.hard?.some((h) => o.injuries.includes(h)))) fail('hard on a sore area', tag);
    if (st.some((s) => !here(s.id))) fail('no demo', tag);
    if (kind === 'warm' && st.slice(1).some((s) => day.items.some((x) => x.id === s.id))) fail('same move as the workout', tag);
    const sets = {}; day.items.forEach((x) => worked(x.id)[0].forEach((a) => { sets[a] = (sets[a] || 0) + x.sets; }));
    const top = Object.keys(sets).sort((a, b) => sets[b] - sets[a])[0], from = Object.entries(kind === 'warm' ? WARM : COOL);
    const can = from.some(([id, s]) => s.areas.includes(top) && !s.hard.some((h) => o.injuries.includes(h)) && !(kind === 'warm' && day.items.some((x) => x.id === id)));
    if (top && can && !st.some((s) => s.areas?.includes(top))) fail('main area left out', `${tag} ${kind} ${top}: ${st.map((s) => s.id)}`);
  }
}
const base = { age: 38, sex: 'female', height: 165, weight: 68, goal: 'fitness' }, sore = [[], ['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']];
for (const place of ['gym', 'dumbbells', 'bands', 'dumbbells+bands', 'bodyweight']) for (const exp of ['starting', 'new', 'regular']) for (const injuries of sore) {
  for (const days of [2, 3, 4, 5]) for (const minutes of [30, 45, 60]) for (const block of [0, 1, 2]) for (const focus of [[], ['arms'], ['calves', 'core']]) {
    const p = { ...base, place, exp, injuries, days, minutes, focus };
    for (const [k, d] of Object.entries(buildPlan(p, { block, week: block * 2 }).days)) check(d, { place, injuries, short: exp === 'starting', cardio: d.cardio }, `${place} ${exp} ${injuries} ${days} ${minutes} ${block} ${k}`);
  }
  for (const mins of [10, 30, 45, 60]) for (const a of [...Object.keys(AREAS).map((x) => [x]), ['legs', 'glutes'], ['chest', 'arms'], Object.keys(AREAS)]) {
    const q = buildQuick({ ...base, place, exp, injuries }, a, mins, { place }); if (/stretch|warm/i.test(q.finisher)) fail('old text', q.finisher);
    check(q, { place, injuries, short: exp === 'starting' || mins <= 10 }, `quick ${place} ${exp} ${injuries} ${a} ${mins}`);
  }
}
for (const id of [...Object.keys(WARM), ...Object.keys(COOL)]) if (!used.has(id)) fail('never used', id);
if (process.argv.includes('-v')) for (const [k, d] of Object.entries(buildPlan({ ...base, place: 'gym', exp: 'regular', days: 5, minutes: 45 }).days)) console.log(k, d.items.map((x) => x.id).join(', '), '\n  warm:', guideSteps('warm', d.items, { place: 'gym', cardio: d.cardio }).map((s) => s.name).join(', '), '\n  cool:', guideSteps('cool', d.items, { cardio: d.cardio }).map((s) => s.name).join(', '));
console.log(n, 'checked, seconds', range, Object.keys(bad).length ? 'PROBLEMS' : 'no problems', Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, [v.length, ...v.slice(0, 4)]])));
process.exit(Object.keys(bad).length ? 1 : 0);
