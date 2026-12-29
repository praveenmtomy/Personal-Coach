// Buddy week: two people, 7 days. Every active day is one step along the tunnel and 5 steps gets you home, so there is
// always room for rest and a walker and a lifter are equal. Both home = you both win and your shared burrow gets a new
// thing. Otherwise whoever is behind does a small, silly dare. The Sheet script keeps the pairs; steps come from active days.
export const STEPS = 5;
export const DARES = { // small, free, fine from another country, and never about bodies, food or extra exercise
  song: ['🎤', 'Sing the winner a song'], dance: ['🕺', 'Do a silly victory dance for the winner'], selfie: ['🤪', 'Send your silliest selfie'],
  draw: ['✏️', 'Draw a portrait of the winner'], praise: ['📣', 'Praise the winner in the group chat'], pick: ['🎬', 'Let the winner pick what you do together next'],
  none: ['🙂', 'No dare, just for fun'],
};
const dareOf = (k) => DARES[k] || DARES.none;
export const dareText = (k) => dareOf(k).join(' ');
export const SAYS = ['Race you home! 🏃', 'I\'m right behind you 😏', 'Your turn! 🐾', 'Go, go, go! 👏'];
// One new thing for the burrow each time both get home. After the last one it starts being a very full burrow.
export const THINGS = [['🏮', 'a lantern'], ['🧺', 'a picnic basket'], ['🌻', 'a sunflower'], ['🍵', 'a teapot'], ['📚', 'a bookshelf'], ['🎸', 'a guitar'], ['🖼️', 'a family picture'], ['🎈', 'party balloons']];
export const thing = (n) => THINGS[(n - 1) % THINGS.length];

const gap = (a, z) => Math.round((Date.parse(z + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
// What this week looks like for the person holding the phone. myDays = active days on this phone, which can be ahead of the server.
export function info(x, today, myDays = new Set()) {
  const iAsked = !!x.from.me, mine = iAsked || !!x.to.me, a = iAsked || !mine ? x.from : x.to, b = a === x.from ? x.to : x.from; // a = me, when I'm in it
  const count = (p) => Math.min(STEPS, new Set([...(p.days || []), ...(p.me ? [...myDays].filter((d) => d >= x.start && d <= x.end) : [])]).size);
  const n = x.start ? count(a) : 0, m = x.start ? count(b) : 0, left = x.end ? gap(today, x.end) : 0, over = x.status === 'on' && left < 0;
  const result = n === m ? (n === STEPS ? 'home' : 'level') : n > m ? 'won' : 'lost', did = x.done ? x[x.done] : null;
  return { ...x, mine, iAsked, a, b, n, m, left, over, result, dareDone: !!did && did === (n > m ? b : a),
    past: x.past ? { both: x.past.both || 0, me: (iAsked ? x.past.from : x.past.to) || 0, them: (iAsked ? x.past.to : x.past.from) || 0 } : null,
    kind: x.status === 'asked' ? (iAsked ? 'waiting' : 'invite') : x.status === 'on' ? (over ? 'result' : 'live') : x.status, when: left === 0 ? 'Last day' : left === 1 ? '1 day left' : `${left} days left` };
}
const ORDER = ['live', 'invite', 'result', 'waiting', 'no', 'off'];
export const seenKey = (i) => i.id + ':' + i.kind;
// The one thing to show in a group: a running week first, then an invite, then how the last one ended
export const pick = (list, seen) => list.filter((i) => i.mine && !(['result', 'no', 'off'].includes(i.kind) && seen.has(seenKey(i)))).sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind))[0] || null;
export const first = (p) => String(p.name || 'Your friend').trim().split(/\s+/)[0];

// The race: a tunnel each, with the burrow at the end. walk = let the animals walk there (once, not at every redraw)
export function race(i, h, walk) {
  const lane = (p, n) => `<span class="bd-l ${n >= STEPS ? 'home' : ''}"><span class="bd-w">${Array.from({ length: STEPS - 1 }, (_, k) => `<i class="${k < n ? 'on' : ''}" style="left:${(k + 1) * 20}%"></i>`).join('')}
      <span class="bd-a ${walk ? 'walk' : ''}" style="left:${n * 20}%">${h.avatar(p.avatar, p.name)}</span></span><b class="bd-d">🏡</b></span>`;
  return `<span class="bd-r" role="img" aria-label="${h.esc(i.a.me ? 'You' : first(i.a))}: ${i.n} of ${STEPS} steps. ${h.esc(first(i.b))}: ${i.m} of ${STEPS} steps.">${lane(i.a, i.n)}${lane(i.b, i.m)}</span>`;
}
// One friendly line about how it stands
export function line(i) {
  const o = first(i.b);
  if (i.n >= STEPS && i.m >= STEPS) return 'You\'re both home! No dare for anyone 🎉';
  if (i.n >= STEPS) return `You're home! Cheer ${o} on: ${STEPS - i.m} to go`;
  if (i.m >= STEPS) return `${o} is home. ${STEPS - i.n} more and you both win`;
  if (!i.n && !i.m) return 'Who takes the first step?';
  return i.n === i.m ? 'Neck and neck!' : i.n > i.m ? `You're ${i.n - i.m} ahead of ${o}` : `${o} is ${i.m - i.n} ahead. Any walk counts`;
}
export function ending(i) {
  const o = first(i.b), dare = i.dare && i.dare !== 'none' && DARES[i.dare] ? i.dare : '', score = `${Math.max(i.n, i.m)} to ${Math.min(i.n, i.m)}`;
  if (i.result === 'home') { const t = thing(Math.max(1, i.past?.both || 1)); return ['You both got home! 🎉', `Your shared burrow gets ${t[1]} ${t[0]}`]; }
  if (i.result === 'level') return i.n ? ['It\'s a draw!', `${i.n} each, so no dare this time.`] : ['A quiet week for you both', 'No dare. Fancy another go?'];
  if (i.result === 'won') return [`You won, ${score}! 🏆`, !dare ? `Good race with ${o}.` : i.dareDone ? `${o} did the dare 😄` : `${o}'s dare: ${dareText(dare)}`];
  return [`${o} won, ${score}`, !dare ? 'Good race. Next week is a fresh start.' : i.dareDone ? 'You did the dare. Good sport! 😄' : `Your dare: ${dareText(dare)}`];
}
export const burrow = (n) => `<div class="bd-b" role="img" aria-label="${Math.min(n, THINGS.length)} of ${THINGS.length} things in your shared burrow">${THINGS.map(([e], k) => `<span class="${k < n ? 'on' : ''}">${k < n ? e : '?'}</span>`).join('')}</div>`;
