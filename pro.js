// Free and Pro: the words and the screen. The rules and prices are in backend/google-sheet-sync.gs (PRO), paying is in supabase/functions/api/pay.js.
// While Pro is switched off on the server, it sends nothing about it and none of this ever shows.
import * as db from './db.js';
import * as sync from './sync.js';
import * as account from './account.js';
export const get = () => db.get('kv', 'pro').catch(() => null);
const shop = () => !window.Capacitor?.isNativePlatform?.(); // the store apps may not sell through another payment page
export const money = (cents, cur = 'AUD') => { const v = (cents / 100).toFixed(cents % 100 ? 2 : 0); return cur === 'AUD' ? 'A$' + v : `${v} ${cur}`; };
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const total = (n) => (n === 2 ? 'You and 1 friend' : `${n} people`);
// Under the name of a new group: how many people fit in it. Nothing for the first one, so starting stays light
export const newNote = (p) => (p && !p.active && p.next === p.offer.second ? `<div class="note"><b>Your second group fits ${p.next === 2 ? 'you and one friend' : p.next + ' people'}.</b> Want more people in it? <button type="button" class="linkish pro-in" data-pro>See Pro</button></div>` : '');
// On the invite screen: only once it gets close
export function roomNote(r, owner, p) {
  if (!r || r.max >= 100 || (r.n < r.max - 1)) return ''; const left = r.max - r.n;
  if (left > 0) return `<p class="kv">There's room for ${left} more ${left === 1 ? 'person' : 'people'}.</p>`;
  if (!owner) return '<div class="note"><b>This group is full right now.</b> Ask the person who started it to make room.</div>';
  return `<div class="note"><b>This group is full</b> (${r.max} people, you included). ${p?.active ? 'That\'s the most a group can have.' : `With Pro it fits ${p?.offer?.people || 30}.<button type="button" class="btn primary wide" data-pro style="margin-top:10px">See Pro</button>`}</div>`;
}
export const isFull = (r) => !!r && r.n >= r.max;
export const rowHtml = (p) => (p ? `<h2>Free and Pro</h2><button class="btn wide" id="set-pro">${p.active ? 'You have Pro ✓' : 'You\'re on Free. See Pro'}</button>` : '');

const row = (name, a, b) => `<tr><td>${name}</td><td>${a}</td><td>${b}</td></tr>`;
function sellHtml(p, plan, why) {
  const o = p.offer, m = (k) => money(o[k], o.currency), year = plan === 'year', save = Math.round((1 - o.year / (o.month * 12)) * 100);
  return `${why ? `<p>${why}</p>` : ''}
    <table class="pro-t"><thead><tr><th></th><th>Free</th><th>Pro</th></tr></thead><tbody>
      ${row('First group you start', total(o.first), total(o.people))}${row('Second group', total(o.second), total(o.people))}${row('More groups', '–', `Up to ${o.groups}`)}${row('Join friends\' groups', '✓', '✓')}</tbody></table>
    <p class="kv">Only you pay. Everyone you invite joins for free.</p>
    ${shop() ? `<div class="seg" role="radiogroup" aria-label="How to pay">${[['year', 'Yearly'], ['month', 'Monthly']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${plan === k}" class="${plan === k ? 'on' : ''}" data-plan="${k}">${l}</button>`).join('')}</div>
    <p class="pro-p"><b>${m(plan)}</b> a ${plan}${year && save > 0 ? `<small>${save}% less than paying monthly</small>` : '<small>&nbsp;</small>'}</p>
    <p class="err" id="pro-err" role="alert"></p><button class="btn primary big wide" id="pro-go">Go Pro</button>
    <p class="kv small">Renews every ${plan} until you stop it, which you can do here any time. You pay on Stripe's secure page, so FitBurrow never sees your card.</p>`
    : '<p class="note">Pro can\'t be bought in this app yet.</p>'}`;
}
const haveHtml = (p) => `<p class="lead">You have Pro ✓</p><p>Start up to ${p.offer.groups} groups, with up to ${p.offer.people} people in each.</p>
    <p class="note">${p.status === 'past_due' ? '<b>Your last payment didn\'t go through.</b> Check your card so you don\'t lose Pro.' : p.ends ? `<b>Pro stops on ${day(p.renews)}.</b> You won't be charged again. Everyone stays in your groups, but new people only fit where Free has room.` : `Your ${p.plan === 'year' ? 'yearly' : 'monthly'} plan renews on ${day(p.renews)}.`}</p>
    <p class="err" id="pro-err" role="alert"></p>${shop() ? '<button class="btn wide" id="pro-man">Change card, see receipts or stop Pro</button>' : ''}`;
// ui: { sheet, toast, signin(then), changed() }. why: one line on what brought them here
export async function open(ui, why = '') {
  let p = await get(), plan = 'year', shown = ''; if (!p) return;
  const $ = (id) => document.getElementById(id), here = () => $('pro-box'), go = async (btn, call) => {
    const was = btn.textContent, err = $('pro-err'); btn.disabled = true; btn.textContent = 'Opening…'; err.textContent = '';
    try { const j = await call((await account.get())?.pin_hash || ''); try { localStorage.setItem('proWait', Date.now()); } catch { /* none */ } location.href = j.url; setTimeout(() => { btn.disabled = false; btn.textContent = was; }, 4000); }
    catch (e) { btn.disabled = false; btn.textContent = was; if (e.more?.have) return check(ui, true); err.textContent = e.message + '.'; }
  };
  const start = async (btn) => {
    if (!(await account.get())) return ui.signin(() => open(ui, 'Your sign-in is saved. Now you can go Pro.'), 'So you keep Pro on a new phone, save a sign-in first.');
    return go(btn, (pin) => sync.proStart(plan, pin));
  };
  const draw = () => {
    shown = JSON.stringify(p); ui.sheet(`<div class="sheet-head"><h2>FitBurrow Pro</h2><button class="btn small" data-close>Close</button></div><div id="pro-box">${p.active ? haveHtml(p) : sellHtml(p, plan, why)}</div>`);
    document.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => { plan = b.dataset.plan; draw(); }));
    $('pro-go')?.addEventListener('click', (e) => start(e.target)); $('pro-man')?.addEventListener('click', (e) => go(e.target, (pin) => sync.proManage(pin)));
  };
  draw();
  try { const n = await sync.proStatus(p.active); if (n && here() && JSON.stringify(n) !== shown) { p = n; draw(); ui.changed(); } } catch { /* offline: what the phone knows */ }
}
// Back from paying or from Stripe's page. wait: they just paid, so give it a few tries
export async function check(ui, wait) {
  const had = (await get())?.active; let p = null;
  for (let i = 0; i < (wait ? 5 : 1); i++) { try { p = await sync.proStatus(true); } catch { /* try again */ } if (p?.active) break; if (wait && i < 4) await new Promise((r) => setTimeout(r, 1500)); }
  if (!p) return; ui.changed();
  if (p.active) try { localStorage.removeItem('proWait'); } catch { /* none */ }
  if (p.active && !had) { ui.toast('You have Pro. Thank you! 🎉'); return open(ui); }
  if (wait && !p.active) ui.toast('Your payment isn\'t confirmed yet. Look again in Settings in a minute.');
}
// They may come back by closing Stripe's page instead of through its button
export function returned(ui) { let t = 0; try { t = Number(localStorage.getItem('proWait')) || 0; } catch { /* none */ } if (!t) return; if (Date.now() - t > 36e5) { localStorage.removeItem('proWait'); return; } if (Date.now() - t > 3000) check(ui, false); }
