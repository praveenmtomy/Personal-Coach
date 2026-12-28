// node tools/bests.test.mjs
import assert from 'node:assert/strict';
import { newBests, allBests } from '../bests.js';
import { EXERCISES, META, restSecs, quickDose } from '../plan.js';

const reps = (id) => id === 'plank';
const S = (id, date, log) => ({ id, date, log: Object.fromEntries(Object.entries(log).map(([k, l]) => [k, l.map(([kg, r, done = true]) => ({ kg, reps: r, done }))])) });
const a = S('a', '2026-12-01', { row: [[20, 10], ['22.5', 8]], plank: [['', 30]], press: [['', 10]] });
const beat = S('b', '2026-12-03', { row: [[25, 8]], plank: [[0, 40]], curl: [[10, 10]], press: [[30, 8]] });
assert.deepEqual(newBests(beat, [a, beat], reps).map((b) => [b.id, b.v, b.was]), [['row', 25, 22.5], ['plank', 40, 30]]); // first times don't count
assert.deepEqual(newBests(S('c', '2026-12-03', { row: [[22.5, 12]] }), [a], reps), []); // same weight
assert.deepEqual(newBests(S('c', '2026-12-03', { row: [[60, 8, false]] }), [a], reps), []); // not ticked
assert.deepEqual(newBests(S('c', '2026-12-03', { row: [[60, 0]] }), [a], reps), []); // no reps
assert.deepEqual(newBests(S('c', '2026-12-03', { row: [[24, 8]] }), [a, beat], reps), []); // another workout that day was heavier
assert.equal(newBests(S('c', '2026-12-02', { row: [[24, 8]] }), [a, beat], reps).length, 1); // later workouts don't matter
assert.deepEqual(allBests([beat, a], reps).map((b) => [b.id, b.v]).sort(), [['curl', 10], ['plank', 40], ['press', 30], ['row', 25]]);
assert.deepEqual(allBests([], reps), []);
for (const id of Object.keys(EXERCISES)) { assert.ok(META[id], id); if (!['brisk-walk', 'cat-cow'].includes(id)) assert.ok(quickDose(id).reps, id); assert.ok([60, 90].includes(restSecs(id, { goal: 'fat', exp: 'some' }))); }
assert.equal(restSecs('leg-press', { goal: 'strength', exp: 'regular' }), 120);
console.log('bests ok');
