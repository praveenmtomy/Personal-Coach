// node tools/goals.test.mjs : several goals shape one plan, and profiles with one old-style goal keep working
import assert from 'node:assert/strict';
import { buildPlan, goalsOf, goalKinds, restSecs } from '../plan.js';
const base = { age: 35, sex: 'female', height: 168, weight: 80, days: 3, minutes: 45, place: 'gym', exp: 'regular', injuries: [], conditions: false };
const P = (...kinds) => ({ ...base, goal: { weight: 'fat', move: 'fitness' }[kinds[0]] || kinds[0], goals: kinds.map((kind) => ({ kind, ...(kind === 'weight' ? { targetWeight: 72 } : { targetText: 'x' }) })) });
const reps = (p) => buildPlan(p).days.A.items.map((i) => i.reps).join(), T = (p) => buildPlan(p).targets, fin = (p) => buildPlan(p).days.A.finisher;
const both = P('weight', 'strength');
assert.equal(T(both).kcal, T(P('weight')).kcal); assert.equal(T(both).protein, 115); assert.equal(T(both).steps, 9000);
assert.equal(reps(both), reps(P('strength'))); assert.notEqual(reps(both), reps(P('weight'))); assert.equal(restSecs('leg-press', both), 120);
assert.match(fin(both), /Fat-burn/); assert.match(fin(P('strength', 'fitness')), /Conditioning/); assert.match(fin(P('strength', 'move')), /10 min easy walk/); assert.match(fin(P('strength')), /cool down/);
assert.equal(T(P('strength', 'move')).steps, 7000);
// before v75
const old = { ...base, goal: 'fat', target: { kind: 'weight', targetWeight: 72, date: '2027-01-01' }, goalReached: null };
assert.deepEqual(buildPlan(old), buildPlan(P('weight'))); assert.equal(goalsOf(old).length, 1);
assert.equal(goalsOf({ target: { kind: 'move' }, goalReached: '2026-12-01' })[0].reached, '2026-12-01');
assert.deepEqual(goalKinds({ goal: 'fat' }), ['weight']); assert.deepEqual(goalKinds({}), []); assert.deepEqual(goalsOf({ target: null }), []);
console.log('goals ok');
