// node tools/units.test.mjs
import assert from 'node:assert/strict';
import * as u from '../units.js';
u.setTallUnit('cm'); assert.equal(u.height(170), '170 cm'); assert.equal(u.toCm('170'), 170); assert.equal(u.waist(85.5), '85.5 cm'); assert.equal(u.height(undefined), '');
u.setTallUnit('ft'); assert.equal(u.height(170), '5 ft 7 in'); assert.equal(u.height(182.88), '6 ft 0 in'); assert.equal(u.height(182), '6 ft 0 in'); assert.equal(u.waist(85.09), '33.5 in');
// every height someone can pick comes back as picked
for (let i = 48; i <= 90; i++) assert.equal(u.shownTall(u.toCm(i)), i);
// switching units back and forth without touching the number changes nothing
for (let cm = 120; cm <= 230; cm++) { assert.equal(u.keep(String(u.shownTall(cm)), cm, u.shownTall, u.toCm), cm); }
assert.equal(u.keep('70', 170, u.shownTall, u.toCm), 177.8); assert.equal(u.keep('', undefined, u.shownTall, u.toCm), null);
u.setUnit('lb'); assert.equal(u.keep(String(u.shown(75)), 75, u.shown, u.toKg), 75); u.setUnit('kg');
for (const [w, z, want] of [['lb', 'America/New_York', 'ft'], ['kg', 'Europe/London', 'ft'], ['kg', 'Asia/Kolkata', 'ft'], ['kg', 'America/Toronto', 'ft'], ['kg', 'Australia/Melbourne', 'cm'], ['kg', 'Europe/Berlin', 'cm'], ['kg', undefined, 'cm']]) assert.equal(u.guessTall(w, z), want);
console.log('units ok');
