// How the app reaches the server. With a BACKUP_URL (a second address for the same server) it changes over by itself when the first one
// is blocked, as India did with Supabase for a week in 2026, and goes back when that one answers again.
import { SYNC_URL, BACKUP_URL } from './config.js';
const SLOW = 7000, PING = 5000, AGAIN = 3600e3; let probe = null, looked = 0;
export const onBackup = () => { try { return !!BACKUP_URL && localStorage.getItem('route') === '2'; } catch { return false; } };
const use = (u) => { try { if (u === BACKUP_URL) localStorage.setItem('route', '2'); else localStorage.removeItem('route'); } catch { /* works it out again next time */ } };
const at = (u, query) => u + (query && u.includes('?') ? '&' + query.slice(1) : query); // the address can have a setting of its own (config.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Is it really our server? (A blocked address can also answer with somebody else's page)
async function ping(u) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), PING);
  try { return (await (await fetch(at(u, '?action=ping'), { cache: 'no-store', signal: c.signal })).json()).app === 'fitburrow'; } catch { return false; } finally { clearTimeout(t); }
}
const both = (a, b) => (probe ||= Promise.all([ping(a), ping(b)]).finally(() => { probe = null; }));
export async function send(query, init = {}) {
  if (!BACKUP_URL) return fetch(at(SYNC_URL, query), init);
  const [a, b] = onBackup() ? [BACKUP_URL, SYNC_URL] : [SYNC_URL, BACKUP_URL];
  if (a === BACKUP_URL && Date.now() - looked > AGAIN) { looked = Date.now(); ping(SYNC_URL).then((ok) => ok && use(SYNC_URL)); }
  const c = new AbortController(), main = fetch(at(a, query), { ...init, signal: c.signal }).then((r) => ({ r }), (e) => ({ e })), first = await Promise.race([main, wait(SLOW)]);
  if (first?.r) return first.r;
  // No answer. Only change over when this address is dead and the other one is alive, so a slow line never sends something twice
  const [here, there] = navigator.onLine ? await both(a, b) : [false, false], late = await Promise.race([main, wait(0)]);
  if (late?.r) return late.r;
  if (here || !there) { const x = await main; if (x.r) return x.r; throw x.e; }
  c.abort(); use(b); looked = Date.now(); return fetch(at(b, query), init);
}
