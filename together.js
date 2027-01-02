// Together today: the next plan ("Who's in?"), on a card in each group.
// A plan is a moment (at) plus how far the planner's clock is from UTC (off), so people elsewhere see both times.
export const WHAT = { walk: ['🚶', 'Walk'], run: ['🏃', 'Run'], tennis: ['🎾', 'Tennis'], golf: ['⛳', 'Golf'], swim: ['🏊', 'Swim'], coffee: ['☕', 'Coffee'] };
export const WHERE = { park: ['The park', 'at the park'], mine: ['My place', ''], video: ['Video call', 'on a video call'], chat: ['Decide in chat', ''] };
export const first = (n) => String(n || 'Someone').trim().split(/\s+/)[0];

const known = (o, k) => (Object.hasOwn(o, k) ? o[k] : null); // someone may type "constructor"
export const icon = (p) => (known(WHAT, p.what) || ['📌'])[0];
export function title(p, by) {
  const w = known(WHAT, p.what)?.[1] || p.what, at = known(WHERE, p.place);
  if (p.place === 'mine') return `${w} at ${first(by)}'s place`;
  return at ? `${w} ${at[1]}`.trim() : p.place ? `${w}, ${p.place}` : w;
}
const dayWord = (d, now) => { const n = Math.round((new Date(d).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(d).toLocaleDateString(undefined, { weekday: 'long' }); };
const clock = (d, o = {}) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...o });
// "Saturday, 8:00 am", and for someone in another time zone also what the clock says where the plan was made
export function when(p, now = Date.now()) {
  const mine = `${dayWord(p.at, now)}, ${clock(p.at)}`; if (p.off === -new Date(p.at).getTimezoneOffset()) return mine;
  const there = new Date(p.at + p.off * 60000), o = { timeZone: 'UTC' };
  return `${mine} your time (${there.toLocaleDateString(undefined, { weekday: 'short', ...o })} ${clock(there, o)} for ${first(p.by)})`;
}
// The chat message. Names the day instead of "tomorrow", because people may read it later
export const chatLine = (p, by) => `${icon(p)} ${title(p, by)}, ${new Date(p.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${clock(p.at)}. Who's in?`;
export const names = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);

export const PLAN_LEFT = 2 * 36e5; // a plan stays up for two hours after it starts
export const coming = (b, now = Date.now()) => (b?.plans || []).filter((p) => p.at > now - PLAN_LEFT).sort((x, y) => x.at - y.at);
export const mineSays = (p, me) => (p.yes.includes(me) ? 'yes' : p.no.includes(me) ? 'no' : '');
export function say(p, me, ans) { p.yes = p.yes.filter((x) => x !== me); p.no = p.no.filter((x) => x !== me); if (ans) p[ans].push(me); }

const nameOf = (b, me) => (id) => (id === me ? 'You' : first(b.people.find((x) => x.id === id)?.name));
const meFirst = (l, me) => [...l].sort((x, y) => (y === me) - (x === me));
export function planHtml(p, b, me, h) {
  const e = h.esc, id = `data-id="${e(p.id)}"`, says = mineSays(p, me), yes = meFirst(p.yes, me), who = nameOf(b, me), face = (x) => { const m = b.people.find((y) => y.id === x); return m ? h.avatar(m.avatar, m.name) : ''; };
  const some = yes.slice(0, 4).map(who), more = yes.length - some.length, line = !yes.length ? 'Nobody yet. Be the first!' : `${names(more ? [...some.slice(0, 3), `${yes.length - 3} others`] : some)} ${yes.length === 1 && yes[0] !== me ? 'is' : 'are'} in`;
  return `<div class="tg-p"><h3>${icon(p)} ${e(title(p, p.by))}</h3><p class="tg-k">${e(when(p))} · ${p.mine ? 'your' : `${e(first(p.by))}'s`} idea</p>
    <p class="tg-f">${yes.slice(0, 5).map(face).join('')}<span>${e(line)}</span></p>${p.no.length ? `<p class="tg-k">${e(names(meFirst(p.no, me).map(who)))} can't make it</p>` : ''}
    ${p.mine ? `<button class="linkish" data-tg="off" ${id}>Call it off</button>`
    : says === 'yes' ? `<p class="tg-y">✓ You're in</p><button class="linkish" data-tg="no" ${id}>Can't make it after all?</button>`
    : says === 'no' ? `<button class="btn wide" data-tg="yes" ${id}>I can come after all</button>`
    : `<div class="tg-2"><button class="btn primary" data-tg="yes" ${id}>I'm in</button><button class="btn" data-tg="no" ${id}>Can't make it</button></div>`}</div>`;
}
// One card. An older Sheet script sends no plans: then there is no card
export function cardHtml(b, me, h) {
  if (!Array.isArray(b?.plans)) return '';
  const l = coming(b);
  return `<section class="tg">${l.length ? planHtml(l[0], b, me, h) : ''}
    <button class="tg-m" data-tg="${l.length > 1 ? 'all' : 'add'}">${l.length > 1 ? `See all ${l.length} plans ›` : l.length ? '＋ Plan something else' : '＋ Plan something together'}</button></section>`;
}
// For the list of groups: a plan I haven't answered yet
export function askLine(b, me) { const p = coming(b).find((x) => !x.mine && !mineSays(x, me)); return p ? `${icon(p)} ${title(p, p.by)}, ${dayWord(p.at, Date.now()).replace(/^To/, 'to')}, ${clock(p.at)}. Are you in?` : ''; }
