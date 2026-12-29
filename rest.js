// Rest timer: a bar above the tabs that counts down after a set. It counts to a clock time, so it's still right after the phone was locked.
import { buzz } from './fun.js';
const KEY = 'rest', SHOW_DONE = 8000;
let cur = null, bar = null, tick = 0, wake = null, audio = null, onOpen = null;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const save = () => { try { cur ? localStorage.setItem(KEY, JSON.stringify(cur)) : localStorage.removeItem(KEY); } catch { /* none */ } };

// Sound is only allowed if it was set up during a tap, so this runs when the set is ticked
export function readySound() { try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { audio = null; } }
export function beep() {
  if (audio?.state !== 'running') return;
  for (const at of [0, 0.22]) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  }
}
// The screen stays on while resting, otherwise the phone locks and the end can't be heard
async function stayOn() {
  if (wake || document.hidden) return;
  try { const w = await navigator.wakeLock?.request('screen'); if (!w) return; if (!cur || cur.over) return void w.release(); wake = w; w.addEventListener('release', () => { if (wake === w) wake = null; }); } catch { /* not allowed, e.g. low battery */ }
}
const letSleep = () => { const w = wake; wake = null; w?.release().catch(() => {}); };

function build() {
  bar = document.createElement('section'); bar.id = 'rest'; bar.setAttribute('aria-label', 'Rest timer');
  bar.innerHTML = `<i class="rest-fill"></i><button type="button" class="rest-main"><b></b><span><strong></strong><small></small></span></button>
    <button type="button" class="rest-b" data-more>+15 s</button><button type="button" class="rest-b" data-skip>Skip</button><p class="sr" role="status"></p>`;
  document.body.append(bar);
  bar.querySelector('.rest-main').addEventListener('click', () => onOpen?.());
  bar.querySelector('[data-more]').addEventListener('click', () => { cur.end += 15e3; cur.total += 15; save(); paint(); });
  bar.querySelector('[data-skip]').addEventListener('click', stop);
}
function paint() {
  if (!cur) return;
  const now = Date.now(), left = Math.max(0, Math.ceil((cur.end - now) / 1000));
  if (!left && !cur.over) {
    cur.over = now; letSleep();
    if (now - cur.end < 3000) { beep(); buzz([200, 100, 200]); }
    bar.querySelector('.sr').textContent = `Rest is over. ${cur.next}`;
  }
  if (cur.over && now - cur.over > SHOW_DONE) return stop();
  bar.classList.toggle('over', !!cur.over);
  bar.querySelector('b').textContent = cur.over ? '💪' : clock(left);
  bar.querySelector('strong').textContent = cur.over ? 'Rest is over' : 'Rest';
  bar.querySelector('small').textContent = cur.next;
  bar.querySelector('[data-more]').hidden = !!cur.over;
  bar.querySelector('[data-skip]').textContent = cur.over ? 'OK' : 'Skip';
  bar.querySelector('.rest-fill').style.transform = `scaleX(${cur.over ? 1 : left / cur.total})`;
}
function show() { if (!bar) build(); bar.hidden = false; document.body.classList.add('resting'); clearInterval(tick); tick = setInterval(paint, 250); paint(); stayOn(); }
export function start(secs, next) { readySound(); cur = { end: Date.now() + secs * 1000, total: secs, next }; if (bar) bar.querySelector('.sr').textContent = ''; save(); show(); }
export function stop() { cur = null; clearInterval(tick); letSleep(); save(); if (bar) bar.hidden = true; document.body.classList.remove('resting'); }
// open: what tapping the bar does. Also picks up a rest that was running when the phone closed the app.
export function init(open) {
  onOpen = open;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cur) { paint(); if (cur && !cur.over) stayOn(); } });
  try { const old = JSON.parse(localStorage.getItem(KEY)); if (old?.end > Date.now() && !old.over) { cur = old; show(); } else localStorage.removeItem(KEY); } catch { /* none */ }
}
