// Favourite workouts: what is kept, what it's called, and how it's built again. Runs on the phone.
// A favourite is the workout before "Easier" or "Harder", plus the level it was done at, so repeating it gives the same moves and sets.
import { safeFor, safeMove, moveMinutes, quickDose, worked, areasOf, EXERCISES } from './plan.js';
import { AREAS, QUICK_AREAS, areaNames } from './bodymap.js';

// The same moves, sets and level = the same workout
export const sig = (items, level = 0) => `${level}|${items.map((x) => `${x.id}:${x.sets}:${x.reps}`).join(',')}`;

// "Legs and glutes", "Upper body", "Full body"; a second one with that name gets a number
export function nameFor(areas, taken = []) {
  const has = (l) => l.every((a) => areas.includes(a)), up = QUICK_AREAS['Upper body'].filter((a) => areas.includes(a)).length, low = QUICK_AREAS['Lower body'].filter((a) => areas.includes(a)).length;
  const base = !areas.length ? 'Easy workout' : up >= 2 && low >= 1 && areas.length >= 4 ? 'Full body' : areas.length > 3 && !low ? 'Upper body' : has(['glutes', 'legs', 'calves']) && !up ? 'Lower body'
    : areas.length > 3 ? 'Mixed workout' : areas.map((a, i) => (i ? AREAS[a].toLowerCase() : AREAS[a])).join(', ').replace(/, ([^,]*)$/, ' and $1');
  let n = 1, name = base; while (taken.includes(name)) name = `${base} ${++n}`;
  return name;
}

/* A favourite from a workout. items: its moves before the level; short: a 10-minute one */
export function makeFav({ items, level = 0, areas, place, mins, est, finisher = '', easy = false }, favs = []) {
  const keep = items.map(({ extra, lvl, ...x }) => x);
  if (!est) { // a plan day carries no length: warm-up, moves, and the finish
    const fin = /(\d+)(?: to (\d+))? min/.exec(finisher), sum = 7 + keep.reduce((t, x) => t + moveMinutes(x), 0) + (fin ? +(fin[2] || fin[1]) : 0);
    est = mins = Math.max(15, Math.round(sum / 5) * 5);
  }
  const main = areas?.length ? areas : areasOf(keep.map((x) => x.id))[0];
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nameFor(main, favs.map((f) => f.name)), items: keep, level, areas: main, place, mins, est, finisher, ...(easy ? { easy } : {}), sig: sig(keep, level), used: Date.now() };
}

// The moves of a workout done before favourites existed: worked out from what was ticked
export function itemsFromLog(s) {
  const ids = [...new Set([...(s.plan || []), ...Object.keys(s.log || {})])].filter((id) => EXERCISES[id]);
  return ids.map((id) => {
    const done = (s.log?.[id] || []).filter((t) => t.done), dose = id === 'brisk-walk' ? { reps: 10, unit: 'min', each: false } : worked(id)[0].length ? quickDose(id) : null; if (!dose) return null;
    return { id, sets: s.did?.[id]?.[1] || done.length || (id === 'brisk-walk' ? 1 : 2), ...dose, reps: +done[0]?.reps || dose.reps };
  }).filter(Boolean);
}

/* Today's workout from a favourite. Same moves and sets, unless something about the person changed:
   a move that no longer suits a sore area is swapped (or left out), and a lighter week stays at 2 sets.
   recent: areas trained today or yesterday, soon: areas the plan has tomorrow, next: that day's name */
export function repeatFav(p, f, { today = '', recent = [], soon = [], next = '' } = {}) {
  const deload = p.deloadUntil && p.deloadUntil >= today, items = [], changed = [], short = f.mins <= 10;
  for (const x of f.items) {
    let it = x;
    if (!safeFor(x.id, p)) {
      const id = safeMove(x.id, p, f.place, [...f.items, ...items].map((y) => y.id));
      changed.push([x.id, id]); if (!id) continue;
      it = { ...x, ...quickDose(id), id, swapped: x.id };
    }
    items.push(deload && it.sets > 2 ? { ...it, sets: 2 } : it);
  }
  const main = f.areas.filter((a) => items.some((x) => worked(x.id).flat().includes(a))), was = main.filter((a) => recent.includes(a)), then = main.filter((a) => soon.includes(a) && !was.includes(a));
  const nm = (id) => EXERCISES[id].name, mins = (l) => l.reduce((t, x) => t + moveMinutes(x, short), 0);
  const why = [
    ...changed.map(([a, b]) => (b ? `${nm(b)} instead of ${nm(a)}, to go easy on you.` : `${nm(a)} is left out, to go easy on you.`)),
    deload && f.items.some((x) => x.sets > 2) ? 'It\'s your lighter week, so 2 sets a move.' : '',
    was.length ? `You just worked ${was.length > 3 ? 'the same areas' : `your ${areaNames(was).toLowerCase()}`}, so go gently if you're still sore.` : then.length ? `${next} is tomorrow and works ${then.length > 3 ? 'the same areas' : `your ${areaNames(then).toLowerCase()} too`}, so don't push too hard.` : '',
  ].filter(Boolean).join(' ');
  const warm = short ? 2 : 5;
  return {
    title: 'Favourite workout', name: f.name, fav: f.id, areas: f.areas, mins: f.mins, place: f.place, seed: 0, items, noMove: [], noTime: [], light: [], why, ...(f.easy ? { easy: true } : {}),
    est: Math.max(5, Math.round((f.est + mins(items) - mins(f.items)) / 5) * 5),
    warmup: short ? `${warm} min brisk walk or march on the spot. Make your first set light and slow.` : `${warm} min ${f.place === 'gym' ? 'easy bike or walk' : 'brisk walk or march on the spot'}, then one light, slow set of your first move.`,
    finisher: f.finisher || `Stretch gently for ${short ? 1 : 2} min.`,
    note: 'Stop each set while you could still do 3 or 4 more. Your usual plan stays the same.',
  };
}
export const byUse = (favs = []) => [...favs].sort((a, b) => b.used - a.used);
