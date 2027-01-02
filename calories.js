// A rough calorie figure for a workout or activity: "active" calories, the ones above resting, the same kind Apple shows.
// If a watch figure is ever shown for an activity, show it on its own: never add this estimate or the weights on top.
// Effort values (MET): 2024 Compendium of Physical Activities, pacompendium.com. Class and sport are middle values of many entries.
// Not in the Compendium: pickleball is the average measured by Smith et al. 2018 (IJREP 13:21-32); padel is set level with doubles tennis and casual paddleball.
const MET = { session: 3.5, Walk: 3.8, Run: 7.5, Tennis: 6.8, Pickleball: 4.1, Padel: 6, Golf: 4.5, Bike: 6.8, Swim: 5.8, Pilates: 2.8, Yoga: 2.3, Dance: 5.5, Sport: 5.5, 'Sport or game': 5.5, 'Bootcamp or class': 5 };
const EFFORT = { Easy: 2.8, Moderate: 3.5, Hard: 5, 'Very hard': 6 };
// Extra effort per 100 g worn in total, in %, low to high. Wrists, lower legs and vest come from walking studies
// (pubmed 3597221, WKU 2015 wrist + ankle vs vest, ACE weighted shirt). Upper arms and thighs are set in between.
const EXTRA = { torso: [0.1, 0.2], upperArms: [0.2, 0.7], wrists: [0.4, 1.3], thighs: [0.1, 0.5], calves: [0.25, 0.8] };
const MAX_EXTRA = 30; // studies stop well below this
const r5 = (n) => Math.round(n / 5) * 5;

// {kcal, extra: [low, high] | null}, or null when there isn't enough to go on
export function calories({ what, effort, mins, bodyKg, worn }) {
  const met = ['Strength training', 'My workout', 'PT session'].includes(what) ? EFFORT[effort] || EFFORT.Moderate : MET[what];
  if (!met || !(mins > 0) || !(bodyKg > 0)) return null;
  const hours = mins / 60, whole = met * bodyKg * hours, base = (met - 1) * bodyKg * hours;
  const pct = (i) => Math.min(MAX_EXTRA, (worn?.items || []).reduce((t, w) => t + (EXTRA[w.place]?.[i] || 0) * w.kg * (w.place === 'torso' ? 1 : 2) * 10, 0));
  const lo = whole * pct(0) / 100, hi = whole * pct(1) / 100;
  return { kcal: r5(base + (lo + hi) / 2), extra: hi ? [r5(lo), r5(hi)] : null };
}
export function extraText([lo, hi]) {
  return hi < 5 ? 'Your weights add only a few.' : `Includes roughly ${lo ? `${lo} to ${hi}` : `up to ${hi}`} from your weights.`;
}
