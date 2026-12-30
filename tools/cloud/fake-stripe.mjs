// A pretend Stripe for the tests: keeps customers, payment pages and subscriptions in memory. No real money, no network.
import http from 'node:http'; import crypto from 'node:crypto';
export async function fakeStripe(onNews = () => {}) {
  const s = { sessions: {}, subs: {}, calls: [], down: false, clock: Date.now(), page: null }; let n = 0;
  const parse = (t) => { const o = {}; for (const [k, v] of new URLSearchParams(t)) { const p = k.split(/[[\]]+/).filter(Boolean); let x = o; p.forEach((q, i) => { x = i === p.length - 1 ? (x[q] = v) : (x[q] ??= {}); }); } return o; };
  const news = (type, object) => onNews(JSON.stringify({ id: 'evt_' + ++n, type, livemode: false, data: { object } }));
  s.pay = async (id, tell = true) => {
    const c = s.sessions[id], pd = c.p.line_items[0].price_data, now = Math.floor(s.clock / 1000), sub = { id: 'sub_' + ++n, status: 'active', customer: c.p.customer || 'cus_' + n, metadata: c.p.subscription_data.metadata, cancel_at_period_end: false, cancel_at: null,
      items: { data: [{ current_period_start: now, current_period_end: now + (pd.recurring.interval === 'year' ? 365 : 30) * 86400, price: { recurring: pd.recurring, unit_amount: Number(pd.unit_amount) } }] } };
    s.subs[sub.id] = sub; Object.assign(c, { status: 'complete', subscription: sub.id }); if (tell) await news('checkout.session.completed', c); return sub;
  };
  s.change = async (id, o, type = 'customer.subscription.updated') => { Object.assign(s.subs[id], o); await news(type, s.subs[id]); };
  const server = http.createServer(async (q, r) => {
    let t = ''; for await (const c of q) t += c; const u = new URL(q.url, 'http://x'), [, , a, b, id, act] = u.pathname.split('/'), p = parse(t), send = (o, code = 200) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    if (u.pathname.startsWith('/page/')) { const sid = u.pathname.split('/')[2]; if (u.searchParams.has('pay')) { await s.pay(sid, !u.searchParams.has('late')); r.statusCode = 302; r.setHeader('location', s.sessions[sid].p.success_url); return r.end(); } r.setHeader('content-type', 'text/html'); return r.end(`<h1>Pretend Stripe page</h1><a id="pay" href="?pay=1">Pay</a><a id="back" href="${s.sessions[sid]?.p.cancel_url || ''}">Back</a>`); }
    s.calls.push(`${q.method} ${a}/${b || ''}${act ? '/' + act : ''}`); if (s.down) return send({ error: { type: 'api_error' } }, 500); if (q.headers.authorization !== 'Bearer sk_test_x') return send({ error: { type: 'auth' } }, 401);
    const at = `http://localhost:${server.address().port}/page/`;
    if (a === 'checkout' && !id) { const c = { id: 'cs_' + crypto.randomUUID(), status: 'open', p }; c.url = at + c.id; s.sessions[c.id] = c; return send(c); }
    if (a === 'checkout') { const c = s.sessions[id]; if (!c) return send({ error: { code: 'resource_missing' } }, 404); if (act === 'expire') { if (c.status !== 'open') return send({ error: { type: 'invalid_request_error' } }, 400); c.status = 'expired'; } return send(c); }
    if (a === 'subscriptions') { const x = s.subs[b]; if (!x) return send({ error: { code: 'resource_missing' } }, 404); if (q.method === 'DELETE') x.status = 'canceled'; return send(x); }
    if (a === 'billing_portal') return send(b === 'configurations' ? { id: 'bpc_1' } : { url: at + 'portal?c=' + p.customer });
    send({ error: { type: 'unknown' } }, 404);
  }).listen(0); await new Promise((r) => server.on('listening', r));
  return Object.assign(s, { host: `http://localhost:${server.address().port}/v1/`, close: () => server.close() });
}
