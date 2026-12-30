// Checks that a phone can read what the cloud server sends, and that the sender's signature is right: node tools/cloud/push.test.mjs
import crypto from 'node:crypto'; import assert from 'node:assert';
import { newKeys, sendAll } from '../../supabase/functions/api/push.js';
const keys = await newKeys(), phone = crypto.createECDH('prime256v1'); phone.generateKeys(); const auth = crypto.randomBytes(16), pub = phone.getPublicKey(), hk = (s, i, info, n) => Buffer.from(crypto.hkdfSync('sha256', i, s, info, n));
const sub = (id, host = 'fcm.googleapis.com') => ({ id, endpoint: `https://${host}/x/${id}`, p256dh: pub.toString('base64url'), auth: auth.toString('base64url') }), got = [], codes = { b: [400, 201], c: [410], d: [201] };
const status = await sendAll(['a', 'b', 'c', 'd'].map((id) => ({ sub: sub(id), msg: { title: 'Family 🐾', body: 'Maya: hi' }, ttl: id === 'd' ? 7200 : undefined })), keys, 'https://example.org/', async (url, o) => { const id = url.slice(-1); got.push({ id, ...o }); if (id === 'a') return { status: 201 }; return { status: codes[id].shift() }; });
assert.deepEqual(status, { a: '201', b: '400/201', c: '410', d: '201' });
const m = got.find((x) => x.id === 'a'), b = Buffer.from(m.body), salt = b.subarray(0, 16), theirs = b.subarray(21, 86), data = b.subarray(86), ikm = hk(auth, phone.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), pub, theirs]), 32);
const d = crypto.createDecipheriv('aes-128-gcm', hk(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hk(salt, ikm, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(data.subarray(-16));
const text = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]); assert.equal(text.at(-1), 2); assert.deepEqual(JSON.parse(text.subarray(0, -1)), { title: 'Family 🐾', body: 'Maya: hi' });
const [h, p, s] = m.headers.Authorization.match(/t=([^,]+)/)[1].split('.'), raw = Buffer.from(keys.PUSH_PUBLIC, 'base64url'), key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
assert(crypto.verify('sha256', Buffer.from(h + '.' + p), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))); assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
assert.equal(got.find((x) => x.id === 'd').headers.TTL, '7200'); assert.equal(got.filter((x) => x.id === 'b')[1].body, undefined); console.log('cloud push OK');
