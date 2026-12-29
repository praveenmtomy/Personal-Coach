// Together today: the next plan ("Who's in?") and one question a day, on one card in each group.
// A plan is a moment (at) plus how far the planner's clock is from UTC (off), so people elsewhere see both times.
export const WHAT = { walk: ['🚶', 'Walk'], run: ['🏃', 'Run'], tennis: ['🎾', 'Tennis'], swim: ['🏊', 'Swim'], coffee: ['☕', 'Coffee'] };
export const WHERE = { park: ['The park', 'at the park'], mine: ['My place', ''], video: ['Video call', 'on a video call'], chat: ['Decide in chat', ''] };
const Q = [ // [id, question, a, b]. The day picks one. Only add at the end, and keep them light: nothing about bodies, money, politics or religion
  ['walk', 'Morning walk or evening walk?', '🌅 Morning', '🌙 Evening'], ['water', 'Beach or mountains?', '🏖️ Beach', '⛰️ Mountains'], ['brew', 'Tea or coffee?', '🍵 Tea', '☕ Coffee'],
  ['move', 'Dance party or quiet stretch?', '💃 Dance', '🧘 Stretch'], ['pet', 'Cats or dogs?', '🐱 Cats', '🐶 Dogs'], ['tune', 'Move to music or to silence?', '🎧 Music', '🤫 Silence'],
  ['bfast', 'Sweet or savoury breakfast?', '🥞 Sweet', '🍳 Savoury'], ['day', 'Early bird or night owl?', '🐦 Early bird', '🦉 Night owl'], ['ball', 'Play it or watch it?', '🎾 Play', '📺 Watch'],
  ['trip', 'Window seat or aisle seat?', '🪟 Window', '🚶 Aisle'], ['rain', 'Rainy day: go out anyway or stay in?', '☔ Go out', '🛋️ Stay in'], ['cook', 'Cook or wash up?', '👩‍🍳 Cook', '🧽 Wash up'],
  ['film', 'Funny film or scary film?', '😂 Funny', '👻 Scary'], ['swim', 'Pool or sea?', '🏊 Pool', '🌊 Sea'], ['call', 'Call or message?', '📞 Call', '💬 Message'],
  ['plan', 'Plan it all or see what happens?', '🗓️ Plan', '🎲 See'], ['view', 'Sunrise or sunset?', '🌄 Sunrise', '🌇 Sunset'], ['read', 'Book or podcast?', '📖 Book', '🎙️ Podcast'],
  ['power', 'Would you rather fly or be invisible?', '🦸 Fly', '🫥 Invisible'], ['stairs', 'Stairs or lift?', '🪜 Stairs', '🛗 Lift'], ['snack', 'Crunchy or creamy snack?', '🥕 Crunchy', '🍦 Creamy'],
  ['ride', 'Bike or skates?', '🚲 Bike', '🛼 Skates'], ['game', 'Board game or card game?', '🎲 Board', '🃏 Cards'], ['time', 'Visit the past or the future?', '🏰 Past', '🚀 Future'],
  ['weather', 'Too hot or too cold?', '🥵 Hot', '🥶 Cold'], ['fruit', 'Mango or berries?', '🥭 Mango', '🍓 Berries'], ['sing', 'Sing in the shower or in the car?', '🚿 Shower', '🚗 Car'],
  ['home', 'City or countryside?', '🏙️ City', '🌾 Countryside'], ['rest', 'Best rest day: nap or stroll?', '😴 Nap', '🚶 Stroll'], ['spice', 'Spicy or mild?', '🌶️ Spicy', '🥛 Mild'],
  ['photo', 'In the photo or behind the camera?', '🤳 In it', '📷 Behind it'], ['shoe', 'Barefoot or slippers at home?', '🦶 Barefoot', '🩴 Slippers'], ['first', 'Hard thing first or easy thing first?', '🏋️ Hard', '🪶 Easy'],
  ['camp', 'Tent or hotel?', '⛺ Tent', '🏨 Hotel'], ['soup', 'Soup or salad?', '🍲 Soup', '🥗 Salad'], ['gift', 'Give a surprise or get one?', '🎁 Give', '🎉 Get'],
  ['team', 'Exercise alone or with company?', '🧍 Alone', '👯 Company'], ['pen', 'Paper list or phone list?', '📝 Paper', '📱 Phone'], ['space', 'Deep sea or outer space?', '🐙 Sea', '🪐 Space'],
  ['bread', 'Rice or bread?', '🍚 Rice', '🍞 Bread'], ['garden', 'Flowers or vegetables?', '🌷 Flowers', '🥕 Vegetables'], ['song', 'Old songs or new songs?', '📻 Old', '🎵 New'],
];
const dayNo = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 864e5);
export function question(day) { const [id, text, a, b] = Q[dayNo(day) % Q.length]; return { id, text, a, b }; }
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
export function pickAnswer(b, me, day, q, pick) { b.daily = (b.daily || []).filter((x) => !(x.who === me && x.day === day)); if (pick) b.daily.push({ who: me, day, q, pick }); }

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
export function dailyHtml(b, me, day, h) {
  const q = question(day), l = (b.daily || []).filter((x) => x.day === day && x.q === q.id), mine = l.find((x) => x.who === me)?.pick, e = h.esc;
  const opt = (k) => {
    if (!mine) return `<button class="btn" data-tg="pick" data-k="${k}">${e(q[k])}</button>`;
    const who = meFirst(l.filter((x) => x.pick === k).map((x) => x.who), me).map((x) => b.people.find((y) => y.id === x)).filter(Boolean);
    return `<button class="tg-a ${mine === k ? 'on' : ''}" data-tg="pick" data-k="${k}" aria-pressed="${mine === k}" aria-label="${e(`${q[k]}: ${names(who.map((x) => (x.me ? 'you' : x.name))) || 'nobody yet'}`)}"><span>${e(q[k])}</span><span class="tg-w">${who.slice(0, 5).map((x) => h.avatar(x.avatar, x.name)).join('')}${who.length > 5 ? `<small>+${who.length - 5}</small>` : ''}</span></button>`;
  };
  return `<div class="tg-q"><p class="tg-k">Question of the day</p><h3>${e(q.text)}</h3><div class="${mine ? '' : 'tg-2'}">${opt('a')}${opt('b')}</div>
    ${mine ? '' : `<p class="tg-k tg-n">${l.length ? `${l.length} answered. Tap to see what they chose.` : 'Be the first to answer.'}</p>`}</div>`;
}
// One card. An older Sheet script sends no plans or answers: then there is no card
export function cardHtml(b, me, day, h) {
  if (!Array.isArray(b?.plans) || !Array.isArray(b.daily)) return '';
  const l = coming(b);
  return `<section class="tg">${l.length ? planHtml(l[0], b, me, h) : ''}
    <button class="tg-m" data-tg="${l.length > 1 ? 'all' : 'add'}">${l.length > 1 ? `See all ${l.length} plans ›` : l.length ? '＋ Plan something else' : '＋ Plan something together'}</button>${dailyHtml(b, me, day, h)}</section>`;
}
// For the list of groups: a plan I haven't answered yet
export function askLine(b, me) { const p = coming(b).find((x) => !x.mine && !mineSays(x, me)); return p ? `${icon(p)} ${title(p, p.by)}, ${dayWord(p.at, Date.now()).replace(/^To/, 'to')}, ${clock(p.at)}. Are you in?` : ''; }
