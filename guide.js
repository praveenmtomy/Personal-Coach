// Warm-up before and cool-down after every workout: picks the steps from the muscles worked, then guides through them with a timer.
import { worked } from './plan.js';
import { AREAS } from './bodymap.js';
import { readySound, beep } from './rest.js';
import { buzz } from './fun.js';

// areas: what the step gets ready or stretches; side: done on both sides; hard: sore areas it doesn't suit;
// at: 0 standing, 1 kneeling, 2 lying (so people get down to the floor once); the demo is demos/<id>.svg
const step = (name, cue, areas, o = {}) => ({ name, cue, areas, side: false, hard: [], at: 0, ...o });
export const WARM = {
  'leg-swings': step('Leg swings', 'Hold on to something steady. Swing one leg forward and back, small and loose.', ['legs', 'glutes'], { side: true }),
  'bw-box-squat': step('Sit to a chair', 'Sit back to a chair or bench, then stand tall. Go slowly.', ['legs', 'glutes'], { hard: ['knee'] }),
  'hip-fold': step('Hip fold', 'Hands on your hips, knees soft. Push your hips back with a flat back, then stand tall.', ['glutes', 'legs', 'back']),
  'arm-swings': step('Arm swings', 'Swing both arms up in front, then let them fall back. Only as high as is comfortable.', ['shoulders', 'chest', 'arms'], { hard: ['shoulder'] }),
  'reach-pull': step('Reach and pull', 'Reach both arms forward, then pull your elbows back and open your chest.', ['back', 'chest', 'arms']),
  'wall-slide': step('Wall slide', 'Forearms on a wall. Slide them up as high as is comfortable, then back down.', ['shoulders', 'back']),
  'calf-raise': step('Calf raise', 'Fingertips on a wall. Rise onto your toes, then lower your heels slowly.', ['calves']),
  'cat-cow': step('Cat-cow', 'On hands and knees. Round your back up, then let your belly drop. Slow and easy.', ['back', 'core'], { at: 1 }),
  'glute-bridge': step('Glute bridge', 'On your back, feet flat. Squeeze your glutes and lift your hips.', ['glutes', 'core'], { at: 2 }),
  'dead-bug': step('Dead bug', 'On your back, arms and knees up. Reach the opposite arm and leg away, then swap.', ['core'], { at: 2 }),
};
export const COOL = {
  'quad-stretch': step('Front of thigh stretch', 'One hand on a wall. Hold your ankle and bring your heel toward your bottom.', ['legs'], { side: true, hard: ['knee'] }),
  'hamstring-stretch': step('Back of thigh stretch', 'One heel in front, that leg long. Push your hips back with a flat back.', ['legs', 'glutes'], { side: true }),
  'calf-stretch': step('Calf stretch', 'Hands on a wall, one foot behind. Press that heel down and lean in.', ['calves', 'legs'], { side: true }),
  'chest-stretch': step('Chest stretch', 'Hold your hands together behind you. Straighten your arms and lift them a little.', ['chest', 'shoulders'], { hard: ['shoulder'] }),
  'wall-reach': step('Long back stretch', 'Hands on a wall or steady bench. Walk back and let your chest sink between your arms.', ['back', 'shoulders'], { hard: ['shoulder'] }),
  'triceps-stretch': step('Back of arm stretch', 'One elbow up beside your head. Let that hand drop behind your neck.', ['arms', 'shoulders'], { side: true, hard: ['shoulder'] }),
  'hip-stretch': step('Front of hip stretch', 'One knee down, the other foot in front. Ease your hips forward and stay tall.', ['legs', 'glutes'], { side: true, hard: ['knee'], at: 1 }),
  'belly-stretch': step('Belly stretch', 'Lie on your front, forearms down. Lift your chest gently, hips stay on the floor.', ['core'], { hard: ['back'], at: 2 }),
  'knee-hug': step('Knee hug', 'Lie on your back and hug one knee toward your chest.', ['glutes', 'back', 'core'], { side: true, at: 2 }),
};
const MOVE_SECS = 30, SIDE_SECS = 20, READY = 5, SWAP = 3;
const PULSE = { id: 'march', name: 'March on the spot', cue: 'Lift your knees and swing your arms. Start easy, then speed up a little.', secs: 60 };
const GYM_PULSE = { id: 'brisk-walk', name: 'Easy bike, rower or walk', cue: 'Any machine you like. You should still be able to talk.', secs: 120, wait: true }; // wait: starts on a tap, once they're on the machine
const BREATHS = { id: 'slow-breaths', name: 'Slow breaths', cue: 'On your back, hands on your belly. In through your nose, out slowly.', secs: 30 };
const cost = (s) => (s.side ? 2 * s.secs + SWAP : s.secs) + READY;
export const guideSecs = (steps) => steps.reduce((t, s) => t + cost(s), 0);
export const guideMins = (steps) => Math.max(1, Math.round(guideSecs(steps) / 60));

/* kind: 'warm' or 'cool'; items: the moves of the day; place: what they train with today; injuries: sore areas
   short: for a 10 min workout and for people just starting; cardio: the day ends with (or is) cardio on the legs */
export function guideSteps(kind, items, { place = '', injuries = [], short = false, cardio = false } = {}) {
  const need = Object.fromEntries(Object.keys(AREAS).map((a) => [a, 0.2])), sets = {}, add = (a, n) => { need[a] = (need[a] || 0) + n; };
  for (const it of items) { const [main, help] = worked(it.id), n = it.sets || 1; main.forEach((a) => { add(a, n); sets[a] = (sets[a] || 0) + n; }); help.forEach((a) => add(a, n * 0.3)); }
  if (cardio) { add('legs', 3); add('calves', 3); }
  const warm = kind === 'warm', from = warm ? WARM : COOL, first = warm ? { ...(place === 'gym' && !short ? GYM_PULSE : PULSE) } : null;
  if (first && short) first.secs = 30;
  const last = !warm && !short ? BREATHS : null;
  let left = (warm ? (short ? 125 : place === 'gym' ? 270 : 225) : short ? 100 : 190) - (first ? cost(first) : 0) - (last ? cost(last) : 0);
  const steps = [], got = {}, today = items.map((x) => x.id);
  // the hardest worked area comes first; after that, each step goes to the areas that worked hardest and haven't had one yet; a move that is in the workout itself is not used to warm up for it
  // mix: different workouts get a slightly different set, the same workout always gets the same one
  const mix = (id) => { let h = 7; for (const c of today.join() + id) h = (h * 31 + c.charCodeAt(0)) % 9973; return 0.6 + (h / 9973) * 0.8; };
  const worth = (s) => mix(s.id) * s.areas.reduce((t, a, i) => t + need[a] / (i ? 1.5 : 1) / (1 + 3 * (got[a] || 0)), 0);
  const top = Object.keys(sets).sort((a, b) => sets[b] - sets[a])[0];
  for (;;) {
    const best = Object.entries(from).filter(([id, s]) => !steps.some((x) => x.id === id) && !today.includes(id) && !s.hard.some((h) => injuries.includes(h)))
      .map(([id, s]) => ({ id, ...s, secs: s.side ? SIDE_SECS : MOVE_SECS })).filter((s) => cost(s) <= left ).sort((a, b) => (steps.length ? 0 : b.areas.includes(top) - a.areas.includes(top)) || worth(b) - worth(a))[0];
    if (!best) break;
    steps.push(best); left -= cost(best); best.areas.forEach((a) => { got[a] = (got[a] || 0) + 1; });
  }
  steps.sort((a, b) => a.at - b.at);
  return [first, ...steps, last].filter(Boolean);
}

/* ---------- The guide: one step at a time, moves on by itself ---------- */
const VOICE = 'guideVoice';
const canSpeak = 'speechSynthesis' in globalThis, voiceOn = () => { try { return canSpeak && localStorage.getItem(VOICE) === '1'; } catch { return false; } };
const COUNT = 10; // the last seconds of every turn are counted out loud
let talk = null, talkAt = 0, soon = 0; // talk is kept so the phone doesn't drop a line halfway
function hush() { clearTimeout(soon); talk = null; try { if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel(); } catch { /* none */ } }
function speak(text) { try { const u = talk = new SpeechSynthesisUtterance(text); talkAt = Date.now(); u.lang = /^en\b/i.test(navigator.language) ? navigator.language : 'en-US'; u.onend = u.onerror = () => { if (talk === u) talk = null; }; speechSynthesis.resume(); speechSynthesis.speak(u); } catch { /* no voice on this phone */ } }
// A new line replaces the old one. A phone can lose a line that comes straight after a cancel, so it waits a moment; the first line is spoken at once, because it has to come from a tap.
function say(text) { if (!voiceOn()) return; const busy = speechSynthesis.speaking || speechSynthesis.pending; hush(); if (busy) soon = setTimeout(() => speak(text), 120); else speak(text); }
// A number never cuts into a line that is still being read, unless that line got stuck
function count(n) { if (!voiceOn()) return; if (talk && Date.now() - talkAt < 15000) return; if (talk) say(String(n)); else speak(String(n)); }

/* box: where to draw (a sheet that is already open); steps: from guideSteps; end(): called once, after the last step.
   Returns stop(), to call when the sheet closes. */
export function play(box, steps, { img, end }) {
  // every side is its own turn on the clock
  const turns = steps.flatMap((s, i) => (s.side ? ['Left side', 'Right side'] : ['']).map((side, k) => ({ ...s, i, side, ready: k ? SWAP : READY })));
  let at = -1, phase = 'ready', left = 0, endAt = 0, paused = false, over = false, wake = null, shown = null, said = 0;
  const el = (q) => box.querySelector(q);
  readySound();
  box.innerHTML = `<div class="gd"><div class="gd-dots" aria-hidden="true">${steps.map(() => '<i></i>').join('')}</div><p class="kv gd-n"></p>
    <div class="demo gd-demo"></div><h3></h3><p class="gd-cue"></p>
    <div class="gd-time"><b></b><span></span></div><p class="sr" role="status"></p>
    <div class="gd-btns"><button type="button" class="btn" data-gb>Back</button><button type="button" class="btn primary" data-gp></button><button type="button" class="btn" data-gn>Skip</button></div>
    ${canSpeak ? '<label class="check gd-v"><input type="checkbox"> <span>Read the steps and count down aloud</span></label><p class="kv gd-h" hidden>Can\'t hear it? Turn your volume up and silent mode off.</p>' : ''}</div>`;
  const stayOn = async () => { if (wake || over || paused || document.hidden) return; try { const w = await navigator.wakeLock?.request('screen'); if (!w) return; if (over || paused) return void w.release(); wake = w; w.addEventListener('release', () => { if (wake === w) wake = null; }); } catch { /* not allowed, e.g. low battery */ } };
  const letSleep = () => { wake?.release().catch(() => {}); wake = null; };
  const run = (secs) => { left = secs * 1000; endAt = Date.now() + left; };
  const clock = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s);
  function paint() {
    const t = turns[at], s = Math.max(0, Math.ceil(left / 1000)), waiting = paused && t.wait && phase === 'ready';
    if (shown !== t.id) { el('.gd-demo').innerHTML = img(t.id); shown = t.id; }
    el('.gd').classList.toggle('ready', phase === 'ready');
    el('.gd-n').textContent = `Step ${t.i + 1} of ${steps.length}`;
    box.querySelectorAll('.gd-dots i').forEach((d, k) => { d.className = k < t.i ? 'on' : k === t.i ? 'now' : ''; });
    el('h3').textContent = t.name; el('.gd-cue').textContent = t.cue;
    el('.gd-time b').textContent = clock(waiting ? t.secs : s);
    el('.gd-time span').textContent = [t.side, waiting ? 'Tap Start when you\'re ready' : paused ? 'Paused' : phase === 'ready' ? (t.ready === SWAP ? 'Swap sides' : 'Get ready') : ''].filter(Boolean).join(' · ');
    el('[data-gp]').textContent = waiting ? 'Start' : paused ? 'Carry on' : 'Pause';
    el('[data-gb]').disabled = !at;
  }
  function go(n) {
    if (n >= turns.length) return finish();
    at = Math.max(0, n); const t = turns[at], swap = t.ready === SWAP;
    phase = 'ready'; said = 0; run(t.ready); paused = !!t.wait;
    const line = swap ? `Swap sides. ${t.side}.` : `${t.name}. ${t.side ? t.side + '. ' : ''}${t.cue}`;
    el('.sr').textContent = line; say(line); paused ? letSleep() : stayOn(); paint();
  }
  function pause(on) { if (paused === on || over) return; paused = on; if (on) { left = Math.max(0, endAt - Date.now()); letSleep(); if (canSpeak) hush(); } else { endAt = Date.now() + left; readySound(); stayOn(); } paint(); }
  function stop() { if (over) return; over = true; clearInterval(tick); letSleep(); document.removeEventListener('visibilitychange', hide); if (canSpeak) hush(); }
  function finish() { stop(); beep(); buzz([30, 60, 30]); end(); }
  // the phone was locked or another app opened: wait for them
  const hide = () => { if (document.hidden) pause(true); };
  const tick = setInterval(() => {
    if (!box.contains(el('.gd'))) return stop(); // another sheet took over
    if (paused) return;
    left = endAt - Date.now();
    if (left <= 0) {
      if (phase === 'ready') { phase = 'go'; run(turns[at].secs); beep(); buzz(); } else return go(at + 1);
    }
    const s = Math.ceil(left / 1000); if (phase === 'go' && s <= COUNT && s !== said) { said = s; count(s); }
    paint();
  }, 200);
  document.addEventListener('visibilitychange', hide);
  el('[data-gb]').addEventListener('click', () => go(at - 1));
  el('[data-gn]').addEventListener('click', () => { const i = turns[at].i, n = turns.findIndex((t) => t.i > i); go(n < 0 ? turns.length : n); }); // both sides
  el('[data-gp]').addEventListener('click', () => { const t = turns[at]; if (paused && t.wait && phase === 'ready') { phase = 'go'; run(t.secs); left = t.secs * 1000; } pause(!paused); });
  const v = el('.gd-v input'); if (v) { const help = () => { el('.gd-h').hidden = !v.checked; }; v.checked = voiceOn(); help(); v.addEventListener('change', () => { try { localStorage.setItem(VOICE, v.checked ? '1' : '0'); } catch { /* none */ } help(); v.checked ? say(turns[at].name) : hush(); }); }
  go(0);
  return stop;
}
