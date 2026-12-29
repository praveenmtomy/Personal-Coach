// How much one address, and everyone together, can do in a day. Generous: whole mobile networks in India share an address, and so does everyone who comes through Netlify or the old Google address
export const LIMITS = { mine: { signup: 60, group: 60, fail: 100, bytes: 150e6 }, all: { signup: 400, group: 400, fail: 1000, bytes: 600e6 } };
const READS = new Set(['group_board', 'group_inbox', 'chat_list', 'chat_unread', 'recipe_list', 'recipe_get', 'block_list', 'signin']), PIN = new Set(['signin', 'backup', 'signup']), GROWS = new Set(['signup', 'group_create', 'photo_post', 'chat_photo', 'recipe_save', 'set_avatar']);
const BACKUP = 3e6, FIELD = 20000, no = (error) => ({ push: [], report: null, changed: [], res: { ok: false, error } });
// run(body) does the real work. hit(add) counts and returns { mine, all, full }
export async function limited(body, size, hit, run) {
  const act = body && !Array.isArray(body) && body.action, pin = PIN.has(act) || /^admin_/.test(act || '');
  if (act === 'backup' && size > BACKUP) return no('This backup is too big');
  if (!act) (Array.isArray(body) ? body : [body]).forEach((r) => { if (r?.row && typeof r.row === 'object') for (const k in r.row) { const v = r.row[k], t = typeof v === 'object' && v ? JSON.stringify(v) : v; if (typeof t === 'string' && t.length > (k === 'id' ? 200 : FIELD)) r.row[k] = t.slice(0, k === 'id' ? 200 : FIELD); } });
  if (READS.has(act) && !pin) return run(body);
  const h = await hit({ bytes: READS.has(act) ? 0 : size, signup: act === 'signup' ? 1 : 0, group: act === 'group_create' ? 1 : 0 });
  const over = (k) => (h.mine[k] || 0) > LIMITS.mine[k] || (h.all[k] || 0) > LIMITS.all[k];
  if (over('bytes') || (act === 'signup' && over('signup')) || (act === 'group_create' && over('group')) || (pin && over('fail'))) { console.error('limit', act || 'records', JSON.stringify(h)); return no('Too many tries for today. Please try again tomorrow'); }
  if (h.full && GROWS.has(act)) { console.error('FULL'); return no('FitBurrow is full right now. Please try again tomorrow'); }
  const out = await run(body);
  if (pin && out.res && !out.res.ok && /PIN|sign-in|Not allowed|No account|Too many tries/i.test(out.res.error || '')) await hit({ fail: 1 });
  return out;
}
