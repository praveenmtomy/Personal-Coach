// Which muscles are still resting. Pure functions: no screen code, no storage.
// General advice for strength work is about 48 hours before the same muscles again, so an area
// rests on the day it was worked and the day after. Only main work counts, not helping, walks or mobility.
import { AREAS } from './bodymap.js';
import { trainingDays, shift } from './yearmap.js';

export const REST_DAYS = 2;
const GENTLE = new Set(['cat-cow']);

// { area: { last: date or null, ready: first day it is rested, resting } }
export function restMap(sessions, dayRecords, today) {
  const plan = trainingDays(sessions, []), own = trainingDays([], dayRecords), last = {};
  for (const [d, x] of Object.entries(own)) if (d <= today) x.main.forEach((a) => { if (!(last[a] > d)) last[a] = d; });
  for (const [d, x] of Object.entries(plan)) if (d <= today) for (const [a, ids] of Object.entries(x.moves)) if ([...ids].some((id) => !GENTLE.has(id)) && !(last[a] > d)) last[a] = d;
  return Object.fromEntries(Object.keys(AREAS).map((a) => { const ready = last[a] ? shift(last[a], REST_DAYS) : today; return [a, { last: last[a] || null, ready, resting: ready > today }]; }));
}
export const restingIn = (m) => Object.keys(m).filter((a) => m[a].resting);
export const lastDay = (m) => Object.values(m).map((x) => x.last).filter(Boolean).sort().at(-1) || null;
