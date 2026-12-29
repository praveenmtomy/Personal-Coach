// node tools/place.test.mjs : several kinds of home gear give one plan that uses all of it, and nothing they don't have
import assert from 'node:assert/strict';
import { buildPlan, buildQuick, gearOf, tapPlace, META } from '../plan.js';
import { AREAS } from '../bodymap.js';
const D = 'Dumbbell or kettlebell', B = 'Resistance band', W = 'Bodyweight', both = 'dumbbells+bands';
const OK = { dumbbells: [D, W], bands: [B, W], [both]: [D, B, W], bodyweight: [W] };
const base = { age: 35, sex: 'female', height: 168, weight: 80, conditions: false };
let n = 0;
for (const place of Object.keys(OK)) for (const days of [2, 3, 4, 5]) for (const minutes of [30, 45, 60]) for (const exp of ['new', 'steady', 'regular'])
  for (const injuries of [[], ['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']]) for (const focus of [[], ['arms'], ['back', 'glutes'], ['shoulders', 'core']]) for (let block = 0; block < 6; block++) {
    const plan = buildPlan({ ...base, place, days, minutes, exp, injuries, focus }, { block }), tag = [place, days, minutes, exp, injuries, focus, block].join(' '), used = new Set(); n++;
    for (const [k, d] of Object.entries(plan.days)) {
      assert.ok(d.items.length >= (k === 'E' ? 1 : 3), tag + ' too few moves on ' + k);
      assert.equal(new Set(d.items.map((x) => x.id)).size, d.items.length, tag + ' repeat');
      for (const x of d.items) { assert.ok(OK[place].includes(META[x.id].equip), `${tag} ${x.id}`); used.add(META[x.id].equip); }
    }
    if (place === both) assert.ok(used.has(D) && used.has(B), tag + ' should use dumbbells and bands');
  }
// a quick workout mixes both across a few builds
const seen = new Set(); for (let seed = 0; seed < 5; seed++) buildQuick({ ...base, exp: 'new', place: both }, Object.keys(AREAS), 60, { seed }).items.forEach((x) => seen.add(META[x.id].equip));
assert.ok(seen.has(D) && seen.has(B));
// tapping
assert.equal(tapPlace('dumbbells', 'bands'), both); assert.equal(tapPlace('bands', 'dumbbells'), both); assert.equal(tapPlace(both, 'dumbbells'), 'bands');
assert.equal(tapPlace('bands', 'bands'), 'bodyweight'); assert.equal(tapPlace('bands', 'bands', 'home'), 'home'); assert.equal(tapPlace(both, 'bodyweight'), 'bodyweight'); assert.equal(tapPlace('gym', 'bands'), 'bands'); assert.equal(tapPlace('home', 'bands'), 'bands');
assert.deepEqual([gearOf(undefined), gearOf('gym'), gearOf('bodyweight'), gearOf(both)], [[], [], [], ['dumbbells', 'bands']]);
console.log(n, 'plans checked, place ok');
