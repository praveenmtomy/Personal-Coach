// Weights people wear while they train (wrist, arm, leg or vest): one question, all taps.
// A record is { brand, items: [{ place, kg }] } with kg for ONE side (the vest is one piece), or { none: true }.
import { bodyMap } from './bodymap.js';
import { unit, wt, shown, toKg } from './units.js';

const PLACES = { torso: 'Chest or vest', upperArms: 'Upper arms', wrists: 'Wrists', thighs: 'Thighs', calves: 'Lower legs' };
const BRANDS = ['Kilogear', 'Bala', 'Another brand', 'Not sure'];
const START = { torso: 5, upperArms: 0.5, wrists: 0.5, thighs: 1, calves: 0.5 }, MAX = { torso: 30, upperArms: 3, wrists: 3, thighs: 5, calves: 5 };
const LB4 = 0.11339809; // Kilogear pieces are a quarter pound
const has = (w) => !!w?.items?.length;

// bands on the front figure: [x from the centre, y] to [x, y], width; mirrored
const BANDS = { upperArms: [[43, 128], [62, 122], 13], wrists: [[66, 190], [81, 186], 13], thighs: [[12, 243], [36, 243], 14], calves: [[14, 332], [29, 332], 13] };
function spot(p, on) {
  const c = `class="wn-s ${on ? 'on' : ''}" data-wp="${p}"`;
  if (p === 'torso') return `<g ${c}><path class="v" d="M66,92 L80,82 L95,96 L110,82 L124,92 L123,158 L67,158 Z"/></g>`;
  const [a, b, w] = BANDS[p];
  return `<g ${c}>${[1, -1].map((k) => { const d = `M${95 + k * a[0]},${a[1]} L${95 + k * b[0]},${b[1]}`; return `<path class="hit" d="${d}"/><path class="e" stroke-width="${w + 4}" d="${d}"/><path class="f" stroke-width="${w}" d="${d}"/>`; }).join('')}</g>`;
}
function figure(on, all) {
  return bodyMap([], [], { view: 'front', labels: false }).replace(/aria-label="[^"]*"/, `aria-label="${on.length ? 'Weights worn on: ' + on.map((p) => PLACES[p]).join(', ') : 'Body figure, nothing picked yet'}"`)
    .replace('</svg>', Object.keys(PLACES).filter((p) => all || on.includes(p)).map((p) => spot(p, on.includes(p))).join('') + '</svg>');
}
export const wornText = (w) => has(w) ? w.items.map((x) => `${PLACES[x.place]}, ${wt(x.kg, 2)}${x.place === 'torso' ? '' : ' each'}`).join(' · ') : '';
const summary = (w) => `<div class="wn-last"><div class="wn-mini">${figure(w.items.map((x) => x.place), false)}</div><div><b>${w.items.map((x) => `${PLACES[x.place]}, ${wt(x.kg, 2)}${x.place === 'torso' ? '' : ' each'}`).join('<br>')}</b><span class="kv">${w.brand && w.brand !== 'Not sure' ? w.brand : ''}</span></div></div>`;
export const wornCard = (w, attr) => has(w) ? `<div class="note wn-card">${summary(w)}<button class="btn small" ${attr}>Change</button></div>` : '';

// Next weight up or down. Kilogear moves in its own pieces, other brands in round numbers of the unit shown. dir 0 = nearest step.
export function nextKg(kg, dir, brand, place) {
  const max = MAX[place];
  if (brand === 'Kilogear') { const n = Math.min(Math.floor(max / LB4), Math.max(1, Math.round(kg / LB4) + dir)); return Math.round(n * LB4 * 1000) / 1000; }
  const big = kg > 5 || (kg >= 4.9 && dir > 0), step = unit() === 'lb' ? (big ? 2 : 0.5) : big ? 1 : 0.25, v = shown(kg, 3);
  const n = Math.max(1, Math.round(v / step) + dir), out = toKg(n * step);
  return out > max ? kg : out;
}

// Draws the question inside root and walks through it.
//   last: what they wore last time · old: the record being changed · save(record) · never(): stop asking · done(record): text to show after saving
export function askWorn(root, { title = 'Did you wear weights today?', last, old, save, never, done, onUnit }) {
  let brand = (old || last)?.brand || '', kgs = Object.fromEntries(((has(old) ? old : has(last) ? last : null)?.items || []).map((x) => [x.place, x.kg]));
  const order = () => Object.keys(PLACES).filter((p) => p in kgs), on = (s, fn) => root.querySelectorAll(s).forEach((b) => b.addEventListener('click', () => fn(b)));
  // while picking, the rest of the sheet steps aside
  const show = (html, busy) => { root.innerHTML = html; root.parentElement.classList.toggle('wn-busy', !!busy); if (busy === 'top') root.scrollIntoView({ block: 'start' }); };
  let sending = false;
  const finish = async (rec) => { if (sending) return; sending = true; try { await save(rec); show(await done?.(rec) || ''); } catch { sending = false; root.insertAdjacentHTML('beforeend', '<p class="err">Couldn\'t save. Please try again.</p>'); } };
  const none = () => finish({ none: true });
  const start = () => {
    if (has(last)) {
      show(`<div class="note wn-ask"><h3>Same weights as last time?</h3>${summary(last)}<button type="button" class="btn primary wide" data-same>Yes, the same</button><div class="wn-two"><button type="button" class="btn" data-yes>Different</button><button type="button" class="btn" data-no>None today</button></div></div>`);
      on('[data-same]', () => finish({ brand: last.brand, items: last.items }));
    } else {
      show(`<div class="note wn-ask"><h3>${title}</h3><p class="kv">Wrist, arm, leg or vest weights.</p><div class="wn-two"><button type="button" class="btn" data-no>No</button><button type="button" class="btn primary" data-yes>Yes</button></div>${never ? '<button type="button" class="linkish" data-never>I never wear them, don\'t ask</button>' : ''}</div>`);
      on('[data-never]', async () => { await never(); show('<p class="kv">OK, we won\'t ask again. You can turn it back on in Settings.</p>'); });
    }
    on('[data-yes]', where); on('[data-no]', none);
  };
  const where = (first) => {
    const p = order();
    show(`<div class="wn-head"><h2>Where did you wear them?</h2>${old ? '' : '<button type="button" class="btn small" data-back>Back</button>'}</div><p class="kv">Tap the body or the names.</p>
      <div class="wn-fig">${figure(p, true)}</div><div class="pick-row bm-chips">${Object.entries(PLACES).map(([k, l]) => `<button type="button" class="chip ${k in kgs ? 'on' : ''}" aria-pressed="${k in kgs}" data-wp="${k}">${l}</button>`).join('')}</div>
      <button type="button" class="btn primary wide" data-next ${p.length ? '' : 'disabled'}>Next</button>${old ? '<button type="button" class="btn wide" data-no style="margin-top:8px">I wore none</button>' : ''}`, first ? 'top' : true);
    on('[data-wp]', (b) => { const k = b.dataset.wp; if (k in kgs) delete kgs[k]; else kgs[k] = START[k]; where(false); });
    on('[data-back]', start); on('[data-next]', heavy); on('[data-no]', none);
  };
  const heavy = (first) => {
    for (const p of order()) kgs[p] = nextKg(kgs[p], 0, brand, p);
    show(`<div class="wn-head"><h2>How heavy?</h2><button type="button" class="btn small" data-back>Back</button></div>
      <h3 class="h3">Which brand?</h3><div class="pick-row wn-brand">${BRANDS.map((b) => `<button type="button" class="chip ${b === brand ? 'on' : ''}" aria-pressed="${b === brand}" data-b="${b}">${b}</button>`).join('')}</div>
      <div class="wn-unit"><span>Show in</span><div class="seg" role="radiogroup" aria-label="Unit">${['kg', 'lb'].map((u) => `<button type="button" role="radio" aria-checked="${unit() === u}" class="${unit() === u ? 'on' : ''}" data-u="${u}">${u}</button>`).join('')}</div></div>
      ${order().map((p) => `<div class="note"><h3>${PLACES[p]}${p === 'torso' ? '' : ', each side'}</h3><div class="wn-step"><button type="button" data-p="${p}" data-d="-1" aria-label="Lighter">−</button><p aria-live="polite"><b>${wt(kgs[p], 2)}</b>${p === 'torso' ? '' : `<span class="kv">${wt(kgs[p] * 2, 2)} in total</span>`}</p><button type="button" data-p="${p}" data-d="1" aria-label="Heavier">+</button></div></div>`).join('')}
      <button type="button" class="btn primary wide" data-save>Save</button>`, first ? 'top' : true);
    on('[data-b]', (b) => { brand = b.dataset.b; heavy(false); });
    on('[data-u]', async (b) => { await onUnit(b.dataset.u); heavy(false); });
    on('[data-d]', (b) => { const { p, d } = b.dataset; kgs[p] = nextKg(kgs[p], +d, brand, p); heavy(false); root.querySelector(`[data-p="${p}"][data-d="${d}"]`)?.focus({ preventScroll: true }); });
    on('[data-back]', where); on('[data-save]', () => finish({ brand, items: order().map((place) => ({ place, kg: kgs[place] })) }));
  };
  if (old) where(); else start();
}
