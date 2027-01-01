// Two made-up people use the real app against the cloud server's code and a test database: node tools/cloud/flow.test.mjs   (DB and PG_FROM as in parity.test.mjs)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert'; import { createRequire } from 'node:module';
import { handlePost, handleGet } from '../../supabase/functions/api/core.js';
const pg = createRequire(process.env.PG_FROM || import.meta.url)('postgres'), sql = (pg.default || pg)(process.env.DB, { onnotice() {} }), { chromium } = createRequire('/')('playwright');
const one = async (n, p) => (await sql`select ${sql.unsafe('public.' + n)}(${sql.json(p)}) r`)[0].r, db = { load: (p) => one('fb_load', p), save: (p) => one('fb_save', p), stats: async () => (await sql`select public.fb_stats() r`)[0].r, users: async () => (await sql`select public.fb_users() r`)[0].r }, opts = { db, secrets: { PEPPER: 'p', PUSH_PUBLIC: '', PUSH_PRIVATE: '' } };
const root = new URL('../../', import.meta.url).pathname, types = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', html: 'text/html', svg: 'image/svg+xml', json: 'application/json' }, live = (g) => 'g:live-' + g, hub = new Set(), calls = [];
const tell = (g) => hub.forEach((s) => { if (s.joined.has(live(g))) s.ws.send(JSON.stringify({ topic: 'realtime:' + live(g), event: 'broadcast', payload: { type: 'broadcast', event: 'chat', payload: {} }, ref: null })); });
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'); try {
    if (u.pathname === '/api' || u.pathname === '/api2') {
      if (q.method === 'GET') return r.end(JSON.stringify(await handleGet(Object.fromEntries(u.searchParams), opts)));
      let t = ''; for await (const c of q) t += c; const b = JSON.parse(t), o = await handlePost(b, opts), s = o.res; calls.push(b.action || 'records');
      if (s.ok && ['group_board', 'chat_list'].includes(b.action)) s.live = live(b.group); if (s.ok && b.action === 'chat_unread') s.live = Object.fromEntries(o.seen.tables.group_members.filter((m) => m.person_id === b.person_id && m.active === 'yes').map((m) => [m.group_id, live(m.group_id)]));
      r.end(JSON.stringify(s)); if (o.changed.some((c) => c.t === 'chat')) tell(b.group); return;
    }
    if (u.pathname === '/config.js') { r.setHeader('content-type', types.js); return r.end(`export const SYNC_URL = location.origin + '/api?forceFunctionRegion=x'; export const LIVE = { url: 'ws://' + location.host + '/live', key: 'k' }; export const BACKUP_URL = location.origin + '/api2';`); }
    const f = path.join(root, path.normalize(u.pathname === '/' ? 'index.html' : u.pathname)); r.setHeader('content-type', types[f.split('.').pop()] || 'application/octet-stream'); r.end(fs.readFileSync(f));
  } catch (e) { r.statusCode = 404; r.end(String(e.message)); }
}).listen(0); const U = `http://localhost:${server.address().port}/`;
const b = await chromium.launch(), bad = [];
const person = async (name) => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => bad.push(name + ': ' + e.message));
  await p.routeWebSocket(/\/live/, (ws) => { const s = { ws, joined: new Set() }; hub.add(s); ws.onClose(() => hub.delete(s)); ws.onMessage((m) => { const d = JSON.parse(m), t = d.topic.replace('realtime:', ''); if (d.event === 'phx_join') s.joined.add(t); if (d.event === 'phx_leave') s.joined.delete(t); ws.send(JSON.stringify({ topic: d.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: d.ref })); }); });
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async (name) => { const db = await import('./db.js'), st = new Date(Date.now() - 40 * 864e5), i = st.toISOString().slice(0, 10);
    await db.put('kv', { name, sex: 'female', age: 38, height: 168, weight: 82, goal: 'fat', exp: 'some', days: 3, minutes: 45, place: 'dumbbells', injuries: [], conditions: false, agreedAt: +st, consentSync: +st, avatar: 'e:🐨', target: { kind: 'weight', targetWeight: 72, date: '2027-04-30', startDate: i, startWeight: 82 } }, 'profile');
    await db.put('kv', { startDate: i, wornAsk: false }, 'settings'); for (const k of ['blockSeen', 'renameSeen', 'goalAsked', 'daysShared26']) await db.put('kv', 99, k); }, name);
  await p.reload(); await p.waitForTimeout(700); return p;
};
const maya = await person('Maya'), jon = await person('Jon');
// sign-in and backup through the app's own code, then a group and joining it
await maya.evaluate(async () => { const a = await import('./account.js'), db = await import('./db.js'); await a.signup('Maya', '123456', await db.get('kv', 'device')); });
const code = await maya.evaluate(async () => { const s = await import('./sync.js'), db = await import('./db.js'), g = (await s.groupCreate('Our family', 'Maya', 'e:🐨')).group; await db.put('kv', [g], 'groups'); return g.id; });
await jon.evaluate(async (c) => { const s = await import('./sync.js'), db = await import('./db.js'); await db.put('kv', [(await s.groupJoin(c, 'Jon', 'e:🦊')).group], 'groups'); }, code);
for (const p of [maya, jon]) { await p.reload(); await p.waitForTimeout(700); await p.click('[data-tab=friends]'); await p.waitForTimeout(500); }
// the badge appears by itself on Jon's phone, then the chat shows a message straight away on both
const open = async (p) => { if (await p.locator('.gl').count()) await p.locator('.gl').first().click(); await p.click('#g-chat'); await p.waitForSelector('#ch-list'); }, say = async (p, t) => { await p.fill('#chf input[name=t]', t); await p.click('#chf .btn.primary'); };
await open(maya); await maya.waitForTimeout(400); await say(maya, 'Walk at six?'); await jon.waitForSelector('.tabs [data-tab=friends] .cnt', { timeout: 3000 });
await open(jon); await jon.waitForSelector('text=Walk at six?'); await jon.waitForTimeout(500);
const times = []; for (let i = 0; i < 4; i++) { const [a, c] = i % 2 ? [jon, maya] : [maya, jon], t = Date.now(); await say(a, 'Message ' + i); await c.waitForSelector(`#ch-list >> text=Message ${i}`, { timeout: 3000 }); times.push(Date.now() - t); await c.waitForTimeout(250); }
// no steady asking while the live channel is up; after it drops, the old way takes over and nothing is missed
await maya.waitForTimeout(1200); calls.length = 0; await maya.waitForTimeout(9000); const idle = calls.filter((x) => x === 'chat_list').length; assert(idle <= 1, 'still asking: ' + idle);
if (process.env.SHOT) await jon.screenshot({ path: process.env.SHOT });
hub.forEach((s) => s.ws.close()); await say(maya, 'After a drop'); await jon.waitForSelector('#ch-list >> text=After a drop', { timeout: 10000 });
// the owner's page: the button is only there for the owner
const me = await maya.evaluate(async () => (await import('./db.js')).get('kv', 'device')); await sql`insert into fb.props values ('admins', ${me})`; const key = await jon.evaluate(async (c) => (await (await import('./sync.js')).chatList(c)).find((m) => !m.mine).key, code);
await maya.evaluate(async (c) => { const s = await import('./sync.js'); await s.reportSend(c, 'chat', (await s.chatList(c)).find((m) => !m.mine).key, 'spam', false); }, code);
for (const p of [maya, jon]) { await p.reload(); await p.waitForTimeout(1200); await p.click('#btn-settings'); } assert.equal(await jon.locator('#set-owner').count(), 0); await maya.click('#set-owner'); await maya.waitForSelector('[data-ow=down]'); await maya.waitForSelector('.ow-p');
if (process.env.SHOT) await maya.screenshot({ path: process.env.SHOT.replace('.png', '-owner.png') }); await maya.click('[data-ow=down]'); await maya.waitForSelector('text=No reports are waiting');
// Jon forgot the PIN: a code from the owner's page, a new PIN on a new phone, the old phone says so, then changes the PIN itself
{ const shot = async (p, n) => { if (process.env.SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', n + '.png') }); } }, pins = (p, n) => p.evaluate((n) => { for (const x of document.querySelectorAll('.pinf')) x.value = n; }, n), noShare = (p) => p.evaluate(() => { try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch { /* fine */ } });
  await jon.evaluate(async () => { const a = await import('./account.js'), db = await import('./db.js'); await a.signup('Jon', '222333', await db.get('kv', 'device')); });
  await maya.reload(); await maya.waitForTimeout(1200); await maya.click('#btn-settings'); await maya.click('#set-owner'); await maya.click('[data-pin=jon]'); const code = (await maya.locator('.ow-code').textContent()).trim(); assert.match(code, /^\d{4} \d{4}$/); await maya.locator('.ow-code').scrollIntoViewIfNeeded(); await shot(maya, '-code');
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' }), n = await c.newPage(); n.setDefaultTimeout(6000); n.on('pageerror', (e) => bad.push('new: ' + e.message)); await n.goto(U); await noShare(n);
  await n.click('#go-signin'); await n.fill('#sif [name=user]', 'Jon'); await shot(n, '-signin'); await n.click('#si-forgot'); await shot(n, '-forgot'); assert.equal(await n.inputValue('#fpf [name=user]'), 'Jon'); await n.click('#fp-have');
  await n.fill('#ucf [name=code]', '0000 0000'); await pins(n, '444555'); await n.click('#ucf .btn.primary'); await n.waitForSelector('text=That code is not right.'); await n.fill('#ucf [name=code]', code); await shot(n, '-newpin'); await n.click('#ucf .btn.primary');
  await n.waitForSelector('text=Done. Loading'); await n.waitForTimeout(1500); assert.equal(await n.evaluate(async () => (await (await import('./db.js')).get('kv', 'profile')).name), 'Jon');
  await jon.evaluate(async () => (await import('./account.js')).backup().catch(() => {})); await jon.reload(); await jon.waitForTimeout(1200); await jon.click('.tabs [data-tab=today]'); await jon.waitForSelector('#stale-in'); await shot(jon, '-stale'); await jon.click('#stale-in'); assert.equal(await jon.inputValue('#sif [name=user]'), 'jon'); await pins(jon, '444555'); await jon.click('#sif .btn.primary'); await jon.waitForTimeout(1800); assert.equal(await jon.locator('#stale-in').count(), 0);
  await jon.click('#btn-settings'); await jon.click('#chpin'); await pins(jon, '777888'); await jon.click('#cpf .btn.primary'); await jon.waitForSelector('text=Your new PIN is saved'); await assert.rejects(n.evaluate(async () => (await import('./account.js')).backup()), /changed on another phone/); await c.close(); }
// a new phone signs in and gets everything back
const phone = await person('x'); const back = await phone.evaluate(async () => { const a = await import('./account.js'), db = await import('./db.js'); await a.signin('maya', '123456'); return [(await db.get('kv', 'profile')).name, (await (await import('./sync.js')).groupMine()).groups.length]; }).catch((e) => String(e)); assert(Array.isArray(back) && back[0] === 'Maya', JSON.stringify(back));
// the first address is blocked for Jon: by itself over to the second one, nothing sent twice, and back when it answers again
{ const n = async (p, t) => p.locator('#ch-list >> text=' + t).count(), route = () => jon.evaluate(() => localStorage.getItem('route')), seen = [], count = (q) => seen.push(new URL(q.url()).pathname); jon.on('request', count);
  await jon.goto(U + '#today'); await jon.reload(); await jon.waitForTimeout(800); assert.equal(await route(), null);
  const post = (t) => jon.evaluate(async ([c, t]) => { const s = await import('./sync.js'), t0 = Date.now(); try { await s.chatSend(c, t); } catch (e) { return e.message; } return Date.now() - t0; }, [code, t]), have = async (t) => (await maya.evaluate(async (c) => (await (await import('./sync.js')).chatList(c)).map((m) => m.text), code)).filter((x) => x === t).length;
  await jon.route(/\/api(\?|$)/, (r) => r.abort()); assert(await post('Blocked one') < 4000); assert.equal(await have('Blocked one'), 1); assert.equal(await route(), '2');
  seen.length = 0; await post('Blocked two'); assert.equal(await have('Blocked two'), 1); assert(seen.includes('/api2'));
  await jon.unroute(/\/api(\?|$)/); await jon.reload(); await jon.waitForTimeout(1500); assert.equal(await route(), null, 'did not go back');
  await jon.route(/\/api(\?|$)/, () => {}); const hung = await post('Hanging'); assert(hung > 6000 && hung < 14000, 'hang ' + hung); assert.equal(await have('Hanging'), 1); // an address that never answers
  await jon.unroute(/\/api(\?|$)/); await jon.evaluate(() => localStorage.removeItem('route'));
  await jon.route(/\/api(\?|$)/, async (r) => { if (r.request().method() === 'POST') await new Promise((d) => setTimeout(d, 8000)); await r.continue().catch(() => {}); }); await post('Slow line'); assert.equal(await have('Slow line'), 1, 'sent twice'); assert.equal(await route(), null); // slow, not blocked
  await jon.unroute(/\/api(\?|$)/); await jon.route(/\/api2?(\?|$)/, (r) => r.abort()); assert.equal(typeof await post('Nothing works'), 'string'); assert.equal(await route(), null); console.log('second address OK, switching from a dead address took', hung, 'ms'); }
// Maya removes someone: the invite shows a new code, the old link lets nobody new in, the new one does, and Jon stays in and hands out the new one too
await jon.unroute(/\/api2?(\?|$)/);
{ const join = async (link, name) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => bad.push(name + ': ' + e.message)); await p.goto(U + '?join=' + link); await p.fill('#qj [name=dn]', name); await p.click('#qj .btn.primary'); return p; };
  const invite = async (p) => { await p.goto(U); await p.reload(); await p.waitForTimeout(700); await p.click('.tabs [data-tab=friends]'); await p.waitForTimeout(500); if (await p.locator('.gl').count()) await p.locator('.gl', { hasText: 'Our family' }).first().click(); await p.waitForTimeout(500); await p.click('#g-invite'); await p.waitForTimeout(400); return p.innerText('#inv-code'); };
  const sam = await join(code, 'Sam'); await sam.waitForSelector('#g-chat'); assert.equal(await invite(maya), code); await maya.click('#sheet [data-close]'); await maya.click('#g-set'); await maya.locator('#sheet .row.between', { hasText: 'Sam' }).locator('[data-rm]').click(); await maya.waitForSelector('text=Older invites to this group no longer work');
  const fresh = await invite(maya); assert.match(fresh, /^[a-z0-9]{10}$/); assert.notEqual(fresh, code); assert.equal(await invite(jon), fresh);
  const again = await join(code, 'Sam two'); await again.waitForSelector('text=That invite is an old one'); if (process.env.SHOT) await again.screenshot({ path: process.env.SHOT.replace('.png', '-oldinvite.png') }); const lee = await join(fresh, 'Lee'); await lee.waitForSelector('#g-chat'); for (const p of [sam, again, lee]) await p.context().close(); console.log('new invite after removing someone OK'); }
assert.deepEqual(bad, []); // iPhone storage that doesn't keep the phone's id at first (seen with Nat, 2026-12-30): sign-in, backup and groups still belong to one id
{ const c = await b.newContext({ serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(6000);
  await p.addInitScript(() => { if (sessionStorage.getItem('second')) return; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (k === 'device' && !window.storageOk) throw new Error('Connection to Indexed Database server lost'); return put.apply(this, arguments); }; });
  await p.goto(U); await p.waitForTimeout(2500); const first = await p.evaluate(async () => (await import('./sync.js')).myId());
  await p.evaluate(async () => { window.storageOk = true; const a = await import('./account.js'), s = await import('./sync.js'); await a.signup('Queen', '482915', s.myId()); });
  await p.evaluate(() => sessionStorage.setItem('second', '1')); await p.reload(); await p.waitForTimeout(1200);
  const [id, backed] = await p.evaluate(async () => [(await import('./sync.js')).myId(), await (await import('./account.js')).backup()]); assert.equal(id, first, 'the phone changed its id'); assert.equal(backed, true); await c.close(); }
console.log('cloud flow OK: a message reaches the other phone in', times.join(', '), 'ms here; polls in 9 s:', idle); await b.close(); server.close(); await sql.end();
