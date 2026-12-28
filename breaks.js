// Taking a break (holiday, sick days) and coming back. A break is {from, until}: first and last day off, until '' = until I'm back.
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => new Date(s + 'T12:00:00');
export const today = () => ymd(new Date());
export const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const monday = (s) => shift(s, -((parse(s).getDay() + 6) % 7));
export const AWAY = 5; // days without anything logged before Home says "Welcome back"

export const on = (list, day) => (list || []).find((b) => b.from <= day && (!b.until || b.until >= day));
export const current = (list) => on(list, today());
export const inWeek = (list, mon) => (list || []).some((b) => b.from <= shift(mon, 6) && (!b.until || b.until >= mon));
export const add = (list, from, until = '') => [...(list || []), { from, until }].slice(-12);
// "I'm back": today is a normal day again
export const end = (list) => { const t = today(), y = shift(t, -1); return (list || []).flatMap((b) => (b.until && b.until < t ? [b] : b.from > y ? [] : [{ ...b, until: y }])); };
// An "until I'm back" break ends by itself with the next workout or walk
export const settle = (list, last) => (list || []).map((b) => (!b.until && last > b.from ? { ...b, until: shift(last, -1) } : b));
// Been away: nothing for some days, or a break has just finished and nothing has been done since
export function backAfter(list, last) {
  const t = today(); if (!last || last >= t || current(list)) return false;
  return last <= shift(t, -AWAY) || (list || []).some((b) => b.until && b.until >= last && b.until < t);
}
