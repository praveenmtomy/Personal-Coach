// Checks which areas count as resting: node tools/resting.test.mjs
import assert from 'node:assert';
import { restMap, restingIn, lastDay } from '../resting.js';
const T = '2027-01-01', set = [{ done: true }], s = (date, ids, o = {}) => ({ date, log: Object.fromEntries(ids.map((i) => [i, set])), pain: 0, ...o });
const rest = (ss, rr = []) => restingIn(restMap(ss, rr, T));
assert.deepEqual(rest([]), []); assert.equal(lastDay(restMap([], [], T)), null);
assert.deepEqual(rest([s(T, ['calf-raise'])]), ['calves']);
assert.equal(restMap([s(T, ['calf-raise'])], [], T).calves.ready, '2027-01-03');
assert.deepEqual(rest([s('2026-12-31', ['calf-raise'])]), ['calves']); // over new year
assert.deepEqual(rest([s('2026-12-30', ['calf-raise'])]), []); // the second day after: ready
assert.deepEqual(rest([s('2027-01-02', ['calf-raise'])]), []); // a date ahead (clock changed) is ignored
assert.deepEqual(rest([s(T, ['brisk-walk', 'cat-cow'])]), []); // walks and mobility don't tire a muscle
assert.deepEqual(rest([s(T, ['close-push-up'])]), ['arms']); // helping areas stay ready
assert.deepEqual(rest([{ date: T, log: {}, pain: 0, plan: ['db-curl'] }]), ['arms']); // saved without ticking sets
assert.deepEqual(rest([{ date: T, log: {}, pain: null, plan: ['db-curl'] }]), []); // opened, not done
assert.deepEqual(rest([], [{ date: '2026-12-31', extra: [{ pt: 1, areas: ['back', 'legs'] }, { what: 'Walk', mins: 30 }] }]), ['back', 'legs']);
assert.deepEqual(rest([], [{ date: T, extra: [{ pt: 1, focus: 'Upper body' }] }]), ['chest', 'shoulders', 'arms', 'back']);
const m = restMap([s('2026-12-20', ['db-curl']), s('2026-12-31', ['db-curl'])], [{ date: '2026-12-25', extra: [{ pt: 1, areas: ['arms'] }] }], T); // newest wins, whatever the order
assert.equal(m.arms.last, '2026-12-31');
console.log('resting: all checks passed');
