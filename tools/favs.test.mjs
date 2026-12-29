// Checks favourites: saved from every plan day and quick workout, repeated for people whose health changed: node tools/favs.test.mjs
import assert from 'node:assert/strict';
import { buildPlan, buildQuick, moveMinutes, safeFor, restSecs, EXERCISES } from '../plan.js';
import { makeFav, repeatFav, itemsFromLog, nameFor, sig, byUse } from '../favs.js';
import { AREAS } from '../bodymap.js';
const base = { age: 38, sex: 'female', height: 165, weight: 68, days: 4, minutes: 45, goal: 'fitness' }, A = Object.keys(AREAS); let n = 0;
const all = [];
for (const place of ['gym', 'dumbbells', 'bands', 'dumbbells+bands', 'bodyweight']) for (const exp of ['starting', 'new', 'steady', 'regular']) {
  const p = { ...base, place, exp };
  for (const block of [0, 1, 2]) for (const d of Object.values(buildPlan(p, { block, week: block * 4 }).days)) all.push([p, makeFav({ items: d.items, finisher: d.finisher, place })]);
  for (const mins of [10, 30, 45, 60]) for (const areas of [['legs'], ['chest', 'arms'], A]) all.push([p, makeFav(buildQuick(p, areas, mins, { place }))]);
  all.push([p, makeFav(buildQuick(p, ['legs', 'core'], 10, { place, easy: true }))]);
}
for (const [p, f] of all) {
  const same = repeatFav(p, f); assert.equal(sig(same.items), sig(f.items), 'same workout'); assert.equal(same.why, ''); assert.equal(same.est, Math.max(5, Math.round(f.est / 5) * 5)); assert.ok(f.est >= 5 && f.est <= 75, f.est + ' min'); assert.ok(f.name);
  for (const injuries of [['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']]) {
    const q = repeatFav({ ...p, injuries }, f); n++;
    assert.ok(q.items.every((x) => safeFor(x.id, { ...p, injuries }) && EXERCISES[x.id])); assert.equal(new Set(q.items.map((x) => x.id)).size, q.items.length, 'no repeats');
    if (q.items.some((x) => !f.items.some((y) => y.id === x.id)) || q.items.length < f.items.length) assert.match(q.why, /go easy on you/);
  }
  assert.ok(repeatFav({ ...p, deloadUntil: '2030-01-01' }, f, { today: '2029-01-01' }).items.every((x) => x.sets <= 2));
}
// ten minutes really is ten minutes, with the rest the timer uses
for (const [, f] of all.filter(([, f]) => f.mins === 10 && !f.easy)) { const t = 3 + f.items.reduce((s, x) => s + moveMinutes(x, true), 0); assert.ok(t <= 12, `${t} min`); assert.ok(f.items.length >= 2 || f.areas.length === 1); }
assert.equal(nameFor(['legs', 'glutes']), 'Legs and glutes'); assert.equal(nameFor(A), 'Full body'); assert.equal(nameFor(A, ['Full body']), 'Full body 2'); assert.equal(nameFor(['chest', 'shoulders', 'arms', 'back']), 'Upper body');
const old = itemsFromLog({ plan: ['db-row', 'cat-cow'], log: { 'db-row': [{ done: true, reps: '8' }, { done: true, reps: '8' }, { done: false }], 'brisk-walk': [{ done: true, reps: 15 }] } });
assert.deepEqual(old.map((x) => [x.id, x.sets, x.reps]), [['db-row', 2, 8], ['cat-cow', 2, 10], ['brisk-walk', 1, 15]]);
assert.match(repeatFav(base, all[0][1], { recent: A }).why, /just worked/); assert.deepEqual(byUse([{ used: 1 }, { used: 3 }]).map((x) => x.used), [3, 1]);
console.log(all.length, 'favourites,', n, 'repeats with a sore area: no problems');
console.log([...new Set(all.map(([, f]) => f.name))].join(' | '));
