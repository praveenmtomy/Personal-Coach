// How much one address can do in a day, and how much new data everyone together can add. Generous: whole mobile networks in India share an address, and so does everyone who comes through Netlify or the old Google address.
// The totals only ever stop new sign-ups, groups and pictures, so nobody can switch chat, backups or sign-in off for other people.
export const LIMITS = { mine: { signup: 60, group: 60, fail: 100, mail: 20, bytes: 150e6 }, all: { signup: 400, group: 400, mail: 250, bytes: 600e6 } };
const READS = new Set(['group_board', 'group_inbox', 'chat_list', 'chat_unread', 'chat_photo', 'photo_get', 'group_mine', 'recipe_list', 'recipe_get', 'block_list']), BACKUP = 3e6, FIELD = 20000;
const grows = (b, act) => ['signup', 'group_create', 'photo_post', 'recipe_save', 'set_avatar'].includes(act) || (act === 'chat_send' && !!b.media);
const no = (error) => ({ push: [], report: null, changed: [], res: { ok: false, error } }), TODAY = 'Too many tries for today. Please try again tomorrow';
// run(body) does the real work. hit(add, max) counts and returns { mine, all, full }. shared = many people behind one address (the old Google address)
export async function limited(body, size, hit, run, shared = false) {
  const act = body && !Array.isArray(body) && body.action, pin = ['signin', 'backup', 'signup', 'reset', 'reset_ask', 'mail_add', 'mail_ok', 'mail_off'].includes(act) || /^admin_/.test(act || ''), count = (add) => hit(add, LIMITS.mine);
  if (act === 'backup' && size > BACKUP) return no('This backup is too big');
  if (!act) (Array.isArray(body) ? body : [body]).forEach((r) => { if (r?.row && typeof r.row === 'object') for (const k in r.row) { const v = r.row[k], t = typeof v === 'object' && v ? JSON.stringify(v) : v, max = k === 'id' ? 200 : FIELD; if (typeof t === 'string' && t.length > max) r.row[k] = t.slice(0, max); } });
  if (READS.has(act)) return run(body);
  const h = await count({ bytes: size, fail: 0, mail: act === 'reset_ask' || act === 'mail_add' ? 1 : 0, signup: act === 'signup' ? 1 : 0, group: act === 'group_create' ? 1 : 0 });
  const over = (k) => h.mine[k] > LIMITS.mine[k], all = (k) => (h.all[k] || 0) > LIMITS.all[k], small = size < 5000 && (shared || act === 'chat_send' || act === 'signin' || act === 'reset'), mail = act === 'reset_ask' || act === 'mail_add';
  if ((over('bytes') && !small) || (act === 'signup' && over('signup')) || (act === 'group_create' && over('group')) || (pin && act !== 'backup' && over('fail'))) return no(TODAY);
  if (mail && (over('mail') || all('mail'))) { if (all('mail')) console.error('TOTAL LIMIT mail'); return no('Too many emails for today. Please try again tomorrow'); }
  if (grows(body, act) && (h.full || all('bytes') || (act === 'signup' && all('signup')) || (act === 'group_create' && all('group')))) { console.error('TOTAL LIMIT', act, JSON.stringify(h.all), h.full ? 'FULL' : ''); return no('FitBurrow is full right now. Please try again tomorrow'); }
  const out = await run(body), wrong = pin && out.res && !out.res.ok && /PIN|sign-in|code|Not allowed|No account|Too many tries/i.test(out.res.error || '');
  if (wrong || !out.res?.ok || (mail && !out.mail)) await count({ ...(wrong ? { fail: 1 } : {}), ...(out.res?.ok ? {} : { bytes: -size }), ...(mail && !out.mail ? { mail: -1 } : {}), ...(act === 'signup' && !out.res?.ok ? { signup: -1 } : {}) });
  return out;
}
