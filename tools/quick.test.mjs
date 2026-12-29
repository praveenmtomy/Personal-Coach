// Checks the quick workout builder over every mix of areas, time, equipment, injuries and experience: node tools/quick.test.mjs
import { buildQuick, quickFits, moveMinutes, worked, EXERCISES } from '../plan.js';
import { AREAS } from '../bodymap.js';
const A = Object.keys(AREAS), base = { age: 38, sex: 'female', height: 165, weight: 68, days: 3, goal: 'fitness' };
const sets = []; for (let m = 1; m < 256; m++) sets.push(A.filter((_, i) => m & (1 << i)));
let n = 0; const bad = {}, short = {}, missing = {}, fail = (k, x) => { (bad[k] ??= []).push(x); };
const only = process.argv.find((a) => a.startsWith('--place='))?.slice(8); // --place=gym checks one kind of equipment, so the five can run side by side
for (const place of ['gym', 'dumbbells', 'bands', 'dumbbells+bands', 'bodyweight'].filter((x) => !only || x === only)) for (const mins of [10, 30, 45, 60]) for (const exp of ['starting', 'new', 'steady', 'regular'])
  for (const injuries of [[], ['back'], ['knee'], ['shoulder'], ['back', 'knee', 'shoulder']]) for (const light of [[], ['legs', 'glutes', 'chest'], A]) for (const seed of [0, 1]) for (const areas of sets) {
    const p = { ...base, exp, injuries }, q = buildQuick(p, areas, mins, { place, light, seed }), tag = [place, mins, exp, injuries.join('+'), light.length, areas.join('+')].join(' '); n++;
    if (!q.items.length) fail('empty', tag);
    if (q.est > mins) fail('over time', tag + ' ' + q.est);
    if (q.items.some((x) => !quickFits(x.id, p, place) || !EXERCISES[x.id])) fail('unsuitable move', tag);
    if (new Set(q.items.map((x) => x.id)).size !== q.items.length) fail('repeat', tag);
    if (light.length && q.items.some((x) => x.sets > 2 && worked(x.id)[0].some((a) => light.includes(a)))) fail('heavy on a light area', tag);
    const total = {}; q.items.forEach((x) => worked(x.id)[0].forEach((a) => { total[a] = (total[a] || 0) + x.sets; }));
    const cap = (a) => (light.includes(a) || exp === 'starting' ? 4 : injuries.length || exp === 'new' ? 6 : exp === 'steady' ? 8 : 9);
    if (Object.entries(total).some(([a, s]) => s > cap(a))) fail('too many sets', tag);
    if (q.est <= mins - 10) short[mins] = (short[mins] || 0) + 1;
    [...q.noMove.map((a) => a + ' (no move)'), ...q.noTime].forEach((a) => { const k = `${place} ${exp} ${areas.length > 4 ? '5+' : '1-4'} areas ${mins}: ${a}`; missing[k] = (missing[k] || 0) + 1; });
  }
const kept = buildQuick({ ...base, exp: 'new' }, ['legs'], 30, { place: 'gym', keep: [{ id: 'chest-press', sets: 2, reps: 10, unit: 'reps', each: false }] });
if (!kept.items.some((x) => x.id === 'chest-press')) fail('lost a started move', '');
console.log(n, 'workouts checked;', Object.keys(bad).length ? 'PROBLEMS' : 'no problems', Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, [v.length, ...v.slice(0, 3)]])));
if (process.argv.includes('-v')) {
  console.log('shorter than asked by 10+ min:', short, '\nareas left out:', missing);
  for (const [exp, place, areas, mins, light = []] of [['regular', 'gym', ['chest', 'arms'], 30], ['regular', 'gym', ['chest', 'arms'], 60], ['new', 'dumbbells', ['legs', 'glutes'], 45], ['new', 'bodyweight', ['arms'], 60], ['new', 'dumbbells', A, 30], ['new', 'dumbbells', A, 60], ['regular', 'gym', A, 60, A], ['starting', 'bodyweight', ['legs'], 30], ['regular', 'bands', ['back'], 45, ['back']], ['regular','gym',['calves'],30]]) {
    const q = buildQuick({ ...base, exp }, areas, mins, { place, light });
    console.log(`\n${exp} ${place} ${areas} ${mins}${light.length ? ' light' : ''} -> est ${q.est}, left out: ${[...q.noMove, ...q.noTime]}\n  ${q.items.map((x) => `${x.id} ${x.sets}x${x.reps} (${moveMinutes(x).toFixed(1)})`).join(', ')}\n  ${q.finisher}`);
  }
}
process.exit(Object.keys(bad).length ? 1 : 0);
