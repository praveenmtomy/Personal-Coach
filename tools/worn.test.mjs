// node tools/worn.test.mjs
import assert from 'node:assert/strict';
import { calories } from '../calories.js';
import { guessUnit, setUnit, shown, toKg, wt } from '../units.js';
import { nextKg } from '../worn.js';

// calories: weights add a little, never double, and unknown activities get no figure
const wrists = { items: [{ place: 'wrists', kg: 0.454 }] };
assert.deepEqual(calories({ what: 'session', mins: 45, bodyKg: 80, worn: wrists }), { kcal: 165, extra: [10, 25] });
assert.deepEqual(calories({ what: 'Walk', mins: 30, bodyKg: 80, worn: { none: true } }), calories({ what: 'Walk', mins: 30, bodyKg: 80 }));
assert.equal(calories({ what: 'Other', mins: 30, bodyKg: 80 }), null);
assert.equal(calories({ what: 'Walk', mins: 30, bodyKg: null }), null);

// unit: pounds only for people in the US
for (const [lang, zone, want] of [['en-US', 'America/New_York', 'lb'], ['es-US', 'America/Los_Angeles', 'lb'], ['en-US', 'Australia/Sydney', 'kg'], ['en-AU', 'Australia/Sydney', 'kg'], ['en-CA', 'America/Toronto', 'kg']]) assert.equal(guessUnit(lang, zone), want);

// pounds come back exactly as entered
setUnit('lb');
for (let i = 1; i < 6000; i++) assert.equal(shown(toKg(i / 10)), i / 10);
assert.equal(wt(20), '44.1 lb');

// steps stay inside the limits and always move
for (const u of ['kg', 'lb']) for (const brand of ['Kilogear', 'Bala']) for (const [place, max] of [['wrists', 3], ['torso', 30]]) {
  setUnit(u); let kg = 0.5;
  for (let i = 0; i < 300; i++) { const n = nextKg(kg, 1, brand, place); assert.ok(n >= kg && n <= max); kg = n; }
  for (let i = 0; i < 300; i++) { const n = nextKg(kg, -1, brand, place); assert.ok(n > 0 && n <= kg); kg = n; }
}
console.log('ok');
