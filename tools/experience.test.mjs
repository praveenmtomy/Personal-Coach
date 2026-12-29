// node tools/experience.test.mjs : "In between" sits between new and experienced, everywhere the plan uses experience
import assert from 'node:assert/strict';
import { buildPlan, buildQuick, canAddSet, quickFits, META } from '../plan.js';
const base = { age: 30, sex: 'male', height: 178, weight: 78, days: 3, minutes: 45, place: 'gym', injuries: [], conditions: false, goal: 'fitness' };
const total = (d) => d.items.reduce((t, x) => t + x.sets, 0), week = (p) => Object.values(buildPlan(p).days).reduce((t, d) => t + total(d), 0);
let n = 0;
for (const place of ['gym', 'dumbbells', 'bands', 'dumbbells+bands', 'bodyweight']) for (const days of [2, 3, 4, 5]) for (const minutes of [30, 45, 60]) for (const focus of [[], ['arms', 'core']]) {
  const p = { ...base, place, days, minutes, focus }, w = (exp, more) => week({ ...p, exp, ...more }), tag = [place, days, minutes, focus].join(' '); n++;
  assert.ok(w('new') < w('steady') && w('steady') <= w('regular'), tag); // equal only when a short plan has big moves alone
  assert.equal(canAddSet({ ...p, exp: 'steady' }), w('steady') < w('regular'), tag); { const b = buildPlan({ ...p, exp: 'steady' }); assert.equal(/2 on the smaller/.test(b.note), Object.values(b.days).some((d) => d.items.some((x) => x.sets === 2)), tag); }
  assert.equal(w('steady', { extraSet: 1 }), w('regular'), tag); // the check-in closes the gap
  // 45 or over, or a sore area: as gentle as before
  for (const more of [{ age: 50 }, { injuries: ['knee'] }]) assert.deepEqual(buildPlan({ ...p, ...more, exp: 'steady' }), buildPlan({ ...p, ...more, exp: 'new' }), tag);
}
const S = { ...base, goal: 'strength', goals: [{ kind: 'strength', targetText: 'x' }] }, reps = (exp) => buildPlan({ ...S, exp }).days.A.items.filter((x) => x.unit === 'reps').map((x) => x.reps);
reps('steady').forEach((r, i) => assert.ok(r >= reps('regular')[i] && r <= reps('new')[i])); assert.notDeepEqual(reps('steady'), reps('new')); assert.notDeepEqual(reps('steady'), reps('regular'));
const q = (exp) => buildQuick({ ...base, exp }, ['chest', 'arms'], 60, { place: 'gym' }); assert.ok(total(q('new')) <= total(q('steady')) && total(q('steady')) <= total(q('regular')));
assert.equal(quickFits('pike-push-up', { ...base, exp: 'steady' }, 'bodyweight'), true);
for (const [exp, yes] of [['starting', false], ['new', true], ['returning', true], ['steady', true], ['regular', false]]) assert.equal(canAddSet({ ...base, exp }), yes, exp);
assert.equal(canAddSet({ ...base, exp: 'regular', deloadUntil: '2099-01-01' }), false); assert.equal(canAddSet({ ...base, exp: 'steady', extraSet: 1 }), false); assert.equal(canAddSet({ ...base, exp: 'regular', age: 50 }), true);
console.log('experience ok,', n, 'mixes');
