// Group challenges people build themselves: "Walk 5 km, 4 days a week, for 4 weeks".
// The phone checks its own log and tells the group only which days counted, never the distance or the minutes.
const MI = 1.609344;
let far = 'km';
export const farUnit = () => far;
export const setFarUnit = (u) => { far = u === 'mi' ? 'mi' : 'km'; };
const r2 = (n) => Math.round(n * 100) / 100, r3 = (n) => Math.round(n * 1000) / 1000;
export const toKm = (v) => (far === 'mi' ? r3(v * MI) : v);
export const fromKm = (km) => r2(far === 'mi' ? km / MI : km);
const word = (n) => (far === 'mi' ? (n === 1 ? 'mile' : 'miles') : 'km');
// 5 → "5 km" or "3.1 miles". Swims under 1 km are in metres
export function farText(km) {
  if (far === 'km' && km < 1) return `${Math.round(km * 1000)} m`;
  const v = fromKm(km), n = Math.abs(v - Math.round(v)) < 0.03 ? Math.round(v) : Math.round(v * (v < 1 ? 100 : 10)) / (v < 1 ? 100 : 10); return `${n} ${word(n)}`;
}
// Miles for people in the US and the UK, km for everyone else
export function guessFar(lang = navigator.language, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const us = /^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Menominee|(Indiana|Kentucky|North_Dakota)\/.+)|Pacific\/Honolulu|US\/.+)$/;
  return zone === 'Europe/London' || (us.test(zone || '') && /-US\b/i.test(lang || '')) ? 'mi' : 'km';
}
// Distances to tap when logging, in the person's own unit
const FAR = {
  km: { Walk: ['1 km', '2 km', '3 km', '5 km', '8 km', '10 km'], Run: ['3 km', '5 km', '8 km', '10 km', '15 km', '21 km'], Bike: ['5 km', '10 km', '20 km', '30 km', '50 km'], Swim: ['500 m', '1 km', '1.5 km', '2 km'] },
  mi: { Walk: ['1 mile', '2 miles', '3 miles', '4 miles', '5 miles', '6 miles'], Run: ['2 miles', '3 miles', '5 miles', '6 miles', '10 miles', '13 miles'], Bike: ['3 miles', '6 miles', '12 miles', '20 miles', '30 miles'], Swim: ['0.25 miles', '0.5 miles', '1 mile'] },
};
// extra = distances that must be there too: the one saved before, and the ones a challenge asks for
export function farOpts(what, extra = []) {
  if (!FAR.km[what]) return null;
  const list = [...FAR[far][what]]; for (const x of extra) if (x && !list.includes(x)) list.push(x);
  return list.sort((a, b) => kmIn(a) - kmIn(b));
}
export const hasFar = (what) => !!FAR.km[what];
// The distance is the first part of an activity's note: "5 km, Felt good". 0 when there is none
export function kmIn(note) {
  const m = /(\d+(?:[.,]\d+)?)\s*(km|kms|kilomet(?:er|re)s?|mi|miles?|m|met(?:er|re)s?)\b/i.exec(String(note || '')); if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.')), u = m[2].toLowerCase();
  return /^mi/.test(u) ? n * MI : /^k/.test(u) ? n : n / 1000;
}

/* ---------- the rule: { what, by: '' | 'km' | 'mins', amt, per, weeks } ---------- */
export const ANY = 'Anything', GYM = 'Workout';
export const amtText = (r) => (r.by === 'km' ? farText(r.amt) : r.by === 'mins' ? `${r.amt} min` : '');
export const perText = (r) => (r.per === 7 ? 'every day' : r.per === 1 ? '1 day a week' : `${r.per} days a week`);
// "Walk 5 km" · "Yoga for 30 min" · "Any activity"
export function whatText(r) {
  const w = r.what === ANY ? 'Any activity' : r.what;
  return r.by === 'km' ? `${w} ${amtText(r)}` : r.by === 'mins' ? `${w} for ${amtText(r)}` : w;
}
export const ruleText = (r) => `${whatText(r)}, ${perText(r)}`;
export const weeksText = (r) => (r.weeks === 1 ? '1 week' : `${r.weeks} weeks`);

// Which days count, from the phone's own log. log = [{ date, what, mins, km }], several on one day are added up.
// 4% short is fine: 3 miles counts for 5 km
export function daysMet(rule, log, start, end) {
  const sum = {};
  for (const x of log) {
    if (x.date < start || x.date > end || !(rule.what === ANY || x.what === rule.what)) continue;
    sum[x.date] = (sum[x.date] || 0) + (rule.by === 'km' ? x.km || 0 : rule.by === 'mins' ? +x.mins || 0 : 1);
  }
  const need = rule.by === 'km' ? rule.amt * 0.96 : rule.by === 'mins' ? rule.amt : 1;
  return Object.keys(sum).filter((d) => sum[d] > 0 && sum[d] >= need - 1e-9).sort();
}
