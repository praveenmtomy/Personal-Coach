// Harder or easier: changes one day of moves without touching the plan itself.
// Harder = a step heavier where we know the weight, a tougher version of a move without equipment, one more set for the rest, and at "much harder" one more move.
// Easier is the mirror image. Runs on the phone, from the same rules every time.
import { quickFits, quickDose, worked, KIND, TOUGHER } from './plan.js';

export const LEVEL_NAME = { '-2': 'Much easier', '-1': 'Easier', 0: 'As planned', 1: 'Harder', 2: 'Much harder' };
const SLOTS = 3, MOST_SETS = 4; // how many moves change, and the most sets a move can reach
const TOUGH_MOVES = { 1: 2, 2: 3 }; // how many of those can be a tougher version

// How hard this person may go right now, and why it stops there. pain: from their latest workout, 0 to 10
export function levelCap(p, { pain = 0, today = '' } = {}) {
  if (pain > 3) return { max: 0, why: `You noted pain of ${pain} out of 10 last time, so we're not adding more until it settles.` };
  if (p.deloadUntil && p.deloadUntil >= today) return { max: 0, why: 'This is your lighter week, so we keep it easy. Go harder again next week.' };
  if (p.exp === 'starting') return { max: 1, why: 'That\'s plenty while you\'re just starting. Your plan grows every 2 weeks too.' };
  if (p.conditions === true || (p.injuries || []).length) return { max: 1, why: 'That\'s as hard as we go with what you told us about your health.' };
  return { max: 2, why: 'That\'s the hardest setting. Want more? Add a set to any move.' };
}

// One more move for a day: the least trained area first, a kind of move the day doesn't have yet
function extraMove(items, p, place, light) {
  const sets = {}, kinds = items.map((x) => KIND[x.id] || x.id);
  items.forEach((x) => worked(x.id)[0].forEach((a) => { sets[a] = (sets[a] || 0) + x.sets; }));
  const has = (id) => items.some((x) => x.id === id || x.swapped === id), free = (id) => quickFits(id, p, place) && !has(id) && !kinds.includes(KIND[id] || id) && !worked(id)[0].some((a) => light.includes(a));
  const load = (id) => Math.max(...worked(id)[0].map((a) => sets[a] || 0)) - (worked(id)[0].some((a) => (p.focus || []).includes(a)) ? 3 : 0);
  let id = ALL.filter(free).sort((a, b) => load(a) - load(b))[0], swapped; if (!id) return null;
  const own = p.swaps?.[id]; if (own && worked(own)[0].length && !has(own)) { swapped = id; id = own; }
  const n = Math.min(3, ...items.map((x) => x.sets));
  return { id, sets: Math.max(2, n), ...quickDose(id), extra: true, ...(swapped ? { swapped } : {}) };
}
const ALL = ['goblet-box-squat', 'band-squat', 'bw-box-squat', 'step-up', 'db-row', 'band-row', 'inverted-row', 'chest-press', 'db-floor-press', 'band-chest-press', 'incline-push-up', 'glute-bridge', 'hip-hinge',
  'half-kneeling-press', 'band-shoulder-press', 'db-curl', 'band-curl', 'close-push-up', 'calf-raise', 'wall-slide', 'pallof-press', 'band-pallof-press', 'side-plank-knees', 'bird-dog', 'dead-bug', 'plank'];

/* day: { items, finisher }; level: -2 to 2
   hasKg(id): a weight is known, so the weight changes instead of the sets (the app suggests it from item.lvl)
   hold: { id: item } moves already started when the level was changed: they stay as they were
   ready(item, id): is this person ready for the tougher version id of this move? It carries easier: the plan's own move
   plain: moves kept at the easier version today
   light: areas that need an easier day, never made harder; place: what they train with */
export function withLevel(day, p, level, { hasKg = () => false, ready = () => false, plain = [], hold = {}, light = [], place = p.place } = {}) {
  const held = (x) => hold[x.id] || Object.values(hold).find((h) => h.easier === x.id), rest = (x) => level > 0 && worked(x.id)[0].some((a) => light.includes(a));
  const late = Object.values(hold).filter((x) => x.extra && !day.items.some((y) => y.id === x.id)); // an added move that was started stays
  if (!level && !Object.keys(hold).length) return day;
  let slots = SLOTS, tough = levelCap(p).max >= 2 ? TOUGH_MOVES[level] || 0 : 0;
  const taken = new Set([...day.items.flatMap((x) => [x.id, x.swapped]), ...Object.keys(hold)]);
  const change = (x) => {
    if (held(x)) { if (held(x).easier) tough--; return held(x); }
    if (!level || rest(x)) return x;
    const it = { ...x, lvl: level };
    if (hasKg(x.id)) return level < -1 && x.sets > 2 ? { ...it, sets: x.sets - 1 } : it;
    if (x.unit === 'min') return { ...it, reps: Math.max(5, x.reps + (level > 0 ? 5 : -5)) };
    if (slots < 1) return x;
    const up = TOUGHER[x.id];
    if (plain.includes(x.id)) tough--; // no other move gets tougher in its place
    if (tough > 0 && up && !taken.has(up) && ready(x, up)) { tough--; slots--; taken.add(up); return { ...it, ...quickDose(up), id: up, easier: x.id }; }
    if (level > 0) { if (x.sets >= MOST_SETS) return x; slots--; return { ...it, sets: x.sets + 1 }; }
    slots--;
    return x.sets > 1 ? { ...it, sets: x.sets - 1 } : { ...it, reps: Math.min(x.reps, Math.max(3, Math.round(x.reps * 0.6))) };
  };
  // more work goes to the first moves (the big ones), less work comes off the last ones
  let items = level < 0 ? [...day.items].reverse().map(change).reverse() : day.items.map(change);
  if (level <= -2 && items.length > 2) { const drop = items.findLast((x) => !held(x) && !x.focus) || items.findLast((x) => !held(x)); if (drop) items = items.filter((x) => x !== drop); }
  items = [...items, ...late];
  if (level >= 2 && !late.length) { const more = extraMove(day.items, p, place, light); if (more) items.push(held(more) || more); }
  return { ...day, items, ...(level <= -2 && day.finisher ? { finisher: 'Skip the cardio, or walk slowly for 5 min.' } : {}) };
}

/* Weight for today. auto: what the app would suggest anyway; top: last time's weight; was / now: the level then and today
   Only a change of level moves the weight, so "harder every time" doesn't add a step on top of every step. */
export function levelKg({ auto, top, was = 0, now = 0, step }) {
  const diff = Math.sign(now - was); if (!diff || !top) return auto;
  const a = Math.sign((auto || 0) - top);
  let n = diff > 0 ? (now > 0 ? a + 1 : Math.max(a, 1)) : now < 0 ? Math.min(a, 0) - 1 : a - 1;
  let kg = top; for (; n; n -= Math.sign(n)) kg = step(kg, Math.sign(n));
  return kg;
}

// What is different from the plan, in groups of move ids. dir(item): 1 heavier, -1 lighter, 0 the same weight
export function levelChanges(base, now, dir) {
  const out = { heavier: [], lighter: [], moreSets: [], fewerSets: [], more: [], less: [], added: [], gone: [], tougher: [] };
  for (const x of now) {
    const was = base.find((y) => y.id === x.id), d = dir(x);
    if (x.easier && base.some((y) => y.id === x.easier)) { out.tougher.push([x.easier, x.id]); continue; }
    if (!was) { out.added.push(x.id); continue; }
    if (x.sets !== was.sets) out[x.sets > was.sets ? 'moreSets' : 'fewerSets'].push(x.id);
    else if (d) out[d > 0 ? 'heavier' : 'lighter'].push(x.id);
    if (x.reps !== was.reps) out[x.reps > was.reps ? 'more' : 'less'].push(x.id);
  }
  out.gone = base.filter((x) => !now.some((y) => y.id === x.id || y.easier === x.id)).map((x) => x.id);
  return out;
}
