// kg or pounds. Everything is stored in kg; only what people see and enter is converted.
const LB = 0.45359237;
let current = 'kg';
export const unit = () => current;
export const setUnit = (u) => { current = u === 'lb' ? 'lb' : 'kg'; };
const n = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const round = (x, dp) => { const f = 10 ** dp; return Math.round(x * f) / f; };
// kg → the number to show (no unit), or '' when there is nothing
export const shown = (kg, dp = 1) => { const k = n(kg); return k == null ? '' : round(current === 'lb' ? k / LB : k, dp); };
// kg → "72.5 kg" or "159.8 lb"
export const wt = (kg, dp = 1) => { const v = shown(kg, dp); return v === '' ? '' : `${v} ${current}`; };
// what someone entered → kg to store (3 decimals, so pounds come back exactly as entered)
export const toKg = (v) => { const x = n(v); return x == null ? null : current === 'lb' ? round(x * LB, 3) : x; };
// button steps in the unit shown: gym weights and body weight
export const liftStep = (big = false) => (current === 'lb' ? (big ? 10 : 5) : big ? 5 : 2.5);
export const bodyStep = () => (current === 'lb' ? 0.2 : 0.1);
// One step heavier (dir 1) or lighter (-1), in kg. Pounds land on round numbers, also from weights first logged in kg (44.1 lb → 50 lb).
export function nextLift(kg, dir, big = false) {
  const v = shown(kg) || 0, st = liftStep(big);
  if (current !== 'lb') return Math.max(0, v + dir * st);
  return toKg(Math.max(0, st * (dir > 0 ? Math.ceil(v / st + 0.5) : Math.floor(v / st - 0.5))));
}
// Pounds for people in the US, kg for everyone else. The language alone isn't enough: many phones elsewhere are set to US English.
export function guessUnit(lang = navigator.language, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const us = /^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Menominee|(Indiana|Kentucky|North_Dakota)\/.+)|Pacific\/Honolulu|US\/.+)$/;
  return us.test(zone || '') && /-US\b/i.test(lang || '') ? 'lb' : 'kg';
}
