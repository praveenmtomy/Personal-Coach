// Tap-first inputs: numbers, choices and notes that don't need a keyboard.
// Each one keeps its value in a hidden <input name="…">, so forms read it like any other field.
// A "change" event fires on that input whenever the person changes the value.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const places = (step) => (String(step).split('.')[1] || '').length;
const tidy = (v, step) => +v.toFixed(places(step));
const fire = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));

/* ---------- numbers: big − and + (hold to go faster) and an optional slider ---------- */
// lo/hi = what the slider covers, min/max = what is allowed. An empty val shows "Slide to set" until it is touched.
// by = how much one tap of − or + moves it, if that is more than the slider's step.
// unit 'ft' = the value is in inches and shows as "5 ft 7 in".
// units = { of, on, opts: [[key, label]] } adds a small unit switch under the label; app.js handles the tap on [data-setu].
// base + baseWord ("last time") adds a line such as "Down 0.4 kg from last time".
const words = (v, unit) => (unit === 'ft' ? `${Math.floor(v / 12)} ft ${v % 12} in` : `${v} ${unit}`.trim());
const face = (v, unit) => (v == null ? '<b>Slide to set</b>' : unit === 'ft' ? `<b>${Math.floor(v / 12)}</b> <span>ft</span> <b>${v % 12}</b> <span>in</span>` : `<b>${v}</b> <span>${esc(unit)}</span>`);
const unitSwitch = ({ of, on, opts }, label) => `<div class="seg tnum-u" role="radiogroup" aria-label="${esc(label)} in">${opts.map(([k, l, long]) => `<button type="button" role="radio" aria-checked="${k === on}" aria-label="${esc(long)}" class="${k === on ? 'on' : ''}" data-setu="${of}" data-u="${k}">${l}</button>`).join('')}</div>`;
export function numField({ name = '', label, val, unit = '', min = 0, max = 999, step = 1, lo, hi, start, by, base, baseWord = 'last time', attrs = '', cls = '', note = '', units = null }) {
  const v = val === '' || val == null ? null : +val, slide = lo != null, at = v ?? start ?? (slide ? (lo + hi) / 2 : min);
  if (slide && v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return `<div class="tnum ${v == null ? 'unset' : ''} ${cls}" data-tnum data-min="${min}" data-max="${max}" data-step="${step}" data-by="${by || step}" data-at="${at}" data-unit="${esc(unit)}" ${base != null ? `data-base="${base}" data-bw="${esc(baseWord)}"` : ''} role="group" aria-label="${esc(label)}">
    <div class="tnum-l">${esc(label)}${note ? ` <small>${esc(note)}</small>` : ''}${units ? unitSwitch(units, label) : ''}</div>
    <div class="tnum-r"><button type="button" class="tnum-b" data-d="-1" aria-label="${esc(label)}, less">−</button>
      <div class="tnum-v" aria-live="polite">${face(v, unit)}</div>
      <button type="button" class="tnum-b" data-d="1" aria-label="${esc(label)}, more">+</button></div>
    ${slide ? `<input type="range" min="${lo}" max="${hi}" step="${step}" value="${at}" aria-label="${esc(label)}${unit === 'ft' ? ' in feet and inches' : unit ? ' in ' + esc(unit) : ''}"${v != null ? ` aria-valuetext="${esc(words(v, unit))}"` : ''}>` : ''}
    <p class="tnum-n">${base != null && v != null ? esc(diffText(v, base, unit, step, baseWord)) : ''}</p>
    <input type="hidden" name="${esc(name)}" data-num value="${v ?? ''}" ${attrs}></div>`;
}
function diffText(v, base, unit, step, word) {
  const d = tidy(v - base, step);
  return !d ? `Same as ${word}` : `${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)} ${unit} from ${word}`;
}
function setNum(box, v, quiet) {
  const d = box.dataset, step = +d.step; v = tidy(clamp(v, +d.min, +d.max), step);
  const h = box.querySelector('[data-num]'), r = box.querySelector('[type=range]');
  d.at = v; h.value = v; box.classList.remove('unset'); box.querySelector('.tnum-v').innerHTML = face(v, d.unit);
  if (r) { if (v < +r.min) r.min = v; if (v > +r.max) r.max = v; r.value = v; r.setAttribute('aria-valuetext', words(v, d.unit)); }
  if (d.base != null) box.querySelector('.tnum-n').textContent = diffText(v, +d.base, d.unit, step, d.bw);
  if (!quiet) fire(h);
}

/* ---------- pick one, with "my own" as the only way to the keyboard ---------- */
export function pickField({ name, val = '', opts, own = 'Type my own', max = 80, ph = '', optional = false, attrs = '', label = '' }) {
  const list = opts.map((o) => (Array.isArray(o) ? o : [o, o])), custom = own && val && !list.some(([v]) => String(v) === String(val));
  return `<div class="tpick" data-tpick ${optional ? 'data-opt' : ''} role="group" aria-label="${esc(label)}"><div class="tchips">${list.map(([v, l]) => chip(v, l, String(v) === String(val))).join('')}${own ? `<button type="button" class="chip ${custom ? 'on' : ''}" data-own aria-pressed="${!!custom}">${esc(own)}</button>` : ''}</div>
    ${own ? `<span class="field tpick-own" ${custom ? '' : 'hidden'}><input data-owntext maxlength="${max}" value="${custom ? esc(val) : ''}" placeholder="${esc(ph)}" aria-label="${esc(label || own)}"></span>` : ''}
    <input type="hidden" name="${esc(name)}" value="${esc(val)}" ${attrs}></div>`;
}
const chip = (v, l, on) => `<button type="button" class="chip ${on ? 'on' : ''}" data-v="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`;
const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };

/* ---------- a short text that is already filled in: "Friends see you as Maya · Change" ---------- */
export function revealField({ name, val = '', before, label, max = 30, attrs = '' }) {
  return `<div class="treveal ${val ? '' : 'open'}" data-treveal><p><span>${esc(before)} <b>${esc(val)}</b></span><button type="button" class="linkish" data-reveal>Change</button></p>
    <label>${esc(label)}<span class="field"><input name="${esc(name)}" value="${esc(val)}" maxlength="${max}" autocomplete="off" ${attrs}></span></label></div>`;
}

/* ---------- notes: tap what fits; typing or talking is extra ---------- */
// Saved as plain text, "Felt strong, Tired · my own words", so old notes and the backup keep working.
// groups = [{ label, opts, one }]; one = only one choice in that group
const SEP = ' · ';
export function splitNote(text, opts) {
  const t = String(text || '').trim(); if (!t) return { on: [], own: '' };
  const i = t.indexOf(SEP), head = (i < 0 ? t : t.slice(0, i)).split(', ');
  if (head.every((x) => opts.includes(x))) return { on: head, own: i < 0 ? '' : t.slice(i + SEP.length) };
  return { on: [], own: t };
}
export function noteField({ name = '', val = '', groups, attrs = '', ph = 'Anything else…', max = 500, mic = '', label = 'Note' }) {
  const all = groups.flatMap((g) => g.opts), { on, own } = splitNote(val, all);
  return `<div class="tnote" data-tnote>${groups.map((g) => `<div class="tnote-g" role="group" aria-label="${esc(g.label)}" ${g.one ? 'data-one' : ''}><p class="lbl">${esc(g.label)}${g.hint ? ` <small>${esc(g.hint)}</small>` : ''}</p><div class="tchips">${g.opts.map((o) => chip(o, o, on.includes(o))).join('')}</div></div>`).join('')}
    <button type="button" class="linkish tnote-more" data-more ${own ? 'hidden' : ''}>＋ Say or type a note</button>
    <div class="tnote-own" ${own ? '' : 'hidden'}><textarea class="ta" rows="2" maxlength="${max}" placeholder="${esc(ph)}" aria-label="${esc(label)}">${esc(own)}</textarea>${mic}</div>
    <input type="hidden" name="${esc(name)}" value="${esc(val)}" ${attrs}></div>`;
}
function readNote(box) {
  const on = [...box.querySelectorAll('.chip.on')].map((b) => b.dataset.v).join(', '), own = box.querySelector('textarea').value.trim();
  return [on, own].filter(Boolean).join(SEP);
}

/* ---------- PIN pad: the real password field stays, so saved PINs can still be filled in ---------- */
export const pinPad = () => `<div class="pinpad" data-pinpad role="group" aria-label="PIN keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-pk="${n}">${n}</button>`).join('')}<span></span><button type="button" data-pk="0">0</button><button type="button" data-pk="back" aria-label="Delete the last digit">⌫</button></div>`;

/* ---------- press and hold for something that can't be undone ---------- */
export function bindHold(btn, ms, done) {
  let t = 0;
  const start = (e) => { if (btn.disabled || t || e.repeat) return; btn.style.setProperty('--hold', ms + 'ms'); btn.classList.add('holding'); t = setTimeout(() => { stop(); done(); }, ms); };
  const stop = () => { clearTimeout(t); t = 0; btn.classList.remove('holding'); };
  btn.addEventListener('pointerdown', start);
  for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) btn.addEventListener(e, stop);
  btn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); start(e); } });
  btn.addEventListener('keyup', stop);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ---------- one set of listeners for the whole app ---------- */
let holdT = 0, held = null;
const nudge = (b, quiet) => { const box = b.closest('[data-tnum]'), d = box.dataset; setNum(box, box.classList.contains('unset') ? +d.at : +d.at + b.dataset.d * d.by, quiet); };
const endHold = () => { clearTimeout(holdT); holdT = 0; };
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('.tnum-b'); held = null; if (!b) return;
  let n = 0; const go = () => { if (!b.isConnected) return; held = b; nudge(b, true); holdT = setTimeout(go, ++n > 12 ? 45 : 110); };
  endHold(); holdT = setTimeout(go, 450);
});
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => { endHold(); if (held) { const h = held.closest('[data-tnum]').querySelector('[data-num]'); if (h.isConnected) fire(h); if (e === 'pointercancel') held = null; } });
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.tnum-b')) e.preventDefault(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button'); if (!b) return;
  if (b.matches('.tnum-b')) { if (held === b) { held = null; return; } nudge(b); return; }
  if (b.matches('[data-reveal]')) { const r = b.closest('[data-treveal]'); r.classList.add('open'); r.querySelector('input').focus(); return; }
  if (b.matches('[data-more]')) { b.hidden = true; const o = b.nextElementSibling; o.hidden = false; return; }
  if (b.matches('[data-pk]')) {
    const all = [...b.closest('form').querySelectorAll('.pinf')], k = b.dataset.pk;
    let f = k === 'back' ? [...all].reverse().find((x) => x.value) : all.find((x) => x.value.length < 6);
    if (!f) return;
    f.value = k === 'back' ? f.value.slice(0, -1) : f.value + k; fire(f);
    all.forEach((x) => x.closest('.field').classList.toggle('cur', x === (all.find((y) => y.value.length < 6) || null))); return;
  }
  const p = b.closest('[data-tpick]');
  if (p && b.matches('.chip')) {
    const h = p.querySelector('[type=hidden]'), own = p.querySelector('.tpick-own'), off = 'opt' in p.dataset && b.classList.contains('on');
    p.querySelectorAll('.chip').forEach((x) => press(x, x === b && !off));
    if (own) own.hidden = !('own' in b.dataset) || off;
    h.value = off ? '' : 'own' in b.dataset ? own.querySelector('input').value.trim() : b.dataset.v;
    if (own && !own.hidden) own.querySelector('input').focus();
    fire(h); return;
  }
  const n = b.closest('[data-tnote]');
  if (n && b.matches('.chip')) {
    const on = !b.classList.contains('on'), g = b.closest('.tnote-g');
    if (on && 'one' in g.dataset) g.querySelectorAll('.chip').forEach((x) => press(x, false));
    press(b, on); const h = n.querySelector('[type=hidden]'); h.value = readNote(n); fire(h);
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches?.('[data-tnum] [type=range]')) setNum(t.closest('[data-tnum]'), +t.value, true);
  else if (t.matches?.('[data-owntext]')) t.closest('[data-tpick]').querySelector('[type=hidden]').value = t.value.trim();
  else if (t.matches?.('[data-tnote] textarea')) { const n = t.closest('[data-tnote]'); n.querySelector('[type=hidden]').value = readNote(n); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches?.('[data-tnum] [type=range]')) setNum(t.closest('[data-tnum]'), +t.value);
  else if (t.matches?.('[data-owntext]')) fire(t.closest('[data-tpick]').querySelector('[type=hidden]'));
  else if (t.matches?.('[data-tnote] textarea')) { const n = t.closest('[data-tnote]'), h = n.querySelector('[type=hidden]'); h.value = readNote(n); fire(h); }
});
