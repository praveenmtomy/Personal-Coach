// Who is active today, on this phone's calendar. The Sheet lives in one time zone, so its "today" can already be
// tomorrow (or still be yesterday) for the person looking. days = the days logged on this phone, for the person's own room.
// Safe to run twice on the same board: the server's own answers are kept in "was".
const gap = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
export function onMyDay(b, today, days) {
  for (const x of b?.people || []) {
    const was = (x.was ??= { on: !!x.activeToday, here: !!x.here, quiet: x.quiet ?? null });
    if (x.me && days && b.week) { x.days = [...new Set([...(x.days || []), ...[...days].filter((d) => d >= b.week && d <= today)])].sort(); x.count = x.days.length; }
    const seen = [x.last, ...(x.days || [])].filter(Boolean);
    x.activeToday = seen.length ? seen.some((d) => d >= today) : was.on;
    // still the same day on that person's own clock (from script v87), or logged on this phone a moment ago
    if (was.here || (x.me && days?.has(today))) x.activeToday = true;
    x.quiet = x.activeToday ? 0 : was.quiet && b.today ? Math.max(0, was.quiet + gap(today, b.today)) : was.quiet;
  }
  return b;
}
// "Today", "Yesterday" or the weekday. A friend further east can already be on tomorrow's date: that is still today here
export const dayName = (d, today) => { const n = gap(today, d); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }); };
