// Runs the real functions/api/index.ts in Node against a test database (a worker thread, used by move.test.mjs)
import http from 'node:http'; import { createRequire } from 'node:module'; import { parentPort, workerData as w } from 'node:worker_threads';
const pg = createRequire(w.pg)('postgres'), sql = (pg.default || pg)(w.db, { onnotice() {} }); let handler;
const read = async (q) => { const l = []; for await (const c of q) l.push(c); return Buffer.concat(l); };
const rest = http.createServer(async (q, r) => { // stands in for Supabase's own services
  const b = await read(q); if (!q.url.startsWith('/rest/v1/rpc/')) return r.end('{}');
  try { const a = JSON.parse(b.toString() || '{}'), k = Object.keys(a), v = k.map((x) => (typeof a[x] === 'object' && a[x] !== null ? sql.json(a[x]) : a[x]));
    const x = (await sql.unsafe(`select public.${q.url.split('/').pop()}(${k.map((n, i) => `${n} => $${i + 1}`).join(', ')}) r`, v))[0].r; r.end(x === null || x === '' ? '' : JSON.stringify(x)); } catch (e) { r.statusCode = 400; r.end(e.message); }
}).listen(0);
await new Promise((r) => rest.on('listening', r));
globalThis.Deno = { env: { get: (k) => (k === 'SUPABASE_URL' ? 'http://localhost:' + rest.address().port : 'service') }, serve: (h) => { handler = h; } }; globalThis.EdgeRuntime = { waitUntil() {} };
await import('../../supabase/functions/api/index.ts');
const main = http.createServer(async (q, r) => {
  const b = await read(q), a = await handler(new Request('http://x' + q.url, { method: q.method, headers: q.headers, ...(b.length ? { body: b } : {}) }));
  r.statusCode = a.status; r.end(Buffer.from(await a.arrayBuffer()));
}).listen(0, () => parentPort.postMessage(main.address().port));
