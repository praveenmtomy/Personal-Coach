// node tools/signup.test.mjs : a plan from only a goal, a beginner week per goal, and older profiles unchanged
import assert from 'node:assert/strict';
import { buildPlan, goalKinds, EXERCISES } from '../plan.js';
const base = { draft: true, exp: 'starting', place: 'bodyweight', days: 3, minutes: 30, injuries: [] };
const kinds = ['weight', 'strength', 'fitness', 'move'], P = (...wants) => ({ ...base, wants, goal: { weight: 'fat', move: 'fitness' }[wants[0]] || wants[0] });
const moves = (p, week = 0) => JSON.stringify(buildPlan(p, { week }).days);
assert.equal(new Set(kinds.map((k) => moves(P(k)))).size, 4); // every goal has its own week
assert.notEqual(moves(P('strength', 'move')), moves(P('strength')));
for (const a of kinds) for (const b of kinds) for (const week of [0, 2, 4, 9]) for (const injuries of [[], ['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']]) {
  const plan = buildPlan({ ...P(...new Set([a, b])), injuries }, { week });
  assert.equal(plan.targets, null); assert.ok(Object.keys(plan.days).length >= 3);
  for (const d of Object.values(plan.days)) { assert.equal(d.items[0].id, 'brisk-walk'); assert.ok(d.items.length >= 2, `${a}+${b} ${injuries}`); for (const i of d.items) { assert.ok(EXERCISES[i.id], i.id); if (injuries.includes('knee')) assert.notEqual(i.id, 'step-up'); } assert.equal(new Set(d.items.map((i) => i.id)).size, d.items.length); }
}
// a goal with a target wins over the goals tapped at sign-up
assert.deepEqual(goalKinds({ ...P('weight'), goals: [{ kind: 'move' }] }), ['move']); assert.deepEqual(goalKinds(P('weight', 'move')), ['weight', 'move']);
// people who were already "just starting" keep the same plan whatever their goal
const old = (goal) => { const { draft, ...p } = base; return { ...p, goal, age: 30 }; };
assert.equal(moves(old('strength')), moves(old('fat'))); assert.equal(buildPlan(old('fat')).days.A.items[0].reps, 10);
console.log('signup ok');
