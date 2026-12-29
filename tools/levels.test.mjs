// node tools/levels.test.mjs : harder and easier over every kind of plan, and the weight rules
import assert from 'node:assert/strict';
import { buildPlan, buildQuick, quickFits, EXERCISES } from '../plan.js';
import { withLevel, levelCap, levelKg, levelChanges } from '../levels.js';
const base = { age: 38, sex: 'female', height: 165, weight: 68, goal: 'fitness', conditions: false };
const total = (d) => d.items.reduce((t, x) => t + x.sets * x.reps, 0), ids = (d) => d.items.map((x) => x.id);
let n = 0, noExtra = 0;
for (const place of ['gym', 'dumbbells', 'bands', 'dumbbells+bands', 'bodyweight']) for (const exp of ['starting', 'new', 'steady', 'regular']) for (const days of [2, 3, 4, 5]) for (const minutes of [30, 45, 60])
  for (const injuries of [[], ['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']]) for (const focus of [[], ['arms', 'calves']]) for (const block of [0, 1, 2]) for (const kg of [false, true]) {
    const p = { ...base, place, exp, days, minutes, injuries, focus }, hasKg = (id) => kg && !['Bodyweight'].includes(id) && /db-|press|row|leg|goblet/.test(id), cap = levelCap(p).max;
    for (const day of Object.values(buildPlan(p, { block, week: block * 4 }).days)) {
      const frozen = JSON.stringify(day), at = (l) => withLevel(day, p, l, { hasKg }), tag = [place, exp, days, minutes, injuries, focus, block, kg, ids(day)].join(' '); n++;
      assert.equal(at(0), day);
      for (const l of [1, 2, -1, -2]) {
        if (l > cap) continue;
        const d = at(l), c = levelChanges(day.items, d.items, (x) => (hasKg(x.id) && x.lvl ? Math.sign(x.lvl) : 0));
        assert.ok(Object.values(c).some((x) => x.length), 'does something: ' + l + ' ' + tag);
        assert.equal(new Set(ids(d)).size, d.items.length, 'no repeats ' + tag); assert.ok(d.items.length >= Math.min(2, day.items.length), tag);
        assert.ok(d.items.every((x) => EXERCISES[x.id] && x.sets >= 1 && x.sets <= Math.max(4, day.items.find((y) => y.id === x.id)?.sets || 0) && x.reps >= 3), tag);
        if (l > 0) assert.ok(total(d) >= total(day), tag); else assert.ok(total(d) <= total(day), tag);
        if (l === 1) assert.equal(d.items.length, day.items.length);
        if (l === 2) { const x = d.items.filter((y) => y.extra); if (!x.length) noExtra++; x.forEach((y) => assert.ok(quickFits(y.id, p, place), tag)); }
      }
      assert.equal(JSON.stringify(day), frozen, 'the plan itself is untouched');
    }
  }
// moves already started stay, also an added one after going back
const p = { ...base, place: 'gym', exp: 'regular', days: 3, minutes: 45, injuries: [] }, day = buildPlan(p).days.A, two = withLevel(day, p, 2), first = day.items[0], added = two.items.at(-1);
assert.ok(added.extra); assert.equal(withLevel(day, p, 1, { hold: { [first.id]: first } }).items[0].sets, first.sets);
assert.equal(withLevel(day, p, 0, { hold: { [added.id]: added } }).items.at(-1).id, added.id);
assert.equal(withLevel(day, p, 2, { hold: { [added.id]: added } }).items.filter((x) => x.id === added.id).length, 1);
assert.ok(withLevel(day, p, -2, { hold: Object.fromEntries(day.items.map((x) => [x.id, x])) }).items.length === day.items.length);
// a quick workout never gets harder on areas that need a rest
const q = { ...buildQuick(p, ['legs', 'chest'], 45, { light: ['legs'] }), rest: ['legs', 'glutes'] };
const hq = withLevel(q, p, 1, { light: q.rest }); for (const x of hq.items) if (/squat|leg|step|lunge|bridge|hinge/.test(x.id)) assert.equal(x.sets, q.items.find((y) => y.id === x.id).sets);
// limits
assert.equal(levelCap(p, { pain: 5 }).max, 0); assert.equal(levelCap({ ...p, deloadUntil: '2027-01-05' }, { today: '2026-12-29' }).max, 0);
assert.equal(levelCap({ ...p, injuries: ['back'] }).max, 1); assert.equal(levelCap({ ...p, conditions: true }).max, 1); assert.equal(levelCap({ ...p, exp: 'starting' }).max, 1); assert.equal(levelCap(p).max, 2);
// weights: last time 20, one step is 2.5
const step = (k, d) => Math.max(0, k + d * 2.5), w = (auto, was, now) => levelKg({ auto, top: 20, was, now, step });
assert.equal(w(20, 0, 1), 22.5); assert.equal(w(22.5, 0, 1), 25); assert.equal(w(17.5, 0, 1), 20); // same, clean, felt heavy
assert.equal(w(22.5, 1, 1), 22.5); assert.equal(w(20, 1, 1), 20);  // harder every time: no extra step on top
assert.equal(w(22.5, 0, -1), 17.5); assert.equal(w(20, 0, -1), 17.5); assert.equal(w(22.5, -1, -1), 22.5);
assert.equal(w(20, -1, 0), 22.5); assert.equal(w(22.5, -1, 0), 22.5); // back up after an easy day, one step only
assert.equal(w(20, 1, 0), 17.5); assert.equal(w(22.5, 1, 0), 20); assert.equal(levelKg({ auto: 1, top: 1, was: 0, now: -1, step }), 0);
console.log('levels ok,', n, 'days checked,', noExtra, 'with no spare move to add');
