// Standard web push (RFC 8291 and 8292), with the crypto built into the server. Same keys and format as the Sheet script.
const enc = new TextEncoder(), subtle = crypto.subtle;
export const b64u = (a) => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...l) => { const o = new Uint8Array(l.reduce((t, x) => t + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
export async function newKeys() { const k = await subtle.exportKey('jwk', (await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])).privateKey); return { PUSH_PRIVATE: k.d, PUSH_PUBLIC: b64u(cat([4], unb64u(k.x), unb64u(k.y))) }; }
export async function encrypt(sub, text) {
  const theirs = unb64u(sub.p256dh), salt = crypto.getRandomValues(new Uint8Array(16)), pair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const mine = new Uint8Array(await subtle.exportKey('raw', pair.publicKey)), secret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(unb64u(sub.auth), secret, cat(enc.encode('WebPush: info\0'), theirs, mine), 32);
  const key = await subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  return cat(salt, [0, 0, 16, 0, 65], mine, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, cat(enc.encode(text), [2]))));
}
const tokens = {};
export async function vapid(origin, keys, from) {
  const hit = tokens[origin + keys.PUSH_PUBLIC]; if (hit && hit.until > Date.now()) return hit.t;
  const p = unb64u(keys.PUSH_PUBLIC), jwk = { kty: 'EC', crv: 'P-256', d: keys.PUSH_PRIVATE, x: b64u(p.slice(1, 33)), y: b64u(p.slice(33)) }, part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const body = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: from });
  const t = body + '.' + b64u(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), enc.encode(body)));
  tokens[origin + keys.PUSH_PUBLIC] = { t, until: Date.now() + 5 * 36e5 }; return t;
}
// Sends a list from the rules ({ sub, msg, ttl }). Returns { phone id: answer }, where 404 and 410 mean the phone turned them off
export async function sendAll(list, keys, from, send = fetch) {
  const status = {}, one = async (x, empty) => {
    const headers = { TTL: String(x.ttl || 86400), Urgency: 'high', Authorization: `vapid t=${await vapid(new URL(x.sub.endpoint).origin, keys, from)}, k=${keys.PUSH_PUBLIC}` }; let body;
    if (!empty) { body = await encrypt(x.sub, JSON.stringify(x.msg)); headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; }
    const r = await send(x.sub.endpoint, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(10000) }); await r.body?.cancel?.(); return r.status;
  };
  await Promise.all(list.map(async (x) => {
    // if a service refuses the encrypted text, still tell the phone that something is waiting
    try { const c = await one(x); status[x.sub.id] = String(c); if ([400, 413, 415].includes(c)) status[x.sub.id] += '/' + await one(x, true); } catch (e) { status[x.sub.id] = 'error'; console.error('push', e.message); }
  }));
  return status;
}
