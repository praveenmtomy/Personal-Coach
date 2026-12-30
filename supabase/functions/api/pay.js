// Pro: paying with Stripe. Cards are typed in on Stripe's own page, so no card details ever come here.
// What Stripe says now is always asked for again, never taken from a message, so late, double or mixed-up messages do no harm.
// Works only while PRO_MODE is 'on' (fb.props). A key for real money is refused until PAY_LIVE is '1' (vault), so a test can never charge anyone.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
const HOST = 'https://api.stripe.com/v1/', VERSION = '2025-03-31.basil', DAY = 864e5;
const GRACE = 3 * DAY;     // kept after the paid time ends, in case news of the next payment is late
const PAST_DUE = 14 * DAY; // kept while Stripe tries a failed card again
const LIVE = ['active', 'trialing', 'past_due'], OFF = 'Pro isn\'t open yet', LATER = 'Payments aren\'t answering right now. Try again in a minute';

// { a: { b: [1] } } becomes a[b][0]=1, the way Stripe wants it
export const form = (o, at = '') => Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => { const n = at ? `${at}[${k}]` : k; return typeof v === 'object' ? form(v, n) : `${encodeURIComponent(n)}=${encodeURIComponent(v)}`; }).join('&');
const real = (s) => String(s.PAY_LIVE) === '1', keyOk = (s) => (real(s) ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(s.STRIPE_KEY || '');
async function stripe(opts, method, path, data) {
  if (!keyOk(opts.secrets)) throw new Error('Stripe key missing or of the wrong kind');
  const r = await (opts.fetch || fetch)((opts.stripeHost || HOST) + path, { method, signal: AbortSignal.timeout(12000), headers: { Authorization: 'Bearer ' + opts.secrets.STRIPE_KEY, 'Stripe-Version': VERSION, 'Content-Type': 'application/x-www-form-urlencoded' }, ...(data ? { body: form(data) } : {}) });
  const j = await r.json().catch(() => ({})); if (r.ok) return j;
  const e = new Error(`stripe ${method} ${path.split('/')[0]}: ${r.status} ${j.error?.code || j.error?.type || ''}`); e.gone = r.status === 404; throw e;
}
const idOf = (x) => (x && typeof x === 'object' ? x.id : x) || '';

// Reads or changes one row of "pro". pick finds it; change(row) returns the new values, or null for none. Returns the row as it is afterwards
const all = { mode: 'timer' };
async function proSet(opts, transact, pick, change) {
  return (await transact(opts, all, 'pro', (l) => {
    const r = l.rowsOf('pro').find(pick), n = r && change ? change(r) : null; if (!n) return r || null;
    const sh = l.groupSheet('pro'), cols = Object.keys(r).filter((k) => k !== '_row'), next = { ...r, ...n, updated: new opts.Date() };
    sh.getRange(r._row, 1, 1, cols.length).setValues([cols.map((c) => next[c])]); return next;
  })).res;
}
const mine = (me) => (r) => String(r.person_id) === me;
// Asks Stripe about one subscription and writes down what it means for this person
async function apply(opts, transact, id) {
  const asked = opts.Date.now(), s = await stripe(opts, 'GET', 'subscriptions/' + encodeURIComponent(id)), ref = String(s.metadata?.ref || ''); if (!ref) return null; // not one of ours
  const item = s.items?.data?.[0] || {}, end = (item.current_period_end || s.current_period_end || 0) * 1000, start = (item.current_period_start || s.current_period_start || 0) * 1000, live = LIVE.includes(s.status), ends = !!s.cancel_at_period_end || !!s.cancel_at;
  const stop = s.cancel_at ? Math.min(end, s.cancel_at * 1000) : end;
  const until = s.status === 'past_due' ? start + PAST_DUE : live ? (ends ? stop : end + GRACE) : 0;
  const row = await proSet(opts, transact, (r) => String(r.ref) === ref, (r) => {
    if (r.sub && r.sub !== s.id && !live) return null; // old news about an earlier subscription
    if (r.sub === s.id && Number(r.checked) > asked) return null; // someone asked later than we did
    if (r.sub && r.sub !== s.id && LIVE.includes(r.status)) console.error('PRO paid twice', r.sub, s.id);
    return { status: String(s.status), plan: item.price?.recurring?.interval === 'year' ? 'year' : 'month', until, renews: ends ? stop : end, ends: ends ? 'yes' : '', customer: idOf(s.customer), sub: s.id, checked: asked };
  });
  if (!row && live) console.error('PRO paid, but nobody has this reference', s.id);
  return row;
}
// Someone who came back from paying may be here before Stripe's message is
async function look(opts, transact, r) {
  if (r.session) { const c = await stripe(opts, 'GET', 'checkout/sessions/' + encodeURIComponent(r.session)); if (c.status === 'complete' && c.subscription && idOf(c.subscription) !== r.sub) return (await apply(opts, transact, idOf(c.subscription))) || r; }
  return r.sub ? (await apply(opts, transact, r.sub)) || r : r;
}

export async function payAction(b, opts, transact) {
  const me = String(b.person_id || ''), act = b.action, no = (error, more) => ({ ok: false, error, ...more });
  if (!/^[A-Za-z0-9-]{8,64}$/.test(me)) return no('Missing phone id');
  const scope = { mode: 'mine', me }, info = async () => (await transact(opts, scope, 'pro_info', (l) => (l.proOn() ? { ok: true, pro: l.proInfo(me, l.rowsOf('groups'), l.rowsOf('group_members')) } : no(OFF)))).res;
  const now = await info(); if (!now.ok) return now;
  if (act === 'pro_status') {
    const r = await proSet(opts, transact, mine(me)); if (!r || !keyOk(opts.secrets) || !(r.sub || r.session)) return now;
    if (!b.fresh && !(r.sub && Number(r.until) - GRACE < opts.Date.now() && Number(r.until))) return now;
    try { await look(opts, transact, r); } catch (e) { console.error(e.message); return now; }
    return info();
  }
  if (act !== 'pro_start' && act !== 'pro_manage') return no('Unknown action');
  if (!keyOk(opts.secrets)) return no(OFF);
  // money: their sign-in is checked, so Pro always belongs to an account that can move to a new phone
  const who = (await transact(opts, scope, 'pro_pin', (l) => {
    const sh = l.accountSheet(), a = l.findAccount(sh, me, 1); if (!a) return no('Set up your sign in first, so you keep Pro on a new phone', { signin: true });
    const err = l.check(sh, a, String(b.pin_hash || '')); if (err) return no(err);
    if (!l.proRow(me)) l.groupSheet('pro').appendRow(l.proNew(me)); return { ok: true, prices: l.PRO };
  }, 'accounts')).res; if (!who.ok) return who;
  try {
    let r = await proSet(opts, transact, mine(me));
    if (act === 'pro_manage') {
      if (!r.customer) return no('There is no payment to change');
      const portal = (await transact(opts, all, 'pro_portal', (l) => ({ id: l.portal() }))).res.id || await makePortal(opts, transact);
      return { ok: true, url: (await stripe(opts, 'POST', 'billing_portal/sessions', { customer: r.customer, configuration: portal, return_url: opts.from + '?pro=back' })).url };
    }
    const plan = b.plan === 'month' ? 'month' : 'year'; r = await look(opts, transact, r);
    if (LIVE.includes(r.status)) return no('You already have Pro', { have: true });
    const old = String(r.session || ''); if (old) { const c = await stripe(opts, 'GET', 'checkout/sessions/' + encodeURIComponent(old)); if (c.status === 'open') await stripe(opts, 'POST', `checkout/sessions/${encodeURIComponent(old)}/expire`); } // only one open payment page at a time
    const s = await stripe(opts, 'POST', 'checkout/sessions', { mode: 'subscription', client_reference_id: r.ref, customer: r.customer, success_url: opts.from + '?pro=done', cancel_url: opts.from + '?pro=back',
      line_items: [{ quantity: 1, price_data: { currency: who.prices.currency.toLowerCase(), unit_amount: who.prices[plan], recurring: { interval: plan }, product_data: { name: 'FitBurrow Pro' } } }], subscription_data: { metadata: { ref: r.ref, app: 'fitburrow' } } });
    let kept = false; await proSet(opts, transact, mine(me), (x) => { kept = String(x.session || '') === old; return kept ? { session: s.id } : null; });
    if (!kept) { await stripe(opts, 'POST', `checkout/sessions/${s.id}/expire`); return no('That was tapped twice. Try again'); }
    return { ok: true, url: s.url };
  } catch (e) { console.error(e.message); return no(LATER); }
}
// Stripe's page for changing the card, seeing receipts and cancelling. Made once
async function makePortal(opts, transact) {
  const c = await stripe(opts, 'POST', 'billing_portal/configurations', { features: { payment_method_update: { enabled: true }, invoice_history: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' } } });
  await transact(opts, all, 'pro_portal', (l) => { l.portal(c.id); return {}; }); return c.id;
}
// Before someone's data is deleted: nobody may go on paying for something they deleted. Returns what went wrong, or null
export async function stopPaying(me, opts, transact) {
  if (!keyOk(opts.secrets)) return null;
  try {
    let r = await proSet(opts, transact, mine(me)); if (!r || !(r.sub || r.session)) return null;
    if (r.session) { const c = await stripe(opts, 'GET', 'checkout/sessions/' + encodeURIComponent(r.session)); if (c.status === 'open') await stripe(opts, 'POST', `checkout/sessions/${encodeURIComponent(r.session)}/expire`); }
    r = await look(opts, transact, r);
    if (r.sub && !['canceled', 'incomplete_expired'].includes(r.status)) await stripe(opts, 'DELETE', 'subscriptions/' + encodeURIComponent(r.sub));
    return null;
  } catch (e) { if (e.gone) return null; console.error(e.message); return 'We couldn\'t stop your Pro payments just now. Try again in a minute'; }
}
// Is this message really from Stripe? Signed with a secret only the two of us know, and not older than 5 minutes
export function signed(text, header, secret, now = Date.now()) {
  if (!secret) return false; const p = String(header).split(',').map((x) => x.trim().split('=')), t = p.find(([k]) => k === 't')?.[1]; if (!/^\d+$/.test(t || '') || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${t}.${text}`).digest('hex'));
  return p.some(([k, v]) => { const got = Buffer.from(v || ''); return k === 'v1' && got.length === want.length && timingSafeEqual(got, want); });
}
export async function stripeNews(text, header, opts, transact) {
  opts = { Date, ...opts }; if (!signed(text, header, opts.secrets.STRIPE_HOOK, opts.Date.now())) return { ok: false, status: 400 };
  const e = JSON.parse(text), o = e.data?.object || {}; if (!!e.livemode !== real(opts.secrets)) return { ok: true, status: 200 };
  const id = /^customer\.subscription\./.test(e.type) ? o.id : e.type === 'checkout.session.completed' ? idOf(o.subscription) : ''; if (!id) return { ok: true, status: 200 };
  try { await apply(opts, transact, id); return { ok: true, status: 200 }; } catch (x) { if (x.gone) return { ok: true, status: 200 }; console.error('stripe news', x.message); return { ok: false, status: 500 }; }
}
