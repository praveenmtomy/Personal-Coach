// Personal bests, worked out from the saved workouts each time, so correcting or un-ticking a set corrects the best too.
// kind 'kg' = heaviest weight on a finished set. Moves done without weight count the most reps, seconds or metres.
const n = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : 0; };

// repsCount(id): is this a move without a weight, where more reps mean progress?
function top(sessions, id, repsCount) {
  let kg = null, reps = null;
  for (const s of sessions) for (const t of s.log?.[id] || []) {
    if (!t.done || !n(t.reps)) continue;
    if (n(t.kg) && (!kg || n(t.kg) > kg.v + 0.01)) kg = { id, kind: 'kg', v: n(t.kg), reps: n(t.reps), date: s.date };
    if (!n(t.kg) && (!reps || n(t.reps) > reps.v)) reps = { id, kind: 'reps', v: n(t.reps), date: s.date };
  }
  return kg || (repsCount(id) ? reps : null); // once a move is done with weight, only the weight counts
}
const byDate = (ss) => [...ss].sort((a, b) => a.date.localeCompare(b.date));

// Bests set in one workout. The first time a move is done is a starting point, not a best.
export function newBests(session, all, repsCount) {
  const before = byDate(all.filter((s) => s.id !== session.id && s.date <= session.date)), out = [];
  for (const id of Object.keys(session.log || {})) {
    const was = top(before, id, repsCount), now = top([session], id, repsCount);
    if (was && now && was.kind === now.kind && now.v > was.v + 0.01) out.push({ ...now, was: was.v });
  }
  return out;
}
// The best for every move done so far, newest first
export function allBests(all, repsCount) {
  const ss = byDate(all), ids = [...new Set(ss.flatMap((s) => Object.keys(s.log || {})))];
  return ids.map((id) => top(ss, id, repsCount)).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
}
